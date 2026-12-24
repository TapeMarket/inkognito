// Incognito relay. Submits proof-bound executions, paid from the user's private balance.
// Holds no user funds, has no accounts, and never logs addresses, IPs or request bodies.
const http = require('node:http'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const B = require('../chain/base.cjs'), {fs, path, ethers, bn, sleep} = B, Coins = require('./coins.cjs');
const DATA = process.env.DATA_DIR, PORT = Number(process.env.PORT || 8795);
const dep = JSON.parse(fs.readFileSync(path.join(DATA, 'deployment.json'))), abis = JSON.parse(fs.readFileSync(path.join(DATA, 'abis.json')));
const rpc = new ethers.providers.StaticJsonRpcProvider(process.env.RPC, dep.chainId);
const relay = new ethers.Wallet(fs.readFileSync(process.env.RELAY_KEY_FILE || path.join(DATA, 'relay.key'), 'utf8').trim(), rpc);
assert.equal(relay.address, dep.relayer, 'relay key mismatch');
const adapt = new ethers.utils.Interface(abis.adapt), router = new ethers.utils.Interface(abis.router), helper = new ethers.utils.Interface(abis.nativeWithdrawal);
const erc20 = new ethers.utils.Interface(['function transfer(address,uint256) returns(bool)', 'function approve(address,uint256) returns(bool)', 'function balanceOf(address) view returns(uint256)', 'function withdraw(uint256)']);
const oracle = new ethers.Contract(B.ORACLE, ['function getL1Fee(bytes) view returns(uint256)'], rpc), weth = new ethers.Contract(dep.weth, erc20, rpc);
const low = s => s.toLowerCase(), MAX_NOTES = 4, TTL = 600, MARGIN = 15000n, TIP = 1000000n;
const units = (kind, notes, hops) => (kind === 'trade' ? 1500000 + 1200000 * hops : 250000) + 900000 * notes; // what the fee is priced on

const db = new DatabaseSync(path.join(DATA, 'relay.sqlite')); fs.chmodSync(path.join(DATA, 'relay.sqlite'), 0o600);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,data TEXT NOT NULL,state TEXT NOT NULL,raw TEXT,hash TEXT,block INTEGER,error TEXT,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS events(block INTEGER,idx INTEGER,topics TEXT,data TEXT,tx TEXT,PRIMARY KEY(block,idx));
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT);`);
const get = id => db.prepare('SELECT * FROM jobs WHERE id=?').get(id);
const set = (id, f) => { const k = Object.keys(f); db.prepare(`UPDATE jobs SET ${k.map(x => x + '=?').join(',')} WHERE id=?`).run(...k.map(x => f[x]), id); };
const view = j => j && {id: j.id, state: j.state, hash: j.hash, block: j.block, error: j.error};
let halted = db.prepare("SELECT COUNT(*) n FROM jobs WHERE state='uncertain'").get().n > 0;

// Public pool events, mirrored so a browser can sync in one request. The browser checks them against the on-chain root.
let head = Number(db.prepare("SELECT v FROM meta WHERE k='head2'").get()?.v ?? dep.coreDeployBlock - 1);
async function index() {
  for (;;) {
    try {
      const tip = await rpc.getBlockNumber();
      while (head < tip) {
        const to = Math.min(tip, head + 5000), logs = await rpc.getLogs({address: dep.core, fromBlock: head + 1, toBlock: to});
        db.exec('BEGIN'); for (const l of logs) db.prepare('INSERT OR REPLACE INTO events VALUES(?,?,?,?,?)').run(l.blockNumber, l.logIndex, JSON.stringify(l.topics), l.data, l.transactionHash.slice(0, 18));
        db.prepare("INSERT OR REPLACE INTO meta VALUES('head2',?)").run(String(to)); db.exec('COMMIT'); head = to;
      }
    } catch { try { db.exec('ROLLBACK'); } catch {} }
    await sleep(700);
  }
}
// Coin list. Pools ever listed stay allowed, so a delisted coin can still be sold.
let coins = {coins: [], ethUsd: 0}, coinsBody = '{"coins":[]}'; const pools = new Set(), tokens = new Set([low(dep.weth)]);
async function refreshCoins() {
  for (;;) {
    try {
      const r = await fetch('https://www.hookit.fun/api/launches', {signal: AbortSignal.timeout(20000)}); assert(r.ok);
      coins = Coins.build(await r.json());
      for (const c of coins.coins) { tokens.add(c.address); for (const p of c.pools) { pools.add(Coins.id(p)); for (const t of [p.currency0, p.currency1]) tokens.add(t); } }
      coinsBody = JSON.stringify({coins: coins.coins, ethUsd: coins.ethUsd});
    } catch { console.error('coin list refresh failed'); }
    await sleep(45000);
  }
}
const mac = p => crypto.createHmac('sha256', quoteKey).update(p).digest('hex'), quoteKey = crypto.randomBytes(32);
let l1 = {at: 0, wei: 0n};
async function prices() {
  const block = await rpc.getBlock('latest');
  if (Date.now() - l1.at > 30000) l1 = {at: Date.now(), wei: bn(await oracle.getL1Fee(crypto.randomBytes(5000)))};
  return {base: bn(block.baseFeePerGas), l1: l1.wei};
}
async function quote({kind, notes, hops = 0}) {
  assert(!halted, 'relay_paused'); assert(kind === 'trade' || kind === 'withdraw', 'bad_request');
  assert(Number.isInteger(notes) && notes >= 1 && notes <= MAX_NOTES && Number.isInteger(hops) && hops >= 0 && hops <= 2 && (kind !== 'trade' || hops), 'bad_request');
  const p = await prices(), u = units(kind, notes, hops);
  assert(bn(await rpc.getBalance(relay.address)) > BigInt(u) * (p.base * 2n + TIP) * 2n, 'relay_needs_gas');
  const fee = (BigInt(u) * (p.base + TIP) + p.l1) * MARGIN / 10000n; assert(fee < 3n * 10n ** 15n, 'gas_spike');
  const q = [kind, notes, hops, fee, Math.floor(Date.now() / 1000) + TTL].join('.');
  return {feeWei: String(fee), quote: q, mac: mac(q)};
}
// Only the exact call shapes the wallet builds, on listed pools. Anything else could be used to burn relay gas.
function checkCalls(d, kind, hops, fee) {
  let paid = false, acted = 0;
  for (const c of d.calls) {
    const t = low(c.target), sig = c.data.slice(0, 10);
    if (sig === erc20.getSighash('transfer')) { const [to, v] = erc20.decodeFunctionData('transfer', c.data); assert(t === low(dep.weth) && to === relay.address && bn(v) >= fee && !paid, 'bad_fee'); paid = true; }
    else if (sig === erc20.getSighash('approve')) { const [to] = erc20.decodeFunctionData('approve', c.data); assert(tokens.has(t) && low(to) === low(kind === 'trade' ? dep.router : dep.nativeWithdrawal), 'bad_call'); }
    else if (kind === 'trade' && t === low(dep.router) && sig === router.getSighash('swapExactIn')) { const x = router.decodeFunctionData('swapExactIn', c.data); assert(x.hops.length === hops && x.hops.every(h => pools.has(Coins.id({currency0: h.key.currency0, currency1: h.key.currency1, fee: h.key.fee, tickSpacing: h.key.tickSpacing, hooks: h.key.hooks})) && h.hookData === '0x'), 'unknown_pool'); acted++; }
    else if (kind === 'trade' && t === low(dep.adapt) && sig === adapt.getSighash('shieldBalance')) { assert(tokens.has(low(adapt.decodeFunctionData('shieldBalance', c.data).recipient.preimage.token.tokenAddress)), 'bad_call'); }
    else if (kind === 'withdraw' && t === low(dep.nativeWithdrawal) && sig === helper.getSighash('unwrapTo')) acted++;
    else throw Error('bad_call');
  }
  assert(paid, 'fee_missing'); assert(acted === 1, 'bad_call');
}
const overrides = data => ({from: relay.address, to: dep.adapt, data});
async function submit(b) {
  assert(!halted, 'relay_paused'); assert(typeof b.quote === 'string' && typeof b.mac === 'string' && typeof b.data === 'string', 'bad_request');
  const want = Buffer.from(mac(b.quote)), got = Buffer.from(b.mac); assert(want.length === got.length && crypto.timingSafeEqual(want, got), 'quote_expired');
  const [kind, notes, hops, fee, exp] = b.quote.split('.');
  assert(/^0x([0-9a-f]{2})+$/i.test(b.data) && b.data.length < 120000, 'bad_request');
  const id = ethers.utils.keccak256(b.data), old = get(id); if (old) return view(old); // same bytes = same job
  assert(Number(exp) >= Date.now() / 1000, 'quote_expired');
  let d; try { d = adapt.decodeFunctionData('execute', b.data); } catch { throw Error('bad_request'); }
  assert(d.transactions.length >= 1 && d.transactions.length <= Number(notes) && d.calls.length <= 6, 'bad_request');
  assert(d.deadline.gt(Math.floor(Date.now() / 1000) + 60), 'quote_expired');
  checkCalls(d, kind, Number(hops), BigInt(fee));
  let gas; for (let i = 0; !gas; i++) try { gas = bn(await rpc.estimateGas(overrides(b.data))); } catch { if (i === 2) throw Error('price_moved'); await sleep(1100); } // a one-swap-per-block coin clears on the next block
  const p = await prices(); // never submit at a loss, and never above a hard ceiling
  assert(gas <= 12000000n && gas * (p.base + TIP) + p.l1 <= BigInt(fee), 'gas_above_quote');
  if (dep.preview) console.log(JSON.stringify({kind, notes, hops, estimate: Number(gas), fee, cost: String(gas * (p.base + TIP) + p.l1)}));
  db.prepare('INSERT INTO jobs(id,data,state,created) VALUES(?,?,?,?)').run(id, b.data, 'accepted', Date.now());
  enqueue(id); return view(get(id));
}
// One at a time, and the next only starts a block later: many Hookit coins allow one swap per sender per block.
let chain = Promise.resolve(); const enqueue = id => { chain = chain.then(() => work(id)).then(topUp).catch(() => { const j = get(id); if (j && ['accepted'].includes(j.state)) set(id, {state: 'rejected', error: 'relay_error'}); else if (j && j.state === 'signed') { halted = true; set(id, {state: 'uncertain'}); } }); };
async function landed(hash, ms) { const t = Date.now(); while (Date.now() - t < ms) { const r = await rpc.getTransactionReceipt(hash).catch(() => null); if (r) return r; await sleep(250); } return null; }
async function sign(tx, gas) { const {base} = await prices(), nonce = await rpc.getTransactionCount(relay.address, 'pending'); return relay.signTransaction({...tx, value: 0, chainId: dep.chainId, type: 2, nonce, gasLimit: gas * 13n / 10n + 20000n, maxFeePerGas: base * 2n + TIP, maxPriorityFeePerGas: TIP}); }
async function work(id) {
  let j = get(id);
  if (j.state === 'accepted') {
    let gas; for (let i = 0; !gas; i++) try { gas = bn(await rpc.estimateGas(overrides(j.data))); } catch { if (i < 2) { await sleep(1100); continue; } set(id, {state: 'rejected', error: 'price_moved'}); return; }
    const raw = await sign({to: dep.adapt, data: j.data}, gas); set(id, {raw, hash: ethers.utils.keccak256(raw), state: 'signed'}); j = get(id);
  }
  if (j.state === 'signed') {
    if (!await rpc.getTransactionReceipt(j.hash)) await rpc.send('eth_sendRawTransaction', [j.raw]).catch(async e => { if (!await rpc.getTransaction(j.hash)) throw e; });
    const r = await landed(j.hash, 120000);
    if (!r) { halted = true; set(id, {state: 'uncertain', error: 'no_receipt'}); return; }
    set(id, {state: r.status === 1 ? 'included' : 'reverted', block: r.blockNumber, data: ''});
    while (await rpc.getBlockNumber() <= r.blockNumber) await sleep(250);
  }
}
async function topUp() { // turn earned WETH fees back into gas money
  if (bn(await rpc.getBalance(relay.address)) > 2n * 10n ** 15n) return; const have = await weth.balanceOf(relay.address); if (bn(have) < 10n ** 14n) return;
  const raw = await sign({to: dep.weth, data: erc20.encodeFunctionData('withdraw', [have])}, 60000n); await rpc.send('eth_sendRawTransaction', [raw]); await landed(ethers.utils.keccak256(raw), 60000);
}
for (const r of db.prepare("SELECT id FROM jobs WHERE state IN ('accepted','signed') ORDER BY created").all()) enqueue(r.id);

const known = new Set(['relay_paused', 'bad_request', 'relay_needs_gas', 'gas_spike', 'quote_expired', 'price_moved', 'gas_above_quote', 'bad_fee', 'bad_call', 'unknown_pool', 'fee_missing']);
const reply = (res, code, body) => { res.writeHead(code, {'content-type': 'application/json', 'access-control-allow-origin': process.env.ORIGIN || '*', 'access-control-allow-headers': 'content-type', 'cache-control': 'no-store'}); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
http.createServer(async (q, res) => {
  try {
    const u = new URL(q.url, 'http://x'), p = u.pathname;
    if (q.method === 'OPTIONS') return reply(res, 204, '');
    if (q.method === 'GET') {
      if (p === '/healthz') return reply(res, 200, {ok: !halted, head, coins: coins.coins.length});
      if (p === '/v1/config') return reply(res, 200, {...dep, abis, paused: halted});
      if (p === '/v1/coins') return reply(res, 200, coinsBody);
      if (p === '/v1/logs') { const from = Number(u.searchParams.get('from') || 0), at = head; return reply(res, 200, {head: at, logs: db.prepare('SELECT block,topics,data,tx FROM events WHERE block>? AND block<=? ORDER BY block,idx').all(from, at).map(l => [l.block, JSON.parse(l.topics), l.data, l.tx])}); }
      if (p.startsWith('/v1/status/')) { const j = view(get(p.slice(11))); return reply(res, j ? 200 : 404, j || {error: 'unknown'}); }
    }
    if (q.method === 'POST' && (p === '/v1/quote' || p === '/v1/submit')) {
      let t = ''; for await (const c of q) { t += c; if (t.length > 130000) return reply(res, 413, {error: 'bad_request'}); }
      let b; try { b = JSON.parse(t); } catch { throw Error('bad_request'); }
      return reply(res, 200, await (p === '/v1/quote' ? quote : submit)(b));
    }
    reply(res, 404, {error: 'not_found'});
  } catch (e) { reply(res, 400, {error: known.has(e.message) ? e.message : 'relay_error'}); }
}).listen(PORT, '127.0.0.1', () => console.log('relay on ' + PORT));
index(); refreshCoins();

// Private wallet engine. Runs in a worker; the private keys never leave it.
import {ethers} from 'ethers';
import {Note, UnshieldNote} from 'railgun-helpers/logic/note.ts';
import {Wallet} from 'railgun-helpers/logic/wallet.ts';
import {MerkleTree} from 'railgun-helpers/logic/merkletree.ts';
import {transact} from 'railgun-helpers/logic/transaction.ts';
import {load} from './artifacts-shim.js';

const ZERO = ethers.constants.AddressZero, MAX_NOTES = 4, low = s => s.toLowerCase();
const random = n => crypto.getRandomValues(new Uint8Array(n)), big = x => BigInt(x.toString()), hex = b => ethers.utils.hexlify(b);
const net = (g, bps) => g - g * bps / 10000n;
const erc20 = new ethers.utils.Interface(['function transfer(address,uint256)', 'function approve(address,uint256)']);
const quoterAbi = ['function quoteExactInput((address exactCurrency,(address intermediateCurrency,uint24 fee,int24 tickSpacing,address hooks,bytes hookData)[] path,uint128 exactAmount)) returns(uint256 amountOut,uint256 gasEstimate)'];

export class Engine {
  constructor(o) { Object.assign(this, o); } // api, rpcUrl, circuits
  async start() {
    this.dep = await this.get('/v1/config'); this.bps = BigInt(this.dep.unshieldFeeBps);
    this.rpc = new ethers.providers.StaticJsonRpcProvider(this.rpcUrl, this.dep.chainId);
    const c = (a, n) => new ethers.Contract(a, this.dep.abis[n], this.rpc);
    this.core = c(this.dep.core, 'core'); this.adapt = c(this.dep.adapt, 'adapt'); this.router = c(this.dep.router, 'router'); this.helper = c(this.dep.nativeWithdrawal, 'nativeWithdrawal');
    this.depositor = c(this.dep.deposit, 'deposit'); this.quoter = new ethers.Contract(this.dep.quoter, quoterAbi, this.rpc);
    this.weth = low(this.dep.weth); await this.reset();
    const {abis, ...pub} = this.dep; return pub;
  }
  async get(p) { const r = await fetch(this.api + p), j = await r.json(); if (!r.ok) throw Error(j.error || 'relay_error'); return j; }
  async post(p, b) { const r = await fetch(this.api + p, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(b)}), j = await r.json(); if (!r.ok) throw Error(j.error || 'relay_error'); return j; }
  async unlock(signature) {
    const namespace = import.meta.env.VITE_KEY_NAMESPACE || (this.dep.preview && location.hostname === '127.0.0.1' ? 'incognito' : '');
    if (!namespace) throw Error('Wallet namespace is missing');
    const raw = ethers.utils.arrayify(signature).slice(0, 64), d = t => ethers.utils.arrayify(ethers.utils.keccak256(ethers.utils.concat([ethers.utils.toUtf8Bytes(namespace + '/' + t + '/v1'), raw])));
    this.keys = [d('spend'), d('view')]; this.wallet = new Wallet(...this.keys); this.held = new Set([this.weth]); this.scanned = 0;
    return ethers.utils.keccak256(ethers.utils.concat([this.keys[1], ethers.utils.toUtf8Bytes('fingerprint')])).slice(0, 18);
  }
  lock() { this.keys = this.wallet = null; }
  asset(t) { return {tokenType: 0, tokenAddress: ethers.utils.getAddress(t), tokenSubID: 0n}; }
  sync(min = 0) { return this.syncing = (this.syncing || Promise.resolve()).catch(() => {}).then(() => this._sync(min)).catch(async e => { await this.reset(); throw e; }); }
  // Start over from the first event, so a half-read batch can never be counted twice.
  async reset() { this.tree = await MerkleTree.createTree(); this.seen = 0; this.deposits = 0; this.logs = []; this.scanned = 0; if (this.wallet) this.wallet.notes = []; }
  async _sync(min) {
    let j; for (let i = 0; ; i++) { j = await this.get('/v1/logs?from=' + this.seen); if (j.head >= min) break; if (i > 60) throw Error('sync_behind'); await new Promise(r => setTimeout(r, 300)); }
    const rebuild = this.tree.rebuildSparseTree; this.tree.rebuildSparseTree = async () => {}; // once per batch, not per event
    for (const [block, topics, data, tx] of j.logs) {
      const log = {address: this.core.address, topics, data}, one = {wait: async () => ({logs: [log]})}, p = this.core.interface.parseLog(log);
      await this.tree.scanTX(one, this.core); this.logs.push({name: p.name, args: p.args, one, block});
      // A trade also puts its proceeds back with a Shield event. Only count real deposits.
      if (p.name === 'Transact' || p.name === 'Nullified') this.spendTx = tx; else if (p.name === 'Shield' && tx !== this.spendTx) this.deposits += p.args.commitments.length;
    }
    this.tree.rebuildSparseTree = rebuild; if (this.tree.tree[0].length) await this.tree.rebuildSparseTree(); // an empty tree already has its root
    if (j.logs.length) { if (low(hex(this.tree.root)) !== low(await this.core.merkleRoot())) { const at = await this.core.merkleRoot({blockTag: j.head}).catch(() => null); if (at && low(at) !== low(hex(this.tree.root))) throw Error('sync_mismatch'); } }
    this.seen = j.head;
    if (this.wallet) {
      // Coins only ever enter by a public shield event, so those tell us every token we could hold.
      const fresh = this.logs.slice(this.scanned), before = this.held.size;
      for (const l of fresh) if (l.name === 'Shield') { const had = this.wallet.notes.length; await this.wallet.scanTX(l.one, this.core); if (this.wallet.notes.length > had) for (const n of Object.values(this.wallet.notes)) this.held.add(low(n.tokenData.tokenAddress)); }
      this.wallet.tokens = [...this.held].map(t => this.asset(t));
      const again = this.held.size > before ? this.logs : fresh;
      for (const l of again) if (l.name === 'Transact') await this.wallet.scanTX(l.one, this.core);
      this.scanned = this.logs.length;
    }
    return this.state();
  }
  async notes(t) {
    const spent = new Set(this.tree.nullifiers.map(hex)), out = [];
    for (const [i, n] of Object.entries(this.wallet.notes)) if (n.value > 0n && low(n.tokenData.tokenAddress) === low(t) && !spent.has(hex(await n.getNullifier(Number(i))))) out.push(n);
    return out.sort((a, b) => (a.value > b.value ? -1 : 1));
  }
  async state() {
    const balances = {}, spendable = {};
    if (this.wallet) for (const t of this.held) { const n = await this.notes(t); balances[t] = String(n.reduce((s, x) => s + x.value, 0n)); spendable[t] = String(n.slice(0, MAX_NOTES).reduce((s, x) => s + x.value, 0n)); }
    return {balances, spendable, deposits: this.deposits, head: this.seen};
  }
  async depositTx(wei) {
    const n = new Note(...this.keys, BigInt(wei), random(16), this.asset(this.weth), '');
    // Inserting into the pool costs more when another deposit lands first, so a wallet's own estimate can run out of gas.
    return {to: this.depositor.address, [this.dep.preview ? 'gasLimit' : 'gas']: '0x13d620', value: ethers.utils.hexValue(BigInt(wei)), data: this.depositor.interface.encodeFunctionData('deposit', [await n.encryptForShield()])};
  }
  async pick(t, gross) {
    const spends = []; let left = gross;
    for (const n of (await this.notes(t)).slice(0, MAX_NOTES)) { if (!left) break; const g = n.value < left ? n.value : left; spends.push({input: n, gross: g, token: t}); left -= g; }
    if (left || !spends.length) throw Error('not_enough'); return spends;
  }
  received(spends) { return spends.reduce((s, x) => s + net(x.gross, this.bps), 0n); }
  route(coin, buy) {
    const keys = buy ? coin.pools : [...coin.pools].reverse(); let from = buy ? ZERO : low(coin.address); const start = from, path = [];
    const hops = keys.map(key => { const zeroForOne = low(key.currency0) === from; from = low(zeroForOne ? key.currency1 : key.currency0); path.push({intermediateCurrency: from, fee: key.fee, tickSpacing: key.tickSpacing, hooks: key.hooks, hookData: '0x'}); return {key, zeroForOne, hookData: '0x'}; });
    return {hops, start, path};
  }
  async price(r, amount) { try { return big((await this.quoter.callStatic.quoteExactInput({exactCurrency: r.start, path: r.path, exactAmount: amount}, {from: ethers.utils.hexlify(random(20))})).amountOut); } catch { throw Error('no_route'); } }
  // Public estimate: works before unlocking. Privately, uses the notes that would really be spent.
  async quoteTrade({coin, buy, amount}) {
    const gross = BigInt(amount), r = this.route(coin, buy), t = buy ? this.weth : low(coin.address);
    let notes = 1, inAmount = net(gross, this.bps); if (this.wallet) try { const s = await this.pick(t, gross); notes = s.length; inAmount = this.received(s); } catch {}
    const q = await this.post('/v1/quote', {kind: 'trade', notes, hops: r.hops.length}), fee = BigInt(q.feeWei);
    if (buy) { inAmount -= fee; if (inAmount <= 0n) throw Error('too_small'); }
    let out = await this.price(r, inAmount); if (!buy) { out -= fee; if (out <= 0n) throw Error('too_small'); }
    return {out: String(net(out, BigInt(this.dep.shieldFeeBps))), fee: String(fee), notes, hops: r.hops.length};
  }
  async execute(spends, calls, q) {
    const deadline = Math.floor(Date.now() / 1000) + 3600 * 24, bound = ethers.utils.arrayify(await this.adapt.intentHash(calls, this.dep.relayer, deadline)), txs = [];
    for (const {input, gross, token} of spends) txs.push(await transact(this.tree, 0n, 1, BigInt(this.dep.chainId), this.adapt.address, bound, [input], [new Note(...this.keys, input.value - gross, random(16), this.asset(token), ''), new UnshieldNote(this.adapt.address, gross, this.asset(token))]));
    const data = this.adapt.interface.encodeFunctionData('execute', [txs, calls, deadline]);
    this.step?.('sending'); let j = await this.post('/v1/submit', {quote: q.quote, mac: q.mac, data});
    for (let i = 0; j.state === 'accepted' || j.state === 'signed'; i++) { if (i > 400) throw Error('still_pending'); await new Promise(r => setTimeout(r, 300)); j = await this.get('/v1/status/' + j.id).catch(() => j); }
    if (j.state !== 'included') throw Error(j.error || 'reverted');
    await this.sync(j.block); return j.hash;
  }
  call(c, m, a, i = c.interface) { return {target: c.address || c, data: i.encodeFunctionData(m, a)}; }
  tok(t, m, a) { return {target: ethers.utils.getAddress(t), data: erc20.encodeFunctionData(m, a)}; }
  async output(t, minimum) { return this.call(this.adapt, 'shieldBalance', [await new Note(...this.keys, 0n, random(16), this.asset(t), '').encryptForShield(), minimum]); }
  async trade({coin, buy, amount, minOut}) {
    this.step?.('proving'); await this.sync();
    const t = buy ? this.weth : low(coin.address), spends = await this.pick(t, BigInt(amount)), r = this.route(coin, buy), got = this.received(spends);
    const q = await this.post('/v1/quote', {kind: 'trade', notes: spends.length, hops: r.hops.length}), fee = BigInt(q.feeWei), swapIn = buy ? got - fee : got;
    if (swapIn <= 0n) throw Error('too_small');
    // minOut is what the user agreed to receive privately; add back the re-deposit fee and, on sells, the relay fee.
    let floor = BigInt(minOut) * 10000n / (10000n - BigInt(this.dep.shieldFeeBps)); if (!buy) floor += fee; if (floor < 1n) floor = 1n;
    if (await this.price(r, swapIn) < floor) throw Error('price_moved');
    const pay = this.tok(this.weth, 'transfer', [this.dep.relayer, fee]), far = Math.floor(Date.now() / 1000) + 3600 * 24;
    const swap = [this.tok(t, 'approve', [this.router.address, swapIn]), this.call(this.router, 'swapExactIn', [r.hops, ethers.utils.getAddress(t), swapIn, floor, far])];
    const calls = buy ? [pay, ...swap, await this.output(coin.address, floor)] : [...swap, pay, await this.output(this.weth, floor - fee)];
    return this.execute(spends, calls, q);
  }
  async quoteWithdraw({amount}) { const s = await this.pick(this.weth, BigInt(amount)), q = await this.post('/v1/quote', {kind: 'withdraw', notes: s.length}), out = this.received(s) - BigInt(q.feeWei); if (out <= 0n) throw Error('too_small'); return {out: String(out), fee: q.feeWei}; }
  async withdraw({amount, to}) {
    this.step?.('proving'); await this.sync();
    const s = await this.pick(this.weth, BigInt(amount)), q = await this.post('/v1/quote', {kind: 'withdraw', notes: s.length}), fee = BigInt(q.feeWei), out = this.received(s) - fee; if (out <= 0n) throw Error('too_small');
    return this.execute(s, [this.tok(this.weth, 'transfer', [this.dep.relayer, fee]), this.tok(this.weth, 'approve', [this.helper.address, out]), this.call(this.helper, 'unwrapTo', [ethers.utils.getAddress(to), out])], q);
  }
  async loadCircuits() { if (this.ready) return; const f = async n => new Uint8Array(await (await fetch(this.circuits + n)).arrayBuffer()); const [wasm, zkey, vk] = await Promise.all([f('wasm.bin'), f('zkey.bin'), f('vkey.json')]); load({wasm, zkey, vkey: JSON.parse(new TextDecoder().decode(vk))}); this.ready = true; }
}

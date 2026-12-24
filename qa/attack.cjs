// Relay refusals plus the on-chain deposit limit. Fork only.
const assert = require('node:assert/strict');
const B = require('../chain/base.cjs'), {ethers, fs, path} = B, API = 'http://127.0.0.1:8795';
const post = async (p, b) => { const r = await fetch(API + p, {method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b)}); return [r.status, await r.json()]; };
async function main() {
  const read = n => JSON.parse(fs.readFileSync(path.join(__dirname, '../data', n)));
  const dep = read('deployment.json'), abis = read('abis.json'), I = new ethers.utils.Interface(abis.adapt), out = {};
  const no = async (n, p, b, e) => { const [s, j] = await post(p, b); assert.equal(s, 400, n); assert.equal(j.error, e, n); out[n] = j.error; };
  const [, q] = await post('/v1/quote', {kind: 'withdraw', notes: 1});
  const [, qt] = await post('/v1/quote', {kind: 'trade', notes: 1, hops: 1});
  assert(q.feeWei && qt.feeWei); out.feesWei = {trade: qt.feeWei, withdraw: q.feeWei};
  const z = '0x' + '00'.repeat(32);
  const tx = {proof: {a: {x: 0, y: 0}, b: {x: [0, 0], y: [0, 0]}, c: {x: 0, y: 0}}, merkleRoot: z, nullifiers: [z], commitments: [z, z],
    boundParams: {treeNumber: 0, minGasPrice: 0, unshield: 1, chainID: 57073, adaptContract: dep.adapt, adaptParams: z, commitmentCiphertext: []},
    unshieldPreimage: {npk: z, token: {tokenType: 0, tokenAddress: dep.weth, tokenSubID: 0}, value: 0}};
  const E = new ethers.utils.Interface(['function transfer(address,uint256)']);
  const far = Math.floor(Date.now() / 1000) + 9999, enc = calls => I.encodeFunctionData('execute', [[tx], calls, far]);
  const pay = (v, to = dep.relayer) => ({target: dep.weth, data: E.encodeFunctionData('transfer', [to, v])});
  const s = (x, data) => ({quote: x.quote, mac: x.mac, data});
  await no('bad json', '/v1/quote', '{', 'bad_request');
  await no('bad kind', '/v1/quote', {kind: 'x', notes: 1}, 'bad_request');
  await no('too many notes', '/v1/quote', {kind: 'trade', notes: 9, hops: 1}, 'bad_request');
  const parts = q.quote.split('.'); parts[3] = '1';
  await no('forged fee', '/v1/submit', {quote: parts.join('.'), mac: q.mac, data: enc([pay(1)])}, 'quote_expired');
  await no('underpaid', '/v1/submit', s(q, enc([pay(BigInt(q.feeWei) - 1n)])), 'bad_fee');
  await no('fee elsewhere', '/v1/submit', s(q, enc([pay(q.feeWei, dep.core)])), 'bad_fee');
  await no('no fee', '/v1/submit', s(q, enc([])), 'fee_missing');
  await no('arbitrary target', '/v1/submit', s(q, enc([pay(q.feeWei), {target: dep.quoter, data: '0x12345678'}])), 'bad_call');
  const R = new ethers.utils.Interface(abis.router);
  const hop = {key: {currency0: ethers.constants.AddressZero, currency1: dep.core, fee: 0, tickSpacing: 60, hooks: dep.core}, zeroForOne: true, hookData: '0x'};
  await no('unlisted pool', '/v1/submit', s(qt, enc([pay(qt.feeWei), {target: dep.router, data: R.encodeFunctionData('swapExactIn', [[hop], dep.weth, 1, 1, far])}])), 'unknown_pool');
  const W = new ethers.utils.Interface(abis.nativeWithdrawal);
  await no('fake proof', '/v1/submit', s(q, enc([pay(q.feeWei), {target: dep.nativeWithdrawal, data: W.encodeFunctionData('unwrapTo', [dep.quoter, 1])}])), 'price_moved');
  const rpc = new ethers.providers.JsonRpcProvider('http://127.0.0.1:18650', 57073), u = ethers.Wallet.createRandom().connect(rpc);
  await rpc.send('anvil_setBalance', [u.address, ethers.utils.hexValue(ethers.utils.parseEther('5'))]);
  const D = new ethers.Contract(dep.deposit, abis.deposit, u), lim = ethers.BigNumber.from(dep.depositLimitWei);
  const r = v => ({preimage: {npk: '0x' + '00'.repeat(31) + '01', token: {tokenType: 0, tokenAddress: dep.weth, tokenSubID: 0}, value: v}, ciphertext: {encryptedBundle: [z, z, z], shieldKey: z}});
  await D.callStatic.deposit(r(lim), {value: lim});
  await assert.rejects(D.callStatic.deposit(r(lim.add(1)), {value: lim.add(1)}), /over beta limit/);
  await assert.rejects(D.callStatic.deposit(r(lim), {value: 1}), /bad request/);
  out.depositLimit = 'enforced';
  console.log(JSON.stringify({ok: true, attack: out}));
}
main().then(() => process.exit(0), e => { console.log('ATTACK FAIL', String(e.stack).slice(0, 900)); process.exit(1); });

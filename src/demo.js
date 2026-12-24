// Stand-in for the engine on the public demo. Pretend balances in memory, live prices, no wallet, no chain, nothing sent anywhere.
const E = 1e18, big = x => BigInt(Math.max(0, Math.floor(x * 1e6))) * 10n ** 12n, n = w => Number(w) / E, wait = ms => new Promise(r => setTimeout(r, ms));
export function demo(WETH, rate) {
  const port = {onmessage: null, wallet: 10n ** 18n}, held = {}, relay = () => .015 / (rate() || 3000), state = () => ({balances: Object.fromEntries(Object.entries({[WETH]: 0n, ...held}).map(([k, v]) => [k, String(v)])), spendable: Object.fromEntries(Object.entries(held).map(([k, v]) => [k, String(v)])), deposits: null});
  const step = async (s, ms) => { port.onmessage({data: {step: s}}); await wait(ms); };
  const price = ({coin, buy, amount}) => { // pool fees, Hookit's 1%, the coin's own tax, and the push a trade gives a pool of this size
    if (!(coin.px > 0)) throw Error('no_route'); const keep = .995 * .99 * (1 - (coin.taxBps || 0) / 1e4), depth = Math.max(coin.liq / (rate() || 3000) / 2, .5), a = n(amount), fee = relay();
    const eth = buy ? (a - fee) * keep : a * coin.px, moved = eth * depth / (depth + eth), out = buy ? moved / coin.px : moved * keep - fee; if (!(out > 0)) throw Error('too_small'); return {out: big(out), fee: big(fee)}; };
  const spend = (t, a) => { a = BigInt(a); if ((held[t] || 0n) < a) throw Error('not_enough'); held[t] -= a; };
  const run = {
    start: async () => ({preview: true, shieldFeeBps: 20, depositLimitWei: String(E / 2)}), unlock: async () => 'demo', lock: async () => { for (const k of Object.keys(held)) delete held[k]; port.wallet = 10n ** 18n; }, sync: async () => state(),
    depositTx: async w => ({value: w}), quoteTrade: async q => { const p = price(q); return {out: String(p.out), fee: String(p.fee)}; }, quoteWithdraw: async ({amount}) => { const out = n(amount) * .997 - relay(); if (out <= 0) throw Error('too_small'); return {out: String(big(out)), fee: String(big(relay()))}; },
    trade: async q => { const p = price(q), [a, b] = q.buy ? [WETH, q.coin.address] : [q.coin.address, WETH]; if ((held[a] || 0n) < BigInt(q.amount)) throw Error('not_enough'); await step('proving', 3200); await step('sending', 1900); spend(a, q.amount); held[b] = (held[b] || 0n) + p.out; },
    withdraw: async ({amount}) => { await step('proving', 2800); await step('sending', 1700); spend(WETH, amount); },
  };
  port.postMessage = async ({id, m, a}) => { let d; try { d = {id, ok: await run[m](a)}; } catch (e) { d = {id, err: e.message}; } port.onmessage({data: d}); };
  port.make = address => ({address, sign: async () => '0x' + '11'.repeat(65), balance: async () => port.wallet, send: async t => { await wait(900); const w = BigInt(t.value); port.wallet -= w; held[WETH] = (held[WETH] || 0n) + w * 998n / 1000n; return 'demo'; }});
  return port;
}

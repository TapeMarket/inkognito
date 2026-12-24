import {Engine} from './engine.js';
let e;
const run = {
  async start(o) { e = new Engine(o); e.step = s => postMessage({step: s}); const d = await e.start(); e.loadCircuits().catch(() => {}); return d; },
  unlock: s => e.unlock(s), lock: () => e.lock(), sync: m => e.sync(m), depositTx: w => e.depositTx(w), quoteTrade: q => e.quoteTrade(q), quoteWithdraw: q => e.quoteWithdraw(q),
  async trade(t) { await e.loadCircuits(); return e.trade(t); }, async withdraw(t) { await e.loadCircuits(); return e.withdraw(t); },
};
onmessage = async ({data: {id, m, a}}) => { try { postMessage({id, ok: await run[m](a)}); } catch (x) { console.debug(x?.stack); postMessage({id, err: String(x?.message || x).slice(0, 200)}); } };

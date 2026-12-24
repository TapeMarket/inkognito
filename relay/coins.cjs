// Hookit coin list with rebuilt, id-checked Uniswap v4 pool keys. Route is ETH -> coin (1 or 2 hops).
const {ethers} = require('../chain/base.cjs');
const ZERO = ethers.constants.AddressZero, FEES = [0, 8388608];
const id = k => ethers.utils.keccak256(ethers.utils.defaultAbiCoder.encode(['address', 'address', 'uint24', 'int24', 'address'], [k.currency0, k.currency1, k.fee, k.tickSpacing, k.hooks]));
function key(x) {
  if (!x.poolId || !x.hooksAddress) return null;
  const a = x.contractAddress.toLowerCase(), b = (x.quoteAddress || ZERO).toLowerCase(), [currency0, currency1] = BigInt(a) < BigInt(b) ? [a, b] : [b, a];
  for (const fee of [...new Set([x.lpFee, ...FEES])]) { const k = {currency0, currency1, fee, tickSpacing: x.tickSpacing, hooks: x.hooksAddress.toLowerCase()}; try { if (id(k) === x.poolId.toLowerCase()) return k; } catch {} }
  return null;
}
function build(raw, now = Date.now() / 1000) {
  const all = new Map(raw.pools.map(x => [x.contractAddress.toLowerCase(), x])), coins = [], skipped = {};
  const skip = r => { skipped[r] = (skipped[r] || 0) + 1; };
  for (const x of all.values()) {
    if (x.bondingPhase) { skip('bonding'); continue; }
    if (x.gatedBuy && Number(x.gatedBuyEndsAt || Infinity) > now) { skip('gated'); continue; }
    const own = key(x), q = (x.quoteAddress || ZERO).toLowerCase(); if (!own) { skip('pool id'); continue; }
    let pools = [own];
    if (q !== ZERO) { const mid = all.get(q), mk = mid && (mid.quoteAddress || ZERO).toLowerCase() === ZERO && key(mid); if (!mk) { skip('route'); continue; } pools = [mk, own]; }
    coins.push({address: x.contractAddress.toLowerCase(), name: String(x.name).slice(0, 60), ticker: String(x.ticker).slice(0, 16), image: x.image || '', mcap: x.marketCap || 0, vol: x.volume24h || 0, trades: x.trades24h || 0, change: x.change24h || 0, launched: x.launchedAt || 0, taxBps: x.hookTaxBps || 0, pools});
  }
  for (const c of coins) if (c.mcap > 5e7 && c.vol < c.mcap / 1000) c.mcap = 0; // supply tricks, not a real valuation
  coins.sort((a, b) => b.vol - a.vol);
  return {coins, skipped, ethUsd: raw.ethUsd};
}
module.exports = {build, id};

// Live Hookit prices for the demo, trimmed and cached so Hookit sees at most about one request a minute from us.
const build = raw => { const now = Date.now() / 1000, coins = raw.pools.filter(x => !x.bondingPhase && !(x.gatedBuy && Number(x.gatedBuyEndsAt || Infinity) > now) && x.priceEth > 0).map(x => ({pool: x.poolId?.toLowerCase(), address: x.contractAddress.toLowerCase(), name: String(x.name).slice(0, 40), ticker: String(x.ticker).slice(0, 16), image: x.image || '', mcap: Math.round(x.marketCap || 0), vol: Math.round(x.volume24h || 0), change: Math.round((x.change24h || 0) * 10) / 10, hour: x.change1h ?? null, trades: x.trades24h ?? null, px: x.priceEth, liq: Math.round(x.liquidity || 0), taxBps: x.hookTaxBps || 0}));
  for (const c of coins) if (c.mcap > 5e7 && c.vol < c.mcap / 1000) c.mcap = 0; coins.sort((a, b) => b.vol - a.vol); return {coins: coins.slice(0, 1500), total: coins.length, ethUsd: raw.ethUsd}; };
module.exports = async (q, res) => {
  try { const r = await fetch('https://www.hookit.fun/api/launches', {signal: AbortSignal.timeout(9000)}); if (!r.ok) throw Error('upstream ' + r.status); const j = build(await r.json()); if (!j.coins.length) throw Error('empty');
    res.setHeader('cache-control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=600'); res.setHeader('content-type', 'application/json'); res.statusCode = 200; res.end(JSON.stringify(j));
  } catch (e) { res.statusCode = 502; res.setHeader('cache-control', 'no-store'); res.end('{"error":"prices_unavailable"}'); }
};
module.exports.build = build;

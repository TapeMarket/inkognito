const B = require('../chain/base.cjs'), {ethers} = B;
(async () => {
  const rpc = new ethers.providers.JsonRpcProvider(process.env.R || 'http://127.0.0.1:18650', 57073), {coins} = await (await fetch('http://127.0.0.1:8795/v1/coins')).json(), cfg = await (await fetch('http://127.0.0.1:8795/v1/config')).json();
  const c = coins.find(x => x.address === '0x3d4acf666c0f6b4a2d1cc1b3e63375ab4bc52138'), Z = ethers.constants.AddressZero;
  const I = new ethers.utils.Interface(['function quoteExactInput((address exactCurrency,(address intermediateCurrency,uint24 fee,int24 tickSpacing,address hooks,bytes hookData)[] path,uint128 exactAmount)) returns(uint256 amountOut,uint256 gasEstimate)']);
  const q = async (coin, keys, start, amt, from) => { let f = start; const path = keys.map(k => { f = k.currency0 === f ? k.currency1 : k.currency0; return {intermediateCurrency: f, fee: k.fee, tickSpacing: k.tickSpacing, hooks: k.hooks, hookData: '0x'}; });
    try { const r = await rpc.send('eth_call', [{from, to: cfg.quoter, data: I.encodeFunctionData('quoteExactInput', [{exactCurrency: start, path, exactAmount: amt}])}, 'latest']); return ethers.utils.formatEther(I.decodeFunctionResult('quoteExactInput', r).amountOut); } catch (e) { return 'REVERT ' + String(e.error?.data || e.body || e.message).slice(0, 420); } };
  const E = ethers.utils.parseEther, out = await q(c, c.pools, Z, E('0.0249'), cfg.relayer); console.log('buy 0.0249 ->', out); const full = E(Number(out).toFixed(6));
  const sup = new ethers.Contract(c.address, ['function totalSupply() view returns(uint256)'], rpc); console.log('supply', ethers.utils.formatEther(await sup.totalSupply()));
  for (const [n, d] of [['full', 1], ['3/4', 0.75], ['half', 0.5], ['tenth', .1]]) { const a = full.mul(Math.round(d * 1000)).div(1000); console.log('sell', n, await q(c, [...c.pools].reverse(), c.address, a, cfg.relayer)); console.log('  first hop only', await q(c, [c.pools[1]], c.address, a, cfg.relayer)); }
})();

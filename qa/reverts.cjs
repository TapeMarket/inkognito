const B = require('../chain/base.cjs'), {ethers} = B;
(async () => { const rpc = new ethers.providers.JsonRpcProvider('http://127.0.0.1:18650', 57073), dep = (await (await fetch('http://127.0.0.1:8795/v1/config')).json()).deposit.toLowerCase(), tip = await rpc.getBlockNumber(); let n = 0;
  for (let hi = tip; hi > tip - 400; hi -= 25) for (const b of await Promise.all(Array.from({length: 25}, (_, i) => rpc.getBlockWithTransactions(hi - i)))) for (const t of b.transactions) if (t.to?.toLowerCase() === dep) { const r = await rpc.getTransactionReceipt(t.hash); console.log(b.number, 'status', r.status, 'used', +r.gasUsed, 'limit', +t.gasLimit, 'index', r.transactionIndex); n++; }
  console.log('deposits seen', n); })();

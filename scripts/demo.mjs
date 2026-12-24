import {build} from 'vite';
import {cpSync,rmSync,writeFileSync} from 'node:fs';
process.env.VITE_LOOK='1';
await build({build:{outDir:'dist-look'}});
rmSync('dist-look/circuit',{recursive:true,force:true});
cpSync('hosting','dist-look',{recursive:true});

// Only published demo builds need an offline price snapshot.
if (process.env.PRICE_SNAPSHOT==='1') {
  const {default:feed}=await import('../hosting/api/coins.js')
  const response=await fetch('https://www.hookit.fun/api/launches',{signal:AbortSignal.timeout(15000)})
  if(!response.ok)throw Error('Market data unavailable')
  const data=feed.build(await response.json())
  if(!data.coins.length)throw Error('Empty market data')
  writeFileSync('dist-look/coins.json',JSON.stringify({...data,snapshot:Date.now()}))
}

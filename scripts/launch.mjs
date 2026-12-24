import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { ethers } from 'ethers';

const base = 'https://www.hookit.fun/api/agents';
const factory = '0x8098eD381d8145682618Eb2de779dB0d06d4050a';
const fields = ['name','symbol','image','pair','preset','from','devBuyPct'];
export function validate(config, catalog) {
  assert.equal(catalog.chain.id, 57073, 'Unexpected chain');
  assert.equal(catalog.factory.toLowerCase(), factory.toLowerCase(), 'Review the factory address');
  assert.deepEqual(Object.keys(config).sort(), [...fields].sort(), 'Unexpected or missing launch fields');
  assert.equal(config.name,'Incognito');
  assert.match(config.symbol,/^[A-Z0-9]{1,10}$/);
  const image = new URL(config.image);
  assert(image.protocol==='https:' && !image.username && !image.password && !image.search && !image.hash,'Use a permanent public HTTPS image URL');
  assert(catalog.pairs.some(p=>p.id === config.pair),'Unknown pair');
  const preset = catalog.presets.find(p=>p.id === config.preset);
  assert(preset,'Unknown preset');
  assert(!preset.singlePairOnly || config.pair==='eth','Check pair compatibility');
  assert(ethers.utils.isAddress(config.from) && config.from !== ethers.constants.AddressZero,'Enter the public sender address');
  assert.equal(config.devBuyPct,0,'This script excludes developer buys');
  return preset;
}

export function inspect(result,maxWei) {
  const {tx}=result;
  assert(tx && !result.error && !result.approve && !result.approval,'Launch failed or requires separate approval');
  assert.equal(tx.to.toLowerCase(),factory.toLowerCase(),'Wrong destination');
  assert.equal(Number(tx.chainId ?? result.chainId ?? 57073),57073);
  assert(/^0x([0-9a-f]{2}){4,}$/i.test(tx.data),'Invalid transaction data');
  assert(typeof tx.value==='string'||Number.isSafeInteger(tx.value),'Invalid ETH value');
  const wei=BigInt(tx.value);
  assert(wei>=0n && wei<=maxWei,'ETH value exceeds configured ceiling');
  if (result.simulation?.success===false || result.simulation?.error || result.simulation?.ok===false) throw Error('Simulation failed');
  return {chainId:57073,to:tx.to,data:tx.data,value:wei.toString(),gas:tx.gas};
}

async function request(path,options={}) {
  const r=await fetch(base+path,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok) throw Error('Hookit HTTP '+r.status);
  return r.json();
}

async function main(){
  const {values}=parseArgs({options:{config:{type:'string',default:'launch/config.json'},prepare:{type:'boolean'},catalog:{type:'boolean'},'max-eth':{type:'string'}}});
  const config=JSON.parse(readFileSync(values.config,'utf8').replace(/^\uFEFF/,''));
  if(!values.prepare && !values.catalog){
    console.log('Offline launch checklist. No requests sent.');
    for(const key of fields) console.log(key,config[key]===''?'NEEDS INPUT':config[key]??'missing');
    console.log('Review launch/config.json, then use --catalog to inspect current settings.');
    return;
  }
  const catalog=await request('/catalog');
  if(values.catalog){
    console.log(catalog.chain,catalog.factory);
    console.table(catalog.pairs.map(({id,ticker})=>({id,ticker})));
    for(const preset of catalog.presets) console.log(preset.id,preset.settings);
    return;
  }
  const preset=validate(config,catalog);
  assert(values['max-eth'],'Set --max-eth to the maximum transaction value, excluding network gas');
  const maxWei=ethers.utils.parseEther(values['max-eth']).toBigInt();
  assert(maxWei>=0n);
  const result=await request('/prepare-launch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(config)});
  const tx=inspect(result,maxWei);
  mkdirSync('launch-output',{recursive:true});
  const path='launch-output/unsigned-'+Date.now()+'.json';
  writeFileSync(path,JSON.stringify({input:config,preset,tx,simulation:result.simulation??null},null,2),{flag:'wx',mode:0o600});
  console.log('Unsigned only. Inspect the complete calldata, fees and simulation before any wallet action.',path);
  console.log('ETH value excluding network gas',ethers.utils.formatEther(tx.value));
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(e=>{console.error(e.message);process.exitCode=1;});


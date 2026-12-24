import test from 'node:test';
import assert from 'node:assert/strict';
import {validate,inspect} from '../scripts/launch.mjs';
const factory='0x8098eD381d8145682618Eb2de779dB0d06d4050a';
const catalog={chain:{id:57073},factory,pairs:[{id:'eth'}],presets:[{id:'clean'}]};
const cfg={name:'Inkognito',symbol:'TEST',image:'https://example.org/avatar.png',from:'0x'+'1'.repeat(40),pair:'eth',preset:'clean',devBuyPct:0};
const tx={to:factory,data:'0x12345678',value:'7'};
test('valid offline fixture',()=>{assert.equal(validate(cfg,catalog).id,'clean');assert.equal(inspect({tx},7n).value,'7')});
test('rejects unknown pair, preset, secrets and buys',()=>{
  for(const patch of [{pair:'unknown'},{preset:'unknown'},{privateKey:'invalid'},{devBuyPct:1},{from:''},{image:'http://localhost'}])assert.throws(()=>validate({...cfg,...patch},catalog));
});
test('rejects wrong chain, wrong factory, excess value and failed simulation',()=>{
  assert.throws(()=>validate(cfg,{...catalog,chain:{id:1}}));
  assert.throws(()=>inspect({tx:{...tx,to:cfg.from}},7n));
  assert.throws(()=>inspect({tx},6n));
  assert.throws(()=>inspect({tx,simulation:{success:false}},7n));
  assert.throws(()=>inspect({tx,approve:{}},7n));
});

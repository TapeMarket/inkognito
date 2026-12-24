import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const repo='.cache/railgun-contract';
const pin='36bcf5ed7cf94bfafb6e1a303e1832c769c16780';
const run=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
if(!existsSync(repo)){
  run('clone','--no-checkout','https://github.com/Railgun-Privacy/contract.git',repo);
  run('-C',repo,'checkout','--detach',pin);
}
assert.equal(run('-C',repo,'rev-parse','HEAD'),pin,'Unexpected upstream revision');
assert.equal(run('-C',repo,'status','--porcelain'),'','Upstream checkout has changes');
execFileSync(process.execPath,['chain/deploy-fork.cjs'],{stdio:'inherit',env:{...process.env,COMPILE_ONLY:'1',RPC:'http://127.0.0.1:18650'}});
console.log('Solidity compilation passed. No deployment requested.');


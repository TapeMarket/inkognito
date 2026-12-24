import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const run=(bin,args)=>execFileSync(bin,args,{encoding:'utf8'});
const files=run('git',['ls-files','-z']).split('\0').filter(Boolean);
const blocked=/(^|\/)(node_modules|\.env|\.vercel|logs|data|run|launch-output)(\/|$)|\.(pem|key|sqlite|db)$/i;
for(const f of files){
  assert(!blocked.test(f),'Unexpected runtime file '+f);
  if(/\.(mjs|cjs|js)$/.test(f)) run(process.execPath,['--check',f]);
  if(/\.(mjs|cjs|js|html|json|md|sol|sh|css)$/.test(f)){
    const text=readFileSync(f,'utf8');
    assert(!/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|github_pat_[A-Za-z0-9_]{40,}|gh[pousr]_[A-Za-z0-9]{36}|0x[0-9a-f]{64}\b/i.test(text),'Review possible credential in '+f);
  }
}
for(const [file,expected] of Object.entries(JSON.parse(readFileSync('chain/circuit-checksums.json')))){
  assert.equal(createHash('sha256').update(readFileSync('public/circuit/'+file)).digest('hex'),expected,file);
}
console.log('Checked '+files.length+' tracked files and local circuit checksums.');


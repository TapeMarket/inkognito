import {build} from 'vite';
import {cpSync,rmSync} from 'node:fs';
process.env.VITE_LOOK='1';
await build({build:{outDir:'dist-look'}});
rmSync('dist-look/circuit',{recursive:true,force:true});
cpSync('hosting','dist-look',{recursive:true});

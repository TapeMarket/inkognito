import {defineConfig} from 'vite';
import {nodePolyfills} from 'vite-plugin-node-polyfills';
import path from 'node:path';
const helpers = process.env.RAILGUN_HELPERS || path.resolve('.cache/railgun-contract/helpers'), here = import.meta.dirname.replaceAll('\\','/'), mods = n => path.join(here, 'node_modules', n);
// Upstream helper files are used as they are; only the Node AES block is swapped for the browser version.
const upstreamAes = {name: 'upstream-aes', enforce: 'pre', transform(code, id) {
  if (process.env.VITE_LOOK && id.endsWith('/src/app.js')) return code.replace(/new Worker\(new URL\('\.\/worker.js'.*?module'\}\)/, 'null');
  if (!id.endsWith('helpers/global/crypto.ts')) return;
  const a = code.indexOf('const aes = {'), b = code.indexOf('const ed25519 = {'); if (a < 0 || b < a) throw Error('upstream crypto.ts changed');
  return code.slice(0, a).replace("import crypto from 'crypto';", `import {aes} from '${here}/src/aes.js';`).replace('new Uint8Array(crypto.randomBytes(length))', 'globalThis.crypto.getRandomValues(new Uint8Array(length))') + code.slice(b);
}};
const plugins = () => [upstreamAes, nodePolyfills({include: ['buffer', 'stream', 'util', 'events', 'assert', 'process'], globals: {Buffer: true, global: true, process: true}})];
const proxy = {'/api': {target: 'http://127.0.0.1:' + (process.env.RELAY_PORT || 8795), rewrite: p => p.slice(4)}, '/rpc': {target: 'http://127.0.0.1:' + (process.env.FORK_PORT || 18650), rewrite: () => '/'}};
export default defineConfig({
  plugins: plugins(), worker: {format: 'es', plugins}, build: {rollupOptions: {input: ['index.html', 'app.html']}, minify: !process.env.DBG, target: 'es2022', chunkSizeWarningLimit: 4000},
  resolve: {alias: [
    {find: /^vite-plugin-node-polyfills\/shims\/(buffer|global|process)$/, replacement: mods('vite-plugin-node-polyfills') + '/shims/$1/dist/index.js'},
    {find: 'railgun-helpers', replacement: helpers}, {find: 'hardhat', replacement: here + '/src/hardhat-shim.js'}, {find: 'railgun-circuit-test-artifacts', replacement: here + '/src/artifacts-shim.js'},
    {find: /^@noble\/hashes\/(sha2|sha3)$/, replacement: mods('@noble/hashes') + '/esm/$1.js'}, {find: /^@noble\/ed25519$/, replacement: mods('@noble/ed25519') + '/lib/esm/index.js'},
    {find: /^snarkjs$/, replacement: mods('snarkjs') + '/build/browser.esm.js'}, {find: /^circomlibjs$/, replacement: mods('circomlibjs') + '/main.js'}, {find: /^ethers$/, replacement: mods('ethers') + '/lib.esm/index.js'}]},
  preview: {host: '127.0.0.1', port: Number(process.env.WEB_PORT || 4395), proxy},
});

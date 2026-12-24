import {createRequire} from 'node:module'; import {globSync} from 'node:fs';
const pp = createRequire(import.meta.url)('puppeteer-core');
const b = await pp.launch({executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-gpu', '--disable-3d-apis']});
let bad = 0; for (let i = 0; i < 5; i++) { const p = await b.newPage(); await p.goto('http://127.0.0.1:4395/app', {waitUntil: 'domcontentloaded'}); await p.waitForSelector('#list [data-coin]');
  const r = await p.evaluate(async () => { document.querySelector('#list [data-coin]').click(); const i = document.querySelector('#amt'); i.value = '0.02'; i.dispatchEvent(new Event('input', {bubbles: true})); for (let k = 0; k < 100; k++) { await new Promise(r => setTimeout(r, 50)); const m = document.querySelector('#msg').textContent; if (m) return m; if (document.querySelector('#get').textContent !== '0') return 'priced'; } return 'timeout'; });
  if (r !== 'priced') { bad++; console.log(r); } await p.close(); } console.log('early typing: ' + (5 - bad) + '/5 priced'); await b.close();

import {createRequire} from 'node:module'; import {globSync} from 'node:fs';
const pp = createRequire(import.meta.url)('puppeteer-core');
const b = await pp.launch({executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox']});
const p = await b.newPage(); p.on('console', m => console.log(m.text().slice(0, 1500))); p.on('workercreated', w => { w.on('console', m => console.log('W', m.text().slice(0, 1500))); });
await p.goto('http://127.0.0.1:4395/'); await new Promise(r => setTimeout(r, 4000)); await p.$eval('#go', e => e.click()); await new Promise(r => setTimeout(r, 5000)); console.log(await p.$eval('#msg', e => e.textContent)); await b.close();

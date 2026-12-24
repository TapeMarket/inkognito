// Clicks through the public demo (dist-look), checks accessibility, and tries it with software graphics as a very slow device.
import {createRequire} from 'node:module'; import {globSync, readFileSync, existsSync} from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import assert from 'node:assert/strict';
const req = createRequire(import.meta.url), pp = req('puppeteer-core'), api = createRequire(import.meta.url)('../hosting/api/coins.js'), csp = JSON.parse(readFileSync('hosting/vercel.json')).headers[0].headers.find(h => h.key.startsWith('Content')).value;
const type = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.woff2':'font/woff2'};
let cache; const s = http.createServer(async (q, r) => { const p = new URL(q.url, 'http://x').pathname; if (p === '/api/coins') { if (process.env.DOWN) { r.statusCode = 502; return r.end('{}'); } if (cache) return r.end(cache); const e = r.end.bind(r); r.end = b => e(cache = b); return api(q, r); } if (p.includes('..')) {r.statusCode=404;return r.end()} const f = 'dist-look' + (p === '/' ? '/index.html' : p === '/app' ? '/app.html' : p); if (!existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', type[path.extname(f)] || 'application/octet-stream'); r.setHeader('content-security-policy', csp); r.end(readFileSync(f)); }).listen(0, '127.0.0.1');
await new Promise(r => s.once('listening', r)); const URLS = process.env.SITE || `http://127.0.0.1:${s.address().port}/`, slow = !!process.env.SLOW, mobile = !!process.env.MOBILE;
const b = await pp.launch({executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', ...(slow ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-gpu', '--disable-3d-apis'])]}), errs = [], T = {};
try {
  const p = await b.newPage(); await p.setViewport(mobile ? {width: 390, height: 844, isMobile: true, hasTouch: true} : {width: 1440, height: 900}); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|404|403|400|502|500/.test(m.text())) errs.push(m.text()); });
  const outside = new Set(); p.on('request', r => { const u = new URL(r.url()); if (!u.href.startsWith(URLS) && !['data:', 'blob:'].includes(u.protocol) && r.resourceType() !== 'image') outside.add(u.host); });
  const until = (re, sel = '#go') => p.waitForFunction((s, r) => new RegExp(r).test(document.querySelector(s)?.textContent || ''), {timeout: 25000, polling: 50}, sel, re).catch(async () => { throw Error(`waiting ${sel} ${re}, got ` + await p.$eval(sel, e => e.textContent) + ' / ' + await p.$eval('#msg', e => e.textContent)); }), click = s => p.$eval(s, e => e.click()), put = async v => { await p.focus('#amt'); await p.$eval('#amt', e => { e.value = ''; }); await p.type('#amt', v); };
  let t = Date.now(); const lap = k => { T[k] = Date.now() - t; t = Date.now(); };
  await p.goto(URLS + 'app', {waitUntil: 'domcontentloaded'}); await p.waitForSelector('#list [data-coin]'); lap('ready'); if (slow) { await new Promise(r => setTimeout(r, 6000)); T.frame = await p.evaluate(async () => { const t = performance.now(); for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 0)); return Math.round((performance.now() - t) / 20); }); }
  await click('#list [data-coin]'); await put('0.02'); await until('receive', '#desk'); await until('Try the demo'); t = Date.now(); await click('#go'); await until('Not enough|Deposit ETH first|Enter'); lap('open');
  await click('[data-tab=Deposit]'); await put('0.6'); await until('limit'); await put('0.1'); await until('^Deposit ETH$'); await click('#go'); await until('Deposited', '#msg'); lap('deposit');
  await click('[data-tab=Buy]'); await click('[data-cut="50"]'); await until('^Buy privately$'); await click('#go'); await until('Bought', '#msg'); lap('buy'); assert.equal((await p.$$('#held .hide')).length, 2);
  await click('[data-tab=Sell]'); await click('[data-cut="100"]'); await until('^Sell privately$'); await click('#go'); await until('Sold', '#msg'); lap('sell');
  await click('[data-tab=Withdraw]'); await click('[data-cut="100"]'); await until('^Withdraw ETH$'); await click('#go'); await until('Withdrawn', '#msg'); lap('withdraw');
  assert.equal(await p.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth)), 0, 'sideways'); assert.deepEqual([...outside], [], 'talks to outside hosts');
  assert.equal(await p.$$eval('#activity li', rows=>rows.length),4);
  await click('#activity summary');
  await click('[data-do=leave]');
  assert.equal(await p.$$eval('#activity li', rows=>rows.length),0);
  assert.equal(await p.$eval('#activity', el=>el.hidden),true);
  await click('.mode');
  assert.equal(await p.$eval('.mode',el=>el.getAttribute('aria-pressed')),'true');
  await click('.mode');
  await p.evaluate(()=>Promise.allSettled(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished)));
  let axe = 'skipped'; if (!slow) { await p.evaluate(readFileSync(req.resolve('axe-core/axe.min.js'), 'utf8')); axe = await p.evaluate(async () => (await axe.run()).violations.map(v => v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target)); }
  if (!slow) { await p.goto(URLS, {waitUntil: 'load'}); await click('[data-view=you]'); assert.match(await p.$eval('#ledger tbody', e => e.textContent), /You/); assert.equal(await p.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth)), 0, 'home sideways'); await p.evaluate(readFileSync(req.resolve('axe-core/axe.min.js'), 'utf8')); axe.push(...await p.evaluate(async () => (await axe.run()).violations.map(v => 'home ' + v.id + ' x' + v.nodes.length + ' ' + v.nodes[0].target))); }
  assert.deepEqual(errs, []); console.log(JSON.stringify({ok: true, slow, mobile, down: !!process.env.DOWN, ms: T, axe}));
} catch (e) { console.log(JSON.stringify({ok: false, slow, mobile, error: e.message, errs, ms: T})); process.exitCode = 1; } finally { await b.close(); s.close(); }

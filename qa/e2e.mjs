// COIN=HKT node qa/e2e.mjs : one user, real clicks, fork only.
import {createRequire} from 'node:module';
import {globSync} from 'node:fs';
import assert from 'node:assert/strict';
const req = createRequire(import.meta.url);
const pp = req('puppeteer-core');
const COIN = process.env.COIN || 'HKT', mobile = process.env.MOBILE === '1', AMT = process.env.AMT || '0.05', SITE = 'http://127.0.0.1:4395/';
const exe = process.env.CHROME_BIN || '/usr/bin/google-chrome';
const b = await pp.launch({executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', ...(process.env.SHOTS ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-gpu', '--disable-3d-apis'])]});
const errs = [], T = {};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rpc = async (method, params) => (await (await fetch(SITE + 'rpc', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})})).json()).result;
try {
  const p = await b.newPage();
  await p.setViewport(mobile ? {width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true} : {width: 1440, height: 900});
  p.on('pageerror', e => errs.push('page: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_|404|403|400/.test(m.text())) errs.push('console: ' + m.text()); });
  const dbg = []; p.on('console', m => { if (/^act/.test(m.text())) dbg.push(m.text().slice(0, 200)); });
  const shot = n => process.env.SHOTS && p.screenshot({path: `qa/${n}-${mobile ? 'mobile' : 'desktop'}.png`});
  const go = () => p.$eval('#go', e => e.textContent), msg = () => p.$eval('#msg', e => e.textContent);
  const until = async (re, sel = '#go', ms = 60000) => {
    if (sel === '#msg') re += '|did not go|moved|Not enough|Too small|expired|pending|out of gas|paused|Cancelled|trade that';
    try { await p.waitForFunction((s, r) => new RegExp(r).test(document.querySelector(s)?.textContent || ''), {timeout: ms, polling: 100}, sel, re); if (await p.$('.msg.bad') && sel === '#msg') throw 0; }
    catch { await p.screenshot({path: `qa/fail-${COIN}.png`}); throw Error(`waiting ${sel} /${re}/ but go="${await go()}" msg="${await msg()}" ${dbg}`); }
  };
  const click = s => p.$eval(s, e => e.click());
  const type = async (s, v) => { await p.focus(s); await p.$eval(s, e => { e.value = ''; }); await p.type(s, v); };
  let t = Date.now();
  const lap = n => { T[n] = Date.now() - t; t = Date.now(); };
  await p.goto(SITE + 'app', {waitUntil: 'domcontentloaded'});
  await until('Connect wallet'); await p.waitForSelector('#list [data-coin]'); lap('ready');
  await sleep(1500); await shot('home');
  if (process.env.SHOTS) {
    await p.evaluate(() => document.querySelector('.market').scrollIntoView()); await sleep(1200); await shot('coins');
    await p.evaluate(() => scrollTo(0, 0));
  }
  const addr = await p.evaluate(async c => (await (await fetch('/api/v1/coins')).json()).coins.find(x => x.ticker.toUpperCase() === c)?.address, COIN);
  assert(addr, 'coin not listed ' + COIN);
  t = Date.now(); await click('#go'); await until('Pick a coin|Enter an amount|Deposit'); lap('unlock');
  const who = await p.$eval('#account span', e => e.textContent);
  await click('[data-tab=Deposit]'); await type('#amt', '0.6'); await until('limit');
  await type('#amt', AMT); await until('^Deposit ETH$'); await shot('deposit');
  t = Date.now(); await click('#go'); await until('Deposited', '#msg'); lap('deposit');
  await click('[data-tab=Buy]'); await click('[data-do=pick]'); await p.type('#pick input', addr); await click(`#pick [data-coin="${addr}"]`);
  t = Date.now(); await click('[data-cut="50"]'); await until('^Buy privately$'); lap('quote'); await shot('buy');
  t = Date.now(); await click('#go'); await until('Bought', '#msg'); lap('buy'); await shot('bought');
  if (process.env.SHOTS) {
    await p.evaluate(() => document.querySelectorAll('.hide')[1].scrollIntoView({block: 'center'}));
    const box = await (await p.$$('.hide'))[1].boundingBox();
    await click('[data-do=eye]'); await sleep(200); await shot('reveal');
  }
  // Come back later: reload, sign again, and the private coins must still be there.
  const heldText = () => p.$eval('#held', e => e.textContent), before = await heldText();
  await p.reload({waitUntil: 'domcontentloaded'}); await until('Connect wallet'); await p.waitForSelector('#list [data-coin]'); await p.waitForSelector('#go:not([disabled])'); t = Date.now(); await click('#go'); await until('Pick a coin|Enter an amount'); lap('recover');
  assert.equal(await heldText(), before, 'balance not recovered'); await click('[data-do=pick]'); await p.type('#pick input', addr); await click(`#pick [data-coin="${addr}"]`);
  await click('[data-tab=Sell]'); await click('[data-cut="100"]'); await until('^Sell privately$');
  t = Date.now(); await click('#go'); await until('Sold', '#msg'); lap('sell');
  const to = '0x' + [...crypto.getRandomValues(new Uint8Array(20))].map(x => x.toString(16).padStart(2, '0')).join('');
  await click('[data-tab=Withdraw]'); await click('[data-cut="100"]'); await type('#to', to); await until('^Withdraw ETH$'); await shot('withdraw');
  t = Date.now(); await click('#go'); await until('Withdrawn', '#msg'); lap('withdraw');
  const got = Number(BigInt(await rpc('eth_getBalance', [to, 'latest']))) / 1e18;
  assert(got > 0, 'recipient got nothing');
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert(wide <= 0, 'sideways scroll ' + wide);
  assert.deepEqual(errs, []);
  console.log(JSON.stringify({coin: COIN, ok: true, deposited: +AMT, returned: +got.toFixed(6), user: who, ms: T}));
} catch (e) {
  console.log(JSON.stringify({coin: COIN, ok: false, error: e.message, errs, ms: T})); process.exitCode = 1;
} finally { await b.close(); }

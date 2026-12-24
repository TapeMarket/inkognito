import '@fontsource-variable/special-gothic'; import './base.css'; import './app.css'; import './identity.css'; import './terminal.css'; import './markets.css'; import './desk.css'; import {showHistory} from './history.js';
import {utils, Wallet, providers} from 'ethers';
import {demo} from './demo.js';
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const API = import.meta.env.VITE_API || '/api', RPC = new URL(import.meta.env.VITE_RPC || '/rpc', location.href).href, CHAIN = '0xdef1', WETH = '0x4200000000000000000000000000000000000006';
const S = {tab: 'Buy', coins: [], eth: 0, coin: null, amount: '', to: '', wallet: null, address: null, open: false, bal: {}, spend: {}, busy: '', msg: '', bad: false, quote: null, pub: null, deposits: null, shut: true, limit: 80};
const LOOK = import.meta.env.VITE_LOOK || ''; // the public demo: pretend money, no relay, no chain
const worker = LOOK ? demo(WETH, () => S.eth) : new Worker(new URL('./worker.js', import.meta.url), {type: 'module'}), waiting = new Map(); let seq = 0;
worker.onmessage = ({data: d}) => { if (d.step) { S.busy = d.step === 'proving' ? 'Making the proof' : 'Sending through the relay'; return paint(); } const w = waiting.get(d.id); waiting.delete(d.id); d.err ? w[1](Error(d.err)) : w[0](d.ok); };
const ask = (m, a) => new Promise((y, n) => { waiting.set(++seq, [y, n]); worker.postMessage({id: seq, m, a}); });
const say = {not_enough: 'Not enough private balance', price_moved: 'Price moved. Try again', no_route: 'This coin will not trade that amount', too_small: 'Too small to cover the network cost', relay_paused: 'Relay is paused', relay_needs_gas: 'Relay is out of gas', quote_expired: 'Quote expired. Try again', gas_spike: 'Network cost is too high right now', sync_mismatch: 'Pool data does not match the chain', still_pending: 'Still pending. Do not resend yet'};
const num = (x, d = 5) => x >= 1e9 ? (x / 1e9).toFixed(2) + 'B' : x >= 1e6 ? (x / 1e6).toFixed(2) + 'M' : x >= 1e4 ? (x / 1e3).toFixed(1) + 'K' : String(+x.toPrecision(d)), usd = x => '$' + (x < 1 && x > 0 ? '<1' : num(Math.round(x), 4)), f18 = w => Number(utils.formatEther(w || 0));
const pic = c => { const m = /^(?:ipfs:\/\/)?((?:Qm|baf)[a-zA-Z0-9]+)$/.exec(c.image); return `<img class="logo" alt="" loading="lazy" src="${m ? 'https://www.hookit.fun/api/ipfs/thumb/128/' + m[1] + '.webp' : /^https:/.test(c.image) ? esc(c.image) : blank(c)}" data-t="${esc(c.ticker.slice(0, 1))}">`; };
function blank(c) { return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#e6dbff"/><text x="20" y="27" fill="#5019c5" font-family="sans-serif" font-weight="700" font-size="19" text-anchor="middle">${esc(c.ticker.slice(0, 1).toUpperCase())}</text></svg>`); }
document.addEventListener('error', e => { if (e.target.tagName === 'IMG' && e.target.dataset.t !== undefined && !e.target.src.startsWith('data:')) e.target.src = blank({ticker: e.target.dataset.t || '?'}); }, true);
const token = () => (S.tab === 'Sell' ? S.coin?.address : WETH), wei = () => { try { return utils.parseEther(S.amount || '0').toBigInt(); } catch { return 0n; } };
const max = () => S.tab === 'Deposit' ? (() => { const keep = 10n ** 14n, a = BigInt(S.pub || 0), lim = BigInt(S.dep?.depositLimitWei || 0), b = a > keep ? a - keep : 0n; return b < lim ? b : lim; })() : BigInt(S.spend[token()] || 0);

const short = s => esc(s.length > 11 ? s.slice(0, 10) + '…' : s);
function desk() {
  const c = S.coin, t = S.tab, eth = '<span class="unit">ETH</span>', pick = `<button class="coin" data-do="pick">${c ? pic(c) + short(c.ticker) : 'Select a coin'}</button>`, box = (cap, unit) => `<div class="box"><label for="amt">${cap}<span id="avail"></span></label><div><input id="amt" inputmode="decimal" autocomplete="off" placeholder="0">${unit}</div></div>`, get = unit => `<div class="box"><span class="cap">You receive about</span><div><span class="get" id="get">0</span>${unit}</div></div>`;
  $('#desk').innerHTML = `<div class="tabs" role="tablist">${['Buy', 'Sell', 'Deposit', 'Withdraw'].map(x => `<button role="tab" data-tab="${x}" aria-selected="${x === t}" tabindex="${x === t ? 0 : -1}">${x}</button>`).join('')}</div>
<div class="pane">${box(t === 'Deposit' ? 'Amount' : t === 'Withdraw' ? 'Amount' : 'You pay', t === 'Sell' ? pick : eth)}
<small id="estimate"></small><div class="cuts">${[25, 50, 75, 100].map(p => `<button data-cut="${p}">${p === 100 ? 'Max' : p + '%'}</button>`).join('')}</div>
${t === 'Buy' ? get(pick) : t === 'Sell' ? get(eth) : t === 'Withdraw' ? `<div class="box"><label for="to">Send to</label><input id="to" spellcheck="false" autocomplete="off" placeholder="A new wallet address" value="${esc(S.to)}"></div>` : ''}
<dl id="terms"></dl><button class="go" id="go"></button><p class="msg" id="msg" role="status"></p><div id="hint"></div></div>`;
  $('#amt').value = S.amount; paint();
}
function paint() {
  const go = $('#go'), q = S.quote, trade = S.tab === 'Buy' || S.tab === 'Sell'; if (!go) return;
  const value = Number(S.amount)*S.eth*(S.tab==='Sell' ? S.coin?.px : 1)
  $('#estimate').textContent=value>0 && Number.isFinite(value)?'≈ '+value.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:value<0.01?6:2}):''
  const over = wei() > max(), t = [];
  if (trade) $('#get').textContent = q ? num(f18(q.out)) : '0'; $('#avail').textContent = S.open ? S.tab === 'Deposit' ? 'In wallet ' + num(f18(S.pub)) : S.shut ? '' : 'Balance ' + num(f18(S.spend[token()])) : '';
  if (trade && q && LOOK && S.coin?.px) {
    const received = f18(q.out) * (S.tab==='Buy' ? S.coin.px : 1) * S.eth
    const cost = value ? (1-received/value)*100 : 0
    t.push(['Estimated output', '<dd>≈ $'+received.toLocaleString('en-US',{maximumFractionDigits:received<.01?6:2})+'</dd>'],
      ['Fees and price impact', '<dd class="'+(cost>=5?'down':'')+'">'+cost.toFixed(2)+'%</dd>'])
  }
  if (trade && q) t.push([LOOK?'Relay cost (included)':'Relay cost', `<dd>${(f18(q.fee) * S.eth).toFixed(3)} USD</dd>`], ...(LOOK?[]:[['Max slippage', '<dd>5%</dd>']]));
  if (S.tab === 'Withdraw' && q) t.push(['They receive', `<dd class="big">${num(f18(q.out))} ETH</dd>`], ['Relay cost', `<dd>${(f18(q.fee) * S.eth).toFixed(3)} USD</dd>`]);
  if (S.tab === 'Deposit' && S.dep) t.push(['Pool fee', `<dd>${S.dep.shieldFeeBps / 100}%</dd>`], ['Beta limit', `<dd>${f18(S.dep.depositLimitWei)} ETH each</dd>`]);
  $('#terms').innerHTML = t.map(([a, b]) => `<div><dt>${a}</dt>${b}</div>`).join('');
  const can = S.address && S.open;
  let label = !S.address ? 'Connect wallet' : !S.open ? 'Sign to unlock' : S.tab === 'Deposit' ? 'Deposit ETH' : S.tab === 'Withdraw' ? 'Withdraw ETH' : S.tab + ' privately';
  let off = !!S.busy; if (can && !S.busy) { if (trade && !S.coin) label = 'Pick a coin'; else if (!wei()) { label = 'Enter an amount'; off = true; } else if (over) { label = S.tab === 'Deposit' ? 'Over your balance or the limit' : S.tab === 'Buy' && !Number(S.bal[WETH] || 0) ? 'Deposit ETH first' : 'Not enough private balance'; off = !(S.tab === 'Buy' && !Number(S.bal[WETH] || 0)); } else if (S.tab === 'Withdraw' && !utils.isAddress(S.to)) { label = 'Add a receiving address'; off = true; } else if (S.tab !== 'Deposit' && !q) { off = true; label = 'Getting a price'; } }
  if (LOOK && label === 'Connect wallet') label = 'Try the demo';
  if(LOOK&&can&&!S.busy&&S.tab==='Buy'&&!Number(S.bal[WETH]||0)&&!wei()){
    label='Deposit ETH first'
    off=false
  }
  $('#hint').innerHTML=(!LOOK||S.busy||!can)?'':
    S.tab==='Deposit'&&S.msg.startsWith('Deposited')?'<button data-tab="Buy">Back to trading →</button>':
    S.tab==='Deposit'?'Use the simulated ETH in your demo wallet.':
    S.tab==='Buy'&&!Number(S.bal[WETH]||0)?'Move demo ETH into your private balance to try a swap.':''
  go.textContent = S.busy || label; go.disabled = off; go.setAttribute('aria-busy',String(!!S.busy)); $('#amt').disabled=!!S.busy;
  $('#msg').className = 'msg' + (S.bad ? ' bad' : ''); $('#msg').innerHTML = S.msg;
  const rows = Object.entries(S.bal).filter(([a, v]) => a === WETH || BigInt(v) > 0n);
  $('#held').hidden = !S.open; $('#held').className = S.shut ? 'shut' : '';
  $('#held').innerHTML = S.open ? `<div><h2>Private balance</h2><button data-do="eye">${S.shut ? 'Show' : 'Hide'}</button></div>` + rows.map(([a, v]) => { const c = S.coins.find(x => x.address === a); return `<div><span class="asset">${a === WETH ? '' : c ? pic(c) : ''}${a === WETH ? 'ETH' : esc(c?.ticker || a.slice(0, 8))}</span><span class="hide"><i>${num(f18(v))}</i></span></div>`; }).join('') : '';
  $('#account').innerHTML = S.address ? `<span>${LOOK ? 'Demo wallet' : S.address.slice(0, 6) + '…' + S.address.slice(-4)}</span><button data-do="leave">Lock</button>` : `<button data-do="connect">${LOOK ? 'Try the demo' : 'Connect wallet'}</button>`;
  if (S.deposits !== null) $('#crowd').textContent = S.deposits === 0 ? 'The pool is empty. The first ones in are the easiest to spot.' : `${S.deposits.toLocaleString('en-US')} ${S.deposits === 1 ? 'deposit' : 'deposits'} so far. More deposits, better cover.`;
}
let filter='all',saved=new Set(),lastSummary=''
const storageKey='inkognito:watchlist'
try { saved=new Set(JSON.parse(localStorage.getItem(storageKey)||'[]')) } catch {}
function price(c){
  const n=c.px*S.eth
  if(!Number.isFinite(n)||n<=0)return '—'
  return '$'+(n<1e-8?n.toExponential(3):n.toLocaleString('en-US',{maximumSignificantDigits:5}))
}
function star(c){
  const yes=saved.has(c.address)
  return `<button class="star" data-star="${esc(c.address)}" aria-pressed="${yes}" aria-label="Watch ${esc(c.ticker)}"><svg width="19" height="19" viewBox="0 0 24 24" fill="${yes?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 3.1 6.5 7.1 1-5.1 5 1.2 7.1-6.3-3.4-6.3 3.4 1.2-7.1-5.1-5 7.1-1z"/></svg></button>`
}
function renderSummary(){
  const c=S.coin
  if(!c)return
  if(LOOK) showHistory(c); $('.dock a[href="#chart"]').hidden=$('#chart').hidden
  const key=JSON.stringify([c,S.eth,saved.has(c.address)])
  if(key===lastSummary)return
  lastSummary=key
  const move=x=>x==null||!Number.isFinite(+x)?'—':(+x>0?'+':'')+(Math.abs(+x)>=1000?num(+x,4):Number(Number(x).toFixed(2)))+'%'
  const stat=(title,value)=>`<div><dt>${title}</dt><dd>${value}</dd></div>`
  $('#summary').innerHTML=`<div class="identity"><div class="symbol">${pic(c)}<strong>${esc(c.ticker)}</strong>${star(c)}</div>
  <div class="quotePrice">${price(c)}</div>
  <button id="copyToken" title="${esc(c.address)}" aria-label="Copy token address">${esc(c.address.slice(0,7))}…${esc(c.address.slice(-5))} <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="7" y="7" width="11" height="11" rx="2"/><path d="M4 13H2V2H13V4"/></svg></button></div>
  <dl>${stat('1h change',move(c.hour))}${stat('24h change',move(c.change))}${stat('Liquidity',c.liq?usd(c.liq):'—')}${stat('24h trades',c.trades==null?'—':Number(c.trades).toLocaleString('en-US'))}</dl>`
  $('#copyToken').onclick=async e=>{
    const button=e.currentTarget,original=button.innerHTML
    try{await navigator.clipboard.writeText(c.address);button.textContent='Address copied';setTimeout(()=>button.innerHTML=original,1600)}
    catch{button.textContent=c.address}
  }
}
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!$('#pick').open&&!e.target.closest('input,textarea,[contenteditable]')){
    e.preventDefault();$('#find').focus();$('#find').select()
  }
})
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.star){
    const address=b.dataset.star,top=b.closest('#summary'),y=$('#list').scrollTop
    if(saved.has(address))saved.delete(address);else saved.add(address)
    try{localStorage.setItem(storageKey,JSON.stringify([...saved]))}catch{}
    list()
    $('#list').scrollTop=y
    const next=top?$('#summary .star'):[...document.querySelectorAll('#list .star')].find(x=>x.dataset.star===address)
    ;(next||$('#list')).focus({preventScroll:true})
  }else if(b.dataset.filter||b.id==='resetMarket'){
    filter=b.dataset.filter||'all'
    if(b.id==='resetMarket')$('#find').value=''
    order=filter==='up'||filter==='down'?'change':'vol'
    direction=filter==='down'?1:-1
    S.limit=80
    $('#list').scrollTop=0
    list()
  }
})
let order='vol',direction=-1
const sortButtons=document.querySelectorAll('[data-sort]')
for(const button of sortButtons)button.onclick=()=>{
  direction=button.dataset.sort===order?-direction:-1
  order=button.dataset.sort
  list()
  $('#list').scrollTop=0
}
function list() {
  const f = $('#find').value.trim().toLowerCase()
  const m = S.coins.filter(c => (filter==='all'||(filter==='saved'?saved.has(c.address):filter==='up'?c.change>0:c.change<0)) &&
    (!f || (c.name+' '+c.ticker).toLowerCase().includes(f) || c.address===f))
  renderSummary()
  document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(filter===b.dataset.filter)))
  for(const button of sortButtons){
    const active=order===button.dataset.sort
    button.setAttribute('aria-pressed',String(active))
    button.dataset.direction=active?(direction===1?'↑':'↓'):''
    button.setAttribute('aria-description',active?(direction===1?'Ascending':'Descending'):'Sort descending')
  }
  m.sort((a,b)=>direction*(a[order]-b[order]))
  $('#list').innerHTML = m.slice(0, S.limit).map(c => `<div class="listing">${star(c)}<button class="row" data-coin="${esc(c.address)}" aria-pressed="${c.address === S.coin?.address}"><span>${pic(c)}<span class="nm"><b>${esc(c.ticker)}</b><small>${esc(c.name.slice(0, 28))}</small></span></span><span>${price(c)}</span><span>${c.mcap ? usd(c.mcap) : 'n/a'}</span><span>${usd(c.vol)}</span><span class="${c.change <= -.05 ? 'down' : c.change >= .05 ? 'up' : ''}">${c.change >= .05 ? '+' : ''}${Math.abs(c.change) >= 1000 ? num(c.change, 4) : c.change.toFixed(1).replace('-0.0', '0.0')}%</span></button></div>`).join('') + (m.length ? '' : filter==='saved'&&!saved.size ? '<p>Star a coin to save it on this device.</p>' : '<p>No matches. <button id="resetMarket">Show all coins</button></p>');
}
$('#list').addEventListener('scroll', e => { const l = e.target; if (l.scrollTop + l.clientHeight > l.scrollHeight - 500 && S.limit < S.coins.length) { S.limit += 80; list(); } }, {passive: true});
let qn = 0, qt; function requote(wait = 250) {
  clearTimeout(qt); const n = ++qn; S.quote = null; paint(); if (!wei() || S.tab === 'Deposit' || S.busy || (S.tab !== 'Withdraw' && !S.coin)) return; if (S.tab === 'Withdraw' && (!S.open || wei() > max())) return;
  qt = setTimeout(async () => { try { await booted; if (n !== qn) return; const q = S.tab === 'Withdraw' ? await ask('quoteWithdraw', {amount: String(wei())}) : await ask('quoteTrade', {coin: S.coin, buy: S.tab === 'Buy', amount: String(wei())}); if (n === qn) { S.quote = q; if (S.stick) paint(); else note(''); } } catch (e) { if (n === qn && !S.stick) note(say[e.message] || 'Could not get a price', true); } }, wait);
}
const note = (m, bad = false) => { S.msg = m; S.bad = bad; paint(); };
const take = s => { S.bal = s.balances; S.spend = s.spendable; S.deposits = s.deposits; paint(); };
const pubBal = async () => { if (S.address) S.pub = String(await S.wallet.balance()); };

// Wallets. In preview only a throwaway play-money wallet is offered, so nobody can send real ETH from here.
const found = new Map(); addEventListener('eip6963:announceProvider', e => found.set(e.detail.info.uuid, e.detail)); dispatchEvent(new Event('eip6963:requestProvider'));
const fresh = () => utils.getAddress(utils.hexlify(utils.randomBytes(20)));
const rpc = LOOK ? {waitForTransaction: async () => ({status: 1})} : new providers.StaticJsonRpcProvider(RPC, 57073); rpc.pollingInterval = 500;
async function testWallet() { const old = localStorage.getItem('play'), w = (old ? new Wallet(old) : Wallet.createRandom()).connect(rpc); if (!old) localStorage.setItem('play', w.privateKey); /* play money key, fork only */ if ((await rpc.getBalance(w.address)).isZero()) await rpc.send('anvil_setBalance', [w.address, utils.hexValue(utils.parseEther('1'))]); return {address: w.address, sign: m => w.signMessage(m), send: async t => { const s = await w.sendTransaction(t); return s.hash; }, balance: () => rpc.getBalance(w.address)}; }
async function realWallet(p) {
  const [address] = await p.request({method: 'eth_requestAccounts'});
  if (await p.request({method: 'eth_chainId'}) !== CHAIN) await p.request({method: 'wallet_switchEthereumChain', params: [{chainId: CHAIN}]}).catch(() => p.request({method: 'wallet_addEthereumChain', params: [{chainId: CHAIN, chainName: 'Ink', nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18}, rpcUrls: ['https://rpc-gel.inkonchain.com'], blockExplorerUrls: ['https://explorer.inkonchain.com']}]}));
  p.on?.('accountsChanged', leave);
  return {address: utils.getAddress(address), sign: m => p.request({method: 'personal_sign', params: [utils.hexlify(utils.toUtf8Bytes(m)), address]}), send: async t => { if (await p.request({method: 'eth_chainId'}) !== CHAIN) throw Error('Switch your wallet to Ink'); return p.request({method: 'eth_sendTransaction', params: [{...t, from: address}]}); }, balance: () => rpc.getBalance(address)};
}
async function connect() {
  if (!S.dep) { S.busy = 'Loading'; paint(); await booted; S.busy = ''; paint(); if (!S.dep) return; }
  const use = async make => { $('#pick').close(); try { S.wallet = await make(); S.address = S.wallet.address; await pubBal(); note(''); await unlock(); } catch (e) { note(esc(e.message?.slice(0, 90) || 'Wallet refused'), true); } };
  if (LOOK) return use(async () => { S.to = fresh(); return worker.make(fresh()); });
  if (S.dep.preview) return use(testWallet);
  const all = [...found.values()]; if (!all.length) return note('No wallet found in this browser', true);
  $('#pick').innerHTML = '<h2>Pick a wallet</h2>' + all.map((w, i) => `<button class="opt" data-w="${i}"><img alt="" src="${esc(w.info.icon)}">${esc(w.info.name)}</button>`).join(''); $('#pick').showModal(); $('#pick').onclick = e => { const b = e.target.closest('[data-w]'); if (b) use(() => realWallet(all[b.dataset.w].provider)); else if (e.target.id === 'pick') $('#pick').close(); };
}
const text = a => {
  const title = import.meta.env.VITE_SIGNING_TITLE || (S.dep?.preview || LOOK ? 'Inkognito' : '');
  const domain = import.meta.env.VITE_SIGNING_DOMAIN || (S.dep?.preview || LOOK ? location.host : '');
  if (!title || !domain || (!LOOK && !S.dep?.preview && location.host !== domain)) throw Error('Signing origin is not configured for this deployment');
  return `Unlock ${title}\n\nThis signature is the key to your private balance.\nOnly sign it on ${domain}. Anyone who has it can take your funds.\n\nWallet: ${a}\nNetwork: Ink (57073)\nVersion: 1`;
};
async function unlock() {
  S.busy = 'Check your wallet'; paint();
  try {
    const sig = await S.wallet.sign(text(S.address)); if (utils.arrayify(sig).length !== 65) throw Error('Smart contract wallets are not supported yet');
    const slot = 'ink:' + S.address, print = await ask('unlock', sig), had = localStorage.getItem(slot);
    // A wallet that signs differently each time would lock funds away, so the first visit checks twice.
    if (!had) { if (await ask('unlock', await S.wallet.sign(text(S.address))) !== print) { await ask('lock'); throw Error('This wallet signs differently each time, so it cannot be used here'); } if (!S.dep.preview) localStorage.setItem(slot, print); }
    else if (had !== print) { await ask('lock'); throw Error('This signature does not match your earlier private balance'); }
    S.busy = 'Reading the pool'; paint(); S.open = true; take(await ask('sync')); S.busy = ''; note(''); requote(0);
  } catch (e) { S.busy = ''; S.open = false; console.debug(e.stack); note(esc(e.message?.slice(0, 110) || 'Signature refused'), true); }
}
function receipt(tab,amount,coin){
  const item=document.createElement('li')
  const label={Buy:'Bought '+coin.ticker,Sell:'Sold '+coin.ticker,Deposit:'Deposited ETH',Withdraw:'Withdrew ETH'}[tab]
  const time=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})
  item.innerHTML='<span>'+esc(label)+'<small>'+time+'</small></span><b>'+esc(num(Number(amount)))+' '+(tab==='Sell'?esc(coin.ticker):'ETH')+'</b>'
  const log=$('#activity ol')
  log.prepend(item)
  $('#count').textContent=log.children.length
  $('#activity').hidden=false
}
function leave() { $('#activity').hidden=true; $('#activity').open=false; $('#activity ol').replaceChildren(); ask('lock'); Object.assign(S, {wallet: null, address: null, open: false, bal: {}, spend: {}, amount: '', to: '', quote: null, pub: null}); note(''); desk(); }
async function act() {
  if (!S.address) return connect(); if (!S.open) return unlock(); if (!S.coin && (S.tab === 'Buy' || S.tab === 'Sell')) return picker();
  if (S.tab === 'Buy' && !Number(S.bal[WETH] || 0)) { S.tab = 'Deposit'; S.quote = null; return desk(); }
  const tab = S.tab, q = S.quote, spent=S.amount, asset=S.coin; let done; S.stick = false; S.msg = ''; S.bad = false; clearTimeout(qt); qn++;
  try {
    if (tab === 'Deposit') { S.busy = 'Confirm in your wallet'; paint(); const h = await S.wallet.send(await ask('depositTx', String(wei()))); S.busy = 'Depositing'; paint(); const r = await rpc.waitForTransaction(h, 1, 120000); if (r.status !== 1) throw Error('reverted'); await pubBal(); take(await ask('sync', r.blockNumber)); done = LOOK?'Deposited into your simulated balance.':'Deposited. Waiting before you trade makes you harder to match.'; }
    else if (tab === 'Withdraw') { S.busy = 'Making the proof'; paint(); await ask('withdraw', {amount: String(wei()), to: S.to}); done = LOOK?'Withdrawn in the simulation.':'Withdrawn.'; }
    else { S.busy = 'Making the proof'; paint(); await ask('trade', {coin: S.coin, buy: tab === 'Buy', amount: String(wei()), minOut: String(BigInt(q.out) * 95n / 100n)}); done = (tab === 'Buy' ? 'Bought ' : 'Sold ') + esc(S.coin.ticker) + (LOOK?' in the simulation.':'. The relay sent the trade.'); }
    if(LOOK)receipt(tab,spent,asset||{ticker:'ETH'}); S.amount = ''; S.quote = null; S.busy = ''; take(await ask('sync')); S.msg = done; desk();
  } catch (e) { S.busy = ''; S.stick = true; console.debug('act', e.stack); note(say[e.message] || (e.code === 4001 || /reject|denied/i.test(e.message) ? 'Cancelled in your wallet' : 'That did not go through: ' + esc(e.message.slice(0, 80))), true); requote(1500); }
}
document.addEventListener('keydown', e => { const t = e.target.closest?.('[role=tab]'), d = {ArrowRight: 1, ArrowLeft: -1}[e.key]; if (!t || !d || S.busy) return; const all = [...document.querySelectorAll('[role=tab]')], next = all[(all.indexOf(t) + d + 4) % 4].dataset.tab; $(`[data-tab=${next}]`).click(); $(`[data-tab=${next}]`).focus(); });
function picker() {
  const d = $('#pick'), draw = f => { d.querySelector('div').innerHTML = S.coins.filter(c => !f || (c.name + ' ' + c.ticker + ' ' + c.address).toLowerCase().includes(f)).slice(0, 100).map(c => `<button class="opt" data-coin="${c.address}">${pic(c)}<b>${esc(c.ticker)}</b><span>${c.mcap ? usd(c.mcap) : ''}</span></button>`).join('') || '<p>No matching coins</p>'; };
  d.innerHTML = '<h2>Pick a coin</h2><input placeholder="Name, ticker or address" aria-label="Find a coin"><div></div>'; d.querySelector('h2').insertAdjacentHTML('beforeend','<button class="dismiss" aria-label="Close coin picker">×</button>'); d.querySelector('.dismiss').onclick=()=>d.close(); draw(''); d.querySelector('input').oninput = e => draw(e.target.value.trim().toLowerCase()); d.onclick = e => { if (e.target === d) d.close(); }; d.showModal();
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (S.busy && !b.dataset.coin) return;
  if (b.dataset.tab) { if (b.dataset.tab !== S.tab) { S.tab = b.dataset.tab; S.stick = false; S.amount = ''; S.quote = null; S.msg = ''; desk(); } }
  else if (b.dataset.cut) { const p = BigInt(b.dataset.cut); S.amount = utils.formatEther(max() * p / 100n).replace(/\.0$/, ''); $('#amt').value = S.amount; requote(0); }
  else if (b.dataset.coin && !S.busy) { if(S.tab!=='Buy'&&!$('#pick').open) S.amount=''; S.coin = S.coins.find(c => c.address === b.dataset.coin); if ($('#pick').open) $('#pick').close(); else { S.tab = 'Buy'; if(innerWidth<=960)document.querySelectorAll('.dock a').forEach(a=>a.toggleAttribute('data-current',a.hash==='#desk')); if (innerWidth <= 960) scrollTo({top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}); } S.msg = ''; desk(); list(); requote(0); }
  else if (b.id === 'go') act(); else if (b.dataset.do === 'connect') connect(); else if (b.dataset.do === 'leave') leave(); else if (b.dataset.do === 'pick') picker(); else if (b.dataset.do === 'eye') { S.shut = !S.shut; paint(); }
});
document.addEventListener('input', e => { if (e.target.id === 'amt') { const v = e.target.value.replace(',', '.').replace(/[^0-9.]/g, ''); if (v !== e.target.value) e.target.value = v; S.amount = v; S.stick = false; requote(); } else if (e.target.id === 'to') { S.to = e.target.value.trim(); paint(); } else if (e.target.id === 'find') { S.limit = 80; $('#list').scrollTop = 0; list(); } });
async function coins() { try { const j = LOOK ? await fetch('/api/coins').then(r => r.ok ? r.json() : Promise.reject()).catch(() => fetch('/coins.json').then(r => r.json())) : await (await fetch(API + '/v1/coins')).json(); if (j.coins?.length) {
    const status=$('#feedStatus')
    status.hidden=!j.snapshot
    status.textContent=j.snapshot?'Saved prices from '+new Date(j.snapshot).toLocaleString():''
    const first = !S.coins.length; S.coins = j.coins; S.eth = j.ethUsd; S.coin = j.coins.find(c => c.address === (S.coin?.address)) || S.coin || j.coins[0]; if (first) desk(); else paint(); list(); if(first) openSection(location.hash); } } catch {
    const status=$('#feedStatus')
    if(!S.coin)$('#summary').textContent='Waiting for market data…'
    status.hidden=false
    status.textContent=S.coins.length?'Prices may be out of date.':'Prices unavailable. Retrying shortly.'
  } }
function openSection(hash){
  if(!['#chart','#markets','#desk'].includes(hash))return
  const el=$(hash)
  if(hash==='#chart' && !el.hidden && $('#chartPanel').hidden)$('#chartToggle').click()
  if(el.hidden)return
  document.querySelectorAll('.dock a').forEach(a=>a.toggleAttribute('data-current',a.hash===hash))
  requestAnimationFrame(()=>el.scrollIntoView({block:'start'}))
}
document.querySelector('.dock').onclick=e=>{
  const a=e.target.closest('a')
  if(a){e.preventDefault();openSection(a.hash)}
}
desk(); coins(); setInterval(() => document.hidden || coins(), LOOK ? 90000 : 45000);
if (LOOK) document.body.insertAdjacentHTML('afterbegin', '<aside class="fork" aria-label="Notice">Demo mode · Simulated balances. No real funds.</aside>');
const booted = ask('start', {api: new URL(API, location.href).href, rpcUrl: RPC, circuits: new URL('/circuit/', location.href).href}).then(async d => { S.dep = d; if (d.preview && !LOOK) document.body.insertAdjacentHTML('afterbegin', '<aside class="fork" aria-label="Notice">Preview on a copy of Ink. Play money only.</aside>'); desk(); ask('sync').then(s => { if (!S.open) take(s); requote(0); }).catch(() => {}); }).catch(() => note('Cannot reach the relay', true));
setInterval(async () => { if (!S.busy && !document.hidden && S.dep) try { take(await ask('sync')); if (S.quote && S.open) { await pubBal(); } } catch {} }, 12000);

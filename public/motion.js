const $ = s => document.querySelector(s);
// The same five transactions, as a stranger sees them and as you see them.
const rows = [['Deposit', '0x7c3f…a941', 'You', '0.10 ETH into the pool', 1], ['Trade', '', 'You', '0.05 ETH for HKT', 1], ['Trade', '', 'Someone else', '0.21 ETH for EQUI', 0], ['Trade', '', 'You', 'HKT for 0.06 ETH', 1], ['Withdraw', '0x19b2…04de', 'Your new wallet', '0.11 ETH out of the pool', 1]];
function view(you) {
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.view === 'you') === you)));
  $('#caption').textContent = you ? 'Your private view identifies your own trades. Other users’ trades stay unlinked.' : 'Deposits and withdrawals show a wallet. The sender on each swap is the relay.';
  [...$('#ledger tbody').rows].forEach((r, i) => { const [, pub, mine, , own] = rows[i], w = r.querySelector('.who'); w.classList.toggle('cover', !you && !pub); w.firstChild.textContent = you ? mine : pub || 'Hidden'; r.classList.toggle('other', you && !own); });
}
$('#ledger tbody').innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td><span class="who"><span></span></span></td><td>${r[3]}</td></tr>`).join(''); view(false);
$('.switch').addEventListener('click', e => { const b = e.target.closest('button'); if (b) view(b.dataset.view === 'you'); });


const motion=matchMedia('(prefers-reduced-motion: reduce)'),art=$('.art'),menu=$('#menu')
function toggle(open){menu.setAttribute('aria-expanded',open);$('#nav').classList.toggle('open',open)}
menu.onclick=()=>toggle(menu.getAttribute('aria-expanded')!=='true')
$('#nav').onclick=()=>toggle(false)
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false)})
document.addEventListener('click',e=>{if(!e.target.closest('header'))toggle(false)})
let frame=0
function look(x,y){
 if(motion.matches)return
 cancelAnimationFrame(frame)
 frame=requestAnimationFrame(()=>{
  const r=art.getBoundingClientRect(),dx=Math.tanh((x-r.left-r.width/2)/280),dy=Math.tanh((y-r.top-r.height/2)/240)
  $('#gaze').style.transform='translate('+dx*13+'px,'+dy*10+'px)'
  $('#lean').style.transform='rotate('+dx*6+'deg) translate('+dx*8+'px,'+dy*6+'px)'
 })
}
document.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&scrollY<innerHeight)look(e.clientX,e.clientY)})
art.addEventListener('pointerdown',()=>{if(!motion.matches)$('#lean').animate([{scale:'1'},{scale:'1.09 .87',offset:.27},{scale:'.95 1.08',offset:.56},{scale:'1'}],{duration:480,easing:'ease-out'})})
if(!motion.matches&&'IntersectionObserver'in window){
 const io=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.animate([{opacity:0,transform:'translateY(17px)'},{opacity:1,transform:'none'}],{duration:540,easing:'cubic-bezier(.17,.8,.24,1)'});io.unobserve(e.target)}}))
 document.querySelectorAll('main section:not(.hero) h2,ol li,dl div,details').forEach(el=>io.observe(el))
}


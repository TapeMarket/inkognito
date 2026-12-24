import './history.css'
const panel=document.querySelector('#chartPanel')
const toggle=document.querySelector('#chartToggle')
const slot=document.querySelector('#frameSlot')
const link=document.querySelector('#openDex')
const name=document.querySelector('#pairName')
let url=''

// Keep chart requests off the network until the user opens the panel.
function display(open){
  panel.hidden=!open
  toggle.setAttribute('aria-expanded',String(open))
  slot.replaceChildren()
  if(!open)return
  const frame=document.createElement('iframe')
  frame.title=name.textContent+' on DEX Screener'
  frame.referrerPolicy='no-referrer'
  frame.src=url+'?embed=1&theme=light&info=0&trades=0&chartLeftToolbar=0&chartTheme=light&chartDefaultOnMobile=1&chartType=usd&interval=15&chartStyle=1&loadChartSettings=0'
  if(document.documentElement.dataset.mode==='night')frame.src=frame.src.replace('theme=light','theme=dark').replace('chartTheme=light','chartTheme=dark')
  slot.append(frame)
}
toggle.onclick=()=>display(panel.hidden)

export function showHistory(coin){
  const pool=coin.pool
  const valid=/^0x[a-f0-9]{64}$/.test(pool)
  const next=valid?'https://dexscreener.com/ink/'+pool:''
  if(next===url)return
  url=next
  toggle.parentElement.hidden=!valid
  name.textContent=coin.ticker+' chart'
  link.href=url
  display(valid&&!panel.hidden)
}

document.addEventListener('themechange',()=>{if(!panel.hidden)display(true)})

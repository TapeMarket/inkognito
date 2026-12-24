(() => {
  const root=document.documentElement
  try { if(localStorage.getItem('inkognito:mode')==='night')root.dataset.mode='night' } catch {}
  document.addEventListener('DOMContentLoaded',()=>{
    const button=document.querySelector('.mode')
    const update=()=>button.setAttribute('aria-pressed',String(root.dataset.mode==='night'))
    update()
    button.onclick=()=>{
      root.dataset.mode=root.dataset.mode==='night'?'day':'night'
      try{localStorage.setItem('inkognito:mode',root.dataset.mode)}catch{}
      update()
      document.dispatchEvent(new Event('themechange'))
    }
  })
})()

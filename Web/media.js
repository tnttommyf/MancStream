'use strict'
let chosenSeason=null,requestedSeries='',pressTimer,origin,preventTapUntil=0
const fallbackQueue=new Map(),retried=new Set(),coverQueue=new Map(),unavailable=new Set()
let activeCover,coverTimeout
function image(x,cls=''){
  const parent=itemMap.get(x.meta.parentID)||x
  const src=ios&&x.kind!=='live'?null:[x.logo,parent.logo,book.covers?.[parent.id]].find(s=>/^https?:\/\//i.test(s)&&!unavailable.has(s))
  if(ios&&x.kind!=='live')return '<img loading="lazy" decoding="async" class="'+cls+'" data-cover="'+esc(parent.id)+'" alt="">'
  if(!src&&x.kind==='live')return '<img src="logo.jpg" alt="">' 
  return '<img decoding="async" loading="lazy" referrerpolicy="no-referrer" class="'+cls+'" data-cover="'+esc(parent.id)+'" '+(src?'src="'+esc(src)+'"':'')+' alt="">'
}
const renderedCovers=new Map()
function observeCovers(){
  observer.disconnect()
  renderedCovers.clear()
  for(const img of document.querySelectorAll('img[data-cover]')){
    const id=img.dataset.cover
    if(!renderedCovers.has(id))renderedCovers.set(id,[])
    renderedCovers.get(id).push(img)
    if(!img.hasAttribute('src'))observer.observe(img)
  }
  for(const queue of [coverQueue,fallbackQueue]){
    for(const [key,task] of queue)if(!task.img.isConnected)queue.delete(key)
  }
}
const observer=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){
    observer.unobserve(entry.target)
    queueCover(entry.target)
  }
},{rootMargin:'120px'})
document.addEventListener('error',event=>{
  const img=event.target
  if(!img.dataset?.cover)return
  if(img.src.startsWith('data:')){
    const id=img.dataset.cover
    const key=lib.selected+'|'+id+'|'+(itemMap.get(id)?.logo||'')
    posterMemory.delete(key);missed.set(key,Date.now()+60000)
    img.removeAttribute('src');return
  }
  const url=img.getAttribute('src')
  const id=img.dataset.cover,source=lib.selected
  if(!img.isConnected)return
  if(url&&img.dataset.retry!==url){
    img.dataset.retry=url
    setTimeout(()=>{
      if(img.isConnected&&source===lib.selected&&img.dataset.cover===id&&img.getAttribute('src')===url&&!img.naturalWidth){
        img.removeAttribute('src')
        img.dataset.retry=url.replace(/&amp;/gi,'&')
        if(img.dataset.retry!==url)unavailable.add(url)
        img.src=img.dataset.retry
      }
    },1800)
    return
  }
  unavailable.add(url)
  unavailable.add(img.src)
  img.removeAttribute('src')
  if(ios)queueCover(img,true)
  else observer.observe(img)
},true)
const posterTasks=new Map(),posterMemory=new Map(),missed=new Map()
window.posterResult=(key,bytes)=>{
  const task=posterTasks.get(key)
  if(!task)return
  clearTimeout(task.timer)
  posterTasks.delete(key)
  if(bytes){
    const src='data:image/jpeg;base64,'+bytes
    posterMemory.set(key,src)
    if(posterMemory.size>80)posterMemory.delete(posterMemory.keys().next().value)
    if(task.source===lib.selected)for(const img of renderedCovers.get(task.id)||[])if(img.isConnected)img.src=src
  }else if(task.source===lib.selected){
    missed.set(key,Date.now()+60000)
    if(!retried.has(key)){
      retried.add(key)
      setTimeout(()=>{
        if(task.source!==lib.selected||posterMemory.has(key))return
        missed.delete(key)
        for(const img of document.querySelectorAll('img[data-cover]:not([src])'))if(img.dataset.cover===task.id)observer.observe(img)
      },8000)
    }else if(itemMap.has(task.id)){
      const img=Array.from(document.querySelectorAll('img[data-cover]')).find(el=>el.dataset.cover===task.id)
      const logo=itemMap.get(task.id).logo||''
      const corrected=logo.replace(/&amp;/gi,'&')
      if(img&&corrected!==logo&&/^https?:\/\//i.test(corrected)&&!unavailable.has(corrected)){
        for(const target of document.querySelectorAll('img[data-cover]:not([src])'))if(target.dataset.cover===task.id)target.src=corrected
      }else if(img)queueCover(img,true)
    }
  }
  pumpPosters()
}
function pumpPosters(){
  while(posterTasks.size<4&&coverQueue.size){
    const task=coverQueue.values().next().value
    const {key,id,img,source}=task
    coverQueue.delete(key)
    if(!img.isConnected||source!==lib.selected)continue
    posterTasks.set(key,task)
    task.timer=setTimeout(()=>posterResult(key,''),25000)
    send('poster',id,{key,title:task.title,year:String(task.year||'')})
  }
}
function queueCover(img,fallback=false){
  const x=itemMap.get(img.dataset.cover)
  if(!x||x.kind==='live'||!img.isConnected)return
  if(ios&&!fallback){
    const key=lib.selected+'|'+x.id+'|'+(x.logo||'')
    if(posterMemory.has(key)){
      const src=posterMemory.get(key)
      posterMemory.delete(key);posterMemory.set(key,src)
      img.src=src;return
    }
    if(posterTasks.has(key))return
    if(missed.get(key)>Date.now()){
      if(book.covers?.[x.id]&&!unavailable.has(book.covers[x.id]))img.src=book.covers[x.id]
      return
    }
    coverQueue.set(key,{key,id:x.id,title:x.title,year:x.year,source:lib.selected,img})
    pumpPosters();return
  }
  const cached=book.covers?.[x.id]
  if(cached&&!unavailable.has(cached)){img.src=cached;return}
  const key=lib.selected+'|'+x.id
  if(unavailable.has(key))return
  if(activeCover?.key===key){
    if(activeCover.completed)fallbackQueue.set(key,{...activeCover,img,completed:false,fallback:true})
    return
  }
  const title=x.kind==='series'?x.title.replace(/\s*[-:]?\s*S\d+E\d+.*$/i,'').trim():x.title
  if(title.length<2||title.length>160||/https?:|@|[?=&/]/i.test(title))return
  fallbackQueue.set(key,{key,id:x.id,title,fallback,year:x.year,series:x.kind==='series',source:lib.selected,img})
  pumpCovers()
}
function pumpCovers(){
  if(activeCover)return
  while(fallbackQueue.size){
    const req=fallbackQueue.values().next().value
    fallbackQueue.delete(req.key)
    if(!req.img.isConnected||req.source!==lib.selected)continue
    activeCover=req
    coverTimeout=setTimeout(()=>window.coverResult(req.key,[]),10000)
    send('artwork',req.key,{title:req.title,series:req.series,de:!!state.de,fallback:req.fallback})
    break
  }
}
window.coverResult=(key,rows)=>{
  if(activeCover?.key!==key)return
  clearTimeout(coverTimeout)
  activeCover.completed=true
  const {source,title,year,series,id}=activeCover
  if(lib.selected===source){
    const url=matchingArt(rows,title,year,series)
    if(url&&!unavailable.has(url)){
      book.covers||={}
      book.covers[id]=url
      if(Object.keys(book.covers).length>600)delete book.covers[Object.keys(book.covers)[0]]
      for(const img of renderedCovers.get(id)||[])if(img.isConnected&&!img.hasAttribute('src'))img.src=url
      deferSave()
    }else if(!rows.length&&!retried.has('lookup|'+key)){
      retried.add('lookup|'+key)
      setTimeout(()=>{
        if(source!==lib.selected)return
        for(const img of document.querySelectorAll('img[data-cover]:not([src])'))if(img.dataset.cover===id)observer.observe(img)
      },9000)
    }else unavailable.add(key)
  }
  setTimeout(()=>{activeCover=null;pumpCovers()},3100)
}
let saveTimer
function deferSave(){clearTimeout(saveTimer);saveTimer=setTimeout(save,300)}
window.playbackClosed=()=>{if(room?.started)disconnect();save();if(!document.activeElement?.matches('input,textarea'))draw()}
function canResume(x){return x.kind!=='live'&&rec(x).position>0&&!watched(x)&&!rec(x).hidden}
function showActions(target){
  const x=itemMap.get(target.dataset.resume)
  if(!x||!canResume(x)||!target.isConnected)return
  preventTapUntil=Date.now()+450
  const modal=document.createElement('dialog')
  modal.className='resume-menu'
  const action=(title,fn)=>{
    const b=document.createElement('button')
    b.className='wide';b.textContent=title
    b.onclick=()=>{modal.close();fn()}
    modal.append(b)
  }
  const heading=document.createElement('h2')
  heading.textContent=x.title
  modal.append(heading)
  action(t('Continue watching','Weiterschauen'),()=>play(x))
  action(t('Play from beginning','Von Anfang an abspielen'),()=>{patch(x,{position:0,done:false});play(x)})
  action(t('Mark as watched','Als gesehen markieren'),()=>{patch(x,{done:true,position:0});save();draw()})
  action(t('Remove from Continue Watching','Aus „Weiterschauen“ entfernen'),()=>{patch(x,{hidden:true});save();draw()})
  action(t('Cancel','Abbrechen'),()=>{})
  modal.onclose=()=>modal.remove()
  document.body.append(modal)
  modal.showModal()
}
document.addEventListener('pointerdown',e=>{
  clearTimeout(pressTimer)
  const target=e.target.closest('[data-resume]')
  if(!target||!e.isPrimary||e.button!==0)return
  origin=[e.clientX,e.clientY]
  pressTimer=setTimeout(()=>showActions(target),550)
})
document.addEventListener('pointermove',e=>{
  if(origin&&Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>9)clearTimeout(pressTimer)
})
for(const type of ['pointerup','pointercancel','scroll'])document.addEventListener(type,()=>{clearTimeout(pressTimer);origin=null},true)
document.addEventListener('contextmenu',e=>{
  const target=e.target.closest('[data-resume]')
  if(target){e.preventDefault();clearTimeout(pressTimer);if(!document.querySelector('.resume-menu'))showActions(target)}
})
const loadedSeries=new Set()
function ensureEpisodes(){
  if(page!=='detail')return
  const item=itemMap.get(param)
  if(!item?.meta.seriesID||lib.loading||loadedSeries.has(item.id))return
  const key=lib.selected+'|'+item.id
  if(requestedSeries===key)return
  requestedSeries=key
  send('episodes',item.id)
}
function nowPlaying(id){
  const x=itemMap.get(id)
  if(!x)return ''
  const time=Date.now()
  return programmes(x).find(p=>p.start<=time&&p.end>time)?.title||''
}
window.tuned=id=>{
  const x=itemMap.get(id)
  if(x){patch(x,{time:Date.now()});deferSave()}
  return nowPlaying(id)
}

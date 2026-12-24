'use strict'
let sleepUntil=0,toastTimer,drag,swipeNote
window.sleepChange=until=>{
  sleepUntil=until
  if(autoNext&&!until)cancel()
  updateClock()
}
function updateClock(){
  const el=document.querySelector('#clock')
  if(!el)return
  const n=Math.ceil((sleepUntil-Date.now())/1000)
  el.hidden=!(n>0)
  if(n>0)el.textContent='☾ '+Math.floor(n/60)+':'+String(n%60).padStart(2,'0')+' ×'
  else if(sleepUntil&&autoNext)cancel()
}
setInterval(updateClock,1000)
window.listened=(id,elapsed,stamp)=>{
  const x=itemMap.get(id)
  if(!x||!Number.isFinite(elapsed)||elapsed<=0)return
  patch(x,{seconds:(rec(x).seconds||0)+elapsed,hidden:false,time:stamp})
  book.days||={}
  let from=stamp-elapsed*1000
  while(from<stamp){
    const d=new Date(from),day=book.days[localDay(d)]??={}
    const until=Math.min(stamp,d.setHours(24,0,0,0))
    day[x.kind]=(day[x.kind]||0)+(until-from)/1000
    from=until
  }
  save()
}
function statistics(){
  const today=new Date(),start=new Date(today),days=book.days||{}
  start.setDate(today.getDate()-(today.getDay()+6)%7)
  const total=row=>Object.values(row||{}).reduce((a,b)=>a+b,0)
  const duration=s=>Math.floor(s/3600)+' h '+Math.floor(s%3600/60)+' min '+Math.floor(s%60)+' s'
  const week=Array.from({length:7},(_,i)=>{
    const date=new Date(start);date.setDate(date.getDate()+i)
    return total(days[localDay(date)])
  })
  const month=total(Object.entries(days).filter(([key])=>key.startsWith(localDay(today).slice(0,7))).map(([,v])=>total(v)))
  const tile=(label,n)=>'<div><small>'+label+'</small><br><strong>'+n+'</strong></div>'
  const times=Object.values(days)
  const historical=Object.values(book.records).reduce((sum,r)=>sum+(r.seconds||0),0)
  const legacy=Math.max(0,historical-total(times.map(total)))
  const counts=Object.entries(book.records).filter(([,r])=>r.done)
  return (legacy>1?'<p>'+t('Earlier estimate, excluded from measured time','Frühere Schätzung, nicht in der Messung enthalten')+' · '+duration(legacy)+'</p>':'')+'<div class="metrics">'+tile(t('Total','Gesamt'),duration(total(times.map(total))))+
    tile(t('Today','Heute'),duration(total(days[localDay(today)])))+tile(t('This week','Diese Woche'),duration(total(week)))+
    tile(t('This month','Dieser Monat'),duration(month))+
    Object.entries(kinds()).map(([k,label])=>tile(label,duration(total(times.map(v=>v[k]||0))))).join('')+
    tile(t('Watched films','Gesehene Filme'),counts.filter(([id])=>itemMap.get(id)?.kind==='movies').length)+
    tile(t('Watched episodes','Gesehene Folgen'),counts.filter(([id])=>itemMap.get(id)?.kind==='series'&&!itemMap.get(id).meta.seriesID).length)+'</div>'+
    '<div class="chart">'+week.map((v,i)=>'<div title="'+duration(v)+'"><small>'+Math.floor(v/60)+'m</small><i style="height:'+Math.round(100*v/Math.max(1,...week))+'px"></i>'+t('Mon Tue Wed Thu Fri Sat Sun','Mo Di Mi Do Fr Sa So').split(' ')[i]+'</div>').join('')+'</div>'
}
function totals(xs){
  const series=new Set()
  let live=0,movies=0
  for(const x of xs){
    if(x.kind==='live')live++
    if(x.kind==='movies')movies++
    if(x.kind==='series'&&!x.meta.parentID)series.add(x.meta.seriesID?x.id:x.show)
  }
  return {live,movies,series:series.size}
}
function numbers(counts,added){
  if(!counts)return ''
  return ['live','movies','series'].map(k=>'<div class="count">'+(k==='live'?t('TV channels','TV-Sender'):kinds()[k])+': '+counts[k].toLocaleString(state.de?'de-DE':'en-GB')+
    (added?'<span class="'+(added[k]?'gain':'')+'">+'+added[k]+'</span>':'')+'</div>').join('')
}
function summary(n,now=false){
  const time=now?t('Just now','Gerade eben'):new Date(n.time).toLocaleString(state.de?'de-DE':'en-GB')
  if(!n.counts)return time+' · '+esc(news(n))
  return '<strong>'+t('Playlist updated successfully','Playlist erfolgreich aktualisiert')+'</strong><p>'+esc(n.source)+' · '+time+'</p>'+
    numbers(n.counts,n.added)+'<p>✓ '+t('All content is up to date.','Alle Inhalte sind auf dem neuesten Stand.')+'</p>'
}
function notifyImport(fresh,prior){
  const added=totals(fresh)
  if(prior)added.series=new Set(fresh.filter(x=>x.kind==='series'&&!x.meta.parentID&&!prior.has(x.meta.seriesID?x.id:x.show)).map(x=>x.meta.seriesID?x.id:x.show)).size
  const n={source:lib.sources.find(x=>x.id===lib.selected)?.name,time:Date.now(),counts:book.counts,added}
  state.notes.unshift(n)
  document.querySelector('#toast')?.remove()
  const toast=document.createElement('aside')
  toast.id='toast';toast.role='status';toast.innerHTML=summary(n,true);document.body.append(toast)
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.remove(),5500)
}
function deleteNote(n){
  state.notes=state.notes.filter(x=>x!==n)
  save();draw()
}
function centre(){
  return button(t('Mark all as read','Alle als gelesen markieren'),()=>{state.notes.forEach(n=>n.read=true);save();draw()},'wide')+
    state.notes.map((n,i)=>'<article data-note="'+i+'">'+button((n.read?'':'● ')+summary(n),()=>{n.read=true;save();go('note',n)},n.read?'wide':'wide on')+
      button(t('Delete','Löschen'),()=>deleteNote(n),'link')+'</article>').join('')
}
function stars(){
  const rank=new Map((book.favouriteOrder||[]).map((id,i)=>[id,i]))
  return items.filter(x=>x.kind==='live'&&fav(x)).sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity))
}
function moveStar(from,to){
  const ids=stars().map(x=>x.id)
  if(from===to||from<0||to<0||to>=ids.length)return
  ids.splice(to,0,ids.splice(from,1)[0])
  const active=new Set(ids)
  book.favouriteOrder=ids.concat((book.favouriteOrder||[]).filter(id=>!active.has(id)))
  save();draw()
}
function favourites(){
  const rows=stars()
  if(!rows.length)return ''
  return '<h2>'+t('Favourite Channels','Lieblingssender')+'</h2>'+rows.map((x,i)=>'<div class="station" data-star="'+i+'">'+
    '<button class="grip" aria-label="'+t('Move','Verschieben')+'">☰</button>'+button(image(x)+esc(x.name),()=>play(x),'stationPlay')+
    button('★',()=>{patch(x,{fav:false});save();draw()},'link')+'</div>').join('')
}
document.addEventListener('keydown',e=>{
  if(e.target.matches('.grip')&&['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault()
    const i=+e.target.parentElement.dataset.star,j=i+(e.key==='ArrowUp'?-1:1)
    moveStar(i,j);document.querySelectorAll('.grip')[j]?.focus()
  }
})
document.addEventListener('pointerdown',e=>{
  const note=e.target.closest('[data-note]')
  if(note)swipeNote={x:e.clientX,y:e.clientY,n:state.notes[note.dataset.note]}
  if(!e.target.matches('.grip'))return
  const row=e.target.parentElement
  e.target.setPointerCapture(e.pointerId)
  drag={from:+row.dataset.star,row,timer:setTimeout(()=>row.classList.add('lifting'),400)}
})
document.addEventListener('pointermove',e=>{
  if(!drag?.row.classList.contains('lifting'))return
  if(e.clientY<65||e.clientY>innerHeight-100)scrollBy(0,e.clientY<65?-16:16)
  const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-star]')
  if(row){drag.target?.classList.remove('drop');drag.target=row;row.classList.add('drop')}
})
for(const type of ['pointerup','pointercancel'])document.addEventListener(type,e=>{
  if(type==='pointerup'&&swipeNote&&Math.abs(e.clientX-swipeNote.x)>70&&Math.abs(e.clientY-swipeNote.y)<35)deleteNote(swipeNote.n)
  swipeNote=null
  if(!drag)return
  clearTimeout(drag.timer);drag.row.classList.remove('lifting');drag.target?.classList.remove('drop')
  if(type==='pointerup'&&drag.target)moveStar(drag.from,+drag.target.dataset.star)
  drag=null
})
function searchBox(){
  return '<div class="line"><input type="search" class="find" id="query" placeholder="'+t('Search Movies, Series, Live TV…','Filme, Serien, Live TV suchen…')+'">'+
    button('×',()=>{const q=document.querySelector('#query');q.value="";q.dispatchEvent(new Event("input",{bubbles:true}));q.focus()})+'</div><div id="results"></div>'
}
function searchNow(q){
  const out=document.querySelector('#results')
  if(!out)return false
  document.querySelector('#browse').hidden=!!q
  if(!out.dataset.actions)out.dataset.actions=String(actions.length)
  actions.length=Number(out.dataset.actions)
  const kind=page==='Home'?'':param
  const rows=q?rankedSearch(items,q,kind):[]
  const sections=Object.entries(kinds()).filter(([k])=>!kind||k===kind)
  sections.sort(([a],[b])=>Number(rows[0]?.kind===b)-Number(rows[0]?.kind===a))
  out.innerHTML=q?sections.map(([k,label])=>shelf(label,rows.filter(x=>x.kind===k),false,false,true)).join(''):''
  if(q&&!rows.length)out.insertAdjacentHTML('beforeend',lib.error||lib.warning||lib.loading?importStatus():t('No entries','Keine Einträge'))
  observeCovers()
  return true
}

const seriesKey=x=>x.meta.parentID||(x.meta.seriesID?x.id:JSON.stringify([x.group,searchKey(x.show)]))
function episodeGroups(xs){
  const groups=new Map()
  for(const x of xs){
    if(x.meta.seriesID||watched(x))continue
    const key=seriesKey(x)
    if(book.episodeBatches?.[key]&&rec(x).added!==book.episodeBatches[key])continue
    const row=groups.get(key)||{parent:itemMap.get(key)||x,episodes:[],date:0}
    const date=Number(rec(x).added)||Number(x.meta.added||0)*1000
    row.date=Math.max(row.date,date)
    row.episodes.push(x);groups.set(key,row)
  }
  return Array.from(groups.values()).sort((a,b)=>b.date-a.date).map(({parent,episodes})=>{
    episodes.sort((a,b)=>Number(b.meta.added||0)-Number(a.meta.added||0))
    const seasons=new Set(episodes.map(e=>e.season))
    const n=episodes.length
    const badge=(seasons.size===1?'S'+episodes[0].season+' · ':'')+n+' '+(n===1?t('new episode','neue Folge'):t('new episodes','neue Folgen'))
    return {...parent,title:parent.meta.seriesID?parent.title:parent.show,badge,focusSeason:episodes[0].season}
  })
}
let seenKind='',seenOrder='date'
function watchedPanel(all=false){
  const shows=new Map(),rows=[]
  for(const x of items){
    if(x.kind==='live'||seenKind&&seenKind!==x.kind)continue
    if(x.kind==='movies'){
      if(watched(x))rows.push({x,entries:[x],time:rec(x).time||0,title:x.title})
      continue
    }
    const key=seriesKey(x)
    const group=shows.get(key)||{x:itemMap.get(key)||x,entries:[],time:0}
    group.entries.push(x)
    group.time=Math.max(group.time,rec(x).time||0)
    shows.set(key,group)
  }
  for(const group of shows.values()){
    if(!group.entries.some(watched))continue
    const eps=group.entries.filter(x=>!x.meta.seriesID)
    const seasons=new Map()
    for(const ep of eps)seasons.set(ep.season,(seasons.get(ep.season)??true)&&watched(ep))
    group.progress=[...seasons.values()].filter(Boolean).length+'/'+seasons.size+t(' seasons',' Staffeln')+' · '+eps.filter(watched).length+'/'+eps.length+t(' episodes',' Folgen')
    group.title=group.x.meta.seriesID?group.x.title:group.x.show
    rows.push(group)
  }
  rows.sort((a,b)=>(seenOrder==='date'?b.time-a.time:0)||a.title.localeCompare(b.title,state.de?'de':'en-GB'))
  const choose=(k,label)=>button(label,()=>{seenKind=k;limit=60;draw()},seenKind===k?'on':'')
  return '<div class="line"><h2>'+t('Watched titles','Gesehene Titel')+'</h2>'+
    (all?'':button(t('View All','Alle anzeigen'),()=>go('seen'),'link'))+'</div>'+
    '<div class="row">'+choose('',t('All','Alle'))+choose('movies',kinds().movies)+choose('series',kinds().series)+
    button(seenOrder==='date'?t('Date ↓','Datum ↓'):'A–Z',()=>{seenOrder=seenOrder==='date'?'alpha':'date';draw()})+'</div>'+
    rows.slice(0,all?limit:5).map(({x,title,time,entries,progress})=>'<section class="seen">'+
      button(image(x)+esc(title)+(x.year?' · '+esc(x.year):'')+'<small>'+(time?new Date(time).toLocaleDateString(state.de?'de-DE':'en-GB'):'')+' '+(progress||'')+'</small>',()=>go('detail',x.id),'seenTitle')+
      button(t('Mark unwatched','Als ungesehen markieren'),()=>{for(const entry of entries)patch(entry,{done:false});save();draw()},'link')+'</section>').join('')+
    (all&&rows.length>limit?button(t('More','Mehr'),()=>{limit+=60;draw()},'wide'):'')
}

'use strict'
const main=document.querySelector('main'),nav=document.querySelector('nav')
const ios=!!window.webkit?.messageHandlers?.native
function send(op,value='',extra={}){
  const data={op,value,...extra}
  if(ios)window.webkit.messageHandlers.native.postMessage(data)
  else window.Native?.post(JSON.stringify(data))
}
let itemMap=new Map()
let state={},lib={sources:[],items:[]},items=[],book={},page='Home',param,stack=[],actions=[],filter='',limit=60
let autoTimer,autoNext,seconds,updated=Date.now()
const t=(en,de)=>state.de?de:en
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const colours=['#f5a1be','#c3d4ea','#e4c170','#80d7bd','#96acf9','#e49fc2','#77cbe9','#bc9ef4','#de867f','#bbc48b','#efac76','#a2e8ef','#d6d4da','#b0a7ee']
const bases=['#0a1a31','#263242','#30261b','#072e32','#132853','#361b32','#103345','#28194a','#381720','#1f3025','#402519','#133439','#292b36','#191e44']
const tabs=()=>['Home',t('Watchlist','Merkliste'),t('Suggestions','Vorschläge'),t('Settings','Einstellungen')]
const kinds=()=>({movies:t('Movies','Filme'),series:t('Series','Serien'),live:'Live TV'})
const settings=()=>['Playlists',t('Colors & Design','Farben & Design'),t('Language','Sprache'),'Player','Live TV','Watch Together',t('Notifications','Mitteilungen'),t('Personalisation','Personalisierung'),t('Watch Statistics','Sehstatistik'),t('Storage & Backup','Speicher & Backup'),t('About','Über')]
function save(){send('save',JSON.stringify(state))}
function set(key,v){state[key]=v;save();draw()}
const emptyRecord=Object.freeze({})
function rec(x){return book.records[x.id]||emptyRecord}
let homeIndex
function patch(x,v){if(v.added)homeIndex=null;book.records[x.id]={...rec(x),...v}}
function fav(x){return rec(x).fav??x.fav}
function watched(x){return !!rec(x).done}
function historyOf(xs){return xs.filter(x=>rec(x).time).sort((a,b)=>rec(b).time-rec(a).time)}
function recent(xs){return [...xs].sort((a,b)=>(rec(b).added||0)-(rec(a).added||0)||String(b.meta.release||b.meta.year||'').localeCompare(a.meta.release||a.meta.year||''))}
function suggested(xs,seed){
  const groups=new Set(historyOf(items).slice(0,20).map(x=>x.group))
  return xs.filter(x=>!watched(x)&&x!==seed&&(!seed||x.group===seed.group))
    .sort((a,b)=>Number(groups.has(b.group))-Number(groups.has(a.group)))
}
function news(n){
  return [n.n+t(' new entries',' neue Einträge'),
    n.episodes&&n.episodes+t(' episodes',' Folgen'),
    n.seasons&&n.seasons+t(' seasons',' Staffeln'),
    n.sequels&&n.sequels+t(' sequels',' Fortsetzungen')].filter(Boolean).join(' · ')
}
window.boot=data=>{
  state=JSON.parse(data)
  state.books||={}
  state.notes||=[]
  updates240.start()
}
window.library=data=>{
  if(lib.selected!==data.selected){
    if(autoNext)cancel()
    if(lib.selected){page='Home';param=null;filter='';stack=[]}
    seenKind=''
  }
  homeIndex=null
  lib=data
  items=indexItems(lib.items)
  itemMap=new Map(items.map(x=>[x.id,x]))
  book=state.books[lib.selected]??={records:{}}
  if(!lib.loading&&!lib.error&&items.length){
    requestedSeries=""
    loadedSeries.clear()
    if(lib.stage==='get_series_info'){
      for(const row of items)if(row.meta.parentID)loadedSeries.add(row.meta.parentID)
    }
    updated=Date.now()
    if(lib.stage==='restore'&&book.counts&&book.ids?.length){
      draw()
      performance.mark('catalogue-visible')
      return
    }
    const previousIDs=book.ids
    const fresh=reconcile(book,items.filter(x=>!x.meta.parentID))
    const prior=book.shows?new Set(book.shows):null
    book.counts=totals(items)
    book.shows=[...new Set(items.filter(x=>x.kind==='series'&&!x.meta.parentID).map(x=>x.meta.seriesID?x.id:x.show))]
    if(lib.stage&& !['restore','get_series_info'].includes(lib.stage)&&!lib.warning)notifyImport(previousIDs?.length?fresh:items,prior)
    if(fresh.length&&!lib.warning&&lib.stage!=='restore'){
      const now=Date.now()
      for(const x of fresh)patch(x,{added:now})
      if(fresh.length&&state.notify!==false){
        const note={...additions(items,fresh),time:now}
        if(!lib.stage)state.notes.unshift(note)
        remind(now+5000,news(note))
      }
    }
    save()
  }
  if(page!=='preset'&&(page!=='settings'||param!==0||!document.activeElement?.matches('input')))draw()
}
window.progress=(id,p,d,end)=>{
  const x=itemMap.get(id)
  if(!x)return
  const r=rec(x)
  if(!end&&p<=0)return
  patch(x,{position:x.kind==='live'||end?0:p,duration:d,time:Date.now(),done:!!end,hidden:false})
  save()
  if(end&&x.kind==='series'&&state.autoplay!==false){
    const eps=episodes(x,items)
    autoNext=eps[eps.indexOf(x)+1]
    if(autoNext){
      clearInterval(autoTimer);seconds=5
      autoTimer=setInterval(()=>{if(sleepUntil&&Date.now()>=sleepUntil){cancel();return}if(--seconds===0){const next=autoNext;cancel();play(next)}else draw()},1000)
    }
  }
  if(end)draw()
}
function cancel(){clearInterval(autoTimer);autoNext=null;draw()}
function following(x){
  if(x?.kind!=='series')return
  const eps=episodes(x,items)
  const index=eps.findIndex(y=>y.id===x.id)
  return index<0?undefined:eps[index+1]
}
window.nextEpisode=id=>{const next=following(itemMap.get(id));if(next)play(next)}
function play(x){
  lastSample=null
  if(autoNext)cancel()
  if(x.meta.seriesID){go('detail',x.id);return}
  send('play',x.id,{favourites:x.kind==='live'?stars().map(y=>y.id):[],title:x.title,programme:x.kind==='live'?nowPlaying(x.id):'',next:!!following(x),intro:Number(x.meta.intro)||0,recap:Number(x.meta.recap)||0,position:room?0:Math.floor(rec(x).position||0),de:!!state.de})
}
// Keep only view state in memory. Results still come from the normal search.
const searchViews=new Map()
function rememberSearchView(){
  const out=main.querySelector('#results')
  if(!out?.dataset.scope)return
  const query=main.querySelector('#query')?.value
  if(!query){searchViews.delete(out.dataset.scope);return}
  searchViews.set(out.dataset.scope,{query,y:scrollY,left:Array.from(out.querySelectorAll('.row'),row=>row.scrollLeft)})
}
function go(next,p,reset=false){
  if(page==='list'||page==='kind')send('preview','',{ids:[]})
  if(reset)stack=[]
  else stack.push([page,param,filter,limit,scrollY])
  if(next==='detail'){chosenSeason=null;requestedSeries=''}
  page=next;param=p;filter='';limit=60;draw();if(!main.querySelector('#results')||!main.querySelector('#query')?.value)scrollTo(0,0)

}
window.backPage=()=>{
  send('preview','',{ids:[]})
  const [a,b,c,d,y]=stack.pop()||['Home',null,'',60,0]
  page=a;param=b;filter=c;limit=d;draw();scrollTo(0,y)
}
function button(label,fn,cls=''){return '<button class="'+cls+'" data-action="'+(actions.push(fn)-1)+'">'+label+'</button>'}
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(b&&b.dataset.resume&&Date.now()<preventTapUntil)return
  if(b)actions[b.dataset.action]?.()
})
function continueRows(history){
  const seen=new Set(),out=[],need=new Map()
  const keyOf=x=>x.meta.parentID||'name:'+fold(x.show)
  for(const x of history){
    if(x.kind==='movies'){if(canResume(x))out.push(x);continue}
    if(x.kind!=='series'||x.meta.seriesID)continue
    const key=keyOf(x)
    if(seen.has(key))continue
    seen.add(key)
    if(rec(x).hidden)continue
    if(canResume(x)){out.push(x);continue}
    if(!watched(x))continue
    need.set(key,{x,index:out.length})
    out.push(null)
  }
  if(need.size)for(const y of items){
    if(y.kind!=='series'||y.meta.seriesID)continue
    const target=need.get(keyOf(y))
    if(!target||watched(y)||rec(y).hidden)continue
    const {x,index}=target,next=out[index]
    if(y.season<x.season||y.season===x.season&&y.ep<=x.ep)continue
    if(!next||y.season<next.season||y.season===next.season&&y.ep<next.ep)out[index]=y
  }
  return out.filter(Boolean)
}
function tile(x,resume=false){
  const r=rec(x)
  const label=esc(x.title)+(resume&&x.kind==='series'?'<small>S'+String(x.season).padStart(2,'0')+' · E'+String(x.ep).padStart(2,'0')+'</small>':'')+(x.year?'<small>'+esc(x.year)+'</small>':'')
  const markup=button('<div class="cover">'+image(x)+(x.badge?'<span class="episodeBadge">'+esc(x.badge)+'</span>':'')+'</div>'+(r.done?'✅ ':'')+(fav(x)?'★ ':'')+label+(r.position&&r.duration?'<progress value="'+r.position+'" max="'+r.duration+'"></progress>':''),()=>{if(resume)return play(x);go('detail',x.id);if(x.focusSeason){chosenSeason=x.focusSeason;draw()}},'tile')
  return resume?markup.replace('<button ','<button data-resume="'+esc(x.id)+'" '):markup
}
function grid(xs){
  return '<div class="grid">'+xs.slice(0,limit).map(x=>tile(x,page==='list'&&param.resume)).join('')+'</div>'+(xs.length>limit?button(t('More','Mehr'),()=>{limit+=60;draw()},'wide'):'')+(!xs.length?'<p>'+t('No entries','Keine Einträge')+'</p>':'')
}
function shelf(title,xs,category=false,resume=false,searchResults=false){
  if(!xs.length)return searchResults?'<div class="line"><h2>'+esc(title)+' (0)</h2></div>':''
  return '<div class="line"><h2>'+esc(title)+(searchResults?' ('+xs.length+')':'')+'</h2>'+button((category?xs.length:t('View All','Alle anzeigen'))+' ›',()=>category&&xs[0].kind==='live'?play(xs[0]):go('list',{title,resume,searchResults,searchKind:category||searchResults?xs[0].kind:null,grouped:!searchResults&&!!xs[0].badge,ids:xs.map(x=>x.id)}),'link')+'</div><div class="row">'+(searchResults&&xs[0].kind==='live'?xs:xs.slice(0,16)).map(x=>tile(x,resume)).join('')+'</div>'
}
function picker(){
  return '<div class="line">'+(lib.sources.length?'<select id="playlist">'+lib.sources.map(s=>'<option value="'+esc(s.id)+'" '+(s.id===lib.selected?'selected':'')+'>'+esc(s.name)+'</option>').join('')+'</select>'+button('↻',()=>send('update',lib.selected)):button(t('Add playlist','Playlist hinzufügen'),()=>go('settings',0),'wide metal'))+button('＋',()=>go('settings',0))+'</div>'
}
function home(){
  if(!homeIndex||homeIndex.rows!==items){
    const m=[],s=[],l=[]
    for(const x of items)(x.kind==='movies'?m:x.kind==='series'?s:l).push(x)
    homeIndex={rows:items,m:recent(m),s:recent(s),l}
  }
  const {m,s,l}=homeIndex
  const h=historyOf(items)
  return (currentCover()>=0?'':bannerImage(state.banner,'featured'))+picker()+
    searchBox()+'<div id="browse">'+
    mediaMenu()+
    shelf(t('Continue Watching','Weiterschauen'),continueRows(h),false,true)+
    shelf(t('New Movies','Neue Filme'),m)+shelf(t('New Series','Neue Serien'),unique(s,x=>x.show))+
    shelf(t('New Episodes','Neue Folgen'),episodeGroups(s))+
    (state.personal===false?'':shelf(t('Recommended for You','Für dich empfohlen'),homePicks(m,s)))+
    favourites()+'</div>'
}
function search(xs,title=''){
  const results=filter?(param?.searchKind?rankedSearch(items,filter,param.searchKind):rankedSearch(xs,filter)):xs
  const heading=title?'<h1>'+esc(title)+(param.searchResults||filter&&param.searchKind?' ('+results.length+')':'')+'</h1>':''
  return heading+'<input id="query" type="search" placeholder="'+t('Search','Suche')+'" value="'+esc(filter)+'">'+grid(results)
}
function catalogue(){
  return searchBox()+'<div id="browse">'+catalogueRows()+'</div>'
}
function catalogueRows(){
  const xs=items.filter(x=>x.kind===param&&!x.meta.parentID)
  const opts=[t('All','Alle'),param==='live'?t('Favourite Channels','Lieblingssender'):tabs()[1]]
  if(param!=='live')opts.push(t('New','Neu'),t('History','Verlauf'))
  let html='<h1>'+kinds()[param]+'</h1><div class="row">'+opts.map((a,i)=>button(a,()=>{filter=i;draw()},i===Number(filter)?'on':'')).join('')+'</div>'
  if(filter===1&&param==="live")return html+favourites()
  if(filter)return html+grid([[],xs.filter(fav),recent(xs),historyOf(xs)][filter])
  const groups=new Map()
  for(const x of xs){if(!groups.has(x.group))groups.set(x.group,[]);groups.get(x.group).push(x)}
  return html+[...groups].slice(0,limit).map(([name,list])=>shelf(name,list,true)).join('')+
    (groups.size>limit?button(t('More','Mehr'),()=>{limit+=60;draw()}):'')
}
function detail(){
  const x=items.find(a=>a.id===param)
  if(!x)return home()
  const m=x.meta
  const eps=x.kind==='series'?episodes(x,items):[]
  const seasons=[...new Set(eps.map(e=>e.season))]
  if(seasons.length&&!seasons.includes(chosenSeason)){
    chosenSeason=x.meta.parentID?x.season:historyOf(eps).find(canResume)?.season??seasons[0]
  }
  const inSeason=eps.filter(e=>e.season===chosenSeason)
  const first=m.seriesID?(historyOf(inSeason).find(canResume)||inSeason[0]):x
  let html=image(x,'detail')+'<h1>'+esc(x.title)+'</h1><b>'+esc([x.group,x.year,x.quality,m.release!==x.year?m.release:''].filter(Boolean).join(' · '))+'</b>'+(x.kind==='live'?'<p>'+esc([m.plot,m.cast,m.director].filter(Boolean).join(' · '))+'</p>':germanInfo(x))+
    (first?button('▶ '+(rec(first).position?t('Resume','Fortsetzen'):t('Play','Abspielen')),()=>play(first),'wide metal'):
      lib.loading||lib.error?'':'<progress></progress>')+
    button((fav(x)?'★ ':'☆ ')+(x.kind==='live'?t('Favourite','Favorit'):tabs()[1]),()=>{patch(x,{fav:!fav(x)});save();draw()})
  if(x.meta.trailer)html+=button('Trailer',()=>send('extra',x.id,{de:!!state.de}))
  if(x.kind==='live')html+=epg(x,true)+catchup(x)+button(t('TV Guide','TV-Programm'),()=>go('guide'),'wide')
  if(x.kind!=='live')html+=button(watched(x)?'✅ '+t('Watched','Gesehen'):t('Unwatched','Ungesehen'),()=>{patch(x,{done:!watched(x),position:0});save();draw()})
  if(x.kind==='series'){
    if(seasons.length){
      html+='<select id="season">'+seasons.map(n=>'<option value="'+n+'" '+(n===chosenSeason?'selected':'')+'>'+t('Season ','Staffel ')+n+'</option>').join('')+'</select>'
    }
    for(const n of seasons.filter(n=>n===chosenSeason)){
      const season=eps.filter(e=>e.season===n),count=season.filter(watched).length
      html+=button(count===season.length?t('Mark unwatched','Als ungesehen markieren'):t('Mark all watched','Alle als gesehen markieren'),()=>{
          season.forEach(e=>patch(e,{done:count!==season.length,position:0}));save();draw()
        },'wide metal seasonAction')+
        shelf(t('Season ','Staffel ')+n+' · '+count+'/'+season.length,season)+
        '<progress value="'+count+'" max="'+season.length+'"></progress>'
    }
  }
  return html+shelf(t('Similar titles','Ähnliche Titel'),suggested(items.filter(a=>a.kind===x.kind&&!a.meta.parentID&&a.id!==x.meta.parentID),x))
}
const value=id=>document.getElementById(id)?.value||''
function playlists(){
  return presetBar(true)+picker()+lib.sources.map(s=>'<div class="line"><strong>'+esc(s.name)+'</strong>'+button(t('Delete','Löschen'),()=>go('delete',s),'link')+'</div>'+numbers(state.books[s.id]?.counts)).join('')+
    (lib.selected?'<h2>'+t('Stream limit','Stream-Limit')+' · '+(book.active??'–')+' '+t('active','aktiv')+'</h2><input id="max" type="number" min="1" value="'+esc(book.max)+'"><h2>'+t('Expiry','Ablaufdatum')+'</h2><input id="expiry" type="date" value="'+esc(book.expiry)+'">'+(book.expiry?remaining(book.expiry)+t(' days',' Tage'):'')+checkButton():'')+
    '<h2>'+t('Add playlist','Playlist hinzufügen')+'</h2><select id="kind"><option value="link">M3U / M3U8</option><option value="provider">Xtream Codes</option><option value="direct">Direct</option></select>'+
    '<input id="name" placeholder="Name"><input id="address" type="url" autocomplete="off" placeholder="https://"><div id="auth" hidden><input id="user" placeholder="'+t('Username','Benutzername')+'"><input id="pass" type="password" placeholder="'+t('Password','Passwort')+'"></div><p id="validation"></p>'+
    button(t('Save','Speichern'),()=>{
      const kind=value('kind'),name=value('name').trim(),user=value('user'),pass=value('pass'),url=value('address').trim()
      if(!name||!/^https:\/\/[^/\s]+/i.test(url)||kind==='provider'&&(!user||!pass)){
        document.querySelector('#validation').textContent=t('Check name, HTTPS URL and credentials','Name, HTTPS-Adresse und Zugangsdaten prüfen');return
      }
      send('add',url,{name,kind,user,pass});go('Home',null,true)
    },'wide metal')+button(t('Import file','Datei importieren'),()=>send('file'),'wide')
}
function toggle(label,key){return button(label+' · '+(state[key]===false?t('Off','Aus'):t('On','An')),()=>set(key,state[key]===false),'wide')}
function settingsPanel(){
  switch(param){
    case 0:return playlists()
    case 1:return designPanel()
    case 2:return button('English (UK)',()=>set('de',false),'wide')+button('Deutsch',()=>set('de',true),'wide')
    case 3:return toggle(t('Autoplay next episode','Nächste Folge automatisch starten'),'autoplay')
    case 4:return television()
    case 5:return together()
    case 6:return '<p>'+t('Public holidays','Feiertage')+'</p><input id="holidays" placeholder="YYYY-MM-DD, …" value="'+esc(state.holidays)+'">'+toggle(t('New content','Neue Inhalte'),'notify')+button(t('Notification centre','Mitteilungen'),()=>go('notes'),'wide')
    case 7:return toggle(t('Recommendations','Empfehlungen'),'personal')
    case 8:return statistics()+watchedPanel()
    case 9:return storage()
    case 10:return '<p>MancStream V2 · '+t('Use only sources you are authorised to access.','Nur berechtigte Quellen verwenden.')+'</p>'+(ios?button('Classic iOS',()=>send('classic')):'')
    default:return '<p>'+t('Server configuration required','Serverkonfiguration erforderlich')+'</p>'
  }
}
function content(){
  switch(page){
    case 'shelf':return libraryPage()
    case 'media':return mediaPage(param)
    case 'seen':return watchedPanel(true)
    case 'guide':return guideList()
    case 'Home':return home()
    case 'preset':return presetEditor(param)
    case 'settings':return '<h1>'+settings()[param]+'</h1>'+settingsPanel()
    case 'menu':return '<h1>'+tabs()[3]+'</h1>'+settings().map((s,i)=>button(s+' ›',()=>go('settings',i),'wide')).join('')+button(t('Library access','Bibliothekszugang')+' ›',()=>go('shelf','access'),'wide')
    case 'kind':return catalogue()
    case 'search':return search(items)
    case 'list':{
      const xs=param.resume?continueRows(historyOf(items)):param.grouped?episodeGroups(items.filter(x=>x.kind==='series')):param.ids.map(id=>itemMap.get(id)).filter(x=>x&&(!param.resume||canResume(x)))
      if(xs.length&&xs.every(x=>x.kind==='live'))return liveList(xs)
      return search(xs,param.title)
    }
    case 'detail':return detail()
    case 'watch':return '<h1>'+tabs()[1]+'</h1>'+grid(items.filter(x=>fav(x)&&x.kind!=='live'))+favourites()
    case 'suggest':return '<h1>'+tabs()[2]+'</h1>'+shelf(t('Release Calendar','Veröffentlichungskalender'),items.filter(x=>x.meta.release).sort((a,b)=>a.meta.release.localeCompare(b.meta.release)))+grid(suggested(items))
    case 'delete':return '<h1>'+esc(param.name)+'</h1>'+button(t('Confirm deletion','Löschen bestätigen'),()=>{send('delete',param.id);go('Home',null,true)})
    case 'notes':return centre()
    case 'note':return summary(param)+button(t('Delete','Löschen'),()=>{deleteNote(param);backPage()},'wide')
  }
}
function draw(){
  rememberSearchView()
  const queryScope=JSON.stringify([lib.selected,page,page==='kind'?param:null])
  const savedSearch=searchViews.get(queryScope)
  if(socket&&!inWatch())disconnect()
  if(room?.pending&&!room.local&&loadedSeries.has(room.pending))queueMicrotask(resolveGuest)
  actions=[]
  document.documentElement.lang=state.de?'de':'en-GB'
  applyTheme()
  main.dataset.page=page
  main.innerHTML=topBar()+
    importStatus()+
    (autoNext?button(t('Next episode','Nächste Folge')+' · '+seconds+' · '+t('Cancel','Abbrechen'),cancel,'wide'):'')+content()
  observeCovers()
  updateClock()
  ensureEpisodes()
  nav.innerHTML=tabs().map((s,i)=>{
    const dest=['Home','watch','suggest','menu'][i]
    return button(icon(dest.toLowerCase())+s,()=>go(dest,null,true),page===dest?'on':'')
  }).join('')
  const searchResults=main.querySelector('#results')
  if(searchResults){
    searchResults.dataset.scope=queryScope
    if(savedSearch){
      main.querySelector('#query').value=savedSearch.query
      searchNow(savedSearch.query.trim())
      searchResults.querySelectorAll('.row').forEach((row,i)=>{row.scrollLeft=savedSearch.left[i]||0})
      scrollTo(0,savedSearch.y)
    }
  }
  if(page==='shelf'||libraryBounds)positionLibrary()
}
document.addEventListener('change',e=>{
  const v=e.target.value
  switch(e.target.id){
    case 'season':chosenSeason=Number(v);draw();break
    case 'playlist':send('open',v);go('Home',null,true);break
    case 'kind':document.querySelector('#auth').hidden=v!=='provider';break
    case 'interval':set('hours',Number(v));break
    case 'max':book.max=Math.max(1,Number(v));save();draw();break
    case 'holidays':set('holidays',v);break
    case 'expiry':
      book.expiry=v;save()
      if(v&&remaining(v)>=0)remind(Math.max(Date.now()+5000,new Date(v+'T09:00:00').getTime()-14*86400000),t('Playlist expires ','Playlist läuft ab ')+v)
      draw();break
  }
})
document.addEventListener('input',e=>{
  if(e.target.id==='query'){
    if(searchNow(e.target.value.trim()))return
    filter=e.target.value;limit=60
    const pos=e.target.selectionStart
    draw()
    const field=document.querySelector('#query')
    field.focus();field.setSelectionRange(pos,pos)
  }
})

let socket,room,connection='',lastSample,watchQuery='',watchParent='',watchTimeout
const inWatch=()=>page==='settings'&&param===5
function watchOptions(){
  const q=fold(watchQuery.trim()), out=[]
  for(const x of items){
    if(x.kind==='live'||x.meta.parentID||!x.search.includes(q))continue
    out.push('<option value="'+esc(x.id)+'"'+(watchParent===x.id?' selected':'')+'>'+esc(x.name)+'</option>')
    if(out.length===100)break
  }
  return out.join('')
}
function together(){
  if(socket)return '<b>'+esc(connection)+'</b>'+
    (room?.role==='host'&&!room.started?'<p>'+t('Valid for 15 minutes. Playback starts when your guest joins.','15 Minuten gültig. Die Wiedergabe startet beim Beitritt.')+'</p>'+
      '<input readonly id="invite" value="'+room.code+'">'+button(t('Copy code','Code kopieren'),copyInvite,'wide'):'')+
    button(t('Leave','Verlassen'),()=>disconnect(),'wide')
  const parent=itemMap.get(watchParent)
  return '<b>'+esc(connection)+'</b><h2>'+t('Host','Gastgeber')+'</h2>'+
    '<input id="watchQuery" placeholder="'+t('Find a movie or series','Film oder Serie suchen')+'" value="'+esc(watchQuery)+'">'+
    '<select id="watchTitle"><option value="">'+t('Choose title','Titel auswählen')+'</option>'+watchOptions()+'</select>'+
    (parent?.meta.seriesID?'<select id="watchEpisode">'+episodes(parent,items).map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('')+'</select>':'')+
    button(t('Start','Starten'),hostWatch,'wide metal')+
    '<h2>'+t('Invitation','Einladung')+'</h2><input id="code" inputmode="numeric" placeholder="000000">'+
    button(t('Join','Beitreten'),()=>connectWatch(value('code')),'wide')
}
async function copyInvite(){
  const el=document.getElementById('invite')
  el.select();el.setSelectionRange(0,6)
  try{await navigator.clipboard.writeText(el.value)}catch{document.execCommand('copy')}
}
document.addEventListener('input',e=>{
  if(e.target.id!=='watchQuery')return
  watchQuery=e.target.value;watchParent=''
  document.getElementById('watchTitle').innerHTML='<option value="">'+t('Choose title','Titel auswählen')+'</option>'+watchOptions()
  document.getElementById('watchEpisode')?.remove()
})
document.addEventListener('change',e=>{
  if(e.target.id!=='watchTitle')return
  watchParent=e.target.value;connection=''
  const x=itemMap.get(watchParent)
  if(x?.meta.seriesID&&!loadedSeries.has(x.id))send('episodes',x.id)
  draw()
})
function watchMedia(x){
  const series=x.kind==='series', base=itemMap.get(x.meta.parentID)||x
  return {kind:x.kind,title:searchKey(series&&!base.meta.seriesID?x.show:base.title),
    year:String(base.year||''),season:series?x.season:0,episode:series?x.ep:0}
}
function hostWatch(){
  const x=itemMap.get(value('watchEpisode')||watchParent)
  if(!x||x.kind==='live'||x.meta.seriesID)return disconnect(t('Select a movie or episode','Film oder Folge auswählen'))
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%900000+100000)
  connectWatch(code,x)
}
function resolveGuest(){
  if(!room?.media||room.local)return
  const m=room.media
  if(room.pending&&!loadedSeries.has(room.pending))return
  const matches=[],parents=[]
  for(const x of items){
    if(x.kind!==m.kind)continue
    const a=watchMedia(x)
    if(a.title!==m.title||a.year&&m.year&&a.year!==m.year)continue
    if(x.meta.seriesID){if(!loadedSeries.has(x.id))parents.push(x);continue}
    if(a.season===m.season&&a.episode===m.episode)matches.push(x)
  }
  if(!matches.length&&parents.length===1){
    room.pending=parents[0].id
    send('episodes',room.pending)
    return
  }
  if(matches.length!==1)return disconnect(t('No unique title in your playlist','Kein eindeutiger Treffer in deiner Playlist'))
  room.local=matches[0]
  socket.send('{"op":"ready"}')
}
function disconnect(note=''){
  clearTimeout(watchTimeout)
  const old=socket
  socket=room=lastSample=null
  old?.close()
  connection=note
  if(inWatch())draw()
}
function connectWatch(code,x){
  code=String(code).normalize('NFKC').replace(/\s/g,'')
  if(!/^[0-9]{6}$/.test(code))return disconnect(t('Enter six digits','Sechs Ziffern eingeben'))
  if(socket)return
  const ws=socket=new WebSocket('wss://mancstream.tnttommy-f.workers.dev/watch/'+code)
  const failed=()=>{if(socket===ws)disconnect(t('Room unavailable or invitation expired','Raum nicht erreichbar oder Einladung abgelaufen'))}
  connection='…';draw()
  watchTimeout=setTimeout(failed,45000)
  ws.onopen=()=>{if(socket===ws)ws.send(JSON.stringify(x?{op:'host',media:watchMedia(x)}:{op:'join',protocol:window.restoreWatch?2:1}))}
  ws.onclose=e=>{
    if(socket!==ws)return
    if(e.code===1000)return disconnect()
    if(e.code===4010)return disconnect(t('Both devices need Watch Together 2.4.2','Beide Geräte benötigen Watch Together 2.4.2'))
    failed()
  }
  ws.onmessage=e=>{
    if(socket!==ws)return
    const msg=JSON.parse(e.data)
    if(msg.role){
      room={...msg,code,local:x,source:lib.selected}
      if(x){clearTimeout(watchTimeout);connection='Code '+code;if(inWatch())draw()}
      else resolveGuest()
    }else if(msg.start&&room?.local){
      if(!inWatch()||room.source!==lib.selected||!itemMap.has(room.local.id))return failed()
      clearTimeout(watchTimeout)
      room.started=true;connection=t('Connected','Verbunden')
      draw();play(room.local)
    }else if(room?.role==='guest'&&room.started&&typeof msg.play==='boolean'){
      room.target={...msg,now:performance.now()}
      alignWatch()
    }
  }
}
function alignWatch(){
  const target=room.target
  if(!lastSample||!target)return
  const now=performance.now()
  const position=target.p+(target.play?(now-target.now)/1000:0)
  const local=lastSample.p+(lastSample.playing?(now-lastSample.now)/1000:0)
  if(target.seek||(Math.abs(position-local)>=5&&now-(room.corrected??-Infinity)>=2000)){
    send('seek','',{seconds:position})
    room.corrected=now;target.seek=false;lastSample.p=position;lastSample.now=now
  }
  if(lastSample.playing!==target.play){
    send('sync',target.play?'play':'pause')
    lastSample.playing=target.play
  }
}
window.sample=(p,playing)=>{
  if(!room?.started||socket?.readyState!==1||!Number.isFinite(p)||p<0)return
  const now=performance.now()
  const seek=!!lastSample&&Math.abs(p-lastSample.p-(lastSample.playing?(now-lastSample.now)/1000:0))>1.5
  lastSample={p,now,playing}
  if(room.role==='host')socket.send(JSON.stringify({p,play:playing,seek}))
  else alignWatch()
}
send('ready')

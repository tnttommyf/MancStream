'use strict'
const mediaNames={radio:'Radio',youtube:'YouTube',audio:'Audiobooks',books:'E-Books'}
Object.assign(iconPaths,{
 radio:'M3 9L20 3M3 9h18v12H3zM6 13h6m-6 4h3m8-3a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
 youtube:'M6 5h12q4 0 4 4v6q0 4-4 4H6q-4 0-4-4V9q0-4 4-4M10 9l5 3-5 3z',
 audio:'M3 16v-5a9 9 0 0 1 18 0v5M3 13h4v7H5q-2 0-2-2zM21 13h-4v7h2q2 0 2-2z',
 books:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14'
})
function mediaMenu(){
 const labels={...kinds(),...mediaNames}
 return '<section class="channels mediaMenu">'+['live','movies','series',...Object.keys(mediaNames)].map(k=>button(icon(k)+(k==='audio'?'Audio B.':labels[k]),()=>openArea(k),'metal '+k)).join('')+'</section>'
}
function homePicks(m,s){
 const key=x=>x.kind+'|'+searchKey(x.title.replace(/\b(extended|remastered|uncut|dubbed|multi|german|dual audio)\b/ig,'')).trim()+'|'+x.year
 const all=m.concat(s.filter(x=>!x.meta.parentID))
 const done=new Set(all.filter(watched).map(key))
 const groups=new Map()
 for(const x of historyOf(items).filter(x=>x.kind!=='live').slice(0,30))
   for(const g of [x.group,x.meta.genre])if(g)groups.set(g,1+(groups.get(g)||0))
 const score=x=>(groups.get(x.group)||0)+2*(groups.get(x.meta.genre)||0)
 const seen=new Map()
 for(const x of all){
   const id=key(x),old=seen.get(id)
   if(!done.has(id)&&(!old||(!old.logo&&x.logo)))seen.set(id,x)
 }
 return Array.from(seen.values()).sort((a,b)=>score(b)-score(a))
}
function mediaPage(k){
 if(!Object.prototype.hasOwnProperty.call(mediaNames,k))return ''
 const title='<h1>'+mediaNames[k]+'</h1>'
 if(window.mancModules)return title+window.mancModules.page(k)
 if(!document.getElementById('centreScript')){
   const script=document.createElement('script')
   script.id='centreScript';script.src='modules.js'
   script.onload=()=>{if(page==='media')draw()}
   script.onerror=()=>{script.remove();if(page==='media')main.insertAdjacentHTML('beforeend','<p role="alert">'+t('Module could not load','Modul konnte nicht geladen werden')+'</p>')}
   document.head.appendChild(script)
 }
 return title+'<progress></progress>'
}
function looksGerman(text){
 return /\b(der|die|das|den|mit|eine[mnrs]?|und|wird|ist|sich|seine|ihre|für|nach|als|auch|sind|auf|eines|von|über)\b/i.test(text)&&! /\b(the|and|with|his|her|when|their|dans|avec)\b/i.test(text)
}
function description(text){
 if(!text)return ''
 const clean=esc(text)
 return text.length<300?'<p class="plot" lang="de">'+clean+'</p>':'<details lang="de"><summary>'+esc(text.slice(0,200))+'… Mehr anzeigen</summary><p class="plot">'+clean+'</p></details>'
}
const metaWork=new Set()
function germanInfo(x){
 const m=x.meta,local=looksGerman(m.plot||'')?m.plot:''
 const key=JSON.stringify([lib.selected,x.id,x.title,x.year])
 const cached=state.mediaInfo?.[key],data=cached?.data||{}
 if(state.mediaOrigin&&state.mediaMetadata&&(!cached||Date.now()-cached.at>604800000)&&!metaWork.has(key)){
   metaWork.add(key)
   setTimeout(async()=>{
     try{
       const origin=new URL(state.mediaOrigin)
       if(origin.protocol!=='https:')return
       const query={title:x.title,year:x.year,kind:x.kind,tmdb:m.tmdb_id||'',plot:local?'':String(m.plot||'').slice(0,3500)}
       if(m.parentID){
         const parent=itemMap.get(m.parentID)
         if(!parent)return
         Object.assign(query,{title:parent.title,year:parent.year,tmdb:parent.meta.tmdb_id||'',season:x.season,episode:x.ep})
       }
       const res=await fetch(origin.origin+'/metadata',{method:'POST',body:JSON.stringify(query),credentials:'omit',referrerPolicy:'no-referrer'})
       if(!res.ok)return
       const info=await res.json()
       state.mediaInfo=state.mediaInfo||{}
       const keys=Object.keys(state.mediaInfo)
       if(keys.length>=150)delete state.mediaInfo[keys[0]]
       state.mediaInfo[key]={at:Date.now(),data:info}
       if(!x.logo&&/^https:\/\/image\.tmdb\.org\/t\/p\//.test(info.cover||'')&&lib.selected===JSON.parse(key)[0]){
         book.covers=book.covers||{};book.covers[x.id]=info.cover
       }
       save()
       if(page==='detail'&&param===x.id){
         const box=document.querySelector('#germanInfo')
         if(box)box.outerHTML=germanInfo(x)
       }
     }catch{}finally{metaWork.delete(key)}
   },0)
 }
 return '<div id="germanInfo"><p>'+esc([!x.year&&data.year,m.duration||data.runtime,m.genre||data.genre,m.cast||data.cast,m.director||data.director].filter(Boolean).join(' · '))+'</p>'+description(local||data.plot)+'</div>'
}

function openArea(k){
 if(!mediaNames[k])return go('kind',k)
 const audioOrigin='https://mancstream.tnttommy-f.workers.dev'
 if(k==='audio'||k==='books')return go('shelf',k)
 if(k==='youtube'){
   const u=new URL('/youtube',audioOrigin)
   u.searchParams.set('lang',state.de?'de':'en')
   u.searchParams.set('app','1')
   for(const key of ['accent','base','glow'])u.searchParams.set(key,document.body.style.getPropertyValue('--'+key))
   if(currentCover()>=0)u.searchParams.set('cover',currentCover())
   return send('audioLibrary',u.href)
 }
 go('media',k)
}

// Reserve just the space between the real header and navigation. The hosted
// document gets no access to the shell's native command bridge.
let libraryBounds
function libraryPage(){
 const label=param==='access'?t('Library access','Bibliothekszugang'):param==='audio'?t('Audiobooks','Hörbücher'):'E-Books'
 return '<div class="line" id="shelfTitle"><h2>'+label+'</h2></div>'
}
function positionLibrary(){
 const title=document.getElementById('shelfTitle')
 if(!title){
  if(libraryBounds){send('inlineLibrary');libraryBounds=null}
  return
 }
 const origin='https://mancstream.tnttommy-f.workers.dev'
 const u=new URL(param==='books'?'/books':'/audio',origin)
 u.searchParams.set('lang',state.de?'de':'en')
 u.searchParams.set('app','1')
 u.searchParams.set('inline',param==='access'?'access':'list')
 for(const key of ['accent','base','glow'])u.searchParams.set(key,document.body.style.getPropertyValue('--'+key))
 if(currentCover()>=0)u.searchParams.set('cover',currentCover())
 if(state.mediaOrigin===origin&&param!=='access')u.hash=state.libraryFragment||''
 const top=Math.max(0,(title.getBoundingClientRect().bottom+scrollY)/innerHeight)
 const bottom=Math.min(1,nav.getBoundingClientRect().top/innerHeight)
 const next=JSON.stringify([u.href,top,bottom])
 if(next!==libraryBounds){
  libraryBounds=next
  send('inlineLibrary',u.href,{top,bottom})
 }
}
window.addEventListener('resize',()=>{if(libraryBounds)positionLibrary()})

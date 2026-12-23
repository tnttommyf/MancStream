;(()=>{
 'use strict'
 if(window.restoreWatch)return
 const oldPanel=together, oldDisconnect=disconnect, oldConnect=connectWatch
 const stereo=/\b(?:3[ ._-]?d|(?:half|full|h|f)?[ ._-]?sbs|side[ ._-]*by[ ._-]*side|h?ou3d|top[ ._-]*bottom|stereoscopic|mvc)\b/i
 const edition=/\b(?:extended(?: cut| edition)?|directors cut|final cut|unrated|uncut|langfassung|kinofassung|remastered)\b/i
 const unsafe=x=>stereo.test([x.name,x.group,x.meta.format,x.meta.stereo,x.meta.video].join(' ').replace(/_/g,' '))
 const slot=/\b(?:s(?:taffel)?\s*(\d+)\s*[-.: ]*(?:e(?:p(?:isode)?)?|folge)\s*(\d+)|(\d+)x(\d+))\b/i
 const parseSlot=x=>String(x.meta.episodeSlot||x.name).replace(/[_.]/g,' ').match(slot)
 const languages={
   de:'de deu ger german deutsch',fr:'fr fra fre frz french francais franzosisch vf vff vfq',
   en:'en eng english englisch',es:'es esp spa spanish spanisch espanol',it:'it ita italian italienisch',
   tr:'tr tur turkish turkisch',pl:'pl pol polish polnisch',ru:'ru rus russian russisch',
   nl:'nl nld dutch niederlandisch',pt:'pt por portuguese portugiesisch',ar:'ar ara arabic arabisch'
 }
 const codes=new Map(Object.entries(languages).flatMap(([k,v])=>v.split(' ').map(w=>[w,k])))
 const language=x=>{
   const base=itemMap.get(x.meta.parentID)||x
   const words=new Set()
   for(const y of new Set([x,base])){
     const m=y.meta
     const tags=[m.language,m.lang,m.audioLanguage,m.audio_language,m.audioLang,m.audio_language_code,m['tvg-language'],y.group]
     const title=fold(y.name).replace(/[_.]/g,' ')
     tags.push(...title.match(/\[[^\]]+\]|\([^)]*\)/g)||[],
       title.match(/^\s*([a-z]+)\s*[:|\-]/)?.[1],title.match(/[:|\-]\s*([a-z]+)\s*$/)?.[1])
     for(const w of searchKey(title).split(' '))if(w.length>2||['de','fr','vf'].includes(w))tags.push(w)
     for(const tag of tags.filter(Boolean))for(const word of searchKey(tag).split(' ')){
       if(codes.has(word))words.add(codes.get(word))
       if(['multi','dual','multiaudio','zweikanal'].includes(word))words.add('?')
     }
   }
   return words.size>1?'?':[...words][0]||''
 }
 const clean=s=>searchKey(s).replace(/^(?:de|fr|en|deutsch|german|english|englisch|french|francais|vf) /,'').replace(/ (?:de|fr|en|deutsch|german|english|englisch|french|francais|vf)$/,'').replace(/\b2d\b/g,'').replace(/\s+/g,' ').trim()
 const namesFor=new WeakMap()
 const aliases=x=>{
   if(namesFor.has(x))return namesFor.get(x)
   const name=x.kind==='series'&&!x.meta.seriesID?x.title.split(slot)[0]:x.title
   const titles=[name,...name.split(/\s+[|/]\s+|\s+aka\s+/i),x.meta.original_title,x.meta.originalTitle,x.meta.original_name,x.meta.title_de,x.meta.title_en,x.meta.original,x.meta.title]
    .filter(s=>typeof s==='string'&&s).map(clean)
   namesFor.set(x,titles)
   return titles
 }
 const priority=x=>/\b2d\b/i.test(x.name)?2:/\b(?:1080p|full hd)\b/i.test(x.name)?1:0
 const keyFor=x=>[x.kind,language(x),aliases(x)[0],x.year,clean(x.name).match(edition)?.[0]||'',x.kind==='series'&&!x.meta.seriesID?parseSlot(x)?.[0]:''].join('|')
 let desired
 watchOptions=()=>{
   const raw=watchQuery.replace(/[_.]/g,' '), ep=raw.match(slot)
   desired=ep?[+(ep[1]||ep[3]),+(ep[2]||ep[4])]:null
   const year=raw.match(/\b(?:19|20)\d{2}\b/)?.[0]
   const q=clean(raw.replace(slot,'').replace(year||'',''))
   const words=q.split(' '), best=new Map()
   for(const x of items){
     if(x.kind==='live'||x.meta.parentID||unsafe(x)||desired&&x.kind!=='series')continue
     if(year&&x.year!==year&&!clean(x.title).split(' ').includes(year))continue
     if(desired&&!x.meta.seriesID){
       const m=watchMedia(x)
       if(m.season!==desired[0]||m.episode!==desired[1])continue
     }
     const names=aliases(x)
     const rank=!q?1:names.some(n=>n===q)?5:names.some(n=>n.startsWith(q+' '))?4:
       names.some(n=>words.every(w=>n.split(' ').includes(w)))?3:names.some(n=>n.includes(q))?2:0
     if(!rank)continue
     const key=keyFor(x),score=rank*100+(year&&year===x.year?20:0)+priority(x)
     if(!best.has(key)||best.get(key).score<score)best.set(key,{x,score})
   }
   return [...best.values()].sort((a,b)=>b.score-a.score).slice(0,100).map(({x})=>
     '<option value="'+esc(x.id)+'"'+(watchParent===x.id?' selected':'')+'>'+esc([x.name,x.year&&!x.name.includes(x.year)?x.year:'',language(x).toUpperCase(),kinds()[x.kind]].filter(Boolean).join(' · '))+'</option>').join('')
 }
 const providerID=x=>/^xc-(movie|show|series)-\d{1,20}$/.test(x.id)?x.id:''
 const tmdb=x=>String(x.meta.tmdb||x.meta.tmdb_id||'').match(/^[1-9]\d{0,14}$/)?.[0]||''
 const cut=x=>searchKey(x.name).match(edition)?.[0]||''
 watchMedia=x=>{
   const base=itemMap.get(x.meta.parentID)||x
   const series=x.kind==='series',s=series&&parseSlot(x)
   const titles=[...new Set(aliases(base).filter(v=>v&&v.length<=240))].slice(0,4)
   return {protocol:2,kind:x.kind,title:titles[0],aliases:titles.slice(1),year:String(base.year||''),
     season:s?+(s[1]||s[3]):0,episode:s?+(s[2]||s[4]):0,
     language:language(x),edition:cut(base),content:providerID(x),parent:series?providerID(base):'',tmdb:tmdb(base)}
 }
 const noLanguage=()=>t('No unambiguous matching audio language in the playlist.','Keine eindeutig passende Sprachfassung in der Playlist.')
 resolveGuest=()=>{
   if(!room?.media||room.local||room.pending&&!loadedSeries.has(room.pending))return
   const m=room.media
   if(m.protocol!==2)return disconnect(t('Both devices need version 2.4.2','Beide Geräte benötigen Version 2.4.2'))
   const titles=new Set([m.title,...m.aliases]),matches=[],parents=[]
   let wrongLanguage=false
   for(const x of items){
     if(x.kind!==m.kind)continue
     const base=itemMap.get(x.meta.parentID)||x
     if(unsafe(x)||unsafe(base)||base.year&&m.year&&String(base.year)!==m.year||cut(base)!==m.edition)continue
     const ref=tmdb(base),exact=!!m.content&&providerID(x)===m.content
     if(m.tmdb&&ref&&ref!==m.tmdb)continue
     const globalID=!!ref&&ref===m.tmdb
     const parent=!!m.parent&&providerID(base)===m.parent
     if(!globalID&&!aliases(base).some(n=>titles.has(n))&&!((exact||parent)&&m.year&&String(base.year)===m.year))continue
     if(x.meta.seriesID){
       if(language(x)&&language(x)!==m.language)wrongLanguage=true
       if(!loadedSeries.has(x.id)&&(!language(x)||language(x)===m.language))parents.push({x,rank:Number(parent)*4+Number(globalID)*2+Number(language(x)===m.language)})
       continue
     }
     if(m.kind==='series'){
       const ep=parseSlot(x)
       if(!ep||+(ep[1]||ep[3])!==m.season||+(ep[2]||ep[4])!==m.episode)continue
     }
     if(language(x)!==m.language||!m.language){wrongLanguage=true;continue}
     matches.push({x,rank:Number(exact)*8+Number(globalID)*4+Number(parent)*2+Number(!!m.year&&base.year===m.year)})
   }
   const best=rows=>rows.sort((a,b)=>b.rank-a.rank).filter(v=>v.rank===rows[0].rank)
   const options=best(matches),shows=best(parents)
   if(shows.length===1&&(!options.length||shows[0].rank>=4&&options[0].rank<8)){
     room.pending=shows[0].x.id;send('episodes',room.pending);return
   }
   if(options.length!==1)return disconnect(!options.length&&wrongLanguage?noLanguage():
     t('No unique matching version or episode available.','Keine eindeutig passende Fassung oder Folge verfügbar.'))
   room.local=options[0].x
   window.progress=watchProgress
   socket.send('{"op":"ready"}')
 }
 let invite, clock, retry, attempt=0, restoring=true
 const store=v=>{invite=v;send('watchSave',v?JSON.stringify(v):'')}
 function drop(){
   clearTimeout(retry);retry=null;clearInterval(clock)
   if(invite)store(null)
 }
 function tick(){
   if(!inWatch()||!invite){clearInterval(clock);return}
   const sec=Math.max(0,Math.ceil((invite.until-Date.now())/1000))
   const el=document.getElementById('watchTime')
   if(el)el.textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')
   if(!sec){
     clearInterval(clock)
     if(!room?.started){drop();oldDisconnect(t('Code expired','Code abgelaufen'))}
   }
 }
 disconnect=(note='')=>{
   clearInterval(clock);clearTimeout(retry);retry=null
   if(invite&&!note&&(inWatch()||room?.started)){
     if(socket?.readyState===1)socket.send('{"op":"leave"}')
     drop()
   }
   if(window.progress===watchProgress)window.progress=report
   oldDisconnect(note)
 }
 function reconnect(){
   if(!inWatch()||!invite||socket||retry)return
   if(invite.until<=Date.now()){tick();return}
   if(lib.selected!==invite.source)return
   const x=itemMap.get(invite.id)
   if(!x){
     if(invite.parent&&itemMap.has(invite.parent)&&!loadedSeries.has(invite.parent)&&!lib.loading&&requestedSeries!==lib.selected+'|'+invite.parent){
       requestedSeries=lib.selected+'|'+invite.parent
       send('episodes',invite.parent)
     }
     return
   }
   if(unsafe(x)||JSON.stringify(watchMedia(x))!==invite.fingerprint){drop();disconnect(t('Create a new invitation','Bitte eine neue Einladung erstellen'));return}
   openHost(invite,x,true)
 }
 window.restoreWatch=json=>{
   restoring=false
   try{invite=JSON.parse(json)}catch{invite=null}
   if(invite&&(!/^\d{6}$/.test(invite.code)||!Number.isFinite(invite.until)||invite.until<=Date.now()))drop()
   if(inWatch())draw()
 }
 together=()=>{
   if(restoring)return '…'
   if(invite&&!room?.started){
     clearInterval(clock);clock=setInterval(tick,1000)
     queueMicrotask(()=>{tick();reconnect()})
     return '<b>Code · <span id="watchTime"></span></b><input readonly id="invite" value="'+invite.code+'">'+
       button(t('Copy code','Code kopieren'),copyInvite,'wide')+
       '<p>'+esc(socket?.readyState===1?t('Waiting for guest','Warte auf Beitritt'):lib.selected!==invite.source?t('Open the original playlist','Bitte die ursprüngliche Playlist öffnen'):t('Reconnecting…','Verbindung wird wiederhergestellt…'))+'</p>'+
       button(t('Leave','Verlassen'),()=>disconnect(),'wide')
   }
   let html=oldPanel()
   if(!socket&&itemMap.get(watchParent)?.meta.seriesID){
     const rows=new Map()
     for(const x of episodes(itemMap.get(watchParent),items)){
       if(unsafe(x))continue
       const m=watchMedia(x),id=m.season+':'+m.episode+':'+m.language
       if(!rows.has(id)||priority(x)>priority(rows.get(id)))rows.set(id,x)
     }
     const opts=[...rows].map(([id,x])=>'<option value="'+esc(x.id)+'"'+(desired&&id.startsWith(desired.join(':')+':')?' selected':'')+'>'+esc(x.name+' '+language(x).toUpperCase())+'</option>').join('')
     html=html.replace(/<select id="watchEpisode">.*?<\/select>/s,()=>'<select id="watchEpisode">'+(desired&&![...rows.keys()].some(id=>id.startsWith(desired.join(':')+':'))?'<option value="">–</option>':'')+opts+'</select>')
   }
   return html
 }
 connectWatch=(code,x)=>{
   if(!x)return oldConnect(code)
   const media=watchMedia(x)
   if(!media.title||media.language==='?'||!media.language)return disconnect(noLanguage())
   if(media.kind==='series'&&!parseSlot(x))return disconnect(t('Episode not identified','Folge nicht eindeutig erkannt'))
   if(socket||invite)return
   if(unsafe(x)||unsafe(itemMap.get(x.meta.parentID)||x))return disconnect(t('Select a 2D version','Bitte eine 2D-Fassung auswählen'))
   const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')
   openHost({key,code,id:x.id,parent:x.meta.parentID,source:lib.selected,fingerprint:JSON.stringify(watchMedia(x))},x,false)
 }
 function openHost(data,x,resume){
   const ws=socket=new WebSocket('wss://mancstream.tnttommy-f.workers.dev/watch/'+data.code)
   const running=!!room?.started
   if(!resume){connection='…';draw()}
   const timeout=setTimeout(()=>{if(socket===ws)ws.close()},15000)
   ws.onopen=()=>{if(socket===ws)ws.send(JSON.stringify(resume?{op:'resume',key:data.key}:{op:'host',key:data.key,media:watchMedia(x)}))}
   ws.onmessage=e=>{
     if(socket!==ws)return
     const m=JSON.parse(e.data)
     if(m.role==='host'){
       clearTimeout(timeout);attempt=0
       if(!Number.isFinite(m.remaining)){ws.close();return}
       store({...data,until:Date.now()+m.remaining})
       room={role:'host',code:data.code,source:data.source,local:x,started:running}
       connection='Code '+data.code
       if(inWatch())draw()
     }else if(m.start&&room&&!room.started&&inWatch()&&data.source===lib.selected){
       room.started=true;window.progress=watchProgress;clearInterval(clock)
       connection=t('Connected','Verbunden');draw();play(x)
     }
   }
   ws.onclose=e=>{
     clearTimeout(timeout)
     if(socket!==ws)return
     socket=null
     if(e.code===1000){drop();disconnect();return}
     if(!invite||[4003,4004,4009].includes(e.code)||invite.until<=Date.now()){
       drop();disconnect(t('Invitation unavailable','Einladung nicht verfügbar'));return
     }
     retry=setTimeout(()=>{retry=null;reconnect()},Math.min(15000,1000*2**attempt++))
     if(inWatch()&&!room?.started)draw()
   }
 }
 document.addEventListener('visibilitychange',()=>{
   if(!document.hidden&&invite&&inWatch()){
     tick()
     if(!room?.started&&socket){
       const old=socket;socket=null;old.close()
     }
     clearTimeout(retry);retry=null;reconnect()
   }
 })
 const report=window.progress
 function watchProgress(id,p,d,end){
   report(id,p,d,end)
   if(end&&room?.started&&room.local?.id===id)disconnect()
 }
 send('watchRestore')
})()

;(()=>{
 'use strict'
 if(!ios||window.restoreWatch)return
 const oldPanel=together, oldDisconnect=disconnect, oldConnect=connectWatch, oldMedia=watchMedia
 const stereo=/\b(?:3[ ._-]?d|(?:half|full|h|f)?[ ._-]?sbs|side[ ._-]*by[ ._-]*side|h?ou3d|top[ ._-]*bottom|stereoscopic|mvc)\b/i
 const edition=/\b(?:extended(?: cut| edition)?|directors cut|final cut|unrated|uncut|langfassung|kinofassung|remastered)\b/i
 const unsafe=x=>stereo.test([x.name,x.group,x.meta.format,x.meta.stereo,x.meta.video].join(' ').replace(/_/g,' '))
 const slot=/\b(?:s(?:taffel)?\s*(\d+)\s*[-.: ]*(?:e(?:p(?:isode)?)?|folge)\s*(\d+)|(\d+)x(\d+))\b/i
 const parseSlot=x=>String(x.meta.episodeSlot||x.name).replace(/[_.]/g,' ').match(slot)
 const clean=s=>searchKey(s).replace(/^(?:de|en|deutsch|german|english|englisch) /,'').replace(/\b2d\b/g,'').replace(/\s+/g,' ').trim()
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
 const keyFor=x=>[x.kind,aliases(x)[0],x.year,clean(x.name).match(edition)?.[0]||'',x.kind==='series'&&!x.meta.seriesID?parseSlot(x)?.[0]:''].join('|')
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
     '<option value="'+esc(x.id)+'"'+(watchParent===x.id?' selected':'')+'>'+esc([x.name,x.year&&!x.name.includes(x.year)?x.year:'',kinds()[x.kind]].filter(Boolean).join(' · '))+'</option>').join('')
 }
 watchMedia=x=>{
   const m=oldMedia(x),s=parseSlot(x)
   if(x.kind==='series'&&s){m.season=+(s[1]||s[3]);m.episode=+(s[2]||s[4])}
   return m
 }
 resolveGuest=()=>{
   if(!room?.media||room.local||room.pending&&!loadedSeries.has(room.pending))return
   const m=room.media, matches=new Map(), parents=[], title=clean(m.title)
   for(const x of items){
     if(x.kind!==m.kind)continue
     const base=itemMap.get(x.meta.parentID)||x,a=watchMedia(x)
     if(unsafe(x)||unsafe(base)||a.year&&m.year&&a.year!==m.year)continue
     if(a.title!==m.title&&!aliases(base).includes(title))continue
     if((clean(base.name).match(edition)?.[0]||'')!==(title.match(edition)?.[0]||''))continue
     if(x.meta.seriesID){if(!loadedSeries.has(x.id))parents.push(x);continue}
     if(a.season!==m.season||a.episode!==m.episode)continue
     const k=keyFor(base)
     if(!matches.has(k)||priority(x)>priority(matches.get(k)))matches.set(k,x)
   }
   if(!matches.size&&parents.length===1){room.pending=parents[0].id;send('episodes',room.pending);return}
   if(matches.size!==1)return disconnect(t('No unique 2D match','Kein eindeutiger 2D-Treffer'))
   room.local=matches.values().next().value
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
   if(inWatch()&&invite&&!note){
     if(socket?.readyState===1)socket.send('{"op":"leave"}')
     drop()
   }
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
   if(unsafe(x)||JSON.stringify(watchMedia(x))!==invite.fingerprint)return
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
       const m=watchMedia(x),id=m.season+':'+m.episode
       if(!rows.has(id)||priority(x)>priority(rows.get(id)))rows.set(id,x)
     }
     const opts=[...rows].map(([id,x])=>'<option value="'+esc(x.id)+'"'+(desired?.join(':')===id?' selected':'')+'>'+esc(x.name)+'</option>').join('')
     html=html.replace(/<select id="watchEpisode">.*?<\/select>/s,()=>'<select id="watchEpisode">'+(desired&&!rows.has(desired.join(':'))?'<option value="">–</option>':'')+opts+'</select>')
   }
   return html
 }
 connectWatch=(code,x)=>{
   if(!x)return oldConnect(code)
   if(socket||invite||unsafe(x)||unsafe(itemMap.get(x.meta.parentID)||x))return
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
       room.started=true;clearInterval(clock)
       connection=t('Connected','Verbunden');draw();play(x)
     }
   }
   ws.onclose=e=>{
     clearTimeout(timeout)
     if(socket!==ws)return
     socket=null
     if(!invite||[4003,4004,4009].includes(e.code)||invite.until<=Date.now()){
       drop();oldDisconnect(t('Invitation unavailable','Einladung nicht verfügbar'));return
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
 send('watchRestore')
})()

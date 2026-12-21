(()=>{
 if(window.androidLibrary)return
 window.androidLibrary=true
 // Older Android WebViews accept custom properties containing color-mix
 // but discard the entire gradient when they resolve them.
 if(!CSS.supports('color','color-mix(in srgb,black,white)')){
   const fallback=document.createElement('style')
   fallback.textContent=`
     body:not(.light){--surface:#040912;--edge:var(--accent)}
     body.light{--edge:#28364c}
     body button.metal,body .wide.metal,body input:not([type=range]),body select{
       background:linear-gradient(var(--base),var(--surface) 72%,var(--base));
       border-color:var(--edge);color:var(--ink)
     }
   `
   document.head.appendChild(fallback)
 }
 const baseImage=image,baseRows=catalogueRows,baseStatus=importStatus
 image=(x,cls='')=>{
   if(x.kind!=='live')return baseImage(x,cls)
   const size=cls==='detail'?'width:min(46vw,180px);height:min(19vh,108px);display:block;margin:auto;':''
   return '<img class="'+esc(cls)+'" style="'+size+'max-width:100%;max-height:100%;object-fit:contain" loading="lazy" referrerpolicy="no-referrer" data-channel src="'+esc(/^https?:\/\//i.test(x.logo)?x.logo:'logo.jpg')+'" alt="">'
 }
 document.addEventListener('error',e=>{
   const img=e.target
   if(img.hasAttribute?.('data-channel')&&img.getAttribute('src')!=='logo.jpg')img.src='logo.jpg'
 },true)
 importStatus=()=>lib.warning&&lib.stage==='restore'&&!lib.error?
   '<p role="alert">'+t('Recovering missing catalogue data …','Fehlende Katalogdaten werden nachgeladen …')+'</p>':baseStatus()
 catalogueRows=()=>{
   const html=baseRows()
   if(!items.some(x=>x.kind===param)&&(lib.loading||lib.error||lib.warning)){
     return html.replace('<p>'+t('No entries','Keine Einträge')+'</p>','')
   }
   if(!filter&&!lib.loading&&!lib.error&&!lib.warning&&!items.some(x=>x.kind===param)){
     return html+'<p role="status">'+t('No entries in the saved catalogue. Tap ↻ on Home to update.','Keine Einträge im gespeicherten Katalog. Auf der Startseite mit ↻ aktualisieren.')+'</p>'
   }
   if(param==='series'&&(filter===3||filter===1)){
     const seen=new Map()
     for(const x of items)if(x.kind==='series'){
       const stamp=filter===3?rec(x).time:fav(x)?1:0
       const id=x.meta.parentID||x.id
       if(stamp>0)seen.set(id,Math.max(seen.get(id)||0,stamp))
     }
     const shows=Array.from(seen.keys()).sort((a,b)=>seen.get(b)-seen.get(a)).map(id=>itemMap.get(id)).filter(Boolean)
     return html.slice(0,html.indexOf('<div class="grid">'))+grid(shows)
   }
   return html
 }
 // The shared editor remains HTTPS-only on iPhone.
 document.addEventListener('click',event=>{
   const btn=event.target.closest('button.wide.metal')
   if(!btn||!document.querySelector('#address')||btn.textContent.trim()!==t('Save','Speichern'))return
   const address=value('address').trim()
   if(!/^http:\/\//i.test(address))return
   event.stopImmediatePropagation()
   const kind=value('kind'),name=value('name').trim(),user=value('user'),pass=value('pass')
   let url
   try{url=new URL(address)}catch{}
   if(!name||!url||url.username||url.password||kind==='provider'&&(!user||!pass)){
     document.querySelector('#validation').textContent=t('Check address, name and login.','Adresse, Name und Zugangsdaten prüfen.');return
   }
   if(confirm(t('HTTP is unencrypted. Trust this provider and its media servers?','HTTP ist unverschlüsselt. Diesem Anbieter und seinen Medienservern vertrauen?'))){
     send('add',address,{name,kind,user,pass,allowHTTP:true})
     go('Home',null,true)
   }
 },true)

 const originalSearch=searchNow,originalExplain=explain
 explain=code=>code==='cleartext'?t('Android blocked HTTP for this host. Use HTTPS.','Android blockiert HTTP für diesen Host. HTTPS verwenden.'):originalExplain(code)
 searchNow=q=>{
   const handled=originalSearch(q)
   const result=document.querySelector('#results')
   if(handled&&q&&result&&!result.querySelector('.tile')){
     if(lib.loading)result.innerHTML=importStatus()
     else if(lib.error||lib.warning)result.innerHTML=importStatus()+'<p>'+t('Local results may be incomplete. Retry ↻.','Lokale Ergebnisse können unvollständig sein. Mit ↻ erneut versuchen.')+'</p>'
   }
   return handled
 }
 window.androidPoster=(key,url)=>{
   if(activeCover?.key!==key)return
   const {id,source}=activeCover
   if(source===lib.selected&&/^https?:\/\//i.test(url)&&!unavailable.has(url)){
     if(url.startsWith('https://artwork.mancstream.invalid/')){
       const item=itemMap.get(id)
       if(item)item.logo=url
     }else{
       book.covers=book.covers||{}
       book.covers[id]=url
     }
     for(const img of document.querySelectorAll('img[data-cover]'))if(img.dataset.cover===id&&!img.hasAttribute('src'))img.src=url
     deferSave()
   }
   else if(source===lib.selected){
     clearTimeout(coverTimeout)
     coverTimeout=setTimeout(()=>window.coverResult(key,[]),10000)
     send('artwork',key,{title:activeCover.title,series:false,de:!!state.de,fallback:true})
     return
   }
   clearTimeout(coverTimeout);activeCover=null;pumpCovers()
 }
})()

(()=>{
 if(window.androidLibrary)return
 window.androidLibrary=true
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
     book.covers||={}
     book.covers[id]=url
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

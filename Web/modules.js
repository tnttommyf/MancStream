'use strict'
window.mancModules=(()=>{
 let country='',genre='',query='',mode='search',results=[],status='',request=0,now=null,feedback=''
 const countries='DE GB US RU FR IT ES TR AT CH NL BE PL PT IE NO DK SE FI GR UA IN JP CA AU BR MX AR ZA KR NZ CZ HU RO IS TH HR RS BG EG ID IL CN PH'.split(' ')
 const input=id=>document.getElementById(id)?.value.trim()||''
 function options(list,chosen){return list.map(([k,label])=>'<option value="'+esc(k)+'" '+(chosen===k?'selected':'')+'>'+esc(label)+'</option>').join('')}
 function show(){if(page==='media'&&param==='radio')draw()}
 function tune(x){
   now=x;feedback=t('Connecting…','Verbinde …')
   state.radioHistory=[x,...(state.radioHistory||[]).filter(y=>y.id!==x.id)].slice(0,30)
   save();send('radio',x.url,{name:x.name});show()
 }
 window.radioEvent=(message,ended)=>{
   if(ended)now=null
   feedback=message==='failed'?t('Station unavailable','Sender nicht erreichbar'):message
   const target=document.getElementById('radioStatus')
   if(target)target.textContent=feedback
   if(ended)show()
 }
 async function search(){
   country=input('radioCountry');genre=input('radioGenre');query=input('radioSearch')
   mode='search';status=t('Searching…','Suche läuft …')
   const ticket=++request;show()
   const args=new URLSearchParams({countrycode:country,tag:genre,name:query,hidebroken:'true',order:'clickcount',reverse:'true',limit:'150'})
   for(const node of ['de1','at1','nl1']){
     const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000)
     try{
       const r=await fetch('https://'+node+'.api.radio-browser.info/json/stations/search?'+args,{signal:ctrl.signal,referrerPolicy:'no-referrer'})
       if(!r.ok)continue
       const rows=await r.json()
       if(ticket!==request)return
       results=rows.filter(x=>/^https:\/\//i.test(x.url_resolved)).map(x=>({id:x.stationuuid,url:x.url_resolved,name:x.name,logo:x.favicon,country:x.country,tags:(x.tags||'').slice(0,64)}))
       status=results.length?'':t('No matching HTTPS stations','Keine passenden HTTPS-Sender');show();return
     }catch{}finally{clearTimeout(timer)}
   }
   if(ticket===request){status=t('Directory unavailable. Please retry.','Verzeichnis nicht erreichbar. Bitte erneut versuchen.');show()}
 }
 function radio(){
   const names=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames([state.de?'de':'en'],{type:'region'}):null
   const regions=countries.map(c=>[c,names?.of(c)||c]).sort((a,b)=>a[1].localeCompare(b[1]))
   const stars=state.radioStars||[],rows=mode==='search'?results:mode==='saved'?stars:state.radioHistory||[]
   const timers=[0,5,10,15,20,30,45,60,90,120]
   return '<div id="radioControls">'+(now?'<strong>'+esc(now.name)+'</strong>'+button(t('Stop','Stopp'),()=>{send('radio','');now=null;feedback='';show()},'wide metal')+
     '<select id="radioTimer">'+options(timers.map(n=>[n,n?n+' min':t('Sleep timer · off','Sleep Timer · aus')]),0)+'</select>':'')+'<small id="radioStatus">'+esc(feedback)+'</small></div>'+
     '<select id="radioCountry">'+options([['',t('All countries','Alle Länder')],...regions],country)+'</select><input id="radioGenre" placeholder="Genre" value="'+esc(genre)+'"><input id="radioSearch" placeholder="'+t('Station','Sender')+'" value="'+esc(query)+'">'+
     button(t('Find stations','Sender suchen'),search,'wide metal')+
     button(t('Favourites','Favoriten'),()=>{mode='saved';show()})+button(t('Recent','Zuletzt gehört'),()=>{mode='recent';show()})+
     '<p role="status">'+esc(mode==='search'?status:'')+'</p><div id="stations">'+rows.map(x=>{
       const fav=stars.some(y=>y.id===x.id)
       return '<article>'+button((/^https:\/\//i.test(x.logo)?'<img loading="lazy" referrerpolicy="no-referrer" src="'+esc(x.logo)+'" alt="">':'')+'<span>'+esc(x.name)+'<small>'+esc(x.country+' · '+x.tags)+'</small></span>',()=>tune(x),'metal station')+button(fav?'★':'☆',()=>{state.radioStars=fav?stars.filter(y=>y.id!==x.id):stars.concat(x);save();show()})+'</article>'
     }).join('')+'</div><p>Radio Browser · HTTPS</p>'
 }
 document.addEventListener('change',e=>{if(e.target.id==='radioTimer')send('radioTimer',e.target.value)})
 function launch(k){
   try{
     const u=new URL(input('mediaHost'))
     if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||(u.hash&&!/^#[a-zA-Z0-9_-]{43,128}$/.test(u.hash)))throw Error()
     state.mediaOrigin=u.origin
     state.libraryFragment=u.hash
     state.mediaMetadata=document.getElementById('extraMetadata').checked
     save()
     const target=new URL('/'+k,u.origin)
     if(['audio','books'].includes(k))target.hash=u.hash
     target.searchParams.set('lang',state.de?'de':'en')
     for(const key of ['accent','base','glow'])target.searchParams.set(key,document.body.style.getPropertyValue('--'+key))
     send('mediaLink',target.href)
   }catch{document.getElementById('mediaMessage').textContent=t('Enter the HTTPS address of your private MancStream server.','HTTPS-Adresse deines privaten MancStream-Servers eingeben.')}
 }
 function pageFor(k){
   if(k==='radio')return radio()
   const publicService=['youtube','spotify'].includes(k)
   if(publicService){
     const yt=k==='youtube',name=yt?'YouTube':'Spotify'
     const login=yt?'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F':'https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F'
     const base='https://mancstream.tnttommy-f.workers.dev'
     const url=new URL('/'+k,base)
     url.searchParams.set('lang',state.de?'de':'en')
     for(const key of ['accent','base','glow'])url.searchParams.set(key,document.body.style.getPropertyValue('--'+key))
     const connect=button(t('Connect to MancStream','Mit MancStream verbinden'),()=>send('mediaLink',url.href),'wide metal')
     setTimeout(async()=>{
       const slot=document.getElementById('connect-'+k)
       if(!slot)return
       try{
         const r=await fetch(base+'/providers/'+k,{credentials:'omit',cache:'no-store'})
         if(r.ok&&(await r.json()).enabled)slot.innerHTML=connect
       }catch{}
     },0)
     return button(t('Sign in to ','Bei ')+name+t('',' anmelden'),()=>send('mediaLink',login),'wide metal')+
       button(t('Open ','')+name+t('',' öffnen'),()=>send('mediaLink',yt?'https://www.youtube.com/':'https://open.spotify.com/'),'wide metal')+
       '<p>'+t('Sign in directly with the provider. This does not link your account to MancStream.','Die Anmeldung erfolgt beim Anbieter. Dein Konto wird dadurch noch nicht mit MancStream verknüpft.')+'</p><div id="connect-'+k+'"></div>'
   }
   return '<h2>'+t('Private MancStream server','Privater MancStream-Server')+'</h2><p>'+t('Enter the private server address once. No reader account needed.','Einmal die private Serveradresse eintragen. Für Bücher ist kein Leserkonto nötig.')+'</p>'+
     '<input type="password" autocomplete="off" id="mediaHost" placeholder="https://" value="'+esc((state.mediaOrigin||'')+(state.libraryFragment||''))+'">'+
     '<label><input id="extraMetadata" type="checkbox" style="width:auto;vertical-align:middle" '+(state.mediaMetadata?'checked':'')+'>'+t('Send titles and descriptions to this server for German metadata','Titel und Beschreibungen für deutsche Metadaten an diesen Server senden')+'</label>'+
     button(t('Save & open','Speichern & öffnen'),()=>launch(k),'wide metal')+'<p id="mediaMessage" role="alert"></p>'
 }
 return {page:pageFor}
})()

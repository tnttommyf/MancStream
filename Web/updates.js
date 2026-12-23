'use strict'
const updates240=(()=>{
 const originals=fullCovers.slice(0,16)
 const local=new Map(bundled240.map(x=>[x.image,'full-'+x.slot+'.jpg']))
 const callbacks=new Map()
 let seq=0,active={items:bundled240,books:[]},assets=new Map(local),checking=false,started=false
 let pending,device='',phase='checking',progress=0,changes=[],last=0
 function install(c,files){
  active=c;assets=files
  fullCovers.length=0;fullCovers.push(...originals)
  for(const x of c.items)if(x.kind==='design')fullCovers[x.slot]=[x.name,...x.palette]
 }
 install(active,assets)
 function read(key){
  return new Promise((ok,fail)=>{
   const ticket=++seq
   const timeout=setTimeout(()=>{callbacks.delete(ticket);fail(Error())},35000)
   callbacks.set(ticket,data=>{clearTimeout(timeout);data&&data!=='DENIED'?ok(data):fail(Error(data))})
   send('content240',key,{ticket})
  })
 }
 window.contentReply=(n,data)=>{callbacks.get(n)?.(data);callbacks.delete(n)}
 function validate(c){
  if(c.schema!==1||!Array.isArray(c.items)||!Array.isArray(c.books)||c.items.length>300||!Array.isArray(c.classic??[])||(c.classic??[]).length>16)throw Error()
  if(c.classic?.length){
   if(c.classic.some(x=>x.kind!=='design'||x.slot>=16)||c.items.some(x=>x.slot<16))throw Error()
   c={...c,items:c.items.concat(c.classic),classic:[]}
  }
  const ids=new Set(),slots=new Set()
  for(const x of c.items){
   if(!['design','banner'].includes(x.kind)||!Number.isInteger(x.slot)||x.slot<0||x.slot>9999||(x.slot<16&&x.kind!=='design')||
     !Number.isInteger(x.version)||x.version<1||!/^[a-z0-9-]{1,60}$/.test(x.id)||typeof x.name!=='string'||x.name.length>80||
     !Array.isArray(x.palette)||x.palette.length!==4||!x.palette.every(v=>/^#[0-9a-f]{6}$/i.test(v))||
     ![x.image,x.preview].every(v=>/^[a-f0-9]{64}$/.test(v))||!Number.isInteger(x.top)||x.top<20||x.top>50||
     ids.has(x.id)||slots.has(x.slot))throw Error()
   slots.add(x.slot);ids.add(x.id)
  }
  for(const row of bundled240)if(!c.items.some(x=>x.id===row.id&&x.slot===row.slot&&x.kind==='design'))throw Error()
  return c
 }
 function refresh(){if(page==='content240')draw()}
 function diff(c){
  const before=new Map(active.items.map(x=>[x.id,x.version]))
  const old=new Set(active.books.map(b=>b.id))
  const fresh=c.items.filter(x=>x.version!==before.get(x.id))
  return ['design','banner','books','audio'].map(k=>fresh.filter(x=>x.kind===k).length+c.books.filter(x=>x.kind===k&&!old.has(x.id)).length)
 }
 async function collect(c,notify){
  const files=new Map(local),keys=[...new Set(c.items.flatMap(x=>[x.preview,x.image]))].filter(k=>!local.has(k))
  let i=0
  for(const k of keys){
   const keep=c.items.some(x=>x.preview===k||x.image===k&&(x.slot===state.fullCover||x.id===state.extraBanner))
   if(!notify&&!keep)continue
   const data=await read(k)
   if(!/^[a-zA-Z0-9+/]+=*$/.test(data))throw Error()
   const src='data:image/jpeg;base64,'+data
   const img=new Image();img.src=src;await img.decode()
   if(img.naturalWidth*img.naturalHeight>12000000)throw Error()
   if(keep)files.set(k,src)
   if(notify){progress=++i/keys.length;refresh()}
  }
  return files
 }
 async function sync(){
  phase='loading';progress=0;refresh()
  const c=pending,files=await collect(c,true)
  if(await read('commit')!=='OK')throw Error()
  install(c,files);pending=null;phase='done'
  if(page==='settings'&&param===1)draw()
  else if(document.body.dataset.full)applyTheme()
 }
 async function check(auto){
  if(checking)return
  checking=true;phase='checking';last=Date.now();refresh()
  try{
   if(!device)device=await read('id')
   const c=validate(JSON.parse(await read('catalog')))
   pending=c;changes=diff(c)
   if(changes.some(Boolean)){
    if(auto&&page!=='content240')await sync()
    else phase='available'
   }else if(c.revision!==active.revision||c.items.length!==active.items.length||c.books.length!==active.books.length){
    await sync();phase='current'
   }else phase='current'
  }catch(e){phase=e.message==='DENIED'?'denied':'error'}
  finally{checking=false;refresh()}
 }
 async function download(){
  if(checking)return
  checking=true
  try{await sync()}catch{phase='error'}finally{checking=false;refresh()}
 }
 function start(){
  if(started||location.protocol!=='file:')return
  started=true
  setTimeout(async()=>{
   try{
    const c=validate(JSON.parse(await read('local')))
    const files=await collect(c,false)
    if(!pending&&active.revision==null){install(c,files);applyTheme();if(page==='settings'&&param===1||page==='Home'&&state.extraBanner)draw()}
   }catch{}
   if(!last)check(true)
  },1200)
  const due=()=>{if(!document.hidden&&Date.now()-last>=1800000&&page!=='content240')check(true)}
  setInterval(due,300000);document.addEventListener('visibilitychange',due)
 }
 function view(){
  let body='<h1>Update</h1><p>MancStream 2.4.1</p>'
  if(device)body+='<p>'+t('Device','Gerät')+' · '+esc(device)+'</p>'
  const messages={
   denied:t('Waiting for owner approval in Blitz.','Warte auf Gerätefreigabe durch die Inhaberin bei Blitz.'),
   checking:t('Checking for updates…','Suche nach Updates …'),
   error:t('Update unavailable. Saved content is still available.','Update nicht erreichbar oder unvollständig. Gespeicherte Inhalte bleiben verfügbar.'),
   current:t('MancStream is up to date.','MancStream ist auf dem neuesten Stand.'),
   done:t('Content synchronized.','Inhalte erfolgreich synchronisiert.'),
   loading:t('Downloading…','Lade herunter …')
  }
  if(phase==='available'){
   const names=['Designs','Banner','E-Books',t('Audiobooks','Hörbücher')]
   body+='<h2>'+t('New content','Neue Inhalte')+'</h2>'+changes.map((n,i)=>n?'<p>'+names[i]+' · '+n+'</p>':'').join('')
   body+=button(t('Download update','Update herunterladen'),download,'wide')
  }else{
   body+='<p>'+messages[phase]+'</p>'
   if(phase==='loading')body+='<progress max="1" value="'+progress+'"></progress> '+Math.round(progress*100)+' %'
   if(!checking)body+=button(t('Check again','Erneut prüfen'),()=>check(false),'wide')
  }
  return body
 }
 let loading=''
 function theme(b,slot){
  const row=active.items.find(x=>slot>=0?x.slot===slot:slot<0&&x.kind==='banner'&&x.id===state.extraBanner)
  if(!row){delete b.dataset.art240;return}
  const [base,rim,glow,glass]=row.palette
  for(const [k,v] of Object.entries({base,rim,glow,glass}))b.style.setProperty('--'+k+'240',v)
  b.dataset.art240=row.kind
  if(row.kind==='banner'&&state.match!==false){
   b.style.setProperty('--base',base);b.style.setProperty('--accent',rim);b.style.setProperty('--glow',glow)
  }
  if(row.kind==='design'&&state.match===false)b.style.setProperty('--rim240',b.style.getPropertyValue('--accent'))
  const path=assets.get(row.image)
  const property=row.kind==='design'?'--artwork':'--image240'
  if(path)b.style.setProperty(property,'url("'+path+'")')
  else if(loading!==row.image){
   loading=row.image
   b.style.setProperty(property,'url("'+assets.get(row.preview)+'")')
   read(row.image).then(data=>{
    assets.set(row.image,'data:image/jpeg;base64,'+data)
    if(currentCover()===slot)applyTheme()
   }).catch(()=>{}).finally(()=>{loading=''})
  }
 }
 function preview(slot){const x=active.items.find(x=>x.slot===slot);return x?assets.get(x.preview):'full-'+slot+'.jpg'}
 function banners(){
  const rows=active.items.filter(x=>x.kind==='banner')
  return rows.length?'<h2>Banner</h2><div class="grid">'+rows.map(x=>button('<img style="width:100%" src="'+preview(x.slot)+'">'+esc(x.name),()=>{delete state.fullCover;state.match=true;set('extraBanner',x.id)})).join('')+'</div>':''
 }
 function banner(){
  const row=active.items.find(x=>x.kind==='banner'&&x.id===state.extraBanner)
  return row?'<img class="banner featured" src="'+(assets.get(row.image)||assets.get(row.preview))+'">':''
 }
 return {start,check,view,theme,preview,banners,banner}
})()

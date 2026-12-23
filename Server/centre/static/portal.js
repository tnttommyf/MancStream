'use strict'
const $=q=>document.querySelector(q),area=location.pathname.slice(1),query=new URLSearchParams(location.search)
if(query.has('lang'))localStorage.setItem('look',query.toString())
const look=new URLSearchParams(localStorage.getItem('look')||''),de=look.get('lang')==='de',t=(en,d)=>de?d:en
if(['audio','books','youtube'].includes(area)&&/^(?:[0-9]|10)$/.test(query.get('cover')))document.body.dataset.full=query.get('cover')
const headings={audio:t('Audiobooks','Hörbücher'),books:'E-Books',youtube:'YouTube'}
document.documentElement.lang=de?'de':'en-GB'
$('h1').textContent=headings[area]
const base=look.get('base')||'#0a1a31',light=parseInt(base.slice(1,3),16)>210
for(const [k,v] of Object.entries({base,accent:look.get('accent')||'#ffbb99',ink:light?'#101722':'#f4f6fd',surface:light?'#ffffff':'#040912'}))
 if(/^#[a-f0-9]{6}$/i.test(v))document.body.style.setProperty('--'+k,v)
const main=$('main'),say=msg=>$('#status').textContent=msg
function el(tag,txt='',parent=main){
 const e=document.createElement(tag);e.textContent=txt;parent.append(e);return e
}
function run(fn){return async()=>{try{say('');await fn()}catch(e){say(e.message||t('Operation failed','Vorgang fehlgeschlagen'))}}}
function btn(label,fn,parent=main){let b=el('button',label,parent);b.onclick=run(fn);return b}
function field(name,type='text',parent=main){
 let l=el('label',name,parent),e=el(type==='textarea'?'textarea':'input','',l)
 if(type!=='textarea')e.type=type
 return e
}
function select(options,fn,parent=main){
 const e=el('select','',parent)
 for(const [k,v] of options)e.add(new Option(v,k))
 e.onchange=run(()=>fn(e.value));return e
}
function link(title,url,parent=main){
 const u=new URL(url,location.href)
 if(u.origin!==location.origin&&u.protocol!=='https:')return
 const a=el('a',title,parent);a.href=u.href;a.className='button';return a
}
async function api(path,body){
 const r=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'X-MancStream':'1','Content-Type':body instanceof Blob?'application/octet-stream':'application/json'},body:body instanceof Blob?body:JSON.stringify(body),keepalive:!!path.startsWith('progress/')})
 if(!r.ok){
  const msg={401:t('Please sign in','Bitte anmelden'),403:t('Access denied. Check permissions or Premium.','Zugriff verweigert. Rechte oder Premium prüfen.'),404:t('Not available.','Nicht verfügbar.'),409:t('Select the same files again to resume.','Zum Fortsetzen dieselben Dateien erneut auswählen.'),415:t('Unsupported format or size','Format oder Größe nicht unterstützt'),422:t('Cannot read this file','Datei nicht lesbar'),429:t('Too many requests','Zu viele Anfragen'),503:t('Developer configuration missing','Entwicklerkonfiguration fehlt')}
  throw Object.assign(new Error(msg[r.status]||'HTTP '+r.status),{code:r.status})
 }
 return r.json()
}
let lib,active,stop=()=>{},sort='added',term=''
const inAudioApp=area==='audio'&&query.get('app')==='1'
const inBookApp=area==='books'&&query.get('app')==='1'
const pane=(inAudioApp||inBookApp)&&query.get('inline')
const accessPage=pane==='access'
const shelfPage=pane==='list'
if(accessPage||shelfPage){
 document.body.classList.add('embedded')
 $('header').hidden=true
 $('h1').hidden=true
}
function bookImport(){
 const picker=el('input')
 picker.type='file';picker.multiple=true;picker.hidden=true
 picker.accept='.epub,.pdf,.txt,.fb2,.cbz,application/pdf,application/epub+zip,text/plain'
 const open=btn(t('Import','Importieren'),()=>{picker.value='';picker.click()})
 open.style.cssText='width:100%;margin:12px 0;font-weight:700;color:var(--accent);min-height:50px'
 const progress=el('div')
 if(shelfPage){
  const folder=el('input')
  folder.type='file';folder.hidden=true;folder.multiple=true
  const android=/Android/.test(navigator.userAgent)
  if(android)folder.accept='application/x-mancstream-folder'
  else folder.setAttribute('webkitdirectory','')
  if(android||'webkitdirectory' in folder)btn(t('Import folder','Ordner importieren'),()=>{folder.value='';folder.click()})
  folder.onchange=run(async()=>{
   const books=Array.from(folder.files).filter(f=>/[.](epub|pdf|txt|fb2|cbz)$/i.test(f.name))
   if(!books.length)throw Error(t('No supported books','Keine unterstützten Bücher'))
   await upload(books,'','',progress)
  })
 }
 picker.onchange=run(async()=>{
  const files=Array.from(picker.files)
  if(!files.length)return
  if(files.some(f=>!/[.](epub|pdf|txt|fb2|cbz)$/i.test(f.name)))throw Error(t('Choose EPUB, PDF, TXT, FB2 or CBZ','Bitte EPUB, PDF, TXT, FB2 oder CBZ wählen'))
  progress.replaceChildren()
  open.disabled=true
  try{await upload(files,'','',progress)}finally{open.disabled=false}
 })
}
function readerLogin(){
 const panel=el('details')
 el('summary',t('Open with private address','Mit privater Adresse öffnen'),panel)
 const address=field(t('Private app address','Private App-Adresse'),'password',panel)
 address.autocomplete='off'
 btn(t('Open library','Bibliothek öffnen'),async()=>{
  const u=new URL(address.value.trim())
  if(u.origin!==location.origin||!/^#[a-f0-9]{64}$/.test(u.hash))throw Error(t('Check address','Adresse prüfen'))
  await api('device',{address:u.hash.slice(1)})
  await load()
 },panel)
}
function audioImport(parent){
 const picker=el('input','',parent)
 picker.type='file';picker.multiple=true;picker.hidden=true
 picker.accept='audio/*,.mp3,.m4a,.m4b,.aac,.flac,.wav,.ogg,.opus'
 const open=btn(t('Import','Importieren'),()=>{picker.value='';picker.click()},parent)
 open.style.cssText='width:100%;margin:12px 0;font-weight:700;color:var(--accent);min-height:50px'
 const directory=el('input','',parent)
 directory.type='file';directory.multiple=true;directory.hidden=true
 const android=/Android/.test(navigator.userAgent)
 if(android)directory.accept='application/x-mancstream-folder'
 else directory.setAttribute('webkitdirectory','')
 if(android||'webkitdirectory' in directory)btn(t('Import folder','Ordner importieren'),()=>{directory.value='';directory.click()},parent)
 const archive=el('input','',parent)
 archive.type='file';archive.accept='.zip,application/zip';archive.hidden=true
 btn(t('Import ZIP (48 MiB)','ZIP importieren (48 MiB)'),()=>{archive.value='';archive.click()},parent)
 const box=el('div','',parent)
 async function batch(files){
  files=Array.from(files).filter(f=>/[.](mp3|m4[ab]|aac|flac|wav|ogg|opus)$/i.test(f.name))
  if(!files.length)throw Error(t('No audio files','Keine Audiodateien'))
  box.replaceChildren()
  const controls=Array.from(main.querySelectorAll('button,input,select'))
  controls.forEach(x=>x.disabled=true)
  try{await upload(files,'','',box)}finally{controls.forEach(x=>x.disabled=false)}
 }
 directory.onchange=run(async()=>{
  const files=Array.from(directory.files)
  if(android&&window.audioPaths)files.forEach((f,i)=>f.audioPath=window.audioPaths[i])
  await batch(files)
 })
 archive.onchange=run(async()=>{if(archive.files.length)await batch(await window.unpackAudio(archive.files[0]))})
 picker.onchange=run(async()=>{
  box.replaceChildren()
  const files=Array.from(picker.files).filter(f=>/\.(mp3|m4[ab]|aac|flac|wav|ogg|opus)$/i.test(f.name))
  if(!files.length||files.length!==picker.files.length)throw Error(t('Choose audio files only','Bitte nur Audiodateien auswählen'))
  const sendFiles=async group=>{
   const controls=Array.from(main.querySelectorAll('button,input,select'))
   controls.forEach(x=>x.disabled=true)
   try{await upload(files,'',group,box)}
   finally{controls.forEach(x=>x.disabled=false)}
  }
  if(files.length===1)return sendFiles('')
  el('p',files.length+t(' files selected',' Dateien ausgewählt'),box)
  const title=field(t('Audiobook title','Hörbuchtitel'),'text',box)
  btn(t('Import as chapters','Als Kapitel importieren'),()=>{
   const value=title.value.trim()
   if(!value||value.length>240)throw Error(t('Enter a title','Bitte einen Titel eingeben'))
   return sendFiles('app/'+value.replaceAll('/','∕'))
  },box)
  btn(t('Import as separate books','Als einzelne Hörbücher importieren'),()=>sendFiles(''),box)
  btn(t('Cancel','Abbrechen'),()=>box.replaceChildren(),box)
 })
}
function deviceLabel(code){return code.match(/.{4}/g).join('-')}
async function waitForAccess(){
 const note=el('p',t('Checking device…','Gerät wird geprüft …'))
 let current
 async function poll(){
  if(!note.isConnected)return
  let delay=5000
  try{
   if(document.visibilityState!=='hidden'){
    const {ready,code}=await api('pair',{})
    if(!note.isConnected)return
    if(ready)return load()
    if(current&&current!==code){
     note.textContent=t('Allow cookies for library access.','Für den Bibliothekszugriff müssen Cookies erlaubt sein.')
     return
    }
    current=code
    note.textContent=t('Waiting for owner approval · Device ','Warte auf Freigabe durch die Inhaberin · Gerät ')+deviceLabel(code)
   }
  }catch{
   note.textContent=t('Connection interrupted. Retrying…','Verbindung unterbrochen. Neuer Versuch …')
   delay=20000
  }
  setTimeout(poll,delay)
 }
 await poll()
}
async function manageDevices(panel){
 const input=field(t('Device ID','Gerätekennung'),'text',panel)
 const list=el('div','',panel)
 async function refresh(){
  const devices=await api('devices')
  list.replaceChildren()
  for(const code of devices){
   const row=el('p',deviceLabel(code),list)
   btn(t('Revoke','Entziehen'),async()=>{
    await api('devices',{code,enable:false})
    await refresh()
   },row)
  }
 }
 btn(t('Authorize device','Gerät freigeben'),async()=>{
  const code=input.value.toLowerCase().replace(/[-\s]/g,'')
  if(!/^[a-f0-9]{20}$/.test(code))throw Error(t('Check device ID','Gerätekennung prüfen'))
  await api('devices',{code,enable:true})
  input.value=''
  await refresh()
 },panel)
 await refresh()
}
function login(){
 main.replaceChildren()
 if(shelfPage&&window.r2Portal)return waitForAccess()
 if(inAudioApp||inBookApp){
  const access=el('details')
  const summary=el('summary',t('Import','Importieren'),access);summary.className='button';summary.style.cssText='display:block;text-align:center;margin:14px 0;color:var(--accent)'
  if(accessPage)summary.textContent=t('Owner sign-in','Inhaberanmeldung')
  el('p',accessPage?t('Manage both libraries with your owner password.','Mit dem Inhaberpasswort beide Bibliotheken verwalten.'):inBookApp?t('Sign in as the owner to import e-books.','Zum Importieren von E-Books mit dem Inhaberpasswort anmelden.'):t('Sign in as the owner to import audiobooks.','Zum Importieren mit dem Inhaberpasswort anmelden.'),access)
  const pw=field(t('Password','Passwort'),'password',access)
  pw.autocomplete='current-password'
  if(inAudioApp){
   const feedback=el('p','',access);feedback.setAttribute('role','status')
   const submit=btn(t('Sign in','Anmelden'),async()=>{
    if(submit.disabled)return
    if(!pw.value){feedback.textContent=t('Enter owner password','Inhaberpasswort eingeben');return}
    submit.disabled=true
    feedback.textContent=t('Signing in…','Anmeldung läuft …')
    try{
     const response=await fetch('/api/login',{method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'X-MancStream':'1','Content-Type':'application/json'},
      body:JSON.stringify({name:'owner',password:pw.value}),signal:AbortSignal.timeout(20000)})
     if(response.status===401)throw Error(t('Incorrect owner password','Inhaberpasswort stimmt nicht mit OWNER_SECRET überein.'))
     if(!response.ok)throw Error('Cloudflare · HTTP '+response.status)
     pw.value=''
     let catalog
     try{catalog=await api('library')}catch(e){
      if(e.code===401)throw Error(t('Session cookie missing. Allow cookies.','Sitzung fehlt. Bitte Cookies zulassen.'))
      throw e
     }
     if(!catalog.owner)throw Error(t('Owner session missing','Inhabersitzung fehlt'))
     access.open=false
     await load(catalog)
    }catch(e){feedback.textContent=e.message;submit.disabled=false}
   },access)
   pw.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.click()}}
  }else btn(t('Sign in','Anmelden'),async()=>{await api('login',{name:'owner',password:pw.value});await load()},access)
  readerLogin()
  return
 }
 const name=field(t('Account','Konto')),pw=field(t('Password','Passwort'),'password')
 if(window.r2Portal){name.value='owner';name.readOnly=true}
 btn(t('Sign in','Anmelden'),async()=>{await api('login',{name:name.value,password:pw.value});await load()})
}
async function load(verified){
 stop();stop=()=>{};main.replaceChildren()
 if(window.r2Portal&&area==='youtube'){
  const status=await api('account/'+area)
  if(!status.enabled){
   say(t('Google sign-in requires server setup.','Google-Anmeldung erfordert die Servereinrichtung.'))
   el('p',t('Missing Cloudflare settings: ','Fehlende Cloudflare-Einstellungen: ')+(status.missing||[]).join(', '))
   el('p',t('Enable YouTube Data API v3 and register this web client redirect URI:','YouTube Data API v3 aktivieren und diese Weiterleitungsadresse beim Webclient eintragen:'))
   el('code',location.origin+'/oauth/youtube/callback')
   return
  }
  if(!status.linked){
   btn(t('Sign in with Google','Mit Google anmelden'),async()=>{
    const app=query.get('app')==='1'
    const result=await api('connect/youtube'+(app?'?app=1':''),{})
    location.assign(result.url)
   })
   return
  }
  return service()
 }
 try{lib=verified?.owner===true?verified:await api('library')}catch(e){if(e.code===401)return login();throw e}
 if(lib.guest&&area==='youtube')return login()
 if(accessPage){
  el('p',lib.owner?t('Signed in as owner','Als Inhaberin angemeldet'):t('Reader access active','Lesezugang aktiv'))
  if(lib.guest)btn(t('Owner sign-in','Inhaberanmeldung'),login)
  btn(t('Sign out','Abmelden'),async()=>{await api('logout',{});location.reload()})
  if(lib.guest)return
 }
 if(!pane){
 $('#account').textContent=lib.guest?'':lib.name+' '
 if(lib.guest)btn(t('Owner sign-in','Inhaber-Anmeldung'),login,$('#account'))
 else
 btn(t('Log out','Abmelden'),async()=>{stop();await api('logout',{});location.reload()},$('#account'))
 }
 if(area==='youtube')return service()
 if(lib.owner){
  const imports=shelfPage?el('details'):main
  if(shelfPage){imports.className='imports';el('summary',t('Import','Importieren'),imports)}
  if(inAudioApp&&!accessPage)audioImport(imports)
  if(inBookApp){
   const start=main.children.length
   bookImport()
   if(shelfPage)for(const child of Array.from(main.children).slice(start))imports.append(child)
  }
  if(area==='books'&&window.r2Portal)discoverBooks(el('section'))
  if(!shelfPage){
  const shared=el('details')
  el('summary',t('Library access','Bibliothekszugang'),shared)
  if(lib.address){
   const address=field(t('Private app address','Private App-Adresse'),'password',shared)
   address.readOnly=true;address.value=lib.address
   btn(t('Copy for MancStream','Für MancStream kopieren'),async()=>{await navigator.clipboard.writeText(lib.address);say(t('Copied','Kopiert'))},shared)
   el('p',t('Anyone with this address can read and download.','Wer diese Adresse hat, kann lesen und herunterladen.'),shared)
  }else el('p',t('All current and future books and audiobooks. Individual shares remain separate.','Alle bisherigen und zukünftigen Bücher und Hörbücher. Einzelfreigaben gelten unabhängig davon.'),shared)
  for(const name of lib.users){
   const box=field(name,'checkbox',shared);box.checked=lib.readers.includes(name)
   box.onchange=run(async()=>{
    box.disabled=true
    try{await api('reader',{name,enabled:box.checked});await load()}
    catch(e){box.checked=!box.checked;box.disabled=false;throw e}
   })
  }
  if(accessPage){shared.open=true;if(window.r2Portal)await manageDevices(shared);return}
  }
  if(!inAudioApp&&!inBookApp){
  const panel=el('details');el('summary',t('Import','Importieren'),panel)
  for(const folder of [false,true]){
   const file=field(folder?t('Folder','Ordner'):t('Files','Dateien'),'file',panel)
   file.multiple=true;if(folder)file.setAttribute('webkitdirectory','')
   file.onchange=run(()=>upload(file.files))
  }
  }
 }
 const search=field(t('Search','Suche'),'search');search.value=term
 search.oninput=()=>{term=search.value;render()}
 select([['added',t('Latest added','Zuletzt hinzugefügt')],['stamp',t('Continue','Fortsetzen')],['title',t('Title','Titel')],['author',t('Author','Autor')],['series',t('Series','Reihe')],['genre','Genre'],['language',t('Language','Sprache')]],k=>{sort=k;render()}).value=sort
 const list=el('div')
 function render(){
  list.replaceChildren()
  const rows=lib.books.filter(b=>b.kind===area&&Object.values(b.details).join(' ').toLowerCase().includes(term.toLowerCase())&&(sort!=='stamp'||b.stamp))
  rows.sort((a,b)=>['added','stamp'].includes(sort)?b[sort]-a[sort]:String(a.details[sort]||'').localeCompare(b.details[sort]||'',undefined,{numeric:true}))
  if(!rows.length)el('p',t('No matching shared books yet.','Noch keine passenden freigegebenen Bücher.'),list)
  for(const b of rows){
   if(shelfPage){libraryRow(b,list);continue}
   const a=el('article','',list)
   if(b.details.cover){const img=el('img','',a);img.loading='lazy';img.src='/api/cover/'+b.id}
   const d=el('div','',a)
   btn(b.details.title,()=>openBook(b),d)
   el('p',[b.details.author,b.details.series,b.details.narrator].filter(Boolean).join(' · '),d)
   if(lib.owner)btn(t('Edit & share','Bearbeiten & freigeben'),()=>edit(b),d)
  }
 }
 render()
 if(shelfPage&&lib.owner&&window.r2Portal&&/iPhone|iPad|iPod/.test(navigator.userAgent))enrich239(lib,list,render).catch(()=>{})
 if(shelfPage&&lib.guest&&window.r2Portal){
  async function sync(){
   if(!list.isConnected)return
   if(document.visibilityState!=='hidden'){
    try{
     const fresh=await api('library')
     if(!list.isConnected)return
     if(fresh.owner)return load()
     if(JSON.stringify(fresh.books)!==JSON.stringify(lib.books)){lib=fresh;render()}
    }catch(e){if(list.isConnected&&e.code===401)return login()}
   }
   setTimeout(sync,60000)
  }
  setTimeout(sync,60000)
 }
}
async function upload(files,book='',group='',parent=main,replace=''){
 const meter=el('progress','',parent);meter.max=1
 let duplicates=0
 for(const file of files){
  if(!/\.(mp3|m4[ab]|aac|flac|wav|ogg|opus|pdf|epub|txt|fb2|cbz)$/i.test(file.name)){if(files.length===1)throw Error(t('Unsupported file','Datei nicht unterstützt'));continue}
  const tags=area==='audio'&&window.audioTags?await window.audioTags(file):{}
  const folder=group||(file.audioPath||file.webkitRelativePath)?.split('/').slice(0,-1).join('/')||(tags.album?'album/'+(tags.author||'')+'/'+tags.album:'')
  const metadata={title:group?undefined:folder?tags.album:tags.title,author:tags.author,narrator:tags.narrator}
  if(inAudioApp)say(file.name+' …')
  const {id,offset,chunk}=await api('upload',{...(replace?{replace}:{}),metadata:area==='audio'?metadata:undefined,seconds:tags.seconds||await window.r2Portal?.duration(file),name:file.name,size:file.size,modified:file.lastModified,folder,book})
  let pos=offset
  do{
   const block=file.slice(pos,pos+(chunk||4*1024*1024))
   say(file.name+' · '+Math.floor(pos/file.size*100)+'%')
   const res=await api('upload/'+id+'?offset='+pos,block)
   if(res.duplicate)duplicates++
   if(res.needsCover&&tags.cover)await api('cover/'+res.book,tags.cover)
   if(res.needsCover&&area==='books'&&shelfPage){
    const cover=embeddedCover(file)
    const image=await cover.catch(()=>null)
    if(image)await api('cover/'+res.book,image).catch(()=>{})
   }
   pos+=block.size;meter.value=pos/file.size
  }while(pos<file.size)
 }
 say(t('Upload complete. Duplicates ','Upload abgeschlossen. Duplikate ')+duplicates)
 await load()
}
function edit(b){
 main.replaceChildren()
 const fields={}
 for(const [k,l] of Object.entries({title:t('Title','Titel'),author:t('Author','Autor'),narrator:t('Narrator','Sprecher'),series:t('Series','Reihe'),genre:'Genre',language:t('Language','Sprache'),description:t('Description','Beschreibung')})){
  fields[k]=field(l,k==='description'?'textarea':'text');fields[k].value=b.details[k]||''
 }
 if(lib.owner&&window.r2Portal){
  const target=select(b.files.map(f=>[f.id,f.name]),()=>{})
  const replacement=field(t('Replacement file (same format)','Ersatzdatei (gleiches Format)'),'file')
  const change=btn(t('Replace file','Datei ersetzen'),async()=>{
   if(!replacement.files.length)return say(t('Choose a file','Datei auswählen'))
   const original=b.files.find(f=>f.id===target.value)
   if(!original||!confirm(t('Replace ','Ersetzen: ')+original.name+'?'))return
   change.disabled=true
   try{await upload(replacement.files,b.id,'',main,original.id)}finally{change.disabled=false}
  })
 }
 const cover=field('Cover (JPEG, PNG)','file')
 const shared=!shelfPage&&area==='audio'&&window.r2Portal?field(t('Share with library readers','Für Bibliotheksnutzer freigeben'),'checkbox'):null
 if(shared)shared.checked=b.shared!==false
 const users=lib.users.filter(n=>!lib.readers.includes(n)||b.grants.includes(n)).map(name=>{const box=field(name,'checkbox');box.checked=b.grants.includes(name);return {box,name}})
 btn(t('Save','Speichern'),async()=>{
  if(cover.files.length)await api('cover/'+b.id,cover.files[0])
  await api('edit/'+b.id,{shared:shared?.checked,...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value])),grants:users.filter(x=>x.box.checked).map(x=>x.name)})
  await load()
 })
 if(area==='audio'){
  const add=field(t('Add chapters','Kapitel hinzufügen'),'file');add.multiple=true;add.onchange=run(()=>upload(add.files,b.id))
 }
 btn(t('Delete','Löschen'),async()=>{if(confirm(t('Delete permanently?','Endgültig löschen?'))){await api('delete/'+b.id,{});await load()}})
 btn(t('Back','Zurück'),load)
}
async function openBook(b){
 main.replaceChildren();active=b
 btn(t('Library','Bibliothek'),load)
 const meta=b.details,d=b.data
 el('h2',meta.title)
 if(meta.cover)el('img').src='/api/cover/'+b.id
 el('p',[meta.author,meta.narrator,meta.description].filter(Boolean).join('\n'))
 d.marks=d.marks||[]
 let queue=Promise.resolve()
 function save(){
  const data=JSON.parse(JSON.stringify(d))
  queue=queue.then(()=>api('progress/'+b.id,data)).catch(e=>say(e.message))
  return queue
 }
 const marks=el('div')
 function markList(action){
  marks.replaceChildren()
  for(const m of d.marks)btn(m.label,()=>action(m),marks)
 }
 if(area==='audio'){
  const audio=el('audio');audio.controls=true;audio.preload='metadata'
  const files=b.files,chapter=select(files.map((f,i)=>[i,f.name]),i=>play(+i,0,true))
  const stamp=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
  el('p',t('Duration ','Laufzeit ')+stamp(files.reduce((sum,f)=>sum+f.seconds,0)))
  let timer=0,ended=false,rate=1,started=false
  function play(i,at,auto){
   const f=files[i];if(!f)return
   started=false;chapter.value=i;d.file=f.id;d.time=at
   if(session&&window.MediaMetadata){
    const artwork=meta.cover?[{src:new URL('/api/cover/'+b.id,location.origin).href}]:[]
    session.metadata=new MediaMetadata({title:meta.title,artist:meta.author||'',album:f.name,artwork})
   }
   audio.src='/api/file/'+f.id
   audio.onloadedmetadata=()=>{audio.currentTime=at;audio.playbackRate=rate;started=true}
   if(auto)audio.play().catch(e=>say(e.message))
  }
  const session=navigator.mediaSession
  const actions={
   play:()=>audio.play().catch(e=>say(e.message)),pause:()=>audio.pause(),
   nexttrack:()=>play(+chapter.value+1,0,true),previoustrack:()=>play(+chapter.value-1,0,true),
   seekbackward:e=>audio.currentTime=Math.max(0,audio.currentTime-(e.seekOffset||15)),
   seekforward:e=>audio.currentTime=Math.min(audio.duration||Infinity,audio.currentTime+(e.seekOffset||15)),
   seekto:e=>{if(Number.isFinite(e.seekTime))audio.currentTime=e.seekTime}
  }
  function bind(enabled){
   if(!session)return
   for(const [key,fn] of Object.entries(actions)){
    try{session.setActionHandler(key,enabled?fn:null)}catch{}
   }
   if(!enabled)session.metadata=null
  }
  bind(true)
  audio.onerror=()=>say(t('Cannot play this format or stream','Format oder Stream nicht abspielbar'))
  audio.onended=()=>{if(!expired()&&!ended&&+chapter.value+1<files.length)play(+chapter.value+1,0,true);else save()}
  for(const n of [-1,1])btn(n<0?t('Previous','Vorheriges'):t('Next','Nächstes'),()=>play(+chapter.value+n,0,true))
  for(const n of [-30,-15,15,30])btn((n>0?'+':'')+n+' s',()=>audio.currentTime=Math.max(0,audio.currentTime+n))
  select([1,.5,.75,1.25,1.5,1.75,2].map(n=>[n,n+'×']),n=>{rate=+n;audio.playbackRate=rate})
  const info=el('p')
  select([[0,t('Sleep timer · off','Sleep Timer · aus')],...[5,10,15,20,30,45,60,90,120].map(n=>[n,n+' min']),[-1,t('Chapter end','Kapitelende')],[-2,t('Custom','Eigene Zeit')]],n=>{
   if(n==='-2')n=Number(prompt('Minuten / Minutes'))
   delete info.dataset.expired;timer=n>0?Date.now()+n*60000:0;ended=n==='-1'
  })
  function persist(){if(started){d.time=audio.currentTime;save()}}
  function expired(){
   if(!timer||Date.now()<timer)return false
   timer=0;ended=true;info.dataset.expired='1';audio.pause();persist();return true
  }
  audio.onplaying=()=>{if(!timer&&info.dataset.expired){ended=false;delete info.dataset.expired}}
  audio.ontimeupdate=expired
  const tick=setInterval(()=>{
   info.textContent=timer?stamp(Math.max(0,(timer-Date.now())/1000)):''
   expired()
  },1000)
  const sync=setInterval(()=>{if(!audio.paused)persist()},10000)
  audio.onpause=persist
  window.onpagehide=persist
  stop=()=>{bind(false);audio.onplaying=audio.ontimeupdate=audio.onended=audio.onerror=audio.onloadedmetadata=null;clearInterval(tick);clearInterval(sync);audio.onpause=null;window.onpagehide=null;persist();audio.pause();audio.removeAttribute('src');audio.load()}
  const jump=m=>play(Math.max(0,files.findIndex(f=>f.id===m.file)),m.time||0,false)
  btn(t('Bookmark','Lesezeichen'),()=>{d.marks.push({file:d.file,time:audio.currentTime,label:(+chapter.value+1)+' · '+stamp(audio.currentTime)});markList(jump);save()})
  markList(jump);jump(d)
 }else{
  const path='/api/file/'+b.files[0].id
  if(shelfPage&&/\.pdf$/i.test(b.files[0].name)){
   link(t('Offline download','Offline-Download'),path+'?download=1')
   return readPDF(path,d,save)
  }
  if(b.files[0].name.toLowerCase().endsWith('.pdf'))link(t('Original PDF','Original-PDF'),path)
  if(window.r2Portal&&/\.pdf$/i.test(b.files[0].name)){
   link(t('Offline download','Offline-Download'),path+'?download=1');return
  }
  let pages
  let n=d.page||0,total=1
  const prefs=d.style=d.style||{size:18,font:'serif',line:1.7,tone:0}
  const text=el('div');text.id='reader'
  const mode=select([[0,t('Night','Nacht')],[1,t('Light','Hell')],[2,'Sepia']],v=>{prefs.tone=+v;style();save()});mode.value=prefs.tone
  select(['serif','sans-serif','monospace'].map(v=>[v,v]),v=>{prefs.font=v;style();save()}).value=prefs.font
  for(const k of ['size','line']){
   const slider=field(k==='size'?t('Size','Schriftgröße'):t('Line spacing','Zeilenabstand'),'range')
   slider.min=k==='size'?12:1;slider.max=k==='size'?40:2.5;slider.step=k==='size'?1:.1;slider.value=prefs[k]
   slider.onchange=()=>{prefs[k]=+slider.value;style();save()}
  }
  function style(){
   Object.assign(text.style,{background:['#101319','#fff','#f5e5c4'][prefs.tone],color:prefs.tone?'#18120c':'#f8f8f8',fontSize:prefs.size+'px',fontFamily:prefs.font,lineHeight:prefs.line,overflowY:'auto',maxHeight:d.scroll?'none':'63vh'})
  }
  btn(t('Scroll / pages','Scrollen / Seiten'),()=>{d.scroll=!d.scroll;style();save()})
  const progress=el('p'),toc=el('select')
  toc.onchange=run(()=>read(+toc.value))
  async function read(i){
   if(i<0)return
   if(window.r2Portal&&!pages)pages=await window.r2Portal.bookPages(b.files[0])
   const data=pages?pages(i):await api('file/'+b.files[0].id+'?page='+i)
   total=data.count;n=i;d.page=i;text.textContent=data.text||''
   if(data.image)el('img','',text).src='data:image/jpeg;base64,'+data.image
   if(!toc.options.length)for(let k=0;k<total;k++)toc.add(new Option(String(k+1),k))
   toc.value=i;progress.textContent=(i+1)+' / '+total+' · '+Math.round((i+1)*100/total)+'%'
   style();text.scrollTop=d.offset||0;save()
  }
  const jump=i=>{if(i>=0&&i<total){d.offset=0;return read(i)}}
  btn(t('Previous','Zurück'),()=>jump(n-1));btn(t('Next','Weiter'),()=>jump(n+1))
  let start=0;text.ontouchstart=e=>start=e.touches[0].clientX
  text.ontouchend=e=>{const dx=e.changedTouches[0].clientX-start;if(Math.abs(dx)>65)run(()=>jump(n-Math.sign(dx)))()}
  let delay;text.onscroll=()=>{d.offset=text.scrollTop;clearTimeout(delay);delay=setTimeout(save,700)}
  btn(t('Bookmark','Lesezeichen'),()=>{d.marks.push({page:n,label:String(n+1)});markList(m=>jump(m.page));save()})
  markList(m=>jump(m.page));try{await read(n)}catch(e){say(e.message)}
 }
 const downloads=el('details');el('summary',t('Offline downloads','Offline-Downloads'),downloads)
 for(const f of b.files)link(f.name,'/api/file/'+f.id+'?download=1',downloads)
}
if(area==='youtube'){
 window.youtubeReturn=raw=>run(async()=>{
  if(!raw)throw Error(t('Sign-in cancelled','Anmeldung abgebrochen'))
  const u=new URL(raw)
  if(u.protocol!=='mancstreamyt:'||u.host!=='callback'||!u.searchParams.get('code'))throw Error(t('No access granted','Zugriff nicht erteilt'))
  await api('finish/youtube',Object.fromEntries(u.searchParams))
  await load()
 })()
}
let ytReady
function embeddedYoutube(parent,videoId,playlistId){
 const url=videoId?'https://www.youtube.com/watch?v='+encodeURIComponent(videoId):'https://www.youtube.com/playlist?list='+encodeURIComponent(playlistId)
 const frame=el('iframe','',parent);frame.allowFullscreen=true
 frame.title='YouTube'
 frame.style.cssText='width:100%;aspect-ratio:16/9;min-height:200px;border:none'
 const src=new URL('https://www.youtube-nocookie.com/embed/'+(videoId?encodeURIComponent(videoId):'videoseries'))
 if(!videoId)src.searchParams.set('list',playlistId)
 src.searchParams.set('origin',location.origin)
 src.searchParams.set('enablejsapi','1')
 src.searchParams.set('playsinline','1')
 frame.src=src.href
 const fallback=()=>{
  if(!frame.isConnected)return
  frame.remove()
  el('p',t('Embedded playback unavailable.','Dieses Video kann hier nicht eingebettet werden.'),parent)
  link(t('Open on YouTube','Auf YouTube öffnen'),url,parent)
 }
 ytReady??=new Promise((resolve,reject)=>{
  window.onYouTubeIframeAPIReady=resolve
  const script=document.createElement('script')
  script.src='https://www.youtube.com/iframe_api';script.onerror=reject;document.head.append(script)
 })
 ytReady.then(()=>{if(frame.isConnected)new YT.Player(frame,{events:{onError:fallback}})}).catch(fallback)
 parent.scrollIntoView()
}
function service(){
 if(!window.r2Portal)btn(t('Connect','Verbinden'),async()=>location.assign((await api('connect/'+area,{})).url))
 btn(t('Disconnect','Konto trennen'),async()=>{await api('disconnect/'+area,{});await load()})
 const q=field(t('Search','Suche'),'search')
 const type=select([['video','Videos'],['channel',t('Channels','Kanäle')],['playlist','Playlists']],()=>{})
 const call=(op,uri)=>api('service/'+area,{op,uri,q:q.value})
 btn(t('Search','Suchen'),()=>show(type.value))
 for(const [op,label] of Object.entries({subscriptions:t('Subscriptions','Abos'),likes:t('Liked videos','Lieblingsvideos'),playlists:'Playlists'}))btn(label,()=>show(op))
 const player=el('div'),results=el('div')
 async function show(op,uri){
  results.replaceChildren()
  const rows=await call(op,uri)
  if(!rows.length)el('p',t('No results','Keine Treffer'),results)
  for(const r of rows){
   const card=el('article','',results)
   if(r.image){const img=el('img','',card);img.loading='lazy';img.src=r.image}
   const d=el('div','',card)
   el('strong',r.title,d);el('p',r.description,d)
   {
    const {channelId,videoId,playlistId}=r.id
    if(channelId)btn(t('Channel videos','Kanalvideos'),()=>show('channelVideos',channelId),d)
    else if(videoId||playlistId)btn('Play',()=>{
     player.replaceChildren()
     embeddedYoutube(player,videoId,playlistId)
    },d)
   }
  }
 }
}
run(async()=>{
 const address=location.hash.slice(1)
 if(address&&['books','audio'].includes(area)){
  history.replaceState(null,'',location.pathname+location.search)
  await api('device',{address})
 }
 await load()
})()


async function discoverBooks(panel){
 const found=[]
 try{
  let cursor=''
  do{
   if(!panel.isConnected)return
   const r=await api('objects?cursor='+encodeURIComponent(cursor))
   found.push(...r.files)
   cursor=r.cursor
  }while(cursor)
 }catch{
  el('p',t('Unable to check Cloudflare files.','Cloudflare-Dateien konnten nicht geprüft werden.'),panel)
  btn(t('Try again','Erneut versuchen'),()=>{panel.replaceChildren();return discoverBooks(panel)},panel)
  return
 }
 if(!found.length||!panel.isConnected)return
 el('h2',t('Found in Cloudflare','In Cloudflare gefunden')+' · '+found.length,panel)
 el('p',t('Selected books will be shared with everyone who has your library address. Originals remain in R2.','Alle mit deiner Bibliotheksadresse können die ausgewählten Bücher lesen. Die Originale bleiben in R2.'),panel)
 const details=el('details','',panel)
 el('summary',t('Review selection','Auswahl prüfen'),details)
 const choices=found.map(file=>{
  const box=field(file.key,'checkbox',details)
  box.checked=true
  return {file,box}
 })
 const add=btn(t('Add selected books','Auswahl übernehmen'),async()=>{
  const files=choices.filter(x=>x.box.checked).map(x=>x.file)
  if(!files.length)return
  add.disabled=true
  try{
   for(let i=0;i<files.length;i+=20){
    say(i+' / '+files.length)
    await api('objects',{files:files.slice(i,i+20)})
   }
   sort='added';term='';say(t('Books added','Bücher übernommen'));await load()
  }finally{add.disabled=false}
 },panel)
}

function libraryRow(b,list){
 const row=el('article','',list);row.className='libraryRow'
 const open=btn('',()=>openBook(b),row);open.className='readTitle'
 const spine=el('span','',open);spine.className='spine'
 const title=b.details.title||b.files[0]?.name||'–'
 spine.textContent=title.slice(0,1).toUpperCase()
 if(b.details.cover){
  const img=el('img','',spine);img.alt='';img.loading='lazy'
  img.onerror=()=>img.remove()
  img.src='/api/cover/'+b.id
 }
 const text=el('span','',open)
 el('strong',title,text)
 if(b.details.author)el('small',b.details.author,text)
 if(area==='audio'){
  const seconds=b.files.reduce((n,f)=>n+Number(f.seconds||0),0)
  const info=[b.details.narrator,seconds>0?Math.floor(seconds/3600)+':'+String(Math.floor(seconds/60)%60).padStart(2,'0')+':'+String(Math.floor(seconds)%60).padStart(2,'0'):''].filter(Boolean)
  if(info.length)el('small',info.join(' · '),text)
 }
 if(!lib.owner)return
 const editButton=btn('',()=>edit(b),row);editButton.className='pencil'
 editButton.setAttribute('aria-label',t('Edit ','Bearbeiten ')+title)
 editButton.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l5-1 12-12-4-4L5 15zM14 6l4 4M5 15l4 4"/></svg>'
}

async function readPDF(path,state,save){
 const block=el('section')
 const moduleURL='/static/pdf.mjs'
 const pdf=await import(moduleURL)
 if(!block.isConnected)return
 pdf.GlobalWorkerOptions.workerSrc='/static/pdf.worker.mjs'
 const task=pdf.getDocument({url:path,isEvalSupported:false,useWasm:false,disableAutoFetch:true,disableStream:true})
 let renderer
 stop=()=>{renderer?.cancel();task.destroy().catch(()=>{})}
 const doc=await task.promise
 if(!block.isConnected)return
 const prev=btn(t('Previous','Zurück'),()=>show(state.page-1),block)
 const count=el('span','',block)
 const next=btn(t('Next','Weiter'),()=>show(state.page+1),block)
 const canvas=el('canvas','',block)
 canvas.style.cssText='display:block;width:100%;margin-top:10px'
 async function show(index){
  if(index<0||index>=doc.numPages)return
  prev.disabled=next.disabled=true
  try{
   const sheet=await doc.getPage(index+1)
   if(!block.isConnected)return
   const size=sheet.getViewport({scale:1})
   const scale=Math.min(1800/Math.max(size.width,size.height),block.clientWidth*Math.max(2,devicePixelRatio)/size.width)
   const viewport=sheet.getViewport({scale})
   canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
   renderer=sheet.render({canvasContext:canvas.getContext('2d'),viewport})
   await renderer.promise
   sheet.cleanup()
   count.textContent=' '+(index+1)+' / '+doc.numPages+' '
   state.page=index;save()
  }finally{prev.disabled=state.page===0;next.disabled=state.page===doc.numPages-1}
 }
 await show(Math.max(0,Math.min(state.page||0,doc.numPages-1)))
}

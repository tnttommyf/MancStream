'use strict'
const guide=new Map()
function xmlDate(v){
  const m=/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\s*([+-]\d\d\d\d)?/.exec(v)
  return m?Date.parse(m[1]+'-'+m[2]+'-'+m[3]+'T'+m[4]+':'+m[5]+':'+m[6]+(m[7]||'Z')):NaN
}
window.importGuide=xml=>{
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  if(doc.querySelector('parsererror'))return
  const next=new Map()
  for(const p of doc.querySelectorAll('programme')){
    const start=xmlDate(p.getAttribute('start')),end=xmlDate(p.getAttribute('stop')),id=p.getAttribute('channel')
    if(!id||!(end>start))continue
    if(!next.has(id))next.set(id,[])
    next.get(id).push({start,end,title:p.querySelector('title')?.textContent||'—'})
  }
  for(const list of next.values())list.sort((a,b)=>a.start-b.start)
  guide.set(lib.selected,next)
  draw()
}
function programmes(x){
  return guide.get(lib.selected)?.get(x.meta['tvg-id'])||[]
}
function epg(x,full=false){
  const now=Date.now()
  return programmes(x).filter(p=>p.end>now).slice(0,full?100:2).map(p=>{
    const current=p.start<=now
    return '<p>'+new Date(p.start).toLocaleString(state.de?'de':'en-GB',{weekday:'short',hour:'2-digit',minute:'2-digit'})+' · '+esc(p.title)+'</p>'+
      (current?'<progress max="'+(p.end-p.start)+'" value="'+(now-p.start)+'"></progress>':
      button('⏰ '+t('Remind me','Erinnern'),()=>remind(p.start,x.name+' · '+p.title)))
  }).join('')
}
function television(){
  return button(t('Import XMLTV file','XMLTV-Datei importieren'),()=>send('guide'),'wide')+
    button(t('TV Guide','TV-Programm')+' · '+(guide.get(lib.selected)?.size||0),()=>go('guide'),'wide')+
    button(t('Favourite Channels','Lieblingssender'),()=>{go('kind','live');filter=1;draw()},'wide')
}
function guideList(){
  const channels=items.filter(x=>x.kind==='live'&&programmes(x).length&&match(x,filter))
  return '<h1>'+t('TV Guide','TV-Programm')+'</h1><input type="search" id="query" value="'+esc(filter)+'">'+channels.slice(0,limit).map(x=>button('▶ '+esc(x.name),()=>play(x),'wide')+epg(x)).join('')+(channels.length>limit?button('+',()=>{limit+=60;draw()}):'')
}
function remind(time,title){
  const d=new Date(time)
  if(quiet(d,(state.holidays||'').includes(localDay(d)))){
    if(d.getHours()>=21)d.setDate(d.getDate()+1)
    d.setHours(7,0,0,0)
  }
  send('remind',title,{time:d.getTime()})
}
function localDay(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}

async function derive(password,salt){
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
function base64(bytes){
  let s=''
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.slice(i,i+8192))
  return btoa(s)
}
async function archive(password,obj){
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},await derive(password,salt),new TextEncoder().encode(JSON.stringify(obj)))
  return ['MS1',salt,iv,new Uint8Array(ciphertext)].map((v,i)=>i?base64(v):v).join('.')
}
async function unarchive(password,text){
  const [version,...parts]=text.trim().split('.')
  if(version!=='MS1'||parts.length!==3)throw Error()
  const [salt,iv,data]=parts.map(s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0)))
  const result=await crypto.subtle.decrypt({name:'AES-GCM',iv},await derive(password,salt),data)
  return JSON.parse(new TextDecoder().decode(result))
}
async function backup(restore){
  const pass=value('secret'),field=document.querySelector('#archive')
  try{
    if(pass.length<10)throw Error()
    if(restore){
      const imported=await unarchive(pass,field.value)
      if(!imported.records||typeof imported.records!=='object')throw Error()
      const records={}
      for(const x of items){
        const r=imported.records[x.id]
        if(!r)continue
        records[x.id]={}
        for(const k of ['time','duration','position','seconds','added'])if(Number.isFinite(r[k]))records[x.id][k]=r[k]
        for(const k of ['done','fav'])if(typeof r[k]==='boolean')records[x.id][k]=r[k]
      }
      book.records={...book.records,...records};save()
      document.querySelector('#result').textContent='✓ '+Object.keys(records).length
    }else{
      field.value=await archive(pass,{records:book.records})
      field.focus();field.select()
    }
  }catch{document.querySelector('#result').textContent=t('Check password, backup and device encryption support','Passwort, Backup und Geräteunterstützung prüfen')}
}
function storage(){
  return button(t('Clear cache','Cache leeren'),()=>send('clear'),'wide')+'<p>'+t('Current playlist history, progress and favourites. Copy the encrypted text to a safe place. Restore merges matching entries.','Verlauf, Fortschritt und Favoriten der aktuellen Playlist. Verschlüsselten Text sicher kopieren. Wiederherstellung führt passende Einträge zusammen.')+'</p>'+
    '<input id="secret" type="password" placeholder="'+t('Password (10+ characters)','Passwort (ab 10 Zeichen)')+'"><textarea id="archive" class="wide" rows="6"></textarea><p id="result"></p>'+
    button('Backup',()=>backup(false))+button(t('Restore','Wiederherstellen'),()=>backup(true))
}
window.expand=id=>{const x=itemMap.get(id);if(x)play(x)}
function preview(xs,n){
  if(book.max&&n>book.max)return
  send('preview','',{ids:xs.slice(0,n).map(x=>x.id)})
}
function liveList(xs){
  const found=xs.filter(x=>match(x,filter))
  return '<h2>'+esc(param.title)+'</h2><input id="query" type="search" placeholder="'+t('Search','Suche')+'" value="'+esc(filter)+'">'+
    [1,2,4].filter(n=>found.length>=n&&(!book.max||book.max>=n)).map(n=>button('▣ × '+n,()=>preview(found,n))).join('')+
    found.slice(0,limit).map(x=>'<section>'+button('<div class="logo">'+image(x)+'</div>'+esc(x.name),()=>preview([x],1),'wide')+
    button('▶',()=>play(x))+button(fav(x)?'★':'☆',()=>{patch(x,{fav:!fav(x)});save();draw()} )+'</section>'+epg(x)).join('')+
    (found.length>limit?button('+',()=>{limit+=60;draw()}):'')
}
window.swipe=(id,direction)=>{
  const x=itemMap.get(id)
  if(x?.kind!=='live')return
  const list=items.filter(y=>y.kind==='live'&&y.group===x.group)
  play(list[(list.indexOf(x)+direction+list.length)%list.length])
}

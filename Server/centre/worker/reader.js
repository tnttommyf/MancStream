import {unzipSync} from 'fflate'
async function bookPages(file){
 const url='/api/file/'+file.id
 const suffix=file.name.split('.').pop().toLowerCase()
 if(suffix==='pdf')return null
 if(file.size>32*1024*1024)throw Error(t('Please download this large book','Bitte dieses große Buch herunterladen'))
 const r=await fetch(url)
 if(!r.ok)throw Error('HTTP '+r.status)
 const data=new Uint8Array(await r.arrayBuffer())
 const decode=b=>new TextDecoder().decode(b)
 const xml=b=>{
  const doc=new DOMParser().parseFromString(decode(b),'application/xml')
  if(doc.querySelector('parsererror'))throw Error(t('Invalid book','Buch nicht lesbar'))
  return doc
 }
 const pages=[]
 function add(text){
  text=text.trim()
  for(let i=0;i<text.length;i+=5000)pages.push({text:text.slice(i,i+5000)})
 }
 function content(doc){
  for(const node of doc.querySelectorAll('script,style,head'))node.remove()
  const blocks=doc.querySelectorAll('p,h1,h2,h3,h4,li')
  add(blocks.length?Array.from(blocks,x=>x.textContent).join('\n\n'):doc.documentElement.textContent)
 }
 if(suffix==='txt')add(decode(data))
 else if(suffix==='fb2')content(xml(data))
 else{
  let budget=48*1024*1024
  const files=unzipSync(data,{filter:f=>{
   if(!(suffix==='cbz'?/\.(jpe?g|png|webp)$/i:/\.(xml|opf|x?html?)$/i).test(f.name))return false
   budget-=f.originalSize
   if(budget<0)throw Error(t('Book too large','Buch zu groß'))
   return true
  }})
  if(suffix==='cbz'){
   for(const name of Object.keys(files).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})))pages.push({bytes:files[name]})
  }else{
   if(files['META-INF/encryption.xml'])throw Error(t('Protected EPUB','Geschütztes EPUB'))
   const opf=xml(files['META-INF/container.xml']).querySelector('rootfile').getAttribute('full-path')
   const doc=xml(files[opf])
   const names=new Map(Array.from(doc.querySelectorAll('item'),n=>[n.id,n.getAttribute('href')]))
   for(const part of doc.querySelectorAll('itemref')){
    const name=decodeURIComponent(new URL(names.get(part.getAttribute('idref')),'https://book.invalid/'+opf).pathname.slice(1))
    if(files[name])content(xml(files[name]))
   }
  }
 }
 if(!pages.length)throw Error(t('No readable pages','Keine lesbaren Seiten'))
 return i=>{
  const p=pages[i]
  if(!p)throw Error(t('Page unavailable','Seite nicht verfügbar'))
  let image
  if(p.bytes){
   let raw=''
   for(let j=0;j<p.bytes.length;j+=8192)raw+=String.fromCharCode(...p.bytes.subarray(j,j+8192))
   image=btoa(raw)
  }
  return {count:pages.length,text:p.text,image}
 }
}
async function duration(file){
 if(!/\.(mp3|m4[ab]|aac|flac|wav|ogg|opus)$/i.test(file.name))return 0
 const audio=new Audio(),url=URL.createObjectURL(file)
 try{return await new Promise(resolve=>{
  const timeout=setTimeout(()=>resolve(0),4500)
  audio.onloadedmetadata=audio.onerror=()=>{clearTimeout(timeout);resolve(Number.isFinite(audio.duration)?audio.duration:0)}
  audio.preload='metadata';audio.src=url
 })}finally{URL.revokeObjectURL(url)}
}
window.r2Portal={duration,bookPages}

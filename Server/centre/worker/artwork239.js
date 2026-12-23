// Only the owner's inline iOS shelf fills missing artwork.
const cleanBookText=value=>(value||'').replace(/_/g,' ').replace(/\.(epub|pdf|fb2|cbz|m4[ab]|mp3|flac|ogg|opus|wav|aac)$/i,'').replace(/\s*\[(?:epub|pdf|unabridged|ungekürzt|\d+\s*kbps)\]$/i,'').replace(/\s+/g,' ').trim()
async function extract239(f,meta){
 const path='/api/file/'+f.id
 if(/\.pdf$/i.test(f.name)){
  const url='/static/pdf.mjs',pdf=await import(url)
  pdf.GlobalWorkerOptions.workerSrc='/static/pdf.worker.mjs'
  const task=pdf.getDocument({url:path,isEvalSupported:false,useWasm:false,disableAutoFetch:true,disableStream:true})
  try{
   const page=await (await task.promise).getPage(1),v=page.getViewport({scale:1})
   const size=page.getViewport({scale:700/Math.max(v.width,v.height)})
   const c=document.createElement('canvas')
   c.width=size.width;c.height=size.height
   await page.render({canvasContext:c.getContext('2d'),viewport:size}).promise
   return await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.88))
  }finally{await task.destroy()}
 }
 const audio=area==='audio'
 if(!audio&&(!/\.(epub|cbz|fb2)$/i.test(f.name)||f.size>32*1024**2))return
 const r=await fetch(path,{headers:audio?{Range:'bytes=0-5242879'}:{}})
 if(!r.ok||audio&&r.status!==206)return
 const file=new File([await r.blob()],f.name,{type:r.headers.get('Content-Type')})
 if(audio){
  const tags=await window.audioTags(file)
  meta.title=tags.album;meta.author=tags.author
  return tags.cover
 }
 if(/\.fb2$/i.test(f.name)){
  const xml=new DOMParser().parseFromString(await file.text(),'application/xml')
  const pic=xml.querySelector('coverpage image')
  const id=pic?.getAttribute('l:href')||pic?.getAttribute('xlink:href')
  const raw=id&&xml.getElementById(id.slice(1))?.textContent
  if(raw&&raw.length<7200000)return new Blob([Uint8Array.from(atob(raw),c=>c.charCodeAt(0))])
  return
 }
 return embeddedCover(file,meta)
}
async function enrich239(shelf,list,render){
 for(const b of shelf.books){
  if(!list.isConnected||lib!==shelf)return
  if(b.kind!==area||!b.files.length)continue
  const d=b.details,f=b.files[0],key='cover239:'+b.id+':'+b.files.length
  if(Number(localStorage.getItem(key))>Date.now())continue
  const meta={}
  try{
   const derived=d.title===f.name.replace(/\.[^.]+$/,'')||!d.title
   let image
   if(!d.cover||derived&&!d.author)image=await extract239(f,meta).catch(()=>null)
   if(!list.isConnected||lib!==shelf)return
   const title=cleanBookText(derived&&meta.title||d.title||f.name)
   const author=cleanBookText(d.author||meta.author)
   if(title!==d.title||author!==(d.author||'')){
    await api('edit/'+b.id+'?fill=1',{title,author,before:[d.title,d.author]})
    Object.assign(d,{title,author});render()
   }
   if(!d.cover){
    if(image)await api('cover/'+b.id+'?fill=1',image)
    else if(meta.isbn||d.isbn||author) {
     if(!await api('lookup/'+b.id,{isbn:meta.isbn||d.isbn})) {
      localStorage.setItem(key,Date.now()+7*86400000);continue
     }
    }else{localStorage.setItem(key,Date.now()+7*86400000);continue}
    d.cover=true;render()
   }
   localStorage.setItem(key,Date.now()+30*86400000)
  }catch{localStorage.setItem(key,Date.now()+3600000)}
  await new Promise(resolve=>setTimeout(resolve,1100))
 }
}

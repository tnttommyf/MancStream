import html from '../static/index.html'
import css from '../static/portal.css'
import portal from './dist/portal.txt'

const bytes = s => new TextEncoder().encode(s)
const id = () => crypto.randomUUID()
const hex = b => Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('')
const sha = async s => hex(await crypto.subtle.digest('SHA-256',bytes(s)))
function check(ok,status=400){if(!ok)throw new Response(null,{status})}
const json = x => Response.json(x)
const page = (data,type) => new Response(data,{headers:{'Content-Type':type+'; charset=utf-8'}})
const media = {mp3:'audio/mpeg',m4b:'audio/mp4',m4a:'audio/mp4',wav:'audio/wav',aac:'audio/aac',ogg:'audio/ogg',opus:'audio/ogg',flac:'audio/flac',pdf:'application/pdf',txt:'text/plain',epub:'application/epub+zip',fb2:'application/xml',cbz:'application/vnd.comicbook+zip'}
const ext = name => name.split('.').pop().toLowerCase()
const chunk = 8*1024*1024
async function read(bucket,key,fallback){
 const obj=await bucket.get(key)
 return obj ? obj.json() : fallback
}
// A failed compare-and-swap never replaces another upload's catalogue.
async function update(bucket,change){
 for(let attempt=0;attempt<5;attempt++){
  const obj=await bucket.get('v1/catalog')
  const books=obj?await obj.json():[]
  const value=change(books)
  const onlyIf=obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}
  if(await bucket.put('v1/catalog',JSON.stringify(books),{onlyIf}))return value
 }
 check(false,409)
}
async function route(req,env){
 const u=new URL(req.url),path=u.pathname,bucket=env.LIBRARY
 const post=req.method==='POST'
 check(post||['GET','HEAD'].includes(req.method),405)
 if(post){
  check(req.headers.get('X-MancStream')==='1'&&(!req.headers.has('Origin')||req.headers.get('Origin')===u.origin),403)
  const limit=path.startsWith('/api/upload/')?chunk:path.startsWith('/api/cover/')?5*1024**2:65536
  check(+req.headers.get('Content-Length')<=limit,413)
  if(!req.headers.has('Content-Length')){
   const chunks=[]
   let size=0
   for await(const part of req.body){
    size+=part.byteLength
    check(size<=limit,413)
    chunks.push(part)
   }
   req=new Request(req.url,{method:'POST',headers:req.headers,body:new Blob(chunks)})
  }
 }
 if(path==='/')return Response.redirect(u.origin+'/books?lang=de',302)
 if(['/audio','/books'].includes(path))return page(html,'text/html')
 if(path==='/static/portal.css')return page(css,'text/css')
 if(path==='/static/portal.js')return page(portal,'text/javascript')
 check(path.startsWith('/api/'),404)
 check(bucket&&env.OWNER_SECRET?.length>=24,503)
 const key=await crypto.subtle.importKey('raw',bytes(env.OWNER_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const sign=async s=>hex(await crypto.subtle.sign('HMAC',key,bytes(s)))
 const eq=(x,y)=>typeof x==='string'&&bytes(x).length===bytes(y).length&&crypto.subtle.timingSafeEqual(bytes(x),bytes(y))
 const token=req.headers.get('cookie')?.match(/(?:^|; *)__Host-ms=([^;]+)/)?.[1]||''
 const [role,who,until,sig]=token.split('.')
 const valid=+until>Date.now()&&eq(sig,await sign([role,who,until].join('.')))
 const owner=valid&&role==='owner'
 async function cookie(role,user,age){
  const payload=[role,user,Date.now()+age*1000].join('.')
  const r=json(true)
  r.headers.set('Set-Cookie','__Host-ms='+payload+'.'+await sign(payload)+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age)
  return r
 }
 if(post&&path==='/api/login'){
  const d=await req.json()
  check(d.name==='owner'&&eq(d.password,env.OWNER_SECRET),401)
  return cookie('owner','owner',86400)
 }
 if(post&&path==='/api/device'){
  check(eq((await req.json()).address,await sign('library-read-v1')),403)
  if(owner)return json(true)
  return cookie('reader',valid?who:id(),7776000)
 }
 if(post&&path==='/api/logout')return cookie('none','none',0)
 check(valid,401)
 const [,,op,bid]=path.split('/')
 if(post&&op!=='progress')check(owner,403)
 if(post&&op==='upload')return upload(req,bucket,bid,u)
 const books=await read(bucket,'v1/catalog',[])
 if(!post&&op==='library'){
  const progress=await read(bucket,'v1/progress/'+who,{})
  return json({owner,guest:!owner,name:owner?'owner':'',users:[],readers:[],address:owner?u.origin+'#'+await sign('library-read-v1'):undefined,
    books:books.map(b=>({...b,data:{},grants:[],...progress[b.id]}))})
 }
 if(!post&&op==='file'){
  const file=books.flatMap(b=>b.files).find(f=>f.id===bid)
  check(file,404)
  return serve(req,bucket,file,u)
 }
 const b=books.find(b=>b.id===bid)
 check(b,404)
 if(post&&op==='progress'){
  const data=await req.json(),name='v1/progress/'+who
  check(data&&typeof data==='object'&&!Array.isArray(data))
  for(let n=0;n<4;n++){
   const prior=await bucket.get(name),all=prior?await prior.json():{}
   all[bid]={data,stamp:Date.now()}
   if(await bucket.put(name,JSON.stringify(all),{onlyIf:prior?{etagMatches:prior.etag}:{etagDoesNotMatch:'*'}}))return json(true)
  }
  check(false,409)
 }
 if(op==='cover'){
  const name='v1/covers/'+bid
  if(!post){
   const obj=await bucket.get(name);check(obj,404)
   return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata.contentType}})
  }
  const data=await req.arrayBuffer(),a=new Uint8Array(data)
  const png=a[0]===137&&a[1]===80&&a[2]===78&&a[3]===71
  check(png||(a[0]===255&&a[1]===216&&a[2]===255),415)
  await bucket.put(name,data,{httpMetadata:{contentType:png?'image/png':'image/jpeg'}})
  await update(bucket,list=>{list.find(x=>x.id===bid).details.cover=true})
  return json(true)
 }
 if(post&&op==='edit'){
  const d=await req.json()
  await update(bucket,list=>{
   const entry=list.find(x=>x.id===bid);check(entry,404)
   for(const k of ['title','author','narrator','description','series','genre','language'])
    if(typeof d[k]==='string')entry.details[k]=d[k].slice(0,8000)
  })
  return json(true)
 }
 if(post&&op==='delete'){
  const removed=await update(bucket,list=>{
   const idx=list.findIndex(x=>x.id===bid);check(idx>=0,404)
   return list.splice(idx,1)[0]
  })
  const keys=['v1/covers/'+bid,...removed.files.map(f=>'v1/media/'+f.id)]
  while(keys.length)await bucket.delete(keys.splice(0,500))
  return json(true)
 }
 check(false,404)
}
async function upload(req,bucket,uid,url){
 if(!uid){
  const {name,size,folder='',book='',modified,seconds=0}=await req.json()
  check(typeof name==='string'&&name.length<=512&&Object.hasOwn(media,ext(name))&&Number.isSafeInteger(size)&&size>0&&size<=64*1024**3,415)
  check(typeof folder==='string'&&typeof book==='string')
  const kind=media[ext(name)].startsWith('audio/')?'audio':'books'
  if(book)check(kind==='audio'&&(await read(bucket,'v1/catalog',[])).some(b=>b.id===book&&b.kind===kind))
  uid=await sha(JSON.stringify([name,size,folder,book,modified]))
  const key='v1/jobs/'+uid
  const prior=await read(bucket,key)
  if(prior)return json({id:uid,offset:prior.offset,chunk})
  const fid=id(),object='v1/media/'+fid
  const multi=size>chunk?await bucket.createMultipartUpload(object):null
  const job={name,size,folder,book,kind,fid,seconds:Number(seconds)||0,uploadId:multi?.uploadId,offset:0,parts:[],hashes:[]}
  if(!await bucket.put(key,JSON.stringify(job),{onlyIf:{etagDoesNotMatch:'*'}})){
   if(multi)await multi.abort()
   check(false,409)
  }
  return json({id:uid,offset:0,chunk})
 }
 check(/^[0-9a-f]{64}$/.test(uid))
 const key='v1/jobs/'+uid,prior=await bucket.get(key)
 check(prior,409)
 const job=await prior.json(),object='v1/media/'+job.fid
 const {name,size,folder,kind,book,fid,seconds}=job
 const body=await req.arrayBuffer()
 check(+url.searchParams.get('offset')===job.offset&&body.byteLength===Math.min(chunk,size-job.offset),409)
 job.hashes.push(hex(await crypto.subtle.digest('SHA-256',body)))
 job.offset+=body.byteLength
 if(job.uploadId){
  const multi=bucket.resumeMultipartUpload(object,job.uploadId)
  if(job.offset===size&&(await bucket.head(object))?.size!==size){
   job.parts.push(await multi.uploadPart(job.parts.length+1,body))
   await multi.complete(job.parts)
  }else if(job.offset<size){
   job.parts.push(await multi.uploadPart(job.parts.length+1,body))
   check(await bucket.put(key,JSON.stringify(job),{onlyIf:{etagMatches:prior.etag}}),409)
   return json({offset:job.offset})
  }
 }else await bucket.put(object,body)
 const digest=await sha(job.hashes.join(''))
 const result=await update(bucket,list=>{
  for(const entry of list){
   const f=entry.files.find(f=>f.digest===digest)
   if(f)return {duplicate:true,book:entry.id,discard:f.id!==fid}
  }
  let entry=book?list.find(x=>x.id===book):kind==='audio'&&folder&&list.find(x=>x.folder===folder&&x.kind==='audio')
  if(book)check(entry&&entry.kind==='audio',409)
  if(!entry){
   const title=(kind==='audio'&&folder?folder.split('/').pop():name.replace(/\.[^.]+$/,''))
   entry={id:id(),kind,folder,added:Date.now(),details:{title},files:[]}
   list.unshift(entry)
  }
  entry.files.push({id:fid,name,seconds,size,digest})
  entry.files.sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}))
  return {book:entry.id}
 })
 if(result.discard)await bucket.delete(object)
 await bucket.delete(key)
 return json(result)
}

async function serve(req,bucket,file,u){
 const type=media[ext(file.name)],size=file.size
 const headers=new Headers({'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':String(size)})
 if(u.searchParams.has('download')||['epub','cbz','fb2'].includes(ext(file.name)))
  headers.set('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.name))
 const r=req.headers.get('Range')
 let range
 if(r){
  const m=/^bytes=(\d*)-(\d*)$/.exec(r)
  const start=m?.[1]?+m[1]:Math.max(0,size-Number(m?.[2]))
  const end=m?.[1]&&m[2]?Math.min(+m[2],size-1):size-1
  if(!(start<=end))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
  range={offset:start,length:end-start+1}
  headers.set('Content-Range','bytes '+start+'-'+end+'/'+size)
  headers.set('Content-Length',String(range.length))
 }
 const obj=req.method==='HEAD'?null:await bucket.get('v1/media/'+file.id,range?{range}:{})
 check(req.method==='HEAD'||obj,404)
 return new Response(obj?.body||null,{status:range?206:200,headers})
}
export default {
 async fetch(req,env){
  let r
  try{r=await route(req,env)}
  catch(e){r=e instanceof Response?e:new Response(null,{status:e instanceof SyntaxError?400:503})}
  const out=new Response(r.body,r)
  out.headers.set('Cache-Control','private, no-store')
  out.headers.set('Referrer-Policy','no-referrer')
  out.headers.set('X-Content-Type-Options','nosniff')
  out.headers.set('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'")
  return out
 }
}

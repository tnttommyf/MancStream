import pdfModule from './dist/pdf.txt'
import pdfWorker from './dist/pdf.worker.txt'
import tags from './dist/audio.txt'
import extraCovers from './dist/extraCovers.txt'
import skins from './dist/skins.txt'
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
async function lookupArtwork(details,raw){
 const isbn=String(raw||'').replace(/[ -]/g,'').toUpperCase()
 const ok=/^97[89]\d{10}$/.test(isbn)?
  [...isbn].reduce((n,c,i)=>n+Number(c)*(i%2?3:1),0)%10===0:
  /^\d{9}[\dX]$/.test(isbn)&&[...isbn].reduce((n,c,i)=>n+(c==='X'?10:Number(c))*(10-i),0)%11===0
 let key
 if(ok)key='isbn/'+isbn
 else{
  const norm=s=>String(s||'').normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ')
  const {title,author,series}=details
  if(!title||!author||title.length>180||author.length>110||/[\\/<>@]/.test(title+author))return
  const params=new URLSearchParams({title,author,fields:'title,author_name,cover_i,series',limit:'5'})
  const result=await fetch('https://openlibrary.org/search.json?'+params,{signal:AbortSignal.timeout(6000)})
  if(!result.ok)throw new Response(null,{status:503})
  const {docs,numFound}=await result.json(),hit=docs?.[0]
  if(numFound!==1||!Number.isSafeInteger(hit?.cover_i)||norm(hit.title)!==norm(title)||
    !hit.author_name?.some(a=>norm(a)===norm(author))||
    (series&&!hit.series?.some(s=>norm(s)===norm(series))))return
  key='id/'+hit.cover_i
 }
 const result=await fetch('https://covers.openlibrary.org/b/'+key+'-M.jpg?default=false',{signal:AbortSignal.timeout(6000)})
 if(!result.ok||!/^image\/(jpeg|png)/.test(result.headers.get('Content-Type'))||Number(result.headers.get('Content-Length'))>5242880)return
 const data=await result.arrayBuffer()
 if(data.byteLength<=5242880)return data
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
 const link=path.match(/^[/](providers|api[/]account|api[/]connect|api[/]finish|api[/]disconnect|api[/]service|oauth)[/](youtube)([/]callback)?$/)
 if(link){
  check((link[1]==='oauth')===!!link[3],404)
  const action=link[3]?'callback':link[1].split('/').pop()
  check(post===['connect','finish','disconnect','service'].includes(action),405)
  return provider(req,env,u,action,link[2])
 }
 if(/^[/]api[/](account|connect|disconnect|service)[/]/.test(path))check(false,404)
 if(path==='/static/pdf.mjs')return page(pdfModule,'text/javascript')
 if(path==='/static/pdf.worker.mjs')return page(pdfWorker,'text/javascript')
 if(path==='/static/audio.js')return page(tags,'text/javascript')
 if(path==='/static/cover.css'){
  const n=u.searchParams.get('cover')
  if(!/^(?:[3-9]|10)$/.test(n))return page(skins,'text/css')
  if(+n>=9)return page(skins+'body[data-full="'+n+'"]{--artwork:url(/art/full-'+n+'.jpg)}',"text/css")
  const artwork=extraCovers.split('\n')[Number(n)-3]
  return page(skins+'body[data-full="'+n+'"]{--artwork:url(data:image/jpeg;base64,'+artwork+')}','text/css')
 }
 if(['/audio','/youtube'].includes(path)||(path==='/books'&&u.searchParams.has('inline'))){
  const n=u.searchParams.get('cover')
  const choice=!u.searchParams.has('inline')&&/^(?:[3-9]|10)$/.test(n)?'?cover='+n:''
  const extra='<link rel="stylesheet" href="/static/cover.css'+choice+'">'+(path==='/audio'?'<script src="/static/audio.js"></script>':'')
  return page(html.replace('</head>',extra+'</head>'),'text/html')
 }
 if(path==='/books')return page(html,'text/html')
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
 async function cookie(role,user,age,value=true){
  const payload=[role,user,Date.now()+age*1000].join('.')
  const r=json(value)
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
 // The displayed fingerprint cannot be used as a login credential.
 const fingerprint=user=>sign('reader-device:'+user).then(v=>v.slice(0,20))
 const grants='v1/reader-devices'
 if(post&&path==='/api/pair'){
  if(valid&&role!=='paired')return json({ready:true})
  const user=valid?who:id()
  const code=await fingerprint(user)
  const ready=valid&&(await read(bucket,grants,[])).includes(code)
  return valid?json({code,ready}):cookie('paired',user,34560000,{code,ready:false})
 }
 if(path==='/api/devices'){
  check(owner,403)
  if(!post)return json(await read(bucket,grants,[]))
  const {code,enable}=await req.json()
  check(typeof code==='string'&&/^[a-f0-9]{20}$/.test(code)&&typeof enable==='boolean')
  const obj=await bucket.get(grants)
  const devices=new Set(obj?await obj.json():[])
  if(enable)devices.add(code)
  else devices.delete(code)
  check(devices.size<=100)
  const onlyIf=obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}
  check(await bucket.put(grants,JSON.stringify([...devices]),{onlyIf}),409)
  return json(true)
 }
 check(valid,401)
 if(role==='paired')check((await read(bucket,grants,[])).includes(await fingerprint(who)),401)
 const [,,op,bid]=path.split('/')
 if(post&&op!=='progress')check(owner,403)
 if(post&&op==='upload')return upload(req,bucket,bid,u)
 const books=(await read(bucket,'v1/catalog',[])).filter(b=>owner||b.kind!=='audio'||b.shared!==false)
 if(op==='objects'){
  check(owner,403)
  if(post)return registerObjects(req,bucket)
  const cursor=u.searchParams.get('cursor')||undefined
  const listing=await bucket.list({cursor,limit:500})
  const known=new Set(books.flatMap(b=>b.files.map(f=>f.source)))
  const files=listing.objects.filter(o=>eligible(o.key)&&o.size&&!known.has(o.key))
    .map(o=>({key:o.key,etag:o.etag}))
  return json({files,cursor:listing.truncated?listing.cursor:null})
 }
 if(!post&&op==='library'){
  const progress=await read(bucket,'v1/progress/'+who,{})
  const catalog={owner,guest:!owner,name:owner?'owner':'',users:[],readers:[],address:owner?u.origin+'#'+await sign('library-read-v1'):undefined,
    books:books.map(b=>({...b,files:b.files.map(({source,etag,blob,...f})=>f),data:{},grants:[],...progress[b.id]}))}
  return role==='paired'&&+until-Date.now()<25920000000?cookie(role,who,34560000,catalog):json(catalog)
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
 const lookup=post&&op==='lookup'
 const fill=lookup||u.searchParams.get('fill')==='1'
 if(op==='cover'||lookup){
  const name='v1/covers/'+bid
  if(!post){
   const obj=await bucket.get(name);check(obj,404)
   return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata.contentType,'Cache-Control':'private, no-store'}})
  }
  if(fill&&b.details.cover)return json(true)
  const data=lookup?await lookupArtwork(b.details,(await req.json()).isbn):await req.arrayBuffer()
  if(!data)return json(false)
  const a=new Uint8Array(data)
  const png=a[0]===137&&a[1]===80&&a[2]===78&&a[3]===71
  check(png||(a[0]===255&&a[1]===216&&a[2]===255),415)
  await bucket.put(name,data,{...(fill?{onlyIf:{etagDoesNotMatch:'*'}}:{}),httpMetadata:{contentType:png?'image/png':'image/jpeg'}})
  await update(bucket,list=>{const entry=list.find(x=>x.id===bid);entry.details.cover=true;entry.revision=id()})
  return json(true)
 }
 if(post&&op==='edit'){
  const d=await req.json()
  await update(bucket,list=>{
   const entry=list.find(x=>x.id===bid);check(entry,404)
   if(fill)check(JSON.stringify(d.before)===JSON.stringify([entry.details.title,entry.details.author]),409)
   const before=JSON.stringify(entry.details)
   if(entry.kind==='audio'&&typeof d.shared==='boolean')entry.shared=d.shared
   for(const k of ['title','author','narrator','description','series','genre','language'])
    if(typeof d[k]==='string')entry.details[k]=d[k].slice(0,8000)
   if(before!==JSON.stringify(entry.details))entry.revision=id()
  })
  return json(true)
 }
 if(post&&op==='delete'){
  const removed=await update(bucket,list=>{
   const idx=list.findIndex(x=>x.id===bid);check(idx>=0,404)
   return list.splice(idx,1)[0]
  })
  const keys=['v1/covers/'+bid,...removed.files.filter(f=>f.blob||!f.source).map(f=>'v1/media/'+(f.blob||f.id))]
  while(keys.length)await bucket.delete(keys.splice(0,500))
  return json(true)
 }
 check(false,404)
}
async function upload(req,bucket,uid,url){
 if(!uid){
  const {name,size,folder='',book='',replace='',modified,seconds=0,metadata}=await req.json()
  check(typeof name==='string'&&name.length<=512&&Object.hasOwn(media,ext(name))&&Number.isSafeInteger(size)&&size>0&&size<=64*1024**3,415)
  check(typeof folder==='string'&&typeof book==='string')
  const kind=media[ext(name)].startsWith('audio/')?'audio':'books'
  check(typeof replace==='string')
  let previous
  if(replace){
   const entry=(await read(bucket,'v1/catalog',[])).find(b=>b.id===book&&b.kind===kind)
   const target=entry?.files.find(f=>f.id===replace)
   check(target&&ext(target.name)===ext(name),415)
   previous=target.blob||target.id
  }else if(book)check(kind==='audio'&&(await read(bucket,'v1/catalog',[])).some(b=>b.id===book&&b.kind===kind))
  uid=await sha(JSON.stringify([name,size,folder,book,modified,...(replace?[replace,previous]:[])]))
  const key='v1/jobs/'+uid
  const prior=await read(bucket,key)
  if(prior)return json({id:uid,offset:prior.offset,chunk})
  const fid=id(),object='v1/media/'+fid
  const multi=size>chunk?await bucket.createMultipartUpload(object):null
  const job={replace,previous,metadata,name,size,folder,book,kind,fid,seconds:Number(seconds)||0,uploadId:multi?.uploadId,offset:0,parts:[],hashes:[]}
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
   if(f&&job.replace&&f.id!==job.replace)return {conflict:true,discard:true}
   if(f)return {duplicate:true,book:entry.id,discard:f.id!==fid}
  }
  let entry=book?list.find(x=>x.id===book):kind==='audio'&&folder&&list.find(x=>x.folder===folder&&x.kind==='audio')
  if(job.replace){
   const target=entry?.files.find(f=>f.id===job.replace)
   if(!target||(target.blob||target.id)!==job.previous)return {conflict:true,discard:true}
   Object.assign(target,{blob:fid,size,digest,seconds})
   entry.revision=id()
   return {book:entry.id,updated:true}
  }
  if(book)check(entry&&entry.kind==='audio',409)
  if(!entry){
   const title=(kind==='audio'&&folder?folder.split('/').pop():name.replace(/\.[^.]+$/,''))
   entry={id:id(),kind,folder,added:Date.now(),details:{title},files:[]}
   if(kind==='audio'&&job.metadata){
    for(const k of ['title','author','narrator'])
     if(typeof job.metadata[k]==='string'&&job.metadata[k].trim())entry.details[k]=job.metadata[k].slice(0,512)
   }
   list.unshift(entry)
  }
  if(entry.files.length)entry.revision=id()
  entry.files.push({id:fid,name,seconds,size,digest})
  entry.files.sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}))
  return {book:entry.id,needsCover:!entry.details.cover}
 })
 if(result.discard)await bucket.delete(object)
 await bucket.delete(key)
 check(!result.conflict,409)
 return json(result)
}

async function serve(req,bucket,file,u){
 const type=media[ext(file.name)],size=file.size
 const headers=new Headers({'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':String(size)})
 if(u.searchParams.has('download')||['epub','cbz','fb2'].includes(ext(file.name)))
  headers.set('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.name))
 if(file.blob)headers.set('Cache-Control','private, no-store')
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
 const obj=req.method==='HEAD'?null:await bucket.get(file.blob?'v1/media/'+file.blob:file.source||'v1/media/'+file.id,{...(range?{range}:{}),...(file.source&&!file.blob?{onlyIf:{etagMatches:file.etag}}:{})})
 check(req.method==='HEAD'||obj,404)
 if(obj)check(obj.body,409)
 return new Response(obj?.body||null,{status:range?206:200,headers})
}
export default {
 async fetch(req,env){
  const watch=new URL(req.url).pathname.match(/^\/watch\/([0-9]{6})$/)
  if(watch){
   if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response(null,{status:426})
   if(!(await env.WATCH_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'local'})).success)return new Response(null,{status:429})
   return env.WATCH.get(env.WATCH.idFromName(watch[1])).fetch(req)
  }
  let r
  try{r=await route(req,env)}
  catch(e){r=e instanceof Response?e:new Response(null,{status:e instanceof SyntaxError?400:503})}
  const out=new Response(r.body,r)
  out.headers.set('Cache-Control','private, no-store')
  out.headers.set('Referrer-Policy','no-referrer')
  out.headers.set('X-Content-Type-Options','nosniff')
  out.headers.set('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'")
  if(['/youtube'].includes(new URL(req.url).pathname)){
   out.headers.set('Referrer-Policy','strict-origin')
   out.headers.set('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src https://www.youtube-nocookie.com https://www.youtube.com; frame-ancestors 'none'; img-src 'self' data: https:; object-src 'none'; base-uri 'none'")
  }
  return out
 }
}

// Provider cookies cannot authenticate to the library or to another provider.
async function provider(req,env,u,op,name){
 const prefix=name.toUpperCase()
 const client=env[prefix+'_ID'],secret=env[prefix+'_SECRET']
 const missing=[]
 if(!client?.trim())missing.push(prefix+'_ID')
 if(!secret?.trim())missing.push(prefix+'_SECRET')
 if(!(env.OWNER_SECRET?.length>=24))missing.push('OWNER_SECRET')
 const enabled=missing.length===0
 if(op==='providers'){
  const r=json({enabled})
  r.headers.set('Access-Control-Allow-Origin','*')
  return r
 }
 if(!enabled&&op==='account')return json({enabled,missing})
 check(enabled,503)
 const redirect_uri=u.origin+'/oauth/'+name+'/callback'
 const authorize='https://accounts.google.com/o/oauth2/v2/auth'
 const tokenUrl='https://oauth2.googleapis.com/token'
 const base='https://www.googleapis.com/youtube/v3/'
 const cookieName='__Host-ms-'+name
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',bytes('oauth/'+name+'/'+env.OWNER_SECRET)),{name:'AES-GCM'},false,['encrypt','decrypt'])
 async function store(r,data){
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes(JSON.stringify(data))))
  const value=btoa(String.fromCharCode(...iv,...ciphertext))
  check(value.length<3950,502)
  r.headers.append('Set-Cookie',cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(data?2592000:0))
  return r
 }
 let session={}
 const cookie=req.headers.get('cookie')?.split(/;\s*/).find(x=>x.startsWith(cookieName+'='))
 if(cookie){
  try{
   const raw=Uint8Array.from(atob(cookie.slice(cookieName.length+1)),x=>x.charCodeAt(0))
   session=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},key,raw.slice(12))))||{}
  }catch{}
 }
 if(op==='account')return json({enabled,linked:!!session.access&&(session.expires>Date.now()||!!session.refresh)})
 if(op==='disconnect')return store(json(true),null)
 if(op==='connect'){
  const app=u.searchParams.get('app')==='1'
  const state=(app?'app-':'')+id(),verifier=id()+id()
  const scope='https://www.googleapis.com/auth/youtube.readonly'
  const challenge=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(verifier))))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
  const params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri,scope,state,code_challenge:challenge,code_challenge_method:'S256'})
  {params.set('access_type','offline');params.set('prompt','consent')}
  return store(json({url:authorize+'?'+params}),{state,verifier,until:Date.now()+600000})
 }
 async function exchange(params){
  const headers={'Content-Type':'application/x-www-form-urlencoded'}
  params.client_secret=secret
  params.client_id=client
  const r=await fetch(tokenUrl,{method:'POST',headers,body:new URLSearchParams(params),redirect:'manual'})
  check(r.ok,401)
  const data=await r.json()
  check(data.access_token,502)
  return {access:data.access_token,refresh:data.refresh_token||session.refresh,expires:Date.now()+1000*(data.expires_in-60)}
 }
 if(op==='callback'||op==='finish'){
  const {code,state,error}=op==='finish'?await req.json():Object.fromEntries(u.searchParams)
  if(op==='callback'&&/^app-[a-f0-9-]{36}$/.test(state)){
   // The system browser cannot read the app's HttpOnly PKCE cookie.
   // Return only the one-use code. The original WebView completes the exchange.
   const params=new URLSearchParams({state,code:error?'':code||''})
   return new Response(null,{status:303,headers:{Location:'mancstreamyt://callback?'+params}})
  }
  check(code&&session.until>Date.now()&&session.state===state&&state.startsWith('app-')===(op==='finish'),403)
  const data=await exchange({grant_type:'authorization_code',code,redirect_uri,code_verifier:session.verifier})
  if(op==='finish')return store(json(true),data)
  return store(new Response(null,{status:303,headers:{Location:'/'+name}}),data)
 }
 check(session.access,401)
 let renewed=false
 if(session.expires<Date.now()){
  check(session.refresh,401)
  session=await exchange({grant_type:'refresh_token',refresh_token:session.refresh})
  renewed=true
 }
 const body=await req.json()
 const q=String(body.q||'').trim().slice(0,160)
 const action=body.op
 async function call(path,params={},method='GET',payload){
  const r=await fetch(base+path+'?'+new URLSearchParams(params),{method,redirect:'manual',headers:{Authorization:'Bearer '+session.access,'Content-Type':'application/json'},body:payload?JSON.stringify(payload):undefined})
  check(r.ok,r.status>=400?r.status:502)
  return r.status===204?{}:r.json()
 }
 let rows=[]
 {
  const opts={part:'snippet',maxResults:20}
  let data
  if(['subscriptions','playlists'].includes(action))data=await call(action,{...opts,mine:'true'})
  else if(action==='channelVideos'){
   check(/^[A-Za-z0-9_-]{1,80}$/.test(body.uri))
   data=await call('search',{...opts,channelId:body.uri,type:'video',order:'date'})
  }
  else if(action==='likes')data=await call('videos',{...opts,myRating:'like'})
  else {check(['video','channel','playlist'].includes(action)&&q);data=await call('search',{...opts,q,type:action})}
  rows=data.items.map(x=>{
   const s=x.snippet
   const ref=s.resourceId|| (typeof x.id==='object'?x.id:{[action==='playlists'?'playlistId':'videoId']:x.id})
   return {id:ref,title:s.title,description:s.description,image:s.thumbnails?.medium?.url}
  })
 }
 return renewed?store(json(rows),session):json(rows)
}

// Raw bucket objects stay private until the owner selects them for the catalogue.
function eligible(key){
 return typeof key==='string'&&!key.startsWith('v1/')&&!key.split('/').some(x=>x.startsWith('.')||x==='__MACOSX')&&
   /[.](epub|pdf|txt|fb2|cbz)$/i.test(key)
}
async function registerObjects(req,bucket){
 const {files}=await req.json()
 check(Array.isArray(files)&&files.length>0&&files.length<=20)
 const entries=[]
 for(let i=0;i<files.length;i+=4){
  const batch=files.slice(i,i+4)
  check(batch.every(f=>eligible(f?.key)))
  const objects=await Promise.all(batch.map(f=>bucket.head(f.key)))
  for(const [j,obj] of objects.entries()){
   check(obj?.size&&obj.etag===batch[j].etag,409)
   const name=obj.key.split('/').pop()
   entries.push({id:id(),kind:'books',added:Date.now(),details:{title:name.replace(/[.][^.]+$/,'')},
    files:[{id:id(),name,size:obj.size,seconds:0,source:obj.key,etag:obj.etag}]})
  }
 }
 const added=await update(bucket,books=>{
  const known=new Set(books.flatMap(b=>b.files.map(f=>f.source)))
  const fresh=[]
  for(const entry of entries){
   const key=entry.files[0].source
   if(known.has(key))continue
   known.add(key)
   fresh.push(entry)
  }
  books.unshift(...fresh)
  return fresh.length
 })
 return json({added})
}

// One short-lived object per invitation. No catalogue URLs or user secrets.
export class WatchRoom {
 constructor(ctx){this.ctx=ctx}
 // The existing SQLite object is addressed by the six digits. Only opted-in
 // hosts can reclaim it, using a separate unpredictable device secret.
 readInvite(){
  const db=this.ctx.storage.sql
  db.exec('CREATE TABLE IF NOT EXISTS invitation (id INTEGER PRIMARY KEY, data TEXT)')
  const row=db.exec('SELECT data FROM invitation WHERE id=1').toArray()[0]
  return row?JSON.parse(row.data):null
 }
 saveInvite(record){
  this.ctx.storage.sql.exec('INSERT OR REPLACE INTO invitation VALUES(1,?)',JSON.stringify(record))
 }
 clearInvite(){this.ctx.storage.sql.exec('DELETE FROM invitation')}
 welcome(ws,record){
  ws.serializeAttachment({role:'host',since:record.since,media:record.media,persistent:true})
  ws.send(JSON.stringify({role:'host',remaining:Math.max(0,record.since+900000-Date.now())}))
 }

 fetch(req){
  const pair=new WebSocketPair(), ws=pair[1]
  this.ctx.acceptWebSocket(ws)
  ws.serializeAttachment({since:Date.now()})
  this.ctx.storage.getAlarm().then(a=>{if(!a)this.ctx.storage.setAlarm(Date.now()+30000)})
  return new Response(null,{status:101,webSocket:pair[0]})
 }
 peers(){return this.ctx.getWebSockets().filter(s=>s.readyState===1)}
 find(role){return this.peers().find(s=>s.deserializeAttachment()?.role===role)}
 webSocketMessage(ws,raw){
  try{
   if(typeof raw!=='string'||raw.length>2048)throw Error()
   const m=JSON.parse(raw), a=ws.deserializeAttachment(), now=Date.now()
   const host=this.find('host'),guest=this.find('guest')
   if(!a.role){
    let record=this.readInvite()
    if(record&&now>=record.since+900000&&!guest?.deserializeAttachment()?.ready){
     this.clearInvite();record=null
    }
    if(m.op==='resume'&&record&&record.key===m.key){
     if(host){
      host.serializeAttachment({since:now})
      host.close(4009,'Replaced')
     }
     this.welcome(ws,record)
     if(guest?.deserializeAttachment()?.ready)ws.send('{"start":true}')
    }else if(m.op==='host'&&!host&&!guest&&!record){
     const {kind,title,year,season,episode}=m.media
     if(!['series','movies'].includes(kind)||typeof title!=='string'||!title||title.length>240||
       !/^[\p{L}\p{N} ]+$/u.test(title)||typeof year!=='string'||!/^([0-9]{4})?$/.test(year)||
       ![season,episode].every(i=>Number.isSafeInteger(i)&&i>=0))throw Error()
     const media={kind,title,year,season,episode}
     if(m.media.protocol===2){
      const {aliases,language,edition,content,parent,tmdb}=m.media
      if(!Array.isArray(aliases)||aliases.length>3||aliases.some(x=>typeof x!=='string'||x.length>240||!/^[\p{L}\p{N} ]+$/u.test(x))||
         ![language,edition,content,parent,tmdb].every(x=>typeof x==='string')||
         !/^[a-z]{2}$/.test(language)||!/^[a-z ]{0,32}$/.test(edition)||
         !/^(xc-(movie|series)-[0-9]{1,20})?$/.test(content)||!/^(xc-(show|series)-[0-9]{1,20})?$/.test(parent)||
         !/^[0-9]{0,15}$/.test(tmdb))throw Error()
      Object.assign(media,{protocol:2,aliases,language,edition,content,parent,tmdb})
     }
     if(typeof m.key==='string'&&/^[a-f0-9]{64}$/.test(m.key)){
      record={since:now,media,key:m.key}
      this.saveInvite(record);this.welcome(ws,record)
     }else{
      ws.serializeAttachment({role:'host',since:now,media})
      ws.send('{"role":"host"}')
     }
     this.ctx.storage.setAlarm(now+900000)
    }else if(m.op==='join'&&!guest&&(record||host)&&now-(record||host.deserializeAttachment()).since<900000){
     if(((record||host.deserializeAttachment()).media.protocol===2)!==(m.protocol===2)){
      ws.close(4010,'Update Watch Together');return
     }
     ws.serializeAttachment({role:'guest',since:now,persistent:!!record,protocol:m.protocol===2?2:1})
     ws.send(JSON.stringify({role:'guest',media:(record||host.deserializeAttachment()).media}))
    }else ws.close(4003,'Unavailable')
    return
   }
   if(a.persistent&&a.role==='host'&&m.op==='leave'){
    this.readInvite();this.clearInvite()
    ws.serializeAttachment({since:now})
    guest?.close(1000,'Ended');ws.close(1000,'Ended');return
   }
   if(a.role==='guest'&&m.op==='ready'&&!a.ready&&(host||a.persistent)){
    ws.serializeAttachment({...a,ready:true})
    host?.send('{"start":true}')
    ws.send('{"start":true}')
    if(!host)ws.send('{"play":false,"p":0,"seek":false}')
    return
   }
   if(a.role==='host'&&guest?.deserializeAttachment().ready&&typeof m.play==='boolean'&&
      Number.isFinite(m.p)&&m.p>=0&&m.p<=1e7){
    if(a.persistent)ws.serializeAttachment({...a,p:m.p})
    guest.send(JSON.stringify({play:m.play,p:m.p,seek:m.seek===true}))
   }
  }catch{ws.close(4002,'Invalid')}
 }
 webSocketClose(ws){
  const a=ws.deserializeAttachment()
  if(a?.persistent&&a.role==='host'){
   const guest=this.find('guest')
   if(guest?.deserializeAttachment().ready&&Date.now()-a.since<900000)guest.send(JSON.stringify({play:false,p:a.p||0,seek:false}))
  }else if(a?.role==='guest'&&a.ready&&a.protocol===2){
   this.readInvite();this.clearInvite()
   this.find('host')?.close(1000,'Ended')
  }else if(a?.role==='host'||a?.ready)for(const peer of this.peers())if(peer!==ws)peer.close(1000,'Ended')
  if(ws.readyState===2)ws.close(1000)
 }
 webSocketError(ws){this.webSocketClose(ws)}
 alarm(){
  const guest=this.find('guest'),now=Date.now()
  const record=this.readInvite()
  let next=Infinity
  if(record){
   if(now<record.since+900000)next=record.since+900000
   else if(guest?.deserializeAttachment().ready)next=now+60000
   else this.clearInvite()
  }
  for(const s of this.peers()){
   const a=s.deserializeAttachment()
   const due=a.since+(!a.role?30000:guest?.deserializeAttachment().ready?43200000:a.role==='host'?900000:60000)
   if(now>=due)s.close(4004,'Expired')
   else next=Math.min(next,due)
  }
  if(Number.isFinite(next))return this.ctx.storage.setAlarm(next)
 }
}

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Miniflare} from 'miniflare'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
const secret=randomBytes(32).toString('hex')
const moduleText=readFileSync('index.js','utf8').replace(/^import (\w+) from '([^']+)'/gm,(_,k,p)=>'const '+k+'='+JSON.stringify(readFileSync(p,'utf8')))
test('private R2 library',async t=>{
 const mf=new Miniflare({modules:true,script:moduleText,r2Buckets:['LIBRARY'],bindings:{OWNER_SECRET:secret},compatibilityDate:'2025-09-01'})
 t.after(()=>mf.dispose())
 const call=(path,cookie='',data,headers={})=>mf.dispatchFetch('https://localhost/api/'+path,{method:data?'POST':'GET',headers:{cookie,'X-MancStream':'1',...headers},body:data instanceof Uint8Array?data:JSON.stringify(data)})
 const session=async r=>{assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]}
 const library=async c=>(await call('library',c)).json()
 assert.equal((await call('library')).status,401)
 const owner=await session(await call('login','',{name:'owner',password:secret}))
 const address=(await library(owner)).address.split('#')[1]
 assert.equal((await call('device','',{address:'bad'})).status,403)
 const guest=await session(await call('device','',{address}))
 for(const path of ['upload','delete/book','edit/book','cover/book'])assert.equal((await call(path,guest,{})).status,403)
 const r2=await mf.getR2Bucket('LIBRARY')
 await r2.put('Bücher/Krimi/Überblick.TXT','private text')
 await r2.put('v1/archive/secret.txt','private')
 await r2.put('other.bin','ignore')
 assert.equal((await call('objects',guest)).status,403)
 const list=async()=>await (await call('objects',owner)).json()
 const choices=await list()
 assert.deepEqual(choices.files.map(x=>x.key),['Bücher/Krimi/Überblick.TXT'])
 assert.equal((await call('objects',guest,choices)).status,403)
 assert.equal((await call('objects',owner,{files:[{key:'v1/archive/secret.txt'}]})).status,400)
 assert.equal((await call('objects',owner,choices)).status,200)
 assert.equal((await (await call('objects',owner,choices)).json()).added,0)
 assert.equal((await list()).files.length,0)
 const imported=await library(guest)
 assert.equal(imported.books.length,1)
 const direct=imported.books[0]
 assert.equal(direct.details.title,'Überblick')
 assert(!direct.files[0].source)
 const filePath='file/'+direct.files[0].id
 assert.equal(await (await call(filePath,guest)).text(),'private text')
 await r2.put('Bücher/Krimi/Überblick.TXT','replacement')
 assert.equal((await call(filePath,guest)).status,409)
 await call('delete/'+direct.id,owner,{})
 assert.equal(await (await r2.get('Bücher/Krimi/Überblick.TXT')).text(),'replacement')
 const info={name:'chapter.mp3',size:8388611,folder:'Radio'}
 const start=async()=>await (await call('upload',owner,info)).json()
 const job=await start()
 const append=(n,body)=>call('upload/'+job.id+'?offset='+n,owner,body)
 const first=new Uint8Array(job.chunk)
 assert.equal((await append(0,first)).status,200)
 assert.equal((await start()).offset,first.length)
 assert.equal((await append(0,new Uint8Array([1,2,3]))).status,409)
 assert.equal((await library(guest)).books.length,0)
 assert.equal((await append(first.length,new Uint8Array([4,5,6]))).status,200)
 const rows=await library(guest)
 assert(!rows.address)
 const book=rows.books[0],file='file/'+book.files[0].id
 assert.equal((await call('edit/'+book.id,owner,{shared:false})).status,200)
 assert.equal((await library(guest)).books.length,0)
 assert.equal((await call(file,guest)).status,404)
 assert.equal((await call('edit/'+book.id,owner,{shared:true})).status,200)
 assert.equal((await call(file)).status,401)
 const bytes=await call(file,guest,undefined,{Range:'bytes=-3'})
 assert.equal(bytes.status,206)
 assert.deepEqual([...new Uint8Array(await bytes.arrayBuffer())],[4,5,6])
 assert.equal((await call('progress/'+book.id,guest,{time:32})).status,200)
 assert.equal((await library(guest)).books[0].data.time,32)
 assert.deepEqual((await library(owner)).books[0].data,{})
 for(const duplicate of [false,true]){
  const j=await (await call('upload',owner,{name:'story.txt',size:4})).json()
  const res=await (await call('upload/'+j.id+'?offset=0',owner,new TextEncoder().encode('book'))).json()
  assert.equal(!!res.duplicate,duplicate)
 }
 assert.equal((await library(guest)).books.length,2)
 assert.equal((await call('delete/'+book.id,owner,{})).status,200)
 assert.equal((await call(file,guest)).status,404)
})
test('OAuth providers fail closed, generate state and PKCE, reject cross-site callbacks',async t=>{
 const mf=new Miniflare({modules:true,script:moduleText,r2Buckets:['LIBRARY'],bindings:{OWNER_SECRET:secret,YOUTUBE_ID:'test',YOUTUBE_SECRET:secret},compatibilityDate:'2025-09-01'})
 t.after(()=>mf.dispose())
 const get=(path,init)=>mf.dispatchFetch('https://localhost/'+path,init)
 const post={method:'POST',headers:{'X-MancStream':'1'},body:'{}'}
 assert.equal((await get('providers/spotify')).status,404)
 assert.equal((await get('api/connect/spotify',post)).status,404)
 assert.equal((await get('api/connect/youtube',{method:'POST'})).status,403)
 const r=await get('api/connect/youtube',post)
 const url=new URL((await r.json()).url)
 assert.equal(url.host,'accounts.google.com')
 assert.equal(url.searchParams.get('code_challenge_method'),'S256')
 assert.equal(url.searchParams.get('redirect_uri'),'https://localhost/oauth/youtube/callback')
 const cookie=r.headers.get('set-cookie').split(';')[0]
 assert.equal((await get('oauth/youtube/callback?state=bad&code=x',{headers:{cookie}})).status,403)
 assert.equal((await get('api/library',{headers:{cookie}})).status,401)
})
test('Mobile YouTube return requires the matching WebView cookie and exchanges code once',async t=>{
 let exchanges=0
 const mf=new Miniflare({modules:true,script:moduleText,r2Buckets:['LIBRARY'],bindings:{OWNER_SECRET:secret,YOUTUBE_ID:'test',YOUTUBE_SECRET:secret},compatibilityDate:'2025-09-01',
 outboundService:async req=>{
  assert.equal(req.url,'https://oauth2.googleapis.com/token')
  const params=new URLSearchParams(await req.text())
  assert.equal(params.get('code'),'test-code')
  assert.ok(params.get('code_verifier').length>43)
  exchanges++
  return Response.json({access_token:'test-access',refresh_token:'test-refresh',expires_in:3600})
 }})
 t.after(()=>mf.dispose())
 const call=(path,cookie='',data)=>mf.dispatchFetch('https://localhost/'+path,{method:data?'POST':'GET',headers:{cookie,'X-MancStream':'1'},body:JSON.stringify(data),redirect:'manual'})
 const start=await call('api/connect/youtube?app=1','',{})
 const cookie=start.headers.get('set-cookie').split(';')[0]
 const state=new URL((await start.json()).url).searchParams.get('state')
 const back=await call('oauth/youtube/callback?state='+state+'&code=test-code')
 const target=new URL(back.headers.get('location'))
 assert.equal(target.protocol,'mancstreamyt:')
 const payload=Object.fromEntries(target.searchParams)
 assert.equal((await call('api/finish/youtube','',payload)).status,403)
 assert.equal((await call('api/finish/youtube',cookie,{...payload,state:'bad'})).status,403)
 const linked=await call('api/finish/youtube',cookie,payload)
 assert.equal(linked.status,200)
 const saved=linked.headers.get('set-cookie').split(';')[0]
 assert(!saved.includes('test-access'))
 assert.equal((await (await call('api/account/youtube',saved)).json()).linked,true)
 assert.equal((await call('api/finish/youtube',saved,payload)).status,403)
 assert.equal(exchanges,1)
 assert.equal((await call('api/disconnect/youtube',saved,{})).status,200)
})

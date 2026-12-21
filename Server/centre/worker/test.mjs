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
 assert.equal((await get('providers/spotify')).status,200)
 assert.equal((await get('api/connect/spotify',post)).status,503)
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

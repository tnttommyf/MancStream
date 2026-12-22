import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Miniflare} from 'miniflare'
import {readFileSync} from 'node:fs'
test('two watches and isolated invitation',{timeout:15000},async t=>{
 const mf=new Miniflare({modules:true,script:readFileSync('dist/standalone/index.js','utf8'),compatibilityDate:'2025-09-01',durableObjects:{WATCH:{className:'WatchRoom',useSQLite:true}},ratelimits:{WATCH_LIMIT:{namespace_id:'237',simple:{limit:12,period:60}}}})
 t.after(()=>mf.dispose())
 async function client(code){
  const res=await mf.dispatchFetch('https://localhost/watch/'+code,{headers:{Upgrade:'websocket'}})
  assert.equal(res.status,101)
  const w=res.webSocket;w.accept();return w
 }
 function receive(w){return new Promise(r=>w.addEventListener('message',e=>r(JSON.parse(e.data)),{once:true}))}
 const h=await client(123456),g=await client(123456)
 const media={kind:'movies',title:'film',year:'2025',season:0,episode:0}
 h.send(JSON.stringify({op:'host',media}));assert.equal((await receive(h)).role,'host')
 g.send('{"op":"join"}');assert.deepEqual((await receive(g)).media,media)
 const started=Promise.all([receive(h),receive(g)])
 g.send('{"op":"ready"}');assert.deepEqual(await started,[{start:true},{start:true}])
 h.send('{"p":15,"play":false,"seek":true}');assert.deepEqual(await receive(g),{p:15,play:false,seek:true})
 for(const code of [123456,234567]){
  const other=await client(code)
  other.send('{"op":"join"}')
  assert.equal(await new Promise(r=>other.addEventListener('close',e=>r(e.code))),4003)
  other.close()
 }
 h.close();g.close()
})
test('iOS persistent host and unmodified 2.3.7 guest',{timeout:20000},async t=>{
 const mf=new Miniflare({modules:true,script:readFileSync('dist/standalone/index.js','utf8'),compatibilityDate:'2025-09-01',durableObjects:{WATCH:{className:'WatchRoom',useSQLite:true}},ratelimits:{WATCH_LIMIT:{namespace_id:'237',simple:{limit:12,period:60}}}})
 t.after(()=>mf.dispose())
 async function client(){
  const {webSocket:w}=await mf.dispatchFetch('https://localhost/watch/621832',{headers:{Upgrade:'websocket'}})
  w.accept()
  const messages=[],waiting=[]
  w.addEventListener('message',e=>{const m=JSON.parse(e.data);if(waiting.length)waiting.shift()(m);else messages.push(m)})
  return {send:m=>w.send(JSON.stringify(m)),close:()=>w.close(),read:()=>messages.length?messages.shift():new Promise(r=>waiting.push(r)),closed:new Promise(r=>w.addEventListener('close',e=>r(e.code)))}
 }
 const key='a'.repeat(64),media={kind:'movies',title:'film',year:'2025',season:0,episode:0}
 const h=await client()
 h.send({op:'host',key,media})
 const opened=await h.read()
 assert.equal(opened.role,'host');assert.ok(opened.remaining<=900000&&opened.remaining>898000)
 h.close();await h.closed
 const bad=await client()
 bad.send({op:'resume',key:'b'.repeat(64)});assert.equal(await bad.closed,4003);bad.close()
 const g=await client()
 g.send({op:'join'});assert.deepEqual(await g.read(),{role:'guest',media})
 g.send({op:'ready'});assert.deepEqual(await g.read(),{start:true});assert.equal((await g.read()).play,false)
 const back=await client()
 back.send({op:'resume',key})
 const welcome=await back.read()
 assert.equal(welcome.role,'host');assert.ok(welcome.remaining<opened.remaining)
 assert.deepEqual(await back.read(),{start:true})
 back.send({play:true,p:27});assert.equal((await g.read()).p,27)
 back.send({op:'leave'});await back.closed;g.close()
 const expired=await client()
 expired.send({op:'join'});assert.equal(await expired.closed,4003);expired.close()
})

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

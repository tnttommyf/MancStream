const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const script=readFileSync('iOSWatch/WatchTogether.js','utf8')
const online=process.env.WATCH_ONLINE==='1'
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']})
 const errors=[]
 const mf=online?null:new (require('../Server/centre/worker/node_modules/miniflare').Miniflare)({modules:true,script:readFileSync('Server/centre/worker/dist/standalone/index.js','utf8'),compatibilityDate:'2025-09-01',durableObjects:{WATCH:{className:'WatchRoom',useSQLite:true}},ratelimits:{WATCH_LIMIT:{namespace_id:'237',simple:{limit:12,period:60}}}})
 try{
 async function client(apple,saved=''){
  const p=await b.newPage()
  p.setDefaultTimeout(9000)
  p.on('pageerror',e=>errors.push(e.message))
  if(online)p.on('websocket',s=>s.on('framereceived',({payload})=>{const m=JSON.parse(payload);console.log(apple?'iOS':'Android',m.role||'sync',m.media?.protocol,m.start)}))
  p.on('websocket',s=>s.on('socketerror',()=>errors.push('WebSocket failure')))
  await p.addInitScript(({apple,saved})=>{
   window.calls=[]
   window.saved=saved
   function postMessage(o){
    calls.push(o)
    if(o.op==='watchSave')window.saved=o.value
    if(o.op==='watchRestore')queueMicrotask(()=>restoreWatch(window.saved))
   }
   if(apple)window.webkit={messageHandlers:{native:{postMessage}}}
   else window.Native={post(s){postMessage(JSON.parse(s))}}
  },{apple,saved})
  await p.route('http://localhost/**',r=>r.fulfill({path:(process.env.WATCH_WEB||'Web')+'/'+decodeURIComponent(new URL(r.request().url()).pathname.slice(1))}))
  if(!online)await p.routeWebSocket('**/watch/*',ws=>{
   const channel=mf.dispatchFetch('https://localhost'+new URL(ws.url()).pathname,{headers:{Upgrade:'websocket'}}).then(res=>{
    const w=res.webSocket;w.accept()
    w.addEventListener('message',e=>ws.send(e.data))
    w.addEventListener('close',e=>{ws.close({code:e.code});if(w.readyState===2)w.close()})
    return w
   })
   ws.onMessage(async data=>(await channel).send(data))
   ws.onClose(async()=>{const w=await channel;if(w.readyState===1)w.close()})
  })
  await p.goto('http://localhost/index.html')
  await p.evaluate(script)
  await p.evaluate(apple=>{
   boot('{}')
   const movie=(id,name,group,meta={})=>({id,name,kind:'movies',group,meta})
   const episode=(id,name,group)=>({id,name,group,kind:'series'})
   library({sources:[{id:'p',name:'test'}],selected:'p',items:[
    movie('xc-movie-20','Titanic (1997)','FR'),
    movie('xc-movie-21',apple?'DE | Titanic (1997)':'Titanic (1997)','DE'),
    movie('xc-movie-22','Titanic (1953)','DE'),
    episode('xc-series-11','From S01E01','FR'),
    episode('xc-series-12','From S02E01','DE'),
    episode('xc-series-13',apple?'DE | From S01E01':'From S01E01','DE')
   ]})
   go('settings',5)
  },apple)
  return p
 }
 for(const apple of [true,false]){
  const h=await client(apple),g=await client(!apple)
  let previous
  for(const id of ['xc-movie-21','xc-series-13']){
   await h.selectOption('#watchTitle',id)
   await h.getByText('Start',{exact:true}).click()
   const code=await h.inputValue('#invite')
   assert.notEqual(code,previous);previous=code
   await g.fill('#code',' '+code.slice(0,3)+' '+code.slice(3)+' ')
   await g.getByText('Join',{exact:true}).click()
   await g.waitForFunction(()=>room?.started||(!socket&&!!connection))
   if(!await g.evaluate(()=>room?.started))throw Error(await g.evaluate(()=>connection.replace(/\d+/g,"#")))
   for(const p of [h,g]){
    await p.waitForFunction(()=>room?.started||(!socket&&!!connection))
    if(!await p.evaluate(()=>room?.started))throw Error(await p.evaluate(()=>connection.replace(/\d+/g,"#")))
    assert.equal(await p.evaluate(()=>calls.filter(x=>x.op==='play').at(-1).value),id)
   }
   await g.evaluate(()=>sample(0,false))
   await h.evaluate(()=>sample(4,false))
   await g.waitForFunction(()=>room.target?.p===4)
   assert.equal(await g.evaluate(()=>calls.some(c=>c.op==='seek')),false)
   await h.evaluate(()=>sample(5,false))
   await g.waitForFunction(()=>calls.some(c=>c.op==='seek'&&c.seconds===5))
   await h.evaluate(id=>progress(id,120,120,true),id)
   for(const p of [h,g]){
    await p.waitForFunction(()=>!socket&&!room&&!window.saved)
    await p.evaluate(()=>calls.length=0)
   }
  }
  await g.evaluate(()=>{items=items.filter(x=>x.id!=='xc-movie-21')})
  await h.selectOption('#watchTitle','xc-movie-21')
  await h.getByText('Start',{exact:true}).click()
  await g.fill('#code',await h.inputValue('#invite'))
  await g.getByText('Join',{exact:true}).click()
  await g.getByText(/matching audio language/).waitFor()
  assert.equal(await g.evaluate(()=>calls.some(c=>c.op==='play')),false)
  await h.evaluate(()=>disconnect())
  console.log(apple?'iOS host':'Android host','Titanic DE → From S01E01, whitespace, 5s, language rejection passed')
  await h.close();await g.close()
 }
 assert.deepEqual(errors,[])
 }finally{await b.close();await mf?.dispose()}
})()

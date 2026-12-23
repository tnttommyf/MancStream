const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const script=require('fs').readFileSync('iOSWatch/WatchTogether.js','utf8')
;(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
 const errors=[]
 try{
 async function client(apple,saved=''){
  const p=await b.newPage()
  p.setDefaultTimeout(10000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(({apple,saved})=>{
   window.calls=[]
   window.saved=saved
   if(apple)window.webkit={messageHandlers:{native:{postMessage(o){
    calls.push(o)
    if(o.op==='watchSave')window.saved=o.value
    if(o.op==='watchRestore')queueMicrotask(()=>restoreWatch(window.saved))
   }}}}
   else window.Native={post(s){calls.push(JSON.parse(s))}}
  },{apple,saved})
  await p.route('http://localhost/**',r=>r.fulfill({path:'Web/'+new URL(r.request().url()).pathname.slice(1)}))
  await p.goto('http://localhost/index.html')
  await p.evaluate(script)
  if(!apple)await p.evaluate(()=>restoreWatch(''))
  await p.evaluate(apple=>{
   boot('{}')
   const movie=(id,name,meta={})=>({id,name,kind:'movies',group:'DE Films',meta})
   library({sources:[{id:'p',name:'Test'}],selected:'p',items:[
    movie('other','Eden II (2024)'),movie('sbs','Eden (2024) 3D Half-SBS'),movie('older','Eden (1998)'),
    movie(apple?'a':'b','Eden (2024)',{original_title:'Garden'}),
    ...(apple?[movie('copy','Eden (2024) 720p')]:[]),
    {kind:'series',group:'Shows',id:'s',name:'Eden S02E03'},
    {kind:'series',group:'Shows',id:'s4',name:'Eden S02E04'}
   ]})
   go('settings',5)
  },apple)
  return p
 }
 let h=await client(true)
 async function hits(q){
  await h.fill('#watchQuery',q)
  return h.locator('#watchTitle option').evaluateAll(rows=>rows.slice(1).map(x=>x.value))
 }
 assert.equal((await hits('Eden 2024'))[0],'a')
 assert.deepEqual(await hits('Garden'),['a'])
 assert.deepEqual(await hits('Eden S02E03'),['s'])
 assert.ok(!(await hits('Eden')).includes('sbs'))
 await hits('Eden 2024')
 await h.selectOption('#watchTitle','a')
 await h.getByText('Start',{exact:true}).click()
 const code=await h.inputValue('#invite')
 assert.match(code,/^\d{6}$/)
 await h.waitForFunction(()=>/^14:/.test(document.querySelector('#watchTime').textContent))
 const saved=await h.evaluate(()=>window.saved)
 await h.close()
 h=await client(true,saved)
 assert.equal(await h.inputValue('#invite'),code)
 await h.waitForFunction(()=>socket?.readyState===1&&room?.role==='host')
 await h.close()
 const g=await client(false)
 await g.fill('#code',code)
 await g.getByText('Join',{exact:true}).click()
 await g.waitForFunction(()=>calls.some(c=>c.op==='play'&&c.value==='b'))
 await g.evaluate(()=>sample(0,true))
 await g.waitForFunction(()=>calls.some(c=>c.op==='sync'&&c.value==='pause'))
 h=await client(true,saved)
 await h.waitForFunction(()=>calls.some(c=>c.op==='play'&&c.value==='a'))
 await h.evaluate(()=>sample(30,true))
 await g.waitForFunction(()=>calls.some(c=>c.op==='seek'&&c.seconds>=30))
 await h.evaluate(()=>disconnect())
 assert.deepEqual(errors,[])
 console.log('Search, 2D choice, countdown, cold restart, Android guest while offline, resume passed')
 }finally{await b.close()}
})()

const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
 try{
 const errors=[]
 async function client(id){
  const p=await b.newPage()
  p.setDefaultTimeout(10000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('websocket',s=>s.on('socketerror',e=>console.error(e)))
  await p.addInitScript(()=>{window.calls=[];window.Native={post(s){calls.push(JSON.parse(s))}}})
  await p.route('http://localhost/**',route=>route.fulfill({path:'Web/'+new URL(route.request().url()).pathname.slice(1)}))
  await p.goto('http://localhost/index.html')
  await p.evaluate(id=>{
    boot('{}')
    library({sources:[{id,name:'test'}],selected:id,items:[{name:'Eden S02E03',id,kind:'series',group:'Demo'},{name:'Eden S02E04',id:id+'4',kind:'series',group:'Demo'}]})
    go('settings',5)
  },id)
  return p
 }
 const h=await client('host1'),g=await client('guest2')
 await h.selectOption('#watchTitle','host1')
 await h.getByText('Start',{exact:true}).click()
 const code=await h.inputValue('#invite')
 assert.match(code,/^\d{6}$/)
 await g.fill('#code',code)
 await g.getByText('Join',{exact:true}).click()
 for(const [p,id] of [[h,'host1'],[g,'guest2']])await p.waitForFunction(id=>calls.some(c=>c.op==='play'&&c.value===id),id)
 await g.evaluate(()=>sample(0,true))
 await h.evaluate(()=>sample(6,false))
 await g.waitForFunction(()=>calls.some(c=>c.op==='sync'&&c.value==='pause')&&calls.some(c=>c.op==='seek'&&c.seconds===6))
 await h.evaluate(()=>sample(41,true))
 await g.waitForFunction(()=>calls.some(c=>c.op==='sync'&&c.value==='play')&&calls.some(c=>c.op==='seek'&&c.seconds>=41))
 await h.evaluate(()=>disconnect())
 assert.deepEqual(errors,[])
 console.log('Two Web clients: local episode IDs, pause, drift correction, seek and resume passed')
 }finally{await b.close()}
})()

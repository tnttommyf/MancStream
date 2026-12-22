const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']})
 try{
 const p=await b.newPage({viewport:{width:375,height:812}})
 p.setDefaultTimeout(3000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{window.calls=[];window.Native={post(s){calls.push(JSON.parse(s))}}})
 await p.route('http://localhost/**',route=>route.fulfill({path:'Web/'+decodeURIComponent(new URL(route.request().url()).pathname.slice(1))}))
 await p.goto('http://localhost/index.html')
 await p.evaluate(()=>{
   boot('{}')
   library({sources:[{id:'a',name:'test'}],selected:'a',items:['Eden S01E01','Eden S01E02','<script>'].map((name,i)=>({name,id:String(i),group:'Demo',kind:'series'}))})
 })
 assert.equal(await p.getAttribute('body','data-full'),'0')
 const accents=()=>p.evaluate(()=>calls.filter(c=>c.op==='accent').length)
 const start=await accents()
 for(const width of [360,390,430]){
  await p.setViewportSize({width,height:780})
  for(const i of [0,1,2]){
   await p.evaluate(()=>go('settings',1))
   await p.locator('.fullOptions button').nth(i).click()
   await p.evaluate(()=>go('Home',null,true))
   assert.equal(await p.getAttribute('body','data-full'),String(i))
   assert.equal(await p.evaluate(()=>JSON.parse(calls.filter(c=>c.op==='save').at(-1).value).fullCover),i)
   assert.equal(await p.evaluate(()=>getComputedStyle(document.body,'::before').position),'fixed')
   assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true)
   assert.equal(await p.locator('.mediaMenu button').count(),7)
   assert.equal(await p.locator('.fullLogo').count(),1)
   await p.locator('#query').fill('Eden')
   await p.locator('#query').fill('')
   await p.locator('.mediaMenu .youtube').click()
   assert.match(await p.evaluate(()=>calls.at(-1).value),/youtube\?/)
   await p.locator('.mediaMenu .audio').click()
   assert.match(await p.evaluate(()=>calls.at(-1).value),/audio\?/)
   for(const kind of ['audio','books']){
    if(kind==='books')await p.locator('.mediaMenu .books').click()
    const frame=await p.evaluate(()=>calls.filter(c=>c.op==='inlineLibrary').at(-1))
    assert.ok(frame.top>0&&frame.top<frame.bottom&&frame.bottom<1)
    assert.equal(new URL(frame.value).pathname,'/'+kind)
    assert.equal(await p.locator('header').count(),1)
    assert.equal(await p.locator('nav button').count(),4)
    await p.locator('nav button').first().click()
    assert.equal(await p.evaluate(()=>calls.filter(c=>c.op==='inlineLibrary').at(-1).value),'')
   }
   await p.locator('.mediaMenu').evaluate(e=>e.scrollLeft=0)
   if(width===390)await p.screenshot({path:'/tmp/design'+i+'.jpg'})
  }
 }
 assert.equal(await accents(),start)
 assert.deepEqual(errors,[])
 console.log('Three designs × three widths passed, native accent unchanged')
 }finally{await b.close()}
})()

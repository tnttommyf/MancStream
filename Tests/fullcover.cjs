const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']})
 try{
 const p=await b.newPage({viewport:{width:375,height:812}})
 p.setDefaultTimeout(3000)
 const iosWeb=process.env.IOS_COVER_WEB
 const count=iosWeb?27:22
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{window.calls=[];window.Native={post(s){calls.push(JSON.parse(s))}}})
 await p.route('http://localhost/**',route=>route.fulfill({path:(iosWeb||'Web')+'/'+decodeURIComponent(new URL(route.request().url()).pathname.slice(1))}))
 await p.goto('http://localhost/index.html')
 await p.evaluate(()=>{
   boot('{}')
   library({sources:[{id:'a',name:'test'}],selected:'a',items:['Eden S01E01','Eden S01E02','<script>'].map((name,i)=>({name,id:String(i),group:'Demo',kind:'series'}))})
 })
 assert.equal(await p.getAttribute('body','data-full'),'0')
 const sequence=await p.evaluate(()=>{
   const mock=['A S02E01','A S01E02','A S01E01','B S01E01','Movie'].map((name,i)=>({name,id:String(i),group:'Demo',kind:i===4?'movies':'series'}))
   library({sources:[{id:'a',name:'test'}],selected:'a',items:mock})
   const result=mock.map(x=>following(x)?.id||null)
   play(mock[1])
   const hasNext=calls.filter(c=>c.op==='play').at(-1).next
   window.progress('1',48,120,false)
   window.nextEpisode('1')
   return [result,hasNext,calls.filter(c=>c.op==='play').at(-1).value,rec(itemMap.get('1')).position]
 })
 assert.deepEqual(sequence,[[null,'0','1',null,null],true,'0',48])
 const accents=()=>p.evaluate(()=>calls.filter(c=>c.op==='accent').length)
 const start=await accents()
 for(const width of [360,390,430]){
  await p.setViewportSize({width,height:780})
  for(let i=0;i<count;i++){
   await p.evaluate(()=>go('settings',1))
   assert.equal(await p.locator('.fullOptions button').count(),count)
   if(iosWeb&&i>=11&&i<16)assert.ok((await p.locator('.fullOptions button').nth(i).innerText()).includes(['Electric Pink','Turquoise Purple','Emerald Chrome','Copper Luxury','Black Platinum'][i-11]))
   const choice=p.locator('.fullOptions button').nth(i)
   await choice.scrollIntoViewIfNeeded()
   await choice.locator('img').evaluate(img=>img.decode())
   await choice.click()
   const saved=await p.evaluate(()=>calls.filter(c=>c.op==='save').at(-1).value)
   await p.reload()
   await p.evaluate(s=>boot(s),saved)
   await p.evaluate(()=>library({sources:[{id:'a',name:'test'}],selected:'a',items:['Eden S01E01','Eden S01E02','<script>'].map((name,i)=>({name,id:String(i),group:'Demo',kind:'series'}))}))
   assert.equal(await p.getAttribute('body','data-full'),String(iosWeb||i<11?i:i+5))
   assert.ok(await p.evaluate(n=>getComputedStyle(document.body,'::before').backgroundImage.includes('full-'+n+'.jpg'),iosWeb||i<11?i:i+5))
   await p.evaluate(()=>go('Home',null,true))
   assert.equal(await p.getAttribute('body','data-full'),String(iosWeb||i<11?i:i+5))
   assert.equal(await p.evaluate(()=>state.fullCover),i)
   assert.equal(await p.evaluate(()=>getComputedStyle(document.body,'::before').position),'fixed')
   assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true)
   if(iosWeb&&i>=11&&i<16)assert.equal(await p.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--rim').trim()),['#ffce66','#9ffbff','#cce8f0','#f9b37c','#dfe4ee'][i-11])
   assert.equal(await p.locator('.mediaMenu button').count(),7)
   assert.equal(await p.locator('.fullLogo').count(),1)
   await p.locator('#query').fill('Eden')
   await p.locator('#query').fill('')
   await p.locator('.mediaMenu .youtube').click()
   assert.match(await p.evaluate(()=>calls.filter(x=>x.op!=="content240").at(-1).value),/youtube\?/)
   await p.locator('.mediaMenu .audio').click()
   assert.match(await p.evaluate(()=>calls.filter(x=>x.op!=="content240").at(-1).value),/audio\?/)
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

  }
 }
 assert.equal(await accents(),start)
 assert.deepEqual(errors,[])
 console.log(count,'designs × three widths passed, native accent unchanged')
 }finally{await b.close()}
})()

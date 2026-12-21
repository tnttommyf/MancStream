const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']})
 try{
 const page=await b.newPage({viewport:{width:375,height:812}})
 await page.addInitScript(()=>{window.calls=[];window.webkit={messageHandlers:{native:{postMessage(o){calls.push(o)}}}}})
 await page.route('http://localhost/**',route=>route.fulfill({path:'Web/'+decodeURIComponent(new URL(route.request().url()).pathname.slice(1))}))
 await page.goto('http://localhost/index.html')
 await page.evaluate(()=>{
 boot('{}')
 library({sources:[{id:'a',name:'Test'}],selected:'a',stage:'restore',items:Array.from({length:42},(_,i)=>({id:'xc-movie-'+i,kind:'movies',name:'Movie '+i,group:'test',meta:{}}))})
 go('list',{title:'Films',ids:items.map(x=>x.id)})
 })
 await page.waitForFunction(()=>posterTasks.size===4)
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
 const results=await page.evaluate(bytes=>{
 const key=posterTasks.keys().next().value
 const first=posterTasks.get(key).id
 posterResult(key,bytes)
 const img=document.querySelector('[data-cover="'+first+'"]')
 const set=img.src.startsWith('data:')
 draw()
 const other=document.querySelector('[data-cover="'+first+'"]')
 queueCover(other)
 play(itemMap.get(first))
 const start=calls.at(-1)
 progress(first,42,120,false)
 play(itemMap.get(first))
 const resume=calls.at(-1)
 return [set,other.src===img.src,posterTasks.size,start.value===resume.value,start.position,resume.position,calls.some(x=>x.op==='update')]
 },png)
 assert.deepEqual(results,[true,true,4,true,0,42,false])
 // Provider misses must also reach the existing series artwork lookup.
 await page.evaluate(()=>{
   library({sources:[{id:'b',name:'Test'}],selected:'b',stage:'restore',items:[{id:'show',kind:'series',name:'A Ghost At Gilmore House',group:'test',meta:{seriesID:'1'}}]})
   const img=document.querySelector('[data-cover="show"]')
   const key='b|show|'
   retried.add(key)
   queueCover(img)
   for(const k of [...posterTasks.keys()])if(k!==key)posterResult(k,'')
   posterResult(key,'')
 })
 assert.ok(await page.evaluate(()=>calls.some(c=>c.op==='artwork'&&c.series&&c.title==='A Ghost At Gilmore House')))
 const android=await b.newPage()
 let requests=0
 await android.route('http://localhost/**',route=>route.fulfill({path:'Web/'+decodeURIComponent(new URL(route.request().url()).pathname.slice(1))}))
 await android.route('https://images.example/**',route=>{
   requests++
   return requests===1?route.fulfill({status:503}):route.fulfill({contentType:'image/png',body:Buffer.from(png,'base64')})
 })
 await android.goto('http://localhost/index.html')
 await android.evaluate(()=>{
   boot('{}')
   library({sources:[{id:'c',name:'test'}],selected:'c',stage:'restore',items:[{id:'movie',kind:'movies',name:'Somethings Wrong With Sarah',group:'Films',meta:{},logo:'https://images.example/a.png'}]})
   go('list',{title:'Films',ids:['movie']})
 })
 await android.waitForFunction(()=>document.querySelector('[data-cover="movie"]')?.naturalWidth>0,null,{timeout:6000})
 assert.equal(requests,2)
 console.log('Cover fixtures passed',results)
 }finally{await b.close()}
})()

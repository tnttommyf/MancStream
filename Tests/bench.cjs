const {chromium}=require('playwright')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']})
 try{
 for(const dir of process.argv.slice(2)){
 const page=await b.newPage({viewport:{width:375,height:812}})
 await page.route('http://localhost/**',route=>route.fulfill({path:dir+'/Web/'+decodeURIComponent(new URL(route.request().url()).pathname.slice(1))}))
 await page.goto('http://localhost/index.html')
 const cdp=await page.context().newCDPSession(page)
 await cdp.send('Performance.enable')
 console.log(dir,await page.evaluate(()=>{
 boot('{}')
 const data={sources:[{id:'a',name:'test'}],selected:'a',stage:'restore',items:Array.from({length:20000},(_,i)=>({id:'xc-movie-'+i,kind:'movies',name:'Movie '+i,group:'Category '+(i%100),meta:{}}))}
 const time=fn=>{const start=performance.now();fn();return Math.round(performance.now()-start)}
 const restore=time(()=>library(data))
 const home=time(()=>{for(let i=0;i<5;i++)draw()})
 const search=time(()=>{for(const q of ['m','mo','mov','movi','movie','movie 999'])searchNow(q)})
 return {restore,home,search}
 }))
 console.log((await cdp.send('Performance.getMetrics')).metrics.filter(x=>['TaskDuration','JSHeapUsedSize'].includes(x.name)))
 await page.close()
 }
 }finally{await b.close()}
})()

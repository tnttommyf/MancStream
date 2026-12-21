const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']})
 try{
 const p=await b.newPage({viewport:{width:360,height:740}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{window.calls=[];window.Native={post(s){calls.push(JSON.parse(s))}}})
 await p.route('http://localhost/**',r=>{
   const name=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))
   return r.fulfill({path:(name.startsWith('compat')?'android/build/generated/webviewCompat/':'Web/')+name})
 })
 await p.goto('http://localhost/'+(process.argv.includes('--compat')?'compat.html':'index.html'))
 await p.evaluate(require('fs').readFileSync('android/src/main/assets/android-library.js','utf8'))
 await p.evaluate(()=>{
   boot('{}')
   const source={selected:'fixture',sources:[{id:'fixture',kind:'provider',name:'test'}],stage:'restore'}
   startBatch(source)
   for(let i=0;i<80;i++)appendBatch(Array.from({length:250},(_,j)=>({name:'Film '+(i*250+j),id:'m'+(i*250+j),group:'Cinema',kind:'movies',meta:{}})))
   appendBatch([{kind:'series',group:'Drama',id:'s',name:'From',meta:{seriesID:'1'}},
    {kind:'series',group:'Drama',id:'e',name:'From S01E01',meta:{parentID:'s'}},
    {kind:'live',group:'Sport',id:'live',name:'Channel',meta:{}}])
   endBatch()
   patch(itemMap.get('e'),{time:50,position:30,duration:200})
   patch(itemMap.get('m1'),{time:100,position:45,duration:200,fav:true})
 })
 for(const [q,expected] of [['FROM','From'],['film 19999','Film 19999'],['chanNel','Channel']]){
   await p.fill('#query',q)
   assert.ok((await p.locator('#results .tile').first().textContent()).includes(expected))
 }
 await p.evaluate(()=>{go('kind','movies')})
 for(const f of [0,1,2,3]){
   await p.evaluate(i=>{filter=i;draw()},f)
   assert.ok(await p.locator('.tile').count())
 }
 await p.evaluate(()=>{go('kind','series');filter=3;draw()})
 assert.match(await p.locator('.tile').first().textContent(),/From/)
 await p.evaluate(()=>go('detail','live'))
 const size=await p.locator('img.detail').boundingBox()
 assert.ok(size.height<=108&&size.width<=180)
 await p.evaluate(()=>{go('Home');play(itemMap.get('m1'))})
 assert.equal(await p.evaluate(()=>calls.filter(x=>x.op==='play').at(-1).position),45)
 await p.evaluate(()=>{startBatch({selected:'fixture',sources:lib.sources,error:true,reason:'get_series:timeout'});go('kind','series')})
 assert.ok(await p.locator('[role=alert]').count())
 assert.equal(await p.evaluate(()=>items.length),20003)
 assert.deepEqual(errors,[])
 console.log('Android catalogue checks passed',size)
 }finally{await b.close()}
})()

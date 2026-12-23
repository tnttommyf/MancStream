const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),crypto=require('node:crypto')
const base='http://127.0.0.1:18080'
const token=crypto.randomBytes(32).toString('hex')
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const device=sha(token).slice(0,20)
async function admin(action,body){
 const r=await fetch(base+'/admin/'+action,{method:'POST',headers:{Authorization:'Bearer '+process.env.MANC_ADMIN_TOKEN},body:JSON.stringify(body)})
 assert.equal(r.status,200)
}
;(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
 try{
 const p=await b.newPage({viewport:{width:390,height:844}})
 p.setDefaultTimeout(9000)
 const errs=[]
 p.on('pageerror',e=>errs.push(e.message))
 let pending,local='{}',fail=false,offline=false
 const files=new Map()
 await p.exposeFunction('bridge',async k=>{
  if(k==='local')return local
  if(k==='id')return device
  if(k==='commit'){local=pending;return 'OK'}
  if(files.has(k))return files.get(k)
  if(offline)return ''
  const r=await fetch(base+'/v1/'+(k==='catalog'?k:'asset/'+k),{headers:{Authorization:'Bearer '+token}})
  if(!r.ok)return r.status===403?'DENIED':''
  if(k==='catalog')return pending=await r.text()
  const data=Buffer.from(await r.arrayBuffer())
  if(fail||sha(data)!==k)return ''
  files.set(k,data.toString('base64'))
  return files.get(k)
 })
 await p.addInitScript(()=>{window.calls=[];window.Native={post(s){const c=JSON.parse(s);calls.push(c);if(c.op==='content240')bridge(c.value).then(v=>contentReply(c.ticket,v))}}})
 await p.route('http://localhost/**',r=>{const f=process.env.CONTENT_WEB+decodeURIComponent(new URL(r.request().url()).pathname);return f.endsWith('/updates.js')?r.fulfill({contentType:'text/javascript',body:fs.readFileSync(f,'utf8').replace("location.protocol!=='file:'","location.protocol!=='http:'")}):r.fulfill({path:f})})
 await p.goto('http://localhost/index.html')
 await p.evaluate(()=>{
  boot('{"de":true}')
  library({sources:[{id:'one',name:'test'}],selected:'one',items:["Grey’s Anatomy S01E01","Grey’s Anatomy S01E02","Grey’s Anatomy S02E01","Film","Film 2"].map((name,i)=>({name,id:String(i),group:'Demo',kind:i<3?'series':'movies'}))})
  for(const [i,x] of items.entries())if(i!==2)patch(x,{time:i+1,position:30,duration:90})
  draw()
 })
 assert.deepEqual(await p.locator('[data-resume]').evaluateAll(nodes=>nodes.map(n=>n.dataset.resume)),['4','3','1'])
 await p.locator('[data-resume="1"]').click()
 assert.equal(await p.evaluate(()=>calls.filter(c=>c.op==='play').at(-1).position),30)
 await p.evaluate(()=>{patch(items[1],{position:0,done:true});draw()})
 assert.equal(await p.locator('[data-resume="2"]').count(),1)
 await p.locator('.line .link').first().click()
 assert.equal(await p.locator('[data-resume="2"]').count(),1)
 assert.equal(await p.locator('[data-resume]').count(),3)
 await p.evaluate(()=>go('menu'))
 await p.getByText('Update',{exact:true}).click()
 await p.getByText(/Warte auf Gerätefreigabe/).waitFor()
 await admin('device',{id:device,enable:true})
 await p.getByText('Erneut prüfen').click()
 await p.getByText('Update herunterladen').click()
 await p.getByText(/erfolgreich synchronisiert/).waitFor()
 assert.equal(JSON.parse(local).items.filter(x=>x.id==='mystic-wolves'&&x.version===2&&x.slot===18).length,1)
 assert.equal(await p.evaluate(()=>fullCovers.length),27)
 const original=local
 await admin('image',{kind:'design',id:'crystal-snowman',name:'Crystal Snowman',palette:['#102040','#eeeedd','#aabbcc','#303040'],data:fs.readFileSync('Web/full-9.jpg').toString('base64')})
 const body={kind:'design',id:'proof-client',name:'Prüfmotiv',palette:['#102040','#eeeedd','#aabbcc','#303040'],data:fs.readFileSync('Web/full-21.jpg').toString('base64')}
 await admin('image',body)
 await p.getByText('Erneut prüfen').click()
 fail=true
 await p.getByText('Update herunterladen').click()
 await p.getByText(/unvollständig/).waitFor()
 assert.equal(local,original)
 fail=false
 await p.getByText('Erneut prüfen').click()
 await p.getByText('Update herunterladen').click()
 await p.getByText(/erfolgreich synchronisiert/).waitFor()
 await p.evaluate(()=>go('settings',1))
 assert.equal(await p.evaluate(()=>fullCovers.length),28)
 assert.equal(JSON.parse(local).classic[0].slot,9)
 await p.getByText('Prüfmotiv').click()
 await p.waitForFunction(()=>getComputedStyle(document.body,'::before').backgroundImage.includes('data:image/jpeg'))
 const state=await p.evaluate(()=>calls.filter(c=>c.op==='save').at(-1).value)
 offline=true
 await p.reload()
 await p.evaluate(s=>{boot(s);draw()},state)
 await p.waitForFunction(()=>getComputedStyle(document.body,'::before').backgroundImage.includes('data:image/jpeg'))
 offline=false
 await admin('image',{...body,id:'proof-auto',name:'Test Auto'})
 await p.reload()
 await p.evaluate(s=>{boot(s);draw()},state)
 await p.waitForFunction(()=>fullCovers.some(x=>x[0]==='Test Auto'))
 assert.deepEqual(errs,[])
 assert.equal(await p.evaluate(()=>calls.some(c=>c.op==='update')),false)
 console.log('Resume grouping, direct continuation, next season, approval, damaged transfer rollback, retry, new design, offline reload and auto sync passed.')
 }finally{await b.close()}
})()

const {chromium}=require('playwright')
const {Miniflare}=require('miniflare')
const fs=require('node:fs')
const secret=require('crypto').randomBytes(32).toString('hex')
const mf=new Miniflare({modules:true,script:fs.readFileSync(__dirname+'/dist/standalone/index.js','utf8'),r2Buckets:['LIBRARY'],bindings:{OWNER_SECRET:secret},compatibilityDate:'2025-09-01'})
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']})
 try{
 async function browser(path){
 const p=await b.newPage({userAgent:'Test iPhone',viewport:{width:375,height:812}})
 p.setDefaultTimeout(5000)
 p.on('pageerror',e=>console.log(e.message))
 let cookie=''
 await p.route('https://localhost/**',async route=>{
 const req=route.request()
 const r=await mf.dispatchFetch(req.url(),{method:req.method(),headers:{...req.headers(),cookie},body:req.postDataBuffer()||undefined})
 if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
 await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())})
 })
 await p.goto(path);return p
 }
 const assert=require('node:assert/strict')
 const url=area=>'https://localhost/'+area+'?lang=de&app=1&cover=2&inline=list'
 const account='https://localhost/audio?lang=de&app=1&inline=access'
 const p=await browser(url('books'))
 await p.getByText('Warte auf Freigabe',{exact:false}).waitFor()
 assert.equal(await p.locator('input[type=password]').count(),0)
 await p.goto(account)
 await p.getByText('Inhaberanmeldung',{exact:true}).click()
 await p.locator('input[type=password]').first().fill(secret)
 await p.getByText('Anmelden',{exact:true}).click()
 await p.getByText('Als Inhaberin angemeldet').waitFor()
 const address=await p.locator('input[type=password]').inputValue()
 for(const area of ['books','audio']){
  await p.goto(url(area))
  await p.locator('.imports summary').click()
  const file=area==='books'?'Roman.txt':'Kapitel.mp3'
  await p.locator('input[type=file]').first().setInputFiles({name:file,mimeType:area==='books'?'text/plain':'audio/mpeg',buffer:Buffer.from('fixture '+file)})
  await p.locator('.pencil').first().click()
  await p.locator('input[type=text]').nth(1).fill('Autor')
  await p.getByText('Speichern',{exact:true}).click()
  await p.locator('.readTitle small').first().waitFor()
  assert.equal(await p.locator('header').isVisible(),false)
  assert.equal(await p.locator('body').getAttribute('data-full'),'2')
  assert.equal(await p.locator('.readTitle').count(),1)
  await p.locator('.readTitle').first().click()
  await p.getByText('Bibliothek',{exact:true}).waitFor()
 }
 if(process.env.TEST_PDF){
  await p.goto(url('books'))
  await p.locator('.imports summary').click()
  await p.locator('input[type=file]').first().setInputFiles(process.env.TEST_PDF)
  await p.getByText('inline-book234',{exact:true}).click()
  await p.getByText('1 / 2',{exact:true}).waitFor()
  await p.getByText('Weiter',{exact:true}).click()
  await p.getByText('2 / 2',{exact:true}).waitFor()
  console.log('PDF rendered in place and changed pages')
 }
 const r2=await mf.getR2Bucket('LIBRARY')
 const {zipSync,strToU8}=require('fflate')
 const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
 const epub=zipSync({
  'META-INF/container.xml':strToU8('<container><rootfile full-path="package.opf"/></container>'),
  'package.opf':strToU8('<package><metadata xmlns:dc="urn:dc"><dc:title>Demo_Buch</dc:title><dc:creator>Max Muster</dc:creator></metadata><manifest><item properties="cover-image" href="cover.png"/></manifest></package>'),
  'cover.png':image
 })
 await r2.put('Original.epub',epub)
 await p.evaluate(async()=>{
  const files=(await (await fetch('/api/objects')).json()).files
  await fetch('/api/objects',{method:'POST',headers:{'X-MancStream':'1'},body:JSON.stringify({files})})
 })
 await p.goto(url('books'))
 await p.getByText('Demo Buch').waitFor()
 await p.getByText('Max Muster').waitFor()
 await p.locator('.readTitle img').first().waitFor()
 const coverPath=await p.locator('.readTitle img').first().getAttribute('src')
 const id=coverPath.split('/').pop()
 assert.deepEqual(Buffer.from(await (await r2.get('v1/covers/'+id)).arrayBuffer()),image)
 await p.evaluate(async path=>{
  const send=(path,n)=>fetch(path,{method:'POST',headers:{'X-MancStream':'1'},body:new Uint8Array([255,216,255,n])})
  await send(path,10);await send(path+'?fill=1',11)
 },coverPath)
 assert.equal(new Uint8Array(await (await r2.get('v1/covers/'+id)).arrayBuffer())[3],10)
 assert.deepEqual(Buffer.from(await (await r2.get('Original.epub')).arrayBuffer()),Buffer.from(epub))
 console.log('Original EPUB, OPF, conditional replacement passed')
 const lisa=await browser(url('audio'))
 lisa.setDefaultTimeout(12000)
 const msg=await lisa.getByText('Warte auf Freigabe',{exact:false}).innerText()
 await p.goto(account)
 await p.getByLabel('Gerätekennung').fill(msg.split('Gerät ')[1])
 await p.getByText('Gerät freigeben',{exact:true}).click()
 await lisa.locator('.readTitle').first().waitFor()
 await lisa.goto(url('books'))
 await lisa.locator('.readTitle').first().waitFor()
 await lisa.getByText('Demo Buch').waitFor()
 assert.equal(await lisa.locator('.readTitle img').first().getAttribute('src'),coverPath)
 assert.equal(await lisa.locator('.pencil,input[type=file],.imports').count(),0)
 const g=await browser(account)
 await g.getByText('Mit privater Adresse öffnen').click()
 await g.locator('input[type=password]').last().fill(address)
 await g.getByText('Bibliothek öffnen').click()
 await g.getByText('Lesezugang aktiv').waitFor()
 for(const area of ['books','audio']){
  await g.goto(url(area))
  await g.locator('.readTitle').first().waitFor()
  assert.equal(await g.locator('.pencil,input[type=file],.imports').count(),0)
  assert.equal(await g.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 }
 console.log('Both private inline shelves, central login, automatic reader access and owner-only pencil passed')
 }finally{await b.close();await mf.dispose()}
})()

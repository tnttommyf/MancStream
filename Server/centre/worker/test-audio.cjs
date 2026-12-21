const {chromium}=require('playwright')
const {Miniflare}=require('miniflare')
const fs=require('node:fs')
const secret=require('crypto').randomBytes(32).toString('hex')
const mf=new Miniflare({modules:true,script:fs.readFileSync(__dirname+'/dist/standalone/index.js','utf8'),r2Buckets:['LIBRARY'],bindings:{OWNER_SECRET:secret},compatibilityDate:'2025-09-01'})
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']})
 try{
 async function browser(path){
 const p=await b.newPage({viewport:{width:375,height:812}})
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
 const p=await browser('https://localhost/audio?lang=de&app=1')
 await p.getByText('Importieren',{exact:true}).click()
 await p.locator('input[type=password]').first().fill(secret)
 await p.getByText('Anmelden',{exact:true}).click()
 await p.getByText('Bibliothekszugang',{exact:true}).waitFor()
 const url=await p.locator('input[type=password]').inputValue()
 const file=n=>({name:'Kapitel '+n+'.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('fixture'+n)})
 const chooser=p.waitForEvent('filechooser')
 await p.getByText('Importieren',{exact:true}).click()
 await (await chooser).setFiles([file(10),file(2)])
 await p.locator('input[type=text]').fill('Testbuch')
 await p.getByText('Als Kapitel importieren').click()
 await p.getByText('Testbuch',{exact:true}).click()
 const chapters=await p.locator('select').first().locator('option').allTextContents()
 require('assert').deepEqual(chapters,['Kapitel 2.mp3','Kapitel 10.mp3'])
 await p.getByText('Bibliothek',{exact:true}).click()
 await p.locator('input[type=file]').first().setInputFiles(file(5))
 await p.getByText('Kapitel 5',{exact:true}).waitFor()
 const g=await browser('https://localhost/audio?lang=de&app=1')
 await g.getByText('Mit privater Adresse öffnen').click()
 await g.locator('input[type=password]').last().fill(url)
 await g.getByText('Bibliothek öffnen').click()
 await g.getByText('Testbuch',{exact:true}).waitFor()
 require('assert').equal(await g.locator('input[type=file]').count(),0)
 console.log('Audio import, numeric chapter order, single file import, guest access passed')
 }finally{await b.close();await mf.dispose()}
})()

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
 const bucket=await mf.getR2Bucket('LIBRARY')
 await bucket.put('Bibliothek/Test direkt.txt','Cloudflare Buch')
 const p=await browser('https://localhost/books?lang=de&app=1')
 await p.getByText('Importieren',{exact:true}).click()
 await p.locator('input[type=password]').first().fill(secret)
 await p.getByText('Anmelden',{exact:true}).click()
 await p.getByText('Bibliothekszugang',{exact:true}).waitFor()
 const url=await p.locator('input[type=password]').inputValue()
 await p.getByText('Auswahl übernehmen').click()
 await p.getByText('Test direkt',{exact:true}).waitFor()
 const chooser=p.waitForEvent('filechooser')
 await p.getByText('Importieren',{exact:true}).click()
 await (await chooser).setFiles(['Erstes','Zweites'].map(name=>({name:name+'.txt',mimeType:'text/plain',buffer:Buffer.from(name+' Buch')})))
 await p.getByText('Zweites',{exact:true}).waitFor()
 const g=await browser(url.replace('#','/books?app=1&lang=de#'))
 await g.getByText('Test direkt',{exact:true}).waitFor()
 await g.getByText('Erstes',{exact:true}).click()
 await g.getByText('Erstes Buch',{exact:true}).waitFor()
 require('assert').equal(await g.locator('input[type=file]').count(),0)
 console.log('E-book import, multi-file selection, guest reading passed')
 }finally{await b.close();await mf.dispose()}
})()

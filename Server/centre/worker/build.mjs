import {build} from 'esbuild'
import {readFileSync} from 'node:fs'
await build({stdin:{contents:readFileSync('reader.js','utf8')+'\n'+readFileSync('artwork239.js','utf8')+'\n'+readFileSync('../static/portal.js','utf8'),resolveDir:process.cwd()},bundle:true,platform:'browser',outfile:'dist/portal.txt'})
await build({entryPoints:['audio.js'],bundle:true,minify:true,platform:'browser',outfile:'dist/audio.txt',legalComments:'inline'})
const {writeFileSync}=await import('node:fs')
const style=readFileSync('cover.css','utf8')
writeFileSync('dist/skins.txt',style+[0,1,2].map(n=>
 'body[data-full="'+n+'"]{--artwork:url(data:image/jpeg;base64,'+readFileSync('../../../Web/full-'+n+'.jpg').toString('base64')+')}').join('\n'))
// Only transfer the selected new background to standalone media views.
writeFileSync('dist/extraCovers.txt',[3,4,5,6,7,8].map(n=>
 readFileSync('../../../Web/full-'+n+'.jpg').toString('base64')).join('\n'))
import {createRequire} from 'node:module'
const resolve=createRequire(import.meta.url).resolve
for(const asset of ['pdf','pdf.worker']){
 writeFileSync('dist/'+asset+'.txt',readFileSync(resolve('pdfjs-dist/legacy/build/'+asset+'.min.mjs')))
}
const {mkdirSync,copyFileSync}=await import('node:fs')
mkdirSync('artwork/art',{recursive:true})
for(const i of [9,10])copyFileSync('../../../Web/full-'+i+'.jpg','artwork/art/full-'+i+'.jpg')

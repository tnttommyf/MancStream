import {build} from 'esbuild'
import {readFileSync} from 'node:fs'
await build({stdin:{contents:readFileSync('reader.js','utf8')+'\n'+readFileSync('../static/portal.js','utf8'),resolveDir:process.cwd()},bundle:true,platform:'browser',outfile:'dist/portal.txt'})
await build({entryPoints:['audio.js'],bundle:true,minify:true,platform:'browser',outfile:'dist/audio.txt',legalComments:'inline'})
const {writeFileSync}=await import('node:fs')
const style=readFileSync('cover.css','utf8')
writeFileSync('dist/skins.txt',style+[0,1,2].map(n=>
 'body[data-full="'+n+'"]{--artwork:url(data:image/jpeg;base64,'+readFileSync('../../../Web/full-'+n+'.jpg').toString('base64')+')}').join('\n'))

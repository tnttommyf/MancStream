import {build} from 'esbuild'
import {readFileSync} from 'node:fs'
await build({stdin:{contents:readFileSync('reader.js','utf8')+'\n'+readFileSync('../static/portal.js','utf8'),resolveDir:process.cwd()},bundle:true,platform:'browser',outfile:'dist/portal.txt'})

import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import './build.mjs'
const output='dist/standalone/'
mkdirSync(output,{recursive:true})
const source=readFileSync('index.js','utf8').replace(/^import (\w+) from '([^']+)'/gm,(_,k,p)=>'const '+k+'='+JSON.stringify(readFileSync(p,'utf8')))
writeFileSync(output+'index.js',source)
const {rules,...config}=JSON.parse(readFileSync('wrangler.jsonc','utf8'))
writeFileSync(output+'wrangler.jsonc',JSON.stringify(config,null,2))
import {cpSync} from 'node:fs';cpSync('artwork',output+'artwork',{recursive:true})

const test=require('node:test')
const assert=require('node:assert/strict')
const {indexItems,match,episodes,unique,remaining,quiet}=require('../Web/library')
const items=indexItems(['Eden S02E03','Eden S01E11','Eden 1x02','Lost S01E01'].map(name=>({name,kind:'series',group:'Drama',meta:{cast:'Müller',director:'Jenny'}})))
test('names, metadata, group and typo search',()=>{
  for(const q of ['muller','jenny','derama','edne','eden drama','jenn'])assert.ok(match(items[0],q),q)
  assert.equal(match(items[0],'film'),false)
})
test('numeric episode order and distinct series',()=>{
  assert.deepEqual(episodes(items[0],items).map(x=>x.ep),[2,11,3])
  assert.equal(unique(items,x=>x.show).length,2)
})
test('expiry and quiet hours',()=>{
  assert.equal(remaining('2026-04-04',new Date(2026,2,21)),14)
  assert.ok(quiet(new Date(2026,2,20,21)))
  assert.ok(!quiet(new Date(2026,2,21,21)))
  assert.ok(quiet(new Date(2026,2,21,22)))
  assert.ok(!quiet(new Date(2026,2,20,21),true))
})
const fs=require('node:fs')
const vm=require('node:vm')
const env={window:{},crypto:globalThis.crypto,TextEncoder,TextDecoder,atob,btoa}
vm.runInNewContext(fs.readFileSync('Web/extras.js','utf8'),env)
test('XMLTV offset',()=>{
  assert.equal(env.xmlDate('20260101120000 +0200'),Date.parse('2026-01-01T10:00Z'))
})
test('backup round trip and rejection on wrong password',async()=>{
  const text=await env.archive('test-password',{records:{a:{done:true}}})
  assert.equal((await env.unarchive('test-password',text)).records.a.done,true)
  await assert.rejects(env.unarchive('different-password',text))
})
test('portable snapshot uses only records and maps the two native SHA-256 representations',()=>{
  const id='ff'.repeat(32)
  env.book={records:{[Buffer.from(id,'hex').toString('base64')]:{fav:true}},address:'private',password:'secret'}
  assert.equal(JSON.stringify(env.snapshot()),JSON.stringify({records:{[id]:{fav:true}}}))
})
test('playlist refresh preserves records across signed URL changes and rejects ambiguous matches',()=>{
  const {reconcile}=require('../Web/library')
  const book={records:{a:{fav:true,position:72}}}
  const item=id=>({id,group:'Movies',name:'Test',kind:'movies',meta:{}})
  assert.deepEqual(reconcile(book,[item('a')]),[])
  assert.deepEqual(reconcile(book,[item('b')]),[])
  assert.deepEqual(book.records.b,{fav:true,position:72})
  assert.equal(reconcile(book,[item('c'),item('d')]).length,2)
  assert.equal(book.records.c,undefined)
  assert.equal(book.records.b.position,72)
})
test('new seasons and sequels require an existing series or collection',()=>{
  const {additions}=require('../Web/library')
  const xs=indexItems(['Eden S01E01','Eden S02E01','Eden S02E02','Film','Film II'].map((name,i)=>({id:String(i),name,kind:i<3?'series':'movies',meta:{collection:'Example'}})))
  assert.deepEqual(additions(xs,[xs[1],xs[2],xs[4]]),{n:3,episodes:2,seasons:1,sequels:1})
})
test('clean display titles do not alter identity or titles that are years',()=>{
  const {presentation}=require('../Web/library')
  const x={name:'A.Film.(2024).1080p.WEBRip.mkv',kind:'movies',meta:{}}
  assert.deepEqual(presentation(x),{title:'A Film',year:'2024',quality:'1080p · WEBRip'})
  assert.equal(x.name,'A.Film.(2024).1080p.WEBRip.mkv')
  assert.equal(presentation({...x,name:'1917.mp4'}).title,'1917')
  assert.equal(presentation({...x,kind:'live'}).title,x.name)
})
test('metadata fallback rejects ambiguous covers and mismatched years',()=>{
  const {matchingArt}=require('../Web/library')
  const a={trackName:'River',releaseDate:'2001-02-01',artworkUrl100:'https://is1.mzstatic.com/image/100x100bb.jpg'}
  assert.equal(matchingArt([a],'River','2002',false),'')
  assert.equal(matchingArt([a,{...a,artworkUrl100:'https://is1.mzstatic.com/other.jpg'}],'River','',false),'')
  assert.match(matchingArt([a],'River','2001',false),/400x600bb/)
})
test('full catalogue ranking and section boundaries',()=>{
 const {rankedSearch}=require('../Web/library')
 const rows=indexItems([...Array.from({length:20000},(_,i)=>({id:String(i),kind:'movies',name:'From Mars '+i,group:'Drama'})),
 {id:'tv',name:'FROM HD',kind:'live',group:'News'},
 {id:'show',name:'Stranger Things',kind:'series',group:'Drama',meta:{cast:'From'}},
 {id:'exact',name:'From',kind:'series',group:'Drama'}])
 assert.equal(rankedSearch(rows,'fróm!')[0].id,'exact')
 assert.equal(rankedSearch(rows,'FROM','series')[0].id,'exact')
 assert.ok(rankedSearch(rows,'form','series').some(x=>x.id==='exact'))
 assert.equal(rankedSearch(rows,'from','movies').length,20000)
})
test('cover-only matching tolerates apostrophes, rejects incorrect years or ambiguous art',()=>{
 const {matchingArt}=require('../Web/library')
 const row={trackName:'Something’s Wrong With Sarah',releaseDate:'2024-01-02',artworkUrl100:'https://is1.mzstatic.com/image/100x100bb.jpg'}
 assert.ok(matchingArt([row],'Somethings Wrong With Sarah','2024',false))
 assert.equal(matchingArt([row],'Somethings Wrong With Sarah','2023',false),'')
 assert.equal(matchingArt([{...row,trackName:'A Ghost At Gilmore House II'}],'A Ghost At Gilmore House','',false),'')
 assert.ok(matchingArt([{...row,artistName:'A Ghost at Gilmore House'}],'A Ghost At Gilmore House','',true))
})
test('catalogue search keeps PPV variants and rejects near matches in unrelated fields',()=>{
  const {rankedSearch}=require('../Web/library')
  const rows=indexItems([
    {id:'film',kind:'movies',name:'Das Streben nach Glück',group:'Filme für alle'},
    {id:'a',kind:'live',name:'Tyson Fury vs Usyk HD',group:'PPV'},
    {id:'b',kind:'live',name:'Tyson Fury vs Usyk FHD',group:'Sport'},
    {id:'c',kind:'movies',name:'Fury',group:'Action'},
    {id:'d',kind:'movies',name:'Kampf',group:'Boxen',meta:{original_title:'Fury vs Whyte'}},
    {id:'e',kind:'series',name:'Furry Friends',group:'Kids'},
    {id:'f',kind:'live',name:'True (UK) Crime',group:'Documentary'},
    {id:'g',kind:'live',name:'True',group:'Crime'},
    {id:'h',kind:'live',name:'Kampf',group:'Sport',meta:{cast:'Jury'}}
  ])
  const ids=(q,k)=>rankedSearch(rows,q,k).map(x=>x.id)
  assert.deepEqual(ids('Fury'),['c','d','a','b'])
  assert.deepEqual(ids('TRUE-CRIME'),['f'])
  for(const kind of ['live','movies','series'])
    assert.deepEqual(ids('FURY',kind),rankedSearch(rows,'Fury').filter(x=>x.kind===kind).map(x=>x.id))
})

'use strict'
const fold=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ß/g,'ss')
function closeWord(a,b){
  if(Math.abs(a.length-b.length)>1)return false
  if(a.length>b.length)return closeWord(b,a)
  let i=0
  while(i<a.length&&a[i]===b[i])i++
  if(i===a.length)return true
  if(a.length!==b.length)return a.slice(i)===b.slice(i+1)
  return a.slice(i+1)===b.slice(i+1)||
    (a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2))
}
function match(item,q){
  const txt=item.search
  return fold(q).trim().split(/\s+/).every(word=>txt.includes(word)||
    word.length>=4&&txt.split(/[^a-z0-9]+/).some(w=>closeWord(w,word)))
}
function indexItems(items){
  for(const [i,x] of items.entries()){
    x.index=i
    x.meta ||= {}
    x.search=fold([x.name,x.group,x.meta.cast,x.meta.director].join(' '))
    const m=x.kind==='series'&&x.name.match(/^(.*?)\s*[-–:]?\s*(?:s(\d+)\s*e|([0-9]+)x)(\d+)/i)
    x.show=m?m[1].trim():x.name
    x.season=m?Number(m[2]||m[3]):1
    x.ep=m?Number(m[4]):1
  }
  return items
}
function episodes(x,items){
  const parent=x.meta.seriesID?x.id:x.meta.parentID
  return items.filter(y=>parent?y.meta.parentID===parent:y.kind==='series'&&!y.meta.seriesID&&!y.meta.parentID&&y.show===x.show)
    .sort((a,b)=>a.season-b.season||a.ep-b.ep)
}
function unique(xs,key){
  const seen=new Set()
  return xs.filter(x=>!seen.has(key(x))&&seen.add(key(x)))
}
function remaining(date,now=new Date()){
  return Math.round((Date.parse(date)-Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))/86400000)
}
function quiet(now,holiday=false){
  return now.getHours()<7||now.getHours()>=(holiday||[0,6].includes(now.getDay())?22:21)
}
if(typeof module!=='undefined')module.exports={indexItems,match,episodes,unique,remaining,quiet}

// Map personal records only when both the original and updated identity are unique.
// A changed token in a signed stream URL must not erase the user's progress.
function identity(x){
  return JSON.stringify([x.kind,x.group,x.meta['tvg-id']||'',x.name])
}
function reconcile(book,items){
  const old=new Set(book.ids||[])
  const counts=new Map()
  const lookup=new Map(Object.entries(book.lookup||{}))
  const ids=new Set(items.map(x=>x.id))
  for(const x of items){
    if(x.id.startsWith("xc-"))continue
    const key=identity(x)
    counts.set(key,(counts.get(key)||0)+1)
  }
  const fresh=[]
  for(const x of items){
    if(x.id.startsWith("xc-")){if(!old.has(x.id))fresh.push(x);continue}
    const key=identity(x)
    const previous=lookup.get(key)
    const migrated=counts.get(key)===1&&previous&&!ids.has(previous)&&!old.has(x.id)
    if(migrated&&book.records[previous]&&!book.records[x.id]){
      book.records[x.id]=book.records[previous]
      delete book.records[previous]
    }
    if(!old.has(x.id)&&!migrated)fresh.push(x)
    if(counts.get(key)===1)lookup.set(key,x.id)
    else lookup.delete(key)
  }
  book.lookup=Object.fromEntries([...lookup].filter(([,id])=>ids.has(id)||book.records[id]))
  book.ids=[...ids]
  return old.size?fresh:[]
}
if(typeof module!=='undefined')module.exports.reconcile=reconcile
function additions(items,fresh){
  const added=new Set(fresh.map(x=>x.id))
  const existing=items.filter(x=>!added.has(x.id))
  const seasons=new Set(existing.filter(x=>x.kind==='series').map(x=>JSON.stringify([x.show,x.season])))
  const shows=new Set(existing.filter(x=>x.kind==='series').map(x=>x.show))
  const episodes=fresh.filter(x=>x.kind==='series')
  const newSeasons=new Set(episodes.filter(x=>shows.has(x.show)).map(x=>JSON.stringify([x.show,x.season])).filter(k=>!seasons.has(k)))
  const collections=new Set(existing.filter(x=>x.kind==='movies'&&x.meta.collection).map(x=>x.meta.collection))
  return {n:fresh.length,episodes:episodes.length,seasons:newSeasons.size,
    sequels:fresh.filter(x=>x.kind==='movies'&&collections.has(x.meta.collection)).length}
}
if(typeof module!=='undefined')module.exports.additions=additions

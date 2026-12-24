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
  return matcher(q)(item)
}
function matcher(q){
  const terms=fold(q).trim().split(/\s+/)
  return item=>{const txt=item.search;return terms.every(word=>txt.includes(word)||
    word.length>=4&&txt.split(/[^a-z0-9]+/).some(w=>closeWord(w,word)))}
}
function indexItems(items){
  for(const [i,x] of items.entries()){
    x.index=i
    x.meta ||= {}
    Object.assign(x,presentation(x))
    x.searchTitle=searchKey(x.title)
    x.compact=x.searchTitle.replaceAll(' ','')
    x.search=fold([x.title,x.year,x.name,x.group,x.meta.cast,x.meta.director].join(' '))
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
      if(book.favouriteOrder)book.favouriteOrder=book.favouriteOrder.map(id=>id===previous?x.id:id)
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

// Keep provider names intact for reconciliation, EPG and playback.
function presentation(x){
  if(x.kind==='live')return {title:x.name,year:'',quality:''}
  const raw=x.name.trim()
  const quality=[]
  let name=raw.replace(/\.(mkv|avi|mp4|m4v|mov|ts|m3u8|webm)$/i,'')
    .replace(/[._]+/g,' ')
    .replace(/\b(?:2160p?|1080[pi]?|720p?|480p|4k|uhd|full\s*hd|hdr10?\+?|hdr|web[ -]?(?:rip|dl)|blu[ -]?ray|b[rd]rip|dvdrip|hdtv|[xh][ -]?26[45]|hevc|avc|aac|dts|atmos)\b/gi,m=>{quality.push(m);return ' '})
    .replace(/\[\s*\]|\(\s*\)/g,' ').replace(/\s*[-|:]\s*$/,'').trim()
  const metadata=String(x.meta.year||x.meta.release||'').match(/^(?:19|20)\d{2}/)
  const match=name.match(/\s+[([]?((?:19|20)\d{2})[)\]]?(?=\s*(?:$|S\d+E\d+))/i)
  const year=metadata?.[0]||match?.[1]||''
  if(match&&year===match[1])name=name.replace(match[0],' ')
  return {title:name.replace(/\s+/g,' ').replace(/\s*[-|:]\s*$/,'').trim()||raw,year,quality:[...new Set(quality)].join(' · ')}
}
function matchingArt(rows,title,year,series){
  const normal=s=>searchKey(s||'')
  const hits=rows.filter(r=>normal(series?r.artistName:r.trackName)===normal(title)
    &&(!year||String(r.releaseDate||'').startsWith(year))
    &&/^https:\/\/[a-z0-9.-]+\.mzstatic\.com\//i.test(r.artworkUrl100||''))
  const artwork=new Set(hits.map(r=>r.artworkUrl100))
  return artwork.size===1?[...artwork][0].replace('100x100bb','400x600bb'):''
}
if(typeof module!=='undefined')Object.assign(module.exports,{presentation,matchingArt})

function searchKey(value){
  return fold(value).replace(/[’'‘]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}
// Keep search-only aliases separate from captions, playlist identity and Watch Together.
function catalogueKey(value){
  return searchKey(String(value??'').replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0)))
}
function catalogueTitles(meta){
  const titles=[]
  function append(v){
    if(typeof v==='string'&&v.trim())titles.push(catalogueKey(v))
    else if(Array.isArray(v))v.forEach(append)
    else if(v&&typeof v==='object'){
      if(v.title||v.name){append(v.title);append(v.name)}
      else Object.values(v).forEach(append)
    }
  }
  for(const field of Object.keys(meta)){
    const key=field.toLowerCase().replace(/[-_]/g,'')
    if(/^(?:(?:original|alternative|alternate|alt|localized|localised|translated|local|display|tvg)?(?:titles?|names?)|aliases|aka|(?:title|name)(?:de|en|fr))$/.test(key)||
       /^(?:title|name)[_.-][a-z]{2}(?:[_.-][a-z]{4})?(?:[_.-](?:[a-z]{2}|[0-9]{3}))?$/i.test(field)&&key!=='titleid'&&key!=='nameid')
      append(meta[field])
  }
  return titles
}
function rankedSearch(xs,q,kind){
  const needle=catalogueKey(q)
  if(!needle)return []
  const terms=needle.split(' ')
  // Only accept a transposition on a title word, never on a metadata word.
  const swaps=new Set()
  if(terms.length===1&&needle.length>=4&&needle.length<=64){
    for(let i=1;i<needle.length;i++)
      swaps.add(needle.slice(0,i-1)+needle[i]+needle[i-1]+needle.slice(i+1))
  }
  const compact=terms.join('')
  const buckets=[[],[],[],[],[],[],[]]
  const cached=new Map()
  if(typeof state!=='undefined'&&state.mediaInfo){
    for(const [key,entry] of Object.entries(state.mediaInfo)){
      try{
        const [source,id,title,year]=JSON.parse(key)
        if(source===lib.selected)cached.set(id,{title,year,data:entry.data})
      }catch{}
    }
  }
  for(const x of xs){
    if(kind&&x.kind!==kind)continue
    const name=x.searchTitle
    let rank=name===needle?0:x.compact===compact?1:name.startsWith(needle)?2:
      name.includes(needle)||x.compact.includes(compact)?3:-1
    if(rank!==0){
      const entry=cached.get(x.id)
      const local=entry&&entry.title===x.title&&entry.year===x.year?entry.data:null
      const aliases=catalogueTitles(x.meta)
      if(x.name!==x.title)aliases.push(catalogueKey(x.name))
      if(/[！-～]/.test(x.title))aliases.push(catalogueKey(x.title))
      if(local)aliases.push(...catalogueTitles(local))
      for(const alt of aliases){
        const flat=alt.replaceAll(' ','')
        const r=alt===needle||flat===compact?1:alt.startsWith(needle)?2:flat.includes(compact)||terms.length>1&&terms.every(term=>alt.includes(term))?3:-1
        if(r>=0&&(rank<0||r<rank))rank=r
      }
      if(rank<0&&terms.length>1&&terms.every(term=>name.includes(term)))rank=3
      if(rank<0&&x.year===needle)rank=4
      if(rank<0&&[x.group,x.meta.genre,x.meta.cast,x.meta.director,local?.genre,local?.cast,local?.director]
        .some(v=>v&&searchKey(v).includes(needle)))rank=4
      if(rank<0&&needle.length>=5&&[x.meta.plot,local?.plot].some(v=>v&&(' '+searchKey(v)+' ').includes(' '+needle+' ')))rank=5
      if(rank<0&&x.year&&terms.includes(x.year)&&terms.every(term=>term===x.year||name.includes(term)))rank=4
      if(rank<0&&swaps.size&&name.split(" ").some(word=>swaps.has(word)))rank=6
    }
    if(rank>=0)buckets[rank].push(x)
  }
  return buckets.flat()
}
if(typeof module!=='undefined')module.exports.rankedSearch=rankedSearch

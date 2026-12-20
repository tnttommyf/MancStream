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
  return items.filter(y=>y.kind==='series'&&y.show===x.show)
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

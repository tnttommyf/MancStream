import {parseBlob} from 'music-metadata'
import {unzipSync} from 'fflate'
const audioPattern=/[.](mp3|m4[ab]|aac|flac|wav|ogg|opus)$/i
window.unpackAudio=async archive=>{
 // Small ZIPs only. Large collections use the streaming folder uploader.
 const limit=48*1024*1024
 const tooLarge=()=>{throw Error('ZIP > 48 MiB · Bitte Ordner wählen / Choose folder')}
 if(archive.size>limit)tooLarge()
 let total=0
 const entries=unzipSync(new Uint8Array(await archive.arrayBuffer()),{filter:e=>{
  if(!audioPattern.test(e.name)||e.name.startsWith('__MACOSX/'))return false
  if(e.name.split('/').includes('..')||!Number.isSafeInteger(e.originalSize)||(total+=e.originalSize)>limit)tooLarge()
  return true
 }})
 return Object.entries(entries).map(([path,data])=>{
  const file=new File([data],path.split('/').pop(),{lastModified:archive.lastModified})
  file.audioPath=path
  return file
 })
}
window.audioTags=async file=>{
 try{
  const {common:c,format:f}=await parseBlob(file,{duration:false,skipCovers:file.size>2**31})
  const picture=c.picture?.find(p=>['image/jpeg','image/png'].includes(p.format)&&p.data.length<=5*1024*1024)
  const narrator=c.comment?.find(v=>/narrator|sprecher/i.test(v.descriptor||''))?.text
  return {title:c.album||c.title,album:c.album,author:c.albumartist||c.composer?.[0]||c.artist,
   narrator:narrator||c.performerInfo?.[0]||(c.artist!==c.albumartist&&c.albumartist?c.artist:undefined),
   seconds:f.duration,cover:picture?new Blob([picture.data],{type:picture.format}):null}
 }catch{return {}}
}

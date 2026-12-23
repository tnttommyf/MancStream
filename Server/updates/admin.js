'use strict'
const $=id=>document.getElementById(id)
let token=''
async function api(action,body){
 const headers={Authorization:'Bearer '+token}
 const r=await fetch('/admin/'+action,{headers,method:body?'POST':'GET',body:body instanceof Blob?body:JSON.stringify(body)})
 if(!r.ok)throw Error(r.status===403?'Schlüssel prüfen.':'Veröffentlichung fehlgeschlagen. Eingabe und Dateiformat prüfen. HTTP '+r.status)
 return r.json()
}
function run(fn){return async e=>{
 e.preventDefault()
 $('message').textContent='Bitte warten …'
 try{await fn();await show();$('message').textContent='Gespeichert.'}
 catch(e){$('message').textContent=e.message}
}}
function row(list,text,label,fn){
 const line=document.createElement('p');line.textContent=text
 if(label){
  const button=document.createElement('button');button.textContent=label
  button.onclick=run(async()=>{if(confirm(text+' – '+label+'?'))await fn()})
  line.append(button)
 }
 $(list).append(line)
}
async function show(){
 const state=await api('state')
 $('login').hidden=true;document.querySelector('main').hidden=false
 $('status').textContent=state.library?'Katalogabgleich eingerichtet.':'Für die Buchzählung MANC_LIBRARY_READ konfigurieren.'
 $('devices').replaceChildren();$('items').replaceChildren()
 for(const id of state.devices)row('devices',id,'Zugriff entziehen',()=>api('device',{id,enable:false}))
 for(const id of state.classicIDs||[])if(!state.items.some(d=>d.id===id))row('items',id+' · integriert')
 for(const d of state.items)row('items',d.name+' · '+d.id+' · v'+d.version,d.slot>=27?'Zurückziehen':'',()=>api('hide',{id:d.id}))
}
$('login').onsubmit=run(()=>{token=$('token').value;$('token').value=''})
$('logout').onclick=()=>{token='';location.reload()}
$('pair').onsubmit=run(()=>api('device',{id:$('device').value,enable:true}))
$('zip').onsubmit=run(()=>api('publish',$('archive').files[0]))
$('image').onsubmit=run(async()=>{
 const file=$('photo').files[0]
 if(file.size>4194304)throw Error('Das JPEG ist zu groß.')
 const data=await new Promise((ok,fail)=>{
  const r=new FileReader()
  r.onload=()=>ok(r.result.split(',')[1]);r.onerror=fail;r.readAsDataURL(file)
 })
 await api('image',{id:$('slug').value,name:$('title').value,kind:$('kind').value,top:+$('top').value,palette:$('palette').value.trim().split(/\s+/),data})
})

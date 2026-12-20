'use strict'
// Keep the source identity independent of edits to its label or endpoint.
const presets=[
  {id:'9BAE8631-3B8E-4B44-9722-2685A8430911',name:'Kong',address:'http://kongskulltv909.org:8080'},
  {id:'1A4B5AF1-7C22-47D0-9FF1-68C04A9B2A88',name:'Guides',address:'http://guides85792.wd.business-cloud-8.ru'}
]
function presetBar(edit=false){
  return '<section class="presets">'+(edit?presets:presets.slice(0,1)).map(p=>{
    const saved=lib.sources.find(s=>s.id===p.id)
    const active=lib.selected===p.id
    return button((active?'✓ ':'')+esc(saved?.name||p.name)+'<small>'+
      (edit?t('Edit','Bearbeiten'):saved?'Xtream Codes':t('Set up','Einrichten'))+'</small>',()=>{
        if(edit||!saved)go('preset',p.id)
        else send('open',p.id)
      },active?'on':'')
  }).join('')+'</section>'
}
function presetEditor(id){
  const saved=lib.sources.find(s=>s.id===id)
  const p=saved||presets.find(s=>s.id===id)
  const label=t('Server address','Serveradresse')
  return '<h1>'+esc(p.name)+'</h1><p>Xtream Codes</p>'+
    '<label>Name<input id="presetName" maxlength="80" value="'+esc(p.name)+'"></label>'+
    '<label>'+label+'<input id="endpoint" type="url" autocomplete="off" autocapitalize="off" value="'+esc(p.address)+'"></label>'+
    '<label>'+t('Username','Benutzername')+'<input id="login" autocomplete="off" autocapitalize="off" spellcheck="false"></label>'+
    '<label>'+t('Password','Passwort')+'<input id="password" type="password" autocomplete="off"></label>'+
    (saved?'<p>'+t('Leave both fields empty to keep your login. Enter both again if you change the server.','Beide Felder leer lassen, um die Zugangsdaten zu behalten. Bei einer neuen Serveradresse beide erneut eingeben.')+'</p>':'')+
    '<label id="plainWarning" '+(p.address.startsWith('http:')?'':'hidden')+'><input type="checkbox" id="allowPlain">'+
    t('HTTP sends my username and password without encryption. I trust this server and accept the risk.','HTTP überträgt Benutzername und Passwort unverschlüsselt. Ich vertraue diesem Server und akzeptiere das Risiko.')+'</label>'+
    '<p role="alert" id="problem"></p>'+button(t('Save and connect','Speichern und verbinden'),()=>savePreset(id,saved),'wide metal')
}
function savePreset(id,saved){
  const fail=msg=>{document.querySelector('#problem').textContent=msg}
  const name=value('presetName').trim(),user=value('login').trim(),pass=value('password')
  let url
  try{url=new URL(value('endpoint').trim())}catch{}
  if(!name||!url||!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)
    return fail(t('Check name and server address.','Name und Serveradresse prüfen.'))
  const address=url.href.replace(/\/+$/,'')
  if(!(user&&pass)&&!(saved&&address===saved.address&&!user&&!pass))
    return fail(t('Enter both username and password.','Benutzername und Passwort eingeben.'))
  const allowHTTP=url.protocol==='http:'
  if(allowHTTP&&!ios&&!presets.some(p=>new URL(p.address).hostname===url.hostname))
    return fail(t('Use HTTPS for other Android servers.','Für andere Android-Server HTTPS verwenden.'))
  if(allowHTTP&&!document.querySelector('#allowPlain').checked)
    return fail(t('Confirm HTTP or use HTTPS.','HTTP bestätigen oder HTTPS verwenden.'))
  send('preset',address,{id,name,user,pass,allowHTTP})
  go('Home',null,true)
}
document.addEventListener('input',e=>{
  if(e.target.id!=='endpoint')return
  document.querySelector('#allowPlain').checked=false
  document.querySelector('#plainWarning').hidden=!/^http:/i.test(e.target.value.trim())
})

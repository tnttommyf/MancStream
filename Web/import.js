'use strict'
let batch,checkStatus='',checkSource=''
function phaseName(code){
  const stages={
    auth:t('Signing in','Anmeldung'),
    get_live_categories:t('Live TV categories','Live-TV-Kategorien'),
    get_live_streams:t('Channels','Sender'),
    get_vod_categories:t('Movie categories','Filmkategorien'),
    get_vod_streams:t('Movies','Filme'),
    get_series_categories:t('Series categories','Serienkategorien'),
    get_series:t('Series','Serien'),
    get_series_info:t('Episodes','Folgen'),
    transfer:t('Preparing library','Katalog wird vorbereitet')
  }
  return stages[code]||t('Playlist','Playlist')
}
function explain(code){
  const errors={
    manual:t("Use ↻ once to save this playlist offline.","Mit ↻ die Playlist einmal lokal speichern."),
    auth:t('Login rejected. Check username and password.','Anmeldung abgelehnt. Benutzername und Passwort prüfen.'),
    expired:t('Subscription expired.','Abonnement abgelaufen.'),
    banned:t('Account blocked.','Konto gesperrt.'),
    disabled:t('Account disabled.','Konto deaktiviert.'),
    address:t('Check the server URL and HTTP permission.','Serveradresse und HTTP-Freigabe prüfen.'),
    connect:t('Connection failed. Check host and port.','Verbindung fehlgeschlagen. Server und Port prüfen.'),
    timeout:t('Server timed out. Try again.','Zeitüberschreitung beim Anbieter. Erneut versuchen.'),
    dns:t('Cannot resolve server name.','Servername konnte nicht aufgelöst werden.'),
    offline:t('No internet connection.','Keine Internetverbindung.'),
    ats:t('iOS blocked this connection. Check HTTP settings.','iOS blockiert die Verbindung. HTTP-Einstellungen prüfen.'),
    tls:t('Secure connection failed. Check the certificate.','Sichere Verbindung fehlgeschlagen. Zertifikat prüfen.'),
    format:t('Unexpected server response. Verify the Xtream server address.','Unerwartete Antwort. Xtream-Serveradresse prüfen.'),
    empty:t('Provider returned no playable entries.','Anbieter lieferte keine abspielbaren Einträge.'),
    redirect:t('Provider redirected to an untrusted address.','Anbieter leitet auf eine nicht freigegebene Adresse um.'),
    transfer:t('Library transfer interrupted. Retry the update.','Katalogübertragung unterbrochen. Update erneut starten.'),
    http401:t('HTTP 401 · Login required.','HTTP 401 · Anmeldung erforderlich.'),
    http403:t('HTTP 403 · Provider denied access.','HTTP 403 · Anbieter verweigert Zugriff.'),
    http404:t('HTTP 404 · Check the API address.','HTTP 404 · API-Adresse prüfen.'),
    http429:t('HTTP 429 · Too many requests. Retry later.','HTTP 429 · Zu viele Anfragen. Später versuchen.')
  }
  if(Object.hasOwn(errors,code))return errors[code]
  if(/^http\d{3}$/.test(code))return 'HTTP '+code.slice(4)
  return t('Check the connection and source format.','Verbindung und Quellformat prüfen.')
}
function importStatus(){
  if(lib.stage==="restore"&&!lib.error)return ""
  if(lib.loading)return '<p role="status">'+phaseName(lib.stage)+' … <span id="received"></span></p><progress></progress>'
  if(lib.error){
    const [stage,reason]=String(lib.reason||'').split(':')
    return '<p role="alert">'+phaseName(reason?stage:lib.stage)+' · '+explain(reason||stage)+'</p>'
  }
  if(lib.warning){
    const [stage,reason]=lib.warning.split(':')
    return '<p>'+t('Partial import','Teilimport')+' · '+phaseName(stage)+' · '+explain(reason)+'</p>'
  }
  return ''
}
let changedShows=[]
function refreshNextShow(){
  if(lib.error||lib.warning||lib.loading||requestedSeries||page==='detail')return
  const next=changedShows.shift()
  if(next&&next.source===lib.selected&&itemMap.has(next.id)){
    requestedSeries=lib.selected+'|'+next.id
    send('episodes',next.id)
  }
}
window.startBatch=data=>{
  const same=lib.selected===data.selected
  if(!same||data.error){changedShows=[];requestedSeries=''}
  if(!same){checkStatus='';checkSource=''}
  batch=null
  if(data.loading||data.error){
    if(!same)window.library({...data,items:[]})
    else{
      lib={...data,items}
      if(page!=='preset')draw()
    }
    return
  }
  batch={...data,items:[]}
  if(data.stage&&data.stage!=="restore"){
    lib={...data,loading:true,stage:'transfer',items}
    if(page!=='preset')draw()
  }
}
window.appendBatch=rows=>{
  if(!batch)return
  batch.items.push(...rows)
  const el=document.querySelector('#received')
  if(el)el.textContent=String(batch.items.length)
}
window.endBatch=()=>{
  if(!batch)return
  const data=batch
  batch=null
  if(data.parent&&lib.selected===data.selected&&itemMap.has(data.parent)){
    const incoming=indexItems(data.items)
    const stamp=Date.now(),known=items.some(x=>x.meta.parentID===data.parent)
    for(const x of incoming)if(known&&!itemMap.has(x.id))patch(x,{added:stamp})
    if(known&&incoming.some(x=>!itemMap.has(x.id))){
      book.episodeBatches||={}
      book.episodeBatches[data.parent]=stamp
      deferSave()
    }
    items=items.filter(x=>{
      if(x.meta.parentID!==data.parent)return true
      itemMap.delete(x.id)
      return false
    })
    for(const x of incoming){
      if(itemMap.has(x.id))continue
      x.index=items.length
      items.push(x)
      itemMap.set(x.id,x)
    }
    loadedSeries.add(data.parent)
    requestedSeries=''
    lib={...data,items}
    draw()
    refreshNextShow()
    return
  }
  const refresh=data.stage&&!['restore','get_series_info'].includes(data.stage)&&!data.warning
  if(refresh){
    retried.clear();missed.clear();unavailable.clear()
    const cached=new Set(items.map(x=>x.meta.parentID).filter(Boolean))
    const revision=m=>m?.modified||m?.last_modified
    changedShows=data.items.filter(x=>cached.has(x.id)&&revision(x.meta)&&
      revision(x.meta)!==revision(itemMap.get(x.id)?.meta)).map(x=>({source:data.selected,id:x.id}))
  }
  window.library(data)
  if(refresh)refreshNextShow()
  const a=data.account
  if(a&&a.active_cons!=null)window.account(data.selected,a.exp_date,a.max_connections,a.active_cons)
}
window.batchFailure=()=>{
  batch=null
  lib.loading=false;lib.error=true;lib.reason='transfer';draw()
}
function checkButton(){
  const provider=lib.sources.find(s=>s.id===lib.selected)?.kind==='provider'
  const result=checkSource===lib.selected?checkStatus:''
  return button(t('Check connection','Verbindung prüfen'),()=>{
    if(!provider){send('update',lib.selected);return}
    if(result==='checking')return
    checkSource=lib.selected;checkStatus='checking';draw();send('check',lib.selected)
  },'wide')+(result?'<p role="status">'+(result==='checking'?t('Checking…','Prüfe…'):result==='ok'?t('Connected · login successful','Verbunden · Anmeldung erfolgreich'):explain(result))+'</p>':'')
}
window.connectionResult=(id,status)=>{
  if(id!==lib.selected||id!==checkSource)return
  checkStatus=status
  if(page==='settings'&&param===0)draw()
}

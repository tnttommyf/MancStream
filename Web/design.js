'use strict'
const banners=[
  "01 Manchester Original.jpg",
  "02 Cinema Edition.jpg",
  "03 Manchester Cinema.jpg",
  "04 Christmas.jpg",
  "05 Christmas Classic.jpg",
  "06 Halloween.jpg",
  "07 Easter.jpg",
  "08 Spring.jpg",
  "09 Summer.jpg",
  "10 Autumn.jpg",
  "11 Winter.jpg",
  "12 Love Edition.jpg",
  '13 Diamond Love.jpg','14 Boxing Edition.jpg','15 Galaxy Edition.jpg',
  '16 Dark Horror.jpg','17 Hollywood Premiere.jpg','18 Metallic Luxury.jpg',
  '19 Clean Blue.jpg', '20 Clean Emerald Gold.jpg', '21 Clean Ruby Copper.jpg', '22 Clean Purple Silver.jpg'
]
const additions2026=[
  "01_Magic_Book.webp",
  "02_Hogwarts.webp",
  "03_Purple_Moon.webp",
  "04_Enchanted_Forest.webp",
  "05_Butterfly_Garden.webp",
  "06_Unicorn_World.webp",
  "07_Ocean_World.webp",
  "08_Frozen_World.webp",
  "09_Nightmare.webp",
  "10_Midnight_Ocean.webp",
  "11_Dark_Forest.webp",
  "12_Haunted_Street.webp",
  "13_Manchester_Nights.webp",
  "14_Boxing_Legends.webp",
  "15_Fireworks.webp",
  "16_New_Years_Eve.webp",
  "17_Christmas_Magic.webp",
  "18_Golden_Sunflower.webp",
  "19_White_Elegance.webp"
]
banners.push(...additions2026)
function designName(file){
  return file.slice(3).replace(/\.[^.]+$/,'').replaceAll('_',' ').replace('New Years Eve','New Year’s Eve')
}
const pendingSlots=new Set([18])
// Keep the original one-based slots so saved banner and palette IDs stay stable.
const retiredSlots=new Set([2,4,5,7,8,9,10,11,12])
const matches=[0,5,6,2,10,8,11,3,6,10,4,5,5,8,7,9,2,1,6,3,8,7]
matches.push(2,2,7,3,5,5,6,1,10,1,12,10,2,2,2,2,8,2,1)
function pendingCard(file){
  return '<button class="pending" disabled><strong>'+file.slice(0,2)+'</strong><span>'+designName(file)+'</span><small>'+t('Artwork pending','Grafik folgt')+'</small></button>'
}
const iconPaths={
 home:'M2 12 12 3l10 9M5 10v11h5v-6h4v6h5V10',
 watch:'M6 3h12v18l-6-4-6 4z',
 suggest:'M12 2l3 7 7 .5-5.5 5 1.5 7-6-4-6 4 1.5-7-5.5-5L9 9z',
 menu:'M10 2h4l.6 3 2.4 1 2.6-1.6 2 3.5-2.2 2v3.8l2.2 2-2 3.5-2.6-1.5-2.4 1L14 22h-4l-.6-3.3-2.4-1-2.6 1.5-2-3.5 2.2-2V10L2.4 8l2-3.5L7 6l2.4-1zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 movies:'M2 10h20v11H2zM2 10 1 6l20-4 1 4zM5 5l4 3M12 4l4 3M10 13l5 2.5-5 2.5z',
 series:'M2 4h20v16H2zM6 4v16M18 4v16M2 8h4m-4 4h4m-4 4h4M18 8h4m-4 4h4m-4 4h4M10 9l5 3-5 3z',
 live:'M2 6h20v13H2zM7 2l5 4 5-4M7 22l2-3m8 3-2-3',
 bell:'M5 16v-6a7 7 0 0 1 14 0v6l2 2H3zM10 21h4M12 2v1',
 search:'M16 16l6 6M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
 bars:'M3 5h18M3 12h18M3 19h18'
}
function icon(key){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+iconPaths[key]+'"/></svg>'
}
function bannerImage(i,cls=''){
  if(cls==='featured'&&updates240.banner())return updates240.banner()
  const file=pendingSlots.has(i+1)?banners[0]:banners[i]||banners[0]
  const path='Banners/'+encodeURIComponent(file)
  const pad=/^(0[1-5]|0[7-9]|1[0-2]) |^0[34]_/.test(file)
  return '<div class="artFrame '+(pad?'padded':'')+'" '+(pad?'style="--art:url('+path+')"':'')+'><img class="banner '+cls+'" alt="'+designName(file)+'" src="'+path+'" decoding="async" '+(cls?'':'loading="lazy"')+'></div>'
}
const profiles={'Midnight Black':'#090b12','Ocean Blue':'#092844','Cinema Red':'#3e1019','Purple Night':'#24123e','Luxury Gold':'#372a12','Frosted Glass':'#375069',Graphite:'#292e35','Snow White':'#f3f6fa'}
const accents={'Original Turquoise':'#2edfd4','Metallic Blue':'#63a6ff','Hot Pink':'#ff57ba','Ruby Red':'#fa495a','Royal Purple':'#b586ff','Emerald Green':'#37dd99',Gold:'#ffd476',Silver:'#dce3ed','Sunset Orange':'#ff8b38','Ice Blue':'#a0e9ff','Rose Gold':'#ffbcac','Neon Lime':'#c3ff40'}
// Background, primary and secondary metals. Slots stay stable across upgrades.
const metals=[
 '0a1a31 f5a1be bbcce6','161c38 ff7abe 63abff','112842 76daff ffba9f','321019 ff6161 4fd29c','0a2b21 ffce71 e95054',
 '190d13 ff8739 dc3929','252044 ffbbdc adedff','0b3028 9ee9ad fbbada','063751 59d7fb ffd55c','31170d ffad60 ef6545',
 '152b46 c1eeff a2b7ff','3d1024 ff8ba5 ffd4ce','270e26 f5adcf dbe6ff','220d11 ff4b51 fff0cd','140e39 be95ff 5de5ff',
 '080407 ff3838 a80012','231426 f7c56e eb6085','1c2028 cddbec e6b875','071526 67baff cfdcee','061d14 4ae5a1 f8cd68',
 '21070b f6515d d89365','190c2d c098ff dfe4f1'
]
metals.push(
 '281012 f2c574 8c2544','0c1a34 e7bf67 8f2748','241043 b87aff dec9ff',
 '062619 40dc98 ffc76b','123820 ff8abc f6da66','431e47 ff9fd5 91dfff',
 '072445 41e7e0 9763ef','163c5b c5f0ff ffffff','090f21 f6a14e c9d1e4',
 '041a36 d8e8ff 849ebd','080e15 a6bdcf c4ccd6','101c35 f9bb69 e08e42',
 '081329 f4c45c b58127','101012 f5c86c d3d9e3','101c40 ffd183 f66997',
 '090c1d f9ce78 c03048','082919 ff656b eec658','102039 ffd548 cdd9ea',
 'fbf9f4 b59a64 bdc4cd'
)
const upcoming=['Clean Rose Gold','Clean Ice Blue','Clean Black Gold','Clean Neon','Clean Orange Titanium','Clean Diamond Silver','Manchester at Night','Hollywood Cinema','Retro Cinema','Horror Night','New Year’s Eve','Summer Cinema','Easter Edition','Winter Wonderland']
const fullCovers=[
 ['Royal Blue','#051835','#d4eaff','#118afa'],
 ['Golden Luxury','#11100f','#ffda91','#c38737'],
 ['Lisa’s Sunflower','#041c4c','#ffda56','#197af2'],
 ['Midnight Moon','#030e25','#cff0ff','#428fdd'],
 ['Liquid Glass Luxury','#020914','#d9f3ff','#338dde'],
 ['Christmas Luxury','#071234','#ffdb82','#c59643'],
 ['Traditional Christmas','#27060a','#ffe19a','#bc8433'],
 ['New Year Luxury','#040b1e','#ffda84','#d59032'],
 ['New Year Party','#340508','#ffdf77','#ff8e31'],
 ['Crystal Snowman','#1d0d34','#e2eaff','#78edba'],
 ['Christmas Glow','#021f18','#ffda86','#d2463a']
]
function currentCover(){
 if(Number.isInteger(state.fullCover)&&fullCovers[state.fullCover])return state.fullCover
 return ['banner','theme','custom','profile','match'].some(k=>state[k]!=null)?-1:0
}
function fullPanel(){
 return '<h2>Full Cover Designs</h2><div class="fullOptions">'+fullCovers.map(([name],i)=>
  button('<img loading="lazy" decoding="async" alt="" src="'+updates240.preview(i)+'"><span>'+esc(name)+(i?'':' · Standard')+'</span>',()=>{delete state.extraBanner;set('fullCover',i)},currentCover()===i?'on':'')
 ).join('')+'</div><h2>'+t('Previous designs','Bisherige Designs')+'</h2>'
}
let sentAccent
function applyTheme(){
  let [base,accent,glow]=(metals[state.banner]||metals[0]).split(' ').map(v=>'#'+v)
  if(state.match===false||state.match==null&&state.theme!=null&&state.theme!==matches[state.banner||0]){
    base=profiles[state.profile]||bases[state.theme]||bases[0]
    accent=/^#[0-9a-f]{6}$/i.test(state.custom)?state.custom:colours[state.theme]||colours[0]
    glow=accent
  }
  // The native player's accent is always the previous banner accent.
  const nativeAccent=accent, cover=currentCover()
  const b=document.body
  if(cover>=0){
    if(cover<16||state.match!==false)[,base,accent,glow]=fullCovers[cover]
    b.dataset.full=cover
    b.style.setProperty('--artwork','url(full-'+cover+'.jpg)')
  }else delete b.dataset.full
  b.classList.toggle('light',base===profiles['Snow White']||base==='#fbf9f4')
  b.classList.toggle('listing',!!state.listing)
  b.classList.toggle('square',!!state.square)
  for(const [key,value] of Object.entries({base,accent,glow,poster:['86px','112px','146px'][state.size??1]}))b.style.setProperty('--'+key,value)
  updates240.theme(b,cover)
  if(sentAccent!==nativeAccent){sentAccent=nativeAccent;send('accent',nativeAccent.slice(1))}
}
function manual(values){delete state.extraBanner;delete state.fullCover;Object.assign(state,values,{match:false});save();draw()}
function appearance(){
  return '<h2>'+t('Accent','Akzent')+'</h2><div class="choices">'+Object.entries(accents).map(([name,c])=>button('<i style="background:'+c+'"></i>'+(name==='Original Turquoise'?t(name,'Original Türkis'):name),()=>manual({custom:c}),state.custom===c?'on':'')).join('')+'</div>'+
    '<label>'+t('Custom colour','Eigene Farbe')+'<input id="custom" type="color" value="'+document.body.style.getPropertyValue('--accent')+'"></label>'+
    '<h2>'+t('Surface','Oberfläche')+'</h2><div class="choices">'+Object.keys(profiles).map(profile=>button(profile,()=>manual({profile}),profile===state.profile?'on':'')).join('')+'</div>'+
    '<h2>Cover</h2>'+[t('Small','Klein'),t('Medium','Mittel'),t('Large','Groß')].map((s,i)=>button(s,()=>set('size',i),(state.size??1)===i?'on':'')).join('')+
    button(state.listing?t('List','Liste'):t('Tiles','Kacheln'),()=>set('listing',!state.listing))+
    button(state.square?t('Square','Eckig'):t('Rounded','Abgerundet'),()=>set('square',!state.square))+
    button(t('Restore defaults','Standarddesign wiederherstellen'),()=>{for(const k of ['extraBanner','fullCover','match','profile','banner','custom','theme','size','listing','square'])delete state[k];save();draw()},'wide')
}
document.addEventListener('input',e=>{if(e.target.id==='custom'){delete state.fullCover;state.match=false;state.custom=e.target.value;applyTheme();save()}})
document.addEventListener('change',e=>{if(e.target.id==='custom')draw()})

function designPanel(){
  const selected=banners[state.banner]&&!pendingSlots.has(state.banner+1)?state.banner:0
  function card(i){
    const file=banners[i]
    if(pendingSlots.has(i+1))return pendingCard(file)
    const label=(selected===i?'✓ ':'')+designName(file)
    return button(bannerImage(i)+'<span>'+label+'</span>',()=>{
      if(state.match!==false){state.match=true;state.theme=matches[i]}
      delete state.extraBanner;delete state.fullCover;set('banner',i)
    },selected===i?'on':'')
  }
  const slots=banners.map((_,i)=>i)
  const clean=slots.filter(i=>banners[i].slice(3).startsWith('Clean '))
  const regular=slots.filter(i=>i<22&&!retiredSlots.has(i+1)&&!clean.includes(i))
  return fullPanel()+updates240.banners()+bannerImage(selected,'featured')+'<h2>'+t('Metallic colours','Metallic-Farben')+'</h2>'+
    '<div class="grid swatches">'+colours.map((c,i)=>button('<span style="--swatch:'+c+'">'+((state.theme||0)===i?'✓':i+1)+'</span>',()=>manual({theme:i,custom:null}),(state.theme||0)===i?'on':'')).join('')+'</div>'+
    button(t('Match colours to design','Farben an Design anpassen')+' · '+(state.match===false?t('Off','Aus'):t('On','An')),()=>{
      if(currentCover()<16)delete state.fullCover;state.match=state.match===false
      if(state.match)state.theme=matches[selected]
      save();draw()
    },'wide')+appearance()+'<h2>Designs</h2><div class="grid banners"><div class="clean">'+clean.map(card).join('')+'</div>'+
    '<div class="original">'+regular.map(card).join('')+'</div><div class="newArt">'+slots.slice(22).map(card).join('')+'</div></div>'
}
function topBar(){
  const count=state.notes.filter(n=>!n.read).length
  const label=t('Notifications','Mitteilungen')
  return '<header>'+(stack.length?button('‹ '+t('Back','Zurück'),backPage):button(icon('bars')+'<span class="sr">'+tabs()[3]+'</span>',()=>go('menu')))+
    button(currentCover()>=0?'<span class="fullLogo">Manc<span>Stream</span></span>':'<img class="brand" alt="MancStream" src="logo.jpg">',()=>go('Home',null,true),'brandButton')+
    button('',()=>send('cancelSleep')).replace('<button ','<button hidden id="clock" ')+
    '<div class="line">'+button(icon('bell')+'<span class="sr">'+label+'</span>'+(count?'<sup>'+count+'</sup>':''),()=>go('notes'))+
    button(icon('menu')+'<span class="sr">'+tabs()[3]+'</span>',()=>go('menu',null,true))+'</div></header>'
}

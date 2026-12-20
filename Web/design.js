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
const pendingSlots=new Set([18])
const matches=[0,5,6,2,10,8,11,3,6,10,4,5,5,8,7,9,2,1,6,3,8,7]
function pendingCard(file){
  return '<button class="pending" disabled><strong>'+file.slice(0,2)+'</strong><span>'+file.slice(3,-4)+'</span><small>'+t('Artwork pending','Grafik folgt')+'</small></button>'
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
  const file=pendingSlots.has(i+1)?banners[0]:banners[i]||banners[0]
  return '<img class="banner '+cls+'" alt="'+file.slice(3,-4)+'" src="Banners/'+encodeURIComponent(file)+'">'
}
function designPanel(){
  const selected=banners[state.banner]&&!pendingSlots.has(state.banner+1)?state.banner:0
  function card(i){
    const file=banners[i]
    if(pendingSlots.has(i+1))return pendingCard(file)
    const label=(selected===i?'✓ ':'')+file.slice(3,-4)
    return button(bannerImage(i)+'<span>'+label+'</span>',()=>{
      if(state.match!==false)state.theme=matches[i]
      set('banner',i)
    },selected===i?'on':'')
  }
  const slots=banners.map((_,i)=>i)
  const clean=slots.filter(i=>banners[i].slice(3).startsWith('Clean '))
  const regular=slots.filter(i=>!clean.includes(i))
  return bannerImage(selected,'featured')+'<h2>'+t('Metallic colours','Metallic-Farben')+'</h2>'+
    '<div class="grid swatches">'+colours.map((c,i)=>button('<span style="--swatch:'+c+'">'+((state.theme||0)===i?'✓':i+1)+'</span>',()=>set('theme',i),(state.theme||0)===i?'on':'')).join('')+'</div>'+
    button(t('Match colours to design','Farben an Design anpassen')+' · '+(state.match===false?t('Off','Aus'):t('On','An')),()=>{
      state.match=state.match===false
      if(state.match)state.theme=matches[selected]
      save();draw()
    },'wide')+'<h2>Design</h2><div class="grid banners clean">'+clean.map(card).join('')+'</div>'+
    '<h2>Banner</h2><div class="grid banners original">'+regular.map(card).join('')+'</div>'
}
function topBar(){
  const count=state.notes.filter(n=>!n.read).length
  const label=t('Notifications','Mitteilungen')
  return '<header>'+(stack.length?button('‹ '+t('Back','Zurück'),backPage):button(icon('bars')+'<span class="sr">'+tabs()[3]+'</span>',()=>go('menu')))+
    '<div class="line">'+button(icon('bell')+'<span class="sr">'+label+'</span>'+(count?'<sup>'+count+'</sup>':''),()=>go('notes'))+
    button(icon('menu')+'<span class="sr">'+tabs()[3]+'</span>',()=>go('menu',null,true))+'</div></header>'
}

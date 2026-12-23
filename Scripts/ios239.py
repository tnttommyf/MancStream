"""Apply the iPhone-only presentation changes to the staged Web resources."""
from pathlib import Path
import sys

def render(name, data):
    text=data.decode()
    if name=='design.js':
        text=text.replace("return '<header>'+(stack.length?", """return '<header>'+(page==='Home'?'<span aria-hidden="true"></span>':stack.length?""")
        text=text.replace("    button(icon('menu')", "    (page==='Home'?'':button(icon('menu')").replace("null,true))+'</div></header>'","null,true)))+'</div></header>'")
    if name=='style.css':
        text+="""
main[data-page="Home"]>header {display:grid;grid-template-columns:1fr auto 1fr;position:relative}
main[data-page="Home"]>header>.line{justify-self:end}
main[data-page="Home"]>header>#clock{position:absolute;left:0;font-size:11px;padding:4px}
body[data-full] main[data-page="Home"]{padding-top:max(env(safe-area-inset-top),clamp(74px,18svh,185px))}
body[data-full]::before{background-size:100% 100%,100% 100%;background-position:center top}
main .liveDetailLogo{display:block;width:min(34vw,125px);height:78px;margin:6px auto;object-fit:contain}
"""
    if name=='app.js':
        start=text.index("  if(end&&x.kind==='series'")
        text=text[:start]+text[text.index("  if(end)draw()",start):]
        text=text.replace("'Player','Live TV'", "t('Playback','Wiedergabe'),'Live TV'")
        text=text.replace("t('Autoplay next episode','Nächste Folge automatisch starten')","t('Auto Next – Play next episode automatically','Auto Next – Nächste Folge automatisch abspielen')")
        text=text.replace("image(x,'detail')","(x.kind==='live'?image(x,'liveDetailLogo').replace('<img src=\"logo.jpg\"','<img class=\"liveDetailLogo\" src=\"logo.jpg\"'):image(x,'detail'))")
        text=text.replace("next:!!following(x),","next:!!following(x),autoPlay:state.autoplay!==false,uiAccent:getComputedStyle(document.body).getPropertyValue('--accent').trim(),")
        text+="""
window.liveFavourite=(id,flag)=>{
 const x=itemMap.get(id)
 if(!x||x.kind!=='live')return
 patch(x,{fav:flag});save();draw()
}
window.liveGuide=id=>{
 const x=itemMap.get(id)
 if(!x||x.kind!=='live')return []
 return programmes(x).filter(p=>p.end>Date.now()).slice(0,100)
}
"""
    return text.encode()

if __name__=='__main__':
    dest=Path(sys.argv[1])
    for name in ['design.js','app.js','style.css']:
        file=dest/name
        file.write_bytes(render(name,file.read_bytes()))

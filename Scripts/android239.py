"""Stage the same 2.3.9 visuals and bridge events for both WebView variants."""
from pathlib import Path
import shutil, sys
from ios239 import render
out=Path(sys.argv[1])
shutil.copytree('Web',out,dirs_exist_ok=True)
metal=Path('iOSMetallic')
for i in range(11,16):
    shutil.copy(metal/f'full-{i}.jpg',out)
shutil.copy(metal/'style.css',out/'metallic.css')
for name in ['design.js','app.js','style.css']:
    data=(out/name).read_bytes()
    if name!='app.js':
        data+=(metal/name).read_bytes()
    (out/name).write_bytes(render(name,data))

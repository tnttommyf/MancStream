"""Check the exact mobile bundle before publishing either Actions artifact."""
import hashlib
import plistlib
from pathlib import Path
import sys
import zipfile


def verify(file):
    ios = file.suffix == '.ipa'
    root = 'Payload/MancStream.app/' if ios else ''
    assets = root + ('Web/' if ios else 'assets/')
    with zipfile.ZipFile(file) as package:
        corrupt = package.testzip()
        if corrupt:
            raise ValueError(f'Bad CRC in {corrupt}')
        for name in (['Info.plist', 'MancStream'] if ios else ['AndroidManifest.xml', 'classes.dex']):
            if package.getinfo(root+name).file_size == 0:
                raise ValueError(f'Empty {name}')
        if ios:
            info = plistlib.loads(package.read(root+'Info.plist'))
            assert info['CFBundleIdentifier'] == 'com.mancstream.iptv'
            assert info['CFBundleDisplayName'] == 'MancStream'
            assert info['CFBundleIcons']['CFBundlePrimaryIcon']['CFBundleIconName'] == 'AppIcon'
            assert package.getinfo(root+'Assets.car').file_size > 0
            assert package.getinfo(root+'AppIcon60x60@2x.png').file_size > 0
            ats = info['NSAppTransportSecurity']
            for host in ['kongskulltv909.org','guides85792.wd.business-cloud-8.ru']:
                if not ats['NSExceptionDomains'][host]['NSExceptionAllowsInsecureHTTPLoads']:
                    raise ValueError('Missing ATS exception')
        else:
            # AAPT2 shortens res/ paths in optimised release packages.
            table=package.read("resources.arsc")
            for key in ["ic_launcher","ic_foreground"]:
                assert any(key.encode(enc) in table for enc in ("utf-8","utf-16le")),key
            sizes=set()
            for name in package.namelist():
                if name.startswith("res/") and name.endswith(".png"):
                    with package.open(name) as image:
                        sizes.add(image.read(24)[16:24])
            for px in (108,162,216,324,432):
                assert px.to_bytes(4,"big")*2 in sizes,px
        for path in Path('Web').rglob('*'):
            if not path.is_file(): continue
            expected=path.read_bytes()
            if ios and path.name in ('design.js','style.css'):
                expected+=(Path('iOSMetallic')/path.name).read_bytes()
            if ios and path.name in ('design.js','app.js','style.css'):
                import runpy
                expected=runpy.run_path('Scripts/ios239.py')['render'](path.name,expected)
            if package.read(assets+path.relative_to('Web').as_posix()) != expected:
                raise ValueError(f'Packaged content differs from {path}')
        if ios:
            for n in range(11,16):
                name=f'full-{n}.jpg'
                assert package.read(assets+name)==(Path('iOSMetallic')/name).read_bytes()
            assert package.read(assets+'metallic.css')==Path('iOSMetallic/style.css').read_bytes()
    print(file.name, hashlib.sha256(file.read_bytes()).hexdigest())


if __name__ == '__main__':
    verify(Path(sys.argv[1]))

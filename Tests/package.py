"""Check the exact mobile bundle before publishing either Actions artifact."""
import hashlib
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
        for path in Path('Web').rglob('*'):
            if path.is_file() and package.read(assets+path.relative_to('Web').as_posix()) != path.read_bytes():
                raise ValueError(f'Packaged content differs from {path}')
    print(file.name, hashlib.sha256(file.read_bytes()).hexdigest())


if __name__ == '__main__':
    verify(Path(sys.argv[1]))

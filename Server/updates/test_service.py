"""Integration tests against a disposable server, including rollback and revocation."""
import hashlib, http.client, io, json, os, secrets, zipfile
from pathlib import Path
admin=os.environ['MANC_ADMIN_TOKEN']
token=secrets.token_hex(32)
device=hashlib.sha256(token.encode()).hexdigest()[:20]
def call(path,auth=token,data=None,code=200):
    c=http.client.HTTPConnection('127.0.0.1',int(os.getenv('PORT','18080')),timeout=10)
    if isinstance(data,dict):data=json.dumps(data)
    c.request('POST' if data is not None else 'GET',path,data,{'Authorization':'Bearer '+auth})
    r=c.getresponse()
    assert r.status==code,(path,r.status,code)
    result=r.read()
    c.close()
    return result if path.startswith('/v1/asset/') else json.loads(result)
def publish(bad=None):
    raw=Path('Web/full-21.jpg').read_bytes()
    item={'kind':'design','id':'proof','name':'Proof','file':'proof.jpg','palette':['#112244']*4}
    docs=[item]
    b=io.BytesIO()
    with zipfile.ZipFile(b,'w') as z:
        z.writestr('proof.jpg',raw)
        if bad:
            docs.append({**item,'id':'other','file':bad})
            z.writestr(bad,b'not an image')
        z.writestr('manifest.json',json.dumps(docs))
    call('/admin/publish',admin,b.getvalue(),400 if bad else 200)
assert call('/health')['ok']
call('/admin/state',token,code=403)
call('/v1/catalog',code=403)
call('/admin/device',admin,{'id':device,'enable':True})
first=call('/v1/catalog')
assert len(first['items'])==11
for row in first['items']:
    data=call('/v1/asset/'+row['image'])
    assert hashlib.sha256(data).hexdigest()==row['image']
publish('../bad.jpg')
publish('bad.jpg')
assert call('/v1/catalog')==first
publish()
latest=call('/v1/catalog')
assert len(latest['items'])==12
item=latest['items'][-1]
assert item['slot']==27 and item['version']==1
for key in ('preview','image'):
    assert hashlib.sha256(call('/v1/asset/'+item[key])).hexdigest()==item[key]
call('/admin/device',admin,{'id':device,'enable':False})
call('/v1/catalog',code=403)
call('/v1/asset/'+item['image'],code=403)
print('Health, 11 originals, device grant/revoke, ZIP traversal and rollback, new slot and SHA256 passed')

from server import book_notices
for kind in ('audio','books'):
    original={'id':'book-1','kind':kind,'data':{'page':1}}
    changed={**original,'revision':'second'}
    assert book_notices([original])==book_notices([{**original,'data':{'page':9}}])
    assert book_notices([changed,changed])==[{'kind':kind,'id':'book-1:second'}]
    assert book_notices([{**changed,'shared':False}])==[]
print('Both shelves: revision notifications, progress independence, deduplication and sharing passed')

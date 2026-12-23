"""Private content plane. No native packages, user playlists, or IPTV endpoints."""
import hashlib, hmac, http.client, io, json, os, re, sqlite3, threading, time, zipfile
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from PIL import Image, ImageOps

# These original designs had only permanent numeric app slots.
CLASSIC = ('royal-blue','golden-luxury','lisas-sunflower','midnight-moon',
           'liquid-glass-luxury','christmas-luxury','traditional-christmas',
           'new-year-luxury','new-year-party','crystal-snowman','christmas-glow',
           'electric-pink','turquoise-purple','emerald-chrome','copper-luxury','black-platinum')
ROOT = Path(__file__).resolve().parent
SEED = ROOT/'seed' if (ROOT/'seed').is_dir() else ROOT.parents[1]/'Web'
STORE = Path(os.getenv('CONTENT_DIR','/data'))
TOKEN = os.getenv('MANC_ADMIN_TOKEN','')
LIBRARY = os.getenv('MANC_LIBRARY_READ','').strip().split('#')[-1]
Image.MAX_IMAGE_PIXELS = 12000000
digest = lambda data: hashlib.sha256(data).hexdigest()
publisher = threading.Lock()
reader = threading.Lock()
snapshot = None

@contextmanager
def database():
    db=sqlite3.connect(STORE/'content.sqlite',timeout=10)
    try:
        with db:
            yield db
    finally:
        db.close()

def init():
    if not re.fullmatch('[A-Za-z0-9_-]{32,128}',TOKEN):
        raise SystemExit('Set MANC_ADMIN_TOKEN (32-128 random letters, digits, _ or -)')
    STORE.mkdir(exist_ok=True,parents=True)
    with database() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS assets(hash TEXT PRIMARY KEY, jpeg BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY,slot INTEGER UNIQUE,doc TEXT,visible INTEGER);
        CREATE TABLE IF NOT EXISTS state(revision INTEGER);
        INSERT INTO state SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM state);
        """)
        for d in json.loads((SEED/'collection.js').read_text().split('=',1)[1]):
            data=(SEED/f"full-{d['slot']}.jpg").read_bytes()
            if digest(data)!=d['image']:raise RuntimeError('Invalid seed')
            db.execute('INSERT OR IGNORE INTO assets VALUES(?,?)',(d['image'],data))
            db.execute('INSERT OR IGNORE INTO entries VALUES(?,?,?,1)',(d['id'],d['slot'],json.dumps(d)))

        # Publish one real preview revision, preserving the original full JPEG.
        current=json.loads(db.execute("SELECT doc FROM entries WHERE id='mystic-wolves'").fetchone()[0])
        if current['version']==1 and current['slot']==18 and current['preview']==current['image']:
            raw=db.execute('SELECT jpeg FROM assets WHERE hash=?',(current['image'],)).fetchone()[0]
            thumb=io.BytesIO()
            with Image.open(io.BytesIO(raw)) as image:
                image.thumbnail((240,420))
                image.save(thumb,'JPEG',quality=86,optimize=True)
            data=thumb.getvalue()
            current.update(version=2,preview=digest(data))
            db.execute('INSERT OR IGNORE INTO assets VALUES(?,?)',(current['preview'],data))
            db.execute('UPDATE entries SET doc=? WHERE id=?',(json.dumps(current),current['id']))
            db.execute('UPDATE state SET revision=revision+1')

def worker(path,body=None,cookie=''):
    c=http.client.HTTPSConnection('mancstream.tnttommy-f.workers.dev',timeout=6)
    try:
        c.request('POST' if body else 'GET','/api/'+path,body,
                  {'X-MancStream':'1','Content-Type':'application/json','Cookie':cookie})
        r=c.getresponse()
        if r.status!=200:raise ValueError('library unavailable')
        return r.getheader('Set-Cookie','').split(';')[0],json.loads(r.read(8388608))
    finally:c.close()

def book_notices(entries):
    rows={}
    for b in entries:
        if b['kind'] not in ('books','audio') or not b.get('shared',True):continue
        uid=b['id']
        revision=b.get('revision')
        rows[uid]={'kind':b['kind'],'id':uid+':'+revision if revision else uid}
    return list(rows.values())

def books():
    global snapshot
    if not LIBRARY:return []
    with reader:
        if snapshot and time.monotonic()-snapshot[0]<60:return snapshot[1]
        cookie,_=worker('device',json.dumps({'address':LIBRARY}))
        if not cookie:raise ValueError()
        _,catalog=worker('library',cookie=cookie)
        # 2.4.1 compares notification IDs. Keep the actual R2 book ID stable.
        rows=book_notices(catalog['books'])
        snapshot=(time.monotonic(),rows)
        return rows

def unpack(data):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if not 2<=len(z.infolist())<=21:raise ValueError()
        names=set()
        for f in z.infolist():
            if (not re.fullmatch(r'(manifest\.json|[A-Za-z0-9_-]{1,60}\.jpg)',f.filename)
                or f.filename in names or f.flag_bits&1 or f.compress_type not in (0,8)
                or (f.external_attr>>16)&0o170000 not in (0,0o100000)
                or f.file_size>4194304 or f.file_size>max(1,f.compress_size)*100):raise ValueError()
            names.add(f.filename)
        if sum(f.file_size for f in z.infolist())>25165824 or z.getinfo('manifest.json').file_size>32768:raise ValueError()
        docs=json.loads(z.read('manifest.json'))
        if not isinstance(docs,list) or len(docs)!=len(names)-1:raise ValueError()
        names.remove('manifest.json')
        for d in docs:
            names.remove(d['file'])
            yield d,z.read(d['file'])

def publish(db,doc,raw):
    uid,name,kind=doc['id'],doc['name'],doc['kind']
    colors=doc['palette']
    top=doc.get('top',34)
    if (not re.fullmatch('[a-z0-9-]{1,60}',uid) or not re.fullmatch(r"[^<>\x00-\x1f]{1,80}",name)
        or kind not in ('design','banner') or type(top)!=int or not 20<=top<=50
        or not isinstance(colors,list) or len(colors)!=4 or not all(re.fullmatch('#[0-9a-fA-F]{6}',v) for v in colors)):raise ValueError()
    with Image.open(io.BytesIO(raw),formats=['JPEG']) as im:
        if im.width*im.height>12000000 or im.width<100 or im.height<80:raise ValueError()
        picture=ImageOps.exif_transpose(im).convert('RGB')
        if kind=='design' and not .45<=picture.width/picture.height<=.72:raise ValueError()
        if kind=='banner' and picture.width<=picture.height:raise ValueError()
        image,thumb=io.BytesIO(),io.BytesIO()
        picture.save(image,'JPEG',quality=94,optimize=True)
        picture.thumbnail((240,420))
        picture.save(thumb,'JPEG',quality=86,optimize=True)
    if image.tell()>4194304:raise ValueError()
    for b in (image.getvalue(),thumb.getvalue()):
        db.execute('INSERT OR IGNORE INTO assets VALUES(?,?)',(digest(b),b))
    old=db.execute('SELECT doc FROM entries WHERE id=?',(uid,)).fetchone()
    if old:
        prev=json.loads(old[0])
        if prev['kind']!=kind:raise ValueError()
        slot,version=prev['slot'],prev['version']+1
    elif uid in CLASSIC:
        if kind!='design':raise ValueError()
        slot,version=CLASSIC.index(uid),2
    else:
        slot=db.execute('SELECT max(slot)+1 FROM entries').fetchone()[0]
        if slot>=316:raise ValueError()
        version=1
    row=dict(id=uid,slot=slot,version=version,name=name,kind=kind,palette=colors,top=top,
             image=digest(image.getvalue()),preview=digest(thumb.getvalue()))
    db.execute('INSERT OR REPLACE INTO entries VALUES(?,?,?,1)',(uid,slot,json.dumps(row)))
    db.execute('UPDATE state SET revision=revision+1')

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def reply(self,status,obj,ctype='application/json'):
        data=obj if isinstance(obj,bytes) else json.dumps(obj).encode()
        self.send_response(status)
        self.send_header('Content-Type',ctype)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        if self.command!='HEAD':self.wfile.write(data)

    def route(self):
        path=self.path
        post=self.command=='POST'
        if path=='/health':
            with database() as db:
                row=json.loads(db.execute("SELECT doc FROM entries WHERE id='mystic-wolves'").fetchone()[0])
                ready=row['version']>=2 and db.execute('SELECT 1 FROM assets WHERE hash=?',(row['preview'],)).fetchone() is not None
            return self.reply(200,{'ok':True,'schema':1,'designRevision241':ready,'libraryReadVerified':snapshot is not None})
        if not post and path in ('/','/admin','/admin.js'):
            js=path.endswith('.js')
            return self.reply(200,(ROOT/('admin.js' if js else 'admin.html')).read_bytes(),'text/javascript' if js else 'text/html; charset=utf-8')
        auth=self.headers.get('Authorization','')
        admin=hmac.compare_digest(auth.encode(),('Bearer '+TOKEN).encode())
        if path.startswith('/admin/'):
            if not admin:return self.reply(403,{})
            if path=='/admin/state' and not post:
                with database() as db:
                    return self.reply(200,dict(devices=[r[0] for r in db.execute('SELECT id FROM devices')],
                         items=[json.loads(r[0]) for r in db.execute('SELECT doc FROM entries WHERE visible=1 ORDER BY slot')],classicIDs=CLASSIC,library=bool(LIBRARY)))
            if not post:return self.reply(405,{})
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<=25165824 or self.headers.get('Transfer-Encoding'):return self.reply(413,{})
            if not publisher.acquire(False):return self.reply(409,{})
            try:
                raw=self.rfile.read(length)
                if len(raw)!=length:raise ValueError()
                with database() as db:
                    if path=='/admin/publish':
                        for doc,data in unpack(raw):publish(db,doc,data)
                    elif path=='/admin/image':
                        import base64
                        doc=json.loads(raw)
                        publish(db,doc,base64.b64decode(doc.pop('data'),validate=True))
                    elif path=='/admin/device':
                        doc=json.loads(raw)
                        if not re.fullmatch('[0-9a-f]{20}',doc['id']) or type(doc['enable'])!=bool:raise ValueError()
                        db.execute('INSERT OR IGNORE INTO devices VALUES(?)' if doc['enable'] else 'DELETE FROM devices WHERE id=?',(doc['id'],))
                    elif path=='/admin/hide':
                        db.execute('UPDATE entries SET visible=0 WHERE id=? AND slot>=27',(json.loads(raw)['id'],))
                        db.execute('UPDATE state SET revision=revision+1')
                    else:return self.reply(404,{})
            finally:publisher.release()
            return self.reply(200,{'ok':True})
        if post or not re.fullmatch('Bearer [a-f0-9]{64}',auth):return self.reply(403,{})
        device=digest(auth[7:].encode())[:20]
        with database() as db:
            if not db.execute('SELECT 1 FROM devices WHERE id=?',(device,)).fetchone():return self.reply(403,{})
            if path=='/v1/catalog':
                revision=db.execute('SELECT revision FROM state').fetchone()[0]
                items=[json.loads(r[0]) for r in db.execute('SELECT doc FROM entries WHERE visible=1 ORDER BY slot')]
                try:listing=books()
                except Exception:return self.reply(503,{'error':'library'})
                return self.reply(200,dict(schema=1,revision=revision,books=listing,
                    items=[x for x in items if x['slot']>=16],
                    classic=[x for x in items if x['slot']<16]))
            if re.fullmatch('/v1/asset/[a-f0-9]{64}',path):
                key=path.split('/')[-1]
                row=db.execute("""SELECT jpeg FROM assets WHERE hash=? AND EXISTS(
                     SELECT 1 FROM entries WHERE visible=1 AND (json_extract(doc,'$.image')=? OR json_extract(doc,'$.preview')=?))""",(key,key,key)).fetchone()
                if row:return self.reply(200,row[0],'image/jpeg')
        return self.reply(404,{})

    def do_GET(self):
        try:self.route()
        except (BrokenPipeError,ConnectionResetError):pass
        except sqlite3.Error:self.reply(503,{'error':'storage'})
        except Exception:self.reply(400,{'error':'invalid data'})
    do_POST=do_HEAD=do_GET

def warm_library():
    # One read per deployment. Never return private metadata or log credentials.
    try:books()
    except Exception:pass  # A normal device request retries after a cold start.

if __name__=='__main__':
    os.umask(0o077)
    init()
    if LIBRARY:threading.Thread(target=warm_library,daemon=True).start()
    ThreadingHTTPServer(('0.0.0.0',int(os.getenv('PORT','8080'))),Handler).serve_forever()

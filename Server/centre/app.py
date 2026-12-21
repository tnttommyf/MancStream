"""Private, single-host deployment. Run behind HTTPS, one threaded worker."""
from pathlib import Path
import os, sqlite3, json, hashlib, secrets, time, threading, functools, re
from flask import Flask, request, g, session, abort, jsonify, send_file, redirect
from werkzeug.security import generate_password_hash, check_password_hash
from catalog import describe, read_page, supported
from services import install
import click

app=Flask(__name__)
app.config.update(SECRET_KEY=os.environ['CENTRE_SECRET'],SESSION_COOKIE_SECURE=True,
    PERMANENT_SESSION_LIFETIME=90*86400,SESSION_COOKIE_HTTPONLY=True,SESSION_COOKIE_SAMESITE='Lax',MAX_CONTENT_LENGTH=5*1024**2)
root=Path(os.environ['CENTRE_STORAGE']).resolve()
if root.is_relative_to(Path(__file__).resolve().parent): raise RuntimeError('Choose private storage outside the checkout')
root.mkdir(mode=0o700,parents=True,exist_ok=True)
lock=threading.Lock()
def db():
    if 'db' not in g:
        g.db=sqlite3.connect(root/'private.sqlite',timeout=15)
        g.db.row_factory=sqlite3.Row
    return g.db
@app.teardown_appcontext
def close(_):
    if 'db' in g:g.db.close()
with app.app_context():
    db().executescript("""
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,hash TEXT,owner INTEGER);
    CREATE TABLE IF NOT EXISTS books(id TEXT PRIMARY KEY,kind TEXT,details TEXT,added INTEGER);
    CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,book TEXT,name TEXT,seconds REAL,hash TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS readers(user TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS grants(book TEXT,user TEXT,PRIMARY KEY(book,user));
    CREATE TABLE IF NOT EXISTS progress(book TEXT,user TEXT,data TEXT,stamp INTEGER,PRIMARY KEY(book,user));
    CREATE TABLE IF NOT EXISTS uploads(id TEXT PRIMARY KEY,user TEXT,name TEXT,size INTEGER,folder TEXT,book TEXT);
    CREATE TABLE IF NOT EXISTS oauth(user TEXT,service TEXT,token BLOB,PRIMARY KEY(user,service));
    CREATE TABLE IF NOT EXISTS failures(ip TEXT,stamp INTEGER);
    """)
@app.cli.command('account')
@click.argument('name')
@click.option('--owner',is_flag=True)
@click.password_option()
def account(name,password,owner):
    if len(password)<14 or not re.fullmatch('[a-zA-Z0-9_.-]{1,60}',name):raise click.UsageError('Check name and password (14+ characters)')
    with db():db().execute('INSERT INTO users VALUES (?,?,?)',(name,generate_password_hash(password),int(owner)))

@app.before_request
def protect():
    if request.path=='/metadata':return
    if request.method!='GET' and request.method!='HEAD' and request.headers.get('X-MancStream')!='1':abort(403)
    g.user=db().execute('SELECT name,owner FROM users WHERE name=?',(session.get('name'),)).fetchone()
    if not g.user and session.get('device') and session.get('version')==library_version():
        if request.path.startswith(('/api/library','/api/progress/','/api/file/','/api/cover/','/api/upload','/api/edit/','/api/delete/','/api/logout')):
            g.user=dict(name=session['device'],owner=False,guest=True)
    if request.path=='/api/device':return
    if not g.user and request.path.startswith('/api/') and request.path!='/api/login':abort(401)
def library_version():
    address=os.getenv('LIBRARY_ADDRESS','')
    return hashlib.sha256(address.encode()).hexdigest() if len(address)>=43 else ''
@app.post('/api/device')
def device():
    key=os.getenv('LIBRARY_ADDRESS','')
    supplied=request.get_json().get('address','')
    if not library_version() or not isinstance(supplied,str) or not secrets.compare_digest(key.encode(),supplied.encode()):abort(403)
    if not g.user:
        session.permanent=True
        session.setdefault('device','@'+secrets.token_hex(20))
        session['version']=library_version()
    return jsonify(True)
@app.after_request
def headers(r):
    r.headers.update({'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store',
        'Referrer-Policy':'strict-origin','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors 'self'; img-src 'self' data: https:; object-src 'none'; base-uri 'none'"})
    return r
@app.get('/<area>')
def shell(area):
    if area not in ['audio','books','youtube','spotify']:abort(404)
    return app.send_static_file('index.html')
@app.post('/api/login')
def login():
    data=request.get_json()
    ip=request.remote_addr
    with db():
        db().execute('DELETE FROM failures WHERE stamp<?',(time.time()-600,))
        if db().execute('SELECT count(*) FROM failures WHERE ip=?',(ip,)).fetchone()[0]>=10:abort(429)
        db().execute('INSERT INTO failures VALUES (?,?)',(ip,time.time()))
    u=db().execute('SELECT * FROM users WHERE name=?',(data['name'],)).fetchone()
    if not u or not check_password_hash(u['hash'],data['password']):abort(401)
    with db(): db().execute('DELETE FROM failures WHERE ip=?',(ip,))
    session.clear();session.permanent=True;session['name']=u['name']
    return jsonify(True)
@app.post('/api/logout')
def logout():
    session.clear()
    return jsonify(True)
def owner():
    if not g.user['owner']:abort(403)
@app.post('/api/reader')
def reader():
    owner()
    d=request.get_json()
    if type(d.get('enabled')) is not bool:abort(400)
    with db():
        if not db().execute('SELECT 1 FROM users WHERE owner=0 AND name=?',(d['name'],)).fetchone():abort(404)
        if d['enabled']:db().execute('INSERT OR IGNORE INTO readers VALUES (?)',(d['name'],))
        else:db().execute('DELETE FROM readers WHERE user=?',(d['name'],))
    return jsonify(True)
def full():
    return bool(g.user['name'].startswith('@') or g.user['owner'] or db().execute('SELECT 1 FROM readers WHERE user=?',(g.user['name'],)).fetchone())
def access(book):
    b=db().execute('SELECT * FROM books WHERE id=?',(book,)).fetchone()
    if not b or not(full() or db().execute('SELECT 1 FROM grants WHERE book=? AND user=?',(book,g.user['name'])).fetchone()):abort(404)
    return b
def parts(book):
    files=db().execute('SELECT id,name,seconds FROM files WHERE book=?',(book,))
    return sorted(map(dict,files),key=lambda f:re.sub(r'\d+',lambda n:n[0].zfill(16),f['name'].lower()))
@app.get('/api/library')
def library():
    name=g.user['name'];admin=g.user['owner']
    rows=db().execute('SELECT b.*,p.data,p.stamp FROM books b LEFT JOIN progress p ON b.id=p.book AND p.user=? WHERE ? OR b.id IN (SELECT book FROM grants WHERE user=?) ORDER BY added DESC',(name,full(),name))
    books=[]
    for b in rows:
        rec=dict(b);rec['details']=json.loads(b['details']);rec['data']=json.loads(b['data'] or '{}')
        rec['files']=parts(b['id'])
        if admin:rec['grants']=[r[0] for r in db().execute('SELECT user FROM grants WHERE book=?',(b['id'],))]
        books.append(rec)
    return jsonify(guest=name.startswith('@'),readers=[r[0] for r in db().execute("SELECT user FROM readers")] if admin else [],books=books,name=name,owner=admin,users=[r[0] for r in db().execute('SELECT name FROM users WHERE owner=0')] if admin else [])
@app.post('/api/upload')
def start():
    owner();d=request.get_json();name=Path(d['name']).name
    size=int(d['size']);folder=str(d.get('folder',''))[:1024];book=d.get('book','')
    if not supported(name) or not 0<size<=64*1024**3:abort(415)
    if book and (access(book)['kind']!='audio' or supported(name)!='audio'):abort(400)
    uid=hashlib.sha256(json.dumps([g.user['name'],name,size,folder,d.get('modified'),book]).encode()).hexdigest()
    with lock,db():
        db().execute('INSERT OR IGNORE INTO uploads VALUES (?,?,?,?,?,?)',(uid,g.user['name'],name,size,folder,book))
        path=root/(uid+'.part');path.touch(exist_ok=True)
        return jsonify(id=uid,offset=path.stat().st_size)
@app.post('/api/upload/<uid>')
def append(uid):
    owner()
    block=request.get_data()
    with lock:
        u=db().execute('SELECT * FROM uploads WHERE id=? AND user=?',(uid,g.user['name'])).fetchone()
        if not u:abort(404)
        path=root/(uid+'.part');offset=path.stat().st_size
        if int(request.args['offset'])!=offset or offset+len(block)>u['size']:abort(409)
        with path.open('ab') as f:f.write(block)
        if path.stat().st_size<u['size']:return jsonify(offset=offset+len(block))
        with path.open('rb') as f:digest=hashlib.file_digest(f,'sha256').hexdigest()
        dup=db().execute('SELECT book FROM files WHERE hash=?',(digest,)).fetchone()
        if dup:
            with db():db().execute('DELETE FROM uploads WHERE id=?',(uid,))
            path.unlink();return jsonify(book=dup[0],duplicate=True)
        kind=supported(u['name'])
        try:meta,cover,seconds=describe(path,u['name'],u['folder'])
        except Exception:abort(422)
        bid=u['book']
        if not bid and kind=='audio' and (u['folder'] or meta.get('album')):
            row=db().execute("SELECT id FROM books WHERE kind='audio' AND json_extract(details,'$.groupKey')=?",(meta['groupKey'],)).fetchone()
            if row:bid=row[0]
        if bid:access(bid)
        fileid=secrets.token_hex(16)
        with db():
            if not bid:
                bid=secrets.token_hex(16)
                db().execute('INSERT INTO books VALUES (?,?,?,?)',(bid,kind,json.dumps(meta),time.time_ns()))
            if cover and not (root/(bid+'.cover')).exists():(root/(bid+'.cover')).write_bytes(cover)
            db().execute('INSERT INTO files VALUES (?,?,?,?,?)',(fileid,bid,u['name'],seconds,digest))
            db().execute('DELETE FROM uploads WHERE id=?',(uid,))
            path.rename(root/fileid)
        return jsonify(book=bid)
@app.post('/api/edit/<bid>')
def edit(bid):
    owner();b=access(bid);d=request.get_json()
    meta=json.loads(b['details'])
    for k in ['title','author','narrator','description','series','genre','language']:
        if k in d:meta[k]=str(d[k])[:8000]
    with db():
        db().execute('UPDATE books SET details=? WHERE id=?',(json.dumps(meta),bid))
        if 'grants' in d:
            db().execute('DELETE FROM grants WHERE book=?',(bid,))
            for user in set(d['grants']):
                db().execute('INSERT INTO grants SELECT ?,name FROM users WHERE name=? AND owner=0',(bid,user))
    return jsonify(True)
@app.post('/api/delete/<bid>')
def remove(bid):
    owner();access(bid)
    with lock,db():
        ids=[f['id'] for f in parts(bid)]
        for table in ('grants','progress','files'):db().execute('DELETE FROM '+table+' WHERE book=?',(bid,))
        db().execute('DELETE FROM books WHERE id=?',(bid,))
    for key in ids+[bid+'.cover']:(root/key).unlink(missing_ok=True)
    return jsonify(True)
@app.route('/api/cover/<bid>',methods=['GET','POST'])
def cover(bid):
    access(bid);path=root/(bid+'.cover')
    if request.method=='POST':
        owner();data=request.get_data()
        if not data.startswith((b'\xff\xd8\xff',b'\x89PNG')):abort(415)
        path.write_bytes(data)
        with db():db().execute("UPDATE books SET details=json_set(details,'$.cover',1) WHERE id=?",(bid,))
        return jsonify(True)
    if not path.exists():abort(404)
    with path.open('rb') as f:png=f.read(4)==b'\x89PNG'
    return send_file(path,mimetype='image/png' if png else 'image/jpeg')
@app.post('/api/progress/<bid>')
def progress(bid):
    access(bid);d=request.get_json()
    if not isinstance(d,dict) or len(request.data)>65536:abort(400)
    with db():db().execute('INSERT OR REPLACE INTO progress VALUES (?,?,?,?)',(bid,g.user['name'],json.dumps(d),time.time_ns()))
    return jsonify(True)
@app.get('/api/file/<fid>')
def media(fid):
    f=db().execute('SELECT * FROM files WHERE id=?',(fid,)).fetchone()
    if not f:abort(404)
    b=access(f['book'])
    ext=Path(f['name']).suffix.lower()
    if 'page' in request.args:
        if b['kind']!='books':abort(400)
        return read_page(root/fid,ext,int(request.args['page']))
    download='download' in request.args or (b['kind']=='books' and ext!='.pdf')
    return send_file(root/fid,download_name=f['name'],as_attachment=download,conditional=True,
        mimetype={'.m4b':'audio/mp4','.opus':'audio/ogg'}.get(ext))
install(app,db)

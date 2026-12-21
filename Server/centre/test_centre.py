import os,tempfile,secrets,unittest,io,wave
tmp=tempfile.TemporaryDirectory()
os.environ.update(CENTRE_STORAGE=tmp.name,CENTRE_SECRET=secrets.token_urlsafe(40))
from app import app,db,generate_password_hash
H={'X-MancStream':'1'}
def post(c,path,body):
    return c.post('/api/'+path,headers=H,json=body)
def account(name,admin=False):
    c=app.test_client()
    pw=secrets.token_urlsafe(22)
    with app.app_context(),db():
        db().execute('INSERT INTO users VALUES (?,?,?)',(name,generate_password_hash(pw),int(admin)))
    assert post(c,'login',dict(name=name,password=pw)).status_code==200
    return c
def upload(c,name,data):
    info=dict(name=name,size=len(data))
    path='/api/upload/'+post(c,'upload',info).json['id']+'?offset='
    assert c.post(path+'0',headers=H,data=data[:3]).json['offset']==3
    assert post(c,'upload',info).json['offset']==3
    return c.post(path+'3',headers=H,data=data[3:]).json
class Sharing(unittest.TestCase):
 def test_library(self):
    a=account('owner',True);b=account('reader');other=account('other')
    rows=lambda c:c.get('/api/library').json['books']
    bid=upload(a,'a.txt',b'abcdef')['book']
    self.assertTrue(upload(a,'b.txt',b'abcdef')['duplicate'])
    path='/api/file/'+rows(a)[0]['files'][0]['id']
    self.assertEqual(app.test_client().get(path).status_code,401)
    self.assertEqual(b.get(path).status_code,404)
    grant=dict(name='reader',enabled=True)
    self.assertEqual(post(b,'reader',grant).status_code,403)
    self.assertEqual(a.post('/api/reader',json=grant).status_code,403)
    self.assertTrue(post(a,'reader',grant).json)
    buf=io.BytesIO()
    with wave.open(buf,'wb') as w:
        w.setparams((1,2,8000,0,'NONE','NONE'))
        w.writeframes(bytes(16000))
    upload(a,'chapter.wav',buf.getvalue())
    self.assertEqual({x['kind'] for x in rows(b)},{'audio','books'})
    self.assertEqual(rows(other),[])
    with b.get(path,headers={'Range':'bytes=1-3'}) as r:self.assertEqual(r.data,b'bcd')
    self.assertEqual(post(b,'delete/'+bid,{}).status_code,403)
    self.assertTrue(post(b,'progress/'+bid,dict(page=3)).json)
    self.assertEqual(rows(b)[1]['data'],dict(page=3))
    self.assertFalse(rows(a)[1]['data'])
    post(a,'reader',dict(name='reader',enabled=False))
    self.assertEqual(b.get(path).status_code,404)
    self.assertFalse(rows(b))
    key=os.environ['LIBRARY_ADDRESS']=secrets.token_urlsafe(32)
    guest=app.test_client()
    self.assertEqual(post(guest,'device',dict(address='wrong')).status_code,403)
    self.assertTrue(post(guest,'device',dict(address=key)).json)
    self.assertEqual(len(rows(guest)),2)
    self.assertEqual(post(guest,'upload',{}).status_code,403)
    self.assertEqual(post(guest,'delete/'+bid,{}).status_code,403)
    self.assertTrue(post(guest,'progress/'+bid,dict(page=4)).json)
    self.assertTrue(post(guest,'device',dict(address=key)).json)
    self.assertEqual(rows(guest)[1]['data'],dict(page=4))
    self.assertFalse(rows(a)[1]['data'])
    os.environ.pop('LIBRARY_ADDRESS')
    self.assertEqual(guest.get(path).status_code,401)
if __name__=='__main__':unittest.main()

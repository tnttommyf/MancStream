import os,time,json,secrets,re,functools
from urllib.parse import urlencode
from flask import abort,request,session,jsonify,redirect,g
from cryptography.fernet import Fernet
import requests
from langdetect import detect,DetectorFactory
DetectorFactory.seed=0
providers={
 'youtube':('https://accounts.google.com/o/oauth2/v2/auth','https://oauth2.googleapis.com/token','https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/youtube/v3/'),
}
def install(app,db):
    def config(s):
        if s not in providers:abort(404)
        key=os.getenv(s.upper()+'_ID')
        secret=os.getenv(s.upper()+'_SECRET')
        base=os.getenv('CENTRE_ORIGIN','')
        if not (key and secret and base.startswith('https://') and os.getenv('TOKEN_KEY')):abort(503)
        return key,secret,base+'/oauth/'+s+'/callback'
    def token(s,body):
        key,secret,url=config(s)
        body['client_id']=key;body['client_secret']=secret
        r=requests.post(providers[s][1],data=body,timeout=12)
        if not r.ok:abort(401)
        data=r.json()
        data['expires']=int(time.time())+data['expires_in']-60
        if not data.get('refresh_token'):data['refresh_token']=body.get('refresh_token')
        encrypted=Fernet(os.environ['TOKEN_KEY']).encrypt(json.dumps(data).encode())
        with db():db().execute('INSERT OR REPLACE INTO oauth VALUES(?,?,?)',(g.user['name'],s,encrypted))
        return data
    @app.post('/api/connect/<s>')
    def connect(s):
        key,secret,url=config(s)
        nonce=secrets.token_urlsafe(32);session['challenge']=[s,nonce]
        params=dict(response_type='code',client_id=key,redirect_uri=url,scope=providers[s][2],state=nonce)
        if s=='youtube':params.update(access_type='offline',prompt='consent')
        return jsonify(url=providers[s][0]+'?'+urlencode(params))
    @app.get('/oauth/<s>/callback')
    def callback(s):
        if not g.user or session.pop('challenge',None)!=[s,request.args.get('state')]:abort(403)
        token(s,dict(code=request.args['code'],grant_type='authorization_code',redirect_uri=config(s)[2]))
        return redirect('/'+s)
    @app.post('/api/disconnect/<s>')
    def disconnect(s):
        with db():db().execute('DELETE FROM oauth WHERE user=? AND service=?',(g.user['name'],s))
        return jsonify(True)
    @app.post('/api/service/<s>')
    def service(s):
        config(s)
        row=db().execute('SELECT token FROM oauth WHERE user=? AND service=?',(g.user['name'],s)).fetchone()
        if not row:abort(401)
        auth=json.loads(Fernet(os.environ['TOKEN_KEY']).decrypt(row[0]))
        if auth['expires']<=time.time():auth=token(s,dict(grant_type='refresh_token',refresh_token=auth['refresh_token']))
        headers={'Authorization':'Bearer '+auth['access_token']}
        data=request.get_json();op=data['op'];q=data.get('q','')[:160]
        def call(path,params=None,method='GET',body=None):
            r=requests.request(method,providers[s][3]+path,params=params,json=body,headers=headers,timeout=15)
            if not r.ok:abort(r.status_code if r.status_code in (401,403,404,429) else 502)
            return r.json() if r.content else {}
        if s=='youtube':
            params=dict(part='snippet',maxResults=20)
            if op in ('subscriptions','playlists'):items=call(op,dict(params,mine='true'))
            elif op=='likes':items=call('videos',dict(params,myRating='like'))
            elif op in ('video','channel','playlist'):items=call('search',dict(params,type=op,q=q))
            else:abort(400)
            results=[]
            for x in items['items']:
                v=x['snippet'];ident=v.get('resourceId',x['id'])
                if isinstance(ident,str):ident={'playlistId' if op=='playlists' else 'videoId':ident}
                results.append(dict(title=v['title'],description=v.get('description',''),image=v.get('thumbnails',{}).get('default',{}).get('url'),id=ident))
            return jsonify(results)
        abort(400)
    @app.post('/metadata')
    def metadata():
        if request.headers.get('Origin') not in ('null','file://'):abort(403)
        if not app.config.get('ALLOW_METADATA',os.getenv('ALLOW_METADATA')=='1'):abort(403)
        if len(request.data)>20000:abort(413)
        data=request.get_json(force=True)
        res=jsonify(lookup(data))
        res.headers['Access-Control-Allow-Origin']=request.headers['Origin']
        res.headers['Vary']='Origin'
        return res

def german(text):
    if not text:return False
    try:return detect(text)=='de'
    except Exception:return False

def lookup(d):
    plot=d.get('plot','')
    out={'plot':plot if german(plot) else ''}
    typ='tv' if d.get('kind')=='series' else 'movie'
    title=d['title'].strip();year=str(d.get('year',''));mid=str(d.get('tmdb',''))
    key=os.getenv('TMDB_TOKEN')
    def get(path,**params):
        r=requests.get('https://api.themoviedb.org/3/'+path,params=dict(params,language='de-DE'),headers={'Authorization':'Bearer '+key},timeout=8)
        r.raise_for_status()
        return r.json()
    def exact(x):
        titles=[x.get(k,'').casefold() for k in ('title','original_title','name','original_name')]
        date=x.get('release_date') or x.get('first_air_date') or ''
        return title.casefold() in titles and (not year or date[:4]==year)
    if key and (mid.isdigit() or re.fullmatch('[0-9]{4}',year)):
        if not mid.isdigit():
            hits=[x for x in get('search/'+typ,query=title)['results'] if exact(x)]
            mid=str(hits[0]['id']) if len(hits)==1 else ''
        if mid.isdigit():
            x=get(typ+'/'+mid,append_to_response='credits')
            if exact(x):
                out.update(year=(x.get('release_date') or x.get('first_air_date',''))[:4],genre=', '.join(v['name'] for v in x.get('genres',[])))
                if 'episode' in d:
                    x=get('tv/%s/season/%d/episode/%d'%(mid,int(d['season']),int(d['episode'])),append_to_response='credits')
                credit=x.get('credits',{})
                out.update(runtime=str(x['runtime'])+' min' if x.get('runtime') else '',cast=', '.join(v['name'] for v in credit.get('cast',[])[:6]),director=', '.join(v['name'] for v in credit.get('crew',[]) if v.get('job')=='Director'))
                if x.get('poster_path'):out['cover']='https://image.tmdb.org/t/p/w500'+x['poster_path']
                if not out['plot'] and german(x.get('overview')):out['plot']=x['overview']
    translator=os.getenv('TRANSLATE_URL','')
    if not out['plot'] and plot and translator.startswith('https://'):
        text=requests.post(translator,json=dict(q=plot,source='auto',target='de',api_key=os.getenv('TRANSLATE_KEY','')),timeout=10).json().get('translatedText','')
        if german(text):out['plot']=text
    return out

"""CI-only loopback provider. Never log query strings."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import json
from urllib.parse import urlsplit, parse_qs

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_GET(self):
        target=urlsplit(self.path)
        q=parse_qs(target.query)
        action=q.get('action',[''])[0]
        if target.path!='/test/player_api.php':
            self.send_error(404)
            return
        if q.get('username')!=['a+b &'] or q.get('password')!=['p?/+#']:
            self.reply({'user_info':{'auth':0}})
            return
        if not action:
            self.reply({'user_info':{'auth':'1','status':'Active','max_connections':'3','active_cons':1,'exp_date':'2100000000'}})
        elif action in ['get_live_categories','get_vod_categories','get_series_categories']:
            self.reply([{'category_id':'12','category_name':action}])
        elif action=='get_live_streams' and q.get('category_id')!=['12']:
            self.reply([])
        elif action=='get_live_streams':
            self.reply([{'category_id':12,'stream_id':51,'stream_icon':'/logos/news.png','name':'News { " }','epg_channel_id':'news'}])
        elif action=='get_vod_streams':
            self.send_response(200)
            self.send_header('Content-Type','application/json')
            self.end_headers()
            self.wfile.write(b'[')
            for i in range(12000):
                row={'category_id':'12','stream_id':i+1,'name':'Movie','container_extension':'.mkv','unused':'x'*4300}
                self.wfile.write(((',' if i else '')+json.dumps(row)).encode())
            self.wfile.write(b']')
        elif action=='get_vod_info' and q.get('vod_id')==['1']:
            self.reply({'movie_data':{'stream_id':1,'container_extension':'.mp4'},'info':{'movie_image':'/poster.jpg','tmdb_id':42}})
        elif action=='get_series':
            self.reply([{'category_id':12,'series_id':51,'name':'Example','cover':'https://example.invalid/a.jpg'}])
        elif action=='get_series_info' and q.get('series_id')==['51']:
            self.reply({'episodes':{'2':[{'episode_num':3,'episode_id':91,'title':'Pilot','container_extension':'mp4'}]}})
        else:
            self.send_error(404)

    def reply(self,value):
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(json.dumps(value).encode())

if __name__=='__main__':
    ThreadingHTTPServer(('127.0.0.1',8080),Handler).serve_forever()

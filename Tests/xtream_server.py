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
        if target.path.startswith('/test/series/'):
            from pathlib import Path
            part=target.path.split('/')[-1]
            kind={'701.mp4':'mp4','702.mkv':'mkv','703.ts':'ts'}.get(part)
            if not kind:
                self.send_error(404)
                return
            data=(Path(__file__).parent/'Media'/('h264.'+kind)).read_bytes()
            self.send_response(206 if self.headers.get("Range")=="bytes=0-31" else 200)
            self.send_header('Content-Type','video/'+{'mp4':'mp4','mkv':'x-matroska','ts':'mp2t'}[kind])
            if self.headers.get("Range")=="bytes=0-31":
                self.send_header('Content-Range',f'bytes 0-31/{len(data)}')
                data=data[:32]
            self.send_header('Content-Length',str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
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
        elif action=='get_short_epg' and q.get('stream_id')==['51']:
            self.reply({'epg_listings':[
                {'title':'TmV4dA==','start_timestamp':'1900000060','stop_timestamp':1900000120},
                {'title':'wrong','start_timestamp':1900000060,'stop_timestamp':1900000060},
                {'title':'Tm93','start_timestamp':1900000000,'stop_timestamp':1900000060}
            ]})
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
        # Synthetic failure/control scenarios; no provider credentials or real episodes.
        elif action=='get_series_info' and q.get('series_id')==['54']:
            self.reply({'episodes':{'1':[{'id':504,'episode_id':701,'episode_num':3,'container_extension':'mp4'}],
                                    '3':[{'id':702,'episode_num':2,'container_extension':'mp4','info':{'container_extension':'mkv'}}]}})
        elif action=='get_series_info' and q.get('series_id')==['55']:
            self.reply({'episodes':{'1':[{'id':701,'episode_num':1,'container_extension':'mp4'}]}})
        elif action=='get_series_info' and q.get('series_id') in (['52'],['53']):
            rows={'1':[{'id':501,'stream_id':701,'episode_num':3,'container_extension':'mp4'}],
                  '2':[{'id':702,'episode_num':1,'container_extension':'video/x-matroska'}]}
            if q['series_id']==['53']:
                rows={'4':[{'id':703,'episode_num':8,'info':{'extension':'ts'}}]}
            self.reply({'episodes':rows})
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

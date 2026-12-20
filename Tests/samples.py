"""Local synthetic files only. AVFoundation checks byte ranges before playback."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import mimetypes,re
from pathlib import Path
files={p.name:p for p in Path("Tests/Media").iterdir()}
mimetypes.add_type("application/vnd.apple.mpegurl",".m3u8")
mimetypes.add_type("video/mp2t",".ts")
class Media(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_HEAD(self):self.do_GET()
    def do_GET(self):
        if self.path=='/redirect':
            self.send_response(302)
            self.send_header('Location','/h264.mp4')
            self.end_headers()
            return
        path=files.get(self.path[1:])
        if not path:return self.send_error(404)
        data=path.read_bytes()
        m=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers.get("Range",""))
        a,b=0,len(data)-1
        if m:
            a=int(m[1])
            b=min(b,int(m[2] or b))
            if a>b:return self.send_error(416)
        self.send_response(206 if m else 200)
        if m:self.send_header("Content-Range",f"bytes {a}-{b}/{len(data)}")
        self.send_header("Content-Type",mimetypes.guess_type(path.name)[0] or "application/octet-stream")
        self.send_header("Accept-Ranges","bytes")
        self.send_header("Content-Length",str(b-a+1))
        self.end_headers()
        if self.command=="GET":self.wfile.write(data[a:b+1])
ThreadingHTTPServer(('127.0.0.1',8080),Media).serve_forever()

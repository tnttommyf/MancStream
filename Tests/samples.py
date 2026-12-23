"""Local synthetic files only. AVFoundation checks byte ranges before playback."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import mimetypes,re,time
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
        data=path.read_bytes() if path.name!="rolling.ts" else None
        if path.name=="rolling.m3u8":
            # Serve a moving 16-second live window. Keep absolute TS offsets.
            start=vars(self.server).setdefault("stream_start",time.monotonic())
            sequence=int((time.monotonic()-start)/2.002)
            lines=data.decode().splitlines()
            sequence=min(sequence,(len(lines)-5)//3-8)
            lines[3]=f"#EXT-X-MEDIA-SEQUENCE:{sequence}"
            data=("\n".join(lines[:4]+lines[4+3*sequence:4+3*(sequence+8)])+"\n").encode()
        m=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers.get("Range",""))
        size=path.stat().st_size if data is None else len(data)
        a,b=0,size-1
        if m:
            a=int(m[1])
            b=min(b,int(m[2] or b))
            if a>b:return self.send_error(416)
        self.send_response(206 if m else 200)
        if path.name=="rolling.m3u8":self.send_header("Cache-Control","no-store")
        if m:self.send_header("Content-Range",f"bytes {a}-{b}/{size}")
        self.send_header("Content-Type",mimetypes.guess_type(path.name)[0] or "application/octet-stream")
        self.send_header("Accept-Ranges","bytes")
        self.send_header("Content-Length",str(b-a+1))
        self.end_headers()
        if self.command=="GET":
            if data is None:
                with path.open("rb") as f:
                    f.seek(a);self.wfile.write(f.read(b-a+1))
            else:self.wfile.write(data[a:b+1])
ThreadingHTTPServer(('127.0.0.1',8080),Media).serve_forever()

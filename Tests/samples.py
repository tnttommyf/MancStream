from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import os
os.chdir("Tests/Media")
class Media(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        if self.path=='/redirect':
            self.send_response(302)
            self.send_header('Location','/h264.mp4')
            self.end_headers()
            return
        return super().do_GET()
ThreadingHTTPServer(('127.0.0.1',8080),Media).serve_forever()

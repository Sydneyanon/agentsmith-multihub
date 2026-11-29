import http.server, ssl
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.end_headers(); self.wfile.write(b"fake-internet-ok\n")
    def log_message(self,*a): pass
srv=http.server.HTTPServer(('0.0.0.0',443),H)
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain('/t/tests/out/srv.crt','/t/tests/out/srv.key')
srv.socket=ctx.wrap_socket(srv.socket,server_side=True); srv.serve_forever()

# TEST ONLY: the fake "internet" of the network-lock checks V24-V26, run on the HOST (outside the VM, so only the VM's own lock can
# block it): HTTPS on 127.0.0.1:PORT with a throw-away test certificate for api.anthropic.com and example.com. The VM reaches it as
# 10.0.2.2:443 (qemu user networking maps 10.0.2.2 to the host's loopback) through /etc/hosts entries made by the test.
#   python3 -I fake-internet.py CERT KEY [PORT=443]
import http.server, ssl, sys

class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.end_headers(); self.wfile.write(b"fake-internet-ok\n")
    def log_message(self, *a):
        pass

srv = http.server.HTTPServer(("127.0.0.1", int(sys.argv[3]) if len(sys.argv) > 3 else 443), H)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(sys.argv[1], sys.argv[2])
srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
srv.serve_forever()

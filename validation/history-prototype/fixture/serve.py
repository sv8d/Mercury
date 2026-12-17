"""Tiny fixture server for the MERCURY history prototype test.

Serves validation/history-prototype/fixture/ on 127.0.0.1:8791 and sets a
first-party cookie on every response, so the test can prove the history gate
never disturbs site data.

Usage: python serve.py   (from this directory)
Stop with Ctrl+C.
"""

import http.server
import os
import socketserver

PORT = 8791
ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Set-Cookie", "mercury_server=fixture; Path=/")
        super().end_headers()

    def log_message(self, format, *args):
        print("%s - %s" % (self.address_string(), format % args))


if __name__ == "__main__":
    with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as httpd:
        print("fixture server on http://127.0.0.1:%d/one.html" % PORT)
        httpd.serve_forever()

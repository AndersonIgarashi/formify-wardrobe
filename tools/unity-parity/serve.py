"""
Serves web/ on http://127.0.0.1:8765 so parity.html can import the app's own shader source,
presets and three.js build, and stores whatever the page posts to /_save/<name> in ./out.

    python serve.py        then open http://127.0.0.1:8765/_tool/parity.html
"""
import http.server
import os
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.normpath(os.path.join(HERE, "..", "..", "web"))
OUT = os.path.join(HERE, "out")
PORT = 8765


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def translate_path(self, path):
        path = urllib.parse.unquote(urllib.parse.urlparse(path).path)
        if path.startswith("/_tool/"):
            return os.path.join(HERE, os.path.basename(path))
        return os.path.join(WEB, *[part for part in path.split("/") if part not in ("", "..")])

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        name = os.path.basename(urllib.parse.urlparse(self.path).path)
        data = self.rfile.read(int(self.headers["Content-Length"]))
        os.makedirs(OUT, exist_ok=True)
        with open(os.path.join(OUT, name), "wb") as file:
            file.write(data)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *args):
        pass


print(f"http://127.0.0.1:{PORT}/_tool/parity.html")
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

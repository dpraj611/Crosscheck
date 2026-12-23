"""Small, loopback-only demo server. Run python app.py --open."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import webbrowser

from crosscheck.analyze import analyze
from crosscheck.lab import CASES, evaluate
from crosscheck.model import MODEL

WEB = Path(__file__).resolve().parent / "web"
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
         ".woff2": "font/woff2", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8"}
ASSETS = {"/" + f.name: f for f in WEB.iterdir() if f.is_file() and f.suffix in TYPES}


class LocalServer(ThreadingHTTPServer):
    request_queue_size = 64


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Keep requests, links and text out of the console.

    def send_bytes(self, body, mime, status=200):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; object-src 'none'; "
                         "base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)

    def json(self, obj, status=200):
        self.send_bytes(json.dumps(obj, allow_nan=False).encode(), "application/json", status)

    def local_request(self):
        allowed = (f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}")
        host = self.headers.get("Host")
        origin = self.headers.get("Origin")
        return host in allowed and (origin is None or origin == f"http://{host}")

    def do_GET(self):
        if not self.local_request():
            return self.json({"error": "Local requests only."}, 403)
        if self.path == "/api/info":
            return self.json({"cases": CASES, "model": MODEL})
        file = ASSETS.get("/index.html" if self.path == "/" else self.path)
        if not file:
            return self.json({"error": "Unknown path."}, 404)
        self.send_bytes(file.read_bytes(), TYPES[file.suffix])

    def do_POST(self):
        if not self.local_request():
            return self.json({"error": "Local requests only."}, 403)
        if self.headers.get_content_type() != "application/json":
            return self.json({"error": "Use JSON."}, 415)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 65536:
                return self.json({"error": "Request size outside allowed range."}, 413)
            data = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(data, dict):
                raise ValueError("Send a JSON object.")
            if self.path == "/api/analyze":
                result = analyze(data.get("input"), data.get("mode", "transcript"))
            elif self.path == "/api/lab":
                result = evaluate(data.get("threshold", 60))
            else:
                return self.json({"error": "Unknown path."}, 404)
        except (UnicodeError, RecursionError, json.JSONDecodeError):
            return self.json({"error": "Invalid JSON input."}, 400)
        except ValueError as exc:
            return self.json({"error": str(exc)}, 400)
        return self.json(result)


def main():
    cli = argparse.ArgumentParser(description="Crosscheck local analysis")
    cli.add_argument("--open", action="store_true", help="Open the app in your browser")
    cli.add_argument("--port", type=int, default=8765)
    args = cli.parse_args()
    try:
        server = LocalServer(("127.0.0.1", args.port), Handler)
    except OSError:
        # A second double-click should still open a working copy.
        server = LocalServer(("127.0.0.1", 0), Handler)
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Crosscheck is running at {url}\nPress Ctrl+C to stop.", flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()

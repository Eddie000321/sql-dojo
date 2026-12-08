#!/usr/bin/env python3
"""SQL Dojo 로컬 서버.

이 폴더의 파일을 127.0.0.1 에서만 제공하고, 학습 진도를 progress/progress.json 에 저장합니다.
표준 라이브러리만 사용합니다.   사용법: python3 server.py [포트]
"""
import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROGRESS_DIR = ROOT / "progress"
PROGRESS = PROGRESS_DIR / "progress.json"
PREVIOUS = PROGRESS_DIR / "progress.previous.json"
MAX_BODY = 8 * 1024 * 1024
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4455
ALLOWED_HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}


class Handler(SimpleHTTPRequestHandler):
    # Module workers and WebAssembly need consistent MIME types on every OS.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".wasm": "application/wasm",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    # 다른 사이트가 이 서버를 이름만 바꿔 호출하는 것을 막습니다.
    def _host_ok(self):
        return self.headers.get("Host", "") in ALLOWED_HOSTS

    def _json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Dojo", "1")
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        if not self._host_ok():
            return self.send_error(403)
        path = self.path.split("?", 1)[0]
        if path == "/api/progress":
            if not PROGRESS.exists():
                return self._json(404, {"error": "no progress yet"})
            try:
                return self._json(200, json.loads(PROGRESS.read_text("utf-8")))
            except (OSError, ValueError):
                return self._json(500, {"error": "progress file unreadable"})
        if path.startswith("/progress/") or path.startswith("/."):
            return self.send_error(404)
        return super().do_GET()

    def do_HEAD(self):
        if not self._host_ok():
            return self.send_error(403)
        return super().do_HEAD()

    def do_PUT(self):
        if not self._host_ok() or self.path.split("?", 1)[0] != "/api/progress":
            return self.send_error(403)
        origin = self.headers.get("Origin")
        if origin and origin.split("://", 1)[-1] not in ALLOWED_HOSTS:
            return self.send_error(403)
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            return self._json(413, {"error": "bad size"})
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
            if not isinstance(data, dict) or data.get("version") != 1:
                raise ValueError("not a progress document")
        except (ValueError, UnicodeDecodeError):
            return self._json(400, {"error": "invalid progress document"})
        PROGRESS_DIR.mkdir(exist_ok=True)
        tmp = PROGRESS_DIR / "progress.json.tmp"
        tmp.write_bytes(raw)
        if PROGRESS.exists():
            os.replace(PROGRESS, PREVIOUS)  # 직전 저장본을 한 벌 남겨 둡니다
        os.replace(tmp, PROGRESS)
        return self._json(200, {"ok": True})

    def log_message(self, fmt, *args):
        if len(args) > 1 and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)


class Server(ThreadingHTTPServer):
    # 페이지 하나가 파일 40여 개를 한꺼번에 요청합니다. 기본 대기열(5)로는 새로 고침 때 연결이 끊길 수 있습니다.
    request_queue_size = 64
    daemon_threads = True


if __name__ == "__main__":
    try:
        server = Server(("127.0.0.1", PORT), Handler)
    except OSError as exc:
        sys.exit(f"Cannot listen on port {PORT}: {exc}")
    print(f"SQL Dojo: http://localhost:{PORT}/   (Press Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")

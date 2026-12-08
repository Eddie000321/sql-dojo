#!/usr/bin/env python3
"""Cross-platform checks for the local server and the static publication boundary.

Uses only Python's standard library. All writes stay in temporary test folders.
"""
import http.client
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("build_site", ROOT / "tools/build_site.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


def fixture(root):
    for folder in ("app", "content", "vendor/pglite"):
        (root / folder).mkdir(parents=True)
    (root / "index.html").write_text('<title>SQL Dojo</title><script type="module" src="app/main.js"></script>', encoding="utf-8")
    (root / "app/main.js").write_text("export const ready = true;", encoding="utf-8")
    (root / "app/style.css").write_text("body { color: black; }", encoding="utf-8")
    (root / "content/seed.js").write_text("export const SEED = [];", encoding="utf-8")
    (root / "vendor/pglite/pglite.wasm").write_bytes(b"\0asm\x01\0\0\0")
    (root / "vendor/pglite/pglite.data").write_bytes(b"fixture")
    (root / "vendor/pglite/LICENSE").write_text("third-party notice", encoding="utf-8")


class StaticSiteTests(unittest.TestCase):
    def test_only_runtime_assets_and_notices_are_published(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            fixture(root)
            for name in ("progress/progress.json", ".git/config", "dist/SQL Dojo.app/binary", "macos/source.swift", "tools/private.py", "README.md", "server.py", "app/.env", "content/en/FORMAT.md"):
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text("must not be published", encoding="utf-8")
            site = builder.build_site(root)
            self.assertEqual({p.relative_to(site).as_posix() for p in site.rglob("*") if p.is_file()}, {
                "index.html", "app/main.js", "app/style.css", "content/seed.js",
                "vendor/pglite/pglite.wasm", "vendor/pglite/pglite.data", "vendor/pglite/LICENSE", ".nojekyll",
            })
            self.assertEqual((site / "vendor/pglite/pglite.wasm").read_bytes(), b"\0asm\x01\0\0\0")
            (site / "obsolete.js").write_text("old", encoding="utf-8")
            builder.build_site(root)
            self.assertFalse((site / "obsolete.js").exists())
            self.assertTrue((root / "progress/progress.json").exists())


class LocalServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temporary.name)
        fixture(cls.root)
        shutil.copy2(ROOT / "server.py", cls.root / "server.py")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            cls.port = sock.getsockname()[1]
        # Windows redirected output can use a legacy encoding rather than UTF-8.
        cls.process = subprocess.Popen([sys.executable, "-u", str(cls.root / "server.py"), str(cls.port)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env={**os.environ, "PYTHONIOENCODING": "cp1252"})
        cls.addClassCleanup(cls.cleanup_server)
        for _ in range(100):
            if cls.process.poll() is not None:
                raise RuntimeError("Local server exited before it became ready")
            try:
                status, _, _ = cls.request("GET", "/")
                if status == 200:
                    break
            except OSError:
                time.sleep(0.05)
        else:
            raise RuntimeError("Local server did not start")

    @classmethod
    def cleanup_server(cls):
        cls.process.terminate()
        try:
            cls.process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            cls.process.kill()
            cls.process.wait()
        cls.temporary.cleanup()

    @classmethod
    def request(cls, method, path, data=None):
        connection = http.client.HTTPConnection("127.0.0.1", cls.port, timeout=5)
        headers = {"Content-Type": "application/json"} if data is not None else {}
        connection.request(method, path, body=data, headers=headers)
        response = connection.getresponse()
        result = response.status, dict(response.getheaders()), response.read()
        connection.close()
        return result

    def test_web_assets_have_browser_compatible_mime_types(self):
        for path, expected in (("/", "text/html"), ("/app/main.js", "text/javascript"), ("/app/style.css", "text/css"), ("/vendor/pglite/pglite.wasm", "application/wasm")):
            with self.subTest(path=path):
                status, headers, body = self.request("GET", path)
                self.assertEqual(status, 200)
                self.assertTrue(headers["Content-type"].startswith(expected), headers)
                self.assertTrue(body)

    def test_progress_roundtrip_and_previous_copy(self):
        status, headers, _ = self.request("GET", "/api/progress")
        self.assertEqual(status, 404)
        self.assertEqual(headers.get("X-Dojo"), "1")
        first = {"version": 1, "lessons": {}, "notes": {"test": "SQL 학습"}}
        second = {**first, "notes": {"test": "second save"}}
        for data in (first, second):
            status, _, _ = self.request("PUT", "/api/progress", json.dumps(data).encode("utf-8"))
            self.assertEqual(status, 200)
            status, _, body = self.request("GET", "/api/progress")
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(body), data)
        self.assertEqual(json.loads((self.root / "progress/progress.previous.json").read_text("utf-8")), first)
        self.assertEqual(self.request("GET", "/progress/progress.json")[0], 404)


if __name__ == "__main__":
    unittest.main(verbosity=2)

import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import json
from pathlib import Path
from threading import Thread
import tempfile
import unittest
from unittest.mock import patch
from urllib.request import urlopen


spec = importlib.util.spec_from_file_location("deploy_ui", Path(__file__).with_name("deploy-ui.py"))
ui = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ui)
COMMIT = "1" * 40


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass


class ArtifactTest(unittest.TestCase):
    def test_bootstrap_rolls_back_until_http_and_pdf_contract_pass(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary) / "App"
            parent.mkdir()
            root = parent / "brauhaus"
            releases = parent / ".brauhaus-releases"
            paths = {}
            files = {
                "asset-manifest.json": b'{"entrypoints":["static/js/main.js"]}',
                "index.html": b"initial",
                "service-worker.js": b"worker",
                "static/js/main.js": b"application",
            }

            class Handler(QuietHandler):
                def do_GET(self):
                    if self.path != "/api/database/openapi.json":
                        return super().do_GET()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps({"paths": paths}).encode())

            def artifact(directory):
                for name, value in files.items():
                    path = directory / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(value)
                (directory / "version.json").write_text(json.dumps({
                    "commit": COMMIT, "dirty": False, "requiresPdfReports": True,
                    "files": {name: ui.hashlib.sha256(value).hexdigest() for name, value in files.items()},
                }))

            with ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=root)) as server:
                thread = Thread(target=server.serve_forever)
                thread.start()
                origin = f"http://127.0.0.1:{server.server_port}"
                try:
                    with patch.object(ui, "unpack", artifact):
                        with self.assertRaisesRegex(ValueError, "PDF reports"):
                            ui.remote("bootstrap", str(root), origin, COMMIT)
                        self.assertFalse(root.exists())
                        self.assertEqual({path.name for path in releases.iterdir()}, {".lock"})
                        for path in ("/reports/shopping-list/{beer_id}/pdf", "/reports/finished-brews/pdf"):
                            paths[path] = {"get": {"responses": {"200": {"content": {"application/pdf": {}}}}}}
                        with patch.object(ui, "verify_served", side_effect=ValueError("old HTTP response")):
                            with self.assertRaisesRegex(ValueError, "old HTTP response"):
                                ui.remote("bootstrap", str(root), origin, COMMIT)
                        self.assertFalse(root.is_symlink())
                        ui.remote("bootstrap", str(root), origin, COMMIT)
                        self.assertTrue(root.is_symlink())
                        with self.assertRaisesRegex(ValueError, "unused document root"):
                            ui.remote("bootstrap", str(root), origin, COMMIT)
                        with urlopen(origin) as response:
                            self.assertEqual(response.read(), files["index.html"])
                finally:
                    server.shutdown()
                    thread.join()

    def test_release_verify_http_failure_and_rollback_preserve_adjacent_data(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary) / "App"
            parent.mkdir()
            root = parent / "braumeister"
            root.mkdir()
            (root / "index.html").write_text("old")
            (root / "asset-manifest.json").write_text("{}")
            (root / "local.env").write_text("settings")
            database = parent / "Database"
            database.mkdir()
            (database / "beer.db").write_text("prod")
            image = {
                "asset-manifest.json": b'{"entrypoints":["static/js/main.js"]}',
                "index.html": b"index-v1",
                "service-worker.js": b"worker-v1",
                "static/js/main.js": b"payload-v1",
                "static/js/101.1234abcd.chunk.js": b"lazy-v1",
            }

            def artifact(directory):
                for name, value in image.items():
                    file = directory / name
                    file.parent.mkdir(parents=True, exist_ok=True)
                    file.write_bytes(value)
                (directory / "version.json").write_text(json.dumps({
                    "version": "test-version", "commit": COMMIT, "dirty": False,
                    "files": {name: ui.hashlib.sha256(value).hexdigest() for name, value in image.items()},
                }))

            handler = functools.partial(QuietHandler, directory=root)
            with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
                thread = Thread(target=server.serve_forever)
                thread.start()
                origin = f"http://127.0.0.1:{server.server_port}"
                try:
                    with patch.object(ui, "unpack", artifact):
                        with patch.object(ui, "verify_served", side_effect=ValueError("old HTTP response")):
                            with self.assertRaisesRegex(ValueError, "old HTTP response"):
                                ui.remote("publish", str(root), origin, COMMIT)
                        self.assertFalse(root.is_symlink())
                        self.assertEqual((root / "index.html").read_bytes(), b"old")
                        ui.remote("publish", str(root), origin, COMMIT)
                        first = root.resolve()
                        del image["static/js/101.1234abcd.chunk.js"]
                        image["static/js/102.abcd1234.chunk.js"] = b"lazy-v2"
                        ui.remote("publish", str(root), origin, COMMIT)
                        self.assertNotEqual(root.resolve(), first)
                        with urlopen(origin + "/static/js/101.1234abcd.chunk.js") as response:
                            self.assertEqual(response.read(), b"lazy-v1")
                        with self.assertRaisesRegex(ValueError, "manifest"):
                            ui.verify_release(root.resolve(), COMMIT)
                        ui.remote("rollback", str(root), origin, first.name)
                        self.assertEqual(root.resolve(), first)
                        with urlopen(origin + "/static/js/102.abcd1234.chunk.js") as response:
                            self.assertEqual(response.read(), b"lazy-v2")
                        with patch.object(ui, "verify_served", side_effect=ValueError("old HTTP response")):
                            with self.assertRaisesRegex(ValueError, "old HTTP response"):
                                ui.remote("publish", str(root), origin, COMMIT)
                        self.assertEqual(root.resolve(), first)
                        ui.remote("rollback", str(root), origin, "legacy")
                        self.assertEqual((root / "index.html").read_bytes(), b"old")
                    (first / "static/js/main.js").write_text("changed")
                    with self.assertRaisesRegex(ValueError, "artifact"):
                        ui.verify_release(first, COMMIT, installed=True)
                finally:
                    server.shutdown()
                    thread.join()
            legacy = parent / ".braumeister-releases/legacy"
            self.assertEqual((legacy / "local.env").read_text(), "settings")
            self.assertEqual((database / "beer.db").read_text(), "prod")
            with self.assertRaises(ValueError):
                ui.remote("publish", str(database), "http://127.0.0.1:0", COMMIT)
            with self.assertRaises(ValueError):
                ui.deployment_paths(f"{parent}/../App/braumeister")
            self.assertFalse(ui.static_path("../outside.js"))
            self.assertFalse(ui.static_path("static/private.db"))


if __name__ == "__main__":
    unittest.main()

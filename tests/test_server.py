"""Loopback-only integration tests on a temporary port."""
from http.client import HTTPConnection
import json
from threading import Thread
import unittest

from app import Handler, LocalServer


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = LocalServer(("127.0.0.1", 0), Handler)
        cls.worker = Thread(target=cls.server.serve_forever, daemon=True)
        cls.worker.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.worker.join()
        cls.server.server_close()

    def call(self, path, body=None, headers=None):
        conn = HTTPConnection(*self.server.server_address, timeout=3)
        try:
            conn.request("GET" if body is None else "POST", path, body=body,
                         headers={"Content-Type":"application/json", **(headers or {})})
            response = conn.getresponse()
            self.assertEqual(response.getheader("Cache-Control"),"no-store")
            return response.status, response.read()
        finally:
            conn.close()

    def test_assets(self):
        for path in ("/","/styles.css","/pages.css","/app.js","/icons.svg","/api/info"):
            self.assertEqual(self.call(path)[0], 200)
        self.assertEqual(self.call("/training/phiusiil.zip")[0], 404)

    def test_analyzer(self):
        status, body = self.call("/api/analyze", json.dumps({"input":"Class begins in 5 minutes."}))
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["turns"][0]["score"], 10)

    def test_lab_and_validation(self):
        status, body = self.call("/api/lab", '{"threshold": 70}')
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["combined"]["tp"], 4)
        self.assertEqual(self.call("/api/lab","{bad")[0],400)
        self.assertEqual(self.call("/api/analyze",'{"input":[]}')[0],400)

    def test_local_origin_only(self):
        self.assertEqual(self.call("/api/info", headers={"Host":"example.test"})[0],403)
        self.assertEqual(self.call("/api/lab","{}",{"Origin":"https://example.test"})[0],403)
        self.assertEqual(self.call("/api/lab","{}",{"Content-Type":"text/plain"})[0],415)

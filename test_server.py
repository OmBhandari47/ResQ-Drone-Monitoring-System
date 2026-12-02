"""Local backend regression tests: python -m unittest -v test_server"""
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import server


class BackendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.old_db_path = server.DB_PATH
        server.DB_PATH = Path(cls.temp.name) / "test.sqlite3"
        server.init_db()
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.httpd.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=2)
        server.DB_PATH = cls.old_db_path
        cls.temp.cleanup()

    def call(self, method, path, data=None, expected=200):
        body = None if data is None else json.dumps(data).encode()
        req = urllib.request.Request(self.base + path, data=body, method=method,
                                     headers={"Content-Type": "application/json"} if body else {})
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, expected)
                raw = resp.read()
                return json.loads(raw) if "json" in resp.headers.get("Content-Type", "") else raw
        except urllib.error.HTTPError as exc:
            raw = exc.read()
            self.assertEqual(exc.code, expected, raw.decode(errors="replace"))
            return json.loads(raw)

    def test_status_and_hardware_profile_are_explicit(self):
        status = self.call("GET", "/api/status")
        self.assertEqual(status["mode"], "local")
        self.assertFalse(status["hardware_connected"])
        self.assertEqual(self.call("GET", "/api/telemetry")["telemetry"], None)
        profile = self.call("GET", "/api/hardware/profile")["profile"]
        self.assertEqual(profile["flight_controller"], "Pixhawk 6C")
        self.assertIn("no flight-control", profile["telemetry_scope"])

    def test_sqlite_store_roundtrip_and_validation(self):
        rows = [{"id": "R-1", "area": "Pune"}]
        self.call("PUT", "/api/store/requests", {"value": rows})
        self.assertEqual(self.call("GET", "/api/store/requests")["value"], rows)
        self.call("PUT", "/api/store/incidents", {"value": "not-an-array"}, expected=400)
        self.call("PUT", "/api/store/not-allowed", {"value": []}, expected=404)

    def test_mission_state_machine_and_guards(self):
        body = {"mission_id": "T-1", "drone_id": "D-1", "region": "pune"}
        self.call("POST", "/api/missions/start", body, expected=409)
        self.call("POST", "/api/missions/assign", body)
        self.call("POST", "/api/missions/start", {**body, "drone_id": "WRONG"}, expected=409)
        self.assertEqual(self.call("POST", "/api/missions/start", body)["mission"]["state"], "in_flight")
        self.assertEqual(self.call("POST", "/api/missions/complete", body)["mission"]["state"], "completed")
        self.call("POST", "/api/missions/start", body, expected=409)

    def test_multi_sortie_missions_are_tracked_independently(self):
        # A 4.5 kg request split across two drones is logged as one mission per sortie.
        sorties = [("RQ-9-S1", "HX-2"), ("RQ-9-S2", "X500-A"), ("RQ-9-S3", "X500-A")]
        for mission_id, drone in sorties:
            self.call("POST", "/api/missions/assign", {"mission_id": mission_id, "drone_id": drone, "region": "pune"})
        first = {"mission_id": "RQ-9-S1", "drone_id": "HX-2", "region": "pune"}
        self.call("POST", "/api/missions/start", first)
        self.call("POST", "/api/missions/complete", first)
        states = {m["mission_id"]: m["state"] for m in self.call("GET", "/api/missions")["missions"]}
        self.assertEqual(states["RQ-9-S1"], "completed")
        self.assertEqual(states["RQ-9-S2"], "assigned")
        self.assertEqual(states["RQ-9-S3"], "assigned")
        # A sortie cannot be started by a different drone than the one it was assigned to.
        self.call("POST", "/api/missions/start", {"mission_id": "RQ-9-S3", "drone_id": "HX-2", "region": "pune"}, expected=409)

    def test_unknown_api_route_is_rejected(self):
        self.call("POST", "/api/vehicles/takeoff", {"vehicle_id": "D-1"}, expected=404)


if __name__ == "__main__":
    unittest.main(verbosity=2)

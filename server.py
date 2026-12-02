#!/usr/bin/env python3
"""ResQ Logistics local API and static server.

Mission workflow is recorded locally. An optional local MAVLink adapter exposes
read-only telemetry; it has no flight-control command implementation.
"""
from __future__ import annotations
import json
import os
import sqlite3
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("RESQ_DB", ROOT / "resq_local.sqlite3"))
HOST = os.environ.get("RESQ_HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", os.environ.get("RESQ_PORT", "8000")))
MAX_BODY = 2_000_000
STORE_KEYS = {"drones", "requests", "incidents", "events", "zones", "bases", "region"}
ARRAY_STORE_KEYS = {"drones", "requests", "incidents", "events", "zones"}
HARDWARE_PROFILE = {
    "name": "Holybro PX4 Development Kit X500 v2 (reference candidate)",
    "airframe": "X500 v2 quadrotor development kit",
    "flight_controller": "Pixhawk 6C",
    "firmware_target": "PX4",
    "telemetry_protocol": "MAVLink",
    "telemetry_scope": "Read-only adapter implemented; no flight-control commands",
    "manufacturer_reference_no_payload_hover_minutes": 18,
    "manufacturer_reference_payload_kg": 1.0,
    "specification_note": "Manufacturer figures are test-condition-dependent, not safe dispatch limits; verify exact kit and payload configuration.",
    "source": "https://docs.holybro.com/drone-development-kit/px4-development-kit-x500v2"
}
# Optional, read-only telemetry adapter. Mission state is recorded locally; no flight commands.
VEHICLE_MODE = os.environ.get("RESQ_VEHICLE_MODE", "local").strip().lower()
MAVLINK_ENDPOINT = os.environ.get("RESQ_MAVLINK_ENDPOINT", "").strip()
MAVLINK_BAUD = int(os.environ.get("RESQ_MAVLINK_BAUD", "115200"))
MAVLINK_LINK = None
if VEHICLE_MODE not in ("local", "mavlink-readonly"):
    raise SystemExit("RESQ_VEHICLE_MODE must be local or mavlink-readonly")
if VEHICLE_MODE == "mavlink-readonly" and not MAVLINK_ENDPOINT:
    raise SystemExit("Set RESQ_MAVLINK_ENDPOINT to a local MAVLink serial or UDP endpoint")


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect_db():
    db = sqlite3.connect(DB_PATH, timeout=5)
    db.row_factory = sqlite3.Row
    return db


def init_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with connect_db() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS missions (
            mission_id TEXT PRIMARY KEY,
            drone_id TEXT NOT NULL,
            region TEXT NOT NULL DEFAULT '',
            state TEXT NOT NULL CHECK(state IN ('assigned','in_flight','completed')),
            updated_at TEXT NOT NULL
        )""")
        db.execute("""CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            mission_id TEXT NOT NULL,
            action TEXT NOT NULL,
            detail TEXT NOT NULL,
            created_at TEXT NOT NULL
        )""")
        db.execute("""CREATE TABLE IF NOT EXISTS app_store (
            key TEXT PRIMARY KEY,
            value_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )""")


def payload_json(row):
    return {"mission_id": row["mission_id"], "drone_id": row["drone_id"],
            "region": row["region"], "state": row["state"], "updated_at": row["updated_at"]}


class Handler(BaseHTTPRequestHandler):
    server_version = "ResQLocal/1.0"

    def log_message(self, fmt, *args):
        print(f"[{self.log_date_time_string()}] {self.address_string()} {fmt % args}")

    def send_json(self, status, obj):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def read_json(self):
        try:
            n = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid Content-Length")
        if n < 1 or n > MAX_BODY:
            raise ValueError("Request body must be between 1 and 32000 bytes")
        try:
            obj = json.loads(self.rfile.read(n))
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise ValueError("Request body must be valid JSON")
        if not isinstance(obj, dict):
            raise ValueError("JSON body must be an object")
        return obj

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            return self.send_json(200, {"ok": True, "service": "ResQ local backend", "mode": VEHICLE_MODE, "workflow_mode": "local"})
        if path == "/api/hardware/profile":
            return self.send_json(200, {"ok": True, "profile": HARDWARE_PROFILE, "selected": False, "connected": False})
        if path == "/api/store":
            with connect_db() as db:
                rows = db.execute("SELECT key,value_json,updated_at FROM app_store").fetchall()
            values = {row["key"]: {"value": json.loads(row["value_json"]), "updated_at": row["updated_at"]} for row in rows}
            return self.send_json(200, {"ok": True, "store": values})
        if path.startswith("/api/store/"):
            key = path.rsplit("/", 1)[-1]
            if key not in STORE_KEYS:
                return self.send_json(404, {"ok": False, "error": "Unknown store key"})
            with connect_db() as db:
                row = db.execute("SELECT value_json,updated_at FROM app_store WHERE key=?", (key,)).fetchone()
            return self.send_json(200, {"ok": True, "key": key, "value": json.loads(row["value_json"]) if row else None, "updated_at": row["updated_at"] if row else None})
        if path == "/api/status":
            with connect_db() as db:
                rows = db.execute("SELECT * FROM missions ORDER BY updated_at DESC").fetchall()
            link = MAVLINK_LINK.snapshot() if MAVLINK_LINK else {"connected": False}
            live = bool(link.get("connected"))
            mode = "mavlink-readonly" if VEHICLE_MODE == "mavlink-readonly" else "local"
            message = ("Read-only MAVLink telemetry link active; mission buttons update local workflow records. No flight commands are implemented."
                       if live else "MAVLink telemetry is configured but no fresh flight-controller heartbeat is available; no flight commands are implemented."
                       if VEHICLE_MODE == "mavlink-readonly" else "Local workflow backend. No physical drone is connected or controlled.")
            return self.send_json(200, {
                "ok": True, "mode": mode, "workflow_mode": "local",
                "hardware_connected": live, "telemetry_available": live,
                "message": message, "missions": [payload_json(r) for r in rows]
            })
        if path == "/api/telemetry":
            if MAVLINK_LINK:
                snapshot = MAVLINK_LINK.snapshot()
                return self.send_json(200, {"ok": True, "mode": "mavlink-readonly", "connected": snapshot.get("connected", False),
                    "telemetry": snapshot if snapshot.get("connected") else None, "diagnostic": snapshot.get("error"),
                    "message": "Read-only MAVLink data; this app cannot arm, take off, navigate or land the vehicle."})
            return self.send_json(200, {
                "ok": True, "mode": "local", "connected": False,
                "telemetry": None,
                "message": "No real drone telemetry is configured. Sample fleet values in the dashboard are not live readings."
            })
        if path == "/api/missions":
            with connect_db() as db:
                rows = db.execute("SELECT * FROM missions ORDER BY updated_at DESC").fetchall()
            return self.send_json(200, {"ok": True, "mode": "local", "missions": [payload_json(r) for r in rows]})
        if path in ("/", "/index.html"):
            return self.serve_index()
        # Serve project files for local development, but never allow traversal.
        target = (ROOT / path.lstrip("/")).resolve()
        if ROOT not in target.parents or not target.is_file():
            return self.send_json(404, {"ok": False, "error": "Not found"})
        return self.serve_file(target)

    def serve_index(self):
        return self.serve_file(ROOT / "index.html")

    def serve_file(self, target):
        import mimetypes
        data = target.read_bytes()
        # Fixed types for the app files: some Windows setups map .js to text/plain in the
        # registry, and browsers refuse such scripts because of the nosniff header.
        fixed = {".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json"}
        mime = fixed.get(target.suffix.lower()) or mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if mime.startswith("text/") or mime in ("application/javascript", "application/json"):
            mime += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def do_PUT(self):
        path = urlparse(self.path).path
        if not path.startswith("/api/store/"):
            return self.send_json(404, {"ok": False, "error": "Unknown API route"})
        key = path.rsplit("/", 1)[-1]
        if key not in STORE_KEYS:
            return self.send_json(404, {"ok": False, "error": "Unknown store key"})
        try:
            body = self.read_json()
            if "value" not in body:
                raise ValueError("A value field is required")
            value = body["value"]
            if key in ARRAY_STORE_KEYS and (not isinstance(value, list) or len(value) > 10000 or any(not isinstance(item, dict) for item in value)):
                raise ValueError(f"{key} must be a JSON array of at most 10000 objects")
            if key == "bases" and not isinstance(value, dict):
                raise ValueError("bases must be a JSON object")
            if key == "region" and (not isinstance(value, str) or len(value) > 40):
                raise ValueError("region must be a short string")
            packed = json.dumps(value, ensure_ascii=False, allow_nan=False)
            if len(packed.encode("utf-8")) > MAX_BODY:
                raise ValueError("Stored value exceeds the 2 MB limit")
        except (ValueError, TypeError) as exc:
            return self.send_json(400, {"ok": False, "error": str(exc)})
        now = utc_now()
        with connect_db() as db:
            db.execute("""INSERT INTO app_store(key,value_json,updated_at) VALUES(?,?,?)
                ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at""", (key, packed, now))
        return self.send_json(200, {"ok": True, "key": key, "updated_at": now, "storage": "local SQLite; single server instance"})

    def do_POST(self):
        path = urlparse(self.path).path
        if path not in ("/api/missions/assign", "/api/missions/start", "/api/missions/complete"):
            return self.send_json(404, {"ok": False, "error": "Unknown API route"})
        try:
            body = self.read_json()
        except ValueError as exc:
            return self.send_json(400, {"ok": False, "error": str(exc)})
        mission_id = str(body.get("mission_id", "")).strip()[:80]
        drone_id = str(body.get("drone_id", "")).strip()[:80]
        region = str(body.get("region", "")).strip()[:80]
        if not mission_id or not drone_id:
            return self.send_json(400, {"ok": False, "error": "mission_id and drone_id are required"})
        # These API routes only record app workflow states; they never call the telemetry adapter.
        action = path.rsplit("/", 1)[-1]
        now = utc_now()
        with connect_db() as db:
            old = db.execute("SELECT * FROM missions WHERE mission_id=?", (mission_id,)).fetchone()
            if action == "assign":
                if old and old["state"] != "assigned":
                    return self.send_json(409, {"ok": False, "error": f"Mission is already {old['state']}"})
                db.execute("""INSERT INTO missions(mission_id,drone_id,region,state,updated_at)
                    VALUES(?,?,?,'assigned',?) ON CONFLICT(mission_id) DO UPDATE SET
                    drone_id=excluded.drone_id, region=excluded.region, state='assigned', updated_at=excluded.updated_at""",
                    (mission_id, drone_id, region, now))
                msg = "Assignment recorded locally; no command sent to a physical drone."
            else:
                expected = "assigned" if action == "start" else "in_flight"
                new_state = "in_flight" if action == "start" else "completed"
                if not old:
                    return self.send_json(409, {"ok": False, "error": "Assign the mission in the backend first"})
                if old["state"] != expected:
                    return self.send_json(409, {"ok": False, "error": f"Cannot {action} mission from state {old['state']}"})
                if old["drone_id"] != drone_id:
                    return self.send_json(409, {"ok": False, "error": "Drone ID does not match the assigned drone"})
                db.execute("UPDATE missions SET state=?,updated_at=? WHERE mission_id=?", (new_state, now, mission_id))
                msg = f"{new_state.replace('_',' ').title()} state recorded locally; no command sent to a physical drone."
            db.execute("INSERT INTO events(mission_id,action,detail,created_at) VALUES(?,?,?,?)", (mission_id, action, msg, now))
            current = db.execute("SELECT * FROM missions WHERE mission_id=?", (mission_id,)).fetchone()
        return self.send_json(200, {"ok": True, "mode": "local", "mission": payload_json(current), "message": msg})

    def do_OPTIONS(self):
        # Same-origin browser API only; deliberately do not enable cross-origin commands.
        self.send_response(405)
        self.send_header("Allow", "GET, POST, PUT")
        self.end_headers()


def main():
    global MAVLINK_LINK
    init_db()
    if VEHICLE_MODE == "mavlink-readonly":
        if HOST not in ("127.0.0.1", "localhost", "::1"):
            raise SystemExit("Refusing MAVLink mode on a non-loopback web bind. Keep backend on this laptop only.")
        from mavlink_readonly import ReadOnlyMavlink
        MAVLINK_LINK = ReadOnlyMavlink(MAVLINK_ENDPOINT, baud=MAVLINK_BAUD)
        MAVLINK_LINK.start()
        print(f"ResQ Logistics: http://{HOST}:{PORT}/ (READ-ONLY MAVLink telemetry)")
        print(f"MAVLink endpoint: {MAVLINK_ENDPOINT}; mission actions are recorded locally (no flight commands).")
    else:
        print(f"ResQ Logistics: http://{HOST}:{PORT}/ (local mode, no drone connected)")
        print("No physical-drone link or telemetry is configured.")
    print(f"Database: {DB_PATH}")
    try:
        httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError as exc:
        if MAVLINK_LINK: MAVLINK_LINK.stop()
        raise SystemExit(f"Could not bind backend at {HOST}:{PORT}: {exc}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
    finally:
        httpd.server_close()
        if MAVLINK_LINK: MAVLINK_LINK.stop()

if __name__ == "__main__":
    main()

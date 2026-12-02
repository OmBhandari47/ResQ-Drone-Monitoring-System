"""Read-only MAVLink telemetry connector for a local ResQ backend.

No arm, takeoff, goto, land, mode-change, RC override or mission-upload method
exists in this module. It is an optional telemetry adapter only.
"""
from __future__ import annotations
import threading
import time
from typing import Any


class ReadOnlyMavlink:
    def __init__(self, endpoint: str, baud: int = 115200, heartbeat_timeout: float = 10.0):
        self.endpoint = endpoint
        self.baud = baud
        self.heartbeat_timeout = heartbeat_timeout
        self._lock = threading.Lock()
        self._data: dict[str, Any] = {"connected": False, "endpoint": endpoint, "last_heartbeat": None,
                                      "autopilot": None, "vehicle_type": None, "flight_mode": None,
                                      "armed": None, "position": None, "altitude_m": None,
                                      "relative_altitude_m": None, "heading_deg": None,
                                      "battery_percent": None, "battery_voltage_v": None,
                                      "gps_fix_type": None, "satellites_visible": None,
                                      "last_message_age_s": None, "error": None}
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()

    def start(self):
        self._thread = threading.Thread(target=self._run, name="resq-mavlink-readonly", daemon=True)
        self._thread.start()

    def stop(self):
        self._stop.set()

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            d = dict(self._data)
        beat = d.get("last_heartbeat")
        age = round(max(0.0, time.time() - beat), 1) if beat else None
        d["last_message_age_s"] = age
        d["connected"] = bool(age is not None and age <= self.heartbeat_timeout)
        # Do not return local time value as a raw internal monotonic timestamp.
        d["last_heartbeat"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(beat)) if beat else None
        return d

    def _set(self, **kwargs):
        with self._lock:
            self._data.update(kwargs)

    def _run(self):
        try:
            from pymavlink import mavutil
        except Exception as exc:
            self._set(error=f"Optional pymavlink dependency unavailable: {exc}")
            return
        while not self._stop.is_set():
            master = None
            try:
                master = mavutil.mavlink_connection(self.endpoint, baud=self.baud, autoreconnect=True, source_system=255)
                hb = master.wait_heartbeat(timeout=12)
                if hb is None:
                    self._set(connected=False, error="Waiting for flight-controller heartbeat")
                    try: master.close()
                    except Exception: pass
                    self._stop.wait(2)
                    continue
                self._set(last_heartbeat=time.time(), error=None,
                          autopilot=str(getattr(hb, "autopilot", "unknown")),
                          vehicle_type=str(getattr(hb, "type", "unknown")),
                          flight_mode=mavutil.mode_string_v10(hb),
                          armed=bool(getattr(hb, "base_mode", 0) & mavutil.mavlink.MAV_MODE_FLAG_SAFETY_ARMED))
                while not self._stop.is_set():
                    msg = master.recv_match(blocking=True, timeout=1)
                    if msg is None:
                        continue
                    typ = msg.get_type()
                    values = {}
                    if typ == "HEARTBEAT":
                        values.update(last_heartbeat=time.time(),
                                      flight_mode=mavutil.mode_string_v10(msg),
                                      armed=bool(getattr(msg, "base_mode", 0) & mavutil.mavlink.MAV_MODE_FLAG_SAFETY_ARMED))
                    elif typ == "GLOBAL_POSITION_INT":
                        lat, lon = getattr(msg, "lat", 0), getattr(msg, "lon", 0)
                        values.update(position={"lat": lat / 1e7, "lon": lon / 1e7} if lat or lon else None,
                                      altitude_m=getattr(msg, "alt", 0) / 1000,
                                      relative_altitude_m=getattr(msg, "relative_alt", 0) / 1000,
                                      heading_deg=(getattr(msg, "hdg", 65535) / 100 if getattr(msg, "hdg", 65535) != 65535 else None))
                    elif typ == "SYS_STATUS":
                        voltage = getattr(msg, "voltage_battery", 0)
                        remaining = getattr(msg, "battery_remaining", -1)
                        values.update(battery_voltage_v=(voltage / 1000 if voltage not in (0, 65535) else None),
                                      battery_percent=(remaining if 0 <= remaining <= 100 else None))
                    elif typ == "BATTERY_STATUS":
                        remaining = getattr(msg, "battery_remaining", -1)
                        volts = getattr(msg, "voltages", [])
                        valid = [v for v in volts if v not in (0, 65535)]
                        values.update(battery_percent=(remaining if 0 <= remaining <= 100 else None),
                                      battery_voltage_v=(sum(valid) / 1000 if valid else None))
                    elif typ == "GPS_RAW_INT":
                        values.update(gps_fix_type=getattr(msg, "fix_type", None),
                                      satellites_visible=getattr(msg, "satellites_visible", None))
                    if values:
                        self._set(**values, error=None)
            except Exception as exc:
                self._set(error=f"MAVLink link unavailable: {type(exc).__name__}: {exc}")
                self._stop.wait(3)
            finally:
                if master is not None:
                    try: master.close()
                    except Exception: pass

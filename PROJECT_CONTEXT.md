# ResQ Logistics — Complete Project Context

> Paste this whole document into any AI assistant. It explains what the project is, how it is built, how every feature works, and its limitations, so the assistant can help without seeing the code.

---

## 1. One-line summary

**ResQ Logistics** is a web-based dashboard for coordinating drone deliveries during disasters across Indian cities. Coordinators can log relief requests, manage a drone fleet, check payload and battery feasibility, plan routes with A* pathfinding on offline maps, record unverified local incident reports, and track each mission through its workflow states. A small Python + SQLite backend saves the data, and an optional read-only MAVLink adapter is ready for future drone telemetry.

## 2. Problem statement and motivation

After floods, cyclones, landslides or earthquakes, roads in Indian cities are often blocked, and small loads of essential supplies (medicines, water and food, communication equipment) need to reach specific locations quickly. Coordinators need one place to:
- collect and prioritise relief requests,
- see which drones can carry a given payload over a given distance with a battery reserve,
- plan a route that avoids areas they mark as unsafe,
- keep a history of what was assigned, started and delivered.

ResQ Logistics covers this coordination and planning layer. It is designed to connect to real drone hardware later, but it is honest about what is connected today.

## 3. Tech stack

| Layer | Technology | Notes |
|---|---|---|
| Frontend | **HTML5, CSS3, vanilla JavaScript (ES2020+)** | `index.html` (structure), `styles.css`, `app.js` (logic) and `map_data.js` (generated map data). No framework and no build step. |
| Location search | **Embedded offline place index** (`GAZETTEER`) | Localities, hospitals, clinics, schools, colleges, police/fire stations, railway/bus stations extracted once from OpenStreetMap (Overpass) per city bounds. Autocomplete + nearest-place lookup run in the browser. |
| Maps | **Inline SVG** rendering + **embedded offline vector maps** (base64 SVG data URIs) | Street-level maps for 13 cities plus an India overview drawn as a schematic SVG. Map data was extracted from **OpenStreetMap** via the Overpass API ahead of time, then embedded in the file. The app makes **no tile-server or geocoding requests at runtime**. Attribution: "© OpenStreetMap contributors". |
| Pathfinding | **A\* search** (custom JavaScript implementation) + **line-of-sight path smoothing** | Binary min-heap priority queue, 8-neighbour grid, Haversine heuristic. |
| Client storage | **Browser localStorage** (`resq_*` keys) | Acts as an offline fallback and cache. |
| Backend | **Python 3 standard library only**: `http.server` (ThreadingHTTPServer), `sqlite3`, `json` | No Flask or Django, so it needs no pip install for core features. |
| Database | **SQLite** (`resq_local.sqlite3`) | Tables: `app_store`, `missions`, `events`. |
| Drone telemetry (optional) | **pymavlink** + **MAVLink protocol** | Read-only adapter `mavlink_readonly.py`. It sends no flight commands. |
| Reference hardware (candidate only) | **Holybro X500 v2** frame, **Pixhawk 6C** flight controller, **PX4** firmware | Not purchased or connected. Listed as the intended hardware profile. |
| Testing | Python **unittest** (`test_server.py`), `node --check` for JS syntax, scripted DOM tests (jsdom) during development | |
| Tools | VS Code, Git (`.gitignore` included), run scripts for Windows/macOS/Linux | |

Design system: clean dashboard UI using Inter / Segoe UI / Roboto / Arial. CSS variables: ink `#142b45`, muted `#65778b`, teal accent `#087f73`, amber `#a25f00`, red `#b93848`, blue `#316caa`, background `#f4f7fb`, white cards with soft shadows. Layout is a left sidebar plus a main grid, responsive at 980 px and 620 px breakpoints.

## 4. Folder structure

```
ResQ_Logistics_Project/
├── index.html              # Page structure (loads the three files below)
├── styles.css              # Styling and responsive layout
├── app.js                  # Frontend logic: search, A*, scheduler, map rendering, live board
├── map_data.js             # Generated offline maps + place index (~13.5 MB, OpenStreetMap, ODbL)
├── server.py               # Python HTTP server + REST API + SQLite persistence (~15 KB)
├── mavlink_readonly.py     # Optional read-only MAVLink telemetry receiver (~6 KB)
├── test_server.py          # Backend unit tests (5 test groups)
├── tools/build_place_index.py # One-time builder for the offline place index (OSM Overpass → GAZETTEER)
├── requirements.txt        # Optional: pymavlink (only for telemetry mode)
├── run_local.sh            # Start script (macOS/Linux)
├── run_local.bat           # Start script (Windows)
├── PROJECT_GUIDE.md        # Setup, API reference, features, limitations
├── REVIEW_DAY_CHECKLIST.md # Presentation/readiness checklist
├── PROJECT_CONTEXT.md      # This document
└── .gitignore              # Ignores caches and the SQLite DB file
```

## 5. How to run

- **Windows:** `py server.py` or double-click `run_local.bat`
- **macOS/Linux:** `./run_local.sh` or `python3 server.py`
- Open **http://127.0.0.1:8000/** in a browser. Stop the server with Ctrl+C.
- Run tests: `python -m unittest -v test_server`
- Environment variables:
  - `RESQ_HOST` (default `127.0.0.1`), `RESQ_PORT` / `PORT` (default `8000`)
  - `RESQ_DB` (SQLite path, default `resq_local.sqlite3` next to `server.py`)
  - `RESQ_VEHICLE_MODE` = `local` (default) or `mavlink-readonly`
  - `RESQ_MAVLINK_ENDPOINT` (e.g. `COM5`, `/dev/ttyACM0`, `udp:127.0.0.1:14550`), `RESQ_MAVLINK_BAUD` (default `115200`)
- You can also open `index.html` directly as a file. It then runs entirely on localStorage, without the backend.

## 6. Architecture

```
Browser (index.html)
 ├─ UI rendering (vanilla JS, DOM templates, escaped output)
 ├─ Offline SVG map renderer + zoom/pan + click-to-place
 ├─ A* route planner (client-side)
 ├─ localStorage cache  ──sync──►  PUT /api/store/{key}
 └─ fetch /api/status, /api/telemetry, /api/missions/*
                │
                ▼
Python server.py (ThreadingHTTPServer)
 ├─ Serves index.html
 ├─ REST API (JSON)
 ├─ SQLite: app_store / missions / events
 └─ (optional) MavlinkReadOnlyLink thread ──► flight controller (serial/UDP), read-only
```

**Data flow:** on load, the frontend calls `GET /api/store`, which hydrates (fills) localStorage from SQLite. Each save writes to localStorage and then sends a queued `PUT /api/store/{key}`. If the backend isn't reachable, the app keeps working offline on localStorage.

## 7. Feature list (frontend)

### 7.1 Operations overview (top cards)
- **Open missions**: count of requests in New, Assigned or In flight.
- **Ready drones**: ready / total.
- **Queue**: requests in status New.
- **Average battery**: mean of the operator-entered battery estimates.

### 7.2 Regions (14 views)
India overview plus 13 cities with detailed offline street maps: **Pune** (default), Mumbai, Chennai, Kolkata, Guwahati, Patna, Bhubaneswar, Surat, Ahmedabad, Hyderabad, Kochi, Dehradun, Srinagar. Each city has fixed geographic bounds (`MAP_BOUNDS`: north/south/east/west), and lat/lon is mapped linearly onto an 800×470 SVG coordinate space. The India overview is a schematic outline with clickable city pins. You can switch regions from the header dropdown, the sidebar links or the city pins.

### 7.3 Interactive map
- **Zoom**: + / − buttons and a % indicator (range 100%–800%). Mouse-wheel zoom stays centred on the cursor. Keyboard: `+`, `−`, `0` resets, arrow keys pan. Reset button.
- **Pan**: drag when zoomed in. A drag never counts as a click, so it won't drop a pin.
- Zoom works by changing the SVG `viewBox`. Markers, labels and line widths shrink by `1/zoom^0.85` so they stay readable. Zooming re-renders after a 140 ms pause in zooming.
- **Clipping**: the SVG is absolutely positioned inside an `overflow:hidden` container with `contain: layout paint`, so it never overflows the map card.
- **Click-to-place**: screen coordinates → SVG coordinates (`getScreenCTM().inverse()`) → lat/lon. Used to set the drone base, add avoid zones and pin incidents.
- **Scale bar**: picks a round distance (1/2/5 × 10ⁿ) for about 90 px at the current zoom. **Cursor readout** shows live latitude/longitude.
- **Legend**: base, request, planning-focus city, manual avoid zone, local incident report.
- **Map head actions**: ⌂ Set drone base, ＋ Avoid zone (500 m circle drawn at true scale), Clear zones.

### 7.4 Relief requests
- Form fields: requester name, contact, **delivery location** (offline autocomplete), supply type, payload (kg), priority, coordinates (auto-filled), **distance from base (auto-calculated)**.
- **Three ways to set the location:** (1) type a place name and choose from suggestions (shows type, city and distance from base), (2) **📍 Pick on map**: the form hides, you click the point, the form reopens with coordinates and the nearest named place filled in, (3) type `lat, lon`.
- **Distance from base** = Haversine straight-line distance from that city's configured drone base (or the city reference point, with a warning, if no base is set). A live **Delivery estimate** box shows coordinates, nearest place, distance, flight time and the proposed dispatch plan (number of sorties and drones, estimated completion) before saving. In the India overview, search covers all cities and the request is filed under the matching city.
- Moving the drone base later recalculates distances for that city's open (New) requests.
- Requests can be **cancelled** (New, or Assigned with nothing airborne). Planned sorties are cancelled and drones released.
- **Supply categories**: Water & food (one combined category), Medical supplies, Rescue equipment, Communication supplies, Other essential supplies.
- **Priority**: High / Medium / Low.
- **Statuses**: New → Assigned → In flight → Delivered (or Cancelled). Queue shows sorties done (e.g. `2/4 sorties`).
- Queue table with priority/status filters and per-row Select action. IDs look like `RQ-1234567`.

### 7.5 Mission planner
- A mission dropdown lists the region's requests sorted by **priority first (High → Medium → Low), then shorter estimated distance, then newest**. It defaults to the first open one.
- Shows selected drone, one-way distance, estimated round trip, battery/nominal range, and payload vs drone limit.
- Panel shows distance from base (straight line or planned route), per-sortie round trip and airborne time, payload (and kg delivered), dispatch plan (`N drones · M sorties`), estimated completion, and a **sortie board**.
- **Dispatch engine (multi-drone, multi-sortie)**:
  - A *sortie* = one round trip by one drone carrying ≤ its payload limit. If the payload is more than one drone can carry, it is split into several sorties.
  - Eligible drones: not committed to another open request, status Ready/Charging/Assigned, and the round trip fits: `tripPct = 200 × km / range ≤ 100 − 25` (must land with ≥ 25% battery).
  - **Earliest-finish greedy scheduling:** repeatedly give the next sortie to the drone that would *finish* it soonest, given its timeline. If its battery would drop below the 25% reserve, insert a recharge to 100% first (`(100 − battery) / chargeRate` minutes). Ties go to the larger-payload drone. Load per sortie = min(drone payload, remaining kg). Max 60 sorties.
  - Sortie time = `2 × km / cruiseSpeed × 60 + 4 min handling`. Drop time = start + 2 min + one-way flight time.
  - Example: 4.5 kg, 7.5 km, drones of 2 kg and 1 kg → 4 sorties across 2 drones with repeat trips and recharges, est. ~1 h 42 min, first drop ~13 min.
- **Workflow buttons:** **Dispatch N drones · M sorties** (locks the plan, logs each sortie in the backend as mission `RQ-…-S1`, `-S2`…), **Launch N ready sorties** (or per-sortie *Launch*), **Confirm complete** per sortie or **Confirm N airborne sorties complete**. A sortie can launch only when its drone is on the ground, it is that drone's next sortie, and battery − tripPct ≥ 25%. Otherwise it shows e.g. "X500-A charging · ready in ~15 min".
- On confirm: battery −= tripPct, kg delivered is updated, and the drone goes to its next sortie, Charging or Ready. When all sorties are done, the request is Delivered with a timestamp.
- **Estimated live tracking:** airborne sorties show phase (Outbound → Returning → Due at base) with countdowns and a progress bar, updated every second. A pulsing drone marker moves along the saved route (or straight line). Position is **estimated** from launch time + cruise speed, labelled "(est.)", because telemetry is not connected.
- Other buttons: **Find best route**, **Export route (GeoJSON)**. The saved route distance replaces the straight-line distance in the dispatch plan.

### 7.5a Per-drone shortest routes
- **Automatic on selection:** selecting a request runs A* once per distinct launch point (cached), so every drone gets its own shortest route, drawn in its colour (palette by fleet order). Identical paths are offset side by side. Ineligible drones are dashed/dimmed.
- **Launch points:** `drone.home = {lat, lon, region, label}` (optional, set from the fleet card by clicking the map). Without it the drone uses the city drone base. A drone stationed in another city is excluded.
- **Per-drone distance:** `missionKmFor(r, d)` = that drone's route length (or straight line from its launch point). The dispatch scheduler, launch check, progress and battery deduction use it; each sortie stores its `km` when dispatched.
- **Stored per request:** `r.droneRoutes = {droneId: {ok, from, points, distance, direct, expanded, grid, ms}}` plus `r.routeSig` (signature of base, zones, launch points and fleet); routes are recomputed only when the signature changes and the request is still New. *Recalculate drone routes* forces it (a dispatched plan only switches if every assigned drone can still fly the new route with the 25% reserve).
- **Panel and map:** *Shortest route for each drone* lists km, detour, time to drop, battery %, eligibility reason and the fastest drone; clicking a row highlights that route. The map summary shows the km range per drone. GeoJSON export has one LineString per drone; CSV has a `drone_routes_km` column.

### 7.6 Find best route (A\* planner)
- **Inputs**: the configured drone base (must be set on the map first), the request coordinates, and the region's manual avoid zones.
- **Grid**: a bounding box around start and end with a margin of max(0.008°, 18% of span). Cell size is `max(0.0015°, span×2/90)`, roughly 167 m for a typical city trip. Limits: span ≤ 2° and ≤ 12,000 cells, otherwise it returns a "too large" error.
- **Search**: A\* with an 8-neighbour grid. Each step costs its Haversine distance, and the heuristic is the Haversine distance to the goal (admissible). Uses a binary min-heap open list and a closed set, with a 30,000-iteration budget. Cells inside a zone (radius + 30 m buffer) are blocked, and each edge is sampled at 25/50/75% to check zone intersection.
- **Smoothing (line-of-sight / string pulling)**: from each anchor point, jump to the farthest later waypoint whose straight segment stays clear of every zone (sampled about every 20 m, with a 10 m buffer). With no zones this gives the direct line. With zones it gives a short path with few turn points.
- **Final validation**: every smoothed segment is checked against the zones again. If any check fails, the planner reports "no route" and never returns an unvalidated path.
- **Range check**: if the round trip is longer than the usable range after the reserve, the route is rejected with an explanation.
- **Shown on the map**: white-outlined teal route line with direction arrows, start (teal) and destination (amber) markers, and a dashed straight-line reference. The map zooms to fit the route automatically.
- **On-map summary**: one-way km, straight-line km, detour %, waypoints, zones checked, grid cells searched.
- **"Route engine · last run" panel**: algorithm, heuristic, grid dimensions and resolution, cells searched, raw vs smoothed distance, compute time (ms).
- **Example result**: Pune test run of 3.58 km straight line. Raw grid path 3.86 km. Smoothed to 3.58 km with no zones, or 3.80 km with one turn around a 500 m zone. About 30 ms.
- **GeoJSON export**: a FeatureCollection containing a LineString route with properties (request, drone, region, one-way km, straight-line km, zones checked, timestamp, algorithm, note) and the destination Point. It opens in QGIS or geojson.io.

### 7.7 Drone fleet & charging
- **Add fleet profile**: unique ID, make/model, battery %, nominal range (km), payload limit (kg), charging rate (%/min), **cruise speed (km/h, default 36)**. These are operator-entered values. A fresh install has no pre-made drones.
- Fleet cards show status dot, status, **current task** (e.g. `S2 of RQ-123 · outbound`, `2 sorties queued`), payload/range/speed, sorties flown, battery bar, and **Remove** (when not on a mission).
- **Manage drones & charge**: charging station modal. Several drones can charge at once. Battery rises by the charge rate every 10 s, and each session can be stopped. A drone with queued sorties returns to Assigned when charged. It updates the stored battery estimate only; it does not control a physical charger.
- **Connection-status panel**: backend mode (Local workflow / MAVLink read-only), physical link (heartbeat), telemetry state, and a refresh button.

### 7.8 Local incident reports
- Type: Flood / waterlogging, Landslide, Earthquake, Cyclone / severe wind, Fire, Extreme heat, Other.
- Severity: Unknown / Low / Moderate / Severe. Also area, optional description, optional map-pin coordinates.
- Reports show as red "!" markers and in a per-region list, and can be deleted.
- They are clearly labelled **unverified, browser-local, not transmitted to anyone, not official alerts**.

### 7.9 Dispatch readiness gates (safety panel)
- ✓ Payload within the drone limit · ✓ Round trip keeps a reserve · ✓ Human review before assignment
- ! Live airspace/weather/hazard checks not connected · ! A\* checks only manual 500 m circles
- Recent activity log: the last 30 events are stored and 5 are shown (assignments, route plans, exports, charging, etc.).

### 7.10 Other UX details
- Pick-on-map for both requests and incident reports (Esc cancels). All request pins shown on the map (colour = priority, grey = delivered), click a pin to open it.
- **Export CSV** (all requests with distance, route, sorties, drones, kg delivered), **Backup** (JSON of all data) and **Restore** (load a backup file, with confirmation).
- Toast notifications, modals (request, incident, charging, fleet), keyboard-accessible map and city pins, ARIA labels, `aria-live` regions.
- All user text goes through `esc()` (HTML escaping) before rendering, to prevent XSS.
- Responsive layout for laptop, tablet and phone widths.

## 8. Backend API (`server.py`)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/` or `/index.html` | Serves the dashboard |
| GET | `/api/health` | `{ok, service, mode, workflow_mode}` |
| GET | `/api/status` | Backend mode, hardware_connected, telemetry_available, message, recent missions |
| GET | `/api/telemetry` | Telemetry snapshot (read-only MAVLink mode) or "not connected" |
| GET | `/api/hardware/profile` | Reference hardware profile (X500 v2 / Pixhawk 6C / PX4, manufacturer figures ~18 min hover with no payload, ~1 kg max payload, source link) |
| GET | `/api/missions` | Mission records |
| GET | `/api/store` | All stored app keys |
| GET / PUT | `/api/store/{key}` | Key in allowlist: `drones, requests, incidents, events, zones, bases, region` |
| POST | `/api/missions/assign` | Body `{mission_id, drone_id, region}` → state `assigned` |
| POST | `/api/missions/start` | `assigned` → `in_flight` (drone_id must match) |
| POST | `/api/missions/complete` | `in_flight` → `completed` |
| OPTIONS | any | CORS preflight |

**Validation and security**
- Store key allowlist. Array keys must be lists of objects (≤ 10,000 items). Body size ≤ 2 MB.
- Parameterized SQL only (no string-built queries).
- Mission state machine enforced with HTTP 409 for invalid transitions or drone mismatch. Unknown routes return 404.
- Binds to loopback by default. Telemetry mode refuses non-loopback binding.
- Static file serving is restricted to the project folder.
- No arm, takeoff, navigation, land or RC-override endpoints exist. A test confirms `/api/vehicles/takeoff` returns 404.

**SQLite schema**
```sql
missions(mission_id TEXT PK, drone_id TEXT, region TEXT,
         state TEXT CHECK(state IN ('assigned','in_flight','completed')), updated_at TEXT)
events(id INTEGER PK AUTOINCREMENT, mission_id TEXT, action TEXT, detail TEXT, created_at TEXT)
app_store(key TEXT PK, value_json TEXT, updated_at TEXT)
```

## 9. MAVLink read-only adapter (`mavlink_readonly.py`)
- `MavlinkReadOnlyLink(endpoint, baud, heartbeat_timeout=10s)` runs in a background thread using `pymavlink.mavutil`.
- Reads: HEARTBEAT (vehicle type, flight mode, armed flag), GPS fix type and position, relative altitude, heading, battery percentage/voltage when reported.
- `snapshot()` returns the latest values plus freshness. If the heartbeat is stale, the link counts as disconnected.
- **Intentionally has no command methods.** Mission buttons always update workflow records only.
- Tested with a synthetic heartbeat, not yet with physical hardware.

## 10. Testing
- `test_server.py` contains 5 test groups, all passing:
  1. status/health/hardware profile responses (mode = `local`),
  2. SQLite store read/write plus input validation (bad keys, wrong shapes),
  3. mission state machine (valid transitions, 409 on invalid ones, drone mismatch),
  4. multi-sortie missions (`RQ-…-S1/S2/S3`) tracked independently, wrong-drone start rejected,
  5. unknown and vehicle-control routes are rejected (404).
- JS syntax check: extract the inline script and run `node --check`.
- Route planner verified with scripted DOM tests (with and without avoid zones), plus zoom in/out/reset and export.

## 11. Algorithms and formulas (quick reference)
- **Haversine distance**: `d = 2R·asin(√(sin²(Δφ/2) + cosφ₁·cosφ₂·sin²(Δλ/2)))`, R = 6371 km.
- **A\***: f(n) = g(n) + h(n). g = accumulated Haversine cost, h = Haversine distance to the goal (admissible, so the path is optimal on the grid).
- **Line-of-sight smoothing**: greedy farthest-visible-waypoint (string pulling).
- **Reachability**: a drone can serve a location only if one full-battery round trip uses ≤ 75% (`200 × km / range ≤ 75`).
- **Request ordering**: priority rank → distance → creation time.
- **Sortie battery**: `tripPct = 200 × km / range`. Launch allowed if `battery − tripPct ≥ 25`.
- **Dispatch schedule**: earliest-finish greedy over drone timelines with recharge insertion (see 7.5).
- **Lat/lon ↔ map** (city view): `x = 97.8 + (lon − west)/(east − west) × 604.3`, `y = (north − lat)/(north − south) × 470`.

## 12. Honest scope and limitations (keep these accurate)
- No physical drone is connected. Mission states are workflow records; nothing is flown or commanded.
- Battery, range, payload and charge rate are operator-entered estimates, not live telemetry. Charging updates an estimate only.
- The route planner is 2-D and avoids only operator-drawn circles. It has **no official airspace (DGCA DigitalSky) data, terrain, buildings, weather or wind model**. Routes are planning previews, not flight clearance.
- No live disaster alerts (that option was intentionally removed). NDMA SACHET and IMD feeds need agency credentials and are not integrated.
- Incident reports are unverified and stay in the browser. The app does not contact emergency services.
- Data is local to the machine/browser. There is no user login or authentication yet.
- A running preview or localhost is not a production deployment.

## 13. Future scope
- Integrate DGCA DigitalSky airspace zones, IMD weather and NDMA SACHET alerts (with credentials).
- Connect real hardware (X500 v2 / Pixhawk 6C / PX4) and validate telemetry. Add commands only behind authentication, allowlists, human confirmation and autopilot failsafes, running on a companion computer or ground station (MAVSDK).
- 3-D routing with terrain/elevation and wind-aware energy models. Multi-drone scheduling (vehicle routing problem).
- User accounts and roles, a multi-operator server database (PostgreSQL), HTTPS deployment.
- Mobile app for field volunteers. SMS/IVR request intake.

## 14. Key design decisions (useful for viva/review questions)
- **Vanilla JS, no build step**: plain files (HTML, CSS, JS and a generated data file), runs offline, easy to demo anywhere.
- **Offline embedded maps**: disaster areas often lack internet, and this respects OSM tile-usage policy. That's why there are no runtime tile calls.
- **Standard-library Python backend**: zero dependencies for the core features, easy to set up on lab machines.
- **SQLite + localStorage fallback**: data survives a reload, and the app still works without the server.
- **Read-only telemetry first**: a safety-first design; control commands need much stronger safeguards.
- **A\* + smoothing instead of plain A\***: grid A\* gives zig-zag paths, and smoothing produces realistic, shorter straight legs while still respecting avoid zones.
- **Earliest-finish greedy dispatch**: simple, explainable and fast. It minimises time-to-completion well in practice and naturally uses all free drones in parallel before scheduling repeat trips. An exact optimum would be a bin-packing/scheduling problem (NP-hard).
- **One backend mission per sortie**: reuses the existing state machine unchanged and gives an audit trail per trip.
- **Crew-confirmed launch/complete + estimated tracking**: mirrors real dispatch practice, where field crews report status. Positions are marked as estimates until telemetry is connected.
- **Offline place index instead of a geocoding API**: works without internet in disaster zones and respects OSM Nominatim usage policy.

## 15. Instructions for an AI assistant reading this
- The code lives in `index.html`, `styles.css`, `app.js` (frontend logic), `map_data.js` (large base64 map data you should not reprint), `server.py`, `mavlink_readonly.py` and `test_server.py`.
- Keep the existing fonts, colour scheme and layout. Use the word "drone", not "aircraft". "Water & food" stays one supply category.
- Do not add external map tiles, geocoding or live-alert polling. Keep "© OpenStreetMap contributors" attribution.
- Do not describe the app as "just a simulator". Also do not claim it controls real drones, receives live alerts, guarantees safe routes or contacts emergency services.
- When changing the backend, keep the store-key allowlist, parameterized SQL, the mission state machine and the no-flight-command policy, and run `python -m unittest -v test_server`.

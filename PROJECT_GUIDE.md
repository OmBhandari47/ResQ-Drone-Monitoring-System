# ResQ Logistics — Relief Coordination

Pune-first drone delivery planning dashboard with an India overview and city-level maps. The map covers Pune, Mumbai, Chennai, Kolkata, Guwahati, Patna, Bhubaneswar, Surat, Ahmedabad, Hyderabad, Kochi, Dehradun and Srinagar. These are planning-focus locations—not a ranked list of India's most disaster-prone cities, current incidents or official high-risk boundaries.

## Map behavior

- Pune is the default response zone and appears in Regional Coverage and the India overview.
- The India overview marks all supported cities. Select a marker or city from the region menu to open its city-level detail map.
- The dashboard does not request third-party map tiles or use OpenStreetMap volunteer tile servers. It works without external basemap access.
- Detailed offline street maps are embedded for Pune, Mumbai, Chennai, Kolkata, Guwahati, Patna, Bhubaneswar, Surat, Ahmedabad, Hyderabad, Kochi, Dehradun and Srinagar. They show OpenStreetMap road geometry, locally available waterways/parks and neighborhood or road labels, with visible OpenStreetMap attribution. Coverage density varies with local mapped data. These are static map backgrounds—not turn-by-turn navigation, current hazard maps or verified drone corridors.
- Location search is fully offline: an embedded place index (localities, hospitals, clinics, schools, colleges, police/fire stations, railway/bus stations) extracted once from OpenStreetMap for each city's map bounds. No geocoding service or tile server is called at runtime. The index was built with `tools/build_place_index.py` (sequential per-city Overpass queries; © OpenStreetMap contributors, ODbL).
- City planning markers are not live incident reports, official risk rankings, airspace restrictions or current hazard polygons.

NDMA's urban-flooding material discusses past events in multiple Indian cities including Mumbai, Chennai, Kolkata, Guwahati, Ahmedabad, Hyderabad and Surat. NDMA publishes national flood hazard atlases, and identifies broad landslide-vulnerable regions including Himalayan, Northeast and Western Ghats areas. The city pins are planning references based on these broad contexts, not a live or ranked risk product. Consult current district/local official sources before operational decisions.

Sources: <https://ndma.gov.in/Natural-Hazards/Urban-Floods> · <https://ndma.gov.in/flood-hazard-atlases> · <https://ndma.gov.in/Natural-Hazards/Landslide> · OpenStreetMap attribution: <https://www.openstreetmap.org/copyright>.

## Implemented features

- Pune as the default map and launch-planning reference; India city overview and individual city views.
- Offline city map with click-to-place request coordinates, click-to-set drone base, manual avoid zones, and detailed embedded Pune coverage.
- Add/remove user-entered 500 m circular avoid zones per city.
- A* grid route preview between the configured drone base and request. It avoids only the circles entered by the operator, then validates the simplified route segments against those same circles. It is not connected to official no-fly or hazard data.
- **Find best route** draws the result directly on the map: the planned path (with start/destination markers), a dashed straight-line reference, and an on-map summary showing one-way distance, detour versus straight line, waypoint count and grid cells searched. The map automatically zooms to fit the route.
- Route post-processing uses line-of-sight smoothing (string pulling): grid waypoints are removed wherever a straight segment stays clear of every avoid circle (sampled every ~20 m). With no zones this collapses to the direct line; with zones it produces the shortest grid-derived path with few turn points.
- "Route engine · last run" panel shows algorithm, heuristic, grid size/resolution, cells searched, raw vs smoothed distance and compute time.
- **Export route (GeoJSON)** downloads the planned path and destination as a GeoJSON FeatureCollection (opens in QGIS, geojson.io and similar tools).
- Map controls: + / − buttons, mouse-wheel zoom (anchored at the cursor), drag to pan when zoomed, keyboard (+, −, arrow keys, 0 to reset) and a Reset button. Zoom range 100–800%; markers and labels keep a readable size when zoomed. A dynamic scale bar and cursor latitude/longitude readout are shown in the corner. The map SVG is clipped to its container so it never draws outside the map card, and manual avoid circles are drawn at their real 500 m radius.
- **Automatic distance from base:** in the request form, type a place (autocomplete from the offline index), click **📍 Pick on map**, or type coordinates. Latitude/longitude and the straight-line distance from that city's drone base fill in automatically, and a live *Delivery estimate* box shows the nearest named place, flight time and the proposed dispatch plan. Moving the base later recalculates distances for open requests.
- **Multi-drone / multi-sortie dispatch:** if the payload is more than one drone can carry, it is split into sorties (one round trip each, at most that drone's payload limit). Sorties are spread across all free, capable drones with an earliest-finish greedy schedule. If one drone has to make repeat trips and its battery would fall below the 25% landing reserve, the plan adds a recharge to 100% first. The plan shows each sortie's drone, load, launch/drop time offsets, recharge time and battery on landing.
- **Per-drone shortest routes (automatic):** when a relief request is selected, the A* planner runs automatically and draws the shortest route from each drone's launch point to the delivery point, one colour per drone. Drones sharing a launch point are drawn side by side; drones that cannot fly the request (range/reserve, busy, other city, blocked by zones) are dashed and dimmed. A *Shortest route for each drone* panel lists one-way distance, detour, time to drop, battery use and the reason a drone is not eligible, and names the fastest drone. Click a drone to highlight its route. Routes are re-planned automatically when the base, an avoid zone, a drone launch point or the fleet changes (dispatched plans are kept stable).
- **Drone launch points:** each fleet card has *Set launch point* (click the city map) and *Use city base*. A drone with its own launch point is routed and scheduled from there; its distance, battery use and timings in the dispatch plan use its own route. Live (estimated) markers follow each drone's own route in its colour. GeoJSON export contains every drone's route.
- **Sortie board:** after dispatch, each sortie is launched when the crew has loaded it and confirmed when the drone is back. Every sortie is logged in the backend as its own mission (`RQ-…-S1`, `-S2`, …) through assigned → in_flight → completed. A drone carries out its sorties in order, and a sortie can only launch when its drone is on the ground with enough battery.
- **Live tracking (estimated):** airborne sorties show their phase (outbound / returning / due at base) and a progress bar. A pulsing drone marker moves along the saved route, or the straight line if no route was planned. Position is estimated from launch time and the drone's cruise speed, because no telemetry is connected.
- Relief requests with requester, callback, location, supply category, payload, urgency and auto-calculated distance. Water and food share one category. Requests can be cancelled (assigned drones are released).
- Fleet profiles with payload limit, range, cruise speed, battery estimate, charging rate, status, current task and sorties flown. Profiles can be removed when not on a mission. Fresh installs do not invent vehicle records.
- Request workflow: New → Assigned → In flight → Delivered (or Cancelled), with partial delivery progress (kg delivered, sorties done). Recent activity log. Launch/confirm actions are coordinator records, not commands sent to a drone.
- Queue filters, CSV request export, JSON backup **and restore**, all request pins shown on the map (colour by priority, click to open), browser-local persistence and responsive layout.

## How route planning works—and its limits

New installs now start without fabricated drone profiles or relief requests. The operator creates fleet profiles from actual hardware documentation; entered battery/range/payload/charge-rate values are explicitly estimates until an instrumented telemetry link is verified. The client-side A* search uses a bounded geographic grid (rejecting spans over two coordinate degrees), great-circle distance for edge costs/heuristic, eight-way neighbor expansion, operator-entered circular exclusion zones, a bounded search budget, line-of-sight path smoothing and a final segment-vs-zone check. It reports “no route” rather than returning a candidate when it cannot find/validate a grid route. The grid resolution is approximate and a route can be longer than the direct distance.

A* is a general path-search method, not a guarantee of error-free or safe flight. The current planner has no official airspace/no-fly dataset, terrain/elevation, obstacles, weather, wind, obstacle clearance, dynamic hazards, detection-and-avoid system or drone performance model. The displayed origin is the user-configured base; confirm it is a real approved launch site. A 500 m circle is only a manual planning constraint. Do not use the route preview as flight guidance, permission or dispatch authorization. Production routing needs authoritative current geospatial constraints, drone-specific energy and altitude models, robust 3-D planning, failsafe behavior and qualified human review.

## Scope and limitations

The dashboard stores request, incident, zone, base and fleet-profile data in browser local storage; those records are not shared across operators. Mission workflow state is stored in the local SQLite database by the Python backend. Incident reports can be entered with disaster type, observed severity, area, optional description and map-pin coordinates. They appear as local map markers (when coordinates are supplied) and in a region-specific list; reports can be deleted. They are unverified, are not sent to responders, and are not official/live alerts. Fleet battery/range/payload figures are operator-entered estimates unless a verified telemetry connection is active. The app does not contact emergency services, monitor live incidents or issue flight commands. No external map tiles or address-search service are requested; regional views are local static planning maps.

## Local backend (local mode)

A Python standard-library backend is included in `server.py`. Run `./run_local.sh` on macOS/Linux or `run_local.bat` on Windows (alternatively `python3 server.py` / `py server.py`) and open `http://127.0.0.1:8000/`. It stores app state in `resq_local.sqlite3`; browser local storage is also retained as a local fallback. The default bind is loopback only. Core local mode needs only Python. Optional `pymavlink` from `requirements.txt` is required only for read-only telemetry. Do not expose a hardware-connected backend outside loopback.

The frontend synchronizes fleet profiles, requests, incidents, activity events, map zones, bases and region selection to the same-origin `/api/store` SQLite key/value API. API inputs use a key allowlist, JSON shape/size checks, and parameterized SQLite. Mission workflow transitions (`assigned` → `in_flight` → `completed`) are also persisted and state-checked. `/api/health`, `/api/status`, `/api/telemetry`, `/api/missions`, `/api/hardware/profile` and `/api/store` provide service and data endpoints. Fresh installs contain no invented vehicles or relief requests. “Add drone” requires a make/model and operator-entered battery estimate, nominal range, payload limit and charge-rate assumption; these are not measured telemetry. “Manage drones & charge” starts one estimated charging session for the lowest-battery eligible vehicle, updates it automatically, and permits stopping it. It does not charge a physical battery or control a charger.

The Drone fleet section has a connection-status panel with backend mode, physical-link state and telemetry state. `mavlink_readonly.py` can receive live telemetry from a compatible autopilot over a local serial/UDP endpoint after the actual hardware is confirmed. It reads heartbeat, flight mode/armed flag, GPS position/fix, relative altitude, heading and battery when reported. It provides **no arm, takeoff, navigation, mission-upload, land, RC override or other flight-control methods**; mission buttons continue to update local workflow records only. This adapter has been syntax-checked and tested with a synthetic heartbeat, not physical hardware. Treat stale/missing heartbeat as disconnected. To configure read-only MAVLink, install `python -m pip install -r requirements.txt`, confirm the controller's endpoint/baud/message stream, then set `RESQ_VEHICLE_MODE=mavlink-readonly`, `RESQ_MAVLINK_ENDPOINT` (e.g. `/dev/ttyACM0` on Linux or a confirmed COM port on Windows), and `RESQ_MAVLINK_BAUD` before starting. The backend refuses non-loopback bind in this mode. A reference candidate profile is available at `/api/hardware/profile`; it is not a purchased or selected vehicle.

A reference software/hardware target proposed for future bench testing is the Holybro PX4 Development Kit X500 v2 with Pixhawk 6C running PX4, using local USB/serial MAVLink. The manufacturer lists about 18 minutes hover without added payload and ~1 kg maximum payload in stated test conditions; see <https://docs.holybro.com/drone-development-kit/px4-development-kit-x500v2>. This is a development platform for small payload demonstrations, not a heavy-lift operational relief drone. Confirm exact kit revision, firmware, payload, battery, applicable radio/airspace rules and field conditions before any purchase/use.

## Connecting a real drone later

The exact integration depends on drone make/model and flight-controller firmware. A common supported-autopilot design is:

`Flight controller — MAVLink — companion computer / telemetry radio — authenticated backend — dashboard`

This requires selecting the actual drone/autopilot and link, implementing and reviewing a vehicle-specific adapter, user authentication/authorization, encrypted transport, command allowlists, freshness/health checks, audit logging, and explicit human confirmation. Begin with read-only telemetry and bench tests: heartbeat, GPS fix/location, battery, flight mode, health, link quality and timestamp. Run MAVLink/MAVSDK or the vendor SDK on a companion computer or ground station, not in the browser. Treat stale telemetry as offline. Keep geofence, return-to-home, lost-link and low-battery failsafes on the autopilot and preserve manual pilot override. Do not expose MAVLink ports or credentials publicly. The current backend does not issue flight commands.

ArduPilot documents companion-computer integration and MAVLink telemetry; MAVSDK describes telemetry subscriptions and mission upload: <https://ardupilot.org/dev/docs/companion-computers.html> · <https://ardupilot.org/dev/docs/mavlink-basics.html> · <https://mavsdk.mavlink.io/main/en/cpp/guide/telemetry.html> · <https://mavsdk.mavlink.io/v1.4/en/cpp/guide/missions.html>.

## Production readiness

For multi-user operations, add authenticated roles, a server-side API, shared geospatial storage (e.g., PostgreSQL/PostGIS), audit events, secure telemetry ingestion, monitoring, backups, privacy controls and security testing. Use authoritative timestamped airspace/hazard/weather data and fail closed if required data is missing or stale. Validate routing against controlled flight-test data. Real drone use requires applicable aviation/local approvals, qualified supervision, field testing and a tested contingency plan.

## Verification

Run `python -m unittest -v test_server` to exercise the API profile/status, SQLite store, input validation, mission-state transitions and rejection of unknown vehicle-control routes. The JavaScript can be syntax-checked by extracting the inline script and running `node --check`; Python files can be checked with `python -m py_compile server.py mavlink_readonly.py test_server.py`. A synthetic MAVLink heartbeat test verifies the read-only receiver path, but no real aircraft or charger is available in this workspace.

## Useful test cases

- Pune is visible in the city list and India overview; switching cities works without third-party tile requests.
- Invalid coordinates, negative distance/payload and missing requester fields are rejected.
- A* returns a route that avoids each manually entered circle, or reports no route; altered zones force a fresh calculation.
- Large planning areas hit a bounded-search guard instead of freezing the page.
- Payload and nominal reserve checks reject fleet profiles that do not meet their configured estimates.
- Confirming a sortie deducts that round trip's battery estimate. The drone moves to Charging, or straight to its next sortie if its battery allows. No real battery telemetry is implied.
- “Manage drones & charge” starts charging the lowest-battery drone on the ground. Several drones can charge at once, and each can be stopped.
- Fresh browser storage shows no invented seed requests or drone profiles; adding a fleet profile requires operator-entered hardware values.
- CSV/JSON exports preserve the current local queue/fleet/log data.

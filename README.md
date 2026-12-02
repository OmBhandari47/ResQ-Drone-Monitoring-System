# ResQ: Real-Time Drone Monitoring System for Disaster Management Trainings

ResQ is an **offline web application** for planning and monitoring **multi-drone relief deliveries** during disaster management training. A coordinator enters a relief request, and ResQ:

- works out the distance;
- checks which drones can make the trip while keeping a battery reserve;
- splits heavy loads across drones;
- draws the **shortest route for every drone** around danger zones;
- tracks every trip live.

It all runs on one laptop, with no internet connection.

![Shortest route for each drone around an avoid zone (Pune)](screenshots/drone_routes.jpg)

---

## Why

During floods and landslides, roads in Indian cities are often cut off, and small urgent loads (medicines, water and food, radios) have to reach specific places quickly. Coordinators must decide fast:

- Can this drone reach the place **and come back** with charge to spare?
- The load is heavier than one drone can carry. **How should it be split?**
- Does the route **stay clear of unsafe areas**?

These decisions are rarely practised. Many map tools also need internet, which often fails during a disaster. ResQ gives trainees one offline tool to practise them.

## Features

- **Relief requests with automatic distance**
  - Search an offline index of about **11,600 places**, pick a point on the map, or type coordinates.
  - The distance from the drone base is calculated automatically (Haversine formula).
- **Battery-safe dispatch**
  - A drone is used only if the round trip leaves a **25% battery reserve**.
  - Heavy loads are split into **sorties** across drones by an earliest-finish greedy scheduler.
  - Recharge breaks are added automatically.
- **Shortest route for every drone**
  - Selecting a request runs an **A\*** search with line-of-sight smoothing for each drone's launch point.
  - Each drone's route is drawn in its own colour around operator-marked 500 m avoid zones, then re-validated.
  - The fastest drone is highlighted.
- **Drone launch points:** each drone can fly from the city base or from its own launch point.
- **Live sortie board:** countdowns, progress bars and moving drone markers on the map. Positions are estimates.
- **Offline maps:** OpenStreetMap street maps of **13 Indian cities** plus an India overview.
  - Cities: Pune, Mumbai, Chennai, Kolkata, Guwahati, Patna, Bhubaneswar, Surat, Ahmedabad, Hyderabad, Kochi, Dehradun and Srinagar.
- **Fleet and charging:** drone profiles (payload, range, speed, battery, charge rate) and a charging estimator.
- **Records:** local incident reports, activity log, CSV export, GeoJSON route export, and JSON backup and restore.

| Request form with auto distance | Live sortie board |
|---|---|
| ![Request form](screenshots/request_form.jpg) | ![Sortie board](screenshots/sortie_board.jpg) |

## Tech stack

| Part | Technology |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript, SVG (single file, no build step) |
| Maps and place search | OpenStreetMap data extracted once with the Overpass API and embedded for offline use |
| Algorithms | Haversine distance, A\* (8-neighbour grid, Haversine heuristic, binary heap), line-of-sight smoothing, earliest-finish greedy scheduling |
| Backend | Python 3 standard library (`http.server`): REST API, input validation, mission state machine |
| Database | SQLite (`missions`, `events`, `app_store`) with parameterised queries |
| Drone telemetry (optional) | `pymavlink`: **read-only** MAVLink for PX4 autopilots, with no flight commands |
| Testing | Python `unittest`, scripted end-to-end tests, headless Chromium |

## Architecture

```
Browser (index.html)
  UI · offline SVG maps · place search · A* planner · sortie scheduler · live board · localStorage
        │  JSON over HTTP (same origin)
        ▼
Python server (server.py)
  serves the page · REST API · validation · mission state machine (assigned → in_flight → completed)
        │
        ▼
SQLite (resq_local.sqlite3)   ·   optional read-only MAVLink thread → PX4 flight controller
```

## How to run

You need **Python 3**. Nothing else is required for the core features.

```bash
git clone https://github.com/YOUR-USERNAME/ResQ-Drone-Monitoring-System.git
cd ResQ-Drone-Monitoring-System
python server.py          # Windows: py server.py, or double-click run_local.bat
```

Open **http://127.0.0.1:8000/** in a browser. The SQLite database is created automatically.

**Quick demo**

1. Open the **Pune** map and click **⌂ Set drone base**.
2. Click **+ Add drone** and add two or three drones.
3. Click **Create relief request**, type a place (e.g. *Katraj*), and enter a weight and a priority.
4. Select the request. The shortest route for every drone is drawn, along with the dispatch plan.
5. Optional: click **+ Avoid zone** on the route and watch the routes re-plan around it.
6. Click **Dispatch**, then **Launch**, then **Confirm complete**.

**Run the tests**

```bash
python -m unittest -v test_server
```

**Optional read-only telemetry**

```bash
pip install -r requirements.txt
# then set RESQ_VEHICLE_MODE=mavlink-readonly and RESQ_MAVLINK_ENDPOINT (e.g. COM5 or /dev/ttyACM0) before starting
```

## API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health`, `/api/status` | Service health and backend mode |
| GET | `/api/telemetry` | Telemetry snapshot (read-only) or "not connected" |
| GET | `/api/missions` | Mission records |
| GET / PUT | `/api/store/{key}` | App data (allow-listed keys only) |
| POST | `/api/missions/assign` · `/start` · `/complete` | Mission state machine (HTTP 409 on invalid moves) |

**Security:**

- The server binds to loopback by default.
- Store keys are allow-listed.
- Request bodies are limited to 2 MB.
- All queries are parameterised.
- All output is HTML-escaped.
- There are **no** arm, take-off or land endpoints.

## Results

- **Route planning:** valid routes in **99.8% of 1,170 benchmark trips** across 13 cities, with a median planning time of **0.4–2.1 ms**.
- **Smoothing:** routes were **3–7.8% shorter** than the raw A\* grid path.
- **Load splitting:** loads up to **40 kg** were split into 35 sorties in **under 0.1 ms**.
- **Testing:** all **5 unit-test groups** and **20 end-to-end test cases** pass, and 6 defects found during testing were fixed.

## Project structure

```
index.html              Whole frontend (UI, logic, embedded offline maps and place index)
server.py               Python REST API + SQLite storage
mavlink_readonly.py     Optional read-only MAVLink telemetry receiver
test_server.py          Backend unit tests
tools/                  One-time builder for the offline place index (OpenStreetMap Overpass)
screenshots/            Images used in this README
PROJECT_GUIDE.md        Setup, features, API and limitations
PROJECT_CONTEXT.md      Full technical description of the project
run_local.sh / .bat     Start scripts
```

## Limitations

- **ResQ plans and monitors sorties; it does not fly or control real drones.** Launch and Confirm are coordinator records.
- Battery, range and payload values are operator-entered estimates, and drone positions are estimated from launch time and speed.
- Routing is 2-D and avoids only operator-marked zones. It has no official airspace (DGCA DigitalSky), terrain, weather or wind data. **Routes are planning previews, not flight clearance.**
- There are no live disaster alerts. Incident reports are unverified and stay on the local machine.
- There is no user login yet, and data is stored on one machine.

## Future work

- Integrate DGCA DigitalSky airspace zones, IMD weather and NDMA alerts (requires credentials).
- Run telemetry trials on a Holybro X500 v2, Pixhawk 6C and PX4 setup.
- Add terrain- and wind-aware routing, user accounts, a shared database and scored training scenarios.

## Team

- **Om Bhandari:** system architecture, dispatch engine, A\* route planner, integration and testing
- **Sahil Lagad:** backend server, SQLite database, REST API, MAVLink module, unit tests, documentation
- **Amol Dodmani:** offline maps, place index, SVG map renderer and map interactions

**Guide:** Dr. Hyder Ali Hingoliwala, Department of Computer Science & Engineering, MIT School of Computing, MIT Art, Design and Technology University, Pune (2026–27)

## Acknowledgements

Map and place data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the Open Database License (ODbL).

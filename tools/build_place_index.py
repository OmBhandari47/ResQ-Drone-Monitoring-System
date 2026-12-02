"""Build the offline place index (GAZETTEER) used by the request form's location search.

Run once, offline use afterwards:  python tools/build_place_index.py > place_index.json
It reads each city's MAP_BOUNDS from index.html and queries the OpenStreetMap Overpass API
sequentially (one city at a time, with retries) for named localities and key facilities.
Output format per city: [name, lat, lon, kind]. Data © OpenStreetMap contributors (ODbL).
The dashboard itself never calls Overpass or any geocoder at runtime.
"""
import json, math, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

ENDPOINT = "https://overpass-api.de/api/interpreter"
USER_AGENT = "ResQ-Logistics/1.0 (offline place index build)"
PRIORITY = {"suburb": 0, "neighbourhood": 0, "quarter": 0, "town": 0, "village": 1, "locality": 1, "hospital": 1,
            "station": 1, "airport": 1, "fire_station": 1, "police": 2, "college": 2, "university": 2,
            "bus_station": 2, "community_centre": 2, "clinic": 3, "school": 3, "hamlet": 3}
MAX_PER_CITY = 1400


def query(b):
    bb = f"({b['south']},{b['west']},{b['north']},{b['east']})"
    return f"""[out:json][timeout:120];
(
 node["place"~"^(suburb|neighbourhood|quarter|village|locality|hamlet|town)$"]["name"]{bb};
 nwr["amenity"~"^(hospital|clinic|school|college|university|fire_station|police|community_centre|bus_station)$"]["name"]{bb};
 nwr["railway"="station"]["name"]{bb};
 nwr["aeroway"="aerodrome"]["name"]{bb};
);
out center tags;"""


def fetch(b):
    for attempt in range(4):
        try:
            data = urllib.parse.urlencode({"data": query(b)}).encode()
            req = urllib.request.Request(ENDPOINT, data=data, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
            return json.loads(urllib.request.urlopen(req, timeout=200).read())["elements"]
        except Exception as exc:  # Overpass often answers 502/429 under load
            print(f"  retry {attempt + 1}: {exc}", file=sys.stderr)
            time.sleep(20 * (attempt + 1))
    raise RuntimeError("Overpass request failed")


def km(a, b):
    return math.hypot((a[1] - b[1]) * 111, (a[2] - b[2]) * 111 * math.cos(math.radians(a[1])))


def clean(elements, b):
    rows = []
    for e in elements:
        t = e.get("tags", {})
        name = re.sub(r"\s+", " ", (t.get("name:en") or t.get("name") or "")).strip(" ,")
        lat = e.get("lat") or (e.get("center") or {}).get("lat")
        lon = e.get("lon") or (e.get("center") or {}).get("lon")
        if not name or lat is None or not (2 <= len(name) <= 60) or name.isdigit():
            continue
        if re.match(r"^[A-Za-z]+\d+$", name) or re.search(r"(?i)^test|unnamed", name):
            continue
        if not (b["south"] <= lat <= b["north"] and b["west"] <= lon <= b["east"]):
            continue
        kind = t.get("place") or t.get("amenity") or ("station" if t.get("railway") else "airport")
        rows.append([name.title() if name == name.lower() else name, round(lat, 5), round(lon, 5), kind])
    rows.sort(key=lambda r: (PRIORITY.get(r[3], 4), r[0]))
    kept = []
    for r in rows:  # drop duplicates of the same name within 1.5 km
        if not any(k[0].lower() == r[0].lower() and km(k, r) < 1.5 for k in kept):
            kept.append(r)
    return kept[:MAX_PER_CITY]


def main():
    html = (Path(__file__).resolve().parent.parent / "index.html").read_text(encoding="utf-8")
    bounds = json.loads(re.search(r"const MAP_BOUNDS=(\{.*?\}\});", html).group(1))
    index = {}
    for city, b in bounds.items():
        print(f"{city}…", file=sys.stderr)
        index[city] = clean(fetch(b), b)
        print(f"  {len(index[city])} places", file=sys.stderr)
        time.sleep(5)  # be polite to the public Overpass server
    json.dump(index, sys.stdout, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()

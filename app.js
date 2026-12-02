(() => {
  "use strict";
  if (!window.RESQ_MAP_DATA) {
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<p style="margin:0;padding:14px 18px;background:#fdecec;color:#8a1f1f;font:600 14px/1.4 system-ui,sans-serif">map_data.js did not load, so the offline maps and place search are unavailable. Keep index.html, styles.css, map_data.js and app.js in the same folder.</p>',
    );
    return;
  }
  const { PUNE_DETAIL, DETAIL_MAPS, MAP_BOUNDS, GAZETTEER } = window.RESQ_MAP_DATA;
  const REGIONS = [
    {
      id: "pune",
      name: "Pune, Maharashtra",
      lat: 18.5204,
      lon: 73.8567,
      zoom: 11,
      type: "Urban response hub",
      about: "Pune · urban response planning focus",
    },
    {
      id: "india",
      name: "India · response city overview",
      lat: 22.7,
      lon: 80.5,
      zoom: 5,
      type: "National planning overview",
      about: "Selected disaster-planning cities across India",
    },
    {
      id: "mumbai",
      name: "Mumbai, Maharashtra",
      lat: 19.076,
      lon: 72.8777,
      zoom: 11,
      type: "Urban flooding / coastal exposure",
      about: "Mumbai · urban flood planning focus",
    },
    {
      id: "chennai",
      name: "Chennai, Tamil Nadu",
      lat: 13.0827,
      lon: 80.2707,
      zoom: 11,
      type: "Urban flooding / coastal exposure",
      about: "Chennai · urban flood planning focus",
    },
    {
      id: "kolkata",
      name: "Kolkata, West Bengal",
      lat: 22.5726,
      lon: 88.3639,
      zoom: 11,
      type: "Urban flooding planning focus",
      about: "Kolkata · urban flood planning focus",
    },
    {
      id: "guwahati",
      name: "Guwahati, Assam",
      lat: 26.1445,
      lon: 91.7362,
      zoom: 11,
      type: "Urban flooding / Northeast exposure",
      about: "Guwahati · flood and Northeast planning focus",
    },
    {
      id: "patna",
      name: "Patna, Bihar",
      lat: 25.5941,
      lon: 85.1376,
      zoom: 11,
      type: "Flood planning focus",
      about: "Patna · flood planning focus",
    },
    {
      id: "bhubaneswar",
      name: "Bhubaneswar, Odisha",
      lat: 20.2961,
      lon: 85.8245,
      zoom: 11,
      type: "Coastal cyclone / flooding planning focus",
      about: "Bhubaneswar · Odisha coastal response planning",
    },
    {
      id: "surat",
      name: "Surat, Gujarat",
      lat: 21.1702,
      lon: 72.8311,
      zoom: 11,
      type: "Urban flooding planning focus",
      about: "Surat · urban flood planning focus",
    },
    {
      id: "ahmedabad",
      name: "Ahmedabad, Gujarat",
      lat: 23.0225,
      lon: 72.5714,
      zoom: 11,
      type: "Urban flooding planning focus",
      about: "Ahmedabad · urban flood planning focus",
    },
    {
      id: "hyderabad",
      name: "Hyderabad, Telangana",
      lat: 17.385,
      lon: 78.4867,
      zoom: 11,
      type: "Urban flooding planning focus",
      about: "Hyderabad · urban flood planning focus",
    },
    {
      id: "kochi",
      name: "Kochi, Kerala",
      lat: 9.9312,
      lon: 76.2673,
      zoom: 11,
      type: "Flood / coastal planning focus",
      about: "Kochi · Kerala flood planning focus",
    },
    {
      id: "dehradun",
      name: "Dehradun, Uttarakhand",
      lat: 30.3165,
      lon: 78.0322,
      zoom: 11,
      type: "Himalayan flood / landslide planning focus",
      about: "Dehradun · Himalayan flood and landslide planning focus",
    },
    {
      id: "srinagar",
      name: "Srinagar, Jammu & Kashmir",
      lat: 34.0837,
      lon: 74.7973,
      zoom: 11,
      type: "Flood / seismic planning focus",
      about: "Srinagar · flood and seismic planning focus",
    },
  ];
  const DEFAULT_DRONES = [];
  const seed = [];
  const store = {
    pending: {},
    read(k, f) {
      try {
        const v = JSON.parse(localStorage.getItem("resq_" + k));
        return v ?? f;
      } catch {
        return f;
      }
    },
    save(k, v) {
      let packed;
      try {
        packed = JSON.stringify(v);
        localStorage.setItem("resq_" + k, packed);
      } catch {
        return;
      }
      if (location.protocol === "http:" || location.protocol === "https:") {
        this.pending[k] = (this.pending[k] || Promise.resolve())
          .then(() =>
            fetch("/api/store/" + encodeURIComponent(k), {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ value: v }),
            }),
          )
          .catch(() => {});
      }
    },
  };
  let mapZoom = 1,
    mapCenterX = 400,
    mapCenterY = 235;
  let incidents = store.read("incidents", []),
    drones = store
      .read("drones", DEFAULT_DRONES)
      .filter(
        (d) =>
          !(
            ["RQ-01", "RQ-02", "RQ-03", "RQ-04", "RQ-05"].includes(d.id) &&
            ["Swift · Multirotor", "Hawk · Heavy lift", "Kestrel · Long range"].includes(d.model)
          ),
      ),
    requests = store.read("requests", seed).filter((r) => !["RQ-1001", "RQ-1002", "RQ-1003"].includes(r.id)),
    events = store.read("events", []),
    selectedId = null,
    region = REGIONS[0],
    map = null,
    markers = [],
    routeLine = null,
    plannedRoute = null,
    baseMarker = null,
    destMarker = null,
    chargingTimer = null,
    zoneMode = false,
    noFlyZones = store.read("zones", []),
    zoneLayers = [],
    bases = store.read("bases", {}),
    baseMode = false;
  const $ = (id) => document.getElementById(id);
  function toast(t) {
    const x = $("toast");
    x.textContent = t;
    x.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => x.classList.remove("show"), 3800);
  }
  function esc(s) {
    return String(s).replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  }
  function dist(a, b, c, d) {
    const R = 6371,
      p = Math.PI / 180,
      dp = (c - a) * p,
      dl = (d - b) * p,
      h = Math.sin(dp / 2) ** 2 + Math.cos(a * p) * Math.cos(c * p) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function currentRegion() {
    return REGIONS.find((r) => r.id === region.id) || REGIONS[0];
  }
  function baseFor(r = region) {
    return bases[r.id] || { lat: r.lat, lon: r.lon, configured: false };
  }
  function initRegions() {
    $("regionSelect").innerHTML = REGIONS.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join(
      "",
    );
    $("regionNav").innerHTML = REGIONS.filter((r) => r.id !== "india")
      .map(
        (r) =>
          `<div class="nav region-link" data-region="${r.id}"><span class="ico">⌖</span><span>${esc(r.name.split(",")[0])}</span></div>`,
      )
      .join("");
    $("regionSelect").value = region.id;
  }
  function mapViewBox() {
    const w = 800 / mapZoom,
      h = 470 / mapZoom;
    return `${(mapCenterX - w / 2).toFixed(2)} ${(mapCenterY - h / 2).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`;
  }
  function setMapZoom(value) {
    mapZoom = Math.max(1, Math.min(8, value));
    const w = 800 / mapZoom,
      h = 470 / mapZoom;
    mapCenterX = Math.max(w / 2, Math.min(800 - w / 2, mapCenterX));
    mapCenterY = Math.max(h / 2, Math.min(470 - h / 2, mapCenterY));
    applyMapView();
  }
  function svgToLatLon(p) {
    if (!p || p.x < 0 || p.x > 800 || p.y < 0 || p.y > 470) return null;
    if (region.id !== "india") {
      const ox = (p.x - 97.8) / 604.3,
        oy = p.y / 470;
      if (ox < 0 || ox > 1 || oy < 0 || oy > 1) return null;
      const b = MAP_BOUNDS[region.id];
      return { lat: b.north - oy * (b.north - b.south), lon: b.west + ox * (b.east - b.west) };
    }
    const lat = 37.5 - (p.y / 470) * 33,
      lon = 67 + (p.x / 800) * 31;
    return lat < 6 || lat > 38 || lon < 67 || lon > 98 ? null : { lat, lon };
  }
  function kmPerUnit() {
    if (region.id !== "india") {
      const b = MAP_BOUNDS[region.id],
        mid = (b.north + b.south) / 2;
      return dist(mid, b.west, mid, b.east) / 604.3;
    }
    return dist(22, 67, 22, 98) / 800;
  }
  function updateScaleBar() {
    const box = $("map"),
      bar = $("mapScaleBar"),
      label = $("mapScaleLabel");
    if (!box || !bar) return;
    const rect = box.getBoundingClientRect();
    if (!rect.width) return;
    const vw = 800 / mapZoom,
      vh = 470 / mapZoom,
      unitsPerPx = Math.max(vw / rect.width, vh / rect.height),
      kmPerPx = unitsPerPx * kmPerUnit(),
      target = kmPerPx * 90,
      pow = 10 ** Math.floor(Math.log10(target)),
      nice =
        [1, 2, 5, 10]
          .map((n) => n * pow)
          .filter((n) => n <= target)
          .pop() || pow;
    bar.style.width = Math.max(20, nice / kmPerPx).toFixed(0) + "px";
    label.textContent = nice >= 1 ? `${nice} km` : `${Math.round(nice * 1000)} m`;
  }
  let renderedZoom = 1,
    zoomRenderTimer = null;
  function applyMapView() {
    const svgEl = $("map").querySelector(".offline-svg");
    if (svgEl) svgEl.setAttribute("viewBox", mapViewBox());
    else renderOfflineMap();
    if (Math.abs(renderedZoom - mapZoom) > 0.001) {
      clearTimeout(zoomRenderTimer);
      zoomRenderTimer = setTimeout(() => {
        if (!mapDrag) renderOfflineMap();
      }, 140);
    }
    updateScaleBar();
    const z = $("zoomLevel");
    if (z) z.textContent = Math.round(mapZoom * 100) + "%";
    $("zoomOut").disabled = mapZoom <= 1.001;
    $("zoomIn").disabled = mapZoom >= 7.999;
  }
  function fitMapToRoute(points) {
    if (!points || points.length < 2) return;
    const b = region.id !== "india" ? MAP_BOUNDS[region.id] : null,
      coords = points.map((p) =>
        region.id === "india"
          ? [((p.lon - 67) / 31) * 800, ((37.5 - p.lat) / 33) * 470]
          : [
              97.8 + ((p.lon - b.west) / (b.east - b.west)) * 604.3,
              ((b.north - p.lat) / (b.north - b.south)) * 470,
            ],
      ),
      xs = coords.map((q) => q[0]),
      ys = coords.map((q) => q[1]),
      pad = 48,
      spanW = Math.max(...xs) - Math.min(...xs) + pad * 2,
      spanH = Math.max(...ys) - Math.min(...ys) + pad * 2,
      needed = Math.max(spanW, (spanH * 800) / 470);
    mapZoom = Math.max(1, Math.min(8, 800 / needed));
    mapCenterX = (Math.min(...xs) + Math.max(...xs)) / 2;
    mapCenterY = (Math.min(...ys) + Math.max(...ys)) / 2;
    setMapZoom(mapZoom);
    clearTimeout(zoomRenderTimer);
    renderOfflineMap();
  }
  $("zoomIn").onclick = () => setMapZoom(mapZoom * 1.5);
  $("zoomOut").onclick = () => setMapZoom(mapZoom / 1.5);
  $("zoomReset").onclick = () => {
    mapZoom = 1;
    mapCenterX = 400;
    mapCenterY = 235;
    applyMapView();
  };
  let mapDrag = null,
    mapDragMoved = false,
    mapZoomRegion = null;
  function svgPointFromEvent(e) {
    const svgEl = $("map").querySelector(".offline-svg");
    if (!svgEl) return null;
    const pt = svgEl.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(svgEl.getScreenCTM().inverse());
  }
  $("map").addEventListener(
    "wheel",
    (e) => {
      if (!e.target.closest(".offline-svg")) return;
      e.preventDefault();
      const before = svgPointFromEvent(e);
      const factor = e.deltaY < 0 ? 1.25 : 0.8,
        next = Math.max(1, Math.min(8, mapZoom * factor));
      if (next === mapZoom || !before) return;
      mapCenterX = before.x - ((before.x - mapCenterX) * mapZoom) / next;
      mapCenterY = before.y - ((before.y - mapCenterY) * mapZoom) / next;
      setMapZoom(next);
    },
    { passive: false },
  );
  $("map").addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !e.target.closest(".offline-svg") || mapZoom <= 1) return;
    const svgEl = $("map").querySelector(".offline-svg");
    mapDrag = {
      x: e.clientX,
      y: e.clientY,
      cx: mapCenterX,
      cy: mapCenterY,
      scale: 800 / mapZoom / svgEl.getBoundingClientRect().width,
    };
    mapDragMoved = false;
  });
  window.addEventListener("pointermove", (e) => {
    if (!mapDrag) return;
    const dx = e.clientX - mapDrag.x,
      dy = e.clientY - mapDrag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) {
      mapDragMoved = true;
      $("map").classList.add("panning");
    }
    if (!mapDragMoved) return;
    mapCenterX = mapDrag.cx - dx * mapDrag.scale;
    mapCenterY = mapDrag.cy - dy * mapDrag.scale;
    setMapZoom(mapZoom);
  });
  window.addEventListener("pointerup", () => {
    if (mapDrag) {
      mapDrag = null;
      $("map").classList.remove("panning");
      setTimeout(() => {
        mapDragMoved = false;
      }, 0);
    }
  });
  $("map").addEventListener("pointermove", (e) => {
    if (mapDrag) return;
    const c = $("mapCursor");
    if (!c) return;
    const ll =
      e.target.closest && e.target.closest(".offline-svg") ? svgToLatLon(svgPointFromEvent(e)) : null;
    c.textContent = ll ? `${ll.lat.toFixed(4)}° N, ${ll.lon.toFixed(4)}° E` : "Hover the map for coordinates";
  });
  window.addEventListener("resize", () => updateScaleBar());
  $("map").addEventListener("keydown", (e) => {
    if (e.target.matches("input,textarea,select")) return;
    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      setMapZoom(mapZoom * 1.5);
    } else if (e.key === "-") {
      e.preventDefault();
      setMapZoom(mapZoom / 1.5);
    } else if (e.key === "0") {
      e.preventDefault();
      $("zoomReset").click();
    } else if (mapZoom > 1 && e.key.startsWith("Arrow")) {
      e.preventDefault();
      const step = 60 / mapZoom;
      if (e.key === "ArrowLeft") mapCenterX -= step;
      if (e.key === "ArrowRight") mapCenterX += step;
      if (e.key === "ArrowUp") mapCenterY -= step;
      if (e.key === "ArrowDown") mapCenterY += step;
      setMapZoom(mapZoom);
    }
  });
  function renderOfflineMap() {
    if (mapZoomRegion !== region.id) {
      mapZoomRegion = region.id;
      mapZoom = 1;
      mapCenterX = 400;
      mapCenterY = 235;
    }
    const box = $("map"),
      W = 800,
      H = 470,
      k = 1 / Math.pow(mapZoom, 0.85);
    renderedZoom = mapZoom;
    const xy = (lat, lon) => [((lon - 67) / 31) * W, ((37.5 - lat) / 33) * H],
      localXY = (lat, lon) => {
        const b = MAP_BOUNDS[region.id];
        return [
          97.8 + ((lon - b.west) / (b.east - b.west)) * 604.3,
          ((b.north - lat) / (b.north - b.south)) * 470,
        ];
      },
      outline = [
        [74.5, 37.2],
        [76.5, 35.5],
        [78.2, 34.1],
        [79.5, 32.2],
        [80.8, 30.5],
        [82.6, 29.2],
        [85, 28.5],
        [88.1, 27.9],
        [91.5, 26.8],
        [94.3, 27.8],
        [96.5, 25.8],
        [95.4, 23.4],
        [92.5, 22],
        [90.7, 20],
        [88.5, 18.1],
        [86.2, 16.2],
        [84.4, 14.2],
        [82.5, 12.4],
        [80.2, 8.1],
        [77.5, 8.5],
        [76.1, 10.2],
        [75, 13],
        [73.2, 16],
        [70.5, 19.3],
        [68.2, 22.5],
        [70, 25.1],
        [72.1, 27.4],
        [73.5, 30.8],
        [74.5, 37.2],
      ]
        .map(([lon, lat]) => {
          const [x, y] = xy(lat, lon);
          return `${x},${y}`;
        })
        .join(" ");
    let cities = REGIONS.filter((r) => r.id !== "india"),
      citySvg = cities
        .map((r) => {
          const [x, y] = xy(r.lat, r.lon),
            active = r.id === region.id;
          return `<g class="city-pin" data-city="${r.id}" role="button" tabindex="0" aria-label="Open ${esc(r.name)}"><circle cx="${x}" cy="${y}" r="${((active ? 8 : 5) * k).toFixed(2)}" fill="${active ? "#087f73" : "#c46b32"}" stroke="white" stroke-width="${(2 * k).toFixed(2)}"/><text x="${x + 9 * k}" y="${y + 4 * k}" font-size="${(11 * k).toFixed(2)}" fill="#243d54" font-family="Arial" font-weight="${active ? 700 : 500}">${esc(r.name.split(",")[0])}</text></g>`;
        })
        .join("");
    const selectedReq = requests.find((x) => x.id === selectedId && x.region === region.id),
      mapRoute =
        plannedRoute && selectedReq && plannedRoute.requestId === selectedReq.id
          ? plannedRoute.points || plannedRoute.coordinates.coordinates.map(([lon, lat]) => ({ lat, lon }))
          : null;
    let routeMarkup = selectedReq && region.id !== "india" ? droneRoutesMarkup(selectedReq, localXY, k) : "";
    if (!routeMarkup && mapRoute && mapRoute.length > 1) {
      let xyRoute;
      if (region.id !== "india") {
        xyRoute = mapRoute.map((p) => {
          const [x, y] = localXY(p.lat, p.lon);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        });
      } else {
        xyRoute = mapRoute.map((p) => {
          const [x, y] = xy(p.lat, p.lon);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        });
      }
      routeMarkup = `<defs><marker id="routeArrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ffffff"/></marker></defs><line x1="${xyRoute[0].split(",")[0]}" y1="${xyRoute[0].split(",")[1]}" x2="${xyRoute.at(-1).split(",")[0]}" y2="${xyRoute.at(-1).split(",")[1]}" stroke="#4d6477" stroke-width="${(1.6 * k).toFixed(2)}" stroke-dasharray="6 5" opacity=".65" vector-effect="non-scaling-stroke"/><polyline points="${xyRoute.join(" ")}" fill="none" stroke="#ffffff" stroke-width="${(8 * k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${xyRoute.join(" ")}" fill="none" stroke="#087f73" stroke-width="${(4 * k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" marker-mid="url(#routeArrow)" class="route-line"/><circle cx="${xyRoute[0].split(",")[0]}" cy="${xyRoute[0].split(",")[1]}" r="${(7 * k).toFixed(2)}" fill="#087f73" stroke="white" stroke-width="${(2 * k).toFixed(2)}"/><circle cx="${xyRoute.at(-1).split(",")[0]}" cy="${xyRoute.at(-1).split(",")[1]}" r="${(7 * k).toFixed(2)}" fill="#c77d18" stroke="white" stroke-width="${(2 * k).toFixed(2)}"/>`;
    }
    let pinMarkup = "";
    if (region.id !== "india") {
      const bp = baseFor(region),
        [bx, by] = localXY(bp.lat, bp.lon);
      pinMarkup = `<circle cx="${bx}" cy="${by}" r="${(7 * k).toFixed(2)}" fill="${bp.configured ? "#087f73" : "#65778b"}" stroke="white" stroke-width="${(2 * k).toFixed(2)}"/><text x="${bx + 9 * k}" y="${by - 8 * k}" font-size="${(11 * k).toFixed(2)}" fill="#334d60" stroke="#f6f5ef" stroke-width="${(3 * k).toFixed(2)}" paint-order="stroke">${bp.configured ? "Drone base" : "Reference centre"}</text>`;
      requests
        .filter((q) => q.region === region.id && q.lat && q.lon && q.status !== "Cancelled")
        .forEach((q) => {
          const [rx, ry] = localXY(q.lat, q.lon),
            sel = selectedReq && q.id === selectedReq.id,
            col =
              q.status === "Delivered"
                ? "#7f9aa8"
                : q.priority === "High"
                  ? "#bd5060"
                  : q.priority === "Medium"
                    ? "#c77d18"
                    : "#3476bb";
          pinMarkup += `<g class="req-pin" data-req="${esc(q.id)}" role="button" tabindex="0"><title>${esc(q.id)} · ${esc(q.area)} · ${esc(q.priority)} · ${esc(q.status)}</title><circle cx="${rx}" cy="${ry}" r="${((sel ? 8 : 5.5) * k).toFixed(2)}" fill="${col}" stroke="white" stroke-width="${(2 * k).toFixed(2)}"/>${sel ? `<text x="${rx + 10 * k}" y="${ry - 8 * k}" font-size="${(10 * k).toFixed(2)}" font-weight="700" fill="#334d60" stroke="#f6f5ef" stroke-width="${(3 * k).toFixed(2)}" paint-order="stroke">${esc(q.id)} · ${fmtKg(q.payload)}</text>` : ""}</g>`;
        });
    }
    let incidentMarkup = incidents
      .filter((i) => i.region === region.id && Number.isFinite(i.lat) && Number.isFinite(i.lon))
      .map((i) => {
        const [x, y] = region.id !== "india" ? localXY(i.lat, i.lon) : xy(i.lat, i.lon);
        return `<g><circle cx="${x}" cy="${y}" r="${(9 * k).toFixed(2)}" fill="#a93243" stroke="white" stroke-width="${(2 * k).toFixed(2)}"/><text x="${x}" y="${y + 4 * k}" text-anchor="middle" font-size="${(11 * k).toFixed(2)}" font-weight="bold" fill="white">! </text><title>${esc(i.type)} · ${esc(i.area)} · Local, unverified report</title></g>`;
      })
      .join("");
    let zoneMarkup = noFlyZones
      .filter((z) => z.region === region.id)
      .map((z) => {
        let x, y, rad;
        if (region.id !== "india") {
          [x, y] = localXY(z.lat, z.lon);
        } else {
          [x, y] = xy(z.lat, z.lon);
        }
        rad = Math.max(2 * k, (z.radiusKm || 0.5) / kmPerUnit());
        return `<circle cx="${x}" cy="${y}" r="${rad.toFixed(2)}" fill="#d65b6638" stroke="#bd5060" stroke-width="${(2 * k).toFixed(2)}"/>`;
      })
      .join("");
    let svg =
      region.id !== "india"
        ? `<svg class="offline-svg city-detail" viewBox="${mapViewBox()}" role="img" aria-label="Detailed offline ${esc(region.name)} street map"><image href="${DETAIL_MAPS[region.id]}" x="0" y="0" width="800" height="470" preserveAspectRatio="xMidYMid meet"/>${zoneMarkup}${routeMarkup}${pinMarkup}${droneHomesMarkup(localXY, k)}${incidentMarkup}<g id="liveLayer"></g></svg>`
        : `<svg class="offline-svg" viewBox="${mapViewBox()}" role="img" aria-label="Schematic India response-planning map"><defs><pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="#dce6e9" stroke-width="1"/></pattern></defs><rect width="800" height="470" fill="#e8f0ed"/><rect width="800" height="470" fill="url(#grid)"/><path d="M${outline.replaceAll(" ", " L")}Z" fill="#f8f6ed" stroke="#829c9d" stroke-width="2"/><path d="M${xy(31, 78).join(" ")} Q 450 190 ${xy(26, 90).join(" ")}" fill="none" stroke="#93c9d0" stroke-width="4" opacity=".8"/><text x="335" y="235" fill="#93a5a0" font-size="24" font-family="Arial" letter-spacing="3">INDIA</text>${citySvg}${zoneMarkup}${routeMarkup}<text x="15" y="450" font-size="10" fill="#65778b" font-family="Arial">OFFLINE SCHEMATIC · cities are planning references, not live hazard zones</text></svg>`;
    let old = box.querySelector(".offline-svg");
    if (old) old.remove();
    box.insertAdjacentHTML("afterbegin", svg);
    updateScaleBar();
    renderLiveLayer();
    const summary = $("mapRouteSummary"),
      visibleRoute =
        plannedRoute && selectedReq && plannedRoute.requestId === selectedReq.id ? plannedRoute : null;
    if (summary)
      summary.innerHTML =
        (selectedReq && region.id !== "india" ? droneRouteSummaryHtml(selectedReq) : "") ||
        (visibleRoute
          ? `<b>Best route</b> · ${Number(visibleRoute.distance).toFixed(2)} km one way${visibleRoute.direct ? ` · straight line ${visibleRoute.direct.toFixed(2)} km · detour ${Math.max(0, (visibleRoute.distance / visibleRoute.direct - 1) * 100).toFixed(0)}%` : ""}<br><span style="color:#6a7d8e">${visibleRoute.points ? visibleRoute.points.length : visibleRoute.coordinates.coordinates.length} waypoints · ${visibleRoute.zonesChecked ?? noFlyZones.filter((z) => z.region === region.id).length} avoid zone(s) checked${visibleRoute.expanded ? ` · ${visibleRoute.expanded} grid cells searched` : ""}</span>`
          : "");
    const ex = $("exportRouteBtn");
    if (ex)
      ex.disabled = !(visibleRoute || (selectedReq && droneRouteRows(selectedReq).some((x) => x.drawn)));
    const offline = box.querySelector(".offline-svg");
    offline.addEventListener("click", (e) => {
      if (mapDragMoved || e.target.closest(".city-pin")) return;
      const pin = e.target.closest(".req-pin");
      if (pin && !pickMode && !baseMode && !zoneMode) {
        selectRequest(pin.dataset.req);
        return;
      }
      const ll = svgToLatLon(svgPointFromEvent(e));
      if (!ll) return;
      let { lat, lon } = ll;
      if (pickMode) {
        endPick(lat, lon);
      } else if (baseMode) {
        bases[region.id] = { lat, lon, configured: true };
        store.save("bases", bases);
        plannedRoute = null;
        baseMode = false;
        $("setBaseBtn").textContent = "⌂ Set drone base";
        let moved = 0;
        requests.forEach((q) => {
          if (q.region === region.id && q.status === "New" && q.lat && q.lon) {
            q.distance = +dist(lat, lon, q.lat, q.lon).toFixed(3);
            delete q.route;
            delete q.routeDistance;
            moved++;
          }
        });
        saveAll();
        renderOfflineMap();
        renderAll();
        toast(
          `Drone base saved for ${region.name}.${moved ? ` Distances updated for ${moved} open request(s).` : ""}`,
        );
      } else if (zoneMode) {
        noFlyZones.push({ id: "Z" + Date.now(), region: region.id, lat, lon, radiusKm: 0.5 });
        store.save("zones", noFlyZones);
        plannedRoute = null;
        requests.forEach((q) => {
          if (q.region === region.id && q.status === "New") {
            delete q.route;
            delete q.routeDistance;
          }
        });
        saveAll();
        zoneMode = false;
        $("addZoneBtn").textContent = "＋ Avoid zone";
        renderOfflineMap();
        renderAll();
        toast("Manual 500 m avoid circle added. User-entered only; not an official boundary.");
      }
    });
    $("mapCoords").textContent =
      region.id !== "india"
        ? `Detailed offline ${region.name} street map · © OpenStreetMap contributors · map context only, not a verified drone corridor`
        : "Offline India city overview · select a city pin for street detail · © OpenStreetMap contributors";
    box.querySelectorAll(".city-pin").forEach((el) => {
      const go = () => setRegion(el.dataset.city);
      el.addEventListener("click", go);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          go();
        }
      });
    });
    const legend = box.querySelector(".map-legend");
    if (legend) legend.style.zIndex = "900";
    const foot = box.parentElement.querySelector(".map-foot span:last-child");
    if (foot) foot.textContent = "Offline map · OpenStreetMap attribution";
  }
  function buildMap() {
    map = null;
    renderOfflineMap();
    $("mapCoords").textContent =
      region.id !== "india"
        ? `Detailed offline ${region.name} street map · no tile-service requests are made.`
        : "Offline India city overview · no tile-service requests are made.";
  }
  function renderMarkers() {
    if (!map) return;
    markers.forEach((m) => map.removeLayer(m));
    markers = [];
    zoneLayers.forEach((z) => map.removeLayer(z));
    zoneLayers = [];
    if (baseMarker) {
      const bp = baseFor(region);
      baseMarker.setLatLng([bp.lat, bp.lon]);
    }
    const icon = (color, symbol) =>
      L.divIcon({
        className: "",
        html: `<div style="background:${color};width:28px;height:28px;border:2px solid white;border-radius:50%;box-shadow:0 1px 6px #0005;color:white;display:grid;place-items:center;font-weight:800">${symbol}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
    baseMarker.setIcon(icon("#087f73", "⌂"));
    const bp = baseFor(region);
    baseMarker.setPopupContent(
      `<b>${bp.configured ? "Configured drone base" : "Regional reference point"}</b><br>${esc(region.name)}<br><small>${bp.configured ? "Operator-set location; still verify on site." : "Set the actual launch point before planning a mission."}</small>`,
    );
    noFlyZones
      .filter((z) => z.region === region.id)
      .forEach((z) => {
        const c = L.circle([z.lat, z.lon], {
          radius: z.radiusKm * 1000,
          color: "#bd5060",
          weight: 2,
          fillColor: "#d65b66",
          fillOpacity: 0.2,
        })
          .addTo(map)
          .bindPopup("Manual planning avoid zone · user-defined only");
        zoneLayers.push(c);
      });
    baseMarker.setOpacity(region.id === "india" ? 0 : 1);
    if (region.id === "india") {
      const cityPoints = REGIONS.filter((c) => c.id !== "india");
      cityPoints.forEach((c) => {
        const m = L.circleMarker([c.lat, c.lon], {
          radius: 7,
          color: "#fff",
          weight: 2,
          fillColor: "#c46b32",
          fillOpacity: 0.95,
        })
          .addTo(map)
          .bindPopup(
            `<b>${esc(c.name)}</b><br>${esc(c.type)}<br><small>Planning context only; not a live alert.</small>`,
          );
        m.on("click", () => setRegion(c.id));
        markers.push(m);
      });
    }
    requests
      .filter((r) => r.region === region.id && r.lat && r.lon)
      .forEach((r) => {
        const m = L.marker([r.lat, r.lon], { icon: icon(r.priority === "High" ? "#bd5060" : "#3476bb", "+") })
          .addTo(map)
          .bindPopup(
            `<b>${esc(r.name)}</b><br>${esc(r.area)}<br>${esc(r.supply)} · ${esc(r.status)}<br><button onclick="window.resqSelect('${r.id}')">Review request</button>`,
          );
        m.on("click", () => selectRequest(r.id));
        markers.push(m);
      });
    if (routeLine) {
      map.removeLayer(routeLine);
      routeLine = null;
    }
    const r = requests.find((x) => x.id === selectedId);
    if (r && r.region === region.id && r.lat && r.lon) {
      destMarker = L.circleMarker([r.lat, r.lon], {
        radius: 8,
        color: "#fff",
        weight: 2,
        fillColor: "#3476bb",
        fillOpacity: 1,
      }).addTo(map);
      markers.push(destMarker);
      if (plannedRoute && plannedRoute.requestId === r.id && plannedRoute.coordinates) {
        routeLine = L.geoJSON(plannedRoute.coordinates, { style: { color: "#087f73", weight: 4 } }).addTo(
          map,
        );
        map.fitBounds(routeLine.getBounds(), { padding: [45, 45], maxZoom: 14 });
      } else
        map.fitBounds(
          [
            [baseFor(region).lat, baseFor(region).lon],
            [r.lat, r.lon],
          ],
          { padding: [50, 50], maxZoom: 13 },
        );
    } else if (region.id === "india") {
      map.fitBounds(
        [
          [6.5, 67],
          [37.5, 97.5],
        ],
        { padding: [20, 20] },
      );
    } else map.setView([region.lat, region.lon], region.zoom);
    $("mapCoords").textContent =
      r && r.region === region.id
        ? `${r.area} · straight-line distance estimate ${r.distance.toFixed(1)} km · not a flight route`
        : `${region.about} · regional reference only`;
  }
  function setRegion(id) {
    region = REGIONS.find((r) => r.id === id) || REGIONS[0];
    baseMode = false;
    zoneMode = false;
    $("setBaseBtn").textContent = "⌂ Set drone base";
    $("addZoneBtn").textContent = "＋ Avoid zone";
    store.save("region", region.id);
    $("regionSelect").value = region.id;
    $("mapSubtitle").textContent = region.name + " · Map data © OpenStreetMap contributors";
    if (map) {
      baseMarker.setLatLng([baseFor(region).lat, baseFor(region).lon]);
      renderMarkers();
      if ($("map").querySelector(".offline-svg")) renderOfflineMap();
    } else renderOfflineMap();
    renderAll();
    renderIncidents();
  }
  function renderIncidents() {
    const rows = incidents.filter((i) => i.region === region.id).sort((a, b) => b.created - a.created);
    $("incidentList").innerHTML = rows.length
      ? rows
          .map(
            (i) =>
              `<div class="req-row" style="grid-template-columns:1.3fr 1fr 1fr 1.5fr auto"><span><b>${esc(i.type)}</b><small>${esc(i.area)}</small></span><span>${esc(i.severity || "Unknown")}</span><span><small>${new Date(i.created).toLocaleString()}</small></span><span><small>${i.lat != null ? `${Number(i.lat).toFixed(4)}, ${Number(i.lon).toFixed(4)}` : "No map pin"} · Local, unverified</small></span><button class="action" data-delete-incident="${esc(i.id)}" aria-label="Delete report">Delete</button></div>`,
          )
          .join("")
      : '<div class="empty">No local incident reports for this region.</div>';
    $("incidentList")
      .querySelectorAll("[data-delete-incident]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            incidents = incidents.filter((i) => i.id !== b.dataset.deleteIncident);
            store.save("incidents", incidents);
            renderIncidents();
            renderOfflineMap();
          }),
      );
  }
  function openIncident() {
    $("incidentModal").classList.add("show");
    $("incidentType").focus();
  }
  $("incidentAdd").onclick = openIncident;
  $("reportIncident").onclick = openIncident;
  $("incidentCancel").onclick = () => $("incidentModal").classList.remove("show");
  $("incidentModal").onclick = (e) => {
    if (e.target === $("incidentModal")) $("incidentModal").classList.remove("show");
  };
  $("incidentForm").onsubmit = (e) => {
    e.preventDefault();
    const raw = $("incidentCoords").value.trim();
    let lat = null,
      lon = null;
    if (raw) {
      const m = raw.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
      if (!m) {
        toast("Enter coordinates as latitude, longitude.");
        return;
      }
      lat = Number(m[1]);
      lon = Number(m[2]);
      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        toast("Coordinates are outside valid latitude/longitude bounds.");
        return;
      }
    }
    incidents.push({
      id: "I" + Date.now().toString(36),
      region: region.id,
      type: $("incidentType").value,
      severity: $("incidentSeverity").value,
      area: $("incidentArea").value.trim(),
      description: $("incidentDescription").value.trim(),
      lat,
      lon,
      created: Date.now(),
      source: "user-local",
    });
    store.save("incidents", incidents);
    $("incidentForm").reset();
    $("incidentModal").classList.remove("show");
    renderIncidents();
    renderOfflineMap();
    toast("Saved in this browser only. Report is unverified; no alert was sent.");
  };
  function filteredRequests() {
    return requests
      .filter(
        (r) =>
          r.region === region.id &&
          ($("filterStatus").value === "all" || r.status === $("filterStatus").value) &&
          ($("filterPriority").value === "all" || r.priority === $("filterPriority").value),
      )
      .sort(
        (a, b) =>
          ({ High: 0, Medium: 1, Low: 2 })[a.priority] - { High: 0, Medium: 1, Low: 2 }[b.priority] ||
          b.created - a.created,
      );
  }

  function renderQueue() {
    const rows = filteredRequests();
    $("requestList").innerHTML = rows.length
      ? rows
          .map((r) => {
            const n = (r.sorties || []).length,
              done = (r.sorties || []).filter((s) => s.status === "Delivered").length;
            const progress = n ? ` · ${done}/${n} sorties` : "";
            const canCancel =
              r.status === "New" ||
              (r.status === "Assigned" && !(r.sorties || []).some((s) => s.status === "In flight"));
            return `<div class="req-row"><span><b>${esc(r.name)}</b><small>${esc(r.area)} · ${missionKm(r).toFixed(1)} km</small></span><span>${esc(r.supply)}<small>${fmtKg(r.payload)}${progress}</small></span><span class="${r.priority === "High" ? "red" : r.priority === "Medium" ? "orange" : ""}">${esc(r.priority)}</span><span><i class="tag ${r.status === "Delivered" ? "done" : r.status === "In flight" ? "flight" : r.status === "Cancelled" ? "off" : ""}">${esc(r.status)}</i></span><span class="row-actions"><button class="action" data-select="${esc(r.id)}">${r.status === "New" ? "Review" : "Details"}</button>${canCancel ? `<button class="action danger" data-cancel="${esc(r.id)}" title="Cancel this request">Cancel</button>` : ""}</span></div>`;
          })
          .join("")
      : '<div class="empty">No requests match this region and filter. Create a request to begin.</div>';
    $("requestList")
      .querySelectorAll("[data-select]")
      .forEach((b) => (b.onclick = () => selectRequest(b.dataset.select)));
    $("requestList")
      .querySelectorAll("[data-cancel]")
      .forEach((b) => (b.onclick = () => cancelRequest(b.dataset.cancel)));
  }

  function cancelRequest(id) {
    const r = requests.find((x) => x.id === id);
    if (!r || !confirm(`Cancel ${r.id} (${r.area})? Assigned drones will be released.`)) return;
    (r.sorties || [])
      .filter((s) => s.status === "Planned")
      .forEach((s) => {
        s.status = "Cancelled";
      });
    r.status = "Cancelled";
    r.cancelledAt = Date.now();
    drones.forEach((d) => {
      if (d.status === "Assigned" && !busyDrone(d.id)) d.status = "Ready";
    });
    logEvent(`${r.id} cancelled by coordinator`);
    if (plannedRoute && plannedRoute.requestId === r.id) plannedRoute = null;
    saveAll();
    renderAll();
    renderOfflineMap();
    toast(`${r.id} cancelled.`);
  }

  function droneTask(d) {
    for (const r of requests) {
      if (["Delivered", "Cancelled"].includes(r.status)) continue;
      const s = (r.sorties || []).find((x) => x.droneId === d.id && x.status === "In flight");
      if (s) {
        const p = sortieProgress(r, s);
        return `S${s.n} of ${r.id} · ${p.phase.toLowerCase()}`;
      }
      const left = (r.sorties || []).filter((x) => x.droneId === d.id && x.status === "Planned").length;
      if (left) return `${left} sortie${left > 1 ? "s" : ""} queued for ${r.id}`;
    }
    return "";
  }

  function renderFleet() {
    $("fleetGrid").innerHTML = drones.length
      ? drones
          .map((d) => {
            const task = droneTask(d),
              busy = busyDrone(d.id);
            const color = d.battery < 35 ? "#b93848" : d.battery < 70 ? "#c27b19" : "#087f73";
            return `<div class="card drone"><div class="drone-icon ${d.status === "In flight" ? "airborne" : ""}">✣</div><div class="drone-info"><b><i class="route-swatch" style="background:${droneColor(d.id)}" title="Route colour on the map"></i>${esc(d.id)} · ${esc(d.model)}</b><small><span class="dot-status s-${esc(d.status).replace(/\s+/g, "-").toLowerCase()}"></span>${esc(d.status)}${task ? ` · ${esc(task)}` : ""}</small><small>${fmtKg(d.payload)} max · ${Number(d.range).toFixed(1)} km range · ${droneSpeed(d)} km/h${d.sorties ? ` · ${d.sorties} sorties flown` : ""}</small><small>Launch: ${d.home ? `own point · ${esc(d.home.label)}, ${esc(cityName(d.home.region))}` : "city drone base"}</small><div class="drone-home-actions"><button class="action" data-home-drone="${esc(d.id)}" title="Click a point on the open city map to set this drone's own launch point" ${busy || d.status === "In flight" ? "disabled" : ""}>📍 ${d.home ? "Move launch point" : "Set launch point"}</button>${d.home ? `<button class="action" data-home-clear="${esc(d.id)}" title="Fly from the city drone base again" ${busy || d.status === "In flight" ? "disabled" : ""}>Use city base</button>` : ""}</div></div><div class="charge"><b class="${d.battery < 35 ? "red" : d.battery < 70 ? "orange" : "green"}">${Math.round(d.battery)}%</b><div class="mini-bar"><i style="width:${Math.max(0, Math.min(100, d.battery))}%;background:${color}"></i></div>${busy || d.status === "In flight" ? "" : `<button class="action danger" data-remove-drone="${esc(d.id)}" title="Remove this drone profile">Remove</button>`}</div></div>`;
          })
          .join("")
      : '<div class="card empty" style="grid-column:1/-1;padding:22px">No drones registered yet. Use “Add drone” to register a vehicle with its payload limit, range and cruise speed.</div>';
    $("fleetGrid")
      .querySelectorAll("[data-remove-drone]")
      .forEach(
        (b) =>
          (b.onclick = () => {
            const d = drones.find((x) => x.id === b.dataset.removeDrone);
            if (!d || !confirm(`Remove ${d.id} (${d.model}) from the fleet?`)) return;
            drones = drones.filter((x) => x.id !== d.id);
            logEvent(`${d.id} removed from fleet`);
            saveAll();
            renderAll();
            toast(`${d.id} removed.`);
          }),
      );
    $("fleetGrid")
      .querySelectorAll("[data-home-drone]")
      .forEach((b) => (b.onclick = () => startDroneHomePick(b.dataset.homeDrone)));
    $("fleetGrid")
      .querySelectorAll("[data-home-clear]")
      .forEach((b) => (b.onclick = () => clearDroneHome(b.dataset.homeClear)));
    const charging = drones.filter((d) => d.status === "Charging");
    $("chargingCount").textContent = `${charging.length} charging`;
    $("chargingInfo").innerHTML = charging.length
      ? charging
          .map(
            (d) =>
              `<div class="kv"><span>${esc(d.id)} · ${esc(d.model)}</span><strong class="orange">${Math.round(d.battery)}% · full in ~${fmtMin((100 - d.battery) / chargeRateOf(d))}</strong></div>`,
          )
          .join("")
      : '<div class="notice">No drone is charging.</div>';
    if ($("chargingModal")?.classList.contains("show")) renderChargingManager();
  }

  /* ================= Export / backup / restore ================= */
  function downloadFile(name, text, type) {
    const blob = new Blob([text], { type }),
      a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }
  function csvCell(v) {
    v = v == null ? "" : String(v);
    return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  }
  $("exportCsv").onclick = () => {
    if (!requests.length) {
      toast("There are no requests to export yet.");
      return;
    }
    const head = [
      "request_id",
      "city",
      "created",
      "requester",
      "contact",
      "location",
      "latitude",
      "longitude",
      "supply",
      "payload_kg",
      "priority",
      "status",
      "distance_km",
      "route_km",
      "drone_routes_km",
      "sorties",
      "drones",
      "delivered_kg",
      "delivered_at",
    ];
    const rows = requests.map((r) => [
      r.id,
      cityName(r.region),
      new Date(r.created).toISOString(),
      r.name,
      r.contact,
      r.area,
      r.lat,
      r.lon,
      r.supply,
      r.payload,
      r.priority,
      r.status,
      Number(r.distance).toFixed(2),
      r.routeDistance ? Number(r.routeDistance).toFixed(2) : "",
      Object.entries(r.droneRoutes || {})
        .filter(([, x]) => x.ok)
        .map(([id, x]) => `${id}:${Number(x.distance).toFixed(2)}`)
        .join(" "),
      (r.sorties || []).length,
      [...new Set((r.sorties || []).map((s) => s.droneId))].join(" "),
      r.deliveredKg || 0,
      r.deliveredAt ? new Date(r.deliveredAt).toISOString() : "",
    ]);
    downloadFile(
      `resq_requests_${new Date().toISOString().slice(0, 10)}.csv`,
      [head, ...rows].map((x) => x.map(csvCell).join(",")).join("\n"),
      "text/csv",
    );
    logEvent(`Request log exported (${requests.length} rows)`);
    toast(`Exported ${requests.length} request(s) to CSV.`);
  };
  $("exportBackup").onclick = () => {
    const data = {
      app: "ResQ Logistics",
      version: 2,
      exportedAt: new Date().toISOString(),
      data: { drones, requests, incidents, events, zones: noFlyZones, bases, region: region.id },
    };
    downloadFile(
      `resq_backup_${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(data, null, 2),
      "application/json",
    );
    toast("Backup downloaded.");
  };
  $("importBackup").onclick = () => $("backupFile").click();
  $("backupFile").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()),
        d = parsed.data;
      if (parsed.app !== "ResQ Logistics" || !d || !Array.isArray(d.requests) || !Array.isArray(d.drones))
        throw new Error("not a ResQ backup file");
      if (
        !confirm(`Restore backup from ${parsed.exportedAt || "unknown date"}? Current data will be replaced.`)
      )
        return;
      drones = d.drones;
      requests = d.requests;
      incidents = d.incidents || [];
      events = d.events || [];
      noFlyZones = d.zones || [];
      bases = d.bases || {};
      migrateRequests();
      ["incidents", "zones", "bases"].forEach((k) =>
        store.save(k, { incidents, zones: noFlyZones, bases }[k]),
      );
      saveAll();
      plannedRoute = null;
      selectedId = null;
      setRegion(REGIONS.some((x) => x.id === d.region) ? d.region : region.id);
      logEvent("Data restored from backup");
      toast(`Restored ${requests.length} request(s) and ${drones.length} drone(s).`);
    } catch (err) {
      toast("Restore failed: " + err.message);
    }
  };

  async function refreshVehicleStatus() {
    const btn = $("refreshVehicleStatus");
    if (btn) btn.disabled = true;
    try {
      const [sr, tr] = await Promise.all([
        fetch("/api/status", { cache: "no-store" }),
        fetch("/api/telemetry", { cache: "no-store" }),
      ]);
      if (!sr.ok || !tr.ok) throw new Error("Backend endpoint returned an error");
      const status = await sr.json(),
        tele = await tr.json(),
        live = !!tele.connected,
        t = tele.telemetry || {};
      $("vehicleMode").textContent =
        status.mode === "mavlink-readonly" ? "MAVLink · read-only" : "Local workflow";
      $("vehicleLink").textContent = live ? "Heartbeat received" : "No fresh heartbeat";
      $("vehicleTelemetry").textContent = live ? "Live telemetry received" : "No live telemetry";
      let parts = [];
      if (t.flight_mode) parts.push("Mode " + t.flight_mode);
      if (t.position)
        parts.push(`${Number(t.position.lat).toFixed(5)}, ${Number(t.position.lon).toFixed(5)}`);
      if (Number.isFinite(t.battery_percent)) parts.push(`Battery ${t.battery_percent}%`);
      if (Number.isFinite(t.relative_altitude_m))
        parts.push(`Rel. altitude ${t.relative_altitude_m.toFixed(1)} m`);
      if (Number.isFinite(t.gps_fix_type)) parts.push(`GPS fix ${t.gps_fix_type}`);
      $("vehicleTelemetryDetails").textContent =
        parts.join(" · ") || tele.diagnostic || "Waiting for a fresh flight-controller heartbeat.";
      $("vehicleBackendMsg").textContent =
        status.message ||
        "Mission workflow is recorded locally. No vehicle-control commands are implemented.";
      const h = $("backendStatus");
      if (h) {
        h.textContent = live ? "Telemetry link live (read-only)" : "Dispatch console · telemetry offline";
        h.title = status.message || "Read-only link status";
      }
    } catch (err) {
      $("vehicleMode").textContent = "Backend unavailable";
      $("vehicleLink").textContent = "Not connected";
      $("vehicleTelemetry").textContent = "Unavailable";
      $("vehicleTelemetryDetails").textContent = "";
      $("vehicleBackendMsg").textContent =
        "Cannot reach the local backend. Start server.py. No mission command can be sent.";
      const h = $("backendStatus");
      if (h) {
        h.textContent = "Backend unavailable";
        h.title = "Start server.py to enable the local backend API.";
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }
  $("refreshVehicleStatus").onclick = refreshVehicleStatus;

  function renderChargingManager() {
    const box = $("chargingManagerList");
    if (!box) return;
    box.innerHTML = drones.length
      ? drones
          .map((d) => {
            const canStart = ["Ready", "Assigned"].includes(d.status) && d.battery < 100;
            return `<div class="req-row" style="grid-template-columns:1.2fr 1fr 1fr auto"><span><b>${esc(d.id)}</b><small>${esc(d.model)}</small></span><span>${Math.round(d.battery)}% battery</span><span>${esc(d.status)}${d.status === "Charging" ? " · auto estimate" : ""}</span>${d.status === "Charging" ? `<button class="action" data-charge-stop="${esc(d.id)}">Stop</button>` : `<button class="action" data-charge-start="${esc(d.id)}" ${canStart ? "" : "disabled"}>Start charging</button>`}</div>`;
          })
          .join("")
      : '<div class="empty">Add a drone profile before managing charging.</div>';
    box
      .querySelectorAll("[data-charge-start]")
      .forEach((b) => (b.onclick = () => startCharge(b.dataset.chargeStart)));
    box
      .querySelectorAll("[data-charge-stop]")
      .forEach((b) => (b.onclick = () => stopCharge(b.dataset.chargeStop)));
  }
  function startCharge(id) {
    const d = drones.find((x) => x.id === id);
    if (!d || !["Ready", "Assigned"].includes(d.status) || d.battery >= 100) {
      toast("Only a drone on the ground below 100% can start charging.");
      return;
    }
    d.status = "Charging";
    logEvent(`${d.id} charging session started (estimate)`);
    saveAll();
    renderAll();
    renderChargingManager();
    toast(`${d.id} started an estimated charging session. This does not charge a physical battery.`);
  }
  function stopCharge(id) {
    const d = drones.find((x) => x.id === id);
    if (!d || d.status !== "Charging") return;
    d.status = busyDrone(d.id) ? "Assigned" : "Ready";
    logEvent(`${d.id} charging stopped at ${Math.round(d.battery)}%`);
    saveAll();
    renderAll();
    renderChargingManager();
    toast(`${d.id} charging stopped at ${Math.round(d.battery)}%.`);
  }
  function openChargingManager() {
    const active = drones.find((x) => x.status === "Charging");
    if (!active) {
      const next = drones
        .filter((x) => x.status === "Ready" && x.battery < 100)
        .sort((a, b) => a.battery - b.battery)[0];
      if (next) startCharge(next.id);
      else
        toast(
          "No ready drone below 100% is available to charge. Add a vehicle or change its status/battery estimate first.",
        );
    }
    $("chargingModal").classList.add("show");
    renderChargingManager();
  }
  $("chargingClose").onclick = () => $("chargingModal").classList.remove("show");
  $("chargingModal").onclick = (e) => {
    if (e.target === $("chargingModal")) $("chargingModal").classList.remove("show");
  };

  /* ================= Dispatch engine =================
   * A request's payload is split into sorties. Each sortie is one round trip by one drone
   * carrying at most that drone's payload limit. Sorties are spread over every free,
   * capable drone using an earliest-finish greedy schedule. If a drone's battery would drop
   * below the landing reserve, the plan inserts a recharge to 100% before its next trip.
   */
  const RESERVE_PCT = 25; // minimum battery % that must remain on landing
  const HANDLING_MIN = 4; // loading + drop handling time per sortie (minutes)
  const DEFAULT_SPEED_KMH = 36; // cruise speed used when a profile has none
  const DEFAULT_CHARGE_RATE = 1.5; // %/min, used when a profile has none
  const MAX_SORTIES = 60;

  function droneSpeed(d) {
    return Number(d && d.speed) > 0 ? Number(d.speed) : DEFAULT_SPEED_KMH;
  }
  function chargeRateOf(d) {
    return Number(d && d.chargeRate) > 0 ? Number(d.chargeRate) : DEFAULT_CHARGE_RATE;
  }
  function tripPct(d, km) {
    return (200 * km) / d.range;
  } // battery % for one round trip
  function flightMin(d, km) {
    return ((2 * km) / droneSpeed(d)) * 60;
  } // airborne minutes, round trip
  function missionKm(r) {
    return Number(r.routeDistance || r.distance) || 0;
  }
  function fmtMin(m) {
    m = Math.max(0, Math.round(m));
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
  }
  function fmtKg(v) {
    return `${Number(v).toFixed(Number(v) % 1 ? 1 : 0)} kg`;
  }
  function busyDrone(id, exceptReq) {
    return requests.some(
      (r) =>
        r.id !== exceptReq &&
        !["Delivered", "Cancelled"].includes(r.status) &&
        (r.sorties || []).some((s) => s.droneId === id && s.status !== "Delivered"),
    );
  }

  function planAllocation(r) {
    const km = missionKm(r),
      total = Number(r.payload);
    if (!(km > 0))
      return { ok: false, reason: "Delivery location is missing, so distance from base is unknown." };
    if (!(total > 0)) return { ok: false, reason: "Payload must be greater than zero." };
    if (!drones.length)
      return { ok: false, reason: "No drones in the fleet yet. Add a drone profile first." };
    const free = drones.filter(
      (d) => !busyDrone(d.id, r.id) && ["Ready", "Charging", "Assigned"].includes(d.status),
    );
    // Each drone flies its own route (own launch point or city base), so distance is per drone.
    const kmOf = (d) => missionKmFor(r, d),
      fits = (d) => d.range > 0 && Number.isFinite(kmOf(d)) && tripPct(d, kmOf(d)) <= 100 - RESERVE_PCT;
    const pool = free.filter((d) => d.payload > 0 && fits(d));
    if (!pool.length) {
      const reachable = drones.filter((d) => Number.isFinite(kmOf(d)));
      const blocked = drones.some((d) => r.droneRoutes?.[d.id]?.ok === false && !r.droneRoutes[d.id].away);
      if (!reachable.length)
        return {
          ok: false,
          reason: blocked
            ? "No clear route around the avoid zones from any drone launch point."
            : "No drone is stationed in this city.",
        };
      const nearKm = Math.min(...reachable.map(kmOf));
      return {
        ok: false,
        reason: drones.some(fits)
          ? "Every drone that can reach this location is busy on another mission."
          : `A ${(2 * nearKm).toFixed(1)} km round trip exceeds every drone's range while keeping a ${RESERVE_PCT}% landing reserve.`,
      };
    }
    const state = pool.map((d) => ({ d, battery: Number(d.battery), t: 0, km: kmOf(d) }));
    const sorties = [];
    let remaining = total;
    while (remaining > 1e-4 && sorties.length < MAX_SORTIES) {
      let best = null;
      for (const s of state) {
        const need = tripPct(s.d, s.km);
        const recharge = s.battery - need < RESERVE_PCT ? (100 - s.battery) / chargeRateOf(s.d) : 0;
        const start = s.t + recharge,
          finish = start + flightMin(s.d, s.km) + HANDLING_MIN;
        if (
          !best ||
          finish < best.finish - 1e-6 ||
          (Math.abs(finish - best.finish) < 1e-6 && s.d.payload > best.s.d.payload)
        )
          best = { s, need, recharge, start, finish };
      }
      const kg = Math.min(best.s.d.payload, remaining);
      if (best.recharge) best.s.battery = 100;
      best.s.battery -= best.need;
      best.s.t = best.finish;
      remaining = +(remaining - kg).toFixed(4);
      sorties.push({
        n: sorties.length + 1,
        droneId: best.s.d.id,
        kg: +kg.toFixed(2),
        status: "Planned",
        km: +best.s.km.toFixed(3),
        plannedStart: +best.start.toFixed(1),
        plannedDrop: +(best.start + HANDLING_MIN / 2 + (best.s.km / droneSpeed(best.s.d)) * 60).toFixed(1),
        plannedFinish: +best.finish.toFixed(1),
        rechargeMin: +best.recharge.toFixed(1),
        batteryAfter: Math.round(best.s.battery),
      });
    }
    if (remaining > 1e-4)
      return {
        ok: false,
        reason: `This load needs more than ${MAX_SORTIES} sorties with the current fleet. Split the request or add drones.`,
      };
    return {
      ok: true,
      km,
      sorties,
      drones: [...new Set(sorties.map((s) => s.droneId))],
      totalMin: Math.max(...sorties.map((s) => s.plannedFinish)),
      firstDrop: Math.min(...sorties.map((s) => s.plannedDrop)),
      maxSingle: Math.max(...pool.map((d) => d.payload)),
    };
  }

  function migrateRequests() {
    // Older records had a single droneId and no sortie list.
    requests.forEach((r) => {
      if (!r.sorties && r.droneId && ["Assigned", "In flight", "Delivered"].includes(r.status)) {
        r.sorties = [
          {
            n: 1,
            droneId: r.droneId,
            kg: Number(r.payload),
            missionId: r.id,
            status:
              r.status === "Delivered" ? "Delivered" : r.status === "In flight" ? "In flight" : "Planned",
            launchedAt: r.status === "In flight" ? Date.now() : undefined,
          },
        ];
        r.deliveredKg = r.status === "Delivered" ? Number(r.payload) : 0;
      }
    });
  }

  function nextPlannedFor(r, droneId) {
    return (r.sorties || []).find((s) => s.droneId === droneId && s.status === "Planned");
  }
  function canLaunch(r, s) {
    if (s.status !== "Planned") return { ok: false, why: "" };
    const d = drones.find((x) => x.id === s.droneId);
    if (!d) return { ok: false, why: "drone removed from fleet" };
    if ((r.sorties || []).some((x) => x.droneId === d.id && x.status === "In flight"))
      return { ok: false, why: `${d.id} is airborne` };
    if (nextPlannedFor(r, d.id) !== s) return { ok: false, why: `queued after ${d.id}'s earlier sortie` };
    const need = tripPct(d, sortieKm(r, s));
    if (d.battery - need < RESERVE_PCT) {
      const mins = (need + RESERVE_PCT - d.battery) / chargeRateOf(d);
      return { ok: false, why: `${d.id} charging · ready in ~${fmtMin(mins)}` };
    }
    return { ok: true, why: "" };
  }
  function sortieProgress(r, s) {
    const d = drones.find((x) => x.id === s.droneId),
      km = sortieKm(r, s);
    const fm = d ? flightMin(d, km) : ((2 * km) / DEFAULT_SPEED_KMH) * 60;
    const el = (Date.now() - (s.launchedAt || Date.now())) / 60000;
    const f = fm > 0 ? Math.min(1, Math.max(0, el / fm)) : 1;
    if (f < 0.5) return { f, phase: "Outbound", msg: `drop in ~${fmtMin(fm / 2 - el)}` };
    if (f < 1) return { f, phase: "Returning", msg: `back at base in ~${fmtMin(fm - el)}` };
    return { f, phase: "Due at base", msg: "awaiting crew confirmation" };
  }
  function sortieRow(r, s) {
    const d = drones.find((x) => x.id === s.droneId);
    let tag = "",
      meta = "",
      btn = "",
      pct = 0;
    if (s.status === "Delivered") {
      tag = '<i class="tag done">Delivered</i>';
      pct = 100;
      meta = `Completed ${new Date(s.completedAt || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    } else if (s.status === "In flight") {
      const p = sortieProgress(r, s);
      pct = Math.round(p.f * 100);
      tag = '<i class="tag flight">Airborne</i>';
      meta = `<span data-progress="${esc(r.id)}|${s.n}">${p.phase} · ${p.msg}</span>`;
      btn = `<button class="action" data-confirm="${s.n}">Confirm complete</button>`;
    } else {
      const c = r.status === "New" ? { ok: false, why: "" } : canLaunch(r, s);
      tag = '<i class="tag">Planned</i>';
      meta =
        r.status === "New"
          ? `T+${fmtMin(s.plannedStart)} launch · drop ~T+${fmtMin(s.plannedDrop)}${s.rechargeMin ? ` · recharge ${fmtMin(s.rechargeMin)} first` : ""} · lands ~${s.batteryAfter}%`
          : c.ok
            ? "Ready to launch"
            : c.why;
      if (r.status !== "New")
        btn = `<button class="action" data-launch="${s.n}" ${c.ok ? "" : "disabled"}>Launch</button>`;
    }
    return `<div class="sortie"><div class="sortie-top"><b>S${s.n}</b><span>${esc(s.droneId)}${d ? "" : " (removed)"}</span><span>${fmtKg(s.kg)}</span>${tag}${btn}</div><small class="sortie-meta">${meta}</small><div class="bar"><i data-bar="${esc(r.id)}|${s.n}" style="width:${pct}%"></i></div></div>`;
  }

  function renderMission() {
    const rank = { High: 0, Medium: 1, Low: 2 },
      ordered = requests
        .filter((x) => x.region === region.id && x.status !== "Cancelled")
        .sort(
          (a, b) =>
            (rank[a.priority] ?? 3) - (rank[b.priority] ?? 3) ||
            Number(a.distance) - Number(b.distance) ||
            b.created - a.created,
        );
    if (!selectedId || !requests.some((x) => x.id === selectedId && x.region === region.id)) {
      const def = ordered.find((x) => ["New", "Assigned", "In flight"].includes(x.status));
      selectedId = def?.id || ordered[0]?.id || null;
    }
    const missionSelect = $("missionSelect");
    missionSelect.innerHTML = ordered.length
      ? ordered
          .map(
            (x) =>
              `<option value="${esc(x.id)}">${esc(x.priority)} · ${Number(missionKm(x)).toFixed(1)} km · ${esc(x.area)} (${esc(x.status)})</option>`,
          )
          .join("")
      : '<option value="">No missions in this region</option>';
    missionSelect.value = ordered.some((x) => x.id === selectedId) ? selectedId : "";
    const r = requests.find((x) => x.id === selectedId);
    const reset = () => {
      $("missionBadge").textContent = "NO SELECTION";
      $("missionBadge").className = "badge wait";
      $("missionTitle").textContent = "Select a request";
      $("missionText").textContent =
        "Create a relief request or select one from the queue to build a dispatch plan.";
      ["missionDrone", "missionDistance", "missionRound", "missionBattery", "missionPayload"].forEach(
        (id) => ($(id).textContent = "—"),
      );
      $("missionSafety").textContent =
        "Dispatch plans use the fleet profiles and the drone base for this city.";
      $("sortiePlan").innerHTML = "";
      renderDroneRoutes(null);
      $("assignBtn").disabled = true;
      $("assignBtn").textContent = "Dispatch drones";
      $("completeBtn").disabled = true;
      $("planRouteBtn").disabled = true;
    };
    if (!r) return reset();
    if (computeDroneRoutes(r)) {
      saveAll();
      queueMapRedraw();
    }
    if (r.route && (!plannedRoute || plannedRoute.requestId !== r.id)) plannedRoute = r.route;
    const km = missionKm(r),
      locked = (r.sorties || []).length > 0;
    const plan = locked ? null : ["New"].includes(r.status) ? planAllocation(r) : null;
    const sorties = locked ? r.sorties : plan && plan.ok ? plan.sorties : [];
    const usedDrones = [...new Set(sorties.map((s) => s.droneId))];
    const firstDrone = drones.find((d) => d.id === usedDrones[0]);
    const delivered = (r.sorties || []).filter((s) => s.status === "Delivered").reduce((a, s) => a + s.kg, 0);
    const baseSet = !!bases[r.region]?.configured;

    $("missionBadge").textContent = r.status.toUpperCase();
    $("missionBadge").className =
      "badge " + (r.status === "In flight" ? "live" : r.status === "New" ? "wait" : "");
    $("missionTitle").textContent = `${r.supply} · ${r.priority} priority`;
    $("missionText").textContent = `${r.id} · ${r.name} · ${r.area}`;
    const kmsAll = drones.map((d) => missionKmFor(r, d)).filter(Number.isFinite);
    const spread = r.droneRoutes && kmsAll.length > 1 && Math.max(...kmsAll) - Math.min(...kmsAll) > 0.005;
    $("missionDistance").textContent = spread
      ? `${Math.min(...kmsAll).toFixed(2)}–${Math.max(...kmsAll).toFixed(2)} km (shortest route per drone)`
      : `${(r.droneRoutes && kmsAll.length ? kmsAll[0] : km).toFixed(2)} km ${r.routeDistance || (r.droneRoutes && Object.values(r.droneRoutes).some((x) => x.ok)) ? "(planned route)" : baseSet ? "(straight line)" : "(from city reference)"}`;
    const kmFirst =
      firstDrone && Number.isFinite(missionKmFor(r, firstDrone)) ? missionKmFor(r, firstDrone) : km;
    $("missionRound").textContent =
      `${(2 * kmFirst).toFixed(1)} km round trip${firstDrone ? ` (${firstDrone.id})` : ""} · ~${fmtMin(flightMin(firstDrone || {}, kmFirst))} airborne`;
    $("missionPayload").textContent =
      `${fmtKg(r.payload)}${locked ? ` · ${fmtKg(delivered)} delivered` : ""}`;
    $("missionDrone").textContent = sorties.length
      ? `${usedDrones.length} drone${usedDrones.length > 1 ? "s" : ""} · ${sorties.length} sortie${sorties.length > 1 ? "s" : ""}`
      : "No eligible drone";

    if (r.status === "Delivered")
      $("missionBattery").textContent =
        `Completed ${new Date(r.deliveredAt || Date.now()).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`;
    else if (locked) {
      const left = r.sorties.filter((s) => s.status !== "Delivered").length;
      $("missionBattery").textContent = `${left} sortie${left === 1 ? "" : "s"} remaining`;
    } else if (plan && plan.ok)
      $("missionBattery").textContent = `~${fmtMin(plan.totalMin)} · first drop ~${fmtMin(plan.firstDrop)}`;
    else $("missionBattery").textContent = "—";

    let note;
    if (plan && !plan.ok) note = `Cannot dispatch: ${plan.reason}`;
    else if (plan && plan.ok) {
      note =
        plan.sorties.length > 1
          ? Number(r.payload) > plan.maxSingle
            ? `Load of ${fmtKg(r.payload)} exceeds the largest single-drone limit (${fmtKg(plan.maxSingle)}), so it is split into ${plan.sorties.length} sorties across ${plan.drones.length} drone${plan.drones.length > 1 ? "s" : ""}${plan.drones.length < plan.sorties.length ? " with repeat trips" : ""}.`
            : `Split into ${plan.sorties.length} sorties to finish sooner.`
          : `Single sortie by ${plan.drones[0]}.`;
      note += ` Each sortie keeps at least ${RESERVE_PCT}% battery on landing.`;
    } else if (r.status === "Delivered")
      note = `All ${fmtKg(r.payload)} delivered in ${(r.sorties || []).length} sortie(s).`;
    else
      note =
        "Launch each sortie when the crew confirms the drone is loaded, then confirm it when the drone is back.";
    if (!baseSet)
      note += " Drone base not set for this city: distance is measured from the city reference point.";
    $("missionSafety").textContent = note;

    $("sortiePlan").innerHTML = sorties.length
      ? `<div class="sortie-head">${locked ? "Sortie board" : "Proposed dispatch plan"}</div>` +
        sorties.map((s) => sortieRow(r, s)).join("")
      : "";
    renderDroneRoutes(r);

    const launchable = locked ? r.sorties.filter((s) => canLaunch(r, s).ok) : [];
    const airborne = locked ? r.sorties.filter((s) => s.status === "In flight") : [];
    if (r.status === "New") {
      $("assignBtn").disabled = !(plan && plan.ok);
      $("assignBtn").textContent =
        plan && plan.ok
          ? `Dispatch ${usedDrones.length} drone${usedDrones.length > 1 ? "s" : ""} · ${sorties.length} sortie${sorties.length > 1 ? "s" : ""}`
          : "Dispatch drones";
    } else if (["Assigned", "In flight"].includes(r.status)) {
      $("assignBtn").disabled = !launchable.length;
      $("assignBtn").textContent = launchable.length
        ? `Launch ${launchable.length} ready sortie${launchable.length > 1 ? "s" : ""}`
        : "Waiting for drones";
    } else {
      $("assignBtn").disabled = true;
      $("assignBtn").textContent = r.status === "Delivered" ? "Mission delivered" : "Mission cancelled";
    }
    $("completeBtn").disabled = !airborne.length;
    $("completeBtn").textContent = airborne.length
      ? `Confirm ${airborne.length} airborne sortie${airborne.length > 1 ? "s" : ""} complete`
      : "Confirm sortie complete";
    $("planRouteBtn").disabled = !(
      r.lat &&
      r.lon &&
      (baseSet || drones.some((d) => d.home && d.home.region === r.region)) &&
      ["New", "Assigned"].includes(r.status) &&
      !airborne.length
    );
    $("planRouteBtn").textContent = r.droneRoutes ? "Recalculate drone routes" : "Find best routes";
  }

  function logEvent(message) {
    events.unshift({ at: new Date().toISOString(), message });
    events = events.slice(0, 30);
    store.save("events", events);
    renderActivity();
  }
  function renderActivity() {
    $("activityLog").innerHTML = events.length
      ? events
          .slice(0, 5)
          .map(
            (e) =>
              `<div style="padding:4px 0;border-bottom:1px solid #eef2f6"><b>${esc(e.message)}</b><small style="display:block;color:var(--muted)">${new Date(e.at).toLocaleString()}</small></div>`,
          )
          .join("")
      : "No recent activity.";
  }
  function renderAll() {
    const overview = region.id === "india";
    ["setBaseBtn", "addZoneBtn", "clearZonesBtn"].forEach((id) => ($(id).disabled = overview));
    renderQueue();
    renderActivity();
    renderFleet();
    renderMission();
    const open = requests.filter((r) => ["Assigned", "In flight"].includes(r.status)).length,
      ready = drones.filter((d) => d.status === "Ready").length,
      avg = drones.length ? Math.round(drones.reduce((a, d) => a + d.battery, 0) / drones.length) : 0;
    $("metricMissions").textContent = open;
    $("metricReady").textContent = drones.length ? `${ready} / ${drones.length}` : "—";
    $("metricQueue").textContent = requests.filter((r) => r.status === "New").length;
    $("metricBattery").textContent = drones.length ? avg + "%" : "—";
    if (map) renderMarkers();
  }
  function selectRequest(id) {
    selectedId = id;
    const r = requests.find((x) => x.id === id);
    if (r) {
      if (region.id !== r.region) setRegion(r.region);
      else renderAll();
      focusDroneId = null;
      renderMission();
      fitMapToRoutes(r);
      document.querySelector(".main-grid").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
  function saveAll() {
    store.save("drones", drones);
    store.save("requests", requests);
    store.save("events", events);
  }
  async function hydrateBackendStore() {
    try {
      const response = await fetch("/api/store", { cache: "no-store" });
      if (!response.ok) throw new Error("Store API unavailable");
      const payload = await response.json(),
        remote = payload.store || {},
        local = { drones, requests, incidents, events, zones: noFlyZones, bases, region: region.id };
      for (const key of Object.keys(local)) {
        if (Object.prototype.hasOwnProperty.call(remote, key)) {
          try {
            localStorage.setItem("resq_" + key, JSON.stringify(remote[key].value));
          } catch {}
        } else store.save(key, local[key]);
      }
      drones = store
        .read("drones", [])
        .filter(
          (d) =>
            !(
              ["RQ-01", "RQ-02", "RQ-03", "RQ-04", "RQ-05"].includes(d.id) &&
              ["Swift · Multirotor", "Hawk · Heavy lift", "Kestrel · Long range"].includes(d.model)
            ),
        );
      requests = store.read("requests", []).filter((r) => !["RQ-1001", "RQ-1002", "RQ-1003"].includes(r.id));
      incidents = store.read("incidents", []);
      events = store.read("events", []);
      noFlyZones = store.read("zones", []);
      bases = store.read("bases", {});
      region = REGIONS.find((x) => x.id === store.read("region", "pune")) || REGIONS[0];
      $("regionSelect").value = region.id;
      selectedId = null;
      migrateRequests();
      buildMap();
      renderAll();
      renderIncidents();
    } catch (err) {
      console.warn("Using browser-local fallback storage:", err.message);
    }
  }
  /* ================= Request form: offline place search + distance from base ================= */
  const PLACE_KIND = {
    hospital: "Hospital",
    clinic: "Clinic",
    school: "School",
    college: "College",
    university: "University",
    fire_station: "Fire station",
    police: "Police",
    community_centre: "Community centre",
    bus_station: "Bus station",
    station: "Railway station",
    airport: "Airport",
    suburb: "Area",
    neighbourhood: "Neighbourhood",
    quarter: "Area",
    village: "Village",
    locality: "Locality",
    hamlet: "Hamlet",
    town: "Town",
  };
  const AREA_KINDS = ["suburb", "neighbourhood", "quarter", "town", "village", "locality"];
  let formLoc = null; // {lat, lon, regionId, label}
  let pickMode = null; // 'request' | 'incident' while the operator picks a point on the map

  function regionForPoint(lat, lon) {
    return (
      Object.keys(MAP_BOUNDS).find((id) => {
        const b = MAP_BOUNDS[id];
        return lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east;
      }) || null
    );
  }
  function placesFor(regionId) {
    if (regionId === "india")
      return Object.entries(GAZETTEER).flatMap(([c, rows]) => rows.map((p) => ({ c, p })));
    return (GAZETTEER[regionId] || []).map((p) => ({ c: regionId, p }));
  }
  function searchPlaces(q) {
    q = q.trim().toLowerCase();
    if (q.length < 2) return [];
    const seen = new Set(),
      scored = [];
    for (const it of placesFor(region.id)) {
      const n = it.p[0].toLowerCase();
      let sc = n.startsWith(q)
        ? 0
        : n.split(/[\s,()\-\/]+/).some((w) => w.startsWith(q))
          ? 1
          : n.includes(q)
            ? 2
            : -1;
      if (sc < 0) continue;
      if (AREA_KINDS.includes(it.p[3])) sc -= 0.5;
      const key = it.c + "|" + n;
      if (seen.has(key)) continue;
      seen.add(key);
      scored.push([sc, it]);
    }
    scored.sort((a, b) => a[0] - b[0] || a[1].p[0].length - b[1].p[0].length);
    return scored.slice(0, 8).map((x) => x[1]);
  }
  function nearestPlace(regionId, lat, lon) {
    let best = null;
    for (const p of GAZETTEER[regionId] || []) {
      const km = dist(lat, lon, p[1], p[2]) * (AREA_KINDS.includes(p[3]) ? 1 : 1.6);
      if (!best || km < best.score) best = { score: km, name: p[0], km: dist(lat, lon, p[1], p[2]) };
    }
    return best;
  }
  function cityName(id) {
    return (REGIONS.find((x) => x.id === id)?.name || id).split(",")[0];
  }

  function setFormLocation(lat, lon, regionId, label) {
    formLoc = { lat, lon, regionId, label };
    $("latlon").value = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    const base = baseFor(REGIONS.find((x) => x.id === regionId) || region);
    $("distance").value = dist(base.lat, base.lon, lat, lon).toFixed(2);
    if (label && !$("area").value.trim()) $("area").value = label;
    updateRequestEstimate();
  }
  function updateRequestEstimate() {
    const box = $("requestEstimate");
    if (!formLoc) {
      box.innerHTML =
        "<b>Delivery estimate</b><span>Search for a place, pick it on the map or type coordinates. Distance from the drone base is calculated automatically.</span>";
      return;
    }
    const regionId = formLoc.regionId,
      base = baseFor(REGIONS.find((x) => x.id === regionId) || region);
    const km = Number($("distance").value) || dist(base.lat, base.lon, formLoc.lat, formLoc.lon);
    const payload = Number($("payload").value);
    const near = nearestPlace(regionId, formLoc.lat, formLoc.lon);
    const plan =
      payload > 0
        ? planAllocation({
            id: "__preview",
            payload,
            distance: km,
            region: regionId,
            lat: formLoc.lat,
            lon: formLoc.lon,
          })
        : null;
    const lines = [
      `<b>Delivery estimate · ${esc(cityName(regionId))}</b>`,
      `<span>📍 ${formLoc.lat.toFixed(5)}, ${formLoc.lon.toFixed(5)}${near ? ` · ${near.km < 0.3 ? "" : `${near.km.toFixed(1)} km from `}${esc(near.name)}` : ""}</span>`,
      `<span>Distance from ${base.configured ? "drone base" : "city reference point"}: <strong>${km.toFixed(2)} km</strong> straight line · ~${fmtMin((km / DEFAULT_SPEED_KMH) * 60)} each way at ${DEFAULT_SPEED_KMH} km/h</span>`,
    ];
    if (!base.configured)
      lines.push(
        '<span class="warn">No drone base set for this city yet. Set it on the map for accurate distances.</span>',
      );
    if (plan)
      lines.push(
        plan.ok
          ? `<span>Dispatch: <strong>${plan.sorties.length} sortie${plan.sorties.length > 1 ? "s" : ""}</strong> using ${plan.drones.length} drone${plan.drones.length > 1 ? "s" : ""}${payload > plan.maxSingle ? ` (load exceeds the ${fmtKg(plan.maxSingle)} single-drone limit)` : ""} · est. completion ~${fmtMin(plan.totalMin)}</span>`
          : `<span class="warn">${esc(plan.reason)}</span>`,
      );
    box.innerHTML = lines.join("");
  }
  function parseLatLon(raw) {
    const m = String(raw)
      .trim()
      .match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (!m) return null;
    const lat = Number(m[1]),
      lon = Number(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
  }
  function renderSuggestions() {
    const list = searchPlaces($("area").value),
      box = $("placeSuggest");
    if (!list.length) {
      box.classList.remove("show");
      box.innerHTML = "";
      return;
    }
    box.innerHTML = list
      .map((it, i) => {
        const base = baseFor(REGIONS.find((x) => x.id === it.c));
        const km = dist(base.lat, base.lon, it.p[1], it.p[2]);
        return `<button type="button" data-i="${i}"><b>${esc(it.p[0])}</b><small>${PLACE_KIND[it.p[3]] || "Place"} · ${esc(cityName(it.c))} · ${km.toFixed(1)} km from base</small></button>`;
      })
      .join("");
    box._items = list;
    box.classList.add("show");
  }
  $("area").addEventListener("input", () => {
    renderSuggestions();
  });
  $("area").addEventListener("keydown", (e) => {
    const box = $("placeSuggest");
    if (e.key === "Enter" && box.classList.contains("show") && box._items?.length) {
      e.preventDefault();
      const it = box._items[0];
      $("area").value = `${it.p[0]}, ${cityName(it.c)}`;
      setFormLocation(it.p[1], it.p[2], it.c);
      box.classList.remove("show");
    } else if (e.key === "Escape") box.classList.remove("show");
  });
  $("area").addEventListener("blur", () => setTimeout(() => $("placeSuggest").classList.remove("show"), 180));
  $("placeSuggest").addEventListener("mousedown", (e) => {
    const b = e.target.closest("button[data-i]");
    if (!b) return;
    e.preventDefault();
    const it = $("placeSuggest")._items[Number(b.dataset.i)];
    $("area").value = `${it.p[0]}, ${cityName(it.c)}`;
    setFormLocation(it.p[1], it.p[2], it.c);
    $("placeSuggest").classList.remove("show");
  });
  $("latlon").addEventListener("input", () => {
    const p = parseLatLon($("latlon").value);
    if (!p) return;
    const regionId = region.id === "india" ? regionForPoint(p.lat, p.lon) : region.id;
    if (!regionId) {
      $("requestEstimate").innerHTML =
        '<b>Delivery estimate</b><span class="warn">These coordinates are outside every mapped city.</span>';
      formLoc = null;
      return;
    }
    formLoc = { lat: p.lat, lon: p.lon, regionId };
    const base = baseFor(REGIONS.find((x) => x.id === regionId));
    $("distance").value = dist(base.lat, base.lon, p.lat, p.lon).toFixed(2);
    updateRequestEstimate();
  });
  $("payload").addEventListener("input", updateRequestEstimate);
  $("distance").addEventListener("input", updateRequestEstimate);

  function startPick(kind) {
    if (region.id === "india") {
      toast("Open a city map first, then pick the point.");
      return;
    }
    pickMode = kind;
    $(kind === "request" ? "modalBg" : "incidentModal").classList.remove("show");
    $("pickBanner").textContent =
      `Click the ${kind === "request" ? "delivery point" : "incident location"} on the ${cityName(region.id)} map · Esc to cancel`;
    $("pickBanner").classList.add("show");
    $("map").classList.add("picking");
    document.querySelector(".main-grid").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function endPick(lat, lon) {
    const kind = pickMode;
    pickMode = null;
    $("pickBanner").classList.remove("show");
    $("map").classList.remove("picking");
    if (!kind) return;
    if (kind === "dronehome") {
      setDroneHome(lat, lon);
      return;
    }
    if (lat != null) {
      const near = nearestPlace(region.id, lat, lon);
      const label = near
        ? `${near.km < 0.3 ? "" : "Near "}${near.name}, ${cityName(region.id)}`
        : `Map pin · ${lat.toFixed(4)}, ${lon.toFixed(4)}`;
      if (kind === "request") {
        if (!$("area").value.trim()) $("area").value = label;
        setFormLocation(lat, lon, region.id, label);
      } else {
        $("incidentCoords").value = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
        if (!$("incidentArea").value.trim()) $("incidentArea").value = label;
      }
    }
    $(kind === "request" ? "modalBg" : "incidentModal").classList.add("show");
  }
  $("pickOnMap").onclick = () => startPick("request");
  $("incidentPick").onclick = () => startPick("incident");
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pickMode) endPick(null, null);
  });

  function addForm() {
    $("requestForm").reset();
    formLoc = null;
    $("placeSuggest").classList.remove("show");
    $("modalTitle").textContent = "Create relief request";
    $("areaHint").textContent =
      region.id === "india"
        ? "Searching places across all mapped cities. The request is filed under the matching city."
        : `Searching places in ${cityName(region.id)} (offline OpenStreetMap index).`;
    updateRequestEstimate();
    $("modalBg").classList.add("show");
    $("recipient").focus();
  }

  function submitRequest(e) {
    e.preventDefault();
    const p = parseLatLon($("latlon").value);
    if (!p) {
      toast("Choose a delivery location: search a place, pick on the map or enter latitude, longitude.");
      $("area").focus();
      return;
    }
    const regionId = formLoc?.regionId || (region.id === "india" ? regionForPoint(p.lat, p.lon) : region.id);
    if (!regionId) {
      toast("That location is outside the mapped cities.");
      return;
    }
    const distance = Number($("distance").value);
    if (!Number.isFinite(distance) || distance <= 0) {
      toast("Distance from base could not be calculated. Re-select the location.");
      return;
    }
    const r = {
      id: "RQ-" + Date.now().toString().slice(-7),
      name: $("recipient").value.trim(),
      contact: $("contact").value.trim(),
      area: $("area").value.trim(),
      supply: $("supply").value,
      payload: Number($("payload").value),
      distance: +distance.toFixed(3),
      priority: $("priority").value,
      status: "New",
      region: regionId,
      lat: p.lat,
      lon: p.lon,
      baseConfigured: !!bases[regionId]?.configured,
      created: Date.now(),
    };
    if (!r.name || !r.area || !Number.isFinite(r.payload) || r.payload <= 0) {
      toast("Check the requester name, location and payload fields.");
      return;
    }
    requests.unshift(r);
    selectedId = r.id;
    logEvent(
      `${r.id} logged: ${fmtKg(r.payload)} ${r.supply} to ${r.area} (${r.distance.toFixed(2)} km from base)`,
    );
    saveAll();
    $("requestForm").reset();
    formLoc = null;
    $("modalBg").classList.remove("show");
    if (region.id !== regionId) setRegion(regionId);
    else {
      renderAll();
      renderOfflineMap();
    }
    const plan = planAllocation(r);
    toast(
      plan.ok
        ? `${r.id} saved · ${r.distance.toFixed(2)} km from base · ${plan.sorties.length} sortie(s) proposed.`
        : `${r.id} saved. ${plan.reason}`,
    );
  }

  $("newRequest").onclick = addForm;
  document.querySelectorAll('[data-open="request"]').forEach((n) => (n.onclick = addForm));
  $("cancel").onclick = () => $("modalBg").classList.remove("show");
  $("modalBg").onclick = (e) => {
    if (e.target === $("modalBg")) $("modalBg").classList.remove("show");
  };
  $("requestForm").onsubmit = submitRequest;
  $("regionSelect").onchange = (e) => setRegion(e.target.value);
  $("missionSelect").onchange = (e) => {
    if (e.target.value) selectRequest(e.target.value);
  };
  $("filterStatus").onchange = renderQueue;
  $("filterPriority").onchange = renderQueue;
  async function backendMissionAction(action, missionId, droneId, regionId) {
    // Records the state change in the backend mission log (SQLite).
    // If the page is opened without the backend, the change is kept in browser storage.
    if (!(location.protocol === "http:" || location.protocol === "https:")) return { offline: true };
    let response;
    try {
      response = await fetch(`/api/missions/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mission_id: missionId, drone_id: droneId, region: regionId }),
      });
    } catch (err) {
      return { offline: true };
    }
    let payload = {};
    try {
      payload = await response.json();
    } catch {}
    if (!response.ok || !payload.ok) {
      toast(`Mission log rejected ${action} for ${missionId}: ${payload.error || response.status}`);
      return null;
    }
    return payload;
  }

  async function launchSortie(r, s) {
    const c = canLaunch(r, s);
    if (!c.ok) {
      toast(`S${s.n} cannot launch: ${c.why}`);
      return false;
    }
    const d = drones.find((x) => x.id === s.droneId);
    const res = await backendMissionAction("start", s.missionId, d.id, r.region);
    if (!res) return false;
    s.status = "In flight";
    s.launchedAt = Date.now();
    d.status = "In flight";
    r.status = "In flight";
    logEvent(`${r.id} · S${s.n} launched: ${d.id} carrying ${fmtKg(s.kg)} to ${r.area}`);
    return true;
  }

  async function confirmSortie(r, s) {
    if (s.status !== "In flight") return false;
    const d = drones.find((x) => x.id === s.droneId);
    const res = await backendMissionAction("complete", s.missionId, s.droneId, r.region);
    if (!res) return false;
    s.status = "Delivered";
    s.completedAt = Date.now();
    r.deliveredKg = +(Number(r.deliveredKg || 0) + s.kg).toFixed(2);
    if (d) {
      d.battery = Math.max(0, +(d.battery - tripPct(d, sortieKm(r, s))).toFixed(1));
      d.sorties = (d.sorties || 0) + 1;
      const next = nextPlannedFor(r, d.id);
      if (next) d.status = d.battery - tripPct(d, sortieKm(r, next)) >= RESERVE_PCT ? "Assigned" : "Charging";
      else d.status = d.battery < 100 ? "Charging" : "Ready";
    }
    if (r.sorties.every((x) => x.status === "Delivered")) {
      r.status = "Delivered";
      r.deliveredAt = Date.now();
      logEvent(`${r.id} delivered: ${fmtKg(r.payload)} to ${r.area} in ${r.sorties.length} sortie(s)`);
    } else {
      if (!r.sorties.some((x) => x.status === "In flight")) r.status = "Assigned";
      logEvent(`${r.id} · S${s.n} complete: ${fmtKg(s.kg)} delivered by ${s.droneId}`);
    }
    return true;
  }

  $("assignBtn").onclick = async () => {
    const r = requests.find((x) => x.id === selectedId);
    if (!r) return;
    const btn = $("assignBtn");
    btn.disabled = true;
    try {
      if (r.status === "New") {
        const plan = planAllocation(r);
        if (!plan.ok) {
          toast(plan.reason);
          return;
        }
        const sorties = plan.sorties.map((s) => ({ ...s, missionId: `${r.id}-S${s.n}` }));
        for (const s of sorties) {
          if (!(await backendMissionAction("assign", s.missionId, s.droneId, r.region))) return;
        }
        r.sorties = sorties;
        r.status = "Assigned";
        r.assignedAt = Date.now();
        r.deliveredKg = 0;
        plan.drones.forEach((id) => {
          const d = drones.find((x) => x.id === id);
          if (d && d.status === "Ready") d.status = "Assigned";
        });
        logEvent(
          `${r.id} dispatched: ${plan.drones.join(", ")} · ${sorties.length} sortie(s) for ${fmtKg(r.payload)}`,
        );
        saveAll();
        renderAll();
        toast(
          `Dispatch plan locked: ${plan.drones.length} drone(s), ${sorties.length} sortie(s). Launch each sortie when it is loaded.`,
        );
      } else if (["Assigned", "In flight"].includes(r.status)) {
        const ready = r.sorties.filter((s) => canLaunch(r, s).ok);
        if (!ready.length) {
          toast("No sortie can launch yet: drones are airborne or charging.");
          return;
        }
        let n = 0;
        for (const s of ready) if (await launchSortie(r, s)) n++;
        saveAll();
        renderAll();
        renderOfflineMap();
        if (n)
          toast(
            `${n} sortie(s) launched. Positions on the map are estimated from launch time and cruise speed.`,
          );
      }
    } finally {
      renderMission();
    }
  };

  $("completeBtn").onclick = async () => {
    const r = requests.find((x) => x.id === selectedId);
    if (!r || !r.sorties) return;
    let n = 0;
    for (const s of r.sorties.filter((x) => x.status === "In flight")) if (await confirmSortie(r, s)) n++;
    saveAll();
    renderAll();
    renderOfflineMap();
    if (n)
      toast(r.status === "Delivered" ? `${r.id} fully delivered.` : `${n} sortie(s) confirmed complete.`);
  };

  $("sortiePlan").onclick = async (e) => {
    const b = e.target.closest("button[data-launch],button[data-confirm]");
    if (!b) return;
    const r = requests.find((x) => x.id === selectedId);
    if (!r || !r.sorties) return;
    const s = r.sorties.find((x) => x.n === Number(b.dataset.launch || b.dataset.confirm));
    if (!s) return;
    b.disabled = true;
    const ok = b.dataset.launch ? await launchSortie(r, s) : await confirmSortie(r, s);
    saveAll();
    renderAll();
    renderOfflineMap();
    if (ok)
      toast(
        b.dataset.launch
          ? `S${s.n} launched with ${s.droneId}.`
          : r.status === "Delivered"
            ? `${r.id} fully delivered.`
            : `S${s.n} confirmed complete.`,
      );
  };

  $("setBaseBtn").onclick = () => {
    baseMode = !baseMode;
    zoneMode = false;
    $("setBaseBtn").textContent = baseMode ? "Click map to set base…" : "⌂ Set drone base";
    $("addZoneBtn").textContent = "＋ Avoid zone";
    toast(baseMode ? "Click the real drone launch point on the map." : "Base selection cancelled.");
  };
  $("addZoneBtn").onclick = () => {
    baseMode = false;
    $("setBaseBtn").textContent = "⌂ Set drone base";
    zoneMode = !zoneMode;
    $("addZoneBtn").textContent = zoneMode ? "Click map to place…" : "＋ Avoid zone";
    toast(zoneMode ? "Click the map to place a manual 500 m avoid circle." : "Zone placement cancelled.");
  };
  $("clearZonesBtn").onclick = () => {
    noFlyZones = noFlyZones.filter((z) => z.region !== region.id);
    store.save("zones", noFlyZones);
    plannedRoute = null;
    requests.forEach((q) => {
      if (q.region === region.id && q.status === "New") {
        delete q.route;
        delete q.routeDistance;
      }
    });
    saveAll();
    renderMission();
    if (map) renderMarkers();
    else renderOfflineMap();
    toast("Manual avoid zones cleared for " + region.name);
  };
  $("addDrone").onclick = () => {
    $("fleetForm").reset();
    $("fleetModal").classList.add("show");
    $("fleetId").focus();
  };
  $("fleetCancel").onclick = () => $("fleetModal").classList.remove("show");
  $("fleetModal").onclick = (e) => {
    if (e.target === $("fleetModal")) $("fleetModal").classList.remove("show");
  };
  $("fleetForm").onsubmit = (e) => {
    e.preventDefault();
    const id = $("fleetId").value.trim(),
      model = $("fleetModel").value.trim(),
      battery = Number($("fleetBattery").value),
      range = Number($("fleetRange").value),
      payload = Number($("fleetPayload").value),
      chargeRate = Number($("fleetChargeRate").value),
      speed = Number($("fleetSpeed").value) || DEFAULT_SPEED_KMH;
    if (drones.some((d) => d.id.toLowerCase() === id.toLowerCase())) {
      toast("That vehicle ID already exists.");
      return;
    }
    if (
      !id ||
      !model ||
      ![battery, range, payload, chargeRate].every(Number.isFinite) ||
      battery < 0 ||
      battery > 100 ||
      range <= 0 ||
      payload <= 0 ||
      chargeRate <= 0
    ) {
      toast("Enter a unique ID and valid positive vehicle values.");
      return;
    }
    drones.push({ id: id.slice(0, 24), model, status: "Ready", battery, range, payload, chargeRate, speed });
    logEvent(`${id} registered: ${model}, ${payload} kg, ${range} km, ${speed} km/h`);
    saveAll();
    renderAll();
    $("fleetModal").classList.remove("show");
    toast("Fleet profile saved locally. Values are operator-entered, not vehicle telemetry.");
  };
  document.querySelectorAll(".nav[data-go]").forEach(
    (n) =>
      (n.onclick = () => {
        document.querySelectorAll(".nav").forEach((x) => x.classList.remove("active"));
        n.classList.add("active");
        const el = $(n.dataset.go);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }),
  );
  $("regionNav").onclick = (e) => {
    const n = e.target.closest("[data-region]");
    if (n) {
      document.querySelectorAll(".nav").forEach((x) => x.classList.remove("active"));
      n.classList.add("active");
      setRegion(n.dataset.region);
      $("overview").scrollIntoView({ behavior: "smooth" });
    }
  };
  function planAStar(start, end, zones) {
    const maxSpan = Math.max(Math.abs(end.lat - start.lat), Math.abs(end.lon - start.lon)),
      step = Math.max(0.0015, (maxSpan * 2) / 90),
      margin = Math.max(0.008, maxSpan * 0.18),
      minLat = Math.min(start.lat, end.lat) - margin,
      maxLat = Math.max(start.lat, end.lat) + margin,
      minLon = Math.min(start.lon, end.lon) - margin,
      maxLon = Math.max(start.lon, end.lon) + margin,
      rows = Math.ceil((maxLat - minLat) / step) + 1,
      cols = Math.ceil((maxLon - minLon) / step) + 1;
    if (maxSpan > 2 || rows * cols > 12000)
      return {
        ok: false,
        reason: "Planning area is too large for the local grid; choose a nearer launch point.",
      };
    const coord = (r, c) => ({ lat: minLat + r * step, lon: minLon + c * step }),
      nearest = (p) => ({
        r: Math.max(0, Math.min(rows - 1, Math.round((p.lat - minLat) / step))),
        c: Math.max(0, Math.min(cols - 1, Math.round((p.lon - minLon) / step))),
      }),
      inside = (p) => zones.some((z) => dist(p.lat, p.lon, z.lat, z.lon) <= z.radiusKm + 0.03),
      s = nearest(start),
      t = nearest(end),
      key = (r, c) => r * cols + c,
      open = [],
      g = new Map([[key(s.r, s.c), 0]]),
      came = new Map(),
      closed = new Set();
    function push(n) {
      open.push(n);
      let i = open.length - 1;
      while (i) {
        let p = (i - 1) >> 1;
        if (open[p].f <= n.f) break;
        open[i] = open[p];
        i = p;
      }
      open[i] = n;
    }
    function pop() {
      const root = open[0],
        last = open.pop();
      if (open.length) {
        let i = 0;
        while (true) {
          let l = i * 2 + 1,
            r = l + 1;
          if (l >= open.length) break;
          let c = r < open.length && open[r].f < open[l].f ? r : l;
          if (open[c].f >= last.f) break;
          open[i] = open[c];
          i = c;
        }
        open[i] = last;
      }
      return root;
    }
    const startKey = key(s.r, s.c);
    push({ r: s.r, c: s.c, f: dist(start.lat, start.lon, end.lat, end.lon) });
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ];
    let found = false,
      loops = 0;
    while (open.length && loops++ < 30000) {
      const n = pop(),
        nk = key(n.r, n.c);
      if (closed.has(nk)) continue;
      if (n.r === t.r && n.c === t.c) {
        found = true;
        break;
      }
      closed.add(nk);
      const here = coord(n.r, n.c);
      for (const [dr, dc] of dirs) {
        const rr = n.r + dr,
          cc = n.c + dc;
        if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
        const there = coord(rr, cc);
        if (
          inside(there) ||
          zones.some((z) =>
            [0.25, 0.5, 0.75].some(
              (q) =>
                dist(
                  here.lat + (there.lat - here.lat) * q,
                  here.lon + (there.lon - here.lon) * q,
                  z.lat,
                  z.lon,
                ) <= z.radiusKm,
            ),
          )
        )
          continue;
        const kk = key(rr, cc);
        if (closed.has(kk)) continue;
        const ng = g.get(nk) + dist(here.lat, here.lon, there.lat, there.lon);
        if (ng < (g.get(kk) ?? Infinity)) {
          g.set(kk, ng);
          came.set(kk, nk);
          push({ r: rr, c: cc, f: ng + dist(there.lat, there.lon, end.lat, end.lon) });
        }
      }
    }
    if (!found)
      return {
        ok: false,
        reason: zones.length
          ? "No path found around the manual avoid circles at this map resolution. Move the zones or choose another launch point."
          : "Could not construct a path in the planning grid.",
      };
    let ids = [key(t.r, t.c)],
      cur = ids[0];
    while (cur !== startKey) {
      cur = came.get(cur);
      if (cur == null) return { ok: false, reason: "Route reconstruction failed; retry planning." };
      ids.push(cur);
    }
    ids.reverse();
    let pts = [start, ...ids.slice(1, -1).map((k) => coord(Math.floor(k / cols), k % cols)), end];
    const segClear = (a, b) => {
      const n = Math.max(8, Math.ceil(dist(a.lat, a.lon, b.lat, b.lon) / 0.02));
      for (let q = 0; q <= n; q++) {
        const f = q / n,
          la = a.lat + (b.lat - a.lat) * f,
          lo = a.lon + (b.lon - a.lon) * f;
        if (zones.some((z) => dist(la, lo, z.lat, z.lon) <= z.radiusKm + 0.01)) return false;
      }
      return true;
    };
    const gridKm = pts.slice(1).reduce((sum, p, i) => sum + dist(pts[i].lat, pts[i].lon, p.lat, p.lon), 0);
    const compact = [pts[0]];
    let anchor = 0;
    while (anchor < pts.length - 1) {
      let next = anchor + 1;
      for (let j = pts.length - 1; j > anchor + 1; j--) {
        if (segClear(pts[anchor], pts[j])) {
          next = j;
          break;
        }
      }
      compact.push(pts[next]);
      anchor = next;
    }
    if (
      zones.some((z) =>
        compact
          .slice(1)
          .some((b, i) =>
            [0.2, 0.4, 0.6, 0.8].some(
              (q) =>
                dist(
                  compact[i].lat + (b.lat - compact[i].lat) * q,
                  compact[i].lon + (b.lon - compact[i].lon) * q,
                  z.lat,
                  z.lon,
                ) <= z.radiusKm,
            ),
          ),
      )
    )
      return { ok: false, reason: "Final path validation detected a manual avoid-zone intersection." };
    return {
      ok: true,
      points: compact,
      gridDistance: gridKm,
      expanded: closed.size,
      cellM: step * 111320,
      grid: `${rows}×${cols}`,
      distance: compact
        .slice(1)
        .reduce((sum, p, i) => sum + dist(compact[i].lat, compact[i].lon, p.lat, p.lon), 0),
    };
  }
  /* ================= Per-drone shortest routes =================
   * Every drone flies from its own launch point (if the operator set one) or from the city
   * drone base. When a request is selected, A* is run once for each distinct launch point,
   * so every drone gets its own shortest route around the marked avoid zones. Routes are
   * drawn in one colour per drone, listed in the mission panel and used by the dispatch plan.
   */
  var focusDroneId = null; // route highlighted on the map (click a row in "Drone routes")
  var droneHomeTarget = null; // drone whose launch point is being picked on the map
  var lastRouteRun = null; // diagnostics of the last route computation
  var mapRedrawPending = false;
  function droneColor(id) {
    const c = ["#087f73", "#3269aa", "#c77d18", "#8a4fb5", "#2f8f3a", "#b0558f", "#bd5060", "#5b6b7a"],
      i = drones.findIndex((d) => d.id === id);
    return c[(i < 0 ? 0 : i) % c.length];
  }
  function queueMapRedraw() {
    if (mapRedrawPending) return;
    mapRedrawPending = true;
    setTimeout(() => {
      mapRedrawPending = false;
      renderOfflineMap();
    }, 0);
  }
  function droneOrigin(d, regionId) {
    const reg = REGIONS.find((x) => x.id === regionId) || region;
    if (d && d.home && Number.isFinite(d.home.lat) && Number.isFinite(d.home.lon)) {
      if (d.home.region === regionId)
        return {
          lat: d.home.lat,
          lon: d.home.lon,
          own: true,
          configured: true,
          label: d.home.label || "Own launch point",
        };
      return { away: true, region: d.home.region };
    }
    const b = baseFor(reg);
    return {
      lat: b.lat,
      lon: b.lon,
      own: false,
      configured: !!b.configured,
      label: b.configured ? "City drone base" : "City reference centre",
    };
  }
  // One-way distance a particular drone flies for this request (its own route when planned).
  function missionKmFor(r, d) {
    if (!d || !r.region) return missionKm(r);
    const rt = r.droneRoutes && r.droneRoutes[d.id];
    if (rt && rt.ok && rt.distance > 0) return Number(rt.distance);
    if (rt && rt.ok === false) return Infinity; // stationed elsewhere or no clear route
    const o = droneOrigin(d, r.region);
    if (o.away) return Infinity;
    if (o.own && r.lat && r.lon) return dist(o.lat, o.lon, r.lat, r.lon);
    return missionKm(r);
  }
  function sortieKm(r, s) {
    if (s && Number(s.km) > 0) return Number(s.km);
    return missionKmFor(
      r,
      drones.find((x) => x.id === s?.droneId),
    );
  }
  function routeSignature(r) {
    const b = baseFor(REGIONS.find((x) => x.id === r.region) || region);
    const zones = noFlyZones
      .filter((z) => z.region === r.region)
      .map((z) => `${(+z.lat).toFixed(5)},${(+z.lon).toFixed(5)},${z.radiusKm}`)
      .join(";");
    const homes = drones
      .map(
        (d) =>
          `${d.id}@${d.home ? `${d.home.region}:${(+d.home.lat).toFixed(5)},${(+d.home.lon).toFixed(5)}` : "-"}`,
      )
      .join(";");
    return `${r.lat},${r.lon}|${b.configured ? `${b.lat.toFixed(5)},${b.lon.toFixed(5)}` : "ref"}|${zones}|${homes}`;
  }
  function routeRecord(res, o, r) {
    return res.ok
      ? {
          ok: true,
          own: o.own,
          from: o.label,
          origin: { lat: +o.lat.toFixed(6), lon: +o.lon.toFixed(6) },
          points: res.points.map((p) => ({ lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6) })),
          distance: +res.distance.toFixed(3),
          direct: +dist(o.lat, o.lon, r.lat, r.lon).toFixed(3),
          gridDistance: +res.gridDistance.toFixed(3),
          expanded: res.expanded,
          grid: res.grid,
          cellM: Math.round(res.cellM),
          ms: +(res.ms || 0).toFixed(1),
        }
      : {
          ok: false,
          own: o.own,
          from: o.label,
          origin: { lat: +o.lat.toFixed(6), lon: +o.lon.toFixed(6) },
          reason: res.reason,
        };
  }
  // Plans the shortest route for every drone. Returns true when the stored routes changed.
  function computeDroneRoutes(r, force) {
    if (!r || !(r.lat && r.lon) || ["Cancelled", "Delivered"].includes(r.status)) return false;
    const locked = (r.sorties || []).length > 0;
    if (locked && r.droneRoutes && !force) return false; // keep routes stable once dispatched
    const sig = routeSignature(r);
    if (!force && r.droneRoutes && r.routeSig === sig) return false;
    const zones = noFlyZones.filter((z) => z.region === r.region),
      cache = new Map(),
      out = {},
      t0 = performance.now();
    const solve = (o) => {
      const key = `${o.lat.toFixed(6)},${o.lon.toFixed(6)}`;
      if (!cache.has(key)) {
        const t = performance.now(),
          res = planAStar({ lat: o.lat, lon: o.lon }, { lat: r.lat, lon: r.lon }, zones);
        res.ms = performance.now() - t;
        cache.set(key, res);
      }
      return cache.get(key);
    };
    drones.forEach((d) => {
      const o = droneOrigin(d, r.region);
      if (o.away) {
        out[d.id] = { ok: false, away: true, reason: `stationed in ${cityName(o.region)}` };
        return;
      }
      if (!o.configured) return; // no launch point yet: straight line from the reference centre
      out[d.id] = routeRecord(solve(o), o, r);
    });
    r.droneRoutes = out;
    r.routeSig = sig;
    // The route from the city drone base stays the request's main route (map summary, CSV, export).
    const b = baseFor(REGIONS.find((x) => x.id === r.region) || region);
    if (b.configured) {
      const o = { lat: b.lat, lon: b.lon, own: false, label: "City drone base" },
        res = solve(o);
      if (res.ok) {
        r.route = {
          requestId: r.id,
          region: r.region,
          createdAt: new Date().toISOString(),
          points: res.points,
          coordinates: { type: "LineString", coordinates: res.points.map((p) => [p.lon, p.lat]) },
          distance: res.distance,
          direct: dist(b.lat, b.lon, r.lat, r.lon),
          zonesChecked: zones.length,
          gridDistance: res.gridDistance,
          expanded: res.expanded,
          droneId: null,
        };
        r.routeDistance = +res.distance.toFixed(3);
      } else {
        delete r.route;
        delete r.routeDistance;
      }
    }
    const results = [...cache.values()];
    lastRouteRun = {
      requestId: r.id,
      origins: cache.size,
      zones: zones.length,
      ms: performance.now() - t0,
      ok: Object.values(out).filter((x) => x.ok).length,
      blocked: Object.values(out).filter((x) => !x.ok && !x.away).length,
      expanded: results.reduce((a, x) => a + (x.expanded || 0), 0),
      first: results.find((x) => x.ok) || null,
    };
    if (r.id === selectedId) {
      plannedRoute = r.route || null;
      renderRouteDiagnostics();
    }
    return true;
  }
  function renderRouteDiagnostics() {
    const box = $("routeDiagnostics"),
      x = lastRouteRun;
    if (!box || !x) return;
    box.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:10px">${[
      ["Algorithm", "A* (8-neighbour grid) + line-of-sight smoothing"],
      ["Heuristic", "Haversine distance (admissible)"],
      ["Request", x.requestId],
      ["Launch points routed", `${x.origins} (one A* search each)`],
      ["Drone routes", `${x.ok} found${x.blocked ? ` · ${x.blocked} blocked` : ""}`],
      ["Avoid zones checked", x.zones],
      ["Grid", x.first ? `${x.first.grid} cells · ~${Math.round(x.first.cellM)} m resolution` : "—"],
      ["Cells searched", x.expanded],
      ["Compute time", `${x.ms.toFixed(1)} ms`],
    ]
      .map(
        ([a, b]) =>
          `<tr><td style="padding:2px 0;color:var(--muted)">${a}</td><td style="padding:2px 0;text-align:right;font-weight:600">${esc(b)}</td></tr>`,
      )
      .join("")}</table>`;
  }
  // Why each drone can or cannot fly this request (shown in the panel and used to dim routes).
  function droneRouteStatus(r) {
    const out = {},
      locked = (r.sorties || []).length > 0;
    drones.forEach((d) => {
      const rt = r.droneRoutes?.[d.id],
        o = droneOrigin(d, r.region);
      if (o.away) {
        out[d.id] = { eligible: false, why: `Stationed in ${cityName(o.region)}` };
        return;
      }
      if (rt && rt.ok === false) {
        out[d.id] = { eligible: false, why: "No clear route around the avoid zones" };
        return;
      }
      if (locked) {
        const n = r.sorties.filter((s) => s.droneId === d.id && s.status !== "Cancelled").length;
        out[d.id] = n
          ? { eligible: true, why: `${n} sortie${n > 1 ? "s" : ""} in this dispatch` }
          : { eligible: false, why: "Not in this dispatch" };
        return;
      }
      const km = missionKmFor(r, d),
        pct = tripPct(d, km);
      if (!(d.payload > 0 && d.range > 0))
        out[d.id] = { eligible: false, why: "Profile has no payload or range" };
      else if (pct > 100 - RESERVE_PCT)
        out[d.id] = {
          eligible: false,
          why: `Round trip needs ${Math.round(pct)}% battery (limit ${100 - RESERVE_PCT}%)`,
        };
      else if (busyDrone(d.id, r.id)) out[d.id] = { eligible: false, why: "Busy on another mission" };
      else if (!["Ready", "Charging", "Assigned"].includes(d.status))
        out[d.id] = { eligible: false, why: d.status };
      else out[d.id] = { eligible: true, why: `Uses ${Math.round(pct)}% per round trip` };
    });
    return out;
  }
  function droneRouteRows(r) {
    const st = droneRouteStatus(r),
      locked = (r.sorties || []).length > 0;
    return drones.map((d) => {
      const rt = r.droneRoutes?.[d.id],
        km = missionKmFor(r, d),
        s = st[d.id] || {};
      const oneWay = Number.isFinite(km) ? (km / droneSpeed(d)) * 60 : null;
      return {
        d,
        rt,
        km,
        s,
        oneWay,
        color: droneColor(d.id),
        drawn: !!(rt && rt.ok && rt.points?.length > 1) && (!locked || s.eligible),
      };
    });
  }
  function renderDroneRoutes(r) {
    const box = $("droneRoutes");
    if (!box) return;
    if (!r || !(r.lat && r.lon) || r.status === "Cancelled" || !drones.length) {
      box.innerHTML = "";
      return;
    }
    const rows = droneRouteRows(r);
    const fastest = rows
      .filter((x) => x.s.eligible && x.oneWay != null)
      .sort((a, b) => a.oneWay - b.oneWay)[0];
    const noOrigin = rows.some((x) => !x.rt && !droneOrigin(x.d, r.region).configured);
    box.innerHTML =
      `<div class="sortie-head">Shortest route for each drone</div>` +
      rows
        .map((x) => {
          const det =
            x.rt && x.rt.ok && x.rt.direct > 0 ? Math.max(0, (x.rt.distance / x.rt.direct - 1) * 100) : null;
          const where =
            x.rt && x.rt.ok
              ? x.rt.own
                ? "own launch point"
                : "drone base"
              : x.rt?.away
                ? "other city"
                : "straight line";
          const dist1 = Number.isFinite(x.km)
            ? `${x.km.toFixed(2)} km${det != null && det >= 0.5 ? ` (+${det.toFixed(0)}%)` : ""}`
            : "—";
          return (
            `<button type="button" class="droute${focusDroneId === x.d.id ? " on" : ""}${x.s.eligible ? "" : " off"}" data-focus-drone="${esc(x.d.id)}" title="Highlight ${esc(x.d.id)}'s route on the map">` +
            `<i style="background:${x.color}"></i><b>${esc(x.d.id)}</b><span>${dist1} · ${where}</span>` +
            `<span>${x.oneWay != null ? `~${fmtMin(x.oneWay)} to drop` : ""}</span><em>${esc(x.s.why || "")}</em></button>`
          );
        })
        .join("") +
      `<small class="droute-note">${fastest ? `Fastest to reach ${esc(r.area.split(",")[0])}: <b>${esc(fastest.d.id)}</b> · ~${fmtMin(fastest.oneWay)} one way.` : "No drone can currently fly this request."}${noOrigin ? " Set the drone base on the map to plan routes for drones without their own launch point." : ""} Click a drone to highlight its route.</small>`;
  }
  function droneRouteSummaryHtml(r) {
    const rows = droneRouteRows(r).filter((x) => x.drawn);
    if (!rows.length) return "";
    const kms = rows.map((x) => x.km),
      lo = Math.min(...kms),
      hi = Math.max(...kms);
    const fastest = rows.filter((x) => x.s.eligible).sort((a, b) => a.oneWay - b.oneWay)[0];
    const zones = noFlyZones.filter((z) => z.region === r.region).length;
    return (
      `<b>Shortest routes · ${rows.length} drone${rows.length > 1 ? "s" : ""}</b> · ${lo.toFixed(2)}${hi - lo > 0.005 ? `–${hi.toFixed(2)}` : ""} km one way<br>` +
      `<span style="color:#6a7d8e">${rows.map((x) => `<b style="color:${x.color}">${esc(x.d.id)}</b> ${x.km.toFixed(2)} km`).join(" · ")}</span>` +
      `<br><span style="color:#6a7d8e">${fastest ? `Fastest: ${esc(fastest.d.id)} ~${fmtMin(fastest.oneWay)} to drop · ` : ""}${zones} avoid zone(s) checked</span>`
    );
  }
  // SVG for every drone's route. Drones sharing a launch point fly the same path, so their
  // lines are drawn side by side (offset) to keep each drone's colour visible.
  function droneRoutesMarkup(r, toXY, k) {
    const rows = droneRouteRows(r).filter((x) => x.drawn);
    if (!rows.length) return "";
    const groups = new Map();
    rows.forEach((x) => {
      const key = x.rt.points.map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`).join(" ");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(x);
    });
    let under = "",
      over = "",
      ends = "",
      labels = "";
    const w = (v) => (v * k).toFixed(2);
    groups.forEach((arr) => {
      const pts = arr[0].rt.points.map((p) => toXY(p.lat, p.lon)),
        [x0, y0] = pts[0],
        [x1, y1] = pts.at(-1);
      const len = Math.hypot(x1 - x0, y1 - y0) || 1,
        nx = -(y1 - y0) / len,
        ny = (x1 - x0) / len,
        gap = 4.4 * k;
      under += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="#4d6477" stroke-width="${w(1.4)}" stroke-dasharray="${w(6)} ${w(5)}" opacity=".5"/>`;
      arr.forEach((x, i) => {
        const off = (i - (arr.length - 1) / 2) * gap;
        const line = pts
          .map(([a, b]) => `${(a + nx * off).toFixed(1)},${(b + ny * off).toFixed(1)}`)
          .join(" ");
        const focus = focusDroneId === x.d.id,
          op = focusDroneId ? (focus ? 1 : 0.22) : x.s.eligible ? 1 : 0.45;
        under += `<polyline points="${line}" fill="none" stroke="#ffffff" stroke-width="${w(focus ? 9 : 6.6)}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
        over += `<polyline points="${line}" fill="none" stroke="${x.color}" stroke-width="${w(focus ? 5.2 : 3.4)}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"${x.s.eligible ? "" : ` stroke-dasharray="${w(5)} ${w(4)}"`} marker-mid="url(#routeArrow)" class="route-line drone-route" data-route-drone="${esc(x.d.id)}"><title>${esc(x.d.id)} · ${x.km.toFixed(2)} km one way from ${esc(x.rt.from)} · ${esc(x.s.why || "")}</title></polyline>`;
      });
      ends += `<circle cx="${x0.toFixed(1)}" cy="${y0.toFixed(1)}" r="${w(6.5)}" fill="${arr[0].rt.own ? arr[0].color : "#087f73"}" stroke="white" stroke-width="${w(2)}"/>`;
      // One label per path, about 40% of the way along, listing its drones in their colours.
      let total = 0;
      const seg = [];
      for (let i = 1; i < pts.length; i++) {
        const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        seg.push(l);
        total += l;
      }
      let target = total * 0.4,
        lx = x0,
        ly = y0;
      for (let i = 0; i < seg.length; i++) {
        if (target <= seg[i]) {
          const t = seg[i] ? target / seg[i] : 0;
          lx = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t;
          ly = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
          break;
        }
        target -= seg[i];
      }
      const shown = focusDroneId ? arr.filter((x) => x.d.id === focusDroneId) : arr;
      if (shown.length)
        labels += `<text x="${(lx + nx * 12 * k).toFixed(1)}" y="${(ly + ny * 12 * k).toFixed(1)}" font-size="${w(9.5)}" font-weight="700" stroke="#ffffff" stroke-width="${w(3)}" paint-order="stroke" font-family="Arial">${shown.map((x) => `<tspan fill="${x.color}">${esc(x.d.id)}</tspan>`).join('<tspan fill="#65778b"> · </tspan>')}<tspan fill="#334d60"> ${shown[0].km.toFixed(2)} km</tspan></text>`;
    });
    const [dx, dy] = toXY(r.lat, r.lon);
    ends += `<circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="${w(7)}" fill="#c77d18" stroke="white" stroke-width="${w(2)}"/>`;
    return `<defs><marker id="routeArrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ffffff"/></marker></defs>${under}${over}${ends}${labels}`;
  }
  // Launch points set for individual drones (diamond in the drone's colour).
  function droneHomesMarkup(toXY, k) {
    if (region.id === "india") return "";
    return drones
      .filter((d) => d.home && d.home.region === region.id)
      .map((d) => {
        const [x, y] = toXY(d.home.lat, d.home.lon),
          s = 6.5 * k,
          c = droneColor(d.id);
        return `<g class="drone-home"><title>${esc(d.id)} launch point · ${esc(d.home.label || "")}</title><rect x="${(x - s).toFixed(2)}" y="${(y - s).toFixed(2)}" width="${(2 * s).toFixed(2)}" height="${(2 * s).toFixed(2)}" transform="rotate(45 ${x.toFixed(2)} ${y.toFixed(2)})" fill="${c}" stroke="white" stroke-width="${(2 * k).toFixed(2)}"/><text x="${(x + 10 * k).toFixed(2)}" y="${(y + 4 * k).toFixed(2)}" font-size="${(10 * k).toFixed(2)}" font-weight="700" fill="${c}" stroke="#f6f5ef" stroke-width="${(3 * k).toFixed(2)}" paint-order="stroke" font-family="Arial">${esc(d.id)} launch</text></g>`;
      })
      .join("");
  }
  function fitMapToRoutes(r) {
    if (!r || region.id === "india" || r.region !== region.id) {
      renderOfflineMap();
      return;
    }
    const pts = [];
    droneRouteRows(r)
      .filter((x) => x.drawn)
      .forEach((x) => pts.push(...x.rt.points));
    if (!pts.length && r.lat && r.lon) {
      const b = baseFor(region);
      pts.push({ lat: b.lat, lon: b.lon });
    }
    if (r.lat && r.lon) pts.push({ lat: r.lat, lon: r.lon });
    if (pts.length > 1) fitMapToRoute(pts);
    else renderOfflineMap();
  }
  function startDroneHomePick(id) {
    const d = drones.find((x) => x.id === id);
    if (!d) return;
    if (region.id === "india") {
      toast("Open a city map first, then pick the drone launch point.");
      return;
    }
    if (busyDrone(d.id) || d.status === "In flight") {
      toast(`${d.id} has sorties in progress; change its launch point after they finish.`);
      return;
    }
    droneHomeTarget = id;
    pickMode = "dronehome";
    $("pickBanner").textContent =
      `Click the launch point for ${d.id} on the ${cityName(region.id)} map · Esc to cancel`;
    $("pickBanner").classList.add("show");
    $("map").classList.add("picking");
    document.querySelector(".main-grid").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function setDroneHome(lat, lon) {
    const d = drones.find((x) => x.id === droneHomeTarget);
    droneHomeTarget = null;
    if (!d || lat == null) return;
    const near = nearestPlace(region.id, lat, lon);
    d.home = {
      lat: +lat.toFixed(6),
      lon: +lon.toFixed(6),
      region: region.id,
      label: near ? `${near.km < 0.3 ? "" : "Near "}${near.name}` : "Own launch point",
    };
    logEvent(`${d.id} launch point set in ${cityName(region.id)} (${d.home.label})`);
    saveAll();
    renderAll();
    queueMapRedraw();
    toast(`${d.id} now flies from its own launch point. Routes are re-planned automatically.`);
  }
  function clearDroneHome(id) {
    const d = drones.find((x) => x.id === id);
    if (!d || !d.home) return;
    if (busyDrone(d.id) || d.status === "In flight") {
      toast(`${d.id} has sorties in progress; change its launch point after they finish.`);
      return;
    }
    delete d.home;
    logEvent(`${d.id} launch point cleared; uses the city drone base`);
    saveAll();
    renderAll();
    queueMapRedraw();
    toast(`${d.id} now flies from the city drone base.`);
  }
  $("droneRoutes")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-focus-drone]");
    if (!b) return;
    focusDroneId = focusDroneId === b.dataset.focusDrone ? null : b.dataset.focusDrone;
    renderDroneRoutes(requests.find((x) => x.id === selectedId));
    renderOfflineMap();
  });

  $("planRouteBtn").onclick = () => {
    const r = requests.find((x) => x.id === selectedId);
    if (!r || !r.lat || !r.lon) {
      toast("Select a request with a delivery location first.");
      return;
    }
    const anyOrigin = bases[r.region]?.configured || drones.some((d) => d.home && d.home.region === r.region);
    if (!anyOrigin) {
      toast("Set the drone base (or a drone launch point) on the map before planning routes.");
      $("missionSafety").textContent =
        "Set the actual launch point first; the city reference point is not a drone base.";
      return;
    }
    const before = r.droneRoutes ? JSON.parse(JSON.stringify(r.droneRoutes)) : null,
      beforeSig = r.routeSig,
      beforeRoute = r.route,
      beforeDist = r.routeDistance;
    computeDroneRoutes(r, true);
    const planned = (r.sorties || []).filter((s) => s.status === "Planned");
    if (planned.length) {
      // A dispatched plan may only switch to the new routes if every drone can still fly them.
      const short = [...new Set(planned.map((s) => s.droneId))]
        .map((id) => drones.find((d) => d.id === id))
        .filter((d) => d && !(tripPct(d, missionKmFor(r, d)) <= 100 - RESERVE_PCT));
      if (short.length) {
        r.droneRoutes = before || {};
        r.routeSig = beforeSig;
        if (beforeRoute) {
          r.route = beforeRoute;
          r.routeDistance = beforeDist;
        } else {
          delete r.route;
          delete r.routeDistance;
        }
        plannedRoute = r.route || null;
        renderMission();
        renderOfflineMap();
        toast(
          `New route is beyond the safe range of ${short.map((d) => d.id).join(", ")}; the dispatched routes were kept.`,
        );
        return;
      }
      planned.forEach((s) => {
        const d = drones.find((x) => x.id === s.droneId);
        if (d) s.km = +missionKmFor(r, d).toFixed(3);
      });
    }
    saveAll();
    const vals = Object.values(r.droneRoutes || {}),
      ok = vals.filter((x) => x.ok).length,
      blocked = vals.filter((x) => !x.ok && !x.away).length;
    const zones = noFlyZones.filter((z) => z.region === r.region).length;
    logEvent(
      `Routes planned for ${r.id}: ${ok} drone route(s)${blocked ? `, ${blocked} blocked` : ""}, ${zones} avoid zone(s) checked`,
    );
    renderMission();
    fitMapToRoutes(r);
    $("missionSafety").textContent = ok
      ? `Shortest route planned for ${ok} drone${ok > 1 ? "s" : ""}${blocked ? ` (${blocked} blocked by avoid zones)` : ""}, avoiding ${zones} marked zone(s). The dispatch plan uses each drone's own route distance. Avoid zones are operator-marked; airspace and weather are not checked.`
      : "No clear route was found from any launch point. Move the avoid zones or choose another launch point.";
    toast(ok ? "Shortest route for every drone calculated and shown on the map." : "No clear route found.");
  };
  $("exportRouteBtn").onclick = () => {
    const req = requests.find((x) => x.id === selectedId),
      rows = req ? droneRouteRows(req).filter((x) => x.drawn) : [];
    if (!req || (!rows.length && !(plannedRoute && plannedRoute.requestId === req.id))) {
      toast("Plan a route first.");
      return;
    }
    const now = new Date().toISOString(),
      note = "Planning preview. Not airspace/hazard validation or flight clearance.",
      zonesN = noFlyZones.filter((z) => z.region === req.region).length,
      features = rows.map((x) => ({
        type: "Feature",
        geometry: { type: "LineString", coordinates: x.rt.points.map((p) => [p.lon, p.lat]) },
        properties: {
          request: req.id,
          drone: x.d.id,
          colour: x.color,
          from: x.rt.from,
          region: req.region,
          one_way_km: +x.km.toFixed(3),
          straight_line_km: x.rt.direct,
          eligible: !!x.s.eligible,
          status: x.s.why || "",
          avoid_zones_checked: zonesN,
          planned_at: now,
          algorithm: "A* grid search + line-of-sight smoothing",
          note,
        },
      }));
    if (!features.length && plannedRoute) {
      features.push({
        type: "Feature",
        geometry: plannedRoute.coordinates,
        properties: {
          request: req.id,
          drone: null,
          region: req.region,
          one_way_km: +Number(plannedRoute.distance).toFixed(3),
          avoid_zones_checked: zonesN,
          planned_at: plannedRoute.createdAt || now,
          algorithm: "A* grid search",
          note,
        },
      });
    }
    if (req.lat)
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [req.lon, req.lat] },
        properties: { role: "destination", request: req.id },
      });
    const gj = { type: "FeatureCollection", features },
      blob = new Blob([JSON.stringify(gj, null, 2)], { type: "application/geo+json" }),
      a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `routes_${req.id}.geojson`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
    logEvent(`Routes for ${req.id} exported as GeoJSON (${rows.length || 1} route(s))`);
    toast(`Exported ${rows.length || 1} route(s) as GeoJSON.`);
  };
  window.resqSelect = selectRequest;
  initRegions();
  const storedRegion = store.read("region", "pune");
  region = REGIONS.find((x) => x.id === storedRegion) || REGIONS[0];
  $("regionSelect").value = region.id;
  buildMap();
  migrateRequests();
  renderAll();
  renderIncidents();
  $("manageFleet").onclick = openChargingManager;
  refreshVehicleStatus();
  hydrateBackendStore();
  /* ================= Charging + live sortie tracking =================
   * Battery levels advance from each profile's charge rate. Airborne sortie positions are
   * estimated from launch time, cruise speed and the saved route (straight line if none).
   */
  function pointAlong(points, frac) {
    if (points.length < 2) return points[0];
    const seg = [];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      const l = dist(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon);
      seg.push(l);
      total += l;
    }
    let target = Math.max(0, Math.min(1, frac)) * total;
    for (let i = 0; i < seg.length; i++) {
      if (target <= seg[i] || i === seg.length - 1) {
        const t = seg[i] ? Math.min(1, target / seg[i]) : 0,
          a = points[i],
          b = points[i + 1];
        return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
      }
      target -= seg[i];
    }
    return points.at(-1);
  }
  function geoToSvg(lat, lon) {
    if (region.id === "india") return [((lon - 67) / 31) * 800, ((37.5 - lat) / 33) * 470];
    const b = MAP_BOUNDS[region.id];
    return [
      97.8 + ((lon - b.west) / (b.east - b.west)) * 604.3,
      ((b.north - lat) / (b.north - b.south)) * 470,
    ];
  }
  function renderLiveLayer() {
    const layer = $("map").querySelector("#liveLayer");
    if (!layer || region.id === "india") {
      if (layer) layer.innerHTML = "";
      return;
    }
    const k = 1 / Math.pow(mapZoom, 0.85),
      base = baseFor(region);
    let html = "";
    requests
      .filter((r) => r.region === region.id && r.status === "In flight")
      .forEach((r) => {
        r.sorties
          .filter((s) => s.status === "In flight")
          .forEach((s, i) => {
            // Each airborne drone follows its own planned route (straight line from its launch point if none).
            const rt = r.droneRoutes?.[s.droneId],
              o = droneOrigin(
                drones.find((x) => x.id === s.droneId),
                r.region,
              );
            const path =
              rt?.ok && rt.points?.length > 1
                ? rt.points
                : r.route?.points?.length > 1 && !o.own
                  ? r.route.points
                  : [
                      { lat: o.away ? base.lat : o.lat, lon: o.away ? base.lon : o.lon },
                      { lat: r.lat, lon: r.lon },
                    ];
            const p = sortieProgress(r, s),
              pos = pointAlong(path, p.f < 0.5 ? p.f * 2 : 2 - p.f * 2);
            const [x, y] = geoToSvg(pos.lat, pos.lon),
              off = i * 6 * k;
            html += `<g class="live-drone"><circle cx="${x + off}" cy="${y}" r="${(11 * k).toFixed(2)}" fill="${droneColor(s.droneId)}33"><animate attributeName="r" values="${(8 * k).toFixed(2)};${(15 * k).toFixed(2)};${(8 * k).toFixed(2)}" dur="2s" repeatCount="indefinite"/></circle><circle cx="${x + off}" cy="${y}" r="${(6.5 * k).toFixed(2)}" fill="${droneColor(s.droneId)}" stroke="#fff" stroke-width="${(2 * k).toFixed(2)}"/><text x="${x + off + 9 * k}" y="${y + 3.5 * k}" font-size="${(10 * k).toFixed(2)}" fill="#1f3d5c" stroke="#fff" stroke-width="${(3 * k).toFixed(2)}" paint-order="stroke" font-weight="700">${esc(s.droneId)} · S${s.n} · ${p.phase.toLowerCase()} (est.)</text></g>`;
          });
      });
    layer.innerHTML = html;
  }
  function liveTick() {
    document.querySelectorAll("[data-progress]").forEach((el) => {
      const [rid, n] = el.dataset.progress.split("|"),
        r = requests.find((x) => x.id === rid),
        s = r?.sorties?.find((x) => x.n === Number(n));
      if (!s || s.status !== "In flight") return;
      const p = sortieProgress(r, s);
      el.textContent = `${p.phase} · ${p.msg}`;
      const bar = document.querySelector(`[data-bar="${CSS.escape(el.dataset.progress)}"]`);
      if (bar) bar.style.width = Math.round(p.f * 100) + "%";
    });
    renderLiveLayer();
  }
  setInterval(liveTick, 1000);

  setInterval(() => {
    let changed = false;
    drones.forEach((d) => {
      if (d.status === "Charging" && d.battery < 100) {
        d.battery = Math.min(100, d.battery + chargeRateOf(d) / 6);
        if (d.battery >= 100) d.status = busyDrone(d.id) ? "Assigned" : "Ready";
        changed = true;
      }
    });
    if (changed) {
      saveAll();
      renderFleet();
      renderMission();
      if ($("chargingModal")?.classList.contains("show")) renderChargingManager();
      $("metricReady").textContent =
        `${drones.filter((d) => d.status === "Ready").length} / ${drones.length}`;
      $("metricBattery").textContent =
        Math.round(drones.reduce((a, d) => a + d.battery, 0) / drones.length) + "%";
    }
  }, 10000);
  $("regionSelect").addEventListener("change", () => store.save("region", region.id));
})();

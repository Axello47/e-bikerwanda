/* Kigali map: real OpenStreetMap roads on a dark base, bikes as status marks.
   About two thirds of the bikes ride along the nearest main road; the rest stay parked
   at the position stored in Oracle. */
import { BAND_COLOR, BAND_LABEL, esc, pct, reducedMotion, showTip, hideTip } from "./util.js";

const ROADS_URL = "/static/data/kigali_roads.geojson";
const KIGALI = [[29.98, -2.02], [30.17, -1.88]];
const DISTRICTS = [
  { name: "Nyarugenge", at: [30.058, -1.951] },
  { name: "Gasabo", at: [30.112, -1.912] },
  { name: "Kicukiro", at: [30.103, -1.985] },
];

const C = {
  bg: "#15141c",
  road3: "#3a3852",
  road2: "#6f6a9e",
  road1: "#c9c2ff",
  glow: "#8b7ff0",
  accent: "#c3b9ff",
};

export function createMap({ onPick }) {
  const map = new maplibregl.Map({
    container: "map",
    style: {
      version: 8,
      sources: {
        roads: { type: "geojson", data: ROADS_URL, attribution: "© OpenStreetMap contributors" },
        bikes: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": C.bg } },
        { id: "road-3", type: "line", source: "roads", filter: ["==", ["get", "rank"], 3],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": C.road3, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.4, 15, 1.4], "line-opacity": 0.7 } },
        { id: "road-2", type: "line", source: "roads", filter: ["==", ["get", "rank"], 2],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": C.road2, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.8, 15, 2.4], "line-opacity": 0.85 } },
        { id: "road-1-glow", type: "line", source: "roads", filter: ["==", ["get", "rank"], 1],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": C.glow, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 5, 15, 12], "line-blur": 6, "line-opacity": 0.35 } },
        { id: "road-1", type: "line", source: "roads", filter: ["==", ["get", "rank"], 1],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": C.road1, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.1, 15, 2.8] } },
        { id: "bike-halo", type: "circle", source: "bikes",
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 7, 15, 13], "circle-color": ["get", "color"],
                   "circle-opacity": 0.2, "circle-blur": 0.8 } },
        { id: "bike-ring", type: "circle", source: "bikes", filter: ["==", ["get", "band"], "replace"],
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 6.5, 15, 10], "circle-color": "rgba(0,0,0,0)",
                   "circle-stroke-color": BAND_COLOR.replace, "circle-stroke-width": 1.4, "circle-stroke-opacity": 0.85 } },
        { id: "bike-core", type: "circle", source: "bikes",
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 3.4, 15, 6],
            "circle-color": ["case", ["==", ["get", "band"], "watch"], C.bg, ["get", "color"]],
            "circle-stroke-color": ["case", ["==", ["get", "band"], "watch"], BAND_COLOR.watch, C.bg],
            "circle-stroke-width": ["case", ["==", ["get", "band"], "watch"], 2, 1],
          } },
        { id: "bike-selected", type: "circle", source: "bikes", filter: ["==", ["get", "id"], -1],
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 10, 15, 15], "circle-color": "rgba(0,0,0,0)",
                   "circle-stroke-color": C.accent, "circle-stroke-width": 2.5 } },
      ],
    },
    bounds: KIGALI,
    fitBoundsOptions: {
      padding: window.innerWidth > 760
        ? { top: 110, bottom: 40, left: 320, right: 40 }
        : { top: 200, bottom: 190, left: 8, right: 8 },
    },
    maxBounds: [[29.9, -2.1], [30.26, -1.8]],
    minZoom: 10.5,
    maxZoom: 17,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

  for (const d of DISTRICTS) {
    const el = document.createElement("div");
    el.className = "district";
    el.textContent = d.name;
    new maplibregl.Marker({ element: el }).setLngLat(d.at).addTo(map);
  }

  let bikes = [];
  let visible = () => true;
  let movers = new Map();       // bike_id -> {path, seg, t, dir}
  let live = !reducedMotion();
  let selected = -1;
  let last = 0, lastPush = 0;

  const ready = new Promise((resolve) => map.on("load", resolve));

  function positionOf(b) {
    const m = movers.get(b.bike_id);
    if (!m) return [b.lon, b.lat];
    const a = m.path[m.seg], z = m.path[m.seg + 1];
    return [a[0] + (z[0] - a[0]) * m.t, a[1] + (z[1] - a[1]) * m.t];
  }

  function push() {
    const features = [];
    for (const b of bikes) {
      if (!visible(b) || b.lat == null) continue;
      features.push({
        type: "Feature",
        properties: { id: b.bike_id, band: b.band, color: BAND_COLOR[b.band] },
        geometry: { type: "Point", coordinates: positionOf(b) },
      });
    }
    map.getSource("bikes")?.setData({ type: "FeatureCollection", features });
  }

  // ~0.00007 degrees per second: a slow, readable glide (time-lapse of real riding)
  const SPEED = 0.00007;
  function step(now) {
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    if (live) {
      for (const m of movers.values()) {
        let left = SPEED * dt;
        while (left > 0) {
          const a = m.path[m.seg], z = m.path[m.seg + 1];
          const len = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1e-9;
          const remain = (m.dir > 0 ? 1 - m.t : m.t) * len;
          if (left < remain) { m.t += (m.dir * left) / len; left = 0; }
          else {
            left -= remain;
            if (m.dir > 0) {
              if (m.seg + 2 < m.path.length) { m.seg += 1; m.t = 0; } else { m.t = 1; m.dir = -1; }
            } else if (m.seg > 0) { m.seg -= 1; m.t = 1; } else { m.t = 0; m.dir = 1; }
          }
        }
      }
      if (now - lastPush > 60) { push(); lastPush = now; }
      trackFollow();
    }
    requestAnimationFrame(step);
  }

  async function buildMovers() {
    const roads = await (await fetch(ROADS_URL)).json();
    const lines = roads.features.filter((f) => f.properties.rank <= 2).map((f) => f.geometry.coordinates);
    movers = new Map();
    for (const b of bikes) {
      if (b.bike_id % 3 === 0 || b.lat == null) continue;   // every third bike is parked
      let best = null, bestD = Infinity;
      for (const line of lines) {
        for (let i = 0; i < line.length; i++) {
          const d = (line[i][0] - b.lon) ** 2 + (line[i][1] - b.lat) ** 2;
          if (d < bestD) { bestD = d; best = { line, i }; }
        }
      }
      if (!best || best.line.length < 2) continue;
      const seg = Math.min(best.i, best.line.length - 2);
      movers.set(b.bike_id, { path: best.line, seg, t: 0, dir: b.bike_id % 2 ? 1 : -1 });
    }
  }

  // hover + click
  map.on("mousemove", "bike-core", (e) => {
    map.getCanvas().style.cursor = "pointer";
    const id = e.features[0].properties.id;
    const b = bikes.find((x) => x.bike_id === id);
    if (b) showTip(`<b>${esc(b.plate_no)}</b><br>${esc(b.coop_name)}<br>Battery ${pct(b.health_pct)} · ${BAND_LABEL[b.band]}${b.overdue ? "<br>Service overdue" : ""}`,
                   e.originalEvent.clientX, e.originalEvent.clientY);
  });
  map.on("mouseleave", "bike-core", () => { map.getCanvas().style.cursor = ""; hideTip(); });
  map.on("click", "bike-core", (e) => {
    const id = e.features[0].properties.id;
    onPick(id);
    const b = bikes.find((x) => x.bike_id === id);
    if (b) focus(b);
  });

  // fly in on a bike, then keep it centered while it rides; closing flies back out
  let follow = null, home = null;
  const pad = () => (window.innerWidth > 760 ? { top: 0, bottom: 0, left: 0, right: 420 } : { top: 0, bottom: 0, left: 0, right: 0 });
  function focus(b) {
    if (!home) home = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
    follow = null;
    const still = reducedMotion();
    map.flyTo({ center: positionOf(b), zoom: Math.max(map.getZoom(), 16.2), pitch: still ? 0 : 50,
                bearing: still ? 0 : -12, padding: pad(), duration: still ? 0 : 1800, curve: 1.5, essential: true });
    map.once("moveend", () => { if (selected === b.bike_id) follow = b; });
  }
  function release() {
    follow = null;
    if (!home) return;
    map.flyTo({ ...home, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: reducedMotion() ? 0 : 1400, essential: true });
    home = null;
  }
  map.on("dragstart", () => { follow = null; });
  function trackFollow() {
    if (follow && live && movers.has(follow.bike_id) && !map.isMoving()) map.jumpTo({ center: positionOf(follow) });
  }

  return {
    map,
    ready,
    async setBikes(list) {
      bikes = list;
      await ready;
      push();
      if (!movers.size) { await buildMovers(); requestAnimationFrame(step); }
    },
    updateBikes(list) { bikes = list; push(); },
    setFilter(fn) { visible = fn; push(); },
    setLive(on) { live = on && !reducedMotion(); return live; },
    isLive: () => live,
    select(id) {
      selected = id ?? -1;
      map.setFilter("bike-selected", ["==", ["get", "id"], selected]);
      if (id == null) release();
    },
    focus,
    resize: () => map.resize(),
  };
}

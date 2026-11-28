/* Kigali map: real OpenStreetMap roads on a dark base, bikes as status marks.
   About two thirds of the bikes ride along the nearest main road; the rest stay parked
   at the position stored in Oracle. */
import { BAND_COLOR, BAND_LABEL, esc, pct, reducedMotion, showTip, hideTip, theme } from "./util.js";

const ROADS_URL = "/static/data/kigali_roads.geojson";
const PLACES_URL = "/static/data/kigali_places.geojson";
const KIGALI = [[29.98, -2.02], [30.17, -1.88]];
const DISTRICTS = [
  { name: "Nyarugenge", at: [30.058, -1.951] },
  { name: "Gasabo", at: [30.112, -1.912] },
  { name: "Kicukiro", at: [30.103, -1.985] },
];

const PALETTE = {
  dark: { bg: "#15141c", road3: "#3a3852", road2: "#6f6a9e", road1: "#c9c2ff", glow: "#8b7ff0", glowOp: 0.35, accent: "#c3b9ff",
          minor: "#8a85a8", major: "#b3add9", area: "#9893bd", mark: "#d6d1f7" },
  light: { bg: "#f3f2f8", road3: "#dcd9ea", road2: "#aca5d8", road1: "#6b60d2", glow: "#a79ef2", glowOp: 0.3, accent: "#4f43c9",
           minor: "#7d7896", major: "#4f4a72", area: "#6c6790", mark: "#2c2750" },
};
let C = PALETTE[theme()];

export function createMap({ onPick }) {
  const map = new maplibregl.Map({
    container: "map",
    style: {
      version: 8,
      glyphs: "https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf",
      sources: {
        places: { type: "geojson", data: PLACES_URL },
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
          paint: { "line-color": C.glow, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 5, 15, 12], "line-blur": 6, "line-opacity": C.glowOp } },
        { id: "road-1", type: "line", source: "roads", filter: ["==", ["get", "rank"], 1],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": C.road1, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.1, 15, 2.8] } },
        // names: neighbourhoods first, main road names from z13, small streets only when close
        { id: "road-label-minor", type: "symbol", source: "roads", minzoom: 15.2,
          filter: ["all", ["==", ["get", "rank"], 3], ["has", "name"]],
          layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"],
                    "text-size": 10.5, "symbol-spacing": 320, "text-max-angle": 30, "text-offset": [0, -0.85] },
          paint: { "text-color": C.minor, "text-halo-color": C.bg, "text-halo-width": 1.4 } },
        { id: "road-label-major", type: "symbol", source: "roads", minzoom: 13.2,
          filter: ["all", ["<=", ["get", "rank"], 2], ["has", "name"]],
          layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"],
                    "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10.5, 16, 12.5], "symbol-spacing": 420,
                    "text-max-angle": 30, "text-letter-spacing": 0.02, "text-offset": [0, -0.95] },
          paint: { "text-color": C.major, "text-halo-color": C.bg, "text-halo-width": 1.6 } },
        { id: "place-area", type: "symbol", source: "places", minzoom: 11.6,
          filter: ["all", ["==", ["get", "kind"], "area"], ["!", ["in", ["get", "name"], ["literal", DISTRICTS.map((d) => d.name)]]]],
          layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Medium"], "text-transform": "uppercase",
                    "text-letter-spacing": 0.12, "text-size": ["interpolate", ["linear"], ["zoom"], 12, 9.5, 15, 12],
                    "symbol-sort-key": ["get", "rank"] },
          paint: { "text-color": C.area, "text-halo-color": C.bg, "text-halo-width": 1.8,
                   "text-opacity": ["interpolate", ["linear"], ["zoom"], 11.6, 0, 12.3, 1] } },
        { id: "landmark-dot", type: "circle", source: "places", minzoom: 12.4,
          filter: ["==", ["get", "kind"], "landmark"],
          paint: { "circle-radius": 2.6, "circle-color": C.accent, "circle-stroke-color": C.bg, "circle-stroke-width": 1.2 } },
        { id: "landmark-label", type: "symbol", source: "places", minzoom: 12.4,
          filter: ["==", ["get", "kind"], "landmark"],
          layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Medium"], "text-size": 11,
                    "text-anchor": "top", "text-offset": [0, 0.6], "text-max-width": 9, "text-optional": true },
          paint: { "text-color": C.mark, "text-halo-color": C.bg, "text-halo-width": 1.6,
                   "text-opacity": ["interpolate", ["linear"], ["zoom"], 12.4, 0, 13, 1] } },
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
    setTheme(name) {
      C = PALETTE[name];
      const set = (id, prop, v) => map.getLayer(id) && map.setPaintProperty(id, prop, v);
      set("bg", "background-color", C.bg);
      set("road-3", "line-color", C.road3);
      set("road-2", "line-color", C.road2);
      set("road-1", "line-color", C.road1);
      set("road-1-glow", "line-color", C.glow);
      set("road-1-glow", "line-opacity", C.glowOp);
      for (const [id, c] of [["road-label-minor", C.minor], ["road-label-major", C.major], ["place-area", C.area], ["landmark-label", C.mark]]) {
        set(id, "text-color", c);
        set(id, "text-halo-color", C.bg);
      }
      set("landmark-dot", "circle-color", C.accent);
      set("landmark-dot", "circle-stroke-color", C.bg);
      set("bike-ring", "circle-stroke-color", BAND_COLOR.replace);
      set("bike-core", "circle-color", ["case", ["==", ["get", "band"], "watch"], C.bg, ["get", "color"]]);
      set("bike-core", "circle-stroke-color", ["case", ["==", ["get", "band"], "watch"], BAND_COLOR.watch, C.bg]);
      set("bike-selected", "circle-stroke-color", C.accent);
      push();
    },
    resize: () => map.resize(),
  };
}

/* Hand-built SVG charts. Status colors carry battery band (with shape + legend, never color alone);
   single-series charts use one neutral ink. Every mark has a hover tooltip. */
import { BAND_COLOR, BAND_LABEL, INK, esc, num, pct, showTip, hideTip } from "./util.js";

const NS = "http://www.w3.org/2000/svg";

function svg(w, h) {
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", `0 0 ${w} ${h}`);
  s.setAttribute("width", w);
  s.setAttribute("height", h);
  return s;
}
function el(name, attrs = {}, parent) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}
function text(parent, x, y, str, cls, anchor = "start") {
  const t = el("text", { x, y, class: cls, "text-anchor": anchor }, parent);
  t.textContent = str;
  return t;
}
function ticks(min, max, count) {
  const span = max - min, raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}
function hover(node, html) {
  node.addEventListener("mousemove", (e) => showTip(html, e.clientX, e.clientY));
  node.addEventListener("mouseleave", hideTip);
}
function legend(host, bands) {
  const box = document.createElement("div");
  box.className = "chart-legend";
  box.innerHTML = bands.map((b) => `<span><i class="mark ${b}"></i>${BAND_LABEL[b]}</span>`).join("");
  host.appendChild(box);
}

/* mileage vs battery health */
export function scatter(host, points, bands) {
  host.innerHTML = "";
  const W = Math.max(320, host.clientWidth), H = Math.round(Math.min(380, W * 0.5));
  const m = { t: 14, r: 18, b: 34, l: 44 };
  const xs = points.map((p) => p.mileage_km), ys = points.map((p) => p.health_pct);
  const x0 = 0, x1 = Math.max(...xs) * 1.03;
  const y0 = Math.floor(Math.min(...ys) - 0.5), y1 = Math.ceil(Math.max(...ys) + 0.5);
  const X = (v) => m.l + ((v - x0) / (x1 - x0)) * (W - m.l - m.r);
  const Y = (v) => H - m.b - ((v - y0) / (y1 - y0)) * (H - m.t - m.b);
  const s = svg(W, H);
  const axis = el("g", { class: "axis" }, s);
  for (const t of ticks(y0, y1, 5)) {
    el("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, axis);
    text(axis, m.l - 8, Y(t) + 4, `${t}%`, "", "end");
  }
  for (const t of ticks(x0, x1, 5)) text(axis, X(t), H - 12, t ? `${num(t / 1000)}k km` : "0", "", "middle");

  const ref = el("g", { class: "ref" }, s);
  for (const [v, b] of [[bands.good, "good"], [bands.watch, "watch"]]) {
    el("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: BAND_COLOR[b], "stroke-opacity": 0.55 }, ref);
    text(ref, W - m.r, Y(v) - 6, `${v}%`, "", "end");
  }
  const dots = el("g", {}, s);
  for (const p of points) {
    const g = el("g", {}, dots);
    const cx = X(p.mileage_km), cy = Y(p.health_pct);
    if (p.band === "watch") el("circle", { cx, cy, r: 4, fill: INK.panel, stroke: BAND_COLOR.watch, "stroke-width": 1.8 }, g);
    else el("circle", { cx, cy, r: 4.2, fill: BAND_COLOR[p.band], stroke: INK.panel, "stroke-width": 1.5 }, g);
    if (p.band === "replace") el("circle", { cx, cy, r: 7.5, fill: "none", stroke: BAND_COLOR.replace, "stroke-width": 1.2, "stroke-opacity": 0.8 }, g);
    const hit = el("circle", { cx, cy, r: 9, class: "hit" }, g);
    hover(hit, `Bike ${p.bike_id}<br>${num(p.mileage_km)} km · battery ${pct(p.health_pct)}<br>${num(p.cycles)} cycles · ${BAND_LABEL[p.band]}`);
  }
  host.appendChild(s);
  legend(host, ["good", "watch", "replace"]);
}

/* state-of-health histogram, 1% bins */
export function histogram(host, points, bands) {
  host.innerHTML = "";
  const W = Math.max(300, host.clientWidth), H = 240;
  const m = { t: 22, r: 8, b: 30, l: 34 };
  const lo = Math.floor(Math.min(...points.map((p) => p.health_pct)));
  const hi = Math.floor(Math.max(...points.map((p) => p.health_pct)));
  const bins = [];
  for (let v = lo; v <= hi; v++) bins.push({ v, n: 0 });
  for (const p of points) bins[Math.floor(p.health_pct) - lo].n++;
  const max = Math.max(...bins.map((b) => b.n));
  const bw = (W - m.l - m.r) / bins.length;
  const Y = (n) => H - m.b - (n / max) * (H - m.t - m.b);
  const s = svg(W, H);
  const defs = el("defs", {}, s);
  const pat = el("pattern", { id: "hatch-replace", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
  el("rect", { width: 6, height: 6, fill: BAND_COLOR.replace, "fill-opacity": 0.22 }, pat);
  el("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: BAND_COLOR.replace, "stroke-width": 2.5 }, pat);
  const axis = el("g", { class: "axis" }, s);
  for (const t of ticks(0, max, 4)) { el("line", { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, axis); text(axis, m.l - 8, Y(t) + 4, t, "", "end"); }
  const top = bins.reduce((a, b) => (b.n > a.n ? b : a));
  bins.forEach((b, i) => {
    const band = b.v >= bands.good ? "good" : b.v >= bands.watch ? "watch" : "replace";
    const x = m.l + i * bw + 1, w = Math.max(2, bw - 2), y = Y(b.n), h = H - m.b - y;
    if (b.n) {
      const r = Math.min(4, w / 2, h);
      const d = `M${x},${H - m.b}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${H - m.b}Z`;
      if (band === "watch") el("path", { d, fill: BAND_COLOR.watch, "fill-opacity": 0.18, stroke: BAND_COLOR.watch, "stroke-width": 1.6 }, s);
      else if (band === "replace") el("path", { d, fill: "url(#hatch-replace)", stroke: BAND_COLOR.replace, "stroke-width": 1.6 }, s);
      else el("path", { d, fill: BAND_COLOR.good }, s);
    }
    if (i % 2 === 0 || bins.length < 12) text(axis, x + w / 2, H - 10, `${b.v}`, "", "middle");
    const hit = el("rect", { x: x - 1, y: m.t, width: bw, height: H - m.t - m.b, class: "hit" }, s);
    hover(hit, `${b.v}–${b.v + 1}% health<br><b>${b.n}</b> bikes · ${BAND_LABEL[band]}`);
  });
  text(s, m.l + bins.indexOf(top) * bw + bw / 2, Y(top.n) - 7, `${top.n} bikes`, "lbl-strong", "middle");
  host.appendChild(s);
  legend(host, ["good", "watch", "replace"]);
}

/* bikes per chemistry: one series, neutral ink, direct labels */
export function chemistry(host, rows) {
  host.innerHTML = "";
  const W = Math.max(300, host.clientWidth), rowH = 40, H = rows.length * rowH + 6;
  const labelW = 70, valueW = 210;
  const max = Math.max(...rows.map((r) => r.total));
  const s = svg(W, H);
  rows.forEach((r, i) => {
    const y = i * rowH + 8, bh = 18;
    const w = ((W - labelW - valueW) * r.total) / max;
    text(s, 0, y + 13, r.chemistry, "lbl-strong");
    el("rect", { x: labelW, y, width: Math.max(4, w), height: bh, rx: 4, fill: INK.neutral }, s);
    text(s, labelW + w + 10, y + 13, `${r.total} bikes · avg health ${pct(r.avg_health)}`, "lbl");
    const hit = el("rect", { x: 0, y: y - 8, width: W, height: rowH, class: "hit" }, s);
    hover(hit, `<b>${esc(r.chemistry)}</b><br>${r.total} bikes<br>Average health ${pct(r.avg_health)}`);
  });
  host.appendChild(s);
}

export function coopTable(host, coops) {
  host.innerHTML = `<table class="mini-table">
    <thead><tr><th>Cooperative</th><th class="num">Bikes</th><th class="num">Avg health</th><th class="num">Overdue service</th></tr></thead>
    <tbody>${coops.map((c) => {
      const share = c.bikes ? c.overdue_bikes / c.bikes : 0;
      return `<tr><td>${esc(c.coop_name)}</td><td class="num">${num(c.bikes)}</td><td class="num">${pct(c.avg_health)}</td>
        <td class="num"><span class="share"><span class="hbar"><i style="width:${(share * 100).toFixed(0)}%;background:${BAND_COLOR.watch}"></i></span>${num(c.overdue_bikes)}</span></td></tr>`;
    }).join("")}</tbody></table>`;
}

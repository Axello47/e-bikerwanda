export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

const nf = new Intl.NumberFormat("en-US");
export const num = (v, digits = 0) =>
  v == null ? "—" : nf.format(Number(v).toFixed(digits));
export const km = (v) => (v == null ? "—" : `${num(v)} km`);
export const pct = (v) => (v == null ? "—" : `${Number(v).toFixed(1)}%`);

export const BAND_LABEL = { good: "Healthy", watch: "Watch", replace: "Replace soon", none: "No battery" };
// chart and map inks per theme; BAND_COLOR and INK are filled in place so imports stay live
const PALETTES = {
  dark: { good: "#5bd58a", watch: "#f0b44c", replace: "#f06459", none: "#8b8aa0", panel: "#1f1e2a", neutral: "#8f8ab3" },
  light: { good: "#1e9e57", watch: "#c98a12", replace: "#d8473b", none: "#8b8aa0", panel: "#ffffff", neutral: "#7a72b8" },
};
export const theme = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
export const BAND_COLOR = {};
export const INK = {};
export function applyPalette() {
  const p = PALETTES[theme()];
  Object.assign(BAND_COLOR, { good: p.good, watch: p.watch, replace: p.replace, none: p.none });
  Object.assign(INK, p);
}
applyPalette();

export const STATIC = Boolean(window.EBIKE_STATIC);
let detailCache = null;
const STATIC_FILES = { "/api/bikes": "bikes", "/api/options": "options", "/api/summary": "summary",
                       "/api/activity": "activity", "/api/overdue": "overdue" };

async function staticApi(path, opts) {
  if (opts.method === "POST") {
    throw new Error("This online copy is read-only. Logging a service or swapping a battery runs the PL/SQL package, so it only works in the live Oracle demo.");
  }
  const p = new URL(path, location.origin).pathname;
  if (STATIC_FILES[p]) return (await fetch(`/data/${STATIC_FILES[p]}.json`)).json();
  const m = p.match(/^\/api\/bike\/(\d+)$/);
  if (m) {
    detailCache = detailCache || await (await fetch("/data/bike_details.json")).json();
    if (!detailCache[m[1]]) throw new Error("Unknown bike");
    return detailCache[m[1]];
  }
  throw new Error("Not available in the online copy");
}

export async function api(path, opts = {}) {
  if (STATIC) return staticApi(path, opts);
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error(data?.message || `Request failed (${res.status})`);
    err.data = data;
    throw err;
  }
  return data;
}

let toastTimer;
export function toast(msg, kind = "ok") {
  const el = $("#toast");
  el.textContent = msg;
  el.className = `toast show ${kind === "err" ? "err" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4200);
}

export function showTip(html, x, y) {
  const tip = $("#tip");
  tip.innerHTML = html;
  tip.classList.add("show");
  const r = tip.getBoundingClientRect();
  let left = x + 14, top = y + 14;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (top + r.height > innerHeight - 8) top = y - r.height - 14;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}
export const hideTip = () => $("#tip").classList.remove("show");

// the OS setting decides unless the user flipped the Motion switch in the rail
export const reducedMotion = () => {
  const pick = localStorage.getItem("motion");
  if (pick) return pick === "off";
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
};

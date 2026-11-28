import { $, $$, api, esc, num, km, pct, toast, BAND_LABEL, STATIC, reducedMotion, theme, applyPalette } from "./util.js";
import { createMap } from "./map.js";
import * as charts from "./charts.js";
import * as motion from "./motion.js";

const state = {
  bikes: [],
  options: null,
  coop: "all",
  bands: new Set(["good", "watch", "replace", "none"]),
  overdueOnly: false,
  fleetFilter: "all",
  fleetQuery: "",
  sort: { key: "km_left", dir: 1 },
  open: null,
  view: "map",
};

const fleetMap = createMap({ onPick: (id) => openBike(id) });

/* ---------------- data ---------------- */
function setDb(ok) {
  const f = $(".rail-foot");
  f.classList.toggle("ok", ok);
  f.classList.toggle("down", !ok);
  $("#db-state").textContent = STATIC ? `Snapshot ${window.EBIKE_SNAPSHOT || ""}` : ok ? "Oracle live" : "Oracle down";
  if (STATIC) f.title = "Read-only copy of the Oracle data. Live actions run in the local demo.";
}

async function loadBikes() {
  try {
    state.bikes = await api("/api/bikes");
    setDb(true);
    $(".banner")?.remove();
  } catch (e) {
    setDb(false);
    if (!$(".banner")) {
      const b = document.createElement("div");
      b.className = "banner";
      b.textContent = `Can't read from Oracle: ${e.message}. Is the database running?`;
      $("#view-map").appendChild(b);
    }
    $("#map-sub").textContent = "No data";
    return false;
  }
  return true;
}

const counts = () => {
  const c = { good: 0, watch: 0, replace: 0, none: 0, overdue: 0 };
  for (const b of state.bikes) { c[b.band]++; if (b.overdue) c.overdue++; }
  return c;
};

const mapVisible = (b) =>
  (state.coop === "all" || b.coop_id === state.coop) &&
  state.bands.has(b.band) &&
  (!state.overdueOnly || b.overdue);

/* ---------------- map chrome ---------------- */
function renderCoopFilter() {
  const coops = state.options?.coops || [];
  const host = $("#coop-filter");
  host.innerHTML = [{ coop_id: "all", coop_name: "All coops" }, ...coops]
    .map((c) => `<button data-coop="${c.coop_id}" aria-pressed="${state.coop === c.coop_id}">${esc(c.coop_name)}</button>`)
    .join("");
  host.onclick = (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    state.coop = btn.dataset.coop === "all" ? "all" : Number(btn.dataset.coop);
    renderCoopFilter();
    refreshMap();
  };
}

function renderLegend() {
  const c = counts();
  const g = document.body.dataset.good, w = document.body.dataset.watch;
  const rows = [
    ["good", "Healthy", `${g}% and above`],
    ["watch", "Watch", `${w}–${g}%`],
    ["replace", "Replace soon", `below ${w}%`],
  ];
  $("#legend").innerHTML =
    rows.map(([k, label, note]) => `<li><button data-band="${k}" aria-pressed="${state.bands.has(k)}">
      <i class="mark ${k}"></i><span class="lbl">${label}<small>${note}</small></span><span class="big">${c[k]}</span></button></li>`).join("") +
    `<li><button data-overdue aria-pressed="${state.overdueOnly}" title="Show only bikes past their service interval">
      <i class="mark overdue"></i><span class="lbl">Service overdue<small>${state.overdueOnly ? "showing only these" : "tap to show only these"}</small></span><span class="big">${c.overdue}</span></button></li>`;
}

$("#legend").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  if ("overdue" in btn.dataset) state.overdueOnly = !state.overdueOnly;
  else {
    const k = btn.dataset.band;
    if (state.bands.has(k) && state.bands.size > 2) state.bands.delete(k); else state.bands.add(k);
  }
  renderLegend();
  refreshMap();
});

function refreshMap() {
  fleetMap.setFilter(mapVisible);
  const shown = state.bikes.filter(mapVisible).length;
  const c = counts();
  $("#map-sub").textContent = `${shown} of ${state.bikes.length} bikes shown · ${c.overdue} need service`;
}

$("#live-toggle").addEventListener("click", (e) => {
  const btn = e.currentTarget;
  const on = fleetMap.setLive(btn.getAttribute("aria-pressed") !== "true");
  btn.setAttribute("aria-pressed", String(on));
  btn.title = on ? "Pause moving bikes" : "Play moving bikes";
  btn.querySelector("use").setAttribute("href", on ? "#i-pause" : "#i-play");
  btn.querySelector("span").textContent = on ? "Live" : "Paused";
});

function setLegend(show) {
  const btn = $("#legend-toggle");
  $("#legend-panel").classList.toggle("is-hidden", !show);
  btn.setAttribute("aria-pressed", String(show));
  btn.title = show ? "Hide the battery health panel" : "Show the battery health panel";
  btn.querySelector("use").setAttribute("href", show ? "#i-eye" : "#i-eye-off");
  localStorage.setItem("legend", show ? "on" : "off");
}
setLegend(localStorage.getItem("legend") !== "off");
$("#legend-toggle").addEventListener("click", (e) => setLegend(e.currentTarget.getAttribute("aria-pressed") !== "true"));

$("#search").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const q = e.target.value.trim().toUpperCase();
  if (!q) return;
  const hit = state.bikes.find((b) => b.plate_no === q) || state.bikes.find((b) => b.plate_no.includes(q));
  if (hit) { openBike(hit.bike_id); fleetMap.focus(hit); }
  else toast(`No bike with a plate like "${q}".`, "err");
});

/* ---------------- fleet table ---------------- */
function renderFleetFilter() {
  const c = counts();
  const opts = [["all", "All", state.bikes.length], ["overdue", "Overdue", c.overdue], ["replace", "Replace soon", c.replace], ["watch", "Watch", c.watch]];
  $("#band-filter").innerHTML = opts.map(([k, l, n]) =>
    `<button data-f="${k}" aria-pressed="${state.fleetFilter === k}">${l} <span class="count">${n}</span></button>`).join("");
}
$("#band-filter").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  state.fleetFilter = btn.dataset.f;
  renderFleetFilter();
  renderFleet();
});
$("#fleet-search").addEventListener("input", (e) => { state.fleetQuery = e.target.value.trim().toUpperCase(); renderFleet(); });
function sortBy(e) {
  const th = e.target.closest("th");
  if (!th || (e.type === "keydown" && e.key !== "Enter" && e.key !== " ")) return;
  e.preventDefault();
  const key = th.dataset.sort;
  state.sort = { key, dir: state.sort.key === key ? -state.sort.dir : 1 };
  renderFleet();
}
$("#fleet-table thead").addEventListener("click", sortBy);
$("#fleet-table thead").addEventListener("keydown", sortBy);

function renderFleet() {
  const { key, dir } = state.sort;
  const f = state.fleetFilter, q = state.fleetQuery;
  const list = state.bikes
    .filter((b) => (f === "all" || (f === "overdue" ? b.overdue : b.band === f)))
    .filter((b) => !q || b.plate_no.includes(q) || (b.serial_no || "").toUpperCase().includes(q))
    .sort((a, b) => {
      const x = a[key], y = b[key];
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir;
    });
  $$("#fleet-table th").forEach((th) => {
    if (th.dataset.sort === key) th.setAttribute("aria-sort", dir > 0 ? "ascending" : "descending");
    else th.removeAttribute("aria-sort");
  });
  $("#fleet-sub").textContent = `${list.length} of ${state.bikes.length} bikes · sorted by ${$(`th[data-sort="${key}"]`).textContent.toLowerCase()}`;
  $("#fleet-table tbody").innerHTML = list.length ? list.map((b) => `
    <tr data-id="${b.bike_id}" class="${state.open === b.bike_id ? "selected" : ""}" tabindex="0" role="button" aria-label="Open ${esc(b.plate_no)}">
      <td class="plate">${esc(b.plate_no)}</td>
      <td>${esc(b.coop_name)}</td>
      <td class="num"><span class="health-cell"><i class="mark ${b.band}" title="${BAND_LABEL[b.band]}"></i>
        <span class="hbar" title="Scale 80–100%"><i style="width:${Math.max(4, Math.min(100, ((b.health_pct ?? 80) - 80) * 5))}%;background:var(--${b.band === "none" ? "ink-3" : b.band})"></i></span>${pct(b.health_pct)}</span></td>
      <td class="col-opt">${esc(b.chemistry || "—")}</td>
      <td class="num col-opt">${km(b.mileage_km)}</td>
      <td class="num col-opt">${km(b.km_since_service)}</td>
      <td class="num">${b.overdue ? `<span class="tag-overdue">${num(Math.abs(b.km_left))} km overdue</span>` : `in ${km(b.km_left)}`}</td>
    </tr>`).join("")
    : `<tr class="empty-row"><td colspan="7">No bikes match. Clear the search or pick another filter.</td></tr>`;
}
$("#fleet-table tbody").addEventListener("click", (e) => {
  const tr = e.target.closest("tr[data-id]");
  if (tr) openBike(Number(tr.dataset.id));
});
$("#fleet-table tbody").addEventListener("keydown", (e) => {
  const tr = e.target.closest("tr[data-id]");
  if (tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openBike(Number(tr.dataset.id)); }
});

/* ---------------- drawer ---------------- */
function drawerSkeleton() {
  return `<div class="skel" style="height:44px;width:60%"></div><div class="skel" style="height:110px"></div>
          <div class="skel" style="height:90px"></div><div class="skel" style="height:180px"></div>`;
}

let returnFocus = null;
async function openBike(id) {
  if (!state.open) returnFocus = document.activeElement;
  state.open = id;
  document.body.classList.add("drawer-open");
  $("#drawer").setAttribute("aria-hidden", "false");
  $("#drawer").inert = false;
  $("#drawer-body").innerHTML = drawerSkeleton();
  fleetMap.select(id);
  if (state.view === "fleet") renderFleet();
  setTimeout(() => fleetMap.resize(), 260);
  try {
    const [b] = await Promise.all([api(`/api/bike/${id}`), state.options ? null : loadOptions()]);
    if (state.open !== id) return;
    renderDrawer(b);
    motion.stagger($$("#drawer-body > *"), 0.05, 12);
    motion.resetScroll("drawer");
    $("#drawer [data-close]")?.focus({ preventScroll: true });
  } catch (e) {
    $("#drawer-body").innerHTML = `<div class="d-head"><h2>Bike ${id}</h2>${closeBtn()}</div>
      <p class="form-msg err">Couldn't load this bike: ${esc(e.message)}</p>`;
  }
}

const closeBtn = () => `<button class="close" data-close aria-label="Close details"><svg class="ico"><use href="#i-x"/></svg></button>`;

function closeDrawer() {
  state.open = null;
  document.body.classList.remove("drawer-open");
  $("#drawer").setAttribute("aria-hidden", "true");
  $("#drawer").inert = true;
  fleetMap.select(null);
  returnFocus?.focus?.({ preventScroll: true });
  returnFocus = null;
  if (state.view === "fleet") renderFleet();
  setTimeout(() => fleetMap.resize(), 260);
}
$("#drawer").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeDrawer(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.open) closeDrawer(); });

function renderDrawer(b) {
  const opts = state.options;
  const svc = b.overdue
    ? `<dd class="big" style="color:var(--watch)">${num(Math.abs(b.km_left))} km</dd><dt>overdue</dt>`
    : `<dd class="big">${num(b.km_left)} km</dd><dt>until next service</dt>`;
  $("#drawer-body").innerHTML = `
    <div class="d-head">
      <div><h2>${esc(b.plate_no)}</h2><p>${esc(b.coop_name)} · bike #${b.bike_id}</p></div>
      ${closeBtn()}
    </div>
    <div class="chips">
      <span class="chip"><i class="mark ${b.band}"></i>${BAND_LABEL[b.band]}</span>
      ${b.overdue ? `<span class="chip"><i class="mark overdue"></i>Service overdue</span>` : ""}
      <span class="chip">${esc(b.status)}</span>
    </div>

    <section class="d-block">
      <h3>Battery</h3>
      <dl class="stats">
        <div><dd class="big">${pct(b.health_pct)}</dd><dt>state of health</dt></div>
        <div><dd class="big">${b.health_score ?? "—"}</dd><dt>wear score from cycles</dt></div>
        <div><dt>Serial</dt><dd class="mono">${esc(b.serial_no || "none")}</dd></div>
        <div><dt>Chemistry · cycles</dt><dd>${esc(b.chemistry || "—")} · ${num(b.cycles)}</dd></div>
      </dl>
      <p class="via"><svg class="ico"><use href="#i-db"/></svg>Wear score from <code>ebike_pkg.battery_health_score()</code></p>
    </section>

    <section class="d-block">
      <h3>Service</h3>
      <dl class="stats">
        <div>${svc}</div>
        <div><dd class="big">${num(b.mileage_km)}</dd><dt>km on the odometer</dt></div>
      </dl>
      <p class="via"><svg class="ico"><use href="#i-db"/></svg>Distance left from <code>ebike_pkg.next_service_due()</code></p>
    </section>

    <form class="form" id="f-service">
      <h3 style="margin:0;font-size:.95rem">Log a service</h3>
      <div class="row">
        <label class="field">Service
          <select name="type_id" required>${opts.service_types.map((t) => `<option value="${t.type_id}">${esc(t.type_name)}</option>`).join("")}</select>
        </label>
        <label class="field">Odometer now (km)
          <input name="mileage" type="number" inputmode="numeric" min="0" step="1" value="${Math.round(b.mileage_km)}" required>
        </label>
      </div>
      <label class="field">Notes <input name="notes" maxlength="200" placeholder="e.g. new brake pads, chain oiled"></label>
      <div class="foot"><code>ebike_pkg.log_service</code><button class="btn primary" type="submit">Log service</button></div>
      <div class="msg"></div>
    </form>

    <form class="form" id="f-battery">
      <h3 style="margin:0;font-size:.95rem">Swap the battery</h3>
      <label class="field">Battery from the depot
        <select name="battery_id" required>${opts.batteries.map((x) => `<option value="${x.battery_id}">${esc(x.serial_no)} · ${pct(x.health_pct)} · ${esc(x.chemistry || "—")}</option>`).join("")}</select>
      </label>
      <div class="foot"><code>ebike_pkg.assign_battery · trg_bike_battery_check</code><button class="btn primary" type="submit">Swap battery</button></div>
      <div class="msg"></div>
    </form>

    <section class="d-block">
      <h3>Service history</h3>
      ${b.jobs.length ? `<ul class="history">${b.jobs.map((j) => `<li><span>${esc(j.type_name)}${j.parts ? ` · ${esc(j.parts)}` : ""}${j.notes ? `<br><span class="muted">${esc(j.notes)}</span>` : ""}</span><span class="muted">${esc(j.job_date)}<br>${km(j.mileage_at_service)}</span></li>`).join("")}</ul>`
        : `<p class="muted">No services logged yet. The first one you log above appears here.</p>`}
    </section>

    <section class="d-block">
      <h3>Recent trips</h3>
      ${b.trips.length ? `<ul class="history">${b.trips.map((t) => `<li><span>${esc(t.rider)}</span><span class="muted">${esc(t.start_time)} · ${km(t.distance_km)}</span></li>`).join("")}</ul>`
        : `<p class="muted">No trips recorded.</p>`}
    </section>

    ${b.inspections.length ? `<section class="d-block"><h3>Inspections</h3><ul class="history">${b.inspections.map((i) =>
      `<li><span>Brakes ${i.brake_ok === "Y" ? "ok" : "fail"} · tyres ${i.tyre_ok === "Y" ? "ok" : "fail"} · battery ${i.battery_ok === "Y" ? "ok" : "fail"}</span><span class="muted">${esc(i.insp_date)}</span></li>`).join("")}</ul></section>` : ""}
  `;
  wireForm("#f-service", (fd) => api(`/api/bike/${b.bike_id}/service`, { method: "POST", body: { type_id: fd.get("type_id"), mileage: fd.get("mileage"), notes: fd.get("notes") } }),
    "Service logged. Oracle committed it and trg_bike_audit wrote an audit row.", b.bike_id);
  wireForm("#f-battery", (fd) => api(`/api/bike/${b.bike_id}/battery`, { method: "POST", body: { battery_id: fd.get("battery_id") } }),
    "Battery swapped. The trigger checked its health first.", b.bike_id);
}

function wireForm(sel, send, okText, bikeId) {
  const form = $(sel);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    const msg = form.querySelector(".msg");
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = "Saving…";
    msg.innerHTML = "";
    try {
      await send(new FormData(form));
      toast(okText);
      state.options = null;
      await Promise.all([loadBikes(), loadOptions()]);
      afterDataChange();
      openBike(bikeId);
    } catch (err) {
      msg.innerHTML = `<p class="form-msg err"><b>${STATIC ? "Live demo only." : "Oracle refused this."}</b><br>${esc(err.message)}</p>`;
      btn.disabled = false;
      btn.textContent = label;
    }
  });
}

/* ---------------- analytics ---------------- */
let summary = null;
async function renderAnalytics(animate = false) {
  try {
    summary = summary || await api("/api/summary");
  } catch (e) {
    $("#chart-scatter").innerHTML = `<p class="form-msg err">Couldn't load analytics: ${esc(e.message)}</p>`;
    return;
  }
  const c = counts();
  charts.scatter($("#chart-scatter"), summary.points, summary.bands);
  charts.histogram($("#chart-hist"), summary.points, summary.bands);
  charts.chemistry($("#chart-chem"), summary.chemistry);
  charts.coopTable($("#coop-table"), summary.coops);
  $("#week-figures").innerHTML = `
    <div><dt>Trips</dt><dd><span data-count="${Math.round(summary.week.trips)}">${num(summary.week.trips)}</span></dd></div>
    <div><dt>Distance ridden</dt><dd><span data-count="${Math.round(summary.week.km)}">${num(summary.week.km)}</span><small>km</small></dd></div>
    <div><dt>Services in the last 30 days</dt><dd><span data-count="${Math.round(summary.jobs_30d)}">${num(summary.jobs_30d)}</span></dd></div>
    <div><dt>Bikes past their service interval</dt><dd style="color:var(--watch)"><span data-count="${c.overdue}">${num(c.overdue)}</span></dd></div>`;
  if (animate) motion.drawCharts();
}
let resizeT;
addEventListener("resize", () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { if (state.view === "analytics" && summary) renderAnalytics(); }, 150);
});

/* ---------------- activity ---------------- */
function parseDiff(s) {
  const o = {};
  for (const part of (s || "").split(" ")) { const [k, v] = part.split("="); if (k) o[k] = v; }
  return o;
}
async function renderActivity(animate = false) {
  try {
    const a = await api("/api/activity");
    $("#audit-feed").innerHTML = a.audit.length ? a.audit.map((r) => {
      const o = parseDiff(r.old_value), n = parseDiff(r.new_value);
      const changes = [];
      if (o.km !== n.km) changes.push(`odometer <b>${esc(o.km)}</b> → <b>${esc(n.km)}</b>`);
      if (o.bat !== n.bat) changes.push(`battery <b>${esc(o.bat || "none")}</b> → <b>${esc(n.bat || "none")}</b>`);
      if (o.st !== n.st) changes.push(`status <b>${esc(o.st)}</b> → <b>${esc(n.st)}</b>`);
      return `<li><span class="what">${esc(r.table_name)} ${esc(r.action.toLowerCase())} by ${esc(r.changed_by)}</span>
        <span class="when">${esc(r.changed_at)}</span><span class="diff">${changes.join(" · ") || esc(r.new_value)}</span></li>`;
    }).join("") : `<li><span class="muted">Nothing yet. Log a service on any bike and the trigger writes the first row here.</span></li>`;
    $("#job-feed").innerHTML = a.jobs.map((j) => `<li><span class="what"><span class="plate">${esc(j.plate_no)}</span> · ${esc(j.type_name)}</span>
      <span class="when">${esc(j.job_date)}</span><span class="diff">at ${km(j.mileage_at_service)}${j.notes ? ` · ${esc(j.notes)}` : ""}</span></li>`).join("");
    if (animate) motion.stagger($$("#audit-feed li, #job-feed li").slice(0, 20), 0.3, 10);
  } catch (e) {
    $("#audit-feed").innerHTML = `<li><span class="form-msg err">Couldn't load the audit log: ${esc(e.message)}</span></li>`;
  }
  runCursor();
}
async function runCursor() {
  const out = $("#cursor-out");
  out.textContent = "SQL> exec ebike_pkg.list_overdue(12)\n";
  try {
    const { lines } = await api("/api/overdue?limit=12");
    out.innerHTML = esc("SQL> exec ebike_pkg.list_overdue(12)\n") +
      lines.map((l) => (l.startsWith("total") ? `<span class="total">${esc(l)}</span>` : esc(l))).join("\n");
  } catch (e) {
    out.textContent += `ERROR: ${e.message}`;
  }
}
$("#run-cursor").addEventListener("click", runCursor);

/* ---------------- routing ---------------- */
function show(view) {
  const prev = state.view;
  state.view = view;
  if (view === "fleet") { renderFleetFilter(); renderFleet(); }
  motion.swap(prev, view);
  $$(".nav-btn").forEach((b) => {
    if (b.dataset.view === view) { b.setAttribute("aria-current", "page"); motion.movePill(b); }
    else b.removeAttribute("aria-current");
  });
  motion.resetScroll(view);
  if (view === "map") setTimeout(() => fleetMap.resize(), 0);
  if (view === "fleet" && prev !== view) motion.stagger($$("#fleet-table tbody tr").slice(0, 16), 0.28, 10);
  if (view === "analytics") renderAnalytics(prev !== view);
  if (view === "activity") renderActivity(prev !== view);
  history.replaceState(null, "", `#${view}`);
}
addEventListener("resize", () => motion.movePill($('.nav-btn[aria-current="page"]'), true));
$(".rail").addEventListener("click", (e) => {
  const b = e.target.closest(".nav-btn[data-view]");
  if (b) show(b.dataset.view);
});

document.documentElement.classList.toggle("reduce-motion", reducedMotion());
const motionBtn = $("#motion-toggle");
motionBtn.setAttribute("aria-pressed", String(!reducedMotion()));
motionBtn.title = reducedMotion() ? "Animations are off. Turn them on" : "Turn animations off";
motionBtn.addEventListener("click", () => {
  localStorage.setItem("motion", reducedMotion() ? "on" : "off");
  location.reload();
});

/* light / dark: the new theme grows out of the button as a circle */
const themeBtn = $("#theme-toggle");
function paintThemeBtn() {
  const light = theme() === "light";
  themeBtn.setAttribute("aria-pressed", String(light));
  themeBtn.querySelector("use").setAttribute("href", light ? "#i-moon" : "#i-sun");
  themeBtn.querySelector("span").textContent = light ? "Dark" : "Light";
  themeBtn.title = light ? "Switch to dark mode" : "Switch to light mode";
}
async function applyTheme(next) {
  if (next === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  localStorage.setItem("theme", next);
  applyPalette();
  paintThemeBtn();
  fleetMap.setTheme(next);
  if (state.view === "analytics" && summary) renderAnalytics();
  await new Promise((r) => { fleetMap.map.once("render", r); setTimeout(r, 250); });
}
themeBtn.addEventListener("click", () => {
  const next = theme() === "light" ? "dark" : "light";
  if (!document.startViewTransition || reducedMotion()) {
    document.documentElement.classList.add("theme-anim");
    applyTheme(next);
    setTimeout(() => document.documentElement.classList.remove("theme-anim"), 450);
    return;
  }
  const r = themeBtn.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(() => applyTheme(next)).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
      { duration: 750, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" });
  });
});
paintThemeBtn();

function afterDataChange() {
  summary = null;
  renderLegend();
  fleetMap.updateBikes(state.bikes);
  refreshMap();
  if (state.view === "fleet") { renderFleetFilter(); renderFleet(); }
  if (state.view === "analytics") renderAnalytics();
  if (state.view === "activity") renderActivity();
}

async function loadOptions() {
  state.options = await api("/api/options");
  renderCoopFilter();
}

/* ---------------- boot ---------------- */
(async function boot() {
  motion.initScroll();
  motion.movePill($('.nav-btn[aria-current="page"]'), true);
  motion.intro();
  const ok = await loadBikes();
  if (!ok) return;
  try { await loadOptions(); } catch { /* filters stay empty; drawer retries */ }
  renderLegend();
  await fleetMap.setBikes(state.bikes);
  refreshMap();
  const start = location.hash.slice(1);
  if (["fleet", "analytics", "activity"].includes(start)) show(start);
})();

/* page transitions (gsap) and smooth scroll (lenis) */
const gsap = window.gsap;
const Lenis = window.Lenis;
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const ORDER = ["map", "fleet", "analytics", "activity"];
const on = () => Boolean(gsap) && !reduce();

const scrollers = {};
export function initScroll() {
  if (!Lenis || reduce()) return;
  const make = (wrapper, content) => new Lenis({ wrapper, content, lerp: 0.12, wheelMultiplier: 0.9, autoRaf: !gsap });
  scrollers.fleet = make(document.querySelector("#view-fleet .table-wrap"), document.querySelector("#fleet-table"));
  scrollers.analytics = make(document.querySelector("#view-analytics"), document.querySelector("#view-analytics"));
  scrollers.activity = make(document.querySelector("#view-activity"), document.querySelector("#view-activity"));
  scrollers.drawer = make(document.querySelector("#drawer"), document.querySelector("#drawer-body"));
  if (gsap) {
    gsap.ticker.add((t) => { for (const l of Object.values(scrollers)) l.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
  }
}
export function resetScroll(name) {
  const l = scrollers[name];
  if (l) { l.resize(); l.scrollTo(0, { immediate: true }); }
}

/* sliding pill behind the active nav button */
const pill = document.createElement("span");
pill.className = "nav-pill";
export function movePill(btn, instant) {
  if (!btn) return;
  if (!pill.parentNode) btn.parentNode.prepend(pill);
  const box = { x: btn.offsetLeft, y: btn.offsetTop, width: btn.offsetWidth, height: btn.offsetHeight };
  if (!gsap) return Object.assign(pill.style, { transform: `translate(${box.x}px,${box.y}px)`, width: `${box.width}px`, height: `${box.height}px` });
  gsap.to(pill, { ...box, duration: instant || reduce() ? 0 : 0.55, ease: "expo.out", overwrite: true });
}

/* move between views; direction follows the rail order */
export function swap(fromName, toName) {
  const views = ORDER.map((v) => document.getElementById(`view-${v}`));
  const from = document.getElementById(`view-${fromName}`);
  const to = document.getElementById(`view-${toName}`);
  if (!gsap || from === to) {
    views.forEach((v) => (v.hidden = v !== to));
    return;
  }
  gsap.killTweensOf(views);
  views.forEach((v) => { if (v !== from && v !== to) { v.hidden = true; gsap.set(v, { clearProps: "all" }); } });
  to.hidden = false;

  if (reduce()) {
    gsap.set(from, { clearProps: "all" });
    from.hidden = true;
    gsap.fromTo(to, { opacity: 0 }, { opacity: 1, duration: 0.2, clearProps: "opacity" });
    return;
  }
  const d = Math.sign(ORDER.indexOf(toName) - ORDER.indexOf(fromName)) || 1;
  const blur = (v) => (v.id === "view-map" ? "none" : "blur(6px)");
  // outgoing starts from wherever it is right now, so fast clicks never jump
  gsap.to(from, {
    opacity: 0, y: -d * 18, scale: 0.99, filter: blur(from), pointerEvents: "none",
    duration: 0.26, ease: "power2.in",
    onComplete: () => { from.hidden = true; gsap.set(from, { clearProps: "all" }); },
  });
  gsap.fromTo(to,
    { opacity: 0, y: d * 34, scale: 0.985, filter: blur(to) },
    { opacity: 1, y: 0, scale: 1, filter: to.id === "view-map" ? "none" : "blur(0px)", duration: 0.7, delay: 0.12, ease: "expo.out", clearProps: "transform,filter,opacity" });
  stagger(to.querySelectorAll(".page-head, .panel, .table-wrap"), 0.2);
}

export function stagger(nodes, delay = 0, y = 16) {
  if (!on() || !nodes.length) return;
  gsap.fromTo(nodes, { opacity: 0, y }, { opacity: 1, y: 0, duration: 0.65, ease: "expo.out", delay, stagger: 0.05, clearProps: "transform,opacity" });
}

/* first paint: the glass panels materialize over the map */
export function intro() {
  if (!on()) return;
  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  tl.from(".rail > :not(.nav-pill)", { opacity: 0, x: -12, duration: 0.6, stagger: 0.05, clearProps: "all" })
    .from(".toolbar", { opacity: 0, y: -14, scale: 0.98, filter: "blur(10px)", duration: 0.9, clearProps: "all" }, 0.1)
    .from(".legend", { opacity: 0, y: 14, scale: 0.98, filter: "blur(10px)", duration: 0.9, clearProps: "all" }, 0.22);
}

/* charts draw in from their baseline */
export function drawCharts() {
  if (!on()) return;
  gsap.from("#chart-hist svg path", { scaleY: 0, transformOrigin: "50% 100%", duration: 0.9, ease: "expo.out", stagger: 0.018, delay: 0.25 });
  gsap.from("#chart-scatter svg g g", { opacity: 0, scale: 0.3, transformOrigin: "50% 50%", duration: 0.6, ease: "expo.out", stagger: { amount: 0.7 }, delay: 0.2 });
  gsap.from("#chart-chem svg rect:not(.hit)", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.9, ease: "expo.out", stagger: 0.08, delay: 0.3 });
  gsap.from("#coop-table .hbar i", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.9, ease: "expo.out", stagger: 0.06, delay: 0.35 });
  document.querySelectorAll("#week-figures [data-count]").forEach((el) => {
    const end = Number(el.dataset.count), o = { v: 0 };
    gsap.to(o, { v: end, duration: 1.1, ease: "expo.out", delay: 0.2,
      onUpdate: () => (el.textContent = Math.round(o.v).toLocaleString("en-US")) });
  });
}

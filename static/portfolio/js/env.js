/* Shared environment: effects preference, springs, small helpers.
   Motion and glass each follow the operating system ("Reduce motion", "Reduce
   transparency") until the visitor chooses with the Effects switch, which covers both. */

const KEY = "effects";
const root = document.documentElement;
const less = { motion: matchMedia("(prefers-reduced-motion: reduce)"), glass: matchMedia("(prefers-reduced-transparency: reduce)") };
const chosen = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

export const motionOn = () => root.dataset.motion === "on";
export const effectsFull = () => motionOn() && root.dataset.glass === "on";
export const systemAsksLess = () => less.motion.matches || less.glass.matches;
export const hasChosen = () => !!chosen();

function apply() {
  const c = chosen();
  root.dataset.motion = c || (less.motion.matches ? "off" : "on");
  root.dataset.glass = c === "on" || !less.glass.matches ? "on" : "off";
  dispatchEvent(new CustomEvent("motionchange"));
}
export function setEffects(on) {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* private mode: lasts for this page */ }
  if (chosen()) return apply();
  root.dataset.motion = on ? "on" : "off";
  root.dataset.glass = on ? "on" : root.dataset.glass;
  dispatchEvent(new CustomEvent("motionchange"));
}
for (const q of Object.values(less)) q.addEventListener("change", apply);

export const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;

/* Motion (motion.dev) supplies the springs. Without it, or with motion off, changes are instant. */
export const spring = {
  snappy: { type: "spring", stiffness: 420, damping: 34 },
  soft: { type: "spring", stiffness: 210, damping: 26 },
  follow: { type: "spring", stiffness: 180, damping: 24, mass: 0.7 },
};
export function animate(target, to, options = {}) {
  const M = window.Motion;
  if (M && motionOn()) return M.animate(target, to, options);
  if (M) return M.animate(target, to, { duration: 0 });
  if (target instanceof Element) {
    for (const [k, v] of Object.entries(to)) {
      const end = Array.isArray(v) ? v[v.length - 1] : v;
      if (k === "opacity" || k === "clipPath") target.style[k] = end;
    }
  }
  return { then: (f) => Promise.resolve().then(f), stop() {} };
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function onVisible(el, fn, margin = "200px") {
  const io = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
  }, { rootMargin: margin });
  io.observe(el);
}

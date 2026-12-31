/* Drawn covers for projects without a screenshot, in the sculpture's language: lit
   contour lines built from points. The style comes from the studio ("Cover style"),
   the variation from the project's slug, so each cover is stable and its own. */
const PALE = [242, 241, 237], BLUE = [86, 134, 255], DEEP = [28, 44, 102];

function seeded(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const shade = (l) => (l < 0.45 ? mix(DEEP, BLUE, l / 0.45) : mix(BLUE, PALE, (l - 0.45) / 0.55));

/* Height functions over the unit square, one per style. */
const STYLES = {
  // two noisy sources drawn together: records that turn out to be the same thing
  constellation(r) {
    const hubs = Array.from({ length: 5 }, () => [0.12 + r() * 0.76, 0.15 + r() * 0.7, 0.10 + r() * 0.10, 0.5 + r() * 0.5]);
    return (x, y) => hubs.reduce((s, [a, b, w, h]) => s + h * Math.exp(-((x - a) ** 2 * 1.4 + (y - b) ** 2) / (2 * w * w)), 0);
  },
  waves(r) {
    const a = r() * 6, b = 5 + r() * 4;
    return (x, y) => 0.5 + 0.34 * Math.sin(x * b + a + Math.sin(y * 4 + a) * 1.2) * (0.4 + 0.6 * Math.sin(Math.PI * y));
  },
  // stepped terraces: a conversation that moves in fixed stages
  grid(r) {
    const n = 5, m = Array.from({ length: n * n }, () => Math.round(r() * 4) / 4);
    const at = (i, j) => m[Math.min(n - 1, Math.max(0, i)) * n + Math.min(n - 1, Math.max(0, j))];
    const s = (t) => { t = Math.min(1, Math.max(0, (t - 0.5) * 6 + 0.5)); return t * t * (3 - 2 * t); };
    return (x, y) => {
      const u = x * n - 0.5, v = y * n - 0.5, i = Math.floor(v), j = Math.floor(u), a = s(u - j), b = s(v - i);
      return (at(i, j) * (1 - a) + at(i, j + 1) * a) * (1 - b) + (at(i + 1, j) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  },
  rings(r) {
    const cx = 0.36 + r() * 0.28, cy = 0.5, k = 18 + r() * 8;
    return (x, y) => { const d = Math.hypot((x - cx) * 1.5, y - cy); return 0.5 + 0.5 * Math.cos(d * k) * Math.exp(-d * 2.1); };
  },
  // a voice: bursts of rounded ridges, then a breath
  bars(r) {
    const s = Array.from({ length: 4 }, (_, i) => [0.14 + i * 0.24 + (r() - 0.5) * 0.08, 0.05 + r() * 0.045, 0.45 + r() * 0.55]), k = 44 + r() * 14;
    return (x, y) => s.reduce((v, [c, w, h]) => v + h * Math.exp(-((x - c) ** 2) / (2 * w * w)), 0) * (0.5 + 0.5 * Math.cos(x * k)) ** 1.4 * Math.exp(-((y - 0.52) ** 2) / 0.035) * 1.25;
  },
};

/* Drawn a few rows per frame so a page full of covers never stalls scrolling. */
const queue = [];
let busy = false;
function pump() {
  const until = performance.now() + 6;
  while (queue.length && performance.now() < until) if (queue[0]()) queue.shift();
  busy = queue.length > 0;
  if (busy) requestAnimationFrame(pump);
}

function draw(canvas, style, seed, now) {
  const w = canvas.clientWidth || 640, h = canvas.clientHeight || 400, dpr = Math.min(2, devicePixelRatio || 1);
  if (canvas.dataset.drawn === `${w}x${h}`) return;
  canvas.dataset.drawn = `${w}x${h}`;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext("2d");
  g.scale(dpr, dpr);
  const f = (STYLES[style] || STYLES.constellation)(seeded(seed || "cover"));
  const rows = Math.round(h / 6.2), step = Math.max(1.5, w / 420), lift = h * 0.2;
  let i = 0;
  const row = () => {
    const v = i / (rows - 1), y0 = h * (0.13 + v * 0.85);
    for (let x = -step; x < w; x += step) {
      const u = x / w, z = f(u, v), sx = (f(u + 0.012, v) - z) / 0.012, sy = (f(u, v + 0.018) - z) / 0.018;
      const n = Math.hypot(sx * 0.32, sy * 0.32, 1), light = Math.max(0, (sx * 0.176 - sy * 0.144 + 0.7) / n);
      const c = shade(Math.min(1, light));
      g.fillStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${(0.24 + 0.76 * Math.min(1, light * 1.05)).toFixed(3)})`;
      g.fillRect(x, y0 - z * lift, step * 0.86, 1.15);
    }
    return ++i >= rows;
  };
  if (now) { while (!row()); return; }
  queue.push(row);
  if (!busy) { busy = true; requestAnimationFrame(pump); }
}
window.drawCover = (canvas, style, seed) => draw(canvas, style, seed, true);

export function covers() {
  const all = [...document.querySelectorAll("canvas[data-cover]")];
  if (!all.length) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) draw(e.target, e.target.dataset.cover, e.target.dataset.seed); }), { rootMargin: "400px" });
  const ro = new ResizeObserver((es) => es.forEach((e) => { if (e.target.dataset.drawn) draw(e.target, e.target.dataset.cover, e.target.dataset.seed); }));
  all.forEach((c) => { io.observe(c); ro.observe(c); });
}

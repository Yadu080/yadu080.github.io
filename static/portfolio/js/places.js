/* A ranking drawn as a crowd: one dot per team, in finishing order, column by column
   from the left. The dots before the marked one are the teams that finished ahead. */
import { $, $$, clamp, motionOn } from "./env.js";

/* Columns that fill the width exactly; the height follows. */
function layout(w, tall, n) {
  const cols = Math.max(1, Math.round(Math.sqrt((n * w) / tall))), rows = Math.ceil(n / cols);
  return { pitch: w / cols, rows, h: (w / cols) * rows };
}

/* Draws up to `progress` of the crowd. Between calls only the newly arrived dots are added. */
function draw(place, progress) {
  const canvas = $("[data-place-field]", place), rank = +place.dataset.rank, n = +place.dataset.of;
  const w = canvas.clientWidth, dpr = Math.min(2, devicePixelRatio || 1);
  if (!w) return;
  const g = canvas.getContext("2d");
  if (place.wide !== w) { // first time, or the page changed width: start over
    place.wide = w; place.done = 0;
    place.tall ||= parseFloat(getComputedStyle(canvas).height);
    place.grid = layout(w, place.tall, n);
    canvas.style.height = `${place.grid.h}px`;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(place.grid.h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const { pitch, rows, h } = place.grid, size = pitch * 0.54, shown = Math.floor(n * progress);
  for (let i = place.done; i < shown; i++) {
    if (i === place.done || i === rank - 1 || i === rank) g.fillStyle = i < rank - 1 ? "#8cadff" : "#59606d";
    g.fillRect(Math.floor(i / rows) * pitch, (i % rows) * pitch, size, size);
  }
  place.done = shown;
  if (shown < rank) return;
  const x = Math.floor((rank - 1) / rows) * pitch, y = ((rank - 1) % rows) * pitch, r = Math.max(5.5, pitch * 0.62);
  const cx = Math.max(r + 1, x + size / 2), cy = clamp(y + size / 2, r + 1, h - r - 1), tx = cx + r + 12, ty = clamp(cy, 14, h - 14);
  const label = rank.toLocaleString("en"), dark = "#08090b", light = "#f2f1ed";
  g.font = '600 15px "Mona Sans", sans-serif'; g.textBaseline = "middle";
  g.fillStyle = dark; g.beginPath(); g.arc(cx, cy, r + Math.max(3, pitch * 0.35), 0, 7); g.fill();
  g.beginPath(); g.roundRect(tx - 7, ty - 13, g.measureText(label).width + 14, 26, 13); g.fill();
  g.fillStyle = light; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
  g.fillText(label, tx, ty + 1);
}

export function places() {
  for (const place of $$("[data-place]")) {
    let done = false;
    const settle = () => done && draw(place, 1);
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      if (!motionOn()) { done = true; return settle(); }
      const start = performance.now(), length = 1300;
      const step = (t) => {
        const k = clamp((t - start) / length, 0, 1);
        draw(place, 1 - (1 - k) ** 3);
        if (k < 1) requestAnimationFrame(step); else done = true;
      };
      requestAnimationFrame(step);
    }, { threshold: 0.35 });
    io.observe($("[data-place-field]", place));
    new ResizeObserver(settle).observe($("[data-place-field]", place));
  }
}

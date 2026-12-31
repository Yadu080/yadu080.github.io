/* Liquid glass: bends the backdrop at the rim of floating controls, the way a thick
   lens would. backdrop-filter: url() only renders in Chromium; other browsers keep
   the CSS version (blur, saturation, lit rim). */
import { $$ } from "./env.js";

const chromium = !!navigator.userAgentData?.brands?.some((b) => b.brand === "Chromium");
const NS = "http://www.w3.org/2000/svg";
let defs, seq = 0;

/* Displacement map for a rounded rectangle: neutral in the middle, pulling inwards
   along the edge normal within `bezel` pixels of the rim. */
function lensMap(w, h, radius, bezel) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d"), img = g.createImageData(w, h), d = img.data;
  const r = Math.min(radius, w / 2, h / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), corner = Math.hypot(ox, oy);
      const inside = r - corner - Math.min(Math.max(qx, qy), 0); // distance to the rim
      let nx = 0, ny = 0;
      if (corner > 0) { nx = (ox / corner) * Math.sign(px); ny = (oy / corner) * Math.sign(py); }
      else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
      const t = Math.min(1, Math.max(0, inside / bezel));
      const bend = (1 - Math.sqrt(1 - (1 - t) ** 2)) * (inside > 0 ? 1 : 0); // circular profile
      const i = (y * w + x) * 4;
      d[i] = 128 - nx * bend * 127; d[i + 1] = 128 - ny * bend * 127; d[i + 2] = 128; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

function lens(el) {
  const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
  if (!w || !h || el.dataset.lens === `${w}x${h}`) return;
  el.dataset.lens = `${w}x${h}`;
  const id = (el.dataset.lensId ||= `lens-${++seq}`);
  document.getElementById(id)?.remove();
  const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  const f = document.createElementNS(NS, "filter");
  f.id = id;
  for (const [k, v] of Object.entries({ x: 0, y: 0, width: w, height: h, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" })) f.setAttribute(k, v);
  f.innerHTML = `<feGaussianBlur in="SourceGraphic" stdDeviation="${el.dataset.blur || 3.2}" result="soft"/><feImage href="${lensMap(w, h, radius, Math.min(20, h * 0.42))}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/><feDisplacementMap in="soft" in2="map" scale="${Math.min(74, h * 1.35)}" xChannelSelector="R" yChannelSelector="G"/>`;
  defs.append(f);
  el.style.setProperty("--lens", `url(#${id})`);
}

export function liquid() {
  const all = $$("[data-liquid]");
  if (chromium) {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("width", 0); svg.setAttribute("height", 0); svg.setAttribute("aria-hidden", "true");
    svg.style.position = "absolute";
    defs = document.createElementNS(NS, "defs");
    svg.append(defs);
    document.body.append(svg);
    const ro = new ResizeObserver((es) => es.forEach((e) => lens(e.target)));
    all.forEach((el) => ro.observe(el));
  }
  // the lit rim turns towards the pointer
  let queued = false;
  addEventListener("pointermove", (e) => {
    if (queued || e.pointerType === "touch") return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      for (const el of all) {
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight || !r.width) continue;
        const a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
        el.style.setProperty("--light", `${((a * 180) / Math.PI + 90).toFixed(0)}deg`);
      }
    });
  }, { passive: true });
}

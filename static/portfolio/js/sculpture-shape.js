/* Geometry for the sculpture, built from the embedding in the page (portfolio/embedding.py).
   Runs as a module worker so the main thread stays free; also importable as a fallback.

   Every state holds the same N points in the same order (top to bottom, line by line),
   so a line of text can become a contour of the form, a ring of a sphere or a row of
   the decision surface. Layout per point: x y z nx ny nz owner tone. */

export const STRIDE = 8;
const SLICES = 112;
const GRID = 84;

const TRAINS_MODELS = new Set(["ml", "health", "security", "data"]);

function field(docs) {
  const slim = Math.cbrt(21 / Math.max(8, docs.length)); // more projects, slimmer swellings
  const c = docs.map((d) => {
    const len = Math.hypot(...d.pos) || 1;
    const pull = Math.pow(len, -0.28); // draw outliers in so the form stays one body
    const r = 0.188 * d.size * slim;
    return { x: d.pos[1] * pull * 0.95, y: d.pos[0] * pull * -1.05, z: d.pos[2] * pull * 0.95, r, k: 1 / (2 * r * r) };
  });
  for (const k of ["x", "y", "z"]) { // turn around the middle of the form, not its average
    const mid = (Math.min(...c.map((s) => s[k] - s.r)) + Math.max(...c.map((s) => s[k] + s.r))) / 2;
    c.forEach((s) => (s[k] -= mid));
  }
  return c;
}

function gradient(c, x, y, z) {
  let gx = 0, gy = 0, gz = 0, best = 0, owner = 0;
  for (let i = 0; i < c.length; i++) {
    const s = c[i], dx = x - s.x, dy = y - s.y, dz = z - s.z;
    const w = Math.exp(-(dx * dx + dy * dy + dz * dz) * s.k);
    if (w > best) { best = w; owner = i; }
    gx += dx * w * s.k; gy += dy * w * s.k; gz += dz * w * s.k;
  }
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l, owner];
}

/* Contour lines of the implicit surface, one horizontal slice at a time. */
function contours(c, iso) {
  const pad = 0.42;
  const min = (k) => Math.min(...c.map((s) => s[k])) - pad;
  const max = (k) => Math.max(...c.map((s) => s[k])) + pad;
  const x0 = min("x"), x1 = max("x"), y0 = min("y"), y1 = max("y"), z0 = min("z"), z1 = max("z");
  const hx = (x1 - x0) / (GRID - 1), hz = (z1 - z0) / (GRID - 1);
  const ex = c.map((s) => Float32Array.from({ length: GRID }, (_, i) => Math.exp(-((x0 + i * hx - s.x) ** 2) * s.k)));
  const ez = c.map((s) => Float32Array.from({ length: GRID }, (_, i) => Math.exp(-((z0 + i * hz - s.z) ** 2) * s.k)));
  const F = new Float32Array(GRID * GRID);
  const lines = [];
  for (let s = 0; s < SLICES; s++) {
    const y = y1 - ((s + 0.5) / SLICES) * (y1 - y0);
    F.fill(0);
    for (let i = 0; i < c.length; i++) {
      const wy = Math.exp(-((y - c[i].y) ** 2) * c[i].k);
      if (wy < 0.004) continue;
      const X = ex[i], Z = ez[i];
      for (let b = 0; b < GRID; b++) {
        const wz = wy * Z[b];
        if (wz < 0.002) continue;
        for (let a = 0, o = b * GRID; a < GRID; a++) F[o + a] += wz * X[a];
      }
    }
    // marching squares: each crossed edge gets an id, each cell joins two of them
    const next = new Map();
    const link = (p, q) => {
      (next.get(p) || next.set(p, []).get(p)).push(q);
      (next.get(q) || next.set(q, []).get(q)).push(p);
    };
    for (let b = 0; b < GRID - 1; b++) {
      for (let a = 0; a < GRID - 1; a++) {
        const i = b * GRID + a;
        const v0 = F[i] > iso, v1 = F[i + 1] > iso, v2 = F[i + GRID + 1] > iso, v3 = F[i + GRID] > iso;
        const e = [];
        if (v0 !== v1) e.push(i * 2);
        if (v1 !== v2) e.push((i + 1) * 2 + 1);
        if (v2 !== v3) e.push((i + GRID) * 2);
        if (v3 !== v0) e.push(i * 2 + 1);
        if (e.length === 2) link(e[0], e[1]);
        else if (e.length === 4) { link(e[0], e[1]); link(e[2], e[3]); }
      }
    }
    const at = (id) => {
      const vertical = id & 1, i = id >> 1, a = i % GRID, b = (i / GRID) | 0;
      const j = vertical ? i + GRID : i + 1;
      const t = (iso - F[i]) / (F[j] - F[i]);
      return vertical ? [x0 + a * hx, z0 + (b + t) * hz] : [x0 + (a + t) * hx, z0 + b * hz];
    };
    const seen = new Set();
    for (const start of next.keys()) {
      if (seen.has(start)) continue;
      const loop = [];
      let cur = start;
      while (cur !== undefined && !seen.has(cur)) {
        seen.add(cur);
        loop.push(at(cur));
        cur = next.get(cur).find((n) => !seen.has(n));
      }
      if (loop.length > 5) { loop.push(loop[0]); lines.push({ y, pts: loop }); }
    }
  }
  return lines;
}

function resample(lines, n) {
  let total = 0;
  for (const l of lines) {
    l.len = 0;
    for (let i = 1; i < l.pts.length; i++) l.len += Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1]);
    total += l.len;
  }
  const out = new Float32Array(n * 3);
  let li = 0, seg = 1, before = 0, along = 0;
  for (let i = 0; i < n; i++) {
    const want = ((i + 0.5) / n) * total;
    while (li < lines.length - 1 && before + lines[li].len < want) { before += lines[li].len; li++; seg = 1; along = 0; }
    const { pts, y } = lines[li];
    let d = Math.hypot(pts[seg][0] - pts[seg - 1][0], pts[seg][1] - pts[seg - 1][1]);
    while (before + along + d < want && seg < pts.length - 1) {
      along += d; seg++;
      d = Math.hypot(pts[seg][0] - pts[seg - 1][0], pts[seg][1] - pts[seg - 1][1]);
    }
    const t = d ? Math.min(1, (want - before - along) / d) : 0;
    out[i * 3] = pts[seg - 1][0] + (pts[seg][0] - pts[seg - 1][0]) * t;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = pts[seg - 1][1] + (pts[seg][1] - pts[seg - 1][1]) * t;
  }
  return out;
}

function put(a, i, x, y, z, nx, ny, nz, owner, tone) {
  const o = i * STRIDE;
  a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = nx; a[o + 4] = ny; a[o + 5] = nz; a[o + 6] = owner; a[o + 7] = tone;
}

/* 04: the merged surface. */
function representation(docs, c, n) {
  const pts = resample(contours(c, 0.46), n);
  const out = new Float32Array(n * STRIDE);
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
    const g = gradient(c, x, y, z);
    put(out, i, x, y, z, g[0], g[1], g[2], g[3], 0);
  }
  return out;
}

/* 01: the write-ups themselves, set as lines on a page. Every dash is a real word. */
function rawText(docs, n) {
  const LINES = 104;
  const words = [];
  docs.forEach((d, i) => {
    for (const ch of d.len) words.push([parseInt(ch, 36), i]);
    words.push([-1, i]); // paragraph end
  });
  const chars = words.reduce((s, w) => s + (w[0] > 0 ? w[0] + 1 : 0), 0);
  const cols = Math.ceil(chars / (LINES - docs.length * 1.4));
  const runs = [];
  let col = 0, row = 0, ink = 0;
  for (const [len, owner] of words) {
    if (len < 0) { row += 1.9; col = 0; continue; }
    if (col + len > cols) { row += 1; col = 0; }
    runs.push([col, row, len, owner, ink]);
    ink += len; col += len + 1;
  }
  const rows = row;
  const bands = docs.map((_, i) => { // where each project's text sits on the page
    const own = runs.filter((w) => w[3] === i).map((w) => (0.5 - w[1] / rows) * 2.02);
    const top = Math.max(...own), foot = Math.min(...own);
    return [0, (top + foot) / 2, 0, (top - foot) / 2 + 0.02];
  });
  const out = new Float32Array(n * STRIDE);
  let r = 0;
  for (let i = 0; i < n; i++) {
    const want = ((i + 0.5) / n) * ink;
    while (r < runs.length - 1 && runs[r][4] + runs[r][2] < want) r++;
    const run = runs[r];
    const u = (run[0] + 0.12 + (want - run[4]) * 0.9) / cols, v = run[1] / rows;
    const x = (u - 0.5) * 1.62, y = (0.5 - v) * 2.02;
    const z = 0.16 * Math.sin(x * 2.1 + y * 1.3) + 0.05 * Math.sin(y * 4.0);
    const dx = 0.336 * Math.cos(x * 2.1 + y * 1.3), dy = 0.208 * Math.cos(x * 2.1 + y * 1.3) + 0.2 * Math.cos(y * 4.0);
    const l = Math.hypot(dx, dy, 1);
    put(out, i, x, y, z, -dx / l, -dy / l, 1 / l, run[3], 0);
  }
  return [out, bands];
}

/* 02: every project alone, wound like thread on a ball. */
function clusters(docs, c, rep, n) {
  const count = new Array(docs.length).fill(0), used = new Array(docs.length).fill(0);
  for (let i = 0; i < n; i++) count[rep[i * STRIDE + 6]]++;
  const out = new Float32Array(n * STRIDE);
  for (let i = 0; i < n; i++) {
    const o = rep[i * STRIDE + 6], s = c[o], m = count[o], k = used[o]++;
    const y = 1 - (2 * (k + 0.5)) / m, ring = Math.sqrt(1 - y * y);
    const a = Math.PI * 2 * Math.max(7, Math.sqrt(m) * 0.42) * (k / m);
    const nx = ring * Math.cos(a), nz = ring * Math.sin(a), r = s.r * 0.74;
    put(out, i, s.x * 1.42 + nx * r, s.y * 1.36 + y * r, s.z * 1.42 + nz * r, nx, y, nz, o, 0);
  }
  return out;
}

/* 03: an RBF decision function over the project positions, drawn as a surface. */
function boundary(docs, c, n) {
  const ROWS = 84, per = Math.ceil(n / ROWS), s2 = 1 / (2 * 0.3 * 0.3);
  const sign = docs.map((d) => (TRAINS_MODELS.has(d.cat) ? 1 : -1));
  const f = (x, z) => {
    let v = 0, gx = 0, gz = 0, best = 0, own = 0;
    for (let i = 0; i < c.length; i++) {
      const dx = x - c[i].x * 1.15, dz = z - c[i].z * 1.15, w = Math.exp(-(dx * dx + dz * dz) * s2);
      if (w > best) { best = w; own = i; }
      v += sign[i] * w; gx -= sign[i] * w * dx * 2 * s2; gz -= sign[i] * w * dz * 2 * s2;
    }
    return [v, gx, gz, own];
  };
  const out = new Float32Array(n * STRIDE);
  for (let i = 0; i < n; i++) {
    const row = Math.min(ROWS - 1, (i / per) | 0);
    const x = ((i % per) / (per - 1) - 0.5) * 2.3, z = (row / (ROWS - 1) - 0.5) * 1.9;
    const [v, gx, gz, own] = f(x, z);
    const h = 0.5 * Math.tanh(v * 0.8), k = 0.4 * (1 - Math.tanh(v * 0.8) ** 2);
    const l = Math.hypot(gx * k, 1, gz * k);
    const near = Math.exp(-(v * v) / 0.004);
    put(out, i, x, h, z, (-gx * k) / l, 1 / l, (-gz * k) / l, own, near > 0.35 ? 2 : v > 0 ? 1 : -1);
  }
  return out;
}

/* Contact: a glyph sampled from a small mask sent by the page (see sculpture.js). */
export function glyph(mask, w, h, n) {
  const cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] > 120) cells.push(x, y);
  const m = cells.length / 2, out = new Float32Array(n * STRIDE);
  if (!m) return out;
  for (let i = 0; i < n; i++) {
    const j = Math.min(m - 1, Math.floor((i / n) * m)), layer = (i % 5) / 4 - 0.5;
    const jitter = ((i * 0.618034) % 1) - 0.5;
    put(out, i, ((cells[j * 2] + 0.5 + jitter) / w - 0.5) * 2, (0.5 - (cells[j * 2 + 1] + 0.5) / h) * 2, layer * 0.22, layer * 1.2, 0.25, 0.9, 0, 0);
  }
  return out;
}

/* Reorder with a fixed stride so any prefix of the buffer is an even sample: drawing
   fewer points on a slow device thins every line equally. */
export function stride(n) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  let k = Math.round(n * 0.618034);
  while (gcd(k, n) !== 1) k++;
  return k;
}
export function shuffle(a, n) {
  const out = new Float32Array(a.length), k = stride(n);
  for (let i = 0, from = 0; i < n; i++, from = (from + k) % n)
    for (let j = 0, o = i * STRIDE, f = from * STRIDE; j < STRIDE; j++) out[o + j] = a[f + j];
  return out;
}

export function build(docs, n) {
  const c = field(docs);
  const rep = representation(docs, c, n);
  const [raw, lines] = rawText(docs, n);
  const order = new Float32Array(n), k = stride(n);
  for (let i = 0; i < n; i++) order[i] = ((i * k) % n) / n;
  return {
    n, order, lines,
    centres: c.map((s) => [s.x, s.y, s.z, s.r]),
    raw: shuffle(raw, n),
    clusters: shuffle(clusters(docs, c, rep, n), n),
    boundary: shuffle(boundary(docs, c, n), n),
    representation: shuffle(rep, n),
  };
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage = (e) => {
    const s = build(e.data.docs, e.data.n);
    self.postMessage(s, [s.order.buffer, s.raw.buffer, s.clusters.buffer, s.boundary.buffer, s.representation.buffer]);
  };
}

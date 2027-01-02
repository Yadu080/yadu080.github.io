/* The sculpture: one fixed WebGL2 canvas behind the page that draws whichever
   [data-stage] element is on screen. No library; one draw call.

   - points morph between four states built in sculpture-shape.js (worker)
   - each point is lit by the surface normal, so the form reads as a solid
   - rendering stops when no stage is visible, the tab is hidden, or motion is off
     and nothing has changed */
import { motionOn, clamp, $$ } from "./env.js";
import { STRIDE, build, glyph, shuffle } from "./sculpture-shape.js";

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP0; layout(location=1) in vec3 aN0; layout(location=2) in vec2 aM0;
layout(location=3) in vec3 aP1; layout(location=4) in vec3 aN1; layout(location=5) in vec2 aM1;
layout(location=6) in float aOrder;
uniform float uT, uTime, uScale, uDpr, uPress, uFocus, uSize, uFade;
uniform vec2 uRot, uCentre, uView, uPointer;
uniform float uHeat[40];
uniform vec4 uMask[6];
out vec4 vColor;

const vec3 PALE = vec3(.949,.945,.929), BLUE = vec3(.337,.525,1.), DEEP = vec3(.11,.17,.40);

vec3 turn(vec3 p){
  float cy=cos(uRot.x), sy=sin(uRot.x), cx=cos(uRot.y), sx=sin(uRot.y);
  p = vec3(cy*p.x + sy*p.z, p.y, -sy*p.x + cy*p.z);
  return vec3(p.x, cx*p.y - sx*p.z, sx*p.y + cx*p.z);
}
void main(){
  // lines leave one after another, top to bottom
  float e = clamp(uT*1.65 - aOrder*.65, 0., 1.);
  e = e*e*e*(e*(e*6.-15.)+10.);
  vec3 p = mix(aP0, aP1, e), n = normalize(mix(aN0, aN1, e) + 1e-4);
  p += n * sin(3.14159*e) * (.10 + .07*sin(aOrder*38.));
  float heat = mix(uHeat[int(aM0.x)], uHeat[int(aM1.x)], e);
  float tone = mix(aM0.y, aM1.y, e);
  p += n * (heat*.05 + .006*sin(uTime*.8 + p.y*5. + p.x*3.));

  float persp = 4.2/(4.2 - turn(p).z);
  vec2 px = uCentre + vec2(1.,-1.)*turn(p).xy*persp*uScale;
  vec2 d = px - uPointer;
  float touch = exp(-dot(d,d)/(2.*uScale*uScale*.075)) * uPress;
  p += n * touch * .085;

  vec3 r = turn(p), m = turn(n);
  persp = 4.2/(4.2 - r.z);
  px = uCentre + vec2(1.,-1.)*r.xy*persp*uScale;
  gl_Position = vec4(px/uView*2.-1., 0., 1.);
  gl_Position.y *= -1.;

  float key = max(dot(m, normalize(vec3(-.55,.62,.58))), 0.);
  float facing = smoothstep(-.08, .34, m.z);
  float fill = max(dot(m, normalize(vec3(.85,-.12,.42))), 0.);
  float body = clamp(key + fill*.42, 0., 1.);
  vec3 lit = mix(DEEP, BLUE, smoothstep(.0,.40,body));
  lit = mix(lit, PALE, smoothstep(.36,.84,key));
  float a = mix(.04, .46 + .54*smoothstep(.04,.62,body), facing);

  // decision surface: one class pale, the other blue, the boundary itself bright
  float isB = clamp(abs(tone), 0., 1.);
  vec3 side = tone > 1.4 ? vec3(1.) : (tone > 0. ? BLUE : PALE*.86);
  float sideA = tone > 1.4 ? 1. : .26 + .58*key;
  lit = mix(lit, side, isB); a = mix(a, sideA, isB);

  a = mix(a, a*mix(.20, 1.25, heat), uFocus);
  lit = mix(lit, mix(lit, PALE, .55), heat*uFocus);
  a = min(1., a + touch*.25);

  for (int i=0;i<6;i++){
    vec4 k = uMask[i];
    if (k.z <= k.x) continue;
    vec2 q = max(k.xy - px, px - k.zw);
    // The name reserves slot zero. Keep even the edges of large points off its glyphs.
    float d = max(q.x,q.y);
    a *= i == 0 ? smoothstep(6., 34., d) : mix(.06, 1., smoothstep(0., 34., d));
  }
  gl_PointSize = max(1., uSize*uDpr*persp*(.86 + .34*key + .5*touch + .3*heat*uFocus));
  vColor = vec4(lit, a*uFade);
}`;
const FRAG = `#version 300 es
precision mediump float;
in vec4 vColor; out vec4 o;
void main(){
  float r = length(gl_PointCoord - .5);
  float a = vColor.a * smoothstep(.52, .30, r);
  o = vec4(vColor.rgb*a, a);
}`;

/* Resting view of each state: yaw, pitch, size. */
const VIEW = {
  raw: [-0.42, 0.10, 0.88],
  clusters: [2.2, 0.20, 0.72],
  boundary: [0.55, 0.62, 0.90],
  representation: [2.2, 0.20, 0.95],
  glyph: [-0.18, 0.06, 0.62],
};
const SPREAD = { raw: null, clusters: [1.42, 1.36, 1.42], boundary: null, representation: [1, 1, 1] };

export class Sculpture {
  static supported() {
    try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
  }

  constructor(canvas, docs, { workerUrl, onHover } = {}) {
    this.canvas = canvas;
    this.docs = docs;
    this.onHover = onHover;
    const small = Math.min(innerWidth, screen.width) < 760;
    const modest = small || (navigator.hardwareConcurrency || 8) <= 4;
    this.n = modest ? 22000 : 46000;
    this.draw = this.n;
    this.dprCap = small ? 2 : 1.75;
    this.state = "raw";
    this.t = 1;
    this.view = [...VIEW.raw];
    this.spin = [0, 0];       // from dragging
    this.velocity = [0, 0];
    this.pointer = { x: -9999, y: -9999, nx: 0, ny: 0, press: 0, inside: false };
    this.heat = new Float32Array(40);
    this.heatGoal = new Float32Array(40);
    this.focus = 0; this.focusGoal = 0;
    this.fade = 0;
    this.dirty = true;
    this.frames = [];
    this.stages = $$("[data-stage]");
    this.masks = $$("[data-sculpture-mask]");
    this.stage = null;

    const gl = (this.gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "high-performance" }));
    if (!gl) throw new Error("WebGL2 unavailable");
    this.setup();
    this.resize();
    this.listen();
    this.ready = this.load(workerUrl);
  }

  setup() {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = (this.program = gl.createProgram());
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    this.u = {};
    for (const k of ["uT", "uTime", "uScale", "uDpr", "uPress", "uFocus", "uSize", "uFade", "uRot", "uCentre", "uView", "uPointer", "uHeat", "uMask"])
      this.u[k] = gl.getUniformLocation(p, k);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.buf = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()];
  }

  async load(workerUrl) {
    const shapes = await new Promise((resolve) => {
      const here = () => resolve(build(this.docs, this.n));
      try {
        const w = new Worker(workerUrl, { type: "module" });
        w.onmessage = (e) => { resolve(e.data); w.terminate(); };
        w.onerror = () => { w.terminate(); here(); };
        w.postMessage({ docs: this.docs, n: this.n });
      } catch { here(); }
    });
    this.shapes = shapes;
    this.centres = shapes.centres;
    this.lines = shapes.lines;
    const order = shapes.order;

    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    for (let b = 0; b < 2; b++) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf[b]);
      gl.bufferData(gl.ARRAY_BUFFER, this.shapes.raw, gl.DYNAMIC_DRAW);
      const base = b * 3, bytes = STRIDE * 4;
      [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([loc, size, off]) => {
        gl.enableVertexAttribArray(base + loc);
        gl.vertexAttribPointer(base + loc, size, gl.FLOAT, false, bytes, off);
      });
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf[2]);
    gl.bufferData(gl.ARRAY_BUFFER, order, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(6);
    gl.vertexAttribPointer(6, 1, gl.FLOAT, false, 0, 0);
    this.from = this.shapes.raw; this.to = this.shapes.raw;
    this.order = order;
    this.loaded = true;
    this.wake();
    return this;
  }

  upload(slot, data) {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buf[slot]);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, data);
  }

  /* Morph to a state. Interrupting a morph starts from wherever the points are now. */
  go(name, { duration = 1500, data } = {}) {
    if (!this.loaded || (name === this.state && !data)) return;
    let from = this.to;
    if (this.t < 1) {
      from = new Float32Array(this.to.length);
      for (let i = 0; i < this.n; i++) {
        let e = clamp(this.t * 1.65 - this.order[i] * 0.65, 0, 1);
        e = e * e * e * (e * (e * 6 - 15) + 10);
        const o = i * STRIDE;
        for (let j = 0; j < 6; j++) from[o + j] = this.from[o + j] + (this.to[o + j] - this.from[o + j]) * e;
        const near = e > 0.5 ? this.to : this.from;
        from[o + 6] = near[o + 6]; from[o + 7] = near[o + 7];
      }
    }
    this.from = from;
    this.to = data || this.shapes[name];
    this.upload(0, this.from);
    this.upload(1, this.to);
    this.state = name;
    this.duration = duration;
    this.t = motionOn() ? 0 : 1;
    if (this.t === 1) this.view = [...VIEW[name]];
    this.wake();
  }

  /* Points gather into a character, hold, and return. */
  async say(char) {
    if (!this.loaded || !motionOn()) return;
    const back = this.state === "glyph" ? "representation" : this.state;
    const w = 150, h = 150, c = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const x = c.getContext("2d", { willReadFrequently: true });
    x.font = `600 ${h * 0.98}px "Mona Sans", sans-serif`; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillStyle = "#fff"; x.fillText(char, w / 2, h * 0.54);
    const px = x.getImageData(0, 0, w, h).data, mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 3];
    this.go("glyph", { duration: 900, data: shuffle(glyph(mask, w, h, this.n), this.n) });
    clearTimeout(this.sayTimer);
    this.sayTimer = setTimeout(() => this.go(back, { duration: 1400 }), 2100);
  }

  /* Light projects up (0 to 1 each). `focus` dims everything else by that much. */
  setHeat(values, focus = 1) {
    this.heatGoal.fill(0);
    values.forEach((v, i) => { if (i < 40) this.heatGoal[i] = v; });
    this.focusGoal = values.length ? focus : 0;
    this.wake();
  }

  /* Turn so that one project faces the visitor; null lets go. */
  face(i) {
    if (i == null || !this.centres) { this.turnTo = this.turnTo == null ? null : 0; this.wake(); return; }
    const [x, , z] = this.centres[i];
    let to = Math.atan2(-x, z) + 0.25 - VIEW.representation[0];
    while (to - this.spin[0] > Math.PI) to -= Math.PI * 2;
    while (to - this.spin[0] < -Math.PI) to += Math.PI * 2;
    this.turnTo = to;
    this.wake();
  }

  /* ------------------------------------------------ view */
  resize() {
    const w = innerWidth, h = this.canvas.clientHeight || innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, this.dprCap);
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.wake();
  }

  pickStage() {
    let best = null, area = 0;
    for (const el of this.stages) {
      if (el.closest("[data-covered]")) continue; // another layer lies over it
      const r = el.getBoundingClientRect(), over = "under" in el.dataset && el.nextElementSibling.getBoundingClientRect();
      const foot = over && over.left < r.right && over.right > r.left ? Math.min(r.bottom, over.top) : r.bottom; // content slides over it on phones
      const seen = Math.max(0, Math.min(foot, innerHeight) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
      if (seen > area) { area = seen; best = { el, r }; }
    }
    return best;
  }

  project(i) {
    const raw = this.state === "raw";
    const s = raw ? [1, 1, 1] : SPREAD[this.state];
    if (!s) return null;
    const [x, y, z, r] = raw ? this.lines[i] : this.centres[i];
    const [cy, sy, cx, sx] = [Math.cos(this.rot[0]), Math.sin(this.rot[0]), Math.cos(this.rot[1]), Math.sin(this.rot[1])];
    const X = cy * x * s[0] + sy * z * s[2], Z = -sy * x * s[0] + cy * z * s[2], Y = y * s[1];
    const yy = cx * Y - sx * Z, zz = sx * Y + cx * Z, k = 4.2 / (4.2 - zz);
    return { x: this.centre[0] + X * k * this.scale, y: this.centre[1] - yy * k * this.scale, z: zz, r: r * k * this.scale };
  }

  hover() {
    let hit = -1, score = Infinity;
    if (this.pointer.inside && this.t > 0.95) {
      for (let i = 0; i < this.docs.length; i++) {
        const p = this.project(i);
        if (!p) break;
        const flat = this.state === "raw"; // on the page, a project is a band of lines
        const dx = p.x - this.pointer.x, dy = p.y - this.pointer.y;
        const d = flat ? Math.abs(dy) : Math.hypot(dx, dy);
        const s = d / p.r - p.z * 0.9;
        if (d < p.r * (flat ? 1.1 : 1.25) && (!flat || Math.abs(dx) < this.scale * 0.95) && s < score) { score = s; hit = i; }
      }
    }
    if (hit !== this.hit) {
      this.hit = hit;
      this.onHover?.(hit, this);
    } else if (hit >= 0) this.onHover?.(hit, this, true);
  }

  listen() {
    const signal = (this.abort = new AbortController()).signal;
    addEventListener("resize", () => this.resize(), { signal });
    addEventListener("scroll", () => this.wake(), { signal, passive: true });
    addEventListener("motionchange", () => this.wake(), { signal });
    document.addEventListener("visibilitychange", () => this.wake(), { signal });
    addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      Object.assign(this.pointer, { x: e.clientX, y: e.clientY, nx: e.clientX / innerWidth - 0.5, ny: e.clientY / innerHeight - 0.5 });
      this.wake();
    }, { signal, passive: true });
    for (const el of this.stages) {
      let drag = null;
      el.addEventListener("pointerenter", () => { this.pointer.inside = true; }, { signal });
      el.addEventListener("pointerleave", () => { this.pointer.inside = false; this.wake(); }, { signal });
      el.addEventListener("pointerdown", (e) => {
        if (e.button) return;
        drag = { x: e.clientX, y: e.clientY, moved: 0 };
        this.turnTo = null;
        clearTimeout(this.holdTimer); // press and hold: the form comes apart into its words
        if (this.state !== "raw") this.holdTimer = setTimeout(() => {
          if (!drag || drag.moved > 8) return;
          this.held = this.state;
          this.go("raw", { duration: 1700 });
        }, 260);
        el.setPointerCapture(e.pointerId);
      }, { signal });
      el.addEventListener("pointermove", (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        drag.x = e.clientX; drag.y = e.clientY;
        this.velocity = [dx * 0.0062, e.pointerType === "touch" ? 0 : dy * 0.004];
        this.spin[0] += this.velocity[0]; this.spin[1] = clamp(this.spin[1] + this.velocity[1], -0.9, 0.9);
        this.wake();
      }, { signal });
      const letGo = () => {
        clearTimeout(this.holdTimer);
        if (!this.held) return false;
        this.go(this.held, { duration: 1300 });
        this.held = null;
        return true;
      };
      const end = () => {
        if (!letGo() && drag && drag.moved < 6 && this.hit >= 0) this.onPick?.(this.hit);
        drag = null;
      };
      el.addEventListener("contextmenu", (e) => { if (this.held) e.preventDefault(); }, { signal });
      el.addEventListener("pointerup", end, { signal });
      el.addEventListener("pointercancel", () => { letGo(); drag = null; }, { signal });
    }
    this.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; this.canvas.hidden = true; this.onLost?.(); }, { signal });
  }

  wake() {
    this.dirty = true;
    if (!this.raf && this.loaded && !this.lost && !document.hidden) {
      this.last = 0;
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }
  }

  frame(now) {
    this.raf = 0;
    if (document.hidden || this.lost) return;
    const best = this.pickStage();
    if (!best) {
      if (this.stage) { this.gl.clear(this.gl.COLOR_BUFFER_BIT); this.stage = null; this.fade = 0; }
      return; // scrolling wakes it again
    }
    const moving = motionOn();
    const dt = this.last ? Math.min(50, now - this.last) : 16;
    this.last = now;
    this.measure(dt, moving);
    if (this.stage !== best.el) { // each stage asks for its own arrangement
      const first = !this.stage;
      this.stage = best.el;
      const form = best.el.dataset.form;
      if (form && this.opened && this.state !== "glyph") this.go(form, { duration: first ? 1500 : 1700 });
    }

    const ease = moving ? 1 - Math.exp(-dt / 190) : 1;
    if (this.t < 1) this.t = Math.min(1, this.t + dt / (this.duration || 1500));
    const goal = VIEW[this.state];
    for (let i = 0; i < 3; i++) this.view[i] += (goal[i] - this.view[i]) * (moving ? 1 - Math.exp(-dt / 520) : 1);
    this.spin[0] += this.velocity[0]; this.spin[1] = clamp(this.spin[1] + this.velocity[1], -0.9, 0.9);
    if (this.turnTo != null) {
      this.spin[0] += (this.turnTo - this.spin[0]) * (moving ? 1 - Math.exp(-dt / 300) : 1);
      if (Math.abs(this.turnTo - this.spin[0]) < 0.002 && this.turnTo === 0) this.turnTo = null;
    }
    const drag = Math.exp(-dt / 260);
    this.velocity[0] *= moving ? drag : 0; this.velocity[1] *= moving ? drag : 0;
    this.spin[1] *= moving ? Math.exp(-dt / 2600) : 1;
    this.fade += (1 - this.fade) * (moving ? 1 - Math.exp(-dt / 350) : 1);
    const p = this.pointer;
    p.press += ((p.inside ? 1 : 0) - p.press) * ease;
    this.px = this.px || { x: p.x, y: p.y, nx: 0, ny: 0 };
    for (const k of ["x", "y", "nx", "ny"]) this.px[k] += (p[k] - this.px[k]) * (k.length > 1 ? 1 - Math.exp(-dt / 420) : 1 - Math.exp(-dt / 70));
    this.focus += (this.focusGoal - this.focus) * ease;
    for (let i = 0; i < 40; i++) this.heat[i] += (this.heatGoal[i] - this.heat[i]) * ease;

    const time = moving ? now / 1000 : 0;
    const drift = moving ? Math.sin(time * 0.16) * 0.2 : 0;
    this.rot = [
      this.view[0] + this.spin[0] + drift + (moving ? this.px.nx * 0.34 : 0),
      this.view[1] + this.spin[1] + (moving ? this.px.ny * 0.2 : 0),
    ];
    const r = best.r, zoom = parseFloat(best.el.dataset.zoom || "1");
    this.centre = [r.left + r.width / 2, r.top + r.height / 2];
    this.scale = Math.min(r.width, r.height) * 0.5 * this.view[2] * zoom;

    const gl = this.gl, u = this.u;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(u.uT, this.t); gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uScale, this.scale); gl.uniform1f(u.uDpr, this.dpr);
    gl.uniform1f(u.uPress, moving ? p.press : 0); gl.uniform1f(u.uFocus, this.focus);
    gl.uniform1f(u.uSize, clamp(this.scale / 205, 1.1, 2.1)); gl.uniform1f(u.uFade, this.fade);
    gl.uniform2f(u.uRot, this.rot[0], this.rot[1]);
    gl.uniform2f(u.uCentre, this.centre[0], this.centre[1]);
    gl.uniform2f(u.uView, this.w, this.h);
    gl.uniform2f(u.uPointer, this.px.x, this.px.y);
    gl.uniform1fv(u.uHeat, this.heat);
    const m = new Float32Array(24);
    let used = 1;
    for (const el of this.masks) { // text the points must stay clear of
      const b = el.getBoundingClientRect();
      if (used < 6 && b.width && b.bottom > 0 && b.top < innerHeight) m.set([b.left, b.top, b.right, b.bottom], el.hasAttribute("data-name") ? 0 : used++ * 4);
    }
    gl.uniform4fv(u.uMask, m);
    gl.drawArrays(gl.POINTS, 0, this.draw);
    this.hover();

    const settling = this.t < 1 || Math.abs(this.focusGoal - this.focus) > 0.004;
    if (moving || settling) this.raf = requestAnimationFrame((t) => this.frame(t));
    this.dirty = false;
  }

  /* Slow device: thin the points first, then lower the resolution. */
  measure(dt, moving) {
    if (!moving || dt >= 50) return;
    this.frames.push(dt);
    if (this.frames.length < 50) return;
    const mid = this.frames.sort((a, b) => a - b)[25];
    this.frames = [];
    if (mid > 23) {
      if (this.draw > this.n * 0.45) this.draw = Math.round(this.draw * 0.78);
      else if (this.dprCap > 1) { this.dprCap = Math.max(1, this.dprCap - 0.35); this.resize(); }
    }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.abort.abort();
    clearTimeout(this.sayTimer);
    const gl = this.gl;
    this.buf.forEach((b) => gl.deleteBuffer(b));
    gl.deleteVertexArray(this.vao); gl.deleteProgram(this.program);
    this.lost = true;
  }
}

import { $, $$, animate, clamp, effectsFull, finePointer, hasChosen, motionOn, setEffects, spring, systemAsksLess } from "./env.js";
import { liquid } from "./glass.js";
import { nav, slide } from "./nav.js";
import { palette } from "./palette.js";
import { covers } from "./covers.js";
import { peek } from "./peek.js";
import { hub } from "./hub.js";
import { index } from "./index.js";
import { stack } from "./stack.js";
import { places } from "./places.js";

let sculpture = null; // { setHeat, pick, state, say } once the hero is running

/* ------------------------------------------------ toast and copying */
const toastEl = $("[data-toast]");
let toastTimer;
function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("is-on"), 2400);
}
async function copy(text, button) {
  try { await navigator.clipboard.writeText(text); } catch {
    const t = Object.assign(document.createElement("textarea"), { value: text });
    t.style.cssText = "position:fixed;opacity:0"; document.body.append(t); t.select();
    const ok = document.execCommand("copy"); t.remove();
    if (!ok) return toast(text);
  }
  if (button) {
    const label = $("[data-copy-text]", button), was = label.textContent;
    label.textContent = "Copied";
    animate(button, { scale: [0.94, 1] }, spring.snappy);
    setTimeout(() => (label.textContent = was), 2400);
  }
  toast("Email address copied");
  const end = $("[data-stage=contact]");
  if (end && sculpture && end.getBoundingClientRect().top < innerHeight * 0.7) sculpture.say("@");
}
$$("[data-copy]").forEach((b) => b.addEventListener("click", () => copy(b.dataset.copy, b)));

/* ------------------------------------------------ name: fit edge to edge, whatever it says */
function fitName() {
  const name = $("[data-name]");
  if (!name) return;
  const size = parseFloat(getComputedStyle(name).fontSize), lines = $$(".name__line", name);
  const wide = lines.map((l) => { const r = document.createRange(); r.selectNodeContents(l); return r.getBoundingClientRect().width / size; });
  const hero = name.closest(".hero");
  if (matchMedia("(max-width: 860px)").matches) hero.style.setProperty("--name-em-tall", (Math.max(...wide) + 0.02).toFixed(3));
  else hero.style.setProperty("--name-em", (wide.reduce((a, b) => a + b, 0.2) - 0.02).toFixed(3));
}
(async () => { while (document.documentElement.classList.contains("type-pending")) await new Promise((r) => setTimeout(r, 40)); fitName(); })();
matchMedia("(max-width: 860px)").addEventListener("change", fitName);

// The title length estimate can overflow with wide glyphs or fallback fonts.
function fitProjectTitles() {
  const titles = $$(".case__title, .panel__title");
  for (const title of titles) title.style.removeProperty("font-size");
  for (const title of titles) {
    const style = getComputedStyle(title);
    const inset = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    if (title.scrollWidth > title.clientWidth) {
      const ratio = (title.clientWidth - inset) / (title.scrollWidth - inset);
      title.style.fontSize = `${Math.floor(parseFloat(style.fontSize) * ratio)}px`;
    }
  }
}
fitProjectTitles();
document.fonts.addEventListener("loadingdone", fitProjectTitles);
addEventListener("resize", fitProjectTitles);

/* ------------------------------------------------ reveals: only what is still below the fold,
   and only once this script is running, so nothing depends on it to be visible */
$$("[data-rise]").forEach((h) => { const s = document.createElement("span"); s.className = "rise"; s.append(...h.childNodes); h.append(s); });
const waiting = $$("[data-rise], [data-unmask]").filter((el) => el.getBoundingClientRect().top > innerHeight * 0.9);
waiting.forEach((el) => el.classList.add("is-waiting"));
const reveal = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting || e.boundingClientRect.top < 0) { e.target.classList.remove("is-waiting"); reveal.unobserve(e.target); }
}), { rootMargin: "0px 0px -8% 0px", threshold: [0, 0.12] });
waiting.forEach((el) => reveal.observe(el));

/* ------------------------------------------------ pressing and pulling */
$$("[data-press]").forEach((b) => {
  const down = () => animate(b, { scale: 0.95 }, spring.snappy), up = () => animate(b, { scale: 1, x: 0, y: 0 }, spring.soft);
  b.addEventListener("pointerdown", down);
  ["pointerup", "pointercancel", "pointerleave"].forEach((t) => b.addEventListener(t, up));
  if (finePointer) b.addEventListener("pointermove", (e) => {
    if (!motionOn()) return;
    const r = b.getBoundingClientRect();
    animate(b, { x: clamp((e.clientX - r.left - r.width / 2) * 0.16, -8, 8), y: clamp((e.clientY - r.top - r.height / 2) * 0.22, -6, 6) }, spring.soft);
  });
});

/* several pictures of one project: move across to look through them */
$$("[data-shots]").forEach((box) => {
  const shots = $$(".shots__img", box);
  if (shots.length < 2) return;
  let at = 0;
  const show = (i) => { if (i === at) return; shots[at].classList.remove("is-on"); shots[(at = i)].classList.add("is-on"); };
  shots[0].classList.add("is-on");
  box.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const r = box.getBoundingClientRect();
    show(clamp(Math.floor(((e.clientX - r.left) / r.width) * shots.length), 0, shots.length - 1));
  });
  box.addEventListener("pointerleave", () => show(0));
});

/* ------------------------------------------------ clock, effects switch, back to top */
$$("[data-clock]").forEach((t) => {
  const tick = () => { t.textContent = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: t.dataset.tz }); };
  tick(); setInterval(tick, 20000);
});
const showEffects = () => {
  $$("[data-effects]").forEach((b) => { b.setAttribute("aria-pressed", String(effectsFull())); $("[data-effects-word]", b).textContent = effectsFull() ? "full" : "reduced"; });
  $$("[data-calm]").forEach((p) => (p.hidden = hasChosen() || !systemAsksLess()));
};
const flip = (on) => { setEffects(on); toast(on ? "Effects are on" : "Effects are reduced"); };
$$("[data-effects]").forEach((b) => b.addEventListener("click", () => flip(!effectsFull())));
$$("[data-effects-on]").forEach((b) => b.addEventListener("click", () => flip(true)));
addEventListener("motionchange", showEffects);
showEffects();
$$("[data-top]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); scrollTo({ top: 0, behavior: motionOn() ? "smooth" : "auto" }); $("#main").focus({ preventScroll: true }); }));

/* ------------------------------------------------ the sculpture and what depends on it */
async function startSculpture() {
  const canvas = $("[data-sculpture]"), source = $("#embedding");
  if (!canvas || !source) return;
  const data = JSON.parse(source.textContent);
  if (!data.docs.length) return;
  index(data.docs, () => sculpture);
  const { Sculpture } = await import("./sculpture.js");
  if (!Sculpture.supported()) return;

  const tag = $("[data-sculpture-label]"), stage = $("[data-stage=hero]"), states = $("[data-states]");
  let form;
  try {
    form = new Sculpture(canvas, data.docs, {
      workerUrl: canvas.dataset.worker,
      onHover(i, self, moving) {
        if (moving && !motionOn() && self.at === i) return;
        self.at = i;
        self.stages.forEach((s) => s.classList.toggle("is-hit", i >= 0));
        if (i < 0) { tag.hidden = true; self.setHeat([]); return; }
        const p = self.project(i);
        if (!moving) {
          tag.textContent = data.docs[i].title; tag.hidden = false;
          const heat = []; heat[i] = 1;
          self.setHeat(heat, 0.55);
        }
        const x = clamp(p.x - tag.offsetWidth / 2, 12, innerWidth - tag.offsetWidth - 12);
        tag.style.transform = `translate(${x.toFixed(1)}px, ${(p.y - p.r * 0.9 - 44).toFixed(1)}px)`;
      },
    });
  } catch (e) { console.warn("Sculpture unavailable:", e.message); return; }
  form.onPick = (i) => { location.href = data.docs[i].url; };
  form.onLost = () => { document.documentElement.classList.remove("has-sculpture"); sculpture = null; };
  await form.ready;
  document.documentElement.classList.add("has-sculpture");

  /* state switch */
  const buttons = $$("[data-state]", states), note = $("[data-states-note]"), thumb = $("[data-thumb]", states);
  const mark = (name, first) => buttons.forEach((b) => {
    const on = b.dataset.state === name;
    b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1;
    if (on) { slide(thumb, b, first); note.textContent = b.dataset.note; }
  });
  const pick = (name) => { stage.dataset.form = name; form.go(name); mark(name); tag.hidden = true; };
  buttons.forEach((b, i) => {
    b.addEventListener("click", () => pick(b.dataset.state));
    b.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const n = buttons[(i + d + buttons.length) % buttons.length];
      n.focus(); pick(n.dataset.state);
    });
  });
  addEventListener("keydown", (e) => { // 1 to 4, when not typing
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName) || $("[data-palette]").open) return;
    const b = buttons[Number(e.key) - 1];
    if (b && stage.getBoundingClientRect().bottom > 0) pick(b.dataset.state);
  });
  states.hidden = false;
  mark("representation", true);
  addEventListener("resize", () => mark(stage.dataset.form, true));

  let under = false;
  const cover = (on) => {
    if (on === under || !motionOn()) return;
    under = on;
    if (form.stage === stage || !form.stage) form.go(on ? "raw" : stage.dataset.form, { duration: 1100 });
  };
  sculpture = { cover, setHeat: (h, f) => form.setHeat(h, f), face: (i) => form.face(i), pick, say: (c) => form.say(c), get state() { return form.state; } };
  // opening move: the write-ups curl up into the form
  const open = () => { form.opened = true; form.go(form.stage?.dataset.form || "representation", { duration: 2100 }); };
  if (motionOn()) setTimeout(open, 520); else open();
}

/* as the first project slides over the hero, the form comes apart into its lines */
stack((covered) => sculpture?.cover(covered > 0.22));
places();
nav();
palette({ copy, toast, sculpture: () => sculpture });
liquid();
covers();
peek();
hub();
(window.requestIdleCallback || setTimeout)(startSculpture, { timeout: 700 });

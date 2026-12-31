/* Skills and projects read against each other. Picking a skill or a field narrows the list
   and lights the same projects in the sculpture beside it; pointing at one project turns
   the sculpture to face it. */
import { $, $$, animate, finePointer, motionOn, spring } from "./env.js";

export function index(docs, getSculpture) {
  const box = $("[data-index]");
  if (!box) return;
  const list = $("[data-rows]", box), filters = $("[data-filters]", box), says = $("[data-index-says]", box);
  const rows = $$(".row", list), skills = $$("[data-skill]", box), at = new Map(docs.map((d, i) => [d.slug, i]));
  let field = "all", skill = null, trying = null;

  const picked = (b) => new Set(b ? b.dataset.skill.trim().split(/\s+/) : []);
  const plural = (n) => `${n} ${n === 1 ? "project" : "projects"}`;

  function light() {
    const b = trying || skill, set = picked(b), heat = [];
    if (b) set.forEach((s) => (heat[at.get(s)] = 1));
    else if (field !== "all") rows.forEach((r) => { if (r.dataset.category === field) heat[at.get(r.dataset.slug)] = 1; });
    getSculpture()?.setHeat(heat);
    getSculpture()?.face(null);
    if (b) say(b.firstChild.textContent.trim(), `in ${plural(set.size)}`);
    else if (field !== "all") say($("[aria-pressed=true]", filters).textContent, plural(heat.filter(Boolean).length));
    else say("", "");
  }
  function say(title, note) {
    says.replaceChildren();
    if (title) says.append(Object.assign(document.createElement("b"), { textContent: title }), note);
  }
  function show() {
    const set = picked(skill), before = new Map(rows.filter((r) => !r.hidden).map((r) => [r, r.offsetTop]));
    rows.forEach((r) => (r.hidden = (field !== "all" && r.dataset.category !== field) || (!!skill && !set.has(r.dataset.slug))));
    light();
    if (!motionOn()) return;
    const top = list.getBoundingClientRect().top;
    rows.filter((r) => !r.hidden).forEach((r, i) => {
      const was = before.get(r), now = r.offsetTop;
      if (was === undefined) animate(r, { opacity: [0, 1], y: [10, 0] }, { duration: 0.3, delay: Math.min(i, 8) * 0.02 });
      else if (was !== now && Math.min(top + now, top + was) < innerHeight + 300) animate(r, { y: [was - now, 0] }, spring.soft);
    });
  }

  filters.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    field = b.dataset.filter;
    if (skill) { skill.setAttribute("aria-pressed", "false"); skill = null; }
    $$("button", filters).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    show();
  });
  skills.forEach((b) => {
    b.addEventListener("click", () => {
      skill = skill === b ? null : b;
      skills.forEach((x) => x.setAttribute("aria-pressed", String(x === skill)));
      field = "all";
      $$("button", filters).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.filter === "all" && !skill)));
      show();
    });
    if (finePointer) {
      b.addEventListener("pointerenter", () => { trying = b; light(); });
      b.addEventListener("pointerleave", () => { trying = null; light(); });
    }
  });

  let on = null;
  const point = (r) => {
    if (r === on) return;
    on = r;
    if (!r) return light();
    const i = at.get(r.dataset.slug), heat = [];
    heat[i] = 1;
    getSculpture()?.setHeat(heat);
    getSculpture()?.face(i);
  };
  const row = (e) => e.target.closest?.(".row") || null;
  list.addEventListener("pointerover", (e) => { if (e.pointerType !== "touch") point(row(e)); });
  list.addEventListener("pointerleave", () => point(null));
  list.addEventListener("focusin", (e) => point(row(e)));
  list.addEventListener("focusout", (e) => { if (!list.contains(e.relatedTarget)) point(null); });
}

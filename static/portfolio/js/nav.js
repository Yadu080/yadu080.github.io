/* Top bar and phone dock: the section you are in is marked by a sliding thumb. */
import { $, $$, animate, spring } from "./env.js";

export function slide(thumb, to, first) {
  if (!thumb || !to) { if (thumb) animate(thumb, { opacity: 0 }, { duration: 0.2 }); return; }
  const hidden = first || thumb.style.opacity === "" || thumb.style.opacity === "0";
  if (hidden) animate(thumb, { x: to.offsetLeft, width: to.offsetWidth }, { duration: 0 });
  animate(thumb, { x: to.offsetLeft, width: to.offsetWidth }, spring.snappy);
  animate(thumb, { opacity: 1 }, { duration: 0.2 });
}

export function nav() {
  const bars = $$("[data-sections]").map((el) => ({
    el, thumb: $("[data-thumb]", el), links: $$("a", el).map((a) => ({ a, id: a.hash.slice(1) })),
  }));
  const ids = [...new Set(bars.flatMap((b) => b.links.map((l) => l.id)))];
  const sections = ids.map((id) => document.getElementById(id)).filter(Boolean);
  let current;
  const mark = () => {
    let now = null;
    for (const s of sections) if (s.getBoundingClientRect().top < innerHeight * 0.4) now = !now || s.offsetTop > now.offsetTop ? s : now;
    const id = now?.id || null;
    if (id === current) return;
    current = id;
    for (const b of bars) {
      const hit = b.links.find((l) => l.id === id);
      b.links.forEach((l) => (l === hit ? l.a.setAttribute("aria-current", "true") : l.a.removeAttribute("aria-current")));
      if (b.el.offsetWidth) slide(b.thumb, hit?.a);
    }
  };

  const top = $("[data-bar]"), dock = $("[data-dock]");
  let last = scrollY, travel = 0, ticking = false;
  const hero = $(".hero");
  const atTop = () => top.classList.toggle("is-top", !!hero && scrollY < innerHeight * 0.6);
  atTop();
  const onScroll = () => {
    ticking = false;
    atTop();
    const y = scrollY, d = y - last;
    last = y;
    travel = Math.sign(d) === Math.sign(travel) ? travel + d : d;
    if (y < 120 || travel < -30) { top.classList.remove("is-away"); dock.classList.remove("is-away"); }
    else if (travel > 90) { top.classList.add("is-away"); dock.classList.add("is-away"); }
    mark();
  };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener("resize", () => { current = undefined; mark(); });
  document.fonts?.ready.then(() => { current = undefined; mark(); });
}

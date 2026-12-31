/* Hero and lead projects as layers: each holds still while the next slides over it.
   Native scrolling throughout; this only measures and sets three custom properties.
     --h        a layer's height, so one taller than the screen scrolls through before it holds
     --covered  0 to 1, how far the next layer has come over it
     --late     1 to 0, how far a layer still has to travel before it is in place */
import { $, $$, clamp, motionOn } from "./env.js";

export function stack(onHero) {
  const box = $("[data-stack]");
  if (!box) return;
  const layers = $$("[data-layer]", box);
  let queued = false;
  const measure = () => {
    layers.forEach((l) => l.style.setProperty("--h", `${l.offsetHeight}px`));
    box.classList.add("is-ready");
    place();
  };
  function place() {
    queued = false;
    const vh = innerHeight, on = motionOn();
    layers.forEach((l, i) => {
      const next = layers[i + 1];
      const covered = next ? clamp(1 - next.getBoundingClientRect().top / vh, 0, 1) : 0;
      const late = i ? clamp(l.getBoundingClientRect().top / vh, 0, 1) : 0;
      l.toggleAttribute("data-covered", covered > 0.995);
      if (l.was !== covered) { l.was = covered; l.style.setProperty("--covered", on ? covered.toFixed(4) : 0); if (!i) onHero?.(covered); }
      if (l.due !== late) { l.due = late; l.style.setProperty("--late", on ? late.toFixed(4) : 0); }
    });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(place); } };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", measure);
  addEventListener("motionchange", () => { layers.forEach((l) => { l.was = l.due = undefined; }); place(); });
  const ro = new ResizeObserver(measure);
  layers.forEach((l) => ro.observe(l));
  measure();
}

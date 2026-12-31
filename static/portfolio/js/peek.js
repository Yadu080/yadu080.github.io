/* A project's screenshot follows the pointer over project lists. Mouse and trackpad only. */
import { $$, animate, clamp, finePointer, motionOn, spring } from "./env.js";

export function peek() {
  const links = $$("[data-preview-img], [data-preview-style]");
  if (!links.length || !finePointer) return;
  const card = document.createElement("div");
  card.className = "peek glass"; card.setAttribute("aria-hidden", "true");
  card.innerHTML = '<div class="peek__frame"></div><p class="peek__label"></p>';
  document.body.append(card);
  const [frame, label] = card.children;
  let on = false, x = 0, y = 0, lx = 0, lt = 0;
  const spot = () => {
    const w = card.offsetWidth, h = card.offsetHeight;
    return { x: clamp(x + 26, 12, innerWidth - w - 12), y: y - h - 22 > 12 ? y - h - 22 : Math.min(y + 26, innerHeight - h - 12) };
  };
  addEventListener("pointermove", (e) => {
    x = e.clientX; y = e.clientY;
    if (!on) return;
    const now = performance.now(), v = (x - lx) / Math.max(16, now - lt);
    lx = x; lt = now;
    animate(card, spot(), spring.follow);
    if (motionOn()) animate(card, { rotate: clamp(v * 5, -7, 7) }, spring.follow);
  }, { passive: true });
  const show = (a) => {
    let el;
    if (a.dataset.previewImg) el = Object.assign(new Image(), { alt: "", decoding: "async", src: a.dataset.previewImg });
    else { el = document.createElement("canvas"); el.className = "cover"; }
    frame.append(el);
    if (el.tagName === "CANVAS") window.drawCover?.(el, a.dataset.previewStyle, a.dataset.previewSeed);
    animate(el, { clipPath: ["inset(100% 0% 0% 0%)", "inset(0% 0% 0% 0%)"] }, { duration: 0.42, ease: [0.16, 1, 0.3, 1] })
      .then(() => { while (frame.firstChild && frame.firstChild !== el && frame.contains(el)) frame.firstChild.remove(); });
    label.textContent = a.dataset.previewLabel || "";
    if (!on) animate(card, { ...spot(), rotate: 0, scale: 0.86 }, { duration: 0 });
    on = true;
    animate(card, { opacity: 1, scale: 1 }, spring.snappy);
  };
  const hide = () => { on = false; animate(card, { opacity: 0, scale: 0.9 }, { duration: 0.18 }); };
  links.forEach((a) => { a.addEventListener("pointerenter", () => show(a)); a.addEventListener("pointerleave", hide); });
  addEventListener("scroll", () => { if (on) hide(); }, { passive: true });
}

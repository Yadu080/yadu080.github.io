/* Spring motion built on Motion (motion.dev, the plain-JavaScript library from the
   makers of Framer Motion):
   - a project preview card that follows the cursor over project lists, leans with the
     cursor's speed and wipes between screenshots;
   - a gentle 3D tilt on project covers.
   Mouse and trackpad only; nothing runs when the visitor prefers reduced motion. */
(() => {
  const M = window.Motion;
  if (!M) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const { animate } = M;

  const follow = { type: "spring", stiffness: 170, damping: 22, mass: 0.6 };
  const pop = { type: "spring", stiffness: 380, damping: 26 };
  const lean = { type: "spring", stiffness: 120, damping: 14 };
  const tiltSpring = { type: "spring", stiffness: 150, damping: 18 };

  /* ---------------- cursor preview ---------------- */
  const links = [...document.querySelectorAll("[data-hover-preview]")].flatMap((scope) =>
    scope.matches("[data-preview-img], [data-preview-style]")
      ? [scope]
      : [...scope.querySelectorAll("[data-preview-img], [data-preview-style]")]
  );
  if (links.length) {
    const card = document.createElement("div");
    card.className = "hover-card";
    card.setAttribute("aria-hidden", "true");
    card.innerHTML = '<div class="hover-card__frame"></div><p class="hover-card__label"></p>';
    document.body.appendChild(card);
    const frame = card.querySelector(".hover-card__frame");
    const label = card.querySelector(".hover-card__label");
    animate(card, { opacity: 0, scale: 0.6 }, { duration: 0 });

    let visible = false;
    let last = { x: 0, t: 0 };
    let pointer = { x: innerWidth / 2, y: innerHeight / 2 };

    const target = () => {
      // Float above the cursor (below it near the top of the screen) so the row being read stays visible.
      const w = card.offsetWidth, h = card.offsetHeight, gap = 26;
      const x = Math.min(Math.max(pointer.x - w * 0.35, 16), innerWidth - w - 16);
      const y = pointer.y - h - gap >= 16 ? pointer.y - h - gap : Math.min(pointer.y + gap, innerHeight - h - 16);
      return { x, y };
    };

    addEventListener("pointermove", (e) => {
      pointer = { x: e.clientX, y: e.clientY };
      if (!visible) return;
      const now = performance.now();
      const vx = (e.clientX - last.x) / Math.max(16, now - last.t);
      last = { x: e.clientX, t: now };
      animate(card, target(), follow);
      animate(card, { rotate: Math.max(-9, Math.min(9, vx * 6)) }, lean);
    }, { passive: true });

    const show = (link) => {
      let layer;
      if (link.dataset.previewImg) {
        layer = new Image();
        layer.alt = "";
        layer.decoding = "async";
        layer.src = link.dataset.previewImg;
        frame.appendChild(layer);
      } else {
        layer = document.createElement("canvas");
        layer.className = "cover";
        frame.appendChild(layer);
        window.drawCover?.(layer, link.dataset.previewStyle, link.dataset.previewSeed);
      }
      animate(layer, { clipPath: ["inset(100% 0% 0% 0%)", "inset(0% 0% 0% 0%)"], scale: [1.18, 1] },
        { duration: 0.55, ease: [0.22, 1, 0.36, 1] })
        .then(() => [...frame.children].filter((c) => c !== layer && c.compareDocumentPosition(layer) & 4).forEach((c) => c.remove()));
      label.textContent = link.dataset.previewLabel || "";
      if (!visible) animate(card, { ...target(), rotate: 0 }, { duration: 0 });
      visible = true;
      animate(card, { opacity: 1, scale: 1 }, pop);
    };
    const hide = () => {
      visible = false;
      animate(card, { opacity: 0, scale: 0.6, rotate: 0 }, pop);
    };

    links.forEach((link) => {
      link.addEventListener("pointerenter", () => show(link));
      link.addEventListener("pointerleave", hide);
    });
    addEventListener("blur", hide);
  }

  /* ---------------- 3D tilt ---------------- */
  document.querySelectorAll("[data-tilt]").forEach((el) => {
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      animate(el, { rotateY: px * 7, rotateX: -py * 6, transformPerspective: 1100 }, tiltSpring);
    });
    el.addEventListener("pointerleave", () => animate(el, { rotateY: 0, rotateX: 0 }, tiltSpring));
  });
})();

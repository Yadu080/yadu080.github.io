/* Command palette: Ctrl/Cmd+K anywhere. Native <dialog>, so focus and Escape are handled by the browser. */
import { $, $$, effectsFull, setEffects } from "./env.js";

export function palette({ copy, sculpture, toast }) {
  const box = $("[data-palette]"), input = $("[data-palette-input]"), list = $("[data-palette-list]"), none = $("[data-palette-none]");
  const items = $$("li", list);
  const home = !!$("[data-sculpture]");
  items.forEach((li, i) => {
    li.id = `cmd-${i}`;
    li.search = `${li.textContent} ${li.dataset.group} ${li.dataset.keys || ""}`.toLowerCase();
    li.name = li.textContent.trim().toLowerCase();
  });
  let shown = [], at = 0;
  const mac = /Mac|iP(hone|ad)/.test(navigator.platform);
  $$("[data-shortcut]").forEach((k) => (k.textContent = mac ? "⌘K" : "Ctrl K"));

  const rank = (li, words, q) => {
    if (!words.every((w) => li.search.includes(w))) return 0;
    if (li.name.startsWith(q)) return 4;
    if (li.name.includes(q)) return 3;
    return words.some((w) => li.name.includes(w)) ? 2 : 1;
  };
  function filter() {
    const q = input.value.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
    shown = items
      .filter((li) => (home || !("home" in li.dataset)) && !(li.dataset.action === "sculpture" && !sculpture()))
      .map((li, i) => ({ li, i, s: words.length ? rank(li, words, q) : 1 }))
      .filter((x) => x.s)
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .map((x) => x.li);
    items.forEach((li) => { li.hidden = true; li.removeAttribute("data-first"); });
    let group;
    shown.forEach((li) => {
      li.hidden = false;
      list.append(li);
      if (li.dataset.group !== group) { li.dataset.first = ""; group = li.dataset.group; }
    });
    none.hidden = shown.length > 0;
    select(0);
  }
  function select(i) {
    shown[at]?.setAttribute("aria-selected", "false");
    items.forEach((li) => li.setAttribute("aria-selected", "false"));
    at = shown.length ? (i + shown.length) % shown.length : 0;
    const li = shown[at];
    if (!li) return input.removeAttribute("aria-activedescendant");
    li.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", li.id);
    li.scrollIntoView({ block: "nearest" });
  }
  function run(li) {
    if (!li) return;
    box.close();
    const { action, href, value } = li.dataset;
    if (action === "copy-email") copy(value);
    else if (action === "effects") { setEffects(!effectsFull()); toast(effectsFull() ? "Effects are on" : "Effects are reduced"); }
    else if (action === "sculpture") { scrollTo({ top: 0 }); sculpture()?.pick(value); }
    else if ("external" in li.dataset) open(href, "_blank", "noopener");
    else if ("download" in li.dataset) Object.assign(document.createElement("a"), { href, download: "" }).click();
    else location.href = href;
  }
  const show = () => { if (box.open) return; input.value = ""; box.showModal(); filter(); input.focus(); };

  $$("[data-palette-open]").forEach((b) => b.addEventListener("click", show));
  $("[data-palette-close]").addEventListener("click", () => box.close());
  addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); box.open ? box.close() : show(); }
  });
  input.addEventListener("input", filter);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); select(at + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); select(at - 1); }
    else if (e.key === "Home") { e.preventDefault(); select(0); }
    else if (e.key === "End") { e.preventDefault(); select(shown.length - 1); }
    else if (e.key === "Enter") { e.preventDefault(); run(shown[at]); }
  });
  list.addEventListener("pointermove", (e) => { const li = e.target.closest("li"); if (li && li !== shown[at]) select(shown.indexOf(li)); });
  list.addEventListener("click", (e) => run(e.target.closest("li")));
  box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
}

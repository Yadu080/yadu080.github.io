/* GitHub section. The page already contains a saved copy; when the section comes near,
   one unauthenticated request refreshes the details of the repositories listed.
   Anything that goes wrong leaves the saved copy in place and says so. */
import { $, $$, finePointer, motionOn, onVisible } from "./env.js";

const KEY = "github-repos", FRESH = 10 * 60 * 1000;
const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function hub() {
  const el = $("[data-hub]");
  if (!el) return;
  const state = $("[data-hub-state]", el), rows = $$(".repo", el), more = $("[data-repos-more]", el), list = $("[data-repos]", el);
  const byName = new Map(rows.map((r) => [$(".repo__name", r).textContent, r]));
  let lang = "", open = false;

  function filter() {
    const hit = rows.filter((r) => !lang || r.dataset.lang === lang);
    rows.forEach((r) => (r.hidden = !hit.includes(r) || (!open && hit.indexOf(r) > 5)));
    more.hidden = hit.length <= 6;
    more.textContent = open ? "Show fewer" : `Show all ${hit.length}`;
  }
  $("[data-langs]", el).addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    lang = b.dataset.lang; open = false;
    $$("[data-langs] button", el).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    filter();
  });
  more.addEventListener("click", () => { open = !open; filter(); if (!open) list.scrollIntoView({ block: "start" }); });
  filter();

  /* one bar per week: read any of them by pointing or dragging */
  const bars = $("[data-year-bars]", el), cap = $("[data-year-cap]", el);
  if (bars) {
    const days = $$("i", bars), rest = "";
    if (motionOn() && bars.getBoundingClientRect().top > innerHeight) {
      bars.classList.add("is-waiting");
      onVisible(bars, () => { days.forEach((d, i) => d.style.setProperty("--d", `${i * 9}ms`)); bars.classList.remove("is-waiting"); }, "-12% 0px");
    }
    let on;
    const read = (e) => {
      const seen = days.filter((d) => d.offsetWidth), r = seen[0].getBoundingClientRect(), z = seen.at(-1).getBoundingClientRect();
      const i = Math.floor(((e.clientX - r.left) / (z.right - r.left)) * seen.length);
      const d = seen[Math.min(seen.length - 1, Math.max(0, i))];
      if (d === on) return;
      on?.classList.remove("is-on"); d.classList.add("is-on"); on = d;
      cap.textContent = `Week of ${day(d.dataset.d)}: ${d.dataset.n === "0" ? "nothing public" : `${d.dataset.n} contribution${d.dataset.n === "1" ? "" : "s"}`}.`;
    };
    bars.addEventListener("pointermove", read);
    bars.addEventListener("pointerdown", read);
    if (finePointer) bars.addEventListener("pointerleave", () => { on?.classList.remove("is-on"); on = null; cap.textContent = rest; });
  }

  function apply(repos) {
    let changed = 0;
    for (const r of repos) {
      const row = byName.get(r.name);
      if (!row) continue; // only repositories chosen for the site are shown
      const meta = [r.language, r.stargazers_count && `${r.stargazers_count} star${r.stargazers_count > 1 ? "s" : ""}`, r.forks_count && `${r.forks_count} fork${r.forks_count > 1 ? "s" : ""}`].filter(Boolean).join(" · ");
      $(".repo__meta", row).textContent = meta;
      const about = $(".repo__about", row);
      const description = r.description || "";
      about.textContent = about.dataset.verifiedDataset
        ? description.replace("MovieLens 25M", about.dataset.verifiedDataset)
        : description;
      const t = $("time", row);
      if (t && r.pushed_at && t.dateTime.slice(0, 19) !== r.pushed_at.slice(0, 19)) { t.dateTime = r.pushed_at; t.textContent = day(r.pushed_at); changed++; }
      row.pushed = r.pushed_at;
    }
    rows.sort((a, b) => (b.pushed || "").localeCompare(a.pushed || ""));
    list.append(...rows);
    filter();
    return changed;
  }
  const saved = `Showing the copy saved on ${day(el.dataset.fetched)}.`;
  async function refresh() {
    let cached;
    try { cached = JSON.parse(sessionStorage.getItem(KEY)); } catch { /* unavailable */ }
    if (cached && Date.now() - cached.at < FRESH) { apply(cached.repos); state.textContent = "Checked with GitHub a few minutes ago."; return; }
    state.textContent = "Checking with GitHub…";
    try {
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(el.dataset.user)}/repos?per_page=100&sort=pushed`, { headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(8000) });
      if (res.status === 403 || res.status === 429) {
        const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
        state.textContent = `GitHub limits how often a visitor can ask, and that limit is used up${reset ? ` until ${new Date(reset).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}. ${saved}`;
        return;
      }
      if (!res.ok) throw new Error(res.status);
      const repos = (await res.json()).map(({ name, language, description, stargazers_count, forks_count, pushed_at }) => ({ name, language, description, stargazers_count, forks_count, pushed_at }));
      if (!repos.length) { state.textContent = `GitHub returned no repositories just now. ${saved}`; return; }
      apply(repos);
      state.textContent = "Checked with GitHub just now.";
      try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), repos })); } catch { /* full or blocked */ }
    } catch {
      state.textContent = `Could not reach GitHub. ${saved} `;
      const again = Object.assign(document.createElement("button"), { type: "button", textContent: "Try again" });
      again.addEventListener("click", refresh);
      state.append(again);
    }
  }
  onVisible(el, refresh, "100px");
}

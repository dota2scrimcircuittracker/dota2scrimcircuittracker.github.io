import { beginVisit, onVisit } from "./lib/visit.js";
import { destination, compatibleQuery } from "./lib/app-routes.js";
import { wirePushOpen } from "./parts/app-push.js";
import { HERO_SHORT } from "./lib/topics.js";
import { heroSearchTerms, HEROES } from "./lib/heroes.js";
import { listTeams } from "./lib/teams.js";
import { info, wireInfo } from "./lib/glossary.js";
import { countVisit } from "./lib/visits.js";
import { searchIndex, mergePlayers } from "./lib/search.js";
import { loadSearch } from "./parts/searchindex.js";
import { DIVISIONS as DIVISION_LIST, slugOf, divisionCss, SEASON, NEXT_SEASON, playoffs } from "./lib/divisions.js";
import { MINIS, NEXT_MINI, miniShort, miniStatus, currentLeague, nextNight } from "./lib/minis.js";
import { PAST_SEASONS, PAST_BY_SEASON } from "./lib/seasons-past.js";
import { HERO_META } from "./lib/hero-meta.js";
import { resetPageTabs, heroHref, esc, DIVISIONS, SOURCES, TM_KEY, timeSel, gameWeeker, seriesWeek, shortDate, divLite, allMatches, addressOf, routedAt, setRoutedAt, navigate, goToSection, showTab, app, tabInUrl, here, bySlug, timeSrc, allLoad, gameLeague, setTitle, myTeam, setMyTeam, myTeamOptions, teamFromOption, pageHead } from "./core.js";
import { weekOfFn } from "./parts/lanes.js";
import { tabList, PLAYERS_PAGE_TABS, HEROES_PAGE_TABS, PREDICT_TABS, DRAFTER_MODES, GALLERY_TABS } from "./lib/pagetabs.js";
import { mountMe, startSteamSignIn } from "./parts/me.js";
import { watchPlusSlots } from "./lib/hero-levels.js";
import { startCardMotion } from "./lib/card-motion.js";
import { perfWanted, setPerfMode, followPerfMode, liftPerf, watchLag } from "./lib/perf-mode.js";
import { reloadIfStale } from "./lib/stale-build.js";
import { watchFit } from "./lib/fit-page.js";
import { initAppMode } from "./lib/app-mode.js";

// Upload (and editing an upload) and Predictions load on first visit.
// Stream card (parts/stream-card.js): hide the site from the first frame; the card opens once the profile loads.
if (new URLSearchParams(location.search).get("stream") === "card") document.documentElement.classList.add("stream-card");
if (new URLSearchParams(location.search).get("stream") === "vs") document.documentElement.classList.add("stream-vs"); // parts/stream-vs.js
const uploadPage = () => import("./pages/upload.js");
const predictPage = () => import("./pages/predict.js");
const drafterPage = () => import("./pages/drafter.js");
const searchPage = () => import("./pages/search.js");
const streamKitPage = () => import("./pages/stream-kit.js");
const galleryPage = () => import("./pages/gallery.js");
// Every page loads on first visit, so the first page downloads only its own code, not the whole site's.
// lazy(load, name) stands in for the page's render function and passes its arguments on.
const lazy = (load, name) => (...args) => load().then(onVisit((m) => m[name](...args)));
const gamesPage = () => import("./pages/games.js"), toolsPage = () => import("./pages/tools.js");
const renderMatch = lazy(gamesPage, "renderMatch"), renderMatches = lazy(gamesPage, "renderMatches");
const renderHero = lazy(() => import("./pages/hero.js"), "renderHero");
const renderHeroes = lazy(() => import("./pages/heroes.js"), "renderHeroes");
const renderPlayer = lazy(() => import("./pages/player.js"), "renderPlayer");
const renderPlayers = lazy(() => import("./pages/players.js"), "renderPlayers");
const renderStandings = lazy(() => import("./pages/standings.js"), "renderStandings");
const renderTeams = lazy(() => import("./pages/teams.js"), "renderTeams");
const renderWeek = lazy(() => import("./pages/week.js"), "renderWeek");
const renderTools = lazy(toolsPage, "renderTools"), startFeedbackMode = lazy(toolsPage, "startFeedbackMode");

// Packs button: drawn at once; the collection code behind it (parts/collection.js, with the card art and
// cosmetics) loads once the page is idle, or on the first click, and then fills the pack count.
const collectionCode = () => import("./parts/collection.js");
function mountGift() {
  if (!document.getElementById("collection-gift")) {
    const button = document.createElement("button");
    button.id = "collection-gift"; button.className = "collection-gift"; button.type = "button";
    button.title = "Packs and collection"; button.setAttribute("aria-label", "Open packs and collection");
    button.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 13h24v6H4zm2 6h20v11H6zm10-6v17M16 13C4 13 5 2 11 4c4 1 5 9 5 9zm0 0c12 0 11-11 5-9-4 1-5 9-5 9z"/></svg><span></span>`;
    // Always the Gallery's Packs page (in this league, else the last one), never the dialog.
    button.onclick = () => {
      const tab = document.querySelector('#nav a[data-nav="gallery"]');
      const a = document.createElement("a"); a.href = `${tab ? tab.getAttribute("href").replace(/\/$/, "") : "#/gallery"}/packs`;
      document.body.append(a); a.click(); a.remove();
    };
    document.getElementById("me")?.before(button);
  }
  // Idle alone fires while the first page still waits on the network, so wait for load and two seconds more.
  const idle = window.requestIdleCallback ?? ((f) => f());
  const fill = () => collectionCode().then((m) => m.mountGift()).catch((e) => console.warn("collection unavailable", e));
  const later = () => setTimeout(() => idle(fill, { timeout: 3000 }), 2000);
  document.readyState === "complete" ? later() : addEventListener("load", later, { once: true });
}

// ---------- League switcher + router ----------

const leagueBtn = document.getElementById("league-btn");
const leagueMenu = document.getElementById("league-menu");
// The menu cascades: a group per AD2L season (its divisions lowest first, then
// All divisions), then the minis as one group (each mini a division-level league, newest first).
// The current league's group comes first and opens by default (lib/minis.js currentLeague): the minis
// between seasons, while one is on. route() opens whichever group holds the league you're in.
// Each division's colours go in a <style> after style.css (lib/divisions.js).
const menuLink = (key, href, name) => {
  const a = document.createElement("a");
  a.href = href; a.dataset.league = key;
  a.innerHTML = `<b>${esc(name)}</b>`;
  return a;
};
const menuGroup = (title, open, links) => {
  const g = document.createElement("details");
  g.className = "lm-group"; g.open = open;
  g.append(Object.assign(document.createElement("summary"), { textContent: title }), ...links);
  return g;
};
const allLink = leagueMenu.querySelector('a[data-league="all"]');
allLink.innerHTML = `<b>All divisions</b><span>Every ${esc(SEASON.name)} division in one view</span>`;
const miniFirst = currentLeague(SEASON, NEXT_MINI) === "mini";
const menuGroups = [
  menuGroup(`AD2L ${SEASON.long}`, !miniFirst, [...DIVISION_LIST.map((d) => menuLink(d.key, `#/${slugOf(d)}/`, d.name)), allLink]),
  menuGroup("AD2L Minis", miniFirst, [...MINIS].reverse().map((m) => menuLink(m.key, `#/${m.key}/`, miniShort(m)))),
  ...PAST_BY_SEASON.map((p) => menuGroup(`AD2L ${p.long}`, false, p.divisions.map((s) => menuLink(s.key, `#/${s.key}/`, s.short)))),
];
if (miniFirst) menuGroups.unshift(...menuGroups.splice(1, 1));
leagueMenu.append(...menuGroups);
document.head.append(Object.assign(document.createElement("style"), { id: "division-colors", textContent: `${divisionCss()}\n${divisionCss(MINIS)}\n${divisionCss(PAST_SEASONS)}` }));
const setMenu = (open) => { leagueMenu.hidden = !open; leagueBtn.setAttribute("aria-expanded", String(open)); };
// No stopPropagation: the document listeners below close the cog and the More menu when this opens.
leagueBtn.onclick = () => setMenu(leagueMenu.hidden);
document.addEventListener("click", (e) => { if (!e.target.closest(".switcher")) setMenu(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });

// Settings cog: colour-blind mode swaps the green/red pair for blue/vermilion (html.cb in
// style.css; index.html applies the saved choice before the first paint).
const settingsBtn = document.getElementById("settings-btn");
const settingsPop = document.getElementById("settings-pop");
const settingsEl = settingsPop.parentElement;
// Opens leftward from the cog; on narrow screens it slides right just enough to stay on screen.
const placeSettings = () => {
  if (settingsPop.hidden) return;
  settingsPop.style.right = "";
  const { left } = settingsPop.getBoundingClientRect();
  if (left < 8) settingsPop.style.right = `${left - 8}px`;
};
const setSettings = (open) => {
  settingsPop.hidden = !open; settingsBtn.setAttribute("aria-expanded", String(open));
  if (open) placeSettings(); else setTM(false);
};
settingsBtn.onclick = () => setSettings(settingsPop.hidden);
document.addEventListener("click", (e) => { if (!e.target.closest(".settings")) setSettings(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") setSettings(false); });
// My team (core.js myTeam): the list loads the first time the menu opens.
const myTeamSel = document.getElementById("my-team");
const fillMyTeam = async () => { myTeamSel.innerHTML = await myTeamOptions(); };
settingsBtn.addEventListener("click", () => { if (!settingsPop.hidden && myTeamSel.options.length < 2) fillMyTeam().catch(() => {}); });
myTeamSel.onchange = async () => setMyTeam(await teamFromOption(myTeamSel.value));
addEventListener("myteam", (e) => { const t = e.detail; if (myTeamSel.options.length > 1) myTeamSel.value = t ? `${t.div}:${t.id}` : ""; });
addEventListener("storage", (e) => { if (e.key === "my-team") dispatchEvent(new CustomEvent("myteam", { detail: myTeam() })); });
const cbBox = document.getElementById("cb-mode");
cbBox.checked = document.documentElement.classList.contains("cb");
cbBox.onchange = () => {
  document.documentElement.classList.toggle("cb", cbBox.checked);
  try { localStorage.setItem("colorblind", cbBox.checked ? "1" : "0"); } catch { /* not remembered */ }
};
// Performance mode (lib/perf-mode.js): html.perf stops the animations; saved like the theme. The lag
// check turns it on by itself (and says so) until the visitor picks either way here.
const perfBox = document.getElementById("perf-mode");
perfBox.checked = perfWanted();
perfBox.onchange = () => setPerfMode(perfBox.checked);
addEventListener("perfmode", (e) => { perfBox.checked = e.detail.on; });
addEventListener("storage", (e) => { if (e.key === "perfMode") followPerfMode(["1", "auto"].includes(e.newValue)); });
watchLag();
// Move subtabs (core.js tabRail): page tabs in a column down the left. Redraws the page.
const railBox = document.getElementById("rail-mode");
try { railBox.checked = localStorage.getItem("moveSubtabs") === "1"; } catch { /* storage blocked */ }
railBox.onchange = () => {
  try { localStorage.setItem("moveSubtabs", railBox.checked ? "1" : "0"); } catch { /* not remembered */ }
  route();
};
// Theme: dark (no class), html.grey or html.light in style.css. The browser bar follows the page colour.
const THEME_BAR = { dark: "#0c0b0a", grey: "#2b2d31", light: "#d2c9b9" };
const themeNow = ["light", "grey"].find((t) => document.documentElement.classList.contains(t)) ?? "dark";
for (const r of document.querySelectorAll('input[name="theme"]')) {
  r.checked = r.value === themeNow;
  r.onchange = () => {
    document.documentElement.classList.remove("light", "grey");
    if (r.value !== "dark") document.documentElement.classList.add(r.value);
    document.querySelector('meta[name="theme-color"]').content = THEME_BAR[r.value];
    try { localStorage.setItem("theme", r.value); } catch { /* not remembered */ }
  };
}

// Sub-division switch (Heroic/Aegis): Division A, Division B or Combined, keeping the current
// tab. Pages tied to one team or game fall back to that tab's list, which may not include it.
function divisionBar(src, h) {
  const bar = document.getElementById("div-switch");
  const views = DIVISIONS[src.key]?.views;
  bar.hidden = !views;
  if (bar.hidden) return;
  const base = SOURCES[src.key].root;
  const rest = h.slice(src.root.length).replace(/^\/+/, "");
  const [first] = rest.split("/");
  const keep = { game: "week", games: "week", edit: "week", teams: "", player: "players", tiers: "players", draft: "heroes" };
  const path = (Object.hasOwn(keep, first) ? keep[first] : rest);
  const args = compatibleQuery(first, path.split("/")[0], location.search);
  bar.innerHTML = `<span class="div-label">View</span>${[...views.map((v) => [`${base}/${v}`, `Division ${v.toUpperCase()}`]), [base, "Combined"]]
    .map(([root, label]) => `<a href="${root}/${esc(path + args)}" class="${root === src.root ? "active" : ""}"${root === src.root ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
    <span class="div-note">${src.view ? `Only Division ${src.view.toUpperCase()} teams and the games between them` : "Both divisions together"}</span>`;
}
const saveTimeSel = () => {
  try { sessionStorage.setItem(TM_KEY, JSON.stringify(Object.fromEntries(Object.entries(timeSel).map(([k, v]) => [k, [...v]])))); } catch { /* private mode */ }
};
// Every week with a game or a played series, oldest first, numbered from the first.
async function leagueWeeks(src) {
  const [games, d] = await Promise.all([src.load(), src.ad2l ? src.data() : null]);
  const wk = gameWeeker(d), counts = new Map();
  for (const m of games) { const w = wk(m); if (w != null) counts.set(w, (counts.get(w) ?? 0) + 1); }
  for (const s of d?.series ?? []) {
    const w = seriesWeek(s);
    if (w != null && s.home_score + s.away_score > 0 && !counts.has(w)) counts.set(w, 0);
  }
  const weeks = [...counts.keys()].sort((a, b) => a - b);
  const num = (w) => Math.round((w - weeks[0]) / (7 * 864e5)) + 1;
  return { weeks, counts, num, total: games.length };
}
// "1–3, 5" from week numbers.
const weekRanges = (ns) => ns.sort((a, b) => a - b).reduce((out, n) => {
  const last = out[out.length - 1];
  if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]);
  return out;
}, []).map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");

const tmEl = document.getElementById("tm"), tmBtn = document.getElementById("tm-btn"), tmPop = document.getElementById("tm-pop");
// Lives in the settings menu (under the cog); the week panel opens in place below its button.
const setTM = (open) => { tmPop.hidden = !open; tmBtn.setAttribute("aria-expanded", String(open)); placeSettings(); };
tmBtn.onclick = (e) => { e.stopPropagation(); setTM(tmPop.hidden); };
document.addEventListener("click", (e) => { if (!e.target.closest(".tm")) setTM(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") setTM(false); });
let tmCtx = null, tmToken = 0;
// The header button (with the pick when one is on) and its week panel. Hidden on pages it
// doesn't apply to, and in leagues with fewer than two weeks.
async function timeBar(src, on) {
  const token = ++tmToken;
  const hide = () => { tmEl.hidden = true; setTM(false); tmCtx = null; settingsEl.classList.remove("tm-on"); };
  if (!on) return hide();
  let lw;
  try { lw = await leagueWeeks(src); } catch { lw = null; }
  if (token !== tmToken) return;
  if (!lw || lw.weeks.length < 2) return hide();
  const sel = timeSel[src.key];
  tmCtx = { key: src.key, weeks: lw.weeks, last: tmCtx?.key === src.key ? tmCtx.last : null };
  const picked = sel ? lw.weeks.filter((w) => sel.has(w)) : [];
  const games = picked.reduce((n, w) => n + lw.counts.get(w), 0);
  const range = weekRanges(picked.map(lw.num));
  const chip = (w) => {
    const c = lw.counts.get(w), on = sel?.has(w);
    return `<button type="button" class="tm-chip${on ? " on" : ""}" data-w="${w}" aria-pressed="${!!on}"
      title="Week of ${shortDate(new Date(w))} · ${c} game${c === 1 ? "" : "s"}"><span class="wn">W${lw.num(w)}</span><span class="wd">${shortDate(new Date(w))}</span></button>`;
  };
  tmBtn.innerHTML = sel ? `Wk ${range}` : "All weeks";
  tmBtn.title = sel ? `Time machine: showing week${picked.length === 1 ? "" : "s"} ${range}` : "Time machine: view chosen weeks only";
  tmEl.classList.toggle("active", !!sel);
  // The cog wears the accent while a pick narrows the page, since the button is tucked inside.
  settingsEl.classList.toggle("tm-on", !!sel);
  document.getElementById("settings-btn").title = sel ? `Settings · time machine on: week${picked.length === 1 ? "" : "s"} ${range}` : "Settings";
  tmPop.innerHTML = `<div class="tm-head"><span class="tm-label">Pick weeks${info("time_machine")}</span>
      <button type="button" class="tm-chip tm-all${sel ? "" : " on"}" data-w="all" aria-pressed="${!sel}">All weeks</button></div>
    <div class="tm-chips">${lw.weeks.map(chip).join("")}</div>
    <p class="tm-note">${sel
      ? `Showing week${picked.length === 1 ? "" : "s"} <b>${range}</b> · ${games} of ${lw.total} games`
      : "Pick weeks to see the league as it stood then."} Shift-click for a range.</p>`;
  tmEl.hidden = false;
}
tmPop.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-w]");
  if (!b || !tmCtx) return;
  const { key, weeks } = tmCtx;
  if (b.dataset.w === "all") { delete timeSel[key]; tmCtx.last = null; }
  else {
    const w = Number(b.dataset.w), cur = timeSel[key];
    let next;
    if (e.shiftKey && tmCtx.last != null) {
      // Range from the last week clicked, added to what's picked.
      const [lo, hi] = [Math.min(w, tmCtx.last), Math.max(w, tmCtx.last)];
      next = new Set([...(cur ?? []), ...weeks.filter((x) => x >= lo && x <= hi)]);
    } else if (!cur) next = new Set([w]); // from All: just this week
    else { next = new Set(cur); if (next.has(w)) next.delete(w); else next.add(w); }
    tmCtx.last = w;
    if (!next.size || weeks.every((x) => next.has(x))) delete timeSel[key]; else timeSel[key] = next;
  }
  saveTimeSel();
  route();
});

// Header search: every player and team in every league (parts/searchindex.js loads it on
// first focus). Enter opens the full results page; arrowing to a suggestion first opens that.
const searchEl = document.getElementById("search"), searchIn = document.getElementById("search-in"), searchPop = document.getElementById("search-pop");
let searchIdx = null, searchHits = [], searchAt = -1;
const setSearch = (open) => {
  searchPop.hidden = !open; searchIn.setAttribute("aria-expanded", String(open));
  // Open toward whichever side has room: the header wraps on narrow screens.
  if (open) { searchPop.classList.remove("flip"); if (searchPop.getBoundingClientRect().left < 8) searchPop.classList.add("flip"); }
};
const mark = (name, q) => {
  const i = name.toLowerCase().indexOf(q.trim().toLowerCase());
  return i < 0 || !q.trim() ? esc(name) : `${esc(name.slice(0, i))}<mark>${esc(name.slice(i, i + q.trim().length))}</mark>${esc(name.slice(i + q.trim().length))}`;
};
// The results page for a query, in the league being viewed (the hub uses All divisions').
const resultsHref = (q) => `${navSrc?.root ?? SOURCES.all.root}/search?${new URLSearchParams({ q: q.trim() })}`;
async function showSearch() {
  const q = searchIn.value;
  if (!q.trim()) { searchHits = []; setSearch(false); return; }
  if (!searchIdx) {
    searchPop.innerHTML = `<div class="search-note">Loading every league…</div>`; setSearch(true);
    try { searchIdx = await loadSearch(); } catch { searchPop.innerHTML = `<div class="search-note">Search couldn't load. Try again.</div>`; return; }
    if (searchIn.value !== q) return showSearch();
    if (!searchEl.contains(document.activeElement)) return;
  }
  const term = q.trim().toLowerCase();
  const short = Object.hasOwn(HERO_SHORT, term) ? HERO_SHORT[term] : "";
  const heroes = HEROES.filter((n) => n === short || heroSearchTerms(n).some((t) => t.toLowerCase().includes(term)))
    .sort((a, b) => Number(b === short) - Number(a === short) || Number(b.toLowerCase().startsWith(term)) - Number(a.toLowerCase().startsWith(term)))
    .slice(0, 3).map((name) => ({ kind: "hero", name, href: heroHref(navSrc ?? SOURCES.all, name) }));
  searchHits = [...heroes, ...mergePlayers(searchIndex(searchIdx, q, 24))].slice(0, 12);
  searchAt = -1;
  const lg = (r) => `<span class="sh-chips">${(r.leagues ?? [r]).map((l) => `<span class="lg-chip" data-lg="${l.league}" title="${esc(l.leagueLabel)}">${esc(l.tag ?? l.leagueLabel)}</span>`).join("")}</span>`;
  const all = `<a class="search-all" href="${resultsHref(q)}">See all results for “${esc(q.trim())}” →</a>`;
  searchPop.innerHTML = (searchHits.length ? searchHits.map((r, i) => {
    const sub = r.kind === "hero" ? "Stats and matchups" : r.kind === "team"
      ? (r.players.length ? esc(r.players.join(", ")) : "Team")
      : `${r.standin ? "Stand-in for " : ""}${r.team ? `<b>${esc(r.team)}</b>` : "No team"}${r.captain ? " · Captain" : ""}${r.alias ? ` · plays as ${mark(r.alias, q)}` : ""}`;
    return `<a class="search-hit" href="${r.href}" role="option" id="sh-${i}" aria-selected="false">
      <span class="sh-kind sh-${r.kind}">${r.kind === "team" ? "Team" : r.kind === "hero" ? "Hero" : "Player"}</span>
      <span class="sh-main"><span class="sh-name">${mark(r.name, q)}</span><span class="sh-sub">${sub}</span></span>${r.kind === "hero" ? "" : lg(r)}</a>`;
  }).join("") : `<div class="search-note">No results for “${esc(q.trim())}”.</div>`) + all;
  searchIn.setAttribute("aria-activedescendant", searchAt >= 0 ? `sh-${searchAt}` : "");
  setSearch(true);
}
const moveSearch = (d) => {
  if (!searchHits.length) return;
  searchAt = (searchAt + d + searchHits.length) % searchHits.length;
  searchPop.querySelectorAll(".search-hit").forEach((a, i) => { a.classList.toggle("on", i === searchAt); a.setAttribute("aria-selected", String(i === searchAt)); });
  searchPop.querySelector(".search-hit.on")?.scrollIntoView({ block: "nearest" });
  searchIn.setAttribute("aria-activedescendant", `sh-${searchAt}`);
};
searchIn.addEventListener("focus", () => { loadSearch().then((i) => (searchIdx = i)).catch(() => {}); if (searchIn.value.trim()) showSearch(); });
searchIn.addEventListener("input", showSearch);
searchIn.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); moveSearch(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); moveSearch(-1); }
  else if (e.key === "Enter") {
    e.preventDefault();
    if (searchAt >= 0) searchPop.querySelectorAll(".search-hit")[searchAt]?.click();
    else if (searchIn.value.trim()) { const href = resultsHref(searchIn.value); setSearch(false); searchIn.value = ""; searchIn.blur(); navigate(href); }
  }
  else if (e.key === "Escape") { setSearch(false); searchIn.blur(); }
});
// Picking a result: close and clear (the in-app link handler below does the navigating).
searchPop.addEventListener("click", (e) => { if (e.target.closest(".search-hit, .search-all")) { setSearch(false); searchIn.value = ""; searchIn.blur(); } });
document.addEventListener("click", (e) => { if (!e.target.closest(".search")) setSearch(false); });
// "/" focuses the search from anywhere that isn't a text field.
document.addEventListener("keydown", (e) => {
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
  e.preventDefault(); searchIn.focus();
});
// In-app links: move the address without a page load (core.js navigate), then route.
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
  if (a.origin === "https://steam-auth.ad2lstats.workers.dev" && a.pathname === "/login") {
    e.preventDefault();
    startSteamSignIn();
    return;
  }
  const href = a.getAttribute("href");
  if (!href.startsWith("#/")) return;
  e.preventDefault();
  navigate(href === "#/" && document.documentElement.classList.contains("app-mode") ? "#/leagues/all" : href);
});
// Same page, maybe another tab. A profile's ?leagues= (All leagues / this league only) redraws it.
const samePage = (a, b) => {
  const x = new URL(a), y = new URL(b);
  x.searchParams.delete("tab");
  y.searchParams.delete("tab");
  return x.href === y.href;
};
const onNav = () => {
  if (location.href === routedAt) return;
  // Back / Forward between tabs of the same page: switch the tab, don't rebuild the page.
  if (routedAt && showTab && samePage(location.href, routedAt) && app.querySelector(".pp-tabs")) {
    setRoutedAt(location.href);
    return showTab(tabInUrl());
  }
  countVisit();
  Promise.resolve(route()).then(onVisit(focusPage), () => {});
};
// After a page change, focus moves to the new page's heading, so a screen reader announces the
// page and the keyboard starts from it rather than from the link left behind. Not on the first
// load, not while the tour is moving the page, and not if the visitor has already moved on.
function focusPage() {
  if (document.body.classList.contains("touring") || document.body.classList.contains("tour-pick")) return;
  const a = document.activeElement;
  if (a && a !== document.body && app.contains(a)) return;
  const h = app.querySelector("h1");
  if (!h) return;
  h.tabIndex = -1;
  h.focus({ preventScroll: true });
}

// Nav dropdowns, one plain list each: Teams lists the teams, Content the weeks, and Players,
// Heroes, Predict, Drafter and Gallery their page's own tabs (from lib/pagetabs.js, the same lists the
// pages' tab bars use). Built the first time a tab opens. Mouse hover where the device has one;
// from the keyboard, Arrow Down on a tab opens it.
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
// Each returns { items: [{ name, sub, href, group }] }.
async function teamMenu(src) {
  if (!src.ad2l) return { items: listTeams(await allMatches()).map((t) => ({ name: t.name, href: `${src.root}/teams/${t.slug}` })).sort(byName) };
  const d = await src.data();
  const items = d.teams.map((t) => ({ name: t.name, href: `${src.root}/teams/${t.id}`, group: src.all ? t.division : null }))
    .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || byName(a, b));
  return { items };
}
// A page's own tabs (Players, Heroes, Predict, Drafter).
const pageMenu = (list, path) => async (src) => ({ items: tabList(list, src).map(([id, label]) => ({ name: label, href: `${src.root}/${path}?tab=${id}` })) });
// Meta: the Players and Heroes pages under one tab, each page's tabs grouped under its name.
const metaMenu = async (src) => ({ items: [
  ...(await pageMenu(PLAYERS_PAGE_TABS, "players")(src)).items.map((x) => ({ ...x, group: "Players" })),
  ...(await pageMenu(HEROES_PAGE_TABS, "heroes")(src)).items.map((x) => ({ ...x, group: "Heroes" })),
] });
// Tools: the Drafter, Upload, the schedules, the table builder and Feedback (pages/tools.js).
const toolsMenu = async (src) => ({ items: (await toolsPage()).toolList(src).map(({ name, href, action }) => ({ name, href: href ?? "#", action })) });
// The nav tab a page belongs to: Players and Heroes live under Meta; the Drafter, Upload and the
// table builder under Tools.
const NAV_OF = { players: "meta", heroes: "meta", drafter: "tools", upload: "tools", search: "tools", streamkit: "tools", schedule: "tools", freeagents: "tools", teambuilder: "tools" };
const navOf = (section) => NAV_OF[section] ?? section;
// The page's own name for the window title, where it isn't its nav tab's.
const SECTION_TITLE = { auction: "Draft", players: "Players", heroes: "Heroes", drafter: "Drafter", upload: "Upload", search: "Search", streamkit: "Stream kit", schedule: "Schedule", freeagents: "Free agents", teambuilder: "Team builder" };
// The Gallery keeps its sub-tab in the path and no league in the address.
const galleryMenu = async () => ({ items: GALLERY_TABS.map(([, label, seg]) => ({ name: label, href: `#/gallery${seg ? `/${seg}` : ""}` })) });
async function weekMenu(src) {
  const games = await src.load(), weekOf = weekOfFn(src.ad2l ? await src.data() : null);
  const weeks = [...new Set(games.map(weekOf))].sort((a, b) => b - a);
  const first = weeks.at(-1), base = `${src.root}/content`;
  const items = weeks.map((w, i) => {
    const n = games.filter((m) => weekOf(m) === w).length;
    return { name: `Week ${Math.round((w - first) / (7 * 864e5)) + 1}`, href: `${base}/${i}`, sub: `${shortDate(new Date(w))} · ${n} game${n === 1 ? "" : "s"}` };
  });
  return { items };
}
// Phones: the tabs after the first four (Tools, Gallery) fold under "More ▾". Predict's
// own tabs follow it there, indented, so the Leaderboard is named one tap from the nav.
const NAV_SHOWN = 4;
// Phones fold the tabs past NAV_SHOWN under More ▾. When every tab fits on the line (a wide
// phone, or a league with few tabs), nav-fits shows them all and hides More.
const fitNav = () => {
  const n = document.getElementById("nav");
  if (!n?.querySelector(".nav-more")) return;
  n.classList.add("nav-fits");
  if (n.scrollWidth > n.clientWidth + 1) n.classList.remove("nav-fits");
};
addEventListener("resize", () => requestAnimationFrame(fitNav));
document.fonts?.ready.then(fitNav); // the mono font is wider than its fallback
const moreMenu = async (src) => ({ items: (await Promise.all(src.nav.slice(NAV_SHOWN).map(async ([href, key, label]) => [
  { name: label, href },
  ...(key === "predict" && hasMenu(key, src) ? (await NAV_MENUS.predict(src)).items.map((x) => ({ ...x, child: true })) : []),
]))).flat() });
const NAV_MENUS = { standings: teamMenu, meta: metaMenu, tools: toolsMenu, week: weekMenu,
  predict: pageMenu(PREDICT_TABS, "predict"), drafter: pageMenu(DRAFTER_MODES, "drafter"), gallery: galleryMenu, more: moreMenu };
// Scrim Predict and the mini's have no tabs, so no dropdown.
const hasMenu = (key, src) => !!NAV_MENUS[key] && !(key === "predict" && (!src.ad2l || src.mini));
let navSrc = null;
const canHover = matchMedia("(hover: hover) and (pointer: fine)");
const navItemOf = (el) => el?.closest?.(".nav-item");
function closeNavMenus(except = null) {
  for (const it of document.querySelectorAll("#nav .nav-item.open")) {
    if (it === except) continue;
    it.classList.remove("open");
    it.querySelector(".nav-drop").hidden = true;
    it.querySelector(":scope > :is(a, button)").setAttribute("aria-expanded", "false");
  }
}
async function openNavMenu(it) {
  closeNavMenus(it);
  if (it.classList.contains("open")) return;
  const drop = it.querySelector(".nav-drop"), src = navSrc;
  it.classList.add("open");
  it.querySelector(":scope > :is(a, button)").setAttribute("aria-expanded", "true");
  drop.hidden = false;
  fitNavDrop(drop);
  if (drop.dataset.built) return;
  drop.dataset.built = "1";
  drop.innerHTML = `<div class="nd-note">Loading…</div>`;
  let menu;
  try { menu = await NAV_MENUS[it.dataset.menu](src); }
  catch (e) { console.warn("nav menu unavailable", e); drop.innerHTML = `<div class="nd-note">Couldn't load this list.</div>`; delete drop.dataset.built; return; }
  if (!drop.isConnected || src !== navSrc) return;
  if (!menu.items.length) { drop.innerHTML = `<div class="nd-note">Nothing here yet.</div>`; return; }
  let group = null;
  const list = menu.items.map((x, i) => {
    const g = x.group != null && x.group !== group ? `<div class="nd-group">${esc(x.group)}</div>` : "";
    group = x.group ?? group;
    return `${g}<a class="nd-item${x.child ? " nd-child" : ""}" href="${x.href}" data-i="${i}"${x.action ? ` data-action="${x.action}"` : ""}><span class="nd-name">${esc(x.name)}</span>${x.sub ? `<span class="nd-sub">${esc(x.sub)}</span>` : ""}</a>`;
  }).join("");
  drop.innerHTML = `<div class="nd-list">${list}</div>`;
  // Mark where you are (a team's page, or the tab a link opened), scrolled into view.
  const cur = menu.items.findIndex((x) => x.href === here() || x.href === here().split("?")[0]);
  if (cur >= 0) pickNavItem(drop, cur, true);
  fitNavDrop(drop);
}
function pickNavItem(drop, i, scroll = false) {
  drop.querySelectorAll(".nd-item").forEach((a) => a.classList.toggle("on", a.dataset.i === String(i)));
  if (scroll) drop.querySelector(`.nd-item[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" });
}
// Keep the dropdown on screen: shift it left when it would run off the right edge.
function fitNavDrop(drop) {
  drop.style.left = "";
  const r = drop.getBoundingClientRect(), over = r.right - (innerWidth - 8);
  if (over > 0) drop.style.left = `${-Math.min(over, r.left - 8)}px`;
}
{
  const nav = document.getElementById("nav");
  let timer = null;
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  nav.addEventListener("mouseover", (e) => {
    if (!canHover.matches) return;
    const it = navItemOf(e.target);
    if (it) later(() => openNavMenu(it), it.classList.contains("open") || nav.querySelector(".nav-item.open") ? 0 : 120);
    else later(() => closeNavMenus(), 200);
  });
  nav.addEventListener("mouseleave", () => { if (canHover.matches) later(() => closeNavMenus(), 200); });
  nav.addEventListener("focusout", (e) => { if (!navItemOf(e.relatedTarget)) closeNavMenus(); });
  nav.addEventListener("click", (e) => {
    const pick = e.target.closest(".nav-drop a");
    if (pick) {
      clearTimeout(timer); closeNavMenus();
      // Feedback (Tools) is a mode, not a page.
      if (pick.dataset.action === "feedback") { e.preventDefault(); startFeedbackMode(); }
      return;
    }
    // More ▾ (phones) opens on a tap, since there's no hover.
    const more = e.target.closest(".nav-more > button");
    if (more) { const it = more.parentElement; if (it.classList.contains("open")) closeNavMenus(); else openNavMenu(it); }
  });
  document.addEventListener("click", (e) => { if (!e.target.closest("#nav")) closeNavMenus(); });
  nav.addEventListener("keydown", async (e) => {
    const it = navItemOf(e.target);
    if (!it) return;
    const tabLink = it.querySelector(":scope > :is(a, button)"), drop = it.querySelector(".nav-drop");
    const items = () => [...drop.querySelectorAll(".nd-item")];
    if (e.key === "Escape") { closeNavMenus(); tabLink.focus(); return; }
    if (e.target === tabLink) {
      if (e.key !== "ArrowDown") return;
      e.preventDefault();
      await openNavMenu(it);
      (drop.querySelector(".nd-item.on") ?? items()[0])?.focus();
      return;
    }
    const list = items(), i = list.indexOf(e.target), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); list[Math.min(list.length - 1, Math.max(0, i + step))]?.focus(); }
  });
}

// The home page (#/, and #/ad2l): pick a league. Champion's
// pages moved from #/ad2l/... to #/champion/... (route() forwards old links). Same order as
// the menu: each AD2L season (divisions lowest first, then All divisions), then
// the minis as one group, each mini a league of its own. Between seasons the current league (lib/minis.js
// currentLeague) has a card of its own on top: the mini, then the next season. The AD2L seasons fold into one row; inside
// it each season folds to its divisions. Everything starts folded, and opening one closes the rest.
function renderHub() {
  const card = (key, name, sub) => `<a href="${SOURCES[key].root}/" data-league="${key}"><b>${esc(name)}</b><span>${esc(sub)}</span></a>`;
  // Every row is one full-width card, tinted in its own colours: each folding group (its tint and
  // underline run through its leagues' colours: --hg-tint, --hg-line), Wrapped, then
  // Gallery.
  const line = (colors) => `linear-gradient(90deg, ${colors.join(", ")})`;
  const tint = (colors) => `linear-gradient(100deg, ${colors.map((c) => `${c}2e`).join(", ")})`;
  // `name` makes groups at one level an accordion: opening one closes its siblings. `tag` is a
  // season's state chip (Now playing, Finished), coloured by `tagKind`.
  const chip = (tag, kind) => (tag ? `<em class="hg-tag hg-tag-${kind}">${esc(tag)}</em>` : "");
  const group = (title, note, name, colors, body, tag = "", tagKind = "") => `<details class="hub-group" name="${name}" style="--hg-line: ${line(colors)}; --hg-tint: ${tint(colors)}">
      <summary><span class="hg-text">${chip(tag, tagKind)}<b>${esc(title)}</b><span>${esc(note)}</span></span><span class="hg-chev" aria-hidden="true"></span></summary>
      <div class="hub-group-body">${body}</div></details>`;
  // The current mini (NEXT_MINI, drafted, in MINIS) is listed first with where it stands; the rest by when they were drafted.
  const minis = [...MINIS].reverse(), next = NEXT_MINI, nextState = miniStatus(next);
  const nextSub = { planning: "Coming up", upcoming: `Starts ${new Date(`${next.nights[0]}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`, live: "Being played", done: "Finished" }[nextState];
  const drafted = (m) => (m.key === next.key && nextState !== "done" ? nextSub : `Drafted ${new Date(`${m.drafted}T12:00:00Z`).toLocaleDateString(undefined, { month: "short" })}`);
  // AD2L seasons are one folded row; inside it each season, newest first: the next one (a plain
  // link, no league yet), this one, then past seasons, each folding to its divisions. The minis
  // are their own row beside it.
  const now = currentLeague(SEASON, next), night = nextNight(next);
  const nextSeason = (cls, sub) => `<a class="hub-all ${cls}" href="#/${NEXT_SEASON.key}/"><div class="hg-text">${chip("Next", "next")}<b>AD2L ${esc(NEXT_SEASON.long)}</b><span>${esc(sub)}</span></div></a>`;
  // The top card, between seasons.
  const lead = now === "mini"
    ? `<a class="hub-all hub-lead" href="#/${next.key}/" data-league="${next.key}" style="--lead: ${next.color}"><div class="hg-text">${nextState === "live" ? chip("Now playing", "live") : chip("Next", "next")}<b>${esc(next.name)}</b><span>${night ? `${nextState === "live" ? "Next games" : "Starts"} ${esc(new Date(`${night}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }))} · ` : ""}teams, schedule, bracket and Winter Fantasy</span></div></a>`
    : now === "next" ? nextSeason("hub-lead", "Coming up · the format and what comes first") : "";
  const ad2l = [
    now === "next" ? "" : nextSeason("hub-inner hub-next-season", `Coming up after the ${next.name} · the format and what comes first`),
    group(`AD2L ${SEASON.long}`, `${DIVISION_LIST.length} divisions · ${DIVISION_LIST[0].name} to ${DIVISION_LIST.at(-1).name}`, "hub-season", DIVISION_LIST.map((d) => d.color),
      `<nav class="hub-list hub-season">${DIVISION_LIST.map((d) => card(d.key, d.name, `AD2L ${SEASON.name}`)).join("")}</nav>
      <a class="hub-all hub-inner" href="#/all/" data-league="all"><b>All divisions</b><span>Every division's teams, games, players and heroes in one view</span></a>`, SEASON.finished ? "Finished" : "Now playing", SEASON.finished ? "done" : "live"),
    ...PAST_BY_SEASON.map((p) => group(`AD2L ${p.long}`, `${p.divisions.length} divisions · ${p.span}`, "hub-season", p.divisions.map((s) => s.color),
      `<nav class="hub-list hub-season">${p.divisions.map((s) => card(s.key, s.short, `AD2L ${p.season}`)).join("")}</nav>`, "Finished", "done")),
  ].join("");
  const minisGroup = group("AD2L Minis", `${miniShort(next)} ${nextSub[0].toLowerCase()}${nextSub.slice(1)} · ${minis.length - (nextState === "done" ? 0 : 1)} past draft tournaments`, "hub-top", minis.map((m) => m.color),
      `<nav class="hub-list hub-minis">${minis.map((m) => card(m.key, miniShort(m), drafted(m))).join("")}</nav>`);
  app.innerHTML = `${hubBackdrop()}<section class="hub">
    <div class="kicker">Dota 2 · AD2L ${esc({ season: SEASON.long, mini: next.name, next: NEXT_SEASON.long }[now])}</div>
    <div class="hub-rows">
    ${lead}
    ${group("AD2L Seasons", `${NEXT_SEASON.long} next · ${SEASON.long} ${SEASON.finished ? "finished" : "now"} · ${PAST_BY_SEASON.length > 1 ? `Seasons ${PAST_BY_SEASON.at(-1).season.slice(1)}–${PAST_BY_SEASON[0].season.slice(1)}` : PAST_BY_SEASON[0].long}`, "hub-top", DIVISION_LIST.map((d) => d.color), ad2l)}
    ${minisGroup}
    ${group("Tools", "Upload a game, scrims, schedules, Team builder, free agents and more", "hub-top", ["#e8b64c", "#3cc6c6"], `<nav class="hub-list hub-tools"></nav>`)}
    <a class="hub-all hub-wrapped" href="#/wrapped"><b>Wrapped</b><span>Every season's and mini's awards, and every player's own review</span></a>
    <a class="hub-all hub-gallery" href="#/gallery"><b>Gallery</b><span>The feed, custom cards, your packs and your collection</span></a>
    </div>
  </section>`;
  // The same tools as a league's Tools page (pages/tools.js), as All Divisions lists them; Wrapped has a row of its own.
  const tools = app.querySelector(".hub-tools");
  toolsPage().then(({ toolList }) => {
    tools.innerHTML = toolList(SOURCES.all).filter((t) => t.id !== "wrapped")
      .map((t) => `<a href="${t.href ?? "#"}"${t.action ? ` data-action="${t.action}"` : ""} title="${esc(t.sub)}"><b>${esc(t.name)}</b></a>`).join("");
    tools.querySelector('[data-action="feedback"]')?.addEventListener("click", (e) => { e.preventDefault(); startFeedbackMode(); });
  }).catch(() => { tools.innerHTML = `<a href="#/all/tools"><b>All tools</b></a>`; });
}
// Behind the home page: two slow colour glows and a faint, tilted wall of hero art drifting by (still in performance mode), faded
// out behind the cards (style.css .hub-bg). 18 heroes picked at random each visit, each shown twice
// to fill the wall; a hero with no art file just drops out.
function hubBackdrop() {
  const slugs = HERO_META.map(([, , s]) => s).sort(() => Math.random() - 0.5).slice(0, 18);
  const tiles = [...slugs, ...slugs].map((s) => `<img src="/img/hero-art/${s}.webp" alt="" decoding="async" onerror="this.remove()">`).join("");
  return `<div class="hub-bg" aria-hidden="true"><div class="hub-wall-mask"><div class="hub-wall">${tiles}</div></div></div>`;
}

// Scrim pages before they moved under #/scrims/ (#/week, #/teams/x, #/match/id…): forwarded.
const OLD_SCRIM = /^#\/(?=(?:week|teams|players|player|heroes|hero|predict|upload|match|matches|edit|search|tiers)(?:[/?]|$))/;
// A link with a broken %-escape (e.g. #/scrims/player/%) would make decodeURIComponent throw
// and stop the router; fall back to the raw text instead.
const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

export function route() {
  const current = beginVisit();
  resetPageTabs();
  if (history.state?.appLayer && !document.querySelector("dialog[open]")) {
    const { appLayer, ...state } = history.state;
    history.replaceState(state, "");
  }
  window.dispatchEvent(new Event("app-routing"));
  let result;
  try { result = renderRoute(current); }
  catch (error) { result = Promise.reject(error); }
  return Promise.resolve(result).catch((error) => {
    if (!current()) return;
    console.error("Unable to open page", error);
    app.innerHTML = `${pageHead("AD2L", "Page unavailable")}<div role="alert" class="panel empty">
      <p>${navigator.onLine ? "This page could not load." : "You're offline. Reconnect to see the latest results."}</p>
      <button class="week-btn" type="button">Try again</button> <a class="week-btn" href="#/gallery/feed">Home</a></div>`;
    app.querySelector("button").onclick = () => route();
  }).finally(() => { if (current()) window.dispatchEvent(new Event("app-rendered")); });
}

function renderRoute(current) {
  setMenu(false);
  setSearch(false);
  setSettings(false);
  liftPerf(false); // the Arcana Cup and Customize tabs lift performance mode again when they draw
  let h = here();
  if (/^#\/ad2l\/./.test(h)) h = h.replace(/^#\/ad2l/, SOURCES.ad2l.root); // old Champion links
  h = h.replace(OLD_SCRIM, "#/scrims/");
  // The Scrim League is archived (routeNoPage, below). Its schedule is a Tools page now, and its search
  // and gallery weren't only about scrims.
  h = h.replace(/^#\/scrims\/search(?=[/?]|$)/, "#/all/search").replace(/^#\/scrims\/schedule(?=[/?]|$)/, "#/all/schedule").replace(/^#\/scrims\/(?:cards|gallery)(?=[/?]|$)/, "#/gallery");
  // AD2L Wrapped has one address whatever league you came from: /wrapped/ the hub, /wrapped/review/
  // All AD2L's review. A league's (or All's) old hub address forwards there.
  h = h.replace(/^#\/[a-z0-9]+(?:\/[a-z])?\/wrapped\/?(?=\?|$)/, "#/wrapped").replace(/^#\/all\/wrapped\/review\/?(?=\?|$)/, "#/wrapped/review");
  // A query typed inside the route (#/scrims/search?q=…) moves to the address's own query, where
  // pages read it (?q=, ?tab=…).
  const [bare, inRoute = ""] = h.split("?");
  const resolved = destination(bare);
  h = resolved.hash;
  const query = new URLSearchParams(location.search);
  for (const [k, v] of new URLSearchParams(inRoute)) query.set(k, v);
  if (resolved.tab) query.set("tab", resolved.tab);
  const qs = query.toString() ? `?${query}` : "";
  // Show this page's /path/ form (replaceState: no reload, no new history entry). A query goes
  // before the "#", or it would read as part of the route.
  const want = addressOf(h);
  if (inRoute || location.pathname + location.hash !== want || resolved.tab) {
    const [path, hash] = want.split("#");
    history.replaceState(resolved.tab ? { ...history.state, tab: resolved.tab } : history.state, "", path + qs + (hash != null ? `#${hash}` : ""));
  }
  setRoutedAt(location.href);
  if (!resolved.valid || (resolved.area === "gallery" && !GALLERY_TABS.some(([, , seg]) => seg === resolved.segment))) return routeNoPage(false);
  if (h === "#/leagues/all") return routeHub();
  if (h === "#/leagues" || h === "#/me") {
    const title = h === "#/me" ? "Me" : "Leagues";
    const last = lastLeague() ?? SOURCES[NEXT_MINI.key] ?? SOURCES.all;
    navSrc = last;
    plainPage("hub", title);
    setTitle(title);
    return import("./parts/app-hubs.js").then(onVisit((m) => m.renderHubPage(h, last)));
  }
  if (h === "#/" || /^#\/ad2l\/?$/.test(h)) return routeHub();
  // #/wrapped: its own page (routeWrapped), checked before the line below would turn it into All's
  // /wrapped, which forwards back here: a loop that overflowed the stack.
  if (h === "#/wrapped") return routeWrapped();
  // #/wrapped/review: drawn as All's, without remembering All as the league you were in.
  const wrappedRoot = /^#\/wrapped(\/review)$/.exec(h);
  if (wrappedRoot) h = `${SOURCES.all.root}/wrapped${wrappedRoot[1]}`;
  if (h === "#/privacy") return routePrivacy();
  if (h === "#/stats") return routeStats();
  // #/winter-mini/ was the Winter Mini's first address. The next season has no league files yet (lib/divisions.js NEXT_SEASON).
  if (/^#\/winter-mini(\/|$)/.test(h)) { history.replaceState(null, "", `/${location.search}#/${NEXT_MINI.key}/`); return route(); }
  if (new RegExp(`^#/${NEXT_SEASON.key}/?$`).test(h)) return routeNextSeason();
  // #/gallery[/<sub-tab>]: the Gallery without a league in the address. It opens inside the league
  // you were last in (remembered below), else the current mini; with neither it gets the picker's plain header.
  const gal = /^#\/gallery(?:\/([^/]*))?$/.exec(h);
  if (gal) {
    const last = lastLeague() ?? (miniFirst ? SOURCES[NEXT_MINI.key] : null);
    if (!last) return routeGallery(gal[1]);
    h = `${last.root}/gallery${gal[1] ? `/${gal[1]}` : ""}`;
  }
  // #/<division>/..., or #/<division>/<view>/... for a sub-division.
  const [, slug, view] = /^#\/([a-z0-9]+)(?=\/|$)(?:\/([a-z])(?=\/|$))?/.exec(h) ?? [];
  const key = bySlug[slug];
  // No such league, or the archived scrims: the scrim branch at the end of this function is kept for
  // bringing them back, and nothing reaches it.
  if (!Object.hasOwn(SOURCES, key) || (view && !SOURCES[`${key}_${view}`])) return routeNoPage(slug === "scrims");
  const src = view && SOURCES[`${key}_${view}`] || SOURCES[key];
  const isAd2l = src.ad2l, r = src.root;
  document.body.dataset.league = src.key;
  if (!wrappedRoot && !gal && !["gallery", "search"].includes(resolved.area)) try { localStorage.setItem("lastLeague", src.view ? `${src.key}_${src.view}` : src.key); } catch { /* not remembered */ }
  const divLabel = DIVISIONS[src.key]?.views ? (src.view ? `Division ${src.view.toUpperCase()}` : "Combined") : "";
  const leagueTitle = src.all ? `AD2L ${SEASON.name} · All Divisions` : isAd2l ? `AD2L ${src.division}${divLabel ? ` · ${divLabel}` : ""}` : "Scrim League";
  // In the playoffs (lib/divisions.js SEASON.phase), until the season is finished, every AD2L league gets a stamp over its name.
  const stamp = playoffs && !SEASON.finished && isAd2l && !src.past ?`<span class="po-stamp" aria-label="Playoffs">Playoffs</span>` : "";
  // Phones hide the season and shorten "All Divisions" and "Heroic/Aegis" (.bw-season, .bw-long),
  // so the name fits beside the header's buttons.
  const shortName = (n) => n.replace(/^([^/]+)(\/.+)$/, '$1<span class="bw-long">$2</span>');
  document.getElementById("league-name").innerHTML = src.past ? `AD2L<b>${esc(src.division)}</b>` : (src.all ?`AD2L<b><span class="bw-season">${SEASON.name} </span>All<span class="bw-long"> Divisions</span></b>` : isAd2l ? `AD2L<b><span class="bw-season">${SEASON.name} </span>${shortName(esc(DIVISIONS[src.key].short))}</b>${divLabel ? `<em class="div-badge">${src.view ? `<span class="bw-long">Div </span>${src.view.toUpperCase()}` : DIVISIONS[src.key].views.join("+").toUpperCase()}</em>` : ""}` : "Scrim<b>League</b>") + stamp;
  leagueMenu.querySelectorAll("a").forEach((a) => a.classList.toggle("current", a.dataset.league === src.key));
  // Only the group holding this league is open (a mini's page opens Minis); on the scrims, the
  // current league's (the first group). The visitor can still unfold any other.
  const here_ = leagueMenu.querySelector("a.current")?.closest(".lm-group") ?? leagueMenu.querySelector(".lm-group");
  leagueMenu.querySelectorAll(".lm-group").forEach((g) => (g.open = g === here_));

  // Pages that read through the time machine; `tm` marks them so its bar shows.
  const t = timeSrc(src);
  let section, page, tm = false;
  if (isAd2l) {
    // Every AD2L division (#/champion, #/heroic, #/conqueror, #/warrior, #/challenger, #/voyager, #/explorer) shares these pages.
    const path = h.slice(r.length);
    const gameId = new RegExp(`^${r}/game/(\\d+|[0-9a-f]{32})$`).exec(h)?.[1];
    if (gameId && src.all) {
      // All has no game pages of its own: open the game in its division.
      section = "week";
      page = async () => {
        await allLoad().catch(() => null);
        if (!current()) return;
        const home = SOURCES[gameLeague.get(gameId)];
        if (!home) return renderMatch(gameId, src);
        history.replaceState(history.state, "", addressOf(`${home.root}/game/${gameId}`) + location.search);
        return route();
      };
    }
    else if (gameId) { section = "week"; page = () => renderMatch(gameId, src); }
    else if (path === "/games") { section = "week"; page = () => renderWeek(src, 0); } // old Games tab: Weekly lists every game
    else if (/^\/teams(?:\/[^/]+)?$/.test(path)) {
      // Standings doubles as the team list; a team's own page still lives under <root>/teams/<id>.
      const slug = safeDecode(h.slice(r.length).split("/")[2] ?? "");
      section = "standings"; tm = true; page = slug ? () => renderTeams(t, slug) : () => renderStandings(t);
    }
    // Content lives at /content; /week (its old address) still opens it.
    else if (/^\/(?:content|week)(?:\/-?\d+)?$/.test(path)) { section = "week"; page = () => renderWeek(src, Number(h.slice(r.length).split("/")[2] ?? 0) || 0); }
    else if (/^\/player\/[^/]+$/.test(path)) { section = "players"; tm = true; page = () => renderPlayer(t, safeDecode(h.slice(`${r}/player/`.length))); }
    else if (path === "/players") { section = "players"; tm = true; page = () => renderPlayers(t); }
    else if (/^\/hero\/[^/]+$/.test(path)) { section = "heroes"; tm = true; page = () => renderHero(t, h.slice(`${r}/hero/`.length)); }
    else if (path === "/heroes") { section = "heroes"; tm = true; page = () => renderHeroes(t); }
    // A past mini's Draft tab: its player auction (pages/auction.js). Elsewhere /draft is the old Draft tab, now part of Heroes.
    else if (src.mini && /^\/draft\/?$/.test(h.slice(r.length))) { section = "auction"; page = () => import("./pages/auction.js").then(onVisit((m) => m.renderAuction(src))); }
    // The current mini's Fantasy tab (lib/minis.js NEXT_MINI): Winter Fantasy, from your player cards.
    else if (src.key === NEXT_MINI.key && /^\/fantasy\/?$/.test(h.slice(r.length))) { section = "fantasy"; page = miniFantasy; }
    // The current mini has no Predict: old /predict links land on Teams.
    else if (src.key === NEXT_MINI.key && /^\/predict(\/|\?|$)/.test(h.slice(r.length))) { section = "standings"; tm = true; page = () => renderStandings(t); }
    // A past league has nothing to predict: back to Teams.
    else if (src.past && /^\/predict(\/|$)/.test(h.slice(r.length))) { section = "standings"; tm = true; page = () => renderStandings(t); }
    else if (src.all && /^\/(?:predict|drafter|edit(?:\/[^/]+)?)$/.test(path)) { section = "standings"; tm = true; page = () => renderStandings(t); }
    // AD2L Wrapped (pages/wrapped.js): #/wrapped (above, as All) every review as cards, /wrapped/review one
    // league's awards, /wrapped/<player> one player's, /wrapped/team/<team id> one team's.
    else if (/^\/wrapped(\/|$)/.test(h.slice(r.length))) {
      section = "wrapped";
      const seg = h.slice(r.length).split("/");
      // A league's bare /wrapped is the Wrapped page of its own (#/wrapped), which lists every season.
      if (!src.past && !seg[2]) { history.replaceState(null, "", `/${location.search}#/wrapped`); return route(); }
      const who = seg[2] === "team" ? { team: safeDecode(seg[3] ?? "") } : seg[2] === "review" ? { review: true } : safeDecode(seg[2] ?? "") || null;
      page = () => import("./pages/wrapped.js").then(onVisit((m) => m.renderWrapped(src, who)));
    }
    else if (path === "/predict") { section = "predict"; page = () => predictPage().then(onVisit((m) => m.renderPredict(src))); }
    else if (path === "/drafter") { section = "drafter"; page = () => drafterPage().then(onVisit((m) => m.renderDrafter(src))); }
    else if (/^\/stream-?kit(\/|$)/.test(h.slice(r.length))) { section = "streamkit"; page = () => streamKitPage().then(onVisit((m) => m.renderStreamKit(src))); }
    else if (new RegExp(`^${r}/edit/[0-9a-f]{32}$`).test(h)) { section = "week"; page = () => uploadPage().then(onVisit((m) => m.renderEdit(h.slice(`${r}/edit/`.length), src.key))); }
    else if (path === "/upload") { section = "upload"; page = () => uploadPage().then(onVisit((m) => m.openUpload(src))); }
    else if (path === "/search") { section = "search"; page = () => searchPage().then(onVisit((m) => m.renderSearch(src))); }
    // The same page in every league: it acts for whichever teams have you on their roster.
    else if (path === "/schedule") { section = "schedule"; page = () => import("./pages/schedule.js").then(onVisit((m) => m.renderSchedule(src))); }
    else if (path === "/free-agents") { section = "freeagents"; page = () => import("./pages/free-agents.js").then(onVisit((m) => m.renderFreeAgents(src))); }
    else if (/^\/team-builder(\/\d*)?$/.test(h.slice(r.length))) { section = "teambuilder"; page = () => import("./pages/team-builder.js").then(onVisit((m) => m.renderTeamBuilder(src, h.slice(r.length).split("/")[2]))); }
    else if (path === "/tools") { section = "tools"; page = () => renderTools(src); }
    else if (/^\/(cards|gallery)(\/|$)/.test(h.slice(r.length))) { section = "gallery"; page = () => galleryPage().then(onVisit((m) => m.renderGallery(src, h.slice(r.length).split("/")[2], !!gal))); }
    else if (/^(\/(standings|matches|crosstable|race)?)?\/?$/.test(h.slice(r.length))) { section = "standings"; tm = true; page = () => renderStandings(t); }
    else page = () => renderNotFound(src);
  } else {
    // The scrims: #/scrims/<page>, the same pages as a division's.
    const p = h.slice(r.length);
    const matchId = /^\/match\/([0-9a-f]{32})$/.exec(p)?.[1];
    if (matchId) { section = "week"; page = () => renderMatch(matchId, src); }
    else if (/^\/edit\/[0-9a-f]{32}$/.test(p)) { section = "week"; page = () => uploadPage().then(onVisit((m) => m.renderEdit(p.slice("/edit/".length), "scrim"))); }
    else if (p.startsWith("/upload")) {
      section = "upload";
      page = async () => {
        const { endEdit, upload, checkDraft, renderUpload, startPrivate } = await uploadPage();
        endEdit(); upload.league = "scrim";
        // Came from a scheduled scrim's "Private result" button: open the result form.
        if (upload.fixtureQuick) { upload.fixtureQuick = false; return startPrivate(); }
        if (upload.draft) upload.check = checkDraft(upload.draft);
        return renderUpload();
      };
    }
    else if (p.startsWith("/predict")) { section = "predict"; page = () => predictPage().then(onVisit((m) => m.renderScrimPredict())); }
    else if (/^\/teams\/[^/?]/.test(p)) { section = "standings"; tm = true; page = () => renderTeams(t, safeDecode(p.split("/")[2])); }
    else if (p.startsWith("/content") || p.startsWith("/week")) { section = "week"; page = () => renderWeek(src, Number(p.split("/")[2] ?? 0) || 0); }
    else if (p.startsWith("/tiers")) { section = "players"; tm = true; page = () => renderPlayers(t); }
    else if (/^\/stream-?kit(\/|$)/.test(p)) { section = "streamkit"; page = () => streamKitPage().then(onVisit((m) => m.renderStreamKit(src))); }
    else if (p.startsWith("/player/")) { section = "players"; tm = true; page = () => renderPlayer(t, safeDecode(p.slice("/player/".length))); }
    else if (p.startsWith("/players")) { section = "players"; tm = true; page = () => renderPlayers(t); }
    else if (p.startsWith("/hero/")) { section = "heroes"; tm = true; page = () => renderHero(t, p.slice("/hero/".length)); }
    else if (p.startsWith("/heroes")) { section = "heroes"; tm = true; page = () => renderHeroes(t); }
    else if (p.startsWith("/search")) { section = "search"; page = () => searchPage().then(onVisit((m) => m.renderSearch(src))); }
    else if (p.startsWith("/tools")) { section = "tools"; page = () => renderTools(src); }
    else if (/^\/(cards|gallery)(\/|$)/.test(p)) { section = "gallery"; page = () => galleryPage().then(onVisit((m) => m.renderGallery(src, p.split("/")[2], !!gal))); }
    // Teams: the table, the matches and the team grid. /teams and /matches were their own pages once.
    else if (/^(\/(standings|matches|teams)?)?\/?$/.test(p)) { section = "standings"; tm = true; page = () => renderMatches(t); }
    else page = () => renderNotFound(src);
  }
  // Tabs past the first four carry nav-extra: phones hide them and show them under More ▾.
  const extra = src.nav.length > NAV_SHOWN + 1;
  const navKey = navOf(section);
  document.getElementById("nav").innerHTML = src.nav.map(([href, key, label, cls], i) => {
    const x = extra && i >= NAV_SHOWN ? " nav-extra" : "";
    const a = `<a href="${href}" data-nav="${key}" class="${cls ?? ""}${key === navKey ? " active" : ""}${hasMenu(key, src) ? "" : x}"${key === navKey ? ' aria-current="page"' : ""}${hasMenu(key, src) ? ' aria-haspopup="true" aria-expanded="false"' : ""}>${label}</a>`;
    return hasMenu(key, src) ? `<div class="nav-item${x}" data-menu="${key}">${a}<div class="nav-drop" hidden></div></div>` : a;
  }).join("") + (extra ? `<div class="nav-item nav-more" data-menu="more"><button type="button" class="${src.nav.slice(NAV_SHOWN).some(([, key]) => key === navKey) ? "active" : ""}" aria-haspopup="true" aria-expanded="false">More<span class="caret" aria-hidden="true"></span></button><div class="nav-drop more-drop" hidden></div></div>` : "");
  fitNav();
  // Phones scroll the tabs sideways: bring the current one into view.
  const navEl = document.getElementById("nav"), cur = navEl.querySelector("a.active");
  if (cur && navEl.scrollWidth > navEl.clientWidth) {
    const n = navEl.getBoundingClientRect(), c = cur.getBoundingClientRect();
    navEl.scrollLeft += c.left - n.left - (n.width - c.width) / 2;
  }
  navSrc = src;
  // League menu: each league opens on the tab you're on (Players stays Players). A team,
  // game or player page opens that tab's list, since it needn't exist in the other league.
  // Teams lands on the other league's Teams. The scrims have no Drafter:
  // their Teams instead.
  // A section whose path differs from its name (the Stream kit lives at /stream-kit).
  // A mini's Draft tab (section "auction") lives at /draft and only minis have it: other leagues open on Teams.
  const tab = section === "standings" ? "" : ({ streamkit: "stream-kit", auction: "draft", freeagents: "free-agents", teambuilder: "team-builder" })[section] ?? section;
  leagueMenu.querySelectorAll("a").forEach((a) => {
    const l = a.dataset.league;
    if (!SOURCES[l]) return;
    const next = SOURCES[l];
    const unavailable = (tab === "drafter" && next.all) || (section === "auction" && !next.mini) ||
      (section === "fantasy" && next.key !== NEXT_MINI.key) || (section === "predict" && (next.past || next.all));
    const target = unavailable ? "" : section === "week" ? "content" : tab;
    const area = resolved.area === "standings" ? "" : resolved.area;
    a.href = `${next.root}/${target}${compatibleQuery(area, target, location.search)}`;
  });
  divisionBar(src, h);
  timeBar(src, tm);
  // The tab's own name first ("Players · AD2L S48 Warrior"); detail pages put theirs in front
  // when they draw (crumbs).
  const label = SECTION_TITLE[section] ?? src.nav.find(([, key]) => key === section)?.[2] ?? "";
  setTitle(...(label ? [label] : []), leagueTitle);
  return Promise.resolve(page()).then(onVisit(goToSection)).catch(onVisit(reloadIfStale)).finally(onVisit(() => footSync(src)));
}
// An address outside every league: an archived scrim page, or no page at all.
function routeNoPage(archived) {
  plainPage("hub", archived ? "Archived" : "Page not found");
  setTitle(archived ? "Scrim League archived" : "Page not found");
  app.innerHTML = `${pageHead("AD2L Stat Tracker", archived ? "Scrim League archived" : "Page not found")}
    <p class="nf-text">${archived ? "The scrim pages are no longer on the site." : `There's no page at <code>${esc(location.pathname + location.hash)}</code>. It may have moved, or the link was cut short.`}</p>
    <div class="nf-links"><a class="week-btn" href="#/all/search">Search</a><a class="week-btn" href="#/">All leagues</a></div>`;
}
// An address that isn't a page: say so, with the way back, rather than quietly showing another page.
function renderNotFound(src) {
  setTitle("Page not found");
  const links = src.nav.map(([href, , label]) => `<a class="week-btn" href="${href}">${esc(label)}</a>`).join("");
  app.innerHTML = `${pageHead(src.ad2l ? `AD2L · ${esc(src.all ? "All divisions" : src.division)}` : "Scrim League", "Page not found")}
    <p class="nf-text">There's no page at <code>${esc(location.pathname + location.hash)}</code>. It may have moved, or the link was cut short.</p>
    <div class="nf-links">${links}<a class="week-btn" href="#/">All leagues</a></div>`;
}
// Footer: when the page's division last synced (from its data file), on AD2L pages.
function footSync(src) {
  const el = document.getElementById("foot-sync");
  const at = src?.ad2l && src.cache?.()?.updated;
  el.textContent = at ? ` · ${src.all ? "All divisions" : src.past ? src.division : DIVISIONS[src.key].short} synced ${new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "";
}

// Privacy: a site-wide page, outside any league (pages/privacy.js).
function routePrivacy() {
  footSync(null);
  document.body.dataset.league = "hub";
  document.getElementById("league-name").innerHTML = "AD2L<b>Stat Tracker</b>";
  document.getElementById("nav").innerHTML = "";
  document.getElementById("div-switch").hidden = true;
  timeBar(null, false);
  return import("./pages/privacy.js").then(onVisit((m) => m.renderPrivacy())).catch(onVisit(reloadIfStale));
}

// Wrapped (#/wrapped): every season's and mini's reviews, outside any league (pages/wrapped.js).
function routeWrapped() {
  footSync(null);
  document.body.dataset.league = "hub";
  document.getElementById("league-name").innerHTML = "AD2L<b>Wrapped</b>";
  document.getElementById("nav").innerHTML = "";
  document.getElementById("div-switch").hidden = true;
  timeBar(null, false);
  return import("./pages/wrapped.js").then(onVisit((m) => m.renderWrapped(SOURCES.all))).catch(onVisit(reloadIfStale));
}

// Visit counts: Fav only, site-wide like Privacy (pages/stats.js).
function routeStats() {
  footSync(null);
  document.body.dataset.league = "hub";
  document.getElementById("league-name").innerHTML = "AD2L<b>Stat Tracker</b>";
  document.getElementById("nav").innerHTML = "";
  document.getElementById("div-switch").hidden = true;
  timeBar(null, false);
  return import("./pages/stats.js").then(onVisit((m) => m.renderStats())).catch(onVisit(reloadIfStale));
}

// The next season (#/s49/): a plain page, no league tabs, until it has league files of its own.
function plainPage(league, name) {
  footSync(null);
  document.body.dataset.league = league;
  document.getElementById("league-name").innerHTML = `AD2L<b>${esc(name)}</b>`;
  leagueMenu.querySelectorAll("a").forEach((a) => a.classList.toggle("current", a.dataset.league === league));
  document.getElementById("nav").innerHTML = "";
  document.getElementById("div-switch").hidden = true;
  timeBar(null, false);
}
// The mini's Fantasy tab: your Winter player card collection (parts/player-packs.js). Packs open on the Gallery's Packs tab.
async function miniFantasy() {
  setTitle(`Fantasy · ${NEXT_MINI.name}`);
  app.innerHTML = pageHead(esc(NEXT_MINI.name), "Fantasy", `Winter Fantasy: one lineup each mini night, from the player cards you own. Every player you pull plays with a default card until you build your own. Open player packs on the <a href="#/gallery/packs?pack=player&amp;from=fantasy">Packs tab</a>.`) + `<section class="collection-dialog collection-page mf-page"><div class="wp-section"></div></section>`; // collection.css scopes the tiles to .collection-dialog
  const host = app.querySelector(".wp-section");
  const [{ steamAccount }, { collectionAction }, { startSteamSignIn }, { localShopTest }, { mountMiniFantasy }] = await Promise.all([
    import("./lib/store.js"), import("./lib/cosmetics.js"), import("./parts/me.js"), import("./lib/local-shop-test.js"), import("./parts/mini-fantasy.js")]);
  // On loopback there's no Steam sign-in: the page is Fav's, from Fav's real cards, kept in this browser
  // (lib/local-shop-test.js ?testShop=me). Another ?testShop= flag picks a different test account.
  const test = localShopTest("me"), adapter = test?.adapter ?? null;
  const account = adapter?.account ?? await steamAccount().catch(() => null);
  if (!host.isConnected) return;
  const action = adapter?.action ?? collectionAction;
  const run = async (name, details) => { try { return await action(name, details); } catch (e) { host.querySelector(".wp-error")?.remove(); host.insertAdjacentHTML("afterbegin", `<p class="wp-status wp-error">${esc(e.message)}</p>`); return null; } };
  return mountMiniFantasy(host, { account, run, signIn: startSteamSignIn, inventory: adapter?.playerInventory, builds: adapter?.playerBuilds, localName: adapter ? (test.name ?? "Shop Tester") : null });
}
function routeNextSeason() {
  const s = NEXT_SEASON, after = s.after === NEXT_MINI.key ? NEXT_MINI : null;
  plainPage("hub", s.long);
  setTitle(s.long);
  app.innerHTML = `${pageHead("AD2L · Coming up", esc(s.long), "Dates and divisions aren't posted yet. They show here once AD2L posts them.")}
    <dl class="mini-facts">${s.format.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    <p class="mini-note">The format as ${esc(SEASON.long)} ran it. AD2L may change it for ${esc(s.long)}.</p>
    <div class="hub-rows next-season-links">
    ${after ? `<a class="hub-all" href="#/${after.key}/" data-league="${after.key}"><b>${esc(after.name)}</b><span>Comes first: drafted ${esc(new Date(`${after.draft.slice(0, 10)}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}, played from ${esc(new Date(`${after.nights[0]}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}</span></a>` : ""}
    <a class="hub-all" href="#/"><b>Every league</b><span>Back to the league picker</span></a>
    </div>`;
}

// The league you were last in (set in route()), or null when none is remembered yet (or it was the
// archived scrims).
function lastLeague() {
  try { const k = localStorage.getItem("lastLeague"); return k === "scrim" ? null : SOURCES[k] ?? null; } catch { return null; }
}

// Gallery before any league is picked: site-wide header, no tabs.
function routeGallery(segment) {
  footSync(null);
  document.body.dataset.league = "hub";
  document.title = "Gallery · AD2L Stat Tracker";
  document.getElementById("league-name").innerHTML = "AD2L<b>Stat Tracker</b>";
  document.getElementById("nav").innerHTML = "";
  document.getElementById("div-switch").hidden = true;
  timeBar(null, false);
  return import("./pages/gallery.js").then(onVisit((m) => m.renderGallery({ kicker: "AD2L Stat Tracker" }, segment, true))).catch(onVisit(reloadIfStale));
}

// The picker page: no tabs, no time machine, and the menu opens each league's first page.
function routeHub() {
  navSrc = null;
  footSync(null);
  document.body.dataset.league = "hub";
  document.title = "AD2L Stat Tracker";
  document.getElementById("league-name").innerHTML = "AD2L<b>Stat Tracker</b>";
  leagueMenu.querySelectorAll("a").forEach((a) => {
    a.classList.remove("current");
    if (SOURCES[a.dataset.league]) a.href = `${SOURCES[a.dataset.league].root}/`;
  });
  document.getElementById("nav").innerHTML = "";
  document.getElementById("div-switch").hidden = true;
  timeBar(null, false);
  return renderHub();
}

document.getElementById("hero-list").innerHTML = HEROES.map((h) => `<option value="${esc(h)}">`).join("");
// Team names inside a card that's itself a link: open the team, not the card.
const openNested = (e) => {
  const t = e.target.closest?.("[data-href]");
  if (!t || (e.type === "keydown" && e.key !== "Enter")) return;
  e.preventDefault(); e.stopPropagation();
  navigate(t.dataset.href);
};
app.addEventListener("click", openNested);
app.addEventListener("keydown", openNested);
// "Skip to content" (first in the page, shown on focus): to the page's heading. Handled here,
// since a plain #app link would be read as a route.
document.getElementById("skip-link").addEventListener("click", (e) => {
  e.preventDefault();
  const h = app.querySelector("h1") ?? app;
  h.tabIndex = -1;
  h.focus();
});
window.addEventListener("hashchange", onNav);
window.addEventListener("popstate", onNav);
wireInfo();
// Steam sign-in (fantasy) comes back as #fantasy-token=…: take it out of the address before the
// router reads the hash as a page, then sign in with it (lib/store.js steamSignIn).
const steamToken = /^#fantasy-token=([\w-]+\.[\w-]+\.[\w-]+)$/.exec(location.hash)?.[1];
if (steamToken) {
  let back = ""; try { back = sessionStorage.getItem("steam-back") ?? ""; sessionStorage.removeItem("steam-back"); } catch { /* storage blocked */ }
  history.replaceState(history.state, "", location.pathname + location.search + (back.startsWith("#/") ? back : ""));
  import("./lib/store.js").then((s) => s.steamSignIn(steamToken)).then(() => { mountMe(); mountGift(); route(); }).catch((e) => console.warn("Steam sign-in failed", e));
}
// Opened from the home screen: Back, pull to reload, notch spacing. In iPhone Safari: how to
// add it to the home screen (lib/app-mode.js).
wirePushOpen();
initAppMode({ here, go: navigate }).catch((e) => console.warn("app mode unavailable", e));
route();
mountMe();
mountGift();
countVisit();
// Entry animations (style.css html.calm) play on the first page of a visit; after that, pages
// appear at once. A visit is this tab: a reload keeps it calm.
{
  const calm = () => { document.documentElement.classList.add("calm"); try { sessionStorage.setItem("calm", "1"); } catch { /* storage blocked */ } };
  let seen = false;
  try { seen = sessionStorage.getItem("calm") === "1"; } catch { /* storage blocked */ }
  if (seen) calm(); else setTimeout(calm, 1500);
}
// Dota Plus hero levels fill the badges pages left empty (lib/hero-levels.js); nothing waits on them.
watchPlusSlots();
// Card effects pause while scrolling and off screen (lib/card-motion.js).
startCardMotion();
watchFit(app, document.querySelector(".foot"));
// Feedback mode (lib/feedback.js) and the guided tour (lib/tour.js) load after the first page
// starts drawing, so they don't hold it up.
// Feedback: the Feedback button in the top bar.
import("./lib/feedback.js").then((m) => m.initFeedback()).catch((e) => console.warn("feedback unavailable", e));
import("./lib/bonus-offers.js").then((m) => { m.syncPackOfferBadges(); document.querySelector('[data-pack-offer="discord"]')?.addEventListener("click", () => m.markPackOffer("discord"), { once: true }); }).catch(() => {});
// Tour: invites first-time visitors; "New here?" (or Resume) in the footer starts it.
// rerender re-routes the current page (after the tour puts back the choices it changed).
import("./lib/tour.js").then((m) => m.initTour({
  here,
  go: (h, { rerender } = {}) => {
    if (rerender) return route();
    history.pushState(null, "", addressOf(h));
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  },
})).catch((e) => console.warn("tour unavailable", e));
// Arcana Cup: a notice on every visit to enter a card design, while entries are open and you haven't.
import("./lib/cup-notice.js").then((m) => m.initCupNotice({
  here,
  entered: () => import("./lib/cosmetics.js").then((c) => c.enteredCup()),
  go: (h) => { history.pushState(null, "", addressOf(h)); window.dispatchEvent(new HashChangeEvent("hashchange")); },
})).catch((e) => console.warn("cup notice unavailable", e));
// Free agents: a card asking them to set or update their status on their profile.
import("./parts/free-agent-status.js").then((m) => m.initFreeAgentCard()).catch((e) => console.warn("free agent card unavailable", e));
// Winter player packs: a one-time "coming soon" / "packs are here" notice (waits for the Cup notice).
import("./lib/winter-notice.js").then((m) => m.initWinterNotice({
  go: (h) => { history.pushState(null, "", addressOf(h)); window.dispatchEvent(new HashChangeEvent("hashchange")); },
})).catch((e) => console.warn("winter notice unavailable", e));

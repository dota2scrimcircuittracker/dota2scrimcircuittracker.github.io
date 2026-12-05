// The Wrapped card builder: the table builder's second mode (pages/search.js &card=…). One Wrapped
// slide about one player, team or hero: the stats you pick (the table's columns, ranked against the
// same rows the table shows), any wallpaper (the hero's art, loading screens and card art), any
// finish, border and signature from the shop, and how it animates. Auto-generate picks it all;
// every part stays editable. "Describe it" reads plain English (lib/card-builder.js parseLook,
// then the site search for the name and stats). The state lives in the address, so a card is a link.
import { esc, SOURCES } from "../core.js";
import { fold } from "../lib/search.js";
import { HERO_META } from "../lib/hero-meta.js";
import { cardArtOptions } from "../lib/card-art.js";
import { ALL_SCREENS } from "../lib/legendary-screens.js";
import { CATALOG, PERSONAL_CATALOG } from "../lib/cosmetics-catalog.js";
import { playerKey } from "../lib/stats.js";
import { KINDS, column, tableRows, cellText, MIN_DEFAULT } from "../lib/tables.js";
import { siteSearch, words } from "../lib/sitesearch.js";
import { loadSearch } from "./searchindex.js";
import { loadScope, leagueLabel, tableLeaguesFrom } from "./tables.js";
import { MAX_STATS, TONES, ENTRANCES, MOTIONS, MODELS, SHAPES, cardState, rankOf, autoStats, leaderOf, autoLook, matchLook, parseLook, subjectOf, rowNamed, statsNamed,
  UNITS, unitColumn, unitLabel, unitField, unitAt, unitsFor, bestUnit, unitFacts } from "../lib/card-builder.js";

const HERO_NAMES = HERO_META.map(([, n]) => n).sort((a, b) => a.localeCompare(b));
const personal = new Set(PERSONAL_CATALOG.map((p) => p.key));
const RARITY = ["common", "rare", "epic", "legendary", "arcana"];
const itemsOf = (type) => CATALOG.filter((i) => i.type === type && !personal.has(i.key))
  .sort((a, b) => RARITY.indexOf(a.rarity) - RARITY.indexOf(b.rarity) || a.name.localeCompare(b.name));
const FINISHES = itemsOf("finish"), BORDERS = itemsOf("border"), SIGS = itemsOf("autograph");
// Auto-generate's pool: plain borders with two colours (the scene ones crowd a slide's words).
const AUTO_BORDERS = BORDERS.filter((i) => i.a && i.b && !i.expansion).map((i) => i.id);
// League names a description may give ("in Champion"), from the builder's own list: each league's key
// and the words of its name (Champion is "ad2l"; "Heroic/Aegis" gives heroic and aegis).
const leagueWords = (home) => Object.fromEntries([["scrims", "scrim"], ...tableLeaguesFrom(home)
  .filter((k) => !k.includes("_") && k !== "all" && SOURCES[k])
  .flatMap((k) => [...new Set([k, ...words(leagueLabel(k))])].filter((w) => w.length >= 4 && w !== "ad2l").map((w) => [w, k]))]);
const catalogFor = (home) => ({ finishes: FINISHES, borders: BORDERS, sigs: SIGS, heroes: HERO_NAMES, leagues: leagueWords(home) });

const EXAMPLES = ["Cev's KDA and GPM with an inferno finish", "best warder in Champion, gold, pop", "Fav's best game by GPM and damage", "best GPM game in Champion", "Juggernaut win rate on a Juggernaut wallpaper", "surprise me"];
// A unit's stat to rank by when none is picked yet.
const UNIT_STAT = { player: "kda", team: "kill_diff" };
const when = (t) => (t ? new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");
// One line about a subject's game or series: "Nov 12, 2026 · vs Ducks · Won · 34 min" / "… · Won 2–1".
const factLine = (f, unit) => (f ? [when(f.time), f.opp && `vs ${f.opp}`, unit === "game" ? `${f.wins ? "Won" : "Lost"} · ${f.games[0].min} min` : `${f.wins > f.losses ? "Won" : f.wins < f.losses ? "Lost" : "Drew"} ${f.wins}–${f.losses}`].filter(Boolean).join(" · ") : "");

// A hero's wallpapers: its site art, portrait, card art and every loading screen of it.
const wallsOf = (hero) => {
  if (!hero) return [];
  const screens = ALL_SCREENS.filter((s) => s.hero === hero).map((s) => s.id);
  return cardArtOptions(hero, screens).filter((o) => o.id !== "crop" && o.id !== "render");
};
// The hero a subject played most (a player's own, a team's players'), else null.
function topHero(scope, kind, row) {
  if (kind === "hero") return row.name;
  const keys = kind === "player" ? new Set([row.id]) : new Set(tableRows("player", scope).filter((r) => r.team === row.name).map((r) => r.id));
  const n = new Map();
  for (const m of scope.matches) for (const p of m.players ?? []) if (p.hero && keys.has(playerKey(p))) n.set(p.hero, (n.get(p.hero) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const options = (list, on, none = null) => `${none ? `<option value="none"${on === "none" ? " selected" : ""}>${esc(none)}</option>` : ""}${list.map(([id, label]) => `<option value="${esc(id)}"${String(id) === String(on) ? " selected" : ""}>${esc(label)}</option>`).join("")}`;
const itemOptions = (items, on, none) => `<option value="none"${on === "none" ? " selected" : ""}>${esc(none)}</option>${RARITY.map((r) => {
  const of = items.filter((i) => (i.rarity ?? "common") === r);
  return of.length ? `<optgroup label="${r[0].toUpperCase()}${r.slice(1)}">${of.map((i) => `<option value="${esc(i.id)}"${i.id === on ? " selected" : ""}>${esc(i.name)}</option>`).join("")}</optgroup>` : "";
}).join("")}`;

export function cardBuilderHtml(st, league, home = league) {
  return `<div class="cb-builder">
    <form class="cb-ask" autocomplete="off"><label class="cb-label" for="cb-q">Describe it</label>
      <div class="cb-askrow"><input id="cb-q" type="search" placeholder="Cev's KDA and GPM, inferno finish, gold border, pop in"><button type="submit" class="seg on">Make it</button></div>
      <p class="cb-eg">Try ${EXAMPLES.map((x) => `<button type="button" class="link-btn cb-ex">${esc(x)}</button>`).join(" · ")}</p>
      <p class="cb-read" role="status"></p></form>
    <div class="cb-cols">
      <div class="cb-controls">
        <fieldset class="cb-sec"><legend>Who</legend>
          <div class="segs cb-kinds" role="group" aria-label="Card about">${Object.entries(KINDS).map(([k, K]) => `<button type="button" class="seg${k === st.kind ? " on" : ""}" data-cb-kind="${k}" aria-pressed="${k === st.kind}">${esc(K.one[0].toUpperCase() + K.one.slice(1))}</button>`).join("")}</div>
          <label class="sr-lgpick">League <select class="cb-league">${tableLeaguesFrom(home).filter((k) => SOURCES[k]).map((k) => `<option value="${k}"${k === league ? " selected" : ""}>${esc(leagueLabel(k))}</option>`).join("")}</select></label>
          <div class="segs cb-units" role="group" aria-label="Card covers">${UNITS.map(([u, label]) => `<button type="button" class="seg${u === st.unit ? " on" : ""}" data-cb-unit="${u}" aria-pressed="${u === st.unit}">${esc(label)}</button>`).join("")}</div>
          <div class="cb-atrow" hidden><select class="cb-at" aria-label="Which one"></select>
            <button type="button" class="link-btn cb-bestunit">Their best in the first stat</button> · <button type="button" class="link-btn cb-lastunit">Latest</button> · <a class="cb-gamelink" href="#">Open the game</a></div>
          <div class="cb-findrow"><input type="search" class="cb-find" placeholder="Find a ${esc(KINDS[st.kind].one)}" aria-label="Find a ${esc(KINDS[st.kind].one)}"><button type="button" class="link-btn cb-leader">The leader in the first stat</button></div>
          <div class="cb-opts"></div>
        </fieldset>
        <fieldset class="cb-sec"><legend>Stats <small>(the first is the big one; up to ${MAX_STATS})</small></legend>
          <div class="cb-chosen"></div>
          <div class="row"><button type="button" class="link-btn cb-autostats">Auto-pick their best stats</button></div>
          <details class="tt-cols"><summary>All stats</summary><div class="tt-groups cb-groups"></div></details>
        </fieldset>
        <fieldset class="cb-sec"><legend>Look</legend>
          <div class="row"><button type="button" class="seg on cb-auto">Auto-generate the look</button><button type="button" class="seg cb-matchwall" title="Keeps your wallpaper and picks a colour, border, finish and signature that suit it">Match my wallpaper</button><span class="muted cb-autohint">Picks a wallpaper, colour, finish, border, signature and animation. Change any of them after.</span></div>
          <label class="sr-lgpick">Wallpaper hero <input class="cb-hero" list="cb-heroes" placeholder="Any hero"><datalist id="cb-heroes">${HERO_NAMES.map((h) => `<option value="${esc(h)}">`).join("")}</datalist></label>
          <div class="cb-walls" role="group" aria-label="Wallpaper"></div>
          <div class="segs cb-tones" role="group" aria-label="Colour">${TONES.map(([t, label]) => `<button type="button" class="seg cb-tone" data-tone="${t}" title="${label}" aria-label="${label}"><i class="wr-tone-${t}"></i></button>`).join("")}</div>
          <div class="cb-grid">
            <label class="sr-lgpick">Finish <select class="cb-sel" data-k="finish">${itemOptions(FINISHES, st.finish, "No finish")}</select></label>
            <label class="sr-lgpick">Border <select class="cb-sel" data-k="border">${itemOptions(BORDERS, st.border, "No border")}</select></label>
            <label class="sr-lgpick">Signature <select class="cb-sel" data-k="sig">${itemOptions(SIGS, st.sig, "No signature")}</select></label>
            <label class="sr-lgpick">Entrance <select class="cb-sel" data-k="enter">${options(ENTRANCES, st.enter)}</select></label>
            <label class="sr-lgpick">Wallpaper motion <select class="cb-sel" data-k="motion">${options(MOTIONS, st.motion)}</select></label>
            <label class="sr-lgpick">Hero model <select class="cb-sel" data-k="model">${options(MODELS, st.model)}</select></label>
            <label class="sr-lgpick">Shape <select class="cb-sel" data-k="shape">${options(SHAPES, st.shape)}</select></label>
          </div>
          <label class="sr-lgpick cb-text">Title <input class="cb-txt" data-k="head" maxlength="80" placeholder="Name · league"></label>
          <label class="sr-lgpick cb-text">Caption <input class="cb-txt" data-k="note" maxlength="80" placeholder="A line under the big stat"></label>
        </fieldset>
      </div>
      <div class="cb-preview">
        <div class="wr-page wr-new cb-page"><div class="wr-story cb-story"><div class="wr-stage"><div class="panel empty">Loading…</div></div></div></div>
        <div class="row cb-btns"><button type="button" class="cb-replay">Replay</button><button type="button" class="cb-shot">Download image</button><button type="button" class="cb-video">Download video</button><button type="button" class="link-btn cb-copy">Copy link</button><span class="tt-msg cb-msg" role="status"></span></div>
        <div class="row cb-vid" hidden><label>Length <input type="range" min="2" max="15" step="1" value="6" class="cb-vidlen"> <output class="cb-vidout">6 s</output></label><button type="button" class="seg on cb-vidgo">Make the MP4</button><button type="button" class="link-btn cb-vidno">Cancel</button></div>
      </div>
    </div>
  </div>`;
}

// Wire a builder (cardBuilderHtml) in root. onChange(st, league) after every change, for the address.
export function wireCardBuilder(root, st0, league0, home, onChange) {
  if (!root) return;
  let st = { ...st0 }, league = league0, scope = null, rows = [], shuffles = 0;
  const wr = import("../pages/wrapped.js");
  const vid = import("../lib/slide-video.js");
  let vidCycles = [];
  const showLen = (sv) => { const v = Number($(".cb-vidlen").value); $(".cb-vidout").textContent = `${v} s · ${sv.loopPlan(vidCycles, v * 1000, 30).seamless ? "loops seamlessly" : "crossfades to loop"}`; };
  const $ = (s) => root.querySelector(s);
  const stage = $(".wr-stage"), story = $(".cb-story"), msg = $(".cb-msg"), read = $(".cb-read");
  const say = (t, cls = "") => { msg.textContent = t; msg.className = `tt-msg cb-msg ${cls}`; };
  const row = () => rows.find((r) => r.id === st.who) ?? null;
  const commit = () => { onChange(st, league); draw(); };
  // ---------- one game or one series ----------
  const field = () => (st.unit && scope && st.kind !== "hero" ? unitField(st.kind, st.unit, scope) : null);
  const unit = () => { const f = field(); return f ? unitAt(f, st.at) : null; };
  const unitRow = () => { const f = field(), u = unit(); return f && u ? f.rows.find((r) => r.id === `${u.key}|${st.who}`) ?? null : null; };
  const facts = () => { const u = unit(); return u ? unitFacts(u, st.kind, st.who, scope?.teams) : null; };
  // Point the card at unit u (null: the subject's best in the first stat) and its hero's wallpaper.
  const setUnit = (u = null, { hero = true } = {}) => {
    const f = field();
    if (!f) { st.at = ""; return; }
    u ??= bestUnit(f, st.who, st.kind, st.stats[0] ?? UNIT_STAT[st.kind]);
    st.at = u?.key ?? "";
    st.stats = st.stats.filter((id) => unitColumn(st.unit, column(st.kind, id)));
    if (u && !st.stats.length) st.stats = autoStats(f.rows, `${u.key}|${st.who}`, st.kind, { min: 0, unit: st.unit });
    if (u && hero) { const h = unitFacts(u, st.kind, st.who, scope.teams)?.hero; if (h) { st.hero = h; st.art = ""; } }
  };
  // The unit is still the subject's, else their best one.
  const settleUnit = () => { if (st.kind === "hero") st.unit = ""; if (st.unit && !unitRow()) setUnit(null, { hero: !st.hero }); else if (!st.unit) st.at = ""; };

  // The subject's rows, from the same scope the table draws.
  const load = async () => {
    stage.innerHTML = `<div class="panel empty">Loading ${esc(leagueLabel(league))}…</div>`;
    try { scope = await loadScope(league); }
    catch { stage.innerHTML = `<div class="panel empty">${esc(leagueLabel(league))} couldn't load. Try again.</div>`; return false; }
    rows = tableRows(st.kind, scope);
    return true;
  };
  // A subject with nothing picked yet: the leader in the kind's first preset stat, its best stats, an auto look.
  const fill = ({ look = false } = {}) => {
    if (!rows.length) return;
    if (!row()) {
      const first = st.stats[0] ?? KINDS[st.kind].presets[0].cols.find((id) => id !== "games" && id !== "picks");
      st.who = (leaderOf(rows, st.kind, first) ?? rows[0]).id;
    }
    if (st.unit) settleUnit();
    if (!st.stats.length) st.stats = autoStats(rows, st.who, st.kind);
    if (look) autoGenerate();
  };
  const autoGenerate = () => {
    const r = row();
    const hero = r && scope ? facts()?.hero ?? topHero(scope, st.kind, r) ?? "" : "";
    Object.assign(st, autoLook(`${st.who}|${shuffles++}`, { finishes: FINISHES.map((i) => i.id), borders: AUTO_BORDERS, sigs: st.kind === "player" ? SIGS.filter((i) => !i.expansion).map((i) => i.id) : [], wallHero: hero }));
  };

  // A look that suits the wallpaper on the card now: its colours read from the picture.
  const matchWall = async () => {
    const src = wallUrl(), hint = $(".cb-autohint");
    if (!src) { hint.textContent = "Pick a wallpaper first."; return false; }
    const { paletteOf } = await wr;
    // Steam's pictures can't be read from this site (no CORS): the hero's own art stands in.
    let pal = await paletteOf(src), stand = false;
    const own = wallsOf(st.hero).find((o) => o.src && new URL(o.src, location.href).origin === location.origin)?.src;
    if (!pal && own && own !== src) { pal = await paletteOf(own); stand = !!pal; }
    if (!pal) { hint.textContent = "Couldn't read that wallpaper's colours. Try another one."; return false; }
    Object.assign(st, matchLook(`${src}|${shuffles++}`, pal.accent, { finishes: FINISHES, borders: BORDERS.filter((i) => !i.expansion), sigs: st.kind === "player" ? SIGS.filter((i) => !i.expansion) : [] }));
    hint.textContent = stand ? `Matched to ${st.hero}'s colours (this picture can't be read). Press again for another match.` : "Matched to the wallpaper. Press again for another match.";
    return true;
  };

  // ---------- the card ----------
  const body = (r) => {
    const ur = unitRow(), f = field(), fx = facts();
    const of = ur ? `${KINDS[st.kind].one} ${st.unit === "game" ? "games" : "series"} in ${leagueLabel(league)}` : `${KINDS[st.kind].label.toLowerCase()} in ${leagueLabel(league)}`;
    const cells = st.stats.map((id) => { const col = column(st.kind, id); return { id, col: { ...col, label: unitLabel(ur ? st.unit : "", col.label) }, c: (ur ?? r).cells[id], rk: ur ? rankOf(f.rows, ur.id, st.kind, id, 0) : rankOf(rows, r.id, st.kind, id, MIN_DEFAULT) }; });
    if (!cells.length) return `<p class="wr-line">Pick a stat.</p>`;
    const [lead, ...rest] = cells;
    // One game's counts are whole: 56 kills, not 56.0.
    const show = (fmt, v) => (ur && st.unit === "game" && Number.isInteger(v) && (fmt === "dec" || fmt === "signed") ? cellText(fmt === "dec" ? "int" : "signed", v).replace(".0", "") : cellText(fmt, v));
    const rankText = (rk) => (rk ? (rk.rank === 1 ? `<b class="wr-gold">#1</b> of ${rk.of}` : `#${rk.rank} of ${rk.of}`) : "");
    return `<div class="wr-big">${show(lead.col.fmt, lead.c?.v)}</div>
      <p class="wr-line">${esc(lead.col.label)}${lead.rk ? ` · ${rankText(lead.rk)} ${esc(of)}` : ""}</p>
      ${st.note ? `<p class="wr-line">${esc(st.note)}</p>` : ""}
      ${rest.length ? `<dl class="wr-stats">${rest.map((x) => `<div><dt>${esc(x.col.label)}</dt><dd>${show(x.col.fmt, x.c?.v)}${x.rk ? ` <small class="cb-rank">#${x.rk.rank}</small>` : ""}</dd></div>`).join("")}</dl>` : ""}
      ${(st.kind === "player" && r.team) || fx ? `<p class="wr-chips">${st.kind === "player" && r.team ? `<span class="wr-chip">${esc(r.team)}</span>` : ""}${fx ? factLine(fx, st.unit).split(" · ").map((x) => `<span class="wr-chip">${esc(x)}</span>`).join("") : ""}</p>` : ""}`;
  };
  const wallUrl = () => {
    const list = wallsOf(st.hero);
    return (list.find((o) => String(o.id ?? "") === st.art) ?? list[0])?.src ?? null;
  };
  const draw = async () => {
    const r = row();
    drawControls();
    if (!r) { stage.innerHTML = `<div class="panel empty">No ${esc(KINDS[st.kind].one)} with games in ${esc(leagueLabel(league))}.</div>`; return; }
    const { builtCardHtml, countUp } = await wr;
    const model = st.kind === "hero" ? r.name : st.hero || null;
    story.dataset.enter = st.enter; story.dataset.motion = st.motion; story.dataset.shape = st.shape;
    stage.innerHTML = builtCardHtml({
      key: `built-${st.kind}`, tone: st.tone, hero: model, model: st.model, wall: wallUrl(), finish: st.finish, border: st.border,
      sig: st.sig, who: r.name, kicker: esc(st.head || (unitRow() ? `${r.name} · ${st.unit === "game" ? "One game" : "One series"}${facts()?.opp ? ` vs ${facts().opp}` : ""}` : `${r.name} · ${leagueLabel(league)}`)), body: body(r),
    });
    if (st.enter !== "none") countUp(stage.querySelector(".wr-card"));
  };

  // ---------- the controls ----------
  const drawControls = () => {
    root.querySelectorAll("[data-cb-kind]").forEach((b) => { b.classList.toggle("on", b.dataset.cbKind === st.kind); b.setAttribute("aria-pressed", String(b.dataset.cbKind === st.kind)); });
    $(".cb-league").value = league;
    $(".cb-units").hidden = st.kind === "hero";
    root.querySelectorAll("[data-cb-unit]").forEach((b) => { b.classList.toggle("on", b.dataset.cbUnit === st.unit); b.setAttribute("aria-pressed", String(b.dataset.cbUnit === st.unit)); });
    const f = field(), atRow = $(".cb-atrow");
    atRow.hidden = !f;
    if (f) {
      const mine = unitsFor(f, st.who);
      $(".cb-at").innerHTML = mine.length ? mine.map((u) => `<option value="${esc(u.key)}"${u.key === st.at ? " selected" : ""}>${esc(factLine(unitFacts(u, st.kind, st.who, scope.teams), st.unit))}</option>`).join("") : `<option value="">No ${st.unit === "game" ? "games" : "series"} with replay stats</option>`;
      const u = unit(), link = $(".cb-gamelink");
      link.hidden = !u || !scope.src?.link;
      if (u && scope.src?.link) { link.href = scope.src.link(u.matches[0]); link.textContent = st.unit === "game" ? "Open the game" : "Open game 1"; }
    }
    $(".cb-leader").textContent = f ? `The best ${st.unit === "game" ? "game" : "series"} in the first stat (anyone)` : "The leader in the first stat";
    const find = $(".cb-find");
    find.placeholder = `Find a ${KINDS[st.kind].one}${row() ? ` (now: ${row().name})` : ""}`;
    const lab = (id) => unitLabel(st.unit, column(st.kind, id).label);
    $(".cb-chosen").innerHTML = st.stats.length ? st.stats.map((id, i) => `<span class="cb-chip${i === 0 ? " cb-lead" : ""}">${esc(lab(id))}${i ? `<button type="button" class="cb-up" data-id="${id}" title="Make it the big stat" aria-label="Make ${esc(lab(id))} the big stat">↑</button>` : ""}<button type="button" class="cb-x" data-id="${id}" aria-label="Remove ${esc(lab(id))}">✕</button></span>`).join("") : '<span class="muted">No stats yet.</span>';
    $(".cb-groups").innerHTML = KINDS[st.kind].groups.map(([g, label]) => `<fieldset><legend>${esc(label)}</legend>${KINDS[st.kind].columns.filter((c) => c.group === g && unitColumn(st.unit, c)).map((c) => `<label><input type="checkbox" value="${c.id}"${st.stats.includes(c.id) ? " checked" : ""}${!st.stats.includes(c.id) && st.stats.length >= MAX_STATS ? " disabled" : ""}> ${esc(unitLabel(st.unit, c.label))}</label>`).join("")}</fieldset>`).join("").replace(/<fieldset><legend>[^<]*<\/legend><\/fieldset>/g, "");
    const heroIn = $(".cb-hero");
    if (document.activeElement !== heroIn) heroIn.value = st.hero;
    const walls = wallsOf(st.hero), on = (walls.find((o) => String(o.id ?? "") === st.art) ?? walls[0])?.id ?? null;
    $(".cb-walls").innerHTML = `<button type="button" class="cb-wall${st.hero ? "" : " on"}" data-art="" data-none="1" title="Colour only">None</button>${walls.map((o) => `<button type="button" class="cb-wall${st.hero && o.id === on ? " on" : ""}" data-art="${esc(o.id ?? "")}" title="${esc(o.label)}"><img src="${esc(o.src)}" alt="${esc(o.label)}" loading="lazy"></button>`).join("")}`;
    root.querySelectorAll(".cb-tone").forEach((b) => b.classList.toggle("on", Number(b.dataset.tone) === st.tone));
    root.querySelectorAll(".cb-sel").forEach((s) => { s.value = String(st[s.dataset.k]); });
    root.querySelectorAll(".cb-txt").forEach((i) => { if (document.activeElement !== i) i.value = st[i.dataset.k]; });
  };
  const optionsFor = (v) => {
    const f = v.trim().toLowerCase();
    const list = (f ? rows.filter((r) => r.name.toLowerCase().includes(f)) : []).slice(0, 8);
    $(".cb-opts").innerHTML = list.map((r) => `<button type="button" class="seg cb-opt" data-who="${esc(r.id)}">${esc(r.name)}${r.team ? ` <small>${esc(r.team)}</small>` : ""}</button>`).join("") || (f ? '<span class="muted">No match.</span>' : "");
  };
  const setKind = async (kind, keep = {}) => {
    st = { ...cardState(kind), ...keep, stats: keep.stats ?? [], who: keep.who ?? null, unit: kind === "hero" ? "" : keep.unit ?? "", at: "" };
    if (await load()) {
      fill({ look: !keep.finish });
      if (!st.hero && row()) st.hero = facts()?.hero ?? topHero(scope, st.kind, row()) ?? "";
    }
    commit();
  };

  // "Describe it": the look words first, then the rest through the site search for a name and stats.
  const ask = async (q) => {
    if (!q.trim()) return;
    read.textContent = "Reading…";
    const P = parseLook(q, catalogFor(home));
    let res = { direct: [], cards: [], names: [], table: null };
    if (P.rest) { try { res = siteSearch({ index: await loadSearch(), heroes: HERO_NAMES, query: P.rest, league: null, exact: false, heroHref: () => "#" }); } catch { /* search index down: look words only */ } }
    const S = subjectOf(res);
    const kind = S.kind ?? st.kind;
    const lg = P.league ?? (S.league && SOURCES[S.league] && tableLeaguesFrom(home).includes(S.league) ? S.league : league);
    const changedScope = kind !== st.kind || lg !== league;
    league = lg;
    if (changedScope) { st = { ...st, kind, who: null, stats: [] }; if (!(await load())) return; }
    const named = rowNamed(rows, S.name);
    const byName = S.stats.length ? [] : statsNamed(kind, P.rest);
    const stats = S.stats.length ? S.stats : byName.length ? byName : null;
    let who = named?.id ?? null;
    let noLeader = false;
    if (!who && (P.leader || stats)) { who = leaderOf(rows, kind, (stats ?? st.stats)[0] ?? autoStats(rows, rows[0]?.id, kind)[0])?.id ?? null; noLeader = !who && !!stats; }
    // One game or series when asked ("best game", "last series vs Ducks", a match id); a look-only description keeps the current one.
    const lookOnly = !P.rest && !P.unit && !P.game;
    const wantUnit = kind === "hero" ? "" : lookOnly ? st.unit : P.unit ?? "";
    st = { ...st, kind, unit: wantUnit, at: lookOnly ? st.at : "", who: who ?? (changedScope ? null : st.who), stats: stats ?? (who && who !== st.who ? [] : st.stats) };
    const before = st.who;
    fill();
    // A new subject gets its own hero's wallpaper unless one was asked for.
    if (st.who !== before || changedScope) { st.hero = topHero(scope, st.kind, row()) ?? st.hero; st.art = ""; }
    let unitMiss = "";
    if (st.unit && !lookOnly) {
      // A match id: this league's game, else All AD2L's or Scrims'.
      if (P.game && !unitAt(field(), P.game)) {
        for (const lg of ["all", "scrim"].filter((x) => x !== league && SOURCES[x])) {
          const keep = row()?.name;
          league = lg;
          if (!(await load())) return;
          st.who = rowNamed(rows, keep)?.id ?? null; fill();
          if (unitAt(field(), P.game)) break;
        }
      }
      const f = field(), stat = (stats ?? st.stats).find((id) => unitColumn(st.unit, column(kind, id))) ?? UNIT_STAT[kind];
      const opp = fold(P.vs);
      const only = (whoId) => (u) => !opp || fold(unitFacts(u, kind, whoId, scope.teams)?.opp ?? "").includes(opp);
      let u = null;
      if (P.game) {
        u = unitAt(f, P.game);
        const here = u ? f.rows.filter((r) => r.unit === u) : [];
        // The named (or current) subject if they played it, else the game's best in the stat.
        if (u && !here.some((r) => r.who === st.who)) st.who = leaderOf(here, kind, stat, 0)?.who ?? st.who;
        if (!u) unitMiss = ` No game ${P.game} in ${leagueLabel(league)}.`;
      } else if (!named && (P.leader || stats) && P.when !== "last") {
        const l = leaderOf(f.rows.filter((r) => only(r.who)(r.unit)), kind, stat, 0);
        if (l) { st.who = l.who; u = l.unit; noLeader = false; }
      }
      if (!u && !P.game) {
        const mine = unitsFor(f, st.who).filter(only(st.who));
        u = P.when === "last" ? mine[0] ?? null : mine.length ? bestUnit(f, st.who, kind, stat, only(st.who)) : null;
        if (!u && P.vs) unitMiss = ` ${row()?.name ?? "They"} ${st.unit === "game" ? "played no game" : "played no series"} with replay stats vs “${P.vs}” in ${leagueLabel(league)}, so this is their best one.`;
      }
      if (P.vs && !u) u = bestUnit(f, st.who, kind, stat);
      if (u) { st.stats = st.stats.filter((id) => unitColumn(st.unit, column(kind, id))); setUnit(u); }
    }
    const lookAsked = Object.keys(P.look).length;
    if (P.random || !lookAsked) autoGenerate();
    if (P.look.hero) st.art = "";
    Object.assign(st, P.look);
    // "match the wallpaper": colours from the picture, then any look words asked for on top.
    const matched = P.matchWall && (await matchWall());
    if (matched) { const { hero, art, ...asked } = P.look; Object.assign(st, asked); }
    const r = row(), fx = facts(), bits = [r && `${KINDS[kind].one} ${r.name}`, fx && `${st.unit === "game" ? "one game" : "one series"}: ${factLine(fx, st.unit)}`, st.stats.map((id) => unitLabel(st.unit, column(kind, id).label)).join(", ")];
    for (const [k, list] of [["finish", FINISHES], ["border", BORDERS], ["sig", SIGS]]) if (P.look[k]) bits.push(list.find((i) => i.id === P.look[k])?.name);
    if (P.look.hero) bits.push(`${P.look.hero} wallpaper`);
    if (P.look.enter) bits.push(ENTRANCES.find(([id]) => id === P.look.enter)[1]);
    if (P.look.motion) bits.push(MOTIONS.find(([id]) => id === P.look.motion)[1]);
    if (P.look.tone) bits.push(TONES.find(([t]) => t === P.look.tone)[1]);
    read.textContent = `Made: ${bits.filter(Boolean).join(" · ")}${matched ? " · matched to the wallpaper" : !lookAsked ? " · auto look" : ""}.${!named && S.name == null && P.rest && !stats ? ` No name or stat matched “${P.rest}”.` : ""}${noLeader ? ` No one in ${leagueLabel(league)} has ${column(kind, stats[0]).label} with ${MIN_DEFAULT}+ games.` : ""}${unitMiss}`;
    commit();
  };

  root.addEventListener("submit", (e) => { e.preventDefault(); ask($("#cb-q").value); });
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.matches(".cb-ex")) { $("#cb-q").value = b.textContent; return ask(b.textContent); }
    if (b.matches("[data-cb-kind]")) { if (b.dataset.cbKind !== st.kind) setKind(b.dataset.cbKind, { tone: st.tone, finish: st.finish, border: st.border, sig: st.sig, enter: st.enter, motion: st.motion, model: st.model, unit: st.unit }); return; }
    if (b.matches("[data-cb-unit]")) {
      if (b.dataset.cbUnit === st.unit) return;
      st.unit = b.dataset.cbUnit; st.at = "";
      if (st.unit) setUnit(); else { st.stats = st.stats.length ? st.stats : autoStats(rows, st.who, st.kind); st.hero = topHero(scope, st.kind, row()) ?? st.hero; st.art = ""; }
      return commit();
    }
    if (b.matches(".cb-bestunit")) { setUnit(bestUnit(field(), st.who, st.kind, st.stats[0] ?? UNIT_STAT[st.kind])); return commit(); }
    if (b.matches(".cb-lastunit")) { setUnit(unitsFor(field(), st.who)[0] ?? null); return commit(); }
    if (b.matches(".cb-opt")) { st = { ...st, who: b.dataset.who, stats: st.unit ? st.stats : [], at: "" }; fill(); st.hero = facts()?.hero ?? topHero(scope, st.kind, row()) ?? st.hero; st.art = ""; $(".cb-find").value = ""; $(".cb-opts").innerHTML = ""; return commit(); }
    if (b.matches(".cb-leader")) {
      const f = field(), l = leaderOf(f ? f.rows : rows, st.kind, st.stats[0], f ? 0 : MIN_DEFAULT);
      if (!l) { say("No leader in that stat yet.", "err"); return; }
      st.who = f ? l.who : l.id;
      if (f) setUnit(l.unit);
      return commit();
    }
    if (b.matches(".cb-autostats")) { const ur = unitRow(); st.stats = ur ? autoStats(field().rows, ur.id, st.kind, { min: 0, unit: st.unit }) : autoStats(rows, st.who, st.kind); return commit(); }
    if (b.matches(".cb-x")) { st.stats = st.stats.filter((id) => id !== b.dataset.id); return commit(); }
    if (b.matches(".cb-up")) { st.stats = [b.dataset.id, ...st.stats.filter((id) => id !== b.dataset.id)]; return commit(); }
    if (b.matches(".cb-auto")) { autoGenerate(); return commit(); }
    if (b.matches(".cb-matchwall")) { b.disabled = true; const ok = await matchWall(); b.disabled = false; if (ok) return commit(); return; }
    if (b.matches(".cb-wall")) { if (b.dataset.none) st.hero = ""; st.art = b.dataset.art; return commit(); }
    if (b.matches(".cb-tone")) { st.tone = Number(b.dataset.tone); return commit(); }
    if (b.matches(".cb-replay")) return draw();
    if (b.matches(".cb-copy")) {
      try { await navigator.clipboard.writeText(location.href); say("Link copied.", "ok"); } catch { say("Couldn't copy; copy the address bar instead.", "err"); }
      return;
    }
    // Video: the card as a looping MP4 (lib/slide-video.js, the same as a Wrapped slide's Video).
    // The button opens a length slider that starts at the shortest seamless loop.
    if (b.matches(".cb-video")) {
      const sv = await vid, card = stage.querySelector(".wr-card"), box = $(".cb-vid");
      if (!sv.canRecord()) { say("This browser can't make videos. Chrome, Edge or a recent Safari or Firefox can.", "err"); return; }
      if (!card) return;
      vidCycles = sv.slideCycles(card);
      $(".cb-vidlen").value = String(sv.seamlessSeconds(vidCycles) ?? sv.DEFAULT_SECONDS);
      showLen(sv);
      box.hidden = !box.hidden;
      return;
    }
    if (b.matches(".cb-vidno")) { $(".cb-vid").hidden = true; return; }
    if (b.matches(".cb-vidgo")) {
      const sv = await vid, card = stage.querySelector(".wr-card"), len = $(".cb-vidlen");
      if (!card) return;
      const name = `wrapped-${(row()?.name ?? "card").replace(/[^\w-]+/g, "-")}.mp4`;
      b.disabled = len.disabled = true; say("Making the video…");
      try {
        const blob = await sv.slideVideo(card, { seconds: Number(len.value), onProgress: (p) => say(`Making the video… ${Math.round(p * 100)}%`) });
        const file = new File([blob], name, { type: "video/mp4" });
        if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
          try { await navigator.share({ files: [file] }); say(""); } catch (err) { if (err?.name !== "AbortError") throw err; say(""); }
        } else {
          const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
          a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
          say("Video downloaded.", "ok");
        }
        $(".cb-vid").hidden = true;
      } catch (err) { say(err?.name === "AbortError" ? "Video cancelled. Chrome asks to share this tab: that's how it films the card quickly." : `Couldn't make the video (${err?.message ?? err}).`, "err"); }
      b.disabled = len.disabled = false;
      return;
    }
    if (b.matches(".cb-shot")) {
      const card = stage.querySelector(".wr-card");
      if (!card) return;
      b.disabled = true; say("Making the image…");
      try {
        const blob = await (await wr).slideImage(card);
        const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `wrapped-${(row()?.name ?? "card").replace(/[^\w-]+/g, "-")}.png` });
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        say("Image downloaded.", "ok");
      } catch (err) { say(`Couldn't make the image (${err?.message ?? err}).`, "err"); }
      b.disabled = false;
    }
  });
  root.addEventListener("input", async (e) => { if (e.target.matches(".cb-vidlen")) showLen(await vid); });
  root.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.matches(".cb-league")) { league = t.value; if (await load()) { const keep = rowNamed(rows, row()?.name); st.who = keep?.id ?? null; st.at = ""; fill(); } return commit(); }
    if (t.matches(".cb-at")) { const u = unitAt(field(), t.value); if (u) { setUnit(u); commit(); } return; }
    if (t.matches(".cb-groups input")) { st.stats = t.checked ? [...st.stats, t.value].slice(0, MAX_STATS) : st.stats.filter((id) => id !== t.value); return commit(); }
    if (t.matches(".cb-sel")) { const k = t.dataset.k; st[k] = t.value; return commit(); }
    if (t.matches(".cb-hero")) { const h = HERO_NAMES.find((n) => n.toLowerCase() === t.value.trim().toLowerCase()); if (h || !t.value.trim()) { st.hero = h ?? ""; st.art = ""; commit(); } else say("No hero by that name.", "err"); }
  });
  let typing;
  root.addEventListener("input", (e) => {
    const t = e.target;
    if (t.matches(".cb-find")) return optionsFor(t.value);
    if (t.matches(".cb-txt")) { st[t.dataset.k] = t.value.slice(0, 80); clearTimeout(typing); typing = setTimeout(commit, 350); }
  });

  // First draw: load the rows; a card opened with no subject gets the leader, their best stats and an auto look.
  (async () => {
    const fresh = !st.who;
    if (await load()) fill({ look: fresh && st.finish === "none" && st.border === "none" && !st.hero });
    commit();
  })();
}

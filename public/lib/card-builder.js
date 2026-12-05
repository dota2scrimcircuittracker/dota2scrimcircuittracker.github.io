// The Wrapped card builder (the table builder's second mode, pages/search.js &card=…): one Wrapped
// slide about one team, player or hero, with the stats you pick (lib/tables.js columns, so the
// numbers match the table) and any wallpaper, finish, border, signature and animation. Pure, so the
// tests read it: the state in the address, auto-picked stats and looks, and reading a plain-English
// description ("Cev's KDA and GPM with an inferno finish, pop in") into a state.
import { KINDS, column } from "./tables.js";
import { sideOf } from "./teams.js";
import { playerKey } from "./stats.js";
import { fold } from "./search.js";
import { words, STOP } from "./sitesearch.js";

export const MAX_STATS = 6;
// The slide's colour (wrapped.css .wr-tone-1…6).
export const TONES = [[1, "Pink"], [2, "Orange"], [3, "Green"], [4, "Gold"], [5, "Violet"], [6, "Cyan"]];
// How the words come in, how the wallpaper moves, and the hero model behind the words.
export const ENTRANCES = [["rise", "Rise"], ["slide", "Slide in"], ["pop", "Pop"], ["deal", "Deal"], ["fade", "Fade"], ["none", "No entrance"]];
export const MOTIONS = [["drift", "Drift"], ["zoom", "Zoom in"], ["pan", "Pan"], ["still", "Still"]];
export const MODELS = [["moving", "Moving model"], ["still", "Still model"], ["none", "No model"]];
// The card's shape: a phone story, a feed post, a square.
export const SHAPES = [["story", "Story 9:16"], ["post", "Post 4:5"], ["square", "Square 1:1"]];
const ids = (list) => list.map(([id]) => id);

// ---------- the state in the address ----------
// &card=player&who=<row id>&stats=a,b&league=…&hero=…&art=…&tone=…&finish=…&border=…&sig=…
// &enter=…&motion=…&model=…&head=…&note=…  (`league` is the page's, like the table builder's).
// One game or one series instead of the season: &game=<match id> or &series=<any of its match ids>
// (empty: the subject's best one in the first stat).
export const LOOK_DEFAULTS = { hero: "", art: "", tone: 5, finish: "none", border: "none", sig: "none", enter: "rise", motion: "drift", model: "moving", shape: "story", head: "", note: "" };
const pick = (v, list, def) => (list.includes(v) ? v : def);
export function parseCard(params) {
  const kind = params.get("card");
  if (!KINDS[kind]) return null;
  const stats = [...new Set((params.get("stats") ?? "").split(",").filter((id) => column(kind, id)))].slice(0, MAX_STATS);
  const tone = Number(params.get("tone"));
  const text = (k) => (params.get(k) ?? "").slice(0, 80);
  return {
    kind, who: params.get("who") || null, stats,
    hero: params.get("hero") ?? "", art: params.get("art") ?? "",
    tone: TONES.some(([t]) => t === tone) ? tone : LOOK_DEFAULTS.tone,
    finish: params.get("finish") || "none", border: params.get("border") || "none", sig: params.get("sig") || "none",
    enter: pick(params.get("enter"), ids(ENTRANCES), "rise"), motion: pick(params.get("motion"), ids(MOTIONS), "drift"),
    model: pick(params.get("model"), ids(MODELS), "moving"), shape: pick(params.get("shape"), ids(SHAPES), "story"), head: text("head"), note: text("note"),
    unit: kind !== "hero" && params.has("game") ? "game" : kind !== "hero" && params.has("series") ? "series" : "",
    at: (kind !== "hero" && (params.get("game") ?? params.get("series"))) || "",
  };
}
export function cardParams(st) {
  const p = new URLSearchParams({ card: st.kind });
  if (st.who) p.set("who", st.who);
  if (st.unit) p.set(st.unit, st.at ?? "");
  if (st.stats?.length) p.set("stats", st.stats.join(","));
  for (const k of Object.keys(LOOK_DEFAULTS)) if (st[k] != null && st[k] !== "" && st[k] !== LOOK_DEFAULTS[k]) p.set(k, String(st[k]));
  return p;
}
export const cardState = (kind, over = {}) => ({ ...parseCard(new URLSearchParams({ card: kind })), ...over });

// ---------- ranks and auto stats ----------
// Where row `who` stands in column `id` among rows with `min`+ games behind the value: { rank, of }
// (ties share a rank), or null when it has no value there.
export function rankOf(rows, who, kind, id, min = 0) {
  const col = column(kind, id), ok = (c) => c && !(c.n != null && c.n < min);
  const me = rows.find((r) => r.id === who)?.cells[id];
  if (!col || !ok(me)) return null;
  const vals = rows.map((r) => r.cells[id]).filter(ok).map((c) => c.v);
  const better = vals.filter((v) => (col.low ? v < me.v : v > me.v)).length;
  return { rank: better + 1, of: vals.length };
}
// Counts that say how much someone played rather than how well: never auto-picked.
const VOLUME = new Set(["games", "picks"]);
// The `count` stats `who` stands highest in (by share of the field at or above them), best first.
// A field of under 3 says nothing, so those go last.
export function autoStats(rows, who, kind, { min = 3, count = 4, unit = "" } = {}) {
  const scored = KINDS[kind].columns.filter((c) => !VOLUME.has(c.id) && unitColumn(unit, c)).map((c) => {
    const r = rankOf(rows, who, kind, c.id, min);
    if (!r) return null;
    // Ties count against a stat: 100% first blood in one game is shared by half the field.
    const me = rows.find((x) => x.id === who).cells[c.id].v;
    const tied = rows.filter((x) => x.id !== who && x.cells[c.id]?.v === me && !(x.cells[c.id].n != null && x.cells[c.id].n < min)).length;
    return { id: c.id, s: r.of >= 3 ? (r.rank - 1 + tied) / r.of : 2 + r.rank };
  }).filter(Boolean).sort((a, b) => a.s - b.s);
  return scored.slice(0, count).map((x) => x.id);
}
// The row first in `id` (the "leader"), or null.
export function leaderOf(rows, kind, id, min = 3) {
  const col = column(kind, id);
  if (!col) return null;
  const ok = rows.filter((r) => r.cells[id] && !(r.cells[id].n != null && r.cells[id].n < min));
  ok.sort((a, b) => (col.low ? a.cells[id].v - b.cells[id].v : b.cells[id].v - a.cells[id].v));
  return ok[0] ?? null;
}

// ---------- auto look ----------
export const hashOf = (s) => [...String(s)].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 2166136261);
// A look from a seed (the subject's id, plus a shuffle count): a finish, border and signature from
// the given lists (ids), a colour, an entrance and a motion. `wallHero` is the hero for the wallpaper.
export function autoLook(seed, { finishes = [], borders = [], sigs = [], wallHero = "" } = {}) {
  let h = hashOf(seed);
  const next = (list) => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; return list.length ? list[h % list.length] : undefined; };
  return {
    hero: wallHero, art: "", tone: next(TONES)[0],
    finish: next(finishes) ?? "none", border: next(borders) ?? "none", sig: next(sigs) ?? "none",
    enter: next(["rise", "slide", "pop", "deal"]), motion: next(["drift", "zoom", "pan"]), model: "moving",
  };
}

// ---------- a look to match a wallpaper ----------
// Colour words in an item's name or description and the hue they mean (degrees). Words for
// silver, white, black and ink-like things say "no hue": those suit grey wallpapers.
const HUE_WORDS = [
  [0, ["red", "crimson", "blood", "bloodmist", "ruby", "scarlet", "ravage", "soulfire"]],
  [25, ["orange", "ember", "inferno", "fire", "flame", "lava", "magma", "copper", "bronze", "amber", "sunset", "phoenix", "heat", "sand", "sandstorm", "dust", "sepia", "corona"]],
  [50, ["gold", "golden", "yellow", "sun", "solar", "midas", "honey", "fireflies", "sparkler", "dandelion"]],
  [130, ["green", "jade", "emerald", "toxic", "venom", "leaf", "overgrowth", "rot", "moss", "poison", "lotus", "code", "night"]],
  [180, ["teal", "aqua", "ocean", "tidal", "tide", "waves", "leviathan's", "current", "sea"]],
  [200, ["ice", "frost", "frostbite", "blizzard", "frozen", "glacier", "cyan", "sky", "rain", "rainfall", "downpour", "clouds", "bubbles", "blueprint"]],
  [225, ["blue", "sapphire", "cobalt", "storm", "stormfront", "thunderhead", "lightning", "bolts", "arc", "electric", "surge", "shield", "wire"]],
  [275, ["purple", "violet", "void", "amethyst", "arcane", "nebula", "galaxy", "cosmic", "spectral", "rift", "horizon", "hole", "spirit", "ethereal", "geode"]],
  [325, ["pink", "rose", "magenta", "blossom", "sakura", "bubble", "gum", "neon", "disco"]],
];
const NO_HUE = ["silver", "white", "black", "ink", "chrome", "mercury", "pearl", "smoke", "ghost", "marble", "paper", "linen", "satin", "metallic", "chalk", "graphite", "x-ray", "halftone", "velvet"];
// An item's hue from its words: a number, null (neutral) or undefined (says nothing about colour).
export function hueOfItem(item) {
  const ws = new Set(words(`${item.name ?? ""} ${item.description ?? ""}`));
  const named = words(item.name ?? "");
  // The name speaks first ("Gold Ink" is gold, whatever the description mentions).
  for (const src of [new Set(named), ws]) {
    for (const [hue, list] of HUE_WORDS) if (list.some((w) => src.has(w))) return hue;
    if (NO_HUE.some((w) => src.has(w))) return null;
  }
  return undefined;
}
export const hexRgb = (h) => { const n = parseInt(String(h).slice(1, 7), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const satOf = ([r, g, b]) => { const mx = Math.max(r, g, b); return mx ? (mx - Math.min(r, g, b)) / mx : 0; };
const vividOf = (c) => satOf(c) * (Math.max(...c) / 255);
export const hueOf = ([r, g, b]) => { const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); if (!d) return null; return 60 * (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4); };
const arc = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
// The site's tones on the colour wheel (wrapped.css .wr-tone-N).
const TONE_HUES = { 1: 340, 2: 25, 3: 140, 4: 48, 5: 255, 6: 195 };

// A look that suits a wallpaper whose accent colour is `accent` ([r,g,b], from the picture): the
// nearest tone, a border whose main colour is close in hue and saturation, and a finish and
// signature whose colour words match (neutral ones on a grey picture). The wallpaper stays.
// `seed` shuffles among the close picks, so pressing again gives another matching look.
export function matchLook(seed, accent, { finishes = [], borders = [], sigs = [] } = {}) {
  let h = hashOf(seed);
  const next = (list) => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; return list.length ? list[h % list.length] : undefined; };
  const grey = satOf(accent) < 0.2, hue = grey ? null : hueOf(accent);
  const tone = hue == null ? 5 : Number(Object.entries(TONE_HUES).sort((a, b) => arc(a[1], hue) - arc(b[1], hue))[0][0]);
  // Borders: closest few by hue and saturation of their more colourful end.
  const scored = borders.filter((b) => b.a && b.b).map((b) => {
    const a = hexRgb(b.a), z = hexRgb(b.b), main = vividOf(a) >= vividOf(z) ? a : z, mh = hueOf(main);
    const gap = grey ? 0 : mh == null || satOf(main) < 0.15 ? 90 : arc(mh, hue);
    return { id: b.id, s: 2.5 * gap + 250 * Math.abs(satOf(main) - satOf(accent)) };
  }).sort((x, y) => x.s - y.s);
  const close = scored.slice(0, 6).map((x) => x.id);
  // Finishes and signatures: same hue family (within 40°), else neutral ones, else any.
  const fit = (items) => {
    const tagged = items.map((i) => ({ id: i.id, hue: hueOfItem(i) }));
    const near = grey ? tagged.filter((t) => t.hue === null) : tagged.filter((t) => t.hue != null && arc(t.hue, hue) <= 40);
    const pool = near.length ? near : tagged.filter((t) => t.hue === null);
    return (pool.length ? pool : tagged).map((t) => t.id);
  };
  return {
    tone, border: next(close) ?? "none", finish: next(fit(finishes)) ?? "none", sig: sigs.length ? next(fit(sigs)) ?? "none" : "none",
    enter: next(["rise", "slide", "pop", "deal"]), motion: next(["drift", "zoom", "pan"]),
  };
}

// ---------- reading a description ----------
// Words in an item's name that say what it is, not which one ("Inferno Finish" → inferno).
const GENERIC = new Set(["finish", "border", "signature", "lettering", "autograph", "the", "of", "a"]);
const core = (name) => words(name).filter((w) => !GENERIC.has(w));
// Where `need` (words) sits in `have` as a run, or -1.
const runAt = (have, need) => {
  for (let i = 0; i + need.length <= have.length; i++) if (need.every((w, k) => have[i + k] === w)) return i;
  return -1;
};
// The item (from `items`: { id, name }) whose name's words appear in `ws` as a run, the longest
// name winning; with `near` (an index), only names that end within 1 word before it.
function itemIn(ws, items, near = null) {
  let best = null;
  for (const it of items) {
    const need = core(it.name);
    if (!need.length) continue;
    const at = runAt(ws, need);
    if (at < 0) continue;
    if (near != null && !(at + need.length <= near && near - (at + need.length) <= 1)) continue;
    if (!best || need.length > best.need.length) best = { it, at, need };
  }
  return best;
}
const KEYWORDS = { finish: ["finish", "finished"], border: ["border", "frame"], sig: ["signature", "autograph", "signed"], wall: ["wallpaper", "background", "wall", "art", "backdrop"] };
const ENTER_WORDS = { rise: ["rise", "rising"], slide: ["slide", "sliding"], pop: ["pop", "popping", "bounce"], deal: ["deal", "dealt", "flip"], fade: ["fade", "fading"], none: ["instant"] };
const MOTION_WORDS = { drift: ["drift", "drifting"], zoom: ["zoom", "zooming"], pan: ["pan", "panning"], still: ["still", "static", "frozen"] };
const MODEL_WORDS = { none: ["no model", "without model", "no hero", "without hero"] };
const SHAPE_WORDS = { square: ["square"], story: ["portrait", "vertical", "tall"] };
const TONE_WORDS = { 1: ["pink", "magenta", "rose"], 2: ["orange", "red"], 3: ["green", "lime", "emerald"], 4: ["gold", "golden", "yellow"], 5: ["violet", "purple"], 6: ["cyan", "blue", "teal"] };
const VS_STOP = new Set(["with", "and", "highlighting", "highlight", "showing", "featuring", "using", "in", "on", "best", "top", "last", "latest"]);
const RANDOM_WORDS = ["random", "surprise", "anything", "auto", "whatever"];
// ---------- one game or one series ----------
// A card about one game or one series: the same columns over just those games, ranked against every
// game (or series) of every player or team in the league.
export const UNITS = [["", "The season"], ["game", "One game"], ["series", "One series"]];
// Columns that say nothing about one game: a record, a count of games, a split by side or length.
const UNIT_SKIP = new Set(["games", "picks", "win_rate", "hero_count", "radiant_rate", "dire_rate", "fp_rate", "sp_rate", "fb_win", "short_rate", "long_rate", "standin_rate"]);
export const unitColumn = (unit, c) => !unit || !UNIT_SKIP.has(c.id);
// "Kills / game" over one game is just kills.
export const unitLabel = (unit, label) => (unit === "game" ? label.replace(/ \/ game$/, "") : label);
const pairOf = (m) => [m.team_a_id ?? m.team_a?.trim().toLowerCase(), m.team_b_id ?? m.team_b?.trim().toLowerCase()].map(String).sort().join("|");
// The league's games as units, oldest first: { key (a match id), matches, time }. A series is the
// games sharing a series id, else (scrims) the same two teams' games with under 4 hours between them.
export function unitsOf(matches, mode) {
  const ms = [...matches].sort((a, b) => (a.start_time ?? 0) - (b.start_time ?? 0));
  if (mode === "game") return ms.map((m) => ({ key: String(m.id), matches: [m], time: m.start_time ?? 0 }));
  const out = [], byId = new Map(), open = new Map();
  for (const m of ms) {
    const t = m.start_time ?? 0;
    let u = m.series_id != null ? byId.get(m.series_id) : null;
    if (m.series_id == null) { const o = open.get(pairOf(m)); if (o && t - o.last < 4 * 3600) u = o.u; }
    if (!u) { u = { key: String(m.id), matches: [], time: t }; out.push(u); if (m.series_id != null) byId.set(m.series_id, u); }
    u.matches.push(m);
    if (m.series_id == null) open.set(pairOf(m), { u, last: t });
  }
  return out;
}
// Every unit's rows for a kind: { units, rows } with each row's id "<unit key>|<subject id>", its
// subject's id in `who` and its unit in `unit`. Kept per scope's games.
const fields = new WeakMap();
export function unitField(kind, mode, { matches, teams = [] }) {
  const per = fields.get(matches) ?? fields.set(matches, new Map()).get(matches);
  const k = `${kind}|${mode}`;
  if (!per.has(k)) {
    const units = unitsOf(matches, mode);
    const rows = units.flatMap((u) => KINDS[kind].rows({ matches: u.matches, teams: teams.filter((t) => u.matches.some((m) => sideOf(m, t))) })
      .map((r) => ({ ...r, id: `${u.key}|${r.id}`, who: r.id, unit: u })));
    per.set(k, { units, rows });
  }
  return per.get(k);
}
// The unit holding match `at` (a game id, or any game of a series).
export const unitAt = (field, at) => (at ? field.units.find((u) => u.key === String(at) || u.matches.some((m) => String(m.id) === String(at))) ?? null : null);
// The subject's units, newest first.
export const unitsFor = (field, who) => field.rows.filter((r) => r.who === who).map((r) => r.unit).sort((a, b) => b.time - a.time);
// The subject's best unit in stat `id` (newest on a tie), else their newest; `only` narrows the units.
export function bestUnit(field, who, kind, id, only = null) {
  const col = column(kind, id);
  const mine = field.rows.filter((r) => r.who === who && (!only || only(r.unit))).sort((a, b) => b.unit.time - a.unit.time);
  const has = col ? mine.filter((r) => r.cells[id]) : [];
  if (!has.length) return mine[0]?.unit ?? null;
  return has.reduce((b, r) => ((col.low ? r.cells[id].v < b.cells[id].v : r.cells[id].v > b.cells[id].v) ? r : b)).unit;
}
// How the subject's unit went: { games: [{ m, won, opp, hero, min }], wins, losses, opp, hero, time }, or null.
export function unitFacts(unit, kind, who, teams = []) {
  const team = kind === "team" ? teams.find((t) => t.key === who) : null;
  const games = unit.matches.map((m) => {
    const p = kind === "player" ? m.players?.find((x) => playerKey(x) === who) : null;
    const side = p ? p.team : team ? sideOf(m, team) : null;
    if (!side) return null;
    const top = (m.players ?? []).filter((x) => x.team === side).sort((a, b) => (b.net_worth ?? 0) - (a.net_worth ?? 0))[0];
    return { m, won: m.winner === side, opp: (side === "a" ? m.team_b : m.team_a)?.trim(), hero: p?.hero ?? top?.hero ?? null, min: Math.round((m.duration_sec ?? 0) / 60) };
  }).filter(Boolean);
  if (!games.length) return null;
  const wins = games.filter((g) => g.won).length;
  return { games, wins, losses: games.length - wins, opp: games[0].opp, hero: games[0].hero, time: unit.time };
}

// Who-does-it words the search doesn't know, read as the stat ("best warder" → wards).
const DOER = { warder: "wards", warders: "wards", dewarder: "dewards", dewarders: "dewards", stacker: "stacks", stackers: "stacks",
  farmer: "gpm", farmers: "gpm", killer: "kills", killers: "kills", healer: "healing", healers: "healing", feeder: "deaths", feeders: "deaths" };
const LEADER_WORDS = ["best", "top", "leader", "highest", "most", "first", "number one"];

// The look a description asks for, and the words left for the search (names and stats):
// { look: { finish?, border?, sig?, hero?, enter?, motion?, model?, tone? }, league, random, leader, rest }.
// catalog: { finishes, borders, sigs: [{ id, name }], heroes: [names], leagues: { word: league key } }.
export function parseLook(query, { finishes = [], borders = [], sigs = [], heroes = [], leagues = {} } = {}) {
  let ws = words(query).map((w) => DOER[w] ?? w);
  const look = {};
  const drop = (at, n) => { ws = [...ws.slice(0, at), ...ws.slice(at + n)]; };
  const take = (list) => { for (const w of list) { const need = w.split(" "), at = runAt(ws, need); if (at >= 0) { drop(at, need.length); return true; } } return false; };
  // "match the wallpaper", "matching my background": colours picked to suit the wallpaper. First, so
  // "match" isn't read as one game.
  const matchWall = take(["to match the wallpaper", "match the wallpaper", "match my wallpaper", "match its wallpaper", "match wallpaper", "matching the wallpaper", "matching wallpaper",
    "match the background", "match my background", "matching the background", "matching background", "match the art", "matching the art", "wallpaper matched", "matched to the wallpaper", "matching"]);
  // "<name> finish", "<name> border", "<style> signature": the name just before its keyword.
  for (const [key, items] of [["finish", finishes], ["border", borders], ["sig", sigs]]) {
    const kw = ws.findIndex((w) => KEYWORDS[key].includes(w));
    if (kw < 0) continue;
    const hit = itemIn(ws, items, kw);
    // Else the one word before it, in any item's name ("gold border" → Royal Gold): its own id first, then the shortest name.
    const w = ws[kw - 1], loose = !hit && w && items.filter((i) => i.id === w || core(i.name).includes(w))
      .sort((x, y) => (y.id === w) - (x.id === w) || core(x.name).length - core(y.name).length)[0];
    if (hit) { look[key] = hit.it.id; drop(hit.at, kw - hit.at + 1); }
    else if (loose) { look[key] = loose.id; drop(kw - 1, 2); }
    else if (key === "sig") { look.sig = sigs[0]?.id ?? "none"; drop(kw, 1); }
  }
  // A wallpaper: "<hero> wallpaper" or "wallpaper of <hero>".
  const hw = heroes.map((h) => ({ id: h, name: h }));
  const wk = ws.findIndex((w) => KEYWORDS.wall.includes(w));
  if (wk >= 0) {
    const before = itemIn(ws, hw, wk), after = before ? null : itemIn(ws.slice(wk + 1), hw);
    if (before) { look.hero = before.it.id; drop(before.at, wk - before.at + 1); }
    else if (after && after.at <= 1) { look.hero = after.it.id; drop(wk, after.at + after.need.length + 1); }
  }
  // A whole catalogue name without its keyword ("arc lightning"): finishes, then borders, 2+ words only.
  for (const [key, items] of [["finish", finishes], ["border", borders]]) {
    if (look[key]) continue;
    const hit = itemIn(ws, items.filter((i) => core(i.name).length >= 2));
    if (hit) { look[key] = hit.it.id; drop(hit.at, hit.need.length); }
  }
  for (const [id, list] of Object.entries(ENTER_WORDS)) if (take(list)) { look.enter = id; break; }
  for (const [id, list] of Object.entries(MOTION_WORDS)) if (take(list)) { look.motion = id; break; }
  for (const [id, list] of Object.entries(MODEL_WORDS)) if (take(list)) { look.model = id; break; }
  for (const [id, list] of Object.entries(SHAPE_WORDS)) if (take(list)) { look.shape = id; break; }
  for (const [id, list] of Object.entries(TONE_WORDS)) if (take(list)) { look.tone = Number(id); break; }
  const random = take(RANDOM_WORDS);
  // One game or series: "best game", "last series", "vs <team>", or a match id (a game page's address works too).
  const id = String(query).match(/\b(\d{6,})\b/)?.[1] ?? null;
  if (id) ws = ws.filter((w) => !/^\d+$/.test(w) && !["http", "https", "www", "localhost", "com", "io", "github"].includes(w));
  let unit = id ? "game" : null;
  if (take(["series", "bo3", "bo2", "bo5"])) unit = "series";
  else if (take(["game", "match", "performance"])) unit ??= "game";
  const when = take(["most recent", "last", "latest", "recent", "newest"]) ? "last" : null;
  if (when && !unit) unit = "game";
  let vs = "";
  const vk = ws.findIndex((w) => ["vs", "versus", "against", "v"].includes(w));
  if (vk >= 0) {
    let end = vk + 1;
    while (end < ws.length && !VS_STOP.has(ws[end])) end++;
    vs = ws.slice(vk + 1, end).join(" ");
    ws = [...ws.slice(0, vk), ...ws.slice(end)];
    if (vs) unit ??= "game";
  }
  // A league by name ("in Champion"): the card's scope, not a search word.
  let league = null;
  ws = ws.filter((w) => (leagues[w] && !league ? ((league = leagues[w]), false) : true));
  const leader = LEADER_WORDS.some((w) => runAt(ws, w.split(" ")) >= 0);
  // Filler the search would trip on.
  const FILLER = new Set(["card", "wrapped", "make", "build", "with", "and", "in", "on", "an", "a", "slide", "look", "style", "animation", "please", "me", "give",
    "highlighting", "highlight", "highlights", "showing", "featuring", "using", "stats", "stat"]);
  return { look, matchWall, league, random, leader, unit, when, vs, game: id, rest: ws.filter((w) => !FILLER.has(w) && !STOP.has(w)).join(" ") };
}

// A search result (lib/sitesearch.js siteSearch) to a subject and stats: { kind, name, league,
// stats } (any of them may be missing). The first whole-name match wins, else the first partial one.
export function subjectOf(res) {
  const e = res.direct?.[0]?.entity ?? res.names?.find((x) => x.kind !== "page") ?? null;
  const kind = e?.kind ?? res.table?.kind ?? null;
  const topics = [...(res.direct ?? []).map((d) => d.topic), ...(res.cards ?? []).map((c) => c.topic)];
  const want = kind ?? ["player", "team", "hero"].find((k) => topics.some((t) => t.table?.[k])) ?? null;
  const stats = want ? [...new Set(topics.flatMap((t) => t.table?.[want] ?? []))].filter((id) => column(want, id) && !VOLUME.has(id)) : [];
  return { kind: want, name: e?.name ?? null, league: e?.league ?? null, stats: stats.slice(0, MAX_STATS) };
}
// A row by name (folded), for a subject the search found.
export const rowNamed = (rows, name) => (name ? rows.find((r) => fold(r.name) === fold(name)) ?? rows.find((r) => fold(r.name).includes(fold(name))) ?? null : null);
// Stats by their own names, for words the site search doesn't know ("healing" → Healing / game):
// a column whose label or id has the word (4+ letters), in the order the words came.
export function statsNamed(kind, text) {
  const out = [];
  for (const w of words(text).filter((x) => x.length >= 4 && !LEADER_WORDS.includes(x))) {
    const c = KINDS[kind]?.columns.find((col) => !VOLUME.has(col.id) && !out.includes(col.id) && (words(col.label).some((x) => x.startsWith(w)) || col.id.split("_").includes(w)));
    if (c) out.push(c.id);
  }
  return out.slice(0, MAX_STATS);
}

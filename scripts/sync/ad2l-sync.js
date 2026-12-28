// Build public/data/<division>.json: one AD2L division (default Champion) with
// teams, series results from PlayOn, and every ticketed game's stats from OpenDota.
//
// Sources (all public, no keys):
//   dota.playon.gg/seasons/{id}   -> the division's teams and PlayOn match (series) links
//   dota.playon.gg/matches/{id}   -> series time, home/away team, series score
//   dota.playon.gg/teams/{id}     -> roster: player name + 32-bit account id + smurfs
//   OpenDota /players/{id}        -> current rank (PlayOn's roster rank is the fallback)
//   OpenDota /players/{id}/matches?lobby_type=1  -> candidate practice-lobby games
//   OpenDota /matches/{id}        -> full stats; `leagueid` says if it's this AD2L season
// OpenDota has no per-league match list for amateur leagues (S48's league returns 0), and
// its league filter on player matches doesn't work, so games are found through the
// rosters. A game counts if it's tagged with the league AND both sides are rosters from
// this division (3+ of 5 players), which also drops cross-division games.
//
// Usage: npm run sync -- <division>     (a key from public/lib/divisions.js: warrior, heroic, ad2l, ...)
//        npm run sync:all                (every division; scripts/sync/sync-all.js)
// The PlayOn season id, Dota league id and output file come from public/lib/divisions.js;
// --season, --league and --out override them.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildingsFrom } from "../../public/lib/towermap.js";
import { deathsFrom } from "../../public/lib/deathmap.js";
import { itemsFrom } from "../../public/lib/items.js";
import { laneFields } from "./lane-fields.js";
import { timingFields } from "./timing-fields.js";
import { combatFields, gameExtras, firstDeathOf, detailOf, detailName, detailJson } from "./combat-fields.js";
import { leagueJson } from "./league-json.js";
import { wardLog, visionMap, visionFields } from "./vision.js";
import { abandoned, seasonTeams, lineupsOf, offDate, playoffSeriesOf } from "./season-teams.js";
import { idsOf, isSeeding, linksOf, replacedOf } from "./past-brackets.js";
import { SEASON, DIVISIONS, division, ANNOUNCED, isPostseason } from "../../public/lib/divisions.js";
import { MINIS, NEXT_MINI, mini } from "../../public/lib/minis.js";
import { PAST_SEASONS, pastSeason } from "../../public/lib/seasons-past.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const CACHE = path.join(ROOT, ".cache");
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : dflt; };
// --mini <key>: a past mini (public/lib/minis.js) instead of a division. Rosters come from its player
// auction, not PlayOn; its series are made from the games (same two teams, same day). No pubs, rank
// refresh, hero totals or draft history: those would be today's, not the mini's.
const MINI = process.argv.includes("--mini") ? mini(arg("mini")) : null;
if (process.argv.includes("--mini") && !MINI) throw new Error(`Unknown mini "${arg("mini")}". One of: ${MINIS.map((m) => m.key).join(", ")}.`);
// --past <key>: a past season's division (public/lib/seasons-past.js). Teams and series from PlayOn;
// rosters learned from the season's games (pastRosters). No pubs, rank refresh, hero totals or
// draft history either.
const PAST = process.argv.includes("--past") ? pastSeason(arg("past")) : null;
if (process.argv.includes("--past") && !PAST) throw new Error(`Unknown past season "${arg("past")}". One of: ${PAST_SEASONS.map((s) => s.key).join(", ")}.`);
// A finished league (a mini or a past season): nothing from today goes in its file.
const FROZEN = !!(MINI || PAST);
const DIV = MINI ? { key: MINI.key } : PAST ? { key: PAST.key, season: PAST.playon } : division(arg("division") ?? "ad2l");
if (!DIV) throw new Error(`Unknown division "${arg("division")}". One of: ${DIVISIONS.map((d) => d.key).join(", ")}.`);
const OUT = path.join(ROOT, "public", "data", path.basename(arg("out", `${DIV.key}.json`)));
const SEASON_ID = MINI ? null : Number(arg("season", DIV.season)); // PlayOn season, e.g. "S48 Champion League"
// A past season's games: its league's, and those its first night played on the season before's ticket (`early` in the table).
const inLeague = (d) => d?.leagueid === LEAGUE_ID || (!!PAST?.early && d?.leagueid === PAST.early[0] && d.match_id >= PAST.early[1]);
const LEAGUE_ID = Number(arg("league", MINI ? MINI.league : PAST?.league ?? SEASON.dotaLeague)); // Dota league, e.g. "AD2L Season 48"; a mini with none yet: 0, matching no game
// --series latest (the series played in the last 2 days) or --series <id>,<id>: only those
// series' games, found through the two teams' recent practice lobbies, merged into the existing
// file and written after each series. No pubs, draft history or hero totals. For league night.
const ONLY = arg("series");
// The contact address, if any, comes from the SYNC_CONTACT environment variable (a repo secret for
// the scheduled sync, .github/workflows/sync.yml); it isn't kept in the code.
const UA = `dota-scrim-league/0.1 (AD2L fan stats page${process.env.SYNC_CONTACT ? `; contact: ${process.env.SYNC_CONTACT}` : ""})`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const decode = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").trim();

// ---------- polite fetchers with on-disk caches ----------

let lastPlayOn = 0;
async function playon(p, ttlHours) {
  const file = path.join(CACHE, "playon", p.replace(/\W+/g, "_") + ".html");
  if (existsSync(file) && ttlHours > 0) {
    const { mtimeMs } = await import("node:fs").then((fs) => fs.statSync(file));
    if (Date.now() - mtimeMs < ttlHours * 3600e3) return readFile(file, "utf8");
  }
  await sleep(Math.max(0, 1200 - (Date.now() - lastPlayOn)));
  lastPlayOn = Date.now();
  const res = await fetch(`https://dota.playon.gg${p}`, { headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`PlayOn ${p}: HTTP ${res.status}`);
  const html = await res.text();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, html);
  return html;
}

let lastOD = 0, odCalls = 0, odLeft = Infinity; // odLeft: calls left today, as OpenDota last said
async function opendota(p, method = "GET", tries = 6) {
  // A past season is ~500 games: near the daily limit, its sync waits for the reset (midnight UTC).
  if (PAST && odLeft <= 10) {
    const wait = 86400e3 - (Date.now() % 86400e3) + 120e3, until = Date.now() + wait;
    console.log(`  OpenDota's daily limit is used up; carrying on at ${new Date(until).toISOString().slice(0, 16)}Z`);
    while (Date.now() < until) await sleep(Math.min(60e3, until - Date.now()));
    odLeft = Infinity;
  }
  // 429s: wait what OpenDota asks (Retry-After) or 30s, 60s, ... up to 2 min, six times
  // (about 9 minutes in all). The scheduled sync runs on shared GitHub runners, whose IPs
  // other OpenDota users share, so a burst of 429s there isn't this script's own pace.
  for (let attempt = 0; attempt < tries; attempt++) {
    await sleep(Math.max(0, 1100 - (Date.now() - lastOD))); // free tier: 60/min
    lastOD = Date.now();
    odCalls++;
    // A dropped connection (ECONNRESET, "terminated") is a hiccup like a 5xx: retry it too.
    const res = await fetch(`https://api.opendota.com/api${p}`, { method, headers: { "user-agent": UA } })
      .catch((e) => { if (attempt === tries - 1) throw e; return { status: 599, error: e }; });
    const left = res.headers?.get("x-rate-limit-remaining-day");
    if (left != null) odLeft = Number(left);
    if (res.status === 429) {
      const after = Number(res.headers.get("retry-after"));
      const wait = Math.min(120e3, after > 0 ? after * 1000 : 30e3 * (attempt + 1));
      console.log(`  OpenDota rate limit on ${p}; waiting ${Math.round(wait / 1000)}s`);
      await sleep(wait);
      continue;
    }
    // 5xx: OpenDota's own hiccups, gone on a retry. One used to fail the whole division.
    if (res.status >= 500 && attempt < tries - 1) {
      const wait = 10e3 * (attempt + 1);
      console.log(`  OpenDota HTTP ${res.status} on ${p}; retrying in ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`OpenDota ${p}: HTTP ${res.status}`);
    return res.json();
  }
  throw new Error(`OpenDota ${p}: rate limited`);
}

// Match details never change once OpenDota has parsed the replay: cache those forever.
// Before that the response has no per-minute, ward or kill-log data, so an unparsed copy
// is refetched every run (and a parse requested) instead of being frozen in the cache.
const isParsed = (d) => Array.isArray(d.radiant_gold_adv) || d.od_data?.has_parsed === true;
async function matchDetail(id) {
  const file = path.join(CACHE, "opendota", `match_${id}.json`);
  if (existsSync(file)) {
    const cached = JSON.parse(await readFile(file, "utf8"));
    if (isParsed(cached) || PAST) return cached;
  }
  const d = await opendota(`/matches/${id}`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(d));
  // A past season's replays are long expired: no parse request.
  if (!isParsed(d) && !PAST) {
    console.log(`  match ${id} not parsed by OpenDota yet; requested a parse, rerun later`);
    await opendota(`/request/${id}`, "POST").catch((e) => console.log(`  parse request failed: ${e.message}`));
  }
  return d;
}

// ---------- PlayOn parsing ----------

function parseSeason(html) {
  const title = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "");
  const teams = new Map();
  for (const m of html.matchAll(/href="\/teams\/(\d+)"[^>]*>([^<]+)<\/a>/g)) teams.set(Number(m[1]), decode(m[2]));
  const series = [...new Set([...html.matchAll(/href="\/matches\/(\d+)"/g)].map((m) => Number(m[1])))];
  // Seasons split into divisions have one Participants table per division, headed
  // "Division A" etc. (Champion has none). Other tables share the "Division" heading but
  // aren't divisions: "Ready To Be Scheduled" (Challenger's whole field) and the refund
  // tables ("Division Refund", "Division Refund - Contact Admins"), which hold bye
  // placeholders and withdrawn teams, so those are dropped. Only a single letter is a division.
  const division = new Map(), refund = new Set();
  for (const table of html.split("<table").slice(1)) {
    const head = decode(table.match(/<th colspan=3>\s*Division\s+([^<]+?)\s*<\/th>/)?.[1] ?? "");
    for (const m of table.matchAll(/href="\/teams\/(\d+)"/g)) {
      if (/^Refund\b/i.test(head)) refund.add(Number(m[1]));
      else if (/^[A-Z]$/.test(head)) division.set(Number(m[1]), head);
    }
  }
  for (const id of refund) teams.delete(id);
  return { title, teams, series, division };
}

// Hours a series page is kept: a past season's are settled.
const SERIES_TTL = PAST ? 24 * 30 : 6;
function parseSeries(html, id) {
  const epoch = Number(html.match(/data-epoch-offset='(\d+)'/)?.[1] ?? 0);
  const res = html.slice(html.indexOf("<h4>Results:</h4>"));
  // A side without a link (a team deleted since, "TBD / Bye") has no id, but keeps its place.
  const sides = [...res.matchAll(/<h3>\s*(?:<a href="\/teams\/(\d+)">)?([^<]*)(?:<\/a>)?\s*<\/h3>/g)].slice(0, 2);
  const [home, away] = sides.map((m) => (m[1] ? Number(m[1]) : undefined));
  const scores = [...res.matchAll(/<h4>\s*(\d*)\s*<\/h4>/g)].slice(0, 2).map((m) => (m[1] === "" ? null : Number(m[1])));
  return { id, time: epoch || null, home, away, home_score: scores[0] ?? null, away_score: scores[1] ?? null, names: sides.map((m) => decode(m[2]).trim()) };
}

// Same rules as the drafter's ad2l.py: split on the MAIN roster <li>; nested
// "-alt" entries are that player's smurfs, merged in, not extra people.
function parseRoster(html) {
  const players = [];
  for (const block of html.split('<li class="rosterNameContainer">').slice(1)) {
    const altAt = block.indexOf('<li class="rosterNameContainer rosterNameContainer-alt">');
    const main = altAt >= 0 ? block.slice(0, altAt) : block;
    const acct = main.match(/dotabuff\.com\/players\/(\d+)/);
    if (!acct) continue;
    // PlayOn's own player page (/players/<PlayOn id>) is the link around the name.
    const own = main.match(/href="\/players\/(\d+)"[^>]*>([^<]+)<\/a>/);
    const name = decode(own?.[2] ?? `account ${acct[1]}`);
    const alts = altAt >= 0 ? [...block.slice(altAt).matchAll(/dotabuff\.com\/players\/(\d+)/g)].map((m) => Number(m[1])) : [];
    const rank = main.match(/data-rank="(\d+)"/); // same 0-80 scale as OpenDota rank_tier
    players.push({ name, account_ids: [Number(acct[1]), ...new Set(alts)], playon_id: own ? Number(own[1]) : null, captain: main.includes("(Captain)"), rank_tier: rank ? Number(rank[1]) : null });
  }
  return players;
}

// ---------- a past season (--past): rosters from its games ----------

// Every game OpenDota lists for the season's Dota league (all its divisions); buildGame keeps this
// division's.
const pastGames = { candidates: new Set() };
// A past season's division as PlayOn has it: { teams: Map(id -> name), series, deleted }. A team deleted
// since has no link or name ("TBD / Bye" on its matches), though a bracket page keeps its id. With only
// one such side a night it's one team, kept as "Deleted team" so its games, lineup and bracket spots
// aren't lost (S42 Voyager's champion is one). `extra` in the table: matches PlayOn's bracket doesn't link.
const DELETED = "Deleted team";
// From the table: a side PlayOn left blank, or both teams [home, away] where it has a placeholder ("Winner
// of") (`sides`), and the time of a series PlayOn has on the wrong date (`times`).
function fillSide(x, dv) {
  const t = dv?.sides?.[x.id];
  if (Array.isArray(t)) [x.home, x.away] = t;
  else if (t) { if (x.home == null) x.home = t; else if (x.away == null) x.away = t; }
  if (dv?.times?.[x.id]) x.time = dv.times[x.id];
  if (dv?.bracket && dv.scores?.[x.id]) [x.home_score, x.away_score] = dv.scores[x.id];
  return x;
}
const pastDivisions = new Map();
const pastDivision = (dv) => pastDivisions.get(dv.key) ?? pastDivisions.set(dv.key, (async () => {
  const group = parseSeason(await playon(`/seasons/${dv.playon}`, 24)), html = dv.playoffs ? await playon(`/seasons/${dv.playoffs}`, 24) : "";
  for (const id of dv.drop ?? []) group.teams.delete(id);
  for (const [id, name] of Object.entries(dv.names ?? {})) group.teams.set(Number(id), name);
  const list = [];
  const bracket = dv.bracket ? idsOf(dv.bracket) : [...parseSeason(html).series, ...(dv.extra ?? [])], seeding = new Set();
  for (const id of new Set([...group.series, ...bracket])) {
    const { names, ...x } = fillSide(parseSeries(await playon(`/matches/${id}`, SERIES_TTL), id), dv);
    // S35 and older: a round 1 that only sorted the seeds isn't a series (past-brackets.js).
    if (dv.bracket && bracket.includes(id) && isSeeding(dv.bracket, x)) { seeding.add(id); continue; }
    // A bracket can name another season's team of the same name: the division's own stands in.
    const own = (t, name) => (group.teams.has(t) || t === 9e6 + dv.playon ? t : [...group.teams].filter(([, n]) => n.trim() === name).map(([k]) => k)[0] ?? null);
    list.push({ ...x, home: own(x.home, names[0]), away: own(x.away, names[1]), lost: (x.home == null) !== (x.away == null) && !dv.byes?.includes(id) });
  }
  const lost = list.filter((x) => x.lost && x.time && (x.home_score || x.away_score)), nights = new Set(lost.map((x) => Math.round(x.time / 86400)));
  let deleted = dv.deleted ?? null;
  if (deleted) {
    group.teams.set(deleted, dv.names?.[deleted] ?? DELETED);
    for (const x of list) if (lost.includes(x)) x[x.home == null ? "home" : "away"] = deleted;
  } else if (lost.length > 1 && nights.size === lost.length) {
    const ids = [...html.matchAll(/data-participant-id="(\d+)"\s*>\s*<span class="team">(?:&nbsp;|\s)*<\/span>/g)].map((m) => Number(m[1])).filter((t) => !group.teams.has(t));
    deleted = ids[0] ?? 9e6 + dv.playon;
    group.teams.set(deleted, DELETED);
    for (const x of list) if (x.lost) { if (x.home == null) x.home = deleted; else x.away = deleted; }
  }
  return { teams: group.teams, series: list, deleted, seeding };
})()).get(dv.key);
// Which team each side of a game was, for the whole season: Map(match id -> [radiant team, dire team]).
let pastSides = new Map();
// PlayOn shows only today's rosters, so who played for whom that season is worked out from its games,
// every division at once (season-teams.js). Today's rosters still give names, PlayOn ids and smurfs. A
// team with no games found keeps today's roster.
async function pastRosters(teams) {
  const ids = await opendota(`/leagues/${LEAGUE_ID}/matchIds`);
  const early = PAST.early ? (await opendota(`/leagues/${PAST.early[0]}/matchIds`)).filter((id) => Number(id) >= PAST.early[1]) : [];
  const details = [];
  const take = async (id) => {
    pastGames.candidates.add(id);
    const d = await matchDetail(id).catch((e) => (console.log(`  match ${id}: ${e.message}`), null));
    if (inLeague(d) && d.players?.length === 10 && !d.players.every((p) => !p.kills && !p.deaths && !p.assists)) details.push(d);
  };
  for (const id of ids) await take(id);
  console.log(`  ${ids.length} games in league ${LEAGUE_ID}, ${details.length} with lineups`);
  for (const id of early) await take(id);
  if (early.length) console.log(`  ${early.length} games on league ${PAST.early[0]}'s ticket`);
  if (ids.length === LIST_MAX) {
    const had = details.length;
    for (const id of await cutGames(details)) await take(id);
    console.log(`  the list stops at ${LIST_MAX}: ${details.length - had} earlier games from the players' own histories`);
  }
  // A lobby abandoned and played again stays on OpenDota, running on until it times out: the same players
  // are in the next game before it ends. Not a game of the series (S36 Champion's kerchoo v WSS.Hellbears).
  for (const id of abandoned(details)) {
    console.log(`  match ${id}: abandoned and played again, left out`);
    pastGames.candidates.delete(id);
    details.splice(details.findIndex((d) => d.match_id === id), 1);
  }
  // Every division's teams and series that season, this one's included.
  const all = { teams: [], series: [] };
  for (const dv of PAST_SEASONS.filter((x) => x.season === PAST.season)) {
    const dvn = await pastDivision(dv);
    for (const [id, name] of dvn.teams) all.teams.push({ id, name, division: dv.key, roster: id === dvn.deleted ? [] : parseRoster(await playon(`/teams/${id}`, 72)) });
    all.series.push(...dvn.series);
  }
  const today = new Map(), mainOf = new Map();
  for (const t of all.teams) for (const p of t.roster) { if (!today.has(p.account_ids[0])) today.set(p.account_ids[0], p); for (const a of p.account_ids) mainOf.set(a, p.account_ids[0]); }
  const main = (a) => mainOf.get(a) ?? a;
  const lineup = (d, rad) => d.players.filter((p) => p.isRadiant === rad && p.account_id).map((p) => main(p.account_id));
  const { sides, found } = seasonTeams({
    games: details.map((d) => ({ id: d.match_id, time: d.start_time, win: d.radiant_win ? 0 : 1, sides: [lineup(d, true), lineup(d, false)] })),
    series: all.series,
    teams: all.teams.map((t) => ({ id: t.id, division: t.division, players: t.roster.map((p) => p.account_ids[0]) })),
  });
  pastSides = sides;
  console.log(`  season: ${found.size} of ${all.teams.length} teams found, ${sides.size} of ${details.length} games theirs`);
  const shown = (n) => (/[\p{L}\p{N}\p{P}\p{S}]/u.test(n ?? "") ? n : null); // a name of one unprintable character isn't one
  const played = new Map(); // team -> Map(main account -> { n, last, rank, persona })
  for (const d of details) for (const [i, team] of (sides.get(d.match_id) ?? []).entries()) for (const p of d.players) {
    if (p.isRadiant !== (i === 0) || !p.account_id) continue;
    const m = played.get(team) ?? played.set(team, new Map()).get(team), a = main(p.account_id);
    const e = m.get(a) ?? m.set(a, { n: 0, last: 0 }).get(a);
    e.n++;
    if (d.start_time >= e.last) { e.last = d.start_time; e.rank = p.rank_tier ?? e.rank ?? null; e.persona = shown(p.personaname) ?? e.persona; }
  }
  // Within a division a player belongs to the team they played most for. A roster spot takes a quarter
  // of the team's games (at most 3); fewer is a stand-in, who still shows in those games, labelled.
  const most = new Map(), gamesOf = new Map();
  for (const t of teams) {
    const m = played.get(t.id) ?? new Map();
    gamesOf.set(t.id, Math.round([...m.values()].reduce((n, e) => n + e.n, 0) / 5));
    for (const [a, e] of m) if (e.n > (most.get(a)?.n ?? 0)) most.set(a, { team: t.id, n: e.n });
  }
  for (const t of teams) {
    const need = Math.min(3, Math.ceil(gamesOf.get(t.id) / 4));
    const mine = [...(played.get(t.id) ?? [])].filter(([a, e]) => most.get(a).team === t.id && e.n >= need).sort((x, y) => y[1].n - x[1].n);
    if (!mine.length) { console.log(`  ${t.name}: no games found; today's PlayOn roster kept`); continue; }
    const wasHere = new Set(t.players.map((p) => p.account_ids[0]));
    t.players = mine.map(([a, e]) => {
      const p = today.get(a);
      return { name: shown(p?.name) ?? e.persona ?? `account ${a}`, account_ids: p?.account_ids ?? [a], playon_id: p?.playon_id ?? null, captain: !!p?.captain && wasHere.has(a), rank_tier: e.rank ?? p?.rank_tier ?? null };
    });
  }
  console.log(`  rosters from games: ${teams.reduce((n, t) => n + t.players.length, 0)} players on ${teams.filter((t) => played.has(t.id)).length} of ${teams.length} teams`);
  // PlayOn's odd names for a bye week ("Bye", "Winner of"): a team nobody played for that never
  // scored. Named as one, so the table and bracket leave it out (lib/playoffs.js isBye).
  for (const t of teams.filter((t) => !played.has(t.id) && /^(bye|winner of\b.*)$/i.test(t.name.trim()))) {
    const own = all.series.filter((x) => x.home === t.id || x.away === t.id);
    if (!own.length || own.some((x) => (x.home === t.id ? x.home_score : x.away_score))) continue;
    console.log(`  ${t.name}: a bye under another name`);
    t.name = "Bye Week"; season.teams.set(t.id, t.name);
  }
  if (process.argv.includes("--check")) await checkPast(teams, details);
}
// For S39 and S40 OpenDota lists exactly 500 games, the newest, so the first week is cut off. Two players
// of each lineup are asked for their practice lobbies from before the list starts. Kept on disk: the
// season's other divisions need the same ones.
const LIST_MAX = 500;
async function cutGames(details) {
  const file = path.join(CACHE, "opendota", `past_cut_${LEAGUE_ID}.json`);
  if (existsSync(file)) return JSON.parse(await readFile(file, "utf8"));
  const start = Math.min(...details.map((d) => d.start_time)), from = start - 21 * 86400;
  const { lineups } = lineupsOf(details.map((d) => ({ id: d.match_id, time: d.start_time, sides: [true, false].map((r) => d.players.filter((p) => p.isRadiant === r && p.account_id).map((p) => p.account_id)) })));
  const ask = new Set(lineups.filter((l) => l.games >= 3).flatMap((l) => [...l.players].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([p]) => p)));
  const found = new Set();
  let failed = 0;
  for (const a of ask) {
    const rows = await opendota(`/players/${a}/matches?lobby_type=1&significant=0&project=start_time`).catch((e) => (failed++, console.log(`  ${a}: ${e.message}`), []));
    for (const r of rows) if (r.start_time >= from && r.start_time < start) found.add(r.match_id);
  }
  const out = [...found].sort();
  if (!failed) { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, JSON.stringify(out)); }
  return out;
}
// --check: how this compares with the file already there, writing nothing.
async function checkPast(teams, details) {
  const old = JSON.parse(await readFile(OUT, "utf8")), was = new Map(old.games.map((g) => [g.match_id, [g.team_a_id, g.team_b_id]]));
  const name = (id) => old.teams.find((t) => t.id === id)?.name ?? teams.find((t) => t.id === id)?.name ?? id, own = new Set(teams.map((t) => t.id));
  const tell = (d, x) => `${new Date(d.start_time * 1000).toISOString().slice(0, 10)} ${x ? x.map(name).join(" v ") : "not a game of theirs"}`;
  let same = 0; const diff = [], gone = [], added = [];
  for (const d of details) {
    const a = was.get(d.match_id), b = pastSides.get(d.match_id), mine = b && own.has(b[0]) && own.has(b[1]) ? b : null;
    if (a && mine && String(a) === String(mine)) same++;
    else if (a && mine) diff.push(`${tell(d, a)} -> ${mine.map(name).join(" v ")}`);
    else if (a) gone.push(tell(d, a)); else if (mine) added.push(tell(d, mine));
  }
  console.log(`CHECK ${DIV.key}: ${same} same, ${diff.length} different, ${gone.length} gone, ${added.length} new`);
  for (const [k, l] of [["different", diff], ["gone", gone], ["new", added]]) for (const x of l) console.log(`   ${k}: ${x}`);
  process.exit(0);
}

// ---------- a past mini (--mini): rosters from its auction, series from its games ----------

// Filled by miniTeams: the mini's candidate games and the series made from them.
const miniGames = { candidates: new Set(), series: [] };
async function miniTeams() {
  const file = path.join(CACHE, "minis", `auction_${MINI.auction}.json`);
  if (!existsSync(file)) {
    // A generic user agent: no contact address goes to playerbase.fun.
    const res = await fetch(`https://ad2l.api.playerbase.fun/api/auctions/${MINI.auction}/state/?format=json`, { headers: { "user-agent": "dota-scrim-league/0.1" } });
    if (!res.ok) throw new Error(`auction ${MINI.auction}: HTTP ${res.status}`);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, await res.text());
  }
  const s = JSON.parse(await readFile(file, "utf8"));
  const lots = new Map(s.lots.map((l) => [l.id, l]));
  // Team id: the captain's bidder id in the auction. Captain first, then buys, dearest first.
  const teams = s.bidders.filter((b) => b.is_captain).map((b) => ({
    id: b.id, name: `Team ${b.name}`, captainName: b.name, budget: b.purse + s.sales.filter((x) => x.bidder === b.id).reduce((t, x) => t + x.amount, 0),
    players: s.sales.filter((x) => x.bidder === b.id).sort((x, y) => y.amount - x.amount).map((x) => {
      const l = lots.get(x.lot), a = l.custom_lot_attributes ?? {};
      // rank_tier: set from the games below (the auction's own `rank` is 11 for everyone).
      return { name: l.name, account_ids: [Number(a.steam_id)], playon_id: null, captain: false, rank_tier: null, price: x.amount };
    }),
  }));
  const teamOf = new Map(teams.flatMap((t) => t.players.map((p) => [p.account_ids[0], t.id])));
  // The current mini's named captains (the admins' sheet, scripts/sync/mini-signups.js) by draft money,
  // where no two share a budget.
  const signedCaptain = new Map();
  if (MINI.key === NEXT_MINI.key) {
    const su = JSON.parse(await readFile(path.join(ROOT, "public", "data", "winter-mini-signups.json"), "utf8").catch(() => "{}"));
    const named = (su.players ?? []).filter((p) => p.named && p.budget != null);
    for (const p of named) if (named.filter((q) => q.budget === p.budget).length === 1) signedCaptain.set(p.budget, p);
  }

  // Candidates: each drafted player's practice lobbies in the 60 days from the auction that 3+
  // drafted players were in (a league game has close to 10). Past lists never change: cached for good.
  // A mini still being played (its window not over) re-reads lists older than 6 hours (20 minutes for the current one). With no Dota
  // league yet (league: null) none of its games can be told apart, so none are looked for.
  const from = Date.parse(`${MINI.drafted}T00:00:00Z`) / 1000 - 2 * 86400, to = from + 62 * 86400;
  // The current mini (NEXT_MINI) re-reads them after 20 minutes, so a game played since the last run
  // shows up on its night instead of hours later.
  const keep = MINI.key === NEXT_MINI.key ? 20 * 60e3 : 6 * 3600e3;
  const fresh = (f) => to * 1000 < Date.now() || Date.now() - statSync(f).mtimeMs < keep;
  const seen = new Map();
  for (const acct of MINI.league == null ? [] : teamOf.keys()) {
    const lf = path.join(CACHE, "minis", `lobbies_${acct}.json`);
    let rows;
    if (existsSync(lf) && fresh(lf)) rows = JSON.parse(await readFile(lf, "utf8"));
    else {
      rows = await opendota(`/players/${acct}/matches?lobby_type=1`).catch((e) => (console.log(`  ${acct}: ${e.message}; skipped`), null));
      if (rows) { await mkdir(path.dirname(lf), { recursive: true }); await writeFile(lf, JSON.stringify(rows)); }
    }
    for (const r of Array.isArray(rows) ? rows : []) if (r.start_time >= from && r.start_time < to) seen.set(r.match_id, (seen.get(r.match_id) ?? 0) + 1);
  }
  const league = [];
  for (const [id, n] of seen) {
    if (n < 3) continue;
    miniGames.candidates.add(id);
    const d = await matchDetail(id).catch((e) => (console.log(`  match ${id}: ${e.message}`), null));
    if (d?.leagueid === LEAGUE_ID && d.players?.length === 10) league.push(d);
  }

  // Each player's medal as OpenDota records it in their mini games (latest game that has one).
  const medal = new Map();
  for (const d of [...league].sort((a, b) => a.start_time - b.start_time)) for (const p of d.players) if (p.account_id && p.rank_tier) medal.set(p.account_id, p.rank_tier);
  for (const t of teams) for (const p of t.players) p.rank_tier = medal.get(p.account_ids[0]) ?? null;
  // A side is a team's when 3+ of its drafted players are on it. The captain (named in the auction
  // but with no account) is the account that's on the team's side in most of its games without
  // being one of its buys.
  const sideOf = (d, radiant) => {
    const c = new Map();
    for (const p of d.players) if (p.isRadiant === radiant && teamOf.has(p.account_id)) c.set(teamOf.get(p.account_id), (c.get(teamOf.get(p.account_id)) ?? 0) + 1);
    const [t, n] = [...c].sort((a, b) => b[1] - a[1])[0] ?? [];
    return n >= 3 ? t : null;
  };
  for (const t of teams) {
    const votes = new Map();
    let played = 0;
    for (const d of league) for (const rad of [true, false]) {
      if (sideOf(d, rad) !== t.id) continue;
      played++;
      for (const p of d.players) if (p.isRadiant === rad && p.account_id && teamOf.get(p.account_id) !== t.id) votes.set(p.account_id, { n: (votes.get(p.account_id)?.n ?? 0) + 1, rank: p.rank_tier ?? null });
    }
    const [acct, v] = [...votes].sort((a, b) => b[1].n - a[1].n)[0] ?? [];
    // Captain first in the roster. No account found: listed by name only, never matched in games.
    if (signedCaptain.has(t.budget)) {
      // The current mini: the sign-up captain whose draft money is this team's (what's left plus
      // what was spent). Each budget is one captain's. Ahead of the vote below, which a stand-in
      // who played most of the team's games could win.
      const c = signedCaptain.get(t.budget), id = Number(c.account_id);
      t.players.unshift({ name: t.captainName, account_ids: [id], playon_id: null, captain: true, rank_tier: medal.get(id) ?? null, price: null });
      teamOf.set(id, t.id);
    } else if (acct && v.n >= Math.max(2, played / 2)) {
      t.players.unshift({ name: t.captainName, account_ids: [acct], playon_id: null, captain: true, rank_tier: v.rank, price: null });
      teamOf.set(acct, t.id);
    } else {
      console.log(`  ${t.name}: captain's account not found (${played} sides played)`);
      t.players.unshift({ name: t.captainName, account_ids: [0], playon_id: null, captain: true, rank_tier: null, price: null });
    }
    delete t.budget;
    delete t.captainName;
  }

  // Series: games between the same two teams, each within 2 hours of the one before (a Bo3's games).
  // A rematch later the same night (a group decider) is a series of its own. A restarted lobby
  // (every player 0/0/0) is no game, so it starts no series.
  const bySeries = new Map(), all = [];
  for (const d of league.sort((a, b) => a.start_time - b.start_time)) {
    if (d.players.every((p) => !p.kills && !p.deaths && !p.assists)) continue;
    const a = sideOf(d, true), b = sideOf(d, false);
    if (a == null || b == null || a === b) continue;
    const k = `${Math.min(a, b)}-${Math.max(a, b)}`, open = bySeries.get(k);
    if (open && d.start_time - open.last <= 2 * 3600) { open.last = d.start_time; continue; }
    const s = { id: d.match_id, time: d.start_time, home: a, away: b, home_score: null, away_score: null, last: d.start_time };
    bySeries.set(k, s);
    all.push(s);
  }
  miniGames.series = all.map(({ last, ...s }) => s);
  console.log(`  auction: ${teams.length} teams; ${seen.size} lobby games in the window, ${miniGames.candidates.size} with 3+ drafted players, ${league.length} in league ${LEAGUE_ID}, ${miniGames.series.length} series`);

  // The whole auction for the mini's Draft tab (pages/auction.js, lib/auction.js), in its own file
  // so only that tab loads it: every captain (team id = bidder id) with what they had left, every
  // player put up (who nominated them and when, MMR, their 1-5 rating for each position, their own
  // blurb, who bought them and for how much) and every bid, flat [lot, team, amount, unix, all-in].
  const unix = (iso) => (iso ? Math.round(Date.parse(iso) / 1000) : null);
  const sale = new Map(s.sales.map((x) => [x.lot, x]));
  const auctionOut = {
    auction: MINI.auction, name: s.auction.name, closed: unix(s.auction.updated), max_buys: s.auction.max_sales_per_bidder,
    captains: s.bidders.filter((b) => b.is_captain).map((b) => ({ team: b.id, name: b.name, account_id: teams.find((t) => t.id === b.id)?.players[0].account_ids[0] || null, left: b.purse })),
    lots: s.lots.map((l) => {
      const a = l.custom_lot_attributes ?? {}, x = sale.get(l.id);
      return {
        id: l.id, name: l.name, account_id: Number(a.steam_id) || null, mmr: a.mmr ?? null,
        pos: [1, 2, 3, 4, 5].map((p) => a[`pos_${p}`] ?? null), blurb: (l.description ?? "").trim() || null,
        nominated_by: l.nominator ?? null, nominated_at: unix(l.time_nominated),
        sold_to: x?.bidder ?? null, price: x?.amount ?? null, sold_at: unix(x?.created),
      };
    }).sort((a, b) => (a.nominated_at ?? 0) - (b.nominated_at ?? 0)),
    bids: s.bids.map((b) => [b.lot, b.bidder, b.amount, unix(b.created), b.is_all_in ? 1 : 0]).sort((a, b) => a[3] - b[3]),
  };
  await writeFile(OUT.replace(/\.json$/, "-auction.json"), JSON.stringify(auctionOut));
  return teams;
}

// ---------- build ----------

console.log(MINI ? `${MINI.name}: auction ${MINI.auction}, Dota league ${LEAGUE_ID}` : `PlayOn season ${SEASON_ID}, Dota league ${LEAGUE_ID}`);
// Season pages are always fetched fresh (one request each): they're where a newly posted bracket
// and its series first show up, and a cached copy hid S48's brackets for a whole run.
const seasonHtml = MINI ? "" : await playon(`/seasons/${SEASON_ID}`, 0);
const season = MINI ? { title: MINI.name, teams: new Map(), series: [], division: new Map() } : parseSeason(seasonHtml);
if (!MINI) console.log(`  ${season.title}: ${season.teams.size} teams, ${season.series.length} series`);
// PlayOn posts a division's bracket as its own season, "<season name> Playoffs" in the site's
// League menu (S48 Explorer: 670, its playoffs 678). Its series are this division's postseason.
// A season of two leagues has one each: "S48 Heroic/Aegis League" -> Heroic and Aegis Playoffs.
const seasonName = season.title.replace(/\s+-\s+Amateur Dota 2 League.*$/i, "").trim();
const [, pre = "", names = seasonName, post = ""] = seasonName.match(/^(.*?\s)?(\S+\/\S+)(\s.*)?$/) ?? [];
const playoffNames = names.split("/").map((n) => `${pre}${n}${post} Playoffs`);
const menu = [...seasonHtml.matchAll(/href="\/seasons\/(\d+)"[^>]*>\s*([^<]+?)\s*<\/a>/g)].map((m) => [Number(m[1]), decode(m[2])]);
// A past season's bracket isn't in today's menu: its id is in the table (lib/seasons-past.js).
if (PAST?.playoffs) menu.push([PAST.playoffs, playoffNames[0]]);
// Group-stage series: those on the division's own season page (a past season's are all played, so
// where the group stage ends comes from them, not from SEASON).
const groupIds = new Set(season.series);
for (const [playoffsId, name] of menu.filter(([, n]) => playoffNames.includes(n))) {
  const po = parseSeason(await playon(`/seasons/${playoffsId}`, 0));
  const added = po.series.filter((id) => !season.series.includes(id));
  season.series.push(...added);
  console.log(`  ${name} (season ${playoffsId}): ${added.length} bracket series`);
}

if (PAST?.bracket) { const out = new Set(replacedOf(PAST.bracket)); season.series = season.series.filter((id) => !out.has(id)); }
const past = PAST ? await pastDivision(PAST) : null;
for (const id of PAST?.drop ?? []) season.teams.delete(id);
for (const [id, name] of Object.entries(PAST?.names ?? {})) season.teams.set(Number(id), name);
if (past?.deleted) { season.teams.set(past.deleted, PAST.names?.[past.deleted] ?? DELETED); console.log(`  a deleted team, kept as ${past.deleted}`); }
for (const id of PAST?.bracket ? idsOf(PAST.bracket) : PAST?.extra ?? []) if (!season.series.includes(id)) season.series.push(id);
const teams = MINI ? await miniTeams() : [];
for (const [id, name] of season.teams) {
  if (id === past?.deleted) { teams.push({ id, name, players: [] }); continue; }
  const roster = parseRoster(await playon(`/teams/${id}`, 72));
  teams.push({ id, name, ...(season.division.has(id) && { division: season.division.get(id) }), players: roster });
}
// Current rank from OpenDota (the main account's Steam profile); PlayOn's lags, often by a
// medal or more. Kept PlayOn's when OpenDota has none or the call fails. Cached 11 hours so
// the twice-daily runs each refresh it but Thursday night's back-to-back runs don't.
async function odRank(acct) {
  const file = path.join(CACHE, "opendota", `player_${acct}.json`);
  if (existsSync(file)) {
    const { mtimeMs } = await import("node:fs").then((fs) => fs.statSync(file));
    if (Date.now() - mtimeMs < 11 * 3600e3) return JSON.parse(await readFile(file, "utf8")).rank_tier ?? null;
  }
  const p = await opendota(`/players/${acct}`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ rank_tier: p.rank_tier ?? null }));
  return p.rank_tier ?? null;
}
let rankChanged = 0;
for (const t of FROZEN ? [] : teams) for (const p of t.players) {
  const r = await odRank(p.account_ids[0]).catch((e) => (console.log(`  rank for ${p.name}: ${e.message}`), null));
  if (r != null && r !== p.rank_tier) { rankChanged++; p.rank_tier = r; }
}
console.log(`  ranks: ${rankChanged} differ from PlayOn, OpenDota's used`);
const owner = new Map(); // account id -> { team, player name }
// `main` is the player's main account: smurf games count for the same person.
for (const t of teams) for (const p of t.players) for (const a of p.account_ids) owner.set(a, { team: t.id, name: p.name, main: p.account_ids[0], rank_tier: p.rank_tier });
console.log(`  rosters: ${teams.reduce((s, t) => s + t.players.length, 0)} players, ${owner.size} accounts incl. smurfs`);

const series = MINI ? [...miniGames.series] : [];
for (const id of season.series) {
  // Played series don't change; unplayed ones are re-checked.
  const { names, ...s } = fillSide(parseSeries(await playon(`/matches/${id}`, SERIES_TTL), id), PAST);
  if (past?.seeding.has(id)) continue;
  if (past?.deleted && (s.home == null) !== (s.away == null) && (!PAST.deleted || (!PAST.byes?.includes(id) && (s.home_score || s.away_score)))) s[s.home == null ? "home" : "away"] = past.deleted;
  // A bracket can name another season's team of the same name (S48 Heroic: Josh A. Chaos as
  // 14899, its S46 entry, not 15034): the division's own team by that exact name stands in.
  ["home", "away"].forEach((side, i) => {
    if (season.teams.has(s[side]) || !names[i]) return;
    const same = [...season.teams].filter(([, n]) => n.trim() === names[i]);
    if (same.length !== 1) return;
    console.log(`  series ${id}: ${names[i]} is team ${s[side]} on PlayOn, read as this season's ${same[0][0]}`);
    s[side] = same[0][0];
  });
  // "TBD / Bye vs TBD / Bye" placeholders (no team links) aren't series between two teams.
  if (!season.teams.has(s.home) || !season.teams.has(s.away)) { console.log(`  skipping series ${id}: not two division teams${PAST ? ` (${names.join(" v ")}, ${s.home_score}–${s.away_score}, ${new Date((s.time ?? 0) * 1000).toISOString().slice(0, 10)})` : ""}`); continue; }
  // A bye is a 1–0 forfeit win, but PlayOn shows 0–0 until an admin enters it, which can take
  // days (the team drops a point meanwhile). Once its night has passed, score it 1–0 ourselves;
  // a score PlayOn does enter is kept as it is.
  const isBye = (t) => /\bbye week\b/i.test(season.teams.get(t) ?? "");
  if (PAST && isBye(s.home) && isBye(s.away)) { console.log(`  skipping series ${id}: two byes`); continue; }
  if (s.time && s.time < Date.now() / 1000 && !s.home_score && !s.away_score && isBye(s.home) !== isBye(s.away)) {
    [s.home_score, s.away_score] = isBye(s.home) ? [0, 1] : [1, 0];
    console.log(`  series ${id}: bye with no score on PlayOn, counted 1–0`);
  }
  // A made-up bye score (S45 Warrior's playoff bye is 69–0 on PlayOn) counts 1–0 too, and so does a made-up
  // forfeit between two teams (S39 Voyager's upper final is 5–2, with no games): 1–0 to the side PlayOn has ahead.
  if (PAST && Math.max(s.home_score ?? 0, s.away_score ?? 0) > 3 && (isBye(s.home) !== isBye(s.away) || s.home_score !== s.away_score)) {
    console.log(`  series ${id}: ${isBye(s.home) !== isBye(s.away) ? "bye" : "forfeit"} entered ${s.home_score}–${s.away_score} on PlayOn, counted 1–0`);
    [s.home_score, s.away_score] = isBye(s.home) !== isBye(s.away) ? (isBye(s.home) ? [0, 1] : [1, 0]) : s.home_score > s.away_score ? [1, 0] : [0, 1];
  }
  series.push(s);
}
series.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
// A past season is over: each series says whether it was postseason (lib/divisions.js isPostseason
// reads it before SEASON's dates). Its best-of is set below, once scores are filled in.
const regularEnd = PAST ? Math.max(...series.filter((s) => groupIds.has(s.id)).map((s) => s.time ?? 0)) + 86400 : null;
if (PAST) for (const s of series) s.post = !groupIds.has(s.id);
// Playoff series PlayOn lost with a deleted team (the table's `made`), read off the games and the bracket.
if (PAST) for (const x of PAST.made ?? []) series.push({ ...x, best_of: 3, post: true });
if (PAST) {
  await pastRosters(teams);
  owner.clear();
  for (const t of teams) for (const p of t.players) for (const a of p.account_ids) owner.set(a, { team: t.id, name: p.name, main: p.account_ids[0], rank_tier: p.rank_tier });
}
const firstSeries = series.find((s) => s.time)?.time ?? Math.floor(Date.now() / 1000) - 90 * 86400;
const days = Math.ceil((Date.now() / 1000 - firstSeries) / 86400) + 10;
console.log(`  series: ${series.filter((s) => (s.home_score ?? 0) + (s.away_score ?? 0) > 0).length} played of ${series.length}; searching the last ${days} days`);

// One call per rostered account (smurfs included) for every game in the last HISTORY_DAYS:
// practice lobbies (lobby_type 1) since the season began are candidate league games; public
// and ranked games (0, 7) in the last PUB_DAYS are that player's recent pubs, used for pub form
// and draft predictions. Every game is also the draft model's history (lib/cmdraft.js): its
// records reach back about 390 days (90-day half-life, cut below 5%), and farm and lane say
// what position each game was played at. Same one call; the extra fields are projected.
const PUB_DAYS = 30;
const HISTORY_DAYS = 390;
const PROJECT = ["hero_id", "kills", "deaths", "assists", "last_hits", "gold_per_min", "hero_healing", "lane_role", "average_rank"].map((f) => `&project=${f}`).join("");
// Each account's list is kept on disk for 2 hours, so a run that dies partway (OpenDota errors)
// and is run again picks up where it stopped instead of walking every account again.
// fresh: skip the 2-hour cache (a team playing tonight: its newest game must show up next run).
async function playerMatches(acct, date, fresh = false) {
  const file = path.join(CACHE, "opendota", `matches_${acct}.json`);
  if (!fresh && existsSync(file) && Date.now() - statSync(file).mtimeMs < 2 * 3600e3) {
    const kept = JSON.parse(await readFile(file, "utf8"));
    if (kept.date >= date) return kept.rows;
  }
  const rows = await opendota(`/players/${acct}/matches?date=${date}${PROJECT}`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ date, rows }));
  return rows;
}
const candidates = new Set();
const pubRows = new Map(); // main account -> rows
const historyRows = new Map(); // main account -> rows (smurfs merged), for the draft model
const rankedRows = new Map(); // main account -> its own ranked games since the season began (no smurfs), for Wrapped
// Teams with a series in the last 12 hours or the next 2: their match lists are fetched fresh.
const playingNow = new Set(series.filter((s) => s.time && s.time > Date.now() / 1000 - 12 * 3600 && s.time < Date.now() / 1000 + 2 * 3600).flatMap((s) => [s.home, s.away]));
for (const [acct, o] of ONLY || FROZEN ? [] : owner) {
  // OpenDota can 500 on a long history for a busy account: fall back to the season window (its
  // league games and pubs still count; the draft history is shorter this run), then to skipping it.
  const rows = await playerMatches(acct, Math.max(days, PUB_DAYS, HISTORY_DAYS), playingNow.has(o.team))
    .catch((e) => (console.log(`  ${acct}: ${e.message}; retrying with the last ${Math.max(days, PUB_DAYS)} days`),
      playerMatches(acct, Math.max(days, PUB_DAYS))))
    .catch((e) => (console.log(`  ${acct}: ${e.message}; skipped this run`), []));
  const hist = historyRows.get(o.main) ?? historyRows.set(o.main, []).get(o.main);
  for (const r of rows) if (r.hero_id && r.start_time) hist.push(r);
  if (acct === o.main) rankedRows.set(acct, rows.filter((r) => r.lobby_type === 7 && r.start_time >= firstSeries));
  for (const r of rows) {
    if (r.lobby_type === 1 && r.start_time < Date.now() / 1000 - days * 86400) continue;
    if (r.lobby_type === 1) candidates.add(r.match_id);
    else if ((r.lobby_type === 0 || r.lobby_type === 7) && r.start_time > Date.now() / 1000 - PUB_DAYS * 86400 && r.duration >= 600) {
      const list = pubRows.get(o.main) ?? [];
      list.push(r);
      pubRows.set(o.main, list);
    }
  }
}
// Misticketed games are checked even if no rostered account's history lists them; buildGame
// still drops them for divisions whose rosters didn't play them.
for (const id of FROZEN ? [] : SEASON.misticketed ?? []) candidates.add(id);
for (const id of miniGames.candidates) candidates.add(id);
for (const id of pastGames.candidates) candidates.add(id);
console.log(`  ${candidates.size} candidate practice-lobby games; pubs for ${pubRows.size} players`);

// All-time hero totals per player (main account, smurfs merged): games and wins on each hero in
// pubs (lobby types 0 and 7) and in practice lobbies (1: every amateur league game, AD2L or
// not, plus scrims and inhouses; OpenDota can't tell those apart per player). Three calls per
// account, cached TOTALS_DAYS; at most TOTALS_PER_RUN accounts are refreshed a run (missing
// first, then oldest) so a run stays about a minute longer, and the rest use their cached copy.
// A failed call leaves a .tried stamp, and that account waits TOTALS_RETRY_DAYS before trying
// again, so accounts OpenDota keeps refusing can't take every slot on every run.
const TOTALS_DAYS = 7, TOTALS_RETRY_DAYS = 1, TOTALS_PER_RUN = Number(process.env.TOTALS_PER_RUN) || 18, TOTAL_LOBBIES = [0, 7, 1];
const totalsFile = (acct, lobby) => path.join(CACHE, "opendota", `heroes_${acct}_${lobby}.json`);
const triedFile = (acct, lobby) => `${totalsFile(acct, lobby)}.tried`;
const ageOf = (file) => (existsSync(file) ? Date.now() - statSync(file).mtimeMs : Infinity);
const totalsAge = new Map();
for (const acct of owner.keys()) {
  if (TOTAL_LOBBIES.some((l) => ageOf(triedFile(acct, l)) < TOTALS_RETRY_DAYS * 86400e3)) continue;
  totalsAge.set(acct, Math.max(...TOTAL_LOBBIES.map((l) => ageOf(totalsFile(acct, l)))));
}
const refresh = ONLY || FROZEN ? [] : [...totalsAge].filter(([, age]) => age > TOTALS_DAYS * 86400e3).sort((a, b) => b[1] - a[1]).slice(0, TOTALS_PER_RUN).map(([a]) => a);
for (const acct of refresh) {
  for (const lobby of TOTAL_LOBBIES) {
    const rows = await opendota(`/players/${acct}/heroes?lobby_type=${lobby}`).catch((e) => (console.log(`  hero totals ${acct}/${lobby}: ${e.message}`), null));
    if (!rows) {
      await mkdir(path.dirname(triedFile(acct, lobby)), { recursive: true });
      await writeFile(triedFile(acct, lobby), "");
      continue;
    }
    if (existsSync(triedFile(acct, lobby))) await rm(triedFile(acct, lobby));
    await mkdir(path.dirname(totalsFile(acct, lobby)), { recursive: true });
    await writeFile(totalsFile(acct, lobby), JSON.stringify(rows.filter((r) => r.games > 0).map((r) => [Number(r.hero_id), r.games, r.win])));
  }
}
const totals = new Map(); // main account -> { p: Map(hero id -> [games, wins]), l: Map }
for (const [acct, o] of FROZEN ? [] : owner) {
  const t = totals.get(o.main) ?? totals.set(o.main, { p: new Map(), l: new Map() }).get(o.main);
  for (const lobby of TOTAL_LOBBIES) {
    const file = totalsFile(acct, lobby);
    if (!existsSync(file)) continue;
    const into = lobby === 1 ? t.l : t.p;
    for (const [id, g, w] of JSON.parse(await readFile(file, "utf8"))) { const x = into.get(id) ?? [0, 0]; into.set(id, [x[0] + g, x[1] + w]); }
  }
}
const haveTotals = [...totals.values()].filter((t) => t.p.size || t.l.size).length;
console.log(`  all-time hero totals: ${refresh.length} accounts refreshed, ${haveTotals} of ${totals.size} players have them`);

const heroList = await opendota("/heroes");
const heroes = Object.fromEntries(heroList.map((h) => [h.id, h.localized_name === "Ring Master" ? "Ringmaster" : h.localized_name]));
const heroKeys = Object.fromEntries(heroList.map((h) => [h.id, h.name])); // "npc_dota_hero_…", as the death logs name killers
// Each hero's ranked picks and wins per bracket (Herald 1 … Immortal 8): the draft model's hero
// baselines, which a player's record on a hero is shrunk toward.
const heroStats = ONLY || FROZEN ? [] : await opendota("/heroStats");

const games = [], detail = {};
if (ONLY) await bySeries();
for (const id of [...candidates].sort()) {
  // A match OpenDota won't serve this run is left out (and its parse retried next run), not the
  // whole division. Its cached copy, if any, still counts.
  const g = await buildGame(id).catch((e) => (console.log(`  match ${id}: ${e.message}; left out this run`), null));
  if (g) games.push(g);
}

// One game's entry, or null if it isn't this division's league game. Its purchases and skill
// builds go into `detail`.
async function buildGame(id) {
  const d = await matchDetail(id);
  const misticketed = !FROZEN && (SEASON.misticketed ?? []).includes(Number(id));
  if ((!inLeague(d) && !misticketed) || !Array.isArray(d.players) || d.players.length !== 10) return null;
  // Past the season's end its league ticket can be lent out (lib/divisions.js leagueEnd): not a division game.
  if (!FROZEN && SEASON.leagueEnd && d.start_time >= SEASON.leagueEnd) return null;
  // A remake: lobby made, game never played; every player 0/0/0.
  if (d.players.every((p) => !p.kills && !p.deaths && !p.assists)) return null;
  // Which division team is each side? Majority of its 5 accounts.
  const sideTeam = (radiant) => {
    const counts = {};
    for (const p of d.players.filter((p) => p.isRadiant === radiant)) {
      const o = owner.get(p.account_id);
      if (o) counts[o.team] = (counts[o.team] ?? 0) + 1;
    }
    const [team, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] ?? [];
    return n >= 3 ? Number(team) : null;
  };
  const [rad, dire] = PAST ? pastSides.get(d.match_id) ?? [null, null] : [sideTeam(true), sideTeam(false)];
  if (PAST && !(season.teams.has(rad) && season.teams.has(dire))) return null; // another division's
  if (rad == null || dire == null || rad === dire) return null;
  const teamName = (id) => teams.find((t) => t.id === id).name;
  // Which PlayOn series this game belongs to: same two teams, closest scheduled time, within
  // 4 days. A later game between the same teams (a tiebreaker or playoff match PlayOn hasn't
  // posted) must not fall back to their old series. It takes the announced series' id
  // (lib/divisions.js ANNOUNCED) when one fits, else none.
  const deaths = deathsFrom(d, (id) => heroKeys[id]);
  const DAY4 = 4 * 86400;
  const pairOf = (s) => (s.home === rad && s.away === dire) || (s.home === dire && s.away === rad);
  // A playoff series can be played up to 8 days before PlayOn's time (Champion's Suck my Drama
  // Piranhas v No Immortals: played Oct 16, posted for Oct 23), or delayed up to 6 days after it
  // (Warrior's Rats and Bunnies v 9 to 5 Guys: posted Thu Oct 29, played Mon Nov 2 US). A rematch
  // a week later is 7 days on, so it doesn't fall back to the old series.
  const near = (s) => (s.time ?? 0) - d.start_time < (isPostseason(s) ? 8 * 86400 : DAY4)
    && d.start_time - (s.time ?? 0) < (isPostseason(s) ? 6 * 86400 : DAY4);
  const seriesOf = series
    .filter((s) => pairOf(s) && near(s))
    .sort((x, y) => Math.abs((x.time ?? 0) - d.start_time) - Math.abs((y.time ?? 0) - d.start_time))[0]
    ?? (ANNOUNCED[DIV.key] ?? []).find((a) => Math.abs(a.time - d.start_time) < DAY4
      && (a.home != null ? pairOf(a) : a.away === rad || a.away === dire));
  const det = detailOf(d);
  if (det) detail[d.match_id] = det;
  const extras = gameExtras(d);
  const vis = visionFields(await visionMap(d.patch, CACHE), d, buildingsFrom(d.objectives));
  return {
    series_id: seriesOf?.id ?? null,
    // Captains Mode draft in order; OpenDota team 0 = Radiant = side "a".
    draft: (d.picks_bans ?? []).sort((x, y) => x.order - y.order)
      .map((pb) => ({ order: pb.order, pick: pb.is_pick, side: pb.team === 0 ? "a" : "b", hero: heroes[pb.hero_id] ?? `hero ${pb.hero_id}` })),
    id: String(d.match_id),
    match_id: d.match_id,
    start_time: d.start_time,
    team_a: teamName(rad), team_b: teamName(dire),
    team_a_id: rad, team_b_id: dire,
    score_a: d.radiant_score, score_b: d.dire_score,
    winner: d.radiant_win ? "a" : "b",
    duration_sec: d.duration,
    game_mode: "Captains Mode",
    // Per-minute series from the parsed replay (null if OpenDota hasn't parsed it):
    // team A's net-worth and XP lead (negative = team B ahead).
    gold_adv: Array.isArray(d.radiant_gold_adv) ? d.radiant_gold_adv : null,
    xp_adv: Array.isArray(d.radiant_xp_adv) ? d.radiant_xp_adv : null,
    // Roshan and Tormentor kills with the minute and the side that took them
    // (OpenDota team 2 = Radiant = "a", 3 = Dire = "b"); aegis = who picked it up.
    objectives: Array.isArray(d.objectives) ? d.objectives.flatMap((o) => {
      const type = { CHAT_MESSAGE_ROSHAN_KILL: "roshan", CHAT_MESSAGE_MINIBOSS_KILL: "tormentor", CHAT_MESSAGE_AEGIS: "aegis", CHAT_MESSAGE_AEGIS_STOLEN: "aegis_stolen" }[o.type];
      if (!type) return [];
      const side = o.team === 2 ? "a" : o.team === 3 ? "b" : o.player_slot != null ? (o.player_slot < 128 ? "a" : "b") : null;
      return [{ type, minute: Math.floor(o.time / 60), time: o.time, side }];
    }) : null,
    // Towers, barracks and Ancients as they fell: owner side, which one, second, who took it.
    buildings: buildingsFrom(d.objectives, (slot) => heroes[d.players.find((p) => p.player_slot === slot)?.hero_id] ?? null),
    // Teamfights (flat groups of 3: start second, end second, deaths), from the parsed replay.
    fights: deaths?.fights ?? null,
    // Each team's observer vision at each minute, % of the map outside its own base (see
    // scripts/sync/vision.js; null if unparsed or the patch has no map).
    vision: vis?.vision ?? null,
    // First blood [second, killer, victim] and pauses (see scripts/sync/combat-fields.js).
    ...extras,
    players: [...d.players].sort((x, y) => x.player_slot - y.player_slot).map((p, i) => ({
      team: p.isRadiant ? "a" : "b",
      name: owner.get(p.account_id)?.name ?? p.personaname ?? (p.account_id ? `account ${p.account_id}` : "anonymous"),
      account_id: p.account_id ?? null,
      // Identity for leaderboards: names collide across teams (two "Icarus" in S48 Champion).
      player_key: String(owner.get(p.account_id)?.main ?? p.account_id ?? `${d.match_id}-${p.player_slot}`),
      team_name: teamName(p.isRadiant ? rad : dire),
      standin: owner.get(p.account_id)?.team !== (p.isRadiant ? rad : dire),
      rank_tier: owner.get(p.account_id)?.rank_tier ?? p.rank_tier ?? null,
      tag: null,
      hero: heroes[p.hero_id] ?? `hero ${p.hero_id}`,
      level: p.level, kills: p.kills, deaths: p.deaths, assists: p.assists,
      net_worth: p.net_worth ?? p.total_gold ?? 0, last_hits: p.last_hits, denies: p.denies,
      gpm: p.gold_per_min, xpm: p.xp_per_min, hero_damage: p.hero_damage ?? 0, hero_healing: p.hero_healing ?? 0,
      // Gold earned by each minute (OpenDota gold_t, only ever rises), for per-player and
      // per-hero curves; net worth at each minute (networth_t) for the game's by-player chart.
      gold_t: Array.isArray(p.gold_t) ? p.gold_t : null,
      networth_t: Array.isArray(p.networth_t) ? p.networth_t : null,
      // Map play from the parsed replay (null if unparsed). Creep kills split lane / neutral
      // / ancient as OpenDota reports them; dewards = enemy observers + sentries killed.
      lane_kills: p.lane_kills ?? null, neutral_kills: p.neutral_kills ?? null, ancient_kills: p.ancient_kills ?? null,
      camps_stacked: p.camps_stacked ?? null,
      obs_placed: p.obs_placed ?? null, sen_placed: p.sen_placed ?? null,
      obs_killed: p.observer_kills ?? null, sen_killed: p.sentry_kills ?? null,
      // For the tier list: OpenDota's position estimate (1–5), seconds of disable dealt,
      // building damage, laning efficiency (% of max farm, first 10 min) and seconds spent
      // dead (life_state_dead; units checked against death counts, ~40s per death).
      position: p.position_est ?? null, stuns: p.stuns ?? null, tower_damage: p.tower_damage ?? null,
      lane_eff: p.lane_efficiency_pct ?? null, time_dead: p.life_state_dead ?? null,
      // Lane result (gold and XP at 10 min, against the lane opponent), hero damage taken
      // (survival), and utility used by supports: dust and smokes (sentries are sen_placed).
      xp10: Array.isArray(p.xp_t) ? p.xp_t[10] ?? null : null,
      // XP by minute and hero damage per teamfight (see scripts/sync/timing-fields.js).
      ...timingFields(d, p),
      // Laning (see public/lib/lanes.js): the replay's lane, and last hits / denies at 10 min.
      ...laneFields(p),
      dmg_taken: p.damage_taken ? Object.entries(p.damage_taken).filter(([k]) => k.startsWith("npc_dota_hero_")).reduce((t, [, v]) => t + v, 0) : null,
      // Seconds of each buyback (OpenDota buyback_log; its length always equals buyback_count).
      buybacks: Array.isArray(p.buyback_log) ? p.buyback_log.map((b) => b.time) : null,
      dust_used: p.item_uses ? p.item_uses.dust ?? 0 : null, smoke_used: p.item_uses ? p.item_uses.smoke_of_deceit ?? 0 : null,
      // From the per-unit kill counts: OpenDota's own roshan_kills field disagreed with the
      // Roshan kill events and Aegis pickups in 12 of 38 S48 games; these always agree.
      roshan_kills: p.killed ? (p.killed.npc_dota_roshan ?? 0) : null,
      tormentor_kills: p.killed ? (p.killed.npc_dota_miniboss ?? 0) : null,
      // Ward placements, flat groups of 5: x, y (OpenDota map grid, ~64-192, Radiant bottom
      // left), second placed, seconds it lived (-1 unknown), 1 if an enemy killed it.
      obs_pos: wardLog(p.obs_log, p.obs_left_log),
      sen_pos: wardLog(p.sen_log, p.sen_left_log),
      // Map their observers were first to light, % of the map, averaged (scripts/sync/vision.js).
      new_vision: vis?.new_vision[i] ?? null,
      // The same, less ground the team's standing towers already saw (the playoff "Vision %").
      ward_vision: vis?.ward_vision[i] ?? null,
      // Every death, flat groups of 6 (see public/lib/deathmap.js): second, killer, gold
      // lost, seconds dead, x, y (a spot only for teamfight deaths).
      death_log: deaths?.players[i] ?? null,
      // Final 6 slots + neutral (item keys), and the first purchase second of each core item,
      // flat [key, sec, ...] (see public/lib/items.js).
      ...itemsFrom(p),
      // APM, multi-kills, kill streaks, kill times, first blood, teamfight share, runes, courier
      // kills, biggest hit, pings, public benchmarks and smoke kills (see scripts/sync/combat-fields.js).
      ...combatFields(p, firstDeathOf(extras.first_blood_at, i)),
    })),
  };
}

// PlayOn lags the games: it can sit at 0–0 for days, or at 2–1 after game 4 of a Bo5 was played.
// When more of a series' games are found than PlayOn's score counts, score it from the games.
// PlayOn's score stands when it counts as many games or more (a game nobody has public history
// for can't be found). A past season's scores were settled long ago, so there only a series with none
// is scored this way: two teams who met twice in the playoffs (S46 Challenger's Team Unrivaled v Team
// Blunder) have both meetings' games on the first until they're split by night below.
function scoreFromGames(list, gameList) {
  for (const s of list) {
    // No time check: a series played early (before PlayOn's date) is scored by its games too.
    const mine = gameList.filter((g) => g.series_id === s.id);
    const was = (s.home_score ?? 0) + (s.away_score ?? 0);
    if (mine.length <= was || (PAST && was)) continue;
    const won = (id) => mine.filter((g) => (g.winner === "a" ? g.team_a_id : g.team_b_id) === id).length;
    const playon = was ? `${s.home_score}–${s.away_score} on PlayOn` : "no score on PlayOn";
    [s.home_score, s.away_score] = [won(s.home), won(s.away)];
    console.log(`  series ${s.id}: ${playon}, ${s.home_score}–${s.away_score} from ${mine.length} games`);
  }
}

// --series: each series in turn, written as soon as its games are in, so a failure later on
// keeps what came before. A team's players are asked for their recent practice lobbies one at a
// time, stopping once the series has as many games as PlayOn's score says were played.
async function bySeries() {
  const now = Date.now() / 1000;
  const targets = ONLY === "latest"
    ? series.filter((s) => s.time && s.time > now - 2 * 86400 && s.time < now)
    : series.filter((s) => ONLY.split(",").map(Number).includes(s.id));
  console.log(`  --series: ${targets.length} series`);
  const file = JSON.parse(await readFile(OUT, "utf8"));
  const fileDetail = existsSync(detailName(OUT)) ? JSON.parse(await readFile(detailName(OUT), "utf8")) : {};
  // PlayOn's own scores, kept apart: scoreFromGames below fills in every 0–0 series from the
  // file's games, so a later target would otherwise keep a score made from its old games and
  // stop searching at that count.
  const playon = new Map(series.map((x) => [x.id, [x.home_score, x.away_score]]));
  for (const s of targets) {
    const label = `${teams.find((t) => t.id === s.home).name} v ${teams.find((t) => t.id === s.away).name}`;
    const played = playon.get(s.id).reduce((a, b) => a + (b ?? 0), 0);
    const found = new Map(), seen = new Set();
    const accounts = [...owner].filter(([, o]) => o.team === s.home || o.team === s.away);
    // From 8 days before PlayOn's time: teams sometimes play a playoff series early.
    const from = s.time - 8 * 86400;
    const window = Math.ceil((now - from) / 86400) + 1;
    for (const [acct] of accounts) {
      if (played && found.size >= played) break;
      const rows = await opendota(`/players/${acct}/matches?date=${window}&lobby_type=1`, "GET", 2)
        .catch((e) => (console.log(`  ${acct}: ${e.message}; next player`), []));
      for (const r of rows) {
        if (seen.has(r.match_id) || r.start_time < from) continue;
        seen.add(r.match_id);
        const g = await buildGame(r.match_id).catch((e) => (console.log(`  match ${r.match_id}: ${e.message}`), null));
        if (g && g.series_id === s.id) found.set(g.match_id, g);
      }
    }
    file.games = file.games.filter((g) => !found.has(g.match_id)).concat([...found.values()]).sort((a, b) => b.start_time - a.start_time);
    for (const x of series) [x.home_score, x.away_score] = playon.get(x.id);
    scoreFromGames(series, file.games);
    file.series = series;
    file.updated = new Date().toISOString();
    for (const id of found.keys()) if (detail[id]) fileDetail[id] = detail[id];
    await writeFile(OUT, leagueJson(file));
    await writeFile(detailName(OUT), detailJson(fileDetail));
    console.log(`  ${label} ${s.home_score}-${s.away_score}: ${found.size} of ${played} games written`);
  }
  process.exit(0);
}
games.sort((a, b) => b.start_time - a.start_time);
scoreFromGames(series, games);
// A past season's played postseason series: best-of from the score (2–1 a Bo3, 3–1 a Bo5), so a
// short final still reads as over.
// Before that: a past postseason series keeps only games from its own night (S47 Heroic's Team
// Awesome v Only the Golfers took a game from the week before), and one PlayOn left tied (2–2) is
// scored from those games.
// A playoff game with no series goes with the one postseason series its two teams played (S47
// Conqueror's grand final, played a week after PlayOn's date). Not one that has all its games already, if this one was
// played over 8 days off (S32 Contender's Pot of Pride v IlleGal, again in October).
const pairOf = (a, b) => [a, b].sort().join("-");
if (PAST) for (const g of games.filter((g) => g.series_id == null && g.start_time > regularEnd)) {
  const only = series.filter((x) => x.post && pairOf(x.home, x.away) === pairOf(g.team_a_id, g.team_b_id));
  if (only.length !== 1) continue;
  const [x] = only, whole = games.filter((o) => o.series_id === x.id).length >= (x.home_score ?? 0) + (x.away_score ?? 0) && x.home_score !== x.away_score;
  if (!whole || Math.abs(g.start_time - x.time) <= 8 * 86400) g.series_id = x.id;
}
if (PAST) for (const x of series.filter((s) => s.post && s.time)) {
  for (const g of games) if (g.series_id === x.id && x.time - g.start_time > 2 * 86400) g.series_id = null;
}
// Games played well off PlayOn's date go to the series whose score they add up to (season-teams.js).
if (PAST) for (const [g, id] of offDate(series, games)) g.series_id = id;
if (PAST) for (const x of series.filter((s) => s.post && s.time)) {
  if (x.home_score && x.home_score === x.away_score) {
    const own = games.filter((g) => g.series_id === x.id), won = (t) => own.filter((g) => (g.winner === "a" ? g.team_a_id : g.team_b_id) === t).length;
    if (own.length) { console.log(`  series ${x.id}: PlayOn has ${x.home_score}–${x.away_score}; its night's games say ${won(x.home)}–${won(x.away)}`); [x.home_score, x.away_score] = [won(x.home), won(x.away)]; }
  }
}
// The bracket is gone from PlayOn: its series are made from the games played after the group stage.
if (PAST && !PAST.playoffs) {
  const made = playoffSeriesOf(games.filter((g) => g.series_id == null && g.start_time > regularEnd));
  // `scores` in the table: a series with a game OpenDota doesn't have, its winner read off who played on.
  // `proved` in the table: another source backs the bracket they make. `fromGames`: the games alone make all of it.
  // Neither is `loose`.
  if (PAST.proved || PAST.fromGames) for (const x of made) delete x.loose;
  for (const { games: own, ...x } of made) { const [home_score, away_score] = PAST.scores?.[x.id] ?? [x.home_score, x.away_score]; series.push({ ...x, home_score, away_score, post: true }); for (const g of own) g.series_id = x.id; }
  console.log(`  no bracket on PlayOn: ${made.length} playoff series made from the games`);
}
if (PAST) for (const x of series) { const top = Math.max(x.home_score ?? 0, x.away_score ?? 0); if (x.post && top > 0) x.best_of = 2 * top - 1; }

// S35 and older: where each playoff match's winner and loser went, so the bracket is drawn as PlayOn had it.
if (PAST?.bracket) for (const [id, to] of linksOf(PAST.bracket, series.filter((x) => x.post).map((x) => x.id), past.series)) series.find((x) => x.id === id).to = to;

const out = {
  season: season.title.replace(/\s*\|.*$/, "") || `PlayOn season ${SEASON_ID}`,
  ...(MINI ? { mini: MINI.key, auction: MINI.auction } : { playon_season_id: SEASON_ID, ...(PAST && { past: PAST.key, playoffs_season_id: PAST.playoffs, regular_end: regularEnd }) }),
  league_id: LEAGUE_ID,
  updated: new Date().toISOString(),
  teams: teams.map((t) => ({ id: t.id, name: t.name, ...(t.division && { division: t.division }), players: t.players.map((p) => ({ name: p.name, captain: p.captain, account_id: p.account_ids[0], ...(p.playon_id && { playon_id: p.playon_id }), rank_tier: p.rank_tier, ...(p.price != null && { price: p.price }) })) })),
  series,
  games,
  // Recent pubs per player (main account; smurf games merged), last PUB_DAYS days, newest
  // first, flat groups of 7: start time, hero, won (1/0), kills, deaths, assists, ranked (1/0).
  pubs_days: PUB_DAYS,
  pubs: Object.fromEntries([...pubRows].map(([acct, rows]) => [acct, rows.sort((a, b) => b.start_time - a.start_time).flatMap((r) => [
    r.start_time, heroes[r.hero_id] ?? `hero ${r.hero_id}`, (r.player_slot < 128) === r.radiant_win ? 1 : 0, r.kills, r.deaths, r.assists, r.lobby_type === 7 ? 1 : 0,
  ])])),
};
await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, leagueJson(out));
// Purchases and skill builds, loaded only by the pages that show them.
await writeFile(detailName(OUT), detailJson(detail));
// The draft model's inputs (lib/cmdraft.js), loaded only by the Draft tab and the Drafter:
// hero names and baselines, and every rostered player's games (main account, smurfs merged)
// in flat groups of 10: start time, hero id, won (1/0), lobby type, duration, last hits, GPM,
// healing, lane role (0 unparsed), lobby average rank (0 unknown). Oldest first.
const num = (v) => (Number.isFinite(v) ? v : -1);
const draftOut = {
  updated: out.updated,
  history_days: HISTORY_DAYS,
  heroes,
  baselines: Object.fromEntries(heroStats.map((h) => [h.id, [1, 2, 3, 4, 5, 6, 7, 8].map((b) => h[`${b}_pick`] ?? 0).concat([1, 2, 3, 4, 5, 6, 7, 8].map((b) => h[`${b}_win`] ?? 0))])),
  // All-time hero totals: per main account, `p` (pubs) and `l` (practice lobbies), each flat
  // groups of 3: hero id, games, wins. Most games first.
  totals: Object.fromEntries([...totals].filter(([, t]) => t.p.size || t.l.size).map(([acct, t]) => [acct, Object.fromEntries(["p", "l"].map((k) => [k, [...t[k]].sort((a, b) => b[1][0] - a[1][0]).flatMap(([id, [g, w]]) => [id, g, w])]))])),
  history: Object.fromEntries([...historyRows].map(([acct, rows]) => [acct, [...new Map(rows.map((r) => [r.match_id, r])).values()]
    .sort((a, b) => a.start_time - b.start_time)
    .flatMap((r) => [r.start_time, r.hero_id, (r.player_slot < 128) === r.radiant_win ? 1 : 0, r.lobby_type ?? 0, r.duration ?? 0, num(r.last_hits), num(r.gold_per_min), num(r.hero_healing), r.lane_role ?? 0, r.average_rank ?? 0])])),
  // Wrapped's Most sandbagged: each main account's own ranked games since the season's first
  // series (smurfs left out), flat groups of 3: start time, won (1/0), lobby average rank (0
  // unknown). Oldest first.
  ranked: Object.fromEntries([...rankedRows].filter(([, rows]) => rows.length).map(([acct, rows]) => [acct, [...rows].sort((a, b) => a.start_time - b.start_time)
    .flatMap((r) => [r.start_time, (r.player_slot < 128) === r.radiant_win ? 1 : 0, r.average_rank ?? 0])])),
};
// One line per key and per player, so the auto sync's "only the timestamp changed" check (it
// drops a file whose every changed line holds "updated":) sees real changes, and diffs stay small.
const line = ([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`;
const { history, totals: allTime, ranked, ...head } = draftOut;
await writeFile(OUT.replace(/\.json$/, "-draft.json"),
  `{${Object.entries(head).map(line).join(",\n")},\n"totals":{\n${Object.entries(allTime).map(line).join(",\n")}\n},\n"ranked":{\n${Object.entries(ranked).map(line).join(",\n")}\n},\n"history":{\n${Object.entries(history).map(line).join(",\n")}\n}}\n`);
console.log(`  ${games.length} division games from league ${LEAGUE_ID}; ${odCalls} OpenDota calls this run`);
console.log(`wrote ${path.relative(ROOT, OUT)}`);

// public/data/player-pool.json: the Winter Mini's confirmed players (captains and players) with their
// main position, for player packs and the pack-cards panel. { updated, players: [{ account, pos, team, division }] }
// Who: the sign-ups in whole batches (lib/minis.js confirmedSignups), plus any captain the admins
// confirmed (NEXT_MINI.captains) who isn't among them. Position: their main position in this mini's own
// games (public/data/<NEXT_MINI.key>.json, stand-in rows skipped), else in this season's Winter division
// games, else the role they rated highest on the sign-up (lowest number on a tie).
// team/division: their season team, else no team and the division they signed up from.
// Also public/data/player-pool-games.json: the pool players' games from every league file (every
// season and past mini), only their own rows and only what a card needs (parts/player-card.js
// cardStats), so their cards show their whole record, heroes and averages. { updated, games }
// Runs in sync.yml right after the sign-ups sync. Written one player per line, with "updated" on its
// own line, so the "Drop timestamp-only changes" step sees real roster/position changes.
import fs from "node:fs";
import { WINTER } from "../../public/lib/winter.js";
import { mainPositions } from "../../public/lib/player-cards.js";
import { NEXT_MINI, confirmedSignups } from "../../public/lib/minis.js";
import { mainRoles } from "../../public/lib/mini-draft.js";
import { isRemovedAccount } from "../../public/lib/removed-accounts.js";
import { mainAccount } from "../../public/lib/stats.js";

const read = (f) => { const u = new URL(`../../public/data/${f}`, import.meta.url); return fs.existsSync(u) ? JSON.parse(fs.readFileSync(u)) : null; };

// Season main positions and teams, by account.
const season = new Map();
for (const div of WINTER.divisions) {
  const d = read(`${div}.json`);
  if (!d) continue;
  const pos = mainPositions(d.games ?? []); // keyed by mainAccount(): a numeric player_key, else account_id
  for (const t of d.teams ?? []) for (const p of t.players ?? []) {
    if (p.account_id == null || !pos.has(p.account_id) || season.has(p.account_id)) continue;
    season.set(p.account_id, { pos: pos.get(p.account_id), team: t.id, division: div });
  }
}

// Main positions in this mini's games, once it has started.
const miniPos = new Map([...mainPositions(read(`${NEXT_MINI.key}.json`)?.games ?? [])].map(([a, pos]) => [Number(a), pos]));

const signups = (read("winter-mini-signups.json")?.players ?? []).filter((p) => !isRemovedAccount(p.account_id));
if (!signups.length) { console.error("player-pool: no sign-ups, pool left as it was"); process.exit(1); }
const { list } = confirmedSignups(signups, NEXT_MINI.batch);
const extra = (NEXT_MINI.captains ?? []).filter((id) => !list.some((p) => String(p.account_id) === String(id))).map((id) => ({ account_id: Number(id), pos: [] }));

const players = [], missing = [];
for (const p of [...list, ...extra]) {
  const account = Number(p.account_id), s = season.get(account), signedPos = mainRoles(p.pos)[0] ?? null;
  const pos = miniPos.get(account) ?? s?.pos ?? signedPos;
  if (!pos) { missing.push(account); continue; }
  players.push({ account, pos, team: s?.team ?? null, division: s?.division ?? p.division ?? null });
}
const out = `{"updated":${JSON.stringify(new Date().toISOString())},\n"players":[\n${players.map((p) => JSON.stringify(p)).join(",\n")}\n]}\n`;
fs.writeFileSync(new URL("../../public/data/player-pool.json", import.meta.url), out);
console.log(`player-pool: ${players.length} players (${list.length} confirmed sign-ups, ${extra.length} extra captains, ${players.filter((p) => miniPos.has(p.account)).length} placed by their mini games)${missing.length ? `; no position for ${missing.join(", ")}` : ""}`);

// Their games, across every league file with games in it.
const inPool = new Set(players.map((p) => p.account));
const KEEP = ["team", "name", "account_id", "player_key", "standin", "rank_tier", "hero", "kills", "deaths", "assists", "gpm", "xpm", "hero_damage", "hero_healing", "last_hits", "camps_stacked", "obs_placed", "sen_placed", "obs_killed", "sen_killed", "position"];
const dataDir = new URL("../../public/data/", import.meta.url), seen = new Set(), games = [];
for (const f of fs.readdirSync(dataDir).filter((f) => f.endsWith(".json") && !/-(detail|draft|auction|lite)\.json$/.test(f) && !f.startsWith("player-pool"))) {
  let d;
  try { d = JSON.parse(fs.readFileSync(new URL(f, dataDir))); } catch { continue; }
  if (!Array.isArray(d?.games)) continue;
  for (const g of d.games) {
    const key = g.match_id ?? g.id;
    if (key == null || seen.has(key)) continue;
    const rows = (g.players ?? []).filter((p) => inPool.has(mainAccount(p)) || inPool.has(Number(p.account_id)));
    if (!rows.length) continue;
    seen.add(key);
    games.push({ id: g.id, start_time: g.start_time, winner: g.winner, players: rows.map((p) => Object.fromEntries(KEEP.filter((k) => p[k] != null).map((k) => [k, p[k]]))) });
  }
}
games.sort((a, b) => (a.start_time ?? 0) - (b.start_time ?? 0));
fs.writeFileSync(new URL("player-pool-games.json", dataDir), `{"updated":${JSON.stringify(new Date().toISOString())},\n"games":[\n${games.map((g) => JSON.stringify(g)).join(",\n")}\n]}\n`);
const withGames = new Set(games.flatMap((g) => g.players.map((p) => mainAccount(p) ?? Number(p.account_id))));
console.log(`player-pool-games: ${games.length} games; ${[...inPool].filter((a) => withGames.has(a)).length} of ${inPool.size} players have some`);

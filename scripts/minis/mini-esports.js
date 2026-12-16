// public/data/mini-esports/<team id>.json: the current mini's players' league games, for the scouting on its team
// pages (parts/mini-esports.js): where they ward, how their teams draft and what they ban.
// Every league file on the site: this season's divisions are "recent", last season's and the past
// minis "historic". Only the drafted players (the mini's rosters, public/data/<mini>.json).
//   node scripts/minis/mini-esports.js
// Runs in sync.yml after the data sync. One file per mini team (its five players), so a team page loads
// its own and the next opponent's. Shape (one player and one match per line):
// {
//   updated, mini, team,
//   leagues: [{ key, name, era: "recent" | "historic" }],
//   matches: { <match id>: [league index, start time, draft] }   draft: [[side 0 a / 1 b, pick 0/1, hero], ...] in order
//   players: { <account id>: { games: [[match id, side 0/1, hero, won 0/1, position, captain 0/1, wards parsed 0/1]],
//                               wards: [[index in games, obs 1 / sen 0, x, y, second placed, seconds lived, killed 0/1]] } }
// }
// Wards are mirrored to the placer's own side (own base bottom left; lib/wardmap.js wardsOf flip), on
// OpenDota's map grid, to one decimal.
import fs from "node:fs";
import { DIVISIONS } from "../../public/lib/divisions.js";
import { PAST_SEASONS } from "../../public/lib/seasons-past.js";
import { MINIS, NEXT_MINI } from "../../public/lib/minis.js";
import { wardsOf } from "../../public/lib/wardmap.js";
import { isRemovedAccount } from "../../public/lib/removed-accounts.js";

const dir = new URL("../../public/data/", import.meta.url);
const read = (f) => { try { return JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")); } catch { return null; } };
const mini = read(`${NEXT_MINI.key}.json`);
if (!mini) { console.error(`${NEXT_MINI.key}.json missing`); process.exit(1); }
const want = new Set(mini.teams.flatMap((t) => t.players.map((p) => String(p.account_id))).filter((id) => !isRemovedAccount(id)));

const leagues = [
  ...DIVISIONS.map((d) => ({ key: d.key, name: `S48 ${d.name.replace(/\/.*/, "")}`, era: "recent" })),
  ...PAST_SEASONS.filter((s) => s.season === PAST_SEASONS.at(-1).season).map((s) => ({ key: s.key, name: s.name, era: "historic" })),
  ...MINIS.filter((m) => m.key !== NEXT_MINI.key).map((m) => ({ key: m.key, name: m.name, era: "historic" })),
];
const players = Object.fromEntries([...want].map((id) => [id, { games: [], wards: [] }]));
const matches = {};
const r1 = (v) => Math.round(v * 10) / 10;

leagues.forEach((lg, li) => {
  const d = read(`${lg.key}.json`);
  if (!d) { console.warn(`${lg.key}: no data file, skipped`); return; }
  // Captains: from the league's rosters (every account of theirs).
  const captain = new Set();
  for (const t of d.teams ?? []) for (const p of t.players ?? []) if (p.captain) for (const a of [p.account_id, ...(p.account_ids ?? [])]) if (a != null) captain.add(String(a));
  let n = 0;
  for (const g of d.games ?? []) {
    const id = g.match_id ?? g.id;
    let used = false;
    for (const p of g.players ?? []) {
      const who = [p.account_id, p.player_key].map((x) => String(x ?? "")).find((x) => want.has(x));
      if (!who || !p.hero) continue;
      used = true;
      const side = p.team === "b" ? 1 : 0, cap = [p.account_id, p.player_key].some((x) => captain.has(String(x ?? ""))) ? 1 : 0;
      const gi = players[who].games.push([id, side, p.hero, g.winner === p.team ? 1 : 0, p.position ?? null, cap, Array.isArray(p.obs_pos) || Array.isArray(p.sen_pos) ? 1 : 0]) - 1;
      for (const w of wardsOf(p, { flip: true })) players[who].wards.push([gi, w.kind === "obs" ? 1 : 0, r1(w.x), r1(w.y), w.t, w.life, w.killed ? 1 : 0]);
    }
    if (used) {
      n++;
      matches[id] = [li, g.start_time ?? null, [...(g.draft ?? [])].sort((a, b) => a.order - b.order).map((s) => [s.side === "b" ? 1 : 0, s.pick ? 1 : 0, s.hero])];
    }
  }
  console.log(`${lg.key}: ${n} games with a Winter Mini player`);
});

// One file per team; each holds only its players' games.
const out = new URL("mini-esports/", dir);
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) if (f.endsWith(".json")) fs.unlinkSync(new URL(f, out));
let bytes = 0;
for (const t of mini.teams) {
  const ids = t.players.map((p) => String(p.account_id)).filter((id) => players[id]);
  const mine = new Set(ids.flatMap((id) => players[id].games.map((g) => String(g[0]))));
  const ps = ids.map((id) => `${JSON.stringify(id)}:${JSON.stringify(players[id])}`).join(",\n");
  const ms = [...mine].map((id) => `${JSON.stringify(id)}:${JSON.stringify(matches[id])}`).join(",\n");
  const body = `{"updated":${JSON.stringify(new Date().toISOString())},"mini":${JSON.stringify(NEXT_MINI.key)},"team":${t.id},\n"leagues":${JSON.stringify(leagues)},\n"matches":{\n${ms}\n},\n"players":{\n${ps}\n}}\n`;
  bytes += body.length;
  fs.writeFileSync(new URL(`${t.id}.json`, out), body);
}
const all = Object.values(players);
console.log(`mini-esports/: ${mini.teams.length} team files (${Math.round(bytes / 1024)} KB), ${all.filter((p) => p.games.length).length} of ${all.length} players with league games, ${Object.keys(matches).length} games, ${all.reduce((s, p) => s + p.wards.length, 0)} wards`);

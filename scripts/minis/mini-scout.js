// public/data/mini-scout.json: what the Winter Mini war room (#/winter26/) knows about each
// sign-up beyond their past minis (mini-history.json):
//   leagues:   each AD2L division they played this season and last, with their team, average K/D/A, rating and tier in its
//              tier list (lib/tiers.js, against that division's field), games, wins, the position they
//              played most and their most-played heroes.
//   captained: each past mini they captained, with how they spent their budget (lib/auction.js readDraft).
//   rank_tier: their medal on the newest AD2L roster that has one (league or past mini), for when
//              OpenDota has none (mini-pubs.json rank_tier comes first).
// Runs in sync.yml after the sign-ups (scripts/sync/mini-signups.js), so new sign-ups are scouted.
//   node scripts/minis/mini-scout.js
// { updated, players: { <account id>: { leagues: [...], captained: [...] } } }, one player per line.
import fs from "node:fs";
import { DIVISIONS, SEASON } from "../../public/lib/divisions.js";
import { PAST_SEASONS } from "../../public/lib/seasons-past.js";
import { MINIS } from "../../public/lib/minis.js";
import { readDraft, mainPositions } from "../../public/lib/auction.js";
import { tierList, MIN_GAMES } from "../../public/lib/tiers.js";
import { hasDetails } from "../../public/lib/stats.js";
import { isRemovedAccount } from "../../public/lib/removed-accounts.js";

const dir = new URL("../../public/data/", import.meta.url);
const read = (f) => { try { return JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")); } catch { return null; } };
const signups = (read("winter-mini-signups.json")?.players ?? []).filter((p) => !isRemovedAccount(p.account_id));
const want = new Set(signups.map((p) => String(p.account_id)));
const players = Object.fromEntries([...want].map((id) => [id, { leagues: [], captained: [] }]));

// This season's divisions (age 0), then last season's (age 1).
const leagues = [
  ...DIVISIONS.map((d) => ({ key: d.key, season: SEASON.name, division: d.name.replace(/\/.*/, ""), age: 0 })),
  ...PAST_SEASONS.filter((s) => s.season === PAST_SEASONS.at(-1).season).map((s) => ({ key: s.key, season: s.season, division: s.short, age: 1 })),
];
for (const lg of leagues) {
  const d = read(`${lg.key}.json`);
  if (!d) { console.warn(`${lg.key}: no data file, skipped`); continue; }
  const tl = tierList((d.games ?? []).filter(hasDetails), { minGames: MIN_GAMES });
  const rated = new Map([...tl.tiers.flatMap(({ tier, players: ps }) => ps.map((p) => ({ ...p, tier }))), ...tl.unranked].map((p) => [String(p.key), p]));
  const by = new Map();
  for (const g of d.games ?? []) for (const p of g.players ?? []) {
    const id = [p.account_id, p.player_key].map((x) => String(x ?? "")).find((x) => want.has(x));
    if (!id) continue;
    const s = by.get(id) ?? by.set(id, { key: String(p.player_key ?? p.account_id), games: 0, wins: 0, pos: new Map(), heroes: new Map(), teams: new Map(), k: 0, d: 0, a: 0 }).get(id);
    s.games++; if (g.winner === p.team) s.wins++;
    if (p.position) s.pos.set(p.position, (s.pos.get(p.position) ?? 0) + 1);
    if (p.hero) s.heroes.set(p.hero, (s.heroes.get(p.hero) ?? 0) + 1);
    const team = p.team_name ?? (p.team === "a" ? g.team_a : g.team_b);
    if (team && !p.standin) s.teams.set(team, (s.teams.get(team) ?? 0) + 1);
    s.k += p.kills ?? 0; s.d += p.deaths ?? 0; s.a += p.assists ?? 0;
  }
  for (const [id, s] of by) {
    const r = rated.get(s.key);
    const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
    players[id].leagues.push({
      key: lg.key, season: lg.season, division: lg.division, age: lg.age,
      rating: r?.rating == null ? null : Math.round(r.rating * 10) / 10, tier: r?.tier ?? null,
      team: top(s.teams, 1)[0]?.[0] ?? null, kda: [s.k, s.d, s.a].map((x) => Math.round((x / s.games) * 10) / 10),
      games: s.games, wins: s.wins, pos: top(s.pos, 1)[0]?.[0] ?? null, heroes: top(s.heroes, 3).map(([h, n]) => [h, n]),
    });
  }
  console.log(`${lg.key}: ${by.size} sign-ups played`);
}

// Past captaining: each mini's teams, read once.
for (const m of MINIS) {
  const a = read(`${m.key}-auction.json`), d = read(`${m.key}.json`);
  if (!a || !d) continue;
  const r = readDraft(a, d);
  for (const t of r.teams) {
    const id = String(t.account_id);
    if (!players[id]) continue;
    players[id].captained.push({
      mini: m.key, budget: t.budget, spent: t.spent, avg_pick: t.avg_pick == null ? null : Math.round(t.avg_pick),
      top: t.buys[0]?.price ?? null, top_share: t.top_share == null ? null : Math.round(t.top_share * 100),
      pos: t.buys.map((l) => mainPositions(l.pos)[0] ?? null), finish: t.finish, of: r.teams.length, wins: t.wins, losses: t.losses,
    });
  }
}

// Medal from rosters: the newest file wins (`updated`), across this season, last season and past minis.
const rankAt = new Map();
for (const key of [...leagues.map((l) => l.key), ...MINIS.map((m) => m.key)]) {
  const d = read(`${key}.json`);
  for (const t of d?.teams ?? []) for (const p of t.players ?? []) {
    const id = String(p.account_id);
    if (!players[id] || !p.rank_tier) continue;
    const prev = rankAt.get(id);
    if (!prev || (d.updated ?? "") > prev.at) rankAt.set(id, { rt: p.rank_tier, at: d.updated ?? "" });
  }
}
for (const [id, r] of rankAt) players[id].rank_tier = r.rt;

for (const p of Object.values(players)) p.leagues.sort((a, b) => a.age - b.age || b.games - a.games);
const body = Object.entries(players).map(([id, p]) => `${JSON.stringify(id)}:${JSON.stringify(p)}`).join(",\n");
fs.writeFileSync(new URL("mini-scout.json", dir), `{"updated":${JSON.stringify(new Date().toISOString())},\n"players":{\n${body}\n}}\n`);
const n = Object.values(players);
console.log(`mini-scout.json: ${n.length} sign-ups, ${n.filter((p) => p.leagues.some((l) => l.age === 0)).length} played this season, ${n.filter((p) => p.leagues.some((l) => l.rating != null)).length} rated in a league, ${n.filter((p) => p.captained.length).length} captained a mini, ${n.filter((p) => p.rank_tier).length} with a roster medal`);

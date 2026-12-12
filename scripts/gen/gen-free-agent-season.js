// public/data/free-agent-season.json: last season at a glance for every AD2L player, read by the
// Free agents board (pages/free-agents.js) so it doesn't download every division's data file.
// Per account: division, team, where the team placed in the group stage, the player's games,
// wins, tier rating, positions, top heroes and best stats (their strengths), and medal.
//
// Run by hand when a season ends (`node scripts/gen/gen-free-agent-season.js`), then commit the
// file. It stays as "last season" while the next one is played, so it isn't in sync.yml.
// Ticketed games only (unticketed uploads live in Firestore).
import fs from "node:fs";
import { DIVISIONS, SEASON, groupStage } from "../../public/lib/divisions.js";
import { tierList, METRICS } from "../../public/lib/tiers.js";
import { withDerived, isRemake } from "../../public/lib/stats.js";
import { isBye } from "../../public/lib/playoffs.js";

const STRENGTH_MIN = 60; // a stat's 0–100 must reach this to count as a strength
// Stat labels that read oddly as a strength, reworded for the board.
const STRENGTH_LABEL = { soak: "Soaks damage", tower: "Building damage", dmg: "Hero damage", kills: "Kills", assists: "Assists", farm: "Farm", lanewin: "Wins lane", lane: "Laning", stuns: "Stuns", heal: "Healing", vision: "Vision", vispct: "Vision", uptime: "Ward uptime" };

// Group-stage table order, as the Teams page sorts it: game wins, then game win %.
// Heroic/Aegis places each team within its own division (A or B).
function placements(d, views) {
  const played = groupStage(d.series).filter((s) => s.home_score != null && s.away_score != null && s.home_score + s.away_score > 0);
  const teams = d.teams.filter((t) => !isBye(t));
  const rec = new Map(teams.map((t) => [t.id, { gw: 0, gl: 0 }]));
  for (const s of played) for (const [id, us, them] of [[s.home, s.home_score, s.away_score], [s.away, s.away_score, s.home_score]]) {
    const r = rec.get(id);
    if (r) { r.gw += us; r.gl += them; }
  }
  const out = new Map();
  for (const sub of [...new Set(teams.map((t) => t.division ?? ""))]) {
    const here = teams.filter((t) => (t.division ?? "") === sub).map((t) => ({ t, ...rec.get(t.id) }));
    here.sort((a, b) => b.gw - a.gw || (b.gw / (b.gw + b.gl || 1)) - (a.gw / (a.gw + a.gl || 1)));
    here.forEach((x, i) => out.set(x.t.id, { place: i + 1, of: here.length, gw: x.gw, gl: x.gl, sub: views && sub ? sub : null }));
  }
  return out;
}

// A player's best stats across the positions they played, each 0–100, weighted by games.
function strengths(p) {
  const sum = new Map();
  for (const unit of p.roles ?? []) for (const s of unit.stats ?? []) {
    if (s.score == null) continue;
    const a = sum.get(s.metric) ?? sum.set(s.metric, { w: 0, v: 0 }).get(s.metric);
    a.w += unit.games; a.v += s.score * unit.games;
  }
  return [...sum].map(([m, a]) => [m, a.v / a.w]).filter(([, v]) => v >= STRENGTH_MIN)
    .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m, v]) => [STRENGTH_LABEL[m] ?? METRICS[m]?.label ?? m, Math.round(Math.min(v, 100))]);
}

const players = {};
const keep = (account, row) => {
  const old = players[account];
  if (!old || (row.g ?? 0) > (old.g ?? 0)) players[account] = row;
};
for (const dv of DIVISIONS) {
  const file = new URL(`../../public/data/${dv.key}.json`, import.meta.url);
  if (!fs.existsSync(file)) continue;
  const d = JSON.parse(fs.readFileSync(file));
  const place = placements(d, !!dv.views);
  const teamByName = new Map(d.teams.map((t) => [t.name.trim().toLowerCase(), t]));
  const games = d.games.filter((g) => !isRemake(g)).map((g) => withDerived({ ...g, createdAt: new Date(g.start_time * 1000) }));
  const list = tierList(games);
  const rated = [...list.tiers.flatMap((t) => t.players), ...list.unranked];
  const seen = new Set();
  for (const p of rated) {
    const account = /^\d+$/.test(p.key ?? "") ? Number(p.key) : p.account_id;
    if (account == null) continue;
    const roster = d.teams.find((t) => !isBye(t) && t.players?.some((x) => Number(x.account_id) === account));
    const team = roster ?? teamByName.get(String(p.team ?? "").trim().toLowerCase()) ?? null;
    const pl = team ? place.get(team.id) : null;
    const total = Object.values(p.pos_games ?? {}).reduce((s, n) => s + n, 0);
    seen.add(account);
    keep(account, {
      n: p.name, d: dv.key, t: team?.name ?? p.team ?? null, ti: team?.id ?? null, si: !roster,
      pl: pl?.place ?? null, of: pl?.of ?? null, sub: pl?.sub ?? null, gw: pl?.gw ?? null, gl: pl?.gl ?? null,
      g: p.games, w: p.wins, r: p.tier ? p.rating : null, tr: p.tier ?? null,
      p: p.pos ?? null, ps: Object.entries(p.pos_games ?? {}).filter(([, n]) => total && n / total >= 0.2).map(([k]) => Number(k)),
      h: (p.top_heroes ?? []).slice(0, 3), s: p.tier ? strengths(p) : [], m: p.rank_tier ?? roster?.players.find((x) => Number(x.account_id) === account)?.rank_tier ?? null,
    });
  }
  // Rostered players with no games found still get their team and its placing.
  for (const t of d.teams) {
    if (isBye(t)) continue;
    for (const x of t.players ?? []) {
      const account = Number(x.account_id);
      if (!account || seen.has(account)) continue;
      const pl = place.get(t.id);
      keep(account, { n: x.name, d: dv.key, t: t.name, ti: t.id, si: false, pl: pl?.place ?? null, of: pl?.of ?? null, sub: pl?.sub ?? null, gw: pl?.gw ?? null, gl: pl?.gl ?? null, g: 0, w: 0, r: null, tr: null, p: null, ps: [], h: [], s: [], m: x.rank_tier ?? null });
    }
  }
}

const rows = Object.entries(players).sort(([a], [b]) => Number(a) - Number(b));
const out = `{"season":${JSON.stringify(SEASON.name)},"updated":${JSON.stringify(new Date().toISOString())},\n"players":{\n${rows.map(([a, r]) => `${JSON.stringify(a)}:${JSON.stringify(r)}`).join(",\n")}\n}}\n`;
fs.writeFileSync(new URL("../../public/data/free-agent-season.json", import.meta.url), out);
console.log(`free-agent-season: ${rows.length} players, ${(out.length / 1024).toFixed(0)} KB`);

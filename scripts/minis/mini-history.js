// public/data/mini-history.json: every player's past minis, for the Winter Mini sign-ups' Historical
// value (pages/mini.js, lib/minis.js historyValue). Built once from each past mini's data and auction
// files (public/data/<key>.json and <key>-auction.json, written by the sync's --mini mode), so
// rerun it only when a past mini's files change:
//   node scripts/minis/mini-history.js [dir with the past minis' files]   (default public/data)
// It always writes this repo's public/data/mini-history.json.
// Each player in each mini: their auction price and where it sits in that auction, their rating in
// that mini's own tier list (lib/tiers.js, the same list as the mini's Draft page) and where it sits,
// and their team's finish. Captains weren't bought: no price.
// { updated, minis: [{ key, name, teams, players }], players: { <account id>: [entry, newest mini first] } }
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MINIS, percentile } from "../../public/lib/minis.js";
import { readDraft } from "../../public/lib/auction.js";
import { tierList, MIN_GAMES } from "../../public/lib/tiers.js";
import { hasDetails } from "../../public/lib/stats.js";

const out = fileURLToPath(new URL("../../public/data/", import.meta.url));
const dir = process.argv[2] ?? out;
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const minis = [], players = {};

for (const m of [...MINIS].reverse()) { // newest first
  if (!fs.existsSync(path.join(dir, `${m.key}-auction.json`))) { console.warn(`${m.key}: no auction file, skipped`); continue; }
  const d = read(`${m.key}.json`), a = read(`${m.key}-auction.json`);
  const tl = tierList(d.games.filter(hasDetails), { minGames: MIN_GAMES });
  const rated = new Map([...tl.tiers.flatMap(({ tier, players: ps }) => ps.map((p) => ({ ...p, tier }))), ...tl.unranked]
    .map((p) => [String(p.key), { rating: p.rating, tier: p.tier ?? null, games: p.games }]));
  const r = readDraft(a, d, rated);
  const finish = new Map(r.teams.map((t) => [t.team, t.finish]));
  const rows = [
    ...r.teams.map((t) => ({ id: t.account_id, name: t.captain, captain: true, price: null, team: t.team, games: t.cap.games, wins: t.cap.wins, tier: t.cap.tier,
      rating: t.cap.games >= 2 ? rated.get(String(t.account_id))?.rating ?? null : null })),
    ...r.lots.filter((l) => l.sold_to != null).map((l) => ({ id: l.account_id, name: l.name, captain: false, price: l.price, team: l.sold_to, games: l.games, wins: l.wins, tier: l.tier, rating: l.rating })),
  ];
  const prices = rows.map((x) => x.price), ratings = rows.map((x) => x.rating);
  for (const x of rows) {
    (players[x.id] ??= []).push({
      mini: m.key, name: x.name, captain: x.captain,
      price: x.price, price_pct: percentile(x.price, prices),
      rating: x.rating == null ? null : Math.round(x.rating * 10) / 10, rating_pct: percentile(x.rating, ratings), tier: x.tier,
      games: x.games, wins: x.wins, finish: finish.get(x.team) ?? null,
    });
  }
  minis.push({ key: m.key, name: m.name, teams: r.teams.length, players: rows.length });
  console.log(`${m.key}: ${r.teams.length} teams, ${rows.length} players, ${rows.filter((x) => x.rating != null).length} rated`);
}

// One player per line, so a diff shows whose history changed.
const body = Object.entries(players).map(([id, es]) => `    ${JSON.stringify(id)}: ${JSON.stringify(es)}`).join(",\n");
fs.writeFileSync(path.join(out, "mini-history.json"),
  `{\n  "updated": ${JSON.stringify(new Date().toISOString())},\n  "minis": ${JSON.stringify(minis)},\n  "players": {\n${body}\n  }\n}\n`);
console.log(`mini-history.json: ${Object.keys(players).length} players`);

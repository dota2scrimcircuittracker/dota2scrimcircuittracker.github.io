// public/data/player-pack-pool.json: what Winter player packs draw from (lib/pack-pool.js buildPackPool).
// Every player in public/data/player-pool.json (gen-player-pool.js, run first) with their full set of
// cards and their 3 best stats. { updated, players: [{ account, pos, best, out?, cards }] }
// - out: their team is knocked out of the mini (the admins' bracket in <mini>-groups.json and the mini's
//   synced games, lib/mini-schedule.js eliminatedTeams), so packs stop dealing them.
// - Their locked cards come from the collection Worker's public /player-cards answer. If any player's
//   answer can't be read, nothing is written: a half-read pool would hand out wrong sets.
// - Heroes (for generated cards' pictures): their league games, else their recent pubs (mini-pubs.json).
// - Best stats: their league games across every league file, read at their pool position.
// The collection Worker reads this file from the live site for every pack it opens. Runs in sync.yml
// after the player pool. One player per line, "updated" on its own line, so the "Drop timestamp-only
// changes" step sees real changes only.
import fs from "node:fs";
import { buildPackPool, cardsOf, markOut } from "../../public/lib/pack-pool.js";
import { playoffStage, eliminatedTeams } from "../../public/lib/mini-schedule.js";
import { NEXT_MINI } from "../../public/lib/minis.js";
import { generatable } from "../../public/lib/generated-cards.js";
import { CATALOG, PERSONAL_CATALOG } from "../../public/lib/cosmetics-catalog.js";
import { cardArtOptions } from "../../public/lib/card-art.js";
import { HERO_META } from "../../public/lib/hero-meta.js";
import { playerStatProfile, topStats, modelsFor } from "../../public/lib/card-back.js";
import { mainAccount, playerKey } from "../../public/lib/stats.js";

const COLLECTION_API = "https://steam-auth.ad2lstats.workers.dev/cosmetics"; // as lib/cosmetics.js
const dataDir = new URL("../../public/data/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, dataDir)));
const players = read("player-pool.json").players.map(({ account, pos }) => ({ account, pos }));
const pubs = fs.existsSync(new URL("mini-pubs.json", dataDir)) ? read("mini-pubs.json").players ?? {} : {};

// Every league game, once.
const seen = new Set(), games = [];
for (const f of fs.readdirSync(dataDir).filter((f) => f.endsWith(".json") && !/-(detail|draft|auction|lite)\.json$/.test(f) && !/^player-(pool|pack)/.test(f))) {
  let d;
  try { d = read(f); } catch { continue; }
  if (!Array.isArray(d?.games)) continue;
  for (const g of d.games) { const k = g.match_id ?? g.id; if (k == null || seen.has(k)) continue; seen.add(k); games.push(g); }
}
const heroes = new Map();
for (const m of games) for (const p of m.players ?? []) {
  if (!p.hero) continue;
  const a = Number(mainAccount(p) ?? playerKey(p)), by = heroes.get(a) ?? heroes.set(a, new Map()).get(a);
  const h = by.get(p.hero) ?? by.set(p.hero, { hero: p.hero, games: 0, wins: 0 }).get(p.hero);
  h.games++; h.wins += m.winner != null && m.winner === p.team ? 1 : 0;
}
const heroesOf = (a) => (heroes.has(a) ? [...heroes.get(a).values()] : (pubs[a]?.heroes ?? []).map(([hero, g, w]) => ({ hero, games: g, wins: w })));
const models = modelsFor(games);
const bestOf = (a, pos) => topStats(playerStatProfile(a, pos, games, models)).map((s) => s.stat);

// Their locked cards, 8 requests at a time.
const cardsByAccount = new Map(), failed = [];
let next = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (next < players.length) {
    const { account } = players[next++];
    try {
      const r = await fetch(`${COLLECTION_API}/player-cards/${account}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      cardsByAccount.set(account, cardsOf(await r.json()));
    } catch (e) { failed.push(`${account} (${e.message})`); }
  }
}));
if (failed.length) { console.error(`pack-pool: couldn't read cards for ${failed.join(", ")}; pool left as it was`); process.exit(1); }

const heroId = new Map(HERO_META.map(([id, n]) => [n, id]));
// The players on knocked-out teams.
const has = (f) => fs.existsSync(new URL(f, dataDir)), outAccounts = new Set();
if (has(`${NEXT_MINI.key}.json`) && has(`${NEXT_MINI.key}-groups.json`)) {
  const d = read(`${NEXT_MINI.key}.json`);
  const gone = eliminatedTeams(playoffStage(read(`${NEXT_MINI.key}-groups.json`).playoffs, d, NEXT_MINI.nights), d.teams);
  for (const t of d.teams) if (gone.has(t.id)) for (const p of t.players) outAccounts.add(Number(p.account_id));
}
const pool = markOut(buildPackPool({
  players, cardsByAccount, heroesOf, bestOf, items: generatable(CATALOG, PERSONAL_CATALOG),
  artOf: (h) => cardArtOptions(h).map((o) => o.id), allHeroes: HERO_META.map(([, n]) => n), heroIdOf: (n) => heroId.get(n),
}), outAccounts);
fs.writeFileSync(new URL("player-pack-pool.json", dataDir), `{"updated":${JSON.stringify(new Date().toISOString())},\n"players":[\n${pool.map((p) => JSON.stringify(p)).join(",\n")}\n]}\n`);
const count = (f) => pool.reduce((t, p) => t + p.cards.filter(f).length, 0);
console.log(`pack-pool: ${pool.length} players, ${count(() => true)} cards (${count((c) => c.made)} made, ${count((c) => !c.made)} generated), ${pool.filter((p) => p.best.length).length} with best stats, ${pool.filter((p) => p.out).length} knocked out`);

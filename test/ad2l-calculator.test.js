import { test } from "node:test";
import assert from "node:assert/strict";
import { LEAGUES, leagueFit, lowestLeague, overCap, playerPoints } from "../public/lib/ad2l-calculator.js";
import { DIVISIONS } from "../public/lib/divisions.js";
import { buildSearchIndex, mergePlayers } from "../public/lib/search.js";

const five = (...ranks) => ranks.map((r) => (Array.isArray(r) ? { rank: r[0], mmr: r[1] } : { rank: r }));

// AD2L's own code (dota.playon.gg's application.js, Dec 22 2026), kept as written so ours is checked against it.
const W = { explorer: [[33, -3.5], [34, -3], [35, -2.5], [41, -2], [42, -1], [43, 0], [44, 1], [45, 2]], voyager: [[35, -3.5], [41, -3], [42, -2.5], [43, -2], [44, -1], [45, 0], [51, 1], [52, 2]], challenger: [[44, -3], [45, -2.5], [51, -2], [52, -1], [53, 0], [54, 1], [55, 2], [61, 4]], warrior: [[53, -3], [54, -2.5], [55, -2], [61, -1], [62, 0], [63, 1], [64, 2], [65, 4]], conqueror: [[62, -3], [63, -2.5], [64, -2], [65, -1], [71, 0], [72, 1], [73, 2], [74, 4]], ad2l: [[65, -3.5], [71, -3], [72, -2.5], [73, -2], [74, -1], [75, 0], [80, 1, 0, 5900], [80, 2, 5900, 6200]] };
function theirs(key, team) {
  const e = W[key].map(([rankId, weight, minMmr, maxMmr]) => ({ rankId, weight, minMmr, maxMmr }));
  const high = ({ rank, mmr }) => e.every((i) => i.rankId < rank || (i.maxMmr && mmr > i.maxMmr));
  return team.reduce((t, { rank: i, mmr: n }) => {
    const o = e.find((x) => x.rankId == i && (x.maxMmr === undefined || (n <= x.maxMmr && n >= x.minMmr)))?.weight;
    return o !== undefined ? t + o : e.every((x) => x.rankId > i || (x.minMmr && n < x.minMmr)) ? t + Math.min(...e.map((x) => x.weight)) : high({ rank: i, mmr: n }) ? t + 100 : undefined;
  }, 0);
}
const M = { heroic: { floor: 5600, cap: 6600, avgThreshold: 6100 }, aegis: { floor: 6000, cap: 7200, avgThreshold: 6600 } };
function theirsMmr(key, team) {
  const n = M[key], average = team.map((t) => Math.max(t.mmr, n.floor)).reduce((t, e) => t + e, 0) / 5;
  return team.some((t) => t.mmr > n.cap) ? { state: "cap" } : { state: average > n.avgThreshold ? "high" : "fits", average: Math.round(average) };
}

test("every league matches AD2L's calculator on random teams", () => {
  const ranks = [1, 2, 3, 4, 5, 6, 7].flatMap((m) => [1, 2, 3, 4, 5].map((s) => m * 10 + s)).concat(80, 80, 80);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 4000; i++) {
    const base = Math.floor(rand() * ranks.length);
    const team = Array.from({ length: 5 }, () => { const rank = ranks[Math.min(ranks.length - 1, Math.max(0, base + Math.floor(rand() * 9) - 4))]; return { rank, mmr: rank === 80 ? 5600 + Math.floor(rand() * 1800) : 0 }; });
    for (const key of Object.keys(W)) {
      const t = theirs(key, team), f = leagueFit(key, team);
      if (t >= 50) assert.equal(f.state, "cap", `${key} ${JSON.stringify(team)}`);
      else assert.deepEqual(f, { state: t > 0 ? "high" : "fits", total: t }, `${key} ${JSON.stringify(team)}`);
    }
    for (const key of Object.keys(M)) assert.deepEqual(leagueFit(key, team), theirsMmr(key, team), `${key} ${JSON.stringify(team)}`);
  }
});

test("every division has a reading, and every player needs a rank", () => {
  for (const d of DIVISIONS) assert.ok(LEAGUES.some((l) => l.div === d.key), d.key);
  for (const l of LEAGUES) assert.ok(leagueFit(l.key, five(41, 41, 41, 41, 41)) && DIVISIONS.some((d) => d.key === l.div), l.key);
  assert.deepEqual(leagueFit("explorer", five(43, 44)), { state: "high", total: 1 }, "under five: so far");
  assert.equal(leagueFit("explorer", []), null);
  assert.equal(leagueFit("explorer", five(41, 41, 41, 41, 0)), null);
  assert.equal(leagueFit("explorer", five(41, 41, 41, 41, null)), null);
  assert.equal(playerPoints("explorer", { rank: 11 }), -3.5, "under the lowest row");
});

test("Heroic and Aegis go by average MMR, each with its own floor and cap", () => {
  assert.deepEqual(leagueFit("heroic", five(75, 74, 73, 72, [80, 6500])), { state: "fits", average: 5780 });
  assert.deepEqual(leagueFit("heroic", five(...Array(5).fill([80, 6100]))), { state: "fits", average: 6100 });
  assert.deepEqual(leagueFit("heroic", five([80, 6101], ...Array(4).fill([80, 6100]))).state, "high");
  assert.deepEqual(leagueFit("heroic", five(75, 75, 75, 75, [80, 6601])), { state: "cap" });
  assert.deepEqual(leagueFit("aegis", five(75, 75, 75, 75, [80, 7200])), { state: "fits", average: 6240 });
  assert.deepEqual(leagueFit("aegis", five(...Array(5).fill([80, 6601]))).state, "high");
  assert.deepEqual(leagueFit("aegis", five(75, 75, 75, 75, [80, 7201])), { state: "cap" });
});

test("an Immortal with no MMR: asked for where it matters, over the cap elsewhere", () => {
  const team = five(71, 71, 71, 71, 80);
  assert.deepEqual(leagueFit("ad2l", team), { state: "mmr" });
  assert.deepEqual(leagueFit("heroic", team), { state: "mmr" });
  assert.deepEqual(leagueFit("conqueror", team), { state: "cap" });
});

const KEYS = LEAGUES.map((l) => l.key);
test("the lowest league: the first that fits, from the first player on", () => {
  const low = (...r) => lowestLeague(five(...r), KEYS);
  assert.equal(KEYS[0], "explorer", "lowest first");
  assert.equal(low(43, 43, 43, 43, 43).key, "explorer");
  assert.equal(low(43, 43, 43, 43, 44).key, "voyager");
  assert.equal(low(65, 64, 63, 61, 71).key, "conqueror");
  // Under five: the lowest they can still make, with their own total.
  assert.deepEqual([low(44).key, low(44).final, low(44).counted, low(44).fits.explorer.total], ["explorer", false, 1, 1]);
  assert.deepEqual([low(44, 0, null).key, low(44, 0, null).counted], ["explorer", 1], "unranked players are left out");
  assert.equal(low(45, 45, 45, 45).key, "voyager", "+8 in Explorer: one more player can't bring it back");
  assert.equal(low(51).key, "voyager", "over Explorer's cap alone");
  assert.deepEqual([low(80).key, low(80).needsMmr], ["ad2l", true]);
  assert.deepEqual([low().key, low(0).key], [null, null]);
});

test("the lowest league with Immortals: MMR decides between Champion, Heroic and Aegis", () => {
  const low = (...r) => lowestLeague(five(...r), KEYS);
  assert.deepEqual([low(71, 71, 71, 71, 80).key, low(71, 71, 71, 71, 80).needsMmr], ["ad2l", true]);
  assert.deepEqual([low(71, 71, 71, 71, [80, 6000]).key, low(71, 71, 71, 71, [80, 6000]).needsMmr], ["ad2l", false]);
  assert.equal(low(71, 71, 71, 71, [80, 6500]).key, "heroic");
  assert.equal(low(80, 80, 80, 80, 80).key, "heroic", "too high for Champion whatever their MMR");
  assert.equal(low(...Array(5).fill([80, 6500])).key, "aegis");
  assert.equal(low(71, 71, 71, 71, [80, 7000]).key, "aegis", "over Heroic's cap");
  assert.equal(low(...Array(5).fill([80, 6700])).key, null, "over every league");
  assert.ok(overCap("ad2l", { rank: 80, mmr: 6500 }) && !overCap("ad2l", { rank: 80 }) && overCap("warrior", { rank: 80 }) && !overCap("warrior", { rank: 0 }));
});

test("search results carry a player's medal, from the league they last played in", () => {
  const lg = (key, rank_tier, at) => ({ key, label: key, root: `#/${key}`, data: {
    teams: [{ id: 1, name: "T", players: [{ name: "Ann", account_id: 9, rank_tier }, { name: "Bob", account_id: 8 }] }],
    games: [{ start_time: at, team_a_id: 1, team_b_id: 2, players: [{ name: "Ann", account_id: 9, player_key: "9", team: "a" }] }] } });
  const all = buildSearchIndex([lg("warrior", 61, 1000), lg("ad2l", 72, 2000)]);
  const [ann] = mergePlayers(all.filter((e) => e.account === "9"));
  assert.equal(ann.rank, 72);
  assert.equal(all.find((e) => e.account === "8").rank, null);
});

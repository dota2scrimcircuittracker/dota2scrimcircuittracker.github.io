import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { leaguePodiums, mergePodiums } from "../public/lib/trophies.js";
import { trophiesOf } from "../public/lib/trophies-of.js";

const read = (key) => JSON.parse(readFileSync(new URL(`../public/data/${key}.json`, import.meta.url), "utf8"));
const S47 = { id: "s47champion", season: "S47", name: "Champion" };

test("a finished division: its top three and who played", () => {
  const [l, ...rest] = leaguePodiums(read("s47champion"), S47);
  assert.equal(rest.length, 0);
  assert.deepEqual(l.podium.map((p) => [p.place, p.team]), [[1, "Only The Family"], [2, "Only The Dogs"], [3, "Josh A. South Korea"]]);
  for (const p of l.podium) assert.ok(p.players.length >= 5);
});

test("only rostered players who played: not the bench, not a stand-in", () => {
  const d = read("s47champion"), [before] = leaguePodiums(d, S47), champ = d.teams.find((t) => t.name === "Only The Family");
  champ.players.push({ name: "Bench", account_id: 999 });
  const g = d.games.find((x) => x.team_a_id === champ.id);
  g.players.push({ team: "a", name: "Sub", account_id: 998, player_key: "998" });
  const [after] = leaguePodiums(d, S47);
  assert.deepEqual(after.podium[0].players, before.podium[0].players);
});

test("no trophies before the final is played", () => {
  const d = read("s47champion"), last = Math.max(...d.series.map((s) => s.time));
  d.series = d.series.filter((s) => s.time !== last);
  assert.deepEqual(leaguePodiums(d, S47), []);
});

test("a mini: beaten semifinalists share 3rd; the one being played waits for its final", () => {
  const d = read("summer25"), l = { id: "summer25", season: null, name: "Summer Mini 2025", mini: true };
  assert.deepEqual(leaguePodiums(d, l)[0].podium.map((p) => p.label), ["Champions", "Runners-up", "3rd–4th", "3rd–4th"]);
  assert.deepEqual(leaguePodiums(d, { ...l, lastNight: 2000 }, 1000), []);
  assert.equal(leaguePodiums(d, { ...l, lastNight: 1000 }, 2000).length, 1);
  // Its last playoff game so far is a Bo1, not the grand final.
  const early = read("spring26");
  assert.deepEqual(leaguePodiums(early, { ...l, lastNight: 1000 }, 2000), []);
});

test("a league whose files are gone keeps its trophies; a fresh one replaces its own", () => {
  const L = (id, at, v) => ({ id, at, v });
  assert.deepEqual(mergePodiums([L("old", 1, 1), L("x", 2, 1)], [L("x", 3, 2)]), [L("x", 3, 2), L("old", 1, 1)]);
});

test("a player's trophies: seasons before minis, newest first", () => {
  const P = (place, players) => ({ place, label: `${place}`, team: "T", players });
  const leagues = [{ id: "m", mini: true, name: "Mini", at: 9, podium: [P(1, ["7"])] }, { id: "a", season: "S47", name: "A", at: 1, podium: [P(2, ["7"])] }, { id: "b", season: "S48", name: "B", at: 5, podium: [P(3, ["7"]), P(1, ["8"])] }];
  assert.deepEqual(trophiesOf(leagues, 7).map((t) => [t.id, t.place]), [["b", 3], ["a", 2], ["m", 1]]);
  assert.deepEqual(trophiesOf(leagues, 70), []);
});

test("a past season's bracket survives teams level in the table, and a pair that met twice", () => {
  // S46 Champion: NAD2L Revivalists (seed 1's loser) met Team Awesome after High Ground Homies.
  // S46 Heroic: Ki Ki's Angels' bracket match was read as their tiebreaker.
  const top = (key) => leaguePodiums(read(key), { id: key, season: "S46", name: key })[0].podium.map((p) => [p.place, p.team]);
  assert.deepEqual(top("s46champion"), [[1, "Redacted"], [2, "Dork Horse"], [3, "Team Awesome"]]);
  assert.deepEqual(top("s46heroic"), [[1, "Bonnie Blue’s First-Team 5-Man"], [2, "kerchoo"], [3, "Josh A. Chaos"]]);
  // S46 Challenger: the lower final's games were once counted on the same two teams' upper match.
  assert.deepEqual(top("s46challenger").map(([p]) => p), [1, 2, 3]);
});

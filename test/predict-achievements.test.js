import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { leagueOver, bestBrackets, fantasyChampions, predictAchievements, steamOfUid, winners } from "../public/lib/predict-achievements.js";
import { playoffPicture, bracketsOf } from "../public/lib/playoffs.js";
import { postseasonRows, playedPostseason } from "../public/lib/divisions.js";
import { fitRatings } from "../public/lib/predict.js";
import { playoffWeeks, pickable } from "../public/lib/fantasy.js";

// Voyager S48: grand final played (Quasar Dreams 2–1).
const d = JSON.parse(readFileSync(new URL("../public/data/voyager.json", import.meta.url), "utf8"));
const series = [...d.series, ...playedPostseason(postseasonRows("voyager", d))];
// A bracket that called every played match right.
const perfect = {};
for (const [, b] of bracketsOf(playoffPicture(d.teams, series, fitRatings(d.teams, series), { blank: true }))) for (const m of b.matches) if (m.real && m.key) perfect[m.key] = m.winner;
const early = new Date("2026-10-01T00:00:00Z");

test("steamOfUid takes Steam uids only", () => {
  assert.equal(steamOfUid("steam:17449298"), 17449298);
  assert.equal(steamOfUid("abcDEF123"), null);
  assert.equal(steamOfUid(null), null);
});

test("a league is over once its grand final is played", () => {
  assert.equal(leagueOver("voyager", d), true);
  assert.equal(leagueOver("voyager", { teams: [] }), false);
});

test("best bracket: the top score wins, ties share it, anonymous and late brackets credit nobody", () => {
  const worse = Object.fromEntries(Object.entries(perfect).map(([k, v], i) => [k, i === 0 ? -1 : v]));
  const sent = [
    { league: "voyager", uid: "steam:1", picks: JSON.stringify(perfect), submittedAt: early },
    { league: "voyager", uid: "steam:2", picks: JSON.stringify(perfect), submittedAt: early },
    { league: "voyager", uid: "steam:3", picks: JSON.stringify(worse), submittedAt: early },
    { league: "voyager", uid: "anon", picks: JSON.stringify(perfect), submittedAt: early },
    { league: "voyager", uid: "steam:4", picks: JSON.stringify(perfect), submittedAt: new Date("2027-01-01T00:00:00Z") },
    { league: "explorer", uid: "steam:5", picks: JSON.stringify(perfect), submittedAt: early },
    { league: "voyager", uid: "steam:6", picks: "not json", submittedAt: early },
  ];
  assert.deepEqual(bestBrackets("voyager", d, sent).sort(), [1, 2]);
  // An anonymous bracket alone on top: nobody earns it.
  assert.deepEqual(bestBrackets("voyager", d, [sent[2], sent[3]]), []);
  assert.deepEqual(bestBrackets("voyager", d, []), []);
});

test("fantasy champion: first on the finished league's board, ties share it", () => {
  const weeks = playoffWeeks("voyager", d.series, d.teams);
  assert.ok(weeks.length > 0);
  const w = weeks[0];
  const pool = pickable(d.teams, w).map((p) => p.account);
  assert.ok(pool.length >= 5);
  const at = new Date((w.lock - 3600) * 1000);
  const entry = (account, picks) => ({ league: "voyager", week: w.key, account, name: `p${account}`, picks, captain: null, updatedAt: at });
  const games = d.games;
  const a = entry(11, pool.slice(0, 5)), b = entry(12, pool.slice(0, 5)), c = entry(13, pool.slice(5, 10).length === 5 ? pool.slice(5, 10) : pool.slice(1, 6));
  const now = Date.parse("2027-01-01T00:00:00Z") / 1000;
  const won = fantasyChampions("voyager", d, games, [a, b, c], now);
  assert.ok(won.length >= 1);
  assert.ok(won.includes(11) === won.includes(12), "the same lineup ties");
  // Before the last week locks, nobody has won.
  assert.deepEqual(fantasyChampions("voyager", d, games, [a, b, c], weeks.at(-1).lock - 1), []);
  assert.deepEqual(fantasyChampions("voyager", d, games, [], now), []);
});

test("predictAchievements merges both facts by account", () => {
  const out = predictAchievements({ voyager: { d, games: d.games } }, {
    brackets: [{ league: "voyager", uid: "steam:7", picks: JSON.stringify(perfect), submittedAt: early }], fixes: [], fantasy: [],
  });
  assert.deepEqual(out, { 7: { bestBracket: 1 } });
});

test("when Fav is first, Fav keeps it and the next score earns it too", () => {
  const fav = 173365627;
  assert.deepEqual(winners([{ account: fav, points: 50 }, { account: 2, points: 40 }, { account: 3, points: 40 }, { account: 4, points: 10 }]), [fav, 2, 3]);
  assert.deepEqual(winners([{ account: 2, points: 50 }, { account: fav, points: 40 }]), [2]);
  assert.deepEqual(winners([{ account: fav, points: 50 }, { account: 2, points: 50 }, { account: 3, points: 40 }]), [fav, 2, 3]);
  assert.deepEqual(winners([{ account: fav, points: 50 }]), [fav]);
  assert.deepEqual(winners([{ account: null, points: 50 }, { account: 2, points: 40 }]), []);
  assert.deepEqual(winners([{ account: 2, points: 0 }]), []);
});

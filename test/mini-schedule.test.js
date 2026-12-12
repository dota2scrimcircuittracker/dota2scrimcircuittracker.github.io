import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, parseGroups, teamFor, groupStage, groupTable, resultsFromRecords, matchId, nightStart, bo1Chance, teamStrengths, matchChance, banTargets, teamHeroPool, swissBracket, noGameSeries } from "../public/lib/mini-schedule.js";

// The Groups tab as the sheet had it on Dec 10, 2026 (two of the six groups), before round 1.
const CSV = `"","","Standings","","","Standings",""
"","1","bm1149","0-0","1","fav","0-0"
"","2","dank_smokah","0-0","2","phoenixy","0-0"
"","3","chilidog","0-0","3","finley","0-0"
"","4","angrysun","0-0","4","moozy","0-0"
"","","Group A Matches","","","Group B Matches",""
"","","bm1149","angrysun","","fav","moozy"
"","","dank_smokah","chilidog","","phoenixy","finley"`;

const team = (id, captain) => ({ id, name: `Team ${captain}`, players: [{ name: captain, captain: true, account_id: id * 10 }] });
const TEAMS = [team(1, "bm1149"), team(2, "dank_smokah"), team(3, "mrchilidog._"), team(4, "angrysun"), team(5, "fav"), team(6, "phoenixy"), team(7, "finley_69"), team(8, "moozy7796")];

test("parseGroups reads each group's table and matches", () => {
  const s = parseGroups(parseCsv(CSV));
  assert.deepEqual(s.groups.map((g) => g.key), ["A", "B"]);
  assert.deepEqual(s.groups[0].teams, ["bm1149", "dank_smokah", "chilidog", "angrysun"]);
  assert.equal(s.groups[1].records.moozy, "0-0");
  assert.deepEqual(s.matches.map((m) => `${m.group}${m.round}:${m.a}-${m.b}`), ["A1:bm1149-angrysun", "A1:dank_smokah-chilidog", "B1:fav-moozy", "B1:phoenixy-finley"]);
});

test("teamFor matches the sheet's short names to captains", () => {
  assert.equal(teamFor("chilidog", TEAMS).id, 3);
  assert.equal(teamFor("finley", TEAMS).id, 7);
  assert.equal(teamFor("fav", TEAMS).id, 5);
  assert.equal(teamFor("nobody", TEAMS), null);
  // Two teams hold the name: no guess.
  assert.equal(teamFor("al", [team(1, "alpha"), team(2, "alps")]), null);
});

test("ids are ints by night, group and row; the night starts 9 PM Eastern", () => {
  assert.equal(matchId("2026-12-10", "A", 0), 2026121010);
  assert.equal(matchId("2026-12-10", "F", 4), 2026121064);
  assert.equal(new Date(nightStart("2026-12-10") * 1000).toISOString(), "2026-12-11T02:00:00.000Z");
});

test("results come from the records when they settle a match", () => {
  const ms = [{ a: "w", b: "x", round: 1 }, { a: "y", b: "z", round: 1 }];
  // Round 1 only: 1-0 and 0-1 say who won.
  assert.deepEqual([...resultsFromRecords(ms, { w: "0-1", x: "1-0", y: "1-0", z: "0-1" })], [[0, "b"], [1, "a"]]);
  // Nothing played: nothing settled.
  assert.equal(resultsFromRecords(ms, { w: "0-0", x: "0-0", y: "0-0", z: "0-0" }).size, 0);
  // The whole swiss group: 2-0, 2-1, 1-2, 0-2.
  const all = [...ms, { a: "x", b: "y", round: 2 }, { a: "w", b: "z", round: 2 }, { a: "y", b: "w", round: 3 }];
  const r = resultsFromRecords(all, { x: "2-0", y: "2-1", w: "1-2", z: "0-2" });
  assert.deepEqual([...r].sort(), [[0, "b"], [1, "a"], [2, "a"], [3, "a"], [4, "a"]]);
});

test("groupStage: series in the site's shape, synced games before the sheet", () => {
  const sheet = parseGroups(parseCsv(CSV));
  sheet.groups[0].records = { bm1149: "1-0", angrysun: "0-1", dank_smokah: "0-0", chilidog: "0-0" };
  const start = nightStart("2026-12-10");
  const d = { teams: TEAMS, series: [{ id: 99, home: 3, away: 2, time: start + 600, home_score: 1, away_score: 0 }] };
  const gs = groupStage(sheet, d, "2026-12-10");
  assert.deepEqual(gs.unknown, []);
  const [a1, a2] = gs.series;
  assert.deepEqual([a1.id, a1.home, a1.away, a1.home_score, a1.away_score, a1.from, a1.time], [2026121010, 1, 4, 1, 0, "sheet", start]);
  assert.deepEqual([a2.home, a2.away, a2.home_score, a2.away_score, a2.from, a2.time], [2, 3, 0, 1, "games", start]);
  assert.deepEqual(groupTable(gs.groups[0], gs.series).map((r) => [r.id, r.w, r.l]), [[1, 1, 0], [3, 1, 0], [2, 0, 1], [4, 0, 1]]);
});

test("the model: stronger roster favoured, close to even", () => {
  assert.equal(bo1Chance(5000, 5000), 0.5);
  assert.ok(bo1Chance(5500, 5000) > 0.5 && bo1Chance(5500, 5000) < 0.6);
  const signups = [{ account_id: 10, mmr: 6000, pos: [5, 1, 1, 1, 1] }, { account_id: 20, mmr: 4000, pos: [5, 1, 1, 1, 1] }];
  const st = teamStrengths([team(1, "a"), team(2, "b"), team(3, "c")], signups);
  assert.ok(st.get(1) > st.get(2));
  assert.equal(st.get(3), null);
  assert.ok(matchChance(st, { home: 1, away: 2 }).home > 0.5);
  assert.equal(matchChance(st, { home: 1, away: 3 }), null);
});

test("hero pools and ban targets from pubs", () => {
  const players = [{ account_id: 1, name: "one" }, { account_id: 2, name: "two" }];
  const pubs = { 1: { n: 20, heroes: [["Pudge", 10, 8], ["Axe", 2, 2]] }, 2: { n: 30, heroes: [["Pudge", 4, 1], ["Lion", 9, 3]] } };
  const pool = teamHeroPool(players, (id) => pubs[id]);
  assert.deepEqual(pool.map((h) => [h.hero, h.games]), [["Pudge", 14], ["Lion", 9], ["Axe", 2]]);
  const bans = banTargets(players, (id) => pubs[id]);
  assert.equal(bans[0].hero, "Pudge");
  assert.equal(bans[0].name, "one");
  assert.ok(!bans.some((b) => b.hero === "Axe")); // under 3 games
});

test("swissBracket: slots and places follow the results", () => {
  const g = { key: "A" };
  const m = (n, round, home, away, hs = null, as = null) => ({ group: "A", n, round, home, away, home_score: hs, away_score: as });
  // Nothing played: the sheet's order, no places.
  let b = swissBracket(g, [m(0, 1, 1, 4), m(1, 1, 2, 3), m(2, 2, null, null), m(3, 2, null, null), m(4, 3, null, null)]);
  assert.equal(b.o1.home, 1); assert.equal(b.o2.home, 2); assert.equal(b.wm.n, 2); assert.equal(b.lm.n, 3);
  assert.deepEqual(b.places, { first: null, second: null, third: null, fourth: null });
  // The sheet listed the 0–1 teams first: the Winners' match is the one with the round 1 winners.
  b = swissBracket(g, [m(0, 1, 1, 4, 1, 0), m(1, 1, 2, 3, 0, 1), m(2, 2, 4, 2, 1, 0), m(3, 2, 1, 3, 0, 1), m(4, 3, 1, 4, 1, 0)]);
  assert.equal(b.wm.n, 3); assert.equal(b.lm.n, 2);
  assert.deepEqual(b.places, { first: 3, second: 1, third: 4, fourth: 2 });
});

test("swissBracket: an unscored opener takes its result from round 2", () => {
  const m = (n, round, home, away, hs = null, as = null) => ({ group: "A", n, round, home, away, home_score: hs, away_score: as });
  const b = swissBracket({ key: "A" }, [m(0, 1, 1, 4), m(1, 1, 2, 3, 1, 0), m(2, 2, 4, 2, 0, 1), m(3, 2, 1, 3, 0, 1), m(4, 3, null, null)]);
  assert.equal(b.o1.away_score, 1); assert.equal(b.o1.from, "round 2");
  assert.equal(b.wm.n, 2); assert.equal(b.places.first, 2);
  // Neither opener scored: nothing to go by.
  assert.equal(swissBracket({ key: "A" }, [m(0, 1, 1, 4), m(1, 1, 2, 3), m(2, 2, 4, 2), m(3, 2, 1, 3)]).o1.home_score, null);
});

test("swissBracket: no opener scored, the Elimination match tells the rounds apart", () => {
  const m = (n, round, home, away, hs = null, as = null) => ({ group: "A", n, round, home, away, home_score: hs, away_score: as });
  // Openers 1 v 4 and 2 v 3 unscored; the sheet lists the 0–1 match first; 1 lost the Winners' match to 2.
  const b = swissBracket({ key: "A" }, [m(0, 1, 1, 4), m(1, 1, 2, 3), m(2, 2, 4, 3, 0, 1), m(3, 2, 1, 2, 0, 1), m(4, 3, 3, 1)]);
  assert.equal(b.wm.n, 3);
  assert.deepEqual([b.o1.home_score, b.o2.home_score], [1, 1]);
  assert.deepEqual(b.places, { first: 2, second: null, third: null, fourth: 4 });
});

test("groupStage: a rematch takes the later synced game, not the opener's", () => {
  const sheet = { groups: [{ key: "A", teams: ["a", "b", "c", "d"], records: {} }], matches: [
    { group: "A", n: 0, round: 1, a: "a", b: "d" }, { group: "A", n: 1, round: 1, a: "b", b: "c" },
    { group: "A", n: 2, round: 2, a: "a", b: "b" }, { group: "A", n: 3, round: 2, a: "d", b: "c" }, { group: "A", n: 4, round: 3, a: "b", b: "c" }] };
  const teams = ["a", "b", "c", "d"].map((x, i) => ({ id: i + 1, name: `Team ${x}`, players: [] }));
  const t0 = nightStart("2026-12-10");
  const d = { teams, series: [{ home: 2, away: 3, time: t0 + 60, home_score: 1, away_score: 0 }] };
  let gs = groupStage(sheet, d, "2026-12-10");
  assert.equal(gs.series[1].home_score, 1);
  assert.equal(gs.series[4].home_score, null); // the rematch isn't played yet
  d.series.push({ home: 3, away: 2, time: t0 + 9000, home_score: 1, away_score: 0 });
  gs = groupStage(sheet, d, "2026-12-10");
  assert.deepEqual([gs.series[4].home_score, gs.series[4].away_score], [0, 1]);
});

test("swissBracket: a forfeited round 2 match takes its result from the Elimination match", () => {
  const m = (n, round, home, away, hs = null, as = null) => ({ group: "C", n, round, home, away, home_score: hs, away_score: as });
  // Group C, Dec 10: 3 and 4 lost their openers; 3 v 4 has no game, 3 played the Elimination match.
  const b = swissBracket({ key: "C" }, [m(0, 1, 1, 4, 1, 0), m(1, 1, 2, 3, 1, 0), m(2, 2, 1, 2, 0, 1), m(3, 2, 3, 4), m(4, 3, 3, 1, 0, 1)]);
  assert.equal(b.lm.home_score, 1); assert.equal(b.lm.from, "elimination");
  assert.equal(b.places.fourth, 4);
  // No Elimination match yet: nothing to go on.
  assert.equal(swissBracket({ key: "C" }, [m(0, 1, 1, 4, 1, 0), m(1, 1, 2, 3, 1, 0), m(2, 2, 1, 2, 0, 1), m(3, 2, 3, 4)]).lm.home_score, null);
});

test("noGameSeries: decided matches with no synced game, once each", () => {
  // Group A, Dec 10: neither opener has a game (b v d, a v c); round 2 and the Elimination match do.
  const matches = [["b", "d"], ["a", "c"], ["b", "a"], ["d", "c"], ["c", "b"]].map(([a, b], n) => ({ group: "A", n, round: n < 2 ? 1 : n < 4 ? 2 : 3, a, b }));
  const teams = ["a", "b", "c", "d"].map((x, i) => ({ id: i + 1, name: `Team ${x}`, players: [] }));
  const t0 = nightStart("2026-12-10");
  const g = (id, home, away, at) => ({ id, home, away, time: t0 + at, home_score: 1, away_score: 0 });
  const d = { teams, series: [g(10, 1, 2, 5000), g(11, 3, 4, 5000), g(12, 2, 3, 10000)] };
  const of = (records) => noGameSeries(groupStage({ groups: [{ key: "A", teams: ["a", "b", "c", "d"], records }], matches }, d, "2026-12-10"));
  const won = (l) => l.map((s) => (s.home_score ? [s.home, s.away] : [s.away, s.home]));
  // The sheet's records and the later matches give the same results.
  for (const r of [{ a: "2-0", b: "2-1", c: "1-2", d: "0-2" }, {}]) assert.deepEqual(won(of(r)), [[2, 4], [1, 3]]);
  assert.ok(of({}).every((s) => s.noGame && s.post === false));
  // Their games turn up in a later sync: nothing left to fill in.
  d.series.push(g(13, 2, 4, 60), g(14, 1, 3, 60));
  assert.deepEqual(of({}), []);
  // Not played yet: not counted.
  d.series = [];
  assert.deepEqual(of({}), []);
});

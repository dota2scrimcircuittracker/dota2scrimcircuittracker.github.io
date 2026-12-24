import test from "node:test";
import assert from "node:assert/strict";
import { TREES, idsOf, isSeeding, linksOf, replacedOf } from "../scripts/sync/past-brackets.js";
import { linkedBracket, TBD } from "../public/lib/playoffs.js";

test("every tree sends each match's two teams in and its winner and loser on", () => {
  for (const [name, t] of Object.entries(TREES)) {
    const into = t.map(() => 0);
    for (const [w, l] of t) for (const p of [w, l]) if (p) into[p - 1]++;
    assert.equal(t.filter(([w]) => !w).length, 1, `${name}: one grand final`);
    assert.ok(into.every((n) => n <= 2), `${name}: two teams a match at most`);
    assert.ok(t.every(([w, l], i) => (!w || w > i + 1) && (!l || l > i + 1)), `${name}: only later matches`);
  }
});

test("the round 1 that only sorted the seeds is no series; a real one is", () => {
  assert.equal(isSeeding(["8", 100], { id: 103, home_score: 1, away_score: 0 }), true);
  assert.equal(isSeeding(["8", 100], { id: 101, home_score: 0, away_score: 2 }), false); // S31 Crusader's was played
  assert.equal(isSeeding(["8", 100], { id: 104, home_score: 1, away_score: 0 }), false);
  assert.equal(isSeeding(["16b", 100], { id: 100, home_score: 1, away_score: 0 }), false);
});

test("a match left out passes its team on", () => {
  assert.deepEqual(idsOf(["7", 50]).length, 13);
  // 16 teams with the top lower match a bye (5): 4's loser still meets 11's winner, and 13's feeds on.
  const kept = idsOf(["16", 1]).filter((id) => id !== 5 && id !== 11);
  const to = linksOf(["16", 1], kept);
  assert.deepEqual(to.get(4), [10, 15]); // 11 is gone too: straight to 15
  assert.deepEqual(to.get(22), [null, null]);
  assert.equal(to.has(5), false);
});

test("a round 1 played before the bracket was drawn again links to round 2 by its teams (S30)", () => {
  const b = ["16b", 100, 50];
  assert.deepEqual(idsOf(b).slice(0, 9), [50, 51, 52, 53, 54, 55, 56, 57, 108]);
  assert.deepEqual(replacedOf(b), [100, 101, 102, 103, 104, 105, 106, 107]);
  // 1 beats 2 and meets 3 in 108; 2 has a bye (110), whose winner goes to 114. 4 loses to 5 (111) and is out.
  const all = [{ id: 51, home: 2, away: 1, home_score: 1, away_score: 2 }, { id: 54, home: 5, away: 4, home_score: 2, away_score: 0 },
    { id: 108, home: 3, away: 1 }, { id: 110, home: 2, away: null }, { id: 111, home: 6, away: 5 }];
  const to = linksOf(b, idsOf(b).filter((id) => id !== 110), all);
  assert.deepEqual(to.get(51), [108, 114]);
  assert.deepEqual(to.get(54), [111, null]);
  assert.equal(to.has(100), false);
});

// Every series of an 8-team bracket with the home team winning, but for the seeding round.
const eight = () => {
  const t = linksOf(["8", 1], [5, 6, 7, 8, 9, 10, 11, 12, 13, 14]), W = 7 * 86400;
  const s = (id, wk, home, away, hs = 2, as = 0) => ({ id, time: 1000 + wk * W, home, away, home_score: hs, away_score: as, post: true, best_of: 2 * Math.max(hs, as) - 1, to: t.get(id) });
  return [s(5, 0, 1, 4), s(6, 0, 2, 3), s(7, 0, 5, 8), s(8, 0, 6, 7), s(9, 2, 1, 2), s(10, 1, 3, 5), s(11, 1, 4, 6), s(12, 2, 3, 4), s(13, 3, 2, 3), s(14, 4, 1, 2, 1, 3)];
};

test("a bracket is drawn from its links: sides, weeks, rounds and the champion", () => {
  const b = linkedBracket(eight()), by = new Map(b.matches.map((m) => [m.series_id, m]));
  assert.equal(b.champion, 2);
  assert.deepEqual([5, 7, 10, 9, 12, 13, 14].map((id) => `${by.get(id).side} ${by.get(id).week} ${by.get(id).label}`),
    ["upper 1 Upper round 1", "lower 1 Lower round 1", "lower 2 Lower round 2", "upper 3 Upper final", "lower 3 Lower semifinal", "lower 4 Lower final", "final 5 Grand final"]);
  assert.equal(by.get(14).id, "gf");
  assert.deepEqual(by.get(14).score, [3, 1]);
  assert.deepEqual(by.get(14).result, [1, 3]);
  // Lines join a match to the ones on its own side whose winners play in it.
  assert.deepEqual(by.get(9).from, [by.get(5).id, by.get(6).id]);
  assert.deepEqual(by.get(10).from, [by.get(7).id]);
});

test("an unplayed match stays open, a bye week sends its opponent on, and no links is no bracket", () => {
  const s = eight().map((x) => (x.id === 14 ? { ...x, home_score: 0, away_score: 0 } : x));
  assert.equal(linkedBracket(s).champion, TBD);
  const m = linkedBracket(eight(), (t) => t === 8).matches.find((x) => x.a === 5 && x.b === null);
  assert.deepEqual([m.bye, m.winner, m.loser], [true, 5, null]);
  assert.equal(linkedBracket(eight().map(({ to, ...x }) => x)), null);
});

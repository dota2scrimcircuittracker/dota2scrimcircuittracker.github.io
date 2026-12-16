import test from "node:test";
import assert from "node:assert/strict";
import { isPostseason, groupStage, regularEndOf, seriesBestOf, SEASON } from "../public/lib/divisions.js";
import { PAST_SEASONS, seasonWeight } from "../public/lib/seasons-past.js";

test("a past season's series say which stage they were, whatever this season's dates", () => {
  const late = (SEASON.regularEnd ?? 0) + 30 * 86400;
  assert.equal(isPostseason({ id: 1, time: 100, post: true }), true);
  assert.equal(isPostseason({ id: 2, time: late, post: false }), false);
  assert.deepEqual(groupStage([{ id: 1, post: true }, { id: 2, post: false }]).map((s) => s.id), [2]);
  // This season's series (no flag) still go by SEASON.
  if (SEASON.regularEnd != null) assert.equal(isPostseason({ id: 3, time: late }), true);
});

test("a league's group-stage end and a series' best-of come from its own file when it has them", () => {
  assert.equal(regularEndOf({ regular_end: 123 }), 123);
  assert.equal(regularEndOf({}), SEASON.regularEnd);
  assert.equal(seriesBestOf({ id: -1, best_of: 3 }), 3);
  assert.equal(seriesBestOf({ id: -1 }), undefined);
});

test("past seasons: unique keys, each with a bracket season, weighted below a game this season", () => {
  assert.equal(new Set(PAST_SEASONS.map((s) => s.key)).size, PAST_SEASONS.length);
  for (const s of PAST_SEASONS) {
    assert.ok(Number.isInteger(s.playon) && Number.isInteger(s.playoffs) && s.color, s.key);
    const w = seasonWeight(s, Date.parse(`${s.ended}T00:00:00Z`) + 365 * 86400e3); // a year after it ended
    assert.ok(Math.abs(w - 0.7) < 0.01, `${s.key}: ${w}`);
  }
});

import { playedSeeds } from "../public/lib/playoffs.js";

test("a finished bracket takes its slots from round 1 as played, not the table", () => {
  // Table order 1..9; night one: 1 v 2 and 5 v 4 upper (both teams play again), 3 v 9 and 6 v 7
  // lower (3 and 6 go out).
  const N = 1000, W = 7 * 86400;
  const s = (id, time, home, away) => ({ id, time, home, away, home_score: 2, away_score: 0, post: true });
  const series = [s(1, N, 1, 2), s(2, N, 5, 4), s(3, N, 9, 3), s(4, N, 7, 6), s(5, N + W, 2, 9), s(6, N + W, 4, 7), s(7, N + 2 * W, 1, 5)];
  assert.deepEqual(playedSeeds([1, 2, 3, 4, 5, 6, 7, 8, 9], series), [1, 4, 5, 2, 3, 6, 7, 9]);
  // A bye in round 1 (team 9 not in the table) leaves that slot empty.
  assert.deepEqual(playedSeeds([1, 2, 3, 4, 5, 6, 7, 8], series.map((x) => (x.id === 3 ? { ...x, home: 3, away: 9 } : x.id === 5 ? { ...x, away: 3 } : x))), [1, 4, 5, 2, 3, 6, 7, null]);
  // This season's series (no `post`) leave the table's seeds alone.
  assert.equal(playedSeeds([1, 2], series.map(({ post, ...x }) => x)), null);
});

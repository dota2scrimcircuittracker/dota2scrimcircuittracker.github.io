import { readFileSync } from "node:fs";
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
    assert.ok(Number.isInteger(s.playon) && (Number.isInteger(s.playoffs) || s.playoffs === null) && s.color, s.key);
    const w = seasonWeight(s, Date.parse(`${s.ended}T00:00:00Z`) + 365 * 86400e3); // a year after it ended
    assert.ok(Math.abs(w - 0.7) < 0.01, `${s.key}: ${w}`);
  }
});

import { playedSeeds, playoffPicture, TBD } from "../public/lib/playoffs.js";
import { bracketLost } from "../public/lib/divisions.js";
import { seasonOver, seasonResults } from "../public/lib/wrapped.js";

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

test("a four-team bracket takes its slots from round 1 too", () => {
  // S42 Explorer: 1 v 4 and 2 v 3, the losers meet, then the upper and lower finals.
  const s = (id, time, home, away) => ({ id, time, home, away, home_score: 2, away_score: 0, post: true }), W = 7 * 86400;
  const series = [s(1, 1000, 1, 4), s(2, 1000, 3, 2), s(3, 1000 + W, 2, 4), s(4, 1000 + 2 * W, 1, 3), s(5, 1000 + 3 * W, 3, 2), s(6, 1000 + 4 * W, 1, 3)];
  assert.deepEqual(playedSeeds([1, 2, 3, 4, 5, 6], series), [1, 2, 3, 4]);
});

test("round 1 is still read when one of its matches was a week late", () => {
  // S46 Challenger: 2 v 3 played on Mar 20, the rest on Mar 13.
  const s = (id, time, home, away, hs = 2, as = 0) => ({ id, time, home, away, home_score: hs, away_score: as, post: true }), W = 7 * 86400;
  const series = [s(1, 1000, 1, 4), s(2, 1000, 5, 8), s(3, 1000, 6, 7), s(4, 1000 + W, 2, 3), s(5, 1000 + 2 * W, 3, 5), s(6, 1000 + 2 * W, 4, 6), s(7, 1000 + 3 * W, 1, 2)];
  assert.deepEqual(playedSeeds([1, 2, 3, 4, 5, 6, 7, 8], series), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("every past season's bracket follows its series to the champion", () => {
  for (const { key, playoffs, proved, fromGames } of PAST_SEASONS) {
    const d = JSON.parse(readFileSync(new URL(`../public/data/${key}.json`, import.meta.url), "utf8"));
    const lost = playoffs === null && !proved && !fromGames;
    assert.equal(bracketLost(d.series), lost, key);
    if (lost) continue;
    const b = playoffPicture(d.teams, d.series, new Map(), { blank: true }).divisions[0].bracket;
    const open = b.matches.filter((m) => m.winner === TBD).map((m) => m.id);
    assert.deepEqual(open, [], `${key}: matches with no result`);
    const last = d.series.filter((x) => x.post && x.home_score !== x.away_score).sort((x, y) => x.time - y.time).at(-1);
    assert.equal(b.champion, last.home_score > last.away_score ? last.home : last.away, `${key}: champion`);
  }
});

test("a season whose bracket is lost has playoff records but no places or champion", () => {
  // S40 Explorer/Voyager: the playoff series come from the games.
  const d = { teams: [1, 2, 3].map((id) => ({ id, name: `T${id}`, players: [] })), series: [
    { id: 1, time: 1000, home: 1, away: 2, home_score: 2, away_score: 0, post: false },
    { id: 2, time: 1000 + 7 * 86400, home: 1, away: 2, home_score: 1, away_score: 2, post: true, loose: true, best_of: 3 }] };
  assert.equal(seasonOver(d), true);
  const r = seasonResults(d);
  assert.deepEqual(r.champions, []);
  assert.deepEqual([...r.playoffSeries], [2]);
  assert.equal(r.teams.get(3).playoff, null);
  const { w, l, gw, gl, place, label } = r.teams.get(2).playoff;
  assert.deepEqual({ w, l, gw, gl, place, label }, { w: 1, l: 0, gw: 2, gl: 1, place: null, label: "Made the playoffs" });
});

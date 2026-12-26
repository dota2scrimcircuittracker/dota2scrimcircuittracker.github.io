import test from "node:test";
import assert from "node:assert/strict";
import { abandoned, lineupsOf, seasonTeams, offDate, playoffSeriesOf } from "../scripts/sync/season-teams.js";

// A made-up season: two divisions of four teams (1-4 and 11-14), each playing a round robin weekly.
// Team t's players are t*10+1 ... t*10+5.
const WEEK = 7 * 86400, roster = (t) => [1, 2, 3, 4, 5].map((i) => t * 10 + i);
const ROUNDS = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
function season({ lineup = roster } = {}) {
  const series = [], games = [];
  let id = 1;
  for (const div of [[1, 2, 3, 4], [11, 12, 13, 14]]) ROUNDS.forEach((round, w) => round.forEach(([a, b]) => {
    const home = div[a], away = div[b], time = 1e6 + w * WEEK;
    series.push({ id: series.length + 1, time, home, away, home_score: 2, away_score: 0 });
    for (const k of [0, 1]) games.push({ id: id++, time: time + k * 3600, win: k === 0 ? 0 : 1, sides: k === 0 ? [lineup(home, w), lineup(away, w)] : [lineup(away, w), lineup(home, w)], truth: k === 0 ? [home, away] : [away, home] });
  }));
  return { series, games };
}
const ids = [1, 2, 3, 4, 11, 12, 13, 14];
const right = ({ games }, { sides }) => games.filter((g) => String(sides.get(g.id)) === String(g.truth)).length;

test("sides that share three players are one team, through a stand-in and a roster change", () => {
  const g = (id, a) => ({ id, time: id, win: 0, sides: [a, [91, 92, 93, 94, 95]] });
  const { of } = lineupsOf([g(1, [1, 2, 3, 4, 5]), g(2, [1, 2, 3, 4, 6]), g(3, [1, 2, 3, 7, 6]), g(4, [1, 2, 8, 7, 6]), g(5, [51, 52])]);
  assert.equal(new Set([1, 2, 3, 4].map((i) => of.get(i)[0])).size, 1);
  assert.equal(of.get(5)[0], null); // two public accounts say nothing
});

test("teams are found from their schedule when only a few of today's rosters still hold", () => {
  const s = season();
  // Today: team 1 and team 11 are unchanged, the rest have nobody from that season.
  const teams = ids.map((id) => ({ id, players: [1, 11].includes(id) ? roster(id) : [9000 + id] }));
  const r = seasonTeams({ ...s, teams });
  assert.equal(right(s, r), s.games.length);
  assert.equal(r.found.size, 8);
});

test("today's rosters swapped between divisions are outvoted by the schedule", () => {
  const s = season();
  // Team 2's players have since moved up to team 12's name, and the other way round.
  const teams = ids.map((id) => ({ id, players: roster({ 2: 12, 12: 2 }[id] ?? id) }));
  assert.equal(right(s, seasonTeams({ ...s, teams })), s.games.length);
});

test("a deleted team's games are left out, the others still found", () => {
  const s = season();
  const series = s.series.map((x) => ({ ...x, home: x.home === 3 ? null : x.home, away: x.away === 3 ? null : x.away }));
  const r = seasonTeams({ games: s.games, series, teams: ids.filter((id) => id !== 3).map((id) => ({ id, players: roster(id) })) });
  assert.equal(right(s, r), s.games.filter((g) => !g.truth.includes(3)).length);
  for (const g of s.games.filter((g) => g.truth.includes(3))) assert.equal(r.sides.has(g.id), false);
});

test("a tiebreaker with no series counts within a division, not across two", () => {
  const s = season(), at = 1e6 + 3 * WEEK;
  const extra = [{ id: 901, time: at, win: 0, sides: [roster(1), roster(2)] }, { id: 902, time: at, win: 0, sides: [roster(3), roster(13)] }];
  const series = s.series.filter((x) => !(x.home === 1 && x.away === 2));
  const r = seasonTeams({ games: [...s.games.filter((g) => String([...g.truth].sort()) !== "1,2"), ...extra], series, teams: ids.map((id) => ({ id, division: id < 10 ? "a" : "b", players: roster(id) })) });
  assert.deepEqual(r.sides.get(901), [1, 2]);
  assert.equal(r.sides.has(902), false);
});

const game = (id, day, a, b, winner) => ({ id: String(id), start_time: 1e6 + day * 86400 + id * 3600, team_a_id: a, team_b_id: b, winner, series_id: null });
test("games played off PlayOn's date go to the series with their score", () => {
  const s = (id, day, home, away, home_score, away_score) => ({ id, time: 1e6 + day * 86400, home, away, home_score, away_score });
  // 1 v 2 a week late, 2-0; 3 v 4's score doesn't fit; 5 v 6's series already has its games.
  const late = [game(1, 7, 1, 2, "a"), game(2, 7, 2, 1, "b")], wrong = [game(1, 7, 3, 4, "a"), game(2, 7, 3, 4, "b")], extra = [game(1, 5, 5, 6, "a")];
  const own = { ...game(1, 0, 5, 6, "a"), series_id: 12 };
  const out = offDate([s(10, 0, 1, 2, 2, 0), s(11, 0, 3, 4, 2, 0), s(12, 0, 5, 6, 1, 0)], [...late, ...wrong, ...extra, own]);
  assert.deepEqual([...out], [[late[0], 10], [late[1], 10]]);
});

test("a lost bracket's series come from its games, two nights running as one", () => {
  const x = playoffSeriesOf([game(1, 0, 1, 2, "a"), game(2, 0, 2, 1, "b"), game(3, 1, 1, 2, "b"), game(4, 1, 1, 2, "a"), game(5, 7, 1, 2, "a")]);
  assert.deepEqual(x.map((s) => [s.id, s.home_score, s.away_score, s.loose]), [[1, 3, 1, true], [5, 1, 0, true]]);
});

test("a lobby abandoned and played again isn't a game", () => {
  const g = (match_id, start_time, duration, from = 1) => ({ match_id, start_time, duration, players: Array.from({ length: 10 }, (_, i) => ({ account_id: from + i })) });
  // 1 runs on after its players start 2; 3 starts once 2 is over; 4 is other players at the same time.
  assert.deepEqual(abandoned([g(3, 6000, 2000), g(1, 0, 3100), g(2, 1000, 2400), g(4, 1100, 2400, 50)]), [1]);
  // Players with a hidden profile (no account id) don't count as the same player.
  const hidden = (id, t) => ({ match_id: id, start_time: t, duration: 3000, players: Array.from({ length: 10 }, () => ({ account_id: null })) });
  assert.deepEqual(abandoned([hidden(1, 0), hidden(2, 600)]), []);
});

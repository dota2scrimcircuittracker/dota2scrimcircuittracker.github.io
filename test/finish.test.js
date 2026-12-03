import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { miniStages, groupOrder, groupPlaces, finalStandings, miniMatches, miniResults } from "../public/lib/finish.js";

const S = (home, away, hs, as, time = 0, id = `${home}-${away}-${time}`) => ({ id, home, away, home_score: hs, away_score: as, time });

test("a mini's first night is its group stage", () => {
  const { series, regularEnd } = miniStages([S(1, 2, 1, 0, 1000), S(3, 4, 1, 0, 1000 + 3 * 3600), S(1, 3, 1, 0, 1000 + 7 * 86400)]);
  assert.deepEqual(series.map((s) => s.post), [false, false, true]);
  assert.equal(regularEnd, 1000 + 12 * 3600);
});

test("group order: record, then a tiebreaker, then strength of schedule", () => {
  const rows = [
    { id: 1, w: 2, l: 1, gw: 2, gl: 1, sos: 9 },
    { id: 2, w: 2, l: 0, gw: 2, gl: 0, sos: 3 },
    { id: 3, w: 2, l: 0, gw: 2, gl: 0, sos: 5 },
    { id: 4, w: 0, l: 2, gw: 0, gl: 2, sos: 4 },
  ];
  // A mini: 2-0 above 2-1; the two 2-0 teams by SoS.
  assert.deepEqual(groupOrder(rows, { mini: true }), [3, 2, 1, 4]);
  // AD2L: game wins, so 1, 2 and 3 are level and SoS orders them.
  assert.deepEqual(groupOrder(rows), [1, 3, 2, 4]);
  // A played tiebreaker beats SoS.
  assert.deepEqual(groupOrder(rows, { tiebreaks: [S(2, 3, 2, 1)] }), [1, 2, 3, 4]);
});

test("a mini's group place is the place in the team's own group", () => {
  // Groups {1, 3, 5} and {2, 4, 6}; an unplayed series between them doesn't join them.
  const series = [S(1, 3, 1, 0), S(5, 3, 0, 1), S(2, 4, 1, 0), S(6, 4, 0, 1), S(1, 2, null, null)];
  assert.deepEqual([...groupPlaces([1, 2, 3, 4, 5, 6], series)], [[1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [6, 3]]);
});

test("level on SoS: head to head, then the highest common opponent", () => {
  const level = [1, 2, 3].map((id) => ({ id, w: 1, l: 1, gw: 1, gl: 1, sos: 4 }));
  // 3 beat 2.
  assert.deepEqual(groupOrder(level, { mini: true, series: [S(2, 3, 0, 1)] }), [1, 3, 2]);
  // 1 and 2 never met; both played 5 (the top common opponent: 3 wins) and 6 (1 win). 2 beat 5, 1 lost to it.
  const series = [S(5, 7, 1, 0), S(5, 8, 1, 0), S(1, 5, 0, 1), S(2, 5, 1, 0), S(1, 6, 1, 0), S(6, 2, 1, 0)];
  assert.deepEqual(groupOrder(level.slice(0, 2), { mini: true, series }), [2, 1]);
});

test("double elimination: 1, 2, 3, 4, 5th–6th, 7th–8th, then the rest in group order", () => {
  // S47 Champion's bracket, teams renamed 1-8 (group order 1..8) plus 9 and 10 out in the groups.
  const w = (n) => n * 7 * 86400;
  const bracket = [
    S(1, 8, 2, 1, w(1)), S(2, 7, 2, 0, w(1)), S(3, 6, 2, 0, w(1)), S(4, 5, 2, 1, w(1)),
    S(7, 3, 1, 2, w(2)), S(8, 4, 1, 2, w(2)),
    S(1, 2, 2, 0, w(3)), S(4, 3, 2, 0, w(3)),
    S(2, 4, 2, 0, w(4)),
    S(1, 2, 3, 1, w(5)),
  ];
  const out = finalStandings([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], bracket);
  assert.deepEqual(out.map((r) => [r.id, r.label]), [
    [1, "1st"], [2, "2nd"], [4, "3rd"], [3, "4th"], [7, "5th–6th"], [8, "5th–6th"], [5, "7th–8th"], [6, "7th–8th"], [9, "9th"], [10, "10th"],
  ]);
  assert.equal(out[0].champion, true);
  assert.deepEqual(out[0].playoffs, { w: 3, l: 0 });
  assert.equal(out.at(-1).playoffs, null);
});

test("single elimination with a bye", () => {
  // 1 has a bye into the semis; 2 v 3 and 4 v 5 first.
  const out = finalStandings([1, 2, 3, 4, 5, 6], [S(2, 3, 1, 0, 1), S(4, 5, 0, 1, 2), S(1, 5, 1, 0, 3), S(2, 6, 0, 0, 3), S(1, 2, 0, 1, 4)]);
  assert.deepEqual(out.map((r) => [r.id, r.label]), [[2, "1st"], [1, "2nd"], [5, "3rd"], [3, "4th–5th"], [4, "4th–5th"], [6, "6th"]]);
});

test("no finished final, no standings", () => {
  assert.equal(finalStandings([1, 2], []), null);
  assert.equal(finalStandings([1, 2], [S(1, 2, 1, 1, 1)]), null);
});

const miniData = (key) => {
  const d = JSON.parse(readFileSync(new URL(`../public/data/${key}.json`, import.meta.url), "utf8"));
  return miniMatches({ ...d, series: miniStages(d.series).series });
};

test("miniMatches: a group rematch is two Bo1s, each with its own game", () => {
  const d = miniData("spring24");
  for (const s of d.series.filter((x) => !x.post)) {
    assert.equal(s.home_score + s.away_score, 1);
    const gs = d.games.filter((m) => m.series_id === s.id);
    assert.equal(gs.length, 1);
    assert.equal(gs[0].winner === "a" ? gs[0].team_a_id : gs[0].team_b_id, s.home_score ? s.home : s.away);
  }
});

test("miniResults: a finished mini has one champion and nobody still in", () => {
  for (const key of ["spring24", "winter25", "summer25", "spring26"]) {
    const r = miniResults(miniData(key)), all = [...r.teams.values()];
    assert.equal(r.champions.length, 1, key);
    assert.equal(all.filter((t) => t.playoff?.place === 1).length, 1, key);
    assert.ok(all.every((t) => !t.playoff?.alive), key);
    assert.ok(all.every((t) => t.group.rank >= 1 && t.group.rank <= 4), key);
  }
  // Team Fav, Spring Mini 2024: 2-1 in the group, out in its first playoff game.
  const fav = miniResults(miniData("spring24")).teams.get(1293);
  assert.deepEqual([fav.group.w, fav.group.l, fav.group.rank, fav.playoff.w, fav.playoff.l, fav.playoff.label], [2, 1, 2, 0, 1, "9th–10th"]);
});

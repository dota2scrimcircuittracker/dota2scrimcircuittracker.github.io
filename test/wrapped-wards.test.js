import { test } from "node:test";
import assert from "node:assert/strict";
import { bestWarder, wardFinder, WARD_FINDER_MIN } from "../public/lib/wrapped-more.js";

// A player's rows ({ m, p }): each game has them on team a against five team-b players.
const rows = (n, me, enemyObs) => Array.from({ length: n }, () => {
  const p = { team: "a", ...me };
  const enemies = Array.from({ length: 5 }, (_, i) => ({ team: "b", obs_placed: i === 0 ? enemyObs : 0 }));
  return { m: { players: [p, { team: "a", obs_placed: 99 }, ...enemies] }, p };
});

test("best warder: average ward vision over the games that have it, 5 games at least", () => {
  assert.equal(bestWarder(rows(4, { ward_vision: 10 }, 0)), null);
  assert.equal(bestWarder(rows(5, { ward_vision: 8 }, 0)), 8);
  const mixed = [...rows(5, { ward_vision: 6 }, 0), ...rows(3, { ward_vision: null }, 0)];
  assert.equal(bestWarder(mixed), 6); // games without the number don't drag it down
});

test("best ward finder: enemy observers killed over enemy observers placed, teammates' wards left out", () => {
  assert.equal(wardFinder(rows(5, { obs_killed: 3 }, 10)), 0.3);
  assert.equal(wardFinder(rows(4, { obs_killed: 3 }, 10)), null); // too few games
  assert.equal(wardFinder(rows(5, { obs_killed: 1 }, (WARD_FINDER_MIN - 1) / 5)), null); // too few enemy wards
  assert.equal(wardFinder(rows(5, { obs_killed: null }, 10)), null);
});

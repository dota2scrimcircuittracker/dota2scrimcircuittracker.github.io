import test from "node:test";
import assert from "node:assert/strict";
import { pubCardStats } from "../public/lib/pub-card-stats.js";

const pub = { n: 20, w: 12, pos: [10, 0, 0, 30, 60], main: 5, heroes: [["Lion", 5, 3], ["Pudge", 8, 4], ["Lich", 2, 2], ["Oracle", 1, 0]], recent: [[1, "Lion", 1, 2, 4, 10, 5], [2, "Pudge", 0, 4, 6, 12, 5]] };

test("pubCardStats: pub record, K/D/A averages over every game, top 3 heroes, main role", () => {
  const s = pubCardStats(pub);
  assert.equal(s.source, "pubs");
  assert.equal(s.games, 20);
  assert.equal(s.wins, 12);
  assert.deepEqual([s.k / 20, s.d / 20, s.a / 20], [3, 5, 11]);
  assert.deepEqual(s.top.map((h) => h.hero), ["Pudge", "Lion", "Lich"]);
  assert.deepEqual(s.pos, [10, 0, 0, 30, 60]);
  assert.equal(s.role, 5);
});

test("pubCardStats: what pubs lack stays null; no games is null", () => {
  const s = pubCardStats(pub);
  for (const k of ["gpm", "xpm", "dmg", "lh", "obs", "sen", "heal"]) assert.equal(s[k], null);
  assert.equal(pubCardStats({ n: 0 }), null);
  assert.equal(pubCardStats(undefined), null);
  assert.equal(pubCardStats({ n: 3, w: 1 }).k, null);
});

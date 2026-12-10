import { test } from "node:test";
import assert from "node:assert/strict";
import { playerGames, mapWards, draftGames, draftStyle, allPhases, pickSlots, playerLine } from "../public/lib/mini-esports.js";

// Two players, two games: game 1 together on Radiant (S48, a win), game 2 one of them on Dire (S47, a loss).
// Drafts: [side 0 a / 1 b, pick, hero].
const D1 = [[0, 0, "Axe"], [1, 0, "Lion"], [0, 1, "Pudge"], [1, 1, "Zeus"], [0, 1, "Lina"], [1, 1, "Mars"]];
const D2 = [[1, 0, "Tiny"], [0, 0, "Pudge"], [0, 1, "Ursa"], [1, 1, "Lich"], [1, 1, "Sven"]];
const FILE = {
  leagues: [{ key: "ad2l", name: "S48 Champion", era: "recent" }, { key: "s47warrior", name: "S47 Warrior", era: "historic" }],
  matches: { 1: [0, 1000, D1], 2: [1, 500, D2] },
  players: {
    10: { games: [[1, 0, "Pudge", 1, 5, 1, 1], [2, 1, "Lich", 0, 5, 0, 1]], wards: [[0, 1, 100, 120, 30, 360, 0], [0, 0, 110, 90, 200, -1, 1], [1, 1, 90, 90, 60, 100, 1]] },
    20: { games: [[1, 0, "Lina", 1, 2, 0, 0]], wards: [] },
  },
};

test("playerGames splits by era and attaches wards to their game", () => {
  const all = playerGames(FILE, "all", { 10: "Ten" });
  assert.equal(all.length, 3);
  assert.deepEqual(playerGames(FILE, "recent").map((g) => g.id), ["1", "1"]);
  assert.deepEqual(playerGames(FILE, "historic").map((g) => [g.account, g.side, g.won]), [["10", "b", false]]);
  const ten = all.find((g) => g.account === "10" && g.id === "1");
  assert.equal(ten.name, "Ten");
  assert.equal(ten.wards.length, 2);
  const w = mapWards(all);
  assert.equal(w.length, 3);
  assert.deepEqual(w[0], { kind: "obs", x: 100, y: 120, t: 30, life: 360, killed: false, who: "Ten", hero: "Pudge", side: "a", game: "1" });
});

test("drafts count once per game and side; first pick and bans", () => {
  const games = playerGames(FILE);
  const dg = draftGames(games);
  assert.equal(dg.length, 2); // game 1 (two players, one side) once
  const s = draftStyle(dg);
  assert.equal(s.games, 2);
  assert.equal(s.wins, 1);
  assert.equal(s.first, 1); // game 1: Radiant picked first; game 2: Dire did
  assert.deepEqual(allPhases(s, "bans").map((h) => h.hero).sort(), ["Axe", "Tiny"]);
  assert.deepEqual(allPhases(s, "against").map((h) => h.hero).sort(), ["Lion", "Pudge"]);
  // The captain's drafts only.
  assert.equal(draftGames(games, (g) => g.account === "10" && g.cap).length, 1);
});

test("pick slots and player lines", () => {
  const games = playerGames(FILE);
  const sl = pickSlots(games);
  assert.deepEqual(sl.get("10").slots, [2, 0, 0, 0, 0]); // Pudge, Radiant's 1st pick; Lich, Dire's 1st
  assert.deepEqual(sl.get("20").slots, [0, 1, 0, 0, 0]); // Lina, Radiant's 2nd pick
  const l = playerLine(games.filter((g) => g.account === "10"));
  assert.equal(l.games, 2);
  assert.equal(l.wins, 1);
  assert.equal(l.captained, 1);
  assert.deepEqual(l.pos, [[5, 2]]);
  assert.equal(l.obs, 1); // 2 observers over 2 parsed games
  assert.equal(l.sen, 0.5);
  // No parsed games: no ward rate rather than zero.
  assert.equal(playerLine(games.filter((g) => g.account === "20")).obs, null);
});

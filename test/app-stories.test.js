import { test } from "node:test";
import assert from "node:assert/strict";
import { latestNight, seriesStories, performanceScore, performanceStories, cardStories, orderBySeen, tabOf } from "../public/lib/app-stories.js";

const DAY = 86400000;
const line = (o) => ({ team: "a", name: "P", account_id: 1, hero: "Axe", kills: 5, deaths: 2, assists: 5, gpm: 500, hero_damage: 20000, ...o });
const game = (o) => ({ id: 1, series_id: 10, team_a: "Red", team_b: "Blue", team_a_id: 1, team_b_id: 2, winner: "a", createdAt: 10 * DAY, players: [], ...o });

test("latestNight keeps games within a few days of the newest", () => {
  const gs = [game({ id: 1, createdAt: 10 * DAY }), game({ id: 2, createdAt: 8 * DAY }), game({ id: 3, createdAt: 2 * DAY })];
  assert.deepEqual(latestNight(gs).map((g) => g.id), [1, 2]);
  assert.deepEqual(latestNight([]), []);
});

test("seriesStories groups by series and counts wins by team id, even with sides swapped", () => {
  const gs = [
    game({ id: 1, createdAt: 1 }),
    game({ id: 2, createdAt: 2, team_a: "Blue", team_b: "Red", team_a_id: 2, team_b_id: 1, winner: "b" }), // Red wins again
    game({ id: 3, series_id: 11, createdAt: 3, winner: "b" }),
  ];
  const [newest, older] = seriesStories(gs);
  assert.equal(newest.id, "series-11");
  assert.deepEqual(older.score, [2, 0]);
  assert.equal(older.winner, "a");
  assert.deepEqual(older.games, [1, 2]);
});

test("performanceScore skips quiet lines and rewards wins and multi-kills", () => {
  const g = game();
  assert.equal(performanceScore(g, line({ kills: 1, assists: 2 })), 0);
  const base = performanceScore(g, line({ team: "b" }));
  assert.ok(performanceScore(g, line()) > base); // a win
  assert.ok(performanceScore(g, line({ team: "b", multi: [0, 0, 0, 1] })) > base + 20); // a rampage
});

test("performanceStories keeps each player's best game once, best first", () => {
  const gs = [
    game({ id: 1, players: [line({ account_id: 1, kills: 10 }), line({ account_id: 2, kills: 20, team: "b" })] }),
    game({ id: 2, players: [line({ account_id: 1, kills: 30 })] }),
  ];
  const out = performanceStories(gs);
  assert.deepEqual(out.map((s) => [s.account, s.kills]), [[1, 30], [2, 20]]);
  assert.equal(out[0].win, true);
  assert.equal(out[1].team, "Blue");
});

test("cardStories groups card posts by player, newest first", () => {
  const posts = [
    { id: "a", kind: "card", account: 1, at: 1 }, { id: "b", kind: "card", account: 2, at: 5 },
    { id: "c", kind: "card", account: 1, at: 9 }, { id: "d", kind: "user", account: 3, at: 10 },
  ];
  const out = cardStories(posts);
  assert.deepEqual(out.map((s) => [s.account, s.posts.map((p) => p.id)]), [["1", ["c", "a"]], ["2", ["b"]]]);
});

test("orderBySeen moves opened stories to the end", () => {
  const list = [{ id: "x" }, { id: "y" }, { id: "z" }];
  assert.deepEqual(orderBySeen(list, new Set(["x"])).map((s) => s.id), ["y", "z", "x"]);
});

test("tabOf maps routes to the bottom bar's tabs", () => {
  assert.equal(tabOf("#/gallery/feed"), "home");
  assert.equal(tabOf("#/gallery/customize"), "create");
  assert.equal(tabOf("#/gallery/packs"), "me");
  assert.equal(tabOf("#/gallery"), "me");
  assert.equal(tabOf("#/"), "leagues");
  assert.equal(tabOf("#/heroic"), "leagues");
  assert.equal(tabOf("#/heroic/standings"), "leagues");
  assert.equal(tabOf("#/all/players"), "stats");
  assert.equal(tabOf("#/heroic/hero/axe"), "stats");
  assert.equal(tabOf("#/privacy"), null);
});

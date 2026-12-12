import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareLines, hasDetails } from "../public/lib/stats.js";

const games = (k) => JSON.parse(readFileSync(new URL(`../public/data/${k}.json`, import.meta.url))).games
  .map((g) => ({ ...g, winner: g.winner ?? "a" })).filter(hasDetails);
const conq = games("conqueror"), heroic = games("heroic");
const keys = (ms) => new Set(ms.flatMap((m) => m.players.map((p) => p.player_key)));
const inConq = keys(conq), inHeroic = keys(heroic);

test("a player with games in the league is compared on those alone", () => {
  const key = [...inConq].find((k) => inHeroic.has(k)) ?? [...inConq][0];
  const r = compareLines(conq, [...conq, ...heroic], key);
  assert.equal(r.elsewhere, false);
  assert.equal(r.players.find((p) => p.key === key).games, conq.filter((m) => m.players.some((p) => p.player_key === key)).length);
});

test("a player with none there is compared on their games in other leagues, and nobody else's line changes", () => {
  const key = [...inHeroic].find((k) => !inConq.has(k));
  const base = compareLines(conq, [], [...inConq][0]).players;
  const r = compareLines(conq, [...conq, ...heroic], key);
  assert.equal(r.elsewhere, true);
  assert.equal(r.players.find((p) => p.key === key).games, heroic.filter((m) => m.players.some((p) => p.player_key === key)).length);
  assert.deepEqual(r.players.filter((p) => p.key !== key), base);
});

test("a player with no detailed games anywhere has no line", () => {
  const r = compareLines(conq, conq, "1");
  assert.equal(r.elsewhere, false);
  assert.ok(!r.players.some((p) => p.key === "1"));
});

import test from "node:test";
import assert from "node:assert/strict";
import { uniqueArt } from "../public/lib/unique-art.js";

const h = (hero, games, wins = 0) => ({ hero, games, wins });
const two = () => [null, "vert"];

test("uniqueArt: players share a hero with different art; most games gets the first art", () => {
  const out = uniqueArt([
    { account: 2, heroes: [h("Spirit Breaker", 2)] },
    { account: 1, heroes: [h("Spirit Breaker", 8), h("Axe", 3)] },
  ], two);
  assert.deepEqual(out.get(1), { hero: "Spirit Breaker", art: null });
  assert.deepEqual(out.get(2), { hero: "Spirit Breaker", art: "vert" });
});

test("uniqueArt: once a hero's art is all taken, the next hero of theirs", () => {
  const out = uniqueArt([
    { account: 1, heroes: [h("Pudge", 9)] },
    { account: 2, heroes: [h("Pudge", 5)] },
    { account: 3, heroes: [h("Pudge", 1), h("Lion", 1)] },
  ], two);
  assert.deepEqual(out.get(3), { hero: "Lion", art: null });
});

test("uniqueArt: no games gets a hero from the full list; every picture distinct and stable", () => {
  const players = [{ account: 1, heroes: [h("Axe", 5)] }, { account: 2 }, { account: 3 }];
  const out = uniqueArt(players, two, ["Axe", "Zeus"]);
  const pics = [...out.values()].map((x) => `${x.hero}|${x.art}`);
  assert.equal(new Set(pics).size, 3);
  assert.deepEqual(out, uniqueArt(players, two, ["Axe", "Zeus"]));
});

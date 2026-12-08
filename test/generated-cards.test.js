import test from "node:test";
import assert from "node:assert/strict";
import { slideCards, generatedDesign, generatable } from "../public/lib/generated-cards.js";
import { uniqueArt } from "../public/lib/unique-art.js";

const d = (n) => ({ border: `b${n}` });
const shape = (cards) => cards.map((c) => `${c.rarity}:${c.made ? `made(${c.was})` : "gen"}`);

test("slideCards: no made cards -> generated common and rare", () => {
  assert.deepEqual(shape(slideCards([{ rarity: "common", design: null }])), ["rare:gen", "common:gen"]);
});

test("slideCards: one made rare slides to legendary; rare and common generated; epic waits", () => {
  assert.deepEqual(shape(slideCards([{ rarity: "rare", design: d(1) }, { rarity: "common", design: null }])), ["legendary:made(rare)", "rare:gen", "common:gen"]);
});

test("slideCards: made cards keep their order from the top; four made fill everything", () => {
  const two = slideCards([{ rarity: "epic", design: d(1) }, { rarity: "rare", design: d(2) }, { rarity: "common", design: null }]);
  assert.deepEqual(shape(two), ["legendary:made(epic)", "epic:made(rare)", "rare:gen", "common:gen"]);
  assert.equal(two[0].design.border, "b1");
  const four = slideCards(["legendary", "epic", "rare", "common"].map((r, i) => ({ rarity: r, design: d(i) })));
  assert.deepEqual(shape(four), ["legendary:made(legendary)", "epic:made(epic)", "rare:made(rare)", "common:made(common)"]);
});

test("slideCards: arcana stays as it is; a later round fills epic too", () => {
  assert.deepEqual(shape(slideCards([{ rarity: "arcana", design: d(9) }, { rarity: "common", design: null }], ["common", "rare", "epic"])), ["arcana:made(arcana)", "epic:gen", "rare:gen", "common:gen"]);
});

test("generatedDesign: rare items only, the same for an account every time, plain common", () => {
  const items = [
    { type: "border", rarity: "rare", id: "ivory", key: "border:ivory" }, { type: "border", rarity: "rare", id: "white", key: "border:white" },
    { type: "border", rarity: "epic", id: "x", key: "border:x" }, { type: "finish", rarity: "rare", id: "f", key: "finish:f" },
  ];
  const a = generatedDesign(5, "rare", items, { hero: 2, art: "vert" });
  assert.ok(["ivory", "white"].includes(a.border));
  assert.equal(a.finish, "f");
  assert.equal(a.autograph, "none");
  assert.deepEqual(a.baseCard, { hero: 2, art: "vert", style: "plain" });
  assert.deepEqual(a, generatedDesign(5, "rare", items, { hero: 2, art: "vert" }));
  assert.equal(generatedDesign(5, "common", items, null).border, "grey");
});

test("generatable leaves out one-offs; uniqueArt's shared used set keeps a second round distinct", () => {
  assert.deepEqual(generatable([{ key: "a" }, { key: "b", drops: false }, { key: "c" }], [{ key: "c" }]).map((i) => i.key), ["a"]);
  const used = new Set(), players = [{ account: 1, heroes: [{ hero: "Axe", games: 3, wins: 1 }] }], art = () => [null, "vert"];
  const first = uniqueArt(players, art, [], used), second = uniqueArt(players, art, [], used);
  assert.notDeepEqual(first.get(1), second.get(1));
});

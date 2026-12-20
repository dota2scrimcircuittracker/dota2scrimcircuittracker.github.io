import test from "node:test";
import assert from "node:assert/strict";
import { galleryPage, matchCards } from "../public/parts/app-gallery.js";

const cards = [
  { slot: 0, player: "Käel", team: "River", name: "First blood" },
  { slot: 1, player: "Night", team: "West", name: "River" },
  { slot: 2, player: "KAEL", team: "West" },
];
const find = (q) => matchCards(cards, q, (c) => c.player, (c) => c.team);

test("app gallery searches across player, team and design without changing the order", () => {
  assert.deepEqual(find("  RIver   "), cards.slice(0, 2));
  assert.deepEqual(find("blood KAEL  river"), [cards[0]]);
  assert.deepEqual(find("kael"), [cards[0], cards[2]]);
  assert.deepEqual(find("card 3"), [cards[2]]);
  assert.deepEqual(find("not-a-name"), []);
  assert.equal(find("  "), cards);
});

test("app gallery switches layouts at the current group and clamps filtered pages", () => {
  assert.deepEqual(galleryPage(205, 17, false), { start: 12, end: 18, size: 6 });
  assert.deepEqual(galleryPage(205, 12, true), { start: 12, end: 13, size: 1 });
  assert.deepEqual(galleryPage(7, 18, false), { start: 6, end: 7, size: 6 });
  assert.deepEqual(galleryPage(7, 18, true), { start: 6, end: 7, size: 1 });
  assert.deepEqual(galleryPage(0, 10, false), { start: 0, end: 0, size: 6 });
});

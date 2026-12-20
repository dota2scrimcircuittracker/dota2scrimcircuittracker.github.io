import test from "node:test";
import assert from "node:assert/strict";
import { packStep } from "../public/parts/app-packs.js";

test("a swipe can select any face-down card to reveal", () => {
  assert.deepEqual(packStep([false, true, false], 2), { label: "Reveal card", index: 2 });
});

test("the next pull skips revealed cards, then wraps to the first unopened one", () => {
  const revealed = [false, true, true, false, true];
  assert.deepEqual(packStep(revealed, 1), { label: "Next card", index: 3 });
  assert.deepEqual(packStep(revealed, 4), { label: "Next card", index: 0 });
});

test("a completed pack returns to the list without opening another", () => {
  for (const size of [1, 3, 5, 6]) {
    assert.deepEqual(packStep(Array(size).fill(true), size - 1), { label: "Back to packs", index: -1 });
  }
});

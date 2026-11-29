import { test } from "node:test";
import assert from "node:assert/strict";
import { WINTER, beforeLock, tiebreakOpen } from "../public/lib/winter.js";
test("first mini: cards lock end of Thu Dec 3, tiebreak picks Fri Dec 4, packs open Sat Dec 5 (US Eastern)", () => {
  assert.equal(WINTER.prepAt, Date.parse("2026-11-14T00:00:00Z"));
  assert.equal(WINTER.lockAt, Date.parse("2026-12-04T05:00:00Z"));     // end of Thu Dec 3
  assert.equal(WINTER.tiebreakAt, Date.parse("2026-12-04T05:00:00Z")); // start of Fri Dec 4, right after the lock
  assert.equal(WINTER.opensAt, Date.parse("2026-12-05T05:00:00Z"));    // midnight Sat Dec 5, two days into the Dec 3 mini
  assert.ok(WINTER.prepAt < WINTER.lockAt && WINTER.lockAt <= WINTER.tiebreakAt && WINTER.tiebreakAt < WINTER.opensAt);
  assert.equal(beforeLock(WINTER.lockAt - 1), true);
  assert.equal(beforeLock(WINTER.lockAt), false);
  assert.equal(tiebreakOpen(WINTER.tiebreakAt - 1), false);
  assert.equal(tiebreakOpen(WINTER.tiebreakAt), true);
  assert.equal(tiebreakOpen(WINTER.opensAt - 1), true);
  assert.equal(tiebreakOpen(WINTER.opensAt), false);
});

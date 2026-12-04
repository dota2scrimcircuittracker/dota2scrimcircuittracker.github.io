import { test } from "node:test";
import assert from "node:assert/strict";
import { canRecord, evenSize, frameTimes, loopPlan, seamlessSeconds, MIN_SECONDS } from "../public/lib/slide-video.js";

test("video sides round to even numbers, at least 2", () => {
  assert.equal(evenSize(711.4 * 2), 1422);
  assert.equal(evenSize(677), 678);
  assert.equal(evenSize(0.3), 2);
});

test("frames are evenly spaced from 0, one per 1/fps", () => {
  const t = frameTimes(6000, 30);
  assert.equal(t.length, 180);
  assert.equal(t[0], 0);
  assert.ok(Math.abs(t[1] - 33.333) < 0.01);
  assert.ok(t.at(-1) < 6000);
  assert.equal(frameTimes(0, 30).length, 1);
});

test("no WebCodecs (Node, old browsers): no Video button", () => {
  assert.equal(canRecord(), typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined");
});

test("a length that fits every cycle loops with no crossfade", () => {
  assert.deepEqual(loopPlan([9000], 9000, 30), { seamless: true, fadeMs: 0 });
  assert.deepEqual(loopPlan([3000, 4500], 9000, 30), { seamless: true, fadeMs: 0 });
  assert.deepEqual(loopPlan([], 6000, 30), { seamless: true, fadeMs: 0 });
  // within half a frame still counts
  assert.equal(loopPlan([2995], 6000, 30).seamless, true); // 10 ms over two cycles
  assert.equal(loopPlan([2990], 6000, 30).seamless, false); // 20 ms: more than half a frame
});

test("a length that doesn't fit crossfades, a second at most, a third of a short clip", () => {
  assert.deepEqual(loopPlan([9000], 6000, 30), { seamless: false, fadeMs: 1000 });
  assert.deepEqual(loopPlan([9000], 2400, 30), { seamless: false, fadeMs: 800 });
});

test("the slider starts at the shortest seamless whole-second length", () => {
  assert.equal(seamlessSeconds([9000]), 9);
  assert.equal(seamlessSeconds([1500, 2000]), 6);
  assert.equal(seamlessSeconds([]), MIN_SECONDS);
  assert.equal(seamlessSeconds([9000, 7000]), null); // 63 s, past the slider
});

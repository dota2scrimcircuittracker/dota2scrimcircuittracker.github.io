import test from "node:test";
import assert from "node:assert/strict";
import { fitScale, FIT } from "../public/lib/fit-page.js";

// A page with `fixed` px that never scales (header, title, footer) and `body` px that does.
const page = (fixed, body) => (s) => fixed + body * s;

test("a page that fits, or runs far past the window, keeps its size", () => {
  assert.equal(fitScale(page(300, 600), 900), 1);
  assert.equal(fitScale(page(300, 900), 900), 1); // 33% over
});

test("a page just past the window gets the largest scale that fits", () => {
  const at = page(300, 700), s = fitScale(at, 900); // 11% over
  assert.ok(at(s) <= 900 && at(s + 0.02) > 900, `scale ${s}`);
  assert.ok(s >= FIT.min);
});

test("a page that would need to go under the smallest scale keeps its size", () => {
  assert.equal(fitScale(page(700, 400), 900), 1); // 22% over, but only 400px of it can shrink
});

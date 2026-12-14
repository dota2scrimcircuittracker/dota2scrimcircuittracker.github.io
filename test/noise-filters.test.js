import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// Browsers paint a feTurbulence filter even when its shape is visibility: hidden, so a hidden card's
// noise showed over the card in front of it. A filter has to read its shape to vanish with it.
test("every noise filter in the cosmetics reads its source shape", () => {
  const dir = new URL("../public/lib/", import.meta.url);
  let seen = 0;
  for (const file of readdirSync(dir).filter((f) => /^cosmetics.*\.js$/.test(f))) {
    for (const [filter] of readFileSync(new URL(file, dir), "utf8").matchAll(/<filter id=[\s\S]*?<\/filter>/g)) {
      if (!/<fe(Turbulence|Flood|Image)/.test(filter)) continue;
      seen++;
      assert.match(filter, /SourceGraphic|SourceAlpha/, `${file}: ${filter.slice(0, 120)}`);
    }
  }
  assert.ok(seen > 20, `only ${seen} noise filters found`);
});

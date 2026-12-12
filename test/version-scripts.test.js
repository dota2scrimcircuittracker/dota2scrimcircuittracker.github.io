import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { versionScripts, versionPage } from "../scripts/deploy/version-scripts.js";
import { isStaleBuild, reloadIfStale } from "../public/lib/stale-build.js";

const html = readFileSync("public/index.html", "utf8");
const mapOf = (h) => JSON.parse(h.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);

test("the deploy gives every script an address that changes only with its contents", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "dsl-version-"));
  try {
    mkdirSync(path.join(dir, "lib")); mkdirSync(path.join(dir, "_dev"));
    writeFileSync(path.join(dir, "app.js"), "import './lib/a.js';");
    writeFileSync(path.join(dir, "lib", "a.js"), "export const a = 1;");
    writeFileSync(path.join(dir, "lib", "b.js"), "export const b = 1;");
    writeFileSync(path.join(dir, "_dev", "x.js"), "");
    const build = async () => { writeFileSync(path.join(dir, "index.html"), html); return versionScripts(dir); };
    const one = await build();
    assert.deepEqual(Object.keys(one), ["app.js", "lib/a.js", "lib/b.js"]);
    const page = readFileSync(path.join(dir, "index.html"), "utf8"), map = mapOf(page);
    assert.equal(map.imports["/lib/a.js"], `/lib/a.js?v=${one["lib/a.js"]}`);
    // The page's own script and the map must agree, or app.js would run twice.
    assert.ok(page.includes(`<script type="module" src="${map.imports["/app.js"]}"></script>`));
    assert.deepEqual(map.integrity, mapOf(html).integrity);
    writeFileSync(path.join(dir, "lib", "a.js"), "export const a = 2;");
    const two = await build();
    assert.notEqual(two["lib/a.js"], one["lib/a.js"]);
    assert.equal(two["lib/b.js"], one["lib/b.js"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a page without an import map, or naming a script the build lacks, stops the deploy", () => {
  assert.throws(() => versionPage("<html></html>", { "app.js": "1" }), /no import map/);
  assert.throws(() => versionPage(html, {}), /isn't in the build/);
});

test("only a missing export counts as a stale build", () => {
  for (const m of ["The requested module '../lib/stats.js' does not provide an export named 'compareLines'",
    "The requested module 'https://x/lib/stats.js' doesn't provide an export named: 'compareLines'",
    "Importing binding name 'compareLines' is not found."]) assert.ok(isStaleBuild(new SyntaxError(m)), m);
  assert.ok(!isStaleBuild(new SyntaxError("Unexpected token '<'")));
  assert.ok(!isStaleBuild(new TypeError("Failed to fetch dynamically imported module")));
});

test("a stale build reloads once, then shows the error", () => {
  const mem = new Map(), store = () => ({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) });
  const stale = new SyntaxError("x does not provide an export named 'y'");
  let n = 0;
  const go = (e, now, s = store) => reloadIfStale(e, { store: s, now, reload: () => n++ });
  go(stale, 1e12); assert.equal(n, 1);
  assert.throws(() => go(stale, 1e12 + 5000), stale); assert.equal(n, 1);
  go(stale, 1e12 + 3.6e6); assert.equal(n, 2);
  assert.throws(() => go(new TypeError("x"), 2e12)); 
  assert.throws(() => go(stale, 3e12, () => { throw new Error("blocked"); }), stale);
  assert.equal(n, 2);
});

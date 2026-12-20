// Give every script of the deploy build an address that changes with its contents
// (lib/stats.js -> lib/stats.js?v=1a2b3c4d), so a browser never runs a new page with an old copy
// of another script. GitHub Pages lets browsers keep each file for 10 minutes; without this, the
// 10 minutes after a deploy could mix two builds ("does not provide an export named ...").
// The addresses go in index.html's import map: the scripts themselves stay as written, and a
// script that didn't change keeps its address, so a data sync makes nobody download them again.
// Runs before share-pages.js and wrapped-pages.js, whose pages are copies of index.html.
// Usage: node scripts/deploy/version-scripts.js _site
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKIP = new Set(["data", "img", "fonts", "_dev", "_review", "installed"]);
const scripts = async (dir, at = "") => (await Promise.all((await readdir(path.join(dir, at), { withFileTypes: true })).map((e) => {
  const file = at ? `${at}/${e.name}` : e.name;
  if (e.isDirectory()) return !at && SKIP.has(e.name) ? [] : scripts(dir, file);
  return e.name.endsWith(".js") && file !== "app-sw.js" ? [file] : [];
}))).flat();

// index.html with the addresses in its import map and on its own <script src>.
export function versionPage(html, versions) {
  const MAP = /(<script type="importmap">)([\s\S]*?)(<\/script>)/, SRC = /(<script type="module" src=")\/?([^"?]+)(">)/g;
  if (!MAP.test(html) || !html.match(SRC)) throw new Error("index.html has no import map or module script: update scripts/deploy/version-scripts.js");
  return html
    .replace(MAP, (_, open, json, close) => {
      const map = JSON.parse(json);
      const imports = Object.fromEntries(Object.entries(versions).map(([f, v]) => [`/${f}`, `/${f}?v=${v}`]));
      return `${open}${JSON.stringify({ ...map, imports: { ...map.imports, ...imports } })}${close}`;
    })
    .replace(SRC, (_, open, f, close) => {
      if (!versions[f]) throw new Error(`index.html loads ${f}, which isn't in the build`);
      return `${open}/${f}?v=${versions[f]}${close}`;
    });
}

export async function versionScripts(dir) {
  const files = (await scripts(dir)).sort();
  const versions = Object.fromEntries(await Promise.all(files.map(async (f) =>
    [f, createHash("sha256").update(await readFile(path.join(dir, f))).digest("hex").slice(0, 8)])));
  const index = path.join(dir, "index.html");
  await writeFile(index, versionPage(await readFile(index, "utf8"), versions));
  return versions;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? "_site";
  const versions = await versionScripts(dir);
  console.log(`versioned ${Object.keys(versions).length} scripts`);
  const { buildInstalled } = await import("./installed.js");
  console.log("Standalone app", await buildInstalled(dir));
}

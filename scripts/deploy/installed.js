// Build the standalone app beside the ordinary website. The manifest, site module
// graph, Steam callback, root URL, data files and private installation gate stay put.
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const overlay = fileURLToPath(new URL("../../installed/", import.meta.url));
const assetsAtRoot = new Set(["lib/card-art.js", "lib/card-styles.js", "lib/team-logos.js",
  "pages/wrapped.js", "parts/vs-sound.js"]);

async function collect(root, files) {
  for (const dir of ["", "lib", "pages", "parts"]) {
    const names = await readdir(path.join(root, dir));
    for (const name of names) {
      if (!/\.js$/.test(name) && !(dir === "" && /^app-[\w-]+\.css$/.test(name))) continue;
      if (["sw.js", "app-sw.js", "firebase-config.js"].includes(name)) continue;
      const id = path.posix.join(dir, name);
      files.set(id, path.join(root, id));
    }
  }
}

// Only the existing standalone launch check can select the installed client.
// Read the current revision on launch in case a cached share page outlives a release.
export function selectClient(html, revision) {
  const entry = /<script type="module" src="(\/app\.js\?v=[a-f0-9]+)"><\/script>/;
  if (!entry.test(html)) throw new Error("Expected the versioned website entry before assembling the app");
  return html.replace(entry, (_, site) => `<script type="module">
    if (!document.documentElement.classList.contains("app-mode")) {
      await import("${site}");
    } else {
      let version = "${revision}";
      try {
        const r = await fetch("/installed/version.json", {cache:"no-store",signal:AbortSignal.timeout(3500)});
        if (r.ok) {
          const latest = await r.json();
          if (/^[a-f0-9]{16}$/.test(latest.version)) version = latest.version;
        }
      } catch { /* use this document's version */ }
      try {
        await import("/installed/" + version + "/app.js");
      } catch (e) {
        document.documentElement.classList.remove("app-boot");
        const app = document.getElementById("app");
        const retry = document.createElement("button");
        retry.textContent = "Try again";
        retry.onclick = () => location.reload();
        app.replaceChildren("Couldn’t open the app. Check your connection. ", retry);
        console.error(e);
      }
    }
  </script>`);
}

export async function buildInstalled(dir) {
  const files = new Map();
  await collect(dir, files);
  await collect(overlay, files);
  const sources = new Map();
  const hash = createHash("sha256");
  for (const id of [...files.keys()].sort()) {
    let source = await readFile(files.get(id), "utf8");
    // These modules use import.meta.url for shared art, card CSS and audio.
    // Their JS imports stay relative to the installed tree like every other module.
    if (assetsAtRoot.has(id)) source = source.replaceAll("import.meta.url", `new URL("/${id}", location.origin).href`);
    hash.update(id).update("\0").update(source).update("\0");
    sources.set(id, source);
  }
  const version = hash.digest("hex").slice(0,16);
  const root = path.join(dir, "installed", version);
  for (const sub of ["lib","pages","parts"]) await mkdir(path.join(root, sub), {recursive:true});
  await Promise.all([...sources].map(([id, source]) => writeFile(path.join(root,id),source)));
  await writeFile(path.join(dir,"installed/version.json"),JSON.stringify({version}));
  await writeFile(path.join(dir,"app-sw.js"),await readFile(path.join(overlay,"app-sw.js")));
  const index = path.join(dir, "index.html");
  await writeFile(index, selectClient(await readFile(index,"utf8"),version));
  return version;
}

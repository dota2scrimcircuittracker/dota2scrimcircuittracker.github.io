import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, cp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { versionScripts } from "../scripts/deploy/version-scripts.js";
import { buildInstalled } from "../scripts/deploy/installed.js";

test("a Pages build keeps the website and private installer intact and selects exactly one client", async t => {
  const site = await mkdtemp(path.join(tmpdir(),"ad2l-installed-"));
  t.after(() => rm(site,{ recursive:true, force:true }));
  const read = name => readFile(path.join(site,name),"utf8");
  const source = fileURLToPath(new URL("../public/", import.meta.url));
  await cp(source,site,{ recursive:true, filter: file => !["data","_dev","img","_review","audio","fonts"].includes(path.basename(file)) });
  const versions = await versionScripts(site);
  const original = await read("index.html");
  const version = await buildInstalled(site);
  const built = await read("index.html");
  assert.match(version,/^[0-9a-f]{16}$/);
  assert.equal(JSON.parse(await read("installed/version.json")).version, version);
  assert.equal(built.split('<script type="module">')[0],original.split('<script type="module" src=')[0]);
  for (const [file,hash] of Object.entries(versions)) {
    assert.equal(createHash("sha256").update(await readFile(path.join(site,file))).digest("hex").slice(0,8),hash,file);
  }
  assert.equal(await read("manifest.json"),await readFile(path.join(source,"manifest.json"),"utf8"));
  const launcher = built.split('<script type="module">')[1].split("</script>")[0];
  const run = new (async()=>{}).constructor("document","fetch","load",launcher.replaceAll("import(", "load("));
  for (const [app,latest,want] of [[false,null,"/app.js?v="+versions["app.js"]],[true,null,version],
      [true,"ffeeddccbbaa0099","ffeeddccbbaa0099"],[true,"../../other",version]]) {
    let requests=0;
    const imports = [];
    await run({documentElement:{classList:{contains:name=>name==="app-mode" && app}}},
      async () => {requests++;return {ok:latest!==null,json:async()=>({version:latest})};}, p=>imports.push(p));
    assert.equal(requests, Number(app));
    assert.deepEqual(imports, [app ? "/installed/"+want+"/app.js" : want]);
  }
  const installed = name => read("installed/"+version+"/"+name);
  assert.match(await installed("lib/store.js"),/from "\/firebase-config.js"/);
  assert.match(await installed("lib/app-mode.js"),/register\("\/app-sw.js"/);
  assert.match(await installed("lib/card-styles.js"),/new URL\("\/lib\/card-styles.js", location.origin\)/);
  assert.match(await installed("app-hubs.css"),/\.app-hub\b/);
  assert.doesNotMatch(built,/phone-launch|phone-session|AD2L Test/);
});

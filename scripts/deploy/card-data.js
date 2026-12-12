// Write data/card-data.json into a built copy of public/: every player's card numbers, position,
// tier and team (public/lib/card-stats.js), so the Gallery, Feed and Arcana Cup draw cards without
// downloading every division's games. Uploaded games count too, read from Firestore's public REST
// API. If they can't be read the file isn't written, and the site works the cards out from the full
// files as it does under npm start.
// Usage: node scripts/deploy/card-data.js <site dir>   (the deploy runs it on a copy of public/)
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { packCardData } from "../../public/lib/card-stats.js";
import { DIVISIONS, collectionOf } from "../../public/lib/divisions.js";
import { listAll } from "./firestore-rest.js";

const dir = path.join(path.resolve(process.argv[2] ?? "_site"), "data");
try {
  const divisions = await Promise.all(DIVISIONS.map(async (dv) => {
    const f = path.join(dir, `${dv.key}.json`);
    if (!existsSync(f)) throw new Error(`no ${dv.key}.json`);
    return { key: dv.key, raw: JSON.parse(await readFile(f, "utf8")), uploads: await listAll(collectionOf(dv.key)),
      label: (t) => (dv.views && t.division ? `${dv.short} ${t.division}` : dv.short) };
  }));
  const body = JSON.stringify(packCardData(divisions));
  await writeFile(path.join(dir, "card-data.json"), body);
  console.log(`card-data.json: ${Math.round(body.length / 1024)} KB (${divisions.reduce((n, d) => n + d.uploads.length, 0)} uploaded games)`);
} catch (e) { console.warn(`card-data.json skipped: ${e.message}`); }

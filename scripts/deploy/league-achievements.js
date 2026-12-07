// Write data/league-achievements.json into a built copy of public/: each player's League
// achievements from the postseason as played (public/lib/league-achievements.js), plus Best
// bracket and Fantasy champion for finished leagues (public/lib/predict-achievements.js), read
// from Firestore's public REST API. The collection Worker reads the file from the site.
// If Firestore can't be read, those two are left out and the deploy goes on.
// Usage: node scripts/deploy/league-achievements.js <site dir>   (the deploy runs it on a copy of public/)
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { leagueAchievements } from "../../public/lib/league-achievements.js";
import { predictAchievements, leagueOver } from "../../public/lib/predict-achievements.js";
import { DIVISIONS, collectionOf } from "../../public/lib/divisions.js";
import { asAd2l } from "../../public/lib/unticketed.js";
import { withDerived, isRemake } from "../../public/lib/stats.js";

const dir = path.join(path.resolve(process.argv[2] ?? "_site"), "data");
const files = {};
for (const { key } of DIVISIONS) {
  const f = path.join(dir, `${key}.json`);
  if (existsSync(f)) files[key] = JSON.parse(await readFile(f, "utf8"));
}
const out = leagueAchievements(files);

// Firestore REST: every document of a collection under scrimLeague/data, as plain values.
const BASE = "https://firestore.googleapis.com/v1/projects/pistachio-kitchen/databases/(default)/documents/scrimLeague/data";
const plain = (v) => {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(plain);
  if ("mapValue" in v) return fields(v.mapValue.fields);
  return null;
};
const fields = (f) => Object.fromEntries(Object.entries(f ?? {}).map(([k, v]) => [k, plain(v)]));
async function listAll(collectionId) {
  const docs = [];
  let token = "";
  do {
    const r = await fetch(`${BASE}/${collectionId}?pageSize=300${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`);
    if (!r.ok) throw new Error(`${collectionId}: ${r.status}`);
    const j = await r.json();
    for (const d of j.documents ?? []) docs.push({ id: d.name.split("/").pop(), ...fields(d.fields) });
    token = j.nextPageToken ?? "";
  } while (token);
  return docs;
}

// Only finished leagues can award these, so only they need their uploaded games.
const done = Object.keys(files).filter((key) => leagueOver(key, files[key]));
let predict = {};
if (done.length) {
  try {
    const [brackets, fixes, fantasy] = await Promise.all(["playoff_brackets", "playoff_bracket_fixes", "fantasy"].map(listAll));
    const leagues = {};
    for (const key of done) {
      const d = files[key];
      // Fantasy counts uploaded games as well as the file's (core.js divGames).
      const up = (await listAll(collectionOf(key))).filter((u) => !u.private).map((u) => withDerived(asAd2l(u, d))).filter((g) => !isRemake(g));
      leagues[key] = { d, games: [...d.games, ...up] };
    }
    predict = predictAchievements(leagues, { brackets, fixes, fantasy });
  } catch (e) { console.warn(`Best bracket and Fantasy champion skipped: ${e.message}`); }
}
for (const [a, facts] of Object.entries(predict)) Object.assign((out[a] ??= {}), facts);

await writeFile(path.join(dir, "league-achievements.json"), JSON.stringify(out));
const count = (fact) => Object.values(predict).filter((f) => f[fact]).length;
console.log(`league-achievements.json: ${Object.keys(out).length} players (finished: ${done.join(", ") || "none"}; best bracket ${count("bestBracket")}, fantasy champion ${count("fantasyWin")})`);

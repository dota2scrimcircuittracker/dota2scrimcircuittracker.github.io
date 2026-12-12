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
import { listAll } from "./firestore-rest.js";

const dir = path.join(path.resolve(process.argv[2] ?? "_site"), "data");
const files = {};
for (const { key } of DIVISIONS) {
  const f = path.join(dir, `${key}.json`);
  if (existsSync(f)) files[key] = JSON.parse(await readFile(f, "utf8"));
}
const out = leagueAchievements(files);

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

// Write each team's games in every league into a built copy of public/: data/profile/<league>-<team
// id>.json.gz, and data/profile/index.json with the files each player is in (public/lib/profile-games.js).
// A player's All leagues profile loads those instead of whole divisions. Gzipped here because each
// game is in two files; to make room, the division files are rewritten without line breaks.
// Usage: node scripts/deploy/profile-games.js <site dir>   (the deploy runs it on a copy of public/)
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { splitByTeam } from "../../public/lib/profile-games.js";
import { DIVISIONS } from "../../public/lib/divisions.js";
import { MINIS } from "../../public/lib/minis.js";
import { PAST_SEASONS } from "../../public/lib/seasons-past.js";

const data = path.join(path.resolve(process.argv[2] ?? "_site"), "data"), out = path.join(data, "profile");
await mkdir(out, { recursive: true });
const names = [], players = {};
let bytes = 0, saved = 0;
// One league at a time, so they aren't all in memory at once.
for (const { key } of [...DIVISIONS, ...MINIS, ...PAST_SEASONS]) {
  const file = path.join(data, `${key}.json`);
  if (!existsSync(file)) continue;
  const text = await readFile(file, "utf8"), d = JSON.parse(text), compact = JSON.stringify(d);
  await writeFile(file, compact);
  saved += text.length - compact.length;
  const { files, index } = splitByTeam([[key, d]]);
  for (const [p, list] of Object.entries(index.players)) (players[p] ??= []).push(...list.map((i) => i + names.length));
  names.push(...index.files);
  for (const [name, f] of Object.entries(files)) {
    const body = gzipSync(JSON.stringify(f));
    bytes += body.length;
    await writeFile(path.join(out, `${name}.json.gz`), body);
  }
}
await writeFile(path.join(out, "index.json"), JSON.stringify({ files: names, players }));
const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
console.log(`profile files: ${names.length} teams, ${Object.keys(players).length} players, ${mb(bytes)} (division files ${mb(saved)} smaller)`);

// public/data/past-players.json: which past seasons' divisions each player has a game in, so a profile
// loads only those files, not every past season's (parts/combined.js, lib/past-players.js).
//   node scripts/gen/gen-past-players.js
// Past seasons are finished, so run it once after syncing a new one (docs/maintaining.md, Past seasons).
// { leagues: [<key>, ...], players: { <player key>: [index in leagues, ...] } }, one player per line.
import fs from "node:fs";
import { PAST_SEASONS } from "../../public/lib/seasons-past.js";
import { pastPlayersIndex } from "../../public/lib/past-players.js";

const dir = new URL("../../public/data/", import.meta.url);
const files = PAST_SEASONS.filter((s) => fs.existsSync(new URL(`${s.key}.json`, dir)))
  .map((s) => [s.key, JSON.parse(fs.readFileSync(new URL(`${s.key}.json`, dir), "utf8"))]);
const { leagues, players } = pastPlayersIndex(files);
const rows = Object.entries(players).map(([id, at]) => `${JSON.stringify(id)}:${JSON.stringify(at)}`);
fs.writeFileSync(new URL("past-players.json", dir), `{"leagues":${JSON.stringify(leagues)},\n"players":{\n${rows.join(",\n")}\n}}\n`);
console.log(`past-players.json: ${leagues.length} divisions, ${rows.length} players`);

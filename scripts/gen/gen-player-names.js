// public/data/player-names.json: the name each past mini's players go by now, as the minis' own files
// have the name they signed up to the auction with. { updated, players: { <account id>: { name, aka } } }
// name: from the newest AD2L season they played (lib/auction.js commonNames; their sign-up name if
// none). aka: up to 2 other names they've played under. core.js puts the names in when a mini loads.
// Runs in sync.yml after the data sync. One player per line, with "updated" on its own line, so the
// "Drop timestamp-only changes" step sees real changes.
import fs from "node:fs";
import { DIVISIONS } from "../../public/lib/divisions.js";
import { PAST_SEASONS } from "../../public/lib/seasons-past.js";
import { MINIS } from "../../public/lib/minis.js";
import { akaNames, commonNames } from "../../public/lib/auction.js";

const dir = new URL("../../public/data/", import.meta.url);
const read = (f) => (fs.existsSync(new URL(f, dir)) ? JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")) : null);
const past = new Map();
for (const s of [...PAST_SEASONS].sort((a, b) => b.ended.localeCompare(a.ended))) past.set(s.season, [...(past.get(s.season) ?? []), read(`${s.key}.json`)]);
const seasons = [DIVISIONS.map((d) => read(`${d.key}.json`)), ...past.values()];
// A division file that didn't load would quietly send its players back to older names.
if (seasons[0].some((d) => !d)) throw new Error("a division's data file is missing");
const minis = [...MINIS].reverse().map((m) => read(`${m.key}.json`)).filter(Boolean); // newest first

const common = commonNames(seasons), people = new Map();
for (const d of minis) for (const p of [...d.teams.flatMap((t) => t.players ?? []), ...d.games.flatMap((g) => g.players ?? [])]) {
  const id = p.player_key ?? p.account_id;
  // 0: an account nobody identified, shared by several players.
  if (Number(id) && !people.has(String(id))) people.set(String(id), { account_id: id, name: common.get(String(id)) ?? p.name });
}
const aka = akaNames([...people.values()], [...seasons.flat(), ...minis]);
const rows = [...people].sort((a, b) => a[0] - b[0]).map(([id, p]) => `${JSON.stringify(id)}:${JSON.stringify({ name: p.name, aka: aka.get(id) ?? [] })}`);
fs.writeFileSync(new URL("player-names.json", dir), `{"updated":${JSON.stringify(new Date().toISOString())},\n"players":{\n${rows.join(",\n")}\n}}\n`);
console.log(`player-names: ${rows.length} players`);

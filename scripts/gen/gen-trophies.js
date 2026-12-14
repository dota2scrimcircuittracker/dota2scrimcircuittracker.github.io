// public/data/trophies.json: the top three of every finished AD2L division and mini and who played for
// them, for the trophy case on player profiles (lib/trophies.js, parts/trophies.js).
//   node scripts/gen/gen-trophies.js
// Reads the league files in public/data, nothing from the network. The sync runs it after every
// division (.github/workflows/sync.yml), so a season or mini shows up once its final is played. A new past season or
// mini (lib/seasons-past.js, lib/minis.js) is picked up on the next run.
import fs from "node:fs";
import { DIVISIONS, slugOf } from "../../public/lib/divisions.js";
import { PAST_SEASONS } from "../../public/lib/seasons-past.js";
import { MINIS, NEXT_MINI, withCommonNames } from "../../public/lib/minis.js";
import { isRemovedAccount } from "../../public/lib/removed-accounts.js";
import { leaguePodiums, mergePodiums } from "../../public/lib/trophies.js";

const dir = new URL("../../public/data/", import.meta.url);
const read = (f) => { try { return JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")); } catch (e) { if (e.code === "ENOENT") return null; throw e; } };

const leagues = [
  // A current division's season is named in its own file ("S48 Champion League ...").
  ...DIVISIONS.map((dv) => ({ key: dv.key, name: dv.name, split: !!dv.views, slug: slugOf(dv) })),
  ...PAST_SEASONS.map((s) => ({ key: s.key, id: s.key, season: s.season, name: s.short })),
  // The mini being played counts once its last night (until the morning after) is over.
  ...MINIS.map((m) => ({ key: m.key, id: m.key, season: null, name: m.name, mini: true,
    lastNight: m.key === NEXT_MINI.key ? Date.parse(`${NEXT_MINI.nights.at(-1)}T00:00:00Z`) + 864e5 : null })),
];
// Mini teams go by their captain's name now, as on the mini's pages (player-names.json).
const names = read("player-names.json")?.players ?? {};
const fresh = leagues.flatMap((l) => {
  const d = read(`${l.key}.json`);
  if (!d) return [];
  if (l.mini) withCommonNames(d, (id) => names[id]?.name ?? null);
  const season = l.mini ? null : l.season ?? /^S\d+/.exec(d.season ?? "")?.[0];
  if (!l.mini && !season) { console.warn(`${l.key}: no season in its file, skipped`); return []; }
  return leaguePodiums(d, { ...l, season, id: l.id ?? `${season}${l.slug}`.toLowerCase() });
});
const all = mergePodiums(read("trophies.json")?.leagues ?? [], fresh);
for (const t of all.flatMap((l) => l.podium)) t.players = t.players.filter((id) => !isRemovedAccount(id));
// One podium place per line, so a diff shows what changed.
const body = all.map(({ podium, ...l }) => `    ${JSON.stringify(l).slice(0, -1)},"podium":[\n${podium.map((p) => `      ${JSON.stringify(p)}`).join(",\n")}\n    ]}`).join(",\n");
fs.writeFileSync(new URL("trophies.json", dir), `{\n  "updated": ${JSON.stringify(new Date().toISOString())},\n  "leagues": [\n${body}\n  ]\n}\n`);
console.log(`trophies.json: ${all.length} leagues, ${new Set(all.flatMap((l) => l.podium.flatMap((p) => p.players))).size} players`);

// Past AD2L seasons' divisions, shown read-only (#/<key>/...) like the past minis (lib/minis.js):
// out of the league menu's division list, All Divisions, Fantasy, Wrapped and Firestore.
// Each data file is built once by `npm run sync -- --past <key>`:
//   playon: the division's PlayOn season id (dota.playon.gg/seasons/<id>): teams and series.
//   playoffs: its bracket's PlayOn season id ("S47 Explorer League Playoffs"): the postseason series.
//   league: the season's Dota league id; OpenDota lists its games (/leagues/<id>/matchIds).
//   ended:  the season's last league night (Y-M-D), for how much its games count in a tier.
//   hero:   its most-picked hero (with hero art, no two divisions the same): the Wrapped hub tile's
//           art, so the hub needn't load the data file.
// PlayOn keeps only each team's current roster (its match pages show today's too), so the sync
// learns who played from the season's own games, seeded with those current rosters.
// Colours: the division's own (Aegis takes Heroic's).
import { division } from "./divisions.js";

const colours = (key) => { const { color, dark, text, light, mark } = division(key); return { color, dark, light, ...(text && { text }), ...(mark && { mark }) }; };
const S47 = { season: "S47", league: 19554, ended: "2026-07-30" };
export const PAST_SEASONS = [
  { key: "s47explorer", hero: "Lion", name: "S47 Explorer", short: "Explorer", playon: 654, playoffs: 662, ...S47, ...colours("explorer") },
  { key: "s47voyager", hero: "Warlock", name: "S47 Voyager", short: "Voyager", playon: 655, playoffs: 663, ...S47, ...colours("voyager") },
  { key: "s47challenger", hero: "Lifestealer", name: "S47 Challenger", short: "Challenger", playon: 656, playoffs: 666, ...S47, ...colours("challenger") },
  { key: "s47warrior", hero: "Hoodwink", name: "S47 Warrior", short: "Warrior", playon: 657, playoffs: 667, ...S47, ...colours("warrior") },
  { key: "s47conqueror", hero: "Axe", name: "S47 Conqueror", short: "Conqueror", playon: 658, playoffs: 665, ...S47, ...colours("conqueror") },
  { key: "s47champion", hero: "Rubick", name: "S47 Champion", short: "Champion", playon: 659, playoffs: 669, ...S47, ...colours("ad2l") },
  { key: "s47heroic", hero: "Lich", name: "S47 Heroic", short: "Heroic", playon: 660, playoffs: 668, ...S47, ...colours("heroic") },
  { key: "s47aegis", hero: "Snapfire", name: "S47 Aegis", short: "Aegis", playon: 661, playoffs: 664, ...S47, ...colours("heroic") },
];
export const pastSeason = (key) => PAST_SEASONS.find((s) => s.key === key) ?? null;

// What one of a past season's games counts for in a player profile's All leagues tier rating
// (lib/tiers.js playerTier), against 1 for a game this season: × 0.7 for each year since it ended.
const YEAR = 365.25 * 86400e3;
export const seasonWeight = (s, now = Date.now()) => 0.7 ** (Math.max(0, now - Date.parse(`${s.ended}T00:00:00Z`)) / YEAR);

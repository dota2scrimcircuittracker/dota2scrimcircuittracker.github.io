// Past AD2L seasons' divisions, shown read-only (#/<key>/...) like the past minis (lib/minis.js):
// out of the league menu's division list, All Divisions, Fantasy, Wrapped and Firestore.
// Each data file is built once by `npm run sync -- --past <key>`:
//   playon: the division's PlayOn season id (dota.playon.gg/seasons/<id>): teams and series.
//   playoffs: its bracket's PlayOn season id ("S47 Explorer League Playoffs"): the postseason series.
//   league: the season's Dota league id; OpenDota lists its games (/leagues/<id>/matchIds).
//   ended:  the season's last league night (Y-M-D), for how much its games count in a tier.
//   hero:   its most-picked hero (with hero art, no two divisions of a season the same): the Wrapped hub tile's
//           art, so the hub needn't load the data file.
// PlayOn keeps only each team's current roster (its match pages show today's too), so the sync
// learns who played from the season's own games, seeded with those current rosters.
// Colours: the division's own (Aegis takes Heroic's).
import { division } from "./divisions.js";

const colours = (key) => { const { color, dark, text, light, mark } = division(key); return { color, dark, light, ...(text && { text }), ...(mark && { mark }) }; };
const S43 = { season: "S43", league: 17642, ended: "2025-05-01" };
const S44 = { season: "S44", league: 18126, ended: "2025-08-14" };
const S45 = { season: "S45", league: 18604, ended: "2025-12-18" };
const S46 = { season: "S46", league: 19137, ended: "2026-04-16" };
const S47 = { season: "S47", league: 19554, ended: "2026-07-30" };
export const PAST_SEASONS = [
  { key: "s43voyager", hero: "Lion", name: "S43 Voyager", short: "Voyager", playon: 603, playoffs: 610, ...S43, ...colours("voyager") },
  { key: "s43challenger", hero: "Magnus", name: "S43 Challenger", short: "Challenger", playon: 604, playoffs: 611, ...S43, ...colours("challenger") },
  { key: "s43warrior", hero: "Zeus", name: "S43 Warrior", short: "Warrior", playon: 605, playoffs: 612, ...S43, ...colours("warrior") },
  { key: "s43conqueror", hero: "Tidehunter", name: "S43 Conqueror", short: "Conqueror", playon: 606, playoffs: 613, ...S43, ...colours("conqueror") },
  { key: "s43champion", hero: "Tiny", name: "S43 Champion", short: "Champion", playon: 607, playoffs: 614, ...S43, ...colours("ad2l") },
  { key: "s43heroic", hero: "Jakiro", name: "S43 Heroic", short: "Heroic", playon: 608, playoffs: 615, ...S43, ...colours("heroic") },
  { key: "s44voyager", hero: "Vengeful Spirit", name: "S44 Voyager", short: "Voyager", playon: 616, playoffs: 622, ...S44, ...colours("voyager") },
  { key: "s44challenger", hero: "Jakiro", name: "S44 Challenger", short: "Challenger", playon: 617, playoffs: 623, ...S44, ...colours("challenger") },
  { key: "s44warrior", hero: "Axe", name: "S44 Warrior", short: "Warrior", playon: 618, playoffs: 624, ...S44, ...colours("warrior") },
  { key: "s44conqueror", hero: "Shadow Shaman", name: "S44 Conqueror", short: "Conqueror", playon: 619, playoffs: 625, ...S44, ...colours("conqueror") },
  { key: "s44champion", hero: "Tusk", name: "S44 Champion", short: "Champion", playon: 620, playoffs: 626, ...S44, ...colours("ad2l") },
  { key: "s44heroic", hero: "Ursa", name: "S44 Heroic", short: "Heroic", playon: 621, playoffs: 627, ...S44, ...colours("heroic") },
  { key: "s45voyager", hero: "Juggernaut", name: "S45 Voyager", short: "Voyager", playon: 628, playoffs: 634, ...S45, ...colours("voyager") },
  { key: "s45challenger", hero: "Hoodwink", name: "S45 Challenger", short: "Challenger", playon: 629, playoffs: 635, ...S45, ...colours("challenger") },
  { key: "s45warrior", hero: "Undying", name: "S45 Warrior", short: "Warrior", playon: 630, playoffs: 636, ...S45, ...colours("warrior") },
  { key: "s45conqueror", hero: "Vengeful Spirit", name: "S45 Conqueror", short: "Conqueror", playon: 631, playoffs: 637, ...S45, ...colours("conqueror") },
  { key: "s45champion", hero: "Snapfire", name: "S45 Champion", short: "Champion", playon: 632, playoffs: 638, ...S45, ...colours("ad2l") },
  { key: "s45heroic", hero: "Ursa", name: "S45 Heroic", short: "Heroic", playon: 633, playoffs: 639, ...S45, ...colours("heroic") },
  { key: "s46voyager", hero: "Axe", name: "S46 Voyager", short: "Voyager", playon: 640, playoffs: 647, ...S46, ...colours("voyager") },
  { key: "s46challenger", hero: "Lich", name: "S46 Challenger", short: "Challenger", playon: 641, playoffs: 648, ...S46, ...colours("challenger") },
  { key: "s46warrior", hero: "Witch Doctor", name: "S46 Warrior", short: "Warrior", playon: 642, playoffs: 649, ...S46, ...colours("warrior") },
  { key: "s46conqueror", hero: "Jakiro", name: "S46 Conqueror", short: "Conqueror", playon: 643, playoffs: 650, ...S46, ...colours("conqueror") },
  { key: "s46champion", hero: "Tidehunter", name: "S46 Champion", short: "Champion", playon: 644, playoffs: 651, ...S46, ...colours("ad2l") },
  { key: "s46heroic", hero: "Hoodwink", name: "S46 Heroic", short: "Heroic", playon: 645, playoffs: 652, ...S46, ...colours("heroic") },
  { key: "s46aegis", hero: "Tusk", name: "S46 Aegis", short: "Aegis", playon: 646, playoffs: 653, ...S46, ...colours("heroic") },
  { key: "s47explorer", hero: "Lion", name: "S47 Explorer", short: "Explorer", playon: 654, playoffs: 662, ...S47, ...colours("explorer") },
  { key: "s47voyager", hero: "Warlock", name: "S47 Voyager", short: "Voyager", playon: 655, playoffs: 663, ...S47, ...colours("voyager") },
  { key: "s47challenger", hero: "Lifestealer", name: "S47 Challenger", short: "Challenger", playon: 656, playoffs: 666, ...S47, ...colours("challenger") },
  { key: "s47warrior", hero: "Hoodwink", name: "S47 Warrior", short: "Warrior", playon: 657, playoffs: 667, ...S47, ...colours("warrior") },
  { key: "s47conqueror", hero: "Axe", name: "S47 Conqueror", short: "Conqueror", playon: 658, playoffs: 665, ...S47, ...colours("conqueror") },
  { key: "s47champion", hero: "Rubick", name: "S47 Champion", short: "Champion", playon: 659, playoffs: 669, ...S47, ...colours("ad2l") },
  { key: "s47heroic", hero: "Lich", name: "S47 Heroic", short: "Heroic", playon: 660, playoffs: 668, ...S47, ...colours("heroic") },
  { key: "s47aegis", hero: "Snapfire", name: "S47 Aegis", short: "Aegis", playon: 661, playoffs: 664, ...S47, ...colours("heroic") },
];
// The past seasons, newest first, each with its divisions in table order: for menus and lists.
const SPANS = { S47: "spring–summer 2026", S46: "winter–spring 2026", S45: "fall 2025",
  S44: "spring–summer 2025", S43: "winter–spring 2025" };
export const PAST_BY_SEASON = [...new Set(PAST_SEASONS.map((s) => s.season))].reverse()
  .map((season) => ({ season, long: season.replace(/^S/, "Season "), span: SPANS[season], divisions: PAST_SEASONS.filter((s) => s.season === season) }));
export const pastSeason = (key) => PAST_SEASONS.find((s) => s.key === key) ?? null;

// What one of a past season's games counts for in a player profile's All leagues tier rating
// (lib/tiers.js playerTier), against 1 for a game this season: × 0.7 for each year since it ended.
const YEAR = 365.25 * 86400e3;
export const seasonWeight = (s, now = Date.now()) => 0.7 ** (Math.max(0, now - Date.parse(`${s.ended}T00:00:00Z`)) / YEAR);

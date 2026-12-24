// Past AD2L seasons' divisions, shown read-only (#/<key>/...) like the past minis (lib/minis.js):
// out of the league menu's division list, All Divisions, Fantasy, Wrapped and Firestore.
// Each data file is built once by `npm run sync -- --past <key>`:
//   playon: the division's PlayOn season id (dota.playon.gg/seasons/<id>): teams and series.
//   playoffs: its bracket's PlayOn season id ("S47 Explorer League Playoffs"): the postseason series.
//            null: PlayOn deleted the bracket (S40 Explorer/Voyager's, all of S37's and S36's; S36 Explorer's page,
//            495, is an unplayed draft: a month late, no scores). Its series come from the games.
//   proved: with playoffs null, a source that names the champion and agrees with the bracket the games make, so
//           it's shown as a bracket. S37 Voyager: the champions' own season review, by their captain Icicle
//           (medium.com/@icicle_1130, "AD2L S37 Voyager Champions: Season Review"): upper round 1 lost 1–2 to Petting
//           Zoo Rejects, then 2–0 v Boneheads United, 5 Guys 1 Cup (9 to 5 Guys' name then), Petting Zoo Rejects
//           (lower final) and Nameless (grand final). The other teams' series are from the games.
//   fromGames: with playoffs null, the games alone make the whole bracket, round 1 to the grand final, and no other
//           source names the champion. Shown as a bracket, labelled "worked out from the games" (its trophies too).
//           Not for one with a series missing (S37 Explorer's and Warrior's, S40 Explorer/Voyager's): that stays a list.
//   bracket: [shape, first match id] of a S35-and-older bracket, which PlayOn's page doesn't draw as it was played: AD2L's own
//           records give which match fed which, the ids run in order from the first, and the shapes are in
//           scripts/sync/past-brackets.js. The site draws the bracket from those links, not from round 1's seeds.
//           A third number: the first id of the round 1 that was played, where AD2L drew the bracket again after it (S30
//           Archon, Contender and Intermediate) and filled in the new one's round 1 by hand. The games agree with the first.
//   early:  [league id, first match id]: S30's first night was played on Season 29's ticket.
//   byes:   that bracket's matches nobody had to play, scored 1–0 all the same (series ids).
//   deleted: the id of the team PlayOn now shows as "TBD / Bye", from AD2L's own records, where a division has more than one
//           or its games are few. Its name, if `names` has one, is the team name its own games carry.
//   extra:  playoff matches PlayOn has but its bracket page doesn't link (series ids).
//   drop:   teams that aren't real (S41 Voyager's "Match Test", a placeholder with one unplayed series in S42
//           Conqueror), or signed up and never played (three in S40 Heroic, each with one unscored bye).
//   names:  { team id: name } over PlayOn's (S40 Warrior's "Slugcats (4 Wins - Bye Week)" is a team, not a bye).
//   scores: { series id: [home, away] } in a season with no bracket: a playoff series with a game OpenDota
//           doesn't have: from the review above (S37 Voyager's two), or its winner read off who played on (S37 Champion's).
//   times:  { series id: time } where PlayOn's date is wrong (a S37 Champion week is in 2022).
//   made:   playoff series PlayOn lost with a deleted team, from the games and the bracket (S39 Explorer's and
//           Challenger's round 1; one of Explorer's three games isn't on OpenDota). Id: its first game's.
//   sides:  { series id: team id } for a side PlayOn left blank: the match before it never got a score there, so
//           nobody moved on (S35 Explorer's and Champion's champions: their finals have no score at AD2L, and 2–0 is
//           the games', with no third game between the finalists). Read off the games and the bracket. [home, away] for both, where PlayOn has a
//           placeholder: S37's and S36's tiebreaker nights ("Winner of").
//   league: the season's Dota league id; OpenDota lists its games (/leagues/<id>/matchIds).
//   ended:  the season's last league night (Y-M-D), for how much its games count in a tier.
//   hero:   its most-picked hero (with hero art, no two divisions of a season the same): the Wrapped hub tile's
//           art, so the hub needn't load the data file.
// PlayOn keeps only each team's current roster (its match pages show today's too), so the sync
// learns who played from the season's own games, seeded with those current rosters.
// Colours: the division's own (Aegis takes Heroic's). Up to S34 the divisions had other names: Crusader (Explorer's colours),
// Archon (Voyager's), Contender (Challenger's), Intermediate (Conqueror's) and Divine (Champion's).
import { division } from "./divisions.js";

const colours = (key) => { const { color, dark, text, light, mark } = division(key); return { color, dark, light, ...(text && { text }), ...(mark && { mark }) }; };
const S30 = { season: "S30", league: 12591, early: [12283, 5726657275], ended: "2021-03-06" };
const S31 = { season: "S31", league: 12961, ended: "2021-06-25" };
const S32 = { season: "S32", league: 13322, ended: "2021-10-03" };
const S33 = { season: "S33", league: 13578, ended: "2022-01-27" };
const S34 = { season: "S34", league: 13812, ended: "2022-05-12" };
const S35 = { season: "S35", league: 14160, ended: "2022-08-20" };
const S36 = { season: "S36", league: 14558, ended: "2022-12-08" };
const S37 = { season: "S37", league: 14954, ended: "2023-04-06" };
const S38 = { season: "S38", league: 15318, ended: "2023-08-17" };
const S39 = { season: "S39", league: 15742, ended: "2023-12-21" };
const S40 = { season: "S40", league: 16106, ended: "2024-04-25" };
const S41 = { season: "S41", league: 16585, ended: "2024-08-22" };
const S42 = { season: "S42", league: 17080, ended: "2024-12-19" };
const S43 = { season: "S43", league: 17642, ended: "2025-05-01" };
const S44 = { season: "S44", league: 18126, ended: "2025-08-14" };
const S45 = { season: "S45", league: 18604, ended: "2025-12-18" };
const S46 = { season: "S46", league: 19137, ended: "2026-04-16" };
const S47 = { season: "S47", league: 19554, ended: "2026-07-30" };
export const PAST_SEASONS = [
  { key: "s30archon", hero: "Jakiro", name: "S30 Archon", short: "Archon", playon: 359, playoffs: 373, bracket: ["16b", 13968, 13918], byes: [13918, 13921, 13979, 13980], drop: [13946, 13947], scores: { 13919: [2, 1] }, times: { 13772: 1611280800, 13773: 1611280800, 13774: 1611280800, 13775: 1611280800, 13776: 1611280800, 13777: 1611280800, 13778: 1611795600 }, ...S30, ...colours("voyager") },
  { key: "s30contender", hero: "Mars", name: "S30 Contender", short: "Contender", playon: 360, playoffs: 375, bracket: ["16b", 14012, 13881], byes: [13881, 13884, 14022, 14025], drop: [13946, 13947], deleted: 13895, names: { 13895: "Sol Invictus" }, ...S30, ...colours("challenger") },
  { key: "s30intermediate", hero: "Snapfire", name: "S30 Intermediate", short: "Intermediate", playon: 361, playoffs: 376, bracket: ["16b", 14034, 13859], byes: [13859, 13862, 14045, 14046], drop: [13946, 13947], deleted: 13746, names: { 13746: "Pot Of Greed" }, ...S30, ...colours("conqueror") },
  { key: "s30divine", hero: "Rubick", name: "S30 Divine", short: "Divine", playon: 362, playoffs: 364, bracket: ["16u", 13799], byes: [13811, 13812, 13813, 13814], ...S30, ...colours("ad2l") },
  { key: "s31crusader", hero: "Axe", name: "S31 Crusader", short: "Crusader", playon: 380, playoffs: 402, bracket: ["8", 14601], byes: [14607, 14608], ...S31, ...colours("explorer") },
  { key: "s31archon", hero: "Snapfire", name: "S31 Archon", short: "Archon", playon: 381, playoffs: 399, bracket: ["16b", 14579], deleted: 13960, names: { 13960: "NO VOID SPIRIT" }, ...S31, ...colours("voyager") },
  { key: "s31contender", hero: "Grimstroke", name: "S31 Contender", short: "Contender", playon: 382, playoffs: 404, bracket: ["16b", 14637], deleted: 13970, names: { 13970: "Persephone" }, ...S31, ...colours("challenger") },
  { key: "s31intermediate", hero: "Centaur Warrunner", name: "S31 Intermediate", short: "Intermediate", playon: 383, playoffs: 403, bracket: ["16b", 14513], deleted: 13746, names: { 13746: "Pot Of Greed" }, byes: [14524, 14525, 14526], ...S31, ...colours("conqueror") },
  { key: "s31divine", hero: "Sand King", name: "S31 Divine", short: "Divine", playon: 384, playoffs: 398, bracket: ["16b", 14404], byes: [14415, 14416, 14417], ...S31, ...colours("ad2l") },
  { key: "s32crusader", hero: "Viper", name: "S32 Crusader", short: "Crusader", playon: 405, playoffs: 419, bracket: ["8", 15078], byes: [15084, 15085], drop: [13974], sides: { 14974: 14060, 14975: [14077, 13988] }, times: { 15091: 1632618000 }, ...S32, ...colours("explorer") },
  { key: "s32archon", hero: "Hoodwink", name: "S32 Archon", short: "Archon", playon: 406, playoffs: 426, bracket: ["16", 15298], ...S32, ...colours("voyager") },
  { key: "s32contender", hero: "Lion", name: "S32 Contender", short: "Contender", playon: 407, playoffs: 422, bracket: ["16", 15210], ...S32, ...colours("challenger") },
  { key: "s32intermediate", hero: "Lina", name: "S32 Intermediate", short: "Intermediate", playon: 408, playoffs: 423, bracket: ["16", 15232], names: { 14074: "Pot of Lust" }, ...S32, ...colours("conqueror") },
  { key: "s32divine", hero: "Winter Wyvern", name: "S32 Divine", short: "Divine", playon: 409, playoffs: 424, bracket: ["16", 15254], deleted: 13746, names: { 13746: "Pot Of Greed" }, ...S32, ...colours("ad2l") },
  { key: "s33crusader", hero: "Shadow Shaman", name: "S33 Crusader", short: "Crusader", playon: 427, playoffs: 438, bracket: ["8", 15586], ...S33, ...colours("explorer") },
  { key: "s33archon", hero: "Jakiro", name: "S33 Archon", short: "Archon", playon: 428, playoffs: 437, bracket: ["16", 15564], deleted: 14159, names: { 14159: "GRIN Overwhelming" }, ...S33, ...colours("voyager") },
  { key: "s33contender", hero: "Snapfire", name: "S33 Contender", short: "Contender", playon: 429, playoffs: 439, bracket: ["16", 15600], deleted: 14137, names: { 14137: "Tactical Feeding" }, ...S33, ...colours("challenger") },
  { key: "s33intermediate", hero: "Night Stalker", name: "S33 Intermediate", short: "Intermediate", playon: 430, playoffs: 436, bracket: ["16", 15542], deleted: 13746, names: { 14074: "Pot of Lust", 13746: "Pot Of Greed" }, ...S33, ...colours("conqueror") },
  { key: "s33divine", hero: "Clockwerk", name: "S33 Divine", short: "Divine", playon: 431, playoffs: 435, bracket: ["8", 15528], times: { 15349: 1635210000, 15536: 1641693600, 15541: 1642896000 }, ...S33, ...colours("ad2l") },
  { key: "s34crusader", hero: "Jakiro", name: "S34 Crusader", short: "Crusader", playon: 440, playoffs: 450, bracket: ["8", 15928], ...S34, ...colours("explorer") },
  { key: "s34archon", hero: "Ogre Magi", name: "S34 Archon", short: "Archon", playon: 441, playoffs: 451, bracket: ["16", 15942], deleted: 14137, names: { 14137: "Tactical Feeding" }, ...S34, ...colours("voyager") },
  { key: "s34contender", hero: "Death Prophet", name: "S34 Contender", short: "Contender", playon: 442, playoffs: 452, bracket: ["16", 15964], ...S34, ...colours("challenger") },
  { key: "s34intermediate", hero: "Hoodwink", name: "S34 Intermediate", short: "Intermediate", playon: 443, playoffs: 448, bracket: ["8", 15900], deleted: 13746, names: { 14074: "Pot of Lust", 13746: "Pot Of Greed" }, ...S34, ...colours("conqueror") },
  { key: "s34divine", hero: "Tiny", name: "S34 Divine", short: "Divine", playon: 444, playoffs: 447, bracket: ["16", 15878], ...S34, ...colours("ad2l") },
  { key: "s35explorer", hero: "Jakiro", name: "S35 Explorer", short: "Explorer", playon: 453, playoffs: 461, bracket: ["8", 16302], sides: { 16315: 14278 }, times: { 16312: 1658275980 }, ...S35, ...colours("explorer") },
  { key: "s35voyager", hero: "Shadow Shaman", name: "S35 Voyager", short: "Voyager", playon: 454, playoffs: 467, bracket: ["8", 16393], ...S35, ...colours("voyager") },
  { key: "s35challenger", hero: "Vengeful Spirit", name: "S35 Challenger", short: "Challenger", playon: 455, playoffs: 463, bracket: ["8", 16330], sides: { 16343: 14257 }, times: { 16338: 1658279460, 16342: 1660180380 }, ...S35, ...colours("challenger") },
  { key: "s35warrior", hero: "Juggernaut", name: "S35 Warrior", short: "Warrior", playon: 456, playoffs: 462, bracket: ["7", 16317], deleted: 14245, names: { 13947: "Bye Week", 14245: "Unhung Heroes" }, ...S35, ...colours("warrior") },
  { key: "s35conqueror", hero: "Dawnbreaker", name: "S35 Conqueror", short: "Conqueror", playon: 457, playoffs: 468, bracket: ["8", 16407], names: { 14074: "Pot of Lust" }, sides: { 16420: 13910 }, times: { 16420: 1661033520 }, ...S35, ...colours("conqueror") },
  { key: "s35champion", hero: "Snapfire", name: "S35 Champion", short: "Champion", playon: 458, playoffs: 466, bracket: ["8", 16379], deleted: 13746, names: { 13746: "Pot Of Greed", 14255: "Bark Warden" }, sides: { 16392: 13528 }, ...S35, ...colours("ad2l") },
  { key: "s36explorer", hero: "Jakiro", name: "S36 Explorer", short: "Explorer", playon: 469, playoffs: null, fromGames: true, names: { 13946: "Bye Week" }, ...S36, ...colours("explorer") },
  { key: "s36voyager", hero: "Sniper", name: "S36 Voyager", short: "Voyager", playon: 470, playoffs: null, fromGames: true, ...S36, ...colours("voyager") },
  { key: "s36challenger", hero: "Dawnbreaker", name: "S36 Challenger", short: "Challenger", playon: 471, playoffs: null, fromGames: true, drop: [13946, 14300], sides: { 16724: [9000471, 14239] }, times: { 16525: 1662931896 }, ...S36, ...colours("challenger") },
  { key: "s36warrior", hero: "Marci", name: "S36 Warrior", short: "Warrior", playon: 472, playoffs: null, fromGames: true, drop: [13946], sides: { 16726: [13679, 14335] }, ...S36, ...colours("warrior") },
  { key: "s36conqueror", hero: "Undying", name: "S36 Conqueror", short: "Conqueror", playon: 473, playoffs: null, fromGames: true, drop: [8961, 13946], sides: { 16728: [9000473, 14281] }, ...S36, ...colours("conqueror") },
  { key: "s36champion", hero: "Tiny", name: "S36 Champion", short: "Champion", playon: 474, playoffs: null, fromGames: true, ...S36, ...colours("ad2l") },
  { key: "s37explorer", hero: "Jakiro", name: "S37 Explorer", short: "Explorer", playon: 496, playoffs: null, drop: [14430], sides: { 17064: [7824, 14405] }, ...S37, ...colours("explorer") },
  { key: "s37voyager", hero: "Mirana", name: "S37 Voyager", short: "Voyager", playon: 497, playoffs: null, names: { 13947: "Bye Week" }, proved: true, scores: { 7052887053: [1, 2], 7074547507: [2, 0] }, ...S37, ...colours("voyager") },
  { key: "s37challenger", hero: "Treant Protector", name: "S37 Challenger", short: "Challenger", playon: 498, playoffs: null, fromGames: true, ...S37, ...colours("challenger") },
  { key: "s37warrior", hero: "Snapfire", name: "S37 Warrior", short: "Warrior", playon: 499, playoffs: null, ...S37, ...colours("warrior") },
  { key: "s37conqueror", hero: "Tusk", name: "S37 Conqueror", short: "Conqueror", playon: 500, playoffs: null, fromGames: true, names: { 13946: "Bye Week", 13947: "Bye Week" }, sides: { 17063: [14399, 14302] }, ...S37, ...colours("conqueror") },
  { key: "s37champion", hero: "Rubick", name: "S37 Champion", short: "Champion", playon: 501, playoffs: null, fromGames: true, drop: [13946], names: { 13947: "Bye Week" }, sides: { 17057: [14413, 14419], 17059: [14415, 13755] }, times: Object.fromEntries([16895, 16896, 16897, 16898, 16899, 16900, 16901].map((id) => [id, 1675389600])), scores: { 7074529308: [1, 2] }, ...S37, ...colours("ad2l") },
  { key: "s38voyager", hero: "Spirit Breaker", name: "S38 Voyager", short: "Voyager", playon: 505, playoffs: 534, names: { 14450: "Slugcats" }, ...S38, ...colours("voyager") },
  { key: "s38challenger", hero: "Techies", name: "S38 Challenger", short: "Challenger", playon: 506, playoffs: 533, ...S38, ...colours("challenger") },
  { key: "s38warrior", hero: "Jakiro", name: "S38 Warrior", short: "Warrior", playon: 507, playoffs: 532, ...S38, ...colours("warrior") },
  { key: "s38conqueror", hero: "Windranger", name: "S38 Conqueror", short: "Conqueror", playon: 508, playoffs: 535, names: { 13946: "Bye Week" }, ...S38, ...colours("conqueror") },
  { key: "s38champion", hero: "Snapfire", name: "S38 Champion", short: "Champion", playon: 509, playoffs: 531, names: { 14429: "Bye Week" }, ...S38, ...colours("ad2l") },
  { key: "s38heroic", hero: "Undying", name: "S38 Heroic", short: "Heroic", playon: 510, playoffs: 527, names: { 14460: "Fruits" }, ...S38, ...colours("heroic") },
  { key: "s39explorer", hero: "Ogre Magi", name: "S39 Explorer", short: "Explorer", playon: 536, playoffs: 544, made: [{ id: 7429624947, time: 1699581600, home: 14455, away: 7824, home_score: 2, away_score: 1 }], ...S39, ...colours("explorer") },
  { key: "s39voyager", hero: "Vengeful Spirit", name: "S39 Voyager", short: "Voyager", playon: 537, playoffs: 545, names: { 14450: "Slugcats", 14430: "Bye Week" }, ...S39, ...colours("voyager") },
  { key: "s39challenger", hero: "Jakiro", name: "S39 Challenger", short: "Challenger", playon: 538, playoffs: 547, made: [{ id: 7429622650, time: 1699581600, home: 14502, away: 14334, home_score: 2, away_score: 1 }], ...S39, ...colours("challenger") },
  { key: "s39warrior", hero: "Treant Protector", name: "S39 Warrior", short: "Warrior", playon: 539, playoffs: 552, ...S39, ...colours("warrior") },
  { key: "s39conqueror", hero: "Grimstroke", name: "S39 Conqueror", short: "Conqueror", playon: 540, playoffs: 549, ...S39, ...colours("conqueror") },
  { key: "s39champion", hero: "Pangolier", name: "S39 Champion", short: "Champion", playon: 541, playoffs: 546, ...S39, ...colours("ad2l") },
  { key: "s39heroic", hero: "Dark Willow", name: "S39 Heroic", short: "Heroic", playon: 542, playoffs: 550, drop: [14255], sides: { 17937: 14527 }, ...S39, ...colours("heroic") },
  { key: "s40voyager", hero: "Viper", name: "S40 Explorer/Voyager", short: "Explorer/Voyager", playon: 554, playoffs: null, ...S40, ...colours("voyager") },
  { key: "s40challenger", hero: "Centaur Warrunner", name: "S40 Challenger", short: "Challenger", playon: 555, playoffs: 565, ...S40, ...colours("challenger") },
  { key: "s40warrior", hero: "Abaddon", name: "S40 Warrior", short: "Warrior", playon: 556, playoffs: 563, names: { 14450: "Slugcats" }, sides: { 18262: 14558 }, ...S40, ...colours("warrior") },
  { key: "s40conqueror", hero: "Hoodwink", name: "S40 Conqueror", short: "Conqueror", playon: 557, playoffs: 562, extra: [18244], ...S40, ...colours("conqueror") },
  { key: "s40champion", hero: "Lion", name: "S40 Champion", short: "Champion", playon: 558, playoffs: 564, ...S40, ...colours("ad2l") },
  { key: "s40heroic", hero: "Vengeful Spirit", name: "S40 Heroic", short: "Heroic", playon: 559, playoffs: 560, drop: [13809, 14411, 14471], sides: { 18220: 14563, 18221: 14548 }, ...S40, ...colours("heroic") },
  { key: "s41explorer", hero: "Crystal Maiden", name: "S41 Explorer", short: "Explorer", playon: 566, playoffs: 587, ...S41, ...colours("explorer") },
  { key: "s41voyager", hero: "Axe", name: "S41 Voyager", short: "Voyager", playon: 567, playoffs: 581, drop: [12704], ...S41, ...colours("voyager") },
  { key: "s41challenger", hero: "Hoodwink", name: "S41 Challenger", short: "Challenger", playon: 568, playoffs: 580, ...S41, ...colours("challenger") },
  { key: "s41warrior", hero: "Weaver", name: "S41 Warrior", short: "Warrior", playon: 572, playoffs: 586, ...S41, ...colours("warrior") },
  { key: "s41conqueror", hero: "Jakiro", name: "S41 Conqueror", short: "Conqueror", playon: 569, playoffs: 578, ...S41, ...colours("conqueror") },
  { key: "s41champion", hero: "Vengeful Spirit", name: "S41 Champion", short: "Champion", playon: 570, playoffs: 582, ...S41, ...colours("ad2l") },
  { key: "s41heroic", hero: "Tiny", name: "S41 Heroic", short: "Heroic", playon: 571, playoffs: 579, ...S41, ...colours("heroic") },
  { key: "s42explorer", hero: "Clockwerk", name: "S42 Explorer", short: "Explorer", playon: 588, playoffs: 598, ...S42, ...colours("explorer") },
  { key: "s42voyager", hero: "Warlock", name: "S42 Voyager", short: "Voyager", playon: 589, playoffs: 601, extra: [18964], ...S42, ...colours("voyager") },
  { key: "s42challenger", hero: "Luna", name: "S42 Challenger", short: "Challenger", playon: 590, playoffs: 596, ...S42, ...colours("challenger") },
  { key: "s42warrior", hero: "Centaur Warrunner", name: "S42 Warrior", short: "Warrior", playon: 591, playoffs: 599, ...S42, ...colours("warrior") },
  { key: "s42conqueror", hero: "Dark Willow", name: "S42 Conqueror", short: "Conqueror", playon: 592, playoffs: 597, drop: [13946], ...S42, ...colours("conqueror") },
  { key: "s42champion", hero: "Lich", name: "S42 Champion", short: "Champion", playon: 593, playoffs: 602, ...S42, ...colours("ad2l") },
  { key: "s42heroic", hero: "Mars", name: "S42 Heroic", short: "Heroic", playon: 594, playoffs: 600, ...S42, ...colours("heroic") },
  { key: "s43voyager", hero: "Lion", name: "S43 Voyager", short: "Voyager", playon: 603, playoffs: 610, ...S43, ...colours("voyager") },
  { key: "s43challenger", hero: "Magnus", name: "S43 Challenger", short: "Challenger", playon: 604, playoffs: 611, extra: [19239], ...S43, ...colours("challenger") },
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
  S44: "spring–summer 2025", S43: "winter–spring 2025", S42: "fall 2024", S41: "spring–summer 2024", S40: "winter–spring 2024",
  S39: "fall 2023", S38: "spring–summer 2023", S37: "winter–spring 2023", S36: "fall 2022",
  S35: "summer 2022", S34: "winter–spring 2022", S33: "fall 2021–winter 2022", S32: "summer 2021", S31: "spring 2021", S30: "winter 2020–21" };
export const PAST_BY_SEASON = [...new Set(PAST_SEASONS.map((s) => s.season))].reverse()
  .map((season) => ({ season, long: season.replace(/^S/, "Season "), span: SPANS[season], divisions: PAST_SEASONS.filter((s) => s.season === season) }));
export const pastSeason = (key) => PAST_SEASONS.find((s) => s.key === key) ?? null;

// What one of a past season's games counts for in a player profile's All leagues tier rating
// (lib/tiers.js playerTier), against 1 for a game this season: × 0.7 for each year since it ended.
const YEAR = 365.25 * 86400e3;
export const seasonWeight = (s, now = Date.now()) => 0.7 ** (Math.max(0, now - Date.parse(`${s.ended}T00:00:00Z`)) / YEAR);

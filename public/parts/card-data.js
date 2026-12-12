// What cards need to draw any player's card: their numbers, position, tier and team. From the
// deploy's small data/card-data.json (scripts/deploy/card-data.js). Without it (npm start, or a deploy
// that couldn't read the uploaded games) it is worked out from every division's games.
import { SOURCES, allLoad } from "../core.js";
import { divisionTiers } from "./tiers.js";
import { cardStats, mainPositions, unpackCardData } from "../lib/card-stats.js";
import { loadNicknames, withNicknames } from "../lib/nicknames.js";
import { teamTags } from "../lib/team-tags.js";

let ready = null;
// { teams, stats, mainPos, tiers }. Loaded once; a failed load is tried again next time.
export const cardData = () => (ready ??= fromFile().catch(fromGames).catch((e) => { ready = null; throw e; }));

async function fromFile() {
  const [file] = await Promise.all([
    fetch("data/card-data.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("No card data file."); return r.json(); }),
    loadNicknames(),
  ]);
  const data = unpackCardData(file);
  withNicknames({ teams: data.teams });
  for (const league of new Set(data.teams.map((t) => t.league))) teamTags(data.teams.filter((t) => t.league === league));
  return data;
}
async function fromGames() {
  const [matches, all, tiers] = await Promise.all([allLoad(), SOURCES.all.data(), divisionTiers()]);
  return { teams: all.teams, stats: cardStats(matches), mainPos: mainPositions(matches), tiers };
}
export const NO_CARD_DATA = { teams: [], stats: new Map(), mainPos: new Map(), tiers: new Map() };

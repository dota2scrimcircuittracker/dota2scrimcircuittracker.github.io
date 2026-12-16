// A player's games from every other AD2L league, for the profile's "All leagues" view
// (pages/player.js): the other S48 divisions (stand-in games), the minis (lib/minis.js) and
// past seasons, matched by account. Each game is a copy tagged with its `league` (so links open it there) and
// a `weight` for the combined tier rating (lib/tiers.js playerTier): 1 for an S48 division, less
// for a mini, and less the older it is (miniWeight).
import { DIVISIONS, PAST, divLite, divData } from "../core.js";
import { MINIS, miniWeight } from "../lib/minis.js";
import { PAST_SEASONS, seasonWeight } from "../lib/seasons-past.js";
import { byPlayer } from "../lib/timeline.js";
import { mayHavePlayed } from "../lib/past-players.js";

// Who played in which past season, so only those files load (2-4 MB each). Without it, every one does.
let indexReady = null;
const pastIndex = () => (indexReady ??= fetch("data/past-players.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error("Past players unavailable."); return r.json(); })
  .catch(() => { indexReady = null; return null; }));

// The games `key` played in leagues other than `home`, newest first: [{ league, name, games }]
// per league plus `matches`, every game as a tagged copy. A league that fails to load is skipped.
export async function otherLeagueGames(home, key, { now = Date.now() } = {}) {
  const mine = byPlayer(key);
  const index = await pastIndex();
  const keys = [...Object.keys(DIVISIONS), ...Object.keys(PAST)].filter((k) => k !== home && mayHavePlayed(index, k, key));
  const found = await Promise.all(keys.map(async (k) => {
    try {
      // The trimmed copy says whether they played there; the full file gives the game details.
      if (!(await divLite(k)).games.some((m) => m.players?.some(mine))) return null;
      const games = (await divData(k)).games.filter((m) => m.players?.some(mine));
      const mini = MINIS.find((m) => m.key === k), old = PAST_SEASONS.find((s) => s.key === k);
      const weight = mini ? miniWeight(mini, now) : old ? seasonWeight(old, now) : 1;
      return { league: k, name: (DIVISIONS[k] ?? PAST[k]).name, past: !!(mini || old), weight, matches: games.map((m) => ({ ...m, league: k, weight })) };
    } catch { return null; }
  }));
  const leagues = found.filter((l) => l?.matches.length);
  return { leagues, matches: leagues.flatMap((l) => l.matches).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)) };
}

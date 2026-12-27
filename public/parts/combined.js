// A player's games from every other AD2L league, for the profile's "All leagues" view
// (pages/player.js): the other S48 divisions (stand-in games), the minis (lib/minis.js) and
// past seasons, matched by account. Each game is a copy tagged with its `league` (so links open it there) and
// a `weight` for the combined tier rating (lib/tiers.js playerTier): 1 for an S48 division, less
// for a mini, and less the older it is (miniWeight).
import { DIVISIONS, PAST, divCache, divLite, divData, teamGames } from "../core.js";
import { MINIS, miniWeight } from "../lib/minis.js";
import { PAST_SEASONS, seasonWeight } from "../lib/seasons-past.js";
import { byPlayer } from "../lib/timeline.js";
import { mayHavePlayed } from "../lib/past-players.js";
import { filesFor, mergeGames } from "../lib/profile-games.js";

// Who played in which past season, so only those files load (2-4 MB each) when there are
// no profile files. Without it, every one does.
let indexReady = null;
const pastIndex = () => (indexReady ??= fetch("data/past-players.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error("Past players unavailable."); return r.json(); })
  .catch(() => { indexReady = null; return null; }));

// Which of the deploy's per-team game files a player is in, across every league
// (scripts/deploy/profile-games.js). Null when there are none (npm start): the division files load.
let filesReady = null;
const profileIndex = () => (filesReady ??= fetch("data/profile/index.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error("No profile files."); return r.json(); })
  .catch(() => { filesReady = null; return null; }));

// The games `mine` played in league k: from the files of the teams they played for, else from the
// whole division's (already loaded, no such files, or one that didn't load).
async function gamesIn(k, files, mine) {
  if (files && !divCache[k]) {
    try { return mergeGames(await Promise.all(files.map(teamGames))).filter((m) => m.players?.some(mine)); } catch { /* the whole file */ }
  }
  // The trimmed copy says whether they played there; the full file gives the game details.
  if (!files && !(await divLite(k)).games.some((m) => m.players?.some(mine))) return [];
  return (await divData(k)).games.filter((m) => m.players?.some(mine));
}

// The games `key` played in leagues other than `home`, newest first: [{ league, name, games }]
// per league plus `matches`, every game as a tagged copy. A league that fails to load is skipped.
export async function otherLeagueGames(home, key, { now = Date.now() } = {}) {
  const mine = byPlayer(key);
  const byTeam = filesFor(await profileIndex(), key), index = byTeam ? null : await pastIndex();
  const keys = [...Object.keys(DIVISIONS), ...Object.keys(PAST)].filter((k) => k !== home && (byTeam ? byTeam[k] : mayHavePlayed(index, k, key)));
  const found = await Promise.all(keys.map(async (k) => {
    try {
      const games = await gamesIn(k, byTeam?.[k], mine);
      if (!games.length) return null;
      const mini = MINIS.find((m) => m.key === k), old = PAST_SEASONS.find((s) => s.key === k);
      const weight = mini ? miniWeight(mini, now) : old ? seasonWeight(old, now) : 1;
      return { league: k, name: (DIVISIONS[k] ?? PAST[k]).name, past: !!(mini || old), weight, matches: games.map((m) => ({ ...m, league: k, weight })) };
    } catch { return null; }
  }));
  const leagues = found.filter((l) => l?.matches.length);
  return { leagues, matches: leagues.flatMap((l) => l.matches).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)) };
}

// Which past seasons' divisions a player has a game in (public/data/past-players.json, built by
// scripts/gen/gen-past-players.js). No page code; tested in test/past-players.test.js.
import { playerKey } from "./stats.js";

// files: [[league key, its data file], ...] -> { leagues, players: { <player key>: [index in leagues] } }
export function pastPlayersIndex(files) {
  const players = {};
  files.forEach(([, d], i) => {
    for (const k of new Set((d.games ?? []).flatMap((g) => (g.players ?? []).map(playerKey)))) if (k != null) (players[k] ??= []).push(i);
  });
  return { leagues: files.map(([k]) => k), players };
}

// False only when the index covers the league and says the player isn't in it: a league it doesn't
// know (a mini, this season's divisions, a season added since) or a missing index is worth loading.
export function mayHavePlayed(index, league, key) {
  const i = index?.leagues?.indexOf(league) ?? -1;
  return i < 0 || (index.players?.[key] ?? []).includes(i);
}

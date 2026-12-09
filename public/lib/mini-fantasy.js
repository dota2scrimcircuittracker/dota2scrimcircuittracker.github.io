// Winter Mini Fantasy (#/winter26/fantasy, parts/mini-fantasy.js): one lineup per mini night, five picks
// (Pos 1-5), each one a player you've built a card for (lib/player-collection.js makeBuild). Saving copies
// each card's main and two subs into the lineup, so rebuilding a card later changes later nights only.
// Picks lock an hour after the night starts (9 PM US Eastern; 10 PM lock), like league Fantasy.
// The Worker (workers/steam-auth cosmetics.js, action mini-lineup) checks every lineup with checkLineup,
// so this file has no page code and nothing the Worker can't import. Scoring: lib/mini-fantasy-score.js.
import { NEXT_MINI } from "./minis.js";

export const MINI_SLOTS = [1, 2, 3, 4, 5];
const HOUR = 3600e3;

// The mini's nights, oldest first: { key (the night's US date), n (1, 2, ...), start, lock, end } in ms.
// A night starts 9 PM US Eastern (02:00 UTC the next day in winter), locks an hour later and its games are
// done 12 hours after the start (lib/minis.js miniStatus reads nights the same way).
export const miniNights = (m = NEXT_MINI) => (m?.nights ?? []).map((key, i) => {
  const start = Date.parse(`${key}T02:00:00Z`) + 24 * HOUR;
  return { key, n: i + 1, start, lock: start + HOUR, end: start + 12 * HOUR };
});
// The night open for picks at `now` (ms): the first not locked yet. null once the last one locks.
export const openNight = (nights, now) => nights.find((x) => x.lock > now) ?? null;

// A lineup as saved, from the picker's choice. builds: your builds { player account: build }.
// want: { night (key), picks: [5 accounts, Pos 1 first], captain (one of them) }.
// -> { night, picks: [{ account, rarity, entry, main, subs }], captain }; throws a reason to show.
export function checkLineup(builds, want, nights, now) {
  const night = nights.find((x) => x.key === want?.night);
  if (!night) throw new Error("That isn't a mini night.");
  if (now >= night.lock) throw new Error("Picks are locked for that night.");
  const picks = Array.isArray(want.picks) ? want.picks.map(Number) : [];
  if (picks.length !== MINI_SLOTS.length || picks.some((a) => !Number.isSafeInteger(a) || a <= 0)) throw new Error("Pick a player for every position.");
  if (new Set(picks).size !== picks.length) throw new Error("Pick five different players.");
  const missing = picks.find((a) => !builds?.[a]);
  if (missing != null) throw new Error("Pull a card of every player you pick.");
  const captain = Number(want.captain);
  if (!picks.includes(captain)) throw new Error("Choose a captain for double points.");
  return {
    night: night.key, captain,
    picks: picks.map((a) => { const b = builds[a]; return { account: a, rarity: b.rarity, entry: b.entry ?? null, main: b.main, subs: b.subs }; }),
  };
}

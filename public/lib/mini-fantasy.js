// Winter Mini Fantasy (#/winter26/fantasy, parts/mini-fantasy.js): one lineup per mini night, five picks
// (Pos 1-5), each one a player you've built a card for (lib/player-collection.js makeBuild). Saving copies
// each card's main and two subs into the lineup, so rebuilding a card later changes later nights only.
// Picks lock when the night starts, 9 PM US Eastern (Fav, Dec 10: not an hour later as league Fantasy does).
// The Worker (workers/steam-auth cosmetics.js, action mini-lineup) checks every lineup with checkLineup,
// so this file has no page code and nothing the Worker can't import. Scoring: lib/mini-fantasy-score.js.
import { NEXT_MINI, percentile } from "./minis.js";

export const MINI_SLOTS = [1, 2, 3, 4, 5];
const HOUR = 3600e3;

// Nights where a pick scores its one best game, doubled (Fav, Dec 15: on the Bo1 bracket night teams play
// different numbers of games). Every other night, the finals too, adds the best 2 games.
export const ONE_GAME_NIGHTS = ["2026-12-17"];

// The mini's nights, oldest first: { key (the night's US date), n (1, 2, ...), start, lock, end, oneGame }, times in ms.
// A night starts 9 PM US Eastern (02:00 UTC the next day in winter), locks then and its games are
// done 12 hours after the start (lib/minis.js miniStatus reads nights the same way).
export const miniNights = (m = NEXT_MINI) => (m?.nights ?? []).map((key, i) => {
  const start = Date.parse(`${key}T02:00:00Z`) + 24 * HOUR;
  return { key, n: i + 1, start, lock: start, end: start + 12 * HOUR, oneGame: ONE_GAME_NIGHTS.includes(key) };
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

// Draft value multiplier (Fav, Dec 10): cheap players score more, stars less, scaled in a straight line
// from x1.2 (the cheapest) to x0.9 (the dearest). A drafted player's place is their auction price against
// every other price paid; a captain (never bought) is placed by MMR against every player in the mini.
// Ties count half (lib/minis.js percentile). It scales base points before the captain's x2, never the card bonus.
export const RANK_MULT = { bottom: 1.2, top: 0.9 };
export const multAt = (pct) => Math.round((RANK_MULT.bottom + (RANK_MULT.top - RANK_MULT.bottom) * pct / 100) * 100) / 100;
// teams: the mini's league file teams ({ players: [{ account_id, captain, price }] }); mmrOf: account -> MMR.
// -> Map(account -> multiplier). A player it can't place isn't in the map (x1).
export function rankMults(teams, mmrOf = () => null) {
  const all = (teams ?? []).flatMap((t) => t.players ?? []);
  const prices = all.filter((p) => !p.captain && p.price != null).map((p) => p.price);
  const mmrs = all.map((p) => mmrOf(Number(p.account_id)));
  const out = new Map();
  for (const p of all) {
    const pct = p.captain ? percentile(mmrOf(Number(p.account_id)), mmrs) : percentile(p.price, prices);
    if (pct != null) out.set(Number(p.account_id), multAt(pct));
  }
  return out;
}

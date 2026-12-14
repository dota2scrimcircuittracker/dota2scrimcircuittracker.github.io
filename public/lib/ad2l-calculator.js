// AD2L's eligibility calculator (https://dota.playon.gg/calculator/), run here: its page can't be
// filled in by a link. Read from its script on Dec 14 2026. Five players each count for points by
// medal in each league; a total of 0 or lower fits. Heroic and Aegis (the same numbers there) go by
// average MMR instead. If AD2L changes a number, change it here and test/ad2l-calculator.test.js.
// Keys are this site's divisions (lib/divisions.js). rank = rank_tier (11 Herald 1 … 75 Divine 5, 80 Immortal).

export const CALCULATOR_URL = "https://dota.playon.gg/calculator/";
export const LINEUP = 5;
export const IMMORTAL = 80;

// [rank, points]; Immortal rows add the MMR they run up to. A rank under the first row counts as it;
// one over the last is over the league's cap.
const POINTS = {
  explorer: [[31, -3.5], [32, -3], [33, -2.5], [34, -2], [35, -1], [41, 0], [42, 1], [43, 2], [44, 4]],
  voyager: [[33, -3.5], [34, -3], [35, -2.5], [41, -2], [42, -1], [43, 0], [44, 1], [45, 2], [51, 4]],
  challenger: [[43, -3], [44, -2.5], [45, -2], [51, -1], [52, 0], [53, 1], [54, 2], [55, 4]],
  warrior: [[52, -3], [53, -2.5], [54, -2], [55, -1], [61, 0], [62, 1], [63, 2], [64, 4]],
  conqueror: [[61, -3], [62, -2.5], [63, -2], [64, -1], [65, 0], [71, 1], [72, 2], [73, 4]],
  ad2l: [[65, -3.5], [71, -3], [72, -2.5], [73, -2], [74, -1], [75, 0], [80, 1, 5900], [80, 2, 6150]],
};
const MMR = { heroic: { floor: 5600, cap: 6700, average: 6000 } };

const known = (p) => Number(p.rank) > 0;
const needsMmr = (p) => Number(p.rank) === IMMORTAL && !(Number(p.mmr) > 0);

// One player's points in a points league, or null when they're over its cap.
export function playerPoints(key, { rank, mmr }) {
  const rows = POINTS[key];
  if (rank < rows[0][0]) return rows[0][1];
  return rows.find(([r, , max]) => r === rank && (max == null || mmr <= max))?.[1] ?? null;
}

// Is this player over a league's cap on their own? An Immortal with no MMR yet isn't, where Immortals fit.
export function overCap(key, p) {
  const rank = Number(p.rank), mmr = Number(p.mmr) || 0;
  if (MMR[key]) return rank === IMMORTAL && mmr > MMR[key].cap;
  return rank > 0 && playerPoints(key, { rank, mmr }) == null;
}

// How one to five ranked players ({ rank, mmr }) read in a league:
// { state: "fits" | "high", total } for points, { state, average } for MMR, { state: "cap" } with a
// player over the cap, { state: "mmr" } when it turns on an Immortal's MMR that isn't given, or null
// without players who all have a rank. Under five, it's where those players stand so far.
export function leagueFit(key, players) {
  if (!players.length || players.length > LINEUP || !players.every(known)) return null;
  if (players.some((p) => overCap(key, p))) return { state: "cap" };
  const ps = players.map((p) => ({ rank: Number(p.rank), mmr: Number(p.mmr) || 0 }));
  const m = MMR[key];
  if (m) {
    if (players.some(needsMmr)) return { state: "mmr" };
    // Only Immortals have an MMR there; everyone else counts as the floor.
    const average = ps.reduce((s, p) => s + Math.max(p.rank === IMMORTAL ? p.mmr : 0, m.floor), 0) / ps.length;
    return { state: average > m.average ? "high" : "fits", average: Math.round(average) };
  }
  // With no MMR an Immortal counts as the cheapest Immortal row: too high then is too high whatever it is.
  const total = ps.reduce((s, p) => s + playerPoints(key, p), 0);
  if (total > 0) return { state: "high", total };
  return players.some(needsMmr) ? { state: "mmr" } : { state: "fits", total };
}

// The lowest league these players qualify for. keys: the leagues, lowest first. Players with no rank
// are left out. Under five, it's the lowest they can still make: the open spots count as the lowest rank
// there is, so adding players only ever moves the answer up.
// { key, fits: { league: leagueFit }, counted, final, needsMmr }: key is null when nothing fits or
// nobody counts; a fit's total and average are the players' own, without the open spots; final once
// five count; needsMmr when an Immortal's MMR decides whether `key` is it.
export function lowestLeague(players, keys) {
  const ps = players.filter(known).slice(0, LINEUP);
  const full = ps.length ? [...ps, ...Array.from({ length: LINEUP - ps.length }, () => ({ rank: 11 }))] : [];
  const fits = Object.fromEntries(keys.map((k) => {
    const f = leagueFit(k, full), own = leagueFit(k, ps);
    return [k, f && { ...f, ...(f.total != null && { total: own.total ?? f.total }), ...(f.average != null && { average: own.average }) }];
  }));
  const key = keys.find((k) => ["fits", "mmr"].includes(fits[k]?.state)) ?? null;
  return { key, fits, counted: ps.length, final: ps.length === LINEUP, needsMmr: fits[key]?.state === "mmr" };
}

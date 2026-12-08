// A player card's stats from their recent pubs, for a player with no league games (new to AD2L).
// pub: one player's lib/mini-pubs.js pubSummary { n, w, pos: [5 shares, %], main, heroes: [[name,
// games, wins]], recent: [[t, hero, won, k, d, a, pos]] }. -> the shape parts/player-card.js
// cardStats gives (sums over games), with what pubs don't carry (GPM, XPM, damage, last hits,
// wards, stacks, healing) as null so the card shows "—". K/D/A: the recent games' averages over
// all n. source: "pubs", so the card can say so. Null with no pub games.
export function pubCardStats(pub) {
  const n = pub?.n ?? 0;
  if (!n) return null;
  const recent = pub.recent ?? [];
  const avg = (i) => (recent.length ? recent.reduce((t, r) => t + (r[i] ?? 0), 0) / recent.length : null);
  const sum = (i) => (avg(i) == null ? null : avg(i) * n);
  const heroes = new Map((pub.heroes ?? []).map(([hero, games, wins]) => [hero, { hero, games, wins }]));
  return {
    source: "pubs", games: n, wins: pub.w ?? 0, k: sum(3), d: sum(4), a: sum(5),
    gpm: null, xpm: null, dmg: null, lh: null, obs: null, sen: null, dew: null, stack: null, heal: null,
    pos: [0, 1, 2, 3, 4].map((i) => pub.pos?.[i] ?? 0), rank: null, heroes,
    top: [...heroes.values()].sort((x, y) => y.games - x.games || y.wins - x.wins).slice(0, 3),
    role: pub.main ?? null,
  };
}

// The numbers player cards show, worked out from games: no page code, so the deploy can work them
// out too (scripts/deploy/card-data.js writes data/card-data.json, parts/card-data.js reads it).
import { playerKey, mainAccount, hasDetails, isRemake, withDerived } from "./stats.js";
import { tierModel, tierList, MIN_GAMES, LIVE } from "./tiers.js";
import { asAd2l } from "./unticketed.js";

// Each rostered player's most-played position in the league's games (ties: the lower number).
export function mainPositions(matches) {
  const c = new Map();
  for (const m of matches) for (const p of m.players ?? []) {
    const account = mainAccount(p) ?? playerKey(p);
    if (!p.position) continue;
    const k = c.get(account) ?? c.set(account, {}).get(account);
    k[p.position] = (k[p.position] ?? 0) + 1;
  }
  return new Map([...c].map(([a, k]) => [a, Number(Object.entries(k).sort((x, y) => y[1] - x[1] || x[0] - y[0])[0][0])]));
}

const topHeroes = (heroes) => [...heroes.values()].sort((x, y) => y.games - x.games || y.wins - x.wins).slice(0, 3);
// Each rostered player's card numbers from the league's games: games, wins, average K/D/A, GPM,
// XPM, hero damage and last hits (cores), wards, dewards, stacks and healing (supports), games per
// position, latest medal, and their three most-played heroes.
export function cardStats(matches) {
  const by = new Map();
  for (const m of [...matches].sort((x, y) => (x.start_time ?? 0) - (y.start_time ?? 0))) for (const p of m.players ?? []) {
    const account = mainAccount(p) ?? playerKey(p);
    const s = by.get(account) ?? by.set(account, { games: 0, wins: 0, k: 0, d: 0, a: 0, gpm: 0, xpm: 0, dmg: 0, lh: 0, obs: 0, sen: 0, dew: 0, stack: 0, heal: 0, pos: [0, 0, 0, 0, 0], rank: null, heroes: new Map() }).get(account);
    const won = m.winner != null && m.winner === p.team;
    s.games++; s.wins += won; s.k += p.kills ?? 0; s.d += p.deaths ?? 0; s.a += p.assists ?? 0; s.gpm += p.gpm ?? 0;
    s.xpm += p.xpm ?? 0; s.dmg += p.hero_damage ?? 0; s.lh += p.last_hits ?? 0;
    s.obs += p.obs_placed ?? 0; s.sen += p.sen_placed ?? 0; s.dew += (p.obs_killed ?? 0) + (p.sen_killed ?? 0); s.stack += p.camps_stacked ?? 0; s.heal += p.hero_healing ?? 0;
    if (p.position >= 1 && p.position <= 5) s.pos[p.position - 1]++;
    if (p.rank_tier) s.rank = p.rank_tier;
    if (p.hero) { const h = s.heroes.get(p.hero) ?? s.heroes.set(p.hero, { hero: p.hero, games: 0, wins: 0 }).get(p.hero); h.games++; h.wins += won; }
  }
  for (const s of by.values()) s.top = topHeroes(s.heroes);
  return by;
}

// A tier list's players as a Map: account id -> { tier, rating }, the shape cards take.
export const tierMap = (...lists) => new Map(lists.flatMap((l) => l.tiers.flatMap(({ tier, players }) => players.map((p) => [p.key, { tier, rating: p.rating }]))));

// Every division's card numbers in one small file, the same as working them out from every
// division's games (test/card-data.test.js). `divisions`: [{ key, label(team), raw, uploads }], with
// `raw` the division file and `uploads` its public uploaded games from Firestore.
export function packCardData(divisions) {
  const teams = [], games = [], tiers = [];
  for (const { key, label, raw, uploads = [] } of divisions) {
    const d = { ...raw, games: raw.games.filter((g) => !isRemake(g)).map((g) => withDerived({ ...g, createdAt: new Date(g.start_time * 1000) })) };
    const up = uploads.filter((u) => !u.private).map((u) => withDerived(asAd2l(u, d))).filter((g) => !isRemake(g));
    const all = [...d.games, ...up].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)), detailed = all.filter(hasDetails);
    tiers.push(tierList(detailed, { model: tierModel(detailed, { minGames: MIN_GAMES, version: LIVE }), minGames: MIN_GAMES }));
    games.push(...all);
    teams.push(...raw.teams.map((t) => ({ id: t.id, name: t.name, league: key, division: label(t), players: t.players.map((p) => ({ account_id: p.account_id, name: p.name })) })));
  }
  games.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  // Cards are looked up by account id, so players known only by name are left out.
  const byAccount = ([a]) => typeof a === "number";
  return {
    v: 1, teams,
    stats: [...cardStats(games)].filter(byAccount).map(([a, { top, heroes, ...s }]) => [a, { ...s, heroes: [...heroes.values()].map((h) => [h.hero, h.games, h.wins]) }]),
    mainPos: [...mainPositions(games)].filter(byAccount),
    tiers: [...tierMap(...tiers)].map(([a, t]) => [a, t.tier, t.rating]),
  };
}
// The file back as what createPlayerCards takes.
export function unpackCardData(file) {
  return {
    teams: file.teams, mainPos: new Map(file.mainPos), tiers: new Map(file.tiers.map(([a, tier, rating]) => [a, { tier, rating }])),
    stats: new Map(file.stats.map(([a, s]) => {
      const heroes = new Map(s.heroes.map(([hero, games, wins]) => [hero, { hero, games, wins }]));
      return [a, { ...s, heroes, top: topHeroes(heroes) }];
    })),
  };
}

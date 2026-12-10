// The current mini's players' league history (public/data/mini-esports/<team id>.json, built by
// scripts/minis/mini-esports.js): their games, wards and drafts in this season's divisions ("recent")
// and last season's and the past minis ("historic"). No page code; tested in test/mini-esports.test.js.
// Drawn by parts/mini-esports.js on the mini's team pages.
import { teamDraftPhases } from "./draft.js";

export const ERAS = [["all", "All"], ["recent", "Recent: Season 48"], ["historic", "Historic: Season 47 and past minis"]];

// A team file's games for one era, one row per player-game:
// [{ account, name, id, league, era, time, side "a"|"b", hero, won, pos, cap, draft, wards: [...] }].
// `names`: account id -> the name to show.
export function playerGames(file, era = "all", names = {}) {
  const out = [];
  for (const [account, p] of Object.entries(file?.players ?? {})) {
    const wards = new Map();
    for (const w of p.wards) (wards.get(w[0]) ?? wards.set(w[0], []).get(w[0])).push(w);
    p.games.forEach(([id, side, hero, won, pos, cap, parsed], gi) => {
      const m = file.matches[id];
      if (!m) return;
      const lg = file.leagues[m[0]];
      if (era !== "all" && lg.era !== era) return;
      out.push({ account, name: names[account] ?? account, id: String(id), league: lg.name, era: lg.era, time: m[1], side: side ? "b" : "a", hero, won: !!won, pos, cap: !!cap, parsed: !!parsed, draft: m[2], wards: wards.get(gi) ?? [] });
    });
  }
  return out;
}

// The wards as lib/wardmap.js wardMapHtml takes them (already on the placer's own side).
export const mapWards = (games) => games.flatMap((g) => g.wards.map(([, k, x, y, t, life, killed]) => ({ kind: k ? "obs" : "sen", x, y, t, life, killed: !!killed, who: g.name, hero: g.hero, side: g.side, game: g.id })));

// The drafts their teams made, once per game and side (two of them in one game count once), as
// lib/draft.js teamDraftPhases reads them. `only`: a filter on the player-games (a captain's games).
export function draftGames(games, only = () => true) {
  const seen = new Map();
  for (const g of games) {
    if (!g.draft?.length || !only(g)) continue;
    const k = `${g.id}|${g.side}`;
    if (seen.has(k)) continue;
    seen.set(k, { m: { draft: g.draft.map(([s, pick, hero], order) => ({ order, side: s ? "b" : "a", pick: !!pick, hero })), winner: g.won ? g.side : g.side === "a" ? "b" : "a" }, side: g.side });
  }
  return [...seen.values()];
}

// How a set of drafts went: teamDraftPhases (bans, bans against and picks by phase) plus how often the
// team had first pick and its record each way. Null with no drafts.
export function draftStyle(dg) {
  const phases = teamDraftPhases(dg);
  if (!phases) return null;
  let fp = 0, fpWins = 0, wins = 0;
  for (const { m, side } of dg) {
    const won = m.winner === side;
    if (won) wins++;
    if (m.draft.find((s) => s.pick)?.side === side) { fp++; if (won) fpWins++; }
  }
  return { ...phases, games: dg.length, wins, first: fp, firstWins: fpWins };
}

// Heroes over every phase of one list ("bans", "against" or "picks"), most first.
export function allPhases(style, list) {
  const m = new Map();
  for (const ph of style?.[list] ?? []) for (const e of ph) {
    const x = m.get(e.hero) ?? m.set(e.hero, { hero: e.hero, n: 0, wins: 0 }).get(e.hero);
    x.n += e.n; x.wins += e.wins;
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.wins - a.wins || a.hero.localeCompare(b.hero));
}

// Which of their team's picks each player's hero was (1st to 5th), from the draft.
// -> Map(account -> { n, slots: [5 counts] })
export function pickSlots(games) {
  const out = new Map();
  for (const g of games) {
    if (!g.draft?.length) continue;
    const mine = g.draft.filter(([s, pick]) => pick && (s ? "b" : "a") === g.side);
    const i = mine.findIndex(([, , hero]) => hero === g.hero);
    if (i < 0 || i > 4) continue;
    const e = out.get(g.account) ?? out.set(g.account, { n: 0, slots: [0, 0, 0, 0, 0] }).get(g.account);
    e.n++; e.slots[i]++;
  }
  return out;
}

// One player's line: games, record, leagues, positions, heroes, wards per game.
export function playerLine(games) {
  if (!games.length) return null;
  const count = (f) => { const m = new Map(); for (const g of games) { const k = f(g); if (k != null) m.set(k, (m.get(k) ?? 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
  const heroes = new Map();
  for (const g of games) { const e = heroes.get(g.hero) ?? heroes.set(g.hero, { hero: g.hero, n: 0, wins: 0 }).get(g.hero); e.n++; if (g.won) e.wins++; }
  const warded = games.filter((g) => g.parsed); // games whose replay gave ward spots
  const obs = warded.reduce((s, g) => s + g.wards.filter((w) => w[1]).length, 0), sen = warded.reduce((s, g) => s + g.wards.filter((w) => !w[1]).length, 0);
  return {
    games: games.length, wins: games.filter((g) => g.won).length,
    leagues: count((g) => g.league), pos: count((g) => g.pos), captained: games.filter((g) => g.cap).length,
    heroes: [...heroes.values()].sort((a, b) => b.n - a.n || b.wins - a.wins),
    parsed: warded.length, obs: warded.length ? obs / warded.length : null, sen: warded.length ? sen / warded.length : null,
  };
}

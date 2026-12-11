// Winter Mini Fantasy scores (lib/mini-fantasy.js has the rules). A pick scores like league Fantasy
// (lib/fantasy.js pickPoints): every game that night read as the slot's position, the best GAMES_COUNTED
// added. Its card then adds its main and two sub bonuses on each counted game (lib/card-bonus.js
// bonusPoints): a stat not on the slot position's list adds nothing. The captain doubles base points only,
// never the card bonus (player packs spec, section 4).
import { pickPoints } from "./fantasy.js";
import { bonusPoints } from "./card-bonus.js";
import { MINI_SLOTS } from "./mini-fantasy.js";

const round1 = (x) => Math.round(x * 10) / 10;

// A night's games: those that started from 6 hours before the night until it ends (a game played early
// still counts for its night).
export const nightGames = (matches, night) => matches.filter((m) => {
  const t = (m.start_time ?? 0) * 1000;
  return t >= night.start - 6 * 3600e3 && t < night.end;
});

// One saved lineup's night: { points, picks: [{ account, pos, captain, raw, mult, base, bonus, points, games }] }.
// raw: the games' points; base: raw x the draft multiplier (mults, lib/mini-fantasy.js rankMults). Each game has bonus:
// what the card added to it (0 for a dropped game).
export function scoreMiniEntry(entry, night, matches, mults = null) {
  const games = nightGames(matches, night);
  const picks = (entry.picks ?? []).map((card, i) => {
    const pos = MINI_SLOTS[i], r = pickPoints(Number(card.account), pos, games, matches), captain = Number(card.account) === Number(entry.captain);
    for (const g of r.games) g.bonus = g.counted ? bonusPoints(g, card) : 0;
    const bonus = round1(r.games.reduce((t, g) => t + g.bonus, 0));
    const mult = mults?.get(Number(card.account)) ?? 1, base = round1(r.points * mult);
    return { account: Number(card.account), pos, card, captain, raw: r.points, mult, base, bonus, points: round1(base * (captain ? 2 : 1) + bonus), games: r.games };
  });
  return { points: round1(picks.reduce((t, p) => t + p.points, 0)), picks };
}

// The mini's standings over the nights locked at `now` (ms), best first:
// [{ account, name, points, nights: [{ night, points, picks }] }] (newest night first).
// entries: the Worker's /mini-fantasy list ({ account, night, picks, captain, nickname }).
export function miniBoard(entries, nights, matches, now, nameOf = (e) => e.nickname ?? `#${e.account}`, mults = null) {
  const rows = new Map();
  for (const night of nights) {
    if (night.lock > now) continue;
    for (const e of entries.filter((x) => x.night === night.key && Array.isArray(x.picks))) {
      const s = scoreMiniEntry(e, night, matches, mults), a = Number(e.account);
      const r = rows.get(a) ?? rows.set(a, { account: a, name: nameOf(e), points: 0, nights: [] }).get(a);
      r.points = round1(r.points + s.points);
      r.nights.unshift({ night: night.key, ...s });
    }
  }
  return [...rows.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
}

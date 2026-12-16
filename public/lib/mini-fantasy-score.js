// Winter Mini Fantasy scores (lib/mini-fantasy.js has the rules). A pick scores like league Fantasy
// (lib/fantasy.js pickPoints): every game that night read as the slot's position. Its card adds its main and
// two sub bonuses on each counted game (lib/card-bonus.js bonusPoints): a stat not on the slot position's
// list adds nothing. Which games count:
// - most nights: the best GAMES_COUNTED by game points, added.
// - a oneGame night (lib/mini-fantasy.js ONE_GAME_NIGHTS): one game, its points and its card bonus doubled.
//   It's the game worth most to this pick with its card's bonuses, draft value and captaincy in, so two
//   cards of one player can count different games.
// The captain doubles base points only, never the card bonus (player packs spec, section 4).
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

// One player's night at a position: { raw, mult, base, bonus, points, games }. card: its bonuses, or null for
// none. raw: the counted games' points (doubled on a oneGame night); base: raw x mult, the draft multiplier.
// Each game has counted, and bonus: what the card added to it before any doubling (0 for a dropped game).
export function scorePick(account, pos, night, games, matches, { card = null, mult = 1, captain = false } = {}) {
  const r = pickPoints(account, pos, games, matches), cap = captain ? 2 : 1, times = night.oneGame ? 2 : 1;
  for (const g of r.games) g.bonus = card ? bonusPoints(g, card) : 0;
  if (night.oneGame) {
    const worth = (g) => g.score * mult * cap + g.bonus;
    const best = r.games.reduce((b, g) => (!b || worth(g) > worth(b) ? g : b), null);
    for (const g of r.games) g.counted = g === best;
  }
  for (const g of r.games) if (!g.counted) g.bonus = 0;
  const sum = (k) => round1(r.games.reduce((t, g) => t + (g.counted ? g[k] : 0), 0) * times);
  const raw = sum("score"), bonus = sum("bonus"), base = round1(raw * mult);
  return { raw, mult, base, bonus, points: round1(base * cap + bonus), games: r.games };
}

// One saved lineup's night: { points, picks: [{ account, pos, card, captain, ...scorePick }] }.
// mults: each player's draft multiplier (lib/mini-fantasy.js rankMults).
export function scoreMiniEntry(entry, night, matches, mults = null) {
  const games = nightGames(matches, night);
  const picks = (entry.picks ?? []).map((card, i) => {
    const account = Number(card.account), pos = MINI_SLOTS[i], captain = account === Number(entry.captain);
    return { account, pos, card, captain, ...scorePick(account, pos, night, games, matches, { card, mult: mults?.get(account) ?? 1, captain }) };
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

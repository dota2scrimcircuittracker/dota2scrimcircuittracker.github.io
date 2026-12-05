// Recent pubs for each Winter Mini sign-up (public/data/mini-pubs.json, scripts/minis/mini-pubs.js):
// the summary the war room shows on the block and in a player's card. No page code; tested in
// test/mini-pubs.test.js.
//
// Rows are OpenDota's /players/<id>/matches rows (public and ranked games only). A pub's position is
// a guess from its lane and farm (lib/cmdraft.js rowPositions, the Drafter's own guess), so a
// player's main role here is "plays like", not what they queue for.
import { rowPositions } from "./cmdraft.js";

export const PUB_LOBBIES = new Set([0, 7]);
export const RECENT = 10; // games listed one by one
export const HERO_TOP = 6;

// `rows`: OpenDota rows; `heroName(id)`: the hero's name. Returns
// { n, w, ranked, last, pos: [5 shares, %], main, heroes: [[name, games, wins]], recent: [[t, hero, won, k, d, a, pos]] }.
export function pubSummary(rows, heroName, { recent = RECENT, heroTop = HERO_TOP } = {}) {
  const games = (rows ?? []).filter((r) => PUB_LOBBIES.has(r.lobby_type) && r.hero_id && (r.duration ?? 0) >= 600)
    .sort((a, b) => b.start_time - a.start_time);
  const pos = [0, 0, 0, 0, 0], heroes = new Map();
  let w = 0, ranked = 0;
  const list = [];
  for (const r of games) {
    const won = (r.player_slot < 128) === r.radiant_win ? 1 : 0;
    w += won;
    if (r.lobby_type === 7) ranked++;
    const shares = rowPositions({
      laneRole: r.lane_role >= 1 ? r.lane_role : null, lastHits: r.last_hits ?? null,
      durationSec: r.duration || null, gpm: r.gold_per_min ?? null, healing: r.hero_healing ?? null,
    });
    shares.forEach((s, i) => (pos[i] += s));
    const name = heroName(r.hero_id) ?? `Hero ${r.hero_id}`;
    const h = heroes.get(name) ?? heroes.set(name, [name, 0, 0]).get(name);
    h[1]++; h[2] += won;
    if (list.length < recent) list.push([r.start_time, name, won, r.kills ?? 0, r.deaths ?? 0, r.assists ?? 0, shares.indexOf(Math.max(...shares)) + 1]);
  }
  const n = games.length;
  const pct = pos.map((x) => (n ? Math.round((x / n) * 100) : 0));
  const main = n ? pct.indexOf(Math.max(...pct)) + 1 : null;
  const top = [...heroes.values()].sort((a, b) => b[1] - a[1] || b[2] - a[2]).slice(0, heroTop);
  return { n, w, ranked, last: games[0]?.start_time ?? null, pos: pct, main, heroes: top, recent: list };
}

// Positions someone plays in pubs, most first, each with 15%+ of their games.
export const pubRoles = (s) => (s?.pos ?? []).map((v, i) => [i + 1, v]).filter(([, v]) => v >= 15).sort((a, b) => b[1] - a[1]);

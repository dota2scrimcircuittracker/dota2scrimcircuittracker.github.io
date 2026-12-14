// Player card packs for Fantasy: the bare bones, not wired to the site or the collection Worker yet.
// A pack pulls three league players' cards. A card's rarity comes from the player's tier, and
// rarities roll with the cosmetics packs' odds (cosmetics-catalog.js PACK_ODDS), skipping any
// rarity no player has. Pulled cards count in the inventory as player:<account>.
// Still to decide before it goes live: which league's pool a pack draws from, whether the
// community's card ratings (card-ratings.js) should feed rarity, and what pulled cards unlock.
import { TIERS, PACK_ODDS } from './cosmetics-catalog.js';
import { statsFor, rollSubs, bonusPct } from './card-bonus.js';
import { winterOpen } from './winter.js';

export const TIER_RARITY = { S: 'legendary', A: 'epic', B: 'rare', C: 'common', D: 'common' };

// The pool: one entry per tiered player.
export function playerCardPool(tiers) {
  return [...tiers].filter(([, t]) => TIER_RARITY[t?.tier]).map(([account, t]) => ({ account: String(account), rarity: TIER_RARITY[t.tier] }));
}

export function rollPlayerPack(pool, random = Math.random) {
  const groups = TIERS.map((rarity) => ({ rarity, weight: PACK_ODDS[rarity], cards: pool.filter((c) => c.rarity === rarity) })).filter((g) => g.cards.length);
  if (!groups.length) throw new Error('No player cards to pull yet.');
  const total = groups.reduce((s, g) => s + g.weight, 0), pulls = [];
  for (let n = 0; n < 3; n++) {
    let r = random() * total, group = groups.at(-1);
    for (const g of groups) { r -= g.weight; if (r < 0) { group = g; break; } }
    const card = group.cards[Math.min(group.cards.length - 1, Math.floor(random() * group.cards.length))];
    pulls.push({ key: `player:${card.account}`, account: card.account, rarity: card.rarity });
  }
  return pulls;
}

export function addPlayerCards(state, pulls) {
  const inventory = { ...(state.inventory ?? {}) };
  const rewards = pulls.map((p) => { const duplicate = (inventory[p.key] ?? 0) > 0; inventory[p.key] = (inventory[p.key] ?? 0) + 1; return { ...p, duplicate }; });
  return { state: { ...state, inventory }, rewards };
}

// Winter player packs (docs/superpowers/specs/2026-11-13-player-packs-design.md section 3): their
// own odds per card, apart from cosmetics packs' PACK_ODDS.
export const PLAYER_PACK_ODDS = { common: 68, rare: 17, epic: 10, legendary: 4, arcana: 1 };

// Odds per position, given which rarities each position has cards at ({ 1: ['common', ...], ... }).
// A rarity some positions lack is scaled up at the positions that have it, so the overall rate per
// card stays at PLAYER_PACK_ODDS (pos 5 with no legendary: pos 1-4 roll legendary at 5%). Common
// takes whatever is left, so each position sums to 100.
export function positionOdds(has, base = PLAYER_PACK_ODDS) {
  const positions = Object.keys(has);
  const out = Object.fromEntries(positions.map((p) => [p, { common: 0 }]));
  for (const [r, w] of Object.entries(base)) {
    if (r === 'common') continue;
    const with_ = positions.filter((p) => has[p].includes(r));
    for (const p of positions) out[p][r] = with_.includes(p) ? (w * positions.length) / with_.length : 0;
  }
  for (const p of positions) out[p].common = 100 - Object.entries(out[p]).reduce((s, [r, w]) => s + (r === 'common' ? 0 : w), 0);
  return out;
}

// ---- Winter player packs, live (Fav, 2026-12-07) ----
// One player pack every 3 hours, up to 5 waiting. The first visit once Winter packs open starts full.
export const PLAYER_PACK_INTERVAL_MS = 3 * 60 * 60 * 1000;
export const PLAYER_PACK_CAP = 5;
const SLOTS = [1, 2, 3, 4, 5];
const PACK_RARITIES = ['common', 'rare', 'epic', 'legendary', 'arcana'];
const pickOne = (list, random) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];

// state's playerPacks / nextPlayerPackAt brought up to `now` (ms). Before Winter packs open (WINTER.opensAt)
// it's left as it is. Returns the same object when nothing changed.
export function refillPlayerPacks(state, now) {
  if (!winterOpen(now)) return state;
  if (state.playerPacks == null) return { ...state, playerPacks: PLAYER_PACK_CAP, nextPlayerPackAt: null };
  let n = state.playerPacks, next = state.nextPlayerPackAt ?? null;
  if (n >= PLAYER_PACK_CAP) next = null;
  else {
    next ??= now + PLAYER_PACK_INTERVAL_MS;
    if (now >= next) {
      const earned = Math.min(PLAYER_PACK_CAP - n, 1 + Math.floor((now - next) / PLAYER_PACK_INTERVAL_MS));
      n += earned;
      next = n >= PLAYER_PACK_CAP ? null : next + earned * PLAYER_PACK_INTERVAL_MS;
    }
  }
  return n === state.playerPacks && next === (state.nextPlayerPackAt ?? null) ? state : { ...state, playerPacks: n, nextPlayerPackAt: next };
}

// One-time player pack grants to every player, on their next visit from `from` (once Winter packs are open). Each id
// is paid once per player (state.playerGrants). Granted packs can go over the cap; refills wait until
// the stack is back under it.
export const PLAYER_PACK_GRANTS = [
  { id: 'player-5-2026-12-10', from: Date.parse('2026-12-10T05:00:00Z'), count: 5, note: '5 free player packs from Fav.' },
];
export function applyPlayerPackGrants(state, now, grants = PLAYER_PACK_GRANTS) {
  if (!winterOpen(now)) return state;
  const due = grants.filter((g) => now >= (g.from ?? 0) && !(state.playerGrants ?? []).includes(g.id));
  if (!due.length) return state;
  return { ...state, playerPacks: (state.playerPacks ?? 0) + due.reduce((n, g) => n + g.count, 0),
    playerGrants: [...(state.playerGrants ?? []), ...due.map((g) => g.id)],
    gifts: [...(state.gifts ?? []), ...due.map((g) => ({ kind: 'pack', tier: 'player', count: g.count, note: g.note, at: now }))].slice(-20) };
}

// A pulled copy's main stat: the one the card's owner chose; else rolled from the player's 3 best stats at
// their position (best, best first); else, with no games to go on, any stat on the position's list.
export function rollMainStat(pos, chosen, best, random = Math.random) {
  const list = statsFor(pos);
  if (chosen && list.includes(chosen)) return chosen;
  const top = (best ?? []).filter((s) => list.includes(s)).slice(0, 3);
  return pickOne(top.length ? top : list, random);
}

// One pack: five copies, one per position (pos 1 first). pool: player-pack-pool.json's players
// [{ account, pos, best, cards: [{ rarity, main, entry? }], out? }]. Players marked `out` (their team is
// knocked out of the mini) aren't dealt, unless a position has nobody else. Each card rolls its rarity at its position
// (positionOdds over PLAYER_PACK_ODDS), then a player at that position with a card at that rarity, then
// the copy's main and two subs (lib/card-bonus.js). -> [{ account, pos, rarity, entry, main: { stat, pct },
// subs: [{ stat, pct } x2] }]
export function openPlayerPack(pool, random = Math.random) {
  const at = Object.fromEntries(SLOTS.map((p) => {
    const all = (pool ?? []).filter((x) => x.pos === p && x.cards?.length), left = all.filter((x) => !x.out);
    return [p, left.length ? left : all];
  }));
  if (SLOTS.some((p) => !at[p].length)) throw new Error("Player packs aren't ready yet.");
  const has = Object.fromEntries(SLOTS.map((p) => [p, PACK_RARITIES.filter((r) => at[p].some((x) => x.cards.some((c) => c.rarity === r)))]));
  const odds = positionOdds(has);
  return SLOTS.map((pos) => {
    let u = random() * 100, rarity = 'common';
    for (const r of PACK_RARITIES) { u -= odds[pos][r] ?? 0; if (u < 0) { rarity = r; break; } }
    let players = at[pos].filter((x) => x.cards.some((c) => c.rarity === rarity));
    if (!players.length) { rarity = 'common'; players = at[pos].filter((x) => x.cards.some((c) => c.rarity === 'common')); }
    const player = pickOne(players, random), card = pickOne(player.cards.filter((c) => c.rarity === rarity), random);
    const stat = rollMainStat(pos, card.main, player.best, random);
    return { account: Number(player.account), pos, rarity, entry: card.entry ?? null, main: { stat, pct: bonusPct(pos, stat, rarity, 'main') }, subs: rollSubs(pos, stat, rarity, random) };
  });
}

// Takes one waiting pack. The 3-hour clock starts when the stack drops below the cap.
export function spendPlayerPack(state, now) {
  if (!(state.playerPacks > 0)) throw new Error('No player packs left. A new one comes every 3 hours.');
  const playerPacks = state.playerPacks - 1;
  return { ...state, playerPacks, nextPlayerPackAt: state.nextPlayerPackAt ?? now + PLAYER_PACK_INTERVAL_MS };
}

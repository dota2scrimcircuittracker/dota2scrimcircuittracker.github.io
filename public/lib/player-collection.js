// The Winter player card collection (Fav, 2026-12-07): your pulled copies (lib/player-packs.js openPlayerPack)
// fold into one profile per player, so duplicates don't matter.
// - Mains: each rarity and main stat you've pulled for that player. A player's main stats are the ones packs
//   roll for them (rollMainStat): the stat the card's owner chose, else their best 3, else the position's list.
//   Rarity is tied to the main: a legendary GPM doesn't give you an arcana GPM.
// - Subs: each stat that rolled as a sub on that player's cards, per rarity. Any stat on the position's list can.
// - Build: the one card you use for a player. A main you've found, plus two different subs you've found for
//   that player at any rarity (each sub keeps its own rarity's size). Bonus sizes are the same as a pulled copy's (lib/card-bonus.js).
import { statsFor, bonusPct, SUB_COUNT } from "./card-bonus.js";

export const COLLECTION_RARITIES = ["common", "rare", "epic", "legendary", "arcana"];
// Building a card for Fantasy (makeBuild, the Worker's build-player action). Closed from Dec 7 while Winter
// Fantasy was built; open with it (Fav, 2026-12-08). Turning it off also closes mini lineups.
export const PLAYER_BUILDS_OPEN = true;
// A card row's key: its rarity, and for arcana which one (a player can have more than one arcana card).
export const rowKey = (rarity, entry = null) => (rarity === "arcana" && entry ? `arcana:${entry}` : rarity);

// The main stats a pool card can roll, best first (rollMainStat's choices).
export function mainChoices(pos, chosen, best) {
  const list = statsFor(pos);
  if (chosen && list.includes(chosen)) return [chosen];
  const top = (best ?? []).filter((s) => list.includes(s)).slice(0, 3);
  return top.length ? top : list;
}

// player: a pool player { account, pos, best, cards: [{ rarity, main, entry? }] }. copies: every copy you own
// (any player's). -> { account, pos, rows: [{ key, rarity, entry, mains: [{ stat, pct, found }], subs: [{ stat,
// pct, found }] }], found, total, copies }. Rows run common first; a rarity the player has no card at is left out.
export function playerProfile(player, copies) {
  const account = Number(player.account), pos = player.pos;
  const mine = (copies ?? []).filter((c) => Number(c.account) === account);
  const rows = [...(player.cards ?? [])]
    .sort((a, b) => COLLECTION_RARITIES.indexOf(a.rarity) - COLLECTION_RARITIES.indexOf(b.rarity))
    .map((card) => {
      const key = rowKey(card.rarity, card.entry), here = mine.filter((c) => rowKey(c.rarity, c.entry) === key);
      const mainsFound = new Set(here.map((c) => c.main?.stat)), subsFound = new Set(here.flatMap((c) => (c.subs ?? []).map((s) => s.stat)));
      return {
        key, rarity: card.rarity, entry: card.entry ?? null,
        mains: mainChoices(pos, card.main, player.best).map((stat) => ({ stat, pct: bonusPct(pos, stat, card.rarity, "main"), found: mainsFound.has(stat) })),
        subs: statsFor(pos).map((stat) => ({ stat, pct: bonusPct(pos, stat, card.rarity, "sub"), found: subsFound.has(stat) })),
      };
    });
  const all = rows.flatMap((r) => [...r.mains, ...r.subs]);
  return { account, pos, rows, found: all.filter((x) => x.found).length, total: all.length, copies: mine.length };
}

// The rarest row you've found a main at, or null: what a player's tile shows.
export const bestFound = (profile) => [...profile.rows].reverse().find((r) => r.mains.some((m) => m.found)) ?? null;

// The card you get for a pulled player without building one (Fav, 2026-12-08): the rarest row you pulled a main
// at, its best main you found, and the two biggest subs you rolled at any rarity. null if you haven't pulled them.
export function defaultBuild(player, copies) {
  const p = playerProfile(player, copies), row = bestFound(p);
  if (!row) return null;
  const main = row.mains.find((m) => m.found);
  const subs = [];
  p.rows.flatMap((r) => r.subs.filter((x) => x.found && x.stat !== main.stat).map((x) => ({ stat: x.stat, pct: x.pct, key: r.key, rarity: r.rarity })))
    .sort((a, b) => b.pct - a.pct)
    .forEach((x) => { if (subs.length < SUB_COUNT && !subs.some((s) => s.stat === x.stat)) subs.push(x); });
  return { account: p.account, pos: p.pos, rarity: row.rarity, entry: row.entry, main: { stat: main.stat, pct: main.pct }, subs, auto: true };
}

// Every card you can play: { player account: your build, else the default card }. pool: pool players.
export function fantasyCards(pool, copies, builds = {}) {
  const out = { ...builds };
  for (const player of pool ?? []) {
    const a = Number(player.account), card = out[a] ? null : defaultBuild(player, copies);
    if (card) out[a] = card;
  }
  return out;
}

// A sub pick:{ key, stat }, or a bare stat meaning the main's row (builds saved before Dec 8).
export const subPick = (s, mainKey) => (typeof s === "string" ? { key: mainKey, stat: s } : { key: String(s?.key ?? mainKey), stat: String(s?.stat ?? "") });

// A build checked against your copies. want: { key (rowKey), main (stat), subs: [{ key, stat } x2] }.
// Each sub can come from any rarity you rolled it at for this player, and keeps that rarity's size (Fav, 2026-12-08).
// -> { account, pos, rarity, entry, main: { stat, pct }, subs: [{ stat, pct, key, rarity }] }; throws with a reason to show.
export function makeBuild(player, copies, want) {
  const p = playerProfile(player, copies), row = p.rows.find((r) => r.key === want?.key);
  if (!row) throw new Error("That player has no card at that rarity.");
  const main = row.mains.find((m) => m.stat === want.main);
  if (!main?.found) throw new Error("Pull that main stat at that rarity first.");
  const want2 = (want.subs ?? []).map((s) => subPick(s, row.key));
  if (want2.length !== SUB_COUNT || new Set(want2.map((s) => s.stat)).size !== SUB_COUNT) throw new Error(`Choose ${SUB_COUNT} different sub stats.`);
  if (want2.some((s) => s.stat === main.stat)) throw new Error("A sub can't be the main stat.");
  const picked = want2.map((s) => {
    const r = p.rows.find((x) => x.key === s.key), x = r?.subs.find((y) => y.stat === s.stat);
    if (!x?.found) throw new Error("Roll that sub stat for this player at that rarity first.");
    return { stat: x.stat, pct: x.pct, key: r.key, rarity: r.rarity };
  });
  return { account: p.account, pos: p.pos, rarity: row.rarity, entry: row.entry, main: { stat: main.stat, pct: main.pct }, subs: picked };
}

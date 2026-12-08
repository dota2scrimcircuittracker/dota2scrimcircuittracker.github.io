// The Winter player card collection (Fav, 2026-12-07): your pulled copies (lib/player-packs.js openPlayerPack)
// fold into one profile per player, so duplicates don't matter.
// - Mains: each rarity and main stat you've pulled for that player. A player's main stats are the ones packs
//   roll for them (rollMainStat): the stat the card's owner chose, else their best 3, else the position's list.
//   Rarity is tied to the main: a legendary GPM doesn't give you an arcana GPM.
// - Subs: each stat that rolled as a sub on that player's cards, per rarity. Any stat on the position's list can.
// - Build: the one card you use for a player. A main you've found, plus two different subs you've found for
//   that player at the same rarity. Bonus sizes are the same as a pulled copy's (lib/card-bonus.js).
import { statsFor, bonusPct, SUB_COUNT } from "./card-bonus.js";

export const COLLECTION_RARITIES = ["common", "rare", "epic", "legendary", "arcana"];
// Building a card for Fantasy (makeBuild, the Worker's build-player action) stays closed until Winter Fantasy
// is ready (Fav, 2026-12-07). Pulls are saved either way; the Fantasy tab shows what you've found.
export const PLAYER_BUILDS_OPEN = false;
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

// A build checked against your copies. want: { key (rowKey), main (stat), subs: [stat x2] }.
// -> { account, pos, rarity, entry, main: { stat, pct }, subs: [{ stat, pct }] }; throws with a reason to show.
export function makeBuild(player, copies, want) {
  const p = playerProfile(player, copies), row = p.rows.find((r) => r.key === want?.key);
  if (!row) throw new Error("That player has no card at that rarity.");
  const main = row.mains.find((m) => m.stat === want.main);
  if (!main?.found) throw new Error("Pull that main stat at that rarity first.");
  const subs = [...new Set(want.subs ?? [])];
  if (subs.length !== SUB_COUNT || subs.length !== (want.subs ?? []).length) throw new Error(`Choose ${SUB_COUNT} different sub stats.`);
  if (subs.includes(main.stat)) throw new Error("A sub can't be the main stat.");
  const picked = subs.map((s) => row.subs.find((x) => x.stat === s));
  if (picked.some((x) => !x?.found)) throw new Error("Roll that sub stat for this player at this rarity first.");
  return { account: p.account, pos: p.pos, rarity: row.rarity, entry: row.entry, main: { stat: main.stat, pct: main.pct }, subs: picked.map(({ stat, pct }) => ({ stat, pct })) };
}

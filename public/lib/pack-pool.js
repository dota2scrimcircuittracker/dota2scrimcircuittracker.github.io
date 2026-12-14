// The Winter player pack pool (public/data/player-pack-pool.json, scripts/gen/gen-pack-pool.js): every
// confirmed mini player with a full set of cards, common to legendary, plus any arcana card.
// - The cards a player made slide to the rarest slots (lib/generated-cards.js slideCards); generated
//   cards fill the rest, each on a picture no other generated card uses (lib/unique-art.js), with a
//   border, finish and signature of its rarity picked by the player's account (generatedDesign).
// - best: the player's 3 best stats at their position from their league games (lib/card-back.js
//   topStats), best first; empty with no league games. A pulled copy's main stat is rolled from these
//   unless the card's owner chose one (lib/player-packs.js rollMainStat).
import { RATINGS } from "./card-ratings.js";
import { slideCards, generatedDesign } from "./generated-cards.js";
import { uniqueArt } from "./unique-art.js";

const FILL = [...RATINGS]; // common, rare, epic, legendary: Fav approved every round on 2026-12-07

// A player's locked cards from the collection Worker's /player-cards answer, best first:
// [{ rarity, design (null: the default common), main, entry? }].
export function cardsOf(res) {
  const out = [];
  for (const a of res?.arcana ?? []) out.push({ rarity: "arcana", design: a.design ?? null, main: a.main ?? null, entry: a.entry ?? null });
  for (const r of [...RATINGS].reverse()) {
    const x = res?.slots?.[r];
    if (x && typeof x === "object") out.push({ rarity: r, design: x.design ?? null, main: x.main ?? null });
    else if (x === "default" || (r === "common" && !res?.slots)) out.push({ rarity: r, design: null, main: null });
  }
  return out;
}

// The pool with `out: true` on the players whose account is in `accounts` (Set): their team is knocked out
// of the mini, so packs stop dealing them (lib/player-packs.js openPlayerPack). They stay in the pool:
// copies already pulled still draw, build and play.
export const markOut = (pool, accounts) => pool.map(({ out, cards, ...p }) => ({ ...p, ...(accounts.has(Number(p.account)) ? { out: true } : {}), cards }));

// players: [{ account, pos }]. cardsByAccount: Map(account -> cardsOf answer). heroesOf(account) -> their
// played heroes [{ hero (name), games, wins }]. bestOf(account, pos) -> [stat] best first. items: the
// catalog items a generated card can wear (generatable). artOf(hero name) -> art ids. allHeroes: every
// hero name. heroIdOf(name) -> hero id.
// -> [{ account, pos, best, cards: [{ rarity, made, was, main, entry?, design }] }], rarest card first.
export function buildPackPool({ players, cardsByAccount, heroesOf, bestOf, items, artOf, allHeroes, heroIdOf }) {
  const rows = players.map((p) => ({ ...p, slid: slideCards(cardsByAccount.get(p.account) ?? [], FILL) }));
  // Commons pick first, then each rarity up, from pictures no generated card has yet.
  const used = new Set(), picture = new Map();
  for (const rarity of FILL) {
    const need = rows.filter((p) => p.slid.some((c) => c.generated && c.rarity === rarity));
    for (const [account, a] of uniqueArt(need.map((p) => ({ account: p.account, heroes: heroesOf(p.account) })), artOf, allHeroes, used)) picture.set(`${account}|${rarity}`, a);
  }
  return rows.map((p) => ({
    account: p.account, pos: p.pos, best: bestOf(p.account, p.pos) ?? [],
    cards: p.slid.map((c) => {
      const a = c.generated && picture.get(`${p.account}|${c.rarity}`);
      const design = c.generated ? generatedDesign(p.account, c.rarity, items, { hero: heroIdOf(a?.hero) ?? null, art: a?.art ?? null }) : c.design;
      return { rarity: c.rarity, made: c.made, was: c.was, main: c.main ?? null, ...(c.entry ? { entry: c.entry } : {}), design };
    }),
  }));
}

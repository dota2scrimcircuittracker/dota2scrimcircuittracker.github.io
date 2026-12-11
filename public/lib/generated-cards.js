// Generated player cards: every player gets a full set (common, rare, epic, legendary), filled in rounds
// (rare first, then epic and legendary, each once Fav approves the last). The cards a player made slide
// to the rarest slots, in the order their votes had them (a made legendary stays above a made epic);
// generated cards fill the slots below them. Arcana cards stand apart and don't move.
import { RATINGS } from "./card-ratings.js";
import { DEFAULT_EQUIPMENT } from "./cosmetics-catalog.js";

const RAREST_FIRST = [...RATINGS].reverse(); // legendary, epic, rare, common

// cards: one player's locked pack cards [{ rarity, design (null: the default common), main }], arcana
// included. fill: the rarities to fill this round, e.g. ["common", "rare"].
// -> [{ rarity, design, main, made, was, generated }], rarest first: made cards (was: the rarity
// votes gave them), then generated ones (design null; the caller draws them). Slots above every made
// card and outside `fill` stay empty for now.
export function slideCards(cards, fill = ["common", "rare"]) {
  const arcana = cards.filter((c) => c.rarity === "arcana");
  const made = cards.filter((c) => c.rarity !== "arcana" && c.design).sort((a, b) => RAREST_FIRST.indexOf(a.rarity) - RAREST_FIRST.indexOf(b.rarity));
  const out = arcana.map((c) => ({ ...c, made: true, was: "arcana", generated: false }));
  RAREST_FIRST.forEach((rarity, i) => {
    const m = made[i];
    if (m) out.push({ rarity, design: m.design, main: m.main ?? null, made: true, was: m.rarity, generated: false });
    else if (fill.includes(rarity)) out.push({ rarity, design: null, main: null, made: false, was: null, generated: true });
  });
  return out;
}

// Never on a generated card. Enso Ink's signature writes "ENSO" over the player's name (Fav, 2026-12-10).
export const NOT_GENERATED = new Set(["autograph:enso-ink-sig"]);

// The catalog items a generated card can wear: ones players can get (not drops:false one-offs).
export const generatable = (catalog, personal = []) => {
  const personalKeys = new Set(personal.map((i) => i.key));
  return catalog.filter((i) => i.drops !== false && !personalKeys.has(i.key) && !NOT_GENERATED.has(i.key));
};

// A number from a string, the same every time (FNV-1a).
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// A generated card's design at `rarity`: a border, finish and signature of that rarity (where the
// catalog has one), picked by the player's account so it's the same on every visit, over `base`
// ({ hero, art }, the picture lib/unique-art.js picked). Common: a plain card.
export function generatedDesign(account, rarity, items, base) {
  const e = { ...DEFAULT_EQUIPMENT, baseCard: { hero: base?.hero ?? null, art: base?.art ?? null, style: "plain" } };
  if (rarity === "common") return e;
  for (const type of ["border", "finish", "autograph"]) {
    const pool = items.filter((i) => i.type === type && i.rarity === rarity).sort((a, b) => a.key.localeCompare(b.key));
    if (pool.length) e[type] = pool[hash(`${account}:${rarity}:${type}`) % pool.length].id;
  }
  return e;
}

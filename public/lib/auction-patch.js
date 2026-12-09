// The live auction feed, small. playerbase.fun's auction state is ~280 KB; the war room (fromFeed in
// lib/mini-draft.js) reads a few fields of it. trimState keeps only those. diffState/applyPatch send
// only what changed between two trimmed states, so a new bid is a few hundred bytes, not the whole
// auction. Used by the Worker's live hub (workers/steam-auth/src/auction-live.js), its /auction/<id>
// proxy, and the war room (parts/mini-room.js). No imports: it runs in the browser and the Worker.

const pick = (o, keys) => {
  if (!o || typeof o !== "object") return o ?? null;
  const out = {};
  for (const k of keys) if (o[k] !== undefined) out[k] = o[k];
  return out;
};
const ATTRS = ["steam_id", "mmr", "pos_1", "pos_2", "pos_3", "pos_4", "pos_5"];
// Also kept, in case an auction names them differently: anything that could hold the player's
// account (steam / account / dota id / profile links) or their MMR and roles. Never the avatar.
const MAYBE = /steam|account|dota_?id|dotabuff|opendota|stratz|profile|mmr|^pos|position|role/i;
const attrs = (a) => {
  const out = pick(a ?? {}, ATTRS);
  for (const k of Object.keys(a ?? {})) if (!(k in out) && MAYBE.test(k) && !/avatar|behavio|level/i.test(k)) out[k] = a[k];
  return out;
};

export function trimState(api) {
  const list = (v) => (Array.isArray(v) ? v : []);
  return {
    auction: pick(api?.auction, ["id", "name", "auction_state", "max_sales_per_bidder", "time_current_state_expires"]),
    bidders: list(api?.bidders).map((b) => pick(b, ["id", "name", "purse", "rating", "is_captain"])),
    lots: list(api?.lots).map((l) => ({ ...pick(l, ["id", "name", "description", "is_open", "is_sold", "nominator", "time_nominated"]), custom_lot_attributes: attrs(l?.custom_lot_attributes) })),
    sales: list(api?.sales).map((s) => pick(s, ["lot", "bidder", "amount", "created"])),
    bids: list(api?.bids).map((b) => pick(b, ["lot", "bidder", "amount", "created", "is_all_in"])),
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const keyed = (arr) => arr.length > 0 && arr.every((x) => x && typeof x === "object" && x.id != null);

// The changes from prev to next, as a list of ops ([] when nothing changed):
//   { k, set }        the whole value of key k
//   { k, at, add }    items appended to array k (the first `at` items are unchanged)
//   { k, up, ids }    items of id-keyed array k that are new or changed, and the full order of ids
export function diffState(prev, next) {
  const ops = [];
  for (const k of new Set([...Object.keys(prev ?? {}), ...Object.keys(next ?? {})])) {
    const a = prev?.[k], b = next?.[k];
    if (same(a, b)) continue;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (b.length >= a.length && a.every((x, i) => same(x, b[i]))) { ops.push({ k, at: a.length, add: b.slice(a.length) }); continue; }
      if (keyed(a) && keyed(b)) {
        const old = new Map(a.map((x) => [x.id, x]));
        ops.push({ k, up: b.filter((x) => !same(old.get(x.id), x)), ids: b.map((x) => x.id) });
        continue;
      }
    }
    ops.push({ k, set: b ?? null });
  }
  return ops;
}

// prev with the ops applied (a new object; prev is left alone).
export function applyPatch(prev, ops) {
  const out = { ...(prev ?? {}) };
  for (const op of ops ?? []) {
    if ("set" in op) out[op.k] = op.set;
    else if ("add" in op) out[op.k] = [...(out[op.k] ?? []).slice(0, op.at), ...op.add];
    else if ("up" in op) {
      const by = new Map((out[op.k] ?? []).map((x) => [x.id, x]));
      for (const x of op.up) by.set(x.id, x);
      out[op.k] = op.ids.map((id) => by.get(id)).filter(Boolean);
    }
  }
  return out;
}

// The Winter Mini war room's numbers (pages/mini.js, parts/mini-room.js): what a player will go
// for at the auction, what they're worth, what a captain can spend, and who to bid on.
// No page code here; tested in test/mini-draft.test.js.
//
// Backtested on the four past auctions (public/data/<mini>-auction.json, 320 sales):
// - Price. Captains price on MMR, steeply: a 2k player went for ~3% of an average budget, a 7k one for
//   ~63%. A player's price is the money in the room times their share of the pool's strength,
//   strength = (MMR − 2000)^1.5. That missed by $30.5 a player on average, against $31.6 for a straight
//   MMR line fitted to each auction on its own. Position barely moves it (mid +7%, supports −3%), and a
//   player's past minis don't move it at all.
// - Worth. MMR is also the best predictor of how a player does in a mini (correlation 0.33 with their
//   rating there). Their rating in past minis isn't (0.07: a mini is 2-6 games). League ratings hold
//   from one season to the next (0.49, same division), so league form adjusts MMR into an "effective
//   MMR"; past minis count a little. No league season ran before a past mini, so that part isn't
//   backtested against mini results.
// - Order. Captains overspend early: the first lots of an auction went for more than the money left
//   says, the last ones for less (PRICE.drift, fitted on the dollars: $30.2 → $29.6 off a player,
//   checked by fitting on three auctions and pricing the fourth). The higher a player's MMR, the
//   sooner they go up: nomination order against MMR ran −0.55 to −0.84 (Spearman) in each auction,
//   and a quarter of the time the player put up was the highest MMR left.
// - What doesn't move price (Dec 2026, every sale against the model above): a player's blurb (length,
//   tone, "chill", "comms", jokes), flexibility, main position, a past mini or its finish, having
//   captained. Some lean ±10-20% in one go but none priced a held-out auction better. A player's own
//   premium doesn't carry over either: over- or under-paid in one mini, the next is a coin flip
//   (correlation 0.07, 90 repeat players). The one lean that held in three auctions out of three: a
//   player who was on a team with one of the room's captains in a past mini went ~$15 dearer (50
//   players). Too few to price on.

// ---------- constants ----------

// drift: × (1 + drift × (0.5 − share of the auction sold)), so +10% at the first lot, −10% at the last.
export const PRICE = { floor: 2000, power: 1.5, spend: 0.975, drift: 0.2 };
// Pos 1-5: what a player who rates that position highest goes for, against the MMR curve alone.
export const POS_FACTOR = [1.0, 1.07, 1.05, 0.97, 0.97];
// League form: MMR points per rating point above or below 50 (a tier list's middle), capped. A
// rating counts games / (games + shrink) of itself. Seasons by age: this season in full, the last 0.6.
// Past minis: their rating percentile, at `mini` weight.
export const FORM = { perPoint: 15, cap: 600, shrink: 6, mini: 0.25, seasons: [1, 0.6] };
export const SLOTS = 4; // buys per captain
export const ROLES = [1, 2, 3, 4, 5];
export const ROLE_NAMES = ["Carry", "Mid", "Offlane", "Soft support", "Hard support"];
// A position a player rated this or higher (of 5) is one they'll play.
export const PLAYS = 4;

const sum = (xs) => xs.reduce((t, x) => t + x, 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------- a player ----------

// The positions a player rated highest (several on a tie), 1-5.
export function mainRoles(pos) {
  const vals = (pos ?? []).map((v) => (v == null ? -1 : v)), max = Math.max(...vals, -1);
  return max < 0 ? [] : vals.flatMap((v, i) => (v === max ? [i + 1] : []));
}
// Every position they'd play: rated PLAYS+, else their top ones.
export const playsRoles = (pos) => { const ok = ROLES.filter((r) => (pos?.[r - 1] ?? 0) >= PLAYS); return ok.length ? ok : mainRoles(pos); };
// Positions they won't: rated 1.
export const refusesRoles = (pos) => ROLES.filter((r) => pos?.[r - 1] === 1);

export const strength = (mmr) => Math.max(50, (mmr || 3000) - PRICE.floor) ** PRICE.power;
export const posFactor = (pos) => { const m = mainRoles(pos); return m.length ? sum(m.map((r) => POS_FACTOR[r - 1])) / m.length : 1; };

// League form in MMR points. `leagues`: [{ rating, games, age }] (age 0 = this season, 1 = last),
// `minis`: [{ rating_pct, games }]. { bonus, form (rating points), weight (0-1, how much it rests on) }.
export function formBonus(leagues = [], minis = []) {
  const parts = [
    ...leagues.filter((e) => e.rating != null && FORM.seasons[e.age ?? 0] != null).map((e) => ({ v: e.rating - 50, w: FORM.seasons[e.age ?? 0], g: e.games ?? 0 })),
    ...minis.filter((e) => e.rating_pct != null).map((e) => ({ v: e.rating_pct - 50, w: FORM.mini, g: e.games ?? 0 })),
  ];
  if (!parts.length) return { bonus: 0, form: null, weight: 0 };
  const full = sum(parts.map((p) => p.w)), shrunk = parts.map((p) => p.w * (p.g / (p.g + FORM.shrink)));
  // Averaged over the full weights, so thin samples pull toward 0.
  const form = sum(parts.map((p, i) => p.v * shrunk[i])) / Math.max(1, full);
  return { bonus: Math.round(clamp(form * FORM.perPoint, -FORM.cap, FORM.cap)), form: Math.round(form), weight: sum(shrunk) / Math.max(1, full) };
}

// A sign-up as the room sees it. `p`: { account_id, name, mmr, pos[5], captain, ... },
// `leagues`/`minis` as formBonus takes them.
export function scout(p, leagues = [], minis = []) {
  const f = formBonus(leagues, minis);
  const eff = (p.mmr ?? 0) + f.bonus;
  return {
    ...p, main: mainRoles(p.pos), plays: playsRoles(p.pos), refuses: refusesRoles(p.pos),
    bonus: f.bonus, form: f.form, formWeight: f.weight, eff,
    w: strength(p.mmr) * posFactor(p.pos), // what captains will pay for
    wEff: strength(eff) * posFactor(p.pos), // what they're worth
  };
}

// ---------- the position pool ----------

// MMR bands for the position pool, highest first: [floor, label]. The last floor is 0.
export const MMR_BANDS = [[6000, "6k+"], [5000, "5–6k"], [4000, "4–5k"], [0, "<4k"]];
export const bandOf = (v, bands = MMR_BANDS) => bands.findIndex(([lo]) => (v ?? 0) >= lo);
// The positions a player counts for: "main" (rated highest; a tie counts for each) or "plays" (rated PLAYS+).
export const poolRoles = (p, by = "main") => (by === "plays" ? p.plays : p.main) ?? [];

// What's left at each position. `pool`: scouted players; `teams`: readRoom teams (open, left).
// by: "main" | "plays"; mmr: "eff" | "mmr". One row a position:
// { pos, bands: [count per band], n, pct (of the pool), need (teams still to fill it), perTeam (n / need), top (best player) }.
export function positionPool(pool, teams = [], { by = "main", mmr = "eff", bands = MMR_BANDS } = {}) {
  return ROLES.map((pos) => {
    const at = pool.filter((p) => poolRoles(p, by).includes(pos));
    const counts = bands.map(() => 0);
    for (const p of at) counts[bandOf(p[mmr], bands)]++;
    const need = teams.filter((t) => t.left > 0 && t.open?.includes(pos)).length;
    const top = at.reduce((b, p) => (!b || p[mmr] > b[mmr] ? p : b), null);
    return { pos, bands: counts, n: at.length, pct: pool.length ? at.length / pool.length : 0, need, perTeam: need ? at.length / need : null, top };
  });
}
// Does `p` match a position-pool filter { pos, band } (either may be null)?
export const inPositionPool = (p, { pos = null, band = null } = {}, { by = "main", mmr = "eff", bands = MMR_BANDS } = {}) =>
  (pos == null || poolRoles(p, by).includes(pos)) && (band == null || bandOf(p[mmr], bands) === band);

// ---------- the market ----------

// What each player in `pool` should go for, with `money` left to spend across `slots` buys.
// The `slots` strongest by MMR will be bought, splitting the money by strength; anyone past that
// goes for $0. Each gets { price, worth } (worth: the same share on effective MMR). By account id.
// `progress`: the share of the auction's buys already made (0-1), for the early-overspend drift;
// leave it out for none.
export function market(pool, money, slots = pool.length, progress = null) {
  const ranked = [...pool].sort((a, b) => b.w - a.w), bought = ranked.slice(0, Math.max(0, slots));
  const drift = progress == null ? 1 : 1 + PRICE.drift * (0.5 - clamp(progress, 0, 1));
  const total = sum(bought.map((p) => p.w)), spend = Math.max(0, money) * PRICE.spend * drift;
  const out = new Map();
  for (const p of ranked) {
    const share = total && bought.includes(p) ? spend / total : 0;
    // Worth: on the same scale, so a player whose form beats their MMR is worth more than they cost.
    // Without the drift: an early player costs more than they're worth, a late one less.
    const worthShare = total ? spend / drift / total : 0;
    out.set(String(p.account_id), { price: Math.round(p.w * share), worth: Math.round(p.wEff * worthShare), rank: ranked.indexOf(p) + 1 });
  }
  return out;
}

// ---------- budgets ----------

// A captain's budget from their MMR: the line through past captains' budgets (as a share of
// their auction's average) against MMR (`past`: [{ mmr, budget, mini }]). { a, b } for
// share = a + b × MMR; null under 3.
export function budgetCurve(past) {
  const byMini = new Map();
  for (const c of past) (byMini.get(c.mini) ?? byMini.set(c.mini, []).get(c.mini)).push(c);
  const pts = [...byMini.values()].flatMap((cs) => { const avg = sum(cs.map((c) => c.budget)) / cs.length; return cs.map((c) => ({ x: c.mmr, y: c.budget / avg })); });
  if (pts.length < 3) return null;
  const mx = sum(pts.map((p) => p.x)) / pts.length, my = sum(pts.map((p) => p.y)) / pts.length;
  const sxx = sum(pts.map((p) => (p.x - mx) ** 2));
  if (!sxx) return null;
  const b = sum(pts.map((p) => (p.x - mx) * (p.y - my))) / sxx;
  return { a: my - b * mx, b };
}
// One captain's budget from their MMR in a room averaging `avg`.
export const budgetFor = (mmr, curve, avg = 500) => Math.round(avg * (curve ? Math.max(0.2, curve.a + curve.b * (mmr ?? 4000)) : 1));
// Estimated budgets for `captains` ([{ mmr }]) in a room averaging `avg` a captain: the curve,
// re-centred on these captains so they still average `avg`.
export function estimateBudgets(captains, curve, avg = 500) {
  if (!captains.length) return [];
  const raw = captains.map((c) => (curve ? Math.max(0.2, curve.a + curve.b * (c.mmr ?? 4000)) : 1));
  const mean = sum(raw) / raw.length;
  return raw.map((r) => Math.round((avg * r) / mean));
}

// ---------- teams ----------

// The best way to seat `players` ([{ pos[5], seatAs? }], at most 5) in roles: the seating with the
// highest total rating. A player with `seatAs` (a position the captain set) only sits there; if two
// are set to the same position, the set ones are ignored. Role -> index into players; roles nobody
// fills are left out.
export function seat(players, fixed = true) {
  let best = { score: -1, map: new Map() };
  const go = (i, used, map, score) => {
    if (i === players.length) { if (score > best.score) best = { score, map: new Map(map) }; return; }
    const fx = fixed && players[i].seatAs;
    for (const r of fx ? [fx] : ROLES) if (!used.has(r)) {
      used.add(r); map.set(r, i);
      go(i + 1, used, map, score + (players[i].pos?.[r - 1] ?? 0));
      used.delete(r); map.delete(r);
    }
  };
  go(0, new Set(), new Map(), 0);
  if (fixed && best.score < 0 && players.some((p) => p.seatAs)) return seat(players, false);
  return best.map;
}
// The roles a roster still needs.
export const openRoles = (players) => { const s = seat(players.slice(0, 5)); return ROLES.filter((r) => !s.has(r)); };

// ---------- the room ----------

// The mini's auction in playerbase.fun's auction list (/api/auctions/, or the Worker's /auctions): the
// newest one made after the past minis' auctions (`after`: the highest past auction id). Ids only go up,
// so a test auction the admins make before the real one gives way to the real one. null: none yet.
export function pickAuction(list, after = 0) {
  const ids = (Array.isArray(list) ? list : list?.results ?? []).map((a) => Number(a?.id)).filter((id) => Number.isInteger(id) && id > after);
  return ids.length ? Math.max(...ids) : null;
}

// The room's state from playerbase.fun's auction state (/api/auctions/<id>/state/). `signups`:
// the sign-up list, to tie captains (named, with no account in the feed) to their account.
// A Dota account id (32-bit, as a string) from whatever a feed holds: "133622220", 133622220, a
// 64-bit SteamID ("76561198093887948"), "[U:1:133622220]", or a dotabuff / opendota / stratz /
// steamcommunity link. "" when there's none.
const STEAM64 = 76561197960265728n;
export function accountOf(v) {
  if (v == null || v === "") return "";
  const s = String(v).trim();
  const u = s.match(/\[?U:1:(\d+)\]?/i);
  if (u) return u[1];
  const link = s.match(/(?:players|player|profiles)\/(\d{3,20})/i);
  const d = link ? link[1] : /^\d{1,20}$/.test(s) ? s : "";
  if (!d) return "";
  const n = BigInt(d);
  return String(n >= STEAM64 ? n - STEAM64 : n);
}

// The account a lot is for. steam_id first (every playerbase auction so far uses it), then any other
// attribute that looks like an account or profile link, then the description's links, then the
// sign-up with the same name.
function lotAccount(l, signups, plain) {
  const a = l?.custom_lot_attributes ?? {};
  const keys = ["steam_id", ...Object.keys(a).filter((k) => k !== "steam_id" && /steam|account_?id|dota_?id|dotabuff|opendota|stratz|profile/i.test(k))];
  for (const k of keys) { const id = accountOf(a[k]); if (id && id !== "0") return id; }
  for (const m of String(l?.description ?? "").matchAll(/(?:dotabuff\.com|opendota\.com|stratz\.com|steamcommunity\.com)\/\S*?(?:players|player|profiles)\/(\d{3,20})/gi)) return accountOf(m[1]);
  const s = signups.find((x) => plain(x.name) === plain(l?.name));
  return s ? String(s.account_id) : "";
}

export function fromFeed(api, signups = []) {
  const plain = (n) => String(n ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const num = (v) => (v == null || v === "" || !Number.isFinite(+v) ? null : +v);
  const acct = new Map((api.lots ?? []).map((l) => [l.id, lotAccount(l, signups, plain)]));
  const inLots = new Set(acct.values());
  const spare = signups.filter((s) => !inLots.has(String(s.account_id)));
  // Captains are flagged is_captain. If an auction flags nobody, every bidder is a captain.
  const flagged = (api.bidders ?? []).some((b) => b.is_captain);
  const captains = (api.bidders ?? []).filter((b) => !flagged || b.is_captain).map((b) => {
    // By name, then (bidders are named by their playerbase / Discord handle, not the sheet's name) by
    // rating: playerbase's captain rating is the MMR they signed up with. Only a single match counts.
    const one = (xs) => (xs.length === 1 ? xs[0] : null);
    const r = num(b.rating);
    const s = spare.find((x) => plain(x.name) === plain(b.name)) ?? signups.find((x) => plain(x.name) === plain(b.name))
      ?? (r != null ? one(spare.filter((x) => x.named && num(x.mmr) === r)) ?? one(spare.filter((x) => num(x.mmr) === r)) : null);
    return { id: b.id, name: s?.name ?? b.name, mmr: num(b.rating) ?? s?.mmr ?? null, purse: num(b.purse) ?? 0, account_id: s ? String(s.account_id) : null };
  });
  const sales = (api.sales ?? []).map((x) => ({ lot: x.lot, account_id: acct.get(x.lot) ?? "", captain: x.bidder, price: num(x.amount) ?? 0, at: Date.parse(x.created) || 0 }))
    .sort((a, b) => a.at - b.at);
  const sold = new Set(sales.map((x) => x.lot));
  // On the block: the newest nominated lot that hasn't sold (is_open only means "still available":
  // every unsold lot has it). Nobody while captains are nominating. Feeds without nomination times
  // (older auctions): the lot with bids on it, else the one open lot if there's exactly one.
  const unsold = (api.lots ?? []).filter((l) => !l.is_sold && !sold.has(l.id));
  const noms = unsold.filter((l) => l.time_nominated).sort((a, b) => Date.parse(b.time_nominated) - Date.parse(a.time_nominated));
  const state = String(api.auction?.auction_state ?? "").toUpperCase();
  const hasNoms = (api.lots ?? []).some((l) => "time_nominated" in l);
  const bidOn = new Set((api.bids ?? []).map((b) => b.lot));
  const open = state === "NOMINATE" ? null
    : hasNoms ? noms[0] ?? null
    : unsold.find((l) => bidOn.has(l.id)) ?? (unsold.filter((l) => l.is_open).length === 1 ? unsold.find((l) => l.is_open) : null);
  const bids = open ? (api.bids ?? []).filter((b) => b.lot === open.id).sort((a, b) => num(b.amount) - num(a.amount) || Date.parse(a.created) - Date.parse(b.created)) : [];
  const lots = (api.lots ?? []).map((l) => {
    const a = l.custom_lot_attributes ?? {};
    return { id: l.id, account_id: acct.get(l.id) ?? "", name: l.name, mmr: num(a.mmr ?? a.MMR), pos: [a.pos_1, a.pos_2, a.pos_3, a.pos_4, a.pos_5], blurb: l.description ?? "" };
  });
  return {
    source: "live", state: api.auction?.auction_state ?? null, name: api.auction?.name ?? "", slots: num(api.auction?.max_sales_per_bidder) ?? SLOTS,
    captains, sales, lots,
    open: open ? { account_id: acct.get(open.id) ?? "", lot: open.id, name: open.name ?? "", mmr: num(open.custom_lot_attributes?.mmr), pos: [1, 2, 3, 4, 5].map((i) => num(open.custom_lot_attributes?.[`pos_${i}`]) ?? 1), bid: num(bids[0]?.amount), leader: bids[0]?.bidder ?? null, bids: bids.length, all_in: !!bids[0]?.is_all_in } : null,
  };
}

// A room run by hand: captains ([{ id, name, mmr, purse, account_id }]), no sales yet.
export const manualRoom = (captains, slots = SLOTS) => ({ source: "manual", state: null, name: "", slots, captains, sales: [], lots: [], open: null });
// A hand-entered change. { type: "open", account_id } puts a player up (null: nobody);
// { type: "sale", account_id, captain, price } sells them and takes it off the captain's purse;
// { type: "undo" } takes back the last sale.
export function manualStep(room, step) {
  const r = { ...room, captains: room.captains.map((c) => ({ ...c })), sales: [...room.sales] };
  if (step.type === "open") r.open = step.account_id ? { account_id: String(step.account_id), bid: null, leader: null, bids: 0, all_in: false } : null;
  if (step.type === "sale") {
    const c = r.captains.find((x) => x.id === step.captain);
    if (!c || r.sales.some((s) => s.account_id === String(step.account_id))) return room;
    c.purse = Math.max(0, c.purse - step.price);
    r.sales.push({ account_id: String(step.account_id), captain: c.id, price: step.price, at: step.at ?? Date.now() });
    if (r.open?.account_id === String(step.account_id)) r.open = null;
  }
  if (step.type === "undo" && r.sales.length) {
    const s = r.sales.pop(), c = r.captains.find((x) => x.id === s.captain);
    if (c) c.purse += s.price;
  }
  return r;
}

// Everything the room shows, worked out from its state. `players`: every sign-up through scout(),
// by account id. Captains' own entries come from `players` too (their positions decide their roles).
export function readRoom(room, players) {
  const sold = new Map(room.sales.map((s) => [s.account_id, s]));
  const capIds = new Set(room.captains.map((c) => c.account_id).filter(Boolean));
  // A live auction's own lots are the pool (a late sign-up the sheet missed still shows); by hand,
  // every sign-up who isn't a captain.
  const everyone = room.lots.length ? room.lots.map((l) => players.get(l.account_id) ?? scout(l)) : [...players.values()];
  const pool = everyone.filter((p) => !sold.has(String(p.account_id)) && !capIds.has(String(p.account_id)));
  const teams = room.captains.map((c) => {
    const buys = room.sales.filter((s) => s.captain === c.id).map((s) => ({ ...(players.get(s.account_id) ?? { account_id: s.account_id, name: "?", pos: [] }), price: s.price }));
    // room.seats: { account id: position } a captain set by hand (Practice and the War room).
    const fix = (p) => (room.seats?.[String(p.account_id)] ? { ...p, seatAs: room.seats[String(p.account_id)] } : p);
    const me = fix(players.get(c.account_id) ?? { account_id: c.account_id, pos: [] });
    const roster = [me, ...buys.map(fix)];
    const left = Math.max(0, room.slots - buys.length), seats = seat(roster.slice(0, 5));
    return { ...c, buys: roster.slice(1), left, open: left ? ROLES.filter((r) => !seats.has(r)) : [], roster, seatOf: new Map([...seats].map(([r, i]) => [String(roster[i].account_id), r])) };
  });
  const slots = sum(teams.map((t) => t.left)), money = sum(teams.filter((t) => t.left).map((t) => t.purse));
  const progress = room.sales.length / Math.max(1, room.sales.length + slots);
  const prices = market(pool, money, slots, progress);
  // The late fill: what the cheaper half of the players still to be bought should go for.
  const going = [...prices.values()].filter((v) => v.rank <= slots).map((v) => v.price).sort((a, b) => a - b);
  const lowFill = going.length ? going[Math.floor(going.length / 4)] : 0;
  for (const t of teams) {
    t.maxBid = t.left ? t.purse : 0; // the auction lets you go all in
    t.safeMax = t.left ? Math.max(0, t.purse - (t.left - 1) * lowFill) : 0;
  }
  // Each role: good players left that play it against teams that still need it. Good: the top half
  // of what's left by effective MMR.
  const cut = [...pool].sort((a, b) => b.eff - a.eff)[Math.floor(pool.length / 2)]?.eff ?? 0;
  const scarcity = ROLES.map((r) => {
    const supply = pool.filter((p) => p.eff >= cut && p.plays.includes(r)).length;
    const need = teams.filter((t) => t.open.includes(r)).length;
    return { role: r, supply, need, tight: need ? need / Math.max(1, supply) : 0 };
  });
  return { teams, pool, prices, slots, money, lowFill, scarcity, sold, progress, drift: 1 + PRICE.drift * (0.5 - progress) };
}

// Who could outbid `me` on `p` at `bid`: other captains with a slot, the money, and an open role
// the player plays. Strongest purse first.
export function rivals(read, p, meId, bid = 0) {
  return read.teams.filter((t) => t.id !== meId && t.left && t.maxBid > (bid ?? 0) && p.plays.some((r) => t.open.includes(r)))
    .sort((a, b) => b.safeMax - a.safeMax);
}

// ---------- the advisor ----------
//
// One question per player: what's the most I should pay? Three steps:
// 1. Worth to me: what they're worth on form (market worth), times how well they play the role I'd
//    put them in (their own 1-5 rating there: FIT).
// 2. The next best option: the best deal left for that role (worth to me minus expected price).
//    Pass on this player and that's roughly what I'd get instead.
// 3. The most to pay: the price where this player is no better a deal than that option. The option
//    isn't guaranteed (someone may take it, its price may climb), so it counts at ALT_SURE, and less
//    when the role is short. Then capped by what I can safely spend, my own max, my plan's figure.

// How well a player plays a role they rated 1-5.
export const FIT = [0.55, 0.75, 0.88, 0.96, 1];
export const fitFor = (p, r) => FIT[clamp(Math.round(p.pos?.[r - 1] ?? 3), 1, 5) - 1];
export const ALT_SURE = 0.65;
const usd = (v) => `$${Math.round(v)}`;

// The role `me` would play `p` in: of the open ones they play, the best fit, the shorter role on a tie.
function bestRole(read, p, open) {
  const roles = p.plays.filter((r) => open.includes(r));
  return roles.sort((a, b) => fitFor(p, b) - fitFor(p, a) || (read.scarcity[b - 1]?.tight ?? 0) - (read.scarcity[a - 1]?.tight ?? 0))[0] ?? null;
}
const priceOf = (read, p) => read.prices.get(String(p.account_id)) ?? { price: 0, worth: 0 };
// How much a dollar means to `me`: their money per open slot against the room's. Rich per slot, a
// player is worth more to them; tight, less. Only half of worth moves with it (BUDGET_PULL), so a
// player's form still counts the same for everyone. 1 with no team or an empty room.
export const BUDGET_PULL = 0.5;
export function budgetScale(read, me) {
  if (!me?.left || !read.slots || !read.money) return 1;
  const ratio = clamp((me.purse / me.left) / (read.money / read.slots), 0.5, 2);
  return 1 + BUDGET_PULL * (ratio - 1);
}
// A player's worth to a team needing `role`, in dollars. `me`: scale it to that team's budget.
export const valueTo = (read, p, role, me = null) => Math.round(priceOf(read, p).worth * (role ? fitFor(p, role) : 0.6) * budgetScale(read, me));

// The best deal left for `role` other than `p`: { p, price, value, surplus } or null.
export function nextBest(read, p, role, me, plan = {}) {
  const avoid = new Set((plan.avoid ?? []).map(String)), skip = String(p?.account_id ?? "");
  let best = null;
  for (const x of read.pool) {
    const id = String(x.account_id);
    if (id === skip || avoid.has(id) || !x.plays.includes(role)) continue;
    const { price } = priceOf(read, x);
    if (me && price > me.safeMax) continue;
    const value = valueTo(read, x, role, me), surplus = value - price;
    if (!best || surplus > best.surplus) best = { p: x, price, value, surplus };
  }
  return best;
}

// The advice for `me` (a team from readRoom, or null to just watch) on player `p`. `plan`: the
// captain's plan ({ maxBid: { id: $ }, roleBudget: { role: $ }, targets: [id], avoid: [id],
// targetRoles: { id: [roles] }: the roles a target is wanted for; the advice prices them at the best
// of those still open, else as usual).
// { call: "bid" | "cheap" | "pass", max, fair, worth (to me), steal, role, fit, alt, reasons }.
// verdict / walkAway / why repeat call / max / reasons for older callers.
export function advise(read, p, me, plan = {}) {
  const id = String(p.account_id), m = priceOf(read, p);
  const want = (plan.targetRoles?.[id] ?? []).map(Number).filter((r) => me?.open.includes(r)).sort((a, b) => fitFor(p, b) - fitFor(p, a));
  const role = me ? (want[0] ?? bestRole(read, p, me.open)) : (p.main[0] ?? null);
  const fair = m.price, worth = me ? valueTo(read, p, role, me) : m.worth, scale = budgetScale(read, me);
  const target = (plan.targets ?? []).map(String).includes(id), avoid = (plan.avoid ?? []).map(String).includes(id);
  const own = plan.maxBid?.[id], planned = role != null ? plan.roleBudget?.[role] : null;
  const sc = role ? read.scarcity[role - 1] : null, tight = sc?.tight ?? 0;
  const reasons = [];
  const name = (x) => x.name ?? `Player ${x.account_id}`;
  const done = (call, max, alt = null) => {
    max = Math.max(0, Math.round(max));
    const steal = Math.min(max, Math.floor(0.75 * Math.min(fair, worth || fair)));
    return { call, max, fair, worth, steal, role, fit: role ? fitFor(p, role) : null, alt, reasons, verdict: call, walkAway: max, why: reasons };
  };
  if (avoid) { reasons.push("On your avoid list."); return done("pass", Math.min(fair, worth) * 0.75); }
  if (me && !role) { reasons.push(me.left ? "Plays no role you still need." : "Your team is full."); return done("pass", 0); }

  // 1. Worth to me.
  reasons.push(me
    ? `Worth ${usd(worth)} to you at Pos ${role}${fitFor(p, role) < 1 ? ` (rates it ${p.pos[role - 1]}/5)` : ""}${Math.abs(scale - 1) >= 0.05 ? `, ${scale > 1 ? "up" : "down"} ${Math.round(Math.abs(scale - 1) * 100)}% for your ${usd(me.purse / me.left)} a slot (room: ${usd(read.money / read.slots)})` : ""}. Should sell for about ${usd(fair)}.`
    : `Should sell for about ${usd(fair)}; worth ${usd(worth)} on form.`);
  if (!me) return done(worth >= fair ? "bid" : "cheap", Math.max(fair, worth));

  // 2. The next best option, 3. the most to pay.
  const alt = nextBest(read, p, role, me, plan);
  const sure = ALT_SURE / Math.max(1, tight);
  let max = worth - Math.max(0, alt?.surplus ?? 0) * sure;
  if (alt) {
    reasons.push(alt.surplus > 0
      ? `Next best Pos ${role}: ${name(alt.p)}, about ${usd(alt.price)} for ${usd(alt.value)} of worth${tight > 1.2 ? `, but Pos ${role} is short (${sc.need} teams need one, ${sc.supply} good left)` : ""}.`
      : `No better deal left at Pos ${role}: the next best, ${name(alt.p)}, costs more than they're worth.`);
  } else reasons.push(`Nobody else you can afford plays Pos ${role}.`);
  if (target) max *= 1.1;

  // Caps: the tightest one wins and is explained. Your own max replaces the advice outright.
  if (own != null) max = own;
  const caps = [
    own == null && planned != null && [Math.max(planned * 1.15, Math.min(fair, planned)), `Your plan has ${usd(planned)} for Pos ${role}.`],
    [me.safeMax, `More leaves too little for your other ${me.left - 1} buy${me.left === 2 ? "" : "s"}.`],
  ].filter(Boolean);
  const cap = caps.filter(([v]) => v < max).sort((a, b) => a[0] - b[0])[0];
  if (cap) { max = cap[0]; reasons.push(cap[1]); }
  else if (own != null) reasons.push(`Your own max for them: ${usd(own)}.`);
  else if (target) reasons.push("On your target list.");

  const call = max >= fair ? "bid" : max > 0 && max >= Math.min(fair, worth) * 0.5 ? "cheap" : "pass";
  if (call === "cheap" && !cap && own == null) reasons.push(`Only a bargain: past ${usd(max)}, ${alt?.surplus > 0 ? `${name(alt.p)} is the better deal` : "they're not worth it"}.`);
  if (call === "pass" && !cap && own == null) reasons.push("Not worth what they'll go for.");
  return done(call, max, alt);
}
export const bidRange = advise;

// Every player left, as `me` should see them: the advice and the surplus (most to pay minus expected
// price; above 0 is a good buy). Best first. `hide`: roles to skip.
export function bestBuys(read, me, plan = {}, { hide = [], limit = 10 } = {}) {
  if (!me) return [];
  const avoid = new Set((plan.avoid ?? []).map(String));
  return read.pool.filter((p) => !avoid.has(String(p.account_id)))
    .map((p) => ({ p, a: advise(read, p, me, plan) }))
    .filter((x) => x.a.call !== "pass" && !hide.includes(x.a.role))
    .map((x) => ({ ...x, surplus: x.a.max - x.a.fair }))
    .sort((a, b) => b.surplus - a.surplus || b.p.eff - a.p.eff).slice(0, limit);
}

// Who to go for, by each open role of `me`: the players left who play it, best deal first (worth to
// me over price, then effective MMR), within what you can safely spend. `hide`: roles to skip.
export function recommend(read, me, plan = {}, { per = 5, hide = [] } = {}) {
  if (!me) return [];
  const avoid = new Set((plan.avoid ?? []).map(String)), targets = new Set((plan.targets ?? []).map(String));
  return me.open.filter((r) => !hide.includes(r)).map((role) => {
    const list = read.pool.filter((p) => p.plays.includes(role) && !avoid.has(String(p.account_id))).map((p) => {
      const m = priceOf(read, p), worth = valueTo(read, p, role, me);
      return { p, price: m.price, worth, edge: worth - m.price, target: targets.has(String(p.account_id)), fits: m.price <= me.safeMax };
    }).filter((x) => x.fits)
      .sort((a, b) => b.target - a.target || b.edge - a.edge || b.p.eff - a.p.eff);
    return { role, players: list.slice(0, per), budget: plan.roleBudget?.[role] ?? null };
  });
}

// Who `me` should put up on their turn: a player they want that few others can bid on (a cheap buy),
// or a dear player they don't need, to make the others spend. Best 3: { p, kind, open (opening bid), why }.
export function nominations(read, me, plan = {}) {
  if (!me) return [];
  const out = [];
  for (const p of read.pool) {
    const a = advise(read, p, me, plan), others = rivals(read, p, me.id, 0);
    if (a.call !== "pass") {
      const rivalMax = Math.max(0, ...others.map((t) => t.safeMax));
      out.push({ p, kind: "grab", score: (a.max - a.fair) + Math.max(0, a.fair - rivalMax) + (others.length < 3 ? a.fair * 0.3 : 0),
        open: Math.max(1, Math.min(a.max, Math.round(a.fair * 0.6))),
        why: others.length ? `You want them at up to ${usd(a.max)}; ${others.length} other team${others.length === 1 ? "" : "s"} can bid.` : "You want them and nobody else can bid: open low." });
    } else if (others.length >= 3) {
      const { price } = priceOf(read, p);
      out.push({ p, kind: "drain", score: price * 0.6, open: 1, why: `You don't need them; ${others.length} teams do. Makes them spend about ${usd(price)}.` });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 3);
}

// A team's strength: its best seating, each player's effective MMR times their fit in that seat,
// averaged over 5 seats (an empty seat counts 0). In MMR, so it reads like one.
export function teamRating(roster) {
  const ps = roster.filter((p) => p && p.pos).slice(0, 5), s = seat(ps);
  return Math.round(sum([...s].map(([r, i]) => (ps[i].eff ?? ps[i].mmr ?? 0) * fitFor(ps[i], r))) / 5);
}

// A captain's budget split over the roles they still need. `priority`: role -> "high" | "mid" | "low".
// High roles get the most. Sums to `purse`.
export function splitBudget(purse, roles, priority = {}) {
  const W = { high: 3, mid: 1.5, low: 0.6 };
  const ws = roles.map((r) => W[priority[r] ?? "mid"]), t = sum(ws);
  if (!roles.length || !t) return {};
  const out = Object.fromEntries(roles.map((r, i) => [r, Math.floor((purse * ws[i]) / t)]));
  out[roles[0]] += purse - sum(Object.values(out)); // the rounding to the first
  return out;
}

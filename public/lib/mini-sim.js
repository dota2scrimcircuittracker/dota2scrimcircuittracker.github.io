// A practice auction for the Winter Mini war room (parts/mini-practice.js): you against AI captains,
// run the way the real one runs on playerbase.fun. No page code here; tested in test/mini-sim.test.js.
//
// The real auctions (public/data/<mini>-auction.json), which this copies:
// - Captains put players up in a snake order (1→20, then 20→1, ...), skipping full teams.
// - Four buys each. A captain may go all in. A lot closes when the clock runs out without a bid.
// The AI captains copy how the real captains played those four auctions (320 lots, 1,071 bids):
// - Who they put up: mostly the highest MMR left (NOM_RANK: the highest a quarter of the time, a top-3
//   player 44%), now and then someone they want themselves (a quarter of lots went to their nominator).
// - The opening bid: $1 a third of the time, else a share of the price (OPEN_AT).
// - Raises: drawn from the real raises at that price (RAISE): mostly $1-$5, now and then a jump.
// - What they'll pay: the advisor's figure (lib/mini-draft.js advise) scaled to what real captains paid
//   (TUNE), with a temperament (PERSONAS) and a little noise per player, so they don't all stop at the
//   same price. Their first buy gets its own splurge (SPLURGE): real captains put a median 47% of their
//   budget into their first buy, inside the first 13% of lots, and about one in five bet 60%+ on one
//   player. That wasn't a captain's habit (it didn't repeat from one mini to the next) or a bad move
//   (it didn't change where teams finished). High-MMR captains did it more only because their budgets
//   are smaller. Nobody wasted money by keeping it: rooms ended with 2-3% unspent.
//
// Time is the sim's own clock (ms). The page calls advance() with real time × its speed.
import { readRoom, advise, nominations, teamRating, manualRoom, manualStep, SLOTS } from "./mini-draft.js";

// pay: × on what the advisor says. star: extra for the top 15% of the pool. early: extra per buy still
// to make (spends while the team is empty). noise: ± spread per player. eager: how fast they bid.
export const PERSONAS = {
  balanced: { label: "Balanced", pay: 1.05, noise: 0.1, eager: 1 },
  stars: { label: "Star chaser", pay: 1.0, star: 0.4, noise: 0.12, eager: 1.3 },
  thrifty: { label: "Bargain hunter", pay: 0.88, noise: 0.08, eager: 0.7 },
  early: { label: "Spends early", pay: 1.0, early: 0.12, noise: 0.1, eager: 1.2 },
  wild: { label: "Wildcard", pay: 1.05, noise: 0.3, eager: 1.1 },
};
// The AI's knobs, calibrated by replaying the Spring 2026 room (test/mini-sim.test.js): scale × every
// limit; rich: the [low, high] bound on paying more for a richer purse per buy; boost: × on the persona
// extras (star, early); drift: × on readRoom's early-overspend drift; last: share of the purse a last
// buy will go to.
export const TUNE = { scale: 0.78, rich: [0.9, 1.3], boost: 0, drift: 0, last: 0.75, splurge: 1 };
// The first buy: real captains paid over the odds for it, some far over (their first buy against the
// expected price: a tenth under 0.81, half over 1.11, a quarter over 1.41, a tenth over 1.75), and not
// the same captains each time (a captain's splurge in one mini didn't predict the next). So each AI
// captain draws their own × for their first buy, per draft: [quantile, ×], centred so the typical
// captain lands near 1 (the rest of TUNE already prices the typical buy). TUNE.splurge scales the spread.
export const SPLURGE = [[0, 0.75], [0.1, 0.8], [0.25, 0.9], [0.5, 1], [0.75, 1.27], [0.9, 1.58], [1, 2]];
const MIX = ["balanced", "stars", "thrifty", "early", "wild", "balanced"];
// react: after any bid, how long before an AI captain answers (ms, the low and high end), as in the
// real auctions, where bids came 2-5 s apart.
export const CLOCK = { open: 10000, extend: 6000, gap: 1500, step: 250, react: [1200, 3200] };
// Who an AI captain puts up, by MMR rank among the players left (1 = highest): how often the real
// captains put up each of the top 10, then each rank in a band past that ([up to rank, weight each]).
export const NOM_RANK = { top: [77, 30, 35, 14, 16, 12, 14, 9, 9, 5], bands: [[15, 7.6], [30, 2.3], [45, 1.2], [Infinity, 0.3]] };
export const nomWeight = (rank) => NOM_RANK.top[rank - 1] ?? NOM_RANK.bands.find(([upTo]) => rank <= upTo)[1];
export const TUNE_NOM = { own: 0.1 }; // how often they put up the advisor's pick for their own team instead
// The opening bid as a share of the expected price, when it isn't $1 (32%): [quantile, share].
export const OPEN_AT = { one: 0.32, at: [[0, 0.02], [0.5, 0.19], [0.75, 0.6], [0.9, 0.93], [1, 1.1]] };
// Raises by the bid they raise ($ up to "upTo"): [quantile, $ raise] from the real bids.
export const RAISE = [
  { upTo: 50, at: [[0, 1], [0.25, 1], [0.5, 4], [0.75, 10], [0.9, 41], [0.97, 104], [1, 150]] },
  { upTo: 150, at: [[0, 1], [0.5, 1], [0.75, 5], [0.9, 10], [0.97, 40], [1, 60]] },
  { upTo: 300, at: [[0, 1], [0.25, 1], [0.5, 3], [0.75, 5], [0.9, 10], [0.97, 25], [1, 40]] },
  { upTo: Infinity, at: [[0, 1], [0.5, 1], [0.75, 5], [0.9, 10], [1, 20]] },
];
// A value from a quantile table ([[q, v]] by q) at u in 0-1, straight lines between.
export function quantile(at, u) {
  for (let i = 1; i < at.length; i++) {
    const [q0, v0] = at[i - 1], [q1, v1] = at[i];
    if (u <= q1) return v0 + ((v1 - v0) * (u - q0)) / Math.max(1e-9, q1 - q0);
  }
  return at.at(-1)[1];
}
// An index into weights, drawn at u in 0-1.
const pickWeighted = (ws, u) => { let t = u * ws.reduce((a, b) => a + b, 0); for (let i = 0; i < ws.length; i++) if ((t -= ws[i]) < 0) return i; return ws.length - 1; };

// Seeded random numbers (mulberry32), so a seed replays the same draft.
export function rng(seed) {
  // Scrambled first: nearby seeds otherwise start alike.
  let a = Math.imul((seed >>> 0) ^ 0xdeadbeef, 2654435761) >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < 4; i++) next();
  return next;
}

// A new practice room. `captains`: [{ id, name, mmr, purse, account_id }]; `me`: my captain's id;
// `players`: every sign-up through scout(), by account id. `personas`: { id: key } to fix any.
export function createSim({ captains, me, players, seed = Date.now(), personas = {}, slots = SLOTS }) {
  const rand = rng(seed);
  const ids = captains.map((c) => c.id), start = Math.floor(rand() * ids.length);
  const base = [...ids.slice(start), ...ids.slice(0, start)];
  const order = [];
  for (let i = 0; i < slots + 2; i++) order.push(...(i % 2 ? [...base].reverse() : base));
  const persona = Object.fromEntries(ids.map((id) => [id, id === me ? null : personas[id] ?? MIX[Math.floor(rand() * MIX.length)]]));
  const splurge = Object.fromEntries(ids.map((id) => [id, 1 + (quantile(SPLURGE, rand()) - 1) * TUNE.splurge]));
  return { seed, rand, me, players, order, turn: 0, persona, splurge, room: manualRoom(captains.map((c) => ({ ...c })), slots), lot: null, now: 0, nextNomAt: 0, log: [], done: false };
}

export const read = (sim) => readRoom(sim.room, sim.players);
const teamOf = (r, id) => r.teams.find((t) => t.id === id);

// Whose turn it is to put someone up: the next captain in the order with a buy left. Null when done.
export function nominator(sim, r = read(sim)) {
  if (!r.pool.length) return null;
  for (let i = sim.turn; i < sim.order.length; i++) if (teamOf(r, sim.order[i])?.left) return sim.order[i];
  return r.teams.find((t) => t.left)?.id ?? null;
}

// What an AI captain will pay for `p` at most.
function limitFor(sim, r, team, p) {
  const per = PERSONAS[sim.persona[team.id]] ?? PERSONAS.balanced;
  const a = advise(r, p, team, {});
  if (a.call === "pass" && a.role == null) return 0;
  const top = [...r.pool].sort((x, y) => y.eff - x.eff)[Math.floor(r.pool.length * 0.15)]?.eff ?? Infinity;
  const avgSlot = r.slots ? r.money / r.slots : 0;
  // Money left at the end is wasted: a team richer per buy than the room pays more.
  const rich = avgSlot ? Math.min(TUNE.rich[1], Math.max(TUNE.rich[0], team.purse / team.left / avgSlot)) : 1;
  const noise = 1 + per.noise * (sim.rand() * 2 - 1);
  let v = Math.max(a.max, a.call === "pass" ? 0 : a.fair * 0.9) * per.pay * rich * noise * TUNE.scale * (1 + ((r.drift ?? 1) - 1) * TUNE.drift);
  if (team.left === sim.room.slots) v *= sim.splurge?.[team.id] ?? 1; // the first buy
  if (per.star && p.eff >= top) v *= 1 + per.star * TUNE.boost;
  if (per.early) v *= 1 + per.early * TUNE.boost * (team.left - 1);
  // The last buy: whatever is left is worth spending on someone who fits.
  if (team.left === 1 && a.call !== "pass") v = Math.max(v, team.purse * (TUNE.last + (1 - TUNE.last) * noise));
  const cap = per === PERSONAS.wild || per === PERSONAS.stars || team.left === 1 ? team.maxBid : Math.max(team.safeMax, 1);
  return Math.max(0, Math.min(cap, Math.round(v)));
}

// Put `account_id` up for `captain` with an opening bid.
export function nominate(sim, captain, account_id, opening = 1) {
  const r = read(sim), t = teamOf(r, captain), p = r.pool.find((x) => String(x.account_id) === String(account_id));
  if (sim.lot || !t?.left || !p || captain !== nominator(sim, r)) return false;
  const open = Math.max(1, Math.min(t.purse, Math.round(opening)));
  const limits = Object.fromEntries(r.teams.filter((x) => x.id !== sim.me && x.left).map((x) => [x.id, limitFor(sim, r, x, p)]));
  const mine = teamOf(r, sim.me);
  sim.lot = { account_id: String(account_id), by: captain, bid: open, leader: captain, endsAt: sim.now + CLOCK.open, bids: [{ captain, amount: open, at: sim.now }], limits,
    advice: mine?.left ? advise(r, p, mine, sim.plan ?? {}) : null };
  sim.room = manualStep(sim.room, { type: "open", account_id });
  sim.turn = sim.order.indexOf(captain, sim.turn) + 1;
  return true;
}

// An AI captain's turn, as the real captains took theirs: mostly a high-MMR player by NOM_RANK, now
// and then the advisor's pick for their own team; the opening bid by OPEN_AT.
export function aiPick(sim, r, t) {
  const picks = sim.rand() < TUNE_NOM.own ? nominations(r, t, {}).filter((x) => x.kind === "grab") : [];
  let p = picks[0]?.p;
  if (!p) {
    const ranked = [...r.pool].sort((a, b) => b.mmr - a.mmr);
    p = ranked[pickWeighted(ranked.map((_, i) => nomWeight(i + 1)), sim.rand())];
  }
  const fair = r.prices.get(String(p.account_id))?.price ?? 1;
  const open = sim.rand() < OPEN_AT.one ? 1 : Math.max(1, Math.round(fair * quantile(OPEN_AT.at, sim.rand())));
  return { p, open: Math.min(open, Math.max(1, t.safeMax)) };
}
function aiNominate(sim, captain) {
  const r = read(sim), pick = aiPick(sim, r, teamOf(r, captain));
  return nominate(sim, captain, pick.p.account_id, pick.open);
}

// My bid on the open lot. False if it's not a legal bid.
export function bid(sim, amount, who = sim.me) {
  const lot = sim.lot, r = read(sim), t = teamOf(r, who);
  amount = Math.round(amount);
  if (!lot || !t?.left || amount <= lot.bid || amount > t.purse || lot.leader === who) return false;
  lot.bid = amount; lot.leader = who; lot.bids.push({ captain: who, amount, at: sim.now });
  lot.endsAt = Math.max(lot.endsAt, sim.now + CLOCK.extend);
  lot.nextAi = sim.now + CLOCK.react[0] + sim.rand() * (CLOCK.react[1] - CLOCK.react[0]);
  return true;
}

function sell(sim) {
  const lot = sim.lot;
  sim.room = manualStep(sim.room, { type: "sale", account_id: lot.account_id, captain: lot.leader, price: lot.bid, at: sim.now });
  sim.log.push({ account_id: lot.account_id, captain: lot.leader, price: lot.bid, by: lot.by, bids: lot.bids.length, advice: lot.advice });
  sim.lot = null;
  sim.nextNomAt = sim.now + CLOCK.gap;
}

// One step of CLOCK.step ms: AI captains bid, the clock runs out, the next player goes up.
function tick(sim) {
  sim.now += CLOCK.step;
  const lot = sim.lot;
  if (!lot) {
    const r = read(sim), who = nominator(sim, r);
    if (who == null) { sim.done = true; return; }
    if (who !== sim.me && sim.now >= sim.nextNomAt) aiNominate(sim, who);
    return;
  }
  if (sim.now >= lot.endsAt) { sell(sim); return; }
  if (sim.now < (lot.nextAi ?? 0)) return;
  const left = (lot.endsAt - sim.now) / CLOCK.extend, raises = RAISE.find((x) => lot.bid < x.upTo).at;
  const ready = Object.entries(lot.limits).map(([id, lim]) => [Number(id), lim])
    .filter(([id, lim]) => id !== lot.leader && lim > lot.bid);
  for (let i = ready.length - 1; i > 0; i--) { const j = Math.floor(sim.rand() * (i + 1)); [ready[i], ready[j]] = [ready[j], ready[i]]; }
  for (const [id, lim] of ready) {
    const eager = (PERSONAS[sim.persona[id]] ?? PERSONAS.balanced).eager;
    if (sim.rand() > 0.35 * eager * (1 + 2 * Math.max(0, 1 - left))) continue;
    const raise = Math.round(quantile(raises, sim.rand()));
    if (bid(sim, Math.min(lim, lot.bid + Math.max(1, raise)), id)) break;
  }
}

// Run the sim forward `ms` of its own time. Stops early when it's my turn to put someone up.
export function advance(sim, ms) {
  const end = sim.now + ms;
  while (!sim.done && sim.now < end) {
    if (!sim.lot && nominator(sim) === sim.me) return "me";
    tick(sim);
  }
  return sim.done ? "done" : !sim.lot && nominator(sim) === sim.me ? "me" : "running";
}
// Let the open lot play out without me.
export function finishLot(sim) {
  let n = 0;
  while (sim.lot && n++ < 10000) tick(sim);
}
// Play on until it's my turn to put someone up, or the end. `stop(lot)`: stop when a lot opens that
// passes it (say, a player the advisor likes).
export function skipToMe(sim, stop = () => false) {
  let n = 0;
  while (!sim.done && n++ < 200000) {
    if (!sim.lot && nominator(sim) === sim.me) return "me";
    const had = sim.lot;
    tick(sim);
    if (sim.lot && sim.lot !== had && stop(sim.lot)) return "lot";
  }
  return sim.done ? "done" : "running";
}

// How the teams came out: each team's rating (lib/mini-draft.js teamRating), money spent and left,
// ranked. The bar a captain's grade is set against: the room's average rating.
export function results(sim) {
  const r = read(sim);
  const teams = r.teams.map((t) => ({ ...t, rating: teamRating(t.roster), spent: t.buys.reduce((s, b) => s + b.price, 0), persona: sim.persona[t.id] }))
    .sort((a, b) => b.rating - a.rating);
  teams.forEach((t, i) => (t.rank = i + 1));
  const avg = teams.reduce((s, t) => s + t.rating, 0) / Math.max(1, teams.length);
  const sd = Math.sqrt(teams.reduce((s, t) => s + (t.rating - avg) ** 2, 0) / Math.max(1, teams.length)) || 1;
  for (const t of teams) { const z = (t.rating - avg) / sd; t.grade = z > 1.2 ? "A" : z > 0.4 ? "B" : z > -0.4 ? "C" : z > -1.2 ? "D" : "F"; }
  return { teams, avg: Math.round(avg) };
}

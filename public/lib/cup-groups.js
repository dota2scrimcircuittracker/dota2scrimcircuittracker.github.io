// The Arcana Cup's group format (cup 2 on): double elimination voted in groups of up to five cards.
// A voter gives one card in a group 2 votes and another 1. The top 2 of a winners group move on and
// the rest drop to the losers bracket; in a losers group only the top 1 does and the rest are out. The winners final and the
// losers final send one card each to the grand final, the only planned 1v1. lib/arcana-cup.js calls
// these for a cup with format 'groups'; the rules only, no storage.

const MAX = 5;
// `count` cards as groups of at most five, as even as they go: 16 -> 4,4,4,4. Three is the smallest with more than five cards (6 -> 3,3).
export function groupSizes(count) {
  const n = Math.ceil(count / MAX);
  return Array.from({ length: n }, (_, i) => Math.floor(count / n) + (i < count % n ? 1 : 0));
}
// How many of a group move on: `top` (2 in the winners bracket, 1 in its final and the losers bracket), and only one of a pair.
const through = (size, top) => (size <= 2 ? 1 : top);
const sum = (list) => list.reduce((s, n) => s + n, 0);

// The shape of a bracket of n cards: how many cards play each winners round (w) and each losers
// round (l, from voting round 2), and how many move on from a group (top). Winners groups send two on
// until five or fewer are left; losers groups only ever send their top card on. A losers round with one
// card in it is null: it waits for the next drop. gfStep: the voting round of the grand final.
const shapes = new Map();
export function bracketShape(n) {
  if (shapes.has(n)) return shapes.get(n);
  const w = [], l = [], after = (pool, top) => sum(groupSizes(pool).map((s) => through(s, top)));
  for (let pool = n; ;) {
    const top = pool <= MAX ? 1 : 2, out = after(pool, top);
    w.push({ pool, top, drops: pool - out });
    if (top === 1) break;
    pool = out;
  }
  let step = 1;
  for (let kept = 0; ; step++) {
    const pool = kept + (w[step - 1]?.drops ?? 0);
    if (step >= w.length && pool === 1) break;
    l.push(pool > 1 ? { pool, top: 1 } : null);
    kept = pool > 1 ? after(pool, 1) : pool;
  }
  const shape = { w, l, gfStep: step };
  shapes.set(n, shape);
  return shape;
}

// The bracket with its seats, for n cards: every group as { id, bracket, round, step, top, seats,
// label }. A first-round seat is an index into the seeds; any other is { from: group id, place }.
const plans = new Map();
export function groupPlan(n) {
  if (plans.has(n)) return plans.get(n);
  const shape = bracketShape(n), groups = [], behind = new Map(); // group id -> every group its cards came through
  // Seats the cards in groups so those from the same group are kept apart, then those who have
  // been through the same groups, then those who finished in the same place.
  const fill = (bracket, round, step, cards, top, label) => {
    const made = groupSizes(cards.length).map((size, i) => ({ id: `${bracket}${round}-${i}`, bracket, round, step, top: through(size, top), size, seats: [], label }));
    const history = (c) => behind.get(c.from);
    const cost = (g, c) => g.seats.reduce((s, x) => s + (x.from === c.from ? 1000 : 0) + 10 * [...history(c)].filter((id) => history(x).has(id)).length + (x.place === c.place ? 1 : 0), 0);
    for (const c of cards) {
      const free = made.filter((g) => g.seats.length < g.size);
      free.reduce((a, b) => (cost(b, c) < cost(a, c) ? b : a)).seats.push(c);
    }
    for (const g of made) { behind.set(g.id, new Set([g.id, ...g.seats.flatMap((c) => [...history(c)])])); groups.push(g); }
    return made;
  };
  const places = (made, from, to) => made.flatMap((g) => Array.from({ length: g.size }, (_, place) => ({ from: g.id, place })).slice(from(g), to(g)));
  const on = (made) => places(made, () => 0, (g) => g.top), off = (made) => places(made, (g) => g.top, (g) => g.size);
  // Winners bracket.
  const wMade = [];
  for (const [r, { top }] of shape.w.entries()) {
    const label = r === shape.w.length - 1 ? 'Winners final' : `Winners round ${r + 1}`;
    if (r) { wMade.push(fill('w', r, r, on(wMade[r - 1]), top, label)); continue; }
    let seed = 0;
    const made = groupSizes(n).map((size, i) => ({ id: `w0-${i}`, bracket: 'w', round: 0, step: 0, top: through(size, top), size, seats: Array.from({ length: size }, () => seed++), label }));
    for (const g of made) { behind.set(g.id, new Set([g.id])); groups.push(g); }
    wMade.push(made);
  }
  // Losers bracket: last round's survivors and the cards that just dropped.
  let kept = [], round = 0;
  const rounds = shape.l.filter(Boolean).length;
  for (const [i, l] of shape.l.entries()) {
    const cards = [...kept, ...(wMade[i] ? off(wMade[i]) : [])];
    if (!l) { kept = cards; continue; }
    const made = fill('l', round, i + 1, cards, l.top, round === rounds - 1 ? 'Losers final' : `Losers round ${round + 1}`);
    kept = on(made); round++;
  }
  if (!kept.length) kept = off(wMade.at(-1)); // two cards: the final is a rematch
  groups.push({ id: 'gf', bracket: 'gf', round: 0, step: shape.gfStep, top: 1, size: 2, seats: [...on(wMade.at(-1)), ...kept], label: 'Grand final' });
  plans.set(n, groups);
  return groups;
}

// Where cards go between groups drawn in the same bracket (the grand final sits with the winners
// bracket), for the lines on the page: [{ from, place, to }] by group id.
export const groupEdges = (n) => {
  const plan = groupPlan(n), side = new Map(plan.map((g) => [g.id, g.bracket === 'l' ? 'l' : 'w']));
  return plan.flatMap((g) => g.seats.filter((s) => s.from && side.get(s.from) === side.get(g.id)).map((s) => ({ from: s.from, place: s.place, to: g.id })));
};

// The seeds: entry ids in seat order. Random, with a player's cards in different first-round groups.
export function seedGroups(entries, random = Math.random) {
  if (entries.length < 2) throw new Error('The cup needs at least two cards.');
  const groups = groupSizes(entries.length).map((size) => ({ size, ids: [], owners: new Set() }));
  // Players with two cards first, both together, each into a group with the most room left: the groups
  // fill evenly, so there is always a second one free for the second card.
  const owners = new Map();
  for (const e of entries) { const a = String(e.account); if (!owners.has(a)) owners.set(a, { r: random(), cards: [] }); owners.get(a).cards.push({ id: e.id, account: a }); }
  for (const e of [...owners.values()].sort((a, b) => b.cards.length - a.cards.length || a.r - b.r).flatMap((o) => o.cards)) {
    const free = groups.filter((g) => g.ids.length < g.size), apart = free.filter((g) => !g.owners.has(e.account)), from = apart.length ? apart : free;
    const room = Math.max(...from.map((g) => g.size - g.ids.length)), pool = from.filter((g) => g.size - g.ids.length === room), g = pool[Math.floor(random() * pool.length)];
    g.ids.push(e.id); g.owners.add(e.account);
  }
  return groups.flatMap((g) => g.ids);
}

// Last-minute seats: the empty ones in losers round 1's groups, as "<group id>:<seat>".
export const groupLateSeats = (seeds) => groupPlan(seeds.length).filter((g) => g.bracket === 'l' && g.step === 1).flatMap((g) => Array.from({ length: MAX - g.size }, (_, i) => `${g.id}:${g.size + i}`));

// Every group by voting round, with the cards known so far (cards: entry ids, undefined = to be
// decided; top: how many move on; picks: 2 = a 2-vote and a 1-vote, 1 = one vote in a pair).
export function groupRounds(seeds, results, cup, roundLength) {
  const plan = groupPlan(seeds.length), rounds = [], starts = [cup.votingAt];
  const at = (step) => { while (starts.length <= step) starts.push(starts.at(-1) + roundLength(starts.length - 1, cup)); return starts[step]; };
  for (const g of plan) {
    const cards = g.seats.map((s) => (typeof s === 'number' ? seeds[s] : results[s.from]?.order[s.place]));
    if (g.bracket === 'l' && g.step === 1) for (const [seat, id] of Object.entries(cup.late ?? {})) if (seat.split(':')[0] === g.id) cards.push(id);
    const own = cup.reopen?.[g.id];
    (rounds[g.step] ??= []).push({ id: g.id, bracket: g.bracket, round: g.round, step: g.step, label: g.label, cards, top: g.top, picks: cards.length > 2 ? 2 : 1,
      opensAt: own?.opensAt ?? at(g.step), closesAt: own?.closesAt ?? at(g.step) + roundLength(g.step, cup), result: results[g.id] ?? null });
  }
  return rounds;
}

// A voter's ballot checked against a group: [2-vote card, 1-vote card], or [card] in a pair.
export function cleanBallot(m, picks, gone = () => false) {
  if (!Array.isArray(picks) || picks.length !== m.picks || new Set(picks).size !== picks.length || picks.some((id) => !m.cards.includes(id) || gone(id)))
    throw new Error(m.picks === 2 ? 'Give one card 2 votes and another card 1 vote.' : 'Pick one of the two cards.');
  return picks.map(String);
}
// Each card's votes from the ballots, and how many voters put it first.
export function ballotCounts(m, ballots = {}) {
  const votes = Object.fromEntries(m.cards.map((id) => [id, 0])), firsts = { ...votes };
  for (const picks of Object.values(ballots ?? {})) if (Array.isArray(picks)) picks.forEach((id, i) => { if (id in votes) { votes[id] += m.picks === 2 ? 2 - i : 1; if (i === 0) firsts[id]++; } });
  return { votes, firsts };
}
const hash = (text) => { let h = 0; for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return Math.imul(h ^ (h >>> 15), 0x9e3779b1) >>> 0; };
// The places in a group where a tie matters: the last card through and the first one out, and 2nd and
// 3rd in the losers final, since 2nd there is 3rd in the cup (a prize and an Arcana card).
const cuts = (m) => /^Losers final$/.test(m.label ?? '') && m.cards.length > 2 ? [m.top, 2] : [m.top];
// The cards tied on votes across one of those places, or [] when there is no tie to break.
function tiedCards(m, order, votes, info) {
  for (const at of new Set(cuts(m))) {
    const a = order[at - 1], b = order[at];
    if (a && b && !info[a]?.removed && !info[b]?.removed && votes[a] === votes[b]) return order.filter((id) => !info[id]?.removed && votes[id] === votes[a]);
  }
  return [];
}
function rankGroup(m, ballots, info) {
  const { votes, firsts } = ballotCounts(m, ballots), ratings = (id) => info[id]?.ratings ?? 0;
  const order = [...m.cards].sort((x, y) => !!info[x]?.removed - !!info[y]?.removed || votes[y] - votes[x] || firsts[y] - firsts[x]
    || ratings(y) - ratings(x) || hash(`${m.id}|${x}`) - hash(`${m.id}|${y}`));
  return { order, votes, firsts, ratings, tied: tiedCards(m, order, votes, info) };
}
// A tie Fav's vote can't break: it is still level (or level somewhere else) with Fav's ballot taken
// out, or Fav has none here. The round then runs longer, once (lib/arcana-cup.js tieStep).
export function tieStands(m, ballots, info = {}, fav = null) {
  if (!rankGroup(m, ballots, info).tied.length) return false;
  if (fav == null || !ballots?.[fav]) return true;
  const { [fav]: _, ...rest } = ballots;
  return rankGroup(m, rest, info).tied.length > 0;
}
// A closed group's result: its cards in finishing order, most votes first. A tie that decides who
// moves on takes Fav's ballot out and counts again. If that doesn't break it (the round has had its extra
// day by now), it goes to more 2-votes, then more rarity ratings, then a coin flip fixed by the group.
// tie: { cards, by: 'fav' | 'twos' | 'ratings' | 'coin' }, what broke it. A removed card finishes last.
export function decideGroup(m, ballots, info = {}, fav = null) {
  let r = rankGroup(m, ballots, info), tie = null;
  if (r.tied.length) {
    const cards = r.tied;
    if (fav != null && ballots?.[fav] && !tieStands(m, ballots, info, fav)) {
      const { [fav]: _, ...rest } = ballots;
      r = rankGroup(m, rest, info); tie = { cards, by: 'fav' };
    } else {
      const at = [...new Set(cuts(m))].find((i) => cards.includes(r.order[i - 1]) && cards.includes(r.order[i])), [a, b] = [r.order[at - 1], r.order[at]];
      tie = { cards, by: r.firsts[a] !== r.firsts[b] ? 'twos' : r.ratings(a) !== r.ratings(b) ? 'ratings' : 'coin' };
    }
  }
  return { order: r.order, votes: r.votes, winner: r.order[0], loser: r.order.at(-1), ...(tie ? { tie } : {}) };
}
// Final placings: the grand final, then everyone the losers bracket put out, latest round first, then
// by their place in that group, their votes there and their rarity ratings.
export function groupPlacings(rounds, info = {}) {
  const all = rounds.flat(), gf = all.find((m) => m.id === 'gf');
  if (!gf?.result) return null;
  const out = all.filter((m) => m.bracket === 'l' && m.result).flatMap((m) => m.result.order.slice(m.top).map((id, i) => ({ id, round: m.round, place: i + m.top, votes: m.result.votes[id] ?? 0 })));
  out.sort((x, y) => y.round - x.round || x.place - y.place || y.votes - x.votes || (info[y.id]?.ratings ?? 0) - (info[x.id]?.ratings ?? 0));
  return [...gf.result.order, ...out.map((o) => o.id).filter((id) => !gf.result.order.includes(id))];
}

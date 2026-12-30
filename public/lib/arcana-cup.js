import { seedGroups, groupLateSeats, groupRounds, cleanBallot, ballotCounts, decideGroup, tieStands, groupPlacings } from './cup-groups.js';

// The Arcana Cup (Gallery › Arcana Cup): a week to enter up to two card designs, then a
// double-elimination bracket of them voted in rounds of 48 hours, then 24. You can't vote in a matchup with your
// card in it. The top 3 of each bracket (6 in all) become Arcana player cards for the next mini's
// packs; 1st, 2nd and 3rd of each get a legendary, epic and rare pack. While voting, people still rate each card common to legendary
// (lib/card-ratings.js), which feeds player-pack rarities. The collection Worker
// (workers/steam-auth/src/cosmetics.js) stores entries, the seeded bracket, votes and each settled
// result; this file is the rules, no storage.

// Every cup so far, oldest first; the last is the current one (CUP). Past cups stay listed: their
// results page, the Arcana player cards (ARCANA_CUP_ID) and the season review read them. Times are
// UTC. Entries close and round 1 opens at votingAt; entries are open from the moment a cup ships.
//   season: the season whose review shows its results (lib/divisions.js SEASON.name)
//   packs: what its Arcana player cards are for
//   delayedDays: how far its start was pushed back once entries were open; every player is told
//     (lib/cup-notice.js delayText). Raise it along with votingAt.
//   format: 'groups' = up to five cards at a time, a 2-vote and a 1-vote each, ending in a 1v1 final
//     (lib/cup-groups.js). None = cup 1's two cards at a time, kept for its results.
// Cup 1: midnight ET Sat Oct 31 2026 (EDT, so 04:00 UTC Nov 1), extended a day from Fri Oct 30.
// Cup 2: midnight ET as Wed Jan 6 2027 starts (EST, so 05:00 UTC), pushed back 5 days from Jan 1. Rounds turn over at midnight ET.
// Three entries a player, two at most in one category: 2+1 either way. Round 1 runs 48 hours
// (firstRoundMs), every later round 24; last-minute entries are taken until round 1 closes.
const LIMITS = { firstRoundMs: 48 * 36e5, roundMs: 24 * 36e5, maxEntries: 3, maxPerCategory: 2 };
export const CUPS = Object.freeze([
  Object.freeze({ id: 1, name: 'Arcana Cup', season: 'S48', packs: 'the Winter Mini 2026', votingAt: Date.UTC(2026, 10, 1, 4), ...LIMITS }),
  Object.freeze({ id: 2, name: 'Arcana Cup 2', season: 'S49', packs: 'Season 49', format: 'groups', votingAt: Date.UTC(2027, 0, 6, 5), delayedDays: 5, ...LIMITS }),
]);
export const CUP = CUPS.at(-1);
// The cup whose podium is the Arcana player cards in packs now: cup 1's, for the Winter Mini. Move it
// to 2 when Season 49's player packs open, not before: until that cup is settled it has no podium.
export const ARCANA_CUP_ID = 1;
export const PRIZES = ['legendary', 'epic', 'rare'];
// Top 3 of each bracket become Arcana (6 in all) and win that bracket's packs.
export const ARCANA_PLACES = 3;
// Two lanes, each its own double-elimination bracket, so a joke card never beats a carefully made
// one. Funny judges the joke; Artistic judges the craft, and Fav removes troll entries from it.
export const CATEGORIES = Object.freeze({
  artistic: { name: 'Artistic', blurb: 'Craft, composition and taste. Voted on how good the card looks and feels. Troll entries are removed.' },
  funny: { name: 'Funny', blurb: 'The best joke. Memes, puns and bits belong here, not in Artistic.' },
});
export const categoryOf = (value) => (value in CATEGORIES ? value : null);
// Fav removes entries by judgement; a player with this many removals can't enter any more.
export const MAX_STRIKES = 3;

// A frozen copy of the design at the moment it was entered: later edits in Customize don't touch it.
export const entryId = (account, n) => `${account}-${n}`;

// Shuffled in place (Fisher-Yates) with the given random source.
function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const isGroups = (cup) => cup?.format === 'groups';
// A match's cards, either format: ids, null for a bye, undefined while still to be decided.
export const cardsOf = (m) => m.cards ?? [m.a, m.b];
// Every card is known and there is something to vote on.
export const matchReady = (m) => m.cards ? m.cards.length > 1 && m.cards.every(Boolean) : !!(m.a && m.b);
// Did this card move on (or win the final)? Only once the match has a result.
export const movedOn = (m, id) => m.cards ? m.result.order.indexOf(id) < m.top : m.result.winner === id;

// The first round as a flat list of slots (entry id or null for a bye), two per match. The size is
// the next power of two. A player's two cards go on opposite halves, so they can only meet in the
// final; byes are spread one per match, so no match is two byes.
export function seedBracket(entries, random = Math.random, cup = null) {
  if (isGroups(cup)) return seedGroups(entries, random);
  if (entries.length < 2) throw new Error('The cup needs at least two cards.');
  let size = 2;
  while (size < entries.length) size *= 2;
  const byOwner = new Map();
  for (const e of entries) byOwner.set(String(e.account), [...(byOwner.get(String(e.account)) ?? []), e.id]);
  const halves = [[], []], singles = [];
  for (const ids of shuffle([...byOwner.values()], random)) {
    if (ids.length > 1) { const [a, b] = shuffle([...ids], random); halves[0].push(a); halves[1].push(b); }
    else singles.push(ids[0]);
  }
  for (const id of singles) halves[halves[0].length <= halves[1].length ? 0 : 1].push(id);
  if (size === 2) return [halves[0][0] ?? halves[1][1], halves[1][0] ?? halves[0][1]];
  const perHalf = size / 4; // matches in each half
  return halves.flatMap((half) => {
    const ids = shuffle([...half], random), byes = perHalf * 2 - ids.length, matches = [];
    for (let m = 0; m < perHalf; m++) matches.push(m < byes ? [ids.shift(), null] : [ids.shift(), ids.shift()]);
    return shuffle(matches, random).flat();
  });
}

// How long voting round `step` runs: round 1 is firstRoundMs, the rest roundMs, plus Fav's extension.
export const roundLength = (step, cup = CUP) => (step === 0 ? cup.firstRoundMs ?? cup.roundMs : cup.roundMs) + (cup.extend?.[step] ?? 0);

// Last-minute entries: taken while round 1 is voted, each into a seat in losers round 1 that a
// winners round-1 bye left empty (that bye has no loser to drop). Seats are named by the bye's
// match id; cup.late maps a taken seat to its entry. No empty seats, no last-minute entries.
export const lateSeats = (seeds, cup = null) => isGroups(cup) ? groupLateSeats(seeds) : Array.from({ length: seeds.length / 2 }, (_, i) => `w0-${i}`).filter((_, i) => !seeds[i * 2] !== !seeds[i * 2 + 1]);
// A random empty seat for a last-minute entry, not one facing your own last-minute card if another is
// free (ownIds: your entries). late: cup.late so far. null when every seat is taken.
export function pickLateSeat(seeds, late, ownIds, random, cup = null) {
  const free = lateSeats(seeds, cup).filter((s) => !late[s]);
  const facing = isGroups(cup) ? (s) => Object.keys(late).filter((x) => x.split(':')[0] === s.split(':')[0]) : (s) => [`w0-${Number(s.split('-')[1]) ^ 1}`];
  const apart = free.filter((s) => !facing(s).some((x) => ownIds.has(late[x]))), seats = apart.length ? apart : free;
  return seats[Math.floor(random() * seats.length)] ?? null;
}
export const lateOpen = (now, cup = CUP) => now >= cup.votingAt && now < cup.votingAt + roundLength(0, cup);

// Double elimination. Every match, built from the seeds and the results settled so far, grouped by
// the voting round it's voted in (round s runs from votingAt + s rounds). A match whose sides
// aren't known yet has a or b undefined; a bye is null.
// - Winners bracket (w<r>-<i>): k = log2(size) rounds, round r voted in round r.
// - Losers bracket (l<r>-<i>): 2k - 2 rounds, round r voted in round r + 1. Even rounds pair the
//   losers bracket's own winners (round 0: the winners bracket's round-1 losers); odd rounds meet
//   the cards just dropped from the winners bracket, in reverse order so rematches come late.
//   Round 0's empty seats from byes take last-minute entries (cup.late).
// - Grand final (gf): the winners bracket's winner against the losers bracket's, one match, no reset.
export function buildBracket(seeds, results = {}, cup = CUP) {
  if (isGroups(cup)) return groupRounds(seeds, results, cup, roundLength);
  const k = Math.log2(seeds.length), rounds = [];
  const win = (id) => results[id] ? results[id].winner : undefined, lose = (id) => results[id] ? results[id].loser : undefined;
  // cup.extend ({ step: ms }) is Fav's extensions: a round that ran long pushes every later round back.
  const offset = (step) => { let t = 0; for (let s = 0; s < step; s++) t += roundLength(s, cup); return t; };
  // cup.reopen ({ matchId: { opensAt, closesAt } }) is a settled match Fav reopened on its own times.
  const add = (bracket, round, step, index, a, b) => {
    const id = bracket === 'gf' ? 'gf' : `${bracket}${round}-${index}`, opensAt = cup.votingAt + offset(step), own = cup.reopen?.[id];
    (rounds[step] ??= []).push({ id, bracket, round, step, a, b, opensAt: own?.opensAt ?? opensAt, closesAt: own?.closesAt ?? opensAt + roundLength(step, cup), result: results[id] ?? null });
  };
  for (let r = 0; r < k; r++) for (let i = 0; i < seeds.length / 2 ** (r + 1); i++)
    add('w', r, r, i, ...(r === 0 ? [seeds[i * 2], seeds[i * 2 + 1]] : [win(`w${r - 1}-${i * 2}`), win(`w${r - 1}-${i * 2 + 1}`)]));
  for (let r = 0; r < 2 * k - 2; r++) {
    const j = Math.floor(r / 2), count = seeds.length / 2 ** (j + 2);
    for (let i = 0; i < count; i++) {
      if (r === 0) add('l', r, 1, i, cup.late?.[`w0-${i * 2}`] ?? lose(`w0-${i * 2}`), cup.late?.[`w0-${i * 2 + 1}`] ?? lose(`w0-${i * 2 + 1}`));
      else if (r % 2 === 0) add('l', r, r + 1, i, win(`l${r - 1}-${i * 2}`), win(`l${r - 1}-${i * 2 + 1}`));
      else add('l', r, r + 1, i, win(`l${r - 1}-${i}`), lose(`w${j + 1}-${count - 1 - i}`));
    }
  }
  add('gf', 0, k === 1 ? 1 : 2 * k - 1, 0, win(`w${k - 1}-0`), k === 1 ? lose('w0-0') : win(`l${2 * k - 3}-0`));
  return rounds;
}
// What a match is called: "Winners semi-finals", "Losers round 3", "Grand final".
export function matchLabel(m, size) {
  if (m.label) return m.label;
  const k = Math.log2(size);
  if (m.bracket === 'gf') return 'Grand final';
  if (m.bracket === 'w') return `Winners ${m.round === k - 1 ? 'final' : m.round === k - 2 ? 'semi-finals' : m.round === k - 3 ? 'quarter-finals' : `round ${m.round + 1}`}`;
  return m.round === 2 * k - 3 ? 'Losers final' : `Losers round ${m.round + 1}`;
}

const sidesKnown = (m) => cardsOf(m).every((id) => id !== undefined);
// Matches that have closed, have both sides and no result yet. Settle them in this order, then
// rebuild: their winners fill the next round.
export const dueMatches = (rounds, now) => rounds.flat().filter((m) => !m.result && sidesKnown(m) && now >= m.closesAt);
// The match a voter can vote in right now: open, both sides cards, and neither card theirs.
export const isVotable = (m, now) => !m.result && matchReady(m) && now >= m.opensAt && now < m.closesAt;

// Matches with every card known where removals leave nothing to vote on: settled at once as a
// forfeit, without waiting for the round to close. A group plays on while more cards are left than move on.
export const forfeits = (rounds, info = {}) => rounds.flat().filter((m) => {
  if (m.result || !matchReady(m)) return false;
  const gone = cardsOf(m).filter((id) => info[id]?.removed).length;
  return gone > 0 && cardsOf(m).length - gone <= (m.cards ? m.top : 1);
});

// A voter's pick, checked: the card's id for two cards, a ballot for a group ([2-vote card, 1-vote
// card], lib/cup-groups.js). Throws what to tell the voter.
export function cleanPick(m, pick, info = {}) {
  if (m.cards) return cleanBallot(m, pick, (id) => !!info[id]?.removed);
  if (pick !== m.a && pick !== m.b) throw new Error('Pick one of the two cards.');
  return pick;
}
// How many votes this pick gives a card: 2 or 1 in a group, 1 for the card picked of two, else 0.
export const votesFor = (m, pick, id) => m.cards ? (Array.isArray(pick) && pick.includes(id) ? (m.picks === 2 ? 2 - pick.indexOf(id) : 1) : 0) : pick === id ? 1 : 0;
// Every card's votes so far, by entry id.
export function countVotes(m, votes = {}) {
  if (m.cards) return ballotCounts(m, votes).votes;
  const counts = { [m.a]: 0, [m.b]: 0 };
  for (const pick of Object.values(votes)) if (pick in counts) counts[pick]++;
  return counts;
}

// A tie nobody can call is settled by a coin that depends only on the match, so the Worker and the
// browser agree and entering early gives no edge.
export function coinFlip(m) {
  let h = 0;
  for (const ch of `${m.id}|${[m.a, m.b].sort().join('|')}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [lo, hi] = [m.a, m.b].sort();
  return h % 2 === 0 ? lo : hi;
}

// A closed match's result. A removed card forfeits. More votes wins; a tie goes to the card with
// more rarity ratings, then to the match's coin flip. A bye goes to the card that's there.
export function decideMatch(m, votes = {}, info = {}, fav = null) {
  if (m.cards) return decideGroup(m, votes, info, fav);
  const count = { a: 0, b: 0 };
  for (const pick of Object.values(votes ?? {})) if (pick === m.a) count.a++; else if (pick === m.b) count.b++;
  const result = (winner, loser) => ({ winner, loser, votes: { [m.a ?? 'bye-a']: count.a, [m.b ?? 'bye-b']: count.b } });
  if (!m.a && !m.b) return result(null, null);
  if (!m.b) return result(m.a, null);
  if (!m.a) return result(m.b, null);
  const gone = (id) => !!info[id]?.removed;
  if (gone(m.a) !== gone(m.b)) return gone(m.a) ? result(m.b, m.a) : result(m.a, m.b);
  const ra = info[m.a]?.ratings ?? 0, rb = info[m.b]?.ratings ?? 0;
  const aWins = count.a !== count.b ? count.a > count.b : ra !== rb ? ra > rb : coinFlip(m) === m.a;
  return aWins ? result(m.a, m.b) : result(m.b, m.a);
}

// Ties in a group cup: Fav's ballot comes out of a tied matchup and it's counted again. When that
// doesn't break it, or Fav didn't vote there, the whole round stays open TIE_EXTRA longer, in both lanes
// and once per round (cup.tied: { step: ['<lane>:<match id>'] }, the rounds that have had it).
export const TIE_EXTRA = 24 * 36e5;
// The earliest closed round that still needs its extra day, as { step, matches, closesAt (its new
// close) }, or null. lanes:
// { <category>: { seeds, results, late, reopen, info, votes: { <match id>: ballots } } }. Plays each lane
// forward in memory only. Give the round its time, then ask again before settling anything.
export function tieStep(cup, lanes, now, fav = null) {
  if (!isGroups(cup)) return null;
  const found = {}, closes = {};
  for (const [category, lane] of Object.entries(lanes)) {
    if (!lane?.seeds) continue;
    const results = { ...lane.results }, build = () => buildBracket(lane.seeds, results, { ...cup, late: lane.late ?? {}, reopen: lane.reopen ?? {} });
    for (let due, rounds = build(); (due = [...new Set([...dueMatches(rounds, now), ...forfeits(rounds, lane.info)])]).length; rounds = build()) {
      const held = due.filter((m) => now >= m.closesAt && !cup.tied?.[m.step] && tieStands(m, lane.votes?.[m.id], lane.info, fav));
      if (held.length) { const step = Math.min(...held.map((m) => m.step)); closes[step] = held.find((m) => m.step === step).closesAt + TIE_EXTRA; (found[step] ??= []).push(...held.filter((m) => m.step === step).map((m) => `${category}:${m.id}`)); break; }
      for (const m of due) results[m.id] = decideMatch(m, lane.votes?.[m.id], lane.info, fav);
    }
  }
  const step = Object.keys(found).map(Number).sort((a, b) => a - b)[0];
  return step == null ? null : { step, matches: found[step], closesAt: closes[step] };
}
// What a closed round of a group cup did: the entry ids that moved on, dropped to the losers bracket
// and went out. null when that round has a matchup still open, or is the grand final.
export function roundRecap(rounds, step) {
  const ms = (rounds[step] ?? []).filter((m) => m.cards && m.bracket !== 'gf');
  if (!ms.length || ms.some((m) => !m.result)) return null;
  const rest = (b) => ms.filter((m) => m.bracket === b).flatMap((m) => m.result.order.slice(m.top));
  return { step, matches: ms, through: ms.flatMap((m) => m.result.order.slice(0, m.top)), dropped: rest('w'), out: rest('l') };
}
// What broke a tie, for the page. null when the votes decided it.
export const tieText = (result) => ({
  fav: "Tied, so Fav's vote was taken out", twos: 'Tied, decided by more 2-votes', ratings: 'Tied, decided by more rarity ratings', coin: 'Tied, decided by a coin flip',
})[result?.tie?.by] ?? null;

// Final placings once the grand final is settled: its winner and loser, then everyone else by the
// losers-bracket round they went out in (later is higher, so the losers final's loser is 3rd), the
// votes they took in that match, then their rarity ratings.
export function placings(rounds, info = {}) {
  if (rounds[0]?.[0]?.cards) return groupPlacings(rounds, info);
  const all = rounds.flat(), gf = all.find((m) => m.id === 'gf');
  if (!gf?.result) return null;
  const top = [gf.result.winner, gf.result.loser].filter(Boolean);
  const out = all.filter((m) => m.bracket === 'l' && m.result?.loser && !top.includes(m.result.loser)).map((m) => ({ id: m.result.loser, round: m.round, votes: m.result.votes[m.result.loser] ?? 0 }));
  out.sort((x, y) => y.round - x.round || y.votes - x.votes || (info[y.id]?.ratings ?? 0) - (info[x.id]?.ratings ?? 0) || (info[x.id]?.at ?? 0) - (info[y.id]?.at ?? 0));
  return [...top, ...out.map((o) => o.id)];
}

// The podium: the top places of a settled bracket, from placings' order, skipping entries Fav
// removed (they never win a prize). The Worker sends 1st to 3rd their packs from this, the Cup page
// shows it, and its entries are the Arcana player cards. order null (not settled) -> [].
export const podium = (order, entries, n = ARCANA_PLACES) => {
  const byId = new Map((entries ?? []).map((e) => [e.id, e]));
  return (order ?? []).map((id) => byId.get(id)).filter((e) => e && !e.removed).slice(0, n);
};

// The Arcana player cards (docs/superpowers/specs/2026-11-13-player-packs-design.md section 1
// "Arcana"): each settled bracket's podium, 6 in all once both are settled. categories:
// { <category>: { order, entries } } (the Worker's cupSettle, or the public /cup answer).
// -> [{ entry (entry id), account, key (designKey), design (frozen at entry), category, place (0-2) }]
export function arcanaCards(categories) {
  const out = [];
  for (const category of Object.keys(CATEGORIES)) {
    const c = categories?.[category];
    podium(c?.order, c?.entries).forEach((e, place) => out.push({ entry: e.id, account: String(e.account), key: e.key, design: e.design ?? null, category, place }));
  }
  return out;
}
export const placeLabel = (place) => ['1st', '2nd', '3rd'][place] ?? `${place + 1}th`;

// Each matchup has a discussion thread. A live one stays shut until you have voted in it, so the
// vote count and the comments can't sway your pick. The owner of a card in it (who can't vote) and
// Fav see it from the start. Once the match is settled anyone can read it; comments close with it.
export function threadAccess(m, now, { pick = null, owner = false, admin = false } = {}) {
  const voted = pick != null || owner || admin;
  return { read: !!m.result || voted, write: voted && isVotable(m, now) };
}

export function phaseAt(now, rounds, cup = CUP) {
  if (now < cup.votingAt) return 'entries';
  if (!rounds) return 'cancelled'; // fewer than two cards when entries closed
  return placings(rounds) ? 'done' : 'voting';
}

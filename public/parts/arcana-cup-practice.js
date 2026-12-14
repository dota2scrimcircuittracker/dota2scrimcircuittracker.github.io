// The Arcana Cup's test cup (localhost only, ?cupPractice=1#/gallery/cup): both lanes filled with random
// cards from made-up players, or the Gallery's current ones, played in this browser from the entry phase
// to the results. The bar at the bottom closes a round, steps back one, skips to the end, forces a tie,
// changes the cards, how many are in and who you play as. Other voters are made up. The cup is kept in this browser, so a reload carries on; nothing
// reaches the Worker. parts/arcana-cup.js loads this file only for the test cup.
import { castVote, tally, isPlainDesign } from '../lib/card-ratings.js';
import { CATEGORIES, MAX_STRIKES, CUP, seedBracket, buildBracket, dueMatches, forfeits, isVotable, decideMatch, placings, phaseAt, threadAccess, cardsOf, matchReady, cleanPick, countVotes, lateSeats, lateOpen, pickLateSeat, roundLength, entryId, tieStep, TIE_EXTRA } from '../lib/arcana-cup.js';
import { tieStands } from '../lib/cup-groups.js';
import { ADMIN_ACCOUNT } from '../lib/pack-gifts.js';
import { CATALOG, DEFAULT_EQUIPMENT } from '../lib/cosmetics-catalog.js';
import { HERO_META } from '../lib/hero-meta.js';
import { CARD_STYLES } from '../lib/card-art.js';
import { designKey } from '../lib/card-ratings.js';

const CATS = Object.keys(CATEGORIES), KEY = 'ad2l-cup-practice-v3', FAV = String(ADMIN_ACCOUNT);
export const SIZES = [6, 13, 16, 20, 28]; // cards in each lane
// Who you play as: someone with no card in, a player whose cards are in, or Fav.
export const ROLES = { voter: 'A voter', player: 'A player with cards in', fav: 'Fav' };
const VOTER = 'you', MAX_THREAD_TEXT = 280; // as parts/arcana-cup-thread.js
export const SOURCES = { random: 'Random', gallery: 'Gallery' }; // where the cards come from
// Loaded when needed: it pulls in the site's sign-in, which the tests can't load.
const galleryCards = async () => (await import('../lib/cosmetics.js')).galleryCards();

// Random cards: 32 made-up players with three each, every one a random hero, filter, border, finish and
// signature. Their account numbers belong to nobody.
const HANDLES = ['Moonwell', 'Tango Thief', 'Salt Mage', 'Courier Down', 'Smoke Break', 'Bottle Crow', 'Ward Enjoyer', 'Lotus Pool', 'Gank Tank', 'Dust Bunny', 'Mid or Feed', 'Rosh Pit', 'Blink Twice', 'Cheese Wheel', 'Pudge Lite', 'Creep Wave', 'Second Aegis', 'Buyback Bill', 'Jungle Jim', 'Deny Everything', 'Neutral Item', 'Glyph Goblin', 'Hook City', 'Silent Type', 'Rune Runner', 'Tower Dive', 'Lane Swap', 'Two Branches', 'Faerie Fire', 'Stack n Pull', 'Pause Please', 'Last Hit Larry'];
const NAMES = [['Midnight', 'Golden', 'Broken', 'Velvet', 'Frozen', 'Cursed', 'Neon', 'Quiet', 'Burning', 'Royal'], ['Feast', 'Courier', 'Throne', 'Harvest', 'Echo', 'Parade', 'Rampage', 'Garden', 'Verdict', 'Sunday']];
export function randomCards(random = Math.random) {
  const pick = (list) => list[Math.floor(random() * list.length)], items = (type) => CATALOG.filter((i) => i.type === type && i.drops !== false);
  const pools = { border: items('border'), finish: items('finish'), autograph: items('autograph') };
  return HANDLES.flatMap((nickname, i) => Array.from({ length: 3 }, (_, slot) => {
    const design = { ...DEFAULT_EQUIPMENT, rotation: -5, ...Object.fromEntries(Object.entries(pools).map(([type, list]) => [type, pick(list).id])), baseCard: { hero: pick(HERO_META)[0], art: null, style: pick(CARD_STYLES)[0] } };
    return { account: 4100000001 + i, slot, nickname, name: `${pick(NAMES[0])} ${pick(NAMES[1])}`, design, key: designKey(design) };
  }));
}
const cardsFrom = (source) => source === 'gallery' ? galleryCards() : randomCards();
let practice = null;

const store = () => { try { localStorage.setItem(KEY, JSON.stringify(practice)); } catch { /* full or blocked: this visit only */ } };
const snapshot = () => { const { past, role, ...now } = practice; return JSON.stringify(now); };

// A new cup from the Gallery's cards: `size` a lane, the real limits per player, entries still open.
export function newPractice(cards, { size = 20, role = 'voter', source = 'random', now = Date.now() } = {}) {
  const entries = [], mine = (a, c) => entries.filter((e) => e.account === a && (!c || e.category === c));
  for (const c of [...cards].filter((x) => x.design).sort(() => Math.random() - 0.5)) {
    const account = String(c.account), counts = CATS.map((k) => entries.filter((e) => e.category === k).length);
    const category = CATS.filter((k, i) => counts[i] < size && mine(account, k).length < CUP.maxPerCategory).sort((a, b) => counts[CATS.indexOf(a)] - counts[CATS.indexOf(b)])[0];
    if (!category || mine(account).length >= CUP.maxEntries || mine(account).some((e) => e.key === c.key)) continue;
    entries.push({ id: entryId(account, mine(account).length + 1), account, category, slot: c.slot, name: c.name, design: c.design, key: c.key, at: now - 36e5, votes: {}, nickname: c.nickname });
  }
  if (CATS.some((c) => entries.filter((e) => e.category === c).length < 2)) throw new Error('The test cup needs at least four custom cards in the Gallery.');
  // The player you can play as: cards in both lanes if anyone has them, and then whoever entered most.
  const owners = [...new Set(entries.map((e) => e.account))], worth = (a) => new Set(mine(a).map((e) => e.category)).size * 10 + mine(a).length;
  const player = owners.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  practice = { size, role, source, player, cards: cards.filter((c) => String(c.account) === player && c.design && !isPlainDesign(c.design)),
    cup: { ...CUP, name: `${CUP.name} (test)`, votingAt: now + 3 * 36e5, extend: {}, tied: {} }, now, entries, strikes: {}, votes: {}, threads: {}, past: [],
    cats: Object.fromEntries(CATS.map((c) => [c, { seeds: null, results: {}, bots: {}, late: {} }])) };
  return practice;
}
async function load() {
  if (practice) return;
  try { practice = JSON.parse(localStorage.getItem(KEY)); } catch { practice = null; }
  if (practice?.cup?.id !== CUP.id) { newPractice(randomCards()); store(); }
}

const me = () => ({ player: practice.player, fav: FAV })[practice.role] ?? VOTER;
const open = () => practice.now < practice.cup.votingAt;
const inLane = (category) => practice.entries.filter((e) => e.category === category);
const picks = () => (practice.votes[me()] ??= {});

const infoOf = (category) => Object.fromEntries(inLane(category).map((e) => [e.id, { at: e.at, removed: !!e.removed, ratings: tally(e.votes).total }]));
// Every ballot in a matchup: the made-up voters' and yours, whoever you voted as.
const ballots = (category, id) => ({ ...practice.cats[category].bots[id], ...Object.fromEntries(Object.entries(practice.votes).map(([who, v]) => [who, v[`${category}:${id}`]]).filter(([, v]) => v)) });
// A made-up voter's picks in a matchup.
const botPicks = (m, info) => { const order = cardsOf(m).filter((id) => !info[id]?.removed).sort(() => Math.random() - 0.5); return m.cards ? order.slice(0, m.picks) : order[0]; };
// A closed round with a tie Fav's vote can't break gets its extra day, as the Worker does; one to three
// late voters then turn up in each tied matchup.
function holdTies() {
  const p = practice, lanes = Object.fromEntries(CATS.map((c) => [c, { ...p.cats[c], info: infoOf(c), votes: Object.fromEntries(Object.keys(p.cats[c].bots).map((id) => [id, ballots(c, id)])) }]));
  for (let hold; (hold = tieStep(p.cup, lanes, p.now, FAV));) {
    p.cup.extend[hold.step] = (p.cup.extend[hold.step] ?? 0) + TIE_EXTRA; p.cup.tied[hold.step] = hold.matches;
    for (const key of hold.matches) {
      const [category, id] = key.split(':'), c = p.cats[category], m = buildBracket(c.seeds, c.results, { ...p.cup, late: c.late }).flat().find((x) => x.id === id);
      if (m && matchReady(m)) for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) c.bots[id][`bot${Object.keys(c.bots[id]).length}`] = botPicks(m, lanes[category].info);
    }
  }
}
// Ties the first matchup you can vote in, in each lane: made-up ballots that leave it level with yours.
function forceTie() {
  const p = practice; let made = 0;
  for (const category of CATS) {
    const info = infoOf(category), m = (rounds(category).rounds ?? []).flat().find((x) => isVotable(x, p.now) && !p.entries.some((e) => e.account === me() && cardsOf(x).includes(e.id)));
    if (!m) continue;
    const c = p.cats[category], was = c.bots[m.id];
    for (let i = 0; i < 4000; i++) {
      c.bots[m.id] = Object.fromEntries(Array.from({ length: 2 + Math.floor(Math.random() * 8) }, (_, b) => [`bot${b}`, botPicks(m, info)]));
      const cast = ballots(category, m.id);
      // With a vote from Fav in it, one that taking it out would break, so both outcomes can be seen.
      if (tieStands(m, cast, info) && (!cast[FAV] || !tieStands(m, cast, info, FAV))) { made++; break; }
      c.bots[m.id] = was;
    }
  }
  if (!made) throw new Error('No matchup could be tied. Open a round you can vote in first.');
}

// A lane's bracket as of the test cup's clock, with every closed round settled.
function rounds(category) {
  const p = practice, c = p.cats[category];
  if (open()) return { rounds: null, info: {} };
  holdTies();
  const info = infoOf(category);
  c.seeds ??= seedBracket(inLane(category), Math.random, p.cup);
  const build = () => {
    const made = buildBracket(c.seeds, c.results, { ...p.cup, late: c.late });
    // Made-up voters for each matchup once its round is open: 3 to 14 of them.
    for (const m of made.flat()) if (matchReady(m) && p.now >= m.opensAt && !c.bots[m.id]) c.bots[m.id] = Object.fromEntries(Array.from({ length: 3 + Math.floor(Math.random() * 12) }, (_, i) => [`bot${i}`, botPicks(m, info)]));
    return made;
  };
  let made = build(), due;
  while ((due = [...new Map([...dueMatches(made, p.now), ...forfeits(made, info)].map((m) => [m.id, m])).values()]).length) {
    for (const m of due) c.results[m.id] = decideMatch(m, ballots(category, m.id), info, FAV);
    made = build();
  }
  return { rounds: made, info };
}
const lateFor = (category) => {
  const c = practice.cats[category], cup = practice.cup;
  if (open() || !c.seeds) return null;
  const seats = lateSeats(c.seeds, cup).filter((s) => !c.late[s]).length;
  return { open: lateOpen(practice.now, cup) && seats > 0, seats, closesAt: cup.votingAt + roundLength(0, cup) };
};
const isDone = () => !open() && CATS.every((c) => placings(rounds(c).rounds));
function advance() {
  const p = practice;
  if (isDone()) return;
  if (open()) { p.now = p.cup.votingAt; CATS.forEach(rounds); return; }
  const closes = CATS.flatMap((c) => rounds(c).rounds.flat()).filter((m) => !m.result && p.now < m.closesAt).map((m) => m.closesAt);
  p.now = closes.length ? Math.min(...closes) : p.now + p.cup.roundMs;
  CATS.forEach(rounds);
}

const BOT_LINES = ['The colours work together.', 'Funnier than it has any right to be.', 'That border is doing a lot.', 'Clean layout, easy pick.', 'I laughed. Vote locked.', 'Close one, both are good.'];
// A matchup's thread, with a few made-up voters in it the first time it is needed.
function thread(category, m) {
  const p = practice, key = `${category}:${m.id}`;
  return p.threads[key] ??= Array.from({ length: Math.floor(Math.random() * 4) }, (_, i) => ({ id: `${key}-bot${i}`, account: `bot${i}`, text: BOT_LINES[Math.floor(Math.random() * BOT_LINES.length)], at: p.now - (i + 1) * 6e4 }));
}

function enter({ cardSlot, category }) {
  const p = practice, c = p.cats[category], card = p.cards[cardSlot], account = me(), every = p.entries.filter((e) => e.account === account), mine = every.filter((e) => !e.removed);
  const late = !open();
  if (late && !lateFor(category)?.open) throw new Error(`The ${CATEGORIES[category].name} losers bracket is full or entries are closed.`);
  if (!card || p.role !== 'player') throw new Error('Play as a player with cards in to enter one.');
  if (mine.length >= CUP.maxEntries) throw new Error(`You can enter ${CUP.maxEntries} cards. Withdraw one to enter another.`);
  if (mine.filter((e) => e.category === category).length >= CUP.maxPerCategory) throw new Error(`You can enter ${CUP.maxPerCategory} cards in ${CATEGORIES[category].name}.`);
  if (mine.some((e) => e.key === card.key)) throw new Error('You have already entered this design.');
  const n = [1, 2, 3, 4, 5, 6].find((i) => !every.some((e) => e.id === entryId(account, i)));
  const entry = { id: entryId(account, n), account, category, slot: card.slot, name: card.name, design: card.design, key: card.key, at: p.now, votes: {}, nickname: card.nickname };
  if (late) { const seat = pickLateSeat(c.seeds, c.late, new Set(mine.map((e) => e.id)), Math.random, p.cup); entry.late = seat; c.late[seat] = entry.id; }
  p.entries.push(entry);
}

function run(action, details) {
  const p = practice, who = me(), fav = p.role === 'fav';
  const match = () => {
    const m = rounds(details.category).rounds?.flat().find((x) => x.id === details.match);
    if (!m || !matchReady(m)) throw new Error('That matchup is not in the bracket yet.');
    return m;
  };
  const owns = (m) => p.entries.some((e) => e.account === who && cardsOf(m).includes(e.id));
  if (action === 'cup-vote') {
    const m = match();
    if (!isVotable(m, p.now)) throw new Error('That matchup is not open for votes.');
    if (owns(m)) throw new Error("You can't vote in a matchup with your card in it.");
    const key = `${details.category}:${m.id}`;
    if (details.pick == null) delete picks()[key]; else picks()[key] = cleanPick(m, details.pick, Object.fromEntries(p.entries.map((e) => [e.id, e])));
    return {};
  }
  if (['cup-thread', 'cup-comment', 'cup-comment-delete'].includes(action)) {
    const m = match(), key = `${details.category}:${m.id}`, list = thread(details.category, m), pick = picks()[key] ?? null, access = threadAccess(m, p.now, { pick, owner: owns(m), admin: fav });
    if (action === 'cup-comment') {
      const text = String(details.text ?? '').replace(/\s+/g, ' ').trim();
      if (!text) throw new Error('Write a comment first.');
      if (text.length > MAX_THREAD_TEXT) throw new Error(`Keep comments to ${MAX_THREAD_TEXT} characters.`);
      if (!access.write) throw new Error(isVotable(m, p.now) ? 'Vote in this matchup to join its thread.' : 'This matchup is closed, so its thread is read-only.');
      list.push({ id: `${key}-${who}${list.length}-${p.now}`, account: who, text, at: p.now });
      return { comments: list };
    }
    if (action === 'cup-comment-delete') { p.threads[key] = list.filter((c) => c.id !== details.comment); return { comments: p.threads[key] }; }
    if (!access.read) return { locked: true, count: list.length, live: isVotable(m, p.now), serverNow: p.now };
    const counts = m.result ? m.result.votes : countVotes(m, ballots(details.category, m.id));
    return { comments: list, nicknames: { [VOTER]: 'You', [FAV]: 'Fav', ...Object.fromEntries(p.entries.map((e) => [e.account, e.nickname])), ...Object.fromEntries(list.filter((c) => c.account.startsWith('bot')).map((c) => [c.account, `Voter ${Number(c.account.slice(3)) + 1}`])) }, counts, mine: pick, canComment: access.write, live: isVotable(m, p.now), serverNow: p.now };
  }
  if (action === 'cup-rate') {
    const e = p.entries.find((x) => x.id === details.entry);
    if (e.account === who) throw new Error("Rate other players' cards, not your own.");
    e.votes = castVote(e.votes, who, details.rating ?? null);
    return { rating: { slot: e.slot, key: e.key, mine: e.votes[who] ?? null, ...tally(e.votes) } };
  }
  if (action === 'cup-enter') { enter(details); return {}; }
  if (action === 'cup-withdraw') {
    if (!open()) throw new Error('Entries are closed, so entries stay in.');
    p.entries = p.entries.filter((e) => e.id !== details.entry || e.account !== who); return {};
  }
  if (action === 'cup-remove') {
    const e = p.entries.find((x) => x.id === details.entry);
    if (!fav) throw new Error('Only Fav can remove entries.');
    if (!e || e.removed) throw new Error('Choose an entry that is still in.');
    if (open()) p.entries = p.entries.filter((x) => x !== e); else e.removed = p.now;
    p.strikes[e.account] = (p.strikes[e.account] ?? 0) + 1;
    return {};
  }
  if (action === 'tie') { const was = snapshot(); forceTie(); p.past.push(was); return {}; }
  if (action === 'next-round') { const was = snapshot(); advance(); p.past.push(was); return {}; }
  if (action === 'skip') { const was = snapshot(); for (let i = 0; i < 40 && !isDone(); i++) advance(); p.past.push(was); return {}; }
  if (action === 'back') { const was = p.past.pop(); if (was) practice = { ...JSON.parse(was), past: p.past, role: p.role }; return {}; }
  if (action === 'role') { if (details.value in ROLES) p.role = details.value; return {}; }
  throw new Error('Not in the test cup.');
}

export const PRACTICE = {
  async view() {
    await load();
    const p = practice, categories = {}, threadCounts = {};
    for (const category of CATS) {
      const entries = inLane(category), { rounds: made, info } = rounds(category);
      threadCounts[category] = Object.fromEntries((made?.flat() ?? []).filter((m) => matchReady(m) && p.now >= m.opensAt).map((m) => [m.id, thread(category, m).length]));
      categories[category] = made ? { phase: phaseAt(p.now, made, p.cup), count: entries.length, rounds: made, order: placings(made, info), late: lateFor(category), entries: entries.map((e) => ({ ...e, removed: e.removed ? 1 : 0, ...tally(e.votes) })) }
        : { phase: 'entries', count: entries.length, rounds: null, order: null, late: null, entries: [] }; // hidden until voting starts, like the real cup
    }
    store();
    return { cup: p.cup, categories, threadCounts, serverNow: p.now, nicknames: Object.fromEntries(p.entries.filter((e) => e.nickname).map((e) => [e.account, e.nickname])) };
  },
  mine: () => ({ entries: practice.entries.filter((e) => e.account === me() && !e.removed), votes: { ...picks() }, strikes: practice.strikes[me()] ?? 0, maxStrikes: MAX_STRIKES }),
  all: () => practice.role === 'fav' ? { entries: practice.entries.filter((e) => !e.removed), strikes: practice.strikes, nicknames: {}, maxStrikes: MAX_STRIKES } : null,
  async act(action, details = {}) {
    const fresh = ['restart', 'size', 'source'].includes(action);
    if (fresh) {
      const source = action === 'source' ? details.value : practice.source;
      newPractice(await cardsFrom(source), { size: action === 'size' ? Number(details.value) : practice.size, role: practice.role, source });
    }
    const out = fresh ? {} : run(action, details);
    store();
    return out;
  },
  me,
  isFav: () => practice.role === 'fav',
  // The cards the player you play as could enter (cardDesignState's shape).
  designs: () => practice.role === 'player' ? { cardDesigns: practice.cards.map((c) => c.design), cardNames: practice.cards.map((c) => c.name ?? null) } : { cardDesigns: [], cardNames: [] },
  // The control bar: where the cup is, then the steps.
  bar() {
    const p = practice, lanes = open() ? [] : CATS.map((c) => rounds(c).rounds), done = isDone();
    const live = lanes.flat(2).filter((m) => !m.result && p.now >= m.opensAt && p.now < m.closesAt), total = Math.max(0, ...lanes.map((r) => r.length));
    const at = open() ? 'Entries open' : done ? 'Finished' : `Round ${Math.min(...live.map((m) => m.step)) + 1} of ${total}${live.some((m) => p.cup.tied[m.step]) ? ' · extra day' : ''}`;
    const pick = (name, label, options, value) => `<label>${label} <select data-practice-set="${name}">${options.map(([v, text]) => `<option value="${v}"${String(v) === String(value) ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`;
    return `<div class="cup-practice" role="group" aria-label="Test cup controls"><b>Test cup · ${at}</b>
      <button type="button" data-practice="back"${p.past.length ? '' : ' disabled'}>← Back a step</button>
      <button type="button" data-practice="next-round"${done ? ' disabled' : ''}>${open() ? 'Close entries →' : total && live.some((m) => m.bracket === 'gf') ? 'Close the final →' : 'Next round →'}</button>
      <button type="button" data-practice="skip"${done ? ' disabled' : ''}>Skip to results</button>
      <button type="button" data-practice="tie"${live.length ? '' : ' disabled'}>Force a tie</button>
      ${pick('role', 'Play as', Object.entries(ROLES), p.role)}
      ${pick('source', 'Cards', Object.entries(SOURCES), p.source)}
      ${pick('size', 'Cards a lane', SIZES.map((n) => [n, n]), p.size)}
      <button type="button" data-practice="restart">New cup</button></div>`;
  },
};

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refillPlayerPacks, spendPlayerPack, rollMainStat, openPlayerPack, PLAYER_PACK_CAP, PLAYER_PACK_INTERVAL_MS as H3 } from '../public/lib/player-packs.js';
import { buildPackPool, cardsOf, markOut } from '../public/lib/pack-pool.js';
import { WINTER } from '../public/lib/winter.js';
import { statsFor, bonusPct } from '../public/lib/card-bonus.js';

const open = WINTER.opensAt + 1000;
const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };

test('player packs: none before Winter packs open; the first visit after starts with 5', () => {
  assert.deepEqual(refillPlayerPacks({}, WINTER.opensAt - 1), {});
  assert.deepEqual(refillPlayerPacks({}, open), { playerPacks: PLAYER_PACK_CAP, nextPlayerPackAt: null });
});

test('player packs: one every 3 hours, never more than 5 waiting', () => {
  let s = spendPlayerPack(refillPlayerPacks({}, open), open);
  assert.equal(s.playerPacks, 4);
  assert.equal(s.nextPlayerPackAt, open + H3);
  s = spendPlayerPack(s, open + 10);
  assert.equal(s.nextPlayerPackAt, open + H3, 'the clock keeps running from the first pack taken');
  assert.equal(refillPlayerPacks(s, open + H3 - 1), s, 'nothing changes before the 3 hours are up');
  const later = refillPlayerPacks(s, open + H3);
  assert.equal(later.playerPacks, 4);
  assert.equal(later.nextPlayerPackAt, open + 2 * H3);
  const days = refillPlayerPacks(s, open + 100 * H3);
  assert.equal(days.playerPacks, 5);
  assert.equal(days.nextPlayerPackAt, null);
  assert.throws(() => spendPlayerPack({ playerPacks: 0 }, open), /No player packs left/);
});

test('main stat: the chosen one, else one of the 3 best, else any on the position list', () => {
  assert.equal(rollMainStat(1, 'gpm', ['kills'], () => 0), 'gpm');
  const best = ['kills', 'xpm', 'dmg', 'farm'];
  const got = new Set([0, 0.34, 0.67, 0.99].map((u) => rollMainStat(1, null, best, () => u)));
  assert.deepEqual([...got].sort(), ['dmg', 'kills', 'xpm']);
  assert.equal(rollMainStat(1, 'not-a-stat', ['kills'], () => 0), 'kills', 'a stat off the list falls back to their best');
  assert.equal(rollMainStat(5, null, [], () => 0), statsFor(5)[0]);
  assert.equal(rollMainStat(5, null, null, () => 0.999), statsFor(5).at(-1));
});

const player = (account, pos, rarities = ['legendary', 'epic', 'rare', 'common'], best = []) =>
  ({ account, pos, best, cards: rarities.map((rarity) => ({ rarity, main: null, ...(rarity === 'arcana' ? { entry: `e${account}` } : {}) })) });
const pool = [1, 2, 3, 4, 5].flatMap((pos) => [player(pos * 10, pos), player(pos * 10 + 1, pos)]);

test('a pack is five copies, one per position, each with a main and two subs', () => {
  const pulls = openPlayerPack(pool, seq(0.1, 0.6, 0.3, 0.8, 0.5));
  assert.deepEqual(pulls.map((c) => c.pos), [1, 2, 3, 4, 5]);
  for (const c of pulls) {
    assert.ok(pool.some((p) => p.account === c.account && p.pos === c.pos));
    assert.ok(statsFor(c.pos).includes(c.main.stat));
    assert.equal(c.main.pct, bonusPct(c.pos, c.main.stat, c.rarity, 'main'));
    assert.equal(c.subs.length, 2);
    assert.notEqual(c.subs[0].stat, c.subs[1].stat);
    assert.ok(c.subs.every((s) => s.stat !== c.main.stat && statsFor(c.pos).includes(s.stat)));
    assert.ok(c.subs.every((s) => s.pct === bonusPct(c.pos, s.stat, c.rarity, 'sub')));
  }
});

test('a pack rolls rarities at the player pack odds; arcana only from players who have one', () => {
  assert.ok(openPlayerPack(pool, () => 0).every((c) => c.rarity === 'common'));
  // u * 100 lands past common (68) + rare (17) + epic (10) = 95: legendary, since nobody has arcana.
  assert.ok(openPlayerPack(pool, seq(0.96, 0)).every((c) => c.rarity === 'legendary'));
  const withArcana = [...pool, player(99, 3, ['arcana', 'legendary', 'epic', 'rare', 'common'])];
  const p3 = openPlayerPack(withArcana, seq(0.999, 0))[2];
  assert.equal(p3.rarity, 'arcana');
  assert.equal(p3.account, 99);
  assert.equal(p3.entry, 'e99');
});

test('packs skip knocked-out players, unless a position has nobody else', () => {
  const p = markOut(pool, new Set([10, 20, 30, 40, 50]));
  assert.deepEqual(p.filter((x) => x.out).map((x) => x.account), [10, 20, 30, 40, 50]);
  for (const u of [0, 0.3, 0.7, 0.999]) assert.deepEqual(openPlayerPack(p, () => u).map((c) => c.account), [11, 21, 31, 41, 51]);
  assert.equal(openPlayerPack(markOut(pool, new Set([30, 31])), () => 0)[2].account, 30);
  assert.ok(!markOut(p, new Set()).some((x) => x.out), 'marks are worked out afresh each time');
});

test('a pack needs players at every position', () => {
  assert.throws(() => openPlayerPack(pool.filter((p) => p.pos !== 4)), /aren't ready/);
  assert.throws(() => openPlayerPack(null), /aren't ready/);
});

test('the pool gives everyone a full set: made cards on top, generated below, no picture twice', () => {
  const made = { hero: 1 };
  const cardsByAccount = new Map([
    [1, cardsOf({ slots: { common: { design: made, main: 'gpm' }, rare: null, epic: null, legendary: null }, arcana: [{ entry: 'x', design: { a: 1 }, main: 'kills' }] })],
    [2, cardsOf({ slots: { common: 'default', rare: null, epic: null, legendary: null } })],
  ]);
  const out = buildPackPool({
    players: [{ account: 1, pos: 1 }, { account: 2, pos: 1 }], cardsByAccount,
    heroesOf: () => [{ hero: 'Axe', games: 3, wins: 1 }], bestOf: (a) => (a === 1 ? ['kills', 'gpm', 'xpm'] : null),
    items: [], artOf: () => [null, 'vert', 'crop', 'render', 'x1', 'x2', 'x3', 'x4'], allHeroes: ['Axe'], heroIdOf: () => 2,
  });
  assert.deepEqual(out[0].cards.map((c) => [c.rarity, c.made]), [['arcana', true], ['legendary', true], ['epic', false], ['rare', false], ['common', false]]);
  assert.equal(out[0].cards[0].entry, 'x');
  assert.equal(out[0].cards[1].main, 'gpm');
  assert.equal(out[0].cards[1].was, 'common');
  assert.deepEqual(out[0].best, ['kills', 'gpm', 'xpm']);
  assert.deepEqual(out[1].best, []);
  assert.deepEqual(out[1].cards.map((c) => c.rarity), ['legendary', 'epic', 'rare', 'common']);
  const pics = out.flatMap((p) => p.cards.filter((c) => !c.made).map((c) => `${c.design.baseCard.hero}|${c.design.baseCard.art}`));
  assert.equal(new Set(pics).size, pics.length);
  // And a pack can draw from it.
  assert.equal(openPlayerPack([1, 2, 3, 4, 5].flatMap((pos) => out.map((p) => ({ ...p, pos }))), () => 0).length, 5);
});

// ---- the collection Worker ----
import { CosmeticsVault, purgeAccount } from '../workers/steam-auth/src/cosmetics.js';
const memory = () => {
  const rows = new Map(), storage = { get: async (k) => structuredClone(rows.get(k)), put: async (k, v) => rows.set(k, structuredClone(v)), delete: async (k) => rows.delete(k),
    list: async ({ prefix = '' } = {}) => new Map([...rows].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, structuredClone(v)])) };
  storage.transaction = (fn) => fn(storage);
  return { rows, storage };
};
const vaultWith = (players, now = open) => {
  const m = memory(), vault = new CosmeticsVault({ storage: m.storage });
  vault.clock = () => now;
  let reads = 0;
  vault.packPoolSource = async () => { reads++; return players ? Response.json({ players }) : new Response('', { status: 404 }); };
  const request = async (account, body) => (await vault.fetch(new Request(`https://vault/action?account=${account}`, { method: 'POST', body: JSON.stringify(body) }))).json();
  return { ...m, vault, request, reads: () => reads };
};
const rid = (n) => `player-pack-request-${String(n).padStart(4, '0')}`;

test('Worker: a session starts the player pack stack; opening one stores five copies and spends a pack', async () => {
  const w = vaultWith(pool);
  const s = await w.request('101', { action: 'session' });
  assert.equal(s.state.playerPacks, 5);
  const r = await w.request('101', { action: 'open-player', requestId: rid(1) });
  assert.equal(r.error, undefined);
  assert.equal(r.state.playerPacks, 4);
  assert.equal(r.state.nextPlayerPackAt, open + H3);
  assert.equal(r.pulls.length, 5);
  assert.ok(r.pulls.every((c) => c.main?.stat && c.subs.length === 2 && c.at === open && c.id.startsWith(rid(1))));
  // A retry with the same request gives the same pulls and spends nothing.
  const again = await w.request('101', { action: 'open-player', requestId: rid(1) });
  assert.deepEqual(again.pulls, r.pulls);
  assert.equal(w.rows.get('user:101').playerPacks, 4);
  const inv = await (await w.vault.fetch(new Request('https://vault/player-inventory?account=101'))).json();
  assert.deepEqual(inv.cards, r.pulls);
  assert.equal(w.rows.get('user:101').playerCards, undefined, 'copies live outside the user row');
  assert.equal(w.reads(), 1, 'the pool is read once and kept');
});

test('Worker: five packs, then none until 3 hours pass', async () => {
  const w = vaultWith(pool);
  await w.request('7', { action: 'session' });
  for (let i = 0; i < 5; i++) assert.equal((await w.request('7', { action: 'open-player', requestId: rid(i) })).error, undefined);
  assert.match((await w.request('7', { action: 'open-player', requestId: rid(9) })).error, /No player packs left/);
  w.vault.clock = () => open + H3;
  assert.equal((await w.request('7', { action: 'open-player', requestId: rid(10) })).error, undefined);
  const inv = await (await w.vault.fetch(new Request('https://vault/player-inventory?account=7'))).json();
  assert.equal(inv.cards.length, 30);
});

test('Worker: no pool file, no pack, and nothing spent', async () => {
  const w = vaultWith(null);
  await w.request('8', { action: 'session' });
  assert.match((await w.request('8', { action: 'open-player', requestId: rid(1) })).error, /aren't ready/);
  assert.equal(w.rows.get('user:8').playerPacks, 5);
});

test('Worker: an account purge removes the player card copies', async () => {
  const w = vaultWith(pool);
  await w.request('55', { action: 'session' });
  await w.request('55', { action: 'open-player', requestId: rid(1) });
  await purgeAccount(w.storage, '55', 1, '1');
  assert.deepEqual([...w.rows.keys()].filter((k) => k.startsWith('pcards:55:')), []);
});

test('Worker: with building switched off, build-player refuses and the pull stays saved', async () => {
  const w = vaultWith(pool);
  w.vault.buildsOpen = false;
  await w.request('76', { action: 'session' });
  const { pulls } = await w.request('76', { action: 'open-player', requestId: rid(1) });
  const c = pulls[0];
  const r = await w.request('76', { action: 'build-player', requestId: rid(2), player: c.account, key: c.rarity, main: c.main.stat, subs: c.subs.map((s) => s.stat) });
  assert.match(r.error, /opens with Winter Fantasy/);
  const inv = await (await w.vault.fetch(new Request('https://vault/player-inventory?account=76'))).json();
  assert.equal(inv.cards.length, 5);
  assert.deepEqual(inv.builds, {});
});

test('Worker: build-player saves a card from your own copies, and refuses stats you have not found', async () => {
  const w = vaultWith(pool);
  w.vault.buildsOpen = true;
  await w.request('77', { action: 'session' });
  const { pulls } = await w.request('77', { action: 'open-player', requestId: rid(1) });
  const c = pulls[0];
  const key = c.rarity === 'arcana' && c.entry ? `arcana:${c.entry}` : c.rarity;
  const r = await w.request('77', { action: 'build-player', requestId: rid(2), player: c.account, key, main: c.main.stat, subs: c.subs.map((s) => s.stat).reverse() });
  assert.equal(r.error, undefined);
  assert.deepEqual(r.build.main, c.main);
  assert.deepEqual(r.build.subs.map((s) => s.stat), c.subs.map((s) => s.stat).reverse());
  const inv = await (await w.vault.fetch(new Request('https://vault/player-inventory?account=77'))).json();
  assert.deepEqual(inv.builds[c.account].main, c.main);
  const missing = statsFor(c.pos).find((s) => s !== c.main.stat && !c.subs.some((x) => x.stat === s));
  const bad = await w.request('77', { action: 'build-player', requestId: rid(3), player: c.account, key, main: c.main.stat, subs: [c.subs[0].stat, missing] });
  assert.match(bad.error, /sub stat/);
  assert.match((await w.request('78', { action: 'session' }), await w.request('78', { action: 'build-player', requestId: rid(4), player: c.account, key, main: c.main.stat, subs: c.subs.map((s) => s.stat) })).error, /main stat/, "someone else's copies don't count");
  await purgeAccount(w.storage, '77', 1, '1');
  assert.equal(w.rows.has('pbuilds:77'), false);
});

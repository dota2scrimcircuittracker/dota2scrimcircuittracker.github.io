import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerProfile, makeBuild, bestFound, mainChoices, defaultBuild, fantasyCards } from '../public/lib/player-collection.js';
import { statsFor, bonusPct } from '../public/lib/card-bonus.js';

const player = { account: '7', pos: 1, best: ['gpm', 'xpm', 'kills'], cards: [{ rarity: 'legendary', main: null }, { rarity: 'common', main: null }, { rarity: 'arcana', main: 'dmg', entry: 'e1' }] };
const copy = (rarity, main, subs, extra = {}) => ({ account: 7, pos: 1, rarity, entry: null, main: { stat: main, pct: 1 }, subs: subs.map((stat) => ({ stat, pct: 1 })), ...extra });
const copies = [
  copy('legendary', 'gpm', ['lane', 'stuns']),
  copy('legendary', 'gpm', ['lane', 'stuns']), // a duplicate adds nothing
  copy('common', 'xpm', ['tower', 'assists']),
  { ...copy('legendary', 'kills', ['soak', 'dmg']), account: 8 }, // another player's
];

test('player collection: main choices follow the pack roll (chosen, else best 3, else every stat)', () => {
  assert.deepEqual(mainChoices(1, 'dmg', ['gpm']), ['dmg']);
  assert.deepEqual(mainChoices(1, null, ['gpm', 'xpm', 'kills', 'lane']), ['gpm', 'xpm', 'kills']);
  assert.deepEqual(mainChoices(1, null, []), statsFor(1));
});

test('player collection: one profile per player, rows common first, duplicates fold together', () => {
  const p = playerProfile(player, copies);
  assert.deepEqual(p.rows.map((r) => r.key), ['common', 'legendary', 'arcana:e1']);
  assert.equal(p.copies, 3);
  const leg = p.rows[1];
  assert.deepEqual(leg.mains.filter((m) => m.found).map((m) => m.stat), ['gpm']);
  assert.deepEqual(leg.subs.filter((s) => s.found).map((s) => s.stat).sort(), ['lane', 'stuns']);
  assert.equal(leg.subs.length, statsFor(1).length, 'every stat on the position can be a sub');
  assert.deepEqual(p.rows[2].mains.map((m) => m.stat), ['dmg'], "the arcana card's chosen main");
  assert.equal(p.found, 1 + 2 + 1 + 2);
  assert.equal(p.total, 2 * 3 + 1 + 3 * statsFor(1).length);
  assert.equal(bestFound(p).key, 'legendary');
  assert.equal(bestFound(playerProfile(player, [])), null);
});

test('player collection: rarity is tied to the main (legendary GPM is not common GPM)', () => {
  const row = playerProfile(player, copies).rows[0];
  assert.equal(row.mains.find((m) => m.stat === 'gpm').found, false);
  assert.equal(row.mains.find((m) => m.stat === 'xpm').found, true);
});

test('player collection: a build takes a found main and two found subs (bare stats: the main row)', () => {
  const b = makeBuild(player, copies, { key: 'legendary', main: 'gpm', subs: ['stuns', 'lane'] });
  assert.deepEqual(b, { account: 7, pos: 1, rarity: 'legendary', entry: null, main: { stat: 'gpm', pct: bonusPct(1, 'gpm', 'legendary', 'main') }, subs: [{ stat: 'stuns', pct: bonusPct(1, 'stuns', 'legendary', 'sub'), key: 'legendary', rarity: 'legendary' }, { stat: 'lane', pct: bonusPct(1, 'lane', 'legendary', 'sub'), key: 'legendary', rarity: 'legendary' }] });
  assert.throws(() => makeBuild(player, copies, { key: 'legendary', main: 'xpm', subs: ['stuns', 'lane'] }), /main stat/);
  assert.throws(() => makeBuild(player, copies, { key: 'legendary', main: 'gpm', subs: ['tower', 'lane'] }), /sub stat/, 'tower was rolled at common, not legendary');
  assert.throws(() => makeBuild(player, copies, { key: 'legendary', main: 'gpm', subs: ['lane', 'lane'] }), /different/);
  assert.throws(() => makeBuild(player, copies, { key: 'legendary', main: 'gpm', subs: ['lane'] }), /different/);
  assert.throws(() => makeBuild(player, copies, { key: 'epic', main: 'gpm', subs: ['lane', 'stuns'] }), /no card/);
  assert.throws(() => makeBuild(player, copies, { key: 'legendary', main: 'kills', subs: ['soak', 'dmg'] }), /main stat/, "another player's copy doesn't count");
});

test('player collection: a sub that matches the main is refused', () => {
  const more = [...copies, copy('legendary', 'xpm', ['gpm', 'kills'])];
  assert.throws(() => makeBuild(player, more, { key: 'legendary', main: 'gpm', subs: ['gpm', 'lane'] }), /main stat/);
});

test('player collection: subs can come from any rarity you rolled them at, each at its own size', () => {
  const b = makeBuild(player, copies, { key: 'legendary', main: 'gpm', subs: [{ key: 'common', stat: 'tower' }, { key: 'legendary', stat: 'lane' }] });
  assert.deepEqual(b.subs, [{ stat: 'tower', pct: bonusPct(1, 'tower', 'common', 'sub'), key: 'common', rarity: 'common' }, { stat: 'lane', pct: bonusPct(1, 'lane', 'legendary', 'sub'), key: 'legendary', rarity: 'legendary' }]);
  assert.throws(() => makeBuild(player, copies, { key: 'legendary', main: 'gpm', subs: [{ key: 'legendary', stat: 'tower' }, 'lane'] }), /sub stat/, 'tower was rolled at common only');
  assert.throws(() => makeBuild(player, copies, { key: 'legendary', main: 'gpm', subs: [{ key: 'common', stat: 'lane' }, { key: 'legendary', stat: 'lane' }] }), /different/);
});

test('player collection: a pulled player gets a default card; a build replaces it', () => {
  const d = defaultBuild(player, copies);
  assert.equal(d.rarity, 'legendary');
  assert.equal(d.main.stat, 'gpm');
  assert.equal(d.auto, true);
  assert.equal(d.subs.length, 2);
  assert.ok(d.subs.every((x) => x.rarity === 'legendary'), 'legendary subs beat common ones');
  assert.equal(defaultBuild(player, []), null);
  const other = { account: '9', pos: 2, best: [], cards: [{ rarity: 'rare', main: null }] };
  const built = { account: 7, rarity: 'common', main: { stat: 'xpm', pct: 1 }, subs: [] };
  const all = fantasyCards([player, other], copies, { 7: built });
  assert.deepEqual(Object.keys(all), ['7'], 'a player you never pulled has no card');
  assert.equal(all[7], built);
  assert.equal(fantasyCards([player], copies)[7].auto, true);
});

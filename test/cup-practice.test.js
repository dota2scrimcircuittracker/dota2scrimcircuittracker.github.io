import { test } from 'node:test';
import assert from 'node:assert/strict';
// The local test cup (parts/arcana-cup-practice.js): every size plays from entries to results.
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location ??= { hostname: 'localhost', search: '', hash: '', href: 'http://localhost/' };
let mod = null; try { mod = await import('../public/parts/arcana-cup-practice.js'); } catch (e) { mod = e; }
const cards = Array.from({ length: 90 }, (_, i) => ({ account: 100 + Math.floor(i / 3), slot: i % 3, name: `c${i}`, design: { hero: i, style: 'cinema' }, key: `k${i}` }));

test('the test cup plays through at every size, and steps back', async () => {
  assert.ok(!(mod instanceof Error), String(mod?.stack ?? ''));
  const { PRACTICE, newPractice, SIZES } = mod;
  for (const size of SIZES) {
    newPractice(cards, { size });
    let v = await PRACTICE.view();
    assert.equal(v.categories.funny.phase, 'entries'); assert.equal(v.categories.funny.count, size); assert.equal(v.categories.funny.entries.length, 0);
    let steps = 0;
    for (; steps < 40 && Object.values(v.categories).some((c) => c.phase !== 'done'); steps++) { await PRACTICE.act('next-round'); v = await PRACTICE.view(); }
    for (const c of Object.values(v.categories)) { assert.equal(c.phase, 'done'); assert.equal(new Set(c.order).size, size); }
    await PRACTICE.act('back'); v = await PRACTICE.view();
    assert.equal(v.categories.funny.phase, 'voting');
    const gf = v.categories.funny.rounds.flat().find((m) => m.id === 'gf');
    assert.ok(gf.cards.every(Boolean) && !gf.result);
  }
});
test('as a player: withdraw, enter last-minute, and no vote in your own match', async () => {
  const { PRACTICE, newPractice } = mod;
  newPractice(cards, { size: 13, role: 'player' });
  await PRACTICE.view();
  const [mine] = PRACTICE.mine().entries;
  await PRACTICE.act('cup-withdraw', { entry: mine.id });
  await PRACTICE.act('next-round');
  const v = await PRACTICE.view(), lane = v.categories[mine.category];
  assert.equal(lane.count, 12); assert.ok(lane.late);
  const own = PRACTICE.mine().entries[0], m = v.categories[own.category].rounds[0].find((x) => x.cards.includes(own.id));
  await assert.rejects(PRACTICE.act('cup-vote', { category: own.category, match: m.id, pick: m.cards.slice(0, 2) }), /your card in it/);
  const open = Object.keys(v.categories).find((c) => v.categories[c].late.open && PRACTICE.mine().entries.filter((e) => e.category === c).length < 2), at = PRACTICE.designs().cardNames.indexOf(mine.name);
  if (open) { await PRACTICE.act('cup-enter', { cardSlot: at, category: open }); assert.ok(PRACTICE.mine().entries.some((e) => e.late)); }
});
test('random cards fill every size, and a forced tie holds the round or takes Fav\'s vote out', async () => {
  const { PRACTICE, newPractice, randomCards } = mod;
  const some = randomCards(); assert.equal(some.length, 96); assert.equal(new Set(some.map((c) => c.key)).size, 96);
  newPractice(some, { size: 28 });
  await PRACTICE.act('next-round'); await PRACTICE.act('tie');
  let v = await PRACTICE.view(); assert.equal(v.categories.funny.count, 28);
  const first = v.categories.funny.rounds[0][0];
  await PRACTICE.act('next-round'); v = await PRACTICE.view();
  assert.ok(v.cup.tied[0].includes(`funny:${first.id}`)); assert.equal(v.categories.funny.rounds[0][0].result, null);
  await PRACTICE.act('next-round'); v = await PRACTICE.view(); assert.ok(v.categories.funny.rounds[0][0].result); // once only
  newPractice(some, { size: 16, role: 'fav' });
  await PRACTICE.act('next-round'); v = await PRACTICE.view();
  for (const category of ['artistic', 'funny']) for (const m of v.categories[category].rounds[0]) await PRACTICE.act('cup-vote', { category, match: m.id, pick: m.cards.slice(1, 3) });
  await PRACTICE.act('tie'); await PRACTICE.act('next-round'); v = await PRACTICE.view();
  const m = v.categories.funny.rounds[0][0]; // the other matchups may tie on their own and hold the round
  if (!m.result) { assert.ok(!v.cup.tied[0].includes(`funny:${m.id}`)); await PRACTICE.act('next-round'); v = await PRACTICE.view(); }
  assert.equal(v.categories.funny.rounds[0][0].result.tie.by, 'fav');
});

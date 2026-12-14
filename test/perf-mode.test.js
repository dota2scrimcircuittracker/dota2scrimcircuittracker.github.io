// Performance mode's lag check (FB-NKKCPR: the home page lagged the whole browser in Firefox).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lagJudge, LAG, setPerfMode, liftPerf, perfOn, perfWanted} from '../public/lib/perf-mode.js';

const frames = (ms, n = 60) => Array(n).fill(ms);

test('two slow frame windows in a row trip it', () => {
  const j = lagJudge();
  assert.equal(j.frames(frames(50)), false);
  assert.equal(j.frames(frames(50)), true);
});

test('a smooth window in between starts the count again', () => {
  const j = lagJudge();
  j.frames(frames(50));
  assert.equal(j.frames(frames(16.7)), false);
  assert.equal(j.frames(frames(50)), false);
  assert.equal(j.frames(frames(50)), true);
});

test('60 fps and 144 fps never trip; a few long frames in a smooth window don\'t either', () => {
  const j = lagJudge();
  for (let i = 0; i < 5; i++) assert.equal(j.frames(frames(16.7)), false);
  for (let i = 0; i < 5; i++) assert.equal(j.frames(frames(6.9)), false);
  for (let i = 0; i < 5; i++) assert.equal(j.frames([...frames(16.7, 50), ...frames(200, 10)]), false);
});

test('a window too short to judge (hidden tab, nothing drawn) resets the count', () => {
  const j = lagJudge();
  j.frames(frames(50));
  assert.equal(j.frames([]), false);
  assert.equal(j.frames(frames(50)), false);
});

test('three slow inputs within 30 s trip it', () => {
  const j = lagJudge();
  assert.equal(j.input(250, 10000), false);
  assert.equal(j.input(250, 15000), false);
  assert.equal(j.input(250, 20000), true);
});

test('quick inputs and slow ones spread out over more than 30 s don\'t', () => {
  const j = lagJudge();
  for (let t = 0; t < 10; t++) assert.equal(j.input(150, t * 1000), false);
  assert.equal(j.input(250, 0), false);
  assert.equal(j.input(250, 20000), false);
  assert.equal(j.input(250, 40000), false);
  assert.equal(j.input(250, 55000), false); // only 40 s is still within 30 s
  assert.equal(j.input(250, 60000), true); // 40, 55 and 60 s
});

test('slow inputs right after a page change don\'t count', () => {
  const j = lagJudge();
  const routed = 10000;
  for (const at of [10100, 10500, 11900]) assert.equal(j.input(400, at, routed), false);
  assert.equal(j.input(400, routed + LAG.quietAfterRoute, routed), false);
});

// A page with html.perf, for the functions that read and set it.
function fakePage({mouse = true, cup = true} = {}) {
  const on = new Set();
  const page = {cup, saved: {}};
  globalThis.document = {documentElement: {classList: {contains: c => on.has(c), toggle: (c, v) => v ? on.add(c) : on.delete(c)}}, querySelector: q => page.cup && q.includes('"cup"') && q.includes('"customize"') ? {} : null};
  globalThis.matchMedia = q => ({matches: q.includes('hover') ? mouse : false});
  globalThis.dispatchEvent = () => true;
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {getItem: k => page.saved[k] ?? null, setItem: (k, v) => { page.saved[k] = v; }}});
  return page;
}

test('the Arcana Cup lifts performance mode on a computer, and leaving brings it back', () => {
  const page = fakePage();
  setPerfMode(true, 'auto');
  assert.equal(perfOn(), true);
  liftPerf();
  assert.equal(perfOn(), false);
  assert.equal(perfWanted(), true); // the setting still reads on, and nothing was saved over it
  assert.equal(page.saved.perfMode, 'auto');
  page.cup = false; liftPerf();
  assert.equal(perfOn(), true);
});

test('turning it on while on a cup page stops the cards there', () => {
  fakePage();
  setPerfMode(false); liftPerf(); setPerfMode(true);
  assert.equal(perfOn(), true);
  liftPerf(); // Customize redraws as you edit: still stopped
  assert.equal(perfOn(), true);
  liftPerf(false); liftPerf(); // left and came back
  assert.equal(perfOn(), false);
  liftPerf(false);
});

test('a phone keeps performance mode on the cup pages', () => {
  fakePage({mouse: false});
  setPerfMode(true); liftPerf();
  assert.equal(perfOn(), true);
});

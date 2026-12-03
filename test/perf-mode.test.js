// Performance mode's lag check (FB-NKKCPR: the home page lagged the whole browser in Firefox).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lagJudge, LAG} from '../public/lib/perf-mode.js';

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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAppMode, isIos, isIosSafari, wantsInstallHint, atHome, pullOffset, previewKeyIn, installSteps, launchEvents, appRows, APP_EVENTS } from '../public/lib/app-mode.js';

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const CHROME_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const IN_APP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

test('app mode: iPhone home screen flag, or the standalone display mode', () => {
  assert.equal(isAppMode({ navigator: { standalone: true } }), true);
  assert.equal(isAppMode({ navigator: {}, matchMedia: () => ({ matches: true }) }), true);
  assert.equal(isAppMode({ navigator: { standalone: false }, matchMedia: () => ({ matches: false }) }), false);
  assert.equal(isAppMode({}), false);
});

test('iOS: iPhones, and iPads that ask for desktop sites', () => {
  assert.equal(isIos({ ua: SAFARI }), true);
  assert.equal(isIos({ ua: IPAD_DESKTOP, platform: 'MacIntel', touchPoints: 5 }), true);
  assert.equal(isIos({ ua: IPAD_DESKTOP, platform: 'MacIntel', touchPoints: 0 }), false); // a real Mac
  assert.equal(isIos({ ua: ANDROID, platform: 'Linux armv8l', touchPoints: 5 }), false);
});

test('iPhone Safari only: not Chrome on iPhone, not an app\'s built-in browser', () => {
  assert.equal(isIosSafari({ ua: SAFARI }), true);
  assert.equal(isIosSafari({ ua: IPAD_DESKTOP, platform: 'MacIntel', touchPoints: 5 }), true);
  assert.equal(isIosSafari({ ua: CHROME_IOS }), false);
  assert.equal(isIosSafari({ ua: IN_APP }), false);
  assert.equal(isIosSafari({ ua: ANDROID }), false);
});

test('install card: iPhone Safari, not installed, not dismissed, from the second visit', () => {
  const ok = { iosSafari: true, appMode: false, dismissed: false, visits: 2 };
  assert.equal(wantsInstallHint(ok), true);
  assert.equal(wantsInstallHint({ ...ok, visits: 1 }), false);
  assert.equal(wantsInstallHint({ ...ok, dismissed: true }), false);
  assert.equal(wantsInstallHint({ ...ok, appMode: true }), false);
  assert.equal(wantsInstallHint({ ...ok, iosSafari: false }), false);
});

test('home has no Back button; every other page does', () => {
  for (const r of ['', '#', '#/', '/', '#/ad2l', '#/ad2l/']) assert.equal(atHome(r), true, r);
  for (const r of ['#/champion', '#/all/heroes', '#/winter26/']) assert.equal(atHome(r), false, r);
});

test('pull indicator: half the finger\'s travel, capped', () => {
  assert.equal(pullOffset(-20), 0);
  assert.equal(pullOffset(60), 30);
  assert.equal(pullOffset(400), 80);
});

test('preview key: read from anywhere in the address', () => {
  assert.equal(previewKeyIn('https://x.io/?app-preview=abc'), 'abc');
  assert.equal(previewKeyIn('https://x.io/champion/?tab=1&app-preview=a%2Bb#/x'), 'a+b');
  assert.equal(previewKeyIn('https://x.io/#/champion'), null);
});

test('install steps: Safari\'s Share menu on iPhone, the browser menu elsewhere', () => {
  assert.match(installSteps({ ios: true }), /Share menu.*Add to Home Screen/);
  assert.match(installSteps({ ios: false }), /Install app/);
});

test('launch: install counts once ever, open once per session', () => {
  assert.deepEqual(launchEvents({ installCounted: false, openCounted: false }), ['app-installed', 'app-open']);
  assert.deepEqual(launchEvents({ installCounted: true, openCounted: false }), ['app-open']);
  assert.deepEqual(launchEvents({ installCounted: true, openCounted: true }), []);
});

test('stats rows: every app event in order, zero when not counted, slash or not', () => {
  const rows = appRows([{ path: '/app-open', count: 7, max: 2, stats: [{ day: 'd', hourly: [1] }] }, { path: 'app-installed', count: 3, max: 1, stats: [] }, { path: '/champion/', count: 99 }]);
  assert.deepEqual(rows.map((r) => r.name), Object.values(APP_EVENTS));
  assert.equal(rows.find((r) => r.key === 'open').count, 7);
  assert.equal(rows.find((r) => r.key === 'installed').count, 3);
  assert.equal(rows.find((r) => r.key === 'tap').count, 0);
});

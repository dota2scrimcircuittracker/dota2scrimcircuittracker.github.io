import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {CATALOG} from '../public/lib/cosmetics-catalog.js';
import {WAVE_ANIMATED_FINISHES} from '../public/lib/cosmetics-wave-catalog.js';
import {expansionFinishHtml} from '../public/lib/cosmetics-expansion.js';

const item=CATALOG.find(i=>i.key==='finish:black-smoke');

test('Black Smoke is an epic finish in the catalog that drops and takes the speed control', () => {
  assert.ok(item);
  assert.equal(item.rarity,'epic');
  assert.notEqual(item.drops,false);
  assert.ok(WAVE_ANIMATED_FINISHES.includes('black-smoke'));
});

test('Black Smoke draws two drifting smoke textures the card watcher leaves alone', () => {
  const html=expansionFinishHtml(item,{});
  assert.match(html,/^<svg /);
  assert.ok(html.includes('data-finish-id="black-smoke"'));
  const textures=[...html.matchAll(/<image class="exp-texture" href="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(textures,['/img/cosmetics/black-smoke-a.webp','/img/cosmetics/black-smoke-b.webp']);
  for(const src of textures)assert.ok(existsSync(new URL(`../public${src}`,import.meta.url)),src);
  // Each layer moves exactly one tile per cycle, so the loop is seamless.
  assert.ok(html.includes('--dx:300px;--dy:-300px')&&html.includes('--dx:440px;--dy:440px'));
  assert.ok(!html.includes('undefined')&&!html.includes('NaN'));
});

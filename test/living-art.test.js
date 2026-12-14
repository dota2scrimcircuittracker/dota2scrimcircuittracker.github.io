import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {livingArtHtml,isLivingArt} from '../public/lib/living-art.js';
import {LEGENDARY_SCREENS} from '../public/lib/legendary-screens.js';
import {cardArtwork,screenArt} from '../public/lib/card-art.js';
import {CARD_SHEETS} from '../public/lib/card-styles.js';

const id='scr:shadow-monarch',pub=new URL('../public/',import.meta.url);

test('Kiretsu is gift-only and fits any hero',()=>{
  const s=LEGENDARY_SCREENS.find(x=>x.id===id);
  assert.equal(s.label,'Kiretsu');
  assert.equal(s.drops,false);
  assert.equal(screenArt(id).hero,null);
  for(const hero of [1,11,74])assert.equal(cardArtwork(hero,{art:id}).id,id);
});

test('only backgrounds with layers draw them',()=>{
  assert.ok(isLivingArt(id));
  assert.equal(livingArtHtml('scr:saint-gaben'),'');
  assert.equal(livingArtHtml(undefined),'');
  const html=livingArtHtml(id);
  for(const part of ['la-stars','la-cloud','la-strike','la-arc','la-glow'])assert.match(html,new RegExp(`class="${part}`));
  assert.doesNotMatch(html,/NaN|undefined/);
  assert.equal(html,livingArtHtml(id)); // the same bolts on every card
});

test('its styles load with the cards and every picture it uses exists',()=>{
  assert.ok(CARD_SHEETS.includes('living-art.css'));
  const css=readFileSync(new URL('living-art.css',pub),'utf8');
  const files=[...new Set([...css.matchAll(/url\("([^"]+)"\)/g)].map(m=>m[1]))];
  assert.equal(files.length,3);
  for(const file of [...files,'img/loading-screens/shadow-monarch.webp'])assert.ok(existsSync(new URL(file,pub)),file);
});

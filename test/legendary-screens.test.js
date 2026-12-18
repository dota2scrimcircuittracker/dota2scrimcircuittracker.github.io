import {test} from 'node:test';
import assert from 'node:assert/strict';
import {grantLogin,rollPack,setProfileBackground,equipCosmetics} from '../public/lib/cosmetics-engine.js';
import {LEGENDARY_SCREENS} from '../public/lib/legendary-screens.js';
import {SCREEN_ART} from '../public/lib/screen-art-data.js';
import {screenArt,cardArtOptions} from '../public/lib/card-art.js';

const gaben='scr:saint-gaben';
const withPack=pack=>({...grantLogin(null,new Date(0)),packs:[pack]});
const seq=values=>{let n=0;return ()=>values[n++]??0;};

test('no second copy, and themed packs never give one', () => {
  const owned={...withPack('common'),screens:[...SCREEN_ART,...LEGENDARY_SCREENS.filter(s=>s.drops!==false)].map(s=>s.id)};
  assert.deepEqual(rollPack(owned,0,()=>0).screens,[]);
  for(const kind of ['border','finish','signature'])assert.deepEqual(rollPack(withPack('common:'+kind),0,()=>0).screens,[]);
});

test('card packs of every rarity roll a legendary background under 4%, with every other screen owned', () => {
  const all=SCREEN_ART.map(s=>s.id);
  // Three cards at two numbers each; no screens are left to pick, so the background check is next.
  const open=(pack,roll)=>rollPack({...withPack(pack),screens:all},0,seq([.5,.1,.5,.5,.5,.9,roll,0]));
  for(const pack of ['common','rare','epic','legendary']) {
    const hit=open(pack,.039);
    assert.deepEqual(hit.screens,[gaben]);
    assert.ok(hit.state.screens.includes(gaben));
    assert.equal(hit.rewards.length,3);
    assert.deepEqual(open(pack,.04).screens,[]);
  }
});

test('card and loading screen packs add the legendary background on top of their screens', () => {
  for(const [pack,regular] of [['common',2],['screens',5]]) {
    const hit=rollPack(withPack(pack),0,()=>0);
    assert.equal(hit.screens.length,regular+1);
    assert.equal(hit.screens.at(-1),gaben);
    assert.ok(hit.state.screens.includes(gaben));
    assert.equal(rollPack(withPack(pack),0,()=>.99).screens.length,regular);
  }
});

test('Saint Gaben works as a profile background and card art', () => {
  const state={...withPack('common'),screens:[gaben]};
  assert.doesNotThrow(()=>setProfileBackground(state,{background:{id:gaben}}));
  const art=screenArt(gaben);
  assert.equal(art.legendary,true);
  assert.match(art.src,/img\/loading-screens\/saint-gaben\.webp$/);
});

test('gift-only backgrounds never drop from packs', () => {
  const giftOnly=LEGENDARY_SCREENS.filter(s=>s.drops===false).map(s=>s.id);
  assert.ok(giftOnly.includes('scr:chen-spiroar'));
  const droppable=LEGENDARY_SCREENS.filter(s=>s.drops!==false).map(s=>s.id);
  for(const pack of ['common','screens']) {
    const opened=rollPack({...withPack(pack),screens:droppable},0,()=>0);
    assert.ok(!opened.screens.some(id=>giftOnly.includes(id)));
  }
});

test('Chen and El Sombrero belong to Chen and Storm Spirit', () => {
  const owned=['scr:chen-spiroar','scr:el-sombrero'];
  const ids=hero=>cardArtOptions(hero,owned).map(a=>a.id);
  assert.ok(ids('Chen').includes('scr:chen-spiroar'));
  assert.ok(!ids('Chen').includes('scr:el-sombrero'));
  assert.ok(ids('Storm Spirit').includes('scr:el-sombrero'));
  assert.ok(!ids('Storm Spirit').includes('scr:chen-spiroar'));
  assert.ok(!ids('Axe').some(id=>owned.includes(id)));
  assert.equal(screenArt('scr:chen-spiroar').hero,'Chen');
  assert.equal(screenArt('scr:el-sombrero').hero,'Storm Spirit');
});

test('a hero-tied background saves only on its hero', () => {
  const state={...withPack('common'),screens:['scr:chen-spiroar','scr:el-sombrero']};
  assert.doesNotThrow(()=>equipCosmetics(state,{baseCard:{hero:66,art:'scr:chen-spiroar'}}));
  assert.throws(()=>equipCosmetics(state,{baseCard:{hero:2,art:'scr:chen-spiroar'}}),/for Chen/);
  assert.doesNotThrow(()=>equipCosmetics(state,{baseCard:{hero:17,art:'scr:el-sombrero'}}));
  assert.throws(()=>equipCosmetics(state,{baseCard:{hero:2,art:'scr:el-sombrero'}}),/for Storm Spirit/);
});

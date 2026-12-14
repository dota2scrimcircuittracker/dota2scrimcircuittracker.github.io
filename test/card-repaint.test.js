// A collection change repaints your cards on the page by slot; Arcana cards keep their own design
// (FB-HDICVV: both Arcana cards took slot 1's picture after the collection was opened and closed).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {repaintDesign} from '../public/lib/card-repaint.js';

const state={equipment:{hue:0},cardDesigns:[{hue:0},{hue:10},null]};
const card=dataset=>({dataset});

test('a slot-tagged card takes that slot\'s design', () => {
  assert.equal(repaintDesign(card({designSlot:'1'}),state),state.cardDesigns[1]);
});

test('an empty slot falls back to your equipment', () => {
  assert.equal(repaintDesign(card({designSlot:'2'}),state),state.equipment);
});

test('an untagged card is your main card and takes your equipment', () => {
  assert.equal(repaintDesign(card({}),state),state.equipment);
});

test('a frozen Arcana card is left alone', () => {
  assert.equal(repaintDesign(card({frozen:''}),state),null);
  assert.equal(repaintDesign(card({frozen:'',designSlot:'1'}),state),null);
});

// Rene's Arcana Cup card: the back of a Twin Card was repainted as the main card, in another name than its front.
const twinBack=(front,dataset={pick:'1'})=>({dataset,classList:{contains:c=>c==='ft-twin-b'},previousElementSibling:card(front)});
const twinState={equipment:{hue:0},cardDesigns:[{hue:0},{hue:10,twin:{turn:'flip',design:{hue:99}}}]};

test('a Twin Card\'s back takes the back of its front\'s design', () => {
  assert.deepEqual(repaintDesign(twinBack({pick:'1',designSlot:'1'}),twinState),{hue:99});
});

test('a Twin Card\'s back is left alone when its front is a frozen copy or has no back', () => {
  assert.equal(repaintDesign(twinBack({cupEntry:'1'}),twinState),null);
  assert.equal(repaintDesign(twinBack({pick:'1',frozen:''}),twinState),null);
  assert.equal(repaintDesign(twinBack({pick:'1',designSlot:'0'}),twinState),null);
});

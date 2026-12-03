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

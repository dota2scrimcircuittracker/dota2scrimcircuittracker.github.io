import test from 'node:test';
import assert from 'node:assert/strict';
import { activeFeedFilters, feedCommentPreview } from '../public/lib/app-feed.js';

test('an empty feed with no filters and a feed with multiple filters are both valid', () => {
  const view = { type: [], exclude: [], sort: 'trending', range: 'all' };
  assert.deepEqual(activeFeedFilters(view), []);
  assert.deepEqual(activeFeedFilters({ ...view, type: ['posts', 'cards'], exclude: ['pulls'] }), [
    { group: 'type', key: 'posts', label: 'Posts' },
    { group: 'type', key: 'cards', label: 'Card designs' },
    { group: 'exclude', key: 'pulls', label: 'Hide pack pulls' },
  ]);
});

test('only Top shows a saved time range as an active filter', () => {
  const view = { type: [], exclude: [], sort: 'top', range: 'week' };
  assert.deepEqual(activeFeedFilters(view), [{ group: 'range', key: 'week', label: 'This week' }]);
  assert.deepEqual(activeFeedFilters({ ...view, sort: 'new' }), []);
  assert.deepEqual(activeFeedFilters({ ...view, range: 'all' }), []);
});

test('folded comments count visible replies, strip mention markup and leave removed or hidden text out', () => {
  const comment = { text: 'GG @[Fav](p:123)' }, image = { image: true }, removed = { text: 'gone', removed: true };
  assert.deepEqual(feedCommentPreview([removed], removed), { label: 'Comment', text: '' });
  assert.deepEqual(feedCommentPreview([image], comment), { label: '1 comment', text: '' });
  assert.deepEqual(feedCommentPreview([image], image), { label: '1 comment', text: 'Image' });
  assert.deepEqual(feedCommentPreview([comment, removed, image], comment), { label: '2 comments', text: 'GG @Fav' });
});

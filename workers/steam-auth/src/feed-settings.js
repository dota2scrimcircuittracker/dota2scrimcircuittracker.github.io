// The website only understands the four original rarities. Keep its validation
// and saved shape, adding an independent Arcana choice only when one was made.
import { feedAutoOf, markNoticesSeen, MAX_NOTICES, pullPost, setFeedAuto } from '../../../public/lib/feed.js';

export function saveSharing(state, choices) {
  const next = setFeedAuto(state, choices);
  const arcana = choices.arcana === undefined ? state.feedAuto?.arcana : choices.arcana;
  if (arcana === undefined) return next;
  if (typeof arcana !== 'boolean') throw new Error('Choose on or off for Arcana.');
  return { ...next, feedAuto: { ...next.feedAuto, arcana } };
}

export function sharedPull(state, rewards, screens, rarityOf) {
  // The original pull rule shares Arcana including copies. Filter those out
  // only after an explicit opt-out, without changing the pack or its receipt.
  const allowed = state.feedAuto?.arcana === false
    ? rewards?.filter(r => rarityOf(r.key) !== 'arcana') : rewards;
  return pullPost(allowed, screens, feedAutoOf(state), rarityOf);
}

// Matches installed/lib/feed.js. Only the authenticated player's saved notices
// can be marked, even if the request includes unrelated or stale IDs.
const noticeId = n => [n.at, n.kind, n.from, n.post, n.comment, n.opens].join('|');
export function readNotices(state, now, ids) {
  if (ids === undefined) return markNoticesSeen(state, now);
  if (!Array.isArray(ids) || ids.length > MAX_NOTICES || ids.some(id => typeof id !== 'string')) {
    throw new Error('Choose the notifications to mark read.');
  }
  const selected = new Set(ids);
  return { ...state, notices: (state.notices ?? []).map(n => selected.has(noticeId(n)) ? { ...n, seen: true } : n) };
}

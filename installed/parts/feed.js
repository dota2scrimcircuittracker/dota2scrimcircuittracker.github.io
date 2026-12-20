// The Feed tab of the collection (lib/feed.js): players' own posts (text, images, clips and
// highlighted games, parts/feed-compose.js), newly saved cards and epic or legendary pack pulls,
// newest first, loading more as you scroll. Signed-in players react with emojis and comment on
// any post. collection.js passes in its swatch drawing and the viewer.
import { esc, dur, SOURCES, allLoad, navigate } from '../core.js';
import { postLink } from '../lib/app-routes.js';
import { readableName, commonName } from '../lib/nicknames.js';
import { cardData, NO_CARD_DATA } from './card-data.js';
import { listCards } from '../lib/store.js';
import { feedPosts, feedMediaUrl, feedCommentMediaUrl, createFeedComment, collectionState, cardRatings, myCardVotes, myPackHistory } from '../lib/cosmetics.js';
import { packName } from '../lib/pack-types.js';
import { designKey } from '../lib/card-ratings.js';
import { mountRating } from './card-rating.js';
import { shownNickname } from '../lib/cosmetics-engine.js';
import { itemByKey } from '../lib/cosmetics-catalog.js';
import { REACTIONS, REACTION_ART, topReaction, rankedReactions, reactionTally, commentThreads, MAX_COMMENT, clipEmbed, clipLink, canRemovePost, feedAutoOf, saveFeedAuto, PULL_RARITIES, BAN_SCOPES, BAN_LABELS, banScope, FEED_TYPES, FEED_EXCLUDES, feedTypesOf, feedExcludesOf, FEED_SORTS, FEED_RANGES, pollOpen, pollTimeLeft } from '../lib/feed.js';
import { screenArt } from '../lib/card-art.js';
import { playerLine, gameAchievements } from '../lib/highlights.js';
import { heroImg } from '../lib/hero-meta.js';
import { composerHtml, wireComposer, shrinkImage, base64 } from './feed-compose.js';
import { dotaEmoticonSrc, dotaEmoticonLabel, emoticonParts, emoticonCompletion, insertEmoticon } from '../lib/dota-emoticons.js';
import { isAdmin } from '../lib/pack-gifts.js';
import { createPlayerCards, PAINT_FILTER, wirePlayerCards, fitDesignCards } from './player-card.js';
import { steamName, startSteamSignIn } from './me.js';
import { mentionParts, mentionDirectory } from '../lib/mentions.js';
import { activeFeedFilters, compactComposer, feedCommentPreview, mountFeedFilters } from '../lib/app-feed.js';
import { wireMentions, mentionsOf, forgetMentions } from './feed-mentions.js';
import { strangerNames, knownNames } from '../lib/scout.js';

// Loading screens in pull posts, in the colour of the screen pack.
const SCREEN_COLOR = '#7fd6c2';
const sharePost = '<button type="button" class="link-btn feed-share" data-share-post><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 15V3m-5 5 5-5 5 5M5 12v8h14v-8"/></svg> Share</button>';
// Only retain pagination depth. Every restored page still uses the current block list.
let homeDepth = { key: '', pages: 1 };
addEventListener('feed-blocks-changed', () => {
  document.querySelectorAll('.feed-body[data-collection-view="feed"]').forEach((el) => el._reloadFeed?.());
});
// Your profile's auto-post settings: what the Worker posts for you from now on.
const autoFormHtml = (auto) => `<form class="feed-auto"><fieldset><legend>Auto-post to my feed</legend>
  <label><input type="checkbox" name="cards"${auto.cards ? ' checked' : ''}> New card designs</label>
  <span class="feed-auto-group">Pack pulls: ${PULL_RARITIES.map((r) => `<label><input type="checkbox" name="rarity-${r}"${auto.rarities.includes(r) ? ' checked' : ''}> ${r}</label>`).join('')}</span>
  <label><input type="checkbox" name="screens"${auto.screens ? ' checked' : ''}> Loading screens</label>
  <small class="feed-auto-note" role="status" aria-live="polite">Changes apply to new posts. Old posts stay until you delete them.</small></fieldset></form>`;

// The kind of post and the order the Feed shows; kept while you browse, so a redraw keeps them.
const SCOPES = { following: 'Following', all: 'Everyone' };
// Your choices are kept in this browser (localStorage), so they are still set next visit.
function savedView(key) {
  const v = { type: [], exclude: [], sort: 'trending', range: 'all', scope: null };
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? '{}');
    v.type = feedTypesOf(s.type); v.exclude = feedExcludesOf(s.exclude);
    if (Object.hasOwn(FEED_SORTS, s.sort)) v.sort = s.sort;
    if (Object.hasOwn(FEED_RANGES, s.range)) v.range = s.range;
    if (Object.hasOwn(SCOPES, s.scope)) v.scope = s.scope;
  } catch { /* no storage: defaults */ }
  return v;
}
const viewBarHtml = (view, scoped = false) => `<div class="feed-view" role="group" aria-label="Filter and sort the feed">
  ${scoped ? `<div class="feed-view-scope" role="radiogroup" aria-label="Whose posts">${Object.entries(SCOPES).map(([k, label]) => `<button type="button" role="radio" data-feed-scope="${k}" aria-checked="${view.scope === k}">${label}</button>`).join('')}</div>` : ''}
  <div class="feed-view-sort" role="radiogroup" aria-label="Sort">${Object.entries(FEED_SORTS).map(([k, label]) => `<button type="button" role="radio" data-feed-sort="${k}" aria-checked="${view.sort === k}">${label}</button>`).join('')}</div>
  <label class="feed-view-type feed-view-range"${view.sort === 'top' ? '' : ' hidden'}>Top of <select name="range">${Object.entries(FEED_RANGES).map(([k, r]) => `<option value="${k}"${view.range === k ? ' selected' : ''}>${r.label}</option>`).join('')}</select></label>
  <fieldset class="feed-view-pick" data-feed-pick="type"><legend>Show</legend>${Object.entries(FEED_TYPES).filter(([k]) => k !== 'all').map(([k, t]) => `<label><input type="checkbox" value="${k}"${view.type.includes(k) ? ' checked' : ''}> ${t.label}</label>`).join('')}<small>Nothing ticked shows everything.</small></fieldset>
  <fieldset class="feed-view-pick" data-feed-pick="exclude"><legend>Exclude</legend>${Object.entries(FEED_EXCLUDES).filter(([k]) => k !== 'none').map(([k, t]) => `<label><input type="checkbox" value="${k}"${view.exclude.includes(k) ? ' checked' : ''}> ${t.label}</label>`).join('')}</fieldset>
</div>`;

// account: one player's Feed (their profile's Feed tab, collection.js mountProfileFeed): only their
// posts, no post box, and on your own profile your auto-post settings (lib/feed.js feedAutoOf).
export async function drawFeed(body, { viewer, signIn, action, swatch, colors, typeLabel, ago, focus = null, account = null }) {
  // "legendary border", or just "arcana" for an arcana tool, whose type label is its rarity.
  const kindOf = (i) => (typeLabel(i.type) === i.rarity ? i.rarity : `${i.rarity} ${typeLabel(i.type)}`);
  const token = {}; body._feedToken = token;
  const appFeed = account == null && document.documentElement.classList.contains('app-mode') && !!body.closest('.collection-page');
  const params = new URLSearchParams(account == null ? location.search : '');
  focus = params.get('post') || focus;
  const targetComment = focus && params.get('comment');
  const intent = !focus && ['post', 'game'].includes(params.get('compose')) ? params.get('compose') : null;
  const viewKey = `feed-view:${viewer ?? 'guest'}:${account == null ? 'home' : 'profile'}`;
  const view = savedView(viewKey);
  let explicitScope = view.scope;
  const saveView = () => {
    try { localStorage.setItem(viewKey, JSON.stringify({ ...view, scope: explicitScope })); } catch { /* browser storage blocked */ }
  };
  const reloadFeed = () => drawFeed(body, { viewer, signIn, action, swatch, colors, typeLabel, ago, focus, account });
  body._reloadFeed = reloadFeed;
  const loadError = (e, retry) => `<p role="alert">${esc(e.message)}${appFeed ? ` <button type="button" data-feed-retry="${retry}">Try again</button>` : ''}</p>`;
  body.innerHTML = '<p>Loading feed…</p>';
  let first, focused = null, data, overrides, strangers;
  // Who you follow and block lives on your collection (lib/feed.js setFollow, setBlock).
  const session = viewer != null ? collectionState() ?? (await action('session').catch(() => null))?.state : null;
  if (!body.isConnected || body._feedToken !== token) return;
  if (viewer != null && !session) {
    body.innerHTML = '<div class="feed-more"><p role="alert">Could not load your privacy settings. <button type="button">Try again</button></p></div>';
    body.querySelector('button').onclick = reloadFeed;
    return;
  }
  const following = new Set(session?.following ?? []);
  const blocked = new Set(session?.blocked ?? []);
  // The main Feed opens on the players you follow, once you follow someone; a profile shows its player.
  const scoped = account == null && viewer != null;
  if (!scoped) view.scope = 'all';
  else if (view.scope == null || (view.scope === 'following' && !following.size)) view.scope = following.size ? 'following' : 'all';
  const feedArgs = (more = {}) => ({ account, ...view, ...(view.scope === 'following' && scoped ? { from: [...following] } : {}), ...more });
  try {
    [first, focused, data, overrides, strangers] = await Promise.all([focus || (appFeed && intent) ? { posts: [], more: false } : feedPosts(feedArgs()), focus ? feedPosts({ post: focus }).catch(() => null) : null,
      cardData().catch(() => NO_CARD_DATA), listCards().catch(() => new Map()), knownNames().catch(() => new Map())]);
  } catch (e) {
    if (!body.isConnected || body._feedToken !== token) return;
    // A visible feed-more also dismisses the app's startup splash on a failed first request.
    body.innerHTML = appFeed ? `<div class="feed-more">${loadError(e, 'initial')}</div>` : loadError(e);
    const retry = body.querySelector('[data-feed-retry]');
    if (retry) retry.onclick = () => drawFeed(body, { viewer, signIn, action, swatch, colors, typeLabel, ago, focus, account });
    return;
  }
  if (!body.isConnected || body._feedToken !== token || body.dataset.collectionView !== 'feed') return;
  if (focus && (!focused?.posts?.[0] || focused.posts[0].id !== focus || blocked.has(String(focused.posts[0].account)))) {
    body.innerHTML = '<div class="feed-more"><p role="status">This post is unavailable. <button type="button">Try again</button><a href="#/gallery/feed">Back to Feed</a></p></div>';
    body.querySelector('button').onclick = reloadFeed;
    return;
  }
  if (focus) first = focused;
  const me = viewer == null ? null : String(viewer), admin = isAdmin(viewer);
  const teams = data.teams, directory = mentionDirectory(teams);
  const roster = new Map(teams.flatMap((t) => t.players.map((p) => [String(p.account_id), { name: p.name, team: t.name, league: t.league }])));
  const renderer = createPlayerCards([], { cards: overrides, data, teams, tiers: data.tiers });
  const nicknames = { ...first.nicknames, ...focused?.nicknames };
  // Players on no roster go by their Steam name (lib/scout.js): the ones the Worker knows now, the rest
  // once they're in (lateNames).
  const nameOf = (a) => commonName(a) ?? readableName(nicknames[a]) ?? roster.get(String(a))?.name ?? strangers.get(String(a)) ?? steamName(Number(a)) ?? `Player ${a}`;
  const who = (a) => `<a href="${SOURCES[roster.get(String(a))?.league]?.root ?? '#/all'}/player/${a}">${esc(nameOf(a))}</a>`;
  const context = (a, kind) => {
    const src = SOURCES[roster.get(String(a))?.league];
    const detail = [kind, src?.division && esc(src.division)].filter(Boolean).join(' · ');
    return detail ? `<span>${detail}</span>` : '';
  };
  const when = (at) => `<time datetime="${new Date(at).toISOString()}" title="${new Date(at).toLocaleString()}">${ago(at)}</time>`;
  const posts = new Map();
  // A post's header buttons: Delete (yours, or any for Fav), Follow, Block, and Ban for Fav.
  const followBtn = (a) => `<button type="button" class="link-btn" data-follow-toggle="${esc(a)}" aria-pressed="${following.has(String(a))}">${following.has(String(a)) ? 'Following' : 'Follow'}</button>`;
  const blockBtn = (a) => `<button type="button" class="link-btn" data-block="${esc(a)}" title="Hide ${esc(nameOf(a))}'s posts and comments from you">Block</button>`;
  const toolsHtml = (p) => {
    const other = String(p.account) !== me, out = [];
    if (admin && account == null) out.push(`<button type="button" class="link-btn" data-pin-post="${p.pinned ? 'off' : 'on'}">${p.pinned ? 'Unpin' : 'Pin'}</button>`);
    if (admin && account == null) out.push('<button type="button" class="link-btn" data-notify-post title="Send this post to every player as a notification">Notify</button>');
    if (canRemovePost(p.id, me, admin)) out.push('<button type="button" class="link-btn" data-remove-post>Delete</button>');
    if (other && me != null) out.push(followBtn(p.account), blockBtn(p.account));
    if (other) out.push('<button type="button" class="link-btn" data-report>Report</button>');
    if (other && admin) out.push(`<button type="button" class="link-btn feed-ban" data-ban="${esc(p.account)}" data-ban-from="post">Ban</button>`);
    return out.length ? ` <span class="feed-tools">${out.join('')}</span>` : '';
  };

  const reactionIcon = (e) => {
    const art = REACTION_ART[e];
    return art ? `<img src="${art.src}" alt="${e}" draggable="false" loading="lazy">` : e;
  };
  const reactionButton = (e, list, cls = '') => {
    const mine = me != null && list.includes(me), art = REACTION_ART[e];
    return `<button type="button" class="${cls}" data-react="${e}" aria-label="${art?.label ?? e}${list.length ? `, ${list.length}` : ''}" aria-pressed="${mine}"${list.length ? ` title="${esc(list.map(nameOf).join(', '))}"` : ''}>${reactionIcon(e)}${list.length ? `<span>${list.length}</span>` : ''}</button>`;
  };
  // Every reaction on the post, most-used first. fitReacts caps the row at two lines.
  const reactsHtml = (p) => rankedReactions(p.reactions).map((e) => reactionButton(e, p.reactions[e])).join('');
  // Past two lines, the last chips hide behind a "+N" chip that shows them all.
  const fitReacts = (box) => {
    box.querySelector('[data-reacts-more]')?.remove();
    const chips = [...box.querySelectorAll('[data-react]')];
    chips.forEach((c) => { c.hidden = false; });
    if (box.dataset.open || !chips.length) return;
    const tops = [...new Set(chips.map((c) => c.offsetTop))];
    if (tops.length <= 2) return;
    const more = document.createElement('button');
    more.type = 'button'; more.dataset.reactsMore = ''; more.className = 'feed-reacts-more';
    box.append(more);
    let shown = chips.filter((c) => c.offsetTop <= tops[1]);
    chips.filter((c) => !shown.includes(c)).forEach((c) => { c.hidden = true; });
    const label = () => { const n = chips.length - shown.length; more.textContent = `+${n}`; more.setAttribute('aria-label', `Show ${n} more reactions`); };
    label();
    while (more.offsetTop > tops[1] && shown.length) { shown.pop().hidden = true; label(); }
  };
  const fitAllReacts = () => body.querySelectorAll('.feed-reacts').forEach(fitReacts);
  // The button shows your reaction on the post: the one you picked last, else heart. A tap
  // toggles the reaction it shows. Holding it opens all the Dota reactions. A comment's button
  // works the same way but falls back to its most-used reaction, so a tap adds to the crowd.
  const lastReaction = new Map();
  const shownReaction = (key, tally, fallback = '❤️') => {
    const mine = me == null ? [] : REACTIONS.filter((e) => tally[e]?.includes(me));
    const last = lastReaction.get(key);
    return mine.includes(last) ? last : mine.at(-1) ?? fallback;
  };
  const reactionControlHtml = (p) => {
    const e = shownReaction(p.id, p.reactions), list = p.reactions[e] ?? [], on = me != null && list.includes(me);
    const label = REACTION_ART[e]?.label ?? e;
    const heart = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 21 4 13C-2 6 6 0 12 6 18 0 26 6 20 13Z"/></svg>';
    const mark = appFeed && !on ? heart : reactionIcon(e);
    return `<div class="feed-react-control">
      <button type="button" class="feed-react-main" data-react-main="${e}" aria-label="${me == null ? 'Sign in to react' : on ? `Remove ${label}` : 'Love this post'} · hold for more reactions" aria-pressed="${on}" aria-haspopup="menu" aria-expanded="false" title="${on ? `You reacted ${label} · click to remove` : 'Click to love'} · hold for Dota reactions">${mark}${appFeed ? on ? 'Reacted' : 'React' : ''}${list.length && !appFeed ? `<span>${list.length}</span>` : ''}</button>
      <div class="feed-react-picker" role="menu" aria-label="Choose a Dota reaction" hidden></div>
    </div>`;
  };
  const commentReactHtml = (p, c) => {
    const tally = reactionTally(c.reactions), e = shownReaction(`${p.id} ${c.id}`, tally, topReaction(tally)?.emoji);
    const list = tally[e] ?? [], on = me != null && list.includes(me), label = REACTION_ART[e]?.label ?? e;
    const others = Object.entries(tally).filter(([x]) => x !== e).reduce((n, [, l]) => n + l.length, 0);
    const tip = Object.entries(tally).map(([x, l]) => `${REACTION_ART[x]?.label ?? x}: ${l.map(nameOf).join(', ')}`).join('\n');
    return `<div class="feed-react-control feed-comment-react${list.length ? '' : ' feed-comment-react-none'}">
      <button type="button" class="feed-react-main" data-react-main="${e}" aria-label="${on ? `Remove ${label}` : `React ${label}`}; hold for more reactions" aria-pressed="${on}" aria-haspopup="menu" aria-expanded="false" title="${tip ? `${esc(tip)}\n` : ''}${on ? 'Click to remove' : 'Click to react'} · hold for Dota reactions">${reactionIcon(e)}${list.length ? `<span>${list.length}</span>` : ''}${others ? `<small>+${others}</small>` : ''}</button>
      <div class="feed-react-picker" role="menu" aria-label="Choose a Dota reaction" hidden></div>
    </div>`;
  };
  const emoteHtml = (text) => emoticonParts(text).map((part) => typeof part === 'string' ? esc(part)
    : `<img class="feed-inline-emote" src="${dotaEmoticonSrc(part.name)}" alt=":${esc(part.name)}:" title="${esc(dotaEmoticonLabel(part.name))}" loading="lazy">`).join('');
  // @mentions (lib/mentions.js) open the player's or team's page; ones that reach you stand out.
  const mentionHtml = (m) => {
    const team = m.kind === 't' ? teams.find((t) => t.league === m.league && String(t.id) === m.id) : null;
    const mine = me != null && (m.kind === 'p' ? m.account === me : !!team?.players.some((p) => String(p.account_id) === me));
    const href = m.kind === 'p' ? `${SOURCES[roster.get(m.account)?.league]?.root ?? '#/all'}/player/${m.account}` : `${SOURCES[m.league]?.root ?? '#/all'}/teams/${m.id}`;
    return `<a class="feed-mention${mine ? ' feed-mention-me' : ''}" href="${esc(href)}">@${esc(m.name)}</a>`;
  };
  const commentTextHtml = (text) => mentionParts(text).map((part) => typeof part === 'string' ? emoteHtml(part) : mentionHtml(part)).join('');
  // Threads are one level deep (lib/feed.js commentThreads): replies sit under their comment. A
  // removed comment that still has replies shows as a placeholder.
  // Remove and Ban live behind a three-dot menu so a comment line stays quiet.
  const commentMenuHtml = (p, c) => {
    const items = [];
    if (me != null && (c.account === me || p.account === me || admin)) items.push('<button type="button" class="link-btn" data-remove>Remove</button>');
    if (me != null && c.account !== me) items.push(followBtn(c.account), blockBtn(c.account));
    if (c.account !== me) items.push('<button type="button" class="link-btn" data-report>Report</button>');
    items.push('<button type="button" class="link-btn" data-share-post>Share reply</button>');
    if (admin && c.account !== me) items.push(`<button type="button" class="link-btn feed-ban" data-ban="${esc(c.account)}" data-ban-from="comment">Ban</button>`);
    return items.length ? ` <span class="feed-comment-more"><button type="button" class="link-btn feed-more-btn" data-comment-more aria-label="More actions" aria-haspopup="menu" aria-expanded="false">&#8943;</button><span class="feed-more-menu" role="menu" hidden>${items.join('')}</span></span>` : '';
  };
  const commentLineHtml = (p, c) => c.removed ? `<div class="feed-comment feed-comment-removed"><em>Comment removed</em></div>`
    : `<div class="feed-comment">${who(c.account)} ${c.text ? `<span class="feed-text">${commentTextHtml(c.text)}</span>` : ''} ${when(c.at)}${c.image ? `<button type="button" class="feed-comment-image" data-zoom="${esc(feedCommentMediaUrl(p.id, c.id))}" aria-label="Open image"><img src="${esc(feedCommentMediaUrl(p.id, c.id))}" alt="" loading="lazy"></button>` : ''}${commentReactHtml(p, c)}${me != null ? ` <button type="button" class="link-btn feed-reply-btn" data-reply-to="${esc(c.id)}" aria-label="Reply" title="Reply"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M6.5 3 2 7.5 6.5 12M2.5 7.5H10a4 4 0 0 1 4 4V13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : ''}${commentMenuHtml(p, c)}</div>`;
  // Three or more comments show only the top one (most reactions, oldest on a tie) until "Load more".
  const expandedComments = new Set(focus ? [focus] : []);
  const reactionCount = (c) => Object.values(reactionTally(c.reactions)).reduce((n, l) => n + l.length, 0);
  const shownComments = (p) => p.comments.filter((c) => !blocked.has(String(c.account)));
  const topComment = (p) => shownComments(p).filter((c) => !c.removed).reduce((best, c) => !best || reactionCount(c) > reactionCount(best) ? c : best, null);
  const threadsHtml = (p) => {
    const live = shownComments(p).filter((c) => !c.removed);
    if (live.length >= 3 && !expandedComments.has(p.id)) {
      const top = topComment(p);
      return `<ol><li data-comment="${esc(top.id)}">${commentLineHtml(p, top)}</li></ol><button type="button" class="feed-load-more" data-load-comments>Load ${live.length - 1} more comments</button>`;
    }
    const threads = commentThreads(shownComments(p));
    const html = threads.length ? `<ol>${threads.map((c) => `<li data-comment="${esc(c.id)}">${commentLineHtml(p, c)}${c.replies.length ? `<ol class="feed-replies">${c.replies.map((r) => `<li data-comment="${esc(r.id)}">${commentLineHtml(p, r)}</li>`).join('')}</ol>` : ''}</li>`).join('')}</ol>` : '';
    return live.length >= 3 ? `${html}<button type="button" class="feed-load-more" data-collapse-comments>Show fewer comments</button>` : html;
  };
  const replyFormHtml = (reply = null) => `<form class="feed-reply${reply ? ' feed-reply-thread' : ''}"${reply ? ` data-reply="${esc(reply.id)}"` : ''}><div class="feed-reply-compose"><input name="text" maxlength="${MAX_COMMENT}" placeholder="${reply ? `Reply to ${esc(nameOf(reply.account))}` : 'Add a comment'} · @ to mention, : for emoticons" aria-label="${reply ? 'Write a reply' : 'Add a comment'}" aria-autocomplete="list" aria-expanded="false" autocomplete="off"><div class="feed-emote-suggest" role="listbox" aria-label="Dota emoticon suggestions" hidden></div></div><label class="feed-reply-image" title="Add an image or GIF"><input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif" hidden>Image</label><button type="submit">${reply ? 'Reply' : 'Post'}</button><span class="feed-reply-picked" hidden><img alt=""><button type="button" data-unpick-reply aria-label="Remove image">×</button></span></form>`;
  const commentSummary = (p) => {
    const top = topComment(p);
    const { label, text } = feedCommentPreview(shownComments(p), top);
    return `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M21 11.5a9 9 0 0 1-9 9 10 10 0 0 1-4-.9L3 21l1.4-5A9 9 0 1 1 21 11.5Z"/></svg>
      <span>${label}</span>
      ${text ? `<small><b>${esc(nameOf(top.account))}</b> ${esc(text)}</small>` : ''}`;
  };
  const commentsHtml = (p) => {
    const thread = `<div class="feed-threads">${threadsHtml(p)}</div>
    ${me == null ? '<p class="feed-signin"><button type="button" class="linkish" data-signin>Sign in with Steam</button> to react and comment.</p>' : replyFormHtml()}`;
    if (appFeed) return `<details class="app-feed-thread"${focus === p.id ? ' open' : ''}><summary>${commentSummary(p)}</summary>${thread}</details>`;
    const n = shownComments(p).filter((c) => !c.removed).length;
    return `<h4 class="feed-comments-head">Comments${n ? ` <span>${n}</span>` : ''}</h4>${thread}`;
  };
  const badgesHtml = (list) => list.map((a) => `<span class="feed-badge feed-badge-${a.tier}" title="${esc(a.tip)}">${esc(a.label)}</span>`).join('');
  // Highlighted games need every division's games, a big download, so they load when the first such post
  // comes near the screen (watchGames); until then the post says so.
  let matches = null, byId = new Map(), gamesReady = null;
  const loadMatches = () => (gamesReady ??= allLoad().then((list) => { matches = list; byId = new Map(list.map((m) => [String(m.id), m])); return list; })
    .catch((e) => { gamesReady = null; throw e; }));
  // A highlighted game: the poster's hero and line, the result, and the badges it earned.
  function gameHtml(p) {
    if (!matches) return '<p class="feed-game feed-game-missing" data-game-wait>Loading highlighted game…</p>';
    const m = byId.get(p.game), line = m && playerLine(m, p.account);
    if (!line) return `<p class="feed-game feed-game-missing">Highlighted game ${esc(p.game)} (not in this season's data).</p>`;
    const won = line.team === m.winner, opp = line.team === 'a' ? m.team_b : m.team_a, img = heroImg(line.hero);
    return `<a class="feed-game${won ? ' feed-game-won' : ''}" href="${SOURCES.all.link(m)}">
      ${img ? `<img src="${img}" alt="" loading="lazy">` : ''}
      <span class="feed-game-main"><strong>${esc(line.hero)} · ${line.kills}/${line.deaths}/${line.assists}</strong>
        <small>${won ? 'Won' : 'Lost'} vs ${esc(opp ?? 'unknown')}${m.duration_sec ? ` · ${dur(m.duration_sec)}` : ''} · ${line.gpm ?? '–'} GPM · ${((line.hero_damage ?? 0) / 1000).toFixed(1)}k damage</small>
        <span class="feed-badges">${badgesHtml(gameAchievements(matches, m, p.account))}</span></span></a>`;
  }
  // A clip waits behind a play button so a long feed doesn't load every player.
  function clipHtml(clip) {
    const embed = clipEmbed(clip, location.hostname), site = { youtube: 'YouTube', twitch: 'Twitch', streamable: 'Streamable', medal: 'Medal', allstar: 'Allstar' }[clip.site];
    if (!embed) return `<a class="feed-clip feed-clip-link" href="${esc(clipLink(clip))}" target="_blank" rel="noopener noreferrer">▶ Watch the clip on ${site} ↗</a>`;
    const thumb = clip.site === 'youtube' ? `<img src="https://i.ytimg.com/vi/${clip.id}/hqdefault.jpg" alt="" loading="lazy">` : '';
    return `<button type="button" class="feed-clip" data-play-clip="${esc(embed)}" aria-label="Play the ${site} clip">${thumb}<span class="feed-clip-play">▶</span><small>${site} clip</small></button>`;
  }
  // A poll: before you vote (and while it runs) each choice is a button; once you've voted, or it
  // has ended, the bars show how the votes fell. Tapping your choice again takes your vote back.
  function pollHtml(p) {
    const poll = p.poll, votes = poll.votes ?? poll.options.map(() => []), total = votes.reduce((n, l) => n + l.length, 0);
    const open = pollOpen(poll, Date.now()), mine = me == null ? -1 : votes.findIndex((l) => l.includes(me));
    const shown = !open || mine >= 0, top = Math.max(...votes.map((l) => l.length));
    return `<div class="feed-poll${shown ? ' feed-poll-shown' : ''}${open ? '' : ' feed-poll-ended'}" role="group" aria-label="Poll">
      ${poll.options.map((o, i) => {
        const n = votes[i].length, pct = total ? Math.round(100 * n / total) : 0;
        const tip = n ? ` title="${esc(votes[i].map(nameOf).join(', '))}"` : '';
        const inner = `<span class="feed-poll-bar" style="width:${shown ? pct : 0}%"></span><span class="feed-poll-label">${mine === i ? '<b aria-hidden="true">✓</b> ' : ''}${commentTextHtml(o)}</span>${shown ? `<span class="feed-poll-pct">${pct}%</span>` : ''}`;
        const cls = `feed-poll-choice${mine === i ? ' feed-poll-mine' : ''}${shown && n && n === top ? ' feed-poll-top' : ''}`;
        return open ? `<button type="button" class="${cls}" data-poll-vote="${i}" aria-pressed="${mine === i}"${tip}>${inner}</button>` : `<div class="${cls}"${tip}>${inner}</div>`;
      }).join('')}
      <p class="feed-poll-foot">${total} vote${total === 1 ? '' : 's'} · ${open ? `${pollTimeLeft(poll, Date.now())}${mine >= 0 ? ' · tap your choice again to take back your vote' : ''}` : `Final results · ended ${when(poll.ends)}`}</p>
    </div>`;
  }
  // "shared their Wrapped", "shared Gamut's Wrapped card", for a Wrapped post (whose card: wrapped.player, else the poster's).
  const wrappedVerb = (p) => {
    const other = p.wrapped.player != null && String(p.wrapped.player) !== String(p.account);
    const whose = other ? `${esc(nameOf(p.wrapped.player))}’s` : 'their';
    return p.wrapped.card === 'story' ? `shared ${whose} Wrapped` : `shared ${other ? `${whose} Wrapped card` : 'a Wrapped card'}`;
  };
  const postTextHtml = (text) => text ? `<p class="feed-post-text">${commentTextHtml(text).replace(/\n/g, '<br>')}</p>` : '';
  function userPostHtml(p) {
    const imgs = p.images ?? [];
    return `${postTextHtml(p.text)}
      ${p.poll ? pollHtml(p) : ''}
      ${p.game ? gameHtml(p) : ''}
      ${p.clip ? clipHtml(p.clip) : ''}
      ${p.wrapped ? `<div class="feed-wrapped" data-wrapped="${esc(JSON.stringify(p.wrapped))}" data-account="${esc(p.wrapped.player ?? p.account)}"><p>Loading Wrapped card…</p></div>` : ''}
      ${imgs.length ? `<div class="feed-images feed-images-${imgs.length}">${imgs.map((_, i) => `<button type="button" data-zoom="${esc(feedMediaUrl(p.id, i))}" aria-label="Open image ${i + 1}"><img src="${esc(feedMediaUrl(p.id, i))}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}`;
  }
  function actionsHtml(p) {
    const tally = `<div class="feed-reacts" role="group" aria-label="Reactions">${reactsHtml(p)}</div>`;
    if (!appFeed) return p.kind === 'user' ? `<div class="feed-user-foot">${tally}${sharePost}${reactionControlHtml(p)}</div>` : tally + sharePost;
    return tally + `<div class="feed-user-foot">${reactionControlHtml(p)}
      <button type="button" class="link-btn feed-comment-link" data-thread-toggle aria-expanded="${p.id === focus}"><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" aria-hidden="true"><path d="M21 11a9 9 0 0 1-11 9l-7 2 2-6a9 9 0 1 1 16-5Z"/></svg> Comment</button>
      ${sharePost}</div>`;
  }
  function postHtml(p, pinned = false) {
    let media, what, rarity = '#c4b9cf';
    if (p.kind === 'user') {
      return `<article class="feed-post feed-user${pinned ? ' feed-pinned' : ''}${p.pinned ? ' feed-pin-top' : ''}" data-post="${esc(p.id)}" data-account="${esc(p.account)}" style="--rarity:#6f6280">
      ${p.pinned ? '<p class="feed-pin-badge">Pinned by Fav</p>' : ''}
      <header>${who(p.account)} ${context(p.account, p.poll ? 'Poll' : p.wrapped ? wrappedVerb(p) : p.game ? 'Game highlight' : p.clip ? 'Clip' : '')} <a class="feed-permalink" href="${postLink(p.id)}">${when(p.at)}</a>${toolsHtml(p)}</header>
      <div class="feed-user-body">${userPostHtml(p)}</div>
      ${actionsHtml(p)}
      <div class="feed-comments">${commentsHtml(p)}</div>
      <p class="feed-error" role="status" aria-live="polite"></p>
    </article>`;
    }
    if (p.kind === 'card') {
      const r = roster.get(String(p.account)), player = { account: Number(p.account), name: nameOf(p.account), team: r?.team ?? 'AD2L' };
      media = renderer.card(player, null, { own: true, equipmentOverride: p.design }).replace('data-pick=', `data-design-slot="${p.slot}" data-pick=`);
      what = `saved a new look for card ${p.slot + 1}`;
    } else {
      // A pull: the cards of the rarities the player auto-posts, and loading screens if they post those.
      const items = (p.items ?? []).map(itemByKey).filter(Boolean), screens = (p.screens ?? []).map(screenArt).filter(Boolean);
      // Arcana pulls lead the post and are named in its headline.
      items.sort((a, b) => (b.rarity === 'arcana') - (a.rarity === 'arcana'));
      const arcana = items.filter((i) => i.rarity === 'arcana'), rest = items.length - arcana.length;
      const top = arcana.length ? 'arcana' : PULL_RARITIES.findLast((r) => items.some((i) => i.rarity === r));
      rarity = top ? colors[top] : SCREEN_COLOR;
      media = `<ul class="feed-pulls">${items.map((i) => `<li style="--rarity:${colors[i.rarity]}">${swatch(i, nameOf(p.account))}<span><strong>${esc(i.name)}</strong><small>${esc(kindOf(i))}</small></span></li>`).join('')}${screens.map((sc) => `<li class="feed-pull-screen" style="--rarity:${SCREEN_COLOR}"><img src="${esc(sc.src)}" alt="" loading="lazy" decoding="async"><span><strong>${esc(sc.label)}</strong><small>loading screen</small></span></li>`).join('')}</ul>`;
      const got = arcana.length ? [`${arcana.length === 1 ? 'an arcana' : `${arcana.length} arcanas`}: ${arcana.map((i) => esc(i.name)).join(', ')}`, rest ? `${rest} card${rest === 1 ? '' : 's'}` : '',
        screens.length ? `${screens.length === 1 ? 'a' : screens.length} loading screen${screens.length === 1 ? '' : 's'}` : ''].filter(Boolean) : [items.length === 1 ? `a${items[0].rarity === 'epic' ? 'n' : ''} ${items[0].rarity}` : items.length ? `${items.length} cards` : '',
        screens.length ? `${screens.length === 1 ? 'a' : screens.length} loading screen${screens.length === 1 ? '' : 's'}` : ''].filter(Boolean);
      what = `pulled ${got.join(' and ') || 'something'} from ${p.packs > 1 ? `${p.packs} packs` : 'a pack'}`;
    }
    return `<article class="feed-post${pinned ? ' feed-pinned' : ''}${p.pinned ? ' feed-pin-top' : ''}" data-post="${esc(p.id)}" data-account="${esc(p.account)}" style="--rarity:${rarity}">
      ${p.pinned ? '<p class="feed-pin-badge">Pinned by Fav</p>' : ''}
      <header>${who(p.account)} ${context(p.account, what)} <a class="feed-permalink" href="${postLink(p.id)}">${when(p.at)}</a>${toolsHtml(p)}</header>
      <div class="feed-media-wrap${p.kind === 'card' ? ' feed-card-wrap' : ''}"><div class="feed-media${p.kind === 'card' ? ' feed-card' : ''}">${media}</div>${appFeed ? '' : reactionControlHtml(p)}</div>
      ${p.kind === 'card' ? `<div class="feed-card-rating" data-rate-post="${esc(p.id)}"></div>` : ''}
      ${actionsHtml(p)}
      <div class="feed-comments">${commentsHtml(p)}</div>
      <p class="feed-error" role="status" aria-live="polite"></p>
    </article>`;
  }

  // Rating a card post (parts/card-rating.js): the Worker rates the card's current look, so only a
  // post that still shows that look gets the buttons; an older look says it was replaced.
  const ratingsOf = new Map();
  const gameWatch = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    gameWatch.disconnect();
    loadMatches().then(() => list.querySelectorAll('[data-game-wait]').forEach((el) => { el.outerHTML = gameHtml(posts.get(el.closest('[data-post]').dataset.post)); }))
      .catch(() => list.querySelectorAll('[data-game-wait]').forEach((el) => { el.textContent = 'This game could not load.'; delete el.dataset.gameWait; }));
  }, { rootMargin: '600px' });
  const watchGames = () => { if (!matches) list.querySelectorAll('[data-game-wait]').forEach((el) => gameWatch.observe(el)); };
  // Names the Worker doesn't have come from OpenDota, which can be slow, so posts show first. The ones
  // naming a player whose name turns up are drawn again, unless you're writing in them.
  const asked = new Set();
  async function lateNames(batch) {
    const want = [...new Set(batch.flatMap((p) => [p.account, ...(p.comments ?? []).map((c) => c.account)]).map(String))]
      .filter((a) => !asked.has(a) && !roster.has(a) && !commonName(a) && !readableName(nicknames[a]) && !strangers.has(a));
    if (!want.length) return;
    want.forEach((a) => asked.add(a));
    const late = await strangerNames(want).catch(() => new Map());
    if (!late.size || !body.isConnected || body._feedToken !== token) return;
    for (const [a, n] of late) strangers.set(a, n);
    for (const el of list.querySelectorAll('[data-post]')) {
      const p = posts.get(el.dataset.post);
      if (!p || ![p.account, ...(p.comments ?? []).map((c) => c.account)].some((a) => late.has(String(a)))) continue;
      if (el.contains(document.activeElement) || [...el.querySelectorAll('.feed-reply input')].some((i) => i.value)) continue;
      const thread = el.querySelector('.app-feed-thread');
      const replacement = document.createElement('template');
      replacement.innerHTML = postHtml(p, el.classList.contains('feed-pinned'));
      if (thread) {
        replacement.content.querySelector('.app-feed-thread').open = thread.open;
        replacement.content.querySelector('[data-thread-toggle]').setAttribute('aria-expanded', String(thread.open));
      }
      el.replaceWith(replacement.content);
    }
    mountPosts();
  }
  let myVotes = null;
  // Wrapped card posts: the poster's own card, drawn live like a profile pin (pages/wrapped.js
  // pinnedCardHtml, loaded on first need). Another season's card or one they no longer have says so.
  function mountWrappedCards() {
    const boxes = [...list.querySelectorAll('.feed-wrapped:not([data-drawn])')];
    if (!boxes.length) return;
    for (const b of boxes) b.dataset.drawn = '1';
    import('../pages/wrapped.js').then((m) => Promise.all(boxes.map(async (b) => {
      const html = await m.pinnedCardHtml(JSON.parse(b.dataset.wrapped), b.dataset.account).catch(() => '');
      b.innerHTML = html || '<p class="feed-wrapped-missing">This Wrapped card isn’t available now.</p>';
    }))).catch(() => { for (const b of boxes) b.innerHTML = '<p class="feed-wrapped-missing">Wrapped could not load.</p>'; });
  }
  async function mountCardRatings() {
    const slots = [...list.querySelectorAll('.feed-card-rating[data-rate-post]:not([data-mounted])')];
    if (!slots.length) return;
    slots.forEach((el) => { el.dataset.mounted = ''; });
    myVotes ??= me == null ? Promise.resolve({}) : myCardVotes().catch(() => ({}));
    const votes = await myVotes;
    await Promise.all(slots.map(async (el) => {
      const p = posts.get(el.dataset.ratePost);
      if (!p) return;
      if (!ratingsOf.has(p.account)) ratingsOf.set(p.account, cardRatings(p.account).catch(() => null));
      const r = (await ratingsOf.get(p.account))?.[p.slot];
      if (!el.isConnected) return;
      if (r && r.key === designKey(p.design)) mountRating(el, p.account, r, { viewer: me, votes, onVote: (next) => Object.assign(r, next) });
      else if (r !== undefined) el.innerHTML = '<p class="feed-card-rating-old">This look has since been replaced, so it can\'t be rated.</p>';
    }));
  }

  const mine = account != null && account === me;
  // A Create action has its own Back destination. It doesn't need to load posts
  // or rebuild the surrounding audience controls before accepting a draft.
  if (appFeed && intent) {
    const game = intent === 'game';
    body.classList.add('feed-body');
    body.innerHTML = `<aside class="feed-side feed-creation"><h2>${game ? 'Highlight a game' : 'New post'}</h2>
      ${me != null ? composerHtml() : `<p>${game ? 'Choose one of your league matches and share it with the league.' : 'Share a photo, a clip, a poll or a message with the league.'} You can review your post before publishing.</p>
      <button type="button" class="app-feed-compose" data-signin>Sign in with Steam</button>
      <button type="button" class="link-btn" data-compose-cancel>Cancel</button>`}</aside>`;
    const form = body.querySelector('.feed-compose');
    if (form) {
      wireComposer(form, { loadMatches, me, badgesHtml, mentions: directory, intent, game: game ? params.get('game') : null,
        onPosted: (p) => navigate(postLink(p.id), { replace: true }) });
      if (!game) form.elements.namedItem('text').focus({ preventScroll: true });
    } else {
      body.querySelector('[data-signin]').onclick = signIn;
      body.querySelector('[data-compose-cancel]').onclick = () => history.state?.from ? history.back() : navigate('#/gallery/feed', { replace: true });
    }
    return;
  }
  // The post box and the filters share the sticky right-hand column (.feed-side).
  const composeHtml = account != null ? '' : me != null ? composerHtml()
    : appFeed ? '<button type="button" class="app-feed-compose" data-signin>Sign in with Steam to post</button>'
      : '<p class="feed-compose-signin"><button type="button" class="linkish" data-signin>Sign in with Steam</button> to post screenshots, clips and your best games.</p>';
  body.innerHTML = `${account == null ? ''
    : `<div class="feed-head"><h3>${mine ? 'Your posts' : `${esc(nameOf(account))}'s posts`}</h3><p><a href="#/gallery/feed${mine ? '?compose=post' : ''}">${mine ? 'Write a post' : 'View the league Feed'}</a></p>${me != null && !mine ? `<p class="feed-profile-actions">${followBtn(account)} ${blockBtn(account)}</p>` : ''}</div>
    ${mine ? autoFormHtml(feedAutoOf(session)) : ''}`}
    <div class="feed-hidden"></div>${admin ? `<div class="feed-bans"></div>
    <dialog class="feed-ban-dialog" aria-label="Ban a player"><form method="dialog">
      <h4>Ban <span></span></h4>
      <fieldset><legend>Stop them</legend>${BAN_SCOPES.map((k) => `<label><input type="checkbox" name="${k}"> ${{ post: 'Posting', comment: 'Commenting', react: 'Reacting' }[k]}</label>`).join('')}</fieldset>
      <label>For <input name="days" type="number" min="1" max="365" step="1" placeholder="until lifted"> days</label>
      <p class="feed-ban-note" role="alert"></p>
      <div class="feed-ban-buttons"><button value="cancel" formnovalidate>Cancel</button><button value="ban" class="feed-ban-go">Ban</button></div>
    </form></dialog>` : ''}
    <aside class="feed-side"${focus ? ' hidden' : ''}>${focus ? '' : composeHtml}${mine ? '<button type="button" class="feed-pack-history-btn" data-pack-history aria-pressed="false">Pack history</button>' : ''}${viewBarHtml(view, scoped)}</aside>${PAINT_FILTER}
    ${focus ? '<a class="feed-return" href="#/gallery/feed">← All posts</a>' : appFeed ? '<button type="button" class="feed-fresh" hidden></button>' : ''}<div class="feed-list"></div><div class="feed-more" aria-live="polite"></div>
    <dialog class="feed-zoom" aria-label="Image"><form method="dialog"><button aria-label="Close">×</button></form><img alt=""></dialog>`;
  body.classList.add('feed-body');
  const list = body.querySelector('.feed-list'), moreBox = body.querySelector('.feed-more');
  // Your auto-post settings save as soon as a box changes (lib/feed.js setFeedAuto).
  const autoForm = body.querySelector('.feed-auto');
  if (autoForm) autoForm.onchange = async () => {
    const f = autoForm.elements, note = autoForm.querySelector('.feed-auto-note');
    const settings = { cards: f.namedItem('cards').checked, screens: f.namedItem('screens').checked, rarities: PULL_RARITIES.filter((r) => f.namedItem(`rarity-${r}`).checked) };
    note.textContent = 'Saving…';
    try { await saveFeedAuto(action, settings); note.textContent = 'Saved. New posts follow these settings.'; }
    catch (err) {
      const auto = feedAutoOf(collectionState());
      f.namedItem('cards').checked = auto.cards; f.namedItem('screens').checked = auto.screens;
      for (const r of PULL_RARITIES) f.namedItem(`rarity-${r}`).checked = auto.rarities.includes(r);
      note.textContent = err.message;
    }
  };
  const composer = body.querySelector('.feed-compose');
  if (composer) wireComposer(composer, { loadMatches, me, badgesHtml, mentions: directory, intent, game: intent === 'game' ? params.get('game') : null, onPosted: (p, state) => {
    if (appFeed) return navigate(postLink(p.id));
    if (!(me in nicknames)) nicknames[me] = shownNickname(state);
    posts.set(p.id, p);
    list.insertAdjacentHTML('afterbegin', postHtml(p));
    foldComposer?.();
    mountPosts();
    moreBox.querySelector('p:only-child')?.remove();
  } });
  const foldComposer = appFeed && composer ? compactComposer(composer) : null;
  // oldest pages Newest by time; served pages Top and Trending by how many posts came so far.
  let oldest = Infinity, served = 0, more = false, loading = false, viewToken = 0;
  const fresh = body.querySelector('.feed-fresh');
  const pageKey = () => JSON.stringify([viewKey, feedArgs()]);
  let depth = 1;
  const rememberDepth = () => { if (fresh) homeDepth = { key: pageKey(), pages: depth }; };
  const newestAt = (batch) => Math.max(0, ...batch.filter((p) => !p.pinned).map((p) => p.at));
  let latest = newestAt(first.posts);
  // The players you blocked, each with an Unblock button to bring them back.
  const hiddenBox = body.querySelector('.feed-hidden');
  const drawHidden = () => {
    hiddenBox.innerHTML = blocked.size ? `<details><summary>${blocked.size} blocked player${blocked.size === 1 ? '' : 's'} hidden from you</summary><ul>${[...blocked].map((a) => `<li>${who(a)} <button type="button" class="link-btn" data-unblock="${esc(a)}">Unblock</button></li>`).join('')}</ul></details>` : '';
  };
  drawHidden();
  // Fav: who is banned from the Feed and from what, with Change and Unban.
  const bansBox = body.querySelector('.feed-bans');
  let bans = {};
  const scopeText = (b) => banScope(b).length === BAN_SCOPES.length ? 'everything' : banScope(b).map((k) => BAN_LABELS[k]).join(' and ');
  const drawBans = async () => {
    if (!bansBox) return;
    let data;
    try { data = await action('feed-bans'); } catch (e) { bansBox.innerHTML = `<p>${esc(e.message)}</p>`; return; }
    Object.assign(nicknames, Object.fromEntries(Object.entries(data.nicknames ?? {}).filter(([, v]) => v)));
    bans = data.bans ?? {};
    const rows = Object.entries(bans).filter(([, b]) => b.until == null || b.until > Date.now());
    bansBox.innerHTML = rows.length ? `<details><summary>${rows.length} player${rows.length === 1 ? '' : 's'} banned in the Feed</summary><ul>${rows.map(([a, b]) => `<li>${who(a)} <small>from ${scopeText(b)} · ${b.until ? `until ${new Date(b.until).toLocaleDateString()}` : 'until lifted'}</small> <button type="button" class="link-btn" data-ban="${esc(a)}">Change</button> <button type="button" class="link-btn" data-unban="${esc(a)}">Unban</button></li>`).join('')}</ul></details>` : '';
  };
  // The ban form: what to stop them doing (ticked from their current ban, plus posting or
  // commenting when opened from a post or a comment) and for how many days.
  const banDialog = body.querySelector('.feed-ban-dialog');
  const openBan = (target, from) => {
    const form = banDialog.querySelector('form'), f = form.elements, now = bans[target], live = now && (now.until == null || now.until > Date.now());
    banDialog.querySelector('h4 span').textContent = nameOf(target);
    for (const k of BAN_SCOPES) f.namedItem(k).checked = live ? banScope(now).includes(k) || k === from : k === from;
    f.namedItem('days').value = live && now.until ? Math.max(1, Math.ceil((now.until - Date.now()) / 86400000)) : '';
    banDialog.querySelector('.feed-ban-note').textContent = '';
    form.onsubmit = async (e) => {
      if (e.submitter?.value !== 'ban') return;
      e.preventDefault();
      const note = banDialog.querySelector('.feed-ban-note'), scope = BAN_SCOPES.filter((k) => f.namedItem(k).checked);
      const days = f.namedItem('days').value.trim() ? Number(f.namedItem('days').value) : null;
      if (!scope.length) { note.textContent = 'Tick at least one.'; return; }
      if (days != null && !(Number.isInteger(days) && days >= 1 && days <= 365)) { note.textContent = 'Enter 1 to 365 days, or leave it empty.'; return; }
      note.textContent = 'Saving…';
      try { await action('ban', { target, banned: true, days, scope }); } catch (err) { note.textContent = err.message; return; }
      banDialog.close(); drawBans();
    };
    banDialog.showModal();
  };
  drawBans();
  function add(batch, pinned = false) {
    // Fav's pinned post leads the first page but isn't part of the paging.
    if (!pinned) served += batch.filter((p) => !p.pinned).length;
    for (const p of batch) {
      if (!pinned && !p.pinned) oldest = Math.min(oldest, p.at);
      if (blocked.has(String(p.account))) continue;
      if (posts.has(p.id) && !pinned) continue;
      posts.set(p.id, p);
      list.insertAdjacentHTML(pinned ? 'afterbegin' : 'beforeend', postHtml(p, pinned));
    }
    wirePlayerCards(list, { openOnCard: true });
    mountPosts();
    lateNames(batch);
  }
  // Everything a newly drawn post needs after its HTML is in.
  function mountPosts() {
    for (const thread of list.querySelectorAll('.app-feed-thread')) {
      thread.ontoggle = () => thread.closest('[data-post]')?.querySelector('[data-thread-toggle]')?.setAttribute('aria-expanded', String(thread.open));
    }
    mountWrappedCards();
    list.querySelectorAll('.feed-card').forEach(fitDesignCards);
    mountCardRatings();
    fitAllReacts();
    watchGames();
  }
  const drawMore = () => {
    if (more) moreBox.innerHTML = '<button type="button" data-more>Load more</button>';
    else if (posts.size) moreBox.innerHTML = `<p>${view.sort === 'new' ? 'You reached the start of the feed.' : 'That is every post.'}</p>`;
    else if (activeFeedFilters(view).length) moreBox.innerHTML = `<p>No posts match these filters.${appFeed ? ' <button type="button" data-feed-clear>Clear filters</button>' : ''}</p>`;
    else if (view.scope === 'following' && scoped) moreBox.innerHTML = `<p>${following.size ? 'No posts from the players you follow yet.' : 'You are not following anyone yet.'} Follow players from their posts, comments or profile, or switch to Everyone.</p>`;
    else moreBox.innerHTML = account != null ? '<p>No posts yet.</p>' : '<p>Nothing here yet. Write the first post, save a card design or open a pack.</p>';
  };
  async function loadMore() {
    if (loading || !more) return;
    loading = true; moreBox.innerHTML = '<p>Loading…</p>';
    const mark = viewToken;
    try {
      const page = await feedPosts(feedArgs(view.sort === 'new' ? { before: Number.isFinite(oldest) ? oldest : null } : { offset: served }));
      if (mark !== viewToken || !body.isConnected || body._feedToken !== token) return;
      Object.assign(nicknames, page.nicknames); more = page.more; add(page.posts);
      depth++; rememberDepth();
    }
    catch (e) { if (mark === viewToken) { moreBox.innerHTML = loadError(e, 'more'); loading = false; } return; }
    loading = false; drawMore();
  }
  // A new filter or sort starts the list again from its first page.
  async function changeView() {
    const mark = ++viewToken; saveView();
    if (fresh) fresh.hidden = true;
    depth = 1; rememberDepth();
    body.querySelectorAll('[data-feed-scope]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.feedScope === view.scope)));
    body.querySelectorAll('[data-feed-sort]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.feedSort === view.sort)));
    body.querySelector('.feed-view-range').hidden = view.sort !== 'top';
    syncFilters?.();
    list.innerHTML = ''; posts.clear(); oldest = Infinity; served = 0; more = false; loading = true;
    moreBox.innerHTML = '<p>Loading…</p>';
    try {
      const page = await feedPosts(feedArgs());
      if (mark !== viewToken || !body.isConnected || body._feedToken !== token) return;
      latest = newestAt(page.posts);
      Object.assign(nicknames, page.nicknames); more = page.more; add(page.posts);
    } catch (e) { if (mark === viewToken) { moreBox.innerHTML = loadError(e, 'view'); loading = false; } return; }
    loading = false; drawMore();
  }
  const syncFilters = appFeed ? mountFeedFilters(body, view, changeView) : null;
  if (!appFeed) {
    body.querySelectorAll('.feed-view [data-feed-pick]').forEach((box) => {
      box.onchange = () => { view[box.dataset.feedPick] = [...box.querySelectorAll('input:checked')].map((i) => i.value); changeView(); };
    });
    body.querySelector('.feed-view select[name=range]').onchange = (e) => { view.range = e.target.value; changeView(); };
  }
  // Your own feed's Pack history: every pack you've opened, duplicates too, in place of the posts
  // (lib/feed.js packHistory). Only you can see it; pressing it again brings the posts back.
  const packHistoryHtml = (packs) => `<p class="feed-pack-count">${packs.length} pack${packs.length === 1 ? '' : 's'} opened</p>${packs.map((p) => {
    const items = p.rewards.map((r) => {
      if (String(r.key).startsWith('arcana:')) return `<li style="--rarity:#ff5ab4"><span></span><span><strong>Arcana card</strong><small>arcana · ${r.key === 'arcana:owed' ? 'arrives on release' : 'new'}</small></span></li>`;
      const i = itemByKey(r.key);
      return i ? `<li style="--rarity:${colors[i.rarity]}">${swatch(i, nameOf(me))}<span><strong>${esc(i.name)}</strong><small>${esc(kindOf(i))} · ${r.duplicate ? 'duplicate' : 'new'}</small></span></li>`
        : `<li style="--rarity:${colors.common}"><span></span><span><strong>New item</strong><small>Refresh the page to see it</small></span></li>`;
    }).join('');
    const screens = p.screens.map(screenArt).filter(Boolean).map((sc) => `<li class="feed-pull-screen" style="--rarity:${SCREEN_COLOR}"><img src="${esc(sc.src)}" alt="" loading="lazy" decoding="async"><span><strong>${esc(sc.label)}</strong><small>loading screen</small></span></li>`).join('');
    return `<section class="feed-pack-history"><header><strong>${esc(p.pack ? packName(p.pack) : 'Pack')}</strong>${p.at ? when(p.at) : '<small>Date not recorded</small>'}</header><ul class="feed-pulls">${items}${screens}</ul></section>`;
  }).join('')}`;
  const historyBtn = body.querySelector('[data-pack-history]');
  if (historyBtn) historyBtn.onclick = async () => {
    const on = historyBtn.getAttribute('aria-pressed') !== 'true';
    historyBtn.setAttribute('aria-pressed', String(on));
    body.querySelector('.feed-view').hidden = on;
    if (!on) { changeView(); return; }
    const mark = ++viewToken; more = false; loading = false; posts.clear();
    list.innerHTML = ''; moreBox.innerHTML = '<p>Loading…</p>';
    try {
      const packs = await myPackHistory();
      if (mark !== viewToken || !body.isConnected) return;
      list.innerHTML = packHistoryHtml(packs);
      moreBox.innerHTML = packs.length ? '<p>That is every pack you have opened.</p>' : '<p>You have not opened a pack yet.</p>';
    } catch (e) { if (mark === viewToken) moreBox.innerHTML = `<p>${esc(e.message)}</p>`; }
  };
  if (focus) {
    add([first.posts[0]], true);
    const article = list.querySelector('.feed-pinned');
    if (targetComment) {
      const reply = article.querySelector(`[data-comment="${CSS.escape(targetComment)}"]`);
      if (reply && !reply.querySelector(':scope > .feed-comment-removed')) {
        reply.classList.add('feed-target'); reply.tabIndex = -1;
        requestAnimationFrame(() => {
          if (!reply.isConnected) return;
          reply.focus({ preventScroll: true });
          reply.scrollIntoView({ block: 'center' });
        });
      } else {
        article.querySelector('.feed-threads').insertAdjacentHTML('beforebegin', '<p role="status">This reply is unavailable. You can still read the conversation.</p>');
      }
    }
  } else {
    more = first.more; add(first.posts); drawMore();
  }
  // Scrolling near the end loads the next page; the button is there for when it doesn't.
  const watch = new IntersectionObserver((entries) => { if (!body.contains(moreBox)) watch.disconnect(); else if (entries.some((e) => e.isIntersecting)) loadMore(); }, { rootMargin: '400px' });
  if (!focus) {
    const previous = fresh && !intent && homeDepth.key === pageKey() ? homeDepth.pages : 1;
    const target = history.state?.postAnchor?.id;
    const restore = async () => {
      while (more && depth < previous && !viewToken && (!target || !posts.has(target))) {
        const before = depth;
        await loadMore();
        if (before === depth) break; // a failed request stays retryable
      }
      if (body.isConnected && body._feedToken === token) watch.observe(moreBox);
    };
    restore();
  }
  if (fresh) {
    fresh.onclick = async () => { await changeView(); list.scrollIntoView({ block: 'start' }); };
    // Check one page, only when Home is visible. Never re-order a moving list.
    const check = async () => {
      if (!fresh.isConnected || body._feedToken !== token) return;
      const mark = viewToken;
      if (!document.hidden && !loading) {
        try {
          const page = await feedPosts(feedArgs({ sort: 'new' }));
          if (mark === viewToken && fresh.isConnected && body._feedToken === token) {
            const count = page.posts.filter((p) => p.at > latest && !p.pinned && !posts.has(p.id) && !blocked.has(String(p.account))).length;
            fresh.hidden = !count;
            if (count) fresh.textContent = `${count}${page.more && count === page.posts.length ? '+' : ''} new post${count === 1 ? '' : 's'} ↑`;
          }
        } catch { /* the displayed page remains usable offline */ }
      }
      if (fresh.isConnected && body._feedToken === token) setTimeout(check, 60000);
    };
    setTimeout(check, 60000);
  }

  const fail = (article, msg) => { article.querySelector('.feed-error').textContent = msg; };
  const closePickers = (except = null) => body.querySelectorAll('.feed-react-picker:not([hidden])').forEach((picker) => {
    if (picker === except) return;
    picker.hidden = true;
    picker.removeAttribute('style');
    picker.replaceChildren(); // don't keep 100 animated GIFs alive for every post
    picker.previousElementSibling?.setAttribute('aria-expanded', 'false');
  });
  const closeSuggestions = (except = null) => body.querySelectorAll('.feed-emote-suggest:not([hidden])').forEach((box) => {
    if (box === except) return;
    box.hidden = true;
    box.previousElementSibling?.setAttribute('aria-expanded', 'false');
  });
  const drawSuggestions = (input) => {
    const box = input.nextElementSibling;
    const completion = emoticonCompletion(input.value, input.selectionStart ?? input.value.length);
    input._emoteCompletion = completion;
    if (!completion) { box.hidden = true; input.setAttribute('aria-expanded', 'false'); return; }
    box.innerHTML = completion.matches.map((name, i) => `<button type="button" role="option" data-emote-code="${name}" aria-selected="${i === 0}"><img src="${dotaEmoticonSrc(name)}" alt="" loading="lazy"><span>:${name}:</span></button>`).join('');
    box.dataset.active = '0';
    closeSuggestions(box);
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };
  const chooseSuggestion = (input, name) => {
    if (!input._emoteCompletion) return;
    const next = insertEmoticon(input.value, input._emoteCompletion, name);
    input.value = next.value;
    input.setSelectionRange(next.caret, next.caret);
    input.focus();
    drawSuggestions(input);
  };
  // The post, and the comment when the element sits in one.
  const targetOf = (el) => {
    const p = posts.get(el.closest('[data-post]').dataset.post), cid = el.closest('[data-comment]')?.dataset.comment;
    return { p, c: cid == null ? null : p.comments.find((x) => x.id === cid) ?? null };
  };
  const openPicker = (button) => {
    const picker = button.nextElementSibling, { p, c } = targetOf(button), tally = c ? reactionTally(c.reactions) : p.reactions;
    closePickers(picker);
    if (!picker.childElementCount) picker.innerHTML = REACTIONS.map((e) => reactionButton(e, tally[e] ?? [], 'feed-react-choice')).join('');
    picker.hidden = false; button.setAttribute('aria-expanded', 'true');
    placePicker(button, picker);
    picker.querySelector('button')?.focus({ preventScroll: true });
  };
  // Posts clip what spills out of them, so an open picker is fixed to the screen instead: above
  // its button, or below when there's more room there, kept inside the window. Measured at 0,0
  // first in case an ancestor makes the fixed box relative to itself.
  const placePicker = (button, picker) => {
    const edge = 8, gap = 6;
    Object.assign(picker.style, { position: 'fixed', top: '0px', left: '0px', right: 'auto', bottom: 'auto', animation: 'none', maxHeight: '' });
    const origin = picker.getBoundingClientRect(), b = button.getBoundingClientRect();
    const roomAbove = b.top - gap - edge, roomBelow = innerHeight - b.bottom - gap - edge;
    const above = origin.height <= roomAbove || roomAbove >= roomBelow, h = Math.min(origin.height, Math.max(80, above ? roomAbove : roomBelow));
    const left = Math.min(Math.max(edge, b.right - origin.width), innerWidth - edge - origin.width);
    Object.assign(picker.style, { maxHeight: `${h}px`, top: `${(above ? b.top - gap - h : b.bottom + gap) - origin.top}px`, left: `${left - origin.left}px`, animation: '' });
  };
  // A fixed picker would float while the page scrolls under it, so scrolling closes it.
  const onScroll = (e) => {
    if (!body.isConnected) return body._feedScroll?.();
    if (!e.target?.closest?.('.feed-react-picker')) closePickers();
  };
  body._feedScroll?.(); // a redraw of the same Feed replaces the last listeners
  addEventListener('scroll', onScroll, { capture: true, passive: true });
  const onResize = (e) => { onScroll(e); if (body.isConnected) fitAllReacts(); };
  addEventListener('resize', onResize);
  body._feedScroll = () => { removeEventListener('scroll', onScroll, true); removeEventListener('resize', onResize); body._feedScroll = null; };
  const refresh = (id, part) => body.querySelectorAll(`[data-post="${CSS.escape(id)}"]`).forEach((article) => {
    const p = posts.get(id);
    if (part === 'reacts') {
      const box = article.querySelector('.feed-reacts');
      box.innerHTML = reactsHtml(p); fitReacts(box);
      article.querySelector('.feed-react-control:not(.feed-comment-react)').outerHTML = reactionControlHtml(p);
    } else if (part === 'comments') {
      article.querySelector('.feed-threads').innerHTML = threadsHtml(p);
      if (appFeed) article.querySelector('.app-feed-thread summary').innerHTML = commentSummary(p);
    } else {
      // One comment's reaction button, so drafts in the reply boxes stay put.
      const c = p.comments.find((x) => x.id === part);
      const line = c && article.querySelector(`[data-comment="${CSS.escape(part)}"] > .feed-comment > .feed-comment-react`);
      if (line) line.outerHTML = commentReactHtml(p, c);
    }
  });
  const signInFor = (article, comment) => {
    if (!appFeed) return signIn();
    const route = article ? postLink(article.dataset.post, comment) : '#/gallery/feed?compose=post';
    startSteamSignIn(route);
  };
  const reactTo = async (article, emoji, comment = null) => {
    if (me == null) return signInFor(article, comment);
    const id = article.dataset.post, p = posts.get(id);
    fail(article, '');
    if (comment != null) {
      try { p.comments = (await action('comment-react', { post: id, comment, emoji })).comments; lastReaction.set(`${id} ${comment}`, emoji); } catch (err) { fail(article, err.message); }
      return refresh(id, comment);
    }
    try { p.reactions = (await action('react', { post: id, emoji })).reactions; lastReaction.set(id, emoji); } catch (err) { fail(article, err.message); }
    refresh(id, 'reacts');
  };
  let holdTimer = null;
  const cancelHold = () => { if (holdTimer) clearTimeout(holdTimer); holdTimer = null; };
  body.onpointerdown = (e) => {
    const button = e.target.closest('[data-react-main]'); if (!button) return;
    cancelHold();
    holdTimer = setTimeout(() => { button.dataset.held = 'true'; openPicker(button); holdTimer = null; }, 380);
  };
  body.onpointerup = cancelHold;
  body.onpointercancel = cancelHold;
  body.oncontextmenu = (e) => {
    const button = e.target.closest('[data-react-main]'); if (!button) return;
    e.preventDefault(); cancelHold(); button.dataset.held = 'true'; openPicker(button);
  };
  body.onkeydown = (e) => {
    const input = e.target.closest('.feed-reply input[name="text"]');
    if (input) {
      const box = input.nextElementSibling, choices = [...box.querySelectorAll('[data-emote-code]')];
      if (!box.hidden && choices.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        const step = e.key === 'ArrowDown' ? 1 : -1;
        const active = (Number(box.dataset.active) + step + choices.length) % choices.length;
        box.dataset.active = String(active);
        choices.forEach((choice, i) => choice.setAttribute('aria-selected', String(i === active)));
        choices[active].scrollIntoView({ block: 'nearest' });
        return;
      }
      if (!box.hidden && choices.length && ['Enter', 'Tab'].includes(e.key)) {
        e.preventDefault();
        chooseSuggestion(input, choices[Number(box.dataset.active) || 0].dataset.emoteCode);
        return;
      }
      if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); box.hidden = true; input.setAttribute('aria-expanded', 'false'); return; }
    }
    const button = e.target.closest('[data-react-main]');
    if (button && ['ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); openPicker(button); }
    if (e.key === 'Escape') { closePickers(); button?.focus(); }
  };
  // The @ suggestions join each comment box the first time it's used.
  // drawFeed reuses this body, so drop the last render's listener first; otherwise one more stacks
  // up (holding that whole render) on every redraw, and the oldest directory wins.
  if (body._feedFocusIn) body.removeEventListener('focusin', body._feedFocusIn);
  body._feedFocusIn = (e) => {
    const input = e.target.closest('.feed-reply input[name="text"]');
    if (input) wireMentions(input, directory);
  };
  body.addEventListener('focusin', body._feedFocusIn);
  body.oninput = (e) => {
    const input = e.target.closest('.feed-reply input[name="text"]');
    if (input) drawSuggestions(input);
  };
  body.onclick = async (e) => {
    const suggestion = e.target.closest('[data-emote-code]');
    if (suggestion) {
      const input = suggestion.closest('.feed-reply-compose').querySelector('input');
      chooseSuggestion(input, suggestion.dataset.emoteCode);
      return;
    }
    if (!e.target.closest('.feed-reply-compose')) closeSuggestions();
    if (!e.target.closest('.feed-react-control')) closePickers();
    if (!e.target.closest('.feed-comment-more')) body.querySelectorAll('.feed-more-menu:not([hidden])').forEach((m) => { m.hidden = true; m.previousElementSibling.setAttribute('aria-expanded', 'false'); });
    if (e.target.closest('[data-more], [data-feed-retry="more"]')) return loadMore();
    if (e.target.closest('[data-feed-retry="view"]')) return changeView();
    if (e.target.closest('[data-feed-clear]')) {
      Object.assign(view, { type: [], exclude: [], range: 'all' });
      return changeView();
    }
    const scopeBtn = e.target.closest('[data-feed-scope]');
    if (scopeBtn) { explicitScope = scopeBtn.dataset.feedScope; if (view.scope !== explicitScope) { view.scope = explicitScope; changeView(); } else saveView(); return; }
    const sortBtn = e.target.closest('[data-feed-sort]');
    if (sortBtn) { if (view.sort !== sortBtn.dataset.feedSort) { view.sort = sortBtn.dataset.feedSort; changeView(); } return; }
    const reactsMore = e.target.closest('[data-reacts-more]');
    if (reactsMore) { const box = reactsMore.parentElement; box.dataset.open = 'true'; return fitReacts(box); }
    if (e.target.closest('[data-signin]')) return signInFor(e.target.closest('[data-post]'));
    if (e.target.closest('[data-thread-toggle]')) {
      const thread = e.target.closest('[data-post]').querySelector('.app-feed-thread');
      thread.open = !thread.open;
      if (thread.open) (thread.querySelector('.feed-reply input') ?? thread.querySelector('[data-signin]'))?.focus();
      return;
    }
    const share = e.target.closest('[data-share-post]'), report = e.target.closest('[data-report]');
    if (share || report) {
      const article = e.target.closest('[data-post]');
      const comment = e.target.closest('[data-comment]')?.dataset.comment;
      const url = new URL('/' + postLink(article.dataset.post, comment), location.origin).href;
      if (report) {
        const { reportContent } = await import('./social-settings.js');
        return reportContent({ url, comment });
      }
      try {
        if (navigator.share) await navigator.share({ url });
        else { await navigator.clipboard.writeText(url); fail(article, 'Link copied.'); }
      } catch (err) {
        if (err.name !== 'AbortError') prompt('Copy this link', url);
      }
      return;
    }
    const ban = e.target.closest('[data-ban]'), unban = e.target.closest('[data-unban]');
    if (ban) return openBan(ban.dataset.ban, ban.dataset.banFrom ?? null);
    if (unban) {
      try { await action('ban', { target: unban.dataset.unban, banned: false }); } catch (err) { bansBox.insertAdjacentHTML('beforeend', `<p>${esc(err.message)}</p>`); return; }
      return drawBans();
    }
    const toggle = e.target.closest('[data-follow-toggle]'), block = e.target.closest('[data-block]'), unblock = e.target.closest('[data-unblock]');
    if (toggle || block || unblock) {
      const btn = toggle ?? block ?? unblock, target = btn.dataset.followToggle ?? btn.dataset.block ?? btn.dataset.unblock;
      if (block && !confirm(`Block ${nameOf(target)}? Their posts and comments are hidden from you. You can unblock them from the Feed.`)) return;
      btn.disabled = true;
      try {
        if (toggle) await action('follow', { target, follow: !following.has(target) });
        else await action('block', { target, block: !!block });
      } catch (err) { btn.disabled = false; const a = e.target.closest('[data-post]'); if (a) fail(a, err.message); return; }
      btn.disabled = false;
      const st = collectionState();
      following.clear(); (st?.following ?? []).forEach((a) => following.add(a));
      blocked.clear(); (st?.blocked ?? []).forEach((a) => blocked.add(a));
      if (toggle) {
        const on = following.has(target);
        body.querySelectorAll(`[data-follow-toggle="${CSS.escape(target)}"]`).forEach((b) => { b.textContent = on ? 'Following' : 'Follow'; b.setAttribute('aria-pressed', String(on)); });
        return;
      }
      // Blocking or unblocking redraws so their posts and comments go or return in place.
      return drawFeed(body, { viewer, signIn, action, swatch, colors, typeLabel, ago, focus, account });
    }
    if (e.target.closest('a[href]')) { body.closest('dialog.collection-dialog')?.close(); return; }
    const zoom = e.target.closest('[data-zoom]');
    if (zoom) {
      const dialog = body.querySelector('.feed-zoom');
      dialog.querySelector('img').src = zoom.dataset.zoom; dialog.showModal(); return;
    }
    if (e.target.matches('.feed-zoom')) { e.target.close(); return; }
    const play = e.target.closest('[data-play-clip]');
    if (play) {
      play.outerHTML = `<div class="feed-clip feed-clip-live"><iframe src="${esc(play.dataset.playClip)}" title="Clip" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
      return;
    }
    const article = e.target.closest('[data-post]'); if (!article) return;
    const id = article.dataset.post, p = posts.get(id);
    fail(article, '');
    const pin = e.target.closest('[data-pin-post]');
    if (pin) {
      pin.disabled = true;
      try { await action('post-pin', { post: id, pinned: pin.dataset.pinPost === 'on' }); } catch (err) { pin.disabled = false; fail(article, err.message); return; }
      return changeView();
    }
    const notify = e.target.closest('[data-notify-post]');
    if (notify) {
      if (!confirm('Send this post to every player as a notification?')) return;
      notify.disabled = true;
      try {
        const r = await action('post-notify', { post: id });
        notify.textContent = `Sent${r?.sent != null ? ` (${r.sent})` : ''}`;
      } catch (err) { notify.disabled = false; fail(article, err.message); }
      return;
    }
    if (e.target.closest('[data-remove-post]')) {
      if (!confirm('Delete this post? Its images, reactions and comments go too.')) return;
      try {
        await action('post-delete', { post: id });
        posts.delete(id); article.remove();
        if (focus === id && body.isConnected) navigate('#/gallery/feed');
        else if (!posts.size) drawMore();
      } catch (err) { fail(article, err.message); }
      return;
    }
    const vote = e.target.closest('[data-poll-vote]');
    if (vote) {
      if (me == null) return signInFor(article);
      article.querySelectorAll('[data-poll-vote]').forEach((b) => { b.disabled = true; });
      try { p.poll = { ...p.poll, votes: (await action('poll-vote', { post: id, option: Number(vote.dataset.pollVote) })).votes }; } catch (err) { fail(article, err.message); }
      body.querySelectorAll(`[data-post="${CSS.escape(id)}"] .feed-poll`).forEach((box) => { box.outerHTML = pollHtml(p); });
      return;
    }
    const main = e.target.closest('[data-react-main]');
    if (main) {
      if (main.dataset.held) { delete main.dataset.held; return; }
      return reactTo(article, main.dataset.reactMain, main.closest('[data-comment]')?.dataset.comment);
    }
    const react = e.target.closest('[data-react]');
    if (react) {
      const comment = react.closest('[data-comment]')?.dataset.comment; // before closing empties the picker
      closePickers(); react.disabled = true;
      return reactTo(article, react.dataset.react, comment);
    }
    const unpick = e.target.closest('[data-unpick-reply]');
    if (unpick) return clearPicked(unpick.closest('.feed-reply'));
    // Reply opens a box under the thread; replying to a reply joins the same thread.
    const replyTo = e.target.closest('[data-reply-to]');
    if (replyTo) {
      const { c } = targetOf(replyTo), thread = replyTo.closest('.feed-threads > ol > li');
      if (!c || !thread) return;
      thread.querySelector(':scope > .feed-reply-thread')?.remove();
      thread.insertAdjacentHTML('beforeend', replyFormHtml(c));
      thread.querySelector(':scope > .feed-reply-thread input').focus();
      return;
    }
    if (e.target.closest('[data-collapse-comments]')) { expandedComments.delete(id); return refresh(id, 'comments'); }
    if (e.target.closest('[data-load-comments]')) { expandedComments.add(id); return refresh(id, 'comments'); }
    const more = e.target.closest('[data-comment-more]');
    if (more) {
      const menu = more.nextElementSibling, open = menu.hidden;
      article.querySelectorAll('.feed-more-menu').forEach((m) => { m.hidden = true; m.previousElementSibling.setAttribute('aria-expanded', 'false'); });
      menu.hidden = !open; more.setAttribute('aria-expanded', String(open));
      return;
    }
    const remove = e.target.closest('[data-remove]');
    if (remove) {
      remove.disabled = true;
      try { p.comments = (await action('comment-delete', { post: id, comment: remove.closest('[data-comment]').dataset.comment })).comments; } catch (err) { fail(article, err.message); }
      refresh(id, 'comments');
    }
  };
  // A comment's picked image or GIF, per form: { blob, url, draft }.
  const picked = new WeakMap();
  const clearPicked = (form) => {
    const pick = picked.get(form); if (pick) URL.revokeObjectURL(pick.url);
    picked.delete(form);
    const chip = form.querySelector('.feed-reply-picked'); if (chip) chip.hidden = true;
    form.elements.namedItem('image').value = '';
  };
  body.onchange = async (e) => {
    const file = e.target.closest('.feed-reply input[name="image"]'); if (!file) return;
    const form = file.closest('.feed-reply'), article = form.closest('[data-post]');
    const f = file.files[0]; if (!f) return;
    fail(article, '');
    try {
      const blob = await shrinkImage(f);
      const old = picked.get(form); if (old) URL.revokeObjectURL(old.url);
      const url = URL.createObjectURL(blob);
      picked.set(form, { blob, url, draft: {} });
      const chip = form.querySelector('.feed-reply-picked');
      chip.querySelector('img').src = url; chip.hidden = false;
    } catch (err) { file.value = ''; fail(article, err.message); }
  };
  body.onsubmit = async (e) => {
    const form = e.target.closest('.feed-reply'); if (!form) return;
    e.preventDefault();
    const article = form.closest('[data-post]'), id = article.dataset.post, input = form.elements.namedItem('text'), button = form.querySelector('button[type="submit"]');
    button.disabled = true; fail(article, '');
    try {
      const { text, pings } = mentionsOf(input), pick = picked.get(form);
      if (!pick && !text.trim()) throw new Error('Write a comment first.');
      const details = { post: id, text, ...(pings.length ? { mentions: pings } : {}), ...(form.dataset.reply ? { reply: form.dataset.reply } : {}) };
      const data = pick ? await createFeedComment(pick.draft, { ...details, image: await base64(pick.blob) }) : await action('comment', details);
      forgetMentions(input);
      if (pick) clearPicked(form);
      posts.get(id).comments = data.comments;
      expandedComments.add(id);
      if (me != null && !(me in nicknames)) nicknames[me] = shownNickname(data.state);
      if (!form.dataset.reply) { input.value = ''; button.disabled = false; }
      refresh(id, 'comments');
    } catch (err) { button.disabled = false; fail(article, err.message); }
  };
}

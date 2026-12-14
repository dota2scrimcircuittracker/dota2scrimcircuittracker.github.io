// Moving between voting matchups in the Arcana Cup: the view zooms out to the whole bracket, with
// the matchup you're leaving lit; the light hops to the next one and the view zooms in until its
// cards sit exactly where the voting stage shows them. So every matchup is a place on one map, not a
// separate page. Display only: it draws a copy of the page's bracket(s) in an overlay and removes it
// when done.
//
// What keeps it smooth: only the two matchups you move between are drawn as real cards (each is
// hundreds of nodes), the rest are their art and name; the page changes under the map before
// anything moves; and the whole flight is one animation, so nothing is measured or drawn during it.
import { fitDesignCards } from './player-card.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const EASE = 'cubic-bezier(.65,0,.35,1)';
const FADE = 140, OUT = 420, HOLD = 220, IN = 460;
// An animation can stall (a hidden tab pauses frames), so every step gives up waiting a little after it should have ended.
const done = (anim, ms) => Promise.race([anim.finished, wait(ms + 250)]);
const frames = () => Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), wait(120)]);
// Wait until the browser keeps up: three quick frames in a row, or `most` ms. The first switch has new
// cards to draw, and drawing them while the map stands still isn't seen; during the flight it is.
const settled = async (most) => {
  let last = performance.now(), calm = 0;
  for (const t0 = last; calm < 3 && last - t0 < most;) {
    await Promise.race([new Promise(requestAnimationFrame), wait(250)]);
    const now = performance.now(); calm = now - last < 30 ? calm + 1 : 0; last = now;
  }
};

// The voting stage's cards now: where the first one is, its width, the gaps and how many are in a row.
const stageBox = () => {
  const rs = [...document.querySelectorAll('.cup-stage .cup-match:not([hidden]) .cup-pair .ft-card')].map((c) => c.getBoundingClientRect());
  if (!rs.length) return null;
  const [a] = rs, next = rs[1], below = rs.find((r) => r.top > a.top + a.height / 2);
  const gap = next && next.top < a.top + a.height / 2 ? next.left - a.right : 0;
  return { x: a.left, y: a.top, w: a.width, gap, rowGap: below ? below.top - a.bottom : 0, row: rs.filter((r) => Math.abs(r.top - a.top) < a.height / 2).length };
};

// Resolves true when it played (calling swap() once, while the map covers the screen), false when
// it can't (no bracket or stage on the page, or either matchup isn't in the map); then swap() is not
// called. opts.cards(matchId) → the matchup's cards as HTML, or null while one is unknown;
// opts.thumbs(matchId) → the same as light pictures, for every other matchup; opts.title: the lane,
// shown in the map's headings. opts.voted: matchup ids you've voted in, drawn green on the map.
// A click or tap while it plays skips to the end.
export async function zoomBetween(fromId, toId, swap, { cards, thumbs, voted = [], title = '' } = {}) {
  const brackets = [...document.querySelectorAll('.cup .cup-bracket')], start = stageBox();
  if (!brackets.length || !start || !cards || !document.body.animate) return false;
  const overlay = document.createElement('div'), map = document.createElement('div');
  overlay.className = 'cup-zoom'; overlay.setAttribute('aria-hidden', 'true');
  const rows = innerWidth <= 900; // a group of four is two rows of two there, as on the stage
  map.className = `cup-zoom-map${rows ? ' cup-zoom-rows' : ''}`;
  map.innerHTML = brackets.map((b, i) => `<h5>${title ? title + ' · ' : ''}${i ? 'Losers bracket' : 'Winners bracket'}</h5>${b.outerHTML}`).join('');
  map.querySelectorAll('.cup-lines').forEach((x) => x.remove()); // measured for the page, not the map
  for (const slot of map.querySelectorAll('.cup-slot[data-thread]')) {
    const id = slot.dataset.thread, html = (id === fromId || id === toId ? cards : thumbs ?? cards)(id);
    if (!html) continue;
    const box = document.createElement('div');
    box.className = `cup-zoom-slot ${[...slot.classList].filter((c) => c !== 'cup-slot' && c !== 'cup-click').join(' ')}${voted.includes(id) ? ' cup-zoom-voted' : ''}`;
    box.dataset.thread = id; box.innerHTML = html;
    slot.replaceWith(box);
  }
  const slotOf = (id) => map.querySelector(`[data-thread="${CSS.escape(id)}"]`), from = slotOf(fromId), to = slotOf(toId);
  if (!from?.querySelector('.ft-card') || !to?.querySelector('.ft-card')) return false;
  let swapped = false, flight = null, skipped = false;
  const doSwap = () => { if (!swapped) { swapped = true; swap(); } };
  overlay.addEventListener('click', () => { skipped = true; flight?.finish(); });
  try {
    overlay.style.opacity = '0';
    overlay.append(map); document.body.append(overlay);
    fitDesignCards(map);
    map.querySelectorAll('svg').forEach((s) => s.pauseAnimations?.());
    // Lay a slot's cards out with the stage's gaps, scaled to the map, so they can land on it exactly.
    const match = (slot, stage) => {
      const list = [...slot.querySelectorAll('.cup-zoom-card')], w = list[0].offsetWidth, k = w / stage.w;
      list.forEach((c) => { c.style.flex = `0 0 ${w}px`; });
      slot.style.columnGap = `${stage.gap * k}px`; slot.style.rowGap = `${stage.rowGap * k}px`;
      if (stage.gap * k * (stage.row - 1) + w * stage.row > slot.clientWidth - 12) slot.style.width = `${stage.gap * k * (stage.row - 1) + w * stage.row + 18}px`;
    };
    // The map moved and sized so that a slot's first card covers the stage's.
    const over = (slot, stage) => {
      const o = map.getBoundingClientRect(), r = slot.querySelector('.ft-card').getBoundingClientRect(), k = o.width / map.offsetWidth, s = stage.w / (r.width / k);
      return `translate(${stage.x - ((r.left - o.left) / k) * s}px, ${stage.y - ((r.top - o.top) / k) * s}px) scale(${s})`;
    };
    match(from, start);
    from.classList.add('cup-zoom-hot');
    map.style.transform = over(from, start);
    await Promise.race([Promise.all([...map.querySelectorAll('img')].map((i) => i.decode?.().catch(() => {}))), wait(250)]);
    await frames();
    // Fade in on top of the same cards, then change the page underneath while nothing moves.
    const fadeIn = overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, fill: 'forwards' });
    await done(fadeIn, FADE);
    overlay.style.opacity = '1'; fadeIn.cancel();
    doSwap();
    await frames();
    const end = stageBox() ?? start;
    match(to, end);
    const first = over(from, start), last = over(to, end), W = map.offsetWidth, H = map.offsetHeight;
    // Zoomed out: the whole bracket, or on a phone (where that would be a speck) the two matchups and what's around them.
    const o = map.getBoundingClientRect(), k = o.width / W, ends = [from, to].map((s) => s.getBoundingClientRect());
    const l = (Math.min(...ends.map((r) => r.left)) - o.left) / k, r = (Math.max(...ends.map((r) => r.right)) - o.left) / k, t = (Math.min(...ends.map((r) => r.top)) - o.top) / k, b = (Math.max(...ends.map((r) => r.bottom)) - o.top) / k;
    const area = rows ? { x: (l + r) / 2, y: (t + b) / 2, w: (r - l) * 1.5, h: (b - t) * 1.15 } : { x: W / 2, y: H / 2, w: W, h: H };
    const fit = Math.min(rows ? 0.6 : 1, (innerWidth * 0.96) / area.w, (innerHeight * 0.92) / area.h), whole = `translate(${innerWidth / 2 - area.x * fit}px, ${innerHeight / 2 - area.y * fit}px) scale(${fit})`;
    map.style.transform = first;
    await settled(700);
    if (!skipped) {
      const all = OUT + HOLD + IN;
      flight = map.animate([
        { transform: first, easing: EASE }, { transform: whole, offset: OUT / all },
        { transform: whole, offset: (OUT + HOLD) / all, easing: EASE }, { transform: last },
      ], { duration: all, fill: 'forwards' });
      const hop = setTimeout(() => { from.classList.remove('cup-zoom-hot'); to.classList.add('cup-zoom-hot'); }, OUT + HOLD * 0.4);
      await done(flight, all);
      clearTimeout(hop);
    }
    from.classList.remove('cup-zoom-hot'); to.classList.add('cup-zoom-hot');
    map.style.transform = last;
    await done(overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, fill: 'forwards' }), FADE);
    return true;
  } catch { doSwap(); return true; } finally { overlay.remove(); }
}

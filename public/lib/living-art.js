// Backgrounds that move: layers drawn over a card's picture, inside .ft-art, so they follow its framing
// (position, zoom, turn and mirror) and leave the finish and border slots free. Keyed by art id; a background with
// no entry draws nothing. Styles and motion: living-art.css. Pausing off screen and while scrolling is the cards'
// own (lib/card-motion.js), so everything here is a CSS animation on opacity or transform.
//
// Kiretsu (scr:shadow-monarch, Rene's card). Behind the figure, through a cutout of the sky: stars, two cloud
// banks, and forked lightning with the sky lighting up. In front: the picture's own purple light swelling, a
// surge running down the crack in the chest, arcs off the chest and both daggers, and mist at the feet. The images come from
// scripts/gen/shadow-monarch.py.
const W = 728, H = 1019;
const f = (v) => Number(v.toFixed(1));
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// A jagged line from a to b: each half's middle is pushed sideways, less at each smaller scale.
function jag(a, b, rnd, rough, depth) {
  if (!depth) return [a, b];
  const dx = b[0] - a[0], dy = b[1] - a[1], off = (rnd() - .5) * rough;
  const mid = [(a[0] + b[0]) / 2 - dy * off, (a[1] + b[1]) / 2 + dx * off];
  return [...jag(a, mid, rnd, rough, depth - 1), ...jag(mid, b, rnd, rough, depth - 1).slice(1)];
}
const path = (pts) => `M${pts.map((p) => `${f(p[0])} ${f(p[1])}`).join('L')}`;
// A bolt and its forks: a violet bloom, a lilac body and a white core, the way the picture inks its own.
// forks: how many side branches; size scales every stroke.
export function bolt(from, to, { seed, forks = 3, size = 1, rough = .55 }) {
  const rnd = random(seed), main = jag(from, to, rnd, rough, 5), side = [];
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]), aim = Math.atan2(to[1] - from[1], to[0] - from[0]);
  for (let i = 0; i < forks; i++) {
    const start = main[Math.floor(main.length * (.2 + .6 * (i + rnd() * .8) / forks))];
    const angle = aim + (i % 2 ? 1 : -1) * (.45 + rnd() * .5), reach = len * (.16 + rnd() * .2);
    side.push(jag(start, [start[0] + Math.cos(angle) * reach, start[1] + Math.sin(angle) * reach], rnd, rough, 3));
  }
  const trunk = path(main), twigs = side.map(path).join('');
  const line = (d, color, width, opacity) => `<path d="${d}" stroke="${color}" stroke-width="${f(width * size)}" opacity="${opacity}"/>`;
  return line(trunk, '#7a35ff', 26, .16) + line(trunk, '#8f4dff', 14, .3) + line(trunk + twigs, '#b27bff', 6.5, .6)
    + line(twigs, '#f1e4ff', 1.8, 1) + line(trunk, '#fff', 3.2, 1);
}
const drawing = (cls, body, style = '') => `<svg class="${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"${style ? ` style="${style}"` : ''}>${body}</svg>`;
const strike = (body, t, delay) => drawing('la-strike', `<g fill="none" stroke-linejoin="round" stroke-linecap="round">${body}</g>`, `--t:${t}s;animation-delay:${delay}s`);
const arc = (body, t, delay) => drawing('la-arc', `<g fill="none" stroke-linejoin="round" stroke-linecap="round">${body}</g>`, `--t:${t}s;animation-delay:${delay}s`);

// [x, y, radius]: open sky either side of the figure, in four groups that twinkle out of step.
const STARS = [
  [[96, 120, 11], [556, 44, 7], [38, 246, 5], [668, 206, 9], [178, 40, 5], [690, 420, 6]],
  [[30, 58, 8], [612, 112, 12], [150, 232, 6], [500, 70, 5], [700, 300, 5], [106, 430, 6]],
  [[152, 150, 7], [690, 70, 8], [70, 180, 5], [560, 208, 6], [20, 400, 7], [226, 320, 5]],
  [[70, 30, 5], [460, 30, 8], [636, 172, 5], [186, 290, 9], [712, 140, 6], [60, 500, 5]],
];
const star = ([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${f(r * .9)}" fill="#b99bff" opacity=".22"/><path d="M${x} ${y - r * 1.5}Q${x} ${y} ${x + r * 1.5} ${y}Q${x} ${y} ${x} ${y + r * 1.5}Q${x} ${y} ${x - r * 1.5} ${y}Q${x} ${y} ${x} ${y - r * 1.5}Z" fill="#fff"/><circle cx="${x}" cy="${y}" r="${f(r * .24)}" fill="#fff"/>`;

function shadowMonarch() {
  const stars = STARS.map((group, i) => drawing('la-stars', group.map(star).join(''), `--t:${[4.6, 5.8, 5.1, 6.7][i]}s;animation-delay:-${[0, 2.1, 3.4, 1.2][i]}s`)).join('');
  const strikes = strike(bolt([118, -12], [40, 590], { seed: 41, forks: 4 }), 7.3, -1.5)
    + strike(bolt([600, -12], [706, 470], { seed: 77, forks: 4 }), 9.1, -5.6);
  const arcs = arc(bolt([548, 914], [716, 742], { seed: 12, forks: 3, size: .6, rough: .8 }), 3.1, -.4)
    + arc(bolt([520, 930], [728, 1004], { seed: 93, forks: 2, size: .55, rough: .8 }), 4.3, -2.2)
    + arc(bolt([8, 842], [58, 1019], { seed: 58, forks: 3, size: .6, rough: .8 }), 3.7, -1.1)
    // Off the chest to the sleeve, and over the shoulder: clear of the name plate.
    + arc(bolt([318, 455], [640, 560], { seed: 29, forks: 3, size: .55, rough: .6 }), 4.9, -3.6)
    + arc(bolt([300, 450], [128, 400], { seed: 64, forks: 2, size: .45, rough: .7 }), 6.1, -1.3);
  return `<span class="la-sky">${stars}<i class="la-cloud far"></i><i class="la-flash left"></i><i class="la-flash right"></i>${strikes}<i class="la-cloud near"></i></span>`
    + `<i class="la-glow"></i><span class="la-surge"><i></i></span>${arcs}<i class="la-cloud mist"></i>`;
}

const LIVING_ART = { 'scr:shadow-monarch': shadowMonarch };
const drawn = new Map();
export const isLivingArt = (id) => id in LIVING_ART;
export function livingArtHtml(id) {
  if (!isLivingArt(id)) return '';
  if (!drawn.has(id)) drawn.set(id, `<span class="art-live" data-live-art="${id}" aria-hidden="true">${LIVING_ART[id]()}</span>`);
  return drawn.get(id);
}
// Keeps a drawn card's layers in step with its picture (lib/cosmetics.js applyEquipment).
export function setLivingArt(host, id) {
  const now = host?.querySelector(':scope > .art-live');
  if (!host || (now?.dataset.liveArt ?? null) === (isLivingArt(id) ? id : null)) return;
  now?.remove();
  host.insertAdjacentHTML('beforeend', livingArtHtml(id));
}

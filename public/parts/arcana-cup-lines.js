// The lines between a group bracket's rounds (Gallery › Arcana Cup), drawn behind the matchups: a card
// that has moved on gets its own line from its row to its row in the next group; seats still to be
// decided get a faint line between the two groups. Pointing at a card lights its whole way through.
const NS = 'http://www.w3.org/2000/svg';

// hosts: the .cup-bracket elements. edges: lib/cup-groups.js groupEdges. matches: every match, flat.
export function drawBracketLines(hosts, edges, matches) {
  const byId = new Map(matches.map((m) => [m.id, m]));
  for (const host of hosts) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'cup-lines'); svg.setAttribute('aria-hidden', 'true');
    host.prepend(svg);
    const slot = (id) => host.querySelector(`[data-slot="${CSS.escape(id)}"]`);
    const draw = () => {
      if (!host.isConnected) return;
      svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); // so it never holds the box open
      const box = host.getBoundingClientRect(), x0 = box.left - host.scrollLeft + host.clientLeft, y0 = box.top + host.clientTop;
      svg.setAttribute('width', host.scrollWidth); svg.setAttribute('height', host.scrollHeight);
      svg.replaceChildren(...edges.flatMap(({ from, place, to }) => {
        const a = slot(from), b = slot(to);
        if (!a || !b) return [];
        const id = byId.get(from)?.result?.order[place], row = (el) => (id && el.querySelector(`li[data-row="${CSS.escape(id)}"]`)) || el;
        const r = row(a).getBoundingClientRect(), s = row(b).getBoundingClientRect(), ax = a.getBoundingClientRect().right - x0, bx = b.getBoundingClientRect().left - x0;
        const ay = r.top + r.height / 2 - y0, by = s.top + s.height / 2 - y0, mid = Math.max(16, (bx - ax) / 2), path = document.createElementNS(NS, 'path');
        path.setAttribute('d', `M${ax} ${ay}C${ax + mid} ${ay} ${bx - mid} ${by} ${bx} ${by}`);
        if (id) { path.dataset.card = id; path.setAttribute('class', 'cup-line-set'); }
        return [path];
      }));
    };
    draw();
    // Fonts and the window's width move the rows.
    const seen = new ResizeObserver(() => (host.isConnected ? draw() : seen.disconnect()));
    seen.observe(host); host.querySelectorAll('.cup-slot').forEach((el) => seen.observe(el));
  }
  const trace = (id) => { for (const host of hosts) for (const el of host.querySelectorAll('[data-row],[data-card]')) el.classList.toggle('cup-trace', !!id && (el.dataset.row ?? el.dataset.card) === id); };
  for (const host of hosts) {
    host.addEventListener('pointerover', (ev) => { if (ev.pointerType === 'mouse') trace(ev.target.closest('li[data-row]')?.dataset.row); });
    host.addEventListener('pointerleave', () => trace(null));
  }
}

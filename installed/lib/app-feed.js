// Only a filter that affects the current order belongs in the list of active filters.
import { FEED_EXCLUDES, FEED_RANGES, FEED_TYPES } from './feed.js';
import { plainMentions } from './mentions.js';

export function activeFeedFilters({ type, exclude, sort, range }) {
  return [
    ...(sort === 'top' && range !== 'all' ? [{ group: 'range', key: range, label: FEED_RANGES[range].label }] : []),
    ...type.map((key) => ({ group: 'type', key, label: FEED_TYPES[key].label })),
    ...exclude.map((key) => ({ group: 'exclude', key, label: `Hide ${FEED_EXCLUDES[key].label.toLowerCase()}` })),
  ];
}

// Only ever preview the same unblocked comments as the thread. The preview is
// plain text so a mention inside the disclosure doesn't steal its tap.
export function feedCommentPreview(visible, top) {
  const count = visible.filter((c) => !c.removed).length;
  return {
    label: count ? `${count} comment${count === 1 ? '' : 's'}` : 'Comment',
    text: top && !top.removed && visible.includes(top) ? (plainMentions(top.text) || 'Image') : '',
  };
}

// Reuse the original form, including its files, mentions and poll, while it's folded.
export function compactComposer(form) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'app-feed-compose';
  button.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4"/></svg><span></span>`;
  const text = form.elements.namedItem('text');
  const toggle = (open) => {
    const draft = form.dataset.draft || text.value.trim() || form.querySelector(':is(.feed-compose-wrapped,.feed-compose-images,[data-extra]):not([hidden])');
    button.querySelector('span').textContent = open ? 'Hide editor' : draft ? 'Continue post' : 'Share a post';
    button.setAttribute('aria-expanded', String(open));
    form.hidden = !open;
  };
  form.before(button);
  // The Wrapped page hands over a selected card and focuses the post immediately.
  toggle(!form.querySelector('.feed-compose-wrapped').hidden);
  button.onclick = () => {
    toggle(form.hidden);
    if (!form.hidden) text.focus();
  };
  return () => toggle(false);
}

// The mobile sheet edits a draft. Cancel leaves both the posts and the saved filters alone.
export function mountFeedFilters(body, view, apply) {
  const bar = body.querySelector('.feed-view');
  bar.dataset.appFilter = 'sheet'; // app-home.js supplies the simpler toggle on profile feeds.
  bar.insertAdjacentHTML('beforeend', `
    <button type="button" class="app-feed-filter" aria-haspopup="dialog">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7h4m6 0h8M3 17h8m6 0h4"/><circle cx="10" cy="7" r="3"/><circle cx="14" cy="17" r="3"/></svg>
      Filters
    </button>
    <div class="app-feed-active" role="group" aria-label="Active filters"></div>`);
  const active = bar.querySelector('.app-feed-active');
  const open = bar.querySelector('.app-feed-filter');
  const sheet = document.createElement('dialog');
  sheet.className = 'app-feed-sheet';
  sheet.setAttribute('aria-label', 'Feed filters');
  sheet.innerHTML = `<form method="dialog">
    <header><strong>Feed filters</strong><button type="button" data-cancel aria-label="Cancel filters">×</button></header>
    <div class="app-feed-options"></div>
    <footer><button type="button" data-clear>Clear all</button><button type="submit">Show posts</button></footer>
  </form>`;
  body.append(sheet);
  const options = sheet.querySelector('.app-feed-options');
  options.append(...bar.querySelectorAll('.feed-view-range, [data-feed-pick]'));
  const range = options.querySelector('select');
  const boxes = [...options.querySelectorAll('input')];
  const group = (b) => b.closest('[data-feed-pick]').dataset.feedPick;
  const sync = () => {
    const filters = activeFeedFilters(view);
    open.classList.toggle('filtered', !!filters.length);
    active.replaceChildren(...filters.map(({ group, key, label }) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.textContent = label;
      chip.setAttribute('aria-label', `Remove filter: ${label}`);
      chip.onclick = () => {
        if (group === 'range') view.range = 'all';
        else view[group] = view[group].filter((k) => k !== key);
        apply();
        open.focus({ preventScroll: true });
      };
      return chip;
    }));
  };
  sync();
  let close;
  open.onclick = async () => {
    const { showLayer } = await import('./app-layer.js');
    if (!open.isConnected || sheet.open) return;
    range.value = view.range;
    for (const b of boxes) b.checked = view[group(b)].includes(b.value);
    close = showLayer(sheet, () => { if (bar.isConnected) body.append(sheet); });
    options.scrollTop = 0;
  };
  sheet.querySelector('[data-cancel]').onclick = () => close();
  sheet.onclick = (e) => { if (e.target === sheet) close(); };
  sheet.querySelector('[data-clear]').onclick = () => {
    for (const b of boxes) b.checked = false;
    range.value = 'all';
  };
  // Showing and excluding the same kind would leave an inexplicably empty feed.
  options.onchange = ({ target }) => {
    if (target.checked) for (const b of boxes) if (b !== target && b.value === target.value) b.checked = false;
  };
  sheet.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    const checked = (name) => boxes.filter((b) => group(b) === name && b.checked).map((b) => b.value);
    const type = checked('type'), exclude = checked('exclude');
    close(() => {
      if (view.range === range.value && String(type) === String(view.type) && String(exclude) === String(view.exclude)) return;
      Object.assign(view, { type, exclude, range: range.value });
      apply();
    });
  };
  return sync;
}

// Shared controls for Me, pre-save disclosures and the Feed's moderation menus.
import { esc, navigate } from '../core.js';
import { steamAccount } from '../lib/store.js';
import { collectionAction, collectionState } from '../lib/cosmetics.js';
import { PULL_RARITIES, feedAutoOf, saveFeedAuto } from '../lib/feed.js';
import { pushState, turnOnPush, turnOffPush } from './app-push.js';
import { commonName } from '../lib/nicknames.js';
import { showLayer } from '../lib/app-layer.js';

function sheet(title, content) {
  const dialog = document.createElement('dialog');
  dialog.className = 'social-sheet';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<section>
    <header><h2>${esc(title)}</h2><button type="button" autofocus data-close aria-label="Close">×</button></header>
    ${content}<p class="social-note" role="status"></p>
  </section>`;
  const close = showLayer(dialog);
  dialog.querySelector('[data-close]').onclick = () => close();
  dialog.onclick = (e) => { if (e.target === dialog) close(); };
  return { dialog, close };
}

// A report uses the existing rate-limited feedback queue. No screenshot, Steam
// login redirect, page query or private draft is included.
export function reportContent({ url, comment } = {}) {
  const title = url ? comment ? 'Report a reply' : 'Report a post' : 'Report a problem';
  const { dialog } = sheet(title, `<form>
    <p>${url ? 'The public conversation link and your note' : 'Your note'} will go to Fav for review. No screenshot is attached.</p>
    <label>What happened?<textarea required maxlength="650" rows="4" placeholder="${url ? 'Tell Fav what to look for' : 'Include the player or post link if you have it'}"></textarea></label>
    <button type="submit">Send report</button>
  </form>`);
  const form = dialog.querySelector('form'), note = dialog.querySelector('[role=status]');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const reason = form.querySelector('textarea').value.trim();
    if (!reason) { note.textContent = 'Add a short description.'; return; }
    const send = form.querySelector('button');
    send.disabled = true; note.textContent = 'Sending…';
    try {
      const { fileTicket } = await import('../lib/feedback.js');
      const result = await fileTicket('Feed report', [title, url, reason].filter(Boolean).join('\n'), send, url || location.origin + '/#/gallery/feed');
      if (result.retryAt) { note.textContent = 'Try again after ' + result.retryAt.toLocaleTimeString() + '.'; return; }
      form.hidden = true;
      note.textContent = 'Sent to Fav. Reference ' + result.id;
      dialog.querySelector('[data-close]').focus();
    } catch { note.textContent = 'Report could not be sent. Your note is still here.'; }
    finally { send.disabled = false; }
  };
}

export async function socialSettings({ signIn, signOut }) {
  const { dialog, close } = sheet('Sharing & privacy', `<div class="social-loading">Checking your settings…</div>
    <div class="social-actions">
      <a href="#/privacy">Privacy</a>
      <button type="button" data-report>Report a problem</button>
      <button type="button" data-auth hidden></button>
    </div>`);
  const note = dialog.querySelector('[role=status]'), panel = dialog.querySelector('.social-loading');
  const auth = dialog.querySelector('[data-auth]');
  dialog.querySelector('a').onclick = (e) => { e.preventDefault(); close(() => navigate('#/privacy')); };
  dialog.querySelector('[data-report]').onclick = () => close(() => reportContent());
  try {
    const account = await steamAccount();
    if (!dialog.open) return;
    auth.hidden = false;
    if (!account) {
      panel.textContent = 'Sign in to manage automatic posts, blocked players and device notifications.';
      auth.textContent = 'Sign in with Steam'; auth.onclick = signIn;
      return;
    }
    auth.textContent = 'Sign out'; auth.onclick = signOut;
    const state = collectionState() ?? (await collectionAction('session')).state;
    if (!dialog.open) return;
    const settings = feedAutoOf(state);
    const check = (id, text, on) => `<label><input type="checkbox" name="${id}"${on ? ' checked' : ''}> ${text}</label>`;
    panel.innerHTML = `<form>
      <fieldset><legend>Post automatically to the public Feed</legend>
        ${check('cards', 'New card designs', settings.cards)}
        ${check('screens', 'Loading screens', settings.screens)}
      </fieldset>
      <fieldset><legend>Pack pulls</legend>
        ${PULL_RARITIES.map((r) => check(r, r === 'arcana' ? 'Arcana, including copies' : r[0].toUpperCase() + r.slice(1), settings.rarities.includes(r))).join('')}
      </fieldset>
      <p>Changes apply to future posts. You can delete previous posts on your profile.</p>
      <div class="social-actions"><button type="button" data-clear>Turn all off</button><button type="submit">Save sharing</button></div>
      <p role="status"></p>
    </form>
    <section><h3>Blocked players</h3><p>Hide their posts, replies, card stories and notifications.</p><div data-blocked></div></section>
    <section><h3>Notifications on this device</h3><div data-push></div></section>`;
    const form = panel.querySelector('form'), saved = form.querySelector('[role=status]');
    form.querySelector('[data-clear]').onclick = () => { for (const box of form.querySelectorAll('input')) box.checked = false; saved.textContent = 'Save sharing to apply.'; };
    form.onchange = () => { saved.textContent = 'Save sharing to apply.'; };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const data = new FormData(form);
      for (const el of form.elements) el.disabled = true;
      saved.textContent = 'Saving…';
      try {
        await saveFeedAuto(collectionAction, { cards: data.has('cards'), screens: data.has('screens'), rarities: PULL_RARITIES.filter((r) => data.has(r)) });
        saved.textContent = 'Your sharing settings are saved.';
      } catch (err) { saved.textContent = err.message; }
      finally { for (const el of form.elements) el.disabled = false; }
    };
    const blocked = panel.querySelector('[data-blocked]');
    const draw = (accounts = []) => {
      blocked.innerHTML = accounts.length ? accounts.map((id) =>
        `<button type="button" data-id="${esc(id)}">Unblock ${esc(commonName(id) ?? 'Player ' + id)}</button>`).join('') : '<p>No blocked players.</p>';
    };
    draw(state.blocked);
    blocked.onclick = async (e) => {
      const btn = e.target.closest('[data-id]');
      if (!btn) return;
      btn.disabled = true;
      try {
        const result = await collectionAction('block', { target: btn.dataset.id, block: false });
        draw(result.state.blocked);
        dispatchEvent(new Event('feed-blocks-changed'));
      } catch (err) { btn.disabled = false; note.textContent = err.message; }
    };
    const push = panel.querySelector('[data-push]');
    const syncPush = async () => {
      const status = await pushState().catch(() => 'unsupported');
      if (status === 'on' || status === 'off') {
        push.innerHTML = `<button type="button">Turn notifications ${status === 'on' ? 'off' : 'on'}</button>`;
        const btn = push.querySelector('button');
        btn.onclick = async () => {
          btn.disabled = true;
          try { await (status === 'on' ? turnOffPush() : turnOnPush()); await syncPush(); }
          catch (err) { note.textContent = err.message; btn.disabled = false; }
        };
      } else push.textContent = status === 'blocked' ? 'Allow notifications in device settings.' : status === 'install' ? 'Add this app to your Home Screen first.' : 'Device notifications are unavailable here.';
    };
    await syncPush();
  } catch { panel.textContent = 'Could not load sharing settings. Try again when connected.'; }
}

// Gallery › Arcana Cup (lib/arcana-cup.js has the rules, the collection Worker the data). Two
// brackets, Artistic and Funny, each with its own sub-tab. The rules sit in the info bubble by the
// page's title. While entries are open: your entries and your saved cards to enter. Once voting
// starts: this round's matchups, each card with its vote buttons under it,
// then the last round's recap and the whole bracket. When the grand
// final is settled: the bracket's top 3, who become Arcana player cards. Fav sees every entry and
// can remove one (it counts as a strike against its owner).
import { esc, SOURCES } from '../core.js';
import { readableName, commonName } from '../lib/nicknames.js';
import { cardData, NO_CARD_DATA } from './card-data.js';
import { listCards } from '../lib/store.js';
import { collectionState, collectionAction, cupView } from '../lib/cosmetics.js';
import { cardDesignState, cardSlotName } from '../lib/cosmetics-engine.js';
import { ARCANA_PLACES, CATEGORIES, MAX_STRIKES, matchLabel, CUP, CUPS, podium, cardsOf, matchReady, movedOn, votesFor, tieText, roundRecap } from '../lib/arcana-cup.js';
import { groupEdges } from '../lib/cup-groups.js';
import { drawBracketLines } from './arcana-cup-lines.js';
import { isAdmin } from '../lib/pack-gifts.js';
import { createPlayerCards, PAINT_FILTER, wirePlayerCards, fitDesignCards } from './player-card.js';
import { steamName } from './me.js';
import { strangerNames } from '../lib/scout.js';
import { visitGuard } from '../lib/visit.js';
import { drawThread } from './arcana-cup-thread.js';
import { zoomBetween } from './arcana-cup-zoom.js';

const when = (at) => new Date(at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const left = (ms) => { const h = Math.max(0, Math.floor(ms / 36e5)), d = Math.floor(h / 24); return d ? `${d}d ${h % 24}h` : h ? `${h}h` : `${Math.max(1, Math.ceil(ms / 6e4))}m`; };
const PLACE = ['1st', '2nd', '3rd', '4th', '5th'];
const CATS = Object.keys(CATEGORIES);
let tab = CATS[0]; // the open sub-tab; kept while the page redraws
const stageAt = {}; // the matchup the voting stage shows in each bracket; kept while the page redraws
let lateShown = false, recapOpen = false; // the folded panels you opened, kept while the page redraws
let pastId = null; // a past cup whose results are on show; null = the current cup
const pastArg = () => pastId == null ? {} : { cup: pastId };

// The info bubble: everything about the cup in one place, opened from the "i" by the title.
function infoHtml(cup, past) {
  return `<div class="cup-info" popover role="dialog" aria-label="How the ${esc(cup.name)} works">
    <button type="button" class="cup-info-close" data-info-close aria-label="Close">✕</button>
    <h3>How it works and what you win</h3>
    <div class="cup-how">
      <section><h4>1. Enter</h4><p>Up to ${cup.maxEntries} of your saved cards, each as <b>Artistic</b> or <b>Funny</b>. Entries close <b>${esc(when(cup.votingAt))}</b>${cup.delayedDays ? ` (pushed back ${cup.delayedDays} days)` : ''}.</p></section>
      <section><h4>2. Vote</h4><p>Up to five cards at a time: <b>2 votes</b> to one, <b>1 vote</b> to another. The top 2 move on, the rest drop to the losers bracket. There, only the top card moves on.</p></section>
      <section><h4>3. Win, in each bracket</h4><ul class="cup-prizes"><li><b data-rarity="legendary">1st</b> Legendary pack</li><li><b data-rarity="epic">2nd</b> Epic pack</li><li><b data-rarity="rare">3rd</b> Rare pack</li></ul><p><b class="cup-arcana">All three</b> become Arcana cards in ${esc(cup.packs ?? 'the next mini')} packs and design a new signature, border or finish.</p></section>
    </div>
    <ul class="cup-rules">
      ${CATS.map((c) => `<li><b>${CATEGORIES[c].name}:</b> ${esc(CATEGORIES[c].blurb)}</li>`).join('')}
      <li><b>Entries:</b> two at most in one category, hidden until voting starts. Three removals by Fav and you can't enter.</li>
      <li><b>Last-minute entries:</b> taken during round 1 while seats last. They start in the losers bracket.</li>
      <li><b>Rounds:</b> round 1 runs 48 hours, the rest 24. The winners final sends only its top card on. The grand final is 1v1.</li>
      <li><b>Your own card:</b> you can't vote in a matchup it's in.</li>
      <li><b>Ties:</b> Fav's vote is taken out and it's counted again. Still tied, or no vote from Fav: the round stays open 24 more hours, once. Then more 2-votes, rarity ratings from the Gallery, a coin flip.</li>
      <li><b>Threads:</b> vote to see a matchup's count and comments. They open to everyone when the round closes.</li>
    </ul>
    ${past}
  </div>`;
}

// The live cup: the collection Worker. On localhost, a new cup the live Worker doesn't have yet shows
// as open with no entries, so its page can be checked before the deploy (entering still needs the Worker).
const isLocal = () => /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
let notDeployed = false;
const LIVE = {
  view: async () => {
    const v = await cupView(pastId);
    notDeployed = isLocal() && pastId == null && v.cup.id !== CUP.id;
    return notDeployed ? { cup: CUP, categories: Object.fromEntries(CATS.map((c) => [c, { phase: 'entries', count: 0, rounds: null, order: null, entries: [] }])), nicknames: {}, threadCounts: {}, serverNow: Date.now() } : v;
  },
  mine: async (viewer) => viewer == null || notDeployed ? null : collectionAction('cup-mine', pastArg()).catch(() => null),
  all: (viewer) => pastId == null && viewer != null && isAdmin(viewer) ? collectionAction('cup-all').catch(() => null) : null,
  act: collectionAction,
};

// The test cup (localhost only, ?cupPractice=1): the same page over a cup played in this browser, with a
// bar to step through the rounds. parts/arcana-cup-practice.js, loaded only for it.
const isPractice = () => isLocal() && new URLSearchParams(location.search).has('cupPractice');

export async function drawCup(body, { viewer, signIn }) {
  const visit=visitGuard(), load=Symbol();
  body._cupLoad=load;
  const current=()=>visit() && body.isConnected && body._cupLoad===load && body.dataset.collectionView==='cup';
  const page=body.closest('.collection-page');
  const restore=page && history.state?.cupThread;
  if(restore && CATS.includes(restore.tab)){tab=restore.tab;pastId=restore.pastId??null;}
  // A redraw keeps the page up until the new one is ready, so it doesn't jump to the top.
  if (!body.querySelector('.cup')) body.innerHTML = '<p>Loading the Arcana Cup…</p>';
  const practicing = isPractice(), src = practicing ? (await import('./arcana-cup-practice.js')).PRACTICE : LIVE;
  let view, mine, data, overrides, admin;
  try {
    view = await src.view();
    if (practicing) viewer = src.me(); // who you play as
    [mine, admin, data, overrides] = await Promise.all([src.mine(viewer), src.all(viewer),
      cardData().catch(() => NO_CARD_DATA), listCards().catch(() => new Map())]);
  } catch (e) { if(current())body.innerHTML = `<p>${esc(e.message)}</p>`; return; }
  if (!current()) return;
  const me = viewer;
  const skew = view.serverNow - Date.now(), now = () => Date.now() + skew; // the Worker's clock decides
  const roster = new Map(data.teams.flatMap((t) => t.players.map((p) => [String(p.account_id), { name: p.name, team: t.name, league: t.league }])));
  const renderer = createPlayerCards([], { cards: overrides, data, teams: data.teams, tiers: data.tiers });
  const nicknames = { ...view.nicknames, ...(admin?.nicknames ?? {}) };
  const everyone = [...CATS.flatMap((c) => view.categories[c].entries), ...(mine?.entries ?? []), ...(admin?.entries ?? [])];
  const strangers = await strangerNames([...new Set(everyone.map((e) => String(e.account)))].filter((a) => !roster.has(a) && !(practicing && nicknames[a]))).catch(() => new Map());
  if (!current()) return;
  const nameOf = (e) => commonName(e.account) ?? readableName(nicknames[e.account]) ?? roster.get(String(e.account))?.name ?? strangers.get(String(e.account)) ?? steamName(Number(e.account)) ?? `Player ${e.account}`;
  const cat = view.categories[tab], byId = new Map(cat.entries.map((e) => [e.id, e]));
  // The card's name, or #1/#2 when a player has two unnamed entries here, so the bracket tells them apart.
  const cardTag = (e) => e.name ? ` · ${esc(e.name)}` : cat.entries.filter((x) => x.account === e.account).length > 1 ? ` · #${esc(e.id.split('-')[1])}` : '';
  // data-cup-entry, not data-pick: a pick re-applies your live card (lib/cosmetics.js), and an entry is a frozen copy.
  const cardHtml = (e) => {
    const r = roster.get(String(e.account));
    return renderer.card({ account: Number(e.account), name: nameOf(e), team: r?.team ?? 'AD2L' }, null, { own: true, equipmentOverride: e.design }).replace('data-pick=', 'data-cup-entry=');
  };
  const cardOf = (e, caption = '') => {
    const r = roster.get(String(e.account)), player = { account: Number(e.account), name: nameOf(e), team: r?.team ?? 'AD2L' };
    const link = `${SOURCES[r?.league]?.root ?? '#/all'}/player/${e.account}`;
    return `<figure data-entry="${esc(e.id)}">${renderer.card(player, null, { own: true, equipmentOverride: e.design }).replace('data-pick=', 'data-cup-entry=')}<figcaption><span class="cup-cap"><a href="${link}">${esc(player.name)}</a>${cardTag(e)}</span>${caption}</figcaption></figure>`;
  };
  const finish = (host) => { wirePlayerCards(host); fitDesignCards(host); };
  const say = (msg) => { const p = body.querySelector('.cup-status'); if (p) p.textContent = msg; };
  const act = async (action, details, done) => {
    body.querySelectorAll('.cup button').forEach((b) => { b.disabled = true; });
    try { await src.act(action, details); if (!current()) return; await drawCup(body, { viewer, signIn }); done && say(done); }
    catch (e) { say(e.message); body.querySelectorAll('.cup button').forEach((b) => { b.disabled = false; }); }
  };
  const fav = practicing ? src.isFav() : viewer != null && isAdmin(viewer);
  const removeBtn = (e) => fav ? `<br><button type="button" class="cup-remove" data-remove="${esc(e.id)}" title="Fav: remove this entry. It counts as a strike against ${esc(nameOf(e))}.">Remove (Fav)</button>` : '';

  const myIds = new Set(cat.entries.filter((e) => me != null && String(e.account) === String(me)).map((e) => e.id));
  const threadCounts = view.threadCounts?.[tab] ?? {};
  const labelOf = (id) => { const e = byId.get(id); return e ? `${nameOf(e)}${e.name ? ` · ${e.name}` : ''}` : ''; };
  // How many of a group move on, and the cards still in it (Fav can remove one mid-vote).
  const topText = (m) => m.bracket === 'gf' ? 'One vote each' : `Top ${m.top} ${m.top === 1 ? 'moves' : 'move'} on`;
  const inPlay = (m) => cardsOf(m).filter((id) => byId.get(id) && !byId.get(id).removed);
  // The cards of a matchup side by side: two with "vs" between them, or a group of up to five.
  const tableHtml = (htmls) => htmls.length === 2 ? `<div class="cup-pair">${htmls[0]}<span class="cup-vs">vs</span>${htmls[1]}</div>` : `<div class="cup-pair cup-four cup-n${htmls.length}" style="--n:${htmls.length}">${htmls.join('')}</div>`;
  // Which bracket a matchup is in: the lane (Artistic or Funny), then winners or losers, then the round.
  const whereHtml = (m) => { const round = matchLabel(m, bracket.size).replace(/^(Winners|Losers) /, ''); return `<div class="cup-where"><span class="cup-chip cup-chip-cat cup-lane-${tab}">${esc(CATEGORIES[tab].name)}</span><span class="cup-chip cup-chip-br cup-br-${m.bracket}">${m.bracket === 'w' ? 'Winners bracket' : m.bracket === 'l' ? 'Losers bracket' : 'Grand final'}</span>${m.bracket === 'gf' ? '' : `<b>${esc(round[0].toUpperCase() + round.slice(1))}</b>`}${m.cards ? `<span class="cup-chip cup-top">${topText(m)}</span>` : ''}</div>`; };
  const wasTied = (m) => !m.result && !!cup.tied?.[m.step]?.includes(`${tab}:${m.id}`);
  const pickOf = (m) => mine?.votes?.[`${tab}:${m.id}`];
  const ownsMatch = (m) => cardsOf(m).some((id) => myIds.has(id));
  let live = [], bracket = null, stageApi = null;
  const cup = { ...CUPS.find((c) => c.id === view.cup.id), ...view.cup }, entriesOpen = cat.phase === 'entries';
  const bar = `<div class="cup-tabs" role="tablist" aria-label="Arcana Cup brackets">${CATS.map((c) => `<button type="button" role="tab" data-cat="${c}" aria-selected="${c === tab}" tabindex="${c === tab ? 0 : -1}">${CATEGORIES[c].name} <small>${view.categories[c].count}</small>${view.categories[c].phase === 'done' ? ' <span class="cup-done-tag" title="Voting is over" aria-label="completed">✓</span>' : ''}</button>`).join('')}</div>`;
  // The cup before this one: its results, or the way back from them.
  const before = practicing ? null : CUPS[CUPS.findIndex((c) => c.id === cup.id) - 1];
  const pastNav = pastId != null ? `<button type="button" class="linkish" data-cup="">← Back to ${esc(CUP.name)}</button>`
    : before ? `<p class="cup-note">Last cup: <button type="button" class="linkish" data-cup="${before.id}">see the ${esc(before.name)} results</button></p>` : '';
  // The cup's name is the page's title (pages/gallery.js), with the info bubble beside it; the
  // collection dialog has no title of its own for it, so there it heads the cup.
  const title = `${cup.name}${pastId != null ? ' results' : ''}`, pageTitle = body.closest('dialog') ? null : document.querySelector('[data-cup-title]');
  const lanesEl = pageTitle && document.querySelector('[data-cup-lanes]'), whenEl = pageTitle && document.querySelector('[data-cup-when]'); // both in the page's header
  if (pageTitle) { pageTitle.textContent = title; lanesEl.innerHTML = bar; }
  // Where the cup is and a way to the panels under the cards: in the page's header, or over the cards in the dialog.
  const topHtml = (text, extra = '') => {
    const html = `<p class="cup-clock">${text}</p>${extra}${pastId != null ? pastNav : ''}`;
    if (whenEl) whenEl.innerHTML = html;
    return `${whenEl ? '' : `<div class="cup-when">${html}</div>`}<p class="cup-status" role="status"></p>`;
  };
  const all$ = (sel) => [...(whenEl?.querySelectorAll(sel) ?? []), ...(lanesEl?.querySelectorAll(sel) ?? []), ...body.querySelectorAll(sel)]; // the header's buttons too
  const parts = [`<div class="cup">${PAINT_FILTER}${pageTitle ? '' : `<div class="cup-title-row"><h3 class="cup-title">${esc(title)}<button type="button" class="cup-info-btn" data-cup-info aria-label="How the Arcana Cup works and what you win">i</button></h3><div class="cup-lanes">${bar}</div></div>`}${infoHtml(cup, pastId != null ? '' : pastNav)}`];
  // Your entries and the cards you can enter: until entries close, then as last-minute entries while
  // round 1 is voted. Those take an empty losers round-1 seat and can't be withdrawn.
  const enterHtml = (late) => {
    if (viewer == null) return '<p><button type="button" data-signin>Sign in with Steam to enter</button></p>';
    const entered = mine?.entries ?? [], strikes = mine?.strikes ?? 0, banned = strikes >= (mine?.maxStrikes ?? MAX_STRIKES);
    const tag = (e) => `<br><small class="cup-badge">${CATEGORIES[e.category]?.name ?? ''}</small>${late ? '' : ` <button type="button" class="linkish" data-withdraw="${esc(e.id)}">Withdraw</button>`}`;
    const state = collectionState(), prefs = practicing ? src.designs() : state ? cardDesignState(state) : null, designs = prefs?.cardDesigns ?? [];
    const full = entered.length >= cup.maxEntries || banned, laneFull = (c) => entered.filter((e) => e.category === c).length >= cup.maxPerCategory;
    const seatless = (c) => late && !view.categories[c].late?.open;
    const why = (c) => banned ? 'Too many removals' : full ? (late ? `You have ${cup.maxEntries} entries` : 'Withdraw an entry first') : laneFull(c) ? `${cup.maxPerCategory} in ${CATEGORIES[c].name} already` : `No ${CATEGORIES[c].name} seats left`;
    const note = late
      ? `A last-minute entry skips the winners bracket and goes straight into losers round 1, so one loss knocks it out. It saves a copy of the card as it is now and can't be withdrawn. It counts toward your ${cup.maxEntries}, two at most in one category.`
      : `This saves a copy of the card as it is now. Changes you make later in Customize won't change your entry; withdraw it and enter it again. Pick Artistic or Funny for each card; you can enter up to ${cup.maxEntries} in all, two at most in one category.`;
    return `<h4>Your entries (${entered.length}/${cup.maxEntries})</h4>${strikes ? `<p class="cup-note cup-warn">Fav has removed ${strikes} of your entries. At ${mine?.maxStrikes ?? MAX_STRIKES}, you can't enter any more.${banned ? ' You can no longer enter.' : ''}</p>` : ''}<div class="gallery-grid cup-mine">${entered.map((e) => cardOf(e, tag(e))).join('') || '<p>None yet. Enter a card below.</p>'}</div>
      <h4>${late ? 'Enter a card last-minute' : 'Enter one of your cards'}</h4><p class="cup-note">${note}</p>
        <div class="gallery-grid cup-slots">${designs.map((d, slot) => d && `<figure data-slot="${slot}">${renderer.card({ account: Number(viewer), name: nameOf({ account: viewer }), team: roster.get(String(viewer))?.team ?? 'AD2L' }, null, { own: true, equipmentOverride: d }).replace('data-pick=', 'data-cup-entry=')}<figcaption>${esc(cardSlotName(designs, slot))}<div class="cup-enter-btns">${CATS.map((c) => `<button type="button" data-enter="${slot}" data-category="${c}"${full || laneFull(c) || seatless(c) ? ` disabled title="${why(c)}"` : ''}>Enter ${CATEGORIES[c].name}</button>`).join('')}</div></figcaption></figure>`).filter(Boolean).join('') || '<p><a href="#/gallery/customize">Design a card</a> and save it to enter.</p>'}</div>`;
  };
  if (entriesOpen) {
    parts.push(topHtml(`Entries close in <b>${left(cup.votingAt - now())}</b>`, '<button type="button" class="linkish" data-cup-info>How it works and what you win</button>'));
    parts.push(enterHtml(false));
  } else if (cat.rounds) {
    const lateHtml = () => !cat.late?.open ? '' : `<details class="cup-late"${lateShown ? ' open' : ''}><summary><b>Last-minute entries</b> · ${cat.late.seats} ${CATEGORIES[tab].name} seat${cat.late.seats === 1 ? '' : 's'} left in losers round 1 · closes in ${left(cat.late.closesAt - now())}</summary>${enterHtml(true)}</details>`;
    const rounds = cat.rounds, size = rounds[0].filter((m) => m.bracket === 'w').length * 2, all = rounds.flat(), done = cat.phase === 'done';
    // What the last round did, in one line that opens to the names: who moved on, dropped and went out,
    // how your cards did and how many of your 2-vote picks went through.
    const recapHtml = (step) => {
      const r = roundRecap(rounds, step);
      if (!r) return '';
      const names = (ids) => ids.map((id) => esc(labelOf(id))).join(', '), n = (ids, text) => ids.length ? [`<b>${ids.length}</b> ${text}`] : [];
      const picked = r.matches.map((m) => [m, mine?.votes?.[`${tab}:${m.id}`]]).filter(([, p]) => Array.isArray(p)), hits = picked.filter(([m, p]) => movedOn(m, p[0])).length;
      const own = r.matches.flatMap((m) => m.cards.filter((id) => myIds.has(id)).map((id) => `<li><b>${esc(labelOf(id))}</b> (yours) finished ${PLACE[m.result.order.indexOf(id)]} of ${m.cards.length} and ${movedOn(m, id) ? 'moved on' : m.bracket === 'w' ? 'dropped to the losers bracket' : 'is out'}.</li>`));
      return `<details class="cup-recap"${recapOpen ? ' open' : ''}><summary><b>Round ${step + 1} recap:</b> ${[...n(r.through, 'moved on'), ...n(r.dropped, 'dropped to losers'), ...n(r.out, 'out')].join(' · ')}${picked.length ? ` · <b>${hits} of ${picked.length}</b> of your top picks made it` : ''}</summary><ul>${own.join('')}<li><b>Moved on:</b> ${names(r.through)}</li>${r.dropped.length ? `<li><b>Dropped to the losers bracket:</b> ${names(r.dropped)}</li>` : ''}${r.out.length ? `<li><b>Out:</b> ${names(r.out)}</li>` : ''}</ul></details>`;
    };
    live = all.filter((m) => !m.result && matchReady(m) && now() >= m.opensAt && now() < m.closesAt);
    bracket = { rounds, size };
    if (done) {
      const top = podium(cat.order, cat.entries);
      // How each card got there: every match it played, with the votes, each one opening its thread.
      const path = (id) => all.filter((m) => m.result && matchReady(m) && cardsOf(m).includes(id)).sort((x, y) => x.step - y.step).map((m) => {
        if (m.cards && m.bracket !== 'gf') return `<li><button type="button" class="linkish" data-thread="${esc(m.id)}" title="Read this matchup's thread"><b class="${movedOn(m, id) ? 'cup-w' : 'cup-l'}">${PLACE[m.result.order.indexOf(id)] ?? ''}</b> of ${m.cards.length}, ${m.result.votes[id] ?? 0} vote${m.result.votes[id] === 1 ? '' : 's'} <small>${esc(matchLabel(m, size))}</small></button></li>`;
        const other = cardsOf(m).find((x) => x !== id), won = m.result.winner === id;
        return `<li><button type="button" class="linkish" data-thread="${esc(m.id)}" title="Read this matchup's thread"><b class="${won ? 'cup-w' : 'cup-l'}">${won ? 'W' : 'L'}</b> ${m.result.votes[id] ?? 0}–${m.result.votes[other] ?? 0} vs ${esc(labelOf(other))} <small>${esc(matchLabel(m, size))}</small></button></li>`;
      }).join('');
      parts.push(topHtml('<b>Voting is over</b>'));
      parts.push(`<p class="cup-note">The top ${ARCANA_PLACES} in ${CATEGORIES[tab].name} are Arcana player cards for ${esc(cup.packs ?? 'the next mini')}. ${practicing ? 'In the real cup, prize packs go out now.' : 'Prize packs have been sent.'} Tap a result under a card to read that matchup's thread.</p><div class="cup-podium">${top.map((e, i) => `<div class="cup-place cup-p${i + 1}"><p class="cup-medal">${PLACE[i]} · <b class="cup-arcana">Arcana</b></p>${cardOf(e)}<ul class="cup-path">${path(e.id)}</ul></div>`).join('')}</div>`);
    } else if (live.length) {
      // The voting stage: one matchup at a time. Vote, and its count and thread open under it.
      const votable = live.filter((m) => !ownsMatch(m)), voted = votable.filter((m) => pickOf(m)).length;
      const firstOpen = live.findIndex((m) => !ownsMatch(m) && !pickOf(m)), kept = live.findIndex((m) => m.id === stageAt[tab]), idx = kept >= 0 ? kept : Math.max(0, firstOpen);
      stageAt[tab] = live[idx].id;
      const tied = live.filter(wasTied);
      parts.push(topHtml(`Round ${live[0].step + 1} of ${rounds.length} · closes in <b>${left(live[0].closesAt - now())}</b>`, cat.late?.open ? '<button type="button" class="linkish" data-late>Last-minute entries</button>' : ''));
      parts.push(`${cup.tied?.[live[0].step] ? `<p class="cup-tied"><b>Tie.</b> ${tied.length ? `${tied.length === 1 ? 'A matchup here' : `${tied.length} matchups here`} ended level` : `A matchup in ${CATEGORIES[CATS.find((c) => c !== tab)].name} ended level`}, so this round stays open 24 more hours in both lanes.</p>` : ''}`);
      if (me == null) parts.push('<p><button type="button" data-signin>Sign in with Steam to vote</button></p>');
      const dot = (m) => ownsMatch(m) ? 'own' : pickOf(m) ? 'done' : 'todo';
      const section = (m, i) => {
        const ownMatch = ownsMatch(m), pick = pickOf(m), off = me == null || ownMatch ? ' disabled' : '';
        const btn = (e, weight, text) => `<button type="button" class="cup-vote-btn" data-vote="${esc(m.id)}" data-pick="${esc(e.id)}" data-weight="${weight}" aria-pressed="${votesFor(m, pick, e.id) === weight}"${off}>${text}</button>`;
        const side = (e) => cardOf(e, `${m.picks === 2 ? `<div class="cup-votes">${btn(e, 2, '2 votes')}${btn(e, 1, '1 vote')}</div>` : `<br>${btn(e, 1, votesFor(m, pick, e.id) ? 'Your vote' : 'Vote')}`}${removeBtn(e)}`);
        return `<section class="cup-match cup-${m.bracket}" data-match="${esc(m.id)}"${i === idx ? '' : ' hidden'}>${wasTied(m) ? '<p class="cup-tied"><b>This one is tied.</b> A new or changed vote can break it.</p>' : ''}${tableHtml(inPlay(m).map((id) => side(byId.get(id))))}${m.picks === 2 && !off ? `<p class="cup-note cup-ballot" role="status">${pick ? 'Vote saved. Change it any time before the round closes.' : 'Give one card 2 votes and another card 1 vote.'}</p>` : ''}${ownMatch ? '<p class="cup-note">Your card is in this one, so you can\'t vote here. You can read the thread.</p>' : ''}<div class="cup-thread-host" data-thread-host></div></section>`;
      };
      parts.push(`<div class="cup-stage" data-stage>
        <nav class="cup-nav" aria-label="Change matchup"><div class="cup-nav-left"><button type="button" class="cup-back" data-step="-1">← Back</button>
          <div class="cup-progress"><div class="cup-dots">${live.map((m, i) => `<button type="button" class="cup-dot ${dot(m)}" data-goto="${i}" aria-label="Matchup ${i + 1}${ownsMatch(m) ? ', your card' : pickOf(m) ? ', voted' : ', not voted'}"${i === idx ? ' aria-current="true"' : ''}>${i + 1}</button>`).join('')}</div><span data-voted>${voted} of ${votable.length} voted</span></div></div>
          <div data-where>${whereHtml(live[idx])}</div>
          <button type="button" class="cup-next" data-step="1">Next<span> matchup</span> →</button></nav>
        ${live.map(section).join('')}
      </div>`, lateHtml(), recapHtml(live[0].step - 1));
    } else parts.push(topHtml('The next round is about to open.'));
    // Where a card that missed the cut in a group went: the losers round it dropped to, or out.
    const dropMark = (m, id) => {
      if (!m.cards || !m.result || m.bracket === 'gf' || movedOn(m, id)) return '';
      const to = all.filter((x) => x.step > m.step && x.cards.includes(id)).sort((x, y) => x.step - y.step)[0];
      return to ? `<em class="cup-drop" title="Dropped to ${esc(matchLabel(to, size).toLowerCase())}">↓ ${to.bracket === 'l' ? `L${to.round + 1}` : 'final'}</em>` : m.bracket === 'l' ? '<em class="cup-drop">out</em>' : '';
    };
    const slot = (m, label = '') => {
      const row = (id) => { const e = byId.get(id); if (id === null) return '<li class="cup-bye">Bye</li>'; if (!e) return '<li class="cup-tbd">To be decided</li>'; const won = m.result && movedOn(m, id); return `<li data-row="${esc(id)}" class="${won ? 'cup-won' : m.result ? 'cup-lost' : ''}${e.removed ? ' cup-removed' : ''}${myIds.has(id) ? ' cup-mine-row' : ''}"><span title="${esc(labelOf(id))}">${esc(nameOf(e))}${cardTag(e)}${e.removed ? ' · removed' : ''}</span>${dropMark(m, id)}${m.result && matchReady(m) ? `<small>${m.result.votes[id] ?? 0}</small>` : ''}</li>`; };
      const open = matchReady(m), cards = m.result && m.cards ? m.result.order : cardsOf(m); // every card known: the thread can be opened
      return `<ol data-slot="${esc(m.id)}" class="cup-slot${m.bracket === 'gf' ? ' cup-gf' : ''}${ownsMatch(m) ? ' cup-own' : ''}${open ? ' cup-click' : ''}"${open ? ` data-thread="${esc(m.id)}" tabindex="0" role="button" aria-label="Open the thread: ${esc(cards.map(labelOf).join(' vs '))}"` : ''}>${label ? `<li class="cup-tbd">${label}</li>` : ''}${cards.length > 2 && cards.every((id) => id === undefined) ? `<li class="cup-tbd">${cards.length} cards to be decided</li>` : cards.map(row).join('')}${tieText(m.result) ? `<li class="cup-tie">${tieText(m.result)}</li>` : wasTied(m) ? '<li class="cup-tie">Tied: 24 more hours</li>' : ''}${open ? `<li class="cup-chat"><small>💬 ${threadCounts[m.id] ?? 0}</small></li>` : ''}</ol>`;
    };
    // The winners bracket two-sided, like March Madness: the top half runs in from the left, the
    // bottom half from the right, and the winners final and grand final sit in the middle. The
    // losers bracket runs left to right under it. Display only. Two byes meeting isn't shown. The
    // matches that decide the top 3 (winners final, grand final, losers final) are outlined.
    const groups = !!rounds[0][0].cards;
    const k = groups ? 0 : Math.log2(size), shown = (ms) => ms.filter((m) => !(m.a === null && m.b === null));
    const column = (ms, title, side, extra = '') => ms.length ? `<div class="cup-round${side ? ` cup-${side}` : ''}${extra}"><h5>${title}</h5><div class="cup-slots-col">${ms.map((m) => slot(m)).join('')}</div></div>` : '';
    const wb = (r) => all.filter((m) => m.bracket === 'w' && m.round === r), half = (ms, right) => ms.slice(right ? ms.length / 2 : 0, right ? ms.length : ms.length / 2);
    // A group bracket runs left to right, ending in the grand final; each column says how many move on.
    const columns = (b) => [...new Set(all.filter((m) => m.bracket === b).map((m) => m.round))].sort((x, y) => x - y).map((r) => {
      const ms = all.filter((m) => m.bracket === b && m.round === r), name = ms[0].label.replace(/^(Winners|Losers) /, ''), tops = new Set(ms.map((m) => m.top));
      return column(ms, `${esc(name[0].toUpperCase() + name.slice(1))}${b === 'gf' ? '' : `<small class="cup-top-note">${tops.size === 1 ? topText(ms[0]) : 'Top 2 move on, 1 of a pair'}</small>`}`, '', /final$/i.test(name) ? ' cup-prize' : '');
    }).join('');
    const early = groups ? [] : Array.from({ length: k - 1 }, (_, r) => wb(r)), label = (r) => matchLabel({ bracket: 'w', round: r }, size).replace('Winners ', '');
    const finals = groups ? columns('w') + columns('gf') : `<div class="cup-round cup-center cup-prize"><h5>Finals</h5><div class="cup-slots-col">${slot(wb(k - 1)[0], 'Winners final')}${slot(all.find((m) => m.id === 'gf'), 'Grand final')}</div></div>`;
    const losers = groups ? columns('l') : Array.from({ length: 2 * k - 2 }, (_, r) => column(shown(all.filter((m) => m.bracket === 'l' && m.round === r)), matchLabel({ bracket: 'l', round: r }, size).replace('Losers ', ''), '', r === 2 * k - 3 ? ' cup-prize' : '')).join('');
    const nextOwn = !done && myIds.size ? all.filter((m) => !m.result && ownsMatch(m)).sort((x, y) => x.step - y.step)[0] : null;
    const yours = me != null && myIds.size && !done ? `<p class="cup-yours"><b>Your cards:</b> ${nextOwn ? `${esc(matchLabel(nextOwn, size))}, ${matchReady(nextOwn) ? (now() < nextOwn.opensAt ? `opens in ${left(nextOwn.opensAt - now())}` : `closes in ${left(nextOwn.closesAt - now())}`) : 'waiting on its opponents'}.` : 'all out.'} <button type="button" data-jump>Find them in the bracket</button></p>` : '';
    parts.push(`<h4>Winners bracket</h4><p class="cup-note">Tap any matchup to open its thread. ${groups ? 'Point at a card to follow it; ↓ L1 means it dropped to losers round 1. ' : ''}<span class="cup-arcana">Arcana path:</span> the outlined matches decide the top 3.</p>${yours}<div class="cup-bracket">${early.map((ms, r) => column(shown(half(ms, false)), label(r), 'left')).join('')}${finals}${early.map((ms, r) => column(shown(half(ms, true)), label(r), 'right')).reverse().join('')}</div>${losers ? `<h4>Losers bracket</h4><p class="cup-note">${groups ? "Cards that miss the cut in the winners bracket drop here. Miss it again and you're out." : "Lose once and you drop here. Lose again and you're out."} The winner meets the winners bracket's winner in the grand final.</p><div class="cup-bracket cup-losers">${losers}</div>` : ''}`);
  }
  if (!entriesOpen && !cat.rounds) parts.push(topHtml(cat.phase === 'cancelled' ? 'Fewer than two cards were entered here, so this bracket did not run.' : ''));
  // Fav: every entry in this bracket, seen even before voting starts, with each owner's strikes.
  if (fav && admin) {
    const list = admin.entries.filter((e) => e.category === tab && !e.removed);
    parts.push(`<details class="cup-fav"${entriesOpen ? ' open' : ''}><summary>Fav: review ${CATEGORIES[tab].name} entries (${list.length})</summary><p class="cup-note">Remove an entry that doesn't belong. It counts as a strike against its owner, and at ${admin.maxStrikes ?? MAX_STRIKES} strikes they can't enter. Before voting the entry is deleted; during voting it forfeits its match.</p>${!practicing && live.length ? '<p class="cup-note">Round running long? <button type="button" data-extend="24">Extend 24h</button> <button type="button" data-extend="48">Extend 48h</button> Every later round moves back by the same time.</p>' : ''}<div class="gallery-grid">${list.map((e) => cardOf(e, ` · ${admin.strikes?.[e.account] ?? 0}/${admin.maxStrikes ?? MAX_STRIKES} strikes${removeBtn(e)}`)).join('') || '<p>No entries.</p>'}</div></details>`);
  }
  if (practicing) parts.push(src.bar());
  parts.push('</div>');
  body.innerHTML = parts.join('');
  all$('[data-cat]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.cat; drawCup(body, { viewer, signIn }); }));
  all$('[data-cup]').forEach((b) => b.addEventListener('click', () => { pastId = b.dataset.cup ? Number(b.dataset.cup) : null; drawCup(body, { viewer, signIn }); }));
  body.querySelectorAll('[data-signin]').forEach((b) => b.addEventListener('click', signIn));
  body.querySelectorAll('[data-enter]').forEach((b) => b.addEventListener('click', () => act('cup-enter', { cardSlot: Number(b.dataset.enter), category: b.dataset.category }, `Entered as ${CATEGORIES[b.dataset.category].name}. Good luck.`)));
  body.querySelectorAll('[data-withdraw]').forEach((b) => b.addEventListener('click', () => act('cup-withdraw', { entry: b.dataset.withdraw }, 'Withdrawn.')));
  body.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => confirm('Remove this entry? It counts as a strike against its owner.') && act('cup-remove', { entry: b.dataset.remove }, 'Removed. That is a strike against its owner.')));
  // The info bubble opens under the "i" that was pressed, inside the window.
  const infoEl = body.querySelector('.cup-info'), openInfo = (ev) => {
    if (!infoEl.isConnected || infoEl.matches(':popover-open')) return;
    const r = ev.currentTarget.getBoundingClientRect(), top = Math.max(12, Math.min(r.bottom + 10, innerHeight / 2));
    infoEl.style.top = `${top}px`; infoEl.style.maxHeight = `${innerHeight - top - 12}px`;
    infoEl.showPopover();
    infoEl.style.left = `${Math.max(12, Math.min(r.left - 20, document.documentElement.clientWidth - infoEl.offsetWidth - 12))}px`;
  };
  for (const b of [...(pageTitle ? pageTitle.parentElement.querySelectorAll('[data-cup-info]') : []), ...all$('[data-cup-info]')]) b.onclick = openInfo;
  infoEl.querySelector('[data-info-close]').addEventListener('click', () => infoEl.hidePopover());
  all$('[data-late]').forEach((b) => b.addEventListener('click', () => { const d = body.querySelector('.cup-late'); d.open = lateShown = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
  body.querySelector('.cup-recap > summary')?.addEventListener('click', (ev) => { recapOpen = !ev.currentTarget.parentElement.open; });
  body.querySelector('.cup-late > summary')?.addEventListener('click', (ev) => { lateShown = !ev.currentTarget.parentElement.open; });
  body.querySelectorAll('[data-extend]').forEach((b) => b.addEventListener('click', () => confirm(`Give this round ${b.dataset.extend} more hours? Every later round moves back too.`) && act('cup-extend', { hours: Number(b.dataset.extend) }, 'Round extended.')));
  body.querySelector('[data-jump]')?.addEventListener('click', () => body.querySelector('.cup-bracket .cup-own')?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }));

  if (bracket?.rounds[0][0].cards) drawBracketLines(body.querySelectorAll('.cup-bracket'), groupEdges(bracket.rounds[0].reduce((n, m) => n + m.cards.length, 0)), bracket.rounds.flat());

  // Threads. The voting stage shows one matchup at a time and loads its thread when you land on it;
  // the bracket (and the results) open any matchup's thread in a dialog. A live thread stays shut
  // until you have voted in it, which the Worker decides.
  const threadOpts = (m, extra = {}) => ({ act: (action, details) => src.act(action, { ...details, ...pastArg() }), category: tab, match: m, me, fav, signIn, label: labelOf, who: (account, nick) => readableName(nick?.[account]) ?? nameOf({ account }), ...extra });
  const stageEl = body.querySelector('[data-stage]');
  if (stageEl) {
    const sections = [...stageEl.querySelectorAll('.cup-match')], dots = [...stageEl.querySelectorAll('.cup-dot')], loaded = new Set();
    const prev = stageEl.querySelector('[data-step="-1"]'), next = stageEl.querySelector('[data-step="1"]');
    let at = Math.max(0, live.findIndex((m) => m.id === stageAt[tab]));
    const loadThread = (i) => { loaded.add(i); return drawThread(sections[i].querySelector('[data-thread-host]'), threadOpts(live[i], { onGoVote: () => sections[i].querySelector('[data-vote]:not(:disabled)')?.focus() })); };
    const refreshNav = () => { prev.disabled = at === 0; next.disabled = at === live.length - 1; next.classList.toggle('cup-next-primary', !!(pickOf(live[at]) || ownsMatch(live[at]))); };
    const show = (i) => {
      at = Math.max(0, Math.min(live.length - 1, i)); stageAt[tab] = live[at].id;
      sections.forEach((s, j) => { s.hidden = j !== at; });
      stageEl.querySelector('[data-where]').innerHTML = whereHtml(live[at]);
      dots.forEach((d, j) => (j === at ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current')));
      refreshNav();
      if (!loaded.has(at)) loadThread(at);
    };
    // Moving to another matchup zooms out to the bracket and back in on the next one (skipped for reduced motion).
    // A matchup's cards for the zoomed-out map, or null while a side is still to be decided; as light
    // pictures (the art and the name) for the matchups the view only flies past.
    const zoomCards = (id) => { const m = bracket.rounds.flat().find((x) => x.id === id); return m && matchReady(m) ? inPlay(m).map((c) => `<div class="cup-zoom-card">${cardHtml(byId.get(c))}</div>`).join('') : null; };
    const art = new Map();
    const artOf = (e) => { if (!art.has(e.id)) art.set(e.id, cardHtml(e).match(/<span class="ft-art[\s\S]*?<img[^>]*\ssrc="([^"]+)"/)?.[1] ?? ''); return art.get(e.id); };
    const zoomThumbs = (id) => { const m = bracket.rounds.flat().find((x) => x.id === id); return m && matchReady(m) ? inPlay(m).map((c) => byId.get(c)).map((e) => `<div class="cup-zoom-card cup-zoom-thumb">${artOf(e) ? `<img src="${artOf(e)}" alt="">` : ''}<b>${esc(nameOf(e))}</b></div>`).join('') : null; };
    // Fetch the map's pictures while the first matchup is being looked at, so the first switch is as smooth as the rest.
    setTimeout(() => { if (stageEl.isConnected) for (const m of live) for (const c of inPlay(m)) { const src = artOf(byId.get(c)); if (src) { const img = new Image(); img.src = src; img.decode().catch(() => {}); } } }, 600);
    let busy = false;
    const go = async (i) => {
      i = Math.max(0, Math.min(live.length - 1, i));
      if (busy || i === at) return;
      busy = true; stageEl.classList.add('cup-busy');
      const played = !matchMedia('(prefers-reduced-motion: reduce)').matches && await zoomBetween(live[at].id, live[i].id, () => { show(i); stageEl.scrollIntoView({ block: 'start' }); }, { voted: live.filter((m) => pickOf(m)).map((m) => m.id), cards: zoomCards, thumbs: zoomThumbs, title: CATEGORIES[tab].name });
      if (!played) { show(i); stageEl.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
      busy = false; stageEl.classList.remove('cup-busy');
    };
    dots.forEach((d, i) => d.addEventListener('click', () => go(i)));
    stageEl.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => go(at + Number(b.dataset.step))));
    stageApi = {
      show,
      // A vote (or a taken-back one) updates the dots and the bar, and opens or shuts that thread.
      voted(id) {
        const i = live.findIndex((m) => m.id === id), votable = live.filter((m) => !ownsMatch(m)), n = votable.filter((m) => pickOf(m)).length;
        dots[i].className = `cup-dot ${pickOf(live[i]) ? 'done' : 'todo'}`;
        stageEl.querySelector('[data-voted]').textContent = `${n} of ${votable.length} voted`;
        refreshNav(); loadThread(i);
      },
    };
    // Swipe on a touch screen: left for the next matchup, right for the one before. Ignored when the
    // gesture is mostly vertical (scrolling) or starts in the comments or the box.
    let t0 = null;
    stageEl.addEventListener('touchstart', (ev) => { t0 = ev.touches.length === 1 && !ev.target.closest('.cup-comments, input, .cup-dots') ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null; }, { passive: true });
    stageEl.addEventListener('touchend', (ev) => {
      if (!t0) return;
      const dx = ev.changedTouches[0].clientX - t0.x, dy = ev.changedTouches[0].clientY - t0.y; t0 = null;
      if (Math.abs(dx) >= 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(at + (dx < 0 ? 1 : -1));
    }, { passive: true });
    show(at);
  }
  const openThread = (id) => {
    const m = bracket?.rounds.flat().find((x) => x.id === id);
    if (!m || !matchReady(m)) return;
    const dlg = document.createElement('dialog');
    dlg.className = 'cup-dialog'; dlg.setAttribute('aria-label', `Thread: ${matchLabel(m, bracket.size)}`);
    dlg.innerHTML = `<div class="cup-dialog-head"><h4>${esc(CATEGORIES[tab].name)} · ${esc(matchLabel(m, bracket.size))}</h4><button type="button" class="cup-close" aria-label="Close">✕</button></div>${tableHtml((m.cards && m.result ? m.result.order : cardsOf(m)).map((c) => cardOf(byId.get(c))))}<div class="cup-thread-host"></div>`;
    document.body.append(dlg);
    dlg.querySelector('.cup-close').addEventListener('click', () => dlg.close());
    const close=()=>dlg.close();
    // Remember the originating matchup only when following a link in this dialog.
    dlg.addEventListener('click', (ev)=>{
      if (ev.metaKey || ev.shiftKey || ev.altKey || ev.ctrlKey || ev.button || !ev.target.closest('a[href]')) return;
      if (page && current()) history.replaceState({...history.state,cupThread:{id,tab,pastId}},'');
      close();
    }, true);
    window.addEventListener('app-leaving', close);
    window.addEventListener('popstate', close);
    dlg.addEventListener('close', () => {
      window.removeEventListener('app-leaving', close);
      window.removeEventListener('popstate', close);
      dlg.remove();
    });
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
    dlg.showModal(); finish(dlg.querySelector('.cup-pair'));
    const i = live.findIndex((x) => x.id === m.id);
    drawThread(dlg.querySelector('.cup-thread-host'), threadOpts(m, { onGoVote: i >= 0 && stageApi ? () => { dlg.close(); stageApi.show(i); stageEl.scrollIntoView({ block: 'start', behavior: 'smooth' }); } : null }));
  };
  body.querySelectorAll('[data-thread]').forEach((el) => {
    el.addEventListener('click', () => openThread(el.dataset.thread));
    if (el.tagName !== 'BUTTON') el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openThread(el.dataset.thread); } });
  });
  if(restore){
    const {cupThread,...state}=history.state;
    history.replaceState(state,'');
    openThread(restore.id);
  }
  // The live count in the bracket, for matchups you've voted in or have a card in: a filled bar and
  // the votes on each row. It comes from the thread read, which the Worker opens only to those.
  const paintCounts = async (m) => {
    const slotEl = body.querySelector(`.cup-bracket .cup-slot[data-thread="${CSS.escape(m.id)}"]`);
    if (!slotEl) return;
    const clear = () => slotEl.querySelectorAll('li[data-row]').forEach((li) => { li.classList.remove('cup-live'); li.style.removeProperty('--share'); li.querySelector('.cup-live-n')?.remove(); });
    if (!pickOf(m) && !ownsMatch(m)) return clear();
    const r = await src.act('cup-thread', { category: tab, match: m.id }).catch(() => null);
    if (!r?.counts || !slotEl.isConnected) return;
    const total = Object.values(r.counts).reduce((s, n) => s + n, 0);
    clear();
    for (const li of slotEl.querySelectorAll('li[data-row]')) {
      const n = r.counts[li.dataset.row] ?? 0;
      li.classList.add('cup-live'); li.style.setProperty('--share', `${total ? (n / total) * 100 : 0}%`);
      li.insertAdjacentHTML('beforeend', `<small class="cup-live-n">${n}</small>`);
    }
  };
  live.filter((m) => pickOf(m) || ownsMatch(m)).forEach(paintCounts);
  // A vote only changes its own matchup's buttons, so it updates them in place: no reload, no jump.
  // In a group the ballot is sent once both the 2 votes and the 1 vote are placed (half: what is
  // placed so far). Moving the 2 votes onto the card with 1 swaps the two.
  const half = {};
  body.querySelectorAll('[data-vote]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.vote, m = live.find((x) => x.id === id), btns = [...body.querySelectorAll(`[data-vote="${CSS.escape(id)}"]`)], saved = pickOf(m) ?? null, card = b.dataset.pick;
    let next, placed;
    if (m.picks === 2) {
      placed = [...(half[id] ?? saved ?? [null, null])];
      const at = b.dataset.weight === '2' ? 0 : 1;
      if (placed[at] === card) placed[at] = null;
      else { if (placed[1 - at] === card) placed[1 - at] = placed[at]; placed[at] = card; }
      next = placed[0] && placed[1] ? placed : null;
    } else next = votesFor(m, saved, card) ? null : m.cards ? [card] : card;
    const paint = () => btns.forEach((x) => {
      const on = m.picks === 2 ? placed[x.dataset.weight === '2' ? 0 : 1] === x.dataset.pick : votesFor(m, next, x.dataset.pick) > 0;
      x.setAttribute('aria-pressed', String(on));
      if (m.picks !== 2) x.textContent = on ? 'Your vote' : 'Vote';
    });
    const tell = (msg) => { const hint = btns[0].closest('.cup-match')?.querySelector('.cup-ballot'); if (hint) hint.textContent = msg; else say(msg); };
    const ask = () => tell(placed[0] ? 'Now give another card 1 vote.' : placed[1] ? 'Now give another card 2 votes.' : 'Give one card 2 votes and another card 1 vote.');
    if (m.picks === 2 && !next && !saved) { half[id] = placed; paint(); ask(); return; }
    btns.forEach((x) => { x.disabled = true; });
    try {
      await src.act('cup-vote', { category: tab, match: id, pick: next });
      if (mine) (mine.votes ??= {})[`${tab}:${id}`] = next;
      if (m.picks === 2) half[id] = next ? null : placed;
      paint();
      stageApi?.voted(id);
      paintCounts(m);
      if (next) tell('Vote saved. The count and the discussion are open below.'); else if (m.picks === 2) ask(); else say('Vote taken back. The discussion is shut again.');
    } catch (e) { tell(e.message); }
    btns.forEach((x) => { x.disabled = false; });
  }));
  body.querySelectorAll('[data-practice]').forEach((b) => b.addEventListener('click', () => act(b.dataset.practice, {}, b.dataset.practice === 'tie' ? 'The first matchup you can vote in is now tied in each lane. Close the round to see what happens.' : '')));
  body.querySelectorAll('[data-practice-set]').forEach((el) => el.addEventListener('change', () => act(el.dataset.practiceSet, { value: el.value })));
  body.querySelectorAll('.gallery-grid, .cup-pair, .cup-podium').forEach(finish);
}

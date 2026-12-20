// Winter player packs on the Packs tab (lib/player-packs.js, the collection Worker's open-player action):
// how many are waiting (one every 3 hours, up to 5), the open button, the five cards a pack deals (face
// down, click to flip) with each copy's main and two sub bonuses. Your collection (the mini's Fantasy tab, mountPlayerCollection): a tile per player, and
// a player's page listing every main and sub stat they can have (found or not) and the card you build from them
// (lib/player-collection.js, the collection Worker's build-player action).
// Drawn in the Packs tab's own look (collection.css .pack-*, .wp-*), behind its Packs / Player packs switch.
// The cards are drawn from public/data/player-pack-pool.json (scripts/gen/gen-pack-pool.js); each card
// shows the player's record from every league file (player-pool-games.json), or their pubs if they have
// no league games. Also loadPackView for the local review page (lib/mini-cards.js).
import { esc, SOURCES } from "../core.js";
import { NEXT_MINI } from "../lib/minis.js";
import { rankMults } from "../lib/mini-fantasy.js";
import { createPlayerCards, PAINT_FILTER, fitDesignCards, wirePlayerCards } from "./player-card.js";
import { applyEquipment, signingName, COLLECTION_API } from "../lib/cosmetics.js";
import { pubCardStats } from "../lib/pub-card-stats.js";
import { PLAYER_PACK_CAP, PLAYER_PACK_ODDS } from "../lib/player-packs.js";
import { METRICS } from "../lib/tiers.js";
import { pctText, SUB_COUNT } from "../lib/card-bonus.js";
import { playerProfile, bestFound, subPick, PLAYER_BUILDS_OPEN } from "../lib/player-collection.js";
import { appPacks, arrangePacks, mountPackDeck } from "./app-packs.js";

export const RARITY_COLOR = { common: "#b0b8c4", rare: "#4b8bff", epic: "#a15cff", legendary: "#ffb02e", arcana: "#ff5fa8" };
const RANK = ["common", "rare", "epic", "legendary", "arcana"];
const label = (r) => r[0].toUpperCase() + r.slice(1);
const getJson = (u) => fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const statName = (s) => METRICS[s]?.label ?? s;
export const bonusLine = (b) => `+${pctText(b.pct)}% ${statName(b.stat)}`;
// A card's main and sub bonuses, for the top of its back (collection.css .wp-front takes the top heroes' place).
export const backBonus = (c) => `<span class="wp-back-bonus" style="--wp-main:${RARITY_COLOR[c.rarity]}"><small>Main bonus</small><b>+${pctText(c.main.pct)}%</b><strong>${esc(statName(c.main.stat))}</strong><span class="wp-back-subs"><small>Sub bonuses</small>${c.subs.map((x) => `<i${x.rarity && x.rarity !== c.rarity ? ` style="color:${RARITY_COLOR[x.rarity]}"` : ""}>${esc(bonusLine(x))}</i>`).join("")}</span></span>`;

// The pool, names and card renderer, loaded once per page.
let view = null;
export function loadPackView() {
  view ??= Promise.all([getJson("data/player-pack-pool.json"), getJson("data/winter-mini-signups.json"), getJson("data/player-pool-games.json"), getJson("data/mini-pubs.json"), SOURCES[NEXT_MINI.key]?.data().catch(() => null)]).then(([pool, signups, history, pubs, league]) => {
    const players = new Map((pool?.players ?? []).map((p) => [Number(p.account), p]));
    const names = new Map((signups?.players ?? []).map((p) => [Number(p.account_id), p.name]));
    const renderer = createPlayerCards(history?.games ?? [], {});
    const statsOf = (a) => (renderer.stats.has(a) ? null : pubCardStats(pubs?.players?.[a]));
    const nameOf = (a) => names.get(Number(a)) ?? `Player ${a}`;
    // Each card names the mini team its player was drafted to ("Team Fav", the league file's names); a
    // player on no team (or before the draft) shows "Winter Mini".
    const teamOf = new Map((league?.teams ?? []).flatMap((t) => (t.players ?? []).map((x) => [Number(x.account_id), t.name])));
    // One card's HTML: the player's card at `rarity` (entry: which arcana), drawn at `pos`. A copy the pool no
    // longer has (a later mini) still draws, as the player's own plain card.
    const cardHtml = (account, rarity, pos, entry = null) => {
      const p = players.get(Number(account)), c = p?.cards.find((x) => x.rarity === rarity && (!entry || x.entry === entry)) ?? null;
      const design = c?.design ?? null, stats = statsOf(Number(account));
      const html = renderer.card({ account: Number(account), name: nameOf(account), team: teamOf.get(Number(account)) ?? "Winter Mini", ...(stats ? { stats } : {}) }, pos ?? p?.pos, { own: true, alwaysName: true, dv: mults.get(Number(account)) ?? null, ...(design ? { equipmentOverride: design } : {}) });
      return { html, design: design && !(rarity === "common" && !c.made) ? design : null, card: c };
    };
    // Fantasy's draft value multiplier per player (lib/mini-fantasy.js rankMults).
    const mmr = new Map((signups?.players ?? []).map((p) => [Number(p.account_id), p.mmr]));
    const mults = rankMults(league?.teams, (a) => mmr.get(a) ?? null);
    return { pool, players, nameOf, renderer, cardHtml, mults, updated: pool?.updated ?? null };
  });
  return view;
}

// After cards go into the page: designs painted on (applyEquipment), every card frozen so a signed-in
// owner's collection loading doesn't repaint them (lib/card-repaint.js), sized to fit, and turnable.
export function paintCards(host, designs, nameOf) {
  host.querySelectorAll("[data-pp-card]").forEach((f) => {
    const card = f.querySelector(".ft-card"), d = designs[f.dataset.ppCard];
    f.querySelectorAll(".ft-card").forEach((c) => { c.dataset.frozen = ""; });
    if (card && d) applyEquipment(card, d.design, signingName(d.account) ?? nameOf(d.account));
  });
  fitDesignCards(host);
  wirePlayerCards(host); // click to turn a card over (its stats, and a pulled copy's bonuses), ⤢ for full size
}

const ODDS = Object.entries(PLAYER_PACK_ODDS).map(([r, w]) => `<b style="color:${RARITY_COLOR[r]}">${w}% ${label(r)}</b>`).join(" · ");
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":"); };
const GOLD = "#eac47e";
// A player pack: a stack of cards with a player on the front one.
const CARDS_ICON = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 8.5 5.2 25.3a2 2 0 0 0 1.8 2.2l11.5 1.2"/><rect x="10" y="3" width="17" height="23" rx="2"/><circle cx="18.5" cy="11.5" r="3.2"/><path d="M13.2 21.5c1-3 3-4.4 5.3-4.4s4.3 1.4 5.3 4.4"/></svg>`;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let lastPulls = null, revealed = [], ownedPos = "all", openPlayer = null, draft = null;

// host: an empty element on the Packs tab. getState() -> the collection state (playerPacks,
// nextPlayerPackAt). run(action, details) -> the Worker's answer or null (the tab shows the error).
// account: the signed-in player. offset() -> server clock minus this one (ms). inventory, builds: see loadOwned.
// onCount(n): told the packs-ready count on every draw (the tab's switch shows it).
// show: "packs" (the Packs tab: packs and what one dealt) or "collection" (the mini's Fantasy tab: your
// players and the cards you build from them, mountPlayerCollection below).
export async function mountPlayerPacks(host, { getState = () => null, run, account, offset = () => 0, inventory = null, builds: buildsReader = null, onCount = null, show = "packs", fantasyHref = null }) {
  host.innerHTML = `<p class="wp-status">Loading player packs…</p>`;
  const v = await loadPackView();
  if (!host.isConnected) return;
  if (!v.players.size) { host.innerHTML = `<p class="wp-status">Player packs aren't ready yet.</p>`; return; }
  let owned = null, builds = {};
  // inventory, builds: stand-in readers (the local shop test, lib/local-shop-test.js); else the Worker's public list.
  const loadOwned = async () => {
    if (inventory) { owned = await inventory(); builds = (await buildsReader?.()) ?? {}; return; }
    const r = await getJson(`${COLLECTION_API}/player-inventory/${account}`);
    owned = r?.cards ?? []; builds = r?.builds ?? {};
  };
  await loadOwned();
  if (!host.isConnected) return;

  const designs = [];
  const bonuses = (c) => `<ul class="wp-bonus" style="--wp-main:${RARITY_COLOR[c.rarity]}"><li><span>Main</span>${esc(bonusLine(c.main))}</li>${c.subs.map((s) => `<li><span>Sub</span>${esc(bonusLine(s))}</li>`).join("")}</ul>`;
  // copy: a pulled copy, whose main and sub bonuses lead the card's back, above its stats, and
  // take the top heroes' place (collection.css .wp-front).
  const shown = (account, rarity, pos, entry, copy = null) => {
    let { html, design } = v.cardHtml(account, rarity, pos, entry);
    // The positions-played bars give way to them (collection.css .wp-front): the pack already says the copy's position.
    if (copy) html = html.replaceAll('<span class="ft-stats">', `${backBonus(copy)}$&`);
    designs.push(design ? { design, account } : null);
    return `<div class="wp-card" data-pp-card="${designs.length - 1}">${html}</div>`;
  };

  // ---- Your collection: one tile per player; open one for every card they can have, found or not ----
  const profiles = () => new Map([...v.players.values()].map((p) => [Number(p.account), playerProfile(p, owned)]));
  const buildText = (b) => `${label(b.rarity)} · ${bonusLine(b.main)}`;
  const chip = (x, kind, row, on, pickable) => `<button type="button" class="wc-chip${x.found ? " found" : ""}${on ? " on" : ""}" ${pickable ? `data-wc-${kind}="${esc(x.stat)}" data-wc-row="${esc(row.key)}"` : "disabled"} aria-pressed="${on}" title="${x.found ? "Found" : "Not found yet"}">${x.found ? "" : "<i aria-hidden=\"true\">?</i>"}<span>${esc(statName(x.stat))}</span><b>+${pctText(x.pct)}%</b></button>`;
  const collection = () => {
    const all = profiles();
    if (openPlayer != null && all.has(openPlayer)) return playerPage(all.get(openPlayer));
    openPlayer = null;
    const list = [...all.values()].filter((p) => ownedPos === "all" || p.pos === Number(ownedPos));
    const rank = (p) => RANK.indexOf(bestFound(p)?.rarity ?? "");
    list.sort((a, b) => (b.copies > 0) - (a.copies > 0) || rank(b) - rank(a) || b.found - a.found || v.nameOf(a.account).localeCompare(v.nameOf(b.account)));
    const have = [...all.values()].filter((p) => p.copies);
    const filters = [["all", "All", have.length], ...[1, 2, 3, 4, 5].map((pos) => [String(pos), `Pos ${pos}`, have.filter((p) => p.pos === pos).length])];
    return `<section class="wp-owned"><div class="wp-owned-head"><h3>Your collection <small>${have.length} / ${all.size} players</small></h3>
      <div class="pack-switch wp-filter" role="group" aria-label="Position">${filters.map(([k, l, c]) => `<button type="button" data-wp-pos="${k}" aria-pressed="${ownedPos === k}">${l}<span>${c}</span></button>`).join("")}</div></div>
      <p class="wc-help">${PLAYER_BUILDS_OPEN ? "Every pull adds to a player's pool. Open a player to see their cards, then build one from a main stat you pulled and two sub stats you rolled at any rarity." : "Every pull adds to a player's pool and is saved. Open a player to see the stats you've found. Building your Fantasy card from them opens with Winter Fantasy."}</p>
      <ul class="wc-grid">${list.map((p) => {
        const top = bestFound(p), b = builds[p.account], color = RARITY_COLOR[top?.rarity] ?? "#5a5160";
        return `<li><button type="button" class="wc-tile${p.copies ? "" : " none"}" data-wc-open="${p.account}" style="--rarity:${color}">
          <span class="wc-top"><strong>${esc(v.nameOf(p.account))}</strong><span class="wp-tag">${top ? label(top.rarity) + " · " : ""}Pos ${p.pos}</span></span>
          <span class="wc-bar"><i style="width:${Math.round((p.found / p.total) * 100)}%"></i></span>
          <span class="wc-meta">${p.copies ? `${p.found} / ${p.total} stats found` : v.players.get(Number(p.account))?.out ? "Knocked out · no longer in packs" : "Not pulled yet"}${b ? ` · <b>${esc(buildText(b))}</b>` : ""}</span></button></li>`;
      }).join("")}</ul></section>`;
  };
  const playerPage = (p) => {
    const saved = builds[p.account];
    if (draft?.account !== p.account) {
      const row = saved ? p.rows.find((r) => r.key === (saved.rarity === "arcana" && saved.entry ? `arcana:${saved.entry}` : saved.rarity)) : bestFound(p);
      draft = { account: p.account, key: row?.key ?? null, main: saved?.main.stat ?? row?.mains.find((m) => m.found)?.stat ?? null, subs: saved ? saved.subs.map((x) => subPick(x.key ? { key: x.key, stat: x.stat } : x.stat, row?.key)) : [] };
    }
    const row = p.rows.find((r) => r.key === draft.key);
    let preview = "";
    if (row && draft.main) {
      const main = row.mains.find((m) => m.stat === draft.main);
      const copy = { rarity: row.rarity, main, subs: draft.subs.map((s) => { const r = p.rows.find((y) => y.key === s.key); return { ...r?.subs.find((x) => x.stat === s.stat), rarity: r?.rarity }; }) };
      preview = `<div class="wc-preview" style="--rarity:${RARITY_COLOR[row.rarity]}"><p class="wp-rarity">${label(row.rarity)} · Pos ${p.pos}</p>${shown(p.account, row.rarity, p.pos, row.entry, copy)}<p class="wp-hint">Turn the card over for its bonuses.</p></div>`;
    }
    const ready = row && draft.main && draft.subs.length === SUB_COUNT;
    const same = saved && saved.rarity === row?.rarity && saved.main.stat === draft.main && saved.subs.map((x) => `${x.key ?? draft.key}|${x.stat}`).sort().join() === draft.subs.map((s) => `${s.key}|${s.stat}`).sort().join();
    return `<section class="wp-owned wc-player"><div class="wp-owned-head"><button type="button" class="wc-back" data-wc-close>← All players</button>
      <h3>${esc(v.nameOf(p.account))} <small>Pos ${p.pos} · ${p.found} / ${p.total} stats found · ${p.copies} cop${p.copies === 1 ? "y" : "ies"} pulled</small></h3></div>
      <div class="wc-body">${preview || `<div class="wc-preview empty"><p>Pull a card of ${esc(v.nameOf(p.account))} to start building.</p></div>`}
      <div class="wc-rows">${[...p.rows].reverse().map((r) => `<div class="wc-row${r.key === draft.key ? " current" : ""}" style="--rarity:${RARITY_COLOR[r.rarity]}">
          <h4>${label(r.rarity)}</h4>
          <p class="wc-label">Main stat <small>${r.mains.filter((m) => m.found).length} / ${r.mains.length}</small></p>
          <div class="wc-chips">${r.mains.map((m) => chip(m, "main", r, r.key === draft.key && m.stat === draft.main, m.found)).join("")}</div>
          <p class="wc-label">Sub stats <small>${r.subs.filter((x) => x.found).length} / ${r.subs.length}</small></p>
          <div class="wc-chips">${r.subs.map((x) => chip(x, "sub", r, draft.subs.some((s) => s.key === r.key && s.stat === x.stat), PLAYER_BUILDS_OPEN && x.found && x.stat !== draft.main)).join("")}</div></div>`).join("")}
        ${PLAYER_BUILDS_OPEN ? "" : `<div class="wc-save"><span>Building your Fantasy card opens with Winter Fantasy. Every pull you make is saved until then.</span></div>`}
        <div class="wc-save"${PLAYER_BUILDS_OPEN ? "" : " hidden"}><span>${saved ? `Your card: <b>${esc(buildText(saved))}</b> · ${saved.subs.map((x) => esc(bonusLine(x)) + (x.rarity && x.rarity !== saved.rarity ? ` (${label(x.rarity)})` : "")).join(" · ")}` : "No card built yet."}</span>
          <button type="button" data-wc-save ${ready && !same ? "" : "disabled"}>${same ? "Saved" : ready ? "Use this card" : `Pick a main and ${SUB_COUNT} subs`}</button></div></div></div></section>`;
  };
  const wireCollection = () => {
    host.querySelectorAll("[data-wc-open]").forEach((b) => (b.onclick = () => { openPlayer = Number(b.dataset.wcOpen); draft = null; draw(); host.querySelector(".wc-player")?.scrollIntoView({ behavior: reduced() ? "instant" : "smooth", block: "start" }); }));
    const close = host.querySelector("[data-wc-close]");
    if (close) close.onclick = () => { openPlayer = null; draft = null; draw(); host.querySelector(".wp-owned")?.scrollIntoView({ block: "start" }); };
    host.querySelectorAll("[data-wc-main]").forEach((b) => (b.onclick = () => {
      const key = b.dataset.wcRow, stat = b.dataset.wcMain;
      draft = { ...draft, key, main: stat, subs: draft.subs.filter((s) => s.stat !== stat) };
      draw();
    }));
    host.querySelectorAll("[data-wc-sub]").forEach((b) => (b.onclick = () => {
      // One of each stat: picking it at another rarity swaps it over.
      const key = b.dataset.wcRow, stat = b.dataset.wcSub, has = draft.subs.some((s) => s.key === key && s.stat === stat);
      const rest = draft.subs.filter((s) => s.stat !== stat);
      draft = { ...draft, subs: has ? rest : [...rest, { key, stat }].slice(-SUB_COUNT) };
      draw();
    }));
    const save = host.querySelector("[data-wc-save]");
    if (save) save.onclick = async () => {
      const data = await run("build-player", { player: openPlayer, key: draft.key, main: draft.main, subs: draft.subs });
      if (data?.builds) builds = data.builds;
      draw();
    };
  };

  const draw = () => {
    designs.length = 0;
    if (show === "collection") {
      host.innerHTML = PAINT_FILTER + collection();
      paintCards(host, designs, v.nameOf);
      host.querySelectorAll("[data-wp-pos]").forEach((b) => (b.onclick = () => { ownedPos = b.dataset.wpPos; draw(); }));
      wireCollection();
      return;
    }
    const st = getState() ?? {}, n = st.playerPacks ?? 0;
    onCount?.(n);
    const pulls = lastPulls?.account === account ? lastPulls.pulls : null;
    host.innerHTML = PAINT_FILTER + `<div class="pack-intro wp-intro"><div class="gift-hero">${CARDS_ICON}</div>
        <h3>${n} player pack${n === 1 ? "" : "s"} ready</h3>
        <p>Five player cards in every pack, one for each position, ${[...v.players.values()].some((p) => p.out) ? "from the Winter Mini teams still in. Knocked-out players aren't in packs any more; cards you already have stay yours." : "from every Winter Mini player."} Each copy gets a main bonus (the stat the card's owner chose, or one of the player's 3 best stats) and two random sub bonuses.</p>
        <p class="pack-odds">${ODDS} <small>Odds per card. A new player pack every 3 hours, up to ${PLAYER_PACK_CAP} stored.</small></p></div>
      <div class="pack-list wp-list">${Array.from({ length: n }, () => `<button type="button" class="pack-box available" data-wp-open style="--rarity:${GOLD}">${CARDS_ICON}<strong>Winter player pack</strong><small>5 player cards · one per position</small></button>`).join("")}${n < PLAYER_PACK_CAP ? `<div class="pack-box charging" style="--rarity:${GOLD}">${CARDS_ICON}<strong>Next player pack</strong><b data-wp-timer>--:--:--</b><small>${n} / ${PLAYER_PACK_CAP} stored</small></div>` : ""}</div>
      ${pulls ? `<div class="pack-results wp-results" aria-live="polite"><h3 data-wp-heading></h3><div class="wp-pulls">${pulls.map((c, i) => `<div class="wp-pull${revealed[i] ? " revealed" : ""}" style="--rarity:${RARITY_COLOR[c.rarity]};--delay:${i * 80}ms">
          <button type="button" class="wp-back" data-wp-flip="${i}" aria-label="Reveal the Pos ${c.pos} card">${CARDS_ICON}<b>AD2L</b><span>Pos ${c.pos}</span></button>
          <div class="wp-front"><p class="wp-rarity">${label(c.rarity)} · Pos ${c.pos}</p>${shown(c.account, c.rarity, c.pos, c.entry, c)}<p class="wp-hint">Turn the card over for its bonuses.</p></div></div>`).join("")}</div>
          <button type="button" class="wp-reveal-all" data-wp-reveal-all>Reveal all</button></div>` : ""}
      ${fantasyHref ? `<p class="wc-help wp-fantasy-link">Your players and the cards you build from them are on <a href="${esc(fantasyHref)}">the Winter Mini's Fantasy tab</a>.</p>` : ""}`;
    arrangePacks(host);
    paintCards(host, designs, v.nameOf);
    const heading = host.querySelector("[data-wp-heading]"), all = host.querySelector("[data-wp-reveal-all]");
    const say = () => {
      const k = revealed.filter(Boolean).length;
      if (heading) heading.textContent = k === 5 ? "Pack opened" : k ? `${k} of 5 revealed` : appPacks(host) ? "Tap a card to reveal it" : "Click a card to reveal it";
      if (all) all.hidden = k === 5;
    };
    say();
    host.querySelectorAll("[data-wp-flip]").forEach((b) => (b.onclick = () => { const i = Number(b.dataset.wpFlip); revealed[i] = true; b.closest(".wp-pull").classList.add("revealed"); say(); }));
    if (all) all.onclick = () => host.querySelectorAll(".wp-pull:not(.revealed) [data-wp-flip]").forEach((b, i) => setTimeout(() => b.click(), reduced() ? 0 : i * 120));
    if (pulls) mountPackDeck(host.querySelector(".wp-results"));
    host.querySelectorAll("[data-wp-pos]").forEach((b) => (b.onclick = () => { ownedPos = b.dataset.wpPos; draw(); }));
    wireCollection();
    host.querySelectorAll("[data-wp-open]").forEach((b) => (b.onclick = async () => {
      host.querySelectorAll(".wp-pull:not(.revealed) [data-wp-flip]").forEach((x) => x.click());
      const data = await run("open-player", {});
      if (!data?.pulls) return draw();
      lastPulls = { account, pulls: data.pulls }; revealed = [];
      owned = [...owned, ...data.pulls];
      draw();
      host.querySelector(".wp-results")?.scrollIntoView({ behavior: reduced() ? "instant" : "smooth", block: "start" });
    }));
    tick();
  };
  let retryAt = 0;
  const tick = () => {
    const t = host.querySelector("[data-wp-timer]"), at = getState()?.nextPlayerPackAt;
    if (!t) return;
    if (at == null) { t.textContent = "soon"; return; }
    const left = at - Date.now() - offset();
    t.textContent = clock(left);
    if (left <= 0 && Date.now() > retryAt) { retryAt = Date.now() + 15000; run("session", {}).then((d) => d && host.isConnected && draw()); }
  };
  if (show === "collection") return draw();
  const timer = setInterval(() => (host.isConnected ? tick() : clearInterval(timer)), 1000);
  draw();
}

// The mini's Fantasy tab: your collection only (no packs). Same options as mountPlayerPacks.
export const mountPlayerCollection = (host, opts) => mountPlayerPacks(host, { ...opts, show: "collection" });
// The next collection draw opens this player's page (their stats and the card you build), e.g. the lineup's Adjust stats.
export const openPlayerBuild = (account) => { openPlayer = Number(account); draft = null; };

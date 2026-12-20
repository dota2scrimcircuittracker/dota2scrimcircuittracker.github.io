// Winter Mini Fantasy (#/winter26/fantasy; rules lib/mini-fantasy.js, scores lib/mini-fantasy-score.js).
// Three tabs (?tab=):
// - Lineup (default): tonight's five picks in the display case league Fantasy uses (pages/fantasy.js), over
//   a deck of every player you've pulled (your built card, else a default). Each card shows its built rarity and design, with its main
//   and two sub bonuses on the back. Saving goes through the Worker (action mini-lineup), which copies each
//   card's bonuses into the lineup. Players on a knocked-out team (lib/mini-schedule.js eliminatedTeams) are
//   marked Out and can't be picked, unless you own too few others to fill five slots. Below: every night's lineups once it locks, with scores.
// - Your cards: your collection and the card builder (parts/player-packs.js mountPlayerCollection).
// - Leaderboard: the mini's standings and each night's.
import { cardSession, lineupDraft } from "../lib/gallery-state.js";
import { esc, SOURCES, sortableTable, setRoutedAt } from "../core.js";
import { teamFor, eliminatedTeams } from "../lib/mini-schedule.js";
import { miniGroupStage } from "./mini-schedule.js";
import { commonName, readableName } from "../lib/nicknames.js";
import { strangerNames } from "../lib/scout.js";
import { NEXT_MINI } from "../lib/minis.js";
import { COLLECTION_API } from "../lib/cosmetics.js";
import { METRICS } from "../lib/tiers.js";
import { statsFor } from "../lib/card-bonus.js";
import { GAMES_COUNTED } from "../lib/fantasy.js";
import { MINI_SLOTS, miniNights, openNight } from "../lib/mini-fantasy.js";
import { scoreMiniEntry, scorePick, miniBoard, nightGames } from "../lib/mini-fantasy-score.js";
import { fantasyCards } from "../lib/player-collection.js";
import { loadPackView, paintCards, backBonus, bonusLine, RARITY_COLOR, mountPlayerCollection, openPlayerBuild } from "./player-packs.js";
import { PAINT_FILTER, fitDesignCards, mainPositions } from "./player-card.js";

const POS_SHORT = { 1: "Carry", 2: "Mid", 3: "Offlane", 4: "Soft support", 5: "Hard support" };
const TABS = [["lineup", "Lineup"], ["cards", "Your cards"], ["points", "Player points"], ["board", "Leaderboard"]];
const label = (r) => r[0].toUpperCase() + r.slice(1);
const statName = (s) => METRICS[s]?.label ?? s;
const at = (ms) => new Date(ms).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const nightName = (n) => `Night ${n.n} · ${new Date(`${n.key}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}`;
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const getJson = (u) => fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
// On a local preview ?fantasy_now=<ms> stands in for now (to see a locked night before it happens).
const nowMs = () => (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && Number(new URLSearchParams(location.search).get("fantasy_now"))) || Date.now();

// Bonus stats that do nothing in the slot: not on that position's list.
const offList = (card, pos) => [card.main, ...card.subs].filter((b) => !statsFor(pos).includes(b.stat));

// host: the page's section. account: the signed-in Steam account or null. run(action, details): the Worker,
// errors shown on the page (null on failure). signIn: starts the Steam sign-in. inventory, builds: the local
// shop test's readers (lib/local-shop-test.js), else the Worker's public lists. localName: the test account's name.
export async function mountMiniFantasy(host, { account, run, signIn, inventory = null, builds: buildsReader = null, localName = null }) {
  let tab = new URLSearchParams(location.search).get("tab");
  if (!TABS.some(([k]) => k === tab)) tab = "lineup";
  host.innerHTML = `<nav class="pack-switch mf-tabs" aria-label="Fantasy">${TABS.map(([k, l]) => `<button type="button" data-mf-tab="${k}" aria-pressed="${k === tab}">${l}</button>`).join("")}</nav><div class="mf-body"><p class="wp-status">Loading Fantasy…</p></div>`;
  const body = host.querySelector(".mf-body");
  host.querySelectorAll("[data-mf-tab]").forEach((b) => (b.onclick = () => {
    const q = new URLSearchParams(location.search);
    if (b.dataset.mfTab === "lineup") q.delete("tab"); else q.set("tab", b.dataset.mfTab);
    history.replaceState(history.state, "", `${location.pathname}${q.toString() ? `?${q}` : ""}${location.hash}`);
    setRoutedAt(location.href);
    mountMiniFantasy(host, { account, run, signIn, inventory, builds: buildsReader, localName });
  }));
  const local = !!inventory;
  const packQuery = new URLSearchParams({ pack: "player", from: "fantasy" });
  if (local) {
    const flags = new URLSearchParams(location.search);
    packQuery.set("testShop", (flags.get("testShop") || "me").replace(/-reset$/, "").replace(/^reset$/, "1"));
    if (flags.has("fantasy_now")) packQuery.set("fantasy_now", flags.get("fantasy_now"));
    const link = host.closest("#app")?.querySelector('.page-head a[href*="gallery/packs"]');
    if (link) link.href = "#/gallery/packs?" + packQuery;
  }
  if (tab === "cards") {
    if (account == null) { body.innerHTML = signInBox("to open packs' cards and build yours"); body.querySelector("[data-signin]").onclick = signIn; return; }
    return mountPlayerCollection(body, { run, account, inventory, builds: buildsReader });
  }

  const nights = miniNights(), now = nowMs();
  const [v, league, list, mineRes, inv] = await Promise.all([
    loadPackView(), SOURCES[NEXT_MINI.key]?.data().catch(() => null),
    local ? null : getJson(`${COLLECTION_API}/mini-fantasy`),
    account != null && local ? run("mini-mine", {}) : null,
    account == null ? null : local ? Promise.all([inventory(), buildsReader?.()]).then(([cards, builds]) => ({ cards, builds })) : getJson(`${COLLECTION_API}/player-inventory/${account}`),
  ]);
  if (!body.isConnected) return;
  const matches = league?.games ?? [];
  // Every lineup: the Worker's list (picks only for locked nights), or the local test's own.
  const entries = local ? (mineRes?.entries ?? []).map((e) => ({ ...e, nickname: localName })) : (list?.entries ?? []);
  // Names as the Feed and Arcana Cup show them: league name, site nickname, a roster (the mini's, then
  // AD2L's), then Steam. Most players never set a site nickname.
  const allTeams = await SOURCES.all.data().then((d) => d.teams).catch(() => []);
  const roster = new Map([...allTeams, ...(league?.teams ?? [])].flatMap((t) => (t.players ?? []).map((p) => [String(p.account_id), p.name])).filter(([, n]) => n));
  const strangers = await strangerNames([...new Set(entries.map((e) => String(e.account)))].filter((a) => !roster.has(a) && !commonName(a))).catch(() => new Map());
  if (!body.isConnected) return;
  const nameOfEntry = (e) => (Number(e.account) === Number(account) && localName) || commonName(e.account) || readableName(e.nickname) || roster.get(String(e.account)) || strangers.get(String(e.account)) || `Player ${e.account}`;
  // Every player you've pulled: your build, else their default card (lib/player-collection.js fantasyCards).
  const builds = fantasyCards(v.pool?.players, inv?.cards ?? [], inv?.builds ?? {});
  const open = openNight(nights, now);

  if (tab === "points") { mountPointsTab(body, league, matches, nights, now, v); return; }
  if (tab === "board") { body.innerHTML = boardHtml(entries, nights, matches, now, nameOfEntry, account, list == null && !local, v.mults); return; }

  // ---- Lineup ----
  const designs = [];
  // A built card as the deck and the case show it: its rarity's design, bonuses on the back.
  const cardOf = (b, pos) => {
    let { html, design } = v.cardHtml(b.account, b.rarity, pos, b.entry);
    html = html.replaceAll('<span class="ft-stats">', `${backBonus(b)}$&`);
    designs.push(design ? { design, account: b.account } : null);
    return { html, i: designs.length - 1 };
  };
  // My saved lineup for the open night: the Worker returns it to me through mini-mine (public lists hide it).
  let mine = null;
  if (open && account != null) {
    const m = local ? mineRes : await run("mini-mine", {});
    mine = (m?.entries ?? []).find((e) => e.night === open.key) ?? null;
    if (!body.isConnected) return;
  }
  const built = Object.values(builds).map((b) => ({ ...b, account: Number(b.account) }));
  // Players whose team is knocked out: no games left, so no new picks of them. A lineup needs five players,
  // so with fewer than five still in, the rest stay pickable to fill it (they score 0).
  const ctx = open && built.length ? await miniGroupStage(SOURCES[NEXT_MINI.key]) : null;
  if (!body.isConnected) return;
  const outTeams = ctx ? eliminatedTeams(ctx.playoffs, ctx.d.teams) : new Set();
  const out = new Set((ctx?.d.teams ?? []).filter((t) => outTeams.has(t.id)).flatMap((t) => (t.players ?? []).map((p) => Number(p.account_id))));
  const short = built.filter((b) => !out.has(b.account)).length < MINI_SLOTS.length;
  let picker;
  let picks = MINI_SLOTS.map((s) => {
    const a = Number(mine?.picks?.[s - 1]?.account);
    return builds[a] ? a : null;
  });
  let captain = mine ? Number(mine.captain) : null, activeSlot = picks.indexOf(null) + 1 || 1;
  const draft = cardSession(account, `${NEXT_MINI.key}-lineup-${open?.key}`, local);
  const restored = lineupDraft(draft.read(), mine?.at ?? null, builds);
  if (restored) ({ picks, captain, slot: activeSlot } = restored);
  if (!open) picker = `<div class="panel empty"><strong>Winter Fantasy is over</strong>Every night has locked. The final standings are on the Leaderboard tab.</div>`;
  else if (account == null) picker = signInBox("to build your cards and pick a lineup");
  else if (!built.length) picker = `<div class="panel empty"><strong>No cards yet</strong>Your lineup uses the player cards you own. <a href="#/gallery/packs?${esc(packQuery.toString())}">Open player packs</a>, and every player you pull can play.</div>`;
  else {
    const choice = (b, slot) => {
      const { html, i } = cardOf(b, slot), off = offList(b, slot);
      const gone = out.has(b.account);
      return `<div class="ft-choice mf-choice${gone ? " mf-out" : ""}" data-pick="${b.account}" style="--rarity:${RARITY_COLOR[b.rarity]}"><div class="mf-card" data-pp-card="${i}">${html}</div>
        <div class="ft-choice-controls"><span class="ft-choice-name">${esc(v.nameOf(b.account))}${gone ? ' <b class="mf-out-tag">Out</b>' : ""} <small class="mf-rarity">${label(b.rarity)} · Pos ${v.players.get(b.account)?.pos ?? "?"}${b.auto ? " · default" : ""}</small></span>
          <span class="mf-bonus">${esc(bonusLine(b.main))}${b.subs.map((x) => ` · ${esc(bonusLine(x))}`).join("")}</span>
          ${gone ? `<span class="mf-warn">Their team is knocked out, so they score 0.</span>` : ""}
          ${off.length ? `<span class="mf-warn">${off.map((x) => esc(statName(x.stat))).join(", ")} ${off.length === 1 ? "isn't" : "aren't"} scored at Pos ${slot}: ${off.length === 1 ? "that bonus adds" : "those bonuses add"} nothing here.</span>` : ""}
          <button type="button" class="ft-choice-pick" data-act="pick" aria-pressed="false">Pick for pos ${slot}</button>
        </div></div>`;
    };
    const posOf = (b) => v.players.get(b.account)?.pos;
    const rank = (a, b) => out.has(a.account) - out.has(b.account) || ["arcana", "legendary", "epic", "rare", "common"].indexOf(a.rarity) - ["arcana", "legendary", "epic", "rare", "common"].indexOf(b.rarity) || v.nameOf(a.account).localeCompare(v.nameOf(b.account));
    const deck = (slot) => {
      const here = built.filter((b) => posOf(b) === slot).sort(rank), rest = built.filter((b) => posOf(b) !== slot).sort(rank);
      return `<div class="ft-deck" data-deck="${slot}" role="tabpanel" aria-label="Pos ${slot} ${POS_SHORT[slot]}" hidden>
        ${here.length ? `<div class="ft-grid">${here.map((b) => choice(b, slot)).join("")}</div>` : `<p class="ft-note">You don't have a Pos ${slot} player yet. Anyone can play here, scored as Pos ${slot}.</p>`}
        ${rest.length ? `<details class="ft-rest"${here.length ? "" : " open"}><summary>Other positions (${rest.length})</summary><div class="ft-grid">${rest.map((b) => choice(b, slot)).join("")}</div></details>` : ""}
      </div>`;
    };
    picker = `<section class="ft-week">
      <h2>${esc(nightName(open))} <span class="ft-lock">Picks lock ${esc(at(open.lock))}</span></h2>
      <div class="ft-case">
        <div class="ft-case-title"><span>Your picks</span><span>Choose one captain for 2× points</span></div>
        <div class="ft-lineup" role="tablist" aria-label="Your lineup">${MINI_SLOTS.map((s) => `<div class="ft-slot" data-slot="${s}"><div class="ft-stage"></div><button type="button" class="ft-plinth" role="tab" aria-selected="false"><span class="ft-slot-pos">Pos ${s}</span><span class="ft-slot-role">${POS_SHORT[s]}</span></button><button type="button" class="ft-captain" data-captain-slot="${s}" disabled>Make captain</button><button type="button" class="mf-adjust" data-adjust-slot="${s}" disabled>Adjust stats</button></div>`).join("")}</div>
      </div>
      ${MINI_SLOTS.map(deck).join("")}
      <div class="ft-save mf-savebar" data-state="idle"><span class="mf-save-dot" aria-hidden="true"></span>
        <span class="ft-msg" id="mf-msg" role="status" aria-live="polite"></span>
        <button type="button" class="primary" id="mf-save" disabled>Save now</button></div>
      <p class="ft-note">Picks save on their own once all five slots and a captain are set. ${!out.size ? "Every player you've pulled can play." : short ? "You own fewer than five players still in, so knocked-out ones can fill the gaps. They score 0." : "Players on knocked-out teams can't be picked."} Their card is the one you built, else a default: their rarest card with its best main and the two biggest subs you've rolled. Rebuilt a card after saving? Tap Save again to use the new bonuses tonight.</p>
    </section>`;
  }

  body.innerHTML = `${PAINT_FILTER}${howHtml()}${picker}<section class="ft-last"><h2>Lineups</h2>${lineupsHtml(entries, nights, matches, now, v, nameOfEntry, account, list == null && !local)}</section>`;
  body.querySelector("[data-signin]")?.addEventListener("click", signIn);
  body.querySelector("[data-mf-go]")?.addEventListener("click", (e) => { e.preventDefault(); host.querySelector('[data-mf-tab="cards"]').click(); });
  paintCards(body, designs, v.nameOf);
  if (!open || account == null || !built.length) return;

  const nameOf = (a) => v.nameOf(a);
  // The case shows each pick face up on its pedestal: a copy of its deck card (pages/fantasy.js does the same).
  // A Twin Card copies its wrapper and both designs, so the staged card turns to its other design like the deck's.
  const copy = (c) => {
    const twin = c.parentElement?.classList.contains("ft-twin") ? c.parentElement : null;
    const m = (twin ?? c).cloneNode(true);
    if (twin) { delete m.dataset.held; delete m.dataset.still; }
    for (const k of twin ? m.querySelectorAll(":scope > .ft-card") : [m]) {
      k.classList.remove("picked", "flipped", "pickup");
      k.classList.add("ft-mini");
      k.removeAttribute("data-taken");
      k.querySelector(".ft-turn")?.setAttribute("aria-expanded", "false");
      k.querySelector(".ft-front")?.removeAttribute("aria-hidden");
      k.querySelector(".ft-back")?.setAttribute("aria-hidden", "true");
    }
    return m.outerHTML;
  };
  const sync = () => {
    if (!picks.includes(captain)) captain = null;
    draft.write({ picks, captain, slot: activeSlot, savedAt });
    for (const b of body.querySelectorAll(".ft-slot")) {
      const s = Number(b.dataset.slot), a = picks[s - 1], c = a != null && body.querySelector(`.ft-deck[data-deck="${s}"] .ft-choice[data-pick="${a}"] .ft-card`);
      const cap = b.querySelector("[data-captain-slot]");
      cap.disabled = !c;
      cap.setAttribute("aria-pressed", String(a != null && a === captain));
      cap.textContent = a != null && a === captain ? "Captain · 2×" : "Make captain";
      const adj = b.querySelector("[data-adjust-slot]");
      adj.disabled = !c;
      adj.setAttribute("aria-label", c ? `Adjust stats: ${nameOf(a)}'s card` : `Pick a player in position ${s} to adjust their card`);
      b.querySelector(".ft-plinth").setAttribute("aria-selected", String(s === activeSlot));
      b.querySelector(".ft-plinth").setAttribute("aria-label", `Pos ${s}, ${POS_SHORT[s]}: ${c ? `${nameOf(a)}${out.has(a) ? ", knocked out" : ""}` : "empty"}`);
      b.classList.toggle("active", s === activeSlot);
      b.classList.toggle("filled", !!c);
      b.classList.toggle("mf-out", !!c && out.has(a));
      if (b.dataset.acc !== String(c ? a : "")) {
        b.dataset.acc = c ? a : "";
        const stage = b.querySelector(".ft-stage");
        stage.innerHTML = c ? `<div class="mf-card">${copy(c)}</div>` : `<span class="ft-empty" aria-hidden="true"><b>${s}</b>Open</span>`;
        if (c) fitDesignCards(stage);
      }
    }
    for (const dk of body.querySelectorAll(".ft-deck")) {
      const s = Number(dk.dataset.deck);
      dk.hidden = s !== activeSlot;
      for (const ch of dk.querySelectorAll(".ft-choice[data-pick]")) {
        const a = Number(ch.dataset.pick), where = picks.indexOf(a) + 1, btn = ch.querySelector("[data-act=pick]");
        ch.classList.toggle("picked", where === s);
        ch.querySelector(".ft-card")?.classList.toggle("picked", where === s);
        btn.setAttribute("aria-pressed", String(where === s));
        // Out: can be dropped from the slot they're in, not picked or moved.
        btn.disabled = out.has(a) && !short && where !== s;
        btn.textContent = btn.disabled ? "Out of the mini" : where === s ? "Picked · tap to drop" : where ? `In pos ${where} · move here` : `Pick for pos ${s}`;
        ch.dataset.taken = where && where !== s ? `In pos ${where}` : "";
      }
    }
  };
  // Cards turn over when clicked (paintCards wires it): the back leads with the card's bonuses.
  for (const b of body.querySelectorAll(".ft-slot")) b.addEventListener("click", (e) => {
    if (e.target.closest(".ft-card")) return;
    if (e.target.closest("[data-captain-slot]")) { captain = picks[Number(b.dataset.slot) - 1]; sync(); queueSave(); return; }
    // Adjust stats: that player's page on Your cards, where you build their card's bonuses.
    if (e.target.closest("[data-adjust-slot]")) { openPlayerBuild(picks[Number(b.dataset.slot) - 1]); host.querySelector('[data-mf-tab="cards"]').click(); return; }
    activeSlot = Number(b.dataset.slot); sync();
  });
  body.querySelectorAll(".ft-deck").forEach((dk) => dk.addEventListener("click", (ev) => {
    const ch = ev.target.closest(".ft-choice[data-pick]"), btn = ev.target.closest("[data-act=pick]");
    if (!ch || !btn) return;
    const a = Number(ch.dataset.pick), s = Number(dk.dataset.deck);
    if (picks[s - 1] === a) { picks[s - 1] = null; sync(); queueSave(); return; }
    const was = picks.indexOf(a);
    if (was >= 0) picks[was] = null;
    picks[s - 1] = a;
    const slot = body.querySelector(`.ft-slot[data-slot="${s}"]`);
    slot?.classList.remove("pop"); void slot?.offsetWidth; slot?.classList.add("pop");
    sync();
    queueSave();
    // All five in but no captain: bring the captain buttons into view, since the lineup can't save without one.
    if (!picks.includes(null) && captain == null) body.querySelector(".ft-lineup")?.scrollIntoView({ block: "nearest", behavior: reduceMotion() ? "instant" : "smooth" });
    const next = picks.findIndex((x, i) => x == null && i > s - 1), any = next >= 0 ? next : picks.indexOf(null);
    if (any >= 0) setTimeout(() => {
      if (!body.isConnected || picks[s - 1] !== a || activeSlot !== s) return;
      activeSlot = any + 1; sync(); body.querySelector(".ft-lineup")?.scrollIntoView({ block: "nearest", behavior: reduceMotion() ? "instant" : "smooth" });
    }, reduceMotion() ? 0 : 600);
  }));
  body.addEventListener("animationend", (ev) => { if (ev.animationName === "ft-land") ev.target.closest(".ft-slot")?.classList.remove("pop"); });
  // Autosave (ticket FB-TCG1RI: on a phone the Save button sat below the fold). Once all five slots and a
  // captain are set, each change saves after a short pause. The bar under the decks sticks to the bottom of
  // the screen and says what's saved, what's missing, or what went wrong. A lineup that's incomplete again
  // isn't sent: the last saved one still counts, and the bar says so.
  const bar = body.querySelector(".mf-savebar"), msg = body.querySelector("#mf-msg"), again = body.querySelector("#mf-save");
  const keyOf = () => JSON.stringify([picks, captain]);
  let savedKey = mine ? JSON.stringify([MINI_SLOTS.map((s) => Number(mine.picks?.[s - 1]?.account)), Number(mine.captain)]) : null;
  let savedAt = mine?.at ?? null, timer = null, saving = false, failed = false;
  // The button is always there: disabled while there's nothing it could save.
  const show = (state, text, button = "Save now", enabled = false) => {
    bar.dataset.state = state; msg.textContent = text;
    again.textContent = button; again.disabled = !enabled;
  };
  const status = () => {
    if (saving) return show("saving", "Saving…", "Saving…");
    if (nowMs() >= open.lock) return show("todo", "Picks locked for this night. Reopen Lineup to see the next night.", "Locked");
    const missing = MINI_SLOTS.filter((s) => picks[s - 1] == null);
    const keep = savedKey ? " Your last saved lineup still counts." : "";
    if (missing.length) return show("todo", `Not saved: pick ${missing.map((s) => `Pos ${s}`).join(", ")}.${keep}`);
    if (!picks.includes(captain)) return show("todo", `Not saved: choose a captain with the button under one of your picks.${keep}`);
    const gone = short ? [] : picks.filter((a) => out.has(a)).map(nameOf);
    const swap = gone.length ? ` Knocked out, scoring 0: ${gone.join(", ")}. Swap before picks lock.` : "";
    if (failed) {
      const reason = host.querySelector(".wp-error")?.textContent;
      return show("error", reason ? `Couldn’t save. ${reason}` : "Couldn’t save. Your picks are still here.", "Try again", true);
    }
    if (keyOf() === savedKey) return show(swap ? "todo" : "saved", `Saved ${at(savedAt)} · changes save on their own${swap && `.${swap}`}`, "Save again", true);
    if (!timer) return show("todo", "Unsaved lineup restored on this device.", "Save now", true);
    return show("saving", "Saving…", "Save now", true);
  };
  const save = async () => {
    clearTimeout(timer); timer = null;
    if (!body.isConnected) return;
    if (nowMs() >= open.lock || saving || picks.includes(null) || !picks.includes(captain)) return status();
    const key = keyOf();
    saving = true; failed = false; status();
    const r = await run("mini-lineup", { night: open.key, picks: [...picks], captain });
    saving = false;
    if (!body.isConnected) return;
    if (r?.entry) { savedKey = key; savedAt = r.entry.at ?? Date.now(); draft.write({ picks, captain, slot: activeSlot, savedAt }); host.querySelector(".wp-error")?.remove(); }
    else failed = true;
    // Changed again while that save was in flight: save the newer lineup too.
    if (!failed && keyOf() !== savedKey) return queueSave();
    status();
  };
  function queueSave() {
    clearTimeout(timer); timer = null; failed = false;
    if (!picks.includes(null) && picks.includes(captain) && keyOf() !== savedKey) timer = setTimeout(save, 600);
    status();
  }
  again.onclick = () => save();
  // Leaving with a save still pending or failed: ask first.
  const unsaved = (e) => {
    if (!body.isConnected) return removeEventListener("beforeunload", unsaved);
    if (timer || saving || failed) { e.preventDefault(); e.returnValue = ""; }
  };
  addEventListener("beforeunload", unsaved);
  status();
  sync();
}

const signInBox = (why) => `<div class="panel empty"><strong>Sign in with Steam</strong><p>Sign in ${esc(why)}. Only your Steam ID is shared.</p><button type="button" class="primary" data-signin>Sign in</button></div>`;

const howHtml = () => `<details class="mf-how"><summary>ⓘ How Winter Fantasy scores</summary>
  <ul>
    <li>One lineup per mini night: five players, Pos 1 to Pos 5. Picks lock when the night starts, 9 PM Eastern.</li>
    <li>Any player you've pulled can play until their team is knocked out. Without a built card they use a default: their rarest card, its best main and the two biggest subs you've rolled. Build your own on the Your cards tab.</li>
    <li>Each pick scores like league Fantasy: every game that night read as the slot's position, best ${GAMES_COUNTED} added.</li>
${miniNights().filter((n) => n.oneGame).map((n) => `    <li><b>${esc(nightName(n))}</b> is different: only each pick's best game counts, and it counts double, card bonus included. The best game is chosen with that card's bonuses in, so the same player can count a different game on a different card.</li>\n`).join("")}    <li>The card adds its bonuses on those games: a +10% GPM main gives 10% more GPM points. A stat the slot's position doesn't score adds nothing.</li>
    <li>Draft value: base points are scaled by what the player went for in the auction, from ×1.2 for the cheapest to ×0.9 for the dearest, in a straight line. Captains are placed by MMR.</li>
    <li>Your captain's base points count double. Captain and draft value don't change the card bonus.</li>
    <li>Saving copies each card's bonuses into the lineup. Rebuilt a card? Save again to use it that night.</li>
  </ul></details>`;

// One pick in a scored lineup: name, card, base and bonus.
const pickRow = (p, v, night) => `<tr><td>Pos ${p.pos}</td><td>${esc(v.nameOf(p.account))}${p.captain ? ' <span class="ft-pick-captain">C · 2×</span>' : ""}</td>
  <td><span class="mf-rarity" style="color:${RARITY_COLOR[p.card.rarity]}">${label(p.card.rarity)}</span> ${esc(bonusLine(p.card.main))}</td>
  <td class="num"><span title="${night.oneGame ? `Best game ${(p.raw / 2).toFixed(1)} × 2` : `${p.raw.toFixed(1)} game points`} × ${p.mult.toFixed(2)} draft value">${p.base.toFixed(1)}</span> <small class="mf-mult">×${p.mult.toFixed(2)}</small>${p.captain ? " ×2" : ""}</td><td class="num">+${p.bonus.toFixed(1)}</td><td class="num"><b>${p.points.toFixed(1)}</b></td></tr>`;

function lineupsHtml(entries, nights, matches, now, v, nameOfEntry, me, failed) {
  if (failed) return `<div class="panel empty">Couldn't load lineups.</div>`;
  const shown = [...nights].reverse().filter((n) => entries.some((e) => e.night === n.key));
  if (!shown.length) return `<div class="panel empty">No lineups yet.</div>`;
  return shown.map((n, i) => {
    const here = entries.filter((e) => e.night === n.key).sort((a, b) => nameOfEntry(a).localeCompare(nameOfEntry(b)));
    if (n.lock > now) return `<details class="ft-saved-week"${i ? "" : " open"}><summary>${esc(nightName(n))} · ${here.length} entered</summary><p class="ft-note">Lineups show when picks lock, ${esc(at(n.lock))}.</p></details>`;
    return `<details class="ft-saved-week"${i ? "" : " open"}><summary>${esc(nightName(n))}</summary><div class="ft-saved-entries">${here.map((e) => {
      const s = scoreMiniEntry(e, n, matches, v.mults);
      return `<details class="ft-entry"><summary>${esc(nameOfEntry(e))}${Number(e.account) === Number(me) ? " · You" : ""}<span class="ft-total">${s.points.toFixed(1)} fantasy points</span></summary>
        <div class="table-wrap"><table class="ft-table"><thead><tr><th>Slot</th><th>Player</th><th>Card</th><th class="num">Base</th><th class="num">Card bonus</th><th class="num">Points</th></tr></thead><tbody>${s.picks.map((p) => pickRow(p, v, n)).join("")}</tbody></table></div></details>`;
    }).join("")}</div></details>`;
  }).join("");
}

function boardHtml(entries, nights, matches, now, nameOfEntry, me, failed, mults) {
  if (failed) return `<div class="panel empty">Couldn't load the leaderboard.</div>`;
  const board = miniBoard(entries, nights, matches, now, nameOfEntry, mults);
  if (!board.length) return `<div class="panel empty"><strong>No scores yet</strong>The board fills in once the first night locks.</div>`;
  const row = (r, i, pts, extra = "") => `<tr${r.account === Number(me) ? ' class="ft-me"' : ""}><td>${i + 1}</td><td>${esc(r.name)}</td>${extra}<td class="num"><b>${pts.toFixed(1)}</b></td></tr>`;
  const nightBoards = [...nights].reverse().filter((n) => n.lock <= now).map((n) => {
    const rows = board.map((r) => ({ ...r, here: r.nights.find((x) => x.night === n.key) })).filter((r) => r.here).sort((a, b) => b.here.points - a.here.points);
    return `<h3>${esc(nightName(n))}</h3>${rows.length ? `<div class="table-wrap"><table class="ft-table"><thead><tr><th>#</th><th>Name</th><th class="num">Fantasy points</th></tr></thead><tbody>${rows.map((r, i) => row(r, i, r.here.points)).join("")}</tbody></table></div>` : `<p class="ft-note">No lineups.</p>`}`;
  }).join("");
  return `<section class="ft-board-wrap"><h2>Winter Mini leaderboard</h2><div class="table-wrap"><table class="ft-table ft-board"><thead><tr><th>#</th><th>Name</th><th class="num">Nights</th><th class="num">Fantasy points</th></tr></thead><tbody>
    ${board.map((r, i) => row(r, i, r.points, `<td class="num">${r.nights.length}</td>`)).join("")}</tbody></table></div></section>
    <section class="ft-board-wrap"><h2>Each night</h2>${nightBoards}</section>`;
}

// Player points: what every Winter Mini player scored on a night before any lineup touches it. Each is
// scored at their main position (the pool's, as the decks sort them), the night's counted games (raw),
// then x their draft value (base). No card bonus, no captain x2: what a pick at their own position starts from.
function pointsRows(league, matches, night, v) {
  const games = nightGames(matches, night);
  if (!games.length) return [];
  const played = mainPositions(matches);
  return (league?.teams ?? []).flatMap((t) => (t.players ?? []).map((p) => ({ account: Number(p.account_id), name: p.name, team: t.name }))).flatMap((p) => {
    const pos = v.players.get(p.account)?.pos ?? played.get(p.account);
    if (!pos) return [];
    const r = scorePick(p.account, pos, night, games, matches, { mult: v.mults?.get(p.account) ?? 1 });
    if (!r.games.length) return [];
    return [{ ...p, pos, raw: r.raw, mult: r.mult, base: r.base, games: r.games }];
  }).sort((a, b) => b.base - a.base || a.name.localeCompare(b.name));
}

// Filters and sort kept while the tab is redrawn: group key ("" = every group) and position (0 = every position).
const pointsView = { group: "", pos: 0, key: "base", dir: "desc" };
async function mountPointsTab(body, league, matches, nights, now, v) {
  const started = nights.filter((n) => n.lock <= now || nightGames(matches, n).length);
  if (!league) { body.innerHTML = `<div class="panel empty">Couldn't load the Winter Mini's games.</div>`; return; }
  if (!started.length) { body.innerHTML = `<div class="panel empty"><strong>No games yet</strong>Players' points show once the first night's games are played.</div>`; return; }
  // The mini's groups (public/data/<mini>-groups.json), each as its teams' names in the league file.
  const g = await getJson(`data/${NEXT_MINI.key}-groups.json`);
  if (!body.isConnected) return;
  const groups = (g?.groups ?? []).map((x) => ({ key: x.key, teams: new Set(x.teams.map((n) => teamFor(n, league.teams)?.name).filter(Boolean)) })).filter((x) => x.teams.size);
  const f1 = (x) => x.toFixed(1);
  const game = (g) => `<span class="mf-pg${g.counted ? "" : " mf-pg-drop"}" title="${esc(at(g.time * 1000))}${g.counted ? "" : ": not counted, only the best " + (started[idx].oneGame ? "game scores" : GAMES_COUNTED + " games score")}${g.sub ? ` · ${esc(g.sub.name)} stood in` : ""}">${f1(g.score)}</span>`;
  const columns = [
    ["name", "Player", (x, r) => esc(x || v.nameOf(r.account)), "l", null, false],
    ["team", "Team", esc, "l", null, false],
    ["group", "Group", (x) => esc(x ?? "-"), "", null, false],
    ["pos", "Pos", null, "", null, false],
    ["top", "Games", (x, r) => r.games.map(game).join(" "), "mf-pgs", null, false],
    ["raw", "Game points", f1, "", null, false],
    ["mult", "Draft value", (x) => `×${x.toFixed(2)}`, "", null, false],
    ["base", "Base points", (x) => `<b>${f1(x)}</b>`, "", null, false],
  ].filter((c) => groups.length || c[0] !== "group");
  let idx = started.length - 1;
  const seg = (attr, k, label, on) => `<button type="button" class="seg${on ? " on" : ""}" data-${attr}="${k}" aria-pressed="${on}">${esc(label)}</button>`;
  const draw = () => {
    const night = started[idx];
    const groupOf = (team) => groups.find((x) => x.teams.has(team))?.key ?? null;
    const all = pointsRows(league, matches, night, v).map((r) => ({ ...r, group: groupOf(r.team), top: Math.max(...r.games.map((x) => x.score)) }));
    const rows = all.filter((r) => (!pointsView.group || r.group === pointsView.group) && (!pointsView.pos || r.pos === pointsView.pos));
    body.innerHTML = `<div class="mf-filters">
        ${started.length > 1 ? `<label class="mf-night">Night <select>${started.map((n, i) => `<option value="${i}"${i === idx ? " selected" : ""}>${esc(nightName(n))}</option>`).join("")}</select></label>` : ""}
        ${groups.length ? `<div class="tier-vs mf-group" role="group" aria-label="Group"><span class="tier-vs-l">Group</span>${seg("group", "", "All", !pointsView.group)}${groups.map((x) => seg("group", x.key, x.key, pointsView.group === x.key)).join("")}</div>` : ""}
        <div class="tier-vs mf-pos" role="group" aria-label="Position"><span class="tier-vs-l">Pos</span>${seg("pos", 0, "All", !pointsView.pos)}${MINI_SLOTS.map((p) => seg("pos", p, String(p), pointsView.pos === p)).join("")}</div>
      </div>
      <h2>${esc(nightName(night))}</h2>
      ${!all.length ? `<div class="panel empty"><strong>No games yet</strong>No Winter Mini player has a recorded game this night.</div>`
        : rows.length ? `<div class="mf-points"></div>` : `<div class="panel empty">No players match these filters.</div>`}
      ${all.length ? `<p class="ft-note">Each player is scored at their main position. Game points are ${night.oneGame ? "their best game that night, doubled" : `their best ${GAMES_COUNTED} games that night added`}. Base points are game points × their draft value. They're what a pick at the player's own position scores before the card bonus and the captain's ×2.${night.oneGame ? " A card's bonuses can make a different game its best." : ""} A game a player sat out is scored on the stand-in who took their place. Click a column to sort.</p>` : ""}`;
    const t = body.querySelector(".mf-points");
    if (t) sortableTable(t, columns, rows, pointsView.key, { dir: pointsView.dir, onSort: (k, d) => { pointsView.key = k; pointsView.dir = d; } });
    body.querySelector(".mf-night select")?.addEventListener("change", (e) => { idx = Number(e.target.value); draw(); });
    body.querySelectorAll("[data-group]").forEach((b) => (b.onclick = () => { pointsView.group = b.dataset.group; draw(); }));
    body.querySelectorAll("[data-pos]").forEach((b) => (b.onclick = () => { pointsView.pos = Number(b.dataset.pos); draw(); }));
  };
  draw();
}

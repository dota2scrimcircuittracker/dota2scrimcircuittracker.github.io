// The Practice tab (pages/mini.js, #/winter26/): a whole auction against AI captains, run like the
// real one (lib/mini-sim.js), with the advisor (lib/mini-draft.js advise) beside every lot. Nothing is
// saved or sent anywhere; a reload ends the practice.
import { esc, fmt, sortableTable } from "../core.js";
import { advise, nominations, positionPool, inPositionPool, MMR_BANDS } from "../lib/mini-draft.js";
import { createSim, advance, nominate, nominator, bid, finishLot, skipToMe, results, read, PERSONAS, CLOCK } from "../lib/mini-sim.js";
import { money, signed, posCells, roleTag, scoutLink, scoutCard, getPlan, meter, isTarget, isAvoid, planMark, targetBadge, planPanel, onChange, withMySeat } from "./mini-room.js";

const SPEEDS = [[1, "Normal"], [2, "Fast"], [4, "Blitz"]];
const plain = (n) => String(n ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
let ctx = null; // { players, guessCaptains }
let sim = null, loop = null, last = 0, speed = 1, paused = false, query = "", auto = null, root = null, shown = () => true, key = "";
let setup = { me: null, budget: null, seed: "", style: "mix" };
// The position pool: count by main role or any role they play, by effective or listed MMR, and the
// cell picked to filter Players left ({ pos, band }, either null).
let pp = { by: "main", mmr: "mmr", pos: null, band: null };
let poolKey = "", poolSort = { key: "max", dir: "desc" }, poolFits = false;

const myTeam = (r) => r.teams.find((t) => t.id === sim.me);
const lotPlayer = (r) => (sim.lot ? ctx.players.get(sim.lot.account_id) ?? r.pool.find((p) => String(p.account_id) === sim.lot.account_id) : null);
const capName = (r, id) => esc(r.teams.find((t) => t.id === id)?.name ?? "?");
const plan = () => { const p = getPlan(); return { targets: p.targets, avoid: p.avoid, targetRoles: p.targetRoles, maxBid: p.maxBid }; };
const planKey = () => { const p = getPlan(); return `${p.targets.join(",")}/${p.avoid.join(",")}/${JSON.stringify(p.maxBid)}/${JSON.stringify(p.targetRoles)}`; };
const step = (bid) => (bid < 50 ? 1 : bid < 200 ? 5 : 10);

// ---------- setup ----------

function setupHtml() {
  const caps = ctx.guessCaptains, me = setup.me ?? defaultMe();
  const self = caps.find((c) => c.account_id === me);
  return `<section class="mr-box pr-setup"><h3>Practice draft</h3>
    <p>A full auction against ${caps.length - 1} AI captains on the likely captains' estimated budgets. They bid with the same advisor you see, each with a temperament, so they don't all stop at the same price. Nothing is saved: a reload ends it.</p>
    <div class="pr-setup-grid">
      <label><span>Play as</span><select id="pr-me">${caps.map((c) => `<option value="${esc(c.account_id)}" ${c.account_id === me ? "selected" : ""}>${esc(c.name)} · ${money(c.purse)}</option>`).join("")}</select></label>
      <label class="mr-money"><span>Your budget $</span><input type="number" id="pr-budget" min="1" step="1" inputmode="numeric" value="${setup.budget ?? self?.purse ?? ""}"></label>
      <label><span>AI captains</span><select id="pr-style"><option value="mix">Mixed temperaments</option>${Object.entries(PERSONAS).map(([k, v]) => `<option value="${k}" ${setup.style === k ? "selected" : ""}>All: ${esc(v.label)}</option>`).join("")}</select></label>
      <label><span>Seed</span><input id="pr-seed" placeholder="random" value="${esc(setup.seed)}" inputmode="numeric"></label>
    </div>
    <p class="mr-muted">Same seed, same AI captains and nomination order: replay a draft to try another plan. Your targets, avoids and own max bids from My plan count here too.</p>
    <div class="mr-row"><button type="button" class="primary" id="pr-start">Start the practice draft</button></div>
  </section>
  <section class="mr-box pr-how"><h3>How the advisor decides</h3>
    <ol>
      <li><b>Worth to you.</b> What the player is worth on form, times how well they play the role you'd put them in (their own 1–5 rating there).</li>
      <li><b>The next best deal.</b> The best value left for that role: worth to you minus the price they should go for. Pass, and that's roughly what you'd get instead.</li>
      <li><b>The most to pay.</b> The price where this player is no better a deal than that one. If the role is short, the next best counts for less, so you pay more. Then capped by what you can spend and still fill your team.</li>
    </ol>
  </section>`;
}
function defaultMe() {
  const p = getPlan().me, caps = ctx.guessCaptains;
  return caps.find((c) => p && (c.account_id === String(p.account_id) || plain(c.name) === plain(p.name)))?.account_id ?? caps.find((c) => plain(c.name) === "fav")?.account_id ?? caps[0]?.account_id;
}

function start() {
  const caps = ctx.guessCaptains.map((c, i) => ({ ...c, id: i + 1 }));
  const meAcc = setup.me ?? defaultMe(), me = caps.find((c) => c.account_id === meAcc) ?? caps[0];
  if (setup.budget) me.purse = setup.budget;
  const seed = Number(setup.seed) || Math.floor(Math.random() * 1e6);
  const personas = setup.style === "mix" ? {} : Object.fromEntries(caps.map((c) => [c.id, setup.style]));
  sim = createSim({ captains: caps, me: me.id, players: ctx.players, seed, personas });
  if (String(getPlan().me?.account_id) === String(me.account_id)) sim.room = withMySeat(sim.room); // seat me at the role set on My plan
  sim.plan = plan();
  auto = null; query = ""; paused = false; key = "";
  last = performance.now();
  clearInterval(loop);
  loop = setInterval(frame, 100);
  draw(true);
}

// ---------- the loop ----------

function frame() {
  if (!sim || !document.body.contains(root)) { clearInterval(loop); return; }
  const now = performance.now(), dt = (now - last) * speed;
  last = now;
  if (paused || !shown()) return;
  sim.plan = plan();
  // My auto-bid: top the bid by a step, up to my cap.
  if (auto != null && sim.lot && sim.lot.leader !== sim.me && sim.lot.bid < auto && sim.now - (sim.lot.bids.at(-1)?.at ?? 0) > 700) bid(sim, Math.min(auto, sim.lot.bid + step(sim.lot.bid)));
  advance(sim, dt);
  if (!sim.lot) auto = null;
  draw();
}

// Redraw what changed: everything on a new bid, sale or turn; only the clock otherwise.
function draw(force = false) {
  if (!root) return;
  if (!sim) { root.innerHTML = setupHtml(); return; }
  const k = `${sim.done}|${sim.log.length}|${sim.lot?.account_id}|${sim.lot?.bids.length}|${auto}|${paused}|${speed}|${planKey()}`; // the plan: a target or avoid set mid-draft shows (and counts) at once
  const clock = root.querySelector("#pr-clock i");
  if (clock && sim.lot) clock.style.width = `${Math.max(0, Math.min(100, ((sim.lot.endsAt - sim.now) / CLOCK.open) * 100)).toFixed(1)}%`;
  if (!force && k === key) return;
  if (k.split("|").pop() !== key.split("|").pop()) { sim.plan = { ...sim.plan, ...plan() }; if (sim.lot) { const r = read(sim), me = myTeam(r), p = r.pool.find((x) => String(x.account_id) === sim.lot.account_id); if (me.left && p) sim.lot.advice = advise(r, p, me, sim.plan); } }
  const lotChanged = key.split("|").slice(0, 3).join("|") !== k.split("|").slice(0, 3).join("|");
  key = k;
  if (sim.done) { clearInterval(loop); root.innerHTML = resultsHtml(); return; }
  const r = read(sim);
  if (force || !root.querySelector(".pr-room")) root.innerHTML = roomShell();
  set("#pr-head", headHtml(r));
  // The buttons up top only change when they are pressed: redrawn on those, so a click never lands on a replaced one.
  if (force) set("#pr-tools", toolsHtml());
  set("#pr-block", blockHtml(r));
  // The controls keep what's typed in them: redrawn only when the lot changes.
  if (force || lotChanged) { set("#pr-controls", controlsHtml(r)); flash(""); }
  // A live lot: the top bid and the bidding sit together on the right of the block, in one card.
  const lp = lotPlayer(r), lead = sim.lot?.leader === sim.me;
  root.querySelector("#pr-lot")?.classList.toggle("live", !!lp);
  set("#pr-topbid", lp ? `<div class="mr-bid ${lead ? "mine" : ""}"><small>Top bid</small><b>${money(sim.lot.bid)}</b><span>${lead ? "You" : capName(r, sim.lot.leader)}</span></div>` : "");
  set("#pr-side", sideHtml(r));
  set("#pr-pp", positionPoolHtml(r, myTeam(r)));
  set("#pr-board", boardHtml(r));
  drawPool(r, force);
}

// Every player still to be bought, sortable like the Scouting tab. Redrawn when someone is sold, a lot
// opens, or my positions change (what fits and what I'd pay move with them), keeping the sort.
function drawPool(r, force) {
  const box = root.querySelector("#pr-pool");
  if (!box) return;
  const me = myTeam(r), myTurn = !sim.lot && nominator(sim, r) === sim.me;
  const k = [r.pool.length, sim.lot?.account_id ?? "", me.open.join(""), me.purse, poolFits, myTurn, pp.by, pp.mmr, pp.pos, pp.band, planKey()].join("|");
  if (!force && k === poolKey && box.firstChild) return;
  poolKey = k;
  set("#pr-pp-chip", pp.pos != null || pp.band != null ? `<button type="button" class="pp-chip" data-pp="clear" title="Show everyone">${ppLabel()} (${pp.by === "main" ? "main role" : "plays"}, ${pp.mmr === "eff" ? "eff. MMR" : "MMR"}) ✕</button>` : "");
  const rows = r.pool.filter((p) => (!poolFits || p.plays.some((q) => me.open.includes(q))) && inPositionPool(p, pp, pp)).map((p) => {
    const id = String(p.account_id), m = r.prices.get(id), a = me.left ? advise(r, p, me, sim.plan) : null;
    return { ...p, onBlock: sim.lot?.account_id === id, price: m?.price ?? null, max: a && a.call !== "pass" ? a.max : null, edge: a && a.call !== "pass" ? a.max - (m?.price ?? 0) : null,
      fit: a?.role ?? null, role: p.main[0] ?? 9, pubWin: p.pubs?.n ? p.pubs.w / p.pubs.n : null, pubN: p.pubs?.n ?? null, pubPos: p.pubs?.main ?? null,
      tier: p.leagues?.[0]?.tier ?? null, tierN: { S: 6, A: 5, B: 4, C: 3, D: 2, F: 1 }[p.leagues?.[0]?.tier] ?? null };
  });
  sortableTable(box, [
    ["name", "Player", (v, x) => `${scoutLink(x)}${x.onBlock ? ` <span class="mr-sold pr-onblock">on the block</span>` : ""}`, "l"],
    ["mmr", "MMR", (v) => `<b>${fmt(v)}</b>`, "", "gold"],
    ["eff", "Eff. MMR", fmt],
    ["role", "Plays", (v, x) => posCells(x), "l"],
    ["tierN", "League", (v, x) => (x.leagues?.[0] ? `<span class="rc-tier t-${x.tier ?? ""}">${x.tier ?? "–"}</span> <small class="mr-muted">${esc(x.leagues[0].season)} ${esc(x.leagues[0].division)}</small>` : "—"), "l"],
    ["pubN", "Pubs", (v, x) => (v ? `${v} · ${Math.round(x.pubWin * 100)}%${x.pubPos ? ` · Pos ${x.pubPos}` : ""}` : "—")],
    ["price", "Should go for", (v) => (v == null ? "—" : money(v))],
    ["max", "Your most", (v, x) => (v == null ? `<span class="mr-muted">pass</span>` : `<b>${money(v)}</b>${x.fit ? ` <small class="mr-muted">Pos ${x.fit}</small>` : ""}`)],
    ["edge", "Value", (v) => (v == null ? "—" : `<span class="mr-edge ${v > 3 ? "up" : v < -3 ? "down" : ""}">${signed(v, "$")}</span>`)],
    // On my turn to put someone up, any player here can go up (at the opening bid in "Or anyone").
    ...(myTurn ? [["put", "", (v, x) => `<button type="button" class="primary pr-put" data-pick="${esc(x.account_id)}" title="Put ${esc(x.name ?? "them")} up (your opening bid is the amount in Or anyone, $1 if blank)">Put up</button>`]] : []),
  ], rows, poolSort.key, { toolbar: true, dir: poolSort.dir, nullsLast: true, onSort: (key, dir) => (poolSort = { key, dir }), rowClass: (x) => [x.onBlock ? "pr-row-block" : "", { target: "mr-row-target", avoid: "mr-row-avoid" }[planMark(x.account_id)] ?? ""].join(" ").trim() });
}
// Unchanged regions are left alone, so a click never lands on a button that was just replaced.
const set = (sel, html) => { const el = root.querySelector(sel); if (el && el._html !== html) { el.innerHTML = html; el._html = html; } };
const busy = (sel) => root.querySelector(sel)?.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName);

// ---------- the room ----------

const roomShell = () => `<div class="pr-room">
  <div class="pr-head"><div id="pr-head"></div><div id="pr-tools" class="mr-row pr-tools"></div></div>
  <div class="mr-room"><div class="mr-room-main"><div class="pr-lot" id="pr-lot"><div id="pr-block"></div><div class="pr-lot-side"><div id="pr-topbid"></div><div id="pr-controls"></div><p class="pr-flash" id="pr-flash" role="status"></p><div id="pr-pp"></div></div></div></div><div class="mr-room-side" id="pr-side"></div></div>
  <section class="mr-box pr-pool"><div class="mr-row pr-pool-head"><h3>Players left</h3><span id="pr-pp-chip"></span><label class="mr-row"><input type="checkbox" id="pr-fits" ${poolFits ? "checked" : ""}> Only ones who fit a position I still need</label></div><div id="pr-pool"></div></section>
  <div id="pr-board"></div></div>`;

function headHtml(r) {
  const me = myTeam(r), total = sim.log.length + r.pool.length, who = nominator(sim, r);
  return `<div class="pr-head-info"><div><small>Practice · seed ${sim.seed}</small><b>Sale ${sim.log.length + 1} of ~${Math.min(total, r.teams.length * sim.room.slots)}</b>
    <span class="mr-muted">${sim.lot ? `${capName(r, sim.lot.by)} put them up` : who === sim.me ? "Your turn to put someone up" : `${capName(r, who)} is choosing…`}</span></div>
    <div class="pr-me-money"><div><small>Your money</small><b>${money(me.purse)}</b></div><div><small>Safe to bid</small><b>${money(me.safeMax)}</b></div><div><small>Buys left</small><b>${me.left}</b></div></div></div>`;
}
const toolsHtml = () => `<span class="mr-segs">${SPEEDS.map(([s, l]) => `<button type="button" class="mr-seg ${speed === s ? "on" : ""}" data-speed="${s}">${l}</button>`).join("")}</span>
      <button type="button" data-act="pause">${paused ? "Resume" : "Pause"}</button>
      <button type="button" data-act="skip" title="Let the AI captains play on until it's your turn, stopping for a player the advisor says to bid on">Skip to my next chance</button>
      <button type="button" class="danger" data-act="quit">End</button>`;

function blockHtml(r) {
  const me = myTeam(r), p = lotPlayer(r);
  if (!p) {
    if (nominator(sim, r) !== sim.me) return `<section class="mr-box mr-block empty"><h3>On the block</h3><p class="mr-big">Next player coming up…</p></section>`;
    return `<section class="mr-box mr-block pr-nom"><h3>Your turn: put a player up</h3>
      <p class="mr-muted">Putting someone up is your opening bid. The advisor's picks (or anyone from Players left below):</p>
      <ol class="pr-noms">${noms(r, me).map((n) => `<li class="${planMark(n.p.account_id)}"><div>${scoutLink(n.p)} <span class="mr-muted">${fmt(n.p.mmr)} · ${n.p.plays.map((q) => `Pos ${q}`).join("/")}</span><p class="mr-muted">${n.kind === "drain" ? "To make them spend. " : ""}${esc(n.why)}</p></div><button type="button" class="primary" data-nom="${esc(n.p.account_id)}:${n.open}">Put up at ${money(n.open)}</button></li>`).join("") || `<li class="mr-muted">No suggestion: pick anyone below.</li>`}</ol></section>`;
  }
  const lot = sim.lot, a = lot.advice ?? advise(r, p, me, sim.plan), lead = lot.leader === sim.me;
  const over = !lead && lot.bid >= a.max && a.call !== "pass";
  const call = a.call === "pass" ? "Pass" : a.call === "cheap" ? `Only a bargain: up to <b>${money(a.max)}</b>` : `Bid up to <b>${money(a.max)}</b>`;
  return `<section class="mr-box mr-block live${isTarget(p.account_id) ? " mr-tgt" : isAvoid(p.account_id) ? " mr-avd" : ""}">
    ${targetBadge(p.account_id)}
    <div class="mr-block-head"><div><small>On the block</small><h3>${scoutLink(p)}</h3>
      <p class="mr-muted">${fmt(p.mmr)} MMR${p.bonus ? ` · plays like ${fmt(p.eff)} (${signed(p.bonus)} league form)` : ""} · ${posCells(p)}</p></div>
</div>
    <div class="pr-clock" id="pr-clock"><i style="width:${Math.max(0, Math.min(100, ((lot.endsAt - sim.now) / CLOCK.open) * 100)).toFixed(1)}%"></i></div>
    <div class="mr-call ${a.call}${over ? " over" : ""}"><p class="mr-verdict"><small>The advisor</small>${call}</p>
      ${over ? `<p class="mr-warn">${lot.bid > a.max ? "Past" : "At"} your most: let them go.</p>` : lead ? `<p class="pr-lead">You're winning it.</p>` : ""}
      <ol class="pr-steps">${a.reasons.map((w) => `<li>${esc(w)}</li>`).join("")}</ol></div>
    <p class="pr-trail mr-muted">${lot.bids.slice(-6).reverse().map((b) => `${b.captain === sim.me ? "<b>You</b>" : capName(r, b.captain)} ${money(b.amount)}`).join(" ← ")}</p>
    ${scoutCard(p)}
  </section>`;
}

// The advisor's picks, else (nobody it rates) the cheapest players left, opened at $1.
const noms = (r, me) => { const n = nominations(r, me, sim.plan); return n.length ? n : [...r.pool].sort((a, b) => (r.prices.get(String(a.account_id))?.price ?? 0) - (r.prices.get(String(b.account_id))?.price ?? 0)).slice(0, 3).map((p) => ({ p, open: 1, kind: "left", why: "Nobody left the advisor rates for you: the cheapest left." })); };

function controlsHtml(r) {
  const me = myTeam(r), p = lotPlayer(r);
  if (!p) {
    if (nominator(sim, r) !== sim.me) return "";
    const q = plain(query), list = q ? r.pool.filter((x) => plain(x.name).includes(q)).slice(0, 8) : [];
    return `<section class="mr-box pr-pick"><h3>Or anyone</h3><div class="mr-row"><input type="search" id="pr-find" placeholder="Type a name" autocomplete="off" value="${esc(query)}">
      <label class="mr-money sm"><span>open $</span><input type="number" id="pr-open" min="1" step="1" value="1"></label></div>
      <div class="mr-find-list" id="pr-find-list">${findList(list)}</div></section>`;
  }
  if (!me.left) return `<section class="mr-box"><p class="mr-muted">Your team is full. The AI captains are finishing theirs.</p><button type="button" data-act="pass">Next</button></section>`;
  const a = sim.lot.advice ?? advise(r, p, me, sim.plan);
  return `<section class="mr-box pr-controls"><div class="pr-bids">
      ${[1, 5, 10, 25].map((d, i) => `<button type="button" data-raise="${d}" title="Key ${i + 1}">+$${d}</button>`).join("")}
      <form id="pr-bid" class="mr-row"><label class="mr-money"><span>$</span><input name="amount" type="number" min="1" step="1" inputmode="numeric" placeholder="exact"></label><button type="submit" class="primary">Bid</button></form></div>
    <div class="pr-bids">${auto != null ? `<span class="pr-auto">Auto-bidding up to <b>${money(auto)}</b></span><button type="button" data-act="auto-off">Stop</button>` : `<button type="button" data-auto="${a.max}">Auto-bid to the advisor's ${money(a.max)}</button>`}
      <button type="button" data-act="pass" title="Key P">Pass this player</button></div></section>`;
}
const findList = (list) => list.map((p) => `<button type="button" data-pick="${esc(p.account_id)}">${esc(p.name)} <small>${fmt(p.mmr)} · ${p.plays.map((q) => `Pos ${q}`).join("/")}</small></button>`).join("");

// Five position buttons for a player on my team: where they sit (lit; solid when I set it), the
// positions they say they play (underlined) and ones they rate 1 or 2 (faded). Clicking sets their
// position; clicking the set one clears it.
function seatBtns(team, p) {
  const id = String(p.account_id), at = team.seatOf?.get(id), fixed = sim.room.seats?.[id];
  const liked = (q) => !p.pos?.length || (p.pos[q - 1] ?? 3) >= 3;
  const btn = (q) => `<button type="button" data-seat="${esc(id)}:${q}" class="${q === at ? (fixed ? "on set" : "on") : ""}${p.plays?.includes(q) ? " plays" : ""}${liked(q) ? "" : " low"}" title="${q === fixed ? "Back to auto" : `Play ${esc(p.name ?? "them")} at Pos ${q}${liked(q) ? "" : " (not a position they like)"}`}">${q}</button>`;
  return `<span class="pr-seats">${[1, 2, 3, 4, 5].map(btn).join("")}</span>`;
}

function sideHtml(r) {
  const me = myTeam(r), spent = me.buys.reduce((s, b) => s + b.price, 0);
  // Compact: the header carries what I still need, empty slots are one line, the how-to is a hover.
  const help = "Click a position to seat someone there (click it again for auto). Lit: where they sit. Underlined: what they play. Faded: ones they don't like.";
  return `<section class="mr-box mr-me pr-me"><div class="pr-me-head"><h3>${esc(me.name)}</h3><div class="pr-me-need"><small>Need</small>${me.open.map((q) => roleTag(q)).join("") || `<span class="mr-muted">${me.left ? "any" : "nothing"}</span>`}</div></div>${meter(me.purse, spent)}
      <ol class="mr-roster" title="${esc(help)}">${me.roster.map((p, i) => `<li>${i ? "<span></span>" : `<span class="mr-cap">C</span>`}${p.name ? scoutLink(p) : "—"}${seatBtns(me, p)}<span>${i ? money(p.price) : ""}</span></li>`).join("")}</ol>
      ${me.left ? `<p class="mr-muted pr-me-open">${me.left} open slot${me.left === 1 ? "" : "s"} · ${money(me.purse)} to spend</p>` : ""}</section>
    ${planPanel(r, me, sim.lot?.account_id, { attr: "pick", ok: !sim.lot && nominator(sim, r) === sim.me && me.left > 0, why: "Not your turn to put someone up" })}
    ${capsHtml(r)}`;
}

// What's left at each position, by MMR band. Click a count to show just those players in Players
// left; a position or band heading for the whole row or column.
function positionPoolHtml(r, me) {
  const rows = positionPool(r.pool, r.teams, pp), most = Math.max(1, ...rows.flatMap((x) => x.bands));
  const seg = (k, v, l, t) => `<button type="button" class="mr-seg ${pp[k] === v ? "on" : ""}" data-pp-set="${k}:${v}" title="${t}">${l}</button>`;
  const pick = (pos, band) => pp.pos === pos && pp.band === band;
  const cell = (x, i) => { const c = x.bands[i]; return `<td><button type="button" class="pp-cell ${pick(x.pos, i) ? "on" : ""}" data-pp="${x.pos}:${i}" style="--heat:${(c / most).toFixed(2)}" ${c ? "" : "disabled"} title="${c} at Pos ${x.pos}, ${MMR_BANDS[i][1]}">${c || "·"}</button></td>`; };
  const tight = (x) => (x.perTeam == null ? "" : x.perTeam < 1.5 ? "bad" : x.perTeam < 2.5 ? "warn" : "ok");
  return `<section class="mr-box pp-box"><h3>Position pool</h3>
    <div class="mr-row pp-opts"><span class="mr-segs">${seg("by", "main", "Main role", "Each player counts at the positions they rate highest")}${seg("by", "plays", "Any they play", "Each player counts at every position they rate 4 or 5")}</span>
      <span class="mr-segs">${seg("mmr", "mmr", "MMR", "MMR as signed up")}${seg("mmr", "eff", "Eff. MMR", "MMR plus league form")}</span></div>
    <table class="pp-table" title="Click a number to list just those players in Players left"><thead><tr><th></th>${MMR_BANDS.map(([, l], i) => `<th><button type="button" class="pp-head ${pick(null, i) ? "on" : ""}" data-pp=":${i}">${l}</button></th>`).join("")}<th title="Players left who count here, and their share of the pool">Left</th><th title="Teams still to fill this position, and players left for each">Need</th></tr></thead>
    <tbody>${rows.map((x) => `<tr class="${me.open.includes(x.pos) ? "mine" : ""}"><th><button type="button" class="pp-head ${pick(x.pos, null) ? "on" : ""}" data-pp="${x.pos}:" title="${me.open.includes(x.pos) ? "You still need this. " : ""}Best left: ${esc(x.top?.name ?? "nobody")}${x.top ? ` (${fmt(x.top[pp.mmr])})` : ""}">${roleTag(x.pos)}</button></th>${MMR_BANDS.map((_, i) => cell(x, i)).join("")}
      <td class="pp-left"><b>${x.n}</b> <small>${Math.round(x.pct * 100)}%</small><i style="width:${Math.round(x.pct * 100)}%"></i></td>
      <td class="pp-need ${tight(x)}" title="${x.need} team${x.need === 1 ? "" : "s"} still need Pos ${x.pos}${x.perTeam != null ? `: ${x.perTeam.toFixed(1)} players each` : ""}">${x.need}${x.perTeam != null ? ` <small>${x.perTeam.toFixed(1)}×</small>` : ""}</td></tr>`).join("")}</tbody></table>
</section>`;
}
const ppLabel = () => [pp.pos ? `Pos ${pp.pos}` : "", pp.band != null ? MMR_BANDS[pp.band][1] : ""].filter(Boolean).join(" · ");

// Every captain's money and buys left, most money first; full teams last. Their rosters are in Teams below.
function capsHtml(r) {
  const ts = [...r.teams].sort((a, b) => (b.left > 0) - (a.left > 0) || b.purse - a.purse);
  const money_ = r.teams.reduce((s, t) => s + (t.left ? t.purse : 0), 0), buys = r.teams.reduce((s, t) => s + t.left, 0);
  return `<section class="mr-box cp-box"><h3>Captains</h3>
    <p class="mr-muted">${money(money_)} left for ${buys} buy${buys === 1 ? "" : "s"} · ${r.pool.length} players left.</p>
    <table class="cp-table"><thead><tr><th></th><th title="Money left">Money</th><th title="Most they can bid and still afford their other buys at cheap prices">Can bid</th><th title="Players still to buy">Buys</th><th title="Positions they still need">Need</th></tr></thead>
    <tbody>${ts.map((t) => `<tr class="${t.id === sim.me ? "me" : ""}${t.left ? "" : " full"}"><th title="${t.id === sim.me ? "You" : esc(PERSONAS[sim.persona[t.id]]?.label ?? "")}">${esc(t.name)}</th><td>${money(t.purse)}</td><td>${t.left ? money(t.safeMax) : "—"}</td><td>${t.left || "full"}</td><td class="cp-need">${t.left ? t.open.map((q) => `<span class="r${q}">${q}</span>`).join("") : ""}</td></tr>`).join("")}</tbody></table>
</section>`;
}

function boardHtml(r) {
  const sales = [...sim.log].reverse().slice(0, 10);
  return `<section class="mr-box mr-wide"><h3>Teams</h3>
    <div class="mr-board">${r.teams.map((t) => `<article class="${t.id === sim.me ? "me" : ""}"><header><b>${esc(t.name)}</b><span>${money(t.purse)}</span></header>
      <small class="mr-muted">${t.id === sim.me ? "You" : esc(PERSONAS[sim.persona[t.id]]?.label ?? "")}</small>${meter(t.purse, t.buys.reduce((s, b) => s + b.price, 0))}
      <ol>${t.buys.map((p) => `<li>${scoutLink(p)}<span>${money(p.price)}</span></li>`).join("")}${Array.from({ length: t.left }, () => `<li class="mr-muted">—</li>`).join("")}</ol></article>`).join("")}</div>
    ${sales.length ? `<h3>Latest sales</h3><ol class="mr-sales">${sales.map((s) => `<li>${scoutLink(ctx.players.get(s.account_id) ?? { account_id: s.account_id, name: "?" })}<span class="mr-muted">to ${s.captain === sim.me ? "<b>you</b>" : capName(r, s.captain)}${s.advice && s.advice.call !== "pass" ? ` · your most was ${money(s.advice.max)}` : ""}</span><b>${money(s.price)}</b></li>`).join("")}</ol>` : ""}</section>`;
}

// ---------- the end ----------

function resultsHtml() {
  const res = results(sim), me = res.teams.find((t) => t.id === sim.me);
  const ord = (n) => `${n}${[, "st", "nd", "rd"][n % 100 >> 3 ^ 1 && n % 10] || "th"}`;
  const mine = sim.log.filter((s) => s.captain === sim.me);
  const missed = sim.log.filter((s) => s.captain !== sim.me && s.advice?.call === "bid" && s.price < s.advice.max).sort((a, b) => (b.advice.max - b.price) - (a.advice.max - a.price)).slice(0, 5);
  const fair = (s) => s.advice?.fair;
  return `<section class="mr-box pr-results"><h3>Practice over</h3>
    <p class="pr-grade"><b class="g-${me.grade}">${me.grade}</b>You finished <b>${ord(me.rank)} of ${res.teams.length}</b>: team rating ${fmt(me.rating)} against an average of ${fmt(res.avg)}, ${money(me.purse)} left unspent.</p>
    <p class="mr-muted">Team rating: each player's effective MMR times how well they play the seat they'd take (the best seating), averaged over five seats.</p>
    <h4>Your buys</h4><ol class="mr-sales">${mine.map((s) => `<li>${scoutLink(ctx.players.get(s.account_id))}<span class="mr-muted">${fair(s) != null ? `should've gone for about ${money(fair(s))} · advisor's most ${money(s.advice.max)}` : ""}</span><b>${money(s.price)}</b></li>`).join("") || `<li class="mr-muted">None.</li>`}</ol>
    ${missed.length ? `<h4>Bargains you let go</h4><ol class="mr-sales">${missed.map((s) => `<li>${scoutLink(ctx.players.get(s.account_id))}<span class="mr-muted">advisor said up to ${money(s.advice.max)}</span><b>${money(s.price)}</b></li>`).join("")}</ol>` : ""}
    <div class="mr-row"><button type="button" class="primary" data-act="replay">Replay this draft (seed ${sim.seed})</button><button type="button" data-act="new">New draft</button></div></section>
  <section class="mr-box mr-wide"><h3>All teams</h3><table class="mr-mini-table"><thead><tr><th>#</th><th class="l">Captain</th><th>Grade</th><th>Rating</th><th>Spent</th><th>Left</th><th class="l">Bought</th></tr></thead><tbody>
    ${res.teams.map((t) => `<tr class="${t.id === sim.me ? "me" : ""}"><td>${t.rank}</td><td class="l">${esc(t.name)} <small class="mr-muted">${t.id === sim.me ? "you" : esc(PERSONAS[t.persona]?.label ?? "")}</small></td><td><b class="g-${t.grade}">${t.grade}</b></td><td>${fmt(t.rating)}</td><td>${money(t.spent)}</td><td>${money(t.purse)}</td><td class="l">${t.buys.map((b) => `${esc(b.name)} ${money(b.price)}`).join(", ")}</td></tr>`).join("")}</tbody></table></section>`;
}

// ---------- wiring ----------

export function mountPractice(el, c, isShown) {
  root = el; ctx = c; shown = isShown ?? shown;
  draw(true);
  onChange(() => { if (sim) draw(); }); // a target or avoid set mid-draft, even while paused
  el.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "pr-me") { setup.me = t.value; setup.budget = null; draw(true); }
    if (t.id === "pr-budget") setup.budget = Math.max(1, Math.round(+t.value)) || null;
    if (t.id === "pr-style") setup.style = t.value;
    if (t.id === "pr-seed") setup.seed = t.value.trim();
    if (t.id === "pr-fits") { poolFits = t.checked; draw(true); }
  });
  el.addEventListener("input", (e) => {
    if (e.target.id !== "pr-find") return;
    query = e.target.value;
    const q = plain(query), box = el.querySelector("#pr-find-list");
    if (box) box.innerHTML = q ? findList(read(sim).pool.filter((x) => plain(x.name).includes(q)).slice(0, 8)) : "";
  });
  el.addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.target.id === "pr-bid") { const v = +new FormData(e.target).get("amount"); const ok = bid(sim, v); e.target.reset(); draw(true); if (!ok) flash("Not a legal bid: it must top the bid and fit your money."); }
  });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.ppSet) { const [k, v] = b.dataset.ppSet.split(":"); pp = { ...pp, [k]: v }; draw(true); return; }
    if (b.dataset.pp) {
      const [q, i] = b.dataset.pp.split(":"), pos = q ? +q : null, band = i ? +i : null;
      pp = b.dataset.pp === "clear" || (pp.pos === pos && pp.band === band) ? { ...pp, pos: null, band: null } : { ...pp, pos, band };
      draw(true);
      return;
    }
    if (b.dataset.seat) {
      const [id, q] = b.dataset.seat.split(":"), pos = Number(q), seats = { ...(sim.room.seats ?? {}) };
      if (seats[id] === pos) delete seats[id];
      else {
        // One player a position on my team: whoever was set there goes back to auto.
        const mine = new Set(myTeam(read(sim)).roster.map((x) => String(x.account_id)));
        for (const [k, v] of Object.entries(seats)) if (v === pos && mine.has(k)) delete seats[k];
        seats[id] = pos;
      }
      sim.room = { ...sim.room, seats };
      sim.plan = { ...(sim.plan ?? {}) };
      if (sim.lot) { const r = read(sim), me = myTeam(r), p = r.pool.find((x) => String(x.account_id) === sim.lot.account_id); if (me.left && p) sim.lot.advice = advise(r, p, me, sim.plan); }
      draw(true);
      return;
    }
    if (b.id === "pr-start") start();
    if (!sim) return;
    if (b.dataset.speed) { speed = +b.dataset.speed; draw(true); }
    if (b.dataset.raise && sim.lot) { bid(sim, sim.lot.bid + +b.dataset.raise); draw(true); }
    if (b.dataset.auto) { auto = +b.dataset.auto; draw(true); }
    if (b.dataset.nom) { const [id, open] = b.dataset.nom.split(":"); nominate(sim, sim.me, id, +open); draw(true); }
    if (b.dataset.pick) {
      nominate(sim, sim.me, b.dataset.pick, Math.max(1, +(el.querySelector("#pr-open")?.value || 1)));
      query = ""; draw(true);
      if (b.classList.contains("pr-put")) root.querySelector("#pr-block")?.scrollIntoView({ behavior: "smooth", block: "start" }); // back up to the bidding
    }
    const act = b.dataset.act;
    if (act === "pause") { paused = !paused; last = performance.now(); draw(true); }
    if (act === "auto-off") { auto = null; draw(true); }
    if (act === "pass") { auto = null; finishLot(sim); draw(true); }
    if (act === "skip") {
      auto = null; finishLot(sim);
      // Stop for a player the advisor says to bid on.
      skipToMe(sim, (lot) => lot.advice?.call === "bid" && lot.leader !== sim.me);
      draw(true);
    }
    if (act === "quit" && confirm("End this practice draft?")) { clearInterval(loop); sim = null; draw(true); }
    if (act === "replay") { setup.seed = String(sim.seed); start(); }
    if (act === "new") { setup.seed = ""; sim = null; draw(true); }
  });
  if (!onKey.added) { document.addEventListener("keydown", onKey); onKey.added = true; }
}
function onKey(e) {
  if (!sim?.lot || !root || !document.body.contains(root) || !shown() || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  const d = { 1: 1, 2: 5, 3: 10, 4: 25 }[e.key];
  if (d) { bid(sim, sim.lot.bid + d); draw(true); }
  if (e.key === "p" || e.key === "P") { auto = null; finishLot(sim); draw(true); }
}
function flash(msg) { const el = root.querySelector("#pr-flash"); if (el) el.textContent = msg; }

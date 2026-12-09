// The Winter Mini war room (pages/mini.js, #/winter26/): the captain's plan (My plan tab) and the
// live auction (War room tab). Numbers from lib/mini-draft.js.
// The room's state comes from one of three places, best first:
//   live:    playerbase.fun's auction state, pushed: one WebSocket to the steam-auth Worker's
//            /auction/live, whose hub reads playerbase once a second for everyone and sends only what
//            changed. If that goes quiet or fails, the backup reads /auction/<id> every 3 s itself
//            (localhost:3000 may read playerbase directly) until the push is back. After 3 failed
//            reads it falls back to manual.
//   manual:  captains and sales entered by hand (kept in this browser).
//   guess:   before either, the likeliest captains on budgets from their MMR, so prices show early.
// The plan and the room stay in this browser (localStorage); nothing is sent anywhere.
import { esc, fmt } from "../core.js";
import { NEXT_MINI, MINIS, miniShort } from "../lib/minis.js";
import { heroImg } from "../lib/hero-meta.js";
import {
  ROLES, ROLE_NAMES, SLOTS, scout, fromFeed, pickAuction, manualRoom, manualStep, readRoom, bidRange, rivals, recommend, splitBudget, mainRoles,
} from "../lib/mini-draft.js";
import { applyPatch } from "../lib/auction-patch.js";

const PLAN_KEY = `${NEXT_MINI.key}-plan`, ROOM_KEY = `${NEXT_MINI.key}-room`;
const WORKER = "https://steam-auth.ad2lstats.workers.dev";
const LIVE = `${WORKER.replace(/^http/, "ws")}/auction/live`;
// The backup, while the push is down: a read every 3 s while the page is open and in view (the Worker
// caches 1 s). FIND: how often the backup looks for the mini's auction in playerbase's list (none yet /
// one found: a newer one replaces a test auction). SILENT: no word from the push for this long (it
// beats every 5 s) and it counts as down. RELINK: waits before trying the push again.
const POLL = 3000, RETRY = 5000, FAILS = 3, TIMEOUT = 8000, FIND = 10000, REFIND = 30000, SILENT = 12000;
const RELINK = [1000, 3000, 5000, 10000, 30000];
const PAST = Math.max(0, ...MINIS.map((m) => m.auction ?? 0));

// ---------- small renderers, shared with pages/mini.js ----------

export const money = (v) => (v == null ? "—" : `$${fmt(Math.round(v))}`);
export const signed = (v, unit = "") => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${unit}${fmt(Math.abs(Math.round(v)))}`);
// A player's own 1–5 rating for each position: a cell per position they rate 3+ (1 or 2 are left
// off; the title still lists all five), brighter = keener, their top ones outlined.
const liked = (p) => (p.pos?.length ? ROLES.filter((r) => (p.pos[r - 1] ?? 3) >= 3) : ROLES);
export const posCells = (p) => `<span class="au-pos" title="${ROLES.map((r) => `Pos ${r} ${ROLE_NAMES[r - 1]}: ${p.pos?.[r - 1] ?? "—"}/5`).join("\n")}">${liked(p).map((r) => `<b class="${mainRoles(p.pos).includes(r) ? "au-top" : ""}" style="--v:${p.pos?.[r - 1] ?? 0}">${r}</b>`).join("")}</span>`;
export const tierTag = (t, title = "") => (t ? `<span class="rc-tier t-${t}"${title ? ` title="${esc(title)}"` : ""}>${t}</span>` : "");
export const roleTag = (r, cls = "") => `<span class="mr-role r${r} ${cls}" title="${ROLE_NAMES[r - 1]}">Pos ${r}</span>`;
// What we know about a player, for the block: league teams and form, past minis, and recent pubs
// (data/mini-pubs.json, scripts/minis/mini-pubs.js): games, win rate, the positions they play, their
// heroes and their last 10 games. Pub positions are guessed from lane and farm.
const daysAgo = (t) => { const d = Math.floor((Date.now() / 1000 - t) / 86400); return d < 1 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
const pct = (w, n) => (n ? `${Math.round((w / n) * 100)}%` : "—");
// A hero's portrait (its name when there's no art), named on hover.
const heroPic = (h, title = h) => { const src = heroImg(h); return src ? `<img class="sc-pic" src="${esc(src)}" alt="${esc(h)}" title="${esc(title)}" loading="lazy">` : `<span title="${esc(title)}">${esc(h)}</span>`; };
export function pubsHtml(p) {
  const s = p.pubs;
  if (!s) return `<p class="mr-muted">No pub data yet.</p>`;
  if (!s.n) return `<p class="mr-muted">No public games in the last ${p.pubDays} days (private profile, or not playing).</p>`;
  const roles = s.pos.map((v, i) => [i + 1, v]).filter(([, v]) => v >= 10).sort((a, b) => b[1] - a[1]);
  return `<p><b>${s.n}</b> games in ${p.pubDays} days · won <b>${pct(s.w, s.n)}</b> · last played ${daysAgo(s.last)}${s.ranked < s.n ? ` · ${s.n - s.ranked} unranked` : ""}</p>
    <p class="sc-roles">Plays like ${roles.map(([r, v]) => `<span class="mr-role r${r}">Pos ${r}</span> ${v}%`).join(" ")}</p>
    <p class="sc-heroes">${s.heroes.map(([h, n, w]) => `<span class="sc-hero">${heroPic(h, `${h}: ${w}–${n - w}`)}<small>${n} · ${pct(w, n)}</small></span>`).join("")}</p>
    <p class="sc-recent" aria-label="Last ${s.recent.length} games, newest first">${s.recent.map(([t, h, w, k, d, a, q]) => `<span class="${w ? "w" : "l"}" title="${esc(h)} · ${w ? "won" : "lost"} · ${k}/${d}/${a} · Pos ${q} · ${daysAgo(t)}">${w ? "W" : "L"}</span>`).join("")}</p>`;
}
const miniName = (key) => { const m = MINIS.find((x) => x.key === key); return m ? miniShort(m) : key; };
export function scoutCard(p) {
  const lg = (p.leagues ?? []).slice(0, 3), mm = (p.hist ?? []).slice(-3).reverse();
  const leaguePos = lg.find((l) => l.pos)?.pos, pubPos = p.pubs?.main;
  return `<div class="sc-card">
    <div class="sc-col"><h4>Officials</h4>${lg.length ? `<ul class="sc-list">${lg.map((l) => `<li>${tierTag(l.tier)}<b>${esc(l.season)} ${esc(l.division)}</b>${l.team ? ` · ${esc(l.team)}` : ""}<br><small class="mr-muted">${l.wins}–${l.games - l.wins}${l.pos ? ` · Pos ${l.pos}` : ""}${l.kda ? ` · ${l.kda.join("/")} K/D/A` : ""}${l.heroes?.length ? `<span class="sc-lgheroes">${l.heroes.map(([h]) => heroPic(h)).join("")}</span>` : ""}</small></li>`).join("")}</ul>` : `<p class="mr-muted">No AD2L league games this season or last.</p>`}
      ${mm.length ? `<p class="mr-muted sc-minis">Past minis: ${mm.map((e) => `${esc(miniName(e.mini))} ${e.captain ? "captain" : money(e.price)}${e.finish ? ` (${e.finish}${["th", "st", "nd", "rd"][e.finish % 100 > 10 && e.finish % 100 < 14 ? 0 : e.finish % 10] ?? "th"})` : ""}`).join(" · ")}</p>` : ""}
      <p class="sc-main">Main role: ${pubPos ? `<b>Pos ${pubPos}</b> in pubs` : "pubs unknown"} · ${leaguePos ? `<b>Pos ${leaguePos}</b> in officials` : "no officials"}${p.main?.length ? ` · signed up for ${p.main.map((r) => `Pos ${r}`).join("/")}` : ""}</p></div>
    <div class="sc-col"><h4>Recent pubs</h4>${pubsHtml(p)}</div></div>`;
}
export const scoutLink = (p) => `<button type="button" class="mr-name" data-scout="${esc(p.account_id)}">${esc(p.name ?? `Player ${p.account_id}`)}</button>`;
const edgeCls = (v) => (v > 3 ? "up" : v < -3 ? "down" : "");
const plain = (n) => String(n ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// A captain's money as a bar: what's spent of their whole budget, the rest still to spend.
export const meter = (left, spent) => { const all = Math.max(1, left + spent); return `<span class="mr-meter" title="${money(spent)} spent, ${money(left)} left"><i style="width:${((spent / all) * 100).toFixed(1)}%"></i></span>`; };
const spentOf = (t) => (t.buys ?? []).reduce((x, b) => x + (b.price ?? 0), 0);

// ---------- the plan (localStorage) ----------

const blankPlan = () => ({ me: null, myRole: null, budget: null, priority: {}, roleBudget: {}, targets: [], avoid: [], targetRoles: {}, maxBid: {}, hide: [], notes: "" });
let plan = (() => { try { return { ...blankPlan(), ...JSON.parse(localStorage.getItem(PLAN_KEY) ?? "{}") }; } catch { return blankPlan(); } })();
const listeners = new Set();
export const onChange = (f) => (listeners.add(f), () => listeners.delete(f));
const changed = () => { for (const f of listeners) f(); };
export const getPlan = () => plan;
export function setPlan(patch) {
  plan = { ...plan, ...patch };
  try { localStorage.setItem(PLAN_KEY, JSON.stringify(plan)); } catch {}
  changed();
}
// Target / avoid a player (one list at a time), and their personal max bid.
export function toggleList(list, id) {
  id = String(id);
  const other = list === "targets" ? "avoid" : "targets";
  const on = plan[list].includes(id);
  const targetRoles = { ...plan.targetRoles };
  if (list === "targets" ? on : true) delete targetRoles[id]; // off Targets: the roles go with them
  setPlan({ [list]: on ? plan[list].filter((x) => x !== id) : [...plan[list], id], [other]: plan[other].filter((x) => x !== id), targetRoles });
}
// The roles a target is wanted for: toggle one. None picked: the advisor chooses as usual.
export function toggleTargetRole(id, r) {
  id = String(id);
  const now = plan.targetRoles[id] ?? [], next = now.includes(r) ? now.filter((x) => x !== r) : [...now, r].sort();
  const targetRoles = { ...plan.targetRoles };
  if (next.length) targetRoles[id] = next; else delete targetRoles[id];
  setPlan({ targetRoles });
}
const wantedFor = (id) => plan.targetRoles[String(id)] ?? [];
// Pos 1-5 toggles for a target's roles; the ones they play are bright, the rest faded.
const roleToggles = (p) => `<span class="mr-troles" title="Which roles you want them for">${ROLES.map((r) => `<button type="button" class="mr-role r${r} ${wantedFor(p.account_id).includes(r) ? "on" : ""} ${p.plays.includes(r) ? "" : "off"}" data-trole="${esc(String(p.account_id))}:${r}" title="Pos ${r}${p.plays.includes(r) ? "" : " (not one they play)"}">${r}</button>`).join("")}</span>`;
// A player on My plan's Targets: the War room and Practice mark them loudly wherever they come up.
export const isTarget = (id) => plan.targets.includes(String(id));
export const isAvoid = (id) => plan.avoid.includes(String(id));
// "target" / "avoid" / "": a row class for the player's list.
export const planMark = (id) => (isTarget(id) ? "target" : isAvoid(id) ? "avoid" : "");
// Target and Avoid toggles for one player: one list at a time, so a click swaps them over. Any
// [data-tgl] button anywhere on the page works (one listener below).
export const listBtns = (id) => {
  const t = isTarget(id), a = isAvoid(id), k = esc(String(id));
  return `<span class="mr-tgl"><button type="button" class="${t ? "on-tgt" : ""}" data-tgl="targets:${k}" title="${t ? "Remove from Targets" : "Add to Targets"}">${t ? "★" : "☆"} Target</button>${t ? "" : `<button type="button" class="${a ? "on-avd" : ""}" data-tgl="avoid:${k}" title="${a ? "Remove from Avoid" : "Add to Avoid"}">✕ Avoid</button>`}</span>`;
};
if (typeof document !== "undefined") document.addEventListener("click", (e) => {
  const r = e.target.closest?.("[data-trole]");
  if (r) { const [id, role] = r.dataset.trole.split(":"); toggleTargetRole(id, +role); return; }
  const b = e.target.closest?.("[data-tgl]");
  if (!b) return;
  const [kind, id] = b.dataset.tgl.split(":");
  toggleList(kind, id);
});
// The banner over a player on the block: target or avoid, with the swap buttons either way.
export const targetBadge = (id) => {
  const t = isTarget(id), a = isAvoid(id), max = plan.maxBid[String(id)];
  return `<div class="mr-tgt-row">${t ? `<span class="mr-tgt-badge">★ Your target${wantedFor(id).length ? ` · for Pos ${wantedFor(id).join("/")}` : ""}${max != null ? ` · your max ${money(max)}` : ""}</span>` : a ? `<span class="mr-avd-badge">✕ On your avoid list</span>` : ""}${listBtns(id)}</div>`;
};

// My plan, compact, beside Practice and the War room: what each open role has, the targets (still
// there, on the block, or who got them for what), the avoids, the notes. `team`: my team in that room
// (null if I'm not in it); `lot`: account id on the block. `put`: { attr, ok, why } to put a target up
// from here (attr: the room's own put-up button attribute, ok: whether it's my turn), null where I can't.
export function planPanel(read, team, lot, put = null) {
  const purse = team ? team.purse : myBudget(read).purse, roles = team ? team.open : myBudget(read).roles;
  const split = roleBudgets(purse, roles);
  const status = (id) => {
    const s = read.sold.get(id);
    if (String(lot ?? "") === id) return `<span class="mr-pl-st block">on the block</span>`;
    if (s) { const by = read.teams.find((t) => t.id === s.captain); const mine = team && by?.id === team.id; return `<span class="mr-pl-st ${mine ? "mine" : "gone"}">${mine ? "yours" : esc(by?.name ?? "sold")} · ${money(s.price)}</span>`; }
    const m = read.prices.get(id);
    return `<span class="mr-pl-st">${m ? `~${money(m.price)}` : ""}${plan.maxBid[id] != null ? ` · max ${money(plan.maxBid[id])}` : ""}</span>`;
  };
  const row = (id) => {
    const p = ctx.players.get(id) ?? read.pool.find((x) => String(x.account_id) === id);
    if (!p) return "";
    const s = read.sold.get(id);
    const onBlock = String(lot ?? "") === id;
    // A target: put them up (when it's my turn) instead of the Avoid toggle; an avoid keeps both toggles.
    const btns = isTarget(id)
      ? `<span class="mr-tgl"><button type="button" class="on-tgt" data-tgl="targets:${esc(id)}" title="Remove from Targets">★ Target</button>${put && !s && !onBlock ? `<button type="button" class="mr-put" data-${put.attr}="${esc(id)}" ${put.ok ? "" : `disabled title="${esc(put.why ?? "")}"`}>Put up</button>` : ""}</span>`
      : listBtns(id);
    const roles = isTarget(id) && wantedFor(id).length ? `${fmt(p.mmr)} · for ${wantedFor(id).map((r) => roleTag(r)).join("")}` : `${fmt(p.mmr)} · ${p.plays.join("/")}`;
    return `<li class="${s ? "gone" : onBlock ? "block" : ""}">${scoutLink(p)}<small class="mr-muted">${roles}</small>${status(id)}${btns}</li>`;
  };
  const left = (ids) => ids.filter((id) => !read.sold.has(id)).length;
  const pri = { high: "big", low: "cheap", skip: "have it" };
  return `<section class="mr-box mr-planbox"><h3>My plan</h3>
    ${roles.length && purse ? `<div class="mr-pl-roles">${roles.map((r) => `<span>${roleTag(r)}<b>${money(split[r] ?? 0)}</b>${pri[plan.priority[r]] ? `<small>${pri[plan.priority[r]]}</small>` : ""}</span>`).join("")}</div>` : ""}
    <h4>Targets <small>${left(plan.targets)} of ${plan.targets.length} left</small></h4>
    <ul class="mr-pl-list">${plan.targets.map(row).join("") || `<li class="mr-muted">None. Star players on My plan or from their profile.</li>`}</ul>
    ${plan.avoid.length ? `<h4>Avoid <small>${plan.avoid.length}</small></h4><ul class="mr-pl-list avoid">${plan.avoid.map(row).join("")}</ul>` : ""}
    ${plan.notes.trim() ? `<h4>Notes</h4><p class="mr-pl-notes">${esc(plan.notes)}</p>` : ""}
  </section>`;
}
export function setMaxBid(id, v) {
  const maxBid = { ...plan.maxBid };
  if (v == null || v === "" || Number.isNaN(Number(v))) delete maxBid[id]; else maxBid[id] = Math.max(0, Math.round(Number(v)));
  setPlan({ maxBid });
}

// ---------- the room ----------

let ctx = null; // set by startRoom: { players, signups, guessCaptains, curve }
let saved = (() => { try { return JSON.parse(localStorage.getItem(ROOM_KEY) ?? "{}"); } catch { return {}; } })();
// Which auction to follow: one the visitor pasted (pinned) wins; else NEXT_MINI.auction; else the newest
// auction on playerbase made after the past minis' (found by itself, see find()). A pasted past auction
// (≤ PAST, e.g. one opened to practise on) isn't kept from one visit to the next. Disconnect turns it off.
const fresh = (id) => (Number(id) > PAST ? Number(id) : null);
const pinned0 = saved.pinned ? fresh(saved.auction) : null;
const feed = {
  id: pinned0 ?? NEXT_MINI.auction ?? fresh(saved.auction), pinned: !!pinned0, off: !!saved.off,
  room: null, status: "off", at: 0, fails: 0, timer: null, finder: null, run: 0, busy: false, finding: false, error: "",
};
if (feed.off) feed.id = null;
let manual = saved.manual ?? null;
const saveRoom = () => { try { localStorage.setItem(ROOM_KEY, JSON.stringify({ auction: feed.id, pinned: feed.pinned, off: feed.off, manual })); } catch {} };

// The room in use: live, else manual, else the guess.
export function currentRoom() {
  if (feed.room && feed.status !== "down") return withMySeat(feed.room);
  if (manual) return withMySeat(manual);
  return ctx ? withMySeat(manualRoom(ctx.guessCaptains, SLOTS)) : null;
}
// The role I set on My plan seats me there, unless the room already seats me by hand. A copy: the
// room itself is left alone.
export function withMySeat(room) {
  const id = plan.me?.account_id ? String(plan.me.account_id) : null;
  if (!room || !id || !plan.myRole || room.seats?.[id]) return room;
  return { ...room, seats: { ...(room.seats ?? {}), [id]: plan.myRole } };
}
// The role I play: the one set on My plan, else my main role.
export function myRole() {
  if (!plan.me) return null;
  return plan.myRole ?? ctx.players.get(String(plan.me.account_id))?.main?.[0] ?? null;
}
export const roomSource = () => (feed.room && feed.status !== "down" ? "live" : manual ? "manual" : "guess");
export const feedStatus = () => ({ ...feed });

const direct = () => location.hostname === "localhost" && location.port === "3000";
const feedUrl = (id) => (direct() ? `https://ad2l.api.playerbase.fun/api/auctions/${id}/state/?format=json` : `${WORKER}/auction/${id}`);
const listUrl = () => (direct() ? "https://ad2l.api.playerbase.fun/api/auctions/?format=json" : `${WORKER}/auctions`);
const onPage = () => new RegExp(`^#/${NEXT_MINI.key}(/|$)`).test(location.hash);
const getJson = async (url) => {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), TIMEOUT);
  try {
    const res = await fetch(url, { cache: "no-store", signal: ac.signal });
    if (!res.ok) throw new Error(res.status === 404 ? "No auction with that number." : `The auction site answered ${res.status}.`);
    return await res.json();
  } catch (e) { throw e.name === "AbortError" ? new Error("The auction site is slow to answer.") : e; } finally { clearTimeout(t); }
};

// Look for the mini's auction in playerbase's list, then keep an eye out for a newer one.
async function find() {
  clearTimeout(feed.finder); feed.finder = null;
  if (live.ok) return; // the push looks for it
  if (feed.off || feed.pinned || NEXT_MINI.auction || !onPage()) return;
  if (feed.finding) return;
  if (!document.hidden) {
    feed.finding = true;
    try {
      const id = pickAuction(await getJson(listUrl()), PAST);
      if (id && id > (feed.id ?? 0) && !feed.off && !feed.pinned && !live.ok) follow(id);
    } catch {} finally { feed.finding = false; }
  }
  feed.finder = setTimeout(find, feed.id ? REFIND : FIND);
}

async function poll() {
  clearTimeout(feed.timer); feed.timer = null;
  if (live.ok) return; // the push has it
  if (!feed.id || !onPage()) { feed.status = feed.id ? feed.status : "off"; return; }
  if (document.hidden) { feed.timer = setTimeout(poll, POLL); return; }
  if (feed.busy) return; // a read is under way; it schedules the next
  const run = feed.run, id = feed.id;
  feed.busy = true;
  let api;
  try { api = await getJson(feedUrl(id)); } catch (e) { api = e; } finally { feed.busy = false; }
  if (live.ok) return; // the push came back meanwhile; its state is newer
  if (run !== feed.run) { if (feed.id && !feed.timer) poll(); return; } // switched auctions meanwhile
  try {
    if (api instanceof Error) throw api;
    take(api);
  } catch (e) {
    feed.fails++; feed.error = e.message || "Couldn't reach the auction.";
    if (feed.fails >= FAILS && feed.status !== "down") {
      feed.status = "down";
      // Carry on by hand from where the feed left off.
      if (feed.room && !manual) { manual = { ...feed.room, source: "manual", open: null }; saveRoom(); }
    }
  }
  changed();
  if (feed.status !== "closed") feed.timer = setTimeout(poll, feed.status === "down" ? RETRY : POLL);
}
// A state from playerbase (pushed or read): the room, and whether the auction is over.
function take(api, at = Date.now()) {
  feed.room = fromFeed(api, ctx?.signups ?? []);
  feed.fails = 0; feed.at = at; feed.error = "";
  feed.status = /CLOSED|FINISHED|DONE|COMPLETE/i.test(feed.room.state ?? "") ? "closed" : "live";
}

// ---------- the push (see the top of the file) ----------
const live = { ws: null, key: "", ok: false, last: 0, data: null, v: 0, tries: 0, retry: null, dog: null };
// What to ask the hub for: the pinned or set auction, else the newest one after the past minis'.
const liveKey = () => (feed.off ? "" : feed.pinned || NEXT_MINI.auction ? (feed.id ? `id=${feed.id}` : "") : `after=${PAST}`);
function link() {
  const key = onPage() && typeof WebSocket !== "undefined" ? liveKey() : "";
  if (key && key === live.key && live.ws) return;
  unlink();
  if (!key) return;
  clearTimeout(live.retry); live.retry = null;
  live.key = key; live.last = Date.now();
  let ws;
  try { ws = new WebSocket(`${LIVE}?${key}`); } catch { return lost(); }
  live.ws = ws;
  ws.onmessage = (e) => { if (live.ws === ws) heard(e.data); };
  ws.onclose = ws.onerror = () => { if (live.ws === ws) lost(); };
  live.dog = setInterval(watch, 2000);
}
function unlink() {
  clearInterval(live.dog); live.dog = null;
  const ws = live.ws, was = live.ok;
  Object.assign(live, { ws: null, key: "", ok: false, data: null, v: 0 });
  if (ws) { ws.onmessage = ws.onclose = ws.onerror = null; try { ws.close(); } catch {} }
  if (was) backup();
}
// The push failed or went quiet: the backup takes over, and the push is tried again shortly.
function lost() {
  unlink(); backup();
  clearTimeout(live.retry);
  live.retry = setTimeout(() => { live.retry = null; link(); }, RELINK[Math.min(live.tries++, RELINK.length - 1)]);
}
function backup() {
  if (!ctx || !onPage()) return;
  if (feed.id && !feed.timer && feed.status !== "closed") poll();
  if (!feed.finder) find();
}
function watch() {
  if (!onPage()) { unlink(); clearTimeout(live.retry); live.retry = null; return; }
  if (Date.now() - live.last > SILENT) lost();
}
function heard(text) {
  let m;
  try { m = JSON.parse(text); } catch { return; }
  live.last = Date.now();
  // The hub found (or moved on to) a newer auction while we're following by ourselves.
  const mine = m.id == null || m.id === feed.id || (!feed.pinned && !NEXT_MINI.auction && m.id > (feed.id ?? 0));
  if (!mine) return;
  if (m.t === "full") {
    if (m.id !== feed.id) { feed.run++; feed.id = m.id; feed.room = null; feed.fails = 0; saveRoom(); }
    live.data = m.data; live.v = m.v;
    good(); take(m.data); changed();
  } else if (m.t === "patch") {
    if (!live.data || m.id !== feed.id || m.v !== live.v + 1) return lost(); // missed one: reconnect for a full copy
    live.data = applyPatch(live.data, m.ops); live.v = m.v;
    take(live.data); changed();
  } else if (m.t === "beat") {
    if (!m.ok) { if (live.ok) { live.ok = false; backup(); changed(); } return; }
    if (m.id == null) { if (!feed.id) { good(); changed(); } return; } // still looking: nothing to show yet
    if (live.data && m.id === feed.id) { good(); if (feed.status === "live" || feed.status === "closed") feed.at = Date.now() - (m.age ?? 0); changed(); }
  }
}
// The push works: the backup stops.
function good() {
  live.ok = true; live.tries = 0;
  clearTimeout(feed.timer); feed.timer = null;
  clearTimeout(feed.finder); feed.finder = null;
}
// The auction's number from a playerbase.fun link or a bare number.
export const auctionId = (s) => { const m = String(s ?? "").match(/(?:auctions?\/)?(\d{1,7})\/?(?:[?#].*)?$/); return m ? Number(m[1]) : null; };
function follow(id) {
  feed.run++; feed.id = id; feed.room = null; feed.fails = 0; feed.error = ""; feed.status = id ? "connecting" : "off";
  saveRoom(); changed();
  link(); // the push follows the new target (or stops)
  if (id) poll(); else { clearTimeout(feed.timer); feed.timer = null; }
}
// A pasted link or number (pinned: no switching by itself), or null to stop following anything.
export function connect(id) {
  feed.pinned = !!id; feed.off = !id;
  if (!id) { clearTimeout(feed.finder); feed.finder = null; }
  follow(id);
}
// Back to finding the mini's auction by itself.
export function autoFollow() {
  feed.pinned = false; feed.off = false;
  follow(NEXT_MINI.auction ?? null);
  find();
}
// (Re)starts the feed whenever the page draws: coming back to the page or the tab picks up at once.
export function startRoom(c) {
  ctx = c;
  if (!live.ws && !live.retry) link();
  if (feed.id && !feed.timer && feed.status !== "closed") { if (feed.status === "off") feed.status = "connecting"; poll(); }
  if (!feed.finder) find();
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => {
  if (document.hidden || !ctx || !onPage()) return;
  if (!live.ws) link();
  if (live.ok) return;
  if (feed.id && feed.status !== "closed") poll();
  if (!feed.off && !feed.pinned) find();
});
function stepManual(step) {
  manual = manualStep(manual, step);
  saveRoom(); changed();
}

// Me in a read room: by account, else by name.
export function myTeam(read) {
  if (!plan.me) return null;
  return read.teams.find((t) => t.account_id && t.account_id === String(plan.me.account_id)) ?? read.teams.find((t) => plain(t.name) === plain(plan.me.name)) ?? null;
}
// My purse and the roles I still need: from the room once I'm in it, else from the plan.
export function myBudget(read) {
  const me = myTeam(read);
  if (me) return { purse: me.purse, roles: me.open, me };
  const self = plan.me ? ctx.players.get(String(plan.me.account_id)) : null;
  const purse = plan.budget ?? (self ? ctx.budgetFor(self.mmr) : null);
  const mine = plan.myRole ?? self?.main?.[0];
  return { purse, roles: ROLES.filter((r) => r !== mine), me: null };
}
// Me as the room sees me: my team once I'm in it, else a stand-in with my purse and roles. With the
// plan the room should use (role budgets filled in from the split). Null when just watching.
export function meInRoom(read) {
  if (!plan.me) return { team: null, plan };
  const { purse, roles, me } = myBudget(read);
  const team = me ?? { id: null, name: plan.me.name, open: roles, safeMax: purse ?? Infinity, maxBid: purse ?? Infinity, purse, left: SLOTS, buys: [] };
  // The advice is capped only by role budgets the captain typed in; the auto split is shown, not enforced.
  return { team, plan: { ...plan, avoid: [...plan.avoid, String(plan.me.account_id)], roleAuto: roleBudgets(purse, team.open) } };
}
// What each role gets: the captain's own figures where set, else the split by priority.
export function roleBudgets(purse, roles) {
  const want = roles.filter((r) => plan.priority[r] !== "skip");
  const auto = purse ? splitBudget(purse, want, plan.priority) : {};
  return Object.fromEntries(want.map((r) => [r, plan.roleBudget[r] ?? auto[r] ?? null]));
}

// ---------- My plan ----------

export function planHtml(read) {
  const { purse, roles, me } = myBudget(read);
  const caps = read.teams;
  const opts = [...ctx.players.values()].sort((a, b) => a.name.localeCompare(b.name));
  const capIds = new Set(caps.map((t) => t.account_id).filter(Boolean));
  const meSel = `<select id="mr-me"><option value="">Just watching</option>
      ${caps.length ? `<optgroup label="${roomSource() === "guess" ? "Likely captains" : "Captains"}">${caps.map((t) => `<option value="${esc(t.account_id ?? `name:${t.name}`)}" ${plan.me && (String(plan.me.account_id) === t.account_id || plain(plan.me.name) === plain(t.name)) ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</optgroup>` : ""}
      <optgroup label="Everyone signed up">${opts.filter((p) => !capIds.has(String(p.account_id))).map((p) => `<option value="${esc(p.account_id)}" ${plan.me && String(plan.me.account_id) === String(p.account_id) ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup></select>`;
  const budgets = roleBudgets(purse, roles);
  const total = Object.values(budgets).reduce((t, v) => t + (v ?? 0), 0);
  const self = plan.me ? ctx.players.get(String(plan.me.account_id)) : null;
  const pri = (r) => ["high", "mid", "low", "skip"].map((k) => `<button type="button" class="mr-seg ${(plan.priority[r] ?? "mid") === k ? "on" : ""}" data-pri="${r}:${k}">${{ high: "Spend big", mid: "Normal", low: "Cheap", skip: "Have it" }[k]}</button>`).join("");
  const typical = (r) => {
    // What the money set aside for this role buys: the best player left who plays it priced within it.
    const b = budgets[r];
    if (b == null) return "";
    const fit = read.pool.filter((p) => p.plays.includes(r)).map((p) => ({ p, ...read.prices.get(String(p.account_id)) })).filter((x) => x.price <= b).sort((a, c) => c.p.eff - a.p.eff)[0];
    return fit ? `buys about a ${fmt(Math.round(fit.p.eff / 100) * 100)} effective-MMR player, e.g. ${scoutLink(fit.p)} (${money(fit.price)})` : "too little for anyone who plays it";
  };
  const roleRows = ROLES.map((r) => {
    const mine = !roles.includes(r);
    return `<div class="mr-plan-role ${mine ? "mine" : ""}">
      <div class="mr-plan-role-k">${roleTag(r)}<small>${ROLE_NAMES[r - 1]}</small></div>
      ${mine ? `<p class="mr-muted">${me ? "Filled." : self ? "Your own role." : "Filled."}</p>` : `<div class="mr-segs">${pri(r)}</div>
      ${plan.priority[r] === "skip" ? `<p class="mr-muted">Not buying for it.</p>` : `<label class="mr-money"><span>$</span><input type="number" min="0" step="1" inputmode="numeric" data-role-budget="${r}" value="${budgets[r] ?? ""}" placeholder="auto"></label>
      <p class="mr-muted">${plan.roleBudget[r] != null ? `<button type="button" class="link-btn" data-role-auto="${r}">auto</button> · ` : ""}${typical(r)}</p>`}`}
    </div>`;
  }).join("");
  const listRow = (id, kind) => {
    const p = ctx.players.get(id) ?? read.pool.find((x) => String(x.account_id) === id);
    if (!p) return "";
    const m = read.prices.get(id) ?? {};
    const gone = read.sold.get(id);
    return `<li class="${gone ? "gone" : ""}">${scoutLink(p)}<span class="mr-muted">${fmt(p.mmr)} · ${p.plays.map((r) => `Pos ${r}`).join("/")}</span>
      <span class="mr-muted">${gone ? `sold ${money(gone.price)}` : `~${money(m.price)}`}</span>
      ${kind === "targets" ? `${roleToggles(p)}<label class="mr-money sm"><span>max $</span><input type="number" min="0" step="1" inputmode="numeric" data-max="${esc(id)}" value="${plan.maxBid[id] ?? ""}" placeholder="—"></label>` : `<button type="button" class="link-btn" data-tgl="targets:${esc(id)}" title="Move to Targets">→ Target</button>`}
      <button type="button" class="link-btn" data-unlist="${kind}:${esc(id)}" aria-label="Remove">✕</button></li>`;
  };
  return `<div class="mr-plan">
    <section class="mr-box"><h3>Who are you?</h3>
      <div class="mr-row">${meSel}
        ${plan.me ? `<div class="mr-segs mr-myrole" role="group" aria-label="Your role">${ROLES.map((r) => `<button type="button" class="mr-seg ${myRole() === r ? "on" : ""}" data-myrole="${r}" title="${ROLE_NAMES[r - 1]}">Pos ${r}</button>`).join("")}</div>` : ""}
        <label class="mr-money"><span>Budget $</span><input type="number" id="mr-budget" min="0" step="1" inputmode="numeric" value="${purse ?? ""}" ${me ? "disabled title=\"From the auction\"" : ""}></label></div>
      <p class="mr-muted">${me ? `In the room: ${money(me.purse)} left, ${me.left} buy${me.left === 1 ? "" : "s"} to make.` : plan.me ? (plan.budget != null ? "Your own budget figure." : "Budget estimated from your MMR until the auction shows the real one.") : ""}</p>
    </section>
    <section class="mr-box mr-wide"><h3>Where your money goes</h3>
      ${purse ? `<p class="mr-muted">${money(total)} of ${money(purse)} planned${total !== purse ? ` · <b class="${total > purse ? "mr-bad" : ""}">${total > purse ? `${money(total - purse)} over` : `${money(purse - total)} spare`}</b>` : ""}</p>` : ""}
      <div class="mr-plan-roles">${roleRows}</div>
    </section>
    <section class="mr-box"><h3>Targets <small>${plan.targets.length}</small></h3>
            ${planSearch(read, "targets")}
            <ul class="mr-list">${plan.targets.map((id) => listRow(id, "targets")).join("") || `<li class="mr-muted">None yet.</li>`}</ul></section>
    <section class="mr-box"><h3>Avoid <small>${plan.avoid.length}</small></h3>
            ${planSearch(read, "avoid")}
            <ul class="mr-list">${plan.avoid.map((id) => listRow(id, "avoid")).join("") || `<li class="mr-muted">None.</li>`}</ul></section>
    <section class="mr-box mr-wide"><h3>Notes</h3><textarea id="mr-notes" rows="4" placeholder="Anything to remember on the night">${esc(plan.notes)}</textarea>
      <div class="mr-row"><button type="button" id="mr-export">Save plan to a file</button><label class="mr-file"><input type="file" id="mr-import" accept="application/json"> Load a plan</label><button type="button" class="danger" id="mr-clear">Clear plan</button></div></section>
  </div>`;
}

// My plan's searches, one over Targets and one over Avoid: players still to be bought (never a captain
// or yourself), each with that list's button. One list at a time, so adding someone moves them over.
const planQuery = { targets: "", avoid: "" };
const planSearch = (read, kind) => `<div class="mr-picker"><input type="search" id="mr-plan-find-${kind}" data-plan-find="${kind}" placeholder="Find a player to ${kind === "targets" ? "target" : "avoid"}" autocomplete="off" value="${esc(planQuery[kind])}"><div id="mr-plan-find-${kind}-list" class="mr-find-list mr-plan-find">${planFind(read, kind)}</div></div>`;
function planFind(read, kind) {
  if (!planQuery[kind].trim()) return "";
  const q = plain(planQuery[kind]), self = String(plan.me?.account_id ?? ""), other = kind === "targets" ? "avoid" : "targets";
  return read.pool.filter((p) => plain(p.name).includes(q) && String(p.account_id) !== self).slice(0, 8).map((p) => {
    const id = String(p.account_id), on = plan[kind].includes(id), there = plan[other].includes(id);
    const label = kind === "targets" ? (on ? "★ Target" : "☆ Target") : on ? "✕ Avoiding" : "✕ Avoid";
    return `<div class="mr-plan-hit${on ? ` ${kind === "targets" ? "target" : "avoid"}` : ""}"><span>${scoutLink(p)} <small>${fmt(p.mmr)} · ${p.plays.map((r) => `Pos ${r}`).join("/")}${there ? ` · on ${other === "targets" ? "Targets" : "Avoid"}` : ""}</small></span>
      <button type="button" class="${on ? (kind === "targets" ? "primary" : "danger") : ""}" data-plan-list="${kind}:${esc(id)}">${label}</button></div>`;
  }).join("") || `<p class="mr-muted">Nobody left by that name.</p>`;
}

export function wirePlan(root, rerender) {
  root.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "mr-me") {
      const v = t.value, self = v.startsWith("name:") ? null : ctx.players.get(v);
      const cap = currentRoom()?.captains.find((c) => (c.account_id ?? `name:${c.name}`) === v);
      setPlan({ me: v ? { account_id: self ? String(self.account_id) : cap?.account_id ?? null, name: self?.name ?? cap?.name ?? v.slice(5) } : null, myRole: null, budget: null, roleBudget: {} });
    }
    if (t.id === "mr-budget") setPlan({ budget: t.value === "" ? null : Math.max(0, Math.round(+t.value)), roleBudget: {} });
    if (t.dataset.roleBudget) { const r = +t.dataset.roleBudget; const rb = { ...plan.roleBudget }; if (t.value === "") delete rb[r]; else rb[r] = Math.max(0, Math.round(+t.value)); setPlan({ roleBudget: rb }); }
    if (t.dataset.max) setMaxBid(t.dataset.max, t.value);
    if (t.id === "mr-import" && t.files?.[0]) t.files[0].text().then((s) => { try { const p = JSON.parse(s); setPlan({ ...blankPlan(), ...p }); } catch { alert("That file isn't a saved plan."); } });
  });
  root.addEventListener("input", (e) => {
    const kind = e.target.dataset.planFind;
    if (!kind) return;
    planQuery[kind] = e.target.value;
    const box = root.querySelector(`#mr-plan-find-${kind}-list`);
    if (box) box.innerHTML = planFind(readRoom(currentRoom(), ctx.players), kind);
  });
  root.addEventListener("input", (e) => { if (e.target.id === "mr-notes") { plan.notes = e.target.value; try { localStorage.setItem(PLAN_KEY, JSON.stringify(plan)); } catch {} } });
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.pri) { const [r, k] = b.dataset.pri.split(":"); const rb = { ...plan.roleBudget }; delete rb[r]; setPlan({ priority: { ...plan.priority, [r]: k }, roleBudget: rb }); }
    if (b.dataset.roleAuto) { const rb = { ...plan.roleBudget }; delete rb[b.dataset.roleAuto]; setPlan({ roleBudget: rb }); }
    if (b.dataset.unlist) { const [kind, id] = b.dataset.unlist.split(":"); toggleList(kind, id); }
    if (b.dataset.planList) {
      const [kind, id] = b.dataset.planList.split(":");
      toggleList(kind, id);
      const box = root.querySelector(`#mr-plan-find-${kind}`); // the plan redraws: keep typing where you were
      if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
    }
    if (b.dataset.myrole) setPlan({ myRole: +b.dataset.myrole, roleBudget: {} });
    if (b.id === "mr-export") {
      const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: `${NEXT_MINI.key}-draft-plan.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    if (b.id === "mr-clear" && confirm("Clear your whole plan: targets, avoids, budgets and notes?")) setPlan(blankPlan());
  });
  void rerender;
}

// ---------- War room ----------

const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`; };
export function statusPill() {
  const src = roomSource(), f = feed;
  if (src === "live") return `<span class="mr-pill live"><i></i>Live${live.ok || (live.ws && !live.tries) ? "" : " (backup)"} · auction ${f.id} · ${f.status === "closed" ? "closed" : /NOT_READY|PENDING|WAITING/i.test(f.room?.state ?? "") ? "waiting for the admins to start it" : `updated ${ago(f.at)}`}</span>`;
  if (f.status === "connecting") return `<span class="mr-pill"><i></i>Connecting to auction ${f.id}…</span>`;
  if (f.status === "down") return `<span class="mr-pill down"><i></i>Feed down (${esc(f.error)}) · manual mode, retrying</span>`;
  if (src === "manual") return `<span class="mr-pill manual"><i></i>Manual mode</span>`;
  const final = ctx?.guessCaptains?.length && ctx.guessCaptains.every((c) => c.set);
  const look = !f.off && !f.pinned && !f.id ? " · watching playerbase for the auction" : "";
  return `<span class="mr-pill"><i></i>Before the draft${look} · ${final ? "captains and draft money from the info sheet" : "likely captains, estimated budgets"}</span>`;
}

// The bid range as a bar: green up to the steal price, gold to the walk-away, red past it; ticks for
// fair and worth, a needle for the current bid.
function rangeBar(b, bid) {
  // Never a bargain past where you'd walk away.
  b = { ...b, steal: Math.min(b.steal, b.walkAway) };
  const top = Math.max(10, b.walkAway, b.fair, b.worth, bid ?? 0) * 1.25;
  const x = (v) => `${Math.min(100, (Math.max(0, v) / top) * 100).toFixed(1)}%`;
  return `<div class="mr-range" role="img" aria-label="${esc(`Steal under ${money(b.steal)}, fair ${money(b.fair)}, worth ${money(b.worth)}, walk away at ${money(b.walkAway)}`)}">
    <div class="mr-range-track"><i class="steal" style="width:${x(b.steal)}"></i><i class="ok" style="left:${x(b.steal)};width:calc(${x(b.walkAway)} - ${x(b.steal)})"></i><i class="over" style="left:${x(b.walkAway)}"></i>
      <span class="mr-tick fair" style="left:${x(b.fair)}"><b>Fair ${money(b.fair)}</b></span>
      ${b.worth !== b.fair ? `<span class="mr-tick worth" style="left:${x(b.worth)}"><b>Worth ${money(b.worth)}</b></span>` : ""}
      ${bid != null ? `<span class="mr-needle" style="left:${x(bid)}"><b>Bid ${money(bid)}</b></span>` : ""}</div>
    <div class="mr-range-legend"><span><i class="steal"></i>Steal under ${money(b.steal)}</span><span><i class="ok"></i>Worth bidding</span><span><i class="over"></i>Walk away past ${money(b.walkAway)}</span></div></div>`;
}

function blockHtml(read, me) {
  const room = currentRoom(), open = room.open;
  const src = roomSource();
  // Someone the sign-ups don't know (a test auction's fake players): built from the auction's own lot.
  const p = open ? (ctx.players.get(open.account_id) ?? read.pool.find((x) => String(x.account_id) === open.account_id)
    ?? (open.name ? scout({ account_id: open.account_id || `lot:${open.lot}`, name: open.name, mmr: open.mmr, pos: open.pos }) : null)) : null;
  const picker = src !== "live" ? `<div class="mr-picker"><input type="search" id="mr-find" placeholder="Who's up? Type a name" autocomplete="off" value="${esc(blockQuery)}"><div id="mr-find-list" class="mr-find-list">${findList(read)}</div></div>` : "";
  if (!p) return `<section class="mr-box mr-block empty"><h3>On the block</h3>${src === "live" ? `<p class="mr-big">Waiting for the next player…</p>` : ""}${picker}</section>`;
  const mine_ = meInRoom(read);
  const b = bidRange(read, p, mine_.team, mine_.plan);
  const leader = open.leader != null ? read.teams.find((t) => t.id === open.leader) : null;
  const rv = rivals(read, p, me?.id, open.bid ?? 0);
  const verdict = b.verdict === "pass" ? `<p class="mr-verdict"><small>The call</small>Pass</p>` : b.verdict === "cheap" ? `<p class="mr-verdict"><small>The call</small>Only a bargain: up to <b>${money(b.walkAway)}</b></p>` : `<p class="mr-verdict"><small>The call</small>Bid up to <b>${money(b.walkAway)}</b></p>`;
  const mine = leader && me && leader.id === me.id;
  const over = open.bid != null && b.verdict !== "pass" && open.bid > b.walkAway;
  const sale = src !== "live" ? `<form class="mr-sale" id="mr-sale"><b>Sold to</b><select name="captain" required><option value="">Captain…</option>${read.teams.filter((t) => t.left).map((t) => `<option value="${t.id}">${esc(t.name)} · ${money(t.purse)}</option>`).join("")}</select>
      <label class="mr-money"><span>$</span><input name="price" type="number" min="0" step="1" inputmode="numeric" required></label><button type="submit" class="primary">Sold</button></form>` : "";
  return `<section class="mr-block mr-box ${src === "live" ? "live" : ""}${isTarget(p.account_id) ? " mr-tgt" : isAvoid(p.account_id) ? " mr-avd" : ""}">
    ${targetBadge(p.account_id)}
    <div class="mr-block-head"><div><small>On the block</small><h3>${scoutLink(p)}</h3>
      <p class="mr-muted">${fmt(p.mmr)} MMR${p.bonus ? ` · plays like ${fmt(p.eff)} (${signed(p.bonus)} league form)` : ""} · ${posCells(p)}</p></div>
      ${open.bid != null ? `<div class="mr-bid"><small>Top bid${open.all_in ? " · all in" : ""}</small><b>${money(open.bid)}</b><span>${leader ? esc(leader.name) : ""}${mine ? " (you)" : ""}</span></div>` : ""}</div>
    <div class="mr-call ${b.verdict}${over ? " over" : ""}">${verdict}
    ${over ? `<p class="mr-warn">The bid is past your walk-away.</p>` : ""}
    ${rangeBar(b, open.bid)}
    <ol class="pr-steps">${b.reasons.map((w) => `<li>${esc(w)}</li>`).join("")}</ol></div>
    ${scoutCard(p)}
    ${p.refuses.length ? `<p class="mr-muted">Won't play ${p.refuses.map((r) => `Pos ${r}`).join(", ")}.${p.blurb ? ` “${esc(p.blurb)}”` : ""}</p>` : p.blurb ? `<p class="mr-muted">“${esc(p.blurb)}”</p>` : ""}
    <div class="mr-rivals"><b>Who can outbid you</b>${rv.length ? `<ul>${rv.slice(0, 8).map((t) => `<li style="--w:${Math.min(100, (t.purse / Math.max(1, rv[0].purse, ...rv.map((x) => x.purse))) * 100).toFixed(1)}%"><span>${esc(t.name)}</span><span class="mr-muted">${money(t.purse)} · ${t.left} left · needs ${t.open.filter((r) => p.plays.includes(r)).map((r) => `Pos ${r}`).join("/")}</span></li>`).join("")}</ul>${rv.length > 8 ? `<p class="mr-muted">+${rv.length - 8} more</p>` : ""}` : `<p class="mr-muted">Nobody else needs them and can pay more: a cheap buy.</p>`}</div>
    ${sale}${picker}
  </section>`;
}
let blockQuery = "";
function findList(read) {
  if (!blockQuery.trim()) return "";
  const q = plain(blockQuery);
  return read.pool.filter((p) => plain(p.name).includes(q)).slice(0, 8).map((p) => `<button type="button" data-put="${esc(p.account_id)}" class="${planMark(p.account_id)}">${isTarget(p.account_id) ? "★ " : isAvoid(p.account_id) ? "✕ " : ""}${esc(p.name)} <small>${fmt(p.mmr)} · ${p.plays.map((r) => `Pos ${r}`).join("/")}</small></button>`).join("") || `<p class="mr-muted">Nobody left by that name.</p>`;
}

function teamHtml(read, me) {
  const { purse, roles } = myBudget(read);
  if (!getPlan().me) return `<section class="mr-box mr-me"><h3>Your team</h3><p class="mr-muted">Pick yourself on My plan to get recommendations for your roles.</p></section>`;
  const hidden = getPlan().hide;
  const roleBtns = ROLES.map((r) => {
    const open = roles.includes(r), hid = hidden.includes(r);
    return `<button type="button" class="mr-role-btn ${open ? (hid ? "hid" : "open") : "filled"}" ${open ? `data-hide="${r}" aria-pressed="${!hid}"` : "disabled"} title="${open ? (hid ? "Hidden: click to show" : "Open: click to hide") : "Filled"}">Pos ${r}</button>`;
  }).join("");
  return `<section class="mr-box mr-me"><h3>${me ? esc(me.name) : esc(getPlan().me.name)}</h3>
    <div class="mr-me-money"><div><small>Left</small><b>${money(purse)}</b></div>${me ? `<div><small>Buys left</small><b>${me.left}</b></div>` : ""}</div>${me ? meter(me.purse, spentOf(me)) : ""}
    ${me ? `<ol class="mr-roster">${me.roster.map((p, i) => `<li>${i ? "" : `<span class="mr-cap">C</span>`}${p.name ? scoutLink(p) : "—"}<span class="mr-muted">${p.plays?.map((r) => `Pos ${r}`).join("/") ?? ""}</span><span>${i ? money(p.price) : ""}</span></li>`).join("")}</ol>` : ""}
    <div class="mr-role-btns"><small>Roles to fill</small>${roleBtns}</div>
  </section>`;
}

function recsHtml(read, me) {
  const pl = getPlan();
  if (!pl.me) return "";
  // Before I'm in the room a stand-in team; never myself (until then I'm still in the pool).
  const { team, plan: eff } = meInRoom(read);
  const recs = recommend(read, team, { ...eff, roleBudget: eff.roleAuto }, { per: 5, hide: pl.hide });
  if (!recs.length) return `<section class="mr-box"><h3>Recommended</h3><p class="mr-muted">No open roles shown.</p></section>`;
  return `<section class="mr-box mr-recs"><h3>Recommended by role</h3>
    <div class="mr-rec-grid">${recs.map((g) => `<div class="mr-rec"><header>${roleTag(g.role)}<small>${ROLE_NAMES[g.role - 1]}${g.budget != null ? ` · plan ${money(g.budget)}` : ""}</small></header>
      <ol>${g.players.map((x) => `<li class="${x.target ? "target" : ""}">${scoutLink(x.p)}<span class="mr-muted">${fmt(x.p.mmr)}${x.p.bonus ? ` <em class="${edgeCls(x.p.bonus)}">${signed(x.p.bonus)}</em>` : ""}</span><span>~${money(x.price)}</span><span class="mr-edge ${edgeCls(x.edge)}">${signed(x.edge, "$")}</span>${roomSource() !== "live" ? `<button type="button" class="link-btn" data-put="${esc(x.p.account_id)}" title="Put on the block">▲</button>` : ""}</li>`).join("") || `<li class="mr-muted">Nobody left in budget.</li>`}</ol></div>`).join("")}</div></section>`;
}

function poolHtml(read) {
  const cut = read.scarcity;
  return `<section class="mr-box mr-wide"><h3>Pool by position <small>${read.pool.length} left</small></h3>
    <div class="mr-pool">${ROLES.map((r) => {
      const self = String(getPlan().me?.account_id ?? ""), s = cut[r - 1], list = read.pool.filter((p) => p.plays.includes(r) && String(p.account_id) !== self).sort((a, b) => b.eff - a.eff);
      return `<div class="mr-pool-col ${s.tight > 1.2 ? "short" : ""}"><header>${roleTag(r)}<small>${s.need} need · ${s.supply} good left${s.tight > 1.2 ? " · short" : ""}</small></header>
        <ol>${list.slice(0, 12).map((p) => { const m = read.prices.get(String(p.account_id)) ?? {}; return `<li class="${getPlan().targets.includes(String(p.account_id)) ? "target" : getPlan().avoid.includes(String(p.account_id)) ? "avoid" : ""}">${scoutLink(p)}<span class="mr-muted">${fmt(p.eff)}</span><span>${money(m.price)}</span></li>`; }).join("")}${list.length > 12 ? `<li class="mr-muted">+${list.length - 12} more</li>` : ""}</ol></div>`;
    }).join("")}</div></section>`;
}

function boardHtml(read, me) {
  const room = currentRoom();
  const sales = [...room.sales].reverse().slice(0, 12);
  return `<section class="mr-box mr-wide"><h3>Teams</h3>
    <div class="mr-board">${read.teams.map((t) => `<article class="${me && t.id === me.id ? "me" : ""}"><header><b>${esc(t.name)}</b><span>${money(t.purse)}</span></header>${meter(t.purse, spentOf(t))}
      <ol>${t.buys.map((p) => `<li>${scoutLink(p)}<span>${money(p.price)}</span></li>`).join("")}${Array.from({ length: t.left }, () => `<li class="mr-muted">—</li>`).join("")}</ol>
      <footer>${t.left ? `${t.open.map((r) => roleTag(r)).join("") || "any role"}` : `<span class="mr-done">Full</span>`}</footer></article>`).join("")}</div>
    ${sales.length ? `<h3>Latest sales</h3><ol class="mr-sales">${sales.map((s) => { const p = ctx.players.get(s.account_id) ?? { account_id: s.account_id, name: "?" }; return `<li>${scoutLink(p)}<span class="mr-muted">to ${esc(read.teams.find((t) => t.id === s.captain)?.name ?? "?")}</span><b>${money(s.price)}</b></li>`; }).join("")}</ol>${roomSource() === "manual" ? `<button type="button" id="mr-undo">Undo last sale</button>` : ""}` : ""}
  </section>`;
}

function setupHtml() {
  const guess = ctx.guessCaptains;
  const ids = new Set(guess.map((c) => c.account_id));
  const list = [...ctx.players.values()].sort((a, b) => (ids.has(String(b.account_id)) - ids.has(String(a.account_id))) || a.name.localeCompare(b.name));
  return `<section class="mr-box mr-wide" id="mr-setup"><h3>Run the room by hand</h3>
    <div class="mr-setup-list">${list.map((p) => `<label><input type="checkbox" name="cap" value="${esc(p.account_id)}" ${ids.has(String(p.account_id)) ? "checked" : ""}><span>${esc(p.name)}</span><small>${fmt(p.mmr)}${p.captain ? ` · ${esc(p.captain)}` : ""}</small><span class="mr-money sm"><span>$</span><input type="number" min="0" step="1" inputmode="numeric" name="budget-${esc(p.account_id)}" value="${ctx.budgetFor(p.mmr)}"></span></label>`).join("")}</div>
    <div class="mr-row"><button type="button" class="primary" id="mr-start">Start the room</button><button type="button" id="mr-cancel-setup">Cancel</button></div></section>`;
}

let settingUp = false;
export function roomHtml(read) {
  const src = roomSource(), f = feed;
  const me = myTeam(read);
  const bar = `<div class="mr-connect">${statusPill()}
    <form id="mr-connect" class="mr-row"><input name="auction" placeholder="Auction link or number" value="${f.id ?? ""}" autocomplete="off"><button type="submit">${f.id ? "Reconnect" : "Go live"}</button>${f.id ? `<button type="button" id="mr-disconnect">Disconnect</button>` : ""}${f.off || f.pinned ? `<button type="button" id="mr-auto" title="Follow the mini's auction on playerbase.fun by itself">Follow automatically</button>` : ""}</form>
    ${src === "live" ? "" : manual ? `<button type="button" class="danger" id="mr-reset">Reset hand-run room</button>` : `<button type="button" id="mr-setup-open">Run by hand</button>`}</div>`;
  if (settingUp) return `${bar}${setupHtml()}`;
  return `${bar}
    <div class="mr-room">
      <div class="mr-room-main">${blockHtml(read, me)}${recsHtml(read, me)}</div>
      <div class="mr-room-side">${teamHtml(read, me)}${plan.me || plan.targets.length || plan.avoid.length ? planPanel(read, me, currentRoom()?.open?.account_id, src === "live" ? null : { attr: "put", ok: !currentRoom()?.open, why: "Someone's on the block" }) : ""}</div>
    </div>
    ${poolHtml(read)}
    ${boardHtml(read, me)}`;
}

export function wireRoom(root, rerender) {
  root.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (e.target.id === "mr-connect") {
      const id = auctionId(fd.get("auction"));
      if (!id) { alert("Paste the auction's playerbase.fun link, or its number."); return; }
      connect(id);
    }
    if (e.target.id === "mr-sale") {
      const open = currentRoom().open;
      if (!open) return;
      document.activeElement?.blur();
      stepManual({ type: "sale", account_id: open.account_id, captain: Number(fd.get("captain")), price: Math.max(0, Math.round(+fd.get("price"))) });
      blockQuery = "";
    }
  });
  root.addEventListener("input", (e) => {
    if (e.target.id !== "mr-find") return;
    blockQuery = e.target.value;
    const box = root.querySelector("#mr-find-list");
    if (box) box.innerHTML = findList(readRoom(currentRoom(), ctx.players));
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.put) {
      document.activeElement?.blur(); // the search box: let the room redraw
      if (!manual) { // putting someone up starts a hand-run room from the guess
        manual = manualRoom(ctx.guessCaptains, SLOTS);
      }
      blockQuery = "";
      stepManual({ type: "open", account_id: b.dataset.put });
    }
    if (b.dataset.hide) { const r = +b.dataset.hide, h = getPlan().hide; setPlan({ hide: h.includes(r) ? h.filter((x) => x !== r) : [...h, r] }); }
    if (b.id === "mr-undo") stepManual({ type: "undo" });
    if (b.id === "mr-disconnect") connect(null);
    if (b.id === "mr-auto") autoFollow();
    if (b.id === "mr-setup-open") { settingUp = true; rerender(); }
    if (b.id === "mr-cancel-setup") { settingUp = false; rerender(); }
    if (b.id === "mr-reset" && confirm("Clear the hand-run room: its captains and every sale entered?")) { manual = null; saveRoom(); changed(); }
    if (b.id === "mr-start") {
      const box = root.querySelector("#mr-setup");
      const caps = [...box.querySelectorAll("input[name=cap]:checked")].map((c, i) => {
        const p = ctx.players.get(c.value);
        return { id: i + 1, name: p.name, mmr: p.mmr, purse: Math.max(0, Math.round(+box.querySelector(`[name="budget-${CSS.escape(c.value)}"]`).value || 0)), account_id: String(p.account_id) };
      });
      if (caps.length < 2) { alert("Tick at least two captains."); return; }
      manual = manualRoom(caps, SLOTS); settingUp = false; saveRoom(); changed();
    }
  });
}

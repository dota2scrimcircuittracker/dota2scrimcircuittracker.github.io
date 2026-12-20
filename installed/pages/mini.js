import { visitGuard } from "../lib/visit.js";
// The next mini's page (#/winter26/, lib/minis.js NEXT_MINI) before and during its draft: a captain's
// war room. Tabs: Scouting (every sign-up: MMR, league form,
// past minis, expected price and value), Captains (budgets and how each has drafted before), My plan
// and War room (parts/mini-room.js: the captain's targets and budget, then the live auction), How it
// works (where the numbers come from, rules links). Captains know the format, so it isn't repeated.
// Data: sign-ups data/winter-mini-signups.json (the sync reads the admins' sheet), past minis
// data/mini-history.json, league form and past captaining data/mini-scout.json (scripts/minis/
// mini-scout.js), past captains' budgets data/mini-captains.json. Numbers: lib/mini-draft.js.
// After the draft the mini joins MINIS and gets league pages like the past ones; this page then goes.
import { app, esc, fmt, setTitle, sortableTable, SOURCES, playerTabs, wirePlayerTabs } from "../core.js";
import { MINIS, NEXT_MINI, miniShort, confirmedSignups } from "../lib/minis.js";
import { isRemovedAccount } from "../lib/removed-accounts.js";
import { info } from "../lib/glossary.js";
import { rankLabel } from "../lib/tiers.js";
import { scout, budgetCurve, budgetFor, estimateBudgets, readRoom, ROLES, ROLE_NAMES, SLOTS, FORM } from "../lib/mini-draft.js";
import {
  money, signed, meter, posCells, tierTag, roleTag, scoutLink, getPlan, toggleList, setMaxBid, onChange, startRoom, currentRoom, roomSource,
  statusPill, planHtml, wirePlan, roomHtml, wireRoom,
} from "../parts/mini-room.js";
import { mountPractice } from "../parts/mini-practice.js";

// An Eastern date-time from lib/minis.js, in the visitor's own time zone.
const at = (iso) => new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const PAST = new Map(MINIS.map((m) => [m.key, m]));

// Where a sale ranked in its mini, e.g. "12th priciest of 80". price_pct is a mid-rank percentile over
// that mini's sold players (players minus captains), so the rank is rebuilt from it.
let HIST_MINIS = new Map();
function priceRank(e) {
  const m = HIST_MINIS.get(e.mini);
  if (e.price_pct == null || !m) return "";
  const n = m.players - m.teams, rank = n - Math.round((e.price_pct * (n - 1)) / 100);
  return ` <small class="mr-muted">${ordinal(rank)} priciest of ${n}</small>`;
}
const getJson = async (f) => { const r = await fetch(`data/${f}`, { cache: "no-cache" }); return r.ok ? r.json() : null; };
const ordinal = (n) => `${n}${[, "st", "nd", "rd"][n % 100 >> 3 ^ 1 && n % 10] || "th"}`;
// A medal label ("Ancient 3"), or a dash.
const medal = (rt) => esc(rankLabel(rt) ?? "—");
const edgeCls = (v) => (v > 3 ? "up" : v < -3 ? "down" : "");
const TABS = [["scouting", "Scouting"], ["captains", "Captains"], ["plan", "My plan"], ["room", "War room"], ["practice", "Practice"], ["overview", "How it works"]];
const until = (t, now = Date.now()) => {
  const s = Math.max(0, Math.round((t - now) / 1000)), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};

export async function renderMini(mini = NEXT_MINI, now = Date.now()) {
  const stillHere = visitGuard();
  setTitle(mini.name);
  const [signups, history, scoutData, past, pubData] = await Promise.all(["winter-mini-signups.json", "mini-history.json", "mini-scout.json", "mini-captains.json", "mini-pubs.json"].map(getJson));
  if (!stillHere()) return;
  HIST_MINIS = new Map((history?.minis ?? []).map((m) => [m.key, m]));
  if (!new RegExp(`^#/(${mini.key}|winter-mini)(/|$)`).test(location.hash)) return; // moved on while loading

  // ---- everyone, scouted ----
  const everyone = (signups?.players ?? []).filter((p) => !isRemovedAccount(p.account_id)); // the sync skips them too; this covers an older file
  // Players come in whole batches of 20: the latest sign-ups past the last full batch wait (lib/minis.js confirmedSignups).
  const { list, shape } = confirmedSignups(everyone, mini.batch);
  const players = new Map(list.map((p) => {
    const id = String(p.account_id), hist = history?.players?.[id] ?? [], sc = scoutData?.players?.[id] ?? { leagues: [], captained: [] };
    const s = scout({ ...p, account_id: id, name: p.name ?? `Player ${id}` }, sc.leagues, hist);
    // Medal: OpenDota's now (mini-pubs.json), else the newest AD2L roster's (mini-scout.json).
    const rank_tier = pubData?.players?.[id]?.rank_tier ?? sc.rank_tier ?? null;
    return [id, { ...s, rank_tier, hist, leagues: sc.leagues, captained: sc.captained, pubs: pubData?.players?.[id] ?? null, pubDays: pubData?.days ?? 60, budgetSet: p.budget ?? null, willing: p.named || (mini.captains ?? []).includes(id) ? 3 : /^yes/i.test(p.captain ?? "") ? 2 : /^maybe/i.test(p.captain ?? "") ? 1 : 0 }];
  }));
  const curve = budgetCurve(past?.captains ?? []);
  const avgBudget = past?.captains?.length ? Math.round(past.captains.reduce((t, c) => t + c.budget, 0) / past.captains.length) : 500;
  const budget = (mmr) => budgetFor(mmr, curve, avgBudget);
  // The captains the admins named (sheet's Captains tab), then until there's one a team, the willing ("Yes", then "Maybe", in sign-up
  // order), then random players (the same ones every visit: shuffled by account id) for any teams still short.
  const teams = shape.teams || Math.max(2, Math.floor(list.length / 5));
  const signedAt = (p) => Date.parse(list.find((s) => String(s.account_id) === p.account_id)?.signed ?? "") || Infinity;
  const mix = (id) => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const all = [...players.values()];
  const willing = [
    ...all.filter((p) => p.willing).sort((a, b) => b.willing - a.willing || signedAt(a) - signedAt(b)),
    ...all.filter((p) => !p.willing).sort((a, b) => mix(a.account_id) - mix(b.account_id)),
  ].slice(0, teams);
  const est = estimateBudgets(willing, curve, avgBudget);
  const guessCaptains = willing.map((p, i) => ({ id: -(i + 1), name: p.name, mmr: p.mmr, purse: p.budgetSet ?? est[i], set: p.budgetSet != null, account_id: String(p.account_id) })); // the sheet's "Draft $$" once set
  startRoom({ players, signups: list, guessCaptains, curve, budgetFor: budget });

  // ---- header ----
  const draftAt = Date.parse(mini.draft), open = now < Date.parse(mini.signupsClose);
  const strip = () => {
    const read = readRoom(currentRoom(), players), src = roomSource();
    const tiles = [
      ["Draft", now < draftAt ? `in ${until(draftAt)}` : src === "live" ? "Live" : "Done", at(mini.draft)],
      ["Signed up", String(list.length), shape.groups ? `${shape.teams} teams · ${shape.groups} group${shape.groups > 1 ? "s" : ""}${shape.waiting ? ` · ${shape.waiting} waiting` : ""}` : "not enough for a group yet"],
      ["Money in the room", money(read.money), src === "guess" ? (guessCaptains.every((c) => c.set) ? `about ${money(read.money / guessCaptains.length)} a captain` : `about ${money(avgBudget)} a captain (estimate)`) : `${read.slots} buys left`],
      ["Players left", String(read.pool.length), `${read.slots} to be bought`],
    ];
    return `<div class="mr-strip">${tiles.map(([k, v, s], i) => `<div class="${i ? "" : "mr-strip-hero"}"><small>${k}</small><b>${v}</b><span>${esc(s)}</span></div>`).join("")}<div class="mr-strip-status">${statusPill()}</div></div>`;
  };

  // ---- How it works: where the numbers come from, and the rules. Captains know the format. ----
  const links = `<p class="mr-links"><a href="${mini.rules}" target="_blank" rel="noopener">Rules</a><a href="${mini.info}" target="_blank" rel="noopener">Info sheet</a>${open ? `<a href="${mini.signup}" target="_blank" rel="noopener">Sign up</a>` : ""}</p>`;
  const overviewHtml = `<section class="mr-box mr-method"><h3>Where the numbers come from</h3>
      <dl>
        <div><dt>Price</dt><dd>What a player should go for. Captains pay for MMR, steeply: across the four past auctions a 2k player went for about 3% of an average budget and a 7k one for about 63%. Each player's price is the money left in the room times their share of the pool's strength. On the past auctions it missed by about $30 a player on average. During the draft it updates as money is spent and players go.</dd></div>
        <div><dt>Effective MMR</dt><dd>MMR adjusted by league form: up to ${fmt(FORM.cap)} either way for a rating above or below the middle of their division's tier list, this season in full and last season at ${FORM.seasons[1] * 100}%. Few games count for less. Past minis count a little: a mini is only a handful of games, and past-mini ratings barely predicted the next mini.</dd></div>
        <div><dt>Worth and value</dt><dd>Worth is the price their effective MMR would fetch. Value is worth minus price: a player whose league form beats their MMR is underpriced.</dd></div>
        <div><dt>Budgets</dt><dd>Lower-MMR captains get more money. Until the auction shows the real purses, budgets are estimated from ${past?.captains?.length ?? 0} past captains: about ${money(budget(3000))} at 3,000 MMR, ${money(budget(5000))} at 5,000, ${money(budget(7000))} at 7,000.</dd></div>
      </dl></section>
    ${links}`;

  // ---- Scouting ----
  let filt = { role: 0, q: "" };
  const scoutingShell = `<div class="mr-filters">
      <div class="mr-segs" role="group" aria-label="Role">${[0, ...ROLES].map((r) => `<button type="button" class="mr-seg ${r ? "" : "on"}" data-role="${r}">${r ? `Pos ${r}` : "All roles"}</button>`).join("")}</div>
      <input type="search" id="mr-q" placeholder="Find a player" autocomplete="off">
    </div>
    <div id="mr-scout-table"></div>`;
  const drawScouting = () => {
    const box = document.getElementById("mr-scout-table");
    if (!box) return;
    const read = readRoom(currentRoom(), players), plan = getPlan();
    const caps = new Set(read.teams.map((t) => t.account_id).filter(Boolean));
    const q = filt.q.toLowerCase();
    const rows = [...players.values()].filter((p) => (!filt.role || p.plays.includes(filt.role)) && !caps.has(String(p.account_id)) && (!q || p.name.toLowerCase().includes(q))).map((p) => {
      const id = String(p.account_id), m = read.prices.get(id), sold = read.sold.get(id);
      const lg = p.leagues.find((l) => l.age === 0) ?? p.leagues[0];
      return { ...p, price: caps.has(id) ? null : sold ? sold.price : m?.price ?? null, worth: caps.has(id) ? null : m?.worth ?? null, edge: caps.has(id) || sold ? null : m ? m.worth - m.price : null,
        minis: p.hist.length, lg, isCap: caps.has(id), sold: !!sold, star: plan.targets.includes(id) ? 2 : plan.avoid.includes(id) ? 0 : 1, role: p.main[0] ?? 9 };
    });
    sortableTable(box, [
      ["name", "Player", (v, r) => `<span class="mr-prow"><span class="mr-cell-name">${r.star === 2 ? `<i class="mr-star" title="Target">★</i>` : r.star === 0 ? `<i class="mr-x" title="Avoid">✕</i>` : ""}${scoutLink(r)}${r.isCap ? ` <span class="mr-cap" title="Captain">C</span>` : ""}${r.sold ? ` <span class="mr-sold">sold</span>` : ""}</span><span class="mr-lg">${r.lg ? `${tierTag(r.lg.tier)}<span>${esc(r.lg.season)} ${esc(r.lg.division)}${r.lg.games ? ` · ${r.lg.wins}–${r.lg.games - r.lg.wins}` : ""}</span>` : "No league games"}</span></span>`, "l"],
      ["mmr", "MMR", (v) => `<b>${fmt(v)}</b>`, "", "gold", "mr_mmr"],
      ["rank_tier", "Rank", (v) => (v ? medal(v) : `<span class="mr-muted">—</span>`), "l"],
      ["bonus", "Form", (v, r) => (r.formWeight ? `<span class="${edgeCls(v)}">${signed(v)}</span>` : `<span class="mr-muted">—</span>`), "", null, "mr_form"],
      ["eff", "Eff. MMR", fmt, "", null, "mr_eff"],
      ["role", "Plays", (v, r) => posCells(r), "l", null, "mr_plays"],
      ["price", "Price", (v, r) => (v == null ? "—" : `${r.sold ? "" : "~"}${money(v)}`), "", null, "mr_price"],
      ["worth", "Worth", (v) => (v == null ? "—" : money(v)), "", null, "mr_worth"],
      ["edge", "Value", (v) => (v == null ? "—" : `<span class="mr-edge ${edgeCls(v)}">${signed(v, "$")}</span>`), "", null, "mr_value"],
      ["minis", "Minis", (v, r) => (v ? `${v}${r.hist.some((e) => e.captain) ? " · C" : ""}` : "—"), "", null, "mr_minis"],
    ], rows, "mmr", { toolbar: true, nullsLast: true, keep: true, rowClass: (r) => [r.sold ? "mr-row-sold" : "", r.star === 2 ? "mr-row-target" : r.star === 0 ? "mr-row-avoid" : ""].join(" ").trim() });
  };

  // ---- Captains ----
  const style = (c) => { const per = c.of * SLOTS; return c.avg_pick == null ? "" : c.avg_pick <= per * 0.375 ? "spent early" : c.avg_pick >= per * 0.625 ? "waited" : "spread it out"; };
  const capHistory = (p) => (p?.captained?.length ? `<ul class="mr-caphist">${p.captained.map((c) => `<li><a href="${SOURCES[c.mini]?.root ?? "#"}/draft">${esc(miniShort(PAST.get(c.mini) ?? { name: c.mini }))}</a>
      <span>${money(c.budget)} budget · top buy ${money(c.top)}${c.top_share != null ? ` (${c.top_share}%)` : ""} · ${style(c)} · bought ${c.pos.map((r) => (r ? `Pos ${r}` : "?")).join(", ")}</span>
      <b>${ordinal(c.finish)} of ${c.of}</b><small>${c.wins}–${c.losses}</small></li>`).join("")}</ul>` : `<p class="mr-muted">${p?.hist?.length ? "Played past minis, never captained one." : "First mini."}</p>`);
  const drawCaptains = () => {
    const box = document.getElementById("mr-captains");
    if (!box) return;
    const read = readRoom(currentRoom(), players), src = roomSource();
    const card = (t) => {
      const p = players.get(t.account_id);
      return `<article class="mr-capcard"><header><div>${p ? scoutLink(p) : `<b>${esc(t.name)}</b>`}<small>${fmt(t.mmr)} MMR${p?.rank_tier ? ` · ${medal(p.rank_tier)}` : ""}${p?.main?.length ? ` · plays ${p.main.map((r) => `Pos ${r}`).join("/")}` : ""}${p && p.leagues[0] ? ` · ${esc(p.leagues[0].season)} ${esc(p.leagues[0].division)} ${tierTag(p.leagues[0].tier)}` : ""}</small></div>
        <div class="mr-capmoney"><b>${money(t.purse)}</b><small>${src === "guess" ? (guessCaptains.find((g) => g.account_id === t.account_id)?.set ? "draft money" : `est. budget${info("mr_budget")}`) : t.left ? `left · ${t.left} to buy` : "done"}</small></div></header>${src === "guess" ? `<span class="mr-meter budget" title="Budget against the biggest"><i style="width:${((t.purse / Math.max(1, ...read.teams.map((x) => x.purse))) * 100).toFixed(1)}%"></i></span>` : meter(t.purse, (t.buys ?? []).reduce((x, b) => x + (b.price ?? 0), 0))}
        ${src !== "guess" ? `<div class="mr-capstate">${t.buys.length ? `<ol>${t.buys.map((b) => `<li>${scoutLink(b)}${players.get(String(b.account_id))?.rank_tier ? ` <small class="mr-muted">${medal(players.get(String(b.account_id)).rank_tier)}</small>` : ""}<span>${money(b.price)}</span></li>`).join("")}</ol>` : ""}${t.left ? `<p class="mr-muted">Can bid up to ${money(t.maxBid)}, ${money(t.safeMax)} keeping enough for the rest · needs ${t.open.map((r) => roleTag(r)).join(" ") || "anyone"}</p>` : ""}</div>` : ""}
        ${capHistory(p)}</article>`;
    };
    // Once every team has a named captain (the sheet's Captains tab), nobody else is in the running.
    const maybes = src === "guess" && !willing.every((p) => p.willing === 3) ? [...players.values()].filter((p) => p.willing && !willing.includes(p)) : [];
    box.innerHTML = `<div class="mr-capgrid">${[...read.teams].sort((a, b) => b.purse - a.purse).map(card).join("")}</div>
      ${maybes.length ? `<h3>Also willing</h3><div class="mr-capgrid">${maybes.map((p) => card({ name: p.name, mmr: p.mmr, purse: budget(p.mmr), account_id: String(p.account_id), buys: [], left: SLOTS, open: [] })).join("")}</div>` : ""}`;
  };

  // ---- the page ----
  const tabs = playerTabs(TABS.map(([id, label]) => [id, label, `<div id="mr-${id}">${id === "overview" ? overviewHtml : id === "scouting" ? scoutingShell : ""}</div>`]), { label: "Draft sections", store: "miniTab", remember: true });
  // No page title: the banner already names the mini.
  app.innerHTML = `<div class="mr-page au-page">
    <div id="mr-strip">${strip()}</div>
    <div class="au-tabbar">${tabs.bar}</div>${tabs.panels}
    <dialog class="mr-dialog" id="mr-dialog"></dialog></div>`;
  wirePlayerTabs();
  const page = app.querySelector(".mr-page"), dialog = document.getElementById("mr-dialog");

  const panel = (id) => document.getElementById(`mr-${id}`);
  const shown = (id) => !document.getElementById(`pp-panel-${id}`)?.hidden;
  const busy = (el) => el?.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== "checkbox" && document.activeElement.type !== "file";
  const dirty = new Set(["scouting", "captains", "plan", "room"]);
  const draw = (id) => {
    const el = panel(id);
    if (!el) return;
    if (!shown(id) || busy(el)) { dirty.add(id); return; }
    dirty.delete(id);
    if (id === "scouting") drawScouting();
    if (id === "captains") drawCaptains();
    if (id === "plan") el.innerHTML = planHtml(readRoom(currentRoom(), players));
    if (id === "room") el.innerHTML = roomHtml(readRoom(currentRoom(), players));
  };
  const drawAll = () => {
    if (!document.body.contains(page)) return off();
    document.getElementById("mr-strip").innerHTML = strip();
    for (const id of ["scouting", "captains", "plan", "room"]) dirty.add(id);
    for (const id of [...dirty]) draw(id);
    if (dialog.open) dialog.innerHTML = scoutCard(dialog.dataset.id);
  };
  const off = onChange(drawAll);
  wirePlan(panel("plan"), () => draw("plan"));
  wireRoom(panel("room"), () => draw("room"));
  if (panel("practice")) mountPractice(panel("practice"), { players, guessCaptains }, () => shown("practice"));
  for (const id of [...dirty]) draw(id);
  // A hidden panel draws when its tab opens; one being typed in, when the typing stops.
  page.querySelector(".pp-tabs").addEventListener("click", () => requestAnimationFrame(() => { for (const id of [...dirty]) draw(id); }));
  page.addEventListener("focusout", () => setTimeout(() => { for (const id of [...dirty]) draw(id); }, 0));
  // Keep the countdown and "updated 3s ago" moving.
  const tick = setInterval(() => { if (!document.body.contains(page)) { clearInterval(tick); off(); return; } document.getElementById("mr-strip").innerHTML = strip(); }, 5000);

  // Scouting filters.
  const sc = panel("scouting");
  // A new filter starts the list from its first page (the sort stays).
  const refilter = () => { const box = document.getElementById("mr-scout-table"); if (box?._tableView) box._tableView = { ...box._tableView, rowPage: 0 }; drawScouting(); };
  sc.addEventListener("click", (e) => { const b = e.target.closest("[data-role]"); if (!b) return; filt.role = +b.dataset.role; for (const x of sc.querySelectorAll("[data-role]")) x.classList.toggle("on", x === b); refilter(); });
  sc.addEventListener("input", (e) => { if (e.target.id === "mr-q") { filt.q = e.target.value; refilter(); } });

  // ---- a player's card ----
  function scoutCard(id) {
    const p = players.get(id);
    if (!p) return `<p>Not a sign-up.</p><button type="button" data-close>Close</button>`;
    const read = readRoom(currentRoom(), players), m = read.prices.get(id), sold = read.sold.get(id), plan = getPlan();
    const page = (key) => (SOURCES[key] ? `${SOURCES[key].root}/player/${encodeURIComponent(id)}` : null);
    const leagueRows = p.leagues.map((l) => `<tr><td class="l">${page(l.key) ? `<a href="${page(l.key)}">${esc(l.season)} ${esc(l.division)}</a>` : `${esc(l.season)} ${esc(l.division)}`}</td><td>${tierTag(l.tier) || "—"}</td><td>${l.rating ?? "—"}</td><td>${l.wins}–${l.games - l.wins}</td><td>${l.pos ? `Pos ${l.pos}` : "—"}</td><td class="l mr-muted">${l.heroes.map(([h, n]) => `${esc(h)} ${n}`).join(", ")}</td></tr>`).join("");
    const miniRows = p.hist.map((e) => { const mm = PAST.get(e.mini); return `<tr><td class="l">${page(e.mini) ? `<a href="${page(e.mini)}">${esc(mm ? miniShort(mm) : e.mini)}</a>` : esc(e.mini)}</td><td>${e.captain ? "Captain" : `${money(e.price)}${priceRank(e)}`}</td><td>${tierTag(e.tier) || "—"}</td><td>${e.games ? `${e.wins}–${e.games - e.wins}` : "—"}</td><td>${e.finish ? `${ordinal(e.finish)}` : "—"}</td></tr>`; }).join("");
    const tgt = plan.targets.includes(id), avd = plan.avoid.includes(id);
    return `<header class="mr-dlg-head"><div><small>${p.willing === 3 ? "Captain · " : p.willing === 2 ? "Wants to captain · " : p.willing === 1 ? "Might captain · " : ""}${p.leagues[0] ? `${esc(p.leagues[0].season)} ${esc(p.leagues[0].division)}` : "No league games"}</small><h3>${esc(p.name)}</h3></div><button type="button" class="mr-dlg-x" data-close aria-label="Close">✕</button></header>
      <div class="mr-dlg-stats">
        <div><small>MMR</small><b>${fmt(p.mmr)}</b></div>
        <div><small>Rank</small><b>${medal(p.rank_tier)}</b></div>
        <div><small>League form</small><b class="${edgeCls(p.bonus)}">${p.formWeight ? signed(p.bonus) : "—"}</b></div>
        <div><small>Effective</small><b>${fmt(p.eff)}</b></div>
        <div><small>${sold ? "Sold for" : "Should go for"}</small><b>${sold ? money(sold.price) : m ? `~${money(m.price)}` : "—"}</b></div>
        <div><small>Worth</small><b>${m ? money(m.worth) : "—"}</b></div>
      </div>
      <p>${posCells(p)} <span class="mr-muted">Plays ${p.plays.map((r) => `Pos ${r} ${ROLE_NAMES[r - 1]}`).join(", ") || "—"}${p.refuses.length ? ` · won't play ${p.refuses.map((r) => `Pos ${r}`).join(", ")}` : ""}</span></p>
      ${p.blurb ? `<blockquote class="mr-quote">“${esc(p.blurb)}”</blockquote>` : ""}
      <h4>League form</h4>${p.leagues.length ? `<table class="mr-mini-table"><thead><tr><th class="l">Season</th><th>Tier</th><th>Rating</th><th>W–L</th><th>Played</th><th class="l">Heroes</th></tr></thead><tbody>${leagueRows}</tbody></table>` : `<p class="mr-muted">No AD2L league games this season or last.</p>`}
      <h4>Past minis</h4>${p.hist.length ? `<table class="mr-mini-table"><thead><tr><th class="l">Mini</th><th>Price</th><th>Tier</th><th>W–L</th><th>Team</th></tr></thead><tbody>${miniRows}</tbody></table>` : `<p class="mr-muted">First mini.</p>`}
      ${p.captained.length ? `<h4>As captain</h4>${capHistory(p)}` : ""}
      <footer class="mr-dlg-foot"><button type="button" class="${tgt ? "primary" : ""}" data-list="targets">${tgt ? "★ Target" : "☆ Target"}</button><button type="button" class="${avd ? "danger" : ""}" data-list="avoid">${avd ? "✕ Avoiding" : "Avoid"}</button>
        <label class="mr-money"><span>My max $</span><input type="number" min="0" step="1" inputmode="numeric" id="mr-dlg-max" value="${plan.maxBid[id] ?? ""}" placeholder="—"></label></footer>`;
  }
  const openScout = (id) => { dialog.dataset.id = id; dialog.innerHTML = scoutCard(id); if (!dialog.open) dialog.showModal(); };
  page.addEventListener("click", (e) => { const b = e.target.closest("[data-scout]"); if (b) { e.preventDefault(); openScout(b.dataset.scout); } });
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog || e.target.closest("[data-close]")) { dialog.close(); return; }
    const b = e.target.closest("[data-list]");
    if (b) toggleList(b.dataset.list, dialog.dataset.id);
  });
  dialog.addEventListener("change", (e) => { if (e.target.id === "mr-dlg-max") setMaxBid(dialog.dataset.id, e.target.value); });
}

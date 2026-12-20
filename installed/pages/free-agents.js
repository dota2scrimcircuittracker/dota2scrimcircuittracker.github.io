// Free agents (#/<league>/free-agents): players looking for a team, open to offers or free to
// stand in, and stacks looking for players. Everyone sees every division's listings (filters
// narrow them); posting takes a Steam sign-in, one listing per account. Last season's numbers
// come from data/free-agent-season.json. Logic: lib/free-agents.js. Loaded on demand.
import { visitGuard } from "../lib/visit.js";
import { esc, app, pageHead, portrait, teamLink, playerHref, SOURCES, DIVISIONS, ALL_DIVS } from "../core.js";
import { loading, errorBox } from "../parts/lanes.js";
import { loadFreeAgentStyles } from "../parts/free-agent-status.js";
import { info } from "../lib/glossary.js";
import { rankLabel } from "../lib/tiers.js";
import { steamAccount, steamLoginUrl, listFreeAgents, saveFreeAgent, deleteFreeAgent } from "../lib/store.js";
import {
  STATUSES, statusOf, POSITIONS, SERVERS, STRENGTHS, MAX_STRENGTHS, NAME_MAX, TIMES_MAX, CONTACT_MAX, NOTE_MAX, STALE_DAYS,
  listingProblem, boardRows, statusCounts, isStale, ordinal,
} from "../lib/free-agents.js";

const FILTER_KEY = "fa-filters";
let seasonReady = null;
const loadSeason = () => (seasonReady ??= fetch("data/free-agent-season.json", { cache: "no-cache" })
  .then((r) => (r.ok ? r.json() : { players: {} })).catch(() => ({ players: {} })));

const divName = (k, sub = null) => `${DIVISIONS[k]?.short ?? k}${sub ? ` ${sub}` : ""}`;
const posLabel = (n) => POSITIONS.find((p) => p.n === n)?.label ?? `Pos ${n}`;
const strengthLabel = (id) => STRENGTHS.find((s) => s.id === id)?.label ?? id;
function ago(d, now = Date.now()) {
  if (!d) return "";
  const m = Math.max(0, Math.round((now - d) / 6e4));
  if (m < 60) return m <= 1 ? "just now" : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
function savedFilters() {
  try { return { status: "", pos: "", div: "", q: "", sort: "recent", ...JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? "{}") }; }
  catch { return { status: "", pos: "", div: "", q: "", sort: "recent" }; }
}
const keepFilters = (f) => { try { sessionStorage.setItem(FILTER_KEY, JSON.stringify(f)); } catch { /* not remembered */ } };

// Last season, as the card shows it. last: the season file's row, or null.
function lastSeasonHtml(last, season) {
  if (!last) return `<div class="fa-last fa-last-none">No AD2L games found for ${esc(season)}.</div>`;
  const team = last.t ? (SOURCES[last.d] && last.ti != null ? teamLink(SOURCES[last.d], last.t, last.ti) : esc(last.t)) : "";
  const place = last.pl ? `<div class="fa-place" title="Where ${esc(last.t ?? "the team")} finished the ${esc(season)} group stage"><b>${ordinal(last.pl)}</b><span>of ${last.of}</span></div>` : "";
  const tier = last.tr ? `<div class="fa-tier t-${esc(last.tr)}" title="Tier rating among ${esc(divName(last.d))} players"><b>${esc(last.tr)}</b><span>${last.r}</span></div>`
    : `<div class="fa-tier fa-tier-none" title="Needs 3+ games for a tier"><b>–</b><span>unrated</span></div>`;
  const rec = last.g ? `${last.w}–${last.g - last.w} in ${last.g} game${last.g === 1 ? "" : "s"}` : "no tracked games";
  return `<div class="fa-last">
    ${place}
    <div class="fa-last-text">
      <div class="fa-last-div"><span class="fa-divtag" data-div="${esc(last.d)}">${esc(season)} ${esc(divName(last.d, last.sub))}</span>${last.si ? ` <span class="fa-standin">stand-in</span>` : ""}</div>
      <div class="fa-last-team">${team}</div>
      <div class="fa-last-rec">${last.gw != null ? `Team ${last.gw}–${last.gl} · ` : ""}${rec}</div>
    </div>
    ${tier}
  </div>`;
}

function cardHtml(r, season, now, mine) {
  const st = statusOf(r.status);
  const last = r.last;
  const heroes = last?.h?.length ? `<div class="fa-heroes" aria-label="Most played heroes">${last.h.map((h) => portrait(h, "fa-hero")).join("")}</div>` : "";
  const statChips = (last?.s ?? []).map(([label, v]) => `<span class="fa-chip fa-chip-stat" title="${esc(label)}: ${v}/100 last season">${esc(label)} <b>${v}</b></span>`);
  const ownChips = (r.strengths ?? []).map((id) => `<span class="fa-chip">${esc(strengthLabel(id))}</span>`);
  const chips = statChips.length || ownChips.length ? `<div class="fa-chips">${[...statChips, ...ownChips].join("")}</div>` : "";
  const medal = rankLabel(last?.m);
  const profile = last && SOURCES[last.d] ? `<a class="fa-profile" href="${playerHref(SOURCES[last.d], String(r.account))}">Profile →</a>` : "";
  const facts = [
    ["Looking in", r.divs.map((k) => esc(divName(k))).join(", ")],
    r.server && ["Server", esc(r.server)],
    r.times && ["Plays", esc(r.times)],
  ].filter(Boolean);
  return `<article class="fa-card fa-s-${esc(r.status)}${mine ? " fa-mine" : ""}" data-account="${r.account}">
    <header class="fa-card-head">
      <span class="fa-status">${esc(st?.label ?? r.status)}</span>
      <span class="fa-when" title="${esc(r.updatedAt?.toLocaleString?.() ?? "")}">${esc(ago(r.updatedAt, now))}</span>
    </header>
    <div class="fa-who">
      <h3>${esc(r.name)}</h3>
      ${medal ? `<span class="fa-medal">${esc(medal)}</span>` : ""}
    </div>
    <div class="fa-pos">${r.status === "stack" ? `<span class="fa-need">Needs ${r.need}</span>` : ""}${[...r.positions].sort((a, b) => a - b).map((n) => `<span class="fa-pos-chip" title="${esc(POSITIONS[n - 1]?.long ?? "")}">${posLabel(n)}</span>`).join("")}</div>
    ${lastSeasonHtml(last, season)}
    ${heroes}
    ${chips}
    <dl class="fa-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    ${r.note ? `<p class="fa-note">${esc(r.note)}</p>` : ""}
    <footer class="fa-card-foot">
      <button type="button" class="fa-contact" data-copy="${esc(r.contact)}" title="Copy to clipboard"><span>Discord</span> ${esc(r.contact)}</button>
      ${profile}
    </footer>
  </article>`;
}

// The listing form, filled from the current listing or, for a new one, last season's file.
function formHtml(mine, last, divs) {
  const v = mine ?? { name: last?.n ?? "", status: "lft", positions: last?.ps?.length ? last.ps : last?.p ? [last.p] : [], divs: last?.d ? [last.d] : [], need: 0, server: "", times: "", strengths: [], contact: "", note: "" };
  const pressed = (on) => `aria-pressed="${on ? "true" : "false"}"`;
  return `<form id="fa-form" class="fa-form" novalidate>
    <fieldset class="fa-field"><legend>Status</legend>
      <div class="fa-status-pick">${STATUSES.map((s) => `<label class="fa-status-opt fa-s-${s.id}">
        <input type="radio" name="status" value="${s.id}" ${v.status === s.id ? "checked" : ""}>
        <span class="fa-status-name">${esc(s.label)}</span><span class="fa-status-sub">${esc(s.sub)}</span></label>`).join("")}</div>
    </fieldset>
    <div class="fa-row">
      <label class="fa-field">Name<input name="name" maxlength="${NAME_MAX}" required value="${esc(v.name)}" placeholder="What people call you"></label>
      <label class="fa-field">Discord<input name="contact" maxlength="${CONTACT_MAX}" required value="${esc(v.contact)}" placeholder="yourname"></label>
    </div>
    <fieldset class="fa-field"><legend id="fa-pos-legend">${v.status === "stack" ? "Positions you need" : "Positions you play"}</legend>
      <div class="fa-toggles" data-group="positions">${POSITIONS.map((p) => `<button type="button" class="fa-toggle" data-v="${p.n}" ${pressed(v.positions.includes(p.n))}>${p.label} <small>${p.long}</small></button>`).join("")}</div>
    </fieldset>
    <label class="fa-field fa-need-in" ${v.status === "stack" ? "" : "hidden"}>Players needed<select name="need">${[1, 2, 3, 4].map((n) => `<option ${v.need === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    <fieldset class="fa-field"><legend>Divisions you'd play in</legend>
      <div class="fa-toggles" data-group="divs">${divs.map((k) => `<button type="button" class="fa-toggle" data-v="${k}" ${pressed(v.divs.includes(k))}>${esc(divName(k))}</button>`).join("")}</div>
    </fieldset>
    <div class="fa-row">
      <label class="fa-field">Server<select name="server"><option value="">No preference</option>${SERVERS.map((s) => `<option ${v.server === s ? "selected" : ""}>${s}</option>`).join("")}</select></label>
      <label class="fa-field">When you play<input name="times" maxlength="${TIMES_MAX}" value="${esc(v.times)}" placeholder="Weeknights after 8pm ET"></label>
    </div>
    <fieldset class="fa-field"><legend>Strengths <small class="muted">up to ${MAX_STRENGTHS}</small></legend>
      <div class="fa-toggles" data-group="strengths" data-max="${MAX_STRENGTHS}">${STRENGTHS.map((s) => `<button type="button" class="fa-toggle" data-v="${s.id}" ${pressed(v.strengths.includes(s.id))}>${esc(s.label)}</button>`).join("")}</div>
    </fieldset>
    <label class="fa-field">Note<textarea name="note" maxlength="${NOTE_MAX}" rows="2" placeholder="Heroes you love, what you're after, anything else">${esc(v.note)}</textarea></label>
    <div class="fa-form-foot">
      <button type="submit" class="primary">${mine ? "Save changes" : "Post listing"}</button>
      <button type="button" data-act="cancel">Cancel</button>
      <span id="fa-form-msg" role="alert"></span>
    </div>
  </form>`;
}

// demo: { account, listings } in place of the sign-in and the database, for checking the page
// in a browser without either (call it from the console).
export async function renderFreeAgents(src, demo = null) {
  const current = visitGuard();
  loadFreeAgentStyles();
  app.innerHTML = loading(src.kicker, "Free agents");
  let account, listings, seasonFile, loadErr = null;
  try {
    [account, listings, seasonFile] = await Promise.all([
      demo ? demo.account ?? null : steamAccount(),
      demo ? demo.listings : listFreeAgents().catch((e) => { console.warn(e); loadErr = e; return []; }),
      loadSeason(),
    ]);
  } catch (e) { if (!current()) return; app.innerHTML = `${pageHead(src.kicker, "Free agents")}${errorBox(e)}`; return; }
  if (!current()) return;
  const now = Date.now();
  const season = seasonFile.season ?? "Last season";
  const players = seasonFile.players ?? {};
  const mine = account == null ? null : listings.find((l) => Number(l.account) === Number(account)) ?? null;
  const myLast = account == null ? null : players[String(account)] ?? null;
  const f = savedFilters();

  const youHtml = () => {
    if (account == null) return `<div class="fa-you"><div><b>Looking for a team, or a stack with spots to fill?</b> Post a listing so captains can find you.</div>
      <a class="fa-btn primary" href="${esc(steamLoginUrl())}">Sign in with Steam to post</a></div>`;
    if (!mine) return `<div class="fa-you"><div><b>You're not on the board.</b>${myLast ? ` Your ${esc(season)} numbers fill in on their own.` : ""}</div>
      <button type="button" class="primary" data-act="edit">Post a listing</button></div>`;
    const stale = isStale(mine, now);
    return `<div class="fa-you fa-you-listed"><div><b>Your listing</b> · ${esc(statusOf(mine.status)?.label ?? "")} · ${stale ? `<span class="fa-warn">hidden: not updated in ${STALE_DAYS} days</span>` : `updated ${esc(ago(mine.updatedAt, now))}`}</div>
      <div class="fa-you-acts"><button type="button" class="primary" data-act="bump">Still looking</button><button type="button" data-act="edit">Edit</button><button type="button" class="linkish" data-act="remove">Remove</button></div></div>`;
  };

  const counts = statusCounts(listings, now);
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  const chip = (group, value, label, n = null) => `<button type="button" class="fa-filter" data-f="${group}" data-v="${value}" aria-pressed="${String(f[group]) === String(value)}">${label}${n != null ? ` <span>${n}</span>` : ""}</button>`;
  const filtersHtml = `<div class="fa-filters" role="search">
    <div class="fa-filter-row" aria-label="Status">${chip("status", "", "Everyone", total)}${STATUSES.map((s) => chip("status", s.id, esc(s.short), counts[s.id])).join("")}</div>
    <div class="fa-filter-row">
      <span class="fa-filter-group" aria-label="Position">${chip("pos", "", "Any pos")}${POSITIONS.map((p) => chip("pos", p.n, p.label.replace("Pos ", ""))).join("")}</span>
      <label class="fa-select">Division<select id="fa-div"><option value="">Any</option>${ALL_DIVS.map((k) => `<option value="${k}" ${f.div === k ? "selected" : ""}>${esc(divName(k))}</option>`).join("")}</select></label>
      <label class="fa-select">Sort<select id="fa-sort">${[["recent", "Newest"], ["rating", "Tier rating"], ["place", "Team finish"]].map(([v, l]) => `<option value="${v}" ${f.sort === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <input id="fa-q" type="search" placeholder="Search names, teams, heroes" value="${esc(f.q)}" aria-label="Search listings">
    </div>
  </div>`;

  app.innerHTML = `${pageHead(src.kicker, `Free agents ${info("fa_board")}`)}
    <div id="fa-msg">${loadErr ? `<div class="notice err keep">Couldn't load the listings. Try again in a minute.</div>` : ""}</div>
    <section id="fa-you-wrap">${youHtml()}</section>
    <section id="fa-form-wrap" hidden></section>
    ${filtersHtml}
    <p class="fa-count keep" id="fa-count" aria-live="polite"></p>
    <div class="fa-grid" id="fa-grid"></div>`;

  const grid = app.querySelector("#fa-grid"), countEl = app.querySelector("#fa-count");
  const drawGrid = () => {
    const rows = boardRows(listings, players, f, now);
    countEl.innerHTML = `${rows.length} listing${rows.length === 1 ? "" : "s"}${rows.length ? ` ${info("fa_strengths")}` : ""}`;
    grid.innerHTML = rows.length ? rows.map((r) => cardHtml(r, season, now, Number(r.account) === Number(account))).join("")
      : `<div class="fa-empty">${total ? `Nobody matches those filters. <button type="button" class="linkish" data-act="clear">Clear filters</button>`
        : `The board is empty. ${account == null ? `<a href="${esc(steamLoginUrl())}">Sign in with Steam</a> and be the first to post.` : "Be the first to post."}`}</div>`;
  };
  drawGrid();

  const say = (cls, text) => { app.querySelector("#fa-msg").innerHTML = `<div class="notice ${cls}">${esc(text)}</div>`; };
  const run = async (fn, fail, done) => {
    try { await fn(); if (!current()) return; if (done) sessionStorage.setItem("fa-done", done); renderFreeAgents(src); }
    catch (e) { console.warn(e); if (current()) say("err", `${fail}: ${e.message}`); }
  };
  try { const d = sessionStorage.getItem("fa-done"); if (d) { say("ok", d); sessionStorage.removeItem("fa-done"); } } catch { /* nothing to show */ }

  // Filters: redraw the cards only.
  app.querySelector(".fa-filters").addEventListener("click", (e) => {
    const b = e.target.closest(".fa-filter");
    if (!b) return;
    f[b.dataset.f] = b.dataset.v;
    app.querySelectorAll(`.fa-filter[data-f="${b.dataset.f}"]`).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    keepFilters(f); drawGrid();
  });
  app.querySelector("#fa-div").addEventListener("change", (e) => { f.div = e.target.value; keepFilters(f); drawGrid(); });
  app.querySelector("#fa-sort").addEventListener("change", (e) => { f.sort = e.target.value; keepFilters(f); drawGrid(); });
  app.querySelector("#fa-q").addEventListener("input", (e) => { f.q = e.target.value; keepFilters(f); drawGrid(); });

  grid.addEventListener("click", async (e) => {
    if (e.target.closest("[data-act=clear]")) {
      Object.assign(f, { status: "", pos: "", div: "", q: "" });
      keepFilters(f); renderFreeAgents(src); return;
    }
    const c = e.target.closest(".fa-contact");
    if (!c) return;
    try { await navigator.clipboard.writeText(c.dataset.copy); c.classList.add("copied"); c.querySelector("span").textContent = "Copied"; }
    catch { c.querySelector("span").textContent = "Discord"; }
    setTimeout(() => { c.classList.remove("copied"); c.querySelector("span").textContent = "Discord"; }, 1500);
  });

  // Your listing: post, edit, bump, remove.
  const formWrap = app.querySelector("#fa-form-wrap");
  const openForm = () => {
    formWrap.innerHTML = formHtml(mine, myLast, ALL_DIVS);
    formWrap.hidden = false;
    wireForm();
    formWrap.querySelector("input[name=name]").focus();
    formWrap.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  // ?post=<status>: from a status picked on your profile. Opens the form on it, once.
  const want = new URLSearchParams(location.search).get("post");
  if (want) {
    const u = new URL(location.href);
    u.searchParams.delete("post");
    history.replaceState(history.state, "", u);
    if (account != null && !loadErr && statusOf(want)) { openForm(); formWrap.querySelector(`[name=status][value="${want}"]`).click(); }
  }
  app.querySelector("#fa-you-wrap").addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "edit") openForm();
    if (act === "bump") run(() => saveFreeAgent(mine), "Couldn't update it", "Your listing is back at the top.");
    if (act === "remove" && confirm("Take your listing off the board?")) run(() => deleteFreeAgent(), "Couldn't remove it", "Your listing is off the board.");
  });

  function wireForm() {
    const form = formWrap.querySelector("#fa-form"), msg = formWrap.querySelector("#fa-form-msg");
    const picked = (group) => [...form.querySelectorAll(`[data-group="${group}"] .fa-toggle[aria-pressed=true]`)].map((b) => b.dataset.v);
    form.addEventListener("click", (e) => {
      const t = e.target.closest(".fa-toggle");
      if (t) {
        const box = t.closest(".fa-toggles"), max = Number(box.dataset.max) || Infinity;
        const on = t.getAttribute("aria-pressed") !== "true";
        if (on && box.querySelectorAll("[aria-pressed=true]").length >= max) { msg.textContent = `Up to ${max}.`; return; }
        t.setAttribute("aria-pressed", String(on)); msg.textContent = "";
      }
      if (e.target.closest("[data-act=cancel]")) { formWrap.hidden = true; formWrap.innerHTML = ""; }
    });
    form.addEventListener("change", (e) => {
      if (e.target.name !== "status") return;
      const stack = e.target.value === "stack";
      form.querySelector(".fa-need-in").hidden = !stack;
      form.querySelector("#fa-pos-legend").textContent = stack ? "Positions you need" : "Positions you play";
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const status = form.status.value;
      const l = {
        name: form.name.value.trim(), status, positions: picked("positions").map(Number).sort(), divs: ALL_DIVS.filter((k) => picked("divs").includes(k)),
        need: status === "stack" ? Number(form.need.value) : 0, server: form.server.value, times: form.times.value.trim(),
        strengths: picked("strengths"), contact: form.contact.value.trim(), note: form.note.value.trim(),
      };
      const why = listingProblem(l, ALL_DIVS);
      if (why) { msg.textContent = why; return; }
      run(() => saveFreeAgent(l), "Couldn't save it", mine ? "Listing saved." : "You're on the board.");
    });
  }
}

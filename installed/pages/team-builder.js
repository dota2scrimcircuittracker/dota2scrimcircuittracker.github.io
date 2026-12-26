// Team builder (#/<league>/team-builder, under Tools): put players together and see the lowest league
// they qualify for (lib/ad2l-calculator.js), then save them as a private team (lib/private-teams.js) for
// the scrim scheduler. Working it out needs no sign-in; saving does. /team-builder/<id> edits a team you
// made. Ranks aren't saved with the team: they come from the rosters or Steam, and one typed here (a
// hidden medal, an Immortal's MMR) stays in this browser, like a new team until it's saved.
import { visitGuard } from "../lib/visit.js";
import { esc, app, pageHead, navigate, divLite, DIVISIONS, ALL_DIVS } from "../core.js";
import { loading, errorBox } from "../parts/lanes.js";
import { loadSearch } from "../parts/searchindex.js";
import { division } from "../lib/divisions.js";
import { mergePlayers, searchIndex } from "../lib/search.js";
import { typedAccount } from "../lib/steam-id.js";
import { teamProblem, MAX_PLAYERS, MAX_OWNED, TEAM_NAME_MAX } from "../lib/private-teams.js";
import { rankLabel } from "../lib/tiers.js";
import { steamRank } from "../lib/scout.js";
import { lowestLeague, overCap, LEAGUES, CALCULATOR_URL, LINEUP, IMMORTAL } from "../lib/ad2l-calculator.js";
import { rosterTeams, myRequests, myOffers, TEAM_KEY } from "../lib/scheduler.js";
import { steamAccount, steamLoginUrl, listPrivateTeams, createPrivateTeam, updatePrivateTeam, deletePrivateTeam, listScrimRequests, listScrimOffers, cancelScrimRequest, withdrawScrimOffer } from "../lib/store.js";

const RANKS = [1, 2, 3, 4, 5, 6, 7].flatMap((m) => [1, 2, 3, 4, 5].map((s) => m * 10 + s)).concat(IMMORTAL);
const TYPED_KEY = "team-ranks"; // account -> { rank?, mmr? }
const DRAFT_KEY = "team-draft"; // the new team so far: { name, div, players, subs }
const stored = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const store = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* not kept */ } };
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");
const names = (ps) => ps.map((p) => p.name).join(", ");

function loadStyles() {
  if (document.querySelector("link[data-tb-css]")) return;
  const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "team-builder.css" });
  link.dataset.tbCss = "";
  document.head.append(link);
}

// id: the team being edited, or "" for a new one.
export async function renderTeamBuilder(src, id = "") {
  const current = visitGuard();
  loadStyles();
  app.innerHTML = loading(src.kicker, "Team builder");
  const root = `${src.root}/team-builder`;
  let account, privates = [];
  try {
    account = await steamAccount();
    // Only editing needs these: a new team can still be worked out without them.
    if (account != null) privates = await listPrivateTeams().catch((e) => { if (id) throw e; console.warn(e); return []; });
  } catch (e) { if (!current()) return; app.innerHTML = `${pageHead(src.kicker, "Team builder")}${errorBox(e)}`; return; }
  if (!current()) return;
  const returnTab = new URLSearchParams(location.search).get("returnTab") === "players" ? "players" : "scrims";
  const me = account == null ? null : Number(account);
  const mine = privates.filter((t) => Number(t.owner) === me).sort((a, b) => a.name.localeCompare(b.name));
  const team = id ? mine.find((t) => String(t.id) === id) ?? null : null;
  if (id && !team) {
    app.innerHTML = `${pageHead(src.kicker, "Team builder")}<div class="notice">${me == null
      ? `<a href="${esc(steamLoginUrl())}">Sign in with Steam</a> to edit this team.` : "You can only edit a team you made. This one may have been deleted."} <a href="${root}">Make a new team</a></div>`;
    return;
  }

  const draft = team ? null : stored(DRAFT_KEY);
  let players = (team?.players ?? draft?.players ?? (me ? [{ account_id: me, name: `Player ${me}` }] : [])).map((p) => ({ ...p, account_id: Number(p.account_id) }));
  // Subs don't count for the league. A saved team doesn't say who starts: its first five do.
  let subs = new Set(draft?.subs ?? players.slice(LINEUP).map((p) => p.account_id));
  let div = team?.div ?? draft?.div ?? null; // null: follows the lowest league
  let index = null, myTeams = [];
  const typed = stored(TYPED_KEY) ?? {}, found = new Map(); // account -> medal the site or Steam knows
  const rankOf = (a) => Number(typed[a]?.rank ?? found.get(a) ?? 0);
  const mmrOf = (a) => Number(typed[a]?.mmr) || 0;
  const starters = () => players.filter((p) => !subs.has(p.account_id));
  const bench = () => players.filter((p) => subs.has(p.account_id));
  const known = (a) => mergePlayers((index ?? []).filter((e) => e.kind === "player" && e.account === String(a)))[0] ?? null;
  const onTeam = (a) => players.some((p) => p.account_id === Number(a));

  app.innerHTML = `${pageHead(src.kicker, "Team builder", "Add players to see the lowest AD2L league they qualify for, then save them as a team.")}
    ${mine.length ? `<nav class="tb-mine" aria-label="Your teams"><a href="${root}?returnTab=${returnTab}" ${team ? "" : `aria-current="page"`}>+ New team</a>${mine.map((t) => `<a href="${root}/${t.id}?returnTab=${returnTab}" ${t === team ? `aria-current="page"` : ""}>${esc(t.name)}</a>`).join("")}</nav>` : ""}
    <form class="tb" autocomplete="off">
      <section class="tb-verdict" aria-live="polite"></section>
      <section class="tb-main" aria-labelledby="tb-ph">
        <div class="tb-h"><h2 id="tb-ph">Players <small class="tb-count"></small></h2><button type="button" class="linkish" data-do="clear">${team ? "Undo changes" : "Start over"}</button></div>
        <div class="tb-find"><input name="find" type="search" aria-label="Add a player or a whole AD2L team" placeholder="${team ? "Add a player by name or Dotabuff link" : "Add a player, a whole team or a Dotabuff link"}" aria-controls="tb-results"><div id="tb-results" class="tb-results"></div></div>
        <div class="tb-quick"></div>
        <ol class="tb-five"></ol>
        <div class="tb-subs"></div>
      </section>
      <section class="tb-ladder" aria-labelledby="tb-lh"></section>
      <section class="tb-save"></section>
    </form>`;
  const form = app.querySelector(".tb"), $ = (s) => form.querySelector(s);
  const err = (t) => { $(".tb-err").textContent = t; };
  const keep = () => { if (!team) store(DRAFT_KEY, { name: form.elements.name.value, div, players, subs: [...subs] }); };

  // ---------- the players ----------
  const row = (p, sub) => {
    const a = p.account_id, rank = rankOf(a), full = starters().length >= LINEUP, locked = team && a === Number(team.owner);
    return `<li class="tb-p"><span class="tb-name">${esc(p.name)}${a === me ? ` <small>You</small>` : ""}</span>
      <span class="tb-rank"><select data-rank="${a}" class="${rank ? "" : "tb-blank"}" aria-label="${esc(p.name)}'s rank"><option value="0">Set rank</option>${RANKS.map((r) => `<option value="${r}" ${r === rank ? "selected" : ""}>${rankLabel(r)}</option>`).join("")}</select>
        ${rank === IMMORTAL ? `<input data-mmr="${a}" class="${mmrOf(a) ? "" : "tb-blank"}" type="number" inputmode="numeric" min="1" max="19999" placeholder="MMR" aria-label="${esc(p.name)}'s MMR" value="${mmrOf(a) || ""}">` : ""}</span>
      <span class="tb-acts">${sub ? `<button type="button" class="linkish" data-start="${a}" ${full ? "disabled" : ""} aria-label="Start ${esc(p.name)}">Start</button>`
        : subs.size ? `<button type="button" class="linkish" data-sub="${a}" aria-label="Make ${esc(p.name)} a sub">Sub</button>` : ""}
        ${locked ? "" : `<button type="button" class="tb-x" data-drop="${a}" aria-label="Remove ${esc(p.name)}" title="Remove">×</button>`}</span></li>`;
  };
  const drawPlayers = () => {
    const five = starters(), off = bench();
    $(".tb-count").textContent = `${players.length} of ${MAX_PLAYERS}`;
    $(".tb-five").innerHTML = five.map((p) => row(p)).join("") + Array.from({ length: LINEUP - five.length }, () => `<li class="tb-empty">Open spot</li>`).join("");
    $(".tb-subs").innerHTML = off.length ? `<h3>Subs <small>Don't count for the league.${five.length >= LINEUP ? " To start one, make a starter a sub first." : ""}</small></h3><ul>${off.map((p) => row(p, true)).join("")}</ul>` : "";
    // Your own AD2L roster in one click, while there's nobody else here.
    $(".tb-quick").innerHTML = !team && !players.some((p) => p.account_id !== me) ? myTeams.map((t) => `<button type="button" data-load="${t.div}:${t.id}">Load ${esc(t.name)}</button>`).join("") : "";
    drawLeague();
  };

  // ---------- the answer ----------
  const short = (k) => esc(DIVISIONS[k].short);
  const league = (k) => LEAGUES.find((l) => l.key === k);
  const leagueName = (k) => (league(k).name ? esc(league(k).name) : short(league(k).div));
  const drawLeague = () => {
    const ps = starters().map((p) => ({ ...p, rank: rankOf(p.account_id), mmr: mmrOf(p.account_id) }));
    const low = lowestLeague(ps, LEAGUES.map((l) => l.key)), blank = ps.filter((p) => !p.rank), noMmr = ps.filter((p) => p.rank === IMMORTAL && !p.mmr);
    const lowDiv = low.key && league(low.key).div, d = lowDiv && division(lowDiv), f = low.fits[low.key], left = LINEUP - low.counted;
    const score = f?.average != null ? `Average MMR ${f.average.toLocaleString("en-US")}.` : f?.total != null ? `Calculator total ${signed(f.total)}.` : "";
    const others = left === 1 ? "The last player" : `The other ${left}`;
    const room = f?.total != null ? `${others} can add up to ${signed(-f.total)} at most.` : "";
    const [big, say] = !low.counted ? ["—", ps.length ? "" : "Add players, or load a whole AD2L team."]
      : !low.key ? ["None", "These players are over every league's limit."]
      : low.needsMmr ? [`${leagueName(low.key)}?`, `Depends on MMR. Add it for ${esc(names(noMmr))}.`]
      : [leagueName(low.key), low.final ? score : `${score} ${room}`];
    const v = $(".tb-verdict");
    v.style.cssText = d ? `--vc: ${d.color}; --vl: ${d.light}` : "";
    v.innerHTML = `<h2>${low.counted && !low.final ? `Lowest league still open <span>${low.counted} of ${LINEUP} players</span>` : "Lowest league you qualify for"}</h2>
      <p class="tb-big">${big}</p>${say ? `<p>${say}</p>` : ""}
      ${blank.length ? `<p class="tb-warn">Not counted yet, no rank: ${esc(names(blank))}.</p>` : ""}`;

    const line = (k) => {
      const x = low.fits[k], over = x?.state === "cap" ? ps.filter((p) => overCap(k, p)) : [];
      const [cls, word, note] = !x ? ["", "", ""]
        : x.state === "cap" ? ["high", "Too high", `${over[0].name}${over.length > 1 ? ` +${over.length - 1}` : ""} over cap`]
        : x.state === "mmr" ? ["", "Needs MMR", ""]
        : [x.state, x.state !== "fits" ? "Too high" : low.final ? "Fits" : "Open", x.average != null ? `${x.average.toLocaleString("en-US")} average` : signed(x.total)];
      return `<li class="${cls}${k === low.key ? " on" : ""}"><b>${leagueName(k)}</b><small>${esc(note)}</small><span>${word}</span></li>`;
    };
    $(".tb-ladder").innerHTML = `<h2 id="tb-lh">Every league</h2>${low.counted ? `<ul>${LEAGUES.map((l) => line(l.key)).join("")}</ul>` : ""}
      <p>Same math as <a href="${CALCULATOR_URL}" target="_blank" rel="noopener">AD2L's calculator</a>: 0 or lower fits. It uses today's ranks, so a team that has climbed since sign-ups can read above its league. Admins also count alt accounts and have the final say.</p>`;

    // The team's division follows the answer until its maker picks one.
    const sel = form.elements.div;
    if (sel) {
      if (!div) sel.value = lowDiv ?? (ALL_DIVS.includes(src.key) ? src.key : ALL_DIVS[0]);
      $(".tb-divnote").textContent = low.counted && LEAGUES.filter((l) => l.div === sel.value).every((l) => ["high", "cap"].includes(low.fits[l.key]?.state)) ? `These players are too high for ${DIVISIONS[sel.value].short}. You can still save the team for scrims.`
        : "Sets which scrims you can answer. Can't be changed later.";
    }
    $(".tb-join").hidden = me == null || onTeam(me);
  };

  // ---------- saving ----------
  $(".tb-save").innerHTML = `<h2>${team ? "Team details" : "Save as a team"}</h2>
    <p>${team ? "Only its players can see this team." : "For the scrim scheduler and player schedule. Only its players can see it."}</p>
    <label>Team name<input name="name" maxlength="${TEAM_NAME_MAX}" value="${esc(team?.name ?? draft?.name ?? "")}"></label>
    ${team ? `<p>Division: <b>${short(team.div)}</b>. It can't be changed once a team is made.</p>`
      : `<label>Division<select name="div">${ALL_DIVS.map((k) => `<option value="${k}" ${k === div ? "selected" : ""}>${short(k)}</option>`).join("")}</select><small class="tb-divnote"></small></label>`}
    <p class="tb-join" hidden>You have to be on a team to save it. <button type="button" class="linkish" data-do="join">Add me</button></p>
    <p class="tb-err" role="alert"></p>
    <div class="tb-go">${me == null ? `<a class="tb-signin" href="${esc(steamLoginUrl())}">Sign in with Steam to save</a>` : `<button type="submit" class="primary">${team ? "Save changes" : "Make team"}</button>`}
      ${team ? `<button type="button" class="linkish tb-del" data-do="delete">Delete team</button>` : ""}</div>`;

  // ---------- finding players ----------
  const asked = new Set();
  const findRanks = () => players.forEach(({ account_id: a }) => {
    if (found.has(a)) return;
    const r = known(a)?.rank;
    if (r) { found.set(a, r); return; }
    if (!index || asked.has(a)) return;
    asked.add(a);
    steamRank(a).then((v) => { if (v && form.isConnected) { found.set(a, v); if (!typed[a]?.rank) drawPlayers(); } }).catch((e) => console.warn(e));
  });
  const hit = (e) => `<li><span><b>${esc(e.name)}</b>${e.alias ? ` <small>(${esc(e.alias)})</small>` : ""} <small>${esc([rankLabel(e.rank), e.team, e.leagueLabel].filter(Boolean).join(" · "))}</small></span>
    ${onTeam(e.account) ? `<small>Added</small>` : `<button type="button" data-add="${e.account}" data-name="${esc(e.name)}" aria-label="Add ${esc(e.name)}">Add</button>`}</li>`;
  const teamId = (e) => /\/teams\/(\d+)$/.exec(e.href)?.[1];
  const teamHit = (e) => `<li><span><b>${esc(e.name)}</b> <small>Team · ${esc(e.leagueLabel)}</small></span><button type="button" data-load="${e.league}:${teamId(e)}" aria-label="Load ${esc(e.name)}">Load team</button></li>`;
  const resultsHtml = (q) => {
    if (!q) return "";
    if (!index) return `<p>Loading players…</p>`;
    const a = typedAccount(q);
    if (a) {
      const e = known(a);
      // Someone the site has never seen: they get a typed name.
      return e ? `<ul>${hit(e)}</ul>` : onTeam(a) ? `<p>Already added.</p>`
        : `<div class="tb-unknown"><label>New to the site. What's their name?<input name="newname" maxlength="40"></label><button type="button" data-add-new="${a}">Add</button></div>`;
    }
    if (/steamcommunity\.com\/id\//i.test(q)) return `<p>That Steam link hides the account number. Use their Dotabuff link or friend ID.</p>`;
    const ps = mergePlayers(searchIndex(index.filter((e) => e.kind === "player" && /^\d+$/.test(e.account ?? "")), q, 24)).slice(0, 7);
    const ts = team ? [] : searchIndex(index.filter((e) => e.kind === "team" && ALL_DIVS.includes(e.league) && teamId(e)), q, 3);
    return ps.length || ts.length ? `<ul>${ts.map(teamHit).join("")}${ps.map(hit).join("")}</ul>` : `<p>Nobody by that name. Paste their Dotabuff link to add them.</p>`;
  };
  const drawResults = () => { $("#tb-results").innerHTML = resultsHtml(form.find.value.trim()); };
  const changed = () => { findRanks(); drawPlayers(); drawResults(); keep(); };
  const add = (a, name) => {
    if (players.length >= MAX_PLAYERS) { err(`A team can have ${MAX_PLAYERS} players.`); return; }
    if (!name) { form.newname?.focus(); return; }
    err("");
    if (starters().length >= LINEUP) subs.add(Number(a));
    players.push({ account_id: Number(a), name });
    form.find.value = "";
    changed();
    form.find.focus();
  };
  const loadTeam = async (k) => {
    const [key, tid] = k.split(":");
    const t = (await divLite(key)).teams.find((x) => String(x.id) === tid);
    if (!t || !form.isConnected) return;
    if (players.some((p) => p.account_id !== me) && !confirm(`Replace the players here with ${t.name}?`)) return;
    err("");
    const roster = new Map(t.players.filter((p) => p.account_id != null).map((p) => [Number(p.account_id), p]));
    players = [...roster].slice(0, MAX_PLAYERS).map(([a, p]) => ({ account_id: a, name: known(a)?.name ?? p.name }));
    for (const [a, p] of roster) if (p.rank_tier && !found.has(a)) found.set(a, p.rank_tier);
    subs = new Set(players.slice(LINEUP).map((p) => p.account_id));
    form.find.value = "";
    changed();
  };

  // ---------- events ----------
  form.addEventListener("input", (e) => {
    const { mmr } = e.target.dataset;
    if (mmr) { typed[mmr] = { ...typed[mmr], mmr: Number(e.target.value) || 0 }; store(TYPED_KEY, typed); e.target.classList.toggle("tb-blank", !mmrOf(mmr)); drawLeague(); }
    if (e.target.name === "find") drawResults();
    if (e.target.name === "name") keep();
  });
  form.addEventListener("change", (e) => {
    const { rank } = e.target.dataset;
    if (rank) { typed[rank] = { ...typed[rank], rank: Number(e.target.value) || undefined }; store(TYPED_KEY, typed); drawPlayers(); $(`[data-rank="${rank}"]`)?.focus(); }
    if (e.target.name === "div") { div = e.target.value; drawLeague(); keep(); }
  });
  form.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && e.target.name === "find") { form.find.value = ""; drawResults(); }
    if (e.key !== "Enter" || !(["find", "newname"].includes(e.target.name) || e.target.dataset.mmr)) return;
    e.preventDefault();
    if (!e.target.dataset.mmr) $("#tb-results button")?.click(); // takes the first result instead of saving the team
  });
  const write = async (fn, fail) => {
    const buttons = form.querySelectorAll("button:not(:disabled)");
    buttons.forEach((b) => { b.disabled = true; });
    try { await fn(); } catch (e) { console.warn(e); err(`${fail}: ${e.message}`); buttons.forEach((b) => { b.disabled = false; }); }
  };
  const done = () => { if (current()) navigate(`${src.root}/schedule?tab=${returnTab}`); };
  const remove = async () => {
    // Nobody could confirm or cancel these once the team is gone.
    const [requests, offers] = await Promise.all([listScrimRequests(), listScrimOffers()]);
    for (const r of myRequests(requests, offers, [team])) await cancelScrimRequest(r.id);
    for (const o of myOffers(requests, offers, [team])) if (o.state === "waiting") await withdrawScrimOffer(o.id);
    await deletePrivateTeam(team);
    done();
  };
  form.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const x = b.dataset;
    if (x.add) add(x.add, x.name);
    if (x.addNew) add(x.addNew, form.newname.value.trim());
    if (x.load) loadTeam(x.load).catch((er) => { console.warn(er); err("Couldn't load that team."); });
    if (x.sub) { subs.add(Number(x.sub)); changed(); }
    if (x.start) { subs.delete(Number(x.start)); changed(); }
    if (x.drop) { players = players.filter((p) => p.account_id !== Number(x.drop)); subs.delete(Number(x.drop)); changed(); }
    if (x.do === "join") add(me, known(me)?.name ?? `Player ${me}`);
    if (x.do === "clear") { if (!team) store(DRAFT_KEY, null); renderTeamBuilder(src, id); }
    if (x.do === "delete" && confirm(`Delete ${team.name} for everyone on it? Its saved hours, events and open scrim requests go too. This can't be undone.`)) write(remove, "Couldn't delete it");
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (me == null) return;
    const d = { name: form.elements.name.value.trim(), div: team?.div ?? form.elements.div.value, players: [...starters(), ...bench()] };
    const why = !team && mine.length >= MAX_OWNED ? `You can make ${MAX_OWNED} teams. Delete one first.` : teamProblem({ ...d, owner: me }, ALL_DIVS);
    if (why) { err(why); return; }
    err("");
    write(async () => {
      const tid = team ? team.id : await createPrivateTeam(d);
      if (team) await updatePrivateTeam(team, d);
      else store(DRAFT_KEY, null);
      try { localStorage.setItem(TEAM_KEY, `${d.div}:${tid}`); } catch { /* not remembered */ }
      done();
    }, "Couldn't save it");
  });

  drawPlayers();
  try {
    const [i, leagues] = await Promise.all([loadSearch(), Promise.all(ALL_DIVS.map(async (key) => ({ key, data: await divLite(key).catch(() => null) })))]);
    index = i;
    myTeams = rosterTeams(account, leagues);
  } catch (e) {
    console.warn(e);
    index = [];
    if (form.isConnected) err("Couldn't load the player list. You can still add players by Dotabuff link.");
  }
  if (!current() || !form.isConnected) return;
  // A new team starts with its maker, by the name the site knows them by.
  const row0 = players.find((p) => p.account_id === me && p.name === `Player ${me}`);
  if (row0) row0.name = known(me)?.name ?? row0.name;
  findRanks(); drawPlayers(); drawResults();
}

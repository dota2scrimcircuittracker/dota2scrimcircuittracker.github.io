// The form that makes or edits a private team (lib/private-teams.js) on the Schedule page: a name,
// a division and its players, picked from everyone the site knows or added by profile link.
import { esc, ALL_DIVS, DIVISIONS } from "../core.js";
import { loadSearch } from "./searchindex.js";
import { mergePlayers, searchIndex } from "../lib/search.js";
import { typedAccount } from "../lib/steam-id.js";
import { teamProblem, MAX_PLAYERS, TEAM_NAME_MAX } from "../lib/private-teams.js";

// team: the one being edited, or null for a new one in `div`. save({ name, div, players }) and
// remove() do the writing and redraw the page; a failure is shown here.
export function openTeamEditor(host, { account, team, div, save, remove }) {
  const me = Number(account);
  let players = team ? team.players.map((p) => ({ ...p })) : [{ account_id: me, name: `Player ${me}` }];
  let index = null;
  const known = (a) => mergePlayers((index ?? []).filter((e) => e.account === String(a)))[0] ?? null;

  host.innerHTML = `<form class="pred-card tm-editor" autocomplete="off">
    <h2>${team ? `Edit ${esc(team.name)}` : "New team"}</h2>
    <p class="muted">Only the players you add can see this team.</p>
    <div class="tm-top">
      <label>Team name<input name="name" maxlength="${TEAM_NAME_MAX}" required value="${esc(team?.name ?? "")}"></label>
      <label>Division<select name="div" ${team ? "disabled" : ""}>${ALL_DIVS.map((k) => `<option value="${k}" ${k === (team?.div ?? div) ? "selected" : ""}>${esc(DIVISIONS[k].short)}</option>`).join("")}</select>
        <small>${team ? "Can't be changed after you make the team." : "Closest to your level. Sets which scrims you can answer."}</small></label>
    </div>
    <h3>Players <span class="tm-count"></span></h3>
    <ul class="tm-players"></ul>
    <label>Add a player<input name="find" type="search" placeholder="Name, or a Dotabuff or Steam profile link" aria-controls="tm-results"></label>
    <div id="tm-results" class="tm-results" aria-live="polite"></div>
    <p class="tm-err" role="alert"></p>
    <div class="fx-actions"><button type="submit" class="primary">${team ? "Save team" : "Make team"}</button>
      <button type="button" data-do="close">Cancel</button>
      ${team ? `<button type="button" class="linkish tm-del" data-do="delete">Delete team</button>` : ""}</div>
  </form>`;
  const form = host.firstElementChild, $ = (s) => form.querySelector(s);
  const err = (t) => { $(".tm-err").textContent = t; };

  const drawPlayers = () => {
    $(".tm-count").textContent = `${players.length} of ${MAX_PLAYERS}`;
    $(".tm-players").innerHTML = players.map((p) => `<li><span>${esc(p.name)}</span>${Number(p.account_id) === Number(team?.owner ?? me) ? `<small>${Number(p.account_id) === me ? "You" : "Maker"}</small>`
      : `<button type="button" class="linkish" data-drop="${p.account_id}" aria-label="Remove ${esc(p.name)}">Remove</button>`}</li>`).join("");
  };
  const onTeam = (a) => players.some((p) => Number(p.account_id) === Number(a));
  const row = (e) => `<li><span><b>${esc(e.name)}</b>${e.alias ? ` <small>(${esc(e.alias)})</small>` : ""} <small>${esc([e.team, e.leagueLabel].filter(Boolean).join(" · "))}</small></span>
    ${onTeam(e.account) ? `<small>On the team</small>` : `<button type="button" data-add="${e.account}" data-name="${esc(e.name)}" aria-label="Add ${esc(e.name)}">Add</button>`}</li>`;
  const drawResults = () => {
    const q = form.find.value.trim(), out = $("#tm-results");
    if (!q) { out.innerHTML = ""; return; }
    if (!index) { out.innerHTML = `<p class="muted">Loading players…</p>`; return; }
    const id = typedAccount(q);
    if (id) {
      const e = known(id);
      // Someone the site has never seen: the maker names them.
      out.innerHTML = e ? `<ul>${row(e)}</ul>` : onTeam(id) ? `<p class="muted">Already on the team.</p>`
        : `<div class="tm-unknown"><label>New to the site. What's their name?<input name="newname" maxlength="40"></label><button type="button" data-add-new="${id}">Add</button></div>`;
      return;
    }
    if (/steamcommunity\.com\/id\//i.test(q)) { out.innerHTML = `<p class="muted">That Steam link hides the account number. Use their Dotabuff link or friend ID.</p>`; return; }
    const hits = mergePlayers(searchIndex(index.filter((e) => e.kind === "player" && /^\d+$/.test(e.account ?? "")), q, 24)).slice(0, 8);
    out.innerHTML = hits.length ? `<ul>${hits.map(row).join("")}</ul>` : `<p class="muted">No player by that name. Paste their Dotabuff link to add them.</p>`;
  };
  const add = (a, name) => {
    if (players.length >= MAX_PLAYERS) { err(`A team can have ${MAX_PLAYERS} players.`); return; }
    if (!name) { err("Give them a name."); return; }
    err("");
    players.push({ account_id: Number(a), name });
    form.find.value = "";
    drawPlayers(); drawResults();
    form.find.focus();
  };

  form.find.addEventListener("input", drawResults);
  form.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !["find", "newname"].includes(e.target.name)) return;
    e.preventDefault(); // adds the first result instead of saving the team
    $("#tm-results [data-add], #tm-results [data-add-new]")?.click();
  });
  form.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.add) add(b.dataset.add, b.dataset.name);
    if (b.dataset.addNew) add(b.dataset.addNew, form.newname.value.trim());
    if (b.dataset.drop) { players = players.filter((p) => String(p.account_id) !== b.dataset.drop); drawPlayers(); drawResults(); }
    if (b.dataset.do === "close") host.innerHTML = "";
    if (b.dataset.do === "delete" && confirm(`Delete ${team.name} for everyone on it? Its saved hours, events and open scrim requests go too. This can't be undone.`)) write(remove, "Couldn't delete it");
  });
  const write = async (fn, fail) => {
    const buttons = form.querySelectorAll("button");
    buttons.forEach((b) => { b.disabled = true; });
    try { await fn(); } catch (e) { console.warn(e); err(`${fail}: ${e.message}`); buttons.forEach((b) => { b.disabled = false; }); }
  };
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const d = { name: form.elements.name.value.trim(), div: team?.div ?? form.elements.div.value, players };
    const why = teamProblem({ ...d, owner: team?.owner ?? me }, ALL_DIVS);
    if (why) { err(why); return; }
    err("");
    write(() => save(d), "Couldn't save it");
  });

  drawPlayers();
  form.elements.name.focus();
  loadSearch().then((i) => {
    index = i;
    // A new team starts with its maker, by the name the site knows them by.
    const mine = known(me), row0 = players.find((p) => Number(p.account_id) === me);
    if (!team && mine && row0) { row0.name = mine.name; drawPlayers(); }
    drawResults();
  }).catch((e) => { console.warn(e); index = []; drawResults(); err("Couldn't load the player list. You can still add players by Dotabuff link."); });
}

import { app, esc, SOURCES, navigate } from "../core.js";
import { visitGuard } from "../lib/visit.js";
import { GALLERY_TABS } from "../lib/pagetabs.js";
import { myProfileHref, myName, startSteamSignIn } from "./me.js";
import { NEXT_MINI } from "../lib/minis.js";
import { SEASON } from "../lib/divisions.js";

const chevron = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 5 7 7-7 7"/></svg>';
function row(title, detail, href, action = "") {
  const tag = href ? "a" : "button";
  return `<${tag} class="hub-row" ${href ? `href="${esc(href)}"` : `type="button" data-hub="${action}"`}>
    <span>${esc(title)}${detail ? `<small>${esc(detail)}</small>` : ""}</span>${chevron}</${tag}>`;
}
const group = (title, rows) => `<section><h2>${title}</h2><div class="hub-rows">${rows.join("")}</div></section>`;
const label = (src) => src.all ? "All divisions" : src.division + (src.view ? " · " + src.view.toUpperCase() : "");

function leagues(src) {
  const root = src.root;
  const options = Object.values(SOURCES).filter((s) => s.ad2l).sort((a,b) => {
    const rank = (s) => s.key === NEXT_MINI.key ? 0 : !s.past ? 1 : s.mini ? 2 : 3;
    return rank(a) - rank(b) || (rank(a) === 3 ? label(b).localeCompare(label(a)) : 0);
  });
  const season = src.mini ? "Mini" : src.past ? "Past season" : SEASON.name;
  const play = [row("Standings", "Table, results and bracket", root + "/"), row("Matches", "Series, highlights and scoreboards", root + "/content")];
  if (!src.past && !src.all) play.push(row("Fantasy & picks", "Lineup and predictions", root + "/predict"));
  if (src.key === NEXT_MINI.key) play.push(row("Fantasy", "Your lineup and player cards", root + "/fantasy"));
  if (src.mini) play.push(row("Draft", "Auction and team values", root + "/draft"));
  play.push(row("League tools", "Schedule, teams and uploads", root + "/tools"));
  app.innerHTML = `<div class="app-hub">
    <div class="hub-lead"><span>${esc(season)}</span><h1>${esc(label(src))}</h1>
    <label>Switch league<select data-league-select>${options.map((s) =>
      `<option value="${esc(s.root)}"${s.root === src.root ? " selected" : ""}>${esc((s.past ? "" : SEASON.name + " · ") + label(s))}</option>`).join("")}</select></label></div>
    ${group("Competition", play)}
    ${group("Explore", [row("Players", "Rankings and profiles", root + "/players"), row("Heroes", "Tiers and matchups", root + "/heroes"),
      row("All leagues and seasons", "Browse the archive", "#/leagues/all")])}
    </div>`;
  app.querySelector("[data-league-select]").onchange = (e) => {
    const selected = options.find((s) => s.root === e.target.value);
    if (selected) navigate("#/leagues?league=" + encodeURIComponent(selected.root.slice(2)));
  };
}

export async function renderHubPage(h, last) {
  const current = visitGuard();
  if (h === "#/leagues") {
    const want = new URLSearchParams(location.search).get("league");
    const src = Object.values(SOURCES).find((s) => s.ad2l && s.root === "#/" + want) ?? last;
    if (want) try { localStorage.setItem("lastLeague", src.view ? src.key + "_" + src.view : src.key); } catch {}
    return leagues(src);
  }
  const card = (id) => GALLERY_TABS.find(([key]) => id === key);
  const cards = ["gallery", "collection", "packs", "recycle", "shop", "cup"].filter(card).map((id) => {
    const [, title, path] = card(id);
    return row(title, "", "#/gallery" + (path ? "/" + path : ""));
  });
  app.innerHTML = `<div class="app-hub">
    <div class="hub-lead" data-identity><span>AD2L</span><h1>Me</h1><p role="status">Loading profile…</p></div>
    <div data-account-tools></div>
    ${group("Cards", cards)}
    ${group("Preferences", [row("App settings", "Theme, team and display options", null, "device"),
      row("Privacy", "What the app stores and shares", "#/privacy")])}
    </div>`;
  app.querySelector(".app-hub").onclick = async (e) => {
    const key = e.target.closest("[data-hub]")?.dataset.hub;
    if (key === "signin") startSteamSignIn();
    if (key === "device") {
      e.stopPropagation();
      document.querySelector("#settings-btn")?.click();
      document.querySelector("#settings-pop button, #settings-pop input")?.focus();
    }
    if (key === "social") (await import("./me.js")).openSocialSettings();
  };
  const mine = await myProfileHref().catch(() => null);
  if (!current()) return;
  const photo = document.querySelector("#me .me-av img")?.getAttribute("src");
  app.querySelector("[data-identity]").innerHTML = mine
    ? `${photo ? `<img alt="" width="56" height="56" referrerpolicy="no-referrer" src="${esc(photo)}">` : ""}<span>My profile</span><h1>${esc(myName() || "Player")}</h1><a href="${esc(mine)}?tab=feed">View profile ${chevron}</a>`
    : `<span>My profile</span><h1>Join the league</h1><p>Follow players, share highlights and get replies. You can explore matches and stats as a guest.</p><button type="button" data-hub="signin">Sign in with Steam</button>`;
  if (mine) app.querySelector("[data-account-tools]").innerHTML = group("Account", [
    row("My posts", "", mine + "?tab=feed"), row("Looking for a team?", "Set your free agent status", mine + "?tab=stats"), row("Achievements", "", mine + "?tab=achievements"),
    row("Social settings", "Sharing, notifications, blocked players and sign out", null, "social")]);
}

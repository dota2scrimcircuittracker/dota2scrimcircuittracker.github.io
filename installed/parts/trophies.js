// The trophy case in a player profile's header: how every team they played for finished, newest first.
// Cups for top-three finishes in AD2L divisions, ribbons for minis, a numbered medal for any other playoff place, and a star
// medal for a season without playoffs, with its group-stage place beside it (lib/trophies.js; data/trophies.json, written by scripts/gen/gen-trophies.js).
// Nothing shows for a player with no finished season. Each opens that league's bracket or standings.
import { esc, DIVISIONS, PAST } from "../core.js";
import { SEASON } from "../lib/divisions.js";
import { trophiesOf } from "../lib/trophies-of.js";

let file = null;
const trophyFile = () => (file ??= fetch("data/trophies.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error("Trophies unavailable."); return r.json(); })
  .catch((e) => { file = null; throw e; }));

// Drawn in the place's three metal tones (style.css .tc-1 .tc-2 .tc-3): --m1 light, --m2, --m3 dark.
const cup = (place) => `<svg class="tc-art" viewBox="0 0 64 72" aria-hidden="true">
  <path class="m3l" d="M15 13H5c0 13 5 21 15 23M49 13h10c0 13-5 21-15 23"/>
  <path class="m2" d="M13 6h38c0 22-5 36-19 38C18 42 13 28 13 6z"/>
  <path class="m1" d="M18 9h7c0 14 1 24 5 31-8-4-12-14-12-31z"/>
  <path class="m3" d="M44 9h7c0 18-5 31-16 35 6-8 9-19 9-35z"/>
  <path class="m1" d="M11 4h42v5H11z"/>
  <path class="m2" d="M29 43h6v10h-6z"/><path class="m3" d="M32 43h3v10h-3zM22 53h20v5H22z"/>
  <path class="m2" d="M17 58h30v10H17z"/><path class="m1" d="M17 58h30v2H17z"/>
  <text x="32" y="30">${place}</text></svg>`;
const ribbon = (place) => `<svg class="tc-art" viewBox="0 0 44 56" aria-hidden="true">
  <path class="m3" d="M12 28 6 53l9-4 5 6 4-24z"/><path class="m2" d="M32 28l6 25-9-4-5 6-4-24z"/>
  <path class="m2" d="${Array.from({ length: 24 }, (_, i) => { const a = (i * Math.PI) / 12, r = i % 2 ? 16 : 19; return `${i ? "L" : "M"}${(22 + r * Math.sin(a)).toFixed(1)} ${(20 - r * Math.cos(a)).toFixed(1)}`; }).join("")}z"/>
  <circle class="m3" cx="22" cy="20" r="12.5"/><circle class="m1" cx="22" cy="20" r="11"/>
  <text x="22" y="25">${place}</text></svg>`;

// Outside the top three: a medal on a neck ribbon. Its face is the playoff place, or a star for a season
// that ended in the group stage (or a playoff place nobody knows).
const STAR = Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5, r = i % 2 ? 4 : 9.5; return `${i ? "L" : "M"}${(22 + r * Math.sin(a)).toFixed(1)} ${(37 - r * Math.cos(a)).toFixed(1)}`; }).join("");
const medal = (place) => `<svg class="tc-art" viewBox="0 0 44 56" aria-hidden="true">
  <path class="m3" d="M8 2h10l8 18h-9z"/><path class="m2" d="M36 2H26l-8 18h9z"/>
  <circle class="m2" cx="22" cy="37" r="17"/><circle class="m3" cx="22" cy="37" r="14"/><circle class="m1" cx="22" cy="37" r="12.5"/>
  ${place ? `<text x="22" y="42">${place}</text>` : `<path class="m3" d="${STAR}z"/>`}</svg>`;

// Where it was won: a past season's or this season's bracket, a mini's final standings. Null for a
// season with no page any more.
function leagueHref(t) {
  if (PAST[t.id]) return t.mini ? `#/${t.id}/` : `#/${t.id}?tab=bracket`;
  if (t.season !== SEASON.name) return null;
  const dv = Object.entries(DIVISIONS).find(([, d]) => d.short.split("/").some((n) => t.name.split("/").includes(n)));
  return dv ? `#/${dv[1].slug ?? dv[0]}?tab=bracket` : null;
}

export function trophyCaseHtml(list) {
  if (!list.length) return "";
  const item = (t) => {
    const name = t.mini ? t.name : `${t.season} ${t.name}`, href = leagueHref(t);
    const inner = `${!t.place ? medal(t.group ? null : parseInt(t.label, 10) || null) : t.mini ? ribbon(t.place) : cup(t.place)}<span class="tc-text"><b>${esc(t.label === "Champions" ? "1st" : t.label === "Runners-up" ? "2nd" : t.label)}</b>
      <span>${esc(name)}</span><small title="${esc(t.team)}">${esc(t.team)}</small></span>`;
    return `<li class="tc-${t.place ?? (t.group ? "played" : "po")}${t.mini ? " tc-mini" : ""}">${href ? `<a href="${href}">${inner}</a>` : `<div>${inner}</div>`}</li>`;
  };
  return `<section class="trophy-case" aria-label="Trophy case"><h2>Trophy case <small>${list.length} finish${list.length === 1 ? "" : "es"} · AD2L since Season 40, minis since 2024</small></h2><ul>${list.map(item).join("")}</ul></section>`;
}

export async function mountTrophyCase(host, account) {
  const head = host.querySelector(".page-head .pp-row");
  if (!head) return;
  const html = trophyCaseHtml(trophiesOf((await trophyFile()).leagues, account));
  if (!html || !head.isConnected) return;
  head.querySelector(".trophy-case")?.remove();
  // In the installed app the header has the player's primary shortcuts. Keep
  // finishes next to rewards so async trophy loading doesn't move the tabs.
  const achievements = host.querySelector("#pp-panel-achievements");
  if (achievements && document.documentElement.classList.contains("app-mode")) {
    achievements.querySelector(".trophy-case")?.remove();
    achievements.insertAdjacentHTML("afterbegin", html);
    return;
  }
  const tabs = head.querySelector(".pp-tabs");
  if (tabs) tabs.insertAdjacentHTML("beforebegin", html); else head.insertAdjacentHTML("beforeend", html);
}

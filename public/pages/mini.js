// The next mini's page (#/winter26/, lib/minis.js NEXT_MINI) before its draft: what it is, when,
// the format, who has signed up and what their past minis say about them, and the minis before it.
// Sign-ups: data/winter-mini-signups.json (the sync reads the admins' sheet). Past minis per
// player: data/mini-history.json (scripts/minis/mini-history.js). After the draft the mini joins
// MINIS and gets league pages like the past ones; this page then goes.
import { app, esc, fmt, pageHead, setTitle, sortableTable, SOURCES } from "../core.js";
import { MINIS, NEXT_MINI, miniShort, miniStatus, miniShape, historyValue } from "../lib/minis.js";
import { mainPositions } from "../lib/auction.js";

const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
// An Eastern date-time from lib/minis.js, in the visitor's own time zone.
const at = (iso) => new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const STATUS = {
  planning: "Dates not set yet",
  upcoming: "Coming up",
  live: "Being played now",
  done: "Finished",
};
const PAST = new Map(MINIS.map((m) => [m.key, m]));
const getJson = async (f) => { const r = await fetch(`data/${f}`, { cache: "no-cache" }); return r.ok ? r.json() : null; };

export async function renderMini(mini = NEXT_MINI, now = Date.now()) {
  setTitle(mini.name);
  const [signups, history] = await Promise.all([getJson("winter-mini-signups.json"), getJson("mini-history.json")]);
  if (!new RegExp(`^#/(${mini.key}|winter-mini)(/|$)`).test(location.hash)) return; // moved on while loading
  const status = miniStatus(mini, now);
  const open = now < Date.parse(mini.signupsClose);
  const facts = [
    ["Sign-ups", `${open ? "Close" : "Closed"} ${at(mini.signupsClose)}`],
    ["Draft", `Auction, ${at(mini.draft)}`],
    ["Games", mini.nights.length ? `Thursdays, 9 PM Eastern: ${mini.nights.map(day).join(" · ")}` : "Not announced yet"],
    ["Groups", "4-team swiss: 1st seed v 4th, 2nd v 3rd, then 1-0 v 1-0 and 0-1 v 0-1, then a decider. 2-0 and 2-1 go through"],
    ["Playoffs", "Best-of-1s, best-of-3 grand final (best-of-5 if both teams agree)"],
    ["MMR cap", `${fmt(mini.mmrCap)}, with a timestamped MMR screenshot`],
  ];
  const links = `<p class="mini-note"><a href="${mini.rules}" target="_blank" rel="noopener">Rules</a> · <a href="${mini.info}" target="_blank" rel="noopener">Info sheet</a>${open ? ` · <a href="${mini.signup}" target="_blank" rel="noopener">Sign up</a>` : ""}</p>`;

  const players = signups?.players ?? [];
  const shape = miniShape(players.length, mini.batch);
  const sizeNote = players.length
    ? `<p class="mini-note">${players.length} signed up${signups.updated ? ` (as of ${esc(new Date(signups.updated).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))})` : ""}. Players are taken in batches of ${mini.batch}, first come first served${shape.groups ? `: that's ${shape.accepted} players, ${shape.teams} teams in ${shape.groups} group${shape.groups > 1 ? "s" : ""}, ${shape.playoffTeams} teams to the playoffs` : ""}${shape.waiting ? `, ${shape.waiting} waiting on the next batch` : ""}.</p>`
    : `<p class="mini-note">No sign-ups yet.</p>`;
  // The past minis, newest first, each a league of its own on the site.
  const past = [...MINIS].reverse().map((m) => `<a href="${SOURCES[m.key].root}/" data-league="${m.key}"><b>${esc(miniShort(m))}</b><span>Drafted ${esc(new Date(`${m.drafted}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", year: "numeric" }))}</span></a>`).join("");

  app.innerHTML = `${pageHead("AD2L · Mini", esc(mini.name), `${STATUS[status]}. A short draft tournament between seasons, open to every division.`)}
    <dl class="mini-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    ${links}
    <h2>Signed up</h2>
    ${sizeNote}
    ${players.length ? `<p class="mini-note">Historical value comes from the ${history?.minis?.length ?? 0} past minis below: what captains paid for each player at the auction and how they played. Each past mini opens that player's page in it. New to minis: no value.</p><div id="mini-signups"></div>` : ""}
    <h2>Teams</h2>
    <p class="mini-note">Teams are made at the draft. After it the mini gets Teams, Draft, Content and Meta pages like the past ones.</p>
    <h2>Past minis</h2>
    <nav class="hub-list hub-minis mini-past">${past}</nav>`;

  if (!players.length) return;
  const rows = players.map((p) => {
    const hist = history?.players?.[p.account_id] ?? [];
    const v = historyValue(hist);
    const main = mainPositions(p.pos);
    return { ...p, name: p.name ?? `Player ${p.account_id}`, main, plays: main[0] ?? null, past: hist, minis: v.minis, paid: v.price, played: v.play, value: v.value,
      cap: /^yes/i.test(p.captain ?? "") ? 2 : /^maybe/i.test(p.captain ?? "") ? 1 : 0 };
  });
  // "Spring 2026: $126, A tier, 3-1", the mini's name opening the player's page in it.
  const pastLine = (r) => r.past.map((e) => {
    const m = PAST.get(e.mini), label = esc(m ? miniShort(m) : e.mini);
    const name = SOURCES[e.mini] ? `<a href="${SOURCES[e.mini].root}/player/${r.account_id}">${label}</a>` : label;
    return `${name}: ${esc(`${e.captain ? "captain" : `$${e.price}`}${e.tier ? `, ${e.tier} tier` : ""}${e.games ? `, ${e.wins}-${e.games - e.wins}` : ""}`)}`;
  }).join(" · ");
  const nameCell = (v, r) => {
    const href = r.division && SOURCES[r.division] ? `${SOURCES[r.division].root}/player/${r.account_id}` : null;
    const name = href ? `<a class="player-link" href="${href}">${esc(v)}</a>` : esc(v);
    const sub = [r.past.length ? pastLine(r) : "", r.blurb ? esc(`“${r.blurb}”`) : ""].filter(Boolean).map((t) => `<span class="mini-sub">${t}</span>`).join("");
    return `${name}${sub}`;
  };
  const score = (v) => (v == null ? "—" : String(v));
  sortableTable(document.getElementById("mini-signups"), [
    ["name", "Player", nameCell, "l"],
    ["mmr", "MMR", fmt, "", null, false],
    ["plays", "Plays", (v, r) => (r.main.length ? r.main.map((n) => `Pos ${n}`).join(", ") : "—"), "l", null, false],
    ["cap", "Captain", (v, r) => esc(r.captain ?? "—"), "", null, false],
    ["minis", "Past minis", (v) => (v ? v : "—"), "", null, false],
    ["paid", "Paid", score, "", null, "mini_paid"],
    ["played", "Played", score, "", null, "mini_played"],
    ["value", "Value", score, "", "gold", "mini_value"],
  ], rows, "value", { toolbar: true, nullsLast: true });
}

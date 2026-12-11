// The current mini's group stage on the page (lib/mini-schedule.js): the group tables, the matches
// with the model's odds, and a team's scouting. Read by the mini's Teams tab (pages/standings.js),
// team pages (pages/teams.js), Content (pages/week.js).
// The groups come from the admins' sheet, read live (it allows the browser to), else the sync's copy
// (public/data/<mini>-groups.json).
import { NEXT_MINI } from "../lib/minis.js";
import { parseCsv, parseGroups, groupStage, groupTable, teamStrengths, matchChance, modelPick, ROUND_NAMES, banTargets, teamHeroPool, swissBracket } from "../lib/mini-schedule.js";
import { esc, pct, teamLink, playerLink, portrait, heroHref } from "../core.js";

const get = (f) => fetch(`data/${f}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// The live Groups tab, or null after 4 seconds or on any failure.
async function liveSheet() {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${NEXT_MINI.sheet}/gviz/tq?tqx=out:csv&sheet=Groups`, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) return null;
    const s = parseGroups(parseCsv(await r.text()));
    return s.groups.length ? s : null;
  } catch { return null; } finally { clearTimeout(t); }
}

// Everything the pieces below draw from, for the mini `src` (null for any other league). Kept for a
// minute, so moving between its pages doesn't refetch the sheet.
let cached = null;
export async function miniGroupStage(src) {
  if (src?.key !== NEXT_MINI.key) return null;
  if (cached && Date.now() - cached.at < 60e3) return cached.ready;
  const ready = (async () => {
    const [d, live, file, signups, scout, hist, pubs] = await Promise.all([src.data(), liveSheet(), get(`${NEXT_MINI.key}-groups.json`),
      get("winter-mini-signups.json"), get("mini-scout.json"), get("mini-history.json"), get("mini-pubs.json")]);
    const sheet = live ?? (file?.groups?.length ? file : null);
    if (!sheet) return null;
    const stage = groupStage(sheet, d, NEXT_MINI.nights[0]);
    const strengths = teamStrengths(d.teams, signups?.players ?? [], (id) => ({ leagues: scout?.players?.[id]?.leagues, hist: hist?.players?.[id] }));
    const name = Object.fromEntries(d.teams.map((t) => [t.id, t.name]));
    return { d, stage, strengths, name, live: !!live, updated: live ? null : file?.updated ?? null, pubsOf: (id) => pubs?.players?.[id] ?? null, pubDays: pubs?.days ?? 60 };
  })().catch((e) => { console.warn(e); cached = null; return null; });
  cached = { at: Date.now(), ready };
  return ready;
}

const time = (s) => new Date(s * 1000).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const clock = (s) => new Date(s * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const played = (s) => s.home_score != null && s.away_score != null;
// "Round 2 · about 10:15 PM" (rounds after the first are estimates).
export const whenLabel = (s) => `${ROUND_NAMES[s.round - 1]} · ${s.round > 1 ? "about " : ""}${s.round > 1 ? clock(s.time) : time(s.time)}`;

// One match as a line: both teams, the model's odds or the result.
function matchLine(src, ctx, s, mark = null) {
  const o = matchChance(ctx.strengths, s), n = ctx.name;
  const side = (id, k) => {
    const lost = played(s) && ((k === "home" && s.home_score < s.away_score) || (k === "away" && s.away_score < s.home_score));
    return `<span class="ms-team ${k}${lost ? " lost" : ""}${id === mark ? " me" : ""}">${id != null ? teamLink(src, n[id], id) : `<span class="muted">TBD</span>`}</span>`;
  };
  const mid = played(s)
    ? `<b class="ms-score" title="${s.from === "sheet" ? "Result from the admins' sheet" : s.from === "games" ? "Result from the synced game" : "No game found (likely a forfeit): result from the later matches"}">${s.home_score}–${s.away_score}</b>`
    : o ? `<span class="ms-odds" title="Model: ${esc(n[s.home])} ${pct(o.home)} · ${esc(n[s.away])} ${pct(o.away)}">${pct(o.home)}<i>·</i>${pct(o.away)}</span>` : `<span class="ms-odds">v</span>`;
  return `<li class="ms-match${played(s) ? " done" : ""}">${side(s.home, "home")}${mid}${side(s.away, "away")}</li>`;
}

// Who meets in a round before its teams are known.
const ROUND_WAITING = ["", "1–0 v 1–0 · 0–1 v 0–1", "The two 1–1 teams"];

// Each round's start (the earliest match in it, any group): round 1 exact, later ones estimates.
const roundTimes = (ctx) => ROUND_NAMES.map((_, i) => Math.min(...ctx.stage.series.filter((s) => s.round === i + 1).map((s) => s.time)));

// One group: its table, then its matches round by round. `mark`: a team to pick out.
function groupCard(src, ctx, g, mark = null, at = roundTimes(ctx)) {
  const series = ctx.stage.series.filter((s) => s.group === g.key);
  const rows = groupTable(g, ctx.stage.series);
  const rounds = ROUND_NAMES.map((name, i) => {
    const list = series.filter((s) => s.round === i + 1).sort((a, b) => a.n - b.n);
    const known = list.filter((s) => s.home != null || s.away != null);
    const when = Number.isFinite(at[i]) ? `<span>${i ? "about " : ""}${clock(at[i])}</span>` : "";
    const body = known.length ? `<ul class="ms-matches">${known.map((s) => matchLine(src, ctx, s, mark)).join("")}</ul>`
      : `<p class="ms-wait">${ROUND_WAITING[i]}</p>`;
    return `<div class="ms-rd"><h4>${esc(name)}${when}</h4>${body}</div>`;
  }).join("");
  return `<article class="ms-group${rows.some((r) => r.id === mark) ? " mine" : ""}">
    <h3>Group ${esc(g.key)}</h3>
    <table class="ms-table"><thead><tr><th></th><th class="l">Team</th><th class="ms-rec">W–L</th><th class="ms-mmr" title="Model strength: the roster's MMR and league form, in its best seating">Str</th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${r.id === mark ? "me" : ""}${i === 1 ? " line" : ""}">
      <td class="ms-place">${i + 1}</td><td class="l">${r.id != null ? teamLink(src, ctx.name[r.id], r.id) : esc(g.names[r.seed - 1])}</td>
      <td class="ms-rec"><b>${r.w}</b>–${r.l}</td><td class="ms-mmr" title="Model strength: the roster's MMR and league form, in its best seating">${ctx.strengths.get(r.id) ?? "—"}</td></tr>`).join("")}</tbody></table>
    <div class="ms-rounds">${rounds}</div>
  </article>`;
}

const sourceNote = (ctx) => ctx.live ? "Groups and results from the admins' info sheet, read just now."
  : `Groups from the admins' info sheet${ctx.updated ? `, as of ${time(Date.parse(ctx.updated) / 1000)}` : ""} (the live sheet didn't answer).`;
const modelNote = `Odds: each team's strength (its players' MMR plus their AD2L form, in their best seating; the number beside each team) turned into a Bo1 chance. Replayed over the four past minis, roster strength called only 54% of games, so the odds stay close to even.`;

// Every group, for the mini's Teams tab. `mark`: a team to pick out.
export function groupsHtml(src, ctx, { mark = null, title = true } = {}) {
  if (!ctx) return "";
  return `${title ? `<h2 id="groups">Groups</h2>` : ""}
    <p class="table-note keep">${esc(new Date(`${NEXT_MINI.nights[0]}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }))}, 9 PM Eastern. Every game a Bo1: 1 v 4 and 2 v 3, then winners and losers meet, then a decider for the 1–1 teams. The top two in each group (above the dashed line) go to the playoffs.</p>
    <div class="ms-groups">${((at) => ctx.stage.groups.map((g) => groupCard(src, ctx, g, mark, at)).join(""))(roundTimes(ctx))}</div>
    <p class="table-note">${sourceNote(ctx)} ${modelNote}</p>`;
}

// The matches still to play, as fixture cards (Content's Up next). `team`: only that team's.
export function upcomingHtml(src, ctx, { team = null, limit = 12 } = {}) {
  if (!ctx) return "";
  const n = ctx.name;
  const list = ctx.stage.series.filter((s) => !played(s) && s.home != null && s.away != null && (team == null || s.home === team || s.away === team))
    .sort((a, b) => a.time - b.time || a.id - b.id).slice(0, limit);
  if (!list.length) return "";
  return `<div class="fixtures reveal">${list.map((s, i) => {
    const o = matchChance(ctx.strengths, s);
    const bar = o ? `<div class="st-odds" title="Model: ${esc(n[s.home])} ${pct(o.home)} · ${esc(n[s.away])} ${pct(o.away)}">${[["home", "h"], ["away", "a"]].map(([k, c]) => `<span class="${c}" style="flex:${o[k].toFixed(3)}">${pct(o[k])}</span>`).join("")}</div>
      <div class="meta">Model leans ${esc(n[s[modelPick(o)]])}</div>` : `<div class="n" style="font-size:22px">VS</div>`;
    return `<div class="fixture st-next" style="--i:${i}">
      <div class="fx-team a">${teamLink(src, n[s.home], s.home)}<small>Group ${esc(s.group)}</small></div>
      <div class="fx-score"><div class="meta">${esc(whenLabel(s))} · Bo1</div>${bar}</div>
      <div class="fx-team b">${teamLink(src, n[s.away], s.away)}<small>Group ${esc(s.group)}</small></div>
    </div>`;
  }).join("")}</div>
    <p class="table-note keep">Round 1 starts at 9 PM Eastern; later rounds' times are estimates. ${modelNote}</p>`;
}

// A team's pub heroes as portraits with games (and the players who play them).
const heroChips = (src, list) => `<span class="ms-heroes">${list.map((h) => `<a href="${heroHref(src, h.hero)}" title="${esc(h.hero)}: ${h.games} pub games, ${Math.round((100 * h.wins) / Math.max(1, h.games))}% won${h.players ? ` (${h.players.map((p) => `${p.name} ${p.games}`).join(", ")})` : ""}">${portrait(h.hero)}<b>${h.games}</b></a>`).join("")}</span>`;
const banList = (src, list) => list.length ? `<ol class="ms-bans">${list.map((b) => `<li><a href="${heroHref(src, b.hero)}">${portrait(b.hero)}</a><span><b>${esc(b.hero)}</b> ${playerLink(src, { key: String(b.account_id), account_id: b.account_id, name: b.name })} · ${b.games} games, ${Math.round((100 * b.wins) / b.games)}% won · ${Math.round(b.share * 100)}% of their pubs</span></li>`).join("")}</ol>`
  : `<p class="muted">Not enough pubs to read.</p>`;

// A team page's group-stage section: its group, its matches, its scouting and the next opponent's.
export function teamGroupHtml(src, ctx, teamId) {
  if (!ctx) return "";
  const g = ctx.stage.groups.find((x) => x.teams.includes(teamId));
  if (!g) return "";
  const n = ctx.name, d = ctx.d, team = d.teams.find((t) => t.id === teamId);
  const mine = ctx.stage.series.filter((s) => s.home === teamId || s.away === teamId);
  const next = mine.filter((s) => !played(s)).sort((a, b) => a.time - b.time)[0] ?? null;
  const oppId = next ? (next.home === teamId ? next.away : next.home) : null, opp = d.teams.find((t) => t.id === oppId);
  const o = next && matchChance(ctx.strengths, next), myChance = o ? (next.home === teamId ? o.home : o.away) : null;
  const pool = (t) => teamHeroPool(t.players, ctx.pubsOf).slice(0, 10);
  const scoutCol = (t, title, banTitle) => `<div class="ms-scout-col">
      <h4>${title}</h4>
      <p class="ms-sub">Most-played pub heroes across the five (last ${ctx.pubDays} days before the draft)</p>
      ${heroChips(src, pool(t))}
      <h4>${banTitle}</h4>
      ${banList(src, banTargets(t.players, ctx.pubsOf, 5))}
    </div>`;
  return `<h2 id="group-stage">Group ${esc(g.key)}</h2>
    ${next ? `<div class="ms-next">
      <div><span class="ms-kicker">Next match</span><b>${esc(whenLabel(next))}</b> v ${teamLink(src, n[oppId], oppId)}</div>
      ${myChance != null ? `<div class="ms-chance"><span class="ms-kicker">Model</span><b>${pct(myChance)}</b> to win · strength ${ctx.strengths.get(teamId) ?? "—"} v ${ctx.strengths.get(oppId) ?? "—"}</div>` : ""}
    </div>` : ""}
    <div class="ms-groups one">${groupCard(src, ctx, g, teamId)}</div>
    <h2 id="scouting">Scouting</h2>
    <p class="table-note keep">From each player's pubs before the draft. Ban targets: heroes one player leans on and wins with, by games, win rate and their share of that player's pubs.</p>
    <div class="ms-scout">
      ${scoutCol(team, esc(team.name), "Heroes opponents will want to ban")}
      ${opp ? scoutCol(opp, `Next opponent: ${teamLink(src, opp.name, opp.id)}`, "Ban targets against them") : ""}
    </div>
    <h2 id="esports-league-history">League history: wards, drafts and bans</h2>
    <p class="table-note keep">Each player's AD2L games: this season's divisions (recent), last season's and the past minis (historic).</p>
    <div class="mini-esports" data-team="${teamId}" data-opp="${oppId ?? ""}"></div>
    <p class="table-note">${sourceNote(ctx)}</p>`;
}

// After the team page draws: fill its league history (parts/mini-esports.js).
export async function wireTeamGroup(root, src, ctx) {
  const host = root.querySelector(".mini-esports");
  if (!host || !ctx) return;
  const team = ctx.d.teams.find((t) => t.id === Number(host.dataset.team)), opp = ctx.d.teams.find((t) => t.id === Number(host.dataset.opp)) ?? null;
  if (!team) return;
  const { mountMiniEsports } = await import("./mini-esports.js");
  await mountMiniEsports(host, src, ctx, team, opp);
}

// ---------- the Matches tab: each group as the admins' format picture ----------

// Box and column positions (px) in one group's drawing; the SVG lines use the same numbers.
const BW = 170, X = [0, 200, 400, 600], Y = { o1: 24, o2: 144, wm: 84, lm: 224, em: 154 };

// One match box: a caption, then the two teams (a placeholder until a team is known) and the result.
function bracketBox(src, ctx, s, key, caption, holders) {
  const n = ctx.name, done = s && played(s), o = s && !done ? matchChance(ctx.strengths, s) : null;
  const row = (k, i) => {
    const id = s?.[k], won = done && ((k === "home" && s.home_score > s.away_score) || (k === "away" && s.away_score > s.home_score));
    const score = done ? `<b>${s[`${k}_score`]}</b>` : o ? `<small class="sb-odds" title="Model's chance">${pct(o[k])}</small>` : "";
    return `<div class="sb-row${done ? (won ? " won" : " lost") : ""}"><span class="sb-name">${id != null ? teamLink(src, n[id], id) : `<span class="muted">${esc(holders[i])}</span>`}</span>${score}</div>`;
  };
  const when = s?.time ? `${s.round > 1 && !done ? "about " : ""}${clock(s.time)}` : "";
  // A match with a synced game opens it (the caption is the link; the team names link to the teams).
  // One decided without a game (a forfeit) says so.
  const href = s?.game != null ? src.link({ id: String(s.game) }) : null;
  const cap = `${esc(caption)}${when ? ` · ${esc(when)}` : ""}`;
  return `<div class="sb-box${href ? " has-game" : ""}" style="left:${X[key === "o1" || key === "o2" ? 0 : key === "em" ? 2 : 1]}px;top:${Y[key]}px">
    <div class="sb-cap">${href ? `<a class="sb-game" href="${href}" title="Open the game">${cap} <span aria-hidden="true">›</span></a>` : done ? `${cap} <span class="sb-nogame" title="No game was found for this match: the result comes from the sheet or the later matches">· no game</span>` : cap}</div>
    ${row("home", 0)}${row("away", 1)}
  </div>`;
}

// Where a group's teams finish: the label and, once decided, the team.
function bracketPlace(src, ctx, id, x, y, title, sub, out) {
  return `<div class="sb-place${out ? " out" : ""}" style="left:${x}px;top:${y}px"><b>${esc(title)}</b><small>${esc(sub)}</small>${id != null ? `<span>${teamLink(src, ctx.name[id], id)}</span>` : ""}</div>`;
}

// The lines: winners' paths gold, losers' paths red, as in the format picture.
function bracketLines() {
  const A = (y) => y + 34, B = (y) => y + 62, M = (y) => y + 48; // first row, second row, between them
  const p = (cls, pts) => `<polyline class="${cls}" points="${pts.map((q) => q.join(",")).join(" ")}"/>`;
  const r1 = X[0] + BW, r2 = X[1] + BW, r3 = X[2] + BW, c1 = X[1] - 18, c1b = X[1] - 9, c2 = X[2] - 18, c2b = X[2] - 9, c3 = X[3] - 15;
  return `<svg class="sb-lines" width="${X[3] + 170}" height="330" aria-hidden="true">
    ${p("lose", [[r1, B(Y.o1)], [c1b, B(Y.o1)], [c1b, M(Y.lm)], [X[1], M(Y.lm)]])}
    ${p("lose", [[r1, B(Y.o2)], [c1b, B(Y.o2)]])}
    ${p("win", [[r1, A(Y.o1)], [c1, A(Y.o1)], [c1, M(Y.wm)], [X[1], M(Y.wm)]])}
    ${p("win", [[r1, A(Y.o2)], [c1, A(Y.o2)], [c1, M(Y.wm)]])}
    ${p("win", [[r2, A(Y.wm)], [c2, A(Y.wm)], [c2, 30], [X[2], 30]])}
    ${p("lose", [[r2, B(Y.wm)], [c2b, B(Y.wm)], [c2b, M(Y.em)], [X[2], M(Y.em)]])}
    ${p("win", [[r2, A(Y.lm)], [c2b, A(Y.lm)], [c2b, M(Y.em)]])}
    ${p("lose", [[r2, B(Y.lm)], [X[2], B(Y.lm)]])}
    ${p("win", [[r3, A(Y.em)], [c3, A(Y.em)], [c3, 110], [X[3], 110]])}
    ${p("lose", [[r3, B(Y.em)], [c3, B(Y.em)], [c3, 236], [X[3], 236]])}
  </svg>`;
}

// Every group as a bracket, for the mini's Matches tab.
export function groupBracketsHtml(src, ctx) {
  if (!ctx) return `<p class="table-note">The groups aren't posted yet.</p>`;
  return `<p class="table-note keep">Every game a Bo1. Round 1: seed 1 v 4 and 2 v 3. Round 2: the two 1–0 teams meet in the Winners' match (its winner advances 2–0) and the two 0–1 teams in the Losers' match (its loser is out 0–2). Then the Elimination match: the Winners' loser v the Losers' winner for the last playoff spot.</p>
    ${ctx.stage.groups.map((g) => {
      const b = swissBracket(g, ctx.stage.series), pl = b.places;
      return `<section class="sb-group"><h3>Group ${esc(g.key)}</h3><div class="sb-scroll"><div class="sb-draw">
        ${bracketLines()}
        ${bracketBox(src, ctx, b.o1, "o1", "Opening match 1", ["Seed 1", "Seed 4"])}
        ${bracketBox(src, ctx, b.o2, "o2", "Opening match 2", ["Seed 2", "Seed 3"])}
        ${bracketBox(src, ctx, b.wm, "wm", "Winners' match", ["Winner of opening 1", "Winner of opening 2"])}
        ${bracketBox(src, ctx, b.lm, "lm", "Losers' match", ["Loser of opening 1", "Loser of opening 2"])}
        ${bracketBox(src, ctx, b.em, "em", "Elimination match", ["Loser of Winners'", "Winner of Losers'"])}
        ${bracketPlace(src, ctx, pl.first, X[2], 6, "Advance", "Group winner (2–0)", false)}
        ${bracketPlace(src, ctx, pl.fourth, X[2], 262, "Eliminated", "4th place (0–2)", true)}
        ${bracketPlace(src, ctx, pl.second, X[3], 86, "Advance", "Runner-up (2–1)", false)}
        ${bracketPlace(src, ctx, pl.third, X[3], 212, "Eliminated", "3rd place (1–2)", true)}
      </div></div></section>`;
    }).join("")}
    <p class="table-note">${sourceNote(ctx)} ${modelNote}</p>`;
}

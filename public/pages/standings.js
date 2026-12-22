// AD2L Teams tab: standings, Matches (series by week) and Crosstable.
import { teamTags, teamInitials } from "../lib/team-tags.js";
import { miniGroupStage, groupsHtml, upcomingHtml, groupBracketsHtml, playoffBracketHtml } from "../parts/mini-schedule.js";
import { noGameSeries } from "../lib/mini-schedule.js";
import { NEXT_MINI, miniStatus } from "../lib/minis.js";
import { lineChart, wireCharts } from "../lib/charts.js";
import { isPlayed, matchOdds, matchPostOdds, tune, fitRatings } from "../lib/predict.js";
import { withDraft, draftData, draftDataFor, draftAt } from "../parts/cmdraft.js";
import { strengthOfSchedule, gameWins } from "../lib/schedule.js";
import { info } from "../lib/glossary.js";
import { weekStart, DIVISIONS, teamLink, pct, esc, app, pageHead, playerTabs, sortableTable, SOURCES, wirePlayerTabs } from "../core.js";
import { pastSeason } from "../lib/seasons-past.js";
import { groupStage, isPostseason, withAnnounced, announcedRole, postseasonRows, regularEndOf, bracketLost } from "../lib/divisions.js";
import { postseason } from "../lib/playoffs.js";
import { pageTabs, STANDINGS_TABS } from "../lib/pagetabs.js";
import { loading, errorBox } from "../parts/lanes.js";
import { groupOrder, groupPlaces, finalStandings } from "../lib/finish.js";
import { ordinal } from "../lib/ranks.js";

// ---------- AD2L matches and crosstable (tabs on the Teams page) ----------

// What both views need: series with a date (oldest first), teams by id, bye placeholders,
// each series' ticketed games, and week numbers counted from the first scheduled week (the
// same numbers Weekly uses). Split = Combined Heroic or All, where each division gets its own box
// (only leagues with sub-divisions: elsewhere `division` can hold PlayOn sign-up table names).
function seriesContext(src, d) {
  const series = d.series.filter((s) => s.time).sort((a, b) => a.time - b.time || a.id - b.id);
  const team = Object.fromEntries(d.teams.map((t) => [t.id, t]));
  const bye = (id) => /\bbye week\b/i.test(team[id]?.name ?? "");
  const gamesOf = new Map();
  for (const g of [...d.games].sort((a, b) => (a.start_time ?? 0) - (b.start_time ?? 0))) (gamesOf.get(g.series_id) ?? gamesOf.set(g.series_id, []).get(g.series_id)).push(g);
  const wk = (s) => weekStart(new Date(s.time * 1000)).getTime(), first = series.length ? wk(series[0]) : 0;
  const weekNo = (s) => Math.round((wk(s) - first) / (7 * 864e5)) + 1;
  const split = (!!DIVISIONS[src.key]?.views && !src.view) || !!src.all;
  const divOf = (s) => (split ? team[s.home]?.division ?? team[s.away]?.division ?? "" : "");
  return { series, team, bye, gamesOf, wk, weekNo, split, divOf };
}
const dayTime = (t) => new Date(t * 1000).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const dayOnly = (t) => new Date(t * 1000).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const soon = (s) => !isPlayed(s) && s.time * 1000 > Date.now() - 6 * 3600e3;

// Matches: every series, played and upcoming, one box per week (per division in Combined
// Heroic), laid out like a Liquipedia group stage. PlayOn only publishes the next week's
// pairings, so the last box is as far ahead as anyone knows. "" when nothing is scheduled.
// only(series): just those, with no lead line (the playoffs on the Bracket tab when the bracket is lost).
function matchesHtml(src, d, ratings, only = null) {
  const { series: every, team, bye, gamesOf, wk, weekNo, split, divOf } = seriesContext(src, d);
  const series = only ? every.filter(only) : every;
  if (!series.length) return "";
  const boxes = new Map();
  for (const s of series) {
    const key = `${wk(s)}|${divOf(s)}`;
    if (!boxes.has(key)) boxes.set(key, { n: weekNo(s), div: divOf(s), list: [] });
    boxes.get(key).list.push(s);
  }
  const name = (id) => team[id] ? teamLink(src, team[id].name, id) : "TBD";
  const row = (s, night) => {
    const done = isPlayed(s), [h, a] = [s.home_score, s.away_score];
    const cls = (us, them) => !done ? "" : us > them ? " w" : us < them ? " l" : " t";
    const gs = gamesOf.get(s.id) ?? [];
    const o = !done && team[s.home] && team[s.away] && !bye(s.home) && !bye(s.away) && matchOdds(ratings, s.home, s.away);
    const title = o ? ` title="Model: 2–0 ${pct(o.home)} · 1–1 ${pct(o.tie)} · 0–2 ${pct(o.away)}"` : "";
    const isBye = bye(s.home) || bye(s.away);
    // A bye has no games, so it gets a ⦻ where G1, G2 would sit and keeps the row height.
    const extra = [s.time !== night ? `<span class="mx-when">${done ? dayOnly(s.time) : dayTime(s.time)}</span>` : "",
      isBye && !gs.length ? `<span class="mx-g mx-nog" title="Bye week: no games played">⦻ Bye · no games</span>` : "",
      ...gs.map((g, i) => `<a class="mx-g" href="${src.link(g)}" title="Game ${i + 1}: ${esc(g.winner === "a" ? g.team_a : g.team_b)} won">G${i + 1}</a>`)].join("");
    return `<div class="mx-row${done ? "" : " up"}${isBye ? " bye" : ""}"${title}>
      <span class="mx-t h${cls(h, a)}">${name(s.home)}</span>
      ${done ? `<span class="mx-s${cls(h, a)}">${h}</span><span class="mx-s${cls(a, h)}">${a}</span>` : `<span class="mx-vs">vs</span>`}
      <span class="mx-t a${cls(a, h)}">${name(s.away)}</span>
      ${extra ? `<span class="mx-x">${extra}</span>` : ""}
    </div>`;
  };
  // The next box with anything left to play gets highlighted. Newest week first, divisions
  // in their usual order within a week.
  const all = [...boxes.values()];
  const next = all.find((b) => b.list.some(soon));
  const left = series.filter(soon).length;
  const html = all.sort((x, y) => y.n - x.n).map((b, i, list) => {
    // The week's league night: the time most of its series share.
    const counts = new Map();
    for (const s of b.list) counts.set(s.time, (counts.get(s.time) ?? 0) + 1);
    const night = [...counts].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0][0];
    const played = b.list.filter(isPlayed).length, state = played === b.list.length ? "done" : played ? "live" : "up";
    // wk-first: All Divisions starts each week on a fresh row (style.css).
    const first = i > 0 && list[i - 1].n !== b.n ? " wk-first" : "";
    return `<section class="mx-box ${state}${b === next ? " next" : ""}${first}" style="--i:${Math.min(i, 12)}">
      <header class="mx-head"><span class="mx-wk">Week ${b.n}${b.div ? ` · ${src.all ? "" : "Division "}${esc(b.div)}` : ""}</span>
        <span class="mx-date">${state === "done" ? dayOnly(night) : dayTime(night)}</span>
        ${state !== "done" ? `<span class="mx-tag">${state === "live" ? `${played}/${b.list.length} played` : "Upcoming"}</span>` : ""}</header>
      ${b.list.map((s) => row(s, night)).join("")}
    </section>`;
  }).join("");
  return `${only ? "" : `<p class="table-note keep mx-lead">${series.filter(isPlayed).length} series played${left ? ` · ${left} to come` : ""}. Green won, red lost, gold tied.
      PlayOn posts pairings about a week ahead.</p>`}
    <div class="mx-grid${split ? " mx-split" : ""}${src.all ? " mx-all" : ""} reveal">${html}</div>`;
}

// Crosstable: every team against every other, like a Liquipedia group table. Teams run in
// standings order (`order`: team ids) down the side and across the top; a cell is the row
// team's score against the column team with the week it was played, or "vs" and the week
// when it's coming up. AD2L isn't a round robin, so most pairs haven't met and their cell is
// empty. Combined Heroic gets one table per division (they never play each other). "" before
// any series is played.
function crossTableHtml(src, d, order) {
  // The group stage only: a playoff rematch isn't a crosstable meeting.
  const { series, team, bye, gamesOf, weekNo, split } = seriesContext(src, { ...d, series: groupStage(d.series) });
  if (!series.some(isPlayed)) return "";
  const meet = new Map();
  for (const s of series) {
    if (bye(s.home) || bye(s.away) || !(isPlayed(s) || soon(s))) continue;
    for (const [us, them] of [[s.home, s.away], [s.away, s.home]]) {
      const k = `${us}|${them}`;
      (meet.get(k) ?? meet.set(k, []).get(k)).push(s);
    }
  }
  const cell = (us, them) => {
    if (us === them) return `<td class="ct-self"></td>`;
    const list = meet.get(`${us}|${them}`) ?? [];
    if (!list.length) return `<td class="ct-none"></td>`;
    return `<td class="ct-c">${list.map((s) => {
      if (!isPlayed(s)) return `<span class="ct-m up" title="${esc(team[us].name)} vs ${esc(team[them].name)}: ${dayTime(s.time)}">vs<small>Wk ${weekNo(s)}</small></span>`;
      const [a, b] = s.home === us ? [s.home_score, s.away_score] : [s.away_score, s.home_score];
      const res = a > b ? "w" : a < b ? "l" : "t", g = gamesOf.get(s.id)?.[0];
      const tip = `${esc(team[us].name)} ${a}–${b} ${esc(team[them].name)} · week ${weekNo(s)}, ${dayOnly(s.time)}${g ? " · click for game 1" : s.noGame ? " · no game found, likely a forfeit" : ""}`;
      const inner = `${a}–${b}<small>Wk ${weekNo(s)}</small>`;
      return g ? `<a class="ct-m ${res}" href="${src.link(g)}" title="${tip}">${inner}</a>` : `<span class="ct-m ${res}" title="${tip}">${inner}</span>`;
    }).join("")}</td>`;
  };
  const tag = teamTags(d.teams);
  const table = (ids, div) => `<div class="ct-wrap reveal">${div ? `<h3 class="ct-div">${src.all ? "" : "Division "}${esc(div)}</h3>` : ""}<table class="ct">
    <thead><tr><th scope="col" class="ct-corner"></th>${ids.map((id) => `<th scope="col" class="ct-col" title="${esc(team[id].name)}"><a href="${src.root}/teams/${id}">${esc(tag.get(id) ?? teamInitials(team[id].name))}</a></th>`).join("")}</tr></thead>
    <tbody>${ids.map((id, i) => `<tr><th scope="row" class="ct-row"><span class="ct-rank">${i + 1}</span>${teamLink(src, team[id].name, id)}<span class="ct-ab">${esc(tag.get(id) ?? teamInitials(team[id].name))}</span></th>${ids.map((o) => cell(id, o)).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
  const ids = order.filter((id) => team[id] && !bye(id));
  const groups = split
    ? [...new Set((src.all ? d.teams.map((t) => t.id).filter((id) => ids.includes(id)) : ids).map((id) => team[id].division ?? ""))].sort(src.all ? () => 0 : undefined).map((div) => [ids.filter((id) => (team[id].division ?? "") === div), div])
    : [[ids, ""]];
  return `${groups.map(([g, div]) => table(g, div)).join("")}
    <p class="table-note">Each cell is the row team's series score against the column team, with the week. Green won, red lost, gold tied; "vs" is upcoming.
      Rows follow the Table tab (game wins). Empty cells: those teams haven't met (AD2L isn't a round robin). Click a score for game 1.</p>`;
}

// ---------- up next (the Content page shows it) ----------

// The series still to play (from 6 hours ago on), each with the model's odds, as on Predict.
// "" when there are none.
export async function upNextHtml(src, d) {
  // The current mini: its group matches from the admins' sheet.
  if (src.mini) return upcomingHtml(src, await miniGroupStage(src).catch(() => null));
  const played = (s) => s.home_score != null && s.away_score != null && s.home_score + s.away_score > 0;
  const name = Object.fromEntries(d.teams.map((t) => [t.id, t.name]));
  // Series the admins announced before PlayOn posts them (lib/divisions.js ANNOUNCED), for this
  // division's teams; one decided by an earlier series shows TBD.
  const all = src.all ? d.series : withAnnounced(src.key, d.series).filter((s) => name[s.away] && (s.home == null || name[s.home]));
  const upcoming = all.filter((s) => !played(s) && s.time && s.time * 1000 > Date.now() - 6 * 3600e3).sort((a, b) => a.time - b.time);
  if (!upcoming.length) return "";
  const bye = new Set(d.teams.filter((t) => /\bbye week\b/i.test(t.name)).map((t) => t.id));
  // All Divisions: only the draft files of the leagues playing next.
  const keys = src.all ? upcoming.slice(0, 10).flatMap((s) => d.teams.filter((t) => t.id === s.home || t.id === s.away).map((t) => t.league)) : [src.key];
  const ratings = await withDraft(fitRatings(d.teams, d.series, tune(d.teams, d.series)), keys, d);
  // Postseason series: their round and best-of (lib/playoffs.js postseason), a win bar (no tie).
  const post = upcoming.some(isPostseason) && !src.all ? postseason(d.teams, d.series, ratings, { split: !!DIVISIONS[src.key]?.views && !src.view }) : null;
  const roleOf = (s) => announcedRole(src.key, s) ?? post?.roles.get(s.id) ?? { label: "Playoffs", bestOf: 3 };
  const date = (s) => new Date(s * 1000).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const oddsBar = (o) => `<div class="st-odds" title="Model: 2–0 ${pct(o.home)} · 1–1 ${pct(o.tie)} · 0–2 ${pct(o.away)}">${
    [["home", "2–0", "h"], ["tie", "1–1", "t"], ["away", "0–2", "a"]].map(([k, lbl, c]) => `<span class="${c}" style="flex:${o[k].toFixed(3)}">${o[k] >= 0.14 ? `${lbl} ${pct(o[k])}` : ""}</span>`).join("")}</div>`;
  const winBar = (o, s) => `<div class="st-odds" title="Model: ${esc(name[s.home])} ${pct(o.home)} · ${esc(name[s.away])} ${pct(o.away)}">${
    [["home", "h"], ["away", "a"]].map(([k, c]) => `<span class="${c}" style="flex:${o[k].toFixed(3)}">${o[k] >= 0.14 ? pct(o[k]) : ""}</span>`).join("")}</div>`;
  const anyPost = upcoming.slice(0, 10).some(isPostseason), anyGroup = upcoming.slice(0, 10).some((s) => !isPostseason(s));
  return `<div class="fixtures reveal">${upcoming.slice(0, 10).map((s, i) => {
      const real = name[s.home] && name[s.away] && !bye.has(s.home) && !bye.has(s.away);
      const ps = isPostseason(s), role = ps ? roleOf(s) : null;
      const o = real && (ps ? matchPostOdds(ratings, s.home, s.away, role.bestOf) : matchOdds(ratings, s.home, s.away));
      return `<div class="fixture st-next${ps ? " st-post" : ""}" style="--i:${i}">
        <div class="fx-team a">${name[s.home] ? teamLink(src, name[s.home], s.home) : "TBD"}</div>
        <div class="fx-score"><div class="meta">${ps ? `<b class="st-round">${esc(role.label)}${role.bestOf > 1 ? ` · Bo${role.bestOf}` : ""}</b> · ` : ""}${date(s.time)}</div>
          ${real ? `${ps ? winBar(o, s) : oddsBar(o)}<div class="meta">Model leans ${esc(name[o.home >= o.away ? s.home : s.away])}${src.all ? "" : ` · <a href="${src.root}/predict">draft read on Predict</a>`}</div>` : `<div class="n" style="font-size:22px">VS</div>`}</div>
        <div class="fx-team b">${name[s.away] ? teamLink(src, name[s.away], s.away) : "TBD"}</div>
      </div>`;
    }).join("")}</div>
    <p class="table-note">The model's odds, as on Predict.${anyGroup ? " Green = the left team wins 2–0, gold = 1–1, red = the right team wins 2–0." : ""}${anyPost ? " Playoff series: each team's chance to win it." : ""}</p>`;
}

// ---------- AD2L standings ----------

export async function renderStandings(src) {
  const kicker = src.kicker;
  app.innerHTML = loading(kicker, "Teams");
  // The draft file (Sybil's half of the odds) downloads alongside the division's, not after it.
  for (const k of src.all ? Object.keys(DIVISIONS) : [src.key]) if (DIVISIONS[k]) draftData(k);
  let d;
  try { d = await src.data(); } catch (e) { app.innerHTML = `${pageHead(kicker, "Teams")}${errorBox(e)}`; return; }
  // The current mini: its groups and matches from the admins' sheet (parts/mini-schedule.js), above the table.
  const mstage = src.mini ? await miniGroupStage(src).catch(() => null) : null;

  // Its decided matches with no synced game (likely forfeits) count in the records, not in the model.
  const noGame = mstage ? noGameSeries(mstage.stage) : [];
  const counted = noGame.length ? [...d.series, ...noGame] : d.series;

  // The table, SoS and records are the group stage's (postseason series: lib/divisions.js).
  const played = groupStage(counted).filter((s) => s.home_score != null && s.away_score != null && s.home_score + s.away_score > 0).sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
  const bye = new Set(d.teams.filter((t) => /\bbye week\b/i.test(t.name)).map((t) => t.id));
  const name = Object.fromEntries(d.teams.map((t) => [t.id, t.name]));
  // The model behind Predict, so Rating matches that page; the odds average it with Sybil.
  const params = tune(d.teams, d.series);
  const draftFile = await draftDataFor(src.all ? [...new Set(d.teams.map((t) => t.league))] : [src.key]);
  const ratings = fitRatings(d.teams, d.series, params);
  const atNight = draftAt(draftFile, d.teams, d.games), nightReads = new Map();
  const sybilAt = atNight && ((t) => nightReads.get(t) ?? nightReads.set(t, atNight(t)).get(t));
  ratings.draft = sybilAt?.(Date.now() / 1000) ?? null;
  // Each team's record over `list` (played series, oldest first).
  const rowsOf = (list) => d.teams.map((t) => {
    const mine = list.filter((s) => s.home === t.id || s.away === t.id).map((s) => {
      const [us, them] = s.home === t.id ? [s.home_score, s.away_score] : [s.away_score, s.home_score];
      return { us, them, opp: s.home === t.id ? s.away : s.home, noGame: s.noGame, result: us > them ? "w" : us < them ? "l" : "t" };
    });
    let w = 0, tie = 0, l = 0, gw = 0, gl = 0;
    for (const x of mine) { gw += x.us; gl += x.them; if (x.result === "w") w++; else if (x.result === "l") l++; else tie++; }
    let streak = 0;
    for (let i = mine.length - 1; i >= 0 && mine[i].result === "w"; i--) streak++;
    const last5 = mine.slice(-5);
    const tracked = d.games.filter((g) => g.team_a_id === t.id || g.team_b_id === t.id).length;
    return { team: t.name, id: t.id, division: t.division, series: mine.length, w, tie, l, gw, gl, game_rate: gw + gl ? gw / (gw + gl) : null, tracked,
      form: last5, series_form: last5.reduce((a, x) => a + (x.result === "w" ? 1 : x.result === "l" ? -1 : 0), 0), streak,
      model_rating: ratings.get(t.id) ?? null };
  });
  const rows = rowsOf(played);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const teamById = new Map(d.teams.map((t) => [t.id, t]));
  // A coming bye week isn't an opponent: keep it out of "Still to play".
  const sos = strengthOfSchedule(d.teams.map((t) => t.id), groupStage(counted).filter((s) => isPlayed(s) || (!bye.has(s.home) && !bye.has(s.away))));
  // Strength of schedule (lib/schedule.js, AD2L's own tiebreaker) rides along on each team's row.
  const sosOf = new Map(sos.map((x) => [x.id, x]));

  // A finished league (a past mini or season, or a division of this season whose grand final has
  // a winner): Final standings (how each team finished, from the playoff bracket) and the Group
  // stage (record, then a tiebreaker series, then SoS; lib/finish.js). Tiebreakers are postseason
  // series too, so they're kept out of the bracket. Heroic/Aegis's two brackets in one table wait
  // for their own view (src.view).
  const split = !!DIVISIONS[src.key]?.views && !src.view;
  const allPost = src.all || (split && !src.past) ? [] : d.series.filter(isPostseason);
  const ps = allPost.length && !src.mini ? postseason(d.teams, d.series, ratings) : null;
  // The current mini is listed with the past ones, but its playoffs run over two nights: no final
  // standings (or champion) until its grand final has a winner or its last night is over.
  const playing = src.key === NEXT_MINI.key && mstage?.playoffs.champion == null && miniStatus(NEXT_MINI) !== "done";
  const done = (src.past && !playing) || !!ps?.decided.some((m) => m.id === "gf" && m.winner != null);
  const post = done ? allPost : [];
  const roles = ps?.roles ?? null;
  const isTiebreak = (s) => roles?.get(s.id)?.kind === "tiebreak";
  const gOrder = groupOrder(rows.filter((r) => !bye.has(r.id)).map((r) => ({ ...r, sos: sosOf.get(r.id)?.sos ?? null })), { mini: !!src.mini, tiebreaks: post.filter(isTiebreak), series: played });
  const final = post.length && !bracketLost(post) ? finalStandings(gOrder, post.filter((s) => !isTiebreak(s) && !bye.has(s.home) && !bye.has(s.away)), { single: !!src.mini }) : null;
  const finalOf = new Map((final ?? []).map((f, i) => [f.id, { ...f, i }]));
  // A mini has several groups, each with its own places and winner; a division is one group.
  const gPlace = src.mini ? groupPlaces(gOrder, played) : new Map(gOrder.map((id, i) => [id, i + 1]));
  const champion = final?.[0].id ?? null, groupWinner = final ? gOrder[0] : null;
  const wonGroup = (id) => !!final && gPlace.get(id) === 1;

  // Highlight cards. Biggest upset: the decided series whose result the model, fitted only on
  // the nights before it, thought least likely.
  const leader = [...rows].sort((a, b) => b.gw - a.gw || (b.game_rate ?? 0) - (a.game_rate ?? 0))[0];
  const hot = [...rows].sort((a, b) => b.streak - a.streak)[0];
  const tough = sos.filter((x) => x.sos != null && byId[x.id]?.series).sort((a, b) => b.sos - a.sos)[0];
  // A fit only depends on which played series came before (lib/predict.js fitRatings), so series
  // with the same ones before them (a league night's) share one fit instead of one each.
  const playedTimes = d.series.filter(isPlayed).map((s) => s.time ?? 0).sort((a, b) => a - b), fits = new Map();
  const fitBefore = (t) => {
    let n = 0;
    while (n < playedTimes.length && playedTimes[n] < t) n++;
    return fits.get(n) ?? fits.set(n, fitRatings(d.teams, d.series, { ...params, before: t })).get(n);
  };
  // The upset replays the draft model (Sybil) once per league night, the slowest part of this page,
  // so the page draws first and the card joins the end of the row once it's worked out (below).
  // Each night's draft read is its own step, with a pause before it, so the page stays responsive.
  const findUpset = async () => {
    const odds = [];
    for (const s of played.filter((x) => !x.noGame && x.home_score !== x.away_score && !bye.has(x.home) && !bye.has(x.away))) {
      if (sybilAt && !nightReads.has(s.time ?? 0)) await new Promise((ok) => setTimeout(ok, 0));
      const r = fitBefore(s.time ?? 0);
      r.draft = sybilAt?.(s.time ?? 0) ?? null;
      const o = matchOdds(r, s.home, s.away), won = s.home_score > s.away_score ? "home" : "away";
      odds.push({ s, p: o[won], w: won === "home" ? s.home : s.away, l: won === "home" ? s.away : s.home });
    }
    return odds.sort((a, b) => a.p - b.p)[0];
  };
  const score = (s) => `${Math.max(s.home_score, s.away_score)}–${Math.min(s.home_score, s.away_score)}`;
  const upsetCard = (upset) => upset && upset.p < 0.4 && ["Biggest upset", teamLink(src, name[upset.w], upset.w),
    `beat <b>${esc(name[upset.l])}</b> ${score(upset.s)}; the model gave that <b>${pct(upset.p)}</b>`, "standings_upset"];
  const cardHtml = ([k, v, sub, tip], i) => `<div class="card" style="--i:${i}"><div class="k">${k}${info(tip)}</div><div class="v small">${v}</div><div class="s">${sub}</div></div>`;
  const cards = [
    // A finished league's leader is its group stage winner (the tiebreakers settled), and it says so.
    (final ? byId[groupWinner] : leader)?.series && [final ? "Group stage leader" : "League leader", ...((l) => [teamLink(src, l.team, l.id),
      `<b>${l.gw}–${l.gl}</b> in games · ${l.w}–${l.tie}–${l.l} in series`])(final ? byId[groupWinner] : leader), "standings_leader"],
    hot?.streak >= 2 && ["Hottest team", teamLink(src, hot.team, hot.id), `<b>${hot.streak} series</b> won in a row`, "standings_streak"],
    tough && [final ? "Toughest schedule" : "Toughest schedule so far", teamLink(src, name[tough.id], tough.id), `Opponents have won <b>${tough.sos}</b> games`, "sos"],
  ].filter(Boolean);

  // Race: each team's game wins after each league night.
  const nights = [...new Set(played.map((s) => s.time).filter(Boolean))];
  const race = d.teams.filter((t) => !bye.has(t.id)).map((t) => {
    let acc = 0;
    return { t, values: nights.map((n) => {
      for (const s of played) if (s.time === n) acc += s.home === t.id ? s.home_score : s.away === t.id ? s.away_score : 0;
      return acc;
    }) };
  }).sort((a, b) => b.values.at(-1) - a.values.at(-1));
  const top = Math.max(0, ...race.map((r) => r.values.at(-1) ?? 0));
  // Drawn at the panel's real width (not scaled from 800), so it spans the page with normal-size
  // text; the height grows with the team count so every end label gets its own row.
  const raceChart = (width) => {
    const gap = race.length > 12 ? 16 : 23;
    // Narrow (a phone): the end labels use the team tags, so the lines get the width.
    const narrow = width < 640, tags = teamTags(d.teams);
    return lineChart(race.map((r, i) => ({ label: r.t.name, values: r.values, cls: `s-c${(i % 10) + 1}`, end: `${r.values.at(-1)} · ${narrow ? tags.get(r.t.id) : r.t.name}` })),
      { endLabels: true, width, gap, ...(narrow ? { endW: 118 } : {}), height: Math.max(280, 16 + 28 + 18 + (race.length - 1) * gap), xLabels: nights.map((_, i) => (narrow ? `W${i + 1}` : `Wk ${i + 1}`)), step: top > 12 ? 4 : 2,
        caption: "Game wins after each league night. Hover for every team's total that week; hover a name to pick out one team." });
  };
  // Not in All: sixty lines on one chart is noise. Before the second league night there's no
  // race yet, but the tab stays (the nav menu lists it) and says so.
  const raceHtml = src.all ? "" : nights.length >= 2 ? `<div class="race"></div>` : `<div class="panel empty">The race starts after the second league night.</div>`;
  // Bracket: the Content tab's (results so far, no picks), drawn when the tab is first shown.
  // Before the group stage ends there's none yet, but the tab stays (the nav menu lists it).
  // None on All, or on a past mini (its series are made from its games). The current mini's comes from
  // the admins' sheet. A past season's is the
  // whole bracket as it was played.
  const bracketHtml = src.key === NEXT_MINI.key ? playoffBracketHtml(src, mstage) : src.all || src.mini ? "" : bracketLost(d.series)
    ? `<p class="table-note keep">PlayOn no longer has this bracket. These are the playoff matches found from their games, so the rounds and the champion aren't marked.</p>${matchesHtml(src, d, ratings, isPostseason)}`
    : regularEndOf(d) != null
    ? `<section class="wkb-box"><p class="table-note${pastSeason(src.key)?.fromGames ? " keep" : ""}">${src.past ? (pastSeason(src.key)?.fromGames ? "Worked out from the games: PlayOn no longer has this bracket, so the rounds and the champion come from who played whom, and who won." : "The playoffs as they were played.") : `Results so far, no picks. <span class="po-maybe-note">A dashed box marks a match whose teams could still change.</span> Pick your own on <a href="${src.root}/predict?tab=bracket">Predict</a>.`}</p><div id="st-bracket"></div></section>`
    : `<div class="panel empty">The bracket shows once the group stage ends.</div>`;

  const updated = new Date(d.updated).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const tabs = playerTabs(pageTabs(STANDINGS_TABS, src, [
    ["table", `${mstage ? groupsHtml(src, mstage) : ""}${final ? `<div class="segs st-view" role="group" aria-label="Table view">${[["final", "Final standings"], ["group", "Group stage"]].map(([k, label], i) => `<button type="button" class="seg${i ? "" : " on"}" data-view="${k}" aria-pressed="${!i}">${label}</button>`).join("")}</div>` : ""}
      <div id="t" class="reveal"></div>
      <p class="table-note">${final ? `<span class="st-note" data-for="final">How each team finished: the champion, then each team by the playoff round it went out in (teams out in the same round share a place), then the teams out in the group stage, in group stage order. Records count every game, group stage and playoffs; SOS is the group stage's. Playoffs is the series record there, and Group place where each team finished in ${src.mini ? "its group" : "the group stage"}.</span>
        <span class="st-note" data-for="group" hidden>The group stage only${src.mini ? "; Group place is the place in the team's own group of 4" : ""}. Ranked by ${src.mini ? "series record, then game wins" : "game wins"}. Level teams go by a tiebreaker series if they played one, else strength of schedule (SOS), head to head, the record against the highest common opponent, then game difference.</span>`
        : src.all ? "All divisions in one table, sorted by game wins. Teams only play within their division, so compare across divisions with care. Official standings are on PlayOn."
        : `Sorted by game wins; official standings and tiebreakers live on
        <a href="https://dota.playon.gg/seasons/${d.playon_season_id}" target="_blank" rel="noopener">PlayOn</a>.`}${noGame.length ? ` ${noGame.length === 1 ? "One match has" : `${noGame.length} matches have`} no game found (likely ${noGame.length === 1 ? "a forfeit" : "forfeits"}). ${noGame.length === 1 ? "It counts" : "They count"} here as 1–0, from the admins' sheet or the later matches, with a dashed square under Form.` : ""}</p>
      ${cards.length ? `<div class="cards reveal st-cards">${cards.map(cardHtml).join("")}</div>` : ""}`],
    // The current mini: each group as its bracket (the admins' format picture).
    ["matches", mstage ? groupBracketsHtml(src, mstage) : matchesHtml(src, d, ratings)],
    ["cross", crossTableHtml(src, { ...d, series: counted }, [...rows].sort((a, b) => b.gw - a.gw || a.gl - b.gl).map((r) => r.id))],
    ["race", raceHtml],
    ["bracket", bracketHtml],
  ]), { store: "standingsTab", label: "Standings sections", remember: false });
  app.innerHTML = `
    ${pageHead(kicker, "Teams", `${d.games.length} ticketed games · updated ${updated}.`, tabs.bar)}
    ${tabs.panels}`;
  // Biggest upset, after the first paint (findUpset above). Skipped if the page has moved on.
  const tableEl = app.querySelector("#t");
  requestAnimationFrame(() => setTimeout(async () => {
    if (!tableEl?.isConnected) return;
    const card = upsetCard(await findUpset());
    if (!card || !tableEl.isConnected) return;
    let row = app.querySelector(".st-cards");
    if (!row) { tableEl.insertAdjacentHTML("beforebegin", `<div class="cards reveal st-cards"></div>`); row = app.querySelector(".st-cards"); }
    row.insertAdjacentHTML("beforeend", cardHtml(card, cards.length)); // info bubbles work by one page-wide listener (lib/glossary.js)
  }, 0));

  // A bye is a forfeit win with no games behind it: its own muted square, not a real W.
  const oppWins = gameWins(groupStage(counted));
  const squares = (fs) => fs.map((f) => bye.has(f.opp)
    ? `<span class="sos-sq ${f.result} bye" title="Bye week: ${f.us}–${f.them} forfeit, no games played">BYE</span>`
    : `<a class="sos-sq ${f.result}${f.noGame ? " nogame" : ""}" href="${src.root}/teams/${f.opp}"
      title="${f.result === "w" ? "Won" : f.result === "l" ? "Lost" : "Tied"} ${f.us}–${f.them} vs ${esc(name[f.opp])}${bye.has(f.opp) ? "" : ` (${oppWins.get(f.opp) ?? 0} wins)`}${f.noGame ? ": no game found, likely a forfeit" : ""}">${esc(teamTags(d.teams).get(f.opp) ?? teamInitials(name[f.opp] ?? "?"))}</a>`).join("");
  // Form: five slots, empty ones first, so the newest series always sits in the last column.
  const form = (fs) => `<span class="sos-faced st-form">${'<span class="sos-sq e"></span>'.repeat(5 - fs.length)}${squares(fs)}</span>`;
  const rmax = Math.max(0.01, ...rows.map((r) => Math.abs(r.model_rating ?? 0)));
  const rating = (v) => v == null ? "—" : `<span class="st-rating"><span class="st-track"><i class="${v >= 0 ? "up" : "down"}" style="width:${(Math.min(1, Math.abs(v) / rmax) * 50).toFixed(1)}%"></i></span>${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}</span>`;

  const badges = (r) => `${r.id === champion ? '<span class="st-badge champ" title="Won the league">Champion</span>' : ""}${wonGroup(r.id) ? `<span class="st-badge gs" title="${src.mini ? "Top of its group" : "Top of the group stage"}">${src.mini ? "Group winner" : "Group stage winner"}</span>` : ""}`;
  // Final standings count every series played, playoffs and tiebreakers too; the group stage view only its own.
  // Rows start in group order, so teams level on group place (a mini's group winners) stay in it.
  const gRank = new Map(gOrder.map((id, i) => [id, i]));
  const allRows = final ? rowsOf(counted.filter(isPlayed).sort((a, b) => (a.time ?? 0) - (b.time ?? 0))) : null;
  const tableRows = (view) => [...(view === "final" ? allRows : rows)].sort((a, b) => !view ? 0 : (gRank.get(a.id) ?? Infinity) - (gRank.get(b.id) ?? Infinity) || 0).map((r) => ({ ...r, sos: sosOf.get(r.id)?.sos ?? null, remaining_sos: sosOf.get(r.id)?.remaining_sos ?? null, remaining: sosOf.get(r.id)?.remaining ?? [],
    finish: finalOf.get(r.id)?.i ?? null, place: gPlace.get(r.id) ?? null, po: finalOf.get(r.id)?.playoffs ?? null, po_w: finalOf.get(r.id)?.playoffs?.w ?? null }));
  const drawTable = (view) => sortableTable(document.getElementById("t"), [
    ["team", "Team", (v, r) => `${teamLink(src, v, r.id)}${badges(r)}`, "l"],
    ...(view === "final" ? [["finish", "Finish", (v, r) => (v == null ? "—" : esc(finalOf.get(r.id).label)), "l", null, false],
      ["po_w", "Playoffs", (v, r) => (r.po ? `${r.po.w}–${r.po.l}` : '<span class="muted">—</span>'), "", null, false],
      ["place", "Group place", (v) => (v == null ? "—" : ordinal(v)), "l", null, false]]
      : view === "group" ? [["place", "Group place", (v) => (v == null ? "—" : ordinal(v)), "l", null, false]] : []), ...(src.all ? [["division", "Division", (v, r) => `<a href="${SOURCES[teamById.get(r.id)?.league]?.root ?? ""}/">${esc(v)}</a>`, "l", null, false]] : []), ["series", "Series"], ["w", "W"], ["tie", "T"], ["l", "L"],
    ["gw", "Games won", null, "", "jade"], ["gl", "Games lost"], ["game_rate", "Game win %", pct, "", "jade"],
    ["series_form", "Form", (v, r) => form(r.form), "l"], ["model_rating", "Rating", rating],
    ["sos", "SOS", (v) => v ?? "—", "", "gold"],
    ["remaining_sos", "Still to play", (v, r) => r.remaining.length && v != null ? `${v} <span class="muted">· ${r.remaining.length} left</span>` : "—", "", "ember"],
    ["tracked", "Stats"],
  ], tableRows(view), view === "final" ? "finish" : view === "group" ? "place" : "gw", { dir: view ? "asc" : "desc", nullsLast: !!view,
    rowClass: (r) => [r.id === champion && "st-champ", wonGroup(r.id) && "st-gwin"].filter(Boolean).join(" ") });
  drawTable(final ? "final" : null);
  // Final standings / Group stage: the table, its note and the toggle.
  app.querySelector(".st-view")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-view]");
    if (!b) return;
    app.querySelectorAll(".st-view [data-view]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    app.querySelectorAll(".st-note").forEach((n) => (n.hidden = n.dataset.for !== b.dataset.view));
    drawTable(b.dataset.view);
  });

  wirePlayerTabs();
  wireCharts(app);
  // The race panel may be hidden, so measure the page header (same width); the figure's padding
  // and border take 30px of it.
  const raceBox = app.querySelector(".race"), bar = app.querySelector(".page-head");
  if (raceBox && bar) {
    let drawn = 0;
    const draw = () => {
      const w = Math.max(320, Math.round(bar.clientWidth - 30));
      if (w === drawn) return;
      drawn = w;
      raceBox.innerHTML = raceChart(w);
      wireCharts(raceBox);
    };
    draw();
    if ("ResizeObserver" in window) {
      let timer;
      // Kept on the element: an observer nothing references can be collected and stop firing.
      raceBox._ro = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(draw, 120); });
      raceBox._ro.observe(bar);
    }
  }
  const brBox = app.querySelector("#st-bracket");
  if (brBox) {
    const panel = brBox.closest(".pp-panel");
    const fill = () => import("../parts/playoffs.js").then(({ mountResultsBracket }) => mountResultsBracket(brBox, src, d, postseasonRows(src.key, d, postseason(d.teams, d.series, fitRatings(d.teams, d.series), { split: !!DIVISIONS[src.key]?.views && !src.view }).roles))).catch((e) => { brBox.innerHTML = errorBox(e); });
    if (!panel.hidden) fill();
    else new MutationObserver((_, obs) => { if (!panel.hidden) { obs.disconnect(); fill(); } }).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  }
}
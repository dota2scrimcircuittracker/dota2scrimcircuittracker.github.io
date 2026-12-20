// Content: each week's games and highlights, and (AD2L) the series up next.
import { weekKey, seriesKey, contentWeek } from "../lib/content-location.js";
import { visitGuard } from "../lib/visit.js";
import { hasDetails, playerKey, hasMapStats } from "../lib/stats.js";
import { hasTimeline, swings } from "../lib/timeline.js";
import { info } from "../lib/glossary.js";
import { clock, itemIcon } from "../lib/items.js";
import { laneCuts, laneBoard, LANE_GROUPS, playerLane, isJungler } from "../lib/lanes.js";
import { hasCombat, bestStreakOf, streakName, pausesOf } from "../lib/combat.js";
import { setRoutedAt, gameMvp, esc, playerLink, fmt, heroLink, signedK, teamLink, dur, portrait, draftStrip, app, pageHead, shortDate, when, kg, subtabsMoved, sideBar, weekStart, DIVISIONS } from "../core.js";
import { fbOf, hitText } from "../parts/combat.js";
import { bestLaner, loading, errorBox, weekOfFn } from "../parts/lanes.js";
import { upNextHtml } from "./standings.js";
import { tagContext, gameTags, tagsHtml } from "../lib/gametags.js";
import { plusSlot } from "../lib/hero-levels.js";
import { announcedRole, postseasonRows, SEASON, isPostseason, regularEndOf, CONFIRMED_FINAL, bracketLost } from "../lib/divisions.js";
import { postseason } from "../lib/playoffs.js";
import { fitRatings } from "../lib/predict.js";

function weekHighlights(games, src, league = games) {
  const all = games.flatMap((m) => m.players.map((p) => ({ p, m })));
  const best = (score) => all.reduce((top, x) => (!top || score(x) > score(top) ? x : top), null);
  const mvps = {};
  for (const m of games) {
    const p = gameMvp(m);
    const k = p.player_key ?? p.name.toLowerCase();
    (mvps[k] ??= { p, n: 0 }).n++;
  }
  const pow = Object.values(mvps).sort((a, b) => b.n - a.n)[0];
  const gamesOf = (p) => games.filter((m) => m.players.some((q) => (q.player_key ?? q.name) === (p.player_key ?? p.name))).length;
  const dmg = best(({ p }) => p.hero_damage);
  const kda = best(({ p }) => (p.kills + p.assists) / Math.max(p.deaths, 1));
  const gpm = best(({ p }) => p.gpm);
  const kills = best(({ p }) => p.kills);
  const vs = (m) => `${esc(m.team_a)} vs ${esc(m.team_b)}`;
  const cuts = src.ad2l ? laneCuts(league.filter(hasDetails)) : null;
  const laner = cuts ? bestLaner(laneBoard(games, cuts, playerKey, 0)) : null;
  return [
    ["Player of the week", playerLink(src, pow.p), `${pow.n} MVP${pow.n === 1 ? "" : "s"} in ${gamesOf(pow.p)} game${gamesOf(pow.p) === 1 ? "" : "s"}`, pow.p.hero, "mvp"],
    ["Biggest damage game", fmt(dmg.p.hero_damage), `<b>${playerLink(src, dmg.p)}</b> · ${heroLink(src, dmg.p.hero)} · ${vs(dmg.m)}`, dmg.p.hero],
    ["Best KDA", `${kda.p.kills}/${kda.p.deaths}/${kda.p.assists}`, `<b>${playerLink(src, kda.p)}</b> · ${heroLink(src, kda.p.hero)} · ${vs(kda.m)}`, kda.p.hero],
    ["Top GPM", fmt(gpm.p.gpm), `<b>${playerLink(src, gpm.p)}</b> · ${heroLink(src, gpm.p.hero)} · ${vs(gpm.m)}`, gpm.p.hero],
    ["Most kills", fmt(kills.p.kills), `<b>${playerLink(src, kills.p)}</b> · ${heroLink(src, kills.p.hero)} · ${vs(kills.m)}`, kills.p.hero],
    ...(laner ? [["Best laner", signedK(laner.margin),
      `gold + XP lead at 10', won ${laner.won} of ${laner.lanes} lane${laner.lanes === 1 ? "" : "s"} · <b>${playerLink(src, laner.p)}</b> · ${esc(LANE_GROUPS.find(([k]) => k === laner.group)[1])}`, laner.p.hero, "lane_best_week"]] : []),
  ];
}

function gamePanel(m, src, label, cuts = null, tagCtx = null) {
  if (m.private) {
    return `<article class="game-panel">
      <header class="gp-head">
        <span class="gp-label">${label}</span>
        <span class="gp-result"><b class="${m.winner === "a" ? "w" : ""}">${teamLink(src, m.team_a, m.team_a_id)}</b> <span class="gp-score">${m.score_a}–${m.score_b}</span> <b class="${m.winner === "b" ? "w" : ""}">${teamLink(src, m.team_b, m.team_b_id)}</b></span>
        <span class="gp-meta">${dur(m.duration_sec)} · <span class="priv">Private</span> · result only${tagsHtml(gameTags(m, tagCtx))}</span>
      </header>
    </article>`;
  }
  const mvp = gameMvp(m);
  // Lane result at 10:00, from the player's own side of their lane (AD2L games with replay numbers).
  const LANE_SHORT = { 1: "Safe", 2: "Mid", 3: "Off" };
  const laneTag = (p) => {
    const pl = cuts && hasDetails(m) ? playerLane(m, p, cuts) : null, v = pl?.verdict;
    const role = p.roaming ? ' <span class="tag">roaming</span>' : cuts && isJungler(p) ? ' <span class="tag">jungle</span>' : "";
    return (v ? ` <span class="lane-n">${LANE_SHORT[pl.role]}</span><span class="lane-v ${v}">${v === "even" ? "Draw" : v === "won" ? "Won" : "Lost"}</span>` : "") + role;
  };
  const lineup = (t) => m.players.filter((p) => p.team === t).map((p) => `
    <li class="${p === mvp ? "mvp" : ""}">${portrait(p.hero)}
      <span class="lu-name">${plusSlot(p.account_id, p.hero, m.start_time)}${playerLink(src, p)}${p === mvp ? ' <span class="mvp-tag">MVP</span>' : ""}${laneTag(p)}</span>
      <span class="item-row lu-items">${p.items ? `${p.items.slice(0, 6).map((k) => (k ? itemIcon(k) : `<span class="item empty"></span>`)).join("")}${p.items[6] ? itemIcon(p.items[6], null, "neutral") : ""}` : ""}</span>
      <span class="lu-kda">${p.kills}/${p.deaths}/${p.assists}</span>
      <span class="lu-nw">${fmt(p.net_worth)}</span>
    </li>`).join("");
  return `<article class="game-panel">
    <header class="gp-head">
      <span class="gp-label">${label}</span>
      <span class="gp-result"><b class="${m.winner === "a" ? "w" : ""}">${teamLink(src, m.team_a, m.team_a_id)}</b> <span class="gp-score">${m.score_a}–${m.score_b}</span> <b class="${m.winner === "b" ? "w" : ""}">${teamLink(src, m.team_b, m.team_b_id)}</b></span>
      <span class="gp-meta">${dur(m.duration_sec)} · ${esc(m.winner === "a" ? m.team_a : m.team_b)} win${fbOf(m) ? ` · first blood ${clock(fbOf(m).t)} ${esc(m.players[fbOf(m).i].name)}` : ""} · <a href="${src.link(m)}">Full stats →</a>${tagsHtml(gameTags(m, tagCtx))}</span>
    </header>
    ${draftStrip(m, src, "top", true)}
    <div class="lineups">
      <ul class="lineup a"><li class="lu-head">${teamLink(src, m.team_a, m.team_a_id)}${m.winner === "a" ? ' <span class="win-badge">Win</span>' : ""}</li>${lineup("a")}</ul>
      <ul class="lineup b"><li class="lu-head">${teamLink(src, m.team_b, m.team_b_id)}${m.winner === "b" ? ' <span class="win-badge">Win</span>' : ""}</li>${lineup("b")}</ul>
    </div>
    ${draftStrip(m, src, "bottom", true)}
  </article>`;
}

function keepContent(fields) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(fields)) {
    if (value == null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (url.href !== location.href) {
    history.replaceState(history.state, "", url);
    setRoutedAt(location.href);
  }
}

export async function renderWeek(src, back = 0) {
  const current = visitGuard();
  app.innerHTML = loading(src.kicker, "Content");
  let games, ad2l = null;
  try {
    games = await src.load();
    if (src.ad2l) ad2l = await src.data();
  } catch (e) { if (!current()) return; app.innerHTML = `${pageHead(src.kicker, "Content")}${errorBox(e)}`; return; }
  if (!current()) return;
  // AD2L games count toward their series' scheduled week, so a series played early or
  // late still lands in the right week. Anything without a scheduled series uses its date.
  // AD2L: the series still to play, at the top of the latest week.
  const next = ad2l ? await upNextHtml(src, ad2l) : "";
  if (!current()) return;
  const nextBlock = next ? `<h2 id="up-next">Up next</h2>${next}` : "";
  const weekOf = weekOfFn(ad2l);
  const cuts = src.ad2l ? laneCuts(games.filter(hasDetails)) : null;
  const tagCtx = tagContext(games);
  const weeks = [...new Set(games.map(weekOf))].sort((a, b) => b - a);
  // A league with nothing played since the group stage ended opens on week 9, the playoffs'
  // first week, with no series yet and the bracket.
  const regEnd = src.mini ? null : regularEndOf(ad2l);
  const postStart = ad2l && !src.all && regEnd != null ? weekStart(new Date((regEnd + 86400) * 1000)).getTime() : null;
  // (A finished league never gets that empty week.)
  if (weeks.length && postStart != null && !src.past && !weeks.some((w) => w >= postStart)) weeks.unshift(postStart + 7 * 864e5);
  if (!weeks.length) {
    app.innerHTML = `${pageHead(src.kicker, "Content")}${nextBlock}<div class="panel empty"><strong>No games yet</strong>${src.empty}</div>`;
    return;
  }
  const requested = new URLSearchParams(location.search);
  back = contentWeek(weeks, games, weekOf, requested, back);
  const start = new Date(weeks[back]);
  const end = new Date(start); end.setDate(end.getDate() + 6);
  const inWeek = games.filter((m) => weekOf(m) === weeks[back]).sort((a, b) => a.createdAt - b.createdAt);
  const base = `${src.root}/content`;
  const weekHref = (to) => `${base}?week=${weekKey(weeks[to])}`;
  const navBtn = (to, label, on) => on ? `<a class="week-btn" href="${weekHref(to)}">${label}</a>` : `<span class="week-btn off">${label}</span>`;
  // Every week with games, newest first (the latest on the left, week 1 at the end). Numbered
  // from the first week, so a week with no games shows up as a skipped number.
  const WEEK_MS = 7 * 864e5;
  const first = weeks[weeks.length - 1];
  const counts = new Map();
  for (const m of games) { const w = weekOf(m); counts.set(w, (counts.get(w) ?? 0) + 1); }
  const weekCols = Math.ceil(weeks.length / Math.ceil(weeks.length / 8));
  const picker = `<nav class="week-pick" aria-label="Weeks" style="--week-cols:${weekCols}">
    <div class="week-pick-label">Week</div>
    <div class="week-chips">${weeks.map((w, i) => {
      const n = Math.round((w - first) / WEEK_MS) + 1, c = counts.get(w) ?? 0;
      return `<a class="week-chip${i === back ? " on" : ""}" href="${weekHref(i)}" ${i === back ? 'aria-current="page"' : ""}
        title="Week of ${shortDate(new Date(w))} · ${c} game${c === 1 ? "" : "s"}">
        <span class="wn">${n}</span><span class="wd">${shortDate(new Date(w))}</span><span class="wc">${c}g</span></a>`;
    }).join("")}</div>
  </nav>`;

  // One series (AD2L) or game (scrims) per entry; the picker shows one at a time.
  let items;
  if (ad2l) {
    // Group games under their PlayOn series.
    const bySeries = new Map();
    for (const m of inWeek) {
      const key = m.series_id ?? seriesKey(m);
      if (!bySeries.has(key)) bySeries.set(key, []);
      bySeries.get(key).push(m);
    }
    const tname = Object.fromEntries(ad2l.teams.map((t) => [t.id, t.name]));
    // All divisions: each series chip wears its division's menu colour, named in the sub line.
    const tteam = src.all ? new Map(ad2l.teams.map((t) => [t.id, t])) : null;
    // Playoff series: each one's best-of (the grand final is Bo5), so a series still being played
    // names no winner. All Divisions has no one bracket: a playoff series there needs 3 wins.
    const roles = !src.all && ad2l.series.some(isPostseason) ? postseason(ad2l.teams, ad2l.series, fitRatings(ad2l.teams, ad2l.series), { split: !!DIVISIONS[src.key]?.views && !src.view }).roles : null;
    const unfinished = (s, sa, sb) => !!s && isPostseason(s) && !CONFIRMED_FINAL.includes(s.id) && Math.max(sa ?? 0, sb ?? 0) < Math.ceil((announcedRole(src.key, s)?.bestOf ?? roles?.get(s.id)?.bestOf ?? 5) / 2);
    items = [...bySeries.entries()].map(([sid, gs]) => {
      const s = ad2l.series.find((x) => x.id === sid);
      const winsOf = (id) => gs.filter((g) => (g.winner === "a" ? g.team_a_id : g.team_b_id) === id).length;
      // No PlayOn series yet (tiebreakers, playoff matches): the score so far, from the games.
      // An announced Bo1/Bo3 that nobody has won, with a game in the last 6 hours, is live.
      const [sa, sb] = s ? [s.home_score, s.away_score] : [winsOf(gs[0].team_a_id), winsOf(gs[0].team_b_id)];
      const role = !s && !src.all ? announcedRole(src.key, { id: sid }) : null;
      const live = !!role && Math.max(sa, sb) < Math.ceil(role.bestOf / 2) && Date.now() / 1000 - Math.max(...gs.map((g) => g.start_time ?? 0)) < 6 * 3600;
      const head = s
        ? `<span>${teamLink(src, tname[s.home], s.home)}</span> <span class="series-score">${s.home_score ?? "?"}–${s.away_score ?? "?"}</span> <span>${teamLink(src, tname[s.away], s.away)}</span>`
        : `${esc(gs[0].team_a)} <span class="series-score">${winsOf(gs[0].team_a_id)}–${winsOf(gs[0].team_b_id)}</span> ${esc(gs[0].team_b)}${live ? ' <span class="sp-live">Live</span>' : ""}`;
      const home = tteam?.get(s?.home ?? gs[0].team_a_id);
      return {
        id: seriesKey(gs[0]), lg: home?.league ?? null,
        a: s ? tname[s.home] ?? gs[0].team_a : gs[0].team_a, b: s ? tname[s.away] ?? gs[0].team_b : gs[0].team_b, sa, sb,
        win: sa == null || sb == null || sa === sb || unfinished(s, sa, sb) ? null : sa > sb ? "a" : "b",
        sub: `${home ? `${esc(home.division)} · ` : ""}${gs.length} game${gs.length === 1 ? "" : "s"}${live ? ' · <span class="sp-live">Live</span>' : ""}`,
        html: `<h2 class="series-head">${head}</h2>${gs.map((m, j) => gamePanel(m, src, `Game ${j + 1}`, cuts, tagCtx)).join("")}`,
      };
    });
  } else {
    items = inWeek.map((m) => ({ id: seriesKey(m), a: m.team_a, b: m.team_b, sa: m.score_a, sb: m.score_b, win: m.winner, sub: when(m.createdAt), html: gamePanel(m, src, when(m.createdAt), cuts, tagCtx) }));
  }
  const wanted = requested.get("series");
  const match = items.findIndex((item) => item.id === wanted);
  const active = Math.max(0, match);
  const unavailable = wanted && match < 0 ? "This series has no recorded games here yet."
    : !wanted && requested.has("week") && requested.get("week") !== weekKey(start) ? "That week isn't available here. Showing the latest week." : "";
  // A link without an explicit choice still leads to the latest games.
  if (back > 0 || requested.has("week") || wanted) {
    keepContent({ week: weekKey(start), series: match >= 0 ? wanted : null });
  }
  const noun = src.ad2l ? "series" : "game";
  const tabs = items.map((it, i) => `<button type="button" role="tab" id="sp-tab-${i}" aria-controls="sp-panel-${i}"
      data-series="${esc(it.id)}" aria-selected="${i === active}" tabindex="${i === active ? 0 : -1}" style="--i:${Math.min(i, 12)}"${it.lg ? ` data-lg="${it.lg}"` : ""}>
      <span class="sp-team${it.win === "a" ? " w" : ""}" title="${esc(it.a)}">${esc(it.a)}</span><span class="sp-score${it.win === "a" ? " w" : ""}">${it.sa ?? "?"}</span>
      <span class="sp-team${it.win === "b" ? " w" : ""}" title="${esc(it.b)}">${esc(it.b)}</span><span class="sp-score${it.win === "b" ? " w" : ""}">${it.sb ?? "?"}</span>
      <span class="sp-sub">${it.sub}</span>
    </button>`).join("");
  const panels = items.map((it, i) => {
    const next = items[i + 1];
    return `<section class="series" role="tabpanel" id="sp-panel-${i}" aria-labelledby="sp-tab-${i}"${i === active ? "" : " hidden"}>
      ${it.html}
      ${next ? `<button type="button" class="sp-next" data-go="${i + 1}">Next ${noun}: ${esc(next.a)} vs ${esc(next.b)} →</button>` : ""}
    </section>`;
  }).join("");
  const body = `<div class="sp-tabs reveal" role="tablist" aria-label="${src.ad2l ? "Series" : "Games"} this week">${tabs}</div>${panels}`;

  // Highlights only from games with details (private scrims are results only).
  const detailed = inWeek.filter(hasDetails);
  const hl = detailed.length ? weekHighlights(detailed, src, games) : [];
  // Map play of the week (games with replay data): most wards, stacks and dewards in one game.
  const mapped = detailed.flatMap((m) => m.players.filter(hasMapStats).map((p) => ({ m, p })));
  if (mapped.length) {
    const top = (f) => mapped.reduce((a, b) => (f(b.p) > f(a.p) ? b : a));
    const vsTxt = (m) => `${esc(m.team_a)} vs ${esc(m.team_b)}`;
    const w = top((p) => p.obs_placed + p.sen_placed), st = top((p) => p.camps_stacked), dw = top((p) => p.obs_killed + p.sen_killed);
    hl.push(["Most wards", `${w.p.obs_placed + w.p.sen_placed}`, `<b>${playerLink(src, w.p)}</b> · ${w.p.obs_placed} obs, ${w.p.sen_placed} sentries · ${vsTxt(w.m)}`, w.p.hero]);
    hl.push(["Most stacks", `${st.p.camps_stacked}`, `<b>${playerLink(src, st.p)}</b> · ${heroLink(src, st.p.hero)} · ${vsTxt(st.m)}`, st.p.hero]);
    hl.push(["Most dewards", `${dw.p.obs_killed + dw.p.sen_killed}`, `<b>${playerLink(src, dw.p)}</b> · ${dw.p.obs_killed} obs, ${dw.p.sen_killed} sentries · ${vsTxt(dw.m)}`, dw.p.hero]);
  }
  // Combat of the week (parsed replays): longest streak, rampages, biggest hit, top APM, aegis
  // steals and the most paused game.
  const fought = detailed.flatMap((m) => m.players.map((p, i) => ({ m, p, i })).filter(({ p }) => hasCombat(p)));
  if (fought.length) {
    const vsTxt = (m) => `${esc(m.team_a)} vs ${esc(m.team_b)}`;
    const streak = fought.map((x) => ({ ...x, n: bestStreakOf(x.m, x.i) })).sort((a, b) => b.n - a.n)[0];
    if (streak.n >= 3) hl.push(["Longest streak", `<a href="${src.link(streak.m)}">${streak.n}</a>`, `${esc(streakName(streak.n))} · <b>${playerLink(src, streak.p)}</b> · ${heroLink(src, streak.p.hero)} · ${vsTxt(streak.m)}`, streak.p.hero, "best_streak"]);
    const ramp = fought.filter((x) => x.p.multi?.[3]);
    if (ramp.length) hl.push(["Rampages", String(ramp.reduce((a, x) => a + x.p.multi[3], 0)),
      ramp.map((x) => `<b>${playerLink(src, x.p)}</b> · ${heroLink(src, x.p.hero)} · ${vsTxt(x.m)}`).join("<br>"), ramp[0].p.hero, "rampages"]);
    const hit = fought.filter((x) => x.p.max_hit).sort((a, b) => b.p.max_hit[0] - a.p.max_hit[0])[0];
    if (hit) hl.push(["Biggest hit", fmt(hit.p.max_hit[0]), `<b>${playerLink(src, hit.p)}</b> · ${esc(hitText(hit.p.max_hit))} · ${vsTxt(hit.m)}`, hit.p.hero, "max_hit"]);
    const apm = fought.filter((x) => x.p.apm != null).sort((a, b) => b.p.apm - a.p.apm)[0];
    if (apm) hl.push(["Highest APM", String(apm.p.apm), `<b>${playerLink(src, apm.p)}</b> · ${heroLink(src, apm.p.hero)} · ${vsTxt(apm.m)}`, apm.p.hero, "apm"]);
  }
  const fbs = detailed.map((m) => ({ m, fb: fbOf(m) })).filter((x) => x.fb).sort((a, b) => a.fb.t - b.fb.t);
  if (fbs.length) {
    const { m, fb } = fbs[0], p = m.players[fb.i], v = fb.victim != null ? m.players[fb.victim] : null;
    hl.push(["Fastest first blood", `<a href="${src.link(m)}">${clock(fb.t)}</a>`, `<b>${playerLink(src, p)}</b> · ${heroLink(src, p.hero)}${v ? ` on ${heroLink(src, v.hero)}` : ""} · ${esc(m.team_a)} vs ${esc(m.team_b)}${fb.t < 0 ? " · before the horn" : ""}`, p.hero, "first_blood"]);
  }
  const steals = detailed.flatMap((m) => (m.objectives ?? []).filter((o) => o.type === "aegis_stolen").map((o) => ({ m, o })));
  if (steals.length) hl.push(["Aegis stolen", String(steals.length), steals.map(({ m, o }) => `${esc(o.side === "a" ? m.team_a : m.team_b)} at ${clock(o.time)} · <a href="${src.link(m)}">${esc(m.team_a)} vs ${esc(m.team_b)}</a>`).join("<br>"), null, "aegis_steals"]);
  const paused = detailed.map((m) => ({ m, z: pausesOf(m) })).filter((x) => x.z?.n).sort((a, b) => b.z.total - a.z.total)[0];
  if (paused) hl.push(["Most paused", dur(paused.z.total), `${paused.z.n} pause${paused.z.n === 1 ? "" : "s"} · <a href="${src.link(paused.m)}">${esc(paused.m.team_a)} vs ${esc(paused.m.team_b)}</a>`, null, "pauses"]);
  // Biggest comeback of the week (games with a gold timeline).
  const swung = detailed.filter(hasTimeline).map((m) => ({ m, s: swings(m) })).sort((a, b) => b.s.thrown - a.s.thrown)[0];
  if (swung && swung.s.thrown >= 1000) {
    const { m, s } = swung;
    const winner = m.winner === "a" ? m.team_a : m.team_b, loser = m.winner === "a" ? m.team_b : m.team_a;
    hl.push(["Biggest comeback", `<a href="${src.link(m)}">${kg(s.thrown)}</a>`,
      `${teamLink(src, winner, m.winner === "a" ? m.team_a_id : m.team_b_id)} came back after ${teamLink(src, loser, m.winner === "a" ? m.team_b_id : m.team_a_id)} led by ${kg(s.thrown)} at ${s.thrown_minute}'`, null, "biggest_comeback"]);
  }
  // From week 8 (the first postseason week) on: the playoffs so far.
  const showBracket = !!ad2l && !src.all && regEnd != null && weeks[back] >= postStart;
  const prow = showBracket ? postseasonRows(src.key, ad2l, postseason(ad2l.teams, ad2l.series, fitRatings(ad2l.teams, ad2l.series), { split: !!DIVISIONS[src.key]?.views && !src.view }).roles) : [];
  // In the installed app: a row of jumps to the page's sections (wireAppContent).
  const appJumps = document.documentElement.classList.contains("app-mode") ? `<nav class="app-jumps" aria-label="Jump to">${[
    items.length && ["series", src.ad2l ? "Series" : "Games"], showBracket && prow.length && ["playoffs", "Playoffs"], showBracket && !bracketLost(ad2l.series) && ["bracket", "Bracket"],
    back === 0 && next && ["next", "Up next"], hl.length && ["highlights", "Highlights"],
  ].filter(Boolean).map(([k, label]) => `<button type="button" data-jump="${k}">${label}</button>`).join("")}</nav>` : "";
  app.innerHTML = `
    <div class="week-top">
      ${pageHead(src.kicker, "Content", `Week of ${shortDate(start)} – ${shortDate(end)} · ${inWeek.length} game${inWeek.length === 1 ? "" : "s"}${src.ad2l ? " · drafts in pick/ban order" : ""}`)}
      <div class="week-right">
        ${picker}
        <div class="week-nav">${navBtn(back - 1, "← Later week", back > 0)}${navBtn(back + 1, "Earlier week →", back < weeks.length - 1)}</div>
      </div>
    </div>
    ${unavailable ? `<p role="status" class="table-note keep">${unavailable}${next && !back ? ' <button type="button" class="link-btn" data-jump-next>Up next</button>' : ""}</p>` : ""}
    ${appJumps}
    ${items.length ? `<h2 id="wk-series">${src.ad2l ? "Series" : "Games"} <span class="h-note">${items.length} this week · pick one</span></h2>
    ${body}` : `<div class="panel empty"><strong>No games this week yet</strong>PlayOn hasn't posted these series.</div>`}
    ${showBracket ? playoffsHtml(src, ad2l, prow) : ""}
    ${back === 0 ? nextBlock : ""}
    ${hl.length ? `<h2 id="wk-highlights">Highlights</h2>
    <div class="cards reveal">${hl.map(([k, v, s, hero, tip], i) => `<div class="card hl" style="--i:${i}">${hero ? portrait(hero, "card-hero") : ""}<div class="k">${k}${info(tip)}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join("")}</div>` : ""}`;
  wireSeriesTabs(weekKey(start));
  app.querySelector("[data-jump-next]")?.addEventListener("click", () => app.querySelector("#up-next")?.scrollIntoView({ block: "start" }));
  const bracket = showBracket ? mountBracket(src, ad2l, prow).catch((e) => console.warn(e)) : null;
  if (appJumps || requested.has("section")) wireAppContent(bracket, !!appJumps);
  if (subtabsMoved()) sideBar([{ label: "Weeks", el: app.querySelector(".week-pick") }], () => `Week ${app.querySelector(".week-chip.on .wn")?.textContent ?? ""}`);
}

function playoffsHtml(src, d, rows) {
  const name = Object.fromEntries(d.teams.map((t) => [t.id, t.name]));
  const link = (id) => (name[id] ? teamLink(src, name[id], id) : "TBD");
  const when = (t) => new Date(t * 1000).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const li = (r) => {
    const live = r.live;
    const status = r.done ? "Final" : live ? '<span class="sp-live">Live</span>' : r.played ? "In progress" : r.when ? `Yet to play · ${when(r.when)}` : "Yet to play";
    const win = r.done ? (r.sa > r.sb ? r.home : r.away) : null;
    return `<li class="po-row"><span class="po-round">${esc(r.label)}${r.bestOf > 1 ? ` · Bo${r.bestOf}` : ""}</span>
      <span class="po-teams"><b class="${win === r.home ? "w" : ""}">${link(r.home)}</b> <span class="series-score">${r.played ? `${r.sa}–${r.sb}` : "v"}</span> <b class="${win === r.away ? "w" : ""}">${link(r.away)}</b></span>
      <span class="po-status">${status}</span></li>`;
  };
  return `${rows.length ? `<h2 id="wk-playoffs">Playoffs <span class="h-note">played and still to play</span></h2><ul class="po-rows">${rows.map(li).join("")}</ul>
    <p class="table-note">Series PlayOn hasn't posted yet are counted from their games.</p>` : ""}
    ${bracketLost(d.series) ? "" : `<section class="wkb-box" id="wk-bracket-box"><h2>Bracket <span class="h-note">results so far, no picks</span></h2><p class="table-note po-maybe-note">A dashed box marks a match whose teams could still change.</p><div id="wk-bracket"></div></section>`}`;
}

// The bracket from Predictions with only what has happened in it (parts/playoffs.js).
async function mountBracket(src, d, rows) {
  const current = visitGuard();
  const { mountResultsBracket } = await import("../parts/playoffs.js");
  if (!current()) return;
  const box = document.getElementById("wk-bracket");
  if (box) await mountResultsBracket(box, src, d, rows);
}

// The installed app: the jump row scrolls to a section and puts it in the address (?section=, its own
// name: core.js goToSection reads and removes ?at= for site search), so a copied link opens there,
// reloads included. The week picker is one sideways row with the open week in view; arrow keys move
// between weeks. The bracket gets Earlier / Later round buttons that move its own sideways scroller
// one column at a time.
const JUMP_TO = { series: "#wk-series", playoffs: "#wk-playoffs", bracket: "#wk-bracket-box", next: "#up-next", highlights: "#wk-highlights" };
function wireAppContent(bracket, inApp) {
  const current = visitGuard();
  const go = (key, { smooth = true } = {}) => {
    if (!current()) return false;
    const el = app.querySelector(JUMP_TO[key]);
    if (!el) return false;
    const head = document.querySelector(".top")?.offsetHeight ?? 0;
    scrollTo({ top: scrollY + el.getBoundingClientRect().top - head - 10, behavior: smooth ? "smooth" : "auto" });
    return true;
  };
  app.querySelector(".app-jumps")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-jump]");
    if (!b) return;
    go(b.dataset.jump);
    keepContent({ section: b.dataset.jump });
  });
  weekRow();
  const want = new URLSearchParams(location.search).get("section");
  const section = want != null && Object.hasOwn(JUMP_TO, want) ? want : null;
  // Scrolled now, and again once the bracket has drawn, since it pushes later sections down.
  if (section) requestAnimationFrame(() => go(section, { smooth: false }));
  bracket?.then(() => {
    if (!current()) return;
    if (inApp) roundButtons();
    if (section && new URLSearchParams(location.search).get("section") === section) requestAnimationFrame(() => go(section, { smooth: false }));
  });
}
function weekRow() {
  const row = app.querySelector(".week-chips");
  if (!row) return;
  const chips = [...row.querySelectorAll(".week-chip")];
  const on = row.querySelector(".week-chip.on");
  // Only the row scrolls (scrollIntoView would move the page too).
  if (on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  row.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], i = chips.indexOf(document.activeElement);
    if (!step || i < 0) return;
    e.preventDefault();
    chips[Math.max(0, Math.min(chips.length - 1, i + step))].focus();
  });
}
function roundButtons() {
  const box = app.querySelector("#wk-bracket"), wrap = box?.querySelector(".po-br-wrap");
  const weeks = wrap ? [...wrap.querySelectorAll(".po-wk")] : [];
  if (weeks.length < 2 || box.querySelector(".app-rounds")) return;
  const nav = document.createElement("div");
  nav.className = "app-rounds";
  nav.innerHTML = `<button type="button" data-step="-1" aria-label="Earlier round">‹</button><span aria-live="polite"></span><button type="button" data-step="1" aria-label="Later round">›</button>`;
  const x = (wk) => wrap.scrollLeft + wk.getBoundingClientRect().left - wrap.getBoundingClientRect().left;
  const current = () => { let i = 0; weeks.forEach((wk, j) => { if (x(wk) - 12 <= wrap.scrollLeft) i = j; }); return i; };
  const label = () => {
    const i = current();
    nav.querySelector("span").textContent = weeks[i].firstChild?.textContent?.trim() || weeks[i].textContent.trim();
    nav.querySelector('[data-step="-1"]').disabled = wrap.scrollLeft <= 2;
    nav.querySelector('[data-step="1"]').disabled = wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 2;
  };
  nav.addEventListener("click", (e) => {
    const b = e.target.closest("[data-step]");
    if (!b) return;
    const i = Math.max(0, Math.min(weeks.length - 1, current() + Number(b.dataset.step)));
    wrap.scrollTo({ left: i === 0 ? 0 : x(weeks[i]) - 12, behavior: "smooth" });
  });
  const active = visitGuard();
  wrap.scrollLeft = history.state?.roundX ?? 0;
  // Safari limits how often replaceState can run. Save once scrolling
  // settles, or immediately before a bracket link opens another page.
  let timer;
  const save = () => {
    clearTimeout(timer);
    if (active() && history.state?.roundX !== wrap.scrollLeft) {
      history.replaceState({ ...history.state, roundX: wrap.scrollLeft }, "");
    }
  };
  wrap.addEventListener("click", save, true);
  wrap.addEventListener("scroll", () => {
    clearTimeout(timer);
    timer = setTimeout(save, 120);
    requestAnimationFrame(label);
  }, { passive: true });
  box.prepend(nav);
  label();
}

// Weekly page: one series panel at a time. Arrow keys move between tabs; the "Next series"
// button at the bottom of a panel opens the next one and brings the picker back into view.
function wireSeriesTabs(week) {
  const bar = app.querySelector(".sp-tabs");
  if (!bar) return;
  const btns = [...bar.querySelectorAll("[role=tab]")];
  const reveal = (b) => {
    if (b.offsetLeft < bar.scrollLeft || b.offsetLeft + b.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = b.offsetLeft - 16;
  };
  const selected = btns.find((b) => b.getAttribute("aria-selected") === "true");
  if (selected) reveal(selected);
  const pick = (b, { focus = false, scroll = false } = {}) => {
    keepContent({ week, series: b.dataset.series, section: "series" });
    for (const x of btns) {
      const on = x === b;
      x.setAttribute("aria-selected", String(on));
      x.tabIndex = on ? 0 : -1;
      document.getElementById(x.getAttribute("aria-controls")).hidden = !on;
    }
    if (focus) b.focus({ preventScroll: true });
    reveal(b);
    const head = document.querySelector(".top")?.offsetHeight ?? 0, top = bar.getBoundingClientRect().top;
    if (scroll || top < head) scrollTo({ top: scrollY + top - head - 12 });
  };
  bar.addEventListener("click", (e) => { const b = e.target.closest("[role=tab]"); if (b) pick(b); });
  bar.addEventListener("keydown", (e) => {
    const i = btns.indexOf(document.activeElement), step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (i < 0 || !step) return;
    e.preventDefault();
    pick(btns[(i + step + btns.length) % btns.length], { focus: true });
  });
  for (const n of app.querySelectorAll(".sp-next")) n.addEventListener("click", () => pick(btns[Number(n.dataset.go)], { scroll: true }));
}

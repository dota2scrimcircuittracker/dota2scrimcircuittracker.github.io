// Player page.
import { visitGuard } from "../lib/visit.js";
import { playerHistory, hasDetails, draftSlotRecord, compareLines } from "../lib/stats.js";
import { tierList, gameRatings, rankLabel, playerTier } from "../lib/tiers.js";
import { otherLeagueGames } from "../parts/combined.js";
import { byPlayer } from "../lib/timeline.js";
import { wireCharts } from "../lib/charts.js";
import { collectWards, wireWardMaps } from "../lib/wardmap.js";
import { playerDeathsHtml, wireDeathMaps } from "../lib/deathmap.js";
import { towerSummaryHtml, wireTowerMaps } from "../lib/towermap.js";
import { info } from "../lib/glossary.js";
import { app, pageHead, floorOf, teamLink, profileLinks, esc, pct, fmt, dec, portrait, playerTabs, mapCard, wardView, crumbs, wirePlayerTabs, wireMapCards, sortableTable, when, heroLink, heroHref, playerHref, SOURCES, here, navigate } from "../core.js";
import { pageTabs, PLAYER_TABS } from "../lib/pagetabs.js";
import { gameAnalysisHtml, wireGameAnalysis } from "../parts/analysis.js";
import { combatTabHtml, fbCell, fbRole } from "../parts/combat.js";
import { draftSlotHtml, rateOf } from "../parts/draft.js";
import { playerItemsHtml, wireItemHeroes } from "../parts/items.js";
import { loading, errorBox, laneCutsOf, lanesPageHtml } from "../parts/lanes.js";
import { statRows, heroRanks, statRanksHtml, heroRanksHtml, pubSection, pubPrepHtml, allTimeSection, overallStats, overallHeroes, plusHeroesHtml } from "../parts/ranks.js";
import { tierRef, tierBreakdown } from "../parts/tiers.js";
import { compareHtml, wireCompare } from "../parts/compare.js";
import { radarSvg, roleScores } from "../parts/radar.js";
import { tagContext, gameTags, tagsHtml, tagCells } from "../lib/gametags.js";
import { mountProfileCollection, mountProfileFeed } from '../parts/collection.js';
import { mountProfileAchievements } from '../parts/achievements.js';
import { mountProfileTickets } from '../parts/profile-tickets.js';
import { mountTrophyCase } from '../parts/trophies.js';
import { mountGiftPanel } from '../parts/pack-gifts.js';
import { mountFreeAgentStatus } from '../parts/free-agent-status.js';
import { plusSlot, startPlusLevels } from "../lib/hero-levels.js";

// ---------- Player page ----------

// Player page tier breakdown: a modal over the page. The page can't scroll while it's open
// (the dialog's own body scrolls); Escape, the ×, a click on the backdrop or leaving the page
// closes it.
function wireTierModal() {
  const dlg = document.getElementById("tier-modal"), open = document.getElementById("tier-open");
  if (!dlg || !open) return;
  // The lock follows the dialog's `open` attribute, however it closes (the close event can
  // wait for a repaint, so it isn't relied on).
  const lock = () => document.documentElement.classList.toggle("modal-open", dlg.open);
  new MutationObserver(lock).observe(dlg, { attributes: true, attributeFilter: ["open"] });
  open.onclick = () => { dlg.showModal(); dlg.querySelector(".tm-body").scrollTop = 0; };
  document.querySelectorAll("[data-open-tier]").forEach((b) => (b.onclick = open.onclick));
  dlg.querySelector(".tm-close").onclick = () => dlg.close();
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.querySelectorAll("a[href^='#']").forEach((a) => a.addEventListener("click", () => dlg.close()));
}
window.addEventListener("hashchange", () => document.documentElement.classList.remove("modal-open"));

// A dropdown in the header. wireMenus closes an open one on a click elsewhere or Escape.
const menu = (cls, label, body) => `<details class="pp-menu ${cls}"><summary>${label}</summary><div class="pp-menu-box">${body}</div></details>`;
function wireMenus(app) {
  const row = app.querySelector(".pp-menus");
  if (!row) return;
  const close = (except) => row.querySelectorAll("details[open]").forEach((d) => { if (d !== except) d.open = false; });
  const outside = (e) => { if (!row.isConnected) return document.removeEventListener("click", outside); close(e.target.closest?.(".pp-menu")); };
  document.addEventListener("click", outside);
  row.addEventListener("keydown", (e) => { const d = e.key === "Escape" && row.querySelector("details[open]"); if (d) { d.open = false; d.querySelector("summary").focus(); } });
}

export async function renderPlayer(src, key) {
  const current = visitGuard();
  app.innerHTML = loading(src.kicker, "Player");
  let matches;
  try { matches = await src.load(); if (src.ad2l) await src.data(); } catch (e) { if (!current()) return; app.innerHTML = `${pageHead(src.kicker, "Player")}${errorBox(e)}`; return; }
  if (!current()) return;
  // All leagues (the default on an AD2L profile): their games in the other S48 divisions, the
  // minis and past seasons join this league's (parts/combined.js). ?leagues=this shows this league only.
  // `matches` stays this league's: ranks, the tier list and comparisons are against its field.
  const other = src.ad2l && !src.all && /^\d+$/.test(key) ? await otherLeagueGames(src.key, key).catch(() => null) : null;
  if (!current()) return;
  const leagueOnly = new URLSearchParams(location.search).get("leagues") === "this";
  const combined = !!other?.matches.length && !leagueOnly;
  const mine = combined ? [...matches, ...other.matches] : matches;
  // A game from another league opens there.
  const leagueOf = new Map((other?.matches ?? []).map((m) => [String(m.id), m.league]));
  const sourceFor = (m) => SOURCES[m.league ?? leagueOf.get(String(m.id))] ?? src;
  const gsrc = combined ? { ...src, sourceFor, link: (m) => sourceFor(m).link(m) } : src;
  const h = playerHistory(mine, key);
  const back = `<div class="kicker" style="margin-bottom:16px"><a href="${src.root}/players">← All players</a></div>`;
  const roster = src.ad2l ? src.cache().teams.flatMap((t) => t.players.map((p) => ({ ...p, team: t }))).find((p) => String(p.account_id) === key) : null;
  // No games here: a Steam player on no roster gets their scout report instead (parts/scouted.js).
  if (!h && !roster && !other?.matches.length && /^\d+$/.test(key)) {
    const { renderScoutedPlayer } = await import("../parts/scouted.js");
    if (!current()) return;
    if (await renderScoutedPlayer(src, key).catch(() => false)) return;
    if (!current()) return;
  }
  if (!h) {
    const name = roster?.name || `Player ${key}`;
    const career = other?.leagues?.map(({ name, league, matches }) =>
      `<a class="week-btn" href="${SOURCES[league].root}/player/${encodeURIComponent(key)}?leagues=this&amp;tab=games">${esc(name)} · ${matches.length} games</a>`).join("");
    app.innerHTML = `${back}${pageHead(src.kicker, esc(name))}
      <div class="panel empty"><strong>${roster ? `${roster.captain ? "Captain" : "Roster"} · ${teamLink(src, roster.team.name, roster.team.id)}` : "No appearances here"}</strong>
        No games recorded for this player in ${esc(src.division ?? "this league")}.
        <div class="nf-links">${roster ? `<a class="week-btn" href="${src.root}/teams/${roster.team.id}?tab=roster">Team roster</a>` : ""}
          ${src.mini ? `<a class="week-btn" href="${src.root}/draft?tab=board">Draft board</a>` : ""}
          ${career || ""}</div>
      </div>`;
    return;
  }
  const s = h.summary;

  // Tier-list line, if they have enough games.
  const detailed = matches.filter(hasDetails), model = await tierRef(src);
  const laneCuts_ = await laneCutsOf(src);
  if (!current()) return;
  const tl = tierList(detailed, { model, minGames: floorOf(src) });
  const rows = statRows(detailed), ratings = heroRanks(detailed, model);
  const gameRated = h.games.map((g) => gameRatings(g.m, detailed, { model }));
  const leagueTier = tl.tiers.flatMap(({ tier, players }) => players.map((p) => ({ ...p, tier }))).find((p) => p.key === key);
  // All leagues: one rating over every game, rated against this league's field; mini games count
  // for less (their `weight`), so the tier list's letter (this league only) can differ.
  const allTier = combined ? playerTier(mine.filter(hasDetails), key, { model, minGames: floorOf(src), podium: leagueTier?.podium ?? null }) : null;
  const tierOf = combined ? (allTier?.tier ? allTier : null) : leagueTier;
  const rank = rankLabel(roster?.rank_tier ?? tierOf?.rank_tier);
  // Their team here: the roster's, else the one they played for most in this league.
  const home = playerHistory(matches, key)?.summary;
  const teamName = roster?.team.name ?? home?.team ?? (combined ? null : s.team);
  const sub = [
    teamName ? `${teamLink(src, teamName, roster?.team.id ?? null)}${!roster && home?.standin ? " · stand-in" : ""}` : "",
    roster?.captain ? "Captain" : "",
    rank ? esc(rank) : "",
  ].filter(Boolean).join(" · ");
  const links = src.ad2l ? profileLinks(key, roster?.playon_id, "") : "";

  const cards = [
    ["Record", `${s.wins}–${s.games - s.wins}`, `${pct(s.win_rate)} win rate · ${s.games} game${s.games === 1 ? "" : "s"}`],
    ["KDA", s.kda.toFixed(2), `${(s.kills / s.games).toFixed(1)} / ${(s.deaths / s.games).toFixed(1)} / ${(s.assists / s.games).toFixed(1)} per game`, "kda"],
    ["GPM", fmt(s.avg_gpm), `${fmt(s.avg_xpm)} XPM`, "avg_gpm"],
    ["Damage / min", fmt(s.dmg_per_min), `${fmt(s.dmg_per_1k_nw)} per 1k net worth`, "dmg_per_min"],
    ["Kill participation", pct(s.avg_kp), "average per game", "avg_kp"],
    // Building damage: per game, and their share of what their team did to buildings in those games.
    (() => {
      const gs = h.games.filter((g) => g.p.tower_damage != null);
      if (!gs.length) return ["Building damage", "—", "not recorded in these games", "building_dmg"];
      const mine = gs.reduce((a, g) => a + g.p.tower_damage, 0);
      const team = gs.reduce((a, g) => a + g.m.players.filter((q) => q.team === g.p.team).reduce((b, q) => b + (q.tower_damage ?? 0), 0), 0);
      return ["Building damage", fmt(Math.round(mine / gs.length)), `per game · ${team ? pct(mine / team) : "—"} of their team's`, "building_dmg"];
    })(),
    ...(s.map_games ? [
      ["Vision", `${dec(s.obs_pg)} / ${dec(s.sen_pg)} / ${dec(s.dewards_pg)}`, "observers / sentries placed / enemy wards killed per game", "vision"],
      ["Stacks", dec(s.stacks_pg), "camps stacked per game", "stacks_pg"],
      ["Creeps", `${Math.round(s.lane_pg)} / ${Math.round(s.neutral_pg)}`, `lane / neutral per game · ${pct(s.neutral_share)} neutral`, "creeps"],
    ] : []),
  ];
  const vsOf = ({ m, p }) => (p.team === "a" ? { name: m.team_b, id: m.team_b_id } : { name: m.team_a, id: m.team_a_id });
  const bestCard = (label, g, value, i) => `<a class="card hl best-game" style="--i:${i}" href="${gsrc.link(g.m)}" title="Open the game">${portrait(g.p.hero, "card-hero")}${plusSlot(g.p.account_id, g.p.hero, g.m.start_time)}
    <div class="k">Best game · ${label}</div><div class="v">${value}</div>
    <div class="s">${esc(g.p.hero)} · vs ${esc(vsOf(g).name)} · ${g.won ? "Won" : "Lost"}</div></a>`;

  // Tier profile: the radar of their main-role stats, first in the cards (two rows tall).
  const mainStats = tierOf?.roles?.[0]?.stats ?? [];
  const radar = mainStats.length >= 3 ? `<button type="button" class="card radar-card t-${tierOf.tier}" data-open-tier title="Open the tier breakdown">
      <div class="k">Tier profile · 0–100 <span class="rc-go" aria-hidden="true">↗</span></div>
      ${radarSvg([{ name: s.name, cls: "rc-shape", scores: roleScores(tierOf) }], mainStats.map((x) => x.metric), `${s.name}'s tier stats, 0 to 100`)}</button>` : "";
  const tabs = playerTabs(pageTabs(PLAYER_TABS, src, [
      ["stats", `<div class="cards player-cards reveal${radar ? " has-radar" : ""}" style="--cols:${Math.ceil((cards.length + 3) / 2)}">${radar}${cards.map(([k, v, t, tip], i) => `<div class="card" style="--i:${i}"><div class="k">${k}${info(tip)}</div><div class="v">${v}</div><div class="s">${t}</div></div>`).join("")}
          ${bestCard("Most damage", h.best.damage, fmt(h.best.damage.p.hero_damage), cards.length)}
          ${bestCard("Best KDA", h.best.kda, `${h.best.kda.p.kills}/${h.best.kda.p.deaths}/${h.best.kda.p.assists}`, cards.length + 1)}
          ${bestCard("Top GPM", h.best.gpm, fmt(h.best.gpm.p.gpm), cards.length + 2)}
        </div>
        <div id="stat-ranks-box" data-key="${esc(key)}">${statRanksHtml(src, key, rows, null)}</div>
        <h2 id="game-analysis">Game analysis${info("game_analysis")}</h2>
        <div id="game-box" data-key="${esc(key)}">${gameAnalysisHtml(gsrc, "player", h.games, 0, gameRated)}</div>`],
      ["compare", compareHtml(key)],
      ["heroes", `<div id="hero-ranks-box" data-key="${esc(key)}">${heroRanksHtml(src, key, h, ratings, null)}</div>
        ${src.ad2l ? `<div id="plus-box" data-key="${esc(key)}"></div>` : ""}
        ${draftSlotHtml(draftSlotRecord(mine, byPlayer(key)), gsrc, s.name, rateOf(h.games, gameRated))}
        ${src.ad2l ? `<details class="how pubs-fold"><summary>Pubs and other leagues</summary>
          ${pubSection(src, key)}${pubPrepHtml(src, key, h.games)}<div id="alltime-box" data-key="${esc(key)}"></div></details>` : ""}`],
      ["combat", combatTabHtml(gsrc, mine, byPlayer(key), s.name)],
      ["lanes", lanesPageHtml(gsrc, mine, byPlayer(key), laneCuts_, { name: s.name })],
      ["items", playerItemsHtml(gsrc, mine, h.games)],
      ["map", mapCard([
        ["wards", "Wards", "ward_map", wardView(collectWards(mine, byPlayer(key)), s.name)],
        ["deaths", "Deaths", "player_deaths", playerDeathsHtml(mine, byPlayer(key), { name: s.name })],
        ["towers", "Towers", "player_towers", towerSummaryHtml(mine, byPlayer(key), { name: s.name })],
      ])],
      ["games", `<h2>Every game</h2><p class="table-note">Analyze opens a game in depth on the Stats tab.</p>
        <div id="t"></div>
`],
      // Their Feed posts, loaded when the tab opens (parts/collection.js mountProfileFeed).
      ["feed", /^\d+$/.test(key) ? `<div class="profile-feed-box"></div>` : ""],
      // Achievements and their reward packs, loaded when the tab opens (parts/achievements.js).
      ["achievements", /^\d+$/.test(key) ? `<div class="profile-ach-box"></div>` : ""],
      // Their season Wrapped (pages/wrapped.js): the tab shows once there is one to show.
      ["wrapped", src.ad2l && /^\d+$/.test(key) ? `<div class="profile-wrapped-box"></div>` : ""],
  ]));

  // Which games count, in a dropdown: All leagues (default) or this league only, then every league
  // they've played in, newest first, each opening their page there, with what its games count for
  // in the tier. Shown when they've played elsewhere.
  const scopeMenu = other?.leagues.length ? (() => {
    const pick = (on, leagues, label, sub) => `<button type="button" class="pm-pick" data-scope-value="${leagues ?? ""}" aria-pressed="${on}"><b>${label}</b><small>${sub}</small></button>`;
    const last = (ms) => Math.max(0, ...ms.map((m) => +(m.createdAt ?? 0)));
    const home_ = { name: src.division, n: home?.games ?? 0, at: last(matches.filter((m) => m.players?.some(byPlayer(key)))) };
    const all = [...(home_.n ? [home_] : []), ...other.leagues.map((l) => ({ name: l.name, league: l.league, n: l.matches.length, weight: l.past ? l.weight : null, at: last(l.matches) }))].sort((a, b) => b.at - a.at);
    const row = (l) => { const t = `<span>${esc(l.name)}</span><small>${l.n} game${l.n === 1 ? "" : "s"}${l.weight != null ? ` · ×${l.weight.toFixed(2)}` : ""}</small>`;
      return `<li>${l.league ? `<a href="${playerHref(SOURCES[l.league], key)}?leagues=this">${t}</a>` : `<div aria-current="page">${t}</div>`}</li>`; };
    return menu("pp-scope", combined ? "All leagues" : `${esc(src.division)} only`, `
      <div role="group" aria-label="Which games count">${pick(combined, null, "All leagues", "Every game below")}${pick(!combined, "this", `${esc(src.division)} only`, "As on the tier list")}</div>
      <h4>Their leagues</h4><ul>${all.map(row).join("")}</ul>
      <p>× is how much each older game counts in the all-leagues tier. The tier list ranks ${esc(src.division)} games only.</p>`);
  })() : "";
  const linksMenu = links ? menu("pp-links", "Profiles", links) : "";

  // The header: who they are on the left (name, tier, followers; team line; free agent status),
  // two dropdowns on the right (which games count, their pages elsewhere), then the trophy case and
  // the tabs on their own rows. On narrow screens the dropdowns drop under the left.
  // In the app, the header becomes a profile (parts/app-profile.js): their picture, three counts,
  // their most played heroes as rings, and buttons for two of the tabs.
  const appProfile = { kind: "player", scope: combined ? "All leagues" : src.division, account: /^\d+$/.test(key) ? key : null, hero: h.heroes[0]?.hero ?? null,
    stats: [[String(s.games), s.games === 1 ? "Game" : "Games"], [pct(s.win_rate), "Win rate"], [s.kda.toFixed(2), "KDA"]],
    ringsLabel: "Most played heroes",
    rings: h.heroes.slice(0, 12).map((x) => ({ hero: x.hero, label: x.hero, sub: `${x.wins}–${x.games - x.wins}`, href: heroHref(src, x.hero) })),
    actions: [["compare", "Compare"]] };
  app.innerHTML = `
    <header class="page-head pp-head reveal" data-app="${esc(JSON.stringify(appProfile))}">
      <div class="kicker" style="--i:0">${crumbs(src, ["Players", `${src.root}/players`], s.name)}</div>
      <div class="pp-row pp-player" style="--i:1">
        <div class="pp-id">
        <h1><span class="h1-name">${esc(s.name)}</span>${tierOf ? `<button type="button" class="tier-badge t-${tierOf.tier}" id="tier-open" aria-haspopup="dialog"
          aria-label="${tierOf.tier} tier, rating ${tierOf.rating}. Open the breakdown" title="${tierOf.tier} tier · ${tierOf.rating} rating · click for the breakdown">
          <span class="tb-letter">${tierOf.tier}</span><span class="tb-pop" aria-hidden="true">↗</span></button>` : ""}</h1>
        ${sub ? `<p class="pp-sub">${sub}</p>` : ""}
        </div>
        ${scopeMenu || linksMenu ? `<div class="pp-menus">${scopeMenu}${linksMenu}</div>` : ""}
        ${tabs.bar}
      </div>
    </header>
    ${tabs.panels}
    ${tierOf ? `<dialog class="tier-modal t-${tierOf.tier} ${tierOf.role}" id="tier-modal" aria-labelledby="tier-modal-title">
      <div class="tm-head">
        <span class="tier-detail-letter">${tierOf.tier}</span>
        <div class="tm-title"><h3 id="tier-modal-title">${esc(s.name)} · tier rating${info("tier")}</h3>
          <small>${tierOf.role === "core" ? "Core" : "Support"} · ${combined ? `${tierOf.raw_games} games in all leagues, counted as ${tierOf.games.toFixed(1)}` : `${tierOf.games} games · ${tierOf.wins}–${tierOf.games - tierOf.wins}`} · <a href="${src.root}/players">full method on the Players page</a></small></div>
        <button type="button" class="tm-close" aria-label="Close">×</button>
      </div>
      <div class="tm-body">${tierBreakdown(gsrc, tierOf)}</div>
    </dialog>` : ""}`;
  wirePlayerTabs();
  wireMenus(app);
  app.querySelectorAll("[data-scope-value]").forEach((b) => (b.onclick = () => {
    if (b.getAttribute("aria-pressed") === "true") return;
    const params = new URLSearchParams();
    const tab = app.querySelector('.pp-tabs [aria-selected="true"]')?.dataset.tab;
    if (tab) params.set("tab", tab);
    if (b.dataset.scopeValue) params.set("leagues", b.dataset.scopeValue);
    navigate(here() + (params.size ? "?" + params : ""));
  }));
  const inGameName=h.games[0]?.p.inGameName??roster?.inGameName??s.name;
  if(/^\d+$/.test(key)) mountProfileCollection(app,{account:Number(key),name:inGameName,matches,team:roster?.team?.name??s.team,tier:tierOf}).catch(()=>{});
  if(/^\d+$/.test(key)) mountFreeAgentStatus(app,key).catch((e)=>console.warn("free agent status",e));
  if(/^\d+$/.test(key)) mountTrophyCase(app,key).catch((e)=>console.warn("trophy case",e));
  if(/^\d+$/.test(key)) mountProfileTickets(app,key).catch(()=>{});
  if(/^\d+$/.test(key)) mountProfileFeed(app.querySelector(".profile-feed-box"),key).catch(()=>{});
  if(/^\d+$/.test(key)) mountProfileAchievements(app.querySelector(".profile-ach-box"),key).catch(()=>{});
  if(/^\d+$/.test(key)) mountGiftPanel(app,key,s.name).catch(()=>{});
  if(src.ad2l&&/^\d+$/.test(key)) { const t=app.querySelector("#pp-tab-wrapped"); if(t&&t.getAttribute("aria-selected")!=="true") t.hidden=true; import("./wrapped.js").then(m=>current()&&m.mountPlayerWrapped(app,key)).catch(()=>{}); }
  // ?stream=card: only this player's card, for OBS; otherwise Fav and Brown get the link to it.
  if(/^\d+$/.test(key)) import("../parts/stream-card.js").then(m=>current()&&(m.isStreamCard()?m.startStreamCard():m.mountStreamLink(app,inGameName))).catch(()=>{});
  wireItemHeroes();
  wireCharts(app);
  wireTierModal();
  wireMapCards(app);
  wireWardMaps(app);
  wireDeathMaps(app);
  wireTowerMaps(app);
  // No games in this league (All leagues view): Compare lines up their games elsewhere.
  const cmp = compareLines(detailed, mine.filter(hasDetails), key);
  const cmpTiers = new Map([...tl.tiers.flatMap(({ tier, players }) => players.map((p) => ({ ...p, tier }))), ...tl.unranked].map((p) => [p.key, p]));
  if (cmp.elsewhere && allTier) cmpTiers.set(key, allTier);
  wireCompare(src, key, cmp.players, cmpTiers, { matches: detailed, own: cmp.elsewhere ? mine.filter(hasDetails) : null, cuts: laneCuts_ }, cmp.elsewhere);
  // Overall places fill in once every league has loaded (still this player's page?).
  if (src.ad2l) Promise.all([overallStats(src), overallHeroes(src)]).then(([os, oh]) => {
    if (!current()) return;
    const box = (id) => { const el = document.getElementById(id); return el?.dataset.key === key ? el : null; };
    const sb = box("stat-ranks-box"), hb = box("hero-ranks-box");
    if (sb) sb.innerHTML = statRanksHtml(src, key, rows, os ?? []);
    if (hb) hb.innerHTML = heroRanksHtml(src, key, h, ratings, oh ?? (() => []));
  });

  // Dota Plus hero levels arrive on their own (lib/hero-levels.js).
  if (src.ad2l) startPlusLevels().then((data) => {
    if (!current()) return;
    const el = document.getElementById("plus-box");
    if (el?.dataset.key === key && data) el.innerHTML = plusHeroesHtml(src, data, key);
  });

  // All-time totals load from the division's draft file (not part of the main data).
  if (src.ad2l) {
    const league = roster?.team?.league ?? src.key;
    Promise.all([import("../parts/cmdraft.js"), import("../lib/herogrid.js")]).then(async ([cm, hg]) => [hg, await cm.draftData(league)]).then(([hg, data]) => {
      if (!current()) return;
      const el = document.getElementById("alltime-box");
      if (el?.dataset.key !== key || !data?.totals || !data.heroes) return;
      const list = hg.decodeTotals(data.totals[key], data.heroes);
      if (list.pubs.length || list.lobby.length) el.innerHTML = allTimeSection(src, list, key);
    }).catch(() => {});
  }

  sortableTable(document.getElementById("t"), [
    ["date", "Date", (v, r) => `${when(new Date(v))} <button type="button" class="ga-go" data-analyze="${r.gi}" title="Analyze this game">Analyze</button>`, "l"],
    ["hero", "Hero", (v, r) => `<span class="hero-cell">${portrait(v)}${plusSlot(r.acct, v, r.at)}${heroLink(r.lg ? SOURCES[r.lg] : src, v)}</span>`, "l"],
    ["won", "Result", (v) => `<span class="res ${v ? "w" : "l"}">${v ? "Win" : "Loss"}</span>`],
    ["tags", "Tags", (v, r) => tagsHtml(r.tag_list), "l"],
    ["vs", "Opponent", (v, r) => teamLink(r.lg ? SOURCES[r.lg] : src, v, r.vs_id), "l"],
    ...(combined ? [["league", "League", (v, r) => (r.lg ? `<a href="${SOURCES[r.lg].root}/">${esc(v)}</a>` : esc(v)), "l"]] : []),
    ["kills", "K"], ["deaths", "D"], ["assists", "A"],
    ["net_worth", "Net worth", fmt, "", "gold"], ["gpm", "GPM"], ["xpm", "XPM"],
    ["hero_damage", "Hero dmg", fmt, "", "ember"], ["kill_participation", "KP", pct],
    ...(s.combat_games ? [["fb", "First blood", fbCell, "", null, "first_blood"]] : []),
    ...(s.map_games ? [["obs", "Obs"], ["sen", "Sentries"], ["dewards", "Dewards"], ["stacks", "Stacks"]] : []),
    ["link", "", (v) => `<a href="${v}" title="Open game">→</a>`],
  ], h.games.map((g, gi) => ({
    ...tagCells(gameTags(g.m, tagContext(mine), g.p.team)),
    lg: g.m.league ?? null, league: g.m.league ? SOURCES[g.m.league].division ?? "Scrims" : src.division,
    gi, obs: g.p.obs_placed ?? null, sen: g.p.sen_placed ?? null, stacks: g.p.camps_stacked ?? null, fb: fbRole(g.m, g.p),
    dewards: g.p.obs_killed == null ? null : g.p.obs_killed + g.p.sen_killed,
    date: g.m.createdAt ? +g.m.createdAt : 0, hero: g.p.hero, acct: g.p.account_id, at: g.m.start_time, won: g.won ? 1 : 0, vs: vsOf(g).name, vs_id: vsOf(g).id ?? null,
    kills: g.p.kills, deaths: g.p.deaths, assists: g.p.assists, net_worth: g.p.net_worth, gpm: g.p.gpm, xpm: g.p.xpm,
    hero_damage: g.p.hero_damage, kill_participation: g.p.kill_participation ?? null, link: gsrc.link(g.m),
  })), "date", { toolbar: true });
  wireGameAnalysis(gsrc, "player", h.games, gameRated, mine);
}

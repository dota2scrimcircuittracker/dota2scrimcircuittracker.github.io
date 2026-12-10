// Esports history on the current mini's team pages (pages/teams.js, under the group stage from
// parts/mini-schedule.js): the five players' league games (lib/mini-esports.js), for the team or its
// next opponent, all time, this season or before. Where they ward, how their teams draft and ban, which
// heroes and positions each plays and which pick their hero usually is.
import { ERAS, playerGames, mapWards, draftGames, draftStyle, allPhases, pickSlots, playerLine } from "../lib/mini-esports.js";
import { wardMapHtml, wireWardMaps } from "../lib/wardmap.js";
import { esc, pct, portrait, heroHref, playerLink } from "../core.js";

const files = new Map();
const load = (id) => files.get(id) ?? files.set(id, fetch(`data/mini-esports/${id}.json`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)).get(id);

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const POS = ["", "Carry", "Mid", "Offlane", "Soft support", "Hard support"];
// Heroes as portraits with a count, each opening its page; the title has the record.
const chips = (src, list, n = 10, what = "") => list.length
  ? `<span class="ms-heroes">${list.slice(0, n).map((h) => `<a href="${heroHref(src, h.hero)}" title="${esc(h.hero)}: ${h.n}${what}, ${h.wins}–${h.n - h.wins} in those games">${portrait(h.hero)}<b>${h.n}</b></a>`).join("")}</span>`
  : `<span class="muted">None</span>`;

// One draft summary: first pick, bans by phase, picks by phase, bans against.
function styleHtml(src, s, title) {
  if (!s) return `<div class="me-card"><h4>${title}</h4><p class="muted">No drafts in these games.</p></div>`;
  const phase = (list, i) => s[list][i] ?? [];
  return `<div class="me-card">
    <h4>${title}</h4>
    <p class="ms-sub">${plural(s.games, "draft")} · ${s.wins}–${s.games - s.wins} · first pick in ${pct(s.first / s.games)} (${s.firstWins}–${s.first - s.firstWins} with it, ${s.wins - s.firstWins}–${s.games - s.first - (s.wins - s.firstWins)} without)</p>
    <dl class="me-phases">
      <div><dt>First bans</dt><dd>${chips(src, phase("bans", 0), 8, " bans")}</dd></div>
      <div><dt>Later bans</dt><dd>${chips(src, [...phase("bans", 1), ...phase("bans", 2)].reduce((a, e) => { const x = a.find((y) => y.hero === e.hero); if (x) { x.n += e.n; x.wins += e.wins; } else a.push({ ...e }); return a; }, []).sort((a, b) => b.n - a.n), 8, " bans")}</dd></div>
      <div><dt>First picks</dt><dd>${chips(src, phase("picks", 0), 8, " picks")}</dd></div>
      <div><dt>Last picks</dt><dd>${chips(src, phase("picks", 2), 8, " picks")}</dd></div>
      <div><dt>Banned against them</dt><dd>${chips(src, allPhases(s, "against"), 8, " bans")}</dd></div>
    </dl>
  </div>`;
}

function render(src, file, team, era, names) {
  const games = playerGames(file, era, names);
  if (!games.length) return `<div class="panel empty">${era === "all" ? "None of these players has league games on the site." : "No league games in this stretch."}</div>`;
  const by = new Map();
  for (const g of games) (by.get(g.account) ?? by.set(g.account, []).get(g.account)).push(g);
  const slots = pickSlots(games);
  const rows = team.players.map((p) => {
    const id = String(p.account_id), l = playerLine(by.get(id) ?? []), sl = slots.get(id);
    if (!l) return `<tr><td class="l">${playerLink(src, { key: id, account_id: p.account_id, name: names[id] ?? p.name })}</td><td colspan="7" class="muted l">No league games${era === "all" ? "" : " in this stretch"}</td></tr>`;
    const early = sl ? (sl.slots[0] + sl.slots[1]) / sl.n : null, late = sl ? (sl.slots[3] + sl.slots[4]) / sl.n : null;
    return `<tr><td class="l">${playerLink(src, { key: id, account_id: p.account_id, name: names[id] ?? p.name })}${l.captained ? ` <span class="tag" title="Their team's captain on the league roster in ${l.captained} of these games">Captained ${l.captained}</span>` : ""}</td>
      <td class="l me-leagues">${l.leagues.map(([n, c]) => `${esc(n)} <span class="muted">${c}</span>`).join("<br>")}</td>
      <td>${l.wins}–${l.games - l.wins}</td>
      <td class="l">${l.pos.slice(0, 2).map(([k, c]) => `${esc(POS[k] ?? `Pos ${k}`)} <span class="muted">${pct(c / l.games)}</span>`).join("<br>") || "—"}</td>
      <td class="l">${chips(src, l.heroes, 6, " games")}</td>
      <td title="Which of the team's five picks their hero was">${sl ? `${pct(early)} early<br><span class="muted">${pct(late)} last</span>` : "—"}</td>
      <td title="Observers and sentries placed per game, over ${l.parsed} games with ward spots">${l.obs == null ? "—" : `${l.obs.toFixed(1)} / ${l.sen.toFixed(1)}`}</td></tr>`;
  }).join("");
  const capId = String(team.players.find((p) => p.captain)?.account_id ?? "");
  const capGames = draftGames(games, (g) => g.account === capId && g.cap);
  const wards = mapWards(games);
  return `<div class="table-wrap"><table class="me-table"><thead><tr><th class="l">Player</th><th class="l">Leagues (games)</th><th>W–L</th><th class="l">Position</th><th class="l">Heroes</th><th>Picked</th><th>Obs / sen</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="table-note keep">Picked: how often their hero was one of the team's first two picks (early) or last two (last). Obs / sen: wards placed per game, from games with parsed replays.</p>
    <h3 class="me-h">Where they ward</h3>
    ${wards.length ? wardMapHtml([{ label: team.name, cls: "s-mine", wards }], { mirrored: true, id: `me-wards-${team.id}` })
      : `<p class="muted">No ward spots in these games.</p>`}
    <p class="table-note keep">Every observer and sentry these five placed in league games, turned to their own side (own base bottom left). Pick a player, a game phase, observers or sentries, or Heat for the hot spots.</p>
    <h3 class="me-h">Draft style and bans</h3>
    <div class="me-styles">
      ${capGames.length ? styleHtml(src, draftStyle(capGames), `When ${esc(names[capId] ?? "the captain")} captained`) : ""}
      ${styleHtml(src, draftStyle(draftGames(games)), "Every team these five played on")}
    </div>
    <p class="table-note keep">From the Captains Mode drafts of their league games, each game and side once. A mini team drafts the way its captain does, so the captain's own drafts come first when there are any.</p>`;
}

// Mount into `host` for team `team` (the mini's data row) and its next opponent `opp` (or null).
export async function mountMiniEsports(host, src, ctx, team, opp) {
  if (!host) return;
  const names = Object.fromEntries(ctx.d.teams.flatMap((t) => t.players.map((p) => [String(p.account_id), p.name])));
  const state = { who: team, era: "all" };
  const draw = async () => {
    const body = host.querySelector(".me-body");
    body.innerHTML = `<p class="muted">Loading…</p>`;
    const file = await load(state.who.id);
    body.innerHTML = file ? render(src, file, state.who, state.era, names) : `<div class="panel empty">The league history isn't available right now.</div>`;
    // Scouting wants every spot they've used: open on all wards placed (not those up at 10:00), as heat.
    body.querySelectorAll("figure.wardmap").forEach((fig) => {
      const slider = fig.querySelector(".wm-time-slider"), box = fig.querySelector(".wm-active input");
      if (slider) { slider.value = slider.max; fig.dataset.time = slider.max; fig.querySelector(".wm-time output").textContent = `${Math.floor(slider.max / 60)}:00`; }
      if (box) box.checked = false;
      fig.dataset.active = "0";
      fig.dataset.mode = "heat";
      fig.querySelectorAll('[data-ctl="mode"] button').forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === "heat")));
    });
    wireWardMaps(body);
  };
  const seg = (name, opts, on) => `<div class="wm-seg" role="group" data-me="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === on}">${l}</button>`).join("")}</div>`;
  host.innerHTML = `<div class="me-controls">
      ${opp ? seg("who", [[team.id, esc(team.name)], [opp.id, `Next: ${esc(opp.name)}`]], team.id) : ""}
      ${seg("era", ERAS, "all")}
    </div>
    <div class="me-body"></div>`;
  host.querySelectorAll("[data-me]").forEach((g) => g.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    g.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    if (g.dataset.me === "who") state.who = Number(b.dataset.v) === team.id ? team : opp;
    else state.era = b.dataset.v;
    draw();
  }));
  await draw();
}

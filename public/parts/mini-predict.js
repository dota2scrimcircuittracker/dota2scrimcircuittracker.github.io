// The current mini's Predict tab (#/winter26/predict): call each group match (a Bo1, so a winner),
// saved like AD2L picks (lib/store.js savePrediction, league = the mini's key, series id from
// lib/mini-schedule.js matchId). Picks need Steam sign-in, as on AD2L Predict; a pick counts when the
// database stamped it before the match's start (round 1: 9 PM Eastern; later rounds: the estimate,
// or the first game's real start once it's synced). One point per right call.
import { NEXT_MINI } from "../lib/minis.js";
import { matchChance, modelPick, resultPick, ROUND_NAMES } from "../lib/mini-schedule.js";
import { validPicks, crowd } from "../lib/predict.js";
import { nameKey } from "../lib/players.js";
import { listPredictions, savePrediction, steamAccount } from "../lib/store.js";
import { esc, app, pageHead, teamLink, pct } from "../core.js";
import { loading, errorBox } from "./lanes.js";
import { startSteamSignIn, steamName } from "./me.js";
import { miniGroupStage, groupsHtml, whenLabel } from "./mini-schedule.js";

const played = (s) => resultPick(s) != null;

// The board: a point per right call over played matches, the model as one more row.
export function miniBoard(preds, series, strengths) {
  const done = new Map(series.filter(played).map((s) => [s.id, resultPick(s)]));
  const rows = new Map();
  for (const p of validPicks(preds, series)) {
    if (!done.has(p.series_id)) continue;
    const k = nameKey(p.name);
    const r = rows.get(k) ?? rows.set(k, { name: p.name, picks: 0, points: 0 }).get(k);
    r.picks++;
    if (done.get(p.series_id) === p.pick) r.points++;
  }
  const model = series.filter(played).map((s) => { const o = matchChance(strengths, s); return o ? modelPick(o) === resultPick(s) : null; }).filter((x) => x != null);
  const out = [...rows.values()];
  if (model.length) out.push({ name: "The model", model: true, picks: model.length, points: model.filter(Boolean).length });
  return out.sort((a, b) => b.points - a.points || a.picks - b.picks || a.name.localeCompare(b.name));
}

async function pickerName(teams) {
  const account = await steamAccount().catch(() => null);
  if (account == null) return null;
  const roster = teams.flatMap((t) => t.players ?? []).find((p) => Number(p.account_id) === Number(account))?.name;
  return (roster ?? steamName(account) ?? `#${account}`).slice(0, 24);
}

export async function renderMiniPredict(src) {
  const kicker = src.kicker;
  app.innerHTML = loading(kicker, "Predictions");
  let ctx;
  try { ctx = await miniGroupStage(src); } catch (e) { app.innerHTML = `${pageHead(kicker, "Predictions")}${errorBox(e)}`; return; }
  if (!ctx) { app.innerHTML = `${pageHead(kicker, "Predictions")}<div class="panel empty"><strong>No groups yet</strong>The admins haven't posted the groups on the info sheet.</div>`; return; }
  const { stage, strengths, name: teamName } = ctx;
  let preds;
  try { preds = (await listPredictions()).filter((p) => p.league === src.key); } catch (e) { console.warn(e); preds = null; }
  const name = (await pickerName(ctx.d.teams)) ?? "";
  const myKey = nameKey(name);
  const now = Date.now();
  const series = stage.series.filter((s) => s.home != null && s.away != null);
  const mine = (id) => (preds && myKey ? validPicks(preds.filter((p) => nameKey(p.name) === myKey), [{ id, time: Infinity }])[0] ?? null : null);

  const card = (s) => {
    const o = matchChance(strengths, s), call = o ? modelPick(o) : null;
    const locked = now >= s.time * 1000 || played(s);
    const my = mine(s.id), c = preds ? crowd(preds, { ...s, time: s.time }) : null, res = resultPick(s);
    return `<article class="pred-card" data-sid="${s.id}">
      <div class="pred-head">
        <div class="pred-teams"><span class="a">${teamLink(src, teamName[s.home], s.home)}</span><i>vs</i><span class="b">${teamLink(src, teamName[s.away], s.away)}</span></div>
        ${played(s) ? `<span class="pred-lock">${s.home_score}–${s.away_score}</span>` : locked ? '<span class="pred-lock">Locked</span>' : ""}
      </div>
      <div class="pred-round">Group ${esc(s.group)} · ${esc(whenLabel(s))} · Bo1</div>
      <div class="pred-picks two" role="group" aria-label="Your pick">${["home", "away"].map((k) => {
        const n = c ? Math.round(c[k] * c.n) : 0;
        const tick = res && my?.pick === k ? (res === k ? " ✓" : " ✗") : "";
        return `<button type="button" class="${k}" data-pick="${k}" aria-pressed="${my?.pick === k}" title="${esc(teamName[s[k]])} wins" ${locked || !preds ? "disabled" : ""}>
          <span class="pk-main">${esc(teamName[s[k]])} wins${tick}</span>
          <span class="pk-sub">${o ? pct(o[k]) : "—"}${c?.n ? ` · ${n} pick${n === 1 ? "" : "s"}` : ""}${k === call ? " · <b>model</b>" : ""}</span>
        </button>`;
      }).join("")}</div>
    </article>`;
  };

  const open = series.filter((s) => !played(s)).sort((a, b) => a.time - b.time || a.id - b.id);
  const done = series.filter(played).sort((a, b) => b.time - a.time || a.id - b.id);
  const byRound = (list) => [1, 2, 3].map((r) => [r, list.filter((s) => s.round === r)]).filter(([, l]) => l.length);
  const board = preds ? miniBoard(preds, series, strengths) : [];
  const boardHtml = board.length ? `<div class="table-wrap"><table class="pred-board"><thead><tr><th scope="col" class="rank">#</th><th scope="col" class="l">Name</th><th scope="col">Points</th><th scope="col">Called</th></tr></thead><tbody>${
    board.map((r, i) => `<tr class="${r.model ? "model" : ""}${nameKey(r.name) === myKey && myKey ? " me" : ""}"><td class="rank${i === 0 ? " lead" : ""}">${i + 1}</td><td class="l">${esc(r.name)}${r.model ? ' <span class="muted">(favourite every time)</span>' : ""}</td><td><b>${r.points}</b></td><td>${r.picks}</td></tr>`).join("")}</tbody></table></div>`
    : `<div class="panel empty">The leaderboard fills in as results come in.</div>`;

  app.innerHTML = `${pageHead(kicker, "Predictions", `Call every group match of ${esc(NEXT_MINI.name)}: one point for each winner you get right. Picks lock when the match starts.`)}
    ${preds ? "" : `<div class="notice err">Couldn't reach the predictions database, so picks and the leaderboard are unavailable right now. The model's odds still work.</div>`}
    <p class="ms-signin">${name ? `Picking as <b>${esc(name)}</b>` : `<span>Picks need Steam sign-in.</span> <button type="button" class="week-btn" data-steam>Sign in with Steam</button>`}</p>
    <div class="pred-msg"></div>
    ${open.length ? byRound(open).map(([r, l]) => `<h2>${esc(ROUND_NAMES[r - 1])}</h2><div class="pred-grid">${l.map(card).join("")}</div>`).join("")
      : `<div class="panel empty"><strong>No open matches</strong>${series.some((s) => s.round > 1) || done.length < series.length ? "" : "Round 2 shows here once the admins post it, after round 1."}</div>`}
    ${open.length && !open.some((s) => s.round > 1) ? `<p class="table-note keep">Round 2 (the 1–0 teams, and the 0–1 teams) and the deciders show here once the admins post them on the sheet, during the night. Their times are estimates.</p>` : ""}
    <h2>Leaderboard</h2>
    ${boardHtml}
    ${done.length ? `<h2>Results</h2><div class="pred-grid">${done.map(card).join("")}</div>` : ""}
    ${groupsHtml(src, ctx)}`;

  const msg = app.querySelector(".pred-msg");
  app.querySelectorAll("[data-steam]").forEach((b) => (b.onclick = () => startSteamSignIn()));
  app.querySelectorAll(".pred-card").forEach((c) => c.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = async () => {
    if (!name) { startSteamSignIn(); return; }
    c.querySelectorAll("[data-pick]").forEach((x) => (x.disabled = true));
    try {
      await savePrediction(Number(c.dataset.sid), b.dataset.pick, name, src.key);
      c.querySelectorAll("[data-pick]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      msg.innerHTML = "";
    } catch (e) {
      msg.innerHTML = `<div class="notice err">Couldn't save your pick: ${esc(e.message)}</div>`;
    }
    c.querySelectorAll("[data-pick]").forEach((x) => (x.disabled = false));
  })));
}

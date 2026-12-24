// The playoff picture if the model calls every remaining result right: the rest of the group
// stage, the final table, AD2L's tiebreakers (week 8) and the bracket.
//
// AD2L rules (S48, rules §5–7, read 2026-10-02):
//  - Group stage: 7 weeks, pseudo-swiss, two-game series. The table counts game wins; a bye
//    is a 1–0 series.
//  - Playoffs: 8 teams, double elimination; seeds 1–4 start in the upper bracket, 5–8 in the
//    lower. Seed 1 picks seed 3 or 4 as its first opponent. Bo3; the grand final Bo3 or Bo5.
//  - A tie across a dividing line (upper/lower bracket, playoffs/out) is played off in week 8,
//    by the table in tiebreakFormat below, with the tied teams ranked by SoS (strength of
//    schedule: total wins of the opponents played), then head to head, then record against the
//    highest common opponent, then a 1v1 solo mid. A tie that only decides seed order isn't
//    played: SoS, head to head, highest common opponent, then a 1v1 mid for 1st and a coin flip
//    for any other seed (the league admins, 2026-10-06).
// Not in the rules, taken from PlayOn's S48 brackets: lower round 1 is 5 v 8 and 6 v 7; the
// loser of seed 1's match meets the 5 v 8 winner, the other upper loser the 6 v 7 winner (S47
// had it the other way round).
// Smaller divisions (fewer than 8 teams) put everyone in, as PlayOn's S48 brackets drew them:
// 4 teams all start upper (1 v 4, 2 v 3); with 5–6, seeds 5 and 6 start in the lower bracket,
// 6 against the loser of seed 1's match and 5 against the other upper loser (or as PlayOn posts it).

import { matchOdds, modelCall, gameChance } from "./predict.js";
import { isPlayed, gameWins, strengthOfSchedule } from "./schedule.js";
import { ordinal as ord } from "./ranks.js";
import { isPostseason, groupStage, REMOVED, CONFIRMED_PICKS, CONFIRMED_FINAL, seriesBestOf, bracketLost } from "./divisions.js";

export const REG_WEEKS = 7;
export const isBye = (t) => /\bbye week\b/i.test(t?.name ?? "");
// In the final table: not a bye week and not removed from the league (lib/divisions.js REMOVED).
const inTable = (t) => !isBye(t) && !REMOVED.has(t.id);

// Chance the first team wins one game: the site's model, as on Predict (lib/predict.js gameChance).
export const gameP = (ratings, a, b) => gameChance(ratings, a, b);
// Chance to win a best-of-n from the one-game chance (games independent).
export function bestOfP(p, n) {
  if (n === 1 || n == null) return p;
  if (n === 3) return p * p * (3 - 2 * p);
  if (n === 5) return p ** 3 * (10 - 15 * p + 6 * p * p);
  return p;
}
// Every final score of a best-of-n (odd n; anything else plays as a Bo1) and its chance, from
// the first team's one-game chance: [{ a, b, p }], first team's wins first (Bo3: 2–0, 2–1, 1–2,
// 0–2). A first-to-k win with j losses: the last game won, j of the other k-1+j lost.
export function bestOfScores(p, n) {
  const k = n === 3 || n === 5 ? (n + 1) / 2 : 1, q = 1 - p;
  const choose = (m, r) => { let c = 1; for (let i = 0; i < r; i++) c = (c * (m - i)) / (i + 1); return c; };
  const ways = (j) => choose(k - 1 + j, j);
  const out = [];
  for (let j = 0; j < k; j++) out.push({ a: k, b: j, p: ways(j) * p ** k * q ** j });
  for (let j = k - 1; j >= 0; j--) out.push({ a: j, b: k, p: ways(j) * q ** k * p ** j });
  return out;
}
// The likeliest score with `side` ("a" or "b") winning, as [winner's wins, loser's wins]. For
// the favourite a Bo3 is always 2–0 (2–1 needs a dropped game); a Bo5 is 3–1 below 2/3 a game.
export function likelyScore(scores, side) {
  const won = scores.filter((s) => (side === "a" ? s.a > s.b : s.b > s.a));
  const top = won.reduce((x, s) => (s.p > x.p ? s : x));
  return side === "a" ? [top.a, top.b] : [top.b, top.a];
}
// One match: the winner (`chosen` when it's one of the two, else the model's), its chance by the
// model, the likeliest score and every score's chance. `mine` marks a chosen winner.
function callMatch(ratings, a, b, bestOf, chosen) {
  const p = gameP(ratings, a, b), pa = bestOfP(p, bestOf ?? 1);
  const mine = chosen === a || chosen === b;
  const winner = mine ? chosen : pa >= 0.5 ? a : b, scores = bestOfScores(p, bestOf ?? 1);
  return { winner, loser: winner === a ? b : a, p: winner === a ? pa : 1 - pa, score: likelyScore(scores, winner === a ? "a" : "b"), scores, mine, model: pa >= 0.5 ? a : b };
}
// The key a viewer's pick for a match is stored under: the same two teams, either order.
export const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

// ---------- the rest of the group stage ----------

// Pairs a week swiss-style: teams in table order, each taking the nearest team below it that
// it hasn't met yet. If that can't pair everyone (small divisions run out of new opponents),
// the fewest repeat meetings win. PlayOn's own pairing ("pseudo-swiss") isn't published, so
// these are a stand-in until the real week is posted.
export function pairWeek(order, met) {
  const ids = order.length % 2 ? order.slice(0, -1) : order;
  const times = (a, b) => met.get(`${a}|${b}`) ?? 0;
  const solve = (list, allow) => {
    if (!list.length) return [];
    const [a, ...rest] = list;
    for (const b of rest) {
      if (times(a, b) > allow) continue;
      const more = solve(rest.filter((x) => x !== b), allow);
      if (more) return [[a, b], ...more];
    }
    return null;
  };
  for (let allow = 0; allow <= REG_WEEKS; allow++) {
    const p = solve(ids, allow);
    if (p) return p;
  }
  return [];
}

// A two-game series: `call(s)` ("home", "tie" or "away") when it gives one, else the model's
// call (favourite 2–0, or 1–1 for a coin flip). A bye is 1–0.
const OUTCOMES = ["home", "tie", "away"];
function callSeries(s, teamOf, ratings, call) {
  const h = teamOf.get(s.home), a = teamOf.get(s.away);
  if (isBye(h)) return { ...s, home_score: 0, away_score: 1, bye: true };
  if (isBye(a)) return { ...s, home_score: 1, away_score: 0, bye: true };
  const own = call?.(s), mine = OUTCOMES.includes(own);
  const c = mine ? own : modelCall(matchOdds(ratings, s.home, s.away));
  return { ...s, home_score: c === "home" ? 2 : c === "tie" ? 1 : 0, away_score: c === "away" ? 2 : c === "tie" ? 1 : 0, ...(mine ? { mine: true } : {}) };
}

// Every series to the end of week 7: played ones as they are, the rest called by the model,
// and weeks PlayOn hasn't posted paired swiss-style (marked `paired`). Divisions inside one
// league (Heroic A/B) pair separately. Weeks posted = series ÷ (teams / 2), so a make-up
// played on another night doesn't count as its own week. `call`: see callSeries.
export function projectSeries(teams, series, ratings, call) {
  const teamOf = new Map(teams.map((t) => [t.id, t]));
  const real = groupStage(series).filter((s) => teamOf.has(s.home) && teamOf.has(s.away));
  let out = real.map((s) => (isPlayed(s) ? { ...s } : { ...callSeries(s, teamOf, ratings, call), projected: true }));
  const divs = [...new Set(teams.map((t) => t.division ?? ""))];
  let next = -1;
  for (const div of divs) {
    const ids = teams.filter((t) => (t.division ?? "") === div).map((t) => t.id);
    const mine = (s) => ids.includes(s.home) && ids.includes(s.away);
    const perWeek = Math.floor(ids.length / 2);
    const posted = perWeek ? Math.round(real.filter(mine).length / perWeek) : REG_WEEKS;
    for (let wk = posted + 1; wk <= REG_WEEKS; wk++) {
      const wins = gameWins(out), met = new Map();
      for (const s of out.filter(mine)) for (const k of [`${s.home}|${s.away}`, `${s.away}|${s.home}`]) met.set(k, (met.get(k) ?? 0) + 1);
      const order = [...ids].sort((a, b) => (wins.get(b) ?? 0) - (wins.get(a) ?? 0) || (ratings.get(b) ?? 0) - (ratings.get(a) ?? 0));
      for (const [home, away] of pairWeek(order, met)) out.push({ ...callSeries({ id: next--, home, away, week: wk }, teamOf, ratings, call), projected: true, paired: true });
    }
  }
  return out;
}

// ---------- tiebreakers ----------

// The rules' table for a tie across a dividing line: `slots` places above the line, the tied
// teams `list` ranked by SoS (best first). Returns who ends above the line, who below, and the
// week 8 matches. `stated` is false when the rules' table doesn't list this case and the
// nearest listed pattern was followed (1 slot with 5+ teams; 4 slots with 7+; 5+ slots).
const LISTED = new Set(["1,2", "1,3", "1,4", "2,3", "2,4+", "3,4", "3,5", "3,6+", "4,5", "4,6"]);
const caseKey = (s, n) => (s === 2 && n >= 4 ? "2,4+" : s === 3 && n >= 6 ? "3,6+" : `${s},${n}`);
export function tiebreakFormat(slots, list, play) {
  const n = list.length, s = slots;
  const stated = LISTED.has(caseKey(s, n));
  if (s <= 0) return { above: [], below: list, matches: [], stated: true };
  if (s >= n) return { above: list, below: [], matches: [], stated: true };
  if (s === 1 && n === 3) {
    const m1 = play(list[1], list[2], 1, "2nd v 3rd on SoS"), m2 = play(list[0], m1.winner, 1, `1st on SoS v the winner`);
    return { above: [m2.winner], below: [m2.loser, m1.loser], matches: [m1, m2], stated };
  }
  if (s === 1 && n >= 4) {
    const m1 = play(list[0], list[3], null, "1st v 4th on SoS"), m2 = play(list[1], list[2], null, "2nd v 3rd on SoS");
    const m3 = play(m1.winner, m2.winner, null, "the two winners");
    return { above: [m3.winner], below: [m3.loser, m1.loser, m2.loser, ...list.slice(4)], matches: [m1, m2, m3], stated };
  }
  if (n - s === 1) {
    const m = play(list[s - 1], list[s], 3, s === 1 ? "" : `${ord(s)} v ${ord(s + 1)} on SoS`);
    return { above: [...list.slice(0, s - 1), m.winner], below: [m.loser], matches: [m], stated };
  }
  if (s === 2) {
    const m1 = play(list[0], list[3], 3, "1st v 4th on SoS"), m2 = play(list[1], list[2], 3, "2nd v 3rd on SoS");
    return { above: [m1.winner, m2.winner], below: [m1.loser, m2.loser, ...list.slice(4)], matches: [m1, m2], stated };
  }
  // 3+ slots, 2+ teams below: the best SoS goes through, the rest follow the smaller case.
  const r = tiebreakFormat(s - 1, list.slice(1), play);
  return { above: [list[0], ...r.above], below: r.below, matches: r.matches, stated: stated && r.stated };
}

// Compares two tied teams: SoS, head to head (games won between them), then record against
// the highest common opponent, then a 1v1 mid, which the model stands in for with the stronger
// rating (resolveTable's `choose` can play it either way).
function comparer(series, wins, sos, ratings) {
  const played = series.filter(isPlayed);
  const vs = (a, b) => played.filter((s) => (s.home === a && s.away === b) || (s.home === b && s.away === a))
    .reduce((x, s) => x + (s.home === a ? s.home_score - s.away_score : s.away_score - s.home_score), 0);
  const opps = (t) => new Set(played.filter((s) => s.home === t || s.away === t).map((s) => (s.home === t ? s.away : s.home)));
  return (a, b) => {
    const sa = sos.get(a) ?? 0, sb = sos.get(b) ?? 0;
    if (sa !== sb) return { d: sb - sa, by: "SoS", detail: `SoS ${Math.max(sa, sb)} v ${Math.min(sa, sb)}` };
    const h = vs(a, b);
    if (h) return { d: -h, by: "head to head", detail: "head to head" };
    const oa = opps(a), ob = opps(b);
    const common = [...oa].filter((o) => ob.has(o) && o !== a && o !== b);
    if (common.length) {
      const top = Math.max(...common.map((o) => wins.get(o) ?? 0));
      const best = common.filter((o) => (wins.get(o) ?? 0) === top);
      const r = best.reduce((x, o) => x + vs(a, o) - vs(b, o), 0);
      if (r) return { d: -r, by: "highest common opponent", detail: "record against the highest common opponent", opp: best };
    }
    // Everything that came out level on the way here, for the 1v1 tables.
    const games = (x, y) => played.filter((s) => (s.home === x && s.away === y) || (s.home === y && s.away === x))
      .reduce(([w, l], s) => (s.home === x ? [w + s.home_score, l + s.away_score] : [w + s.away_score, l + s.home_score]), [0, 0]);
    const top = common.length ? Math.max(...common.map((o) => wins.get(o) ?? 0)) : null;
    const why = { sos: sa, h2h: oa.has(b) ? games(a, b) : null,
      hco: common.filter((o) => (wins.get(o) ?? 0) === top).map((o) => ({ opp: o, wins: top, a: games(a, o), b: games(b, o) })) };
    return { d: gameP(ratings, b, a) - 0.5 || a - b, by: "1v1 mid", detail: "1v1 mid (model: the stronger team)", why };
  };
}

// Final order for one division and the week 8 tiebreakers. `lines`: [{ after, above, below }]
// — places 1..after are above the line. Returns rows in order, the tiebreakers played across
// lines (with predicted winners), the seed-order ties settled without playing and `mids`, every
// 1v1 mid it came down to ({ teams, purpose: "week8" (ranking for a line's tiebreaker, `line`)
// or "seed", places, why: what came out level (SoS, head to head games or null, the highest
// common opponents with each side's games against them), from its first two teams }).
// `choose(key, a, b, bestOf, p)` may name a tiebreaker's winner (key "tb:<pairKey>"; otherwise
// the model's) or a 1v1 mid's (key "mid:…", b null: returning `a` puts it next, chance p).
export function resolveTable(ids, series, ratings, lines, choose) {
  const wins = gameWins(series), sos = new Map(strengthOfSchedule(ids, series).map((r) => [r.id, r.sos ?? 0]));
  const tie = comparer(series, wins, sos, ratings);
  // Teams level on SoS, head to head and the highest common opponent play a 1v1 mid when it
  // decides 1st or a side of a line (upper/lower, playoffs/out); other seed order is a coin flip. `choose` may settle it ("mid:" keys, b null, with the chance as a fifth
  // argument: Possibilities counts every order, each the same); left alone, the model's stronger
  // team goes first. One result per group of teams, whether it ranks them for week 8 or seeds them.
  const midOrder = new Map(), midsFound = [];
  const byId = (x, y) => (x < y ? -1 : 1);
  // Runs of neighbours level all the way to the 1v1: [[from, to)] in `list`.
  const midRuns = (list) => {
    const runs = [];
    for (let k = 0; k < list.length;) {
      let e = k + 1;
      while (e < list.length && tie(list[e - 1], list[e]).by === "1v1 mid") e++;
      if (e - k > 1) runs.push([k, e]);
      k = e;
    }
    return runs;
  };
  const mids = (list) => {
    if (!choose) return list;
    const out = [...list];
    for (const [k, e] of midRuns(list)) {
      const run = list.slice(k, e), id = [...run].sort(byId).join("-");
      if (!midOrder.has(id)) {
        const left = [...run], order = [];
        // Each place in turn: every team left has the same chance of taking it.
        while (left.length > 1) {
          let pick = left.length - 1;
          for (let j = 0; j < left.length - 1; j++) {
            const c = choose(`mid:${id}:${left[j]}`, left[j], null, 0, 1 / (left.length - j));
            if (c === undefined) { pick = 0; break; } // no say: the model's order
            if (c === left[j]) { pick = j; break; }
          }
          order.push(...left.splice(pick, 1));
        }
        midOrder.set(id, [...order, ...left]);
      }
      out.splice(k, e - k, ...midOrder.get(id));
    }
    return out;
  };
  const w = (t) => wins.get(t) ?? 0;
  const order = [...ids].sort((a, b) => w(b) - w(a) || tie(a, b).d);
  // Segments of the table still tied with each other (same wins, not split by a tiebreaker).
  let segs = [];
  for (const t of order) {
    const last = segs.at(-1);
    if (last && w(last[0]) === w(t)) last.push(t); else segs.push([t]);
  }
  const tiebreakers = [];
  const play = (pName) => (a, b, bestOf, note) => {
    const key = `tb:${pairKey(a, b)}`;
    return { a, b, bestOf, note, key, ...callMatch(ratings, a, b, bestOf, choose?.(key, a, b, bestOf)), for: pName };
  };
  for (const line of lines) {
    // A line AD2L settles without games (see linesFor): its ties are seed order, below.
    if (line.unplayed) continue;
    let start = 0;
    const i = segs.findIndex((seg) => { const hit = start < line.after && start + seg.length > line.after; if (!hit) start += seg.length; return hit; });
    if (i < 0) continue;
    const seg = segs[i], slots = line.after - start;
    const sorted = [...seg].sort((a, b) => tie(a, b).d);
    for (const [k, e] of midRuns(sorted)) midsFound.push({ teams: sorted.slice(k, e).sort(byId), purpose: "week8", line, places: [start + 1, start + seg.length], why: tie(sorted[k], sorted[k + 1]).why });
    const ranked = mids(sorted);
    const r = tiebreakFormat(slots, ranked, play(line.above));
    const byPos = (xs) => mids([...xs].sort((a, b) => tie(a, b).d));
    tiebreakers.push({ line, wins: w(seg[0]), teams: ranked, sosRank: ranked.map((t, k) => ({ id: t, sos: sos.get(t) ?? 0, by: k ? tie(ranked[k - 1], t) : null })),
      slots, places: [start + 1, start + seg.length], matches: r.matches, above: r.above, below: r.below, stated: r.stated });
    segs.splice(i, 1, ...[byPos(r.above), byPos(r.below)].filter((x) => x.length));
  }
  segs = segs.map(mids);
  const final = segs.flat();
  // A seed tie level all the way down is a 1v1 mid only for 1st; any other seed order goes to
  // a coin flip (both counted 50/50 by Possibilities' `choose`). Line ties' 1v1s are above.
  for (const seg of segs) for (const [k, e] of midRuns(seg)) {
    const from = final.indexOf(seg[k]) + 1;
    if (from === 1) midsFound.push({ teams: seg.slice(k, e).sort(byId), purpose: "seed", places: [from, from + e - k - 1], why: tie(seg[k], seg[k + 1]).why });
  }
  // Seed-order ties: neighbours on the same wins whose order no tiebreaker match decided.
  const settled = [];
  for (const seg of segs) for (let k = 1; k < seg.length; k++) {
    const c = tie(seg[k - 1], seg[k]);
    const place = final.indexOf(seg[k - 1]) + 1;
    const last = c.by === "1v1 mid" && place !== 1 ? { by: "coin flip", detail: "coin flip (model: the stronger team)" } : {};
    const by = last.by ?? c.by;
    settled.push({ above: seg[k - 1], below: seg[k], place, ...c, ...last, ...((by === "1v1 mid" || by === "coin flip") && choose && { detail: by }) });
  }
  return {
    rows: final.map((id, k) => ({ id, place: k + 1, wins: w(id), sos: sos.get(id) ?? 0, played: series.filter((s) => isPlayed(s) && (s.home === id || s.away === id)).length })),
    tiebreakers, settled, mids: midsFound,
  };
}

// ---------- the bracket ----------

// Double elimination from seeds (team ids, best first; a missing seed is a bye that sends its
// opponent through). Every match is played the model's way: the higher one-game chance wins.
// Rounds carry the playoff week they're played in, as PlayOn's S48 brackets date them. `choose(key, a, b)` may
// name a match's winner (key "<match id>:<pairKey>") and, with key "pick", seed 1's opponent
// (3 or 4); otherwise the model's, or with `blank` nobody yet: the match's winner and loser
// are TBD, and so is every slot they feed. `fixed`: no choice, seed 1 plays seed 4.
// `pairs`: Heroic/Aegis's 8-team bracket where everyone starts upper, its four round 1 matches
// [a, b] in PlayOn's order. `posted(a, b)`: PlayOn has posted a postseason series between them. Each match's `from` names the matches on its own side whose winners
// play in it (the bracket's lines; a team dropping from upper to lower has none).
export const TBD = "tbd";
export function bracket(seeds, ratings, choose, { fixed = false, blank = false, pickSet = false, pairs = null, posted = null } = {}) {
  const n = seeds.length;
  if (n < 4) return null;
  const ms = [];
  const M = (id, side, week, a, b, bestOf, label, from = []) => {
    let m;
    if (a === TBD || b === TBD) m = { a, b, winner: TBD, loser: TBD, pending: true };
    else if (a == null || b == null) m = { a, b, winner: a ?? b, loser: null, bye: true };
    else {
      const key = `${id}:${pairKey(a, b)}`;
      m = { a, b, key, ...callMatch(ratings, a, b, bestOf, choose?.(key, a, b, bestOf)) };
      if (blank && !m.mine) m = { ...m, winner: TBD, loser: TBD, p: m.winner === m.model ? m.p : 1 - m.p, open: true };
    }
    ms.push({ id, side, week, bestOf, label, from: from.map((x) => x.id), ...m });
    return ms.at(-1);
  };
  const seed = (k) => seeds[k - 1] ?? null;
  if (pairs) {
    // Heroic and Aegis (PlayOn's S48 brackets, both on the same nights): all 8 start upper,
    // round 1 as PlayOn paired it.
    const [u1, u2, u3, u4] = pairs.map(([a, b], i) => M(`u${i + 1}`, "upper", 1, a, b, 3, "Upper round 1"));
    const s1 = M("s1", "upper", 2, u1.winner, u2.winner, 3, "Upper semifinal", [u1, u2]);
    const s2 = M("s2", "upper", 2, u3.winner, u4.winner, 3, "Upper semifinal", [u3, u4]);
    const l1 = M("l1", "lower", 2, u1.loser, u2.loser, 3, "Lower round 1");
    const l2 = M("l2", "lower", 2, u3.loser, u4.loser, 3, "Lower round 1");
    // PlayOn leaves these open; crossed, so no one meets the team that just beat them again.
    const l3 = M("l3", "lower", 3, s2.loser, l1.winner, 3, "Lower round 2", [l1]);
    const l4 = M("l4", "lower", 3, s1.loser, l2.winner, 3, "Lower round 2", [l2]);
    const uf = M("uf", "upper", 4, s1.winner, s2.winner, 3, "Upper final", [s1, s2]);
    const l5 = M("l5", "lower", 4, l3.winner, l4.winner, 3, "Lower semifinal", [l3, l4]);
    const lf = M("lf", "lower", 5, uf.loser, l5.winner, 3, "Lower final", [l5]);
    M("gf", "final", 6, uf.winner, lf.winner, 5, "Grand final", [uf, lf]);
    return { matches: ms, pick: null, modelPick: null, fixed: true, pickSet, champion: ms.at(-1).winner };
  }
  // Seed 1 chooses 3 or 4: the model has it take whichever is weaker.
  const modelPick = fixed ? 4 : gameP(ratings, seed(4), seed(3)) > 0.5 ? 3 : 4, own = fixed ? null : choose?.("pick");
  const pick = own === 3 || own === 4 ? own : modelPick;
  const u1 = M("u1", "upper", 1, seed(1), seed(pick), 3, "Upper round 1");
  const u2 = M("u2", "upper", 1, seed(2), seed(pick === 4 ? 3 : 4), 3, "Upper round 1");
  let lbWinner;
  // 4 and 6 teams: PlayOn's S48 Explorer and Voyager brackets, one match a week after round 1.
  if (n === 4) {
    const l1 = M("l1", "lower", 2, u1.loser, u2.loser, 3, "Lower round 1");
    lbWinner = l1.winner;
    const uf = M("uf", "upper", 3, u1.winner, u2.winner, 3, "Upper final", [u1, u2]);
    const lf = M("lf", "lower", 4, uf.loser, lbWinner, 3, "Lower final", [l1]);
    M("gf", "final", 5, uf.winner, lf.winner, 5, "Grand final", [uf, lf]);
  } else if (n <= 6) {
    // The loser of seed 1's match meets seed 6, the other upper loser seed 5, unless PlayOn posted
    // it the other way round (S48 Voyager: seeds 5 and 6 were level on wins, and PlayOn's order
    // of the two wasn't the site's).
    const [x, y] = posted?.(u1.loser, seed(5)) || posted?.(u2.loser, seed(6)) ? [5, 6] : [6, 5];
    const l1 = M("l1", "lower", 2, u1.loser, seed(x), 3, "Lower round 1");
    const l2 = M("l2", "lower", 2, u2.loser, seed(y), 3, "Lower round 1");
    const uf = M("uf", "upper", 3, u1.winner, u2.winner, 3, "Upper final", [u1, u2]);
    const l3 = M("l3", "lower", 4, l1.winner, l2.winner, 3, "Lower semifinal", [l1, l2]);
    const lf = M("lf", "lower", 5, uf.loser, l3.winner, 3, "Lower final", [l3]);
    M("gf", "final", 6, uf.winner, lf.winner, 5, "Grand final", [uf, lf]);
  } else {
    // 5 v 8 and 6 v 7, unless PlayOn posted 5 v 7 and 6 v 8 (S47 Champion: seeds 7 and 8 the
    // other way round from the site's table).
    const alt = (posted?.(seed(5), seed(7)) || posted?.(seed(6), seed(8))) && !(posted?.(seed(5), seed(8)) && posted?.(seed(6), seed(7)));
    const l1 = M("l1", "lower", 1, seed(5), seed(alt ? 7 : 8), 3, "Lower round 1");
    const l2 = M("l2", "lower", 1, seed(6), seed(alt ? 8 : 7), 3, "Lower round 1");
    // Likewise the upper losers cross over when PlayOn posted it that way (S47 Champion: seed 1's
    // loser met the 6 v 8 winner). When it met both, the earlier one is this round (S46 Champion: seed 1's
    // loser met the other winner again in the lower semifinal).
    const met = (a, b) => (posted?.(a, b) ? posted.at?.(a, b) ?? 0 : Infinity);
    const cross = met(u1.loser, l2.winner) < met(u1.loser, l1.winner);
    const [f3, f4] = cross ? [l2, l1] : [l1, l2];
    const l3 = M("l3", "lower", 2, u1.loser, f3.winner, 3, "Lower round 2", [f3]);
    const l4 = M("l4", "lower", 2, u2.loser, f4.winner, 3, "Lower round 2", [f4]);
    const uf = M("uf", "upper", 3, u1.winner, u2.winner, 3, "Upper final", [u1, u2]);
    // PlayOn's S48 brackets: the loser of seed 1's match meets the 5 v 8 winner, seed 2's loser
    // the 6 v 7 winner. PlayOn lists 6 v 7 first, so each lower round 2 match sits beside the
    // one that feeds it.
    const swap = (x, y) => { const i = ms.indexOf(x), j = ms.indexOf(y); ms[i] = y; ms[j] = x; };
    swap(l1, l2); if (!cross) swap(l3, l4);
    const l5 = M("l5", "lower", 4, l3.winner, l4.winner, 3, "Lower semifinal", [l4, l3]);
    const lf = M("lf", "lower", 5, uf.loser, l5.winner, 3, "Lower final", [l5]);
    M("gf", "final", 6, uf.winner, lf.winner, 5, "Grand final", [uf, lf]);
  }
  return { matches: ms, pick, modelPick, fixed, pickSet, champion: ms.at(-1).winner };
}

// A finished bracket drawn from its own links (S35 and older; scripts/sync/past-brackets.js): each playoff series'
// `to` is [the series its winner went to, the one its loser went to], null for out. Those seasons' brackets came in
// several shapes, up to 16 teams, some with half of them starting in the lower bracket. Same matches as bracket(); weeks count back
// from the grand final, so a match is as late as the one it feeds allows. Null when no series has links.
export function linkedBracket(series, isByeId = () => false) {
  const list = series.filter((x) => x.post && x.to), of = new Map(list.map((x) => [x.id, x]));
  const gf = list.find((x) => x.to[0] == null);
  if (!gf) return null;
  const left = new Map();
  const depth = (x) => left.get(x.id) ?? left.set(x.id, x === gf ? 0 : 1 + Math.max(...x.to.filter((id) => of.has(id)).map((id) => depth(of.get(id))))).get(x.id);
  const weeks = Math.max(...list.map(depth)) + 1;
  const side = (x) => (x === gf ? "final" : x.to[1] != null ? "upper" : "lower");
  // Upper round 1 is one night, also where a loser's first lower match was a bye; the lower matches of that night share its week.
  const uppers = list.filter((x) => side(x) === "upper"), night = Math.min(...uppers.map((x) => x.time));
  const first = Math.min(...list.filter((x) => side(x) === "upper" || (side(x) === "lower" && Math.abs(x.time - night) < 86400)).map((x) => weeks - depth(x)));
  const week = (x) => (side(x) === "upper" && !uppers.some((y) => y.to[0] === x.id) ? first : weeks - depth(x));
  // The matches on the same side whose winners play in this one, the lines drawn into it.
  const from = (x) => list.filter((y) => y.to[0] === x.id && (x === gf || side(y) === side(x))).sort((a, b) => a.id - b.id);
  const lowerWeeks = [...new Set(list.filter((x) => side(x) === "lower").map(week))].sort((a, b) => a - b);
  const upperWeeks = [...new Set(list.filter((x) => side(x) === "upper").map(week))].sort((a, b) => a - b);
  const label = (x) => {
    if (x === gf) return "Grand final";
    const s = side(x), k = (s === "upper" ? upperWeeks : lowerWeeks).indexOf(week(x)), name = s === "upper" ? "Upper" : "Lower";
    if (x.to[0] === gf.id) return `${name} final`;
    if ((s === "lower" || k > 0) && of.get(x.to[0])?.to[0] === gf.id) return `${name} semifinal`;
    return `${name} round ${k + 1}`;
  };
  const matches = [], count = { upper: 0, lower: 0 };
  const add = (x) => {
    const fs = from(x).map(add), s = side(x), a = isByeId(x.home) ? null : x.home, b = isByeId(x.away) ? null : x.away;
    const base = { id: x === gf ? "gf" : `${s === "upper" ? "u" : "l"}${++count[s]}`, side: s, week: week(x), bestOf: seriesBestOf(x) ?? 3, label: label(x), from: fs.map((m) => m.id), a, b };
    const done = isPlayed(x) && x.home_score !== x.away_score, home = x.home_score > x.away_score;
    if (!done) matches.push({ ...base, winner: TBD, loser: TBD, open: true });
    else if ((a == null) !== (b == null) && (home ? a : b) != null) matches.push({ ...base, winner: a ?? b, loser: null, bye: true });
    else matches.push({ ...base, winner: home ? a : b, loser: home ? b : a, real: true, mine: false, series_id: x.id, score: [Math.max(x.home_score, x.away_score), Math.min(x.home_score, x.away_score)], result: [x.home_score, x.away_score] });
    return matches.at(-1);
  };
  add(gf);
  return { matches, linked: true, pick: null, modelPick: null, fixed: true, pickSet: true, champion: matches.at(-1).winner };
}

// ---------- the whole picture ----------

// A finished season's bracket as PlayOn played it (its series carry `post`, lib/divisions.js
// isPostseason): its first night's four series pair off the 8 teams. One whose two teams both
// play again is upper round 1 (the loser drops down); one whose loser is never seen again is lower
// round 1. Each side's best-ranked team (tableIds order) takes its top slot (1, or 5) with its real
// opponent across (4, or 8), and the other pair 2 v 3 (6 v 7), so bracket() draws round 1 as
// played. The slots aren't the table's seeds (S47 Challenger put 9 to 5 Guys, 5th, in the upper
// bracket; S47 Heroic's upper round 1 was 1 v 2). A bye (an opponent
// not in tableIds: S45 Warrior's seven-team bracket) leaves its slot null. Null when it doesn't read that way.
export function playedSeeds(tableIds, series) {
  const post = series.filter((x) => x.post && x.home != null && x.away != null && x.time).sort((a, b) => a.time - b.time);
  if (!post.length) return null;
  // Round 1's night, give or take a match played a couple of days early (S43 Heroic).
  let night = post.filter((x) => x.time - post[0].time < 3 * 86400);
  // One of the four a week late (S46 Challenger): the first four series, if they're eight teams.
  if (night.length === 3 && new Set(post.slice(0, 4).flatMap((x) => [x.home, x.away])).size === 8) night = post.slice(0, 4);
  const teams = new Set(night.flatMap((x) => [x.home, x.away]));
  const order = (t) => { const i = tableIds.indexOf(t); return i < 0 ? Infinity : i; };
  // Four teams (S42 Explorer): both matches upper, the best-placed team 1 and the other pair's 2; who
  // seed 1 met settles 3 and 4 (bracket's pick).
  if (night.length === 2 && teams.size === 4 && !post.some((x) => !teams.has(x.home) || !teams.has(x.away))) {
    const [p, q] = night.map((x) => [x.home, x.away].sort((a, b) => order(a) - order(b))).sort((a, b) => order(a[0]) - order(b[0]));
    return [p[0], q[0], q[1], p[1]];
  }
  if (night.length !== 4 || teams.size !== 8) return null;
  const later = post.filter((x) => !night.includes(x)).flatMap((x) => [x.home, x.away]);
  const again = (t) => later.includes(t);
  const upper = night.filter((x) => again(x.home) && again(x.away)), lower = night.filter((x) => !(again(x.home) && again(x.away)));
  if (upper.length !== 2 || lower.length !== 2) return null;
  const best = (x) => Math.min(order(x.home), order(x.away));
  const side = ([p, q]) => {
    const [a, b] = best(p) <= best(q) ? [p, q] : [q, p];
    const top = order(a.home) <= order(a.away) ? [a.home, a.away] : [a.away, a.home];
    const two = order(b.home) <= order(b.away) ? [b.home, b.away] : [b.away, b.home];
    return [top[0], two[0], two[1], top[1]]; // slots 1, 2, 3, 4 (or 5–8): top v 4th, 2nd v 3rd
  };
  return [...side(upper), ...side(lower)].map((t) => (tableIds.includes(t) ? t : null));
}

// teams/series: a division's data. split: Heroic/Aegis, one league in divisions A and B (the
// admin on Discord, 2026-10-05): each division's 1st–4th play Aegis, 5th–8th Heroic. PlayOn's S48
// brackets start all 8 in the upper bracket, round 1 as PlayOn posted it (postedRoundOne). Before
// it's posted: the divisions alternate into seeds 1–8 (A1, B1, A2, B2, A3, B3, A4, B4) and round 1
// is Aegis's, A1 v B2, B3 v A4, B1 v A2, A3 v B4. Those brackets come back in `brackets`
// (named, with each seed's label).
// `call` picks group-stage results and `choose` tiebreaker and bracket winners (a viewer's own
// picks); whatever they leave open goes the model's way.
// `blank`: bracket matches nobody picked stay open (see bracket).
// `asPicked`: the bracket exactly as `choose` picks it, played bracket matches ignored (a
// submitted playoff bracket, kept as it was sent). Tiebreakers still take their results.
export function playoffPicture(teams, series, ratings, { split = false, call, choose: own, blank = false, version = HEROIC_DEFAULT, asPicked = false } = {}) {
  const projected = projectSeries(teams, series, ratings, call);
  // Played postseason series settle their tiebreaker or bracket match, ahead of anyone's pick.
  const actual = postResults(series);
  // Without picks or results, `choose` stays unset so the model's own wording stays (1v1 mids).
  const choose = own || actual.any ? (k, a, b, ...rest) => actual.winner(k, a, b, rest[0]) ?? own?.(k, a, b, ...rest) : undefined;
  const divs = [...new Set(teams.map((t) => t.division ?? ""))].sort();
  const out = {
    series: projected,
    divisions: divs.map((div) => {
      const ids = teams.filter((t) => (t.division ?? "") === div && inTable(t)).map((t) => t.id);
      const mine = projected.filter((s) => ids.includes(s.home) || ids.includes(s.away));
      const lines = linesFor(ids.length, split, version);
      // A past season's posted postseason series (`post`) are all bracket matches: one between two teams
      // level in the table isn't their tiebreaker (S46 Champion's NAD2L Revivalists v High Ground Homies).
      const past = series.some((x) => x.post != null);
      const table = resolveTable(ids, mine, ratings, lines.filter((l) => l.after < ids.length), past ? own : choose);
      // A finished season's bracket is the one it played (playedSeeds); else the table's top 8.
      const seeds = playedSeeds(table.rows.map((r) => r.id), series.filter((x) => ids.includes(x.home) || ids.includes(x.away))) ?? table.rows.slice(0, 8).map((r) => r.id);
      if (!past) for (const tb of table.tiebreakers) for (const m of tb.matches) actual.mark(m);
      if (split) return { division: div, lines, ...table, bracket: null };
      const linked = past ? linkedBracket(series, (id) => isBye(teams.find((t) => t.id === id))) : null;
      if (linked) return { division: div, lines, ...table, bracket: linked };
      return { division: div, lines, ...table, bracket: asPicked ? bracket(seeds, ratings, own, { blank }) : actual.markAll(bracket(seeds, ratings, actual.chooser(seeds, choose), { blank, pickSet: actual.seedPick(seeds) != null, posted: actual.posted })) };
    }),
  };
  if (split) {
    const [A, B] = out.divisions;
    // Seeds alternate A and B: place from+1 of each, then from+2, ... (a missing one is a bye).
    out.brackets = [["Aegis", 0], ["Heroic", 4]].map(([name, from]) => {
      const seeds = [], labels = new Map();
      for (let k = 0; k < 4; k++) for (const dv of [A, B]) {
        const id = dv?.rows[from + k]?.id ?? null;
        seeds.push(id);
        if (id != null) labels.set(id, `${dv.division}${from + k + 1}`);
      }
      const posted = postedRoundOne(seeds, series);
      const pairs = posted ?? [[0, 3], [5, 6], [1, 2], [4, 7]].map(([a, b]) => [seeds[a] ?? null, seeds[b] ?? null]);
      const opts = { blank, pairs, pickSet: !!posted };
      return { name, labels, bracket: asPicked ? bracket(seeds, ratings, own, opts) : actual.markAll(bracket(seeds, ratings, choose, opts)) };
    });
  }
  return out;
}

// A bracket's round 1 as PlayOn posted it: four series on one night that pair off all 8 of its
// teams, in PlayOn's order (series id). Null until they're posted.
function postedRoundOne(seeds, series) {
  const mine = new Set(seeds.filter((x) => x != null));
  if (mine.size !== 8) return null;
  const post = series.filter((s) => isPostseason(s) && mine.has(s.home) && mine.has(s.away) && s.time);
  for (const s of post) {
    const night = post.filter((x) => Math.abs(x.time - s.time) < 86400);
    const teams = new Set(night.flatMap((x) => [x.home, x.away]));
    if (night.length === 4 && teams.size === 8) return night.sort((x, y) => Number(x.id) - Number(y.id)).map((x) => [x.home, x.away]);
  }
  return null;
}

// ---------- the postseason as played ----------

// Played postseason series (lib/divisions.js isPostseason) as match results. winner(key, a, b):
// the winner of the match between a and b with that key, when they've played it. The same two
// teams can meet twice (upper round 1, then the grand final): their series go to their matches
// in the order the matches ask, oldest series first, and a key keeps the one it got. mark(m)
// flags a match decided that way (`real`, with the series' score from a's side), markAll a
// bracket's. seedPick(seeds): seed 1's opponent (3 or 4) from a posted bracket series or CONFIRMED_PICKS, else
// null. chooser(seeds, choose): `choose` with that pick in it.
function postResults(series) {
  const byPair = new Map();
  for (const s of series.filter((x) => isPostseason(x) && isPlayed(x) && x.home_score !== x.away_score).sort((x, y) => (x.time ?? 0) - (y.time ?? 0))) {
    const k = pairKey(s.home, s.away);
    (byPair.get(k) ?? byPair.set(k, []).get(k)).push(s);
  }
  const taken = new Map(), used = new Map();
  // A series only settles its match once a team has won it: Bo5 grand final at 2–1 is still
  // being played. bestOf unknown: any lead counts (the old reading).
  // A series the admins confirmed over (lib/divisions.js CONFIRMED_FINAL) counts at its score.
  // A series played at another best-of (SERIES_BEST_OF) is read at that one.
  const won = (s, bestOf) => CONFIRMED_FINAL.includes(s.id) || Math.max(s.home_score, s.away_score) >= Math.ceil((seriesBestOf(s) ?? bestOf ?? 1) / 2);
  const seriesFor = (key, a, b, bestOf) => {
    if (taken.has(key)) return taken.get(key);
    if (a == null || b == null || a === TBD || b === TBD || !key || key.startsWith("mid:") || key === "pick") return null;
    const pk = pairKey(a, b), n = used.get(pk) ?? 0, s0 = byPair.get(pk)?.[n] ?? null, s = s0 && won(s0, bestOf) ? s0 : null;
    if (s) { used.set(pk, n + 1); taken.set(key, s); }
    return s;
  };
  // A bracket series PlayOn has posted settles the pairing before it's played. Seed 1 can meet
  // the other one later too (Warrior's upper final, posted a week early, was seed 1 v seed 3
  // after seed 1 picked 4), so the earlier of the two first meetings is round 1.
  const firstMet = new Map();
  for (const s of series.filter(isPostseason)) { const k = pairKey(s.home, s.away); firstMet.set(k, Math.min(firstMet.get(k) ?? Infinity, s.time ?? 0)); }
  const confirmed = (a, b) => CONFIRMED_PICKS.some(([x, y]) => pairKey(x, y) === pairKey(a, b));
  const metAt = (a, b) => (a == null || b == null ? Infinity : confirmed(a, b) ? -Infinity : firstMet.get(pairKey(a, b)) ?? Infinity);
  const seedPick = ([s1, , s3, s4]) => { const t3 = metAt(s1, s3), t4 = metAt(s1, s4); return t3 === Infinity && t4 === Infinity ? null : t3 <= t4 ? 3 : 4; };
  const winnerOf = (s) => (s.home_score > s.away_score ? s.home : s.away);
  // A week 8 tiebreaker with no result on PlayOn (the admins announced it, PlayOn never posted it)
  // is settled by the bracket: when only one of its two teams plays a postseason series against
  // anyone else, that team won it. (Champion S48: Helmets On got the 8th seed over SWM.Twinks.)
  // Only PlayOn's own series count: the announced ones (lib/divisions.js ANNOUNCED, string ids)
  // are the tiebreakers themselves, like Heroic's two-step play-in.
  const inPost = (t, other) => series.some((s) => typeof s.id === "number" && isPostseason(s) && (s.home === t || s.away === t) && s.home !== other && s.away !== other && s.home != null && s.away != null);
  const tbWinner = (key, a, b) => {
    if (!key?.startsWith("tb:") || a == null || b == null || a === TBD || b === TBD) return undefined;
    const ia = inPost(a, b), ib = inPost(b, a);
    return ia === ib ? undefined : ia ? a : b;
  };
  const mark = (m) => {
    const s = m.key ? taken.get(m.key) : null;
    if (!s) return m;
    const [x, y] = s.home === m.a ? [s.home_score, s.away_score] : [s.away_score, s.home_score];
    return Object.assign(m, { real: true, mine: false, series_id: s.id, bestOf: seriesBestOf(s) ?? m.bestOf, score: [Math.max(x, y), Math.min(x, y)], result: [x, y] });
  };
  return {
    any: byPair.size > 0 || series.some(isPostseason),
    winner: (key, a, b, bestOf) => { const s = seriesFor(key, a, b, bestOf); return s ? winnerOf(s) : tbWinner(key, a, b); },
    mark,
    markAll: (b) => { if (b) for (const m of b.matches) mark(m); return b; },
    seedPick,
    // posted.at: when PlayOn has them first meeting, for a pair that met twice.
    posted: Object.assign((a, b) => a != null && b != null && a !== TBD && b !== TBD && firstMet.has(pairKey(a, b)), { at: (a, b) => firstMet.get(pairKey(a, b)) }),
    chooser: (seeds, choose) => (k, ...rest) => (k === "pick" ? seedPick(seeds) ?? choose?.(k, ...rest) : choose?.(k, ...rest)),
  };
}

// The postseason as the schedule stands: for each postseason series, what it is ({ kind:
// "tiebreak" or "bracket", label, bestOf, bracket name for Heroic/Aegis }), when the bracket
// locks (the first bracket series' start, null until one is scheduled) and each bracket match
// already decided ({ bracket, id, label, winner, teams }). From the model's picture with the real
// results in, so a pairing nobody has played yet is matched to the match the model expects.
export function postseason(teams, series, ratings, { split = false, version = HEROIC_DEFAULT } = {}) {
  const post = series.filter(isPostseason);
  const out = { roles: new Map(), lock: null, decided: [], bracketTeams: new Map() };
  if (!post.length) return out;
  if (bracketLost(post)) { for (const s of post) out.roles.set(s.id, { kind: "bracket", label: "Playoffs", bestOf: seriesBestOf(s) ?? 3 }); return out; }
  const pic = playoffPicture(teams, series, ratings, { split, version });
  const tbs = pic.divisions.flatMap((dv) => dv.tiebreakers.flatMap((tb) => tb.matches));
  const brackets = split ? pic.brackets.map((b) => [b.name, b.bracket]) : pic.divisions.map((dv) => ["", dv.bracket]);
  for (const s of post) {
    const pk = pairKey(s.home, s.away);
    const byId = (m) => m.series_id === s.id;
    const tb = tbs.find(byId) ?? tbs.find((m) => !m.real && pairKey(m.a, m.b) === pk);
    if (tb) { out.roles.set(s.id, { kind: "tiebreak", label: "Tiebreaker", bestOf: tb.bestOf ?? 1 }); continue; }
    for (const [name, b] of brackets) {
      const m = b?.matches.find(byId) ?? b?.matches.find((x) => !x.real && x.a !== TBD && x.b !== TBD && x.a != null && x.b != null && pairKey(x.a, x.b) === pk);
      if (m) { out.roles.set(s.id, { kind: "bracket", label: name ? `${name} ${m.label.toLowerCase()}` : m.label, bestOf: seriesBestOf(s) ?? m.bestOf, bracket: name, match: m.id }); break; }
    }
    if (!out.roles.has(s.id)) out.roles.set(s.id, { kind: "bracket", label: "Playoffs", bestOf: 3 });
  }
  const starts = post.filter((s) => out.roles.get(s.id)?.kind === "bracket" && s.time).map((s) => s.time);
  out.lock = starts.length ? Math.min(...starts) : null;
  for (const [name, b] of brackets) out.bracketTeams.set(name, new Set((b?.matches ?? []).flatMap((m) => [m.a, m.b]).filter((x) => x != null && x !== TBD)));
  for (const [name, b] of brackets) for (const m of b?.matches ?? []) if (m.real) out.decided.push({ bracket: name, id: m.id, label: m.label, winner: m.winner, teams: [m.a, m.b] });
  return out;
}

// One saved bracket's points: 1 for each decided bracket match whose winner the person picked
// for that match (their pick for it may have had other teams in it, so the match is found by
// its id and, for Heroic/Aegis, by the bracket its picked winner belongs to). Tiebreakers and
// seed 1's pick don't score here (tiebreakers are series picks on the Predictions tab).
// picks: { "<match id>:<pair>": winner team id }. bracketTeams: bracket name -> Set of its teams.
export function bracketPoints(picks, decided, bracketTeams = new Map()) {
  let points = 0;
  for (const m of decided) {
    const teamsHere = bracketTeams.get(m.bracket);
    const mine = Object.entries(picks).filter(([k, w]) => k.startsWith(`${m.id}:`) && (!teamsHere || teamsHere.has(w)));
    if (mine.some(([, w]) => w === m.winner)) points++;
  }
  return { points, of: decided.length };
}

// ---------- submitted playoff brackets ----------

// Where each team stands going into each playoff week: Map team -> { [week]: "upper", "lower",
// "out" or null (not known yet) } for weeks 2 to the grand final's, plus the week after it
// (the champion, the only team still in). A team starts on the side of its first match, drops
// to "lower" when it loses an upper match and is "out" when it loses a lower one or the grand
// final. `decided(m)`: whether a match's result counts (played, or picked).
export function standings(b, decided = (m) => m.winner !== TBD) {
  const out = new Map();
  if (!b) return out;
  const last = Math.max(...b.matches.map((m) => m.week));
  const teams = new Set(b.matches.flatMap((m) => [m.a, m.b]).filter((x) => x != null && x !== TBD));
  for (const t of teams) {
    const by = {};
    for (let w = 2; w <= last + 1; w++) {
      const ms = b.matches.filter((m) => m.week < w && (m.a === t || m.b === t)).sort((x, y) => x.week - y.week);
      if (!ms.length || ms.some((m) => !m.bye && !decided(m))) { by[w] = null; continue; }
      let side = ms[0].side;
      for (const m of ms) if (!m.bye && m.loser === t) side = m.side === "upper" ? "lower" : "out";
      by[w] = side;
    }
    out.set(t, by);
  }
  return out;
}

// A submitted bracket's points: each playoff week (from week 2, plus being champion) that a team
// the person had still in is really still in scores ROUND_POINTS, or half that when it's there a
// tier lower than they had it (they had it upper, it's in the lower bracket). A team doing better
// than picked scores in full. Weeks not decided yet don't count. pred/actual: the person's
// bracket (asPicked) and the bracket as played, matched by name for Heroic/Aegis.
export const ROUND_POINTS = 10;
export function survivalPoints(pred, actual) {
  const P = standings(pred), A = standings(actual, (m) => m.real);
  const teams = new Map();
  let points = 0;
  for (const [t, wk] of A) {
    let pts = 0;
    for (const [w, a] of Object.entries(wk)) {
      const p = P.get(t)?.[w];
      if (!a || a === "out" || !p || p === "out") continue;
      pts += p === "upper" && a === "lower" ? ROUND_POINTS / 2 : ROUND_POINTS;
    }
    teams.set(t, pts);
    points += pts;
  }
  return { points, teams };
}

// A submitted bracket with its fix: the fix only fills keys the bracket doesn't have, so nothing
// already sent changes. A fix is sent once, when the bracket's layout changed after it was
// submitted (S48: PlayOn's lower round 2 and weeks) and some matches have pairings it has no
// pick for.
export const withFix = (picks, fix) => ({ ...(fix ?? {}), ...picks });
// How many matches a submitted bracket has no pick for: both teams known from its own picks,
// nobody picked. 0 for a whole bracket.
export function openPicks(teams, series, ratings, picks, { split = false, version = HEROIC_DEFAULT } = {}) {
  const bs = bracketsOf(playoffPicture(teams, series, ratings, { split, version, choose: (k) => picks[k], blank: true, asPicked: true }), split);
  return bs.reduce((n, [, b]) => n + b.matches.filter((m) => m.open).length, 0);
}

// A picture's brackets as [name, bracket]: Aegis and Heroic, or each division's own.
export const bracketsOf = (pic, split = false) => (split ? pic.brackets.map((b) => [b.name, b.bracket]) : pic.divisions.filter((dv) => dv.bracket).map((dv) => [dv.division, dv.bracket]));
// Whether a league's seeds are settled: no group-stage series left and every week 8 tiebreaker
// played. Then Predict's bracket is one to submit (see survivalPoints).
export const seedsSettled = (pic) => !pic.series.some((s) => s.projected && !s.bye) && pic.divisions.every((dv) => dv.tiebreakers.every((tb) => tb.matches.every((m) => m.real)));
// A submitted bracket (picks: match key -> winner) scored against the bracket as played: total
// points, each team's, and the champion(s) it picked.
export function playoffScore(teams, series, ratings, picks, { split = false, version = HEROIC_DEFAULT } = {}) {
  const actual = bracketsOf(playoffPicture(teams, series, ratings, { split, version, blank: true }), split);
  const mine = bracketsOf(playoffPicture(teams, series, ratings, { split, version, choose: (k) => picks[k], blank: true, asPicked: true }), split);
  const byTeam = new Map();
  let points = 0;
  mine.forEach(([, b], i) => {
    const r = survivalPoints(b, actual[i]?.[1]);
    points += r.points;
    for (const [t, x] of r.teams) byTeam.set(t, x);
  });
  return { points, teams: byTeam, champions: mine.map(([n, b]) => [n, b.champion]) };
}

// The dividing lines in a division's table.
// `col` names the line's column on Possibilities: "this line or better", or with `band` just
// the places between the line before and this one (Heroic/Aegis's four brackets).
// `unplayed`: a line whose ties AD2L settles as seed order, without games.
// S48's week 8 announcement (Discord, 2026-10-11) set no game for a tie across Heroic's
// upper/lower line (A: Abz Jr, Josh A. Chaos and cheerful on 7 wins for 2 upper places), where
// the rules' table plays one. Both readings are kept as versions: "announced" settles it as
// seed order (SoS first), "rules" plays it. New season: drop the choice.
export const HEROIC_VERSIONS = [["announced", "As announced"], ["rules", "By the rules"]];
export const HEROIC_DEFAULT = "announced";
function linesFor(n, split, version = HEROIC_DEFAULT) {
  return split
    ? [{ after: 2, above: "Aegis upper bracket", below: "Aegis lower bracket", col: "Aegis upper", band: true },
      { after: 4, above: "Aegis lower bracket", below: "Heroic upper bracket", col: "Aegis lower", band: true },
      { after: 6, above: "Heroic upper bracket", below: "Heroic lower bracket", col: "Heroic upper", band: true, ...(version === "announced" && { unplayed: true }) },
      { after: 8, above: "Heroic lower bracket", below: "out", col: "Heroic lower", band: true }]
    : n >= 8 ? [{ after: 4, above: "upper bracket", below: "lower bracket", col: "Starts upper" }, { after: 8, above: "playoffs", below: "out", col: "Makes playoffs" }]
    : n > 4 ? [{ after: 4, above: "upper bracket", below: "lower bracket", col: "Starts upper" }] : [];
}

// ---------- every possible outcome ----------

// Every way the open series can go (2–0 either way or 1–1), and for each, every way the week 8
// tiebreakers it sets up can go. `weight`: "equal" counts outcomes (each result of a series a
// third, each tiebreaker winner a half); "model" weighs them by the model's odds. Up to
// 3^maxExact outcomes are listed exactly; past that, or while weeks aren't posted (their
// pairings depend on the results), `samples` random outcomes stand in. Ties settle as on the
// rest of the page, except a 1v1 mid, which is counted every way (half each for two teams).
// Per division: dist (team id → chance of each place, 1st first), exact / unposted / open /
// count / total, and when exact, scenarios ({ res: outcome index per open series, w, at: team
// id → Map "place|its week 8 results" → chance within that outcome }).
export function possibilities(teams, series, ratings, { split = false, weight = "equal", samples = 4000, rng = Math.random, maxExact = 9, version = HEROIC_DEFAULT } = {}) {
  const odds = (s) => (weight === "model" ? matchOdds(ratings, s.home, s.away) : { home: 1 / 3, tie: 1 / 3, away: 1 / 3 });
  // A division's results never move another's table, so each is worked out on its own
  // (Heroic: 3^6 and 3^5 outcomes rather than 3^11).
  const divisions = [...new Set(teams.map((t) => t.division ?? ""))].sort().map((div) => {
    const dTeams = teams.filter((t) => (t.division ?? "") === div), inDiv = new Set(dTeams.map((t) => t.id));
    const dSeries = groupStage(series).filter((s) => inDiv.has(s.home) && inDiv.has(s.away));
    const teamOf = new Map(dTeams.map((t) => [t.id, t]));
    const open = dSeries.filter((s) => !isPlayed(s) && !isBye(teamOf.get(s.home)) && !isBye(teamOf.get(s.away)));
    const unposted = projectSeries(dTeams, dSeries, ratings).some((s) => s.paired);
    const exact = !unposted && open.length <= maxExact;
    const ids = dTeams.filter(inTable).map((t) => t.id);
    const lines = linesFor(ids.length, split, version);
    const dv = { division: div, ids, lines, dist: new Map(ids.map((id) => [id, new Array(ids.length).fill(0)])), scenarios: [], events: new Map(),
      exact, unposted, open: exact ? open : null, count: exact ? 3 ** open.length : samples, total: 0 };
    const run = (call, w, res) => {
      dv.total += w;
      const mine = projectSeries(dTeams, dSeries, ratings, call);
      const at = new Map(), ev = new Map();
      // Every branch of the tiebreakers: a tape of choices (0 = first team, 1 = second), stepped
      // like a binary counter over the choices each run actually made.
      let tape = [];
      for (;;) {
        const used = [];
        let bw = 1;
        const choose = (key, a, b, bestOf, p) => {
          const c = tape[used.length] ?? 0;
          used.push(c);
          // A 1v1 mid comes with its own chance (the model rates teams, not mid players).
          const pa = p ?? (weight === "model" ? bestOfP(gameP(ratings, a, b), bestOf ?? 1) : 0.5);
          bw *= c ? 1 - pa : pa;
          return c ? b : a;
        };
        const t = resolveTable(ids, mine, ratings, lines.filter((l) => l.after < ids.length), choose);
        // Each week 8 tiebreaker and 1v1 mid this branch comes to, once per branch.
        const seen = new Set();
        const note = (key, info) => {
          if (seen.has(key)) return;
          seen.add(key);
          const e = dv.events.get(key) ?? dv.events.set(key, { key, ...info, p: 0, best: 0 }).get(key);
          e.p += w * bw;
          // Details that differ by outcome (a 1v1's SoS and records): the likeliest one's.
          if (w * bw > e.best) Object.assign(e, info, { best: w * bw });
          if (exact) ev.set(key, (ev.get(key) ?? 0) + bw);
        };
        for (const tb of t.tiebreakers) {
          const teams = [...tb.teams].sort((x, y) => (x < y ? -1 : 1));
          note(`tb|${tb.line.after}|${teams.join("-")}`, { kind: "tb", line: tb.line, teams, wins: tb.wins, slots: tb.slots, places: tb.places });
        }
        for (const m of t.mids) note(`mid|${m.purpose}|${m.line?.after ?? ""}|${m.teams.join("-")}|${m.places.join("-")}`, { kind: "mid", ...m, wins: t.rows.find((r) => r.id === m.teams[0]).wins });
        for (const row of t.rows) {
          dv.dist.get(row.id)[row.place - 1] += w * bw;
          if (exact) {
            // Keyed "place|its own week 8 results" ("w<opp id>" won v, "l<opp id>" lost to).
            const tb = t.tiebreakers.flatMap((x) => x.matches).filter((m) => m.a === row.id || m.b === row.id)
              .map((m) => (m.winner === row.id ? `w${m.loser}` : `l${m.winner}`)).join(",");
            const m = at.get(row.id) ?? new Map(), k = `${row.place}|${tb}`;
            m.set(k, (m.get(k) ?? 0) + bw);
            at.set(row.id, m);
          }
        }
        let k = used.length - 1;
        while (k >= 0 && used[k] === 1) k--;
        if (k < 0) break;
        tape = [...used.slice(0, k), 1];
      }
      if (exact) dv.scenarios.push({ res, w, at, ev });
    };
    if (exact) {
      const idx = new Map(open.map((s, i) => [s.id, i]));
      for (let n = 0; n < 3 ** open.length; n++) {
        const res = open.map((_, i) => Math.floor(n / 3 ** i) % 3);
        const w = open.reduce((x, s, i) => x * odds(s)[OUTCOMES[res[i]]], 1);
        if (w > 0) run((s) => OUTCOMES[res[idx.get(s.id)]], w, res);
      }
    } else {
      for (let n = 0; n < samples; n++) run((s) => {
        const o = odds(s), u = rng();
        return u < o.home ? "home" : u < o.home + o.tie ? "tie" : "away";
      }, 1);
    }
    for (const arr of dv.dist.values()) for (let i = 0; i < arr.length; i++) arr[i] /= dv.total || 1;
    for (const e of dv.events.values()) e.p /= dv.total || 1;
    return dv;
  });
  return { exact: divisions.every((dv) => dv.exact), divisions };
}

// What it takes for `id` to finish `place` (exact possibilities only): the outcomes where it
// can, merged into groups. Each group: `masks` (one per open series; bits 1 = home 2–0, 2 = 1–1,
// 4 = away 2–0, so 7 = any result), `tb` (what week 8 has to do: "" nothing; else its own
// results, "w<id>" beat / "l<id>" lose to, comma-joined, or "*" when it rests on other teams'
// tiebreakers) and `p`, the group's share of everything by the same weighting.
export function pathsTo(dv, id, place, total = 1) {
  return mergePaths(dv, total, (sc) => [...(sc.at.get(id) ?? [])].filter(([k]) => Number(k.split("|")[0]) === place).map(([k, x]) => [k.split("|")[1], x]));
}
// What leads to a week 8 tiebreaker or 1v1 mid (a `dv.events` key): the same groups, `tb` "*"
// where it also rests on how week 8 goes.
export const pathsToEvent = (dv, key, total = 1) => mergePaths(dv, total, (sc) => (sc.ev.has(key) ? [["", sc.ev.get(key)]] : []));

// `pick(scenario)`: [[week 8 results, share of its week 8 branches]] where it happens.
function mergePaths(dv, total, pick) {
  let cubes = [];
  for (const sc of dv.scenarios) {
    const here = pick(sc);
    const q = here.reduce((a, [, x]) => a + x, 0);
    if (q < 1e-9) continue;
    const masks = sc.res.map((o) => 1 << o);
    // Every week 8 branch gets here: week 8 doesn't matter.
    if (q > 1 - 1e-9) { cubes.push({ masks, tb: "", p: sc.w / total }); continue; }
    for (const [k, x] of here) cubes.push({ masks, tb: k || "*", p: (sc.w * x) / total });
  }
  const n = cubes[0]?.masks.length ?? 0;
  // Two groups that differ in one series only merge into one; repeat until nothing merges.
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < n; i++) {
      const groups = new Map();
      for (const c of cubes) {
        const k = `${c.tb}|${c.masks.map((m, j) => (j === i ? "*" : m)).join(",")}`;
        const g = groups.get(k);
        if (g) { g.masks[i] |= c.masks[i]; g.p += c.p; changed = true; } else groups.set(k, { ...c, masks: [...c.masks] });
      }
      cubes = [...groups.values()];
    }
  }
  return cubes.sort((a, b) => b.p - a.p);
}

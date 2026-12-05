// How a finished league's teams finished: the Teams page's Final standings and Group stage views
// (pages/standings.js). Pure, tested in test/finish.test.js.
import { isPlayed, gameWins } from "./schedule.js";
import { ordinal } from "./ranks.js";

// A mini's file has no stages (its series are made from its games, scripts/sync): its group stage
// is the first league night, so every series more than 12 hours after the first is a playoff
// series (`post`, as a past season's carry; lib/divisions.js isPostseason). Returns the series
// marked, and when the group stage ended.
export function miniStages(series) {
  const times = series.map((s) => s.time).filter(Boolean);
  if (!times.length) return { series, regularEnd: null };
  const end = Math.min(...times) + 12 * 3600;
  return { series: series.map((s) => ({ ...s, post: (s.time ?? 0) > end })), regularEnd: end };
}

// The group stage order. rows: [{ id, w, l, gw, gl, sos }] from the group stage's series (`series`).
// AD2L ranks by game wins; a mini (groups of 4, Bo1s) by its series record first. Level teams go
// by a tiebreaker series between them if one was played (`tiebreaks`: played series), else
// strength of schedule, head to head (games won between them), the record against the highest
// common opponent (as lib/playoffs.js seeds the playoffs), then game difference. Returns the ids in order.
export function groupOrder(rows, { mini = false, tiebreaks = [], series = [] } = {}) {
  const tb = (a, b) => {
    for (const s of tiebreaks) {
      if (!isPlayed(s) || s.home_score === s.away_score) continue;
      const won = s.home_score > s.away_score ? s.home : s.away;
      if ((s.home === a && s.away === b) || (s.home === b && s.away === a)) return won === a ? -1 : 1;
    }
    return 0;
  };
  const played = series.filter(isPlayed);
  const wins = gameWins(played);
  // a's net games against b.
  const vs = (a, b) => played.filter((s) => (s.home === a && s.away === b) || (s.home === b && s.away === a))
    .reduce((x, s) => x + (s.home === a ? s.home_score - s.away_score : s.away_score - s.home_score), 0);
  const opps = (t) => new Set(played.filter((s) => s.home === t || s.away === t).map((s) => (s.home === t ? s.away : s.home)));
  const hco = (a, b) => {
    const ob = opps(b), common = [...opps(a)].filter((o) => ob.has(o) && o !== a && o !== b);
    if (!common.length) return 0;
    const top = Math.max(...common.map((o) => wins.get(o) ?? 0));
    return -common.filter((o) => (wins.get(o) ?? 0) === top).reduce((x, o) => x + vs(a, o) - vs(b, o), 0);
  };
  const record = mini ? (a, b) => b.w - a.w || a.l - b.l || b.gw - a.gw : (a, b) => b.gw - a.gw;
  return [...rows].sort((a, b) => record(a, b) || tb(a.id, b.id) || (b.sos ?? 0) - (a.sos ?? 0) || -vs(a.id, b.id) || hco(a.id, b.id) || (b.gw - b.gl) - (a.gw - a.gl)).map((r) => r.id);
}

// Each team's place in its own group, for a mini (groups of 4). Its file doesn't name the groups,
// but teams only meet their own group in the group stage, so the teams linked by its series
// (`series`) are a group. `order`: every team in group stage order. Returns Map(id -> place).
export function groupPlaces(order, series) {
  const group = new Map(order.map((id) => [id, id]));
  for (const s of series.filter(isPlayed)) {
    const a = group.get(s.home), b = group.get(s.away);
    if (a == null || b == null || a === b) continue;
    for (const [id, g] of group) if (g === b) group.set(id, a);
  }
  const count = new Map(), out = new Map();
  for (const id of order) {
    const g = group.get(id), n = (count.get(g) ?? 0) + 1;
    count.set(g, n);
    out.set(id, n);
  }
  return out;
}

// Final standings from the playoff bracket's played series (`bracket`, tiebreakers left out) and
// the group order (`order`, every team). Each series is one round deeper than the deeper of its
// two teams' previous series, so a single or double elimination bracket reads the same way: a
// team goes out at the depth of its last series, and teams out at the same depth share a place
// (5th–6th). The champion won the last series. Teams not in the bracket follow, in group order.
// Returns [{ id, place, to, label, champion, playoffs: { w, l } | null }] in order, or null
// when no bracket series has a winner.
// single: a single-elimination bracket with byes (a mini's): places go by how far from the grand final
// a team lost, so a play-in loss ranks below a quarterfinal loss that was also a team's first series.
export function finalStandings(order, bracket, { single = false } = {}) {
  const post = bracket.filter((s) => isPlayed(s) && s.home != null && s.away != null).sort((a, b) => (a.time ?? 0) - (b.time ?? 0) || String(a.id).localeCompare(String(b.id)));
  const last = post.at(-1);
  if (!last || last.home_score === last.away_score) return null;
  const champion = last.home_score > last.away_score ? last.home : last.away;
  const depth = new Map(), rec = new Map();
  for (const s of post) {
    const d = 1 + Math.max(depth.get(s.home) ?? 0, depth.get(s.away) ?? 0);
    depth.set(s.home, d).set(s.away, d);
    for (const [t, us, them] of [[s.home, s.home_score, s.away_score], [s.away, s.away_score, s.home_score]]) {
      const r = rec.get(t) ?? rec.set(t, { w: 0, l: 0 }).get(t);
      if (us > them) r.w++; else if (us < them) r.l++;
    }
  }
  if (single) {
    const left = new Map(); // team -> series from the final, at its next series
    for (const s of [...post].reverse()) {
      const [w, l] = s.home_score > s.away_score ? [s.home, s.away] : [s.away, s.home];
      const d = s === last ? 0 : (left.get(w) ?? 0) + 1;
      left.set(w, d).set(l, d);
      depth.set(l, 100 - d);
    }
  }
  const rank = new Map(order.map((id, i) => [id, i])), at = (id) => rank.get(id) ?? Infinity;
  const tier = (id) => (id === champion ? Infinity : depth.get(id) ?? -1);
  const ids = [...new Set([...order, ...depth.keys()])].sort((a, b) => tier(b) - tier(a) || at(a) - at(b));
  const out = [];
  for (let i = 0; i < ids.length;) {
    const id = ids[i], inBracket = depth.has(id);
    // A bracket tier shares its place; teams out in the groups each get their own.
    let j = i + 1;
    if (inBracket && id !== champion) while (j < ids.length && depth.has(ids[j]) && tier(ids[j]) === tier(id)) j++;
    for (let k = i; k < j; k++) out.push({ id: ids[k], place: i + 1, to: j, label: j - i > 1 ? `${ordinal(i + 1)}–${ordinal(j)}` : ordinal(i + 1), champion: ids[k] === champion, playoffs: rec.get(ids[k]) ?? null });
    i = j;
  }
  return out;
}


// A mini's matches as they were played, for Wrapped: every group game is its own Bo1. Two teams can
// meet in round 1 and again in round 3, and the file has those two games as one series (a false 2–0
// or 1–1), so each gets its own here. A playoff series' best-of is read from its score.
// d: a mini's data, its stages marked (miniStages).
export function miniMatches(d) {
  const own = new Map(); // game id -> its own series id
  const series = d.series.flatMap((s) => {
    const top = Math.max(s.home_score ?? 0, s.away_score ?? 0);
    if (s.post) return [{ ...s, best_of: Math.max(1, top * 2 - 1) }];
    const gs = d.games.filter((m) => m.series_id === s.id).sort((a, b) => (a.start_time ?? 0) - (b.start_time ?? 0));
    if (gs.length < 2 || gs.length !== s.home_score + s.away_score) return [{ ...s, best_of: 1 }];
    return gs.map((m, i) => {
      const id = i ? m.id : s.id, home = (m.winner === "a" ? m.team_a_id : m.team_b_id) === s.home;
      own.set(m.id, id);
      return { ...s, id, time: m.start_time, home_score: home ? 1 : 0, away_score: home ? 0 : 1, best_of: 1 };
    });
  });
  return { ...d, series, games: d.games.map((m) => (own.has(m.id) && own.get(m.id) !== m.series_id ? { ...m, series_id: own.get(m.id) } : m)) };
}

// How each team's mini went, in the shape of lib/wrapped.js seasonResults. The top two of each group
// of 4 (two wins) go through to a single-elimination bracket, so one loss there is the end of it.
// d: miniMatches' data. group.rank is the place in the team's own group.
export function miniResults(d) {
  const group = d.series.filter((s) => !s.post && isPlayed(s)), bracket = d.series.filter((s) => s.post && isPlayed(s));
  const rows = d.teams.map((t) => {
    const r = { id: t.id, w: 0, l: 0, gw: 0, gl: 0 };
    for (const s of group) if (s.home === t.id || s.away === t.id) {
      if ((s.home === t.id) === (s.home_score > s.away_score)) { r.w++; r.gw++; } else { r.l++; r.gl++; }
    }
    return r;
  });
  const order = groupOrder(rows, { mini: true, series: group }), places = groupPlaces(order, group);
  const final = new Map((finalStandings(order, bracket, { single: true }) ?? []).map((f) => [f.id, f]));
  const last = [...bracket].sort((a, b) => (a.time ?? 0) - (b.time ?? 0)).at(-1), champions = [], teams = new Map();
  for (const r of rows) {
    const f = final.get(r.id), po = f?.playoffs;
    let playoff = null;
    if (po) {
      const lost = bracket.find((s) => (s.home === r.id && s.away_score > s.home_score) || (s.away === r.id && s.home_score > s.away_score));
      const score = (s) => [Math.max(s.home_score, s.away_score), Math.min(s.home_score, s.away_score)];
      const mine = bracket.filter((s) => s.home === r.id || s.away === r.id);
      const gw = mine.reduce((n, s) => n + (s.home === r.id ? s.home_score : s.away_score), 0), gl = mine.reduce((n, s) => n + (s.home === r.id ? s.away_score : s.home_score), 0);
      playoff = { bracket: null, place: f.place, size: f.to - f.place + 1, label: f.champion ? "Champions" : f.label === "2nd" ? "Runners-up" : f.label, w: po.w, l: po.l, gw, gl, alive: false,
        out: lost ? { by: lost.home === r.id ? lost.away : lost.home, label: lost === last ? "Grand final" : "Playoffs", score: score(lost) } : null };
      if (f.champion) champions.push({ team: r.id, bracket: null, final: { against: last.home === r.id ? last.away : last.home, score: score(last), series: last.id } });
    // Through on two wins, but its playoff game isn't in the data.
    } else if (r.w >= 2 && final.size) playoff = { bracket: null, place: null, size: 1, label: "Made the playoffs", w: 0, l: 0, gw: 0, gl: 0, alive: false, out: null };
    teams.set(r.id, { team: r.id, group: { rank: places.get(r.id), of: 4, own: true, division: null, gw: r.gw, gl: r.gl, w: r.w, t: 0, l: r.l }, playoff });
  }
  return { teams, playoffSeries: new Set(bracket.map((s) => s.id)), champions };
}

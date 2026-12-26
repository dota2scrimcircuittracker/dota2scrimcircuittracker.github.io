// Who played for which team in a past season, for every division at once (ad2l-sync.js --past).
// PlayOn keeps only today's rosters, which say little about a season two years back, and one division
// on its own can't tell its teams' games from another's. So:
//   1. lineups: the season's games are grouped into teams by who played together (lineupsOf).
//   2. each lineup is a PlayOn team by its schedule: who it met, which night, the score. Today's
//      rosters are only a first hint, outvoted by the schedule (matchTeams).
// No network or files; tested in test/season-teams.test.js.
//
// games:  [{ id, time, win: 0 | 1 (the side that won), sides: [[account, ...], [account, ...]] }]
// series: [{ id, time, home, away, home_score, away_score }]   a deleted team's id is null
// teams:  [{ id, division, players: [account, ...] }]          today's rosters, main accounts

const DAY = 86400;
const SAME = 3; // players in common that make two sides one team

// Each side's lineup: Map(game id -> [lineup, lineup]), null where too few accounts are public.
export function lineupsOf(games) {
  const sides = [...games].sort((a, b) => a.time - b.time || a.id - b.id).flatMap((g) => g.sides.map((players, i) => ({ g, i, players: [...new Set(players)] })));
  const add = (l, s, d = 1) => { for (const p of s.players) l.n.set(p, (l.n.get(p) ?? 0) + d); l.games += d; };
  // How well a side fits a lineup: its players' share of the lineup's games. Not at all under SAME players.
  const fit = (l, s) => {
    const known = s.players.filter((p) => l.n.get(p) > 0);
    return known.length < SAME ? 0 : known.reduce((t, p) => t + l.n.get(p), 0) / l.games;
  };
  const best = (ls, s, not = null) => ls.reduce((b, l) => { const f = l === not ? 0 : fit(l, s); return f > b.f ? { l, f } : b; }, { l: null, f: 0 });
  let lineups = [];
  const make = () => { const l = { n: new Map(), games: 0 }; lineups.push(l); return l; };
  for (const s of sides) {
    if (s.players.length < SAME) continue;
    s.l = best(lineups, s).l ?? make();
    add(s.l, s);
  }
  for (let pass = 0; pass < 8; pass++) {
    let moved = 0;
    // Lineups sharing SAME regulars (a quarter of their games) are one team that changed players.
    const regulars = (l) => [...l.n].filter(([, n]) => n >= Math.max(1, l.games / 4)).map(([p]) => p);
    for (const a of [...lineups].sort((x, y) => x.games - y.games)) {
      const mine = new Set(regulars(a));
      const into = lineups.filter((b) => b !== a && b.games >= a.games && b.games).map((b) => [b, regulars(b).filter((p) => mine.has(p)).length])
        .filter(([b, k]) => k >= SAME && !sides.some((s) => s.l === a && sides.some((o) => o.g === s.g && o !== s && o.l === b))).sort((x, y) => y[1] - x[1])[0]?.[0];
      if (!into) continue;
      for (const s of sides) if (s.l === a) { add(into, s); s.l = into; }
      a.n.clear(); a.games = 0; moved++;
      lineups = lineups.filter((l) => l !== a);
    }
    // Then every side goes to the lineup it fits best, itself left out.
    for (const s of sides) {
      if (!s.l) continue;
      add(s.l, s, -1);
      const to = best(lineups, s).l ?? (s.l.games ? make() : s.l);
      if (to !== s.l) moved++;
      add(to, s); s.l = to;
    }
    lineups = lineups.filter((l) => l.games);
    if (!moved) break;
  }
  const at = new Map(lineups.map((l, i) => [l, i]));
  const out = new Map(games.map((g) => [g.id, [null, null]]));
  for (const s of sides) if (s.l) out.get(s.g.id)[s.i] = at.get(s.l);
  return { of: out, lineups: lineups.map((l) => ({ games: l.games, players: l.n })) };
}

// Two lineups' games of one night: [{ a, b, time, wins: [a's, b's] }].
function meetingsOf(games, of) {
  const open = new Map(), out = [];
  for (const g of [...games].sort((a, b) => a.time - b.time)) {
    const [x, y] = of.get(g.id);
    if (x == null || y == null || x === y) continue;
    const [a, b] = x < y ? [x, y] : [y, x], k = `${a}-${b}`;
    let m = open.get(k);
    if (!m || g.time - m.last > DAY / 2) { m = { a, b, time: g.time, wins: [0, 0] }; open.set(k, m); out.push(m); }
    m.last = g.time;
    m.wins[(g.win === 0 ? x : y) === a ? 0 : 1]++;
  }
  return out;
}

// Which lineup is which team: Map(team id -> lineup). A team whose schedule no lineup fits is left out.
export function matchTeams({ teams, series, meetings, lineups }) {
  const ofTeam = new Map(teams.map((t) => [t.id, []])), ofLineup = lineups.map(() => []);
  for (const s of series) if (s.time) for (const [me, other, us, them] of [[s.home, s.away, s.home_score, s.away_score], [s.away, s.home, s.away_score, s.home_score]]) ofTeam.get(me)?.push({ time: s.time, other, us, them });
  for (const m of meetings) { ofLineup[m.a].push({ time: m.time, other: m.b, us: m.wins[0], them: m.wins[1] }); ofLineup[m.b].push({ time: m.time, other: m.a, us: m.wins[1], them: m.wins[0] }); }
  const seed = new Map(teams.map((t) => [t.id, lineups.map((l) => t.players.filter((p) => (l.players.get(p) ?? 0) >= Math.min(2, l.games)).length)]));
  let lineupOf = new Map(), teamOf = new Map();
  const score = (t, c) => {
    let v = seed.get(t)[c] * 0.6, met = 0;
    for (const s of ofTeam.get(t)) {
      let best = -0.2; // their games that night aren't there
      for (const m of ofLineup[c]) {
        if (Math.abs(m.time - s.time) > 3.5 * DAY) continue;
        const same = m.us === s.us && m.them === s.them, o = s.other == null ? null : lineupOf.get(s.other);
        const x = o != null && o === m.other ? 3 + (same ? 1 : 0) : o != null || teamOf.has(m.other) ? -0.5 : same ? 0.4 : 0.1;
        if (x > best) best = x;
      }
      if (best >= 3) met++;
      v += best;
    }
    return { v, met };
  };
  let last = "";
  const seen = new Set();
  for (let pass = 0; pass < 40; pass++) {
    const rows = teams.flatMap((t) => lineups.map((_, c) => ({ t: t.id, c, ...score(t.id, c) })))
      // Enough to go on: a known opponent on the right night, or most of today's roster.
      .filter((r) => r.v > 0 && (r.met || seed.get(r.t)[r.c] >= SAME || (pass > 2 && r.v >= 1.5)))
      .sort((a, b) => b.v - a.v || a.t - b.t || a.c - b.c);
    const nextL = new Map(), nextT = new Map();
    for (const r of rows) if (!nextL.has(r.t) && !nextT.has(r.c)) { nextL.set(r.t, r.c); nextT.set(r.c, r.t); }
    lineupOf = nextL; teamOf = nextT;
    const now = JSON.stringify([...nextL].sort((a, b) => a[0] - b[0]));
    if (now === last || seen.has(now)) break;
    seen.add(last = now);
  }
  // Only teams the schedule bears out: a series against a known opponent.
  for (const [t, c] of [...lineupOf]) if (!score(t, c).met) lineupOf.delete(t);
  return lineupOf;
}

// Games with no series that were played well off PlayOn's date (S40's Feb 8 matches a week late, a
// playoff match three days early): a night's games between two teams go to the series of theirs with no
// games that has exactly that score, at most 8 days away. Map(game -> series id).
// games: { start_time, team_a_id, team_b_id, winner: "a" | "b", series_id }, as in a data file.
export function offDate(series, games) {
  const out = new Map(), pair = (a, b) => [a, b].sort((x, y) => x - y).join("-");
  const taken = new Set(games.map((g) => g.series_id).filter((x) => x != null));
  for (const n of nightsOf(games.filter((g) => g.series_id == null))) {
    const wins = (t) => n.games.filter((g) => (g.winner === "a" ? g.team_a_id : g.team_b_id) === t).length;
    const s = series.filter((x) => x.time && !taken.has(x.id) && pair(x.home, x.away) === n.pair && Math.abs(x.time - n.time) < 8 * DAY
      && x.home_score === wins(x.home) && x.away_score === wins(x.away))
      .sort((x, y) => Math.abs(x.time - n.time) - Math.abs(y.time - n.time))[0];
    if (!s) continue;
    taken.add(s.id);
    for (const g of n.games) out.set(g, s.id);
  }
  return out;
}
// Two teams' games with no more than `gap` seconds between one and the next: [{ pair, time, games }], oldest first.
function nightsOf(games, gap = DAY / 2) {
  const open = new Map(), out = [];
  for (const g of [...games].sort((a, b) => a.start_time - b.start_time)) {
    const pair = [g.team_a_id, g.team_b_id].sort((x, y) => x - y).join("-");
    let n = open.get(pair);
    if (!n || g.start_time - n.games.at(-1).start_time > gap) { n = { pair, time: g.start_time, games: [] }; open.set(pair, n); out.push(n); }
    n.games.push(g);
  }
  return out;
}
// A bracket PlayOn no longer has (S40 Explorer/Voyager): its series from the games alone. Games on
// back-to-back nights are one series (that season's last one, a Bo5). Ids are the first game's; `loose` says there's no bracket to put them in.
export function playoffSeriesOf(games) {
  return nightsOf(games, 1.5 * DAY).map(({ time, games: own }) => {
    const { id, team_a_id: home, team_b_id: away } = own[0];
    const won = (t) => own.filter((g) => (g.winner === "a" ? g.team_a_id : g.team_b_id) === t).length;
    return { id: Number(id), time, home, away, home_score: won(home), away_score: won(away), loose: true, games: own };
  });
}

// The whole season: { sides: Map(game id -> [team id | null, team id | null]), found: team ids with a
// lineup }. Only games between two teams that have a series together, or are in one division (a
// tiebreaker PlayOn never posted: S46 Aegis's, Mar 5 2026).
export function seasonTeams({ games, series, teams }) {
  const { of, lineups } = lineupsOf(games);
  const lineupOf = matchTeams({ teams, series, meetings: meetingsOf(games, of), lineups });
  const teamOf = new Map([...lineupOf].map(([t, c]) => [c, t]));
  const pair = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const paired = new Set(series.filter((s) => s.home != null && s.away != null).map((s) => pair(s.home, s.away)));
  const divisionOf = new Map(teams.map((t) => [t.id, t.division]));
  const sides = new Map();
  for (const g of games) {
    const own = of.get(g.id).map((c) => (c == null ? null : teamOf.get(c) ?? null));
    // One side known: the other is who they had a series with that night, if its lineup isn't another
    // team's and shares a player with that team's (or that team has no lineup at all).
    const tiebreak = own[0] != null && own[1] != null && divisionOf.get(own[0]) != null && divisionOf.get(own[0]) === divisionOf.get(own[1]);
    if ((own[0] == null) !== (own[1] == null)) {
      const i = own[0] == null ? 0 : 1, known = own[1 - i];
      const s = series.filter((x) => x.time && (x.home === known || x.away === known) && Math.abs(x.time - g.time) < 3.5 * DAY)
        .sort((x, y) => Math.abs(x.time - g.time) - Math.abs(y.time - g.time))[0];
      const other = s && (s.home === known ? s.away : s.home);
      if (other != null) {
        const l = lineupOf.has(other) ? lineups[lineupOf.get(other)] : null;
        if (!l || g.sides[i].some((p) => l.players.has(p))) own[i] = other;
      }
    }
    if (own[0] != null && own[1] != null && own[0] !== own[1] && (tiebreak || paired.has(pair(own[0], own[1])))) sides.set(g.id, own);
  }
  return { sides, found: new Set(lineupOf.keys()) };
}

// Games left for a new lobby: at least five of the same players start another game over a minute before
// this one ends. Match ids. games: OpenDota's match details.
export function abandoned(games) {
  const list = [...games].sort((a, b) => a.start_time - b.start_time), out = [];
  list.forEach((g, i) => {
    const who = new Set(g.players.map((p) => p.account_id).filter(Boolean)), end = g.start_time + g.duration - 60;
    for (const n of list.slice(i + 1)) {
      if (n.start_time >= end) break;
      if (n.players.filter((p) => who.has(p.account_id)).length >= 5) { out.push(g.match_id); break; }
    }
  });
  return out;
}

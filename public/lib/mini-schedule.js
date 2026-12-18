// The current mini's group stage (lib/minis.js NEXT_MINI): its groups and matches from the admins'
// info sheet (Groups tab), the results, and the model's odds. No page code; tested in
// test/mini-schedule.test.js. Drawn by parts/mini-schedule.js on Teams, team pages, Content and Predict.
//
// The Groups tab (read live in the browser, with public/data/<mini>-groups.json from the sync as the
// fallback): one block of 3 columns per group, side by side.
//   "Standings" row, then 4 rows: seed, team (the captain's short name), record "W-L".
//   "Group A Matches" row, then one row per match: two team names. Rows 1-2 are round 1 (1v4, 2v3),
//   rows 3-4 round 2 (the 1-0 teams, the 0-1 teams), row 5 the decider (the two 1-1 teams). The
//   admins add rounds 2 and 3 on the night.
// Every group game is a Bo1 on the first night, 9 PM US Eastern; round 2 and the decider follow on.
import { teamRating, scout } from "./mini-draft.js";

// When each round starts, in minutes after the night's 9 PM: a Bo1 with its draft and lobby takes about
// an hour and a quarter. An estimate: picks lock then, or at the first game's real start when it's synced.
export const ROUND_AT = [0, 75, 150];
export const ROUND_NAMES = ["Round 1", "Round 2", "Decider"];

// RFC 4180 CSV: quoted fields may hold commas, quotes ("") and line breaks.
export function parseCsv(s) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

// The Groups tab's rows (lib CSV rows) -> { groups: [{ key, teams: [name], records: { name: "W-L" } }],
// matches: [{ group, n, round, a, b }] } with sheet names. Blocks are found by their headers, so
// added columns or rows don't break it.
export function parseGroups(rows) {
  const groups = [], matches = [];
  const at = (r, c) => (rows[r]?.[c] ?? "").trim();
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < (rows[r]?.length ?? 0); c++) {
      const cell = at(r, c);
      if (/^standings$/i.test(cell)) {
        // A block: seed one column left, the team, the record one right. Its key from the matches header below.
        const teams = [], records = {};
        for (let i = r + 1; i < rows.length; i++) {
          const name = at(i, c);
          if (!name || /^group\b/i.test(name) || /^standings$/i.test(name)) break;
          teams.push(name);
          if (/^\d+-\d+$/.test(at(i, c + 1))) records[name] = at(i, c + 1);
        }
        let key = null;
        for (let i = r + 1; i < rows.length && !key; i++) key = /^group\s+([a-z0-9]+)\s+matches$/i.exec(at(i, c))?.[1]?.toUpperCase() ?? null;
        if (teams.length) groups.push({ key: key ?? String.fromCharCode(65 + groups.length), teams, records });
      }
      const g = /^group\s+([a-z0-9]+)\s+matches$/i.exec(cell);
      if (g) {
        let n = 0;
        for (let i = r + 1; i < rows.length; i++) {
          const a = at(i, c), b = at(i, c + 1);
          if (/^(group\b|standings$)/i.test(a)) break;
          if (!a && !b) { if (n) break; continue; }
          if (a && b) matches.push({ group: g[1].toUpperCase(), n, round: n < 2 ? 1 : n < 4 ? 2 : 3, a, b });
          n++;
        }
      }
    }
  }
  return { groups, matches };
}

// The team a sheet name means: the captain's name (the team is "Team <captain>"). The exact name,
// else the one name that starts with it, else the one that holds it. Null when none or several.
export function teamFor(name, teams) {
  const k = norm(name);
  if (!k) return null;
  // The captain's sign-up name (kept by lib/minis.js withCommonNames), their name now, the team's.
  const names = (t) => [t.captainName, t.players?.find((p) => p.captain)?.name, t.name.replace(/^team\s+/i, "")].map(norm).filter(Boolean);
  for (const test of [(c) => c === k, (c) => c.startsWith(k), (c) => c.includes(k), (c) => k.includes(c)]) {
    const hit = teams.filter((t) => names(t).some(test));
    if (hit.length === 1) return hit[0];
    if (hit.length > 1) return null;
  }
  return null;
}

// The night's 9 PM US Eastern (02:00 UTC the next day in winter), in unix seconds.
export const nightStart = (day) => Date.parse(`${day}T02:00:00Z`) / 1000 + 86400;
// A group match's series id: an int (the predictions rules need one), the night, group and row.
// 2026-12-10, group A (1), row 0 -> 2026121010.
export const matchId = (day, group, n) => Number(day.replace(/-/g, "")) * 100 + (group.charCodeAt(0) - 64) * 10 + n;

const played = (s) => s.home_score != null && s.away_score != null;
const winnerOf = (s) => (s.home_score == null || s.away_score == null || s.home_score === s.away_score ? null : s.home_score > s.away_score ? s.home : s.away);

// Results the records give: every way the posted matches could have gone (each won by one side or
// not played yet) that adds up to the sheet's records, and a round only after the one before it is
// posted. A match is decided when every such way agrees. -> Map(index -> winning side "a" | "b").
export function resultsFromRecords(matches, records) {
  const out = new Map();
  if (!matches.length || !Object.keys(records).length) return out;
  const names = [...new Set(matches.flatMap((m) => [m.a, m.b]))];
  if (!names.every((x) => records[x] != null)) return out;
  const want = Object.fromEntries(names.map((x) => [x, records[x].split("-").map(Number)]));
  const fits = [];
  const n = matches.length;
  for (let code = 0; code < 3 ** n; code++) {
    const pick = [];
    let c = code;
    for (let i = 0; i < n; i++) { pick.push(c % 3); c = Math.floor(c / 3); }
    // A later round's match is posted, so the rounds before it were played.
    const maxRound = Math.max(...matches.map((m) => m.round));
    if (matches.some((m, i) => pick[i] === 0 && m.round < maxRound)) continue;
    const rec = Object.fromEntries(names.map((x) => [x, [0, 0]]));
    matches.forEach((m, i) => {
      if (!pick[i]) return;
      const [w, l] = pick[i] === 1 ? [m.a, m.b] : [m.b, m.a];
      rec[w][0]++; rec[l][1]++;
    });
    if (names.every((x) => rec[x][0] === want[x][0] && rec[x][1] === want[x][1])) fits.push(pick);
  }
  if (!fits.length) return out;
  matches.forEach((m, i) => {
    const vals = new Set(fits.map((f) => f[i]));
    if (vals.size === 1 && !vals.has(0)) out.set(i, fits[0][i] === 1 ? "a" : "b");
  });
  return out;
}

// The group stage in the site's series shape. `sheet`: parseGroups' result. `d`: the mini's data
// (teams, series, games). `day`: the first night (Y-M-D).
// -> { groups: [{ key, teams: [id], names: [sheet name], records }], series: [{ id, group, round, n,
//      home, away, time, est, home_score, away_score, best_of: 1, from, game }], unknown: [sheet names] }
// `game`: the synced game's match id when the result came from one, else null.
// `from`: where a result came from: "games" (a synced game between the two), "sheet" (the records).
export function groupStage(sheet, d, day) {
  const unknown = new Set();
  const idOf = (name) => { const t = teamFor(name, d.teams); if (!t) unknown.add(name); return t?.id ?? null; };
  const groups = sheet.groups.map((g) => ({ key: g.key, teams: g.teams.map(idOf), names: g.teams, records: g.records }));
  const start = nightStart(day);
  const series = [], used = new Set();
  for (const g of sheet.groups) {
    const ms = sheet.matches.filter((m) => m.group === g.key);
    const fromSheet = resultsFromRecords(ms, g.records);
    ms.forEach((m, i) => {
      const home = idOf(m.a), away = idOf(m.b);
      const est = start + ROUND_AT[m.round - 1] * 60;
      // A synced game or series between the two on the night (the sync makes mini series from games).
      const pair = (x, y) => (x === home && y === away) || (x === away && y === home);
      const near = (t) => t && t >= start - 3 * 3600 && t < start + 12 * 3600;
      // Each synced series counts once: an Elimination match that rematches an opener takes the later game.
      const synced = (d.series ?? []).filter((s) => pair(s.home, s.away) && near(s.time) && !used.has(s)).sort((a, b) => a.time - b.time)[0];
      if (synced) used.add(synced);
      let home_score = null, away_score = null, from = null, time = est, game = null;
      if (synced && winnerOf(synced) != null) {
        const w = winnerOf(synced);
        [home_score, away_score] = w === home ? [1, 0] : [0, 1];
        from = "games";
        time = Math.min(est, synced.time);
        game = synced.id; // its first game (a Bo1's only one): the game page
      } else if (fromSheet.has(i)) {
        [home_score, away_score] = fromSheet.get(i) === "a" ? [1, 0] : [0, 1];
        from = "sheet";
      }
      series.push({ id: matchId(day, g.key, m.n), group: g.key, round: m.round, n: m.n, home, away, time, est, home_score, away_score, best_of: 1, from, game });
    });
  }
  return { groups, series, unknown: [...unknown] };
}

// Each team's group record over `series` (played ones). -> Map(team id -> { w, l })
export function groupRecords(series) {
  const rec = new Map();
  const of = (t) => rec.get(t) ?? rec.set(t, { w: 0, l: 0 }).get(t);
  for (const s of series) {
    const w = winnerOf(s);
    if (w == null) continue;
    of(w).w++; of(w === s.home ? s.away : s.home).l++;
  }
  return rec;
}

// A group's table: its teams by wins, then fewer losses, then seed (the sheet's order).
// -> [{ id, seed, w, l, sheet }] where `sheet` is the sheet's own record, if any.
export function groupTable(group, series) {
  const mine = series.filter((s) => s.group === group.key);
  const rec = groupRecords(mine);
  return group.teams.map((id, i) => ({ id, seed: i + 1, ...(rec.get(id) ?? { w: 0, l: 0 }), sheet: group.records?.[group.names[i]] ?? null }))
    .sort((a, b) => b.w - a.w || a.l - b.l || a.seed - b.seed);
}

// ---------- the playoffs ----------

// The bracket: 12 teams, single elimination. Round 1's four winners meet the four teams that start
// in round 2, match for match; rounds 1 and 2 and the semifinals are Bo1s on the second night, the
// grand final a Bo3 on the last.
export const PLAYOFF_ROUNDS = ["Round 1", "Round 2", "Semifinals", "Grand final"];
const PO_SIZE = [4, 4, 2, 1];

// The sheet's Playoffs tab (CSV rows) -> [{ round, n, a, b, as, bs }] (names, "" while open; scores or
// null), or [] when the tab isn't the bracket. Each match is its title ("Round 1 Match #2", "Semi Finals
// #1", "Grand Finals"), then its two teams in the rows below, their scores one column left.
export function parsePlayoffs(rows) {
  const out = [], at = (r, c) => (rows[r]?.[c] ?? "").trim();
  const score = (r, c) => (/^\d+$/.test(at(r, c)) ? Number(at(r, c)) : null);
  rows.forEach((row, r) => row.forEach((_, c) => {
    const cell = at(r, c);
    const m = /^round\s+([12])\s+match\s+#?(\d+)$/i.exec(cell), sf = /^semi\s*-?finals?\s+#?(\d+)$/i.exec(cell);
    const round = m ? Number(m[1]) : sf ? 3 : /^grand\s+finals?$/i.test(cell) ? 4 : 0;
    if (!round) return;
    const n = m ? Number(m[2]) : sf ? Number(sf[1]) : 1;
    if (n < 1 || n > PO_SIZE[round - 1]) return;
    out.push({ round, n, a: at(r + 1, c), b: at(r + 2, c), as: score(r + 1, c - 1), bs: score(r + 2, c - 1) });
  }));
  return out.sort((x, y) => x.round - y.round || x.n - y.n);
}

// The playoffs as series. `matches`: parsePlayoffs' result. `d`: the mini's data. `nights`: its nights
// (Y-M-D): the second is every round but the final, the third the final.
// -> { series: [{ id, playoff: true, round, n, home, away, time, home_score, away_score, best_of, from, game }],
//      champion: team id | null, unknown: [sheet names] }
// A winner fills their slot in the next match before the sheet does. Results, first found: the synced
// games between the two that night ("games"), the sheet's scores, or the team the sheet has in the
// next match ("sheet").
export function playoffStage(matches, d, nights) {
  const series = [], unknown = new Set();
  if (!matches?.length) return { series, champion: null, unknown: [] };
  const raw = (round, n) => matches.find((m) => m.round === round && m.n === n) ?? null;
  const idOf = (name) => { if (!name) return null; const t = teamFor(name, d.teams); if (!t) unknown.add(name); return t?.id ?? null; };
  const won = (round, n) => { const s = series.find((x) => x.round === round && x.n === n); return s ? winnerOf(s) : null; };
  // The teams the winner of (round, n) meets next: round 2's seeded team, else the other match feeding the same slot.
  const nextFoes = (round, n) => {
    if (round === 1) return [idOf(raw(2, n)?.a)].filter((x) => x != null);
    const s = n % 2 ? n + 1 : n - 1, m = raw(round, s);
    const feeds = round === 2 ? [null, won(1, s)] : [won(round - 1, 2 * s - 1), won(round - 1, 2 * s)];
    return [idOf(m?.a) ?? feeds[0], idOf(m?.b) ?? feeds[1]].filter((x) => x != null);
  };
  const playedNext = (x, foes, day) => {
    const start = nightStart(day);
    return (d.series ?? []).some((s) => s.time >= start - 3 * 3600 && s.time < start + 12 * 3600 && ((s.home === x && foes.includes(s.away)) || (s.away === x && foes.includes(s.home))));
  };
  for (let round = 1; round <= 4; round++) {
    for (let n = 1; n <= PO_SIZE[round - 1]; n++) {
      const m = raw(round, n), best_of = round === 4 ? 3 : 1, need = (best_of + 1) / 2;
      // Who the bracket sends here: round 2's second team from round 1, both teams after that.
      const feeds = round === 1 ? [null, null] : round === 2 ? [null, won(1, n)] : [won(round - 1, 2 * n - 1), won(round - 1, 2 * n)];
      const home = idOf(m?.a) ?? feeds[0], away = idOf(m?.b) ?? feeds[1];
      const day = round === 4 ? nights[2] : nights[1], start = nightStart(day), est = start + (round === 4 ? 0 : ROUND_AT[round - 1] * 60);
      let home_score = null, away_score = null, from = null, time = est, game = null;
      if (home != null && away != null) {
        const synced = (d.series ?? []).find((s) => ((s.home === home && s.away === away) || (s.home === away && s.away === home)) && s.time >= start - 3 * 3600 && s.time < start + 12 * 3600);
        if (synced) { time = round === 1 || round === 4 ? Math.min(est, synced.time) : synced.time; game = synced.id; }
        const next = round < 4 ? raw(round + 1, round === 1 ? n : Math.ceil(n / 2)) : null;
        const through = next ? [next.a, next.b].filter(Boolean).map((x) => teamFor(x, d.teams)?.id).filter((x) => x === home || x === away) : [];
        if (synced && winnerOf(synced) != null && Math.max(synced.home_score, synced.away_score) >= need) {
          [home_score, away_score] = synced.home === home ? [synced.home_score, synced.away_score] : [synced.away_score, synced.home_score];
          from = "games";
        } else if (m?.as != null && m.bs != null && m.as !== m.bs && Math.max(m.as, m.bs) >= need) {
          [home_score, away_score, from] = [m.as, m.bs, "sheet"];
        } else if (through.length === 1) {
          [home_score, away_score, from] = [through[0] === home ? 1 : 0, through[0] === home ? 0 : 1, "sheet"];
        } else if (round < 4) {
          // An unticketed game (never synced) with nothing on the sheet: whichever of the two has a synced
          // game against a team from the other side of the next match went through.
          const nextDay = round === 3 ? nights[2] : day;
          const on = [home, away].filter((x) => playedNext(x, nextFoes(round, n), nextDay));
          if (on.length === 1) [home_score, away_score, from] = [on[0] === home ? 1 : 0, on[0] === home ? 0 : 1, "next"];
        }
      }
      series.push({ id: Number(day.replace(/-/g, "")) * 100 + round * 10 + n, playoff: true, round, n, home, away, time, home_score, away_score, best_of, from, game });
    }
  }
  return { series, champion: won(4, 1), unknown: [...unknown] };
}

// The teams knocked out so far, from playoffStage's result: every team the bracket doesn't have (out in
// the groups), then each playoff match's loser. Nobody before the bracket is posted in full (12 known
// teams), nor once the grand final is won: the mini is over. -> Set(team id)
export function eliminatedTeams(playoffs, teams) {
  const started = new Set(playoffs.series.filter((s) => s.round <= 2).flatMap((s) => (s.round === 1 ? [s.home, s.away] : [s.home])).filter((t) => t != null));
  if (playoffs.champion != null || started.size !== 12) return new Set();
  const out = new Set(teams.map((t) => t.id).filter((id) => !started.has(id)));
  for (const s of playoffs.series) { const w = winnerOf(s); if (w != null) out.add(w === s.home ? s.away : s.home); }
  return out;
}

// ---------- the model ----------

// How far a team's strength (lib/mini-draft.js teamRating: its best seating, each player's MMR plus
// league form times their fit in the seat, in MMR) moves a Bo1. Replayed over the four past minis'
// 133 games (Dec 2026), the four bought players' rating barely called games: the favourite won 54%,
// and the best fit was a scale near 11,600 (500 MMR of team strength ≈ 52%). The site uses 6000, a
// little bolder, and says on the page that it's close to a coin flip.
export const SCALE = 6000;
export const bo1Chance = (home, away) => 1 / (1 + 10 ** (-(home - away) / SCALE));

// Each team's strength. `signups`: the sign-ups (account_id, mmr, pos). `scoutOf(id)`: { leagues, hist }
// as the draft room reads them (mini-scout.json, mini-history.json). -> Map(team id -> rating)
export function teamStrengths(teams, signups, scoutOf = () => ({})) {
  const by = new Map(signups.map((p) => [Number(p.account_id), p]));
  return new Map(teams.map((t) => {
    const roster = t.players.map((p) => {
      const s = by.get(Number(p.account_id));
      if (!s) return null;
      const x = scoutOf(p.account_id) ?? {};
      return scout(s, x.leagues ?? [], x.hist ?? []);
    }).filter(Boolean);
    return [t.id, roster.length ? teamRating(roster) : null];
  }));
}

// The model's odds on one match: { home, away } chances, or null if either team has no rating.
export function matchChance(strengths, s) {
  const h = strengths.get(s.home), a = strengths.get(s.away);
  if (h == null || a == null) return null;
  const one = bo1Chance(h, a), p = s.best_of === 3 ? one * one * (3 - 2 * one) : one;
  return { home: p, away: 1 - p };
}

// The model's call: the favourite. "home" | "away".
export const modelPick = (o) => (o.home >= o.away ? "home" : "away");
// What a played match's result is as a pick. "home" | "away" | null.
export const resultPick = (s) => (winnerOf(s) == null ? null : winnerOf(s) === s.home ? "home" : "away");

// Hero pools from pubs: each player's heroes from mini-pubs.json ([name, games, wins]), summed over
// the team. -> [{ hero, games, wins, players: [{ account_id, games }] }], most games first.
export function teamHeroPool(players, pubsOf) {
  const all = new Map();
  for (const p of players) {
    for (const [hero, games, wins] of pubsOf(p.account_id)?.heroes ?? []) {
      const e = all.get(hero) ?? all.set(hero, { hero, games: 0, wins: 0, players: [] }).get(hero);
      e.games += games; e.wins += wins; e.players.push({ account_id: p.account_id, name: p.name, games });
    }
  }
  return [...all.values()].map((e) => ({ ...e, players: e.players.sort((a, b) => b.games - a.games) })).sort((a, b) => b.games - a.games || b.wins - a.wins);
}

// Bans worth making against a team: heroes one of its players leans on (a big share of their pubs) and
// wins with, ranked by games × how much they win over 50%, shrunk for small samples.
// -> [{ hero, name, account_id, games, wins, share }] at most `n`, one hero once.
export function banTargets(players, pubsOf, n = 5) {
  const out = [];
  for (const p of players) {
    const pb = pubsOf(p.account_id);
    if (!pb?.n) continue;
    for (const [hero, games, wins] of pb.heroes ?? []) {
      if (games < 3) continue;
      const wr = (wins + 2) / (games + 4); // two wins and two losses added
      out.push({ hero, name: p.name, account_id: p.account_id, games, wins, share: games / pb.n, score: games * (0.5 + (wr - 0.5) * 2) * Math.min(1, (games / pb.n) * 4) });
    }
  }
  const seen = new Set();
  return out.sort((a, b) => b.score - a.score).filter((x) => !seen.has(x.hero) && seen.add(x.hero)).slice(0, n).map(({ score, ...x }) => x);
}

// A group's matches in their bracket slots (the admins' format picture): the two opening matches,
// the Winners' match (the 1–0 teams), the Losers' match (the 0–1 teams) and the Elimination match
// (the Winners' loser v the Losers' winner). Round 2's two rows are told apart by who won round 1,
// else by who reached the Elimination match, else the sheet's order (Winners' first). An opening match
// the sheet hasn't scored takes its result from round 2: its team in the Winners' match won
// (`from: "round 2"`). Places fill in as matches are decided: first (2–0), second (2–1), third (1–2),
// fourth (0–2). A round 2 match the sheet hasn't scored, with no game (a forfeit), takes its result from
// the Elimination match. Missing slots are null.
export function swissBracket(group, series) {
  const mine = series.filter((s) => s.group === group.key);
  const round = (r) => mine.filter((s) => s.round === r).sort((a, b) => a.n - b.n);
  let [o1 = null, o2 = null] = round(1);
  let [wm = null, lm = null] = round(2);
  const em = round(3)[0] ?? null;
  const has = (s, t) => s && t != null && (s.home === t || s.away === t);
  const loserOf = (s) => (s && winnerOf(s) != null ? (winnerOf(s) === s.home ? s.away : s.home) : null);
  const r1Winners = [o1, o2].map((s) => s && winnerOf(s)).filter((x) => x != null);
  const isWinners = (s) => {
    if (!s || (s.home == null && s.away == null)) return null;
    if (r1Winners.length) return r1Winners.some((t) => has(s, t));
    if (em && loserOf(s) != null) return has(em, loserOf(s)) ? true : has(em, winnerOf(s)) ? false : null;
    return null;
  };
  if (isWinners(lm) === true || isWinners(wm) === false) [wm, lm] = [lm, wm];
  const settled = isWinners(wm) === true || isWinners(lm) === false;
  const inferred = (o) => {
    if (!settled || !o || played(o) || o.home == null || o.away == null) return o;
    const won = has(wm, o.home) ? "home" : has(wm, o.away) ? "away" : has(lm, o.home) ? "away" : has(lm, o.away) ? "home" : null;
    return won ? { ...o, home_score: won === "home" ? 1 : 0, away_score: won === "home" ? 0 : 1, from: "round 2" } : o;
  };
  // A round 2 match with no game (a forfeit) takes its result from the Elimination match: the
  // Winners' match team in it lost, the Losers' match team in it won (`from: "elimination"`).
  const fromEm = (s, inEmWon) => {
    if (!settled || !s || played(s) || !em || s.home == null || s.away == null) return s;
    const t = has(em, s.home) ? "home" : has(em, s.away) ? "away" : null;
    if (!t) return s;
    const won = inEmWon ? t : t === "home" ? "away" : "home";
    return { ...s, home_score: won === "home" ? 1 : 0, away_score: won === "home" ? 0 : 1, from: "elimination" };
  };
  [wm, lm] = [fromEm(wm, false), fromEm(lm, true)];
  [o1, o2] = [inferred(o1), inferred(o2)];
  return {
    o1, o2, wm, lm, em,
    places: { first: wm && winnerOf(wm), second: em && winnerOf(em), third: loserOf(em), fourth: loserOf(lm) },
  };
}

// The decided group matches with no synced game (likely forfeits), as the bracket reads them: their
// result is the sheet's or follows from the later matches. As group stage series for the standings
// (pages/standings.js), which otherwise only count synced games. `stage`: groupStage's result.
export function noGameSeries(stage) {
  return stage.groups.flatMap((g) => {
    const b = swissBracket(g, stage.series);
    return [b.o1, b.o2, b.wm, b.lm, b.em];
  }).filter((s) => s && s.home != null && s.away != null && winnerOf(s) != null && s.from !== "games")
    .map((s) => ({ id: s.id, home: s.home, away: s.away, time: s.time, home_score: s.home_score, away_score: s.away_score, post: false, noGame: true }));
}

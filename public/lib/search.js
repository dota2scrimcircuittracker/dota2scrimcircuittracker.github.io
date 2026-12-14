// Header search: every player and team in every league, each tagged with its league and
// (for players) the team they play for. Built from the same data the pages use, so every
// result opens a page that exists.
import { playerKey } from "./stats.js";
import { listTeams, teamSlug } from "./teams.js";
import { displayName, playerNames } from "./nicknames.js";
import { isBye } from "./playoffs.js";

// Lowercase, accents and case folded, so "ravenscraft" finds "Ravenscraft 天才" and "e" finds "é".
export const fold = (s) => String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const junkName = (n) => !n || /^account \d+$|^anonymous$/i.test(n.trim());

// Short league tags for result chips ("Conq", "Heroic B"); a league can bring its own (`tag`).
const TAGS = { explorer: "Expl", voyager: "Voy", challenger: "Chall", warrior: "War", conqueror: "Conq", ad2l: "Champ", heroic: "Heroic" };
// A game's time in ms: AD2L games have start_time (seconds), saved scrims createdAt (a Date, a
// Firestore Timestamp, or ms).
const gameMs = (g) => {
  if (g.start_time) return g.start_time * 1000;
  const c = g.createdAt;
  return typeof c === "number" ? c : c?.getTime?.() ?? c?.toMillis?.() ?? (c?.seconds != null ? c.seconds * 1000 : 0);
};

// leagues: [{ key, label, root, data, views?, tag?, mini? }] — an AD2L division (or the current
// mini), its routes root ("#/warrior") and its data file. `views` (Heroic/Aegis: ["a", "b"]) sends
// each team to its own division's pages. scrims: { label, matches } — the saved scrims (private
// ones carry no players). steam: { label, root, players: [{ account, name }] } — Steam players on
// no roster (lib/scout.js), each opening their profile under `root`; one already in a league is
// skipped. A player's `team` is the one they last played a game for in that league (their roster
// team when they have no games), `last` that game's time (ms, 0 for none), and `standin` whether
// it isn't their roster team; `rostered` whether they're on a roster there; `rank` their medal (rank_tier) or null.
export function buildSearchIndex(leagues, scrims = null, steam = null) {
  const out = [], inLeague = new Set();
  for (const lg of leagues) {
    const { key, label, root, data } = lg;
    const teamRoot = (t) => (lg.views && t?.division ? `${root}/${t.division.toLowerCase()}` : root);
    const teamLabel = (t) => (lg.views && t?.division ? `${label} · Div ${t.division}` : label);
    const tagOf = (t) => { const tag = lg.tag ?? TAGS[key] ?? label; return lg.views && t?.division ? `${tag} ${t.division}` : tag; };
    const at = (t) => ({ league: key, leagueLabel: teamLabel(t), tag: tagOf(t), ...(lg.mini && { mini: true }) });
    const byId = new Map(data.teams.map((t) => [t.id, t]));
    for (const t of data.teams) {
      out.push({ kind: "team", name: t.name, ...at(t), href: `${teamRoot(t)}/teams/${t.id}`,
        players: t.players.map(displayName), terms: [t.name] });
    }
    // PlayOn's "… Bye Week" filler teams list admins; nobody plays for them.
    const roster = new Map();
    for (const t of data.teams) for (const p of t.players) {
      if (!isBye(t) && p.account_id != null && !roster.has(String(p.account_id))) roster.set(String(p.account_id), { t, p }); // on two rosters: first one wins
    }
    // Newest game first, so each player shows the team they last played for.
    const players = new Map();
    for (const g of [...data.games].sort((a, b) => gameMs(b) - gameMs(a))) {
      for (const p of g.players ?? []) {
        if (junkName(p.name)) continue;
        const k = playerKey(p), e = players.get(k);
        if (e) { for (const name of playerNames(p)) if (!e.terms.includes(name)) e.terms.push(name); continue; } // in-game name differs from PlayOn's
        const t = byId.get(p.team === "a" ? g.team_a_id : g.team_b_id), r = roster.get(k);
        const team = t?.name ?? p.team_name ?? (p.team === "a" ? g.team_a : g.team_b);
        const home = r?.t ?? t;
        players.set(k, { kind: "player", account: k, name: r ? displayName(r.p) : displayName(p), ...at(home), team, teamHref: t ? `${teamRoot(t)}/teams/${t.id}` : null,
          captain: !!r?.p.captain && r.t === t, rank: r?.p.rank_tier ?? p.rank_tier ?? null, rostered: !!r, standin: !r || (t ? r.t !== t : team !== r.t.name), last: gameMs(g),
          href: `${teamRoot(home)}/player/${encodeURIComponent(k)}`, terms: [...new Set([...(r ? playerNames(r.p) : []), ...playerNames(p)])] });
      }
    }
    // Rostered players with no games yet.
    for (const [k, { t, p }] of roster) {
      if (players.has(k)) continue;
      players.set(k, { kind: "player", account: k, name: displayName(p), ...at(t), team: t.name, teamHref: `${teamRoot(t)}/teams/${t.id}`,
        captain: !!p.captain, rank: p.rank_tier ?? null, rostered: true, standin: false, last: 0, href: `${teamRoot(t)}/player/${encodeURIComponent(k)}`, terms: playerNames(p) });
    }
    // Listed only on a bye week: still findable, with no team.
    for (const t of data.teams.filter(isBye)) for (const p of t.players) {
      const k = String(p.account_id);
      if (p.account_id == null || players.has(k)) continue;
      players.set(k, { kind: "player", account: k, name: displayName(p), ...at(t), bye: true, team: null, teamHref: null,
        captain: false, rostered: false, standin: false, last: 0, href: `${teamRoot(t)}/player/${encodeURIComponent(k)}`, terms: playerNames(p) });
    }
    // Rostered players first.
    out.push(...[...players.values()].sort((a, b) => roster.has(b.account) - roster.has(a.account)));
    for (const k of players.keys()) inLeague.add(k);
  }
  if (scrims) {
    const matches = scrims.matches;
    // Scrim teams list the players seen in their scrims (most games first).
    const seen = new Map();
    for (const m of matches) for (const p of m.players ?? []) {
      const team = p.team_name ?? (p.team === "a" ? m.team_a : m.team_b);
      if (!team || junkName(p.name)) continue;
      const counts = seen.get(teamSlug(team)) ?? seen.set(teamSlug(team), new Map()).get(teamSlug(team));
      const name = displayName(p);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const at = { league: "scrim", leagueLabel: scrims.label, tag: scrims.tag ?? "Scrims" };
    for (const t of listTeams(matches)) {
      const names = [...(seen.get(t.slug) ?? [])].sort((a, b) => b[1] - a[1]).map(([n]) => n);
      out.push({ kind: "team", name: t.name, ...at, href: `#/scrims/teams/${t.slug}`, players: names, terms: [t.name] });
    }
    const players = new Map();
    for (const m of [...matches].sort((a, b) => gameMs(b) - gameMs(a))) {
      for (const p of m.players ?? []) {
        if (junkName(p.name)) continue;
        const k = playerKey(p), e = players.get(k);
        if (e) { for (const name of playerNames(p)) if (!e.terms.includes(name)) e.terms.push(name); continue; }
        const team = p.team_name ?? (p.team === "a" ? m.team_a : m.team_b);
        players.set(k, { kind: "player", account: k, name: displayName(p), ...at, team, teamHref: team ? `#/scrims/teams/${teamSlug(team)}` : null,
          captain: false, standin: !!p.standin, last: gameMs(m), href: `#/scrims/player/${encodeURIComponent(k)}`, terms: playerNames(p) });
      }
    }
    out.push(...players.values());
  }
  for (const p of steam?.players ?? []) {
    const k = String(p.account);
    if (inLeague.has(k) || junkName(p.name)) continue;
    inLeague.add(k);
    out.push({ kind: "player", account: k, name: displayName(p), league: "steam", leagueLabel: steam.label, tag: steam.tag ?? "Steam", team: null, teamHref: null,
      captain: false, standin: true, last: 0, href: `${steam.root}/player/${encodeURIComponent(k)}`, terms: playerNames(p) });
  }
  for (const e of out) e.folded = e.terms.map(fold);
  return out;
}

// One result per player: a player found in several leagues (an S48 division, the mini, scrims) is
// merged by account. Its link is the profile that combines the most (pages/player.js): an S48
// division they're rostered in, then one they stood in for, then the mini, then scrims, then a
// Steam profile. Its team is the one they last played a game for anywhere (the mini included).
// It keeps the first one's place in the list, gains every league's names, and lists each league
// in `leagues` ([{ league, leagueLabel, tag, href, team, standin }], most recent first). Teams,
// heroes and players with no account pass through.
const rankOf = (e) => (e.league === "steam" ? 4 : e.league === "scrim" ? 3 : e.mini ? 2 : !e.rostered ? 1 : 0);
export function mergePlayers(list) {
  const groups = new Map();
  for (const e of list) if (e.kind === "player" && e.account != null) (groups.get(e.account) ?? groups.set(e.account, []).get(e.account)).push(e);
  const out = [], done = new Set();
  for (const e of list) {
    const g = e.kind === "player" && e.account != null ? groups.get(e.account) : null;
    if (!g) { out.push(e); continue; }
    if (done.has(e.account)) continue;
    done.add(e.account);
    // A league they're only on the bye week of doesn't count, unless there's nothing else.
    const real = g.filter((x) => !x.bye), from = real.length ? real : g.slice(0, 1);
    const uniq = from.filter((x, i) => from.findIndex((y) => y.league === x.league && y.href === x.href) === i);
    if (uniq.length === 1) { out.push(uniq[0]); continue; }
    const byRank = [...uniq].sort((a, b) => rankOf(a) - rankOf(b));
    const byTime = [...uniq].sort((a, b) => (b.last ?? 0) - (a.last ?? 0) || rankOf(a) - rankOf(b));
    const [p] = byRank, [now] = byTime, terms = [], folded = [];
    for (const x of byRank) (x.terms ?? []).forEach((t, i) => { if (!terms.includes(t)) { terms.push(t); folded.push(x.folded?.[i] ?? fold(t)); } });
    const leagues = byTime.filter((x, i) => byTime.findIndex((y) => y.tag === x.tag) === i)
      .map(({ league, leagueLabel, tag, href, team, standin }) => ({ league, leagueLabel, tag, href, team, standin }));
    out.push({ ...p, team: now.team, teamHref: now.teamHref, standin: now.standin, captain: now.captain, last: now.last, rank: byTime.find((x) => x.rank)?.rank ?? null,
      alias: p.alias ?? g.find((x) => x.alias)?.alias ?? null, terms, folded, leagues });
  }
  return out;
}

// How well a query matches one name: 0 exact, 1 starts with it, 2 a word starts with it,
// 3 anywhere in it; null for no match.
function closeness(name, q) {
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  const i = name.indexOf(q);
  if (i < 0) return null;
  return /[\s\-_.·|[\](){}]/.test(name[i - 1]) ? 2 : 3;
}

// Best matches first: closest name, then rostered players before stand-ins, then shorter
// names, then the order leagues were given in.
export function searchIndex(index, query, limit = 12) {
  const q = fold(query);
  if (!q) return [];
  const hits = [];
  index.forEach((e, i) => {
    let best = null, via = null;
    e.folded.forEach((n, j) => {
      const c = closeness(n, q);
      if (c != null && (best == null || c < best)) { best = c; via = j; }
    });
    if (best != null) hits.push({ e, best, alias: via > 0 ? e.terms[via] : null, i });
  });
  hits.sort((a, b) => a.best - b.best || (a.e.standin - b.e.standin) || a.e.name.length - b.e.name.length || a.i - b.i);
  return hits.slice(0, limit).map(({ e, alias }) => ({ ...e, alias }));
}

// Every AD2L division the site shows, in one place. The league menu, routes and share paths,
// colours, data files, Firestore collections for unticketed uploads, the sync's PlayOn season
// ids, the preview pages and the preview cards all read this file.
// New season or new division: edit this file, sync, and redraw the preview cards
// (scripts/gen/gen-og-images.py). By hand: the Firestore rules (firebase/scrimleague.rules,
// deployed from the Cookbook copy: collection regex and league lists) and docs/maintaining.md.

// The season every division belongs to. dotaLeague: the Dota league id the sync checks
// each match against.
// phase: "regular" or "playoffs" (the top bar's Playoffs stamp, playoff Up next and Predict).
// regularEnd: when the group stage ended (unix seconds). Series starting after it are the
// postseason (week 8 tiebreakers, then the bracket): kept out of the group-stage table, SoS and
// records, and read as best-of-3 with no tie on Up next and Predict. A group-stage make-up
// played after it would read as postseason: list its PlayOn series id in regularIds.
// finished: true once the last grand final is played. The season stops being the site's current league
// (lib/minis.js currentLeague): its Playoffs stamp goes and the home page tags it Finished.
// playoffNights: the night of each playoff week (PlayOn's brackets; Thanksgiving week is off,
// so week 6, the grand final, is Dec 3). Bracket columns show them.
// misticketed: match ids a lobby host ticketed to the wrong Dota league; the sync takes them as
// this season's games anyway (they still need both sides on the division's rosters).
// New season: phase "regular", finished false, regularEnd null, regularIds [], playoffNights [], misticketed [].
export const SEASON = {
  name: "S48", long: "Season 48", dotaLeague: 20077,
  phase: "playoffs", finished: true, regularEnd: Date.UTC(2026, 9, 12) / 1000, regularIds: [],
  playoffNights: ["2026-10-22", "2026-10-29", "2026-11-05", "2026-11-12", "2026-11-19", "2026-12-03"],
  // Conqueror WoT v Cult of the One Mag God game 1, Nov 5: ticketed to league 20056.
  misticketed: [9077998469],
  // leagueEnd: league games from then on aren't this season's (unix seconds). The Winter Mini 2026
  // has no Valve ticket of its own and plays on the S48 ticket (admins, Dec 10), so its games are in
  // league 20077 too. New season: null.
  leagueEnd: Date.UTC(2026, 11, 8) / 1000,
};
export const playoffs = SEASON.phase === "playoffs";
// The next season, before AD2L posts its divisions: the home page's "Coming up" row and its page
// (#/s49/, app.js routeNextSeason). `format` is how S48 ran it (the S48 rules, dota.playon.gg/rules):
// check it when AD2L posts S49's. `after`: what's played first (lib/minis.js NEXT_MINI).
// When SEASON moves to S49, drop this (or point it at S50).
export const NEXT_SEASON = {
  key: "s49", name: "S49", long: "Season 49", after: "winter26",
  format: [
    ["Group stage", "7 weeks of pseudo-swiss, a best-of-2 each week; week 8 for tiebreakers. Standings by game wins"],
    ["Playoffs", "Top 8 of each division, double elimination, best-of-3. Grand final best-of-3 or best-of-5, the teams' choice"],
    ["Ties", "Strength of schedule, then head to head, then highest common opponent"],
  ],
};
// Teams AD2L removed from the league (PlayOn team id → when, as Y-M-D). Their results still
// count for everyone they played (wins and SoS), but they leave the final table, so the teams
// below move up a place (lib/playoffs.js). New season: empty it.
export const REMOVED = new Map([
  [10282, "2026-10-09"], // PLASMA (Heroic/Aegis A), admins' announcement on Discord
]);
// Series the admins announced before PlayOn posts them, per league key. Fantasy plays them as
// that week's series until the sync brings PlayOn's own between the same teams (withAnnounced).
// `home` null: decided by an earlier series (`after`). `pid`: a stand-in PlayOn-style int id
// Predictions saves picks under (the rules want an int) until PlayOn's own series arrives. New season: empty it.
// Week 8 tiebreakers, admins' announcement on Discord (2026-10-12): default date Thu Oct 15, the
// usual league-night start (Fri 01:00 UTC).
const WEEK8 = Date.UTC(2026, 9, 16, 1) / 1000;
export const ANNOUNCED = {
  challenger: [{ id: "tb-challenger-1", pid: -48001, time: WEEK8, home: 15017, away: 15050, best_of: 3, note: "Tiebreaker for 4th seed" }], // Castaway Baes v Get Ganked Challenger 2
  ad2l: [{ id: "tb-champion-1", pid: -48002, time: WEEK8, home: 13679, away: 14997, best_of: 3, note: "Tiebreaker for 8th seed" }], // WIMCC v SWM.Twinks
  heroic: [
    { id: "tb-heroic-1", pid: -48003, time: WEEK8, home: 14948, away: 15027, best_of: 1, note: "Play-in" }, // Josh A. Suicidal Thoughts v A femboy + 4 Mejicanos
    { id: "tb-heroic-2", pid: -48004, time: WEEK8, home: null, away: 14571, best_of: 1, after: "tb-heroic-1", note: "Play-in winner v Team Awesome, for Heroic's 8th seed" },
  ],
};
// Upper round 1 pairings the admins confirmed before they're played: [seed 1, the opponent it
// picked] (team ids). The bracket takes seed 1's pick from here, as it would from a played series.
// New season: empty it.
export const CONFIRMED_PICKS = [
  [15009, 15020], // Conqueror: Cult of the One Mag God feat. Retirement Home v Cult of the One Mag God v4 (seed 4)
];
// Postseason series that are over at the score PlayOn has, though their best-of says more games
// could follow (a winner confirmed while our pull is missing games). Series ids. A final played
// at a shorter best-of goes in SERIES_BEST_OF below, not here.
// New season: empty it.
// S48: none left. Explorer, Voyager, Warrior and Conqueror's finals were Bo3s (SERIES_BEST_OF).
export const CONFIRMED_FINAL = [];
// Postseason series played at a different best-of than the bracket's: series id -> games.
// New season: empty it.
export const SERIES_BEST_OF = {
  20894: 3, // Conqueror grand final, a Bo3 (Fav, 2026-11-25): WOT can you do 2–0 Leo + 4 Anchors
  20864: 3, // Voyager grand final, a Bo3 (Fav, 2026-11-25): Quasar Dreams 2–1 Farmers Farming Forever
  20854: 3, // Explorer grand final, a Bo3 (Fav, 2026-11-25): The Petting Zoo Rejects 2–0 Stanley's Soldiers
  20884: 3, // Warrior grand final, a Bo3 (Fav, 2026-11-25): Savage Sabres 2–1 Daddy's okay actually…
  21052: 3, // Heroic grand final, a Bo3 (Fav, 2026-12-04): Certified Gec Moment 2–1 Wasted.Crashout
};
// A league's series plus its announced ones that PlayOn hasn't posted yet (no PlayOn series
// with the same teams within 4 days; a team still to be decided matches anyone). Every known
// team, so a bracket series a few days later (Challenger's Castaway Baes v SUX, Oct 18) doesn't
// hide a tiebreaker one of its teams played.
export function withAnnounced(key, series) {
  const near = (a, s) => Math.abs((s.time ?? 0) - a.time) < 4 * 86400 && [a.home, a.away].every((t) => t == null || s.home === t || s.away === t);
  return [...series, ...(ANNOUNCED[key] ?? []).filter((a) => !series.some((s) => near(a, s)))];
}
// An announced series' round ("Week 8 · …" and its best-of), found by its id or, once PlayOn
// posts it, by the same teams within 4 days. null for anything else.
export function announcedRole(key, s) {
  const a = (ANNOUNCED[key] ?? []).find((a) => a.id === s.id || a.pid === s.id
    || (a.home != null && Math.abs((s.time ?? 0) - a.time) < 4 * 86400 && [a.home, a.away].every((t) => s.home === t || s.away === t)));
  return a ? { label: `Week 8 · ${a.note}`, bestOf: a.best_of } : null;
}
// Games PlayOn has no series for (and no announced one covers) that belong to a later week:
// match id -> that week's start (unix seconds). Drop an entry when PlayOn posts its series.
export const UNPOSTED_WEEK = {};
// The scheduled time a game counts toward when it has no PlayOn series: its announced series'
// time, or an UNPOSTED_WEEK entry. null otherwise (the game's own date is used).
export function unpostedTime(m) {
  if (m.series_id != null && typeof m.series_id !== "string") return null;
  for (const list of Object.values(ANNOUNCED)) { const a = list.find((x) => x.id === m.series_id); if (a) return a.time; }
  return UNPOSTED_WEEK[m.match_id ?? m.id] ?? null;
}
// When playoff brackets close (unix seconds), per league: week 9's start (Thursday night) unless
// listed. A bracket series PlayOn schedules earlier doesn't move it (Challenger's lower round 1
// was posted for Sunday of week 8, after it had started); one already played is given to
// everyone. List a league here to close it at another time.
export const BRACKET_CLOSE = {
  conqueror: Date.UTC(2026, 9, 22, 2) / 1000, // Wednesday 10/21 10pm ET: a week 9 series was rescheduled to that night
};
export const bracketClose = (key) => BRACKET_CLOSE[key] ?? WEEK8 + 7 * 86400;
// One person's later deadline, per league: uid -> unix seconds. Their bracket stays open for
// them until then and counts if sent before it; everyone else keeps the league's.
export const BRACKET_EXTEND = {
  heroic: { "steam:72046975": Date.UTC(2026, 9, 23, 23, 36) / 1000 }, // Rusty Shackleford: his bracket didn't save
};
export const bracketCloseFor = (key, uid) => Math.max(bracketClose(key), BRACKET_EXTEND[key]?.[uid] ?? 0);
// A past season's series say which they were (`post`, set by the sync); this season's go by SEASON.
export const isPostseason = (s) => s.post ?? (SEASON.regularEnd != null && (s.time ?? 0) > SEASON.regularEnd && !SEASON.regularIds.includes(s.id));
// When a league's group stage ended: a past season's file says (regular_end); else this season's.
export const regularEndOf = (d) => d?.regular_end ?? SEASON.regularEnd;
// A postseason series' best-of when it's known: listed here, or set by the sync (a past season's,
// read from its score).
export const seriesBestOf = (s) => SERIES_BEST_OF[s.id] ?? s.best_of;
// A past season whose bracket PlayOn deleted (S40 Explorer/Voyager): its playoff series are known from their
// games (marked `loose` by the sync), but not which round each was, nor who won the title.
export const bracketLost = (series) => series.some((s) => s.loose);
export const groupStage = (series) => series.filter((s) => !isPostseason(s));

// The postseason as played so far: each tiebreaker and playoff series, final or still to play.
// No predictions. Series PlayOn hasn't posted count from their games (the announced best-of,
// else Bo3), so a tiebreaker shows its running score and "Live" while games are coming in.
// roles: lib/playoffs.js postseason(...).roles, for each series' round and best-of (the grand
// final is Bo5); without it a posted series reads as a Bo3.
export function postseasonRows(key, d, roles = null) {
  const name = Object.fromEntries(d.teams.map((t) => [t.id, t.name]));
  const rows = [];
  const covered = new Set();
  for (const s of withAnnounced(key, d.series).filter((x) => x.time && (typeof x.id === "string" || isPostseason(x)))) {
    if (!(name[s.home] || name[s.away])) continue;
    const role = announcedRole(key, s) ?? roles?.get(s.id) ?? null, bestOf = seriesBestOf(s) ?? role?.bestOf ?? 3;
    // A posted series PlayOn hasn't scored yet takes its score from the two teams' unticketed
    // games since the day before it (Warrior's Rats and Bunnies v 9 to 5 Guys, played late).
    const unscored = typeof s.id === "number" && !s.home_score && !s.away_score && s.home != null && s.away != null;
    const gs = typeof s.id === "string" ? d.games.filter((g) => g.series_id === s.id)
      : unscored ? d.games.filter((g) => g.series_id == null && !covered.has(g.match_id) && (g.start_time ?? 0) >= s.time - 86400 && [g.team_a_id, g.team_b_id].sort().join("-") === [s.home, s.away].sort().join("-")) : [];
    gs.forEach((g) => covered.add(g.match_id));
    const home = s.home ?? gs[0]?.team_a_id ?? null, away = s.away ?? (gs[0] && gs[0].team_a_id === home ? gs[0].team_b_id : gs[0]?.team_a_id) ?? null;
    const wins = (x) => gs.filter((g) => (g.winner === "a" ? g.team_a_id : g.team_b_id) === x).length;
    const fromGames = typeof s.id === "string" || gs.length > 0;
    const [sa, sb] = fromGames ? [wins(home), wins(away)] : [s.home_score ?? 0, s.away_score ?? 0];
    rows.push({ unposted: fromGames, t: s.time, label: role?.label ?? "Playoffs", bestOf, home, away, sa, sb, played: sa + sb > 0, done: Math.max(sa, sb) >= Math.ceil(bestOf / 2) || CONFIRMED_FINAL.includes(s.id), last: Math.max(0, ...gs.map((g) => g.start_time ?? 0)), when: s.time });
  }
  // Games with no series at all (a playoff match PlayOn hasn't posted): grouped by the pair.
  const loose = new Map();
  for (const g of d.games) {
    if (covered.has(g.match_id) || typeof g.series_id === "number" || unpostedTime(g) == null) continue;
    const k = [g.team_a_id, g.team_b_id].sort().join("-");
    (loose.get(k) ?? loose.set(k, []).get(k)).push(g);
  }
  for (const gs of loose.values()) {
    const home = gs[0].team_a_id, away = gs[0].team_b_id;
    const wins = (x) => gs.filter((g) => (g.winner === "a" ? g.team_a_id : g.team_b_id) === x).length;
    const [sa, sb] = [wins(home), wins(away)];
    rows.push({ unposted: true, t: unpostedTime(gs[0]), label: "Playoffs", bestOf: 3, home, away, sa, sb, played: true, done: Math.max(sa, sb) >= 2, last: Math.max(...gs.map((g) => g.start_time ?? 0)), when: null });
  }
  const now = Date.now() / 1000;
  for (const r of rows) r.live = r.played && !r.done && now - r.last < 6 * 3600;
  return rows.sort((x, y) => x.t - y.t);
}
// Finished series from postseasonRows that PlayOn hasn't posted, as series (so the playoff
// picture moves on before the sync brings them).
export const playedPostseason = (rows) => rows.filter((r) => r.done && r.unposted).map((r, i) => ({ id: `unposted-${i}`, time: r.t, home: r.home, away: r.away, home_score: r.sa, away_score: r.sb }));


// Menu order: lowest division first.
// key: the id in data files (public/data/<key>.json), Firestore and predictions.
// slug: the address when it isn't the key (Champion is keyed "ad2l" but lives at /champion/).
// season: PlayOn season id. views: sub-divisions played inside it (Heroic/Aegis: A and B).
// Colours: color (dark theme accent, menu and the brand mark's first half), dark (the mark's
// second half), text (the header's league name; none = the default), light (accent in the
// light theme: 4.5:1 as text on the paper, with white text on it), mark (the mark's first half, when it isn't `color`).
export const DIVISIONS = [
  { key: "explorer", name: "Explorer", season: 670, color: "#3cc6c6", dark: "#1f8585", text: "#9fe6e6", light: "#115b5b" },
  { key: "voyager", name: "Voyager", season: 671, color: "#ef6b73", dark: "#a83a44", text: "#f7b3b8", light: "#932d34" },
  { key: "challenger", name: "Challenger", season: 672, color: "#9bd34a", dark: "#5e8f22", text: "#c2e88e", light: "#375b10" },
  { key: "warrior", name: "Warrior", season: 673, color: "#ff9a3c", dark: "#c4671c", text: "#ffb870", light: "#7e420f" },
  { key: "conqueror", name: "Conqueror", season: 674, color: "#5aa9e6", dark: "#2f78b5", text: "#8cc4f0", light: "#1f5582" },
  { key: "ad2l", slug: "champion", name: "Champion", season: 675, color: "#e8b64c", dark: "#b98a2e", light: "#6d4c0b", mark: "var(--gold)" },
  { key: "heroic", name: "Heroic/Aegis", season: 676, views: ["a", "b"], color: "#a58bff", dark: "#6a4fd6", text: "#b9a6ff", light: "#5741a3" },
];

export const division = (key) => DIVISIONS.find((d) => d.key === key) ?? null;
export const slugOf = (d) => d.slug ?? d.key;
// "S48 Warrior", as the pages and titles name a division.
export const fullName = (d) => `${SEASON.name} ${d.name}`;
// Firestore collection for a division's unticketed uploads.
export const collectionOf = (key) => `${key}_unticketed`;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
// Each division's colours as CSS: the page accent (both themes), the brand mark, the header's
// league name, and the division's links in the league menu, league picker and search chips.
// app.js adds it to the page at start, for the divisions and the past minis (lib/minis.js).
export function divisionCss(list = DIVISIONS) {
  return list.map((d) => {
    const k = `[data-league="${d.key}"]`, chip = `:is(.lg-chip, .sp-tabs button)[data-lg="${d.key}"]`;
    return [
      `body${k} { --accent: ${d.color}; --accent-rgb: ${rgb(d.color)}; }`,
      `html.light body${k} { --accent: ${d.light}; --accent-rgb: ${rgb(d.light)}; }`,
      `body${k} .brand-mark i { background: ${d.mark ?? d.color}; }`,
      `body${k} .brand-mark i + i { background: ${d.dark}; }`,
      d.text ? `body${k} .brand-word b { color: ${d.text}; }` : "",
      `.league-menu a${k}, .hub-list a${k}, ${chip} { --lc: ${d.color}; --lc-rgb: ${rgb(d.color)}; }`,
      `html.light :is(.league-menu, .hub-list) a${k}, html.light ${chip} { --lc: ${d.light}; --lc-rgb: ${rgb(d.light)}; }`,
    ].filter(Boolean).join("\n");
  }).join("\n");
}

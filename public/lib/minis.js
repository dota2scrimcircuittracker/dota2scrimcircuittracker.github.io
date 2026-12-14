// Past AD2L minis: the short draft tournaments between seasons, shown read-only (#/<key>/...; keys are
// letters and digits only, like every league address).
// Not divisions: they stay out of the league menu's division list, All Divisions, Fantasy, Wrapped
// and Firestore. Their data files are built once by `npm run sync -- --mini <key>`:
//   auction: the player auction on ad2l.playerbase.fun (/auction/<id>): 20 captains, 4 players bought
//            each, the price paid. Teams are named after their captain.
//   league:  the Dota league its games were ticketed to (OpenDota's league list).
//   drafted: the auction's day (Y-M-D); its games are looked for in the 60 days after.
//   hero:    its most-picked hero (with hero art, no two minis the same): the Wrapped hub tile's art,
//            so the hub needn't load the data file.
// Winter Tournament 3 (league 15975, winter 2023-24) had no auction there, so no rosters: not listed.
export const MINIS = [
  { key: "spring24", hero: "Centaur Warrunner", name: "Spring Mini 2024", auction: 33, league: 16531, drafted: "2024-05-01", color: "#d98ad9", dark: "#9a4f9a", light: "#7a377a" },
  { key: "winter25", hero: "Lich", name: "Winter Mini 2025", auction: 42, league: 17641, drafted: "2025-01-08", color: "#7fd1e8", dark: "#3f8fa6", light: "#225868" },
  { key: "summer25", hero: "Axe", name: "Summer Mini 2025", auction: 55, league: 18540, drafted: "2025-08-20", color: "#f2c46d", dark: "#b0862f", light: "#6a4d0f" },
  { key: "spring26", hero: "Rubick", name: "Spring Mini 2026", auction: 63, league: 19553, drafted: "2026-04-15", color: "#8fe0a8", dark: "#4a9e64", light: "#235d37" },
  // Being played (NEXT_MINI below): drafted Dec 8. AD2L tickets its games to the Season 48 league (20077);
  // the sync tells them from S48 games by the drafted players on each side. hero: a stand-in until its games show the most-picked one.
  { key: "winter26", hero: "Crystal Maiden", name: "Winter Mini 2026", auction: 71, league: 20077, drafted: "2026-12-08", color: "#9cc8ff", dark: "#4a78b0", light: "#295386" },
];
export const mini = (key) => MINIS.find((m) => m.key === key) ?? null;

// A mini's data with the names its players go by now in place of the ones they signed up to the auction
// with. `nameOf`: account id -> name, or null to keep theirs. Teams are named after their captain, so
// they follow. In place.
export function withCommonNames(d, nameOf) {
  const rename = (p) => { p.name = nameOf(p.player_key ?? p.account_id) ?? p.name; };
  const teams = new Map();
  for (const t of d.teams ?? []) {
    const cap = (t.players ?? []).find((p) => p.captain), own = cap && t.name === `Team ${cap.name}`;
    // The name the captain signed up with, which the admins' sheet goes by (lib/mini-schedule.js teamFor).
    if (cap) t.captainName ??= cap.name;
    for (const p of t.players ?? []) rename(p);
    if (own) t.name = `Team ${cap.name}`;
    teams.set(t.id, t.name);
  }
  for (const g of d.games ?? []) {
    g.team_a = teams.get(g.team_a_id) ?? g.team_a;
    g.team_b = teams.get(g.team_b_id) ?? g.team_b;
    for (const p of g.players ?? []) {
      rename(p);
      if (p.team_name != null) p.team_name = p.team === "a" ? g.team_a : p.team === "b" ? g.team_b : p.team_name;
    }
  }
  return d;
}

// What one of a mini's games counts for in a player profile's All leagues tier rating
// (lib/tiers.js playerTier), against 1 for a game in an S48 division: half a game when the mini is
// new, × 0.7 for each year since its auction.
const YEAR = 365.25 * 86400e3;
export const miniWeight = (m, now = Date.now()) => 0.5 * 0.7 ** (Math.max(0, now - Date.parse(`${m.drafted}T00:00:00Z`)) / YEAR);

// The current mini: Winter Mini 2026. Drafted Dec 8 (auction 71), so it's in MINIS too and has league
// pages like the past ones (sync it with --mini winter26). This keeps what only the current mini has:
// its dates, Winter Fantasy (#/winter26/fantasy) and the sign-ups the sync matches captains with.
// The pre-draft war room (pages/mini.js, parts/mini-room.js, parts/mini-practice.js) is no longer routed.
// Rules: the AD2L Mini Rules doc and the info sheet (both linked below). Groups of 4 teams, seeded by
// total MMR: 1v4 and 2v3, then the 1-0 teams and the 0-1 teams, then a decider; the 2-0 and 2-1 teams
// go to a playoff bracket of Bo1s with a Bo3 grand final (Bo5 if both teams agree). Teams are made in
// an auction draft. Players are accepted in batches of 20.
// Sign-ups (public/data/winter-mini-signups.json) come from the sheet's Players tab
// (scripts/sync/mini-signups.js, run by the sync).
export const NEXT_MINI = {
  key: "winter26", name: "Winter Mini 2026", long: "AD2L Winter Mini 2026",
  color: "#9cc8ff", dark: "#4a78b0", light: "#295386",
  signupsClose: "2026-12-06T23:00:00-05:00",
  draft: "2026-12-08T21:00:00-05:00",
  nights: ["2026-12-10", "2026-12-17", "2027-01-07"], // Thursdays, 9 PM US Eastern
  mmrCap: 7000,
  batch: 20,
  // The auction on playerbase.fun (ad2l.playerbase.fun/auction/<id>) once the admins make it: the
  // war room (pages/mini.js) follows it live. Until then captains can paste its link in the room.
  auction: 71,
  // Captains the admins have confirmed (account ids), before the auction names them all. The draft
  // room puts them first among the likely captains.
  captains: ["173365627"], // Fav
  rules: "https://tinyurl.com/AD2LMiniRules",
  info: "https://tinyurl.com/WinterMini2026Info",
  signup: "https://tinyurl.com/WinterMini2026",
  // The info sheet itself (Google Sheets id): sign-ups (scripts/sync/mini-signups.js) and the Groups
  // tab, which the pages also read live (lib/mini-schedule.js, parts/mini-schedule.js).
  sheet: "1fC-PzoS76-TbTCVE-RdfSnp6SFxz55bN0L76qGx5vP4",
};
// A mini's short name: "Spring 2026".
export const miniShort = (m) => m.name.replace(/ Mini /, " ");

// Where the mini stands at `now` (ms): "planning" with no nights set, "upcoming" before the
// first night, "live" from the first night to the morning after the last, then "done".
// Nights start 9 PM US Eastern (02:00 UTC the next day in winter) and run 12 hours.
export function miniStatus(m, now = Date.now()) {
  if (!m.nights?.length) return "planning";
  const start = (d) => Date.parse(`${d}T02:00:00Z`) + 86400e3;
  const first = start(m.nights[0]), last = start(m.nights.at(-1)) + 12 * 3600e3;
  return now < first ? "upcoming" : now < last ? "live" : "done";
}

// What the site puts first (the home page's top card, the league menu's open group): "season" while this
// season is on (lib/divisions.js SEASON.finished), then "mini" until the current mini is over, then
// "next", the coming season (NEXT_SEASON), until SEASON moves on to it.
export const currentLeague = (season, mini, now = Date.now()) =>
  (!season.finished ? "season" : mini && miniStatus(mini, now) !== "done" ? "mini" : "next");

// The mini's next night at `now` (ms), or the one being played: its "Y-M-D", null after the last.
export const nextNight = (m, now = Date.now()) => m.nights?.find((d) => now < Date.parse(`${d}T14:00:00Z`) + 86400e3) ?? null;

// What `signups` players make: accepted in batches of `batch` (4 teams of 5, one group), so
// whole batches only. Each group of 4 sends its 2-0 and 2-1 teams to the playoffs.
export function miniShape(signups, batch = 20) {
  const groups = Math.floor(signups / batch);
  return { accepted: groups * batch, waiting: signups - groups * batch, teams: groups * 4, groups, playoffTeams: groups * 2 };
}

// The confirmed players: sign-ups in whole batches. The latest sign-ups past the last full batch wait
// (never a named captain). Fav, 2026-12-05: 102 signed, the last 2 dropped for an even 100.
// `players`: the sign-ups (removed accounts already left out). -> { list, late: Set(account_id), shape }
export function confirmedSignups(players, batch = 20) {
  const shape = miniShape(players.length, batch);
  const late = new Set(shape.groups ? players.filter((p) => !p.named).sort((a, b) => (Date.parse(b.signed) || 0) - (Date.parse(a.signed) || 0)).slice(0, shape.waiting).map((p) => p.account_id) : []);
  return { list: players.filter((p) => !late.has(p.account_id)), late, shape };
}

// Where `x` sits among `xs` (which includes it): the share of the others below it, ties
// counting half, 0-100. Null for no value or fewer than 2 values.
export function percentile(x, xs) {
  if (x == null) return null;
  const all = xs.filter((v) => v != null);
  if (all.length < 2) return null;
  const below = all.filter((v) => v < x).length, same = all.filter((v) => v === x).length - 1;
  return Math.round((100 * (below + same / 2)) / (all.length - 1));
}

// A player's Historical value from their past minis (`entries`: one per mini, from
// mini-history.json). Each mini scores the average of what they cost (price_pct: their price
// against that auction's other prices) and how they played (rating_pct: their rating against that
// mini's other rated players); a captain wasn't bought, so only their play counts, and a player
// with too few games only their price. The value is the average over their minis, 0-100.
export function historyValue(entries = []) {
  const scores = entries.map((e) => {
    const parts = [e.price_pct, e.rating_pct].filter((v) => v != null);
    return parts.length ? parts.reduce((t, v) => t + v, 0) / parts.length : null;
  }).filter((v) => v != null);
  const avg = (k) => { const v = entries.map((e) => e[k]).filter((x) => x != null); return v.length ? Math.round(v.reduce((t, x) => t + x, 0) / v.length) : null; };
  return {
    minis: entries.length,
    value: scores.length ? Math.round(scores.reduce((t, v) => t + v, 0) / scores.length) : null,
    price: avg("price_pct"), play: avg("rating_pct"),
  };
}

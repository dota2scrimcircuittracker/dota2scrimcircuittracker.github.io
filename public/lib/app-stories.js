// The installed app's stories row (parts/app-home.js): the latest league night's series results,
// its best individual games, and newly saved card designs. Each story is a ring in the row and
// opens as one or more full-screen slides. No page code here, so it runs in Node for the tests.

const DAY = 86400000;
const at = (g) => g.createdAt ?? (g.start_time ? g.start_time * 1000 : 0);
const kda = (p) => (p.kills + p.assists) / Math.max(p.deaths, 1);
const won = (g, p) => g.winner != null && p.team === g.winner;

// Games from the newest one back `days` days: the latest league night, whenever that was.
export function latestNight(games, days = 3) {
  const newest = Math.max(0, ...games.map(at));
  return newest ? games.filter((g) => at(g) >= newest - days * DAY) : [];
}

// One story per series, newest first. Its slides are the series' games in the order played.
export function seriesStories(games, { max = 12 } = {}) {
  const bySeries = new Map();
  for (const g of games) {
    const key = g.series_id ?? `game-${g.id}`;
    (bySeries.get(key) ?? bySeries.set(key, []).get(key)).push(g);
  }
  return [...bySeries.entries()].map(([key, list]) => {
    list.sort((a, b) => at(a) - at(b));
    const first = list[0];
    const wins = { a: 0, b: 0 };
    // A game's team a may be the other side of the series: count wins by team id.
    const ida = first.team_a_id, idb = first.team_b_id;
    for (const g of list) {
      const winnerId = g.winner === "a" ? g.team_a_id : g.winner === "b" ? g.team_b_id : null;
      if (winnerId === ida) wins.a++; else if (winnerId === idb) wins.b++;
    }
    return {
      id: `series-${key}`, kind: "series", at: Math.max(...list.map(at)),
      teamA: { id: ida, name: first.team_a }, teamB: { id: idb, name: first.team_b },
      score: [wins.a, wins.b], winner: wins.a > wins.b ? "a" : wins.b > wins.a ? "b" : null,
      games: list.map((g) => g.id),
    };
  }).sort((a, b) => b.at - a.at).slice(0, max);
}

// A game line's weight: KDA first, then farm and damage, a win counts, rampages and ultra kills
// count most. Lines with little involvement can't top it on a 1/0/0 KDA.
export function performanceScore(g, p) {
  if (p.kills + p.assists < 8) return 0;
  const multi = p.multi ?? [];
  return kda(p) * 10 + (p.gpm ?? 0) / 60 + (p.hero_damage ?? 0) / 4000
    + (won(g, p) ? 8 : 0) + (multi[3] > 0 ? 25 : multi[2] > 0 ? 12 : 0);
}

// The night's best games, one per player, best first.
export function performanceStories(games, { max = 10 } = {}) {
  const lines = games.flatMap((g) => (g.players ?? []).map((p) => ({ g, p, score: performanceScore(g, p) })))
    .filter((l) => l.score > 0 && l.p.hero).sort((a, b) => b.score - a.score);
  const seen = new Set(), out = [];
  for (const { g, p } of lines) {
    const who = String(p.account_id ?? p.player_key ?? p.name);
    if (seen.has(who)) continue;
    seen.add(who);
    const multi = p.multi ?? [];
    out.push({
      id: `play-${g.id}-${who}`, kind: "play", at: at(g), game: g.id,
      account: p.account_id ?? null, name: p.name, team: p.team_name ?? (p.team === "a" ? g.team_a : g.team_b),
      hero: p.hero, kills: p.kills, deaths: p.deaths, assists: p.assists,
      gpm: p.gpm ?? null, damage: p.hero_damage ?? null, win: won(g, p),
      badge: multi[3] > 0 ? "Rampage" : multi[2] > 0 ? "Ultra kill" : null,
    });
    if (out.length >= max) break;
  }
  return out;
}

// Card design posts (the Feed's kind 'card'), newest first, one story per player holding all
// their new looks as slides.
export function cardStories(posts, { max = 12 } = {}) {
  const byAccount = new Map();
  for (const p of posts.filter((x) => x.kind === "card").sort((a, b) => b.at - a.at)) {
    const key = String(p.account);
    (byAccount.get(key) ?? byAccount.set(key, []).get(key)).push(p);
  }
  return [...byAccount.entries()].slice(0, max).map(([account, list]) => ({
    id: `cards-${account}-${list[0].id}`, kind: "cards", at: list[0].at, account, posts: list,
  }));
}

// Stories you've opened go to the end of the row, in their own order; the rest keep theirs.
export const orderBySeen = (stories, seen) =>
  [...stories.filter((s) => !seen.has(s.id)), ...stories.filter((s) => seen.has(s.id))];

// The bottom tab bar: [id, label, href]. Label is for screen readers; the bar shows icons.
export const APP_TABS = [
  ["home", "Home", "#/gallery/feed"],
  ["leagues", "Leagues", "#/"], // opens a sheet of the league's sections (parts/app-home.js)
  ["stats", "Stats", "#/all/players"],
  ["create", "Create", "#/gallery/customize"],
  ["me", "Me", null], // a sheet: your player page and the Gallery's sections
];

// Which tab a route belongs to, or null. In the Gallery: the Feed is Home, Customize is Create, and
// the rest (packs, collection, the Cup…) sit under Me.
export function tabOf(route) {
  const h = String(route ?? "").replace(/\?.*$/, "");
  if (/^#\/gallery\/feed/.test(h)) return "home";
  if (/^#\/gallery\/customize/.test(h)) return "create";
  if (/^#\/gallery/.test(h)) return "me";
  if (h === "" || h === "#" || h === "#/" || /^#\/ad2l\/?$/.test(h)) return "leagues";
  if (/^#\/[^/]+\/(players|heroes|player|hero)(\/|$)/.test(h)) return "stats";
  if (/^#\/(champion|heroic|conqueror|warrior|challenger|voyager|explorer|all)(\/|$)/.test(h)) return "leagues";
  return null;
}

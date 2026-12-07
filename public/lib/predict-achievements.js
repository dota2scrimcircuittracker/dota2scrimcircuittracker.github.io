// The two Predict achievements that need a finished league (lib/achievements.js): Best bracket
// (the highest-scoring submitted playoff bracket in a league) and Fantasy champion (first on a
// league's Fantasy leaderboard). Scored the same way Predict and Fantasy show them. A league
// counts once every one of its brackets' grand finals is played. Ties: everyone on the top score
// earns it. Only Steam accounts can earn it: a bracket saved anonymously still sets the top score,
// it just has no account to credit. When Fav (the site's owner) is on top, Fav keeps the
// achievement and the next score below Fav's earns it as well (Fav, 2026-12-07). The deploy (scripts/deploy/league-achievements.js) reads the
// Firestore documents and merges these facts into data/league-achievements.json.
import { playoffPicture, bracketsOf, playoffScore, withFix } from "./playoffs.js";
import { postseasonRows, playedPostseason, DIVISIONS, bracketCloseFor } from "./divisions.js";
import { fitRatings, tune } from "./predict.js";
import { playoffWeeks, pickable, leaderboard } from "./fantasy.js";
import { ADMIN_ACCOUNT } from "./pack-gifts.js";

const splitOf = (key) => !!DIVISIONS.find((x) => x.key === key)?.views;
// The league's series with its played postseason (as Predict and the League achievements read it).
const fullSeries = (key, d) => [...d.series, ...playedPostseason(postseasonRows(key, d))];

// Every bracket of the league has a played grand final.
export function leagueOver(key, d) {
  if (!d?.teams?.length) return false;
  const series = fullSeries(key, d);
  const bs = bracketsOf(playoffPicture(d.teams, series, fitRatings(d.teams, series), { split: splitOf(key), blank: true }), splitOf(key));
  return bs.length > 0 && bs.every(([, b]) => b?.matches?.some((m) => m.id === "gf" && m.real));
}

// The winners from [{ account, points }]: everyone on the top score (accounts only, so an anonymous
// row can hold the top score and credit nobody), plus, when Fav is among them, everyone on the
// best score among the others.
export function winners(rows) {
  const top = (rs) => { const best = Math.max(0, ...rs.map((r) => r.points)); return best > 0 ? rs.filter((r) => r.points === best) : []; };
  const first = top(rows);
  const host = first.some((r) => String(r.account) === ADMIN_ACCOUNT);
  const won = host ? [...first, ...top(rows.filter((r) => !first.includes(r)))] : first;
  return [...new Set(won.map((r) => r.account).filter((a) => Number.isSafeInteger(a) && a > 0))];
}

// "steam:123" -> 123; anything else (an anonymous session) -> null.
export const steamOfUid = (uid) => { const m = /^steam:(\d{1,10})$/.exec(String(uid ?? "")); return m ? Number(m[1]) : null; };

const pickMap = (json) => {
  let p; try { p = JSON.parse(json); } catch { return null; }
  return p && typeof p === "object" && !Array.isArray(p) ? Object.fromEntries(Object.entries(p).filter(([, v]) => Number.isInteger(v))) : null;
};

// The Steam accounts whose submitted bracket scored highest in league `key`. sent: playoff_brackets
// documents { league, uid, picks (JSON), submittedAt (Date) }; fixes: playoff_bracket_fixes
// { league, uid, picks, fixedAt }. Late brackets and late fixes don't count, as on Predict.
export function bestBrackets(key, d, sent, fixes = []) {
  if (!leagueOver(key, d)) return [];
  const split = splitOf(key);
  const ratings = fitRatings(d.teams, d.series, tune(d.teams, d.series));
  const series = fullSeries(key, d);
  const closes = (uid) => bracketCloseFor(key, uid) * 1000;
  const fixOf = new Map(fixes.filter((x) => x.league === key && (!x.fixedAt || x.fixedAt.getTime() < closes(x.uid))).map((x) => [x.uid, pickMap(x.picks)]));
  const scored = [];
  for (const b of sent) {
    if (b.league !== key || (b.submittedAt && b.submittedAt.getTime() >= closes(b.uid))) continue;
    const orig = pickMap(b.picks);
    if (!orig) continue;
    scored.push({ account: steamOfUid(b.uid), points: playoffScore(d.teams, series, ratings, withFix(orig, fixOf.get(b.uid) ?? null), { split }).points });
  }
  return winners(scored);
}

// The accounts first on league `key`'s Fantasy leaderboard once it's over. games: the league's
// games as Fantasy reads them (the file's plus uploads); entries: its fantasy documents
// { account, name, week, picks, captain, updatedAt (Date) }.
export function fantasyChampions(key, d, games, entries, now = Date.now() / 1000) {
  if (!leagueOver(key, d)) return [];
  const weeks = playoffWeeks(key, d.series, d.teams);
  if (!weeks.length || weeks.some((w) => w.lock > now)) return [];
  for (const w of weeks) w.eligible = new Set(pickable(d.teams, w).map((p) => p.account));
  const board = leaderboard(entries.filter((e) => e.league === key), weeks, games.map((g) => ({ ...g, league: key })), now);
  return winners(board);
}

// { [account]: { bestBracket: 1 } / { fantasyWin: 1 } } for every finished league in `files`.
// files: { [key]: { d, games } }; docs: { brackets, fixes, fantasy } (Firestore documents).
export function predictAchievements(files, docs, now = Date.now() / 1000) {
  const out = {};
  const give = (a, fact) => { (out[a] ??= {})[fact] = 1; };
  for (const [key, { d, games }] of Object.entries(files)) {
    if (!d?.teams?.length) continue;
    if (docs.brackets) for (const a of bestBrackets(key, d, docs.brackets, docs.fixes ?? [])) give(a, "bestBracket");
    if (docs.fantasy) for (const a of fantasyChampions(key, d, games ?? d.games ?? [], docs.fantasy, now)) give(a, "fantasyWin");
  }
  return out;
}

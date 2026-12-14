// Trophies: the top three of every finished AD2L division and mini, and who played for them, for the
// trophy case on player profiles (parts/trophies.js). public/data/trophies.json holds them
// (scripts/gen/gen-trophies.js). Pure, tested in test/trophies.test.js.
import { seasonOver, seasonResults } from "./wrapped.js";
import { miniMatches, miniStages } from "./finish.js";

// Who earns a team's trophy: the players on its roster who played at least one game for it. Stand-ins
// don't (Fav, 2026-12-14). Account ids, as strings.
function playedFor(d, team) {
  const roster = new Set((d.teams.find((t) => t.id === team)?.players ?? []).map((p) => String(p.account_id)));
  const out = new Set();
  for (const g of d.games) for (const p of g.players ?? []) {
    if ((p.team === "a" ? g.team_a_id : g.team_b_id) !== team) continue;
    const id = String(p.player_key ?? p.account_id ?? "");
    if (roster.has(id)) out.add(id);
  }
  return [...out].sort((a, b) => a - b);
}

// A mini is over once its last night has passed and its grand final (a Bo3 at least) has a winner:
// until then its latest playoff game would read as the final. `lastNight`: ms, the mini being played
// only; past minis' files are finished (and can miss games of the final).
const miniOver = (results, lastNight, now) => lastNight == null || (now > lastNight && results.champions.some((c) => c.final.score[0] >= 2));

// One league's podiums: [{ id, season, name, mini?, at, podium: [{ place, label, team, players }] }],
// newest result first on a profile by `at` (the last series, seconds). Empty until the league is over.
// league: { id, season, name, mini, split, lastNight }. split (Heroic/Aegis in one file): one entry per bracket,
// with the bracket's name and its own id, as a past season's separate files have.
// Teams knocked out in the same round share a place (a mini's two semifinalists: 3rd–4th).
export function leaguePodiums(d, league, now = Date.now()) {
  const { id, season, name, mini = false, split = false, lastNight = null } = league;
  const data = mini ? miniMatches({ ...d, series: miniStages(d.series).series }) : d;
  if (!mini && !seasonOver(data, { split })) return [];
  const results = seasonResults({ ...data, mini: mini || undefined }, { split });
  if (mini && !miniOver(results, lastNight, now)) return [];
  const teamName = new Map(d.teams.map((t) => [t.id, t.name]));
  const at = Math.max(0, ...data.series.filter((s) => s.home_score || s.away_score).map((s) => s.time ?? 0));
  const out = new Map();
  for (const { team, playoff } of results.teams.values()) {
    if (!playoff || playoff.place == null || playoff.place > 3) continue;
    const b = split ? playoff.bracket : null;
    if (!out.has(b)) out.set(b, { id: b ? `${season}${b}`.toLowerCase() : id, season, name: b ?? name, ...(mini && { mini: true }), at, podium: [] });
    out.get(b).podium.push({ place: playoff.place, label: playoff.label, team: teamName.get(team) ?? "", players: playedFor(d, team) });
  }
  for (const l of out.values()) l.podium.sort((a, b) => a.place - b.place || a.team.localeCompare(b.team));
  return [...out.values()];
}

// The saved leagues with the ones just worked out in their place. A league whose files are gone (a
// season that ended and was replaced by the next) keeps the trophies it had.
export function mergePodiums(saved, fresh) {
  const ids = new Set(fresh.map((l) => l.id));
  return [...fresh, ...saved.filter((l) => !ids.has(l.id))].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}

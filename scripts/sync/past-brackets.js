// The trees PlayOn drew S35 to S30's playoffs in, so the site can draw them match by match
// (lib/playoffs.js linkedBracket). PlayOn gives a bracket's matches consecutive ids in one fixed order; each
// tree says, by place in that order (from 1), where a match's winner and loser go: "winner/loser", 0 for out.
// Read off AD2L's own records of every one of those brackets. No network or files; tested in
// test/past-brackets.test.js.
const T = (s) => s.split(" ").map((x) => x.split("/").map(Number));
export const TREES = {
  // 8 teams, all in the upper bracket.
  8: T("5/7 5/7 6/8 6/8 9/11 9/10 10/0 11/0 14/13 12/0 12/0 13/0 14/0 0/0"),
  // The same with 7: the top seed's first match isn't there (S35 Warrior).
  7: T("4/6 5/7 5/7 8/10 8/9 9/0 10/0 13/12 11/0 11/0 12/0 13/0 0/0"),
  // 16 teams: 8 upper, 8 lower. S34 to S32, then S31 and S30, whose first upper losers drop the other way round.
  16: T("9/14 9/13 10/12 10/11 11/0 12/0 13/0 14/0 17/18 17/19 15/0 15/0 16/0 16/0 18/0 19/0 22/21 20/0 20/0 21/0 22/0 0/0"),
  "16b": T("9/11 9/12 10/13 10/14 11/0 12/0 13/0 14/0 17/18 17/19 15/0 15/0 16/0 16/0 18/0 19/0 22/21 20/0 20/0 21/0 22/0 0/0"),
  // 16 teams, all in the upper bracket (S30 Divine).
  "16u": T("9/13 9/13 10/14 10/14 11/15 11/15 12/16 12/16 17/22 17/21 18/20 18/19 19/0 20/0 21/0 22/0 23/27 23/26 24/0 24/0 25/0 25/0 30/29 26/0 27/0 28/0 28/0 29/0 30/0 0/0"),
};
// How many of a tree's first matches are its upper round 1.
const FIRST = { 8: 4, 7: 3 };

// S30's 16-team brackets were drawn again after round 1, and the new ones' round 1 filled in by hand (placeholder
// teams, 1–0s). The round 1 that was played is the first drawing's: 8 matches, whose ids start at the table's third number.
const ROUND1 = 8;

// Every match id of a bracket. bracket: the table's [tree, its first match's id, the played round 1's first id if it's another].
export const idsOf = ([tree, first, played]) => TREES[tree].map((_, i) => (played && i < ROUND1 ? played : first) + i);
// The filled-in matches a played round 1 stands in for.
export const replacedOf = ([, first, played]) => (played ? Array.from({ length: ROUND1 }, (_, i) => first + i) : []);

// In the 8-team trees PlayOn's round 1 wasn't played: dated the last group night and entered 1–0, it only sent
// seeds 5 to 8 to the lower bracket. Such a match is no series.
export const isSeeding = ([tree, first], s) => s.id - first < (FIRST[tree] ?? 0) && (s.home_score ?? 0) + (s.away_score ?? 0) === 1;

// Links for the matches kept: Map(id -> [id the winner goes to, id the loser goes to]), null for out. A match left out
// (a bye, a seeding match) passes its team on to the match its winner would have played. all: the bracket's series, for a
// played round 1, whose teams are looked up in round 2 (byes there included).
export function linksOf([tree, first, played], kept, all = []) {
  const t = TREES[tree], has = new Set(kept);
  const land = (p) => { while (p && !has.has(first + p - 1)) p = t[p - 1][0]; return p ? first + p - 1 : null; };
  const round2 = new Set(t.slice(0, ROUND1).flat().filter(Boolean));
  const next = (team) => { const x = all.find((s) => round2.has(s.id - first + 1) && (s.home === team || s.away === team)); return x ? land(x.id - first + 1) : null; };
  const out = [];
  if (played) for (const s of all) if (s.id >= played && s.id < played + ROUND1 && has.has(s.id)) out.push([s.id, (s.home_score > s.away_score ? [s.home, s.away] : [s.away, s.home]).map(next)]);
  for (const [i, [w, l]] of t.entries()) if (has.has(first + i) && !(played && i < ROUND1)) out.push([first + i, [land(w), land(l)]]);
  return new Map(out);
}

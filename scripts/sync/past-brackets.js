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

// Every match id of a bracket. bracket: the table's [tree, its first match's id].
export const idsOf = ([tree, first]) => TREES[tree].map((_, i) => first + i);

// In the 8-team trees PlayOn's round 1 wasn't played: dated the last group night and entered 1–0, it only sent
// seeds 5 to 8 to the lower bracket. Such a match is no series.
export const isSeeding = ([tree, first], s) => s.id - first < (FIRST[tree] ?? 0) && (s.home_score ?? 0) + (s.away_score ?? 0) === 1;

// Links for the matches kept: Map(id -> [id the winner goes to, id the loser goes to]), null for out. A match left out
// (a bye, a seeding match) passes its team on to the match its winner would have played.
export function linksOf([tree, first], kept) {
  const t = TREES[tree], has = new Set(kept);
  const land = (p) => { while (p && !has.has(first + p - 1)) p = t[p - 1][0]; return p ? first + p - 1 : null; };
  return new Map(t.flatMap(([w, l], i) => (has.has(first + i) ? [[first + i, [land(w), land(l)]]] : [])));
}

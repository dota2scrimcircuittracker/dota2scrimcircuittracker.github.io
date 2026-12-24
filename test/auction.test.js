import { test } from "node:test";
import assert from "node:assert/strict";
import { mainPositions, gameStats, teamRecords, fitLine, readDraft, market, bidWars, commonNames, placeLabels } from "../public/lib/auction.js";
import { withCommonNames } from "../public/lib/minis.js";

// Two captains (teams 1 and 2), four players: two each.
const auction = () => ({
  captains: [{ team: 1, name: "Cap A", account_id: 901, left: 10 }, { team: 2, name: "Cap B", account_id: 902, left: 0 }],
  lots: [
    { id: 11, name: "Star", account_id: 101, mmr: 7000, pos: [5, 3, 1, 1, 1], nominated_by: 2, nominated_at: 100, sold_to: 1, price: 200, sold_at: 160 },
    { id: 12, name: "Flex", account_id: 102, mmr: 5000, pos: [4, 4, 4, 2, 2], nominated_by: 1, nominated_at: 200, sold_to: 2, price: 100, sold_at: 230 },
    { id: 13, name: "Bargain", account_id: 103, mmr: 4000, pos: [1, 1, 1, 5, 5], nominated_by: 2, nominated_at: 300, sold_to: 2, price: 20, sold_at: 320 },
    { id: 14, name: "Free", account_id: 104, mmr: 3000, pos: [1, 1, 2, 3, 5], nominated_by: 1, nominated_at: 400, sold_to: 1, price: 0, sold_at: 410 },
  ],
  bids: [[11, 1, 50, 110, 0], [11, 2, 120, 120, 0], [11, 1, 200, 150, 1], [12, 2, 100, 210, 0], [13, 2, 20, 310, 0], [14, 1, 0, 405, 0]],
});
const player = (key, team, extra = {}) => ({ player_key: String(key), account_id: key, team, kills: 2, deaths: 1, assists: 3, ...extra });
// Team 1 (Star 101, Free 104, captain 901) beats team 2 twice, then loses once.
const data = () => ({
  teams: [{ id: 1, name: "Team Cap A" }, { id: 2, name: "Team Cap B" }],
  games: [
    { team_a_id: 1, team_b_id: 2, winner: "a", players: [player(101, "a"), player(104, "a"), player(102, "b"), player(103, "b")] },
    { team_a_id: 2, team_b_id: 1, winner: "b", players: [player(102, "a"), player(103, "a"), player(101, "b"), player(104, "b")] },
    { team_a_id: 1, team_b_id: 2, winner: "b", players: [player(101, "a"), player(104, "a"), player(102, "b"), player(103, "b", { standin: true })] },
  ],
});

test("mainPositions: the top-rated positions, ties included", () => {
  assert.deepEqual(mainPositions([5, 3, 1, 1, 1]), [1]);
  assert.deepEqual(mainPositions([1, 1, 1, 5, 5]), [4, 5]);
  assert.deepEqual(mainPositions([null, null, null, null, null]), []);
});

test("gameStats and teamRecords count games and wins from the games", () => {
  const s = gameStats(data());
  assert.deepEqual([s.get("101").games, s.get("101").wins], [3, 2]);
  assert.deepEqual([s.get("103").games, s.get("103").wins, s.get("103").standin_games], [3, 1, 1]);
  const r = teamRecords(data());
  assert.deepEqual(r.get(1), { games: 3, wins: 2 });
  assert.deepEqual(r.get(2), { games: 3, wins: 1 });
});

test("fitLine: exact on a line, null without spread", () => {
  const f = fitLine([{ x: 0, y: 10 }, { x: 10, y: 30 }, { x: 20, y: 50 }]);
  assert.ok(Math.abs(f.a - 10) < 1e-9 && Math.abs(f.b - 2) < 1e-9 && Math.abs(f.r2 - 1) < 1e-9);
  assert.equal(fitLine([{ x: 5, y: 1 }, { x: 5, y: 2 }, { x: 5, y: 3 }]), null);
  assert.equal(fitLine([{ x: 1, y: 1 }, { x: 2, y: 2 }]), null);
});

test("readDraft: each lot's auction story", () => {
  const r = readDraft(auction(), data());
  const star = r.lots.find((l) => l.name === "Star");
  assert.equal(star.pick, 1);
  assert.equal(star.buyer, "Cap A");
  assert.equal(star.nominator, "Cap B");
  assert.equal(star.self_nominated, false);
  assert.equal(star.bids, 3);
  assert.equal(star.bidders, 2);
  assert.equal(star.all_ins, 1);
  assert.equal(star.opening, 50);
  assert.equal(star.war_seconds, 40);
  // Team 1's budget: 200 + 0 spent + 10 left = 210.
  assert.ok(Math.abs(star.budget_share - 200 / 210) < 1e-9);
  assert.equal(star.per_win, 100); // $200 over 2 wins
  assert.deepEqual(star.main_pos, [1]);
  assert.equal(r.lots.find((l) => l.name === "Flex").flex, 3);
  assert.equal(r.lots.find((l) => l.name === "Bargain").self_nominated, true);
});

test("readDraft: teams, finish, spend and $ per win", () => {
  const r = readDraft(auction(), data());
  const [a, b] = r.teams;
  assert.deepEqual([a.budget, a.spent, a.left, a.wins, a.losses, a.finish], [210, 200, 10, 2, 1, 1]);
  assert.deepEqual([b.budget, b.spent, b.left, b.wins, b.finish], [120, 120, 0, 1, 2]);
  assert.equal(a.per_win, 100);
  assert.equal(b.per_win, 120);
  assert.deepEqual(a.buys.map((l) => l.name), ["Star", "Free"]); // dearest first
  assert.equal(r.headline.total, 320);
  assert.equal(r.headline.free, 1);
  assert.equal(r.headline.priciest.name, "Star");
  assert.equal(r.headline.champion.captain, "Cap A");
  assert.ok(Math.abs(r.headline.per_win - 320 / 3) < 1e-9);
});

test("readDraft: value is rating above the price line; unrated players aren't judged", () => {
  const rated = new Map([["101", { rating: 50 }], ["102", { rating: 40 }], ["103", { rating: 80 }], ["104", { rating: 30 }]]);
  const r = readDraft(auction(), data(), rated);
  assert.ok(r.fit);
  const byName = Object.fromEntries(r.lots.map((l) => [l.name, l]));
  assert.equal(r.headline.steal.name, "Bargain");
  for (const l of r.lots) assert.ok(Math.abs(l.value - (l.rating - (r.fit.a + r.fit.b * l.price))) < 1e-9);
  // With minGames above anyone's games, nobody is rated or judged.
  const none = readDraft(auction(), data(), rated, { minGames: 10 });
  assert.ok(none.lots.every((l) => l.rating == null && l.value == null));
  assert.equal(none.headline.steal, null);
  assert.ok(byName.Star.value != null);
});

test("market and bidWars", () => {
  const r = readDraft(auction(), data());
  const m = market(r.lots, { window: 3 });
  assert.deepEqual(m.rolling.map((x) => x.price), [200, 100, 20, 0]);
  assert.equal(m.rolling[1].avg, (200 + 100 + 20) / 3);
  assert.deepEqual(m.quarters, [200, 100, 20, 0]);
  assert.equal(m.byPos.find((p) => p.pos === 1).players, 2); // Star and Flex rate pos 1 top
  assert.equal(m.byPos.find((p) => p.pos === 5).median, 10); // Bargain $20, Free $0
  assert.ok(m.mmr.b > 0);
  assert.deepEqual(bidWars(r.lots, 2).map((l) => l.name), ["Star"]); // only lots with 2+ bids
});

test("akaNames: other names by account, most seen first, near-duplicates dropped", async () => {
  const { akaNames } = await import("../public/lib/auction.js");
  const lots = [{ name: "Merktality", account_id: 7 }, { name: "Daddy Odin", account_id: 8 }, { name: "Solo", account_id: 9 }];
  const leagues = [
    { teams: [{ players: [{ account_id: 7, name: "Merk 13", inGameName: "Merk 13" }, { account_id: 8, name: "daddyodin" }] }],
      games: [{ players: [{ account_id: 7, name: "merk" }, { account_id: 7, name: "Merk 13" }, { account_id: 99, name: "Stranger" }] }] },
    null,
  ];
  const aka = akaNames(lots, leagues);
  assert.deepEqual(aka.get("7"), ["Merk 13", "merk"]);
  assert.equal(aka.has("8"), false); // only a case/space change
  assert.equal(aka.has("9"), false);
  assert.equal(aka.has("99"), false);
});

test("commonNames: newest rostered season first, stand-in names only as a fallback", () => {
  const p = (account_id, name) => ({ account_id, name });
  const now = [{ teams: [{ players: [p(1, "New")] }], games: [{ players: [p(1, "New"), p(2, "Stand-in"), p(3, "Sub")] }] }, null];
  const before = [{ teams: [{ players: [p(1, "Old"), p(2, "Regular")] }], games: [] }];
  assert.deepEqual([...commonNames([now, before])].sort(), [["1", "New"], ["2", "Regular"], ["3", "Sub"]]);
  // A name of only a private-use or zero-width character shows as nothing: skipped for an older one.
  assert.deepEqual([...commonNames([[{ teams: [{ players: [p(1, "\ue06b"), p(2, "\u200b"), p(3, "ツ")] }], games: [] }], before])], [["3", "ツ"], ["1", "Old"], ["2", "Regular"]]);
});

test("placeLabels: side-by-side names don't overlap, and one with no room is left out", () => {
  const box = { x0: 0, x1: 400, y0: 0, y1: 100 };
  const labels = [{ x: 100, y: 50, text: "fatalty_1" }, { x: 150, y: 50, text: "mrchilidog." }];
  const out = placeLabels(labels, labels, box);
  assert.equal(out.length, 2);
  const [a, b] = out.map((l) => ({ x0: l.lx, x1: l.lx + l.text.length * 7.8, y0: l.ly - 11, y1: l.ly }));
  assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0);
  assert.deepEqual(placeLabels([{ x: 10, y: 10, text: "far too long for this" }], [], { x0: 0, x1: 40, y0: 0, y1: 40 }), []);
});

test("withCommonNames: players, their captain's team and the games all follow; unknown players keep theirs", () => {
  const d = withCommonNames({
    teams: [{ id: 1, name: "Team cap_1", players: [{ name: "cap_1", captain: true, account_id: 5 }, { name: "x", account_id: 0 }] }, { id: 2, name: "Own Name", players: [{ name: "c2", captain: true, account_id: 6 }] }],
    games: [{ team_a_id: 2, team_b_id: 1, team_a: "Own Name", team_b: "Team cap_1", players: [{ team: "b", name: "cap_1", account_id: 5, player_key: "5", team_name: "Team cap_1" }] }],
  }, (id) => ({ 5: "Cap", 6: "Second" })[id] ?? null);
  assert.deepEqual(d.teams.map((x) => x.name), ["Team Cap", "Own Name"]);
  assert.deepEqual(d.teams[0].players.map((p) => p.name), ["Cap", "x"]);
  assert.equal(d.games[0].team_b, "Team Cap");
  assert.deepEqual([d.games[0].players[0].name, d.games[0].players[0].team_name], ["Cap", "Team Cap"]);
});

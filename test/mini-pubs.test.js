import test from "node:test";
import assert from "node:assert/strict";
import { pubSummary, pubRoles } from "../public/lib/mini-pubs.js";
import { seat, readRoom, manualRoom, manualStep, scout } from "../public/lib/mini-draft.js";

const row = (o) => ({ hero_id: 1, start_time: 1000, duration: 2400, lobby_type: 7, player_slot: 0, radiant_win: true, kills: 5, deaths: 2, assists: 7, last_hits: 300, gold_per_min: 600, hero_healing: 0, lane_role: 1, ...o });
const names = (id) => ({ 1: "Anti-Mage", 2: "Crystal Maiden" })[id];

test("pubSummary: wins, heroes, main position, newest first, skips non-pubs and short games", () => {
  const rows = [
    row({ start_time: 3000 }),
    row({ start_time: 2000, radiant_win: false }),
    row({ start_time: 4000, hero_id: 2, last_hits: 20, gold_per_min: 250, lane_role: 1, lobby_type: 0 }),
    row({ start_time: 5000, lobby_type: 1 }), // a practice lobby: not a pub
    row({ start_time: 6000, duration: 300 }), // under 10 minutes
  ];
  const s = pubSummary(rows, names);
  assert.equal(s.n, 3);
  assert.equal(s.w, 2);
  assert.equal(s.ranked, 2);
  assert.equal(s.last, 4000);
  assert.equal(s.main, 1);
  assert.deepEqual(s.heroes[0], ["Anti-Mage", 2, 1]);
  assert.deepEqual(s.recent.map((r) => r[0]), [4000, 3000, 2000]);
  assert.equal(s.recent[0][6], 5, "a safelane game with no farm reads as Pos 5");
  assert.equal(s.recent[1][6], 1);
  assert.ok(Math.abs(s.pos.reduce((a, b) => a + b, 0) - 100) <= 2);
  assert.deepEqual(pubRoles(s).map(([q]) => q), [1, 5]);
});

test("pubSummary: no games reads as empty", () => {
  const s = pubSummary([], names);
  assert.equal(s.n, 0);
  assert.equal(s.main, null);
  assert.deepEqual(s.recent, []);
});

test("seat: a set position is kept; two set to one position fall back to auto", () => {
  const a = { pos: [5, 1, 1, 1, 1] }, b = { pos: [4, 1, 5, 1, 1] };
  assert.equal(seat([a, b]).get(1), 0);
  const fixed = seat([{ ...a, seatAs: 4 }, b]);
  assert.equal(fixed.get(4), 0);
  assert.equal(fixed.get(3), 1);
  const clash = seat([{ ...a, seatAs: 2 }, { ...b, seatAs: 2 }]);
  assert.equal(clash.get(1), 0, "clash: the set ones are ignored");
});

test("readRoom: room.seats changes a team's open roles and seatOf", () => {
  const players = new Map([
    ["10", scout({ account_id: "10", name: "Cap", mmr: 5000, pos: [1, 1, 1, 4, 5] })],
    ["20", scout({ account_id: "20", name: "Buy", mmr: 5000, pos: [5, 1, 4, 1, 1] })],
    ["30", scout({ account_id: "30", name: "Other", mmr: 4000, pos: [3, 3, 3, 3, 3] })],
  ]);
  let room = manualRoom([{ id: 1, name: "Cap", purse: 500, account_id: "10" }]);
  room = manualStep(room, { type: "sale", account_id: "20", captain: 1, price: 100 });
  const auto = readRoom(room, players).teams[0];
  assert.deepEqual(auto.open, [2, 3, 4]);
  assert.equal(auto.seatOf.get("10"), 5);
  const set = readRoom({ ...room, seats: { 10: 4, 20: 3 } }, players).teams[0];
  assert.deepEqual(set.open, [1, 2, 5]);
  assert.equal(set.seatOf.get("20"), 3);
  assert.equal(manualStep({ ...room, seats: { 10: 4 } }, { type: "undo" }).seats[10], 4, "seats survive a step");
});

test("positionPool: counts by position and MMR band, teams that need it, and the filter", async () => {
  const { positionPool, inPositionPool, bandOf } = await import("../public/lib/mini-draft.js");
  const pool = [
    scout({ account_id: "1", mmr: 6200, pos: [5, 1, 1, 1, 1] }),
    scout({ account_id: "2", mmr: 5400, pos: [5, 1, 1, 4, 1] }),
    scout({ account_id: "3", mmr: 3500, pos: [1, 1, 1, 5, 5] }), // ties: main at 4 and 5
  ];
  const teams = [{ left: 2, open: [1, 4] }, { left: 0, open: [1] }, { left: 1, open: [4] }];
  const rows = positionPool(pool, teams, { mmr: "mmr" });
  assert.deepEqual(rows[0].bands, [1, 1, 0, 0]);
  assert.equal(rows[0].n, 2);
  assert.equal(rows[0].need, 1, "a full team doesn't need anyone");
  assert.equal(rows[0].top.account_id, "1");
  assert.deepEqual(rows[3].bands, [0, 0, 0, 1]);
  assert.equal(rows[3].perTeam, 0.5);
  assert.equal(rows[2].n, 0);
  assert.equal(positionPool(pool, teams, { by: "plays", mmr: "mmr" })[3].n, 2, "plays counts player 2 at Pos 4 too");
  assert.equal(bandOf(5000), 1);
  assert.deepEqual(pool.filter((p) => inPositionPool(p, { pos: 1, band: 1 }, { mmr: "mmr" })).map((p) => p.account_id), ["2"]);
  assert.deepEqual(pool.filter((p) => inPositionPool(p, { band: 3 }, { mmr: "mmr" })).map((p) => p.account_id), ["3"]);
});

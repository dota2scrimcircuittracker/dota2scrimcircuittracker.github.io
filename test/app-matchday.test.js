import { test } from "node:test";
import assert from "node:assert/strict";
import { matchDay, whenLabel } from "../public/lib/app-matchday.js";

const H = 3600, D = 86400, now = 1_800_000_000;
const teams = [{ id: 1, name: "Us" }, { id: 2, name: "Them" }, { id: 3, name: "Others" }, { id: 9, name: "Bye Week" }];
const s = (id, time, home, away, hs = null, as = null) => ({ id, time, home, away, home_score: hs, away_score: as });

test("no team or no series: nothing", () => {
  assert.equal(matchDay(null, { teams, series: [s(1, now + H, 1, 2)] }, now), null);
  assert.equal(matchDay(1, { teams, series: [] }, now), null);
});

test("the next series in the coming week, the opponent named", () => {
  const m = matchDay(1, { teams, series: [s(1, now + 3 * D, 2, 1), s(2, now + 2 * D, 1, 3), s(3, now + H, 2, 3)] }, now);
  assert.equal(m.kind, "next");
  assert.equal(m.series.id, 2);
  assert.equal(m.them.name, "Others");
  assert.equal(m.live, false);
});

test("a series more than a week out does not show", () => {
  assert.equal(matchDay(1, { teams, series: [s(1, now + 8 * D, 1, 2)] }, now), null);
});

test("a started series without a score is on for six hours", () => {
  assert.equal(matchDay(1, { teams, series: [s(1, now - 2 * H, 1, 2)] }, now).live, true);
  assert.equal(matchDay(1, { teams, series: [s(1, now - 7 * H, 1, 2)] }, now), null);
});

test("a result shows for 30 hours, from our side", () => {
  const m = matchDay(1, { teams, series: [s(1, now - 3 * H, 2, 1, 0, 2)] }, now);
  assert.equal(m.kind, "result");
  assert.deepEqual(m.score, [2, 0]);
  assert.equal(m.result, "w");
  assert.equal(matchDay(1, { teams, series: [s(1, now - 31 * H, 2, 1, 0, 2)] }, now), null);
  assert.equal(matchDay(1, { teams, series: [s(1, now - H, 1, 2, 1, 1)] }, now).result, "t");
});

test("a result beats a series days away, but not one within 18 hours", () => {
  const played = s(1, now - 3 * H, 1, 2, 0, 2);
  assert.equal(matchDay(1, { teams, series: [played, s(2, now + 5 * D, 1, 3)] }, now).kind, "result");
  assert.equal(matchDay(1, { teams, series: [played, s(2, now + 10 * H, 1, 3)] }, now).kind, "next");
});

test("bye-week forfeits are not matches", () => {
  assert.equal(matchDay(1, { teams, series: [s(1, now + H, 1, 9)] }, now), null);
});

test("whenLabel: on now, today, tomorrow, weekday", () => {
  assert.equal(whenLabel(now - 1, now), "On now");
  const base = new Date(2026, 11, 19, 10, 0).getTime() / 1000;
  assert.match(whenLabel(base + 2 * H, base, "en-US"), /^Today 12:00/);
  assert.match(whenLabel(base + 10 * H, base, "en-US"), /^Tonight 8:00/);
  assert.match(whenLabel(base + D, base, "en-US"), /^Tomorrow /);
  assert.match(whenLabel(base + 3 * D, base, "en-US"), /^Tuesday /);
});

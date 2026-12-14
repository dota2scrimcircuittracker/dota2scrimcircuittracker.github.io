import { test } from "node:test";
import assert from "node:assert/strict";
import { MINIS, NEXT_MINI, miniStatus, currentLeague, nextNight, miniShape, percentile, historyValue } from "../public/lib/minis.js";
import { DIVISIONS } from "../public/lib/divisions.js";
import { parseCsv, readSignups, mergeSignups } from "../scripts/sync/mini-signups.js";

test("the current mini is not a division, its key is a plain league key, and once drafted it's in MINIS", () => {
  assert.match(NEXT_MINI.key, /^[a-z0-9]+$/);
  assert.ok(!DIVISIONS.some((d) => d.key === NEXT_MINI.key || (d.slug ?? d.key) === NEXT_MINI.key));
  const m = MINIS.find((x) => x.key === NEXT_MINI.key);
  assert.ok(m, "Winter Mini 2026 was drafted Dec 8 (auction 71)");
  assert.equal(m.auction, NEXT_MINI.auction);
  assert.equal(new Set(MINIS.map((x) => x.hero)).size, MINIS.length, "no two minis share a hero");
});

test("miniStatus: planning with no nights, then upcoming, live, done (nights at 9 PM Eastern)", () => {
  const mini = { nights: ["2026-12-10", "2026-12-17", "2027-01-07"] };
  assert.equal(miniStatus({ nights: [] }), "planning");
  assert.equal(miniStatus(mini, Date.UTC(2026, 11, 11, 1)), "upcoming"); // 8pm ET on the first night
  assert.equal(miniStatus(mini, Date.UTC(2026, 11, 11, 3)), "live"); // 10pm ET
  assert.equal(miniStatus(mini, Date.UTC(2027, 0, 8, 13)), "live"); // early morning after the last night
  assert.equal(miniStatus(mini, Date.UTC(2027, 0, 8, 15)), "done");
  assert.equal(miniStatus(NEXT_MINI, Date.UTC(2026, 11, 1)), "upcoming");
});

test("currentLeague: the season until it's finished, then the mini, then the next season", () => {
  const mini = { nights: ["2026-12-10", "2026-12-17", "2027-01-07"] };
  const mid = Date.UTC(2026, 11, 14), after = Date.UTC(2027, 0, 8, 15);
  assert.equal(currentLeague({ finished: false }, mini, mid), "season");
  assert.equal(currentLeague({ finished: true }, mini, mid), "mini");
  assert.equal(currentLeague({ finished: true }, mini, after), "next");
  assert.equal(currentLeague({ finished: true }, null, mid), "next");
  assert.equal(nextNight(mini, mid), "2026-12-17");
  assert.equal(nextNight(mini, Date.UTC(2026, 11, 18, 5)), "2026-12-17"); // still being played
  assert.equal(nextNight(mini, after), null);
});

test("miniShape: whole batches of 20 make groups of 4 teams, 2 through from each", () => {
  assert.deepEqual(miniShape(60), { accepted: 60, waiting: 0, teams: 12, groups: 3, playoffTeams: 6 });
  assert.deepEqual(miniShape(47), { accepted: 40, waiting: 7, teams: 8, groups: 2, playoffTeams: 4 });
  assert.equal(miniShape(19).groups, 0);
});

test("percentile: share of the others below, ties half", () => {
  assert.equal(percentile(10, [10, 20, 30]), 0);
  assert.equal(percentile(30, [10, 20, 30]), 100);
  assert.equal(percentile(20, [10, 20, 30]), 50);
  assert.equal(percentile(5, [5, 5, 5]), 50);
  assert.equal(percentile(null, [1, 2]), null);
  assert.equal(percentile(1, [1, null]), null);
});

test("historyValue: each mini averages price and play, then minis average", () => {
  assert.deepEqual(historyValue([]), { minis: 0, value: null, price: null, play: null });
  // Bought at the 80th percentile, played at the 40th: 60. As a captain (no price), played 90: 90.
  assert.deepEqual(historyValue([{ price_pct: 80, rating_pct: 40 }, { price_pct: null, rating_pct: 90 }]), { minis: 2, value: 75, price: 80, play: 65 });
  // Too few games to be rated: price only.
  assert.equal(historyValue([{ price_pct: 30, rating_pct: null }]).value, 30);
});

test("minis: a Dota league id each (the current one may wait for its), oldest first, keys unique", () => {
  assert.ok(MINIS.every((m) => Number.isInteger(m.league) || (m.key === NEXT_MINI.key && m.league === null)));
  assert.ok(MINIS.every((m, i) => i === 0 || m.drafted > MINIS[i - 1].drafted));
  assert.equal(new Set(MINIS.map((m) => m.key)).size, MINIS.length);
});

test("readSignups: by header, quoted commas and line breaks, latest row per player, private columns dropped", () => {
  const csv = `"Timestamp","Steam Link","Dotabuff Link","Discord ID","Your MMR","Upload an MMR screenshot","Are you willing to be a team captain?","Are you willing to be a team drafter?","Pos 1 ","Pos 2","Pos 3","Pos 4","Pos 5","Tell us about yourself? Why should a captain pick you? What do you bring to the table?"
"11/28/2026 22:23:44","https://steamcommunity.com/id/a/","https://www.dotabuff.com/players/111","disc_a","5807","https://drive.google.com/x","No","No","1","1","1","3","5","support, ""only"" support
second line"
"11/28/2026 22:24:00","","not a link","disc_b","4000","","Yes","No","5","1","1","1","1","no id"
"11/29/2026 10:00:00","","https://www.dotabuff.com/players/111","disc_a","5900","","Maybe","No","1","1","1","5","5","changed my mind, pos 4"`;
  const s = readSignups(parseCsv(csv));
  assert.equal(s.length, 1);
  assert.deepEqual(s[0], { account_id: 111, signed: "11/29/2026 10:00:00", mmr: 5900, pos: [1, 1, 1, 5, 5], captain: "Maybe", blurb: "changed my mind, pos 4" });
  assert.equal(parseCsv(csv)[1][13], 'support, "only" support\nsecond line');
});

test("mergeSignups: Captains, then Players, then Responses; each player once, the first tab wins", () => {
  const cap = { account_id: 1, named: true }, dup = { account_id: 1, named: false }, p2 = { account_id: 2 }, r3 = { account_id: 3 }, r2 = { account_id: 2, mmr: 9 };
  assert.deepEqual(mergeSignups([cap], [dup, p2], [r2, r3]), [cap, p2, r3]);
});

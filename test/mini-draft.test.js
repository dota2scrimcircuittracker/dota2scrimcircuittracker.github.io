import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { MINIS, NEXT_MINI } from "../public/lib/minis.js";
import { fitLine } from "../public/lib/auction.js";
import {
  mainRoles, playsRoles, refusesRoles, formBonus, scout, market, budgetCurve, estimateBudgets, seat, openRoles,
  fromFeed, accountOf, manualRoom, manualStep, readRoom, rivals, bidRange, recommend, splitBudget, FORM, budgetScale, advise, pickAuction,
} from "../public/lib/mini-draft.js";

const json = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), "utf8"));
const feed = json("./fixtures/auction-63.json");
const sum = (xs) => xs.reduce((t, x) => t + x, 0);

test("roles: top-rated, playable (4+), refused (1)", () => {
  assert.deepEqual(mainRoles([5, 5, 3, 1, 1]), [1, 2]);
  assert.deepEqual(playsRoles([5, 4, 3, 1, 1]), [1, 2]);
  assert.deepEqual(playsRoles([3, 2, 3, 1, 1]), [1, 3]); // nothing 4+: their top ones
  assert.deepEqual(refusesRoles([5, 4, 3, 1, 1]), [4, 5]);
  assert.deepEqual(mainRoles([null, null]), []);
});

test("formBonus: league form moves MMR, thin samples pull toward 0, capped", () => {
  assert.deepEqual(formBonus(), { bonus: 0, form: null, weight: 0 });
  const strong = formBonus([{ rating: 80, games: 30, age: 0 }]);
  assert.ok(strong.bonus > 300 && strong.bonus <= FORM.cap);
  const thin = formBonus([{ rating: 80, games: 2, age: 0 }]);
  assert.ok(thin.bonus > 0 && thin.bonus < strong.bonus / 2);
  assert.equal(formBonus([{ rating: 100, games: 1000, age: 0 }]).bonus, FORM.cap);
  assert.ok(formBonus([{ rating: 20, games: 30, age: 0 }]).bonus < 0);
  // A past mini counts far less than a season.
  assert.ok(formBonus([], [{ rating_pct: 90, games: 30 }]).bonus < strong.bonus / 2);
});

test("market: the bought players split the money by strength, the rest go for $0", () => {
  const pool = [6000, 5000, 4000, 2500].map((mmr, i) => scout({ account_id: i, mmr, pos: [5, 1, 1, 1, 1] }));
  const m = market(pool, 1000, 3);
  const prices = [0, 1, 2, 3].map((i) => m.get(String(i)).price);
  assert.ok(prices[0] > prices[1] && prices[1] > prices[2]);
  assert.equal(prices[3], 0);
  assert.ok(Math.abs(sum(prices) - 975) <= 3); // 97.5% of the money, rounding aside
  // Form over MMR: worth more than the price.
  const hot = scout({ account_id: 9, mmr: 4000, pos: [5, 1, 1, 1, 1] }, [{ rating: 85, games: 30, age: 0 }]);
  const v = market([hot, ...pool.slice(0, 2)], 1000, 3).get("9");
  assert.ok(v.worth > v.price);
  // Early in the auction prices run high and late they run low; worth stays put.
  const early = market(pool, 1000, 3, 0).get("0"), late = market(pool, 1000, 3, 1).get("0"), none = m.get("0");
  assert.ok(early.price > none.price && none.price > late.price);
  assert.equal(early.worth, late.worth);
});

test("backtest: the MMR share model prices the four past auctions better than a line fitted to each", () => {
  let err = 0, lin = 0, n = 0;
  for (const mi of MINIS) {
    const a = json(`../public/data/${mi.key}-auction.json`);
    const spent = new Map();
    for (const l of a.lots) if (l.sold_to != null) spent.set(l.sold_to, (spent.get(l.sold_to) ?? 0) + l.price);
    const money = sum(a.captains.map((c) => c.left + (spent.get(c.team) ?? 0)));
    const sold = a.lots.filter((l) => l.price != null);
    const m = market(sold.map((l) => scout(l)), money, sold.length);
    const f = fitLine(sold.map((l) => ({ x: l.mmr, y: l.price })));
    for (const l of sold) {
      err += Math.abs(m.get(String(l.account_id)).price - l.price);
      lin += Math.abs(Math.max(0, f.a + f.b * l.mmr) - l.price);
      n++;
    }
  }
  console.log(`  share model: $${(err / n).toFixed(1)} off a player, per-auction line: $${(lin / n).toFixed(1)} (${n} sales)`);
  assert.ok(err / n < lin / n);
});

test("budgets: lower-MMR captains get more; estimates keep the room's average", () => {
  const curve = budgetCurve(json("../public/data/mini-captains.json").captains);
  assert.ok(curve.b < 0);
  const est = estimateBudgets([{ mmr: 2500 }, { mmr: 4500 }, { mmr: 6500 }], curve, 500);
  assert.ok(est[0] > est[1] && est[1] > est[2]);
  assert.ok(Math.abs(sum(est) / 3 - 500) <= 1);
});

test("seat: the best seating; openRoles: what's left", () => {
  const carry = { pos: [5, 3, 2, 1, 1] }, mid = { pos: [4, 5, 2, 1, 1] }, sup = { pos: [1, 1, 2, 5, 5] };
  const s = seat([carry, mid, sup]);
  assert.equal(s.get(1), 0);
  assert.equal(s.get(2), 1);
  assert.deepEqual(openRoles([carry, mid, sup]).length, 2);
  assert.ok(!openRoles([carry, mid, sup]).includes(1));
});

test("fromFeed: Spring 2026's closed auction rebuilds every captain's purse and roster", () => {
  const room = fromFeed(feed);
  assert.equal(room.captains.length, 20);
  assert.equal(room.sales.length, 80);
  assert.equal(room.open, null);
  assert.equal(room.slots, 4);
  const saved = json("../public/data/spring26-auction.json");
  for (const c of saved.captains) assert.equal(room.captains.find((x) => x.id === c.team).purse, c.left);
  const players = new Map(room.lots.map((l) => [l.account_id, scout(l)]));
  const r = readRoom(room, players);
  assert.equal(r.pool.length, 0);
  assert.ok(r.teams.every((t) => t.buys.length === 4 && t.left === 0));
});

test("fromFeed: the open lot, its top bid and leader", () => {
  const lot = feed.lots.find((l) => l.id === 8476);
  const live = { ...feed, auction: { ...feed.auction, auction_state: "OPEN" }, lots: feed.lots.map((l) => (l.id === 8476 ? { ...l, is_open: true, is_sold: false } : l)), sales: feed.sales.filter((s) => s.lot !== 8476) };
  const room = fromFeed(live);
  assert.equal(room.open.account_id, String(lot.custom_lot_attributes.steam_id));
  assert.equal(room.open.bid, Math.max(...feed.bids.map((b) => b.amount)));
});

test("accountOf: plain ids, numbers, 64-bit SteamIDs, [U:1:x] and profile links", () => {
  for (const v of ["133622220", 133622220, "76561198093887948", "[U:1:133622220]", "https://www.dotabuff.com/players/133622220", "https://stratz.com/players/133622220",
    "https://www.opendota.com/players/133622220", "https://steamcommunity.com/profiles/76561198093887948/"]) assert.equal(accountOf(v), "133622220", String(v));
  for (const v of [null, "", "abc", "https://steamcommunity.com/id/someone"]) assert.equal(accountOf(v), "");
});

test("fromFeed copes with an auction laid out differently", () => {
  const signups = [{ account_id: "11", name: "Cap One", mmr: 5000 }, { account_id: "22", name: "Ana", mmr: 6000 }, { account_id: "33", name: "Bo", mmr: 4000 },
    { account_id: "44", name: "Cy", mmr: 3000 }, { account_id: "55", name: "Di", mmr: 3500 }];
  const api = {
    auction: { name: "Winter", auction_state: "OPEN", max_sales_per_bidder: "4" },
    bidders: [{ id: 1, name: "capone_99", purse: "450", rating: 5000 }], // no is_captain, purse as text, a handle: matched by rating
    lots: [
      { id: 1, name: "Ana", custom_lot_attributes: { steam_id: "76561197960265750" } }, // 64-bit
      { id: 2, name: "Bo", custom_lot_attributes: { dotabuff: "https://www.dotabuff.com/players/33" } }, // other key
      { id: 3, name: "Cy", description: "https://stratz.com/players/44", custom_lot_attributes: {} }, // link in the blurb
      { id: 4, name: "Di", is_open: true, is_sold: false }, // nothing: matched by name
    ],
    sales: [{ lot: 1, bidder: 1, amount: "120", created: "2026-12-09T02:00:00Z" }],
    bids: [{ lot: 4, bidder: 1, amount: "30", created: "2026-12-09T02:01:00Z" }],
  };
  const room = fromFeed(api, signups);
  assert.deepEqual(room.captains.map((c) => [c.id, c.account_id, c.purse, c.mmr]), [[1, "11", 450, 5000]]);
  assert.deepEqual(room.lots.map((l) => l.account_id), ["22", "33", "44", "55"]);
  assert.deepEqual(room.sales.map((s) => [s.account_id, s.price]), [["22", 120]]);
  assert.equal(room.slots, 4);
  assert.deepEqual([room.open.account_id, room.open.bid, room.open.leader], ["55", 30, 1]);
  // A lot marked open after it sold is not on the block.
  const stale = fromFeed({ ...api, bids: [], lots: api.lots.map((l) => (l.id === 1 ? { ...l, is_open: true } : { ...l, is_open: false })) }, signups);
  assert.equal(stale.open, null);
});

test("fromFeed: on the block is the newest nominated unsold lot, not every is_open one", () => {
  const lot = (id, extra) => ({ id, name: `P${id}`, is_open: true, is_sold: false, custom_lot_attributes: { mmr: 3000 + id }, ...extra });
  const api = (state, lots, sales = []) => ({ auction: { auction_state: state }, bidders: [], lots, sales, bids: [] });
  const lots = [lot(1), lot(2, { time_nominated: "2026-12-09T01:40:00Z" }), lot(3, { time_nominated: "2026-12-09T01:41:00Z" }), lot(4, { time_nominated: null })];
  assert.equal(fromFeed(api("BID", lots)).open.name, "P3");
  assert.equal(fromFeed(api("BID", lots, [{ lot: 3, bidder: 1, amount: 0, created: "2026-12-09T01:42:00Z" }])).open.name, "P2");
  assert.equal(fromFeed(api("NOMINATE", lots)).open, null);
  assert.equal(fromFeed(api("BID", lots.map((l) => ({ ...l, time_nominated: null })))).open, null);
});

// A small hand-run room: 3 captains, 2 buys each, 8 players.
const P = [
  ["c1", 3000, [5, 2, 1, 1, 1]], ["c2", 5000, [1, 5, 1, 1, 1]], ["c3", 6000, [1, 1, 1, 5, 5]],
  ["a", 6500, [5, 4, 1, 1, 1]], ["b", 6000, [1, 5, 4, 1, 1]], ["c", 4500, [1, 1, 5, 2, 1]],
  ["d", 4000, [1, 1, 1, 5, 4]], ["e", 3500, [1, 1, 1, 4, 5]], ["f", 3000, [3, 3, 3, 3, 3]],
].map(([id, mmr, pos]) => scout({ account_id: id, name: id, mmr, pos }));
const players = new Map(P.map((p) => [p.account_id, p]));
const caps = [{ id: 1, name: "c1", mmr: 3000, purse: 600, account_id: "c1" }, { id: 2, name: "c2", mmr: 5000, purse: 450, account_id: "c2" }, { id: 3, name: "c3", mmr: 6000, purse: 350, account_id: "c3" }];

test("manualStep: sales come off the purse, a player sells once, undo puts it back", () => {
  let r = manualRoom(caps, 2);
  r = manualStep(r, { type: "open", account_id: "a" });
  assert.equal(r.open.account_id, "a");
  r = manualStep(r, { type: "sale", account_id: "a", captain: 1, price: 300 });
  assert.equal(r.captains[0].purse, 300);
  assert.equal(r.open, null);
  assert.equal(manualStep(r, { type: "sale", account_id: "a", captain: 2, price: 10 }), r);
  r = manualStep(r, { type: "undo" });
  assert.equal(r.captains[0].purse, 600);
  assert.equal(r.sales.length, 0);
});

test("worth to you follows your money per slot, but form still counts", () => {
  const r = readRoom(manualRoom(caps, 2), players);
  const p = players.get("b");
  const avg = r.money / r.slots;
  const team = (perSlot) => ({ ...r.teams[0], purse: perSlot * 2, left: 2 });
  assert.equal(budgetScale(r, null), 1);
  assert.equal(budgetScale(r, team(avg * 2)), 1.5);
  assert.equal(budgetScale(r, team(avg / 2)), 0.75);
  assert.equal(budgetScale(r, team(avg * 10)), 1.5); // capped
  const rich = advise(r, p, team(avg * 2)), poor = advise(r, p, team(avg / 2)), even = advise(r, p, team(avg));
  assert.ok(rich.worth > even.worth && even.worth > poor.worth);
  assert.ok(poor.worth >= even.worth * 0.74); // half the worth stays put
  assert.match(rich.reasons[0], /up 50% for your/);
  assert.doesNotMatch(even.reasons[0], /for your/);
});

test("readRoom, bidRange, rivals, recommend: a captain's view mid-draft", () => {
  let room = manualRoom(caps, 2);
  room = manualStep(room, { type: "sale", account_id: "a", captain: 2, price: 250 }); // c2 (mid) buys a carry
  const r = readRoom(room, players);
  assert.equal(r.pool.length, 5); // 9 sign-ups − 3 captains − 1 sold
  const me = r.teams.find((t) => t.id === 1);
  assert.ok(!me.open.includes(1)); // captain c1 is a carry
  assert.ok(me.safeMax <= me.purse);
  const b = bidRange(r, players.get("b"), me);
  assert.ok(b.steal <= b.fair && b.walkAway <= me.safeMax);
  assert.equal(bidRange(r, players.get("b"), me, { avoid: ["b"] }).verdict, "pass");
  assert.equal(bidRange(r, players.get("b"), me, { maxBid: { b: 40 } }).walkAway, 40);
  // A player for a role you've filled: pass.
  assert.equal(bidRange(r, players.get("b"), { ...me, open: [5] }).verdict, "pass");
  // c2 has one slot and needs no mid (they are one), so b (a mid/off) still interests c3 and c2 only for pos 3.
  for (const t of rivals(r, players.get("b"), 1)) assert.ok(t.id !== 1 && t.left > 0);
  const recs = recommend(r, me, {}, { hide: [2] });
  assert.ok(recs.every((x) => x.role !== 2 && me.open.includes(x.role)));
  assert.ok(recs.flatMap((x) => x.players).every((x) => x.price <= me.safeMax));
});

test("splitBudget: high-priority roles get more, the split adds up", () => {
  const s = splitBudget(500, [2, 4, 5], { 2: "high", 5: "low" });
  assert.equal(sum(Object.values(s)), 500);
  assert.ok(s[2] > s[4] && s[4] > s[5]);
  assert.deepEqual(splitBudget(500, []), {});
});

test("Worker /auction/<id>: our pages only, numeric ids only, passes the auction's state through, trimmed", async () => {
  const { auctionRequest } = await import("../workers/steam-auth/src/auction.js");
  const ok = ["https://dota2scrimcircuittracker.github.io"];
  const calls = [];
  const fake = async (u) => { calls.push(u); return new Response(JSON.stringify({ auction: { id: 63 } }), { status: 200 }); };
  const get = (path, origin = ok[0], method = "GET") => auctionRequest(new Request(`https://w.dev${path}`, { method, headers: origin ? { origin } : {} }), ok, fake);
  const r = await get("/auction/63");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), ok[0]);
  assert.deepEqual(await r.json(), { auction: { id: 63 }, bidders: [], lots: [], sales: [], bids: [] });
  assert.match(calls[0], /\/api\/auctions\/63\/state\//);
  assert.equal((await get("/auction/63", "https://evil.example")).status, 403);
  assert.equal((await get("/auction/../../x")).status, 404);
  assert.equal((await get("/auction/63", ok[0], "POST")).status, 404);
  assert.equal((await get("/auction/63", ok[0], "OPTIONS")).status, 204);
  assert.equal(calls.length, 1);
  const down = await auctionRequest(new Request("https://w.dev/auction/1", { headers: { origin: ok[0] } }), ok, async () => new Response("", { status: 404 }));
  assert.equal(down.status, 404);
});

test("pickAuction: the newest auction after the past minis' ones", () => {
  const past = Math.max(...MINIS.filter((m) => m.key !== NEXT_MINI.key).map((m) => m.auction));
  const list = [{ id: 26, auction_state: "NOT_READY" }, { id: 63, auction_state: "CLOSED" }, { id: 42 }];
  assert.equal(pickAuction(list, past), null);
  assert.equal(pickAuction([...list, { id: 64, state: "NOT_READY" }], past), 64);
  assert.equal(pickAuction([...list, { id: 64 }, { id: 65 }], past), 65);
  assert.equal(pickAuction({ results: [{ id: 70 }] }, past), 70);
  assert.equal(pickAuction(null, past), null);
  assert.equal(pickAuction([{ id: "x" }, { id: 66.5 }], past), null);
});

test("Worker /auctions: our pages only, the list trimmed to id, name, state, updated", async () => {
  const { auctionRequest } = await import("../workers/steam-auth/src/auction.js");
  const ok = ["https://dota2scrimcircuittracker.github.io"];
  const calls = [];
  const fake = async (u) => { calls.push(u); return new Response(JSON.stringify([{ id: 64, name: "AD2L Winter Mini 2026", auction_state: "NOT_READY", updated: "2026-12-08T20:00:00Z", secret: 1 }, { name: "no id" }]), { status: 200 }); };
  const r = await auctionRequest(new Request("https://w.dev/auctions", { headers: { origin: ok[0] } }), ok, fake);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), ok[0]);
  assert.deepEqual(await r.json(), [{ id: 64, name: "AD2L Winter Mini 2026", state: "NOT_READY", updated: "2026-12-08T20:00:00Z" }]);
  assert.match(calls[0], /\/api\/auctions\/\?format=json$/);
  assert.equal((await auctionRequest(new Request("https://w.dev/auctions", { headers: { origin: "https://evil.example" } }), ok, fake)).status, 403);
  assert.equal((await auctionRequest(new Request("https://w.dev/auctions/x", { headers: { origin: ok[0] } }), ok, fake)).status, 404);
  const down = await auctionRequest(new Request("https://w.dev/auctions", { headers: { origin: ok[0] } }), ok, async () => new Response("", { status: 500 }));
  assert.equal(down.status, 502);
});

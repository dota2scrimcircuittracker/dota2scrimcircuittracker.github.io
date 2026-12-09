// The war room's live push: lib/auction-patch.js (trim, diff, patch) and the Worker's AuctionHub
// (workers/steam-auth/src/auction-live.js), replayed over Spring 2026's real auction (auction 63).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { trimState, diffState, applyPatch } from "../public/lib/auction-patch.js";
import { fromFeed } from "../public/lib/mini-draft.js";
import { AuctionHub, liveRequest } from "../workers/steam-auth/src/auction-live.js";

const feed = JSON.parse(readFileSync(new URL("./fixtures/auction-63.json", import.meta.url)));
const clone = (o) => JSON.parse(JSON.stringify(o));

// Auction 63 as it looked live: before any sale, then each lot opened, bid on and sold in turn.
function replay() {
  const start = { ...clone(feed), server_time: "t0", auction: { ...feed.auction, auction_state: "OPEN" }, sales: [], bids: [], lots: feed.lots.map((l) => ({ ...l, is_open: false, is_sold: false })) };
  const steps = [start];
  let s = start;
  for (const sale of [...feed.sales].sort((a, b) => Date.parse(a.created) - Date.parse(b.created))) {
    const open = { ...clone(s), server_time: `t${steps.length}`, lots: s.lots.map((l) => (l.id === sale.lot ? { ...l, is_open: true } : l)) };
    const bid = { ...clone(open), bids: [...open.bids, { lot: sale.lot, bidder: sale.bidder, amount: sale.amount, created: sale.created, is_all_in: false }] };
    s = { ...clone(bid), lots: bid.lots.map((l) => (l.id === sale.lot ? { ...l, is_open: false, is_sold: true } : l)), sales: [...bid.sales, sale] };
    steps.push(open, bid, s);
  }
  s = { ...clone(s), auction: { ...s.auction, auction_state: "CLOSED" } };
  steps.push(s);
  return steps;
}

test("trimState keeps everything the war room reads, and only that", () => {
  const big = { ...clone(feed), server_time: "x", nominate_order: [1, 2, 3], lots: feed.lots.map((l) => ({ ...l, image: "y".repeat(2000) })) };
  const t = trimState(big);
  assert.deepEqual(fromFeed(t), fromFeed(big));
  assert.equal(t.server_time, undefined);
  assert.equal(t.nominate_order, undefined);
  assert.ok(JSON.stringify(t).length < JSON.stringify(big).length / 5);
  assert.deepEqual(trimState(null), { auction: null, bidders: [], lots: [], sales: [], bids: [] });
});

test("diffState/applyPatch: replaying a whole auction, every patch rebuilds the next state, and a bid is small", () => {
  const steps = replay().map(trimState);
  let held = steps[0], biggest = 0;
  for (let i = 1; i < steps.length; i++) {
    const ops = diffState(steps[i - 1], steps[i]);
    biggest = Math.max(biggest, JSON.stringify(ops).length);
    held = applyPatch(held, ops);
    assert.deepEqual(held, steps[i], `step ${i}`);
    assert.deepEqual(fromFeed(held), fromFeed(steps[i]));
  }
  assert.ok(biggest < 4000, `largest patch ${biggest} bytes`); // a lot opening carries its blurb (one is 1.6 KB)
  assert.ok(JSON.stringify(steps.at(-1)).length > 10 * biggest);
  assert.deepEqual(diffState(steps[3], clone(steps[3])), []);
  // Items removed or reordered still come out right.
  const a = { lots: [{ id: 1, n: 1 }, { id: 2, n: 2 }, { id: 3, n: 3 }], bids: [{ x: 1 }, { x: 2 }] };
  const b = { lots: [{ id: 3, n: 3 }, { id: 1, n: 9 }], bids: [{ x: 2 }], auction: { id: 5 } };
  assert.deepEqual(applyPatch(a, diffState(a, b)), b);
  assert.deepEqual(applyPatch(b, diffState(b, a)), { ...a, auction: null });
});

// A fake playerbase (a queue of answers per URL) and fake viewers.
const sock = () => ({ got: [], on: {}, send(m) { this.got.push(JSON.parse(m)); }, addEventListener(t, f) { this.on[t] = f; } });
function hubWith(answers) {
  const calls = [];
  const fetcher = async (u) => {
    calls.push(u);
    const key = /\/state\//.test(u) ? `state:${/auctions\/(\d+)/.exec(u)[1]}` : "list";
    const a = answers[key]?.length > 1 ? answers[key].shift() : answers[key]?.[0];
    if (a instanceof Error) throw a;
    if (typeof a === "number") return new Response("", { status: a });
    return new Response(JSON.stringify(a), { status: 200 });
  };
  return { hub: new AuctionHub({}, {}, { fetcher, timers: false }), calls };
}
// What a viewer holds after the messages so far (the war room's heard()).
function held(s) {
  let data = null, v = 0;
  for (const m of s.got) {
    if (m.t === "full") { data = m.data; v = m.v; }
    if (m.t === "patch") { assert.equal(m.v, v + 1, "patches arrive in order"); data = applyPatch(data, m.ops); v = m.v; }
  }
  return data;
}

test("AuctionHub: one read a round for everyone, a full copy to joiners, then only the changes", async () => {
  const steps = replay();
  const { hub, calls } = hubWith({ "state:64": [...steps] });
  hub.target(new URLSearchParams("id=64"));
  const a = sock();
  hub.add(a);
  assert.deepEqual(a.got.map((m) => m.t), ["beat"]);
  assert.equal(await hub.tick(), 1000);
  assert.equal(a.got.at(-1).t, "full");
  for (let i = 1; i < 40; i++) await hub.tick();
  const b = sock();
  hub.add(b); // joins midway: gets the latest whole state at once
  assert.equal(b.got[0].t, "full");
  while (calls.length < steps.length) await hub.tick();
  assert.equal(await hub.tick(), 10000, "a closed auction is read every 10 s");
  const last = trimState(steps.at(-1));
  assert.deepEqual(held(a), last);
  assert.deepEqual(held(b), last);
  assert.deepEqual(fromFeed(held(a)), fromFeed(steps.at(-1)));
  // A read that changes nothing sends nothing.
  const n = a.got.length; await hub.tick(); assert.equal(a.got.length, n);
  const beat = hub.beatMsg();
  assert.equal(beat.ok, true); assert.equal(beat.id, 64); assert.equal(beat.v, a.got.at(-1).v);
  assert.ok(calls.every((u) => /\/api\/auctions\/64\/state\//.test(u)));
  // Everyone leaves: the hub stops.
  a.on.close(); b.on.close();
  assert.equal(hub.socks.size, 0);
});

test("AuctionHub: says when playerbase fails, and finds the auction by itself with ?after", async () => {
  const { hub } = hubWith({ "state:64": [new Error("boom"), 404, trimState(feed)] });
  hub.target(new URLSearchParams("id=64"));
  const a = sock(); hub.add(a);
  assert.equal(await hub.tick(), 1000);
  assert.match(hub.beatMsg().err, /boom/);
  assert.equal(hub.beatMsg().ok, false);
  assert.equal(await hub.tick(), 10000, "no auction with that number: look again in 10 s");
  assert.match(hub.beatMsg().err, /No auction/);
  await hub.tick();
  assert.equal(hub.beatMsg().ok, true); assert.equal(hub.beatMsg().err, "");

  const list = [{ id: 26 }, { id: 63 }];
  const f = hubWith({ list: [list, list, [...list, { id: 64 }]], "state:64": [trimState(feed)] });
  f.hub.target(new URLSearchParams("after=63"));
  const v = sock(); f.hub.add(v);
  const t0 = 1_000_000;
  assert.equal(await f.hub.tick(t0), 10000, "nothing yet: look again in 10 s");
  assert.equal(f.hub.beatMsg().id, null); assert.equal(f.hub.beatMsg().ok, true);
  await f.hub.tick(t0 + 5000); // too soon to look again
  assert.equal(f.calls.length, 1);
  await f.hub.tick(t0 + 10000); await f.hub.tick(t0 + 20000);
  assert.equal(f.hub.id, 64);
  const full = v.got.find((m) => m.t === "full");
  assert.equal(full.id, 64);
  assert.deepEqual(full.data, trimState(feed));
});

test("Worker /auction/live: our pages only, WebSocket only, a numeric target, one hub per target", async () => {
  const ok = ["https://dota2scrimcircuittracker.github.io"];
  const seen = [];
  const env = { AUCTION_HUB: { idFromName: (n) => n, get: (n) => ({ fetch: async (r) => (seen.push([n, new URL(r.url).search]), new Response("hub")) }) } };
  const ask = (q, headers = { origin: ok[0], upgrade: "websocket" }) => liveRequest(new Request(`https://w.dev/auction/live${q}`, { headers }), env, ok);
  assert.equal((await ask("?id=64", { upgrade: "websocket" })).status, 403);
  assert.equal((await ask("?id=64", { origin: "https://evil.example", upgrade: "websocket" })).status, 403);
  assert.equal((await ask("?id=64", { origin: ok[0] })).status, 426);
  assert.equal((await ask("?id=abc")).status, 400);
  assert.equal((await ask("")).status, 400);
  assert.equal(await (await ask("?id=064&x=1")).text(), "hub");
  await ask("?after=63");
  assert.deepEqual(seen, [["id:64", "?id=64"], ["after:63", "?after=63"]]);
});

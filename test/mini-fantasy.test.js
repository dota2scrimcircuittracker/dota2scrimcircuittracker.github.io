import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { miniNights, openNight, checkLineup, MINI_SLOTS, rankMults, multAt } from "../public/lib/mini-fantasy.js";
import { scoreMiniEntry, scorePick, miniBoard, nightGames } from "../public/lib/mini-fantasy-score.js";
import { pickPoints } from "../public/lib/fantasy.js";
import { statsFor, bonusPoints } from "../public/lib/card-bonus.js";
import { CosmeticsVault } from "../workers/steam-auth/src/cosmetics.js";

const nights = miniNights({ nights: ["2026-12-10", "2026-12-17"] });
const [n1, n2] = nights;

test("mini nights: 9 PM US Eastern start, picks lock then", () => {
  assert.equal(new Date(n1.start).toISOString(), "2026-12-11T02:00:00.000Z");
  assert.equal(new Date(n1.lock).toISOString(), "2026-12-11T02:00:00.000Z");
  assert.equal(openNight(nights, n1.lock - 1), n1);
  assert.equal(openNight(nights, n1.lock), n2, "locked at the minute, the next night opens");
  assert.equal(openNight(nights, n2.lock), null);
});

const card = (account, stat = "gpm", pct = 10) => ({ account, pos: 1, rarity: "epic", entry: null, main: { stat, pct }, subs: [{ stat: "kills", pct: 5 }, { stat: "xpm", pct: 5 }] });
const builds = Object.fromEntries([11, 12, 13, 14, 15, 16].map((a) => [a, card(a)]));
const want = { night: n1.key, picks: [11, 12, 13, 14, 15], captain: 13 };

test("checkLineup: five built players, a captain, before the lock; the cards' bonuses are copied in", () => {
  const l = checkLineup(builds, want, nights, n1.lock - 1);
  assert.equal(l.night, n1.key);
  assert.equal(l.captain, 13);
  assert.deepEqual(l.picks.map((p) => p.account), [11, 12, 13, 14, 15]);
  assert.deepEqual(l.picks[0].main, builds[11].main);
  assert.throws(() => checkLineup(builds, want, nights, n1.lock), /locked/);
  assert.throws(() => checkLineup(builds, { ...want, night: "2026-12-11" }, nights, 0), /mini night/);
  assert.throws(() => checkLineup(builds, { ...want, picks: [11, 12, 13, 14] }, nights, 0), /every position/);
  assert.throws(() => checkLineup(builds, { ...want, picks: [11, 11, 13, 14, 15] }, nights, 0), /different/);
  assert.throws(() => checkLineup(builds, { ...want, picks: [11, 12, 13, 14, 99] }, nights, 0), /Pull a card/);
  assert.throws(() => checkLineup(builds, { ...want, captain: 16 }, nights, 0), /captain/);
});

// A past mini's games stand in for a night.
const w25 = JSON.parse(fs.readFileSync(new URL("../public/data/winter25.json", import.meta.url)));
const matches = w25.games;
const first = [...matches].sort((a, b) => a.start_time - b.start_time)[0];
const night = { key: "x", n: 1, start: first.start_time * 1000, lock: first.start_time * 1000 + 3600e3, end: first.start_time * 1000 + 12 * 3600e3 };
const players = first.players.slice(0, 5).map((p) => Number(p.account_id));

test("scoring: base like league Fantasy, plus the card's bonus on counted games; captain doubles base only", () => {
  const games = nightGames(matches, night);
  assert.ok(games.length >= 1);
  const plain = { picks: players.map((a) => card(a, "gpm", 0)).map((c) => ({ ...c, subs: c.subs.map((s) => ({ ...s, pct: 0 })) })), captain: players[0] };
  const boosted = { picks: players.map((a) => card(a, "gpm", 50)), captain: players[0] };
  const p = scoreMiniEntry(plain, night, matches), b = scoreMiniEntry(boosted, night, matches);
  for (const [i, pick] of p.picks.entries()) {
    assert.equal(pick.bonus, 0);
    assert.equal(pick.base, pickPoints(players[i], MINI_SLOTS[i], games, matches).points);
    assert.equal(pick.points, Math.round(pick.base * (i === 0 ? 2 : 1) * 10) / 10);
  }
  assert.ok(b.picks.some((x) => x.bonus > 0), "a GPM bonus adds points");
  const cap = b.picks[0];
  assert.equal(cap.captain, true);
  assert.equal(cap.points, Math.round((cap.base * 2 + cap.bonus) * 10) / 10, "the bonus isn't doubled");
  assert.ok(b.picks.every((x) => x.games.every((g) => g.counted || g.bonus === 0)), "dropped games get no bonus");
});

test("scoring: a bonus stat the slot's position doesn't score adds nothing", () => {
  const offStat = statsFor(5).find((s) => !statsFor(1).includes(s));
  assert.ok(offStat, "some support stat isn't on the carry list");
  const e = { picks: players.map((a) => ({ ...card(a, offStat, 80), subs: [] })), captain: players[1] };
  assert.equal(scoreMiniEntry(e, night, matches).picks[0].bonus, 0);
});

test("one-game night: Dec 17 only; the finals go back to the best 2", () => {
  assert.deepEqual(miniNights().map((n) => [n.key, n.oneGame]), [["2026-12-10", false], ["2026-12-17", true], ["2027-01-07", false]]);
});

test("one-game night: the best game for that card, its points and bonus doubled", () => {
  const one = { ...night, oneGame: true }, games = nightGames(matches, night), r1 = (x) => Math.round(x * 10) / 10;
  let switched = 0, multi = 0;
  for (const a of new Set(games.flatMap((m) => m.players.map((p) => Number(p.account_id))))) for (const pos of MINI_SLOTS) {
    const all = pickPoints(a, pos, games, matches).games;
    if (all.length < 2) continue;
    multi++;
    for (const stat of statsFor(pos)) for (const captain of [false, true]) {
      const c = { main: { stat, pct: 80 }, subs: [] }, mult = 1.1, cap = captain ? 2 : 1;
      const r = scorePick(a, pos, one, games, matches, { card: c, mult, captain });
      const counted = r.games.filter((g) => g.counted);
      assert.equal(counted.length, 1);
      assert.equal(r.raw, r1(counted[0].score * 2));
      assert.equal(r.bonus, r1(bonusPoints(counted[0], c) * 2));
      assert.equal(r.points, r1(r.base * cap + r.bonus), "the captain doubles base only");
      const worth = (g) => g.score * mult * cap + bonusPoints(g, c);
      assert.ok(all.every((g) => worth(g) <= worth(counted[0]) + 1e-9), "no other game is worth more");
      if (counted[0].id !== [...all].sort((x, y) => y.score - x.score)[0].id) switched++;
    }
  }
  assert.ok(multi > 0);
  assert.ok(switched > 0, "a card's bonus can change which game is best");
  assert.deepEqual(scorePick(-1, 1, one, games, matches), { raw: 0, mult: 1, base: 0, bonus: 0, points: 0, games: [] }, "no games: 0");
});

test("miniBoard: only locked nights count, best first", () => {
  const entries = [
    { account: 1, night: "x", nickname: "A", picks: players.map((a) => card(a, "gpm", 0)), captain: players[0] },
    { account: 2, night: "x", nickname: "B", picks: players.map((a) => card(a, "gpm", 50)), captain: players[0] },
  ];
  assert.deepEqual(miniBoard(entries, [night], matches, night.lock - 1), []);
  const board = miniBoard(entries, [night], matches, night.lock);
  assert.deepEqual(board.map((r) => r.name), ["B", "A"]);
  assert.equal(board[0].nights.length, 1);
});

// ---- the Worker ----
const memory = () => {
  const rows = new Map(), storage = { get: async (k) => structuredClone(rows.get(k)), put: async (k, v) => rows.set(k, structuredClone(v)), delete: async (k) => rows.delete(k),
    list: async ({ prefix = "" } = {}) => new Map([...rows].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, structuredClone(v)])) };
  storage.transaction = (fn) => fn(storage);
  return { rows, storage };
};
const rid = (n) => `mini-lineup-request-${String(n).padStart(4, "0")}`;

test("Worker: mini-lineup saves built cards, refuses after the lock, and hides picks until then", async () => {
  const m = memory(), vault = new CosmeticsVault({ storage: m.storage });
  let now = n1.lock - 60e3;
  vault.clock = () => now;
  vault.miniNights = nights;
  vault.buildsOpen = true;
  const request = async (account, body) => (await vault.fetch(new Request(`https://vault/action?account=${account}`, { method: "POST", body: JSON.stringify(body) }))).json();
  const list = async () => (await vault.fetch(new Request("https://vault/mini-fantasy"))).json();
  await request("50", { action: "session" });
  assert.match((await request("50", { action: "mini-lineup", requestId: rid(1), ...want })).error, /Pull a card/);
  m.rows.set("pbuilds:50", builds);
  const r = await request("50", { action: "mini-lineup", requestId: rid(2), ...want });
  assert.equal(r.error, undefined);
  assert.equal(r.entry.captain, 13);
  assert.deepEqual(m.rows.get(`mfl:${n1.key}:50`).picks[2].main, builds[13].main);
  // Before the lock: who entered, not what they picked. Your own read shows them.
  const before = await list();
  assert.equal(before.entries.length, 1);
  assert.equal(before.entries[0].picks, undefined);
  assert.equal((await request("50", { action: "mini-mine" })).entries[0].picks.length, 5);
  now = n1.lock;
  assert.match((await request("50", { action: "mini-lineup", requestId: rid(3), ...want, captain: 11 })).error, /locked/);
  const after = await list();
  assert.equal(after.entries[0].picks.length, 5);
  assert.equal(after.entries[0].captain, 13, "the refused change didn't land");
  vault.buildsOpen = false;
  assert.match((await request("50", { action: "mini-lineup", requestId: rid(4), ...want, night: n2.key })).error, /open with card building/);
});

test("Worker: a pulled player with no built card plays with their default card", async () => {
  const m = memory(), vault = new CosmeticsVault({ storage: m.storage });
  vault.clock = () => n1.lock - 60e3;
  vault.miniNights = nights;
  vault.buildsOpen = true;
  const pool = [{ account: 20, pos: 1, best: ["gpm"], cards: [{ rarity: "rare", main: null }] }];
  vault.packPoolSource = async () => new Response(JSON.stringify({ players: pool }));
  const request = async (account, body) => (await vault.fetch(new Request(`https://vault/action?account=${account}`, { method: "POST", body: JSON.stringify(body) }))).json();
  await request("50", { action: "session" });
  m.rows.set("pbuilds:50", Object.fromEntries([12, 13, 14, 15].map((a) => [a, builds[a]])));
  m.rows.set("pcards:50:1:x", [{ account: 20, pos: 1, rarity: "rare", entry: null, main: { stat: "gpm", pct: 1 }, subs: [{ stat: "xpm", pct: 1 }, { stat: "kills", pct: 1 }] }]);
  const r = await request("50", { action: "mini-lineup", requestId: rid(9), ...want, picks: [20, 12, 13, 14, 15] });
  assert.equal(r.error, undefined);
  assert.equal(r.entry.picks[0].rarity, "rare");
  assert.equal(r.entry.picks[0].main.stat, "gpm");
  assert.equal(r.entry.picks[0].subs.length, 2);
});

test("draft value: x1.2 for the cheapest to x0.9 for the dearest, in a straight line; captains by MMR", () => {
  assert.equal(multAt(0), 1.2);
  assert.equal(multAt(50), 1.05);
  assert.equal(multAt(100), 0.9);
  const teams = [{ players: [{ account_id: 1, captain: true }, { account_id: 2, price: 0 }, { account_id: 3, price: 100 }] },
    { players: [{ account_id: 4, captain: true }, { account_id: 5, price: 50 }, { account_id: 6, price: 300 }] }];
  const mmr = { 1: 6000, 2: 1000, 3: 3000, 4: 2000, 5: 4000, 6: 5000 };
  const m = rankMults(teams, (a) => mmr[a]);
  assert.equal(m.get(2), 1.2, "cheapest");
  assert.equal(m.get(6), 0.9, "dearest");
  assert.ok(m.get(5) > m.get(3), "cheaper scores more");
  assert.equal(m.get(1), 0.9, "top-MMR captain");
  assert.equal(m.get(4), multAt(20), "captain at the 20th MMR percentile");
  // The real draft: every player placed, within the range.
  const L = JSON.parse(fs.readFileSync(new URL("../public/data/winter26.json", import.meta.url)));
  const S = JSON.parse(fs.readFileSync(new URL("../public/data/winter-mini-signups.json", import.meta.url)));
  const sm = new Map(S.players.map((p) => [p.account_id, p.mmr]));
  const real = rankMults(L.teams, (a) => sm.get(a) ?? null);
  assert.equal(real.size, L.teams.flatMap((t) => t.players).length);
  assert.ok([...real.values()].every((x) => x >= 0.9 && x <= 1.2));
});

test("scoring with draft value: base = game points x multiplier, then captain x2, bonus unscaled", () => {
  const entry = { picks: players.map((a) => card(a, "gpm", 50)), captain: players[0] };
  const mults = new Map(players.map((a, i) => [a, i % 2 ? 1.2 : 0.9]));
  const s = scoreMiniEntry(entry, night, matches, mults), plain = scoreMiniEntry(entry, night, matches);
  for (const [i, p] of s.picks.entries()) {
    assert.equal(p.raw, plain.picks[i].base);
    assert.equal(p.mult, mults.get(p.account));
    assert.equal(p.base, Math.round(p.raw * p.mult * 10) / 10);
    assert.equal(p.bonus, plain.picks[i].bonus, "the card bonus isn't scaled");
    assert.equal(p.points, Math.round((p.base * (p.captain ? 2 : 1) + p.bonus) * 10) / 10);
  }
});

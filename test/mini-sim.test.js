import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { scout, readRoom, advise, nominations, bestBuys, teamRating, estimateBudgets, budgetCurve, SLOTS } from "../public/lib/mini-draft.js";
import { createSim, advance, nominate, nominator, bid, finishLot, skipToMe, results, read } from "../public/lib/mini-sim.js";

const json = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), "utf8"));
const signups = json("../public/data/winter-mini-signups.json").players;
const past = json("../public/data/mini-captains.json").captains;
const players = new Map(signups.map((p) => [String(p.account_id), scout({ ...p, account_id: String(p.account_id) })]));
// As the page picks them: named captains, then "Yes", then "Maybe", one a team.
const keen = (p) => (p.named ? 3 : /^yes/i.test(p.captain ?? "") ? 2 : /^maybe/i.test(p.captain ?? "") ? 1 : 0);
const willing = [...players.values()].filter(keen).sort((a, b) => keen(b) - keen(a)).slice(0, Math.floor(players.size / 5));
const budgets = estimateBudgets(willing, budgetCurve(past), 500);
const captains = willing.map((p, i) => ({ id: i + 1, name: p.name, mmr: p.mmr, purse: budgets[i], account_id: String(p.account_id) }));

// Me: put up the advisor's first pick, never bid.
function play(seed) {
  const sim = createSim({ captains, me: 1, players, seed });
  let n = 0;
  while (!sim.done && n++ < 1000) {
    const s = skipToMe(sim);
    if (s === "me") {
      const r = read(sim), me = r.teams.find((t) => t.id === 1), pick = nominations(r, me)[0] ?? { p: r.pool[0], open: 1 };
      assert.ok(nominate(sim, 1, pick.p.account_id, pick.open));
      finishLot(sim);
    }
  }
  return sim;
}

test("practice auction: runs to the end, every team full, nobody overspends, a seed replays", () => {
  assert.ok(captains.length >= 8, `${captains.length} willing captains in the sign-ups`);
  const sim = play(7);
  assert.ok(sim.done);
  const r = read(sim);
  const want = Math.min(SLOTS, Math.floor((players.size - captains.length) / captains.length));
  for (const t of r.teams) {
    assert.ok(t.purse >= 0, `${t.name} purse ${t.purse}`);
    assert.ok(t.buys.length >= want, `${t.name} bought ${t.buys.length}`);
  }
  const again = play(7);
  assert.deepEqual(again.log.map((s) => [s.account_id, s.price]), sim.log.map((s) => [s.account_id, s.price]));
  // AI captains spend most of their money, as real captains do.
  const ai = r.teams.filter((t) => t.id !== 1), start = new Map(captains.map((c) => [c.id, c.purse]));
  const spent = ai.reduce((s, t) => s + start.get(t.id) - t.purse, 0) / ai.reduce((s, t) => s + start.get(t.id), 0);
  assert.ok(spent > 0.7, `AI spent ${(spent * 100).toFixed(0)}%`);
  const res = results(sim);
  assert.equal(res.teams.length, captains.length);
  assert.ok(res.teams.every((t, i) => !i || res.teams[i - 1].rating >= t.rating));
});

test("practice auction: only legal bids, the clock sells to the leader", () => {
  const sim = createSim({ captains, me: 1, players, seed: 3 });
  const who = nominator(sim);
  if (who === 1) nominate(sim, 1, read(sim).pool[0].account_id, 5); else advance(sim, 3000);
  assert.ok(sim.lot);
  const top = sim.lot.bid;
  assert.equal(bid(sim, top), false); // not above the top bid
  assert.equal(bid(sim, 1e9), false); // more than the purse
  if (sim.lot.leader !== 1) assert.ok(bid(sim, top + 1));
  const id = sim.lot.account_id, leader = sim.lot.leader, price = sim.lot.bid;
  sim.lot.limits = {}; // nobody else bids
  finishLot(sim);
  assert.deepEqual([sim.log.at(-1).account_id, sim.log.at(-1).captain, sim.log.at(-1).price], [id, leader, price]);
});

test("advisor: the most to pay is worth minus the next best deal, capped by safe money; reasons say so", () => {
  const room = createSim({ captains, me: 1, players, seed: 1 }).room;
  const r = readRoom(room, players), me = r.teams[0];
  const p = [...r.pool].filter((x) => x.plays.some((q) => me.open.includes(q))).sort((a, b) => b.eff - a.eff)[0];
  const a = advise(r, p, me);
  assert.ok(a.max <= me.safeMax && a.max <= a.worth + 1);
  if (a.alt?.surplus > 0) assert.ok(a.max < a.worth);
  assert.ok(a.reasons.length >= 2 && a.reasons.length <= 4, a.reasons.join(" | "));
  assert.match(a.reasons[0], /^Worth \$\d+ to you at Pos \d/);
  assert.equal(advise(r, p, me, { maxBid: { [p.account_id]: 12 } }).max, 12);
  assert.equal(advise(r, p, me, { avoid: [p.account_id] }).call, "pass");
  // A target wanted for a role: priced at that role while it's open, else as usual.
  const other = me.open.find((q) => q !== a.role);
  assert.equal(advise(r, p, me, { targets: [p.account_id], targetRoles: { [p.account_id]: [other] } }).role, other);
  assert.equal(advise(r, p, me, { targets: [p.account_id], targetRoles: { [p.account_id]: [9] } }).role, a.role);
  const buys = bestBuys(r, me);
  assert.ok(buys.every((x, i) => !i || buys[i - 1].surplus >= x.surplus));
  assert.ok(nominations(r, me).length <= 3);
  // Team rating: a full team of 5k players in their best roles rates 5000.
  const five = [1, 2, 3, 4, 5].map((q) => ({ eff: 5000, pos: [1, 2, 3, 4, 5].map((x) => (x === q ? 5 : 1)) }));
  assert.equal(teamRating(five), 5000);
});

// The four past rooms (their captains, budgets and players), all AI: the AI should play them the way
// the real captains did. Real: nomination order against MMR −0.55 to −0.84, 97-98% of the money spent,
// 22% of captains putting 60%+ of their budget into one player. Calibrated (lib/mini-sim.js TUNE) to
// ~$43 off each player's real price.
test("practice auction: AI captains replay the real rooms like their captains did", async () => {
  const { MINIS, NEXT_MINI } = await import("../public/lib/minis.js");
  const mean = (xs) => xs.reduce((x, y) => x + y, 0) / xs.length;
  const rank = (xs) => { const s = [...xs.keys()].sort((i, j) => xs[i] - xs[j]), r = []; s.forEach((i, k) => (r[i] = k)); return r; };
  const corr = (x, y) => { const mx = mean(x), my = mean(y); let n = 0, p = 0, q = 0; x.forEach((v, i) => { n += (v - mx) * (y[i] - my); p += (v - mx) ** 2; q += (y[i] - my) ** 2; }); return n / Math.sqrt(p * q); };
  const runs = [], dearest = [];
  for (const { key } of MINIS.filter((m) => m.key !== NEXT_MINI.key)) { // the rooms it was calibrated on
    const a = json(`../public/data/${key}-auction.json`), caps = past.filter((c) => c.mini === key);
    assert.equal(caps.length, a.captains.length, key);
    const room = new Map(a.lots.map((l) => [String(l.account_id), scout({ ...l, account_id: String(l.account_id) })]));
    const cs = a.captains.map((c) => { const k = caps.find((x) => x.team === c.team); return { id: c.team, name: c.name, mmr: k.mmr, purse: k.budget, account_id: String(c.account_id) }; });
    const real = new Map(a.lots.map((l) => [String(l.account_id), l.price ?? 0]));
    for (const seed of [1, 2]) {
      const sim = createSim({ captains: cs, me: -1, players: room, seed });
      let n = 0;
      while (!sim.done && n++ < 100000) advance(sim, 5000);
      const L = sim.log, q = Math.floor(L.length / 5);
      for (const c of cs) { const b = L.filter((l) => l.captain === c.id); if (b.length) dearest.push(Math.max(...b.map((l) => l.price)) / c.purse); }
      runs.push({
        order: corr(rank(L.map((_, i) => i)), rank(L.map((l) => room.get(l.account_id).mmr))),
        spent: L.reduce((s, l) => s + l.price, 0) / cs.reduce((s, c) => s + c.purse, 0),
        off: mean(L.map((l) => Math.abs(l.price - real.get(l.account_id)))),
        early: mean(L.slice(0, q).map((l) => l.price - real.get(l.account_id))),
      });
    }
  }
  const avg = (k) => mean(runs.map((x) => x[k])), star = dearest.filter((x) => x >= 0.6).length / dearest.length;
  console.log(`  replay: order vs MMR ${avg("order").toFixed(2)}, spent ${(avg("spent") * 100).toFixed(0)}%, $${avg("off").toFixed(1)} off a player, first fifth ${avg("early") >= 0 ? "+" : "-"}$${Math.abs(avg("early")).toFixed(0)}, ${(star * 100).toFixed(0)}% of captains 60%+ on one player`);
  assert.ok(avg("order") < -0.5, "higher MMR goes up sooner");
  assert.ok(avg("spent") > 0.9, "spends nearly all the money");
  assert.ok(avg("off") < 48, "prices near the real ones");
  assert.ok(Math.abs(avg("early")) < 30, "doesn't blow the room's money on the first lots");
  assert.ok(star > 0.1 && star < 0.35, "a few captains still bet the budget on one player");
});

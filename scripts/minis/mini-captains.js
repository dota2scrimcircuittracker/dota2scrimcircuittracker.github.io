// public/data/mini-captains.json: every past mini captain's MMR and budget, for the Winter Mini draft
// room's budget estimates (lib/mini-draft.js budgetCurve). Our auction files keep each captain's money
// but not their MMR, so this reads the closed auctions on playerbase.fun once. They never change:
// rerun only when a new past mini joins lib/minis.js MINIS.
//   node scripts/minis/mini-captains.js
// { updated, captains: [{ mini, team, name, mmr, budget }] }
import fs from "node:fs";
import { MINIS } from "../../public/lib/minis.js";

const captains = [];
for (const m of MINIS) {
  // A generic user agent: no contact address goes to playerbase.fun.
  const res = await fetch(`https://ad2l.api.playerbase.fun/api/auctions/${m.auction}/state/?format=json`, { headers: { "user-agent": "dota-scrim-league/0.1" } });
  if (!res.ok) throw new Error(`${m.key} (auction ${m.auction}): HTTP ${res.status}`);
  const s = await res.json();
  const spent = new Map();
  for (const x of s.sales) spent.set(x.bidder, (spent.get(x.bidder) ?? 0) + x.amount);
  for (const b of s.bidders.filter((x) => x.is_captain)) captains.push({ mini: m.key, team: b.id, name: b.name, mmr: b.rating, budget: b.purse + (spent.get(b.id) ?? 0) });
  console.log(`${m.key}: ${s.bidders.filter((x) => x.is_captain).length} captains`);
}
fs.writeFileSync(new URL("../../public/data/mini-captains.json", import.meta.url),
  `{"updated":${JSON.stringify(new Date().toISOString())},\n"captains":[\n${captains.map((c) => JSON.stringify(c)).join(",\n")}\n]}\n`);

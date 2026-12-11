// public/data/mini-pubs.json: each Winter Mini sign-up's recent pubs from OpenDota, summed up by
// lib/mini-pubs.js pubSummary (games, wins, the positions they play, their heroes, the last 10 games).
// Two OpenDota calls per sign-up (matches, then the profile for their medal: rank_tier), about
// two seconds a player at the free limit.
// A private profile (OpenDota sees no games) shows as { n: 0 }. A failed call keeps last run's entry;
// if every call fails, the file is left alone (exit 1).
//   node scripts/minis/mini-pubs.js [days]       (default 60)
// { updated, days, players: { <account id>: summary } }, one player per line.
import fs from "node:fs";
import { pubSummary } from "../../public/lib/mini-pubs.js";
import { isRemovedAccount } from "../../public/lib/removed-accounts.js";

const DAYS = Number(process.argv[2]) || 60;
const dir = new URL("../../public/data/", import.meta.url);
const UA = `dota-scrim-league/0.1 (AD2L fan stats page${process.env.SYNC_CONTACT ? `; contact: ${process.env.SYNC_CONTACT}` : ""})`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function opendota(p, tries = 5) {
  for (let i = 0; i < tries; i++) {
    await sleep(Math.max(0, 1100 - (Date.now() - last))); // free tier: 60 a minute
    last = Date.now();
    const res = await fetch(`https://api.opendota.com/api${p}`, { headers: { "user-agent": UA } }).catch(() => ({ status: 599 }));
    if (res.status === 429 || res.status >= 500) { await sleep(Math.min(120e3, (Number(res.headers?.get?.("retry-after")) || 15 * (i + 1)) * 1000)); continue; }
    if (!res.ok) throw new Error(`HTTP ${res.status} on ${p}`);
    return res.json();
  }
  throw new Error(`gave up on ${p}`);
}

const signups = JSON.parse(fs.readFileSync(new URL("winter-mini-signups.json", dir), "utf8")).players.filter((p) => !isRemovedAccount(p.account_id));
const heroList = await opendota("/heroes");
const names = new Map(heroList.map((h) => [h.id, h.localized_name === "Ring Master" ? "Ringmaster" : h.localized_name]));
const fields = ["hero_id", "start_time", "duration", "lobby_type", "player_slot", "radiant_win", "kills", "deaths", "assists", "last_hits", "gold_per_min", "hero_healing", "lane_role"];
const project = fields.map((f) => `&project=${f}`).join("");

// Last run's file: a player whose call fails keeps their old entry.
const prev = (() => { try { return JSON.parse(fs.readFileSync(new URL("mini-pubs.json", dir), "utf8")).players ?? {}; } catch { return {}; } })();
const out = {};
let i = 0, failed = 0;
for (const s of signups) {
  const id = String(s.account_id);
  try {
    const rows = await opendota(`/players/${id}/matches?date=${DAYS}${project}`);
    out[id] = pubSummary(rows, (h) => names.get(h));
    // Their medal now (OpenDota rank_tier, 11 Herald 1 … 80 Immortal). A failed call just leaves it off.
    const prof = await opendota(`/players/${id}`).catch(() => null);
    if (prof?.rank_tier) out[id].rank_tier = prof.rank_tier;
    else if (prev[id]?.rank_tier) out[id].rank_tier = prev[id].rank_tier;
  } catch (e) { failed++; if (prev[id]) out[id] = prev[id]; console.warn(`${id}: ${e.message}${prev[id] ? " (kept last run's)" : ""}`); }
  if (++i % 20 === 0) console.log(`  ${i}/${signups.length}`);
}
if (failed === signups.length) { console.error("Every OpenDota call failed; mini-pubs.json left as it was."); process.exit(1); }
const body = Object.entries(out).map(([id, p]) => `${JSON.stringify(id)}:${JSON.stringify(p)}`).join(",\n");
fs.writeFileSync(new URL("mini-pubs.json", dir), `{"updated":${JSON.stringify(new Date().toISOString())},"days":${DAYS},\n"players":{\n${body}\n}}\n`);
const v = Object.values(out);
console.log(`mini-pubs.json: ${v.length} of ${signups.length} sign-ups, ${v.filter((p) => p.n).length} with pubs in the last ${DAYS} days, ${v.filter((p) => !p.n).length} with none (private or not playing), ${failed} failed`);

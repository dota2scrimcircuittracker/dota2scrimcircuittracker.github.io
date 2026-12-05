// public/data/winter-mini-signups.json: the Winter Mini's sign-ups, from the info sheet
// (lib/minis.js NEXT_MINI.info): the Captains, Players and Responses tabs. Runs in sync.yml after the data sync; also by hand:
//   node scripts/sync/mini-signups.js
// Only what a past auction already showed is kept: name, MMR, the player's own 1-5 rating for each
// position, whether they'd captain, and their blurb. Never the Discord ID, Steam link or the MMR
// screenshot.
// Names: their AD2L roster name (division files), else the one past minis show them by
// (player-names.json), else their Steam name (OpenDota). `division`: the division they're
// rostered in, for a link to their player page (null if none).
// Written one player per line with "updated" on its own line, so the "Drop timestamp-only changes"
// step sees real changes only.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { DIVISIONS } from "../../public/lib/divisions.js";
import { isRemovedAccount } from "../../public/lib/removed-accounts.js";

const SHEET = "1fC-PzoS76-TbTCVE-RdfSnp6SFxz55bN0L76qGx5vP4";
const data = fileURLToPath(new URL("../../public/data/", import.meta.url));
const out = `${data}winter-mini-signups.json`;

// RFC 4180 CSV: quoted fields may hold commas, quotes ("") and line breaks.
export function parseCsv(s) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

// The sheet's rows as sign-ups, by header name (the form's columns can move). A row without a
// Dotabuff account id is skipped; a player who signed up twice keeps their latest row.
// `named`: rows from the Captains tab (the admins' picked captains), with `budget` from its
// "Draft $$" column once they fill it in.
export function readSignups(rows, named = false) {
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (re) => head.findIndex((h) => re.test(h));
  const at = { time: col(/^timestamp/), dotabuff: col(/dotabuff/), mmr: col(/mmr$/), captain: col(/captain/), blurb: col(/tell us about/), budget: col(/^draft \$/),
    pos: [1, 2, 3, 4, 5].map((n) => col(new RegExp(`^pos ${n}$`))) };
  const by = new Map();
  for (const r of rows.slice(1)) {
    const id = /players\/(\d+)/.exec(r[at.dotabuff] ?? "")?.[1];
    if (!id || isRemovedAccount(id)) continue; // removed from the site: lib/removed-accounts.js
    const num = (v) => (/^\d+$/.test((v ?? "").trim()) ? +v : null);
    by.set(id, {
      account_id: +id, signed: r[at.time] ?? "", mmr: num(r[at.mmr]),
      pos: at.pos.map((i) => num(r[i])), captain: (r[at.captain] ?? "").trim() || null,
      blurb: (r[at.blurb] ?? "").trim().slice(0, 400),
      ...(named ? { named: true, budget: num((r[at.budget] ?? "").replace(/[$,]/g, "")) } : {}),
    });
  }
  return [...by.values()];
}

// Captains first, then the Players tab, then responses nobody copied over: each player once, the
// first tab they're on wins.
export function mergeSignups(...tabs) {
  const seen = new Set(), out = [];
  for (const p of tabs.flat()) if (!seen.has(p.account_id) && !isRemovedAccount(p.account_id)) { seen.add(p.account_id); out.push(p); }
  return out;
}

async function main() {
  // Players tab, then the Captains tab (the admins moved the picked captains there on Dec 4), then
  // the Responses tab (every form response; the admins haven't copied them all to Players yet).
  const tab = async (name) => {
    const res = await fetch(`https://docs.google.com/spreadsheets/d/${SHEET}/gviz/tq?tqx=out:csv&sheet=${name}`);
    if (!res.ok) throw new Error(`sheet ${name}: HTTP ${res.status}`);
    return parseCsv(await res.text());
  };
  const players = readSignups(await tab("Players")), captains = readSignups(await tab("Captains"), true), responses = readSignups(await tab("Responses"));
  if (!players.length) throw new Error("sheet: no sign-ups read (columns changed?)");
  const signups = mergeSignups(captains, players, responses);

  const names = new Map();
  for (const { key } of DIVISIONS) {
    const f = `${data}${key}.json`;
    if (!fs.existsSync(f)) continue;
    for (const t of JSON.parse(fs.readFileSync(f, "utf8")).teams ?? []) for (const p of t.players ?? []) if (p.account_id && !names.has(p.account_id)) names.set(p.account_id, { name: p.name, division: key });
  }
  const past = fs.existsSync(`${data}player-names.json`) ? JSON.parse(fs.readFileSync(`${data}player-names.json`, "utf8")).players : {};
  // Last run's names, so OpenDota is asked only about new players.
  const prev = fs.existsSync(out) ? new Map(JSON.parse(fs.readFileSync(out, "utf8")).players.map((p) => [p.account_id, p.name])) : new Map();
  for (const s of signups) {
    s.division = names.get(s.account_id)?.division ?? null;
    s.name = names.get(s.account_id)?.name ?? past[s.account_id]?.name ?? prev.get(s.account_id) ?? null;
    if (s.name) continue;
    try {
      const p = await (await fetch(`https://api.opendota.com/api/players/${s.account_id}`)).json();
      s.name = p?.profile?.personaname ?? null;
    } catch { /* no name: shown by account id */ }
    await new Promise((r) => setTimeout(r, 1100)); // OpenDota's free limit: 60 a minute
  }

  const rows = signups.map(({ account_id, name, division, mmr, pos, captain, blurb, signed, named, budget }) => `    ${JSON.stringify({ account_id, name, division, mmr, pos, captain, blurb, signed, ...(named ? { named, budget } : {}) })}`);
  fs.writeFileSync(out, `{\n  "updated": ${JSON.stringify(new Date().toISOString())},\n  "players": [\n${rows.join(",\n")}\n  ]\n}\n`);
  console.log(`winter-mini-signups.json: ${signups.length} sign-ups (${captains.length} named captains, ${signups.length - captains.length - players.filter((p) => !captains.some((c) => c.account_id === p.account_id)).length} from Responses only), ${signups.filter((s) => !s.name).length} without a name`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });

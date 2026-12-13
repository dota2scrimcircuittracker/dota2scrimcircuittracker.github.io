// Free agents board (pages/free-agents.js): players looking for a team, open to offers, or
// filling in as stand-ins, and stacks looking for players. One listing per Steam account,
// id = the account, written through the Steam session (lib/store.js).
//
// A listing is { account, name, status, positions: [1–5], divs: [division keys], need (stacks:
// players wanted, else 0), server, times, strengths: [STRENGTHS ids], contact, note, updatedAt }.
// For a stack, positions are the ones it needs filled. Last season's numbers come from
// data/free-agent-season.json (scripts/gen/gen-free-agent-season.js), keyed by account.

export const STATUSES = [
  { id: "lft", label: "Looking for a team", short: "LFT", sub: "Wants a full-time spot on a roster." },
  { id: "open", label: "Open to offers", short: "Open", sub: "Has a team or is settled, but will listen." },
  { id: "stack", label: "Stack looking for players", short: "Stack", sub: "A group with open spots to fill." },
  { id: "standin", label: "Available as a stand-in", short: "Stand-in", sub: "Happy to fill in on league nights." },
];
export const STATUS_IDS = STATUSES.map((s) => s.id);
export const statusOf = (id) => STATUSES.find((s) => s.id === id) ?? null;

export const POSITIONS = [
  { n: 1, label: "Pos 1", long: "Carry" },
  { n: 2, label: "Pos 2", long: "Mid" },
  { n: 3, label: "Pos 3", long: "Offlane" },
  { n: 4, label: "Pos 4", long: "Soft support" },
  { n: 5, label: "Pos 5", long: "Hard support" },
];

export const SERVERS = ["US East", "US West", "EU West", "South America", "Other"];

// Things a player says about themselves; the season file adds the stats they're best at.
export const STRENGTHS = [
  { id: "shotcaller", label: "Shotcaller" },
  { id: "drafter", label: "Drafter" },
  { id: "laner", label: "Strong laner" },
  { id: "teamfight", label: "Teamfights" },
  { id: "vision", label: "Vision / map control" },
  { id: "pool", label: "Deep hero pool" },
  { id: "flex", label: "Plays any role" },
  { id: "comms", label: "Calm comms" },
  { id: "reliable", label: "Never misses a night" },
  { id: "learner", label: "Takes feedback" },
];
export const STRENGTH_IDS = STRENGTHS.map((s) => s.id);
export const MAX_STRENGTHS = 4;

export const NAME_MAX = 24;
export const TIMES_MAX = 60;
export const CONTACT_MAX = 40;
export const NOTE_MAX = 200;
// Listings drop off the board after this long without an update ("Still looking" bumps one).
export const STALE_DAYS = 30;

// Why a listing can't be saved, or null. divs: the known division keys.
export function listingProblem(l, divs) {
  if (!l.name?.trim()) return "Add the name people know you by.";
  if (l.name.trim().length > NAME_MAX) return `Keep your name under ${NAME_MAX} characters.`;
  if (!STATUS_IDS.includes(l.status)) return "Pick a status.";
  if (!l.positions?.length) return l.status === "stack" ? "Pick the positions you need." : "Pick at least one position.";
  if (l.positions.some((p) => ![1, 2, 3, 4, 5].includes(p))) return "Unknown position.";
  if (new Set(l.positions).size !== l.positions.length) return "Each position once.";
  if (!l.divs?.length) return "Pick at least one division.";
  if (l.divs.some((d) => !divs.includes(d))) return "Unknown division.";
  if (l.status === "stack" ? !(l.need >= 1 && l.need <= 4) : l.need !== 0) return "Say how many players the stack needs (1–4).";
  if (l.server && !SERVERS.includes(l.server)) return "Unknown server.";
  if ((l.times ?? "").length > TIMES_MAX) return `Keep the times under ${TIMES_MAX} characters.`;
  if ((l.strengths ?? []).length > MAX_STRENGTHS) return `Pick up to ${MAX_STRENGTHS} strengths.`;
  if ((l.strengths ?? []).some((s) => !STRENGTH_IDS.includes(s))) return "Unknown strength.";
  if (!l.contact?.trim()) return "Add a way to reach you (your Discord name).";
  if (l.contact.trim().length > CONTACT_MAX) return `Keep the contact under ${CONTACT_MAX} characters.`;
  if ((l.note ?? "").length > NOTE_MAX) return `Keep the note under ${NOTE_MAX} characters.`;
  return null;
}

export const isStale = (l, now = Date.now()) => !l.updatedAt || +l.updatedAt < now - STALE_DAYS * 864e5;

// Asking a player about their status (parts/free-agent-status.js): a listing this old is worth
// confirming, and "Not looking" keeps it quiet this long.
export const DUE_DAYS = 14;
export const ASK_AGAIN_DAYS = 30;
// What to ask: "new" (no listing, on no roster), "due" or "hidden" (a listing going or gone
// stale), "listed" (a current one, nothing to ask), "roster" (on a roster that may not stay
// together: asked from the playoffs until the next season starts), or null. onRoster: null when not known.
export function statusPrompt({ listing, onRoster, offseason = false, quietUntil = 0 }, now = Date.now()) {
  if (listing) return isStale(listing, now) ? "hidden" : +listing.updatedAt < now - DUE_DAYS * 864e5 ? "due" : "listed";
  if (quietUntil > now) return null;
  return onRoster === false ? "new" : onRoster && offseason ? "roster" : null;
}
// A stack's positions are the ones it needs, so changing to or from one takes the whole form.
export const canSwitch = (from, to) => from !== "stack" && to !== "stack";

// What the board shows: fresh listings narrowed by the filters, sorted.
// f: { status, pos, div, q, sort: "recent" | "rating" | "place" }. season: the season file's players.
export function boardRows(listings, season = {}, f = {}, now = Date.now()) {
  const q = (f.q ?? "").trim().toLowerCase();
  const rows = listings.filter((l) => !isStale(l, now)).map((l) => ({ ...l, last: season[String(l.account)] ?? null }))
    .filter((r) => !f.status || r.status === f.status)
    .filter((r) => !f.pos || r.positions.includes(Number(f.pos)))
    .filter((r) => !f.div || r.divs.includes(f.div))
    .filter((r) => !q || [r.name, r.last?.n, r.last?.t, r.note, ...(r.last?.h ?? [])].some((s) => String(s ?? "").toLowerCase().includes(q)));
  const by = {
    recent: (a, b) => b.updatedAt - a.updatedAt,
    rating: (a, b) => (b.last?.r ?? -1) - (a.last?.r ?? -1) || b.updatedAt - a.updatedAt,
    place: (a, b) => placeScore(a.last) - placeScore(b.last) || b.updatedAt - a.updatedAt,
  };
  return rows.sort(by[f.sort] ?? by.recent);
}
// Lower is better: share of the table above the team (unplaced last).
const placeScore = (last) => (last?.pl && last?.of ? (last.pl - 1) / last.of : 2);

// Counts per status for the filter chips, over fresh listings.
export function statusCounts(listings, now = Date.now()) {
  const out = Object.fromEntries(STATUS_IDS.map((id) => [id, 0]));
  for (const l of listings) if (!isStale(l, now) && out[l.status] != null) out[l.status]++;
  return out;
}

// "1st", "2nd", "11th".
export function ordinal(n) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${s}`;
}

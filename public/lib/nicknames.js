// The name everyone calls a player, shown everywhere in place of their PlayOn name, Steam name and
// site nickname: rosters, games, Wrapped, feed, search, link previews. By MAIN account id (the
// first on their roster; smurf games use it too). Add one when a player keeps renaming. Names they
// go by in game are in aliases.js, so uploads and scrims under those names get this one too.
export const NICKNAMES = {
  19192564: "[REDACTED]", // a league joke
};
export const commonName = id => NICKNAMES[id] ?? null;

// A chosen nickname with no Latin letter or digit (all Japanese, all symbols) is not shown: the
// site falls back to the AD2L name so everyone can read it. Null for those.
export const readableName = n => (n && /[\p{Script=Latin}0-9]/u.test(n) ? n : null);

const chosen = new Map(), loaded = new Set(), steamIds = new Set();
// Every account that has used the site with Steam (the Worker keeps its card), from loadNicknames.
export const steamAccountIds = () => [...steamIds];
let ready = null;
const accountOf = p => p?.player_key ?? p?.key ?? p?.account_id ?? p?.account;
export const nicknameOf = id => NICKNAMES[id] ?? chosen.get(String(id)) ?? null;
export const playerNames = p => [...new Set([nicknameOf(accountOf(p)), p.name, p.inGameName].filter(Boolean))];
export const displayName = p => nicknameOf(accountOf(p)) ?? p.inGameName ?? p.name;
export function setPlayerNickname(id, name) {
  name = readableName(name);
  if ((chosen.get(String(id)) ?? null) === (name ?? null)) return;
  if (name) chosen.set(String(id), name); else chosen.delete(String(id));
  for (const d of loaded) applyNames(d);
  globalThis.dispatchEvent?.(new Event('player-names-change'));
}
// Shared by division pages and search, including signed-out visitors. Retry after an outage.
// Pages wait for these names, so a repeat visit starts from the last copy (kept in this browser)
// and the fresh one updates it behind the page.
const SAVED = 'player-names';
function applySaved() {
  try {
    const saved = Object.entries(JSON.parse(localStorage.getItem(SAVED)) ?? {});
    for (const [id, name] of saved) { steamIds.add(id); setPlayerNickname(id, name); }
    return saved.length > 0;
  } catch { return false; }
}
export function loadNicknames() {
  if (ready) return ready;
  const had = applySaved(), fresh = fetchNicknames();
  return ready ??= had ? Promise.resolve() : fresh;
}
function fetchNicknames() {
  return fetch('https://steam-auth.ad2lstats.workers.dev/cosmetics/appearances')
    .then(r => { if (!r.ok) throw new Error('Player names unavailable.'); return r.json(); })
    .then(data => { for (const [id, appearance] of Object.entries(data)) { steamIds.add(id); setPlayerNickname(id, appearance.nickname); }
      try { localStorage.setItem(SAVED, JSON.stringify(Object.fromEntries(Object.entries(data).map(([id, a]) => [id, a.nickname ?? null])))); } catch { /* not remembered */ } })
    .catch(() => { ready = null; });
}
function applyNames(d) {
  const players = [...(d.teams ?? []).flatMap(t => t.players ?? []), ...(d.games ?? []).flatMap(g => g.players ?? [])];
  for (const p of players) {
    p.inGameName ??= p.name;
    // A name change must never change a name-based scrim player's identity or route.
    if (p.player_key == null && p.account_id == null && p.name) p.player_key = p.inGameName.trim().toLowerCase();
    p.name = displayName(p);
  }
  return d;
}

// A division data file with the nicknames in: roster players and players in games. In place.
export function withNicknames(d) {
  loaded.add(d);
  return applyNames(d);
}

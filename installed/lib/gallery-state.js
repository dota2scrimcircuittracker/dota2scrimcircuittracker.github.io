// Drafts and revealed items belong to one account in this tab. Keep an in-memory
// fallback on browsers that refuse session storage. Never store checkout intent.
const cache = new Map();
export function cardSession(account, section, preview = false) {
  const key = `ad2l:cards:${preview ? "preview:" : ""}${account}:${section}`;
  return {
    read() {
      if (account == null) return null;
      try { return JSON.parse(cache.get(key) ?? sessionStorage.getItem(key)); }
      catch { return null; }
    },
    write(value) {
      if (account == null) return;
      const json = JSON.stringify(value);
      cache.set(key, json);
      try { sessionStorage.setItem(key, json); } catch { /* in memory only */ }
    },
    clear() {
      cache.delete(key);
      try { sessionStorage.removeItem(key); } catch { /* in memory only */ }
    },
  };
}

export function packType(query, last) {
  const choice = query.get("pack");
  if (choice === "player" || choice === "normal") return choice;
  return last === "player" ? "player" : "normal";
}

// Never apply a stale lineup to another night or to a newer save from elsewhere.
export function lineupDraft(draft, savedAt, builds) {
  if (!draft || draft.savedAt !== savedAt || !Array.isArray(draft.picks) || draft.picks.length !== 5) return null;
  const players = draft.picks.filter((p) => p != null);
  if (new Set(players).size !== players.length || !players.every((p) => Number.isInteger(p) && builds[p])) return null;
  return {
    picks: draft.picks,
    captain: players.includes(draft.captain) ? draft.captain : null,
    slot: [1, 2, 3, 4, 5].includes(draft.slot) ? draft.slot : 1,
  };
}

// Weeks are Monday at local midnight (core.weekStart). Share the calendar day,
// not a UTC timestamp which changes when the reader is in a different zone.
export function weekKey(value) {
  const d = new Date(value);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const seriesKey = (game) => String(game.series_id ?? `game-${game.id}`);

// A rescheduled series wins over its old week. Offsets in old URLs are still
// accepted, but the next link the visitor shares will use a calendar date.
export function contentWeek(weeks, games, weekOf, params, offset = 0) {
  const id = params.get("series");
  const game = id && games.find((m) => seriesKey(m) === id);
  const date = params.get("week");
  const chosen = game ? weeks.indexOf(weekOf(game)) : weeks.findIndex((w) => weekKey(w) === date);
  if (chosen >= 0) return chosen;
  return date || id || !Number.isInteger(offset) ? 0 : Math.min(Math.max(0, offset), weeks.length - 1);
}

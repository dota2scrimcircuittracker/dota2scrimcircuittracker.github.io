// The Players and Game pages share one sheet. Load it once on the first
// compact view, independently of the app shell and its other page styles.
export function useCompactStats() {
  if (!document.documentElement.classList.contains("app-mode") || !matchMedia("(max-width: 900px)").matches) return false;
  if (!document.querySelector('link[data-compact-stats]')) {
    const link = document.createElement("link");
    link.dataset.compactStats = "";
    link.rel = "stylesheet";
    link.href = new URL("../app-stats.css", import.meta.url).href;
    document.head.append(link);
  }
  return true;
}

export const heroStat = (key) => key === "heroes" || key === "pub_heroes";
export const textStat = (key) => key === "name" || key === "team" || heroStat(key);
// Names, teams and games already have a column. Keep win rate alongside them.
export const comparisonStat = (key) => ["name", "team", "games"].includes(key) ? "win_rate" : key;

// The strips in Details are ordered by games played. Compare the same first
// hero shown there, even when the player's alphabetically first hero differs.
export function statValue(row, key) {
  if (key === "heroes") return row.hero_list?.[0]?.hero;
  if (key === "pub_heroes") return row.pub_list?.[0]?.hero;
  return row[key];
}

export function sortedPlayers(rows, { key, asc, standins }) {
  const text = textStat(key);
  return rows.filter((r) => !standins || r.standin || r.standin_games).sort((a, b) => {
    const x = statValue(a, key), y = statValue(b, key);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return (asc ? 1 : -1) * (text ? x.localeCompare(y) : x - y);
  });
}

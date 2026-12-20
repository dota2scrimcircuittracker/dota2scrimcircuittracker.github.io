import { app, esc, navigate, SOURCES, tabInUrl } from "../core.js";

// Keep the heading's Players / Heroes switch. Add an explicit, changeable
// scope next to it instead of sending readers back through the league picker.
export function mountStatsScope(src, section) {
  if (!document.documentElement.classList.contains("app-mode") || !src.ad2l) return;
  const header = app.querySelector(".page-head");
  if (!header) return;
  const options = Object.values(SOURCES).filter((x) => x.ad2l);
  const groups = [
    ["Divisions", options.filter((x) => !x.past).sort((a, b) => Number(!!b.all) - Number(!!a.all))],
    ["Minis", options.filter((x) => x.mini).reverse()],
    ["Past seasons", options.filter((x) => x.past && !x.mini).reverse()],
  ];
  const row = document.createElement("div");
  row.className = "stats-scope";
  row.innerHTML = `<label>League<select aria-label="Stats league">${groups.map(([label, sources]) =>
    `<optgroup label="${label}">${sources.map((s) =>
      `<option value="${s.root}"${s.root === src.root ? " selected" : ""}>${esc(s.division)}${s.view ? " · " + s.view.toUpperCase() : ""}</option>`
    ).join("")}</optgroup>`
  ).join("")}</select></label>
    <details><summary>Build</summary>
      <a href="${src.root}/search?table=${section === "heroes" ? "hero" : "player"}">Table builder</a>
      <a href="${src.root}/search?card=${section === "heroes" ? "hero" : "player"}">Wrapped card builder</a>
    </details>`;
  row.querySelector("select").onchange = (e) => {
    const tab = tabInUrl();
    // Keep a chosen metric while comparing leagues. Page and expanded
    // rows belong to the old field and are restored there on Back.
    const prev = history.state?.playersStats;
    const state = tab === "stats" && prev ? { playersStats: { key: prev.key, asc: prev.asc, standins: prev.standins } } : {};
    navigate(`${e.target.value}/${section}${tab ? "?tab=" + encodeURIComponent(tab) : ""}`, { state });
  };
  header.after(row);
}

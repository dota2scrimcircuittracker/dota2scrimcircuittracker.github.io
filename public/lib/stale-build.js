// A tab left open through a deploy still has the old build's scripts. The next page it opens
// downloads the new build's code, which can ask the old scripts for something they don't have.
// Reload then: the fresh index.html names the new build's scripts (scripts/deploy/version-scripts.js).

// The browser's words for "that script has no such export": Chrome and Edge, Firefox, Safari.
const MISSING = /does(?:n't| not) provide an export|importing binding name .* not found/i;
export const isStaleBuild = (e) => e instanceof SyntaxError && MISSING.test(e.message);

const KEY = "stale-reload", WAIT = 60_000;
// For a page load's .catch(). At most one reload a minute, so a real bug shows its error instead of looping.
export function reloadIfStale(e, { store = () => sessionStorage, now = Date.now(), reload = () => location.reload() } = {}) {
  if (!isStaleBuild(e)) throw e;
  let last;
  try { last = Number(store().getItem(KEY)); store().setItem(KEY, String(now)); } catch { throw e; } // storage blocked: can't tell a loop
  if (now - last < WAIT) throw e;
  reload();
  return new Promise(() => {}); // the page is going away
}

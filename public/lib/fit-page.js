// Pages that run just past the bottom of the window shrink to fit it, so the footer shows and there's
// nothing to scroll (style.css, "Fit the window"). Longer pages scroll as usual. Everything under the
// page's title scales, the title doesn't, so it holds still from tab to tab; in the Gallery only the
// card grid does ([data-page-fit]). Desktop only: phones always scroll.

export const FIT = { over: 0.25, min: 0.75 }; // how far past the window (of its height), and the smallest scale

// The largest scale from FIT.min to 1 whose page height fits `room`, or 1 when none does or the page is
// too long to try. heightAt(scale) lays the page out at that scale and returns its height.
export function fitScale(heightAt, room, { over, min } = FIT) {
  const full = heightAt(1);
  if (full <= room || full > room * (1 + over)) return 1;
  if (heightAt(min) > room) return 1;
  let lo = min, hi = 1; // lo always fits
  while (hi - lo > 0.01) {
    const mid = (lo + hi) / 2;
    if (heightAt(mid) <= room) lo = mid; else hi = mid;
  }
  return Math.floor(lo * 1000) / 1000;
}

export function watchFit(app, foot) {
  if (!("ResizeObserver" in window) || !CSS.supports("zoom", "0.9")) return;
  const wide = matchMedia("(min-width: 1001px)"), root = document.documentElement;
  let scale = 1, queued = false, inset = false, spread = true, view = "";
  // inset: the content keeps its shape and narrows with the scale, instead of spreading back out to
  // the full width. Cards and pictures that fill the width only get shorter that way.
  const set = (s) => {
    app.classList.toggle("fit-inset", inset && s !== 1);
    if (s === 1) { app.classList.remove("fit"); app.style.removeProperty("--page-fit"); }
    else { app.style.setProperty("--page-fit", s); app.classList.add("fit"); }
  };
  // The footer's bottom, not scrollHeight: that is never less than the window.
  const height = (s) => { set(s); return Math.ceil(foot.getBoundingClientRect().bottom + scrollY); };
  const run = () => {
    queued = false;
    const y = scrollY, room = root.clientHeight, now = `${location.href} ${innerWidth} ${innerHeight}`;
    if (now !== view) { view = now; spread = true; }
    // Outgrew the fit it had: a table given more width switches to roomier rows (core.js refit), which
    // no longer fit, so it would go back and forth. Inset keeps the layout width, so nothing inside moves.
    else if (scale < 1 && !inset && height(scale) > room) spread = false;
    // The card editor and recycling drag things around by the pixel: they stay at full size.
    const skip = !wide.matches || app.querySelector(".card-editor, [data-bin]");
    let next = 1;
    if (!skip && spread) { inset = false; next = fitScale(height, room); }
    if (!skip && next === 1) { inset = true; next = fitScale(height, room); }
    set(scale = next);
    if (scrollY !== y) scrollTo({ top: y, behavior: "instant" });
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  const ro = new ResizeObserver(queue);
  ro.observe(app);
  ro.observe(foot);
  // The content can change height while the page (stretched to the window) doesn't: watch its parts.
  const parts = () => { for (const el of app.children) ro.observe(el); queue(); };
  new MutationObserver(parts).observe(app, { childList: true });
  addEventListener("resize", queue);
  parts();
}

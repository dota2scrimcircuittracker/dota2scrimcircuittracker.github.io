// Performance mode (settings cog). html.perf runs every CSS animation straight to its end (style.css,
// "Performance mode") and stops the canvas effects (lib/card-fx.js, lib/border-smoke.js), so a page at
// rest costs the browser nothing. Looping backgrounds hold still, fade-ins show at once, and code that
// waits for an animation's end still gets it.
//
// Saved like the theme, in localStorage "perfMode": "1" on and "0" off are the visitor's own choice;
// "auto" is the lag check below turning it on. index.html applies it before the first paint.
// The lag check runs only while nothing is saved: once the visitor picks, it never switches for them.
//
// On the Arcana Cup and Customize tabs it's lifted on computers (liftPerf): cards are judged on how they
// move, and whoever edits one has to see it.

export const PERF_KEY = "perfMode";
const root = () => document.documentElement;
export const perfOn = () => root().classList.contains("perf");
// Any code that animates by itself asks this: performance mode or the system's reduced motion.
export const calmMotion = () => perfOn() || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);

// The setting itself, which stays on while a tab lifts it: wanted is the setting, html.perf is what runs now.
let wanted = typeof document !== "undefined" && perfOn(), lifted = false, stopped = false;
export const perfWanted = () => wanted;
function apply(saved = null) {
  root().classList.toggle("perf", wanted && !lifted);
  root().classList.toggle("perf-lifted", wanted && lifted); // holds the page's own backdrop still (style.css)
  dispatchEvent(new CustomEvent("perfmode", { detail: { on: wanted, saved } }));
}
export function setPerfMode(on, saved = on ? "1" : "0") {
  wanted = on;
  if (on && lifted) { lifted = false; stopped = true; } // turned on while a tab had it lifted: it stops there too, until they leave
  try { localStorage.setItem(PERF_KEY, saved); } catch { /* not remembered */ }
  apply(saved);
}
// Another tab changed the setting (app.js): follow it without saving it again.
export function followPerfMode(on) { wanted = on; apply(); }
// Lifts performance mode while an Arcana Cup or Customize tab is on the page, on a computer (a mouse, not a touch
// screen). parts/collection.js calls it on every tab drawn and when its dialog closes; a page change
// (app.js route) ends it with false. Reduced motion still applies.
const desktop = () => typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches;
export function liftPerf(on = !!document.querySelector('[data-collection-view="cup"], [data-collection-view="customize"]')) {
  if (!on) stopped = false;
  const next = on && !stopped && desktop();
  if (next === lifted) return;
  lifted = next;
  if (wanted) apply();
}
const savedChoice = () => { try { return localStorage.getItem(PERF_KEY); } catch { return "0"; } };

// When is the site lagging? Two signals, either one is enough:
// - frames: two 2-second windows in a row whose middle frame took over 40 ms (under 25 fps) while
//   something animates. Firefox slows its frames when it can't keep up drawing the page.
// - clicks and hovers: 3 that waited over 200 ms to be handled within 30 s, not counting the 2 s after
//   a page change (building a page is meant to take a moment).
export const LAG = { slowFrame: 40, windows: 2, inputDelay: 200, inputs: 3, inputSpan: 30000, quietAfterRoute: 2000 };
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
export function lagJudge(cfg = LAG) {
  let slow = 0, waits = [];
  return {
    // One window's frame intervals (ms). True once enough windows in a row were slow.
    frames(intervals) {
      if (intervals.length < 5) { slow = 0; return false; }
      slow = median(intervals) > cfg.slowFrame ? slow + 1 : 0;
      return slow >= cfg.windows;
    },
    // One input's wait (ms) at time `at`; routedAt = when the page last changed.
    input(wait, at, routedAt = -Infinity) {
      if (wait < cfg.inputDelay || at - routedAt < cfg.quietAfterRoute) return false;
      waits = waits.filter((t) => at - t < cfg.inputSpan);
      waits.push(at);
      return waits.length >= cfg.inputs;
    },
  };
}

// Is anything moving on the page? Only then can pausing help.
const animating = () => (document.getAnimations?.() ?? []).some((a) => a.playState === "running") || !!document.querySelector("canvas[data-fx], canvas.smoke-canvas");

// Frame intervals for `ms`, or null if the tab was hidden at any point (hidden tabs barely draw).
const sampleFrames = (ms) => new Promise((done) => {
  if (document.hidden) return done(null);
  const out = []; let last = 0; const end = performance.now() + ms;
  const tick = (t) => {
    if (document.hidden) return done(null);
    if (last) out.push(t - last);
    last = t;
    if (t < end) requestAnimationFrame(tick); else done(out);
  };
  requestAnimationFrame(tick);
});

let notice = null;
function showNotice() {
  if (notice) return;
  notice = document.createElement("div");
  notice.className = "tour-invite perf-notice";
  notice.setAttribute("role", "status");
  notice.innerHTML = `<b>Performance mode is on</b>
    <span>The site was running slowly in this browser, so its animations are paused. You can change this any time under Settings (the cog).</span>
    <div class="tour-btns"><button type="button" class="tour-btn perf-undo">Turn it off</button><button type="button" class="tour-btn tour-primary perf-keep">Keep it on</button></div>`;
  const close = () => { notice?.remove(); notice = null; };
  notice.querySelector(".perf-keep").onclick = () => { setPerfMode(true); close(); };
  notice.querySelector(".perf-undo").onclick = () => { setPerfMode(false); close(); };
  document.body.append(notice);
}

// Starts the lag check (app.js). Samples frames 5 s after each page change and every 60 s, only while
// the tab is in front and something animates, and listens for slow clicks and hovers.
export function watchLag() {
  if (savedChoice() != null) return;
  const judge = lagJudge();
  let routedAt = performance.now(), timer = 0, observer = null, done = false;
  const trip = () => {
    if (done || lifted) return;
    done = true; clearTimeout(timer); observer?.disconnect();
    if (savedChoice() != null) return; // chosen in another tab meanwhile
    setPerfMode(true, "auto");
    showNotice();
  };
  const check = async () => {
    timer = 0;
    if (done || perfOn()) return;
    if (lifted) { timer = setTimeout(check, 60000); return; } // turning it on would change nothing here
    judge.frames([]); // windows a minute apart aren't "in a row"
    for (let i = 0; i < LAG.windows; i++) {
      if (!animating()) break;
      const frames = await sampleFrames(2000);
      if (done) return;
      if (frames && judge.frames(frames)) return trip();
    }
    timer = setTimeout(check, 60000);
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(check, 5000); };
  addEventListener("hashchange", () => { routedAt = performance.now(); soon(); });
  addEventListener("perfmode", () => { done = true; clearTimeout(timer); observer?.disconnect(); });
  soon();
  try {
    observer = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (!lifted && judge.input(e.processingStart - e.startTime, e.startTime, routedAt)) return trip();
      }
    });
    observer.observe({ type: "event", durationThreshold: 104 });
  } catch { /* no Event Timing in this browser: frames alone */ }
}

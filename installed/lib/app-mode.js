// The site opened from the home screen (manifest.json, display: standalone) has no browser bar:
// no Back, no reload, no address. html.app-mode then adds what's missing: a Back button in the
// header, pull down at the top to reload, and Reload in the settings cog. Notch, status bar and
// home bar spacing: style.css "installed app".
// Not installed: a Download app button (footer and settings cog) opens the browser's install
// dialog, or says how. In iPhone Safari a one-time card also shows how, since Safari never offers it.

import { countEvent } from "./visits.js";

// Opened from the home screen: iPhone's own flag, or the manifest's display mode elsewhere.
export const isAppMode = (w = globalThis) =>
  w.navigator?.standalone === true || !!w.matchMedia?.("(display-mode: standalone)").matches;

// iPhone, iPod or iPad. An iPad asking for desktop sites calls itself a Mac with a touch screen.
export const isIos = ({ ua = "", platform = "", touchPoints = 0 } = {}) =>
  /iPhone|iPad|iPod/.test(ua) || (platform === "MacIntel" && touchPoints > 1);

// Safari itself: other iPhone browsers and apps' built-in browsers (Discord, Google) name
// themselves, or leave out "Safari/". Their menus differ, so the card's steps would be wrong.
export const isIosSafari = (env = {}) =>
  isIos(env) && /Safari\//.test(env.ua ?? "") && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|DuckDuckGo|YaBrowser/.test(env.ua ?? "");

// The add-to-home-screen card: iPhone Safari, not installed, never dismissed, and from the
// visitor's second visit (one-off visitors from a shared link don't get it).
export const wantsInstallHint = ({ iosSafari, appMode, dismissed, visits }) =>
  iosSafari && !appMode && !dismissed && visits >= 2;

// The home page: no Back button there.
export const atHome = (route, home = null) => home ? String(route ?? "").replace(/\?.*$/, "").replace(/\/$/, "") === home : /^#?\/?(ad2l\/?)?$/.test(route ?? "");
// The app's home page: the Feed, with stories on top (parts/app-home.js).
const HOME = "#/gallery/feed";

// Pull to reload: how far the finger has to travel, and the indicator's travel for a pull.
export const PULL_READY = 120;
export const pullOffset = (dy) => Math.max(0, Math.min(dy * 0.5, 80));

const HINT_KEY = "app-hint-done", VISITS_KEY = "app-hint-visits";

// GoatCounter events (lib/visits.js countEvent), shown in the App section of Fav's /stats page.
export const APP_EVENTS = {
  installed: "app-installed", // first launch from the home screen, once per install
  open: "app-open", // each launch from the home screen
  tap: "app-download-tap", // Download app pressed
  accepted: "app-download-accepted", // the browser's install dialog: Install
  dismissed: "app-download-dismissed", // the browser's install dialog: Cancel
};
const INSTALL_COUNTED = "app-install-counted", OPEN_COUNTED = "app-open-counted";

// An install counts on its first launch from the home screen, on every phone (iPhone never says
// "installed"). The flag lives in the installed app's own storage. A launch counts once per
// session: brought back from the background, it isn't a new open.
export function launchEvents({ installCounted, openCounted }) {
  return [!installCounted && APP_EVENTS.installed, !openCounted && APP_EVENTS.open].filter(Boolean);
}
// For Fav's /stats page: the app's events from GoatCounter's rows ({ path, count, stats }), in
// APP_EVENTS order, with a zero row for any not counted yet. GoatCounter may keep an event's
// name with or without a leading slash.
const APP_LABELS = { installed: "Installs", open: "App opens", tap: "Download app taps", accepted: "Install dialog: installed", dismissed: "Install dialog: cancelled" };
export function appRows(paths) {
  const byName = new Map(paths.map((p) => [String(p.path).replace(/^\//, ""), p]));
  return Object.entries(APP_EVENTS).map(([key, name]) => {
    const p = byName.get(name);
    return { key, name, label: APP_LABELS[key], count: p?.count ?? 0, max: p?.max ?? 0, stats: p?.stats ?? [] };
  });
}
function countLaunch() {
  let openCounted = true;
  try { openCounted = !!sessionStorage.getItem(OPEN_COUNTED); sessionStorage.setItem(OPEN_COUNTED, "1"); } catch { /* storage blocked: don't count */ }
  for (const e of launchEvents({ installCounted: !!store.get(INSTALL_COUNTED), openCounted })) countEvent(e);
  store.set(INSTALL_COUNTED, "1");
}
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* not remembered */ } },
};

// A visit is a browser tab: counted once per tab, kept across visits.
function countHintVisit() {
  let n = Number(store.get(VISITS_KEY)) || 0;
  try {
    if (!sessionStorage.getItem(VISITS_KEY)) { sessionStorage.setItem(VISITS_KEY, "1"); store.set(VISITS_KEY, String(++n)); }
  } catch { /* storage blocked: no count, no card */ }
  return n;
}

const BACK_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5 8 12l7 7"/></svg>`;
const RELOAD_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>`;

// Back: the previous page in this app. With nothing before it (the app was opened on this page),
// back does nothing in an installed app, so go home instead.
function mountBack({ here, go }) {
  const top = document.querySelector("header.top"), brand = top?.querySelector(".brand");
  if (!brand) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "app-back";
  btn.setAttribute("aria-label", "Back");
  btn.title = "Back";
  btn.innerHTML = BACK_ICON;
  btn.onclick = () => {
    if (document.querySelector("dialog[open]")) { document.querySelector("dialog[open]").requestClose?.(); return; }
    if (!history.state?.from && history.length <= 1) { go(HOME); return; }
    const at = location.href;
    history.back();
    setTimeout(() => { if (location.href === at) go(HOME); }, 350);
  };
  brand.before(btn);
  const sync = () => document.documentElement.classList.toggle("at-home", atHome(here()) || (atHome(here(), HOME) && !new URLSearchParams(location.search).has("post") && !new URLSearchParams(location.search).has("compose")));
  window.addEventListener("hashchange", sync);
  window.addEventListener("popstate", sync);
  sync();
}

// Reload in the settings cog, for when a pull isn't handy.
function mountReloadSetting() {
  const pop = document.getElementById("settings-pop");
  if (!pop) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "settings-row app-reload";
  const network = () => {
    btn.disabled = !navigator.onLine;
    btn.innerHTML = RELOAD_ICON + (btn.disabled ? " Reconnect to reload" : " Reload");
  };
  addEventListener("online", network);
  addEventListener("offline", network);
  network();
  btn.onclick = () => location.reload();
  pop.querySelector(".menu-label")?.after(btn);
}

// Is something under the finger scrolled down, or meant for dragging? Then a pull is that, not a reload.
function busyTarget(el) {
  if (el.closest?.(".app-sheet, .story-view, dialog, input, textarea, select, canvas, [draggable='true'], .cards-reorderable, .side-panel, .fb-catch, .vs-root, [data-no-pull]")) return true;
  for (let n = el; n && n !== document.body; n = n.parentElement) if (n.scrollTop > 0) return true;
  return !!document.querySelector("dialog[open], .story-view, .app-sheet, .app-editor, [role=dialog][aria-modal=true]:not([hidden])");
}

// Pull down at the top of the page to reload, as in an app.
function mountPull() {
  const ind = document.createElement("div");
  ind.className = "app-pull";
  ind.setAttribute("aria-hidden", "true");
  ind.innerHTML = RELOAD_ICON;
  document.body.append(ind);
  let x0 = 0, y0 = null, ready = false;
  const reset = () => { y0 = null; ready = false; ind.classList.remove("on", "ready"); ind.style.removeProperty("--pull"); ind.style.removeProperty("--turn"); };
  addEventListener("touchstart", (e) => {
    reset();
    if (scrollY > 0 || e.touches.length !== 1 || busyTarget(e.target)) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  addEventListener("touchmove", (e) => {
    if (y0 == null) return;
    const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    // Sideways (a table or card strip), upward, or the page has moved: not a pull.
    if (dy <= 0 || Math.abs(dx) > dy) return reset();
    if (scrollY > 0) return;
    ready = dy >= PULL_READY;
    ind.classList.add("on");
    ind.classList.toggle("ready", ready);
    ind.style.setProperty("--pull", `${pullOffset(dy)}px`);
    ind.style.setProperty("--turn", `${Math.min(dy / PULL_READY, 1) * 270}deg`);
  }, { passive: true });
  const end = () => {
    if (!ready || document.querySelector("dialog[open], .story-view, .app-sheet")) return reset();
    if (!navigator.onLine) {
      dispatchEvent(new Event("app-offline-refresh"));
      return reset();
    }
    ind.classList.add("spin");
    location.reload();
  };
  addEventListener("touchend", end, { passive: true });
  addEventListener("touchcancel", reset, { passive: true });
}

// How to install, by browser: iPhone Safari's Share menu, or the browser menu elsewhere.
export const installSteps = ({ ios }) => ios
  ? `In Safari's Share menu, tap <b class="app-step">Add to Home Screen</b>. AD2L Stats then opens from your home screen, full screen like an app.`
  : `Open your browser's menu (<b class="app-step">⋮</b>) and tap <b class="app-step">Install app</b> or <b class="app-step">Add to Home screen</b>.`;

// The how-to card. remember: "Got it" stops the automatic one from showing again.
let card = null;
function showHowTo(env, { remember = false } = {}) {
  card?.remove();
  card = document.createElement("div");
  card.className = "tour-invite cup-notice app-hint";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Get the app");
  card.innerHTML = `<b>Get the app</b>
    <span>${installSteps({ ios: isIos(env) })}</span>
    <div class="tour-btns"><button type="button" class="tour-btn tour-primary">Got it</button></div>`;
  card.querySelector("button").onclick = () => { if (remember) store.set(HINT_KEY, "1"); card?.remove(); card = null; };
  document.body.append(card);
}

// The add-to-home-screen card, once, after the first page and clear of the site's other notices.
function mountInstallHint(env) {
  const wait = Date.now() + 20000;
  const tick = () => {
    if (store.get(HINT_KEY) || card) return;
    const busy = document.querySelector(".tour-invite, .notice-stack > *") || document.body.matches(".touring, .tour-pick");
    if (busy || Date.now() < wait) return void setTimeout(tick, 3000);
    showHowTo(env, { remember: true });
  };
  setTimeout(tick, 3000);
}

// Chrome and Edge (Android, computers) offer their own install dialog: held here until the
// Download app button asks for it. Listening from the start, since it can come before the button.
let installPrompt = null;
if (typeof addEventListener === "function") {
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; });
  addEventListener("appinstalled", () => { installPrompt = null; document.querySelectorAll(".app-get").forEach((b) => b.remove()); card?.remove(); card = null; });
}

const GET_ICON = `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>`;

// Download app: in the footer and the settings cog. The browser's install dialog where it has
// one; otherwise the how-to card.
function mountDownload(env) {
  const get = async () => {
    countEvent(APP_EVENTS.tap);
    if (!installPrompt) return showHowTo(env);
    const p = installPrompt;
    installPrompt = null;
    await p.prompt();
    const { outcome } = await p.userChoice.catch(() => ({}));
    if (outcome) countEvent(outcome === "accepted" ? APP_EVENTS.accepted : APP_EVENTS.dismissed);
  };
  const foot = document.querySelector(".foot-links");
  if (foot) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "app-get";
    b.title = "Install AD2L Stats on this device";
    b.innerHTML = `${GET_ICON}<span>Download app</span>`;
    b.onclick = get;
    foot.prepend(b);
  }
  const pop = document.getElementById("settings-pop");
  if (pop) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "settings-row app-get";
    b.innerHTML = `${GET_ICON} Download app`;
    b.onclick = get;
    pop.querySelector(".menu-label")?.after(b);
  }
}

// iPhone zooms the page into a text field whose text is under 16px, and stays zoomed. A viewport
// cap stops that; iPhone still lets people pinch to zoom (Android wouldn't, so iPhone only).
function stopFocusZoom() {
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp && !/maximum-scale/.test(vp.content)) vp.content += ", maximum-scale=1";
}

// Private preview (Fav, 2026-12-18: testing the install on a phone before it's public): the site
// is installable only with ?app-preview=<key> anywhere in the address, or on the dev server.
// The key is remembered on this browser, so the installed app (which opens at /) keeps it. Only
// the key's SHA-256 is here. Not security: it only keeps the install off for everyone else.
const PREVIEW_HASH = "b4fa23bfdc7d96751510e91b9da323754137b52a4914e597d695f90838e3d23b";
const PREVIEW_STORE = "app-preview";
const isLocal = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
export const previewKeyIn = (href) => { const m = /[?&]app-preview=([^&#]+)/.exec(href ?? ""); return m ? decodeURIComponent(m[1]) : null; };
async function previewOk() {
  try {
    const fromLink = previewKeyIn(location.href);
    if (fromLink) store.set(PREVIEW_STORE, fromLink);
    const key = store.get(PREVIEW_STORE);
    if (!key || !crypto?.subtle) return false;
    const hex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (hex === PREVIEW_HASH) return true;
    localStorage.removeItem(PREVIEW_STORE);
  } catch { /* storage or crypto blocked */ }
  return false;
}

// The manifest and iPhone's home-screen tags: what makes the site installable.
function addInstallTags() {
  if (document.querySelector('link[rel="manifest"]')) return;
  const tag = (name, attrs) => { const el = document.createElement(name); Object.assign(el, attrs); document.head.append(el); };
  tag("link", { rel: "manifest", href: "manifest.json" });
  tag("link", { rel: "apple-touch-icon", href: "img/app/apple-touch-icon.png" });
  tag("meta", { name: "apple-mobile-web-app-title", content: "AD2L Stats" });
  // A solid black status bar, so the page (and its sticky bars) start below it.
  tag("meta", { name: "apple-mobile-web-app-status-bar-style", content: "black" });
}

// here() is the current "#/..." route; go(href) navigates in-app.
export async function initAppMode({ here, go }) {
  const env = { ua: navigator.userAgent, platform: navigator.platform, touchPoints: navigator.maxTouchPoints };
  if (isIos(env)) stopFocusZoom();
  // Installed: it was installed from the preview, so the app's parts go on at once.
  // ?app-mode=1 on localhost tries the installed app in a browser tab, until the tab closes.
  if (isLocal() && /[?&]app-mode=1/.test(location.search)) sessionStorage.setItem("app-mode-test", "1");
  if (isAppMode() || (isLocal() && sessionStorage.getItem("app-mode-test"))) {
    document.documentElement.classList.add("app-mode");
    // Keep the phone layouts out of ordinary browser sessions.
    document.getElementById("search-pop")?.setAttribute("aria-label", "Heroes, players and teams");
    for (const area of ["hubs", "base", "gallery", "feed", "packs", "pages", "shell", "results"]) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = new URL(`../app-${area}.css`, import.meta.url).href;
      document.head.append(link);
    }
    // Opened at the hub (the installed app starts at /): go to the Feed now, before app.js draws the
    // first page, so the hub doesn't flash up first. This runs before route(); app-home.js loads later.
    if (atHome(here())) history.replaceState(history.state, "", `${location.pathname}${location.search}${HOME}`);
    addInstallTags();
    countLaunch();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/app-sw.js", { scope: "/" }).catch(() => {});
    mountBack({ here, go });
    mountReloadSetting();
    mountPull();
    import("../parts/app-home.js").then((m) => m.mountAppHome({ here, go })).catch((e) => console.warn("app home unavailable", e));
    return;
  }
  if (!isLocal() && !(await previewOk())) return;
  addInstallTags();
  const visits = countHintVisit();
  mountDownload(env);
  if (wantsInstallHint({ iosSafari: isIosSafari(env), appMode: false, dismissed: !!store.get(HINT_KEY), visits })) mountInstallHint(env);
}

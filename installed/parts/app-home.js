import { showLayer } from "../lib/app-layer.js";
import { destination, postLink } from "../lib/app-routes.js";
import { visitGuard } from "../lib/visit.js";
import { startSteamSignIn } from "./me.js";
// The installed app's home (lib/app-mode.js turns it on): a bottom tab bar of icons, a stories row
// at the top of the Feed, and a full-screen story viewer. Stories come from lib/app-stories.js:
// the latest league night's series and best games, and new card designs from the Feed.
// Styles: style.css "App home".
import { navigate, esc, SOURCES, allLoad, gameLeague, playerHref, dur, myTeam, divData } from "../core.js";
import { matchDay, whenLabel } from "../lib/app-matchday.js";
import { readableName, commonName } from "../lib/nicknames.js";
import { heroImg } from "../lib/hero-meta.js";
import { teamLogoHtml } from "../lib/team-logos.js";
import { feedPosts, collectionState, collectionAction } from "../lib/cosmetics.js";
import { noticeId, visibleNotices, unreadNotices, isBlocked } from "../lib/feed.js";
import { title as noticeTitle } from "./feed-notice.js";
import { pushState, turnOnPush, turnOffPush } from "./app-push.js";
import { APP_TABS, tabOf, latestNight, seriesStories, performanceStories, cardStories, orderBySeen } from "../lib/app-stories.js";

const ICONS = {
  home: '<path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  leagues: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4v3h-4z"/>',
  stats: '<path d="M5 20V11M10 20V5M15 20v-7M20 20V8"/>',
  create: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
  me: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
};
const icon = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[id]}</svg>`;

const SEEN_KEY = "app-stories-seen";
const seenSet = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]")); } catch { return new Set(); } };
const markSeen = (id) => {
  const s = [...seenSet().add(id)].slice(-300);
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch { /* no storage */ }
};
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 60 ? `${Math.max(m, 1)}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};
// The hero's full render (a cut-out, large), from the same CDN as its icon.
const heroRender = (name) => heroImg(name)?.replace(/images\/dota_react\/heroes\/([^/]+)\.png$/, "videos/dota_react/heroes/renders/$1.png") ?? null;
const initials = (name) => String(name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

// ---------- Tab bar ----------

function openSheet({ title, items, here }) {
  if (document.querySelector(".app-sheet[open]")) return;
  const sheet = document.createElement("dialog");
  sheet.className = "app-sheet";
  sheet.setAttribute("aria-label", title);
  const cur = String(here() ?? "").replace(/\?.*$/, "").replace(/\/$/, "");
  function row(x, index) {
    if (x.heading) return `<li class="app-sheet-group">${esc(x.heading)}</li>`;
    const tag = x.href ? "a" : x.run ? "button" : "div";
    const attr = x.href ? `href="${esc(x.href)}"` : x.run ? `type="button" data-sheet-action="${esc(x.action)}"` : "";
    const active = x.current || x.href?.replace(/\/$/, "") === cur;
    return `<li${x.unread ? ' class="app-sheet-unread"' : ""}><${tag} ${attr} data-row="${index}"${active ? ' aria-current="page"' : ""}><span>${esc(x.label)}</span>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</${tag}></li>`;
  }
  sheet.innerHTML = `<div class="app-sheet-back"></div><section class="app-sheet-panel">
    <span class="app-sheet-grip" aria-hidden="true"></span><h2>${esc(title)}</h2>
    <button type="button" class="sheet-close" aria-label="Close">×</button><ul>${items.map(row).join("")}</ul></section>`;
  const close = showLayer(sheet);
  requestAnimationFrame(() => sheet.classList.add("open"));
  sheet.querySelector(".sheet-close").onclick = sheet.querySelector(".app-sheet-back").onclick = close;
  const panel = sheet.querySelector(".app-sheet-panel");
  let y = null;
  panel.addEventListener("touchstart", (e) => { y = panel.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  panel.addEventListener("touchend", (e) => { if (y != null && e.changedTouches[0].clientY - y > 70) close(); y = null; });
  panel.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-row], a[data-row]");
    if (!button || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    const item = items[button.dataset.row];
    close(item.href ? () => navigate(item.href) : item.run);
  });
  return close;
}

function mountTabBar({ here, go }) {
  const bar = document.createElement("nav");
  bar.className = "app-tabs";
  bar.setAttribute("aria-label", "App");
  bar.innerHTML = APP_TABS.map(([id, label, href]) => {
    const tag = href ? "a" : "button";
    return `<${tag} data-app-tab="${id}" ${href ? `href="${href}"` : 'type="button" aria-haspopup="dialog"'} aria-label="${label}">${icon(id)}<span>${label}</span></${tag}>`;
  }).join("");
  document.body.append(bar);
  const lastIn = new Map();
  let mine = null;
  const active = () => here() === mine || here() === "#/privacy" ? "me" : tabOf(here());
  function remember() {
    const on = active();
    if (!on || history.state?.appLayer) return;
    const query = new URLSearchParams(location.search);
    for (const name of ["app-mode", "app-preview", "testShop"]) query.delete(name);
    if (on === "home" && (query.has("compose") || query.has("post"))) return;
    const href = here().split("?")[0] + (query.size ? "?" + query : "");
    const firstVisible = (selector) => [...document.querySelectorAll(selector)].find((p) => p.getBoundingClientRect().bottom > 58);
    const post = on === "home" && firstVisible("#app .feed-post[data-post]");
    const row = on === "stats" && firstVisible("#app [data-stats-row]");
    const postAnchor = post ? { id: post.dataset.post, top: post.getBoundingClientRect().top } : null;
    const statsAnchor = row ? { id: row.dataset.statsRow, top: row.getBoundingClientRect().top } : null;
    const state = { ...history.state, appY: scrollY, postAnchor, statsAnchor };
    history.replaceState(state, "");
    lastIn.set(on, { href, state });
  }
  addEventListener("app-leaving", remember);
  bar.addEventListener("click", (e) => {
    const a = e.target.closest("[data-app-tab]");
    if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const id = a.dataset.appTab;
    if (id === "create") {
      openSheet({ title: "Create", here, items: [
        { label: "New post", sub: "Write something, share media or ask a poll", href: "#/gallery/feed?compose=post" },
        { label: "Highlight a game", sub: "Choose a match and tell the story", href: "#/gallery/feed?compose=game" },
        { label: "Design a card", sub: "Customize your player card", href: "#/gallery/customize" },
      ] });
      return;
    }
    const root = a.getAttribute("href");
    if (id === active()) {
      const params = new URLSearchParams(location.search);
      if (here() !== root || ["post", "compose", "tab", "league", "q"].some((k) => params.has(k))) go(root);
      else window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    } else {
      const last = lastIn.get(id);
      go(last?.href ?? root, { state: last?.state });
    }
  });
  const me = document.getElementById("me");
  const profile = bar.querySelector('[data-app-tab="me"]');
  const badge = document.getElementById("collection-gift");
  function avatar() {
    const src = me?.querySelector(".me-av img")?.getAttribute("src") ?? "";
    const count = badge?.querySelector("span")?.textContent?.trim() || "";
    if (profile.dataset.av !== src) {
      profile.dataset.av = src;
      profile.innerHTML = (src ? `<img class="app-tab-av" src="${esc(src)}" alt="" referrerpolicy="no-referrer">` : icon("me")) + "<span>Me</span>";
    }
    profile.toggleAttribute("data-packs", !!count && count !== "0");
    profile.setAttribute("aria-label", count && count !== "0" ? `Me, ${count} packs` : "Me");
  }
  function sync() {
    const h = here(), on = active(), dest = destination(h);
    for (const a of bar.querySelectorAll("[data-app-tab]")) {
      if (a.dataset.appTab === on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    const html = document.documentElement;
    html.classList.toggle("app-feed", on === "home");
    html.classList.toggle("app-editor", on === "create");
    html.classList.toggle("app-hub-page", h === "#/leagues" || h === "#/me");
    const brand = document.getElementById("home-link");
    brand.href = "#/gallery/feed";
    if (on === "home") {
      document.getElementById("league-name").innerHTML = 'AD2L<b>Home</b>';
      document.getElementById("div-switch").hidden = true;
      document.title = (new URLSearchParams(location.search).has("post") ? "Conversation" : "Home") + " · AD2L";
    }
    if (dest.area === "gallery" && !dest.valid) html.classList.remove("app-editor");
  }
  for (const el of [me, badge]) if (el) new MutationObserver(avatar).observe(el, { childList: true, characterData: true, subtree: true });
  avatar();
  import("./me.js").then((m) => m.myProfileHref()).then((h) => { mine = h; sync(); }).catch(() => {});
  addEventListener("app-rendered", sync);
  addEventListener("hashchange", sync);
  addEventListener("popstate", sync);
  sync();

  // The anchor survives newly arrived posts and changes in story or image height.
  let cancel = () => {};
  addEventListener("app-routing", () => { cancel(); if (!history.state?.appY) window.scrollTo(0, 0); });
  addEventListener("app-rendered", () => {
    cancel();
    const { appY, postAnchor, statsAnchor } = history.state ?? {};
    if (!appY) return;
    const origin = postAnchor ?? statsAnchor;
    const current = visitGuard(), start = Date.now();
    const events = ["touchstart", "pointerdown", "wheel", "keydown"];
    const restore = () => {
      if (!current() || Date.now() - start > 3500) return cancel();
      const attr = postAnchor ? "data-post" : "data-stats-row";
      const anchor = origin && document.querySelector(`#app [${attr}="${CSS.escape(origin.id)}"]`);
      const y = anchor ? scrollY + anchor.getBoundingClientRect().top - origin.top : appY;
      if (Number.isFinite(y) && Math.abs(y - scrollY) > 2) window.scrollTo(0, y);
    };
    const timer = setInterval(restore, 100);
    const stop = () => { clearInterval(timer); events.forEach((event) => removeEventListener(event, stop)); };
    cancel = stop;
    events.forEach((event) => addEventListener(event, stop, { passive: true }));
    restore();
  });
}

// ---------- Notifications ----------
const BELL = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9"><path d="M18.5 10a6.5 6.5 0 0 0-13 0c0 4-2.5 5.2-2.5 7h18c0-1.8-2.5-3-2.5-7ZM10 20a2.2 2.2 0 0 0 4 0M12 2v1"/></svg>';
const agoShort = (at) => {
  const m = Math.max(0, Math.round((Date.now() - at) / 6e4));
  return m < 60 ? `${m || 1}m` : m < 1440 ? `${Math.round(m / 60)}h` : m < 10080 ? `${Math.round(m / 1440)}d` : new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};
// A short line over the tab bar, for what a tap did.
function toast(text) {
  document.querySelector(".app-toast")?.remove();
  const t = document.createElement("p");
  t.className = "app-toast"; t.setAttribute("role", "status"); t.textContent = text;
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}
// The sheet row that turns this phone's push notifications on or off (parts/app-push.js), or says
// why it can't. Null where push can't work and there's nothing to do about it.
async function pushItem() {
  const st = await pushState().catch(() => "unsupported");
  if (st === "unsupported") return null;
  if (st === "install") return { label: "Get notifications", sub: "Add the app to your Home Screen first: Share, then Add to Home Screen" };
  if (st === "blocked") return { label: "Notifications are blocked", sub: "Allow them for this app in your phone's settings" };
  if (st === "on") return { label: "Notifications on this phone: on", sub: "Tap to turn them off", action: "push-off", run: () => turnOffPush().then(() => toast("Notifications off on this phone"), (e) => toast(e.message)) };
  return { label: "Get notifications on this phone", sub: "Replies, comments and mentions, even when the app is closed", action: "push-on",
    run: () => turnOnPush().then(() => toast("Notifications on. You'll get replies, comments and mentions here."), (e) => toast(e.message)) };
}
function mountAlerts() {
  const tools = document.querySelector(".top .top-tools");
  if (!tools || tools.querySelector(".app-alerts-btn")) return;
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "app-alerts-btn";
  btn.innerHTML = `${BELL}<span class="app-alerts-n" hidden></span>`;
  const badge = btn.querySelector(".app-alerts-n");
  const settings = tools.querySelector(".settings");
  settings ? settings.before(btn) : tools.append(btn);
  let state = collectionState();
  const paint = () => {
    const n = unreadNotices(state).length;
    badge.hidden = !n; badge.textContent = n > 9 ? "9+" : String(n);
    btn.setAttribute("aria-label", n ? `Activity, ${n} new notifications` : "Activity and notifications");
  };
  addEventListener("collection-change", (e) => { state = e.detail.state; paint(); });
  paint();
  btn.onclick = async () => {
    const current = visitGuard();
    if (!state) state = (await collectionAction("session").catch(() => null))?.state ?? collectionState();
    if (!current()) return;
    if (!state) {
      openSheet({ title: "Activity", here: () => location.hash, items: [{ label: "Sign in to get notifications", sub: "Get replies, mentions and comments with Steam.", action: "signin", run: startSteamSignIn }] });
      return;
    }
    const list = visibleNotices(state).reverse(), push = await pushItem();
    if (!current()) return;
    const unread = new Set(unreadNotices(state).map(noticeId));
    function open(n) {
      if (unread.has(noticeId(n))) collectionAction("notices-seen", { ids: [noticeId(n)] }).catch(() => toast("Could not mark this notification read."));
      navigate(n.kind === "cup" ? "#/gallery/cup" : n.post ? postLink(n.post, n.comment) : "#/me");
    }
    openSheet({
      title: "Activity", here: () => location.hash,
      items: [...(push && !/: on$/.test(push.label) ? [push] : []),
        ...(list.length ? list.map((n, i) => ({ label: noticeTitle(n), sub: [n.text, agoShort(n.at)].filter(Boolean).join(" · "), unread: unread.has(noticeId(n)), action: `alert-${i}`, run: () => open(n) }))
          : [{ label: "Nothing yet", sub: "Comments on your posts, replies and mentions show here." }])],
    });
  };
}

async function mountMatchDay(host) {
  host._appMatchDay = true;
  const draw = async () => {
    if (!host.isConnected) { removeEventListener("myteam", draw); return; }
    host.parentElement?.querySelector(":scope > .app-matchday")?.remove();
    const t = myTeam();
    if (!t) return;
    const d = await divData(t.div).catch(() => null);
    const m = d && matchDay(t.id, d);
    if (!m || !host.isConnected) return;
    const root = SOURCES[t.div]?.root ?? "#/all";
    const side = (x) => `<span class="amd-team">${teamLogoHtml(x, "amd-logo") || `<span class="amd-logo amd-init">${esc(initials(x.name))}</span>`}<span>${esc(x.name)}</span></span>`;
    const card = document.createElement("a");
    card.className = `app-matchday${m.kind === "result" ? ` amd-${m.result}` : ""}${m.live ? " amd-live" : ""}`;
    if (m.kind === "next") {
      card.href = m.live ? `${root}/content?series=${encodeURIComponent(m.series.id)}&section=series` : `${root}/predict?tab=calls`;
      card.innerHTML = `<span class="amd-kicker">${m.time - Date.now() / 1000 < 18 * 3600 ? "Match day" : "Next match"} · ${esc(whenLabel(m.time))}</span>
        <span class="amd-row">${side(m.us)}<span class="amd-vs">vs</span>${side(m.them)}</span><span class="amd-cta">${m.live ? "Follow along" : "Call it"} ›</span>`;
    } else {
      card.href = root;
      card.innerHTML = `<span class="amd-kicker">${m.result === "w" ? "Win" : m.result === "l" ? "Loss" : "Draw"} · final</span>
        <span class="amd-row">${side(m.us)}<span class="amd-score">${m.score[0]}–${m.score[1]}</span>${side(m.them)}</span><span class="amd-cta">Standings ›</span>`;
    }
    host.parentElement?.querySelector(":scope > .app-matchday")?.remove();
    host.before(card); // under the stories row, which also sits just before the Feed
  };
  addEventListener("myteam", draw);
  addEventListener("app-routing", () => removeEventListener("myteam", draw), { once: true });
  await draw();
}

// ---------- Profile grid ----------
// A profile's Feed opens as a 3-across grid of its card looks and photos; the list icon shows the
// full posts. Tapping a tile opens the list at that post. The last pick is remembered.
const GRID_KEY = "app-profile-view";
const GRID_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><rect x="3" y="3" width="5" height="5" rx="1"/><rect x="9.5" y="3" width="5" height="5" rx="1"/><rect x="16" y="3" width="5" height="5" rx="1"/><rect x="3" y="9.5" width="5" height="5" rx="1"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><rect x="16" y="9.5" width="5" height="5" rx="1"/><rect x="3" y="16" width="5" height="5" rx="1"/><rect x="9.5" y="16" width="5" height="5" rx="1"/><rect x="16" y="16" width="5" height="5" rx="1"/></svg>';
const LIST_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="3.5" width="16" height="10" rx="1.5"/><path d="M4 17.5h16M4 21h10"/></svg>';
// A card keeps its own size, so each tile shrinks its card to fit (transform leaves offsetWidth alone).
function fitTiles(box) {
  if (!box.isConnected) return;
  box.querySelectorAll(".feed-pulls:not([data-n])").forEach((u) => { u.dataset.n = u.children.length > 1 ? `+${u.children.length - 1}` : ""; });
  if (!box.classList.contains("app-grid")) return;
  box.querySelectorAll(".feed-list > .feed-post :is(.feed-card, .feed-pulls > li:first-child > .collection-swatch)").forEach((m) => {
    const tile = m.closest(".feed-post"), w = m.offsetWidth, h = m.offsetHeight;
    if (!w || !h || !tile.clientWidth) return;
    const s = Math.min(tile.clientWidth / w, tile.clientHeight / h) * (m.matches(".feed-card") ? 0.94 : 0.7);
    m.style.transform = `translate(${(tile.clientWidth - w * s) / 2}px, ${(tile.clientHeight - h * s) / 2}px) scale(${s})`;
  });
}
function dressProfileFeed(box) {
  fitTiles(box);
  const list = box.querySelector(".feed-list");
  if (!list || box.querySelector(".app-grid-bar")) return;
  const bar = document.createElement("div");
  bar.className = "app-grid-bar"; bar.setAttribute("role", "radiogroup"); bar.setAttribute("aria-label", "Show posts as");
  bar.innerHTML = `<button type="button" role="radio" data-app-view="grid" aria-label="Grid">${GRID_ICON}</button><button type="button" role="radio" data-app-view="list" aria-label="Full posts">${LIST_ICON}</button>`;
  const set = (grid, keep = true) => {
    box.classList.toggle("app-grid", grid);
    if (grid) requestAnimationFrame(() => fitTiles(box));
    else box.querySelectorAll(".feed-list :is(.feed-card, .collection-swatch)").forEach((m) => { m.style.transform = ""; });
    bar.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String((b.dataset.appView === "grid") === grid)));
    if (keep) try { localStorage.setItem(GRID_KEY, grid ? "grid" : "list"); } catch {}
  };
  bar.onclick = (e) => { const b = e.target.closest("[data-app-view]"); if (b) set(b.dataset.appView === "grid"); };
  list.before(bar);
  let saved = null;
  try { saved = localStorage.getItem(GRID_KEY); } catch {}
  set(saved === "grid", false);
  box._appSetView = set;
  if (box._appGridWired) return;
  box._appGridWired = true;
  const fit = () => fitTiles(box);
  addEventListener("resize", fit);
  addEventListener("app-routing", () => removeEventListener("resize", fit), { once: true });
  // In the grid a tap opens that post in the list, before the card's own click handlers see it.
  box.addEventListener("click", (e) => {
    if (!box.classList.contains("app-grid")) return;
    const post = e.target.closest(".feed-list > .feed-post");
    if (!post) return;
    e.preventDefault(); e.stopPropagation();
    box._appSetView(false, false);
    requestAnimationFrame(() => post.scrollIntoView({ block: "start" }));
  }, true);
}
function wireDoubleTap(host) {
  let last = 0, lastPost = null;
  host.addEventListener("pointerup", (e) => {
    const media = e.target.closest(".feed-post .feed-media-wrap");
    if (!media || e.target.closest("button, a, input, select, textarea")) return;
    const post = media.closest(".feed-post"), now = Date.now();
    if (post !== lastPost || now - last > 320) { last = now; lastPost = post; return; }
    last = 0; lastPost = null;
    const love = [...post.querySelectorAll(".feed-react-main")].find((b) => !b.closest(".feed-comments"));
    if (love && love.getAttribute("aria-pressed") !== "true") love.click();
    const r = media.getBoundingClientRect(), heart = document.createElement("span");
    heart.className = "app-heart-pop"; heart.setAttribute("aria-hidden", "true");
    heart.style.left = `${e.clientX - r.left}px`; heart.style.top = `${e.clientY - r.top}px`;
    heart.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7.1 4.5c2 0 3.5 1.1 4.9 2.9 1.4-1.8 2.9-2.9 4.9-2.9 3.5 0 5.7 3.4 4.4 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>';
    if (getComputedStyle(media).position === "static") media.style.position = "relative";
    media.append(heart);
    setTimeout(() => heart.remove(), 900);
  });
}

// ---------- Stories ----------

let loaded = null;
function loadStories() {
  return loaded ??= (async () => {
    const [games, feed, cards, strangers] = await Promise.all([allLoad().catch(() => []), feedPosts({ type: ["cards"], sort: "new" }).catch(() => ({ posts: [] })),
      import("./card-data.js").then((m) => m.cardData()).catch(() => ({ teams: [] })), import("../lib/scout.js").then((m) => m.knownNames()).catch(() => new Map())]);
    const roster = new Map((cards.teams ?? []).flatMap((t) => t.players.map((p) => [String(p.account_id), p.name])));
    const night = latestNight(games);
    const byId = new Map(games.map((g) => [g.id, g]));
    const nicknames = feed.nicknames ?? {};
    const nameOf = (a) => commonName(a) ?? readableName(nicknames[a]) ?? roster.get(String(a)) ?? strangers.get(String(a)) ?? `Player ${a}`;
    return {
      byId, nameOf,
      stories: [...seriesStories(night), ...performanceStories(night), ...cardStories(feed.posts ?? [])],
    };
  })().catch((e) => { loaded = null; throw e; });
}

const ringOf = (s, nameOf) => {
  if (s.kind === "series") {
    const win = s.winner === "b" ? s.teamB : s.teamA;
    const logo = teamLogoHtml(win, "story-ring-img");
    return { pic: logo || `<span class="story-ring-txt">${esc(initials(win.name))}</span>`, label: `${Math.max(...s.score)}–${Math.min(...s.score)} ${win.name}` };
  }
  if (s.kind === "play") {
    const src = heroImg(s.hero);
    return { pic: src ? `<img class="story-ring-img" src="${esc(src)}" alt="" loading="lazy">` : `<span class="story-ring-txt">${esc(initials(s.hero))}</span>`, label: s.name };
  }
  return { pic: `<span class="story-ring-txt story-ring-card">${esc(initials(nameOf(s.account)))}</span>`, label: nameOf(s.account) };
};

async function mountStories(host) {
  const row = document.createElement("section");
  row.className = "app-stories";
  row.setAttribute("aria-label", "Stories");
  row.innerHTML = '<div class="app-stories-row">' + '<span class="story-ring story-ring-wait"><i></i><b></b></span>'.repeat(6) + "</div>";
  host.before(row);
  let data;
  try { data = await loadStories(); } catch { row.remove(); return; }
  if (!row.isConnected) return;
  const draw = () => {
    const seen = seenSet(), state = collectionState();
    const list = orderBySeen(data.stories.filter((story) => !story.account || !isBlocked(state, story.account)), seen);
    if (!list.length) { row.remove(); return; }
    row.querySelector(".app-stories-row").innerHTML = list.map((s) => {
      const { pic, label } = ringOf(s, data.nameOf);
      const game = s.game ?? s.games?.[0];
      const league = SOURCES[gameLeague.get(game)];
      const date = new Date(s.at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
      const time = Date.now() - s.at > 86400000 ? date : ago(s.at);
      const when = [league?.division, time].filter(Boolean).join(" · ");
      return `<button type="button" title="${esc(when)}" aria-label="${esc(label + ", " + when)}" class="story-ring story-${s.kind}${seen.has(s.id) ? " seen" : ""}" data-story="${esc(s.id)}"><i>${pic}</i><b>${esc(label)}</b><small>${esc(time)}</small></button>`;
    }).join("");
    row._list = list;
  };
  row.refresh = draw;
  draw();
  row.addEventListener("click", (e) => {
    const b = e.target.closest("[data-story]");
    if (!b) return;
    const list = row._list, start = list.findIndex((s) => s.id === b.dataset.story);
    openViewer(list, start, data, draw);
  });
}

// ---------- Viewer ----------

const SLIDE_MS = 6000;

const slidesOf = (s, data) => {
  if (s.kind === "series") return s.games.map((id, i) => ({ type: "game", game: data.byId.get(id), n: i + 1, story: s })).filter((x) => x.game);
  if (s.kind === "play") return [{ type: "play", story: s }];
  return s.posts.map((p) => ({ type: "card", post: p, story: s }));
};

const gameHref = (g) => `${SOURCES[gameLeague.get(g.id)]?.root ?? "#/all"}/game/${g.id}`;

function topLine(g, side) {
  const lines = (g.players ?? []).filter((p) => p.team === side);
  return lines.sort((a, b) => (b.kills + b.assists) / Math.max(b.deaths, 1) - (a.kills + a.assists) / Math.max(a.deaths, 1))[0] ?? null;
}

function gameSlide({ game: g, n, story }) {
  const win = g.winner, star = topLine(g, win ?? "a"), bg = star ? heroRender(star.hero) : null;
  const side = (s) => {
    const name = s === "a" ? g.team_a : g.team_b, id = s === "a" ? g.team_a_id : g.team_b_id;
    const heroes = (g.players ?? []).filter((p) => p.team === s).map((p) => heroImg(p.hero)).filter(Boolean);
    return `<div class="sv-team${win === s ? " won" : ""}">${teamLogoHtml({ id, name }, "sv-logo") || `<span class="sv-logo sv-logo-txt">${esc(initials(name))}</span>`}
      <strong>${esc(name)}</strong>${win === s ? "<small>Victory</small>" : ""}
      <span class="sv-heroes">${heroes.map((src) => `<img src="${esc(src)}" alt="" loading="lazy">`).join("")}</span></div>`;
  };
  return {
    bg, cut: true, href: gameHref(g), cta: "Open game",
    html: `<div class="sv-game"><p class="sv-kicker">Game ${n} · ${dur(g.duration_sec ?? 0)}</p>${side("a")}<span class="sv-vs">vs</span>${side("b")}
      ${star ? `<p class="sv-star"><img src="${esc(heroImg(star.hero) ?? "")}" alt=""><span><b>${esc(star.name)}</b> ${star.kills}/${star.deaths}/${star.assists} on ${esc(star.hero)}</span></p>` : ""}</div>`,
  };
}

function playSlide({ story: s }) {
  const league = gameLeague.get(s.game);
  return {
    bg: heroRender(s.hero), cut: true, href: s.account != null ? playerHref(SOURCES[league] ?? SOURCES.all, String(s.account)) : `${SOURCES[league]?.root ?? "#/all"}/game/${s.game}`,
    cta: s.account != null ? "View player" : "Open game",
    html: `<div class="sv-play">${s.badge ? `<p class="sv-badge">${esc(s.badge)}</p>` : ""}
      <p class="sv-kda"><b>${s.kills}</b><i>/</i><b>${s.deaths}</b><i>/</i><b>${s.assists}</b></p>
      <p class="sv-hero">${esc(s.hero)} · ${s.win ? "Win" : "Loss"}</p>
      <dl class="sv-nums">${s.gpm != null ? `<div><dt>GPM</dt><dd>${s.gpm}</dd></div>` : ""}${s.damage != null ? `<div><dt>Damage</dt><dd>${(s.damage / 1000).toFixed(1)}k</dd></div>` : ""}</dl>
      <a class="sv-game-link" href="${SOURCES[league]?.root ?? "#/all"}/game/${s.game}" data-sv-go>Open the game</a></div>`,
  };
}

let cardKit = null;
async function cardSlide({ post: p }, data) {
  cardKit ??= Promise.all([import("./card-data.js"), import("../lib/store.js"), import("./player-card.js")]).then(async ([cd, st, pc]) => {
    const [d, overrides] = await Promise.all([cd.cardData().catch(() => cd.NO_CARD_DATA), st.listCards().catch(() => new Map())]);
    const roster = new Map(d.teams.flatMap((t) => t.players.map((pl) => [String(pl.account_id), { team: t.name, league: t.league }])));
    return { pc, roster, renderer: pc.createPlayerCards([], { cards: overrides, data: d, teams: d.teams, tiers: d.tiers }) };
  });
  const { pc, roster, renderer } = await cardKit;
  const r = roster.get(String(p.account));
  const card = renderer.card({ account: Number(p.account), name: data.nameOf(p.account), team: r?.team ?? "AD2L" }, null, { own: true, equipmentOverride: p.design });
  return {
    bg: null, cta: "Open post", post: p.id, fit: pc.fitDesignCards,
    html: `${pc.PAINT_FILTER}<div class="sv-card">${card}</div><p class="sv-note">New look for card ${p.slot + 1}</p>`,
  };
}

function storyHead(s, data) {
  const { pic } = ringOf(s, data.nameOf);
  const league = SOURCES[gameLeague.get(s.game ?? s.games?.[0])];
  const title = s.kind === "series" ? `${s.teamA.name} ${s.score[0]}–${s.score[1]} ${s.teamB.name}`
    : s.kind === "play" ? `${s.name}${s.team ? ` · ${s.team}` : ""}` : data.nameOf(s.account);
  return `<span class="sv-pic">${pic}</span><span class="sv-title"><b>${esc(title)}</b><time>${league ? esc(league.division) + " · " : ""}${ago(s.at)}</time></span>`;
}

function openViewer(list, start, data, onClose) {
  const view = document.createElement("dialog");
  view.className = "story-view";
  view.setAttribute("role", "dialog");
  view.setAttribute("aria-modal", "true");
  view.setAttribute("aria-label", "Stories");
  view.innerHTML = `<div class="sv-frame"><div class="sv-bg"></div><div class="sv-bars"></div><header class="sv-head"></header>
    <button type="button" class="sv-close" aria-label="Close stories">${'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>'}</button>
    <div class="sv-body"></div><a class="sv-cta" href="#/" data-sv-go></a>
    <button type="button" class="sv-tap sv-prev" aria-label="Previous"></button><button type="button" class="sv-tap sv-next" aria-label="Next"></button></div>`;

  document.documentElement.classList.add("story-open");
  const $ = (sel) => view.querySelector(sel);
  let si = start, slides = [], ki = 0, timer = null, t0 = 0, left = SLIDE_MS, paused = false, token = 0;

  const close = showLayer(view, () => {
    clearTimeout(timer);
    ++token;
    document.documentElement.classList.remove("story-open");
    removeEventListener("keydown", onKey);
    onClose?.();
  });
  const run = (ms) => {
    clearTimeout(timer);
    t0 = Date.now(); left = ms;
    const bar = $(`.sv-bars i:nth-child(${ki + 1}) b`);
    if (bar) { bar.style.transition = "none"; bar.style.width = `${100 - (ms / SLIDE_MS) * 100}%`; void bar.offsetWidth; bar.style.transition = `width ${ms}ms linear`; bar.style.width = "100%"; }
    timer = setTimeout(next, ms);
  };
  const pause = () => {
    if (paused) return;
    paused = true; clearTimeout(timer); left -= Date.now() - t0;
    const bar = $(`.sv-bars i:nth-child(${ki + 1}) b`);
    if (bar) { bar.style.width = getComputedStyle(bar).width; bar.style.transition = "none"; }
  };
  const resume = () => { if (!paused) return; paused = false; run(Math.max(left, 300)); };

  async function showSlide() {
    const my = ++token;
    $(".sv-bars").querySelectorAll("i").forEach((el, i) => { const b = el.firstElementChild; b.style.transition = "none"; b.style.width = i < ki ? "100%" : "0%"; });
    const raw = slides[ki];
    const slide = raw.type === "game" ? gameSlide(raw) : raw.type === "play" ? playSlide(raw) : await cardSlide(raw, data).catch(() => ({ html: '<p class="sv-note">This card could not load.</p>', cta: "Open post", post: raw.post.id }));
    if (my !== token || !view.isConnected) return;
    $(".sv-bg").style.backgroundImage = slide.bg ? `url("${slide.bg}")` : "";
    $(".sv-bg").classList.toggle("on", !!slide.bg);
    $(".sv-bg").classList.toggle("cut", !!slide.cut);
    $(".sv-body").innerHTML = slide.html;
    $(".sv-body").className = `sv-body sv-${raw.type}-slide`;
    slide.fit?.($(".sv-body"));
    const cta = $(".sv-cta");
    cta.textContent = slide.cta;
    cta.setAttribute("href", slide.href ?? "#/gallery/feed");
    cta.dataset.post = slide.post ?? "";
    paused = false;
    run(SLIDE_MS);
  }
  function showStory() {
    const s = list[si];
    markSeen(s.id);
    slides = slidesOf(s, data);
    if (!slides.length) { si++; return si < list.length ? showStory() : close(); }
    ki = 0;
    $(".sv-head").innerHTML = storyHead(s, data);
    $(".sv-bars").innerHTML = slides.map(() => "<i><b></b></i>").join("");
    showSlide();
  }
  function next() {
    if (ki < slides.length - 1) { ki++; showSlide(); return; }
    if (si < list.length - 1) { si++; showStory(); return; }
    close();
  }
  function prev() {
    if (ki > 0) { ki--; showSlide(); return; }
    if (si > 0) { si--; showStory(); return; }
    showSlide();
  }
  const onKey = (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") prev();
  };
  addEventListener("keydown", onKey);
  $(".sv-close").addEventListener("click", close);
  // A tap moves on; holding pauses, like the apps it copies. Swiping down closes.
  let downAt = 0, x0 = 0, y0 = null, held = false, holdTimer = null, swiped = 0;
  view.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".sv-close, [data-sv-go]")) return;
    downAt = Date.now(); x0 = e.clientX; y0 = e.clientY; held = false;
    holdTimer = setTimeout(() => { held = true; pause(); }, 220);
  });
  view.addEventListener("pointerup", (e) => {
    clearTimeout(holdTimer);
    if (y0 != null && e.clientY - y0 > 90) { close(); return; }
    // A sideways swipe moves a whole story: left to the next, right to the one before.
    const dx = e.clientX - x0;
    if (y0 != null && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - y0)) {
      y0 = null; held = false; swiped = Date.now();
      if (dx < 0) { if (si < list.length - 1) { si++; showStory(); } else close(); }
      else if (si > 0) { si--; showStory(); } else showSlide();
      return;
    }
    y0 = null;
    if (held) { resume(); held = false; }
  });
  view.addEventListener("click", (e) => {
    if (e.target.closest(".sv-tap")) {
      if (Date.now() - downAt > 220 || Date.now() - swiped < 400) return; // a hold or a swipe, not a tap
      (e.target.closest(".sv-prev") ? prev : next)();
      return;
    }
    const go = e.target.closest("[data-sv-go]");
    if (!go) return;
    const post = go.dataset.post;
    e.preventDefault();
    const target = post ? postLink(post) : go.getAttribute("href");
    close(() => navigate(target));
  });
  showStory();
}

// ---------- Page tabs as a dropdown ----------

// A page's own tabs (core.js .pp-tabs: Table / Matches, Tier list / Stat leaders…) become one button
// under the title naming the open tab; it opens a sheet of them, and a pick presses the real tab, so
// the page works as it always has. The Gallery's are hidden outright (Me has them).
function dressPageTabs(root, here) {
  for (const bar of root.querySelectorAll('.pp-tabs:not([data-profile-tabs]):not([data-app-dd]):not([aria-label="Gallery sections"])')) {
    bar.dataset.appDd = "";
    const dd = document.createElement("button");
    dd.type = "button"; dd.className = "app-tab-dd"; dd.setAttribute("aria-haspopup", "dialog");
    const tabs = () => [...bar.querySelectorAll('[role="tab"]')].filter((b) => !b.hidden);
    const label = () => {
      const on = bar.querySelector('[role="tab"][aria-selected="true"]') ?? tabs()[0];
      dd.innerHTML = `<span>${esc(on?.textContent.trim() ?? "")}</span><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
      dd.setAttribute("aria-label", `${bar.getAttribute("aria-label") ?? "Sections"}: ${on?.textContent.trim() ?? ""}. Change`);
    };
    dd.onclick = () => {
      const list = tabs();
      openSheet({
        title: (bar.getAttribute("aria-label") || "Sections").replace(/\s+(sections|tabs)$/i, ""), here,
        items: list.map((b, i) => ({ label: b.textContent.trim(), action: `tab-${i}`, current: b.getAttribute("aria-selected") === "true", run: () => { b.click(); label(); window.scrollTo({ top: 0 }); } })),
      });
    };
    bar.before(dd);
    label();
    new MutationObserver(label).observe(bar, { subtree: true, attributes: true, attributeFilter: ["aria-selected"], childList: true, characterData: true });
  }
}

// ---------- Card editor ----------

// The Customize editor (parts/collection.js, parts/card-editor-ui.js) in the app: full screen, with a
// top bar (close, design, Save), the card pinned under it, and one section at a time picked from a
// row of tabs. The controls are the editor's own; this only arranges them. Styles: style.css "App editor".
const EDITOR_TABS = [["artwork", "Art"], ["treatment", "Style"], ["text", "Text"], ["front-layout", "Front"], ["back-layout", "Back"]];
function dressEditor(host, go) {
  const head = host.querySelector(".editor-design-header:not([data-app-dressed]), html.app-editor .app-editor-access:not([data-app-dressed])");
  if (head) {
    head.dataset.appDressed = "";
    const close = document.createElement("button");
    close.type = "button"; close.className = "app-editor-close"; close.setAttribute("aria-label", "Close the editor");
    close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    close.onclick = () => {
      if (!host.dispatchEvent(new CustomEvent("app-close-editor", { bubbles: true, cancelable: true }))) return;
      if (history.state?.from) history.back(); else go("#/gallery/collection", { replace: true });
    };
    head.prepend(close);
    if (head.classList.contains("app-editor-access")) return;
    // Undo, Redo, Duplicate, Revert and Design options share one row under the bar, scrolling sideways.
    const row = document.createElement("div");
    row.className = "app-ed-row";
    row.append(...head.querySelectorAll(".editor-actionbar > button:not([data-save])"), ...head.querySelectorAll(":scope > .editor-design-options, :scope > .editor-inline-name"));
    head.append(row);
    // The pinned card sits under the bar, however tall it wraps.
    new ResizeObserver(() => document.documentElement.style.setProperty("--app-ed-top", `${head.offsetHeight}px`)).observe(head);
  }
  const controls = host.querySelector(".card-editor-controls:not([data-app-dressed])");
  if (!controls) return;
  controls.dataset.appDressed = "";
  const sections = new Map([...controls.querySelectorAll(":scope > [data-editor-accordion]")].map((d) => [d.dataset.editorAccordion, d]));
  const tabs = document.createElement("div");
  tabs.className = "app-editor-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Card editor sections");
  tabs.innerHTML = EDITOR_TABS.filter(([k]) => sections.has(k)).map(([k, label]) => `<button type="button" role="tab" data-app-section="${k}">${label}</button>`).join("");
  const sync = () => tabs.querySelectorAll("[data-app-section]").forEach((b) => b.setAttribute("aria-selected", String(!!sections.get(b.dataset.appSection)?.open)));
  tabs.addEventListener("click", (e) => {
    const b = e.target.closest("[data-app-section]");
    if (!b) return;
    const d = sections.get(b.dataset.appSection);
    d.open = true; // the sections share a name, so opening one closes the rest
    sync();
    controls.scrollIntoView({ block: "start", behavior: "smooth" });
  });
  sections.forEach((d) => d.addEventListener("toggle", sync));
  // One section is always open; with none, the first one opens.
  if (![...sections.values()].some((d) => d.open)) [...sections.values()][0].open = true;
  host.querySelector("[data-card-editor]")?.append(tabs);
  sync();
}

// ---------- Mount ----------

// Starting at the league hub opens the Feed instead, once per launch.
// The splash (index.html's html.app-boot) comes off once the first page is ready: on the Feed, its
// first posts (or its empty note); anywhere else, once the page has drawn.
function liftSplash(here) {
  const html = document.documentElement, app = document.getElementById("app");
  if (!html.classList.contains("app-boot") || !app) return;
  const ready = () => /^#\/gallery\/feed/.test(here())
    ? !!app.querySelector(".feed-list > *, .feed-more > *, .feed-compose, [data-compose-cancel], .feed-empty, [role=alert]")
    : app.childElementCount > 0;
  const lift = () => { if (!ready()) return; seen.disconnect(); requestAnimationFrame(() => html.classList.remove("app-boot")); };
  const seen = new MutationObserver(lift);
  seen.observe(app, { childList: true, subtree: true });
  lift();
}

export function mountAppHome({ here, go }) {
  document.documentElement.classList.add("app-home");
  const h = here();
  if (h === "" || h === "#" || h === "#/" || /^#\/ad2l\/?$/.test(h)) {
    history.replaceState(history.state, "", `${location.pathname}${location.search}#/gallery/feed`);
    dispatchEvent(new HashChangeEvent("hashchange"));
  }
  mountTabBar({ here, go });
  liftSplash(here);
  mountAlerts();
  const offline = document.createElement("div");
  offline.className = "status-offline";
  offline.setAttribute("role", "status");
  const network = () => {
    offline.hidden = navigator.onLine;
    offline.textContent = navigator.onLine ? "" : "Offline · Showing the last loaded page. Reconnect to refresh.";
  };
  document.getElementById("app").before(offline);
  addEventListener("online", network);
  addEventListener("offline", network);
  addEventListener("app-offline-refresh", () => toast("You're offline. Reconnect to refresh."));
  network();
  let blocked = JSON.stringify(collectionState()?.blocked ?? []);
  addEventListener("collection-change", (e) => {
    const next = JSON.stringify(e.detail.state?.blocked ?? []);
    if (next !== blocked) {
      blocked = next;
      document.querySelector(".story-view .sv-close")?.click();
      document.querySelector(".app-stories")?.refresh?.();
      document.querySelector(".app-sheet[aria-label=Activity] .sheet-close")?.click();
    }
    loaded = null;
  });

  // The Feed is drawn by pages/gallery.js; the stories row goes on top of it whenever it appears.
  const app = document.getElementById("app");
  // The Feed's posts get round initials for a picture, and its filters fold behind a Filter button.
  const dress = (host) => {
    host.querySelectorAll(".feed-post > header:not([data-av])").forEach((h) => { h.dataset.av = initials(h.querySelector("a")?.textContent); });
    // A post's own buttons (Follow, Block, and Pin, Notify, Delete, Ban for Fav) fold into a ⋯ menu at
    // the header's right, so they can't push the post wider than the screen. A pick presses the real one.
    host.querySelectorAll(".feed-post > header > .feed-tools").forEach((tools) => {
      const h = tools.parentElement;
      if (h.querySelector(":scope > .app-post-more")) return;
      const more = document.createElement("button");
      more.type = "button"; more.className = "app-post-more"; more.setAttribute("aria-label", "Post options");
      more.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>';
      more.onclick = () => {
        const buttons = [...h.querySelectorAll(":scope > .feed-tools button")];
        openSheet({
          title: "Post", here: () => location.hash,
          items: buttons.map((b, i) => ({ label: b.textContent.trim(), sub: b.title || null, action: `post-${i}`, run: () => b.click() })),
        });
      };
      h.append(more);
    });
    const view = host.querySelector(".feed-view:not([data-app-filter])");
    if (view) {
      view.dataset.appFilter = "";
      const b = document.createElement("button");
      b.type = "button"; b.className = "app-filter-btn"; b.textContent = "Filter"; b.setAttribute("aria-expanded", "false");
      b.onclick = () => b.setAttribute("aria-expanded", String(view.classList.toggle("open")));
      view.querySelector(".feed-view-sort")?.after(b);
    }
  };
  const check = () => {
    const profile = app.querySelector(".profile-feed");
    if (profile && !profile._appDressed) {
      profile._appDressed = true;
      wireDoubleTap(profile);
      const mine = () => { dress(profile); dressProfileFeed(profile); };
      mine();
      new MutationObserver(mine).observe(profile, { childList: true, subtree: true });
    }
    const host = app.querySelector(".collection-host");
    if (!host) return;
    const home = tabOf(here()) === "home" && !/[?&](post|compose)=/.test(location.search);
    if (home && !app.querySelector(".app-stories")) mountStories(host);
    if (home && !host._appMatchDay) mountMatchDay(host);
    if (host._appDressed) return;
    host._appDressed = true;
    wireDoubleTap(host);
    const both = () => { dress(host); dressEditor(host, go); };
    both();
    new MutationObserver(both).observe(host, { childList: true, subtree: true });
  };
  new MutationObserver(() => { check(); }).observe(app, { childList: true });
  // Player, hero and team pages become profiles (parts/app-profile.js), loaded the first time one shows.
  let profiles = null;
  const profilesLater = () => {
    if (!app.querySelector("header.pp-head[data-app]:not([data-app-prof])")) return;
    (profiles ??= import("./app-profile.js")).then((m) => m.dressProfiles(app, { openSheet, here, toast })).catch((e) => console.warn("app profile", e));
  };
  const tabsLater = () => { dressPageTabs(app, here); profilesLater(); };
  new MutationObserver(tabsLater).observe(app, { childList: true, subtree: true });
  tabsLater();
  addEventListener("popstate", () => setTimeout(check));
  check();
}

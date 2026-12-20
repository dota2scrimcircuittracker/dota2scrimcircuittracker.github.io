// Player, hero and team pages in the app, laid out like a social profile: a cover, a round picture
// with three counts beside it, the name and bio line, a row of buttons, then rings (most played
// heroes, the players on a hero, a team's roster). The page draws its own header as on the website
// and puts what the profile needs in data-app (pages/player.js, hero.js, teams.js); this only adds
// to it and rearranges it. Every button presses the page's own control, so the page works as it
// always has. Styles: style.css "App profiles".
import { esc } from "../core.js";
import { heroImg } from "../lib/hero-meta.js";

// The hero's full render (a cut-out, large), from the same CDN as its icon.
const heroRender = (name) => heroImg(name)?.replace(/images\/dota_react\/heroes\/([^/]+)\.png$/, "videos/dota_react/heroes/renders/$1.png") ?? null;
const initials = (s) => String(s ?? "").trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] ?? "").join("").toUpperCase() || "?";
const ICON = {
  share: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>',
  more: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>',
};

// Registered players' Steam pictures (lib/scout.js), loaded once, the first time a profile needs one.
let avatars = null;
const steamAvatars = () => (avatars ??= import("../lib/scout.js").then((m) => m.steamPlayers()).catch(() => new Map()));
// The profile's own picture, for a player who hasn't signed in here: their public OpenDota profile
// (as parts/me.js reads it), kept in this browser for a day. Null when they have none.
const AV_KEY = "app-avatars", DAY = 864e5;
async function openDotaAvatar(acct) {
  let kept = {};
  try { kept = JSON.parse(localStorage.getItem(AV_KEY)) ?? {}; } catch { /* storage blocked */ }
  if (kept[acct] && Date.now() - kept[acct].at < DAY) return kept[acct].src;
  try {
    const r = await fetch(`https://api.opendota.com/api/players/${encodeURIComponent(acct)}`);
    if (!r.ok) return null;
    const src = (await r.json())?.profile?.avatarfull ?? null;
    // Only the newest 60 are kept.
    kept = Object.fromEntries([...Object.entries(kept), [acct, { src, at: Date.now() }]].sort((a, b) => b[1].at - a[1].at).slice(0, 60));
    try { localStorage.setItem(AV_KEY, JSON.stringify(kept)); } catch { /* not kept */ }
    return src;
  } catch { return null; }
}
const setPic = (el, src) => {
  if (!src || !el.isConnected) return;
  el.removeAttribute("data-acct");
  el.innerHTML = `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
};
async function fillAvatars(root) {
  const want = root.querySelectorAll("[data-acct]");
  if (!want.length) return;
  const map = await steamAvatars();
  want.forEach((el) => setPic(el, map.get(el.dataset.acct)?.avatar));
  const own = root.querySelector(".ap-pic [data-acct]");
  if (own) setPic(own, await openDotaAvatar(own.dataset.acct));
}

// A picture: the Steam avatar when they have one (filled in later), else a hero, else initials.
function pic({ account, hero, label, src }) {
  const img = src ?? (hero ? heroImg(hero) : null);
  const inner = img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<b>${esc(initials(label))}</b>`;
  return `<span${account ? ` data-acct="${esc(account)}"` : ""}>${inner}</span>`;
}

// The page's public address (without the localhost test flag): the phone's share sheet, else copied.
function share(title, toast) {
  const url = location.href.replace(/([?&])app-mode=1&?/, "$1").replace(/[?&](#|$)/, "$1");
  if (navigator.share) return navigator.share({ title, url }).catch(() => {});
  navigator.clipboard?.writeText(url).then(() => toast("Link copied"), () => toast("Couldn't copy the link"));
}

// The ⋯ sheet: the page's own menus (which games count, their leagues, profiles elsewhere) and the
// team picker, as rows, and Share.
function moreItems(head, title, toast) {
  const items = [];
  const picker = head.querySelector("#team-select");
  if (picker) {
    items.push({ heading: "Switch team" });
    [...picker.options].forEach((o, i) => items.push({ label: o.textContent, action: `team-${i}`, current: o.selected,
      run: () => { picker.value = o.value; picker.dispatchEvent(new Event("change", { bubbles: true })); } }));
  }
  const scope = head.querySelector(".pp-scope");
  if (scope) {
    items.push({ heading: "Which games count" });
    scope.querySelectorAll(".pm-pick").forEach((b, i) => items.push({ label: b.querySelector("b")?.textContent ?? b.textContent, sub: b.querySelector("small")?.textContent,
      action: `scope-${i}`, current: b.getAttribute("aria-pressed") === "true", run: () => b.click() }));
    const leagues = scope.querySelectorAll("li");
    if (leagues.length) items.push({ heading: "Their leagues" });
    leagues.forEach((li) => {
      const a = li.querySelector("a"), name = li.querySelector("span")?.textContent ?? "", sub = li.querySelector("small")?.textContent ?? "";
      items.push(a ? { label: name, sub, href: a.getAttribute("href") } : { label: name, sub, href: location.hash, current: true });
    });
  }
  const links = head.querySelectorAll(".pp-links a[href^='http']");
  if (links.length) items.push({ heading: "Elsewhere" });
  links.forEach((a, i) => items.push({ label: a.textContent.replace(/\s*↗\s*$/, ""), sub: new URL(a.href).hostname.replace(/^www\./, ""),
    action: `link-${i}`, run: () => window.open(a.href, "_blank", "noopener") }));
  items.push({ heading: "Share" }, { label: "Share this page", sub: "Send a link to it", action: "share", run: () => share(title, toast) });
  return items;
}

function dressOne(head, { openSheet, here, toast }) {
  head.dataset.appProf = "";
  let d;
  try { d = JSON.parse(head.dataset.app); } catch { return; }
  const row = head.querySelector(".pp-row");
  if (!row) return;
  const name = head.querySelector(".h1-name")?.textContent.trim() ?? "";
  head.classList.add("ap-head", `ap-${d.kind}`);

  // Cover and picture. A hero gets its full render behind it; a team, its logo, blurred. A player's
  // own profile background (parts/collection.js, .pbg-layer) is already behind the page.
  const logo = head.querySelector(".team-page-logo")?.getAttribute("src") ?? null;
  const cover = d.kind === "hero" ? heroRender(d.hero) : d.kind === "team" ? logo : null;
  const me = d.kind === "player" ? pic({ account: d.account, hero: d.hero, label: name })
    : d.kind === "hero" ? pic({ hero: d.hero, label: name }) : pic({ src: logo, label: name });
  const tier = head.querySelector("#tier-open");
  const top = document.createElement("div");
  top.className = "ap-top";
  top.innerHTML = `<div class="ap-main"><span class="ap-pic ap-pic-${d.kind}">${me}</span>
    <ul class="ap-stats">${(d.stats ?? []).map(([v, k]) => `<li><b>${esc(v)}</b><span>${esc(k)}</span></li>`).join("")}</ul></div>`;
  // The tier letter sits on the picture's corner, still opening the breakdown.
  if (tier) top.querySelector(".ap-pic").append(tier);
  row.prepend(top);
  if (cover) {
    const c = document.createElement("div");
    c.className = `ap-cover${d.kind === "team" ? " ap-blur" : ""}`; c.setAttribute("aria-hidden", "true");
    c.style.setProperty("--ap-cover", `url("${cover.replace(/["\\]/g, "")}")`);
    head.prepend(c);
    head.classList.add("ap-has-cover");
  }

  // Buttons: Follow (a player's, moved in once it loads), two of the page's tabs, and ⋯.
  const acts = document.createElement("div");
  acts.className = "ap-actions";
  const tabBtn = (tab) => head.querySelector(`.pp-tabs [data-tab="${tab}"]`);
  acts.innerHTML = (d.actions ?? []).filter(([t]) => tabBtn(t) && !tabBtn(t).hidden)
    .map(([t, label]) => `<button type="button" class="ap-btn" data-ap-tab="${esc(t)}">${esc(label)}</button>`).join("")
    + `<button type="button" class="ap-btn ap-icon" data-ap-more aria-label="More: leagues, links and share">${ICON.more}</button>`;
  const markTabs = () => acts.querySelectorAll("[data-ap-tab]").forEach((b) => b.setAttribute("aria-pressed", String(tabBtn(b.dataset.apTab)?.getAttribute("aria-selected") === "true")));
  acts.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.apTab) {
      const t = tabBtn(b.dataset.apTab);
      // Pressed again, it goes back to the first tab (Feed, Overview, Stats).
      (t?.getAttribute("aria-selected") === "true" ? head.querySelector('.pp-tabs [role="tab"]:not([hidden])') : t)?.click();
      markTabs();
      head.querySelector(".app-tab-dd")?.scrollIntoView({ block: "start", behavior: "smooth" });
    } else if (b.matches("[data-ap-more]")) {
      openSheet({ title: name, here, items: moreItems(head, name, toast) });
    }
  });
  row.append(acts);
  markTabs();
  new MutationObserver(markTabs).observe(head.querySelector(".pp-tabs") ?? head, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });

  // Rings.
  if (d.rings?.length) {
    const rings = document.createElement("section");
    rings.className = "ap-rings";
    rings.setAttribute("aria-label", d.ringsLabel ?? "Highlights");
    rings.innerHTML = `<h2>${esc(d.ringsLabel ?? "")}</h2><div class="ap-rings-row">${d.rings.map((r) =>
      `<a class="ap-ring" href="${esc(r.href)}"><i>${pic(r)}</i><span>${esc(r.label)}</span>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</a>`).join("")}</div>`;
    row.append(rings);
  }

  // A player's Follow button and counts load after the page (parts/collection.js): the button joins
  // the row of buttons, first.
  const takeFollow = () => {
    const f = head.querySelector(".pp-follows .pp-follow");
    if (!f) return false;
    f.classList.add("ap-btn", "ap-primary");
    acts.prepend(f);
    return true;
  };
  if (d.kind === "player" && !takeFollow()) {
    const seen = new MutationObserver(() => { if (takeFollow()) seen.disconnect(); });
    seen.observe(head, { childList: true, subtree: true });
    setTimeout(() => seen.disconnect(), 15000);
  }
  fillAvatars(head);
}

export function dressProfiles(root, opts) {
  root.querySelectorAll("header.pp-head[data-app]:not([data-app-prof])").forEach((h) => dressOne(h, opts));
}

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
  const address = new URL(location.href);
  for (const key of ["app-mode", "app-preview", "testShop", "reviewCosmetics", "cupPractice"]) address.searchParams.delete(key);
  const url = address.href;
  if (navigator.share) return navigator.share({ title, url }).catch(() => {});
  navigator.clipboard?.writeText(url).then(() => toast("Link copied"), () => toast("Couldn't copy the link"));
}

// The ⋯ sheet keeps profile links, the team picker and Share. The separate
// scope picker next to the counts opens the player's individual leagues.
function moreItems(head, title, toast) {
  const items = [];
  const picker = head.querySelector("#team-select");
  if (picker) {
    items.push({ heading: "Switch team" });
    [...picker.options].forEach((o, i) => items.push({ label: o.textContent, action: `team-${i}`, current: o.selected,
      run: () => { picker.value = o.value; picker.dispatchEvent(new Event("change", { bubbles: true })); } }));
  }
  const links = head.querySelectorAll(".pp-links a[href^='http']");
  if (links.length) items.push({ heading: "Elsewhere" });
  links.forEach((a, i) => items.push({ label: a.textContent.replace(/\s*↗\s*$/, ""), sub: new URL(a.href).hostname.replace(/^www\./, ""),
    action: `link-${i}`, run: () => window.open(a.href, "_blank", "noopener") }));
  items.push({ heading: "Share" }, { label: "Share this page", sub: "Send a link to it", action: "share", run: () => share(title, toast) });
  return items;
}

function scopeItems(head) {
  const items = [];
  const scope = head.querySelector(".pp-scope");
  if (scope) {
    const tab = head.querySelector('.pp-tabs [aria-selected="true"]')?.dataset.tab;
    scope.querySelectorAll(".pm-pick").forEach((b, i) => items.push({ label: b.querySelector("b")?.textContent ?? b.textContent, sub: b.querySelector("small")?.textContent,
      action: `scope-${i}`, current: b.getAttribute("aria-pressed") === "true", run: () => b.click() }));
    const leagues = scope.querySelectorAll("li");
    if (leagues.length) items.push({ heading: "Their leagues" });
    leagues.forEach((li) => {
      const a = li.querySelector("a"), name = li.querySelector("span")?.textContent ?? "", sub = li.querySelector("small")?.textContent ?? "";
      const href = a && a.getAttribute("href") + (tab ? "&tab=" + encodeURIComponent(tab) : "");
      items.push(href ? { label: name, sub, href } : { label: name, sub, current: true });
    });
  }
  return items;
}

// The original tabs still own selection, URL history and dynamic panels. The
// short row is a set of shortcuts to them, including deep-linked sections.
const primarySections = {
  player: [["feed", "Posts"], ["stats", "Stats"], ["games", "Games"]],
  hero: [["stats", "Stats"], ["players", "Players"], ["matchups", "Matchups"]],
  team: [["overview", "Overview"], ["roster", "Roster"], ["games", "Series"]],
};
function profileSections(head, kind, openSheet, here) {
  const bar = head.querySelector(".pp-tabs");
  if (!bar) return;
  const tabs = () => [...bar.querySelectorAll("[data-tab]")].filter((t) => !t.hidden);
  const primary = new Map(primarySections[kind]);
  const extra = () => tabs().filter((t) => !primary.has(t.dataset.tab));
  const links = document.createElement("nav");
  links.className = "ap-sections";
  links.setAttribute("aria-label", bar.getAttribute("aria-label") || "Sections");
  const setTab = (t) => {
    if (!t?.isConnected) return;
    t.click();
    links.scrollIntoView({ block: "nearest" });
  };
  for (const [id, label] of primary) {
    const t = tabs().find((x) => x.dataset.tab === id);
    if (!t) continue;
    const b = document.createElement("button");
    b.type = "button"; b.dataset.apSection = id; b.textContent = label;
    b.setAttribute("aria-controls", t.getAttribute("aria-controls"));
    b.onclick = () => setTab(t);
    links.append(b);
  }
  const more = document.createElement("button");
  more.type = "button";
  more.setAttribute("aria-haspopup", "dialog");
  more.onclick = () => openSheet({ title: "More sections", here,
    items: extra().map((t) => ({ label: t.textContent.trim(),
      sub: t.dataset.tab === "achievements" ? "Trophy case and rewards" : undefined, current: t.getAttribute("aria-selected") === "true",
      action: "section-" + t.dataset.tab, run: () => setTab(t) })) });
  links.append(more);
  const sync = () => {
    const active = tabs().find((t) => t.getAttribute("aria-selected") === "true");
    const other = active && !primary.has(active.dataset.tab);
    for (const b of links.querySelectorAll("[data-ap-section]")) {
      b.setAttribute("aria-pressed", String(active?.dataset.tab === b.dataset.apSection));
    }
    more.hidden = !extra().length;
    more.textContent = other ? active.textContent.trim() : "More";
    more.setAttribute("aria-label", other ? `${active.textContent.trim()}, more sections` : "More sections");
    more.setAttribute("aria-pressed", String(!!other));
  };
  bar.before(links);
  sync();
  new MutationObserver(sync).observe(bar, { subtree: true, attributes: true, attributeFilter: ["aria-selected", "hidden"], childList: true, characterData: true });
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
  profileSections(head, d.kind, openSheet, here);
  if (d.scope) {
    const selectable = !!head.querySelector(".pp-scope");
    const scope = document.createElement(selectable ? "button" : "span");
    scope.className = "ap-scope";
    scope.textContent = d.scope;
    if (selectable) {
      scope.type = "button";
      scope.setAttribute("aria-haspopup", "dialog");
      scope.setAttribute("aria-label", `Games from ${d.scope}. Change scope`);
      scope.onclick = () => openSheet({ title: "Which games count", items: scopeItems(head), here });
    }
    top.append(scope);
  }
  if (cover) {
    const c = document.createElement("div");
    c.className = `ap-cover${d.kind === "team" ? " ap-blur" : ""}`; c.setAttribute("aria-hidden", "true");
    c.style.setProperty("--ap-cover", `url("${cover.replace(/["\\]/g, "")}")`);
    head.prepend(c);
    head.classList.add("ap-has-cover");
  }

  // Follow joins the action row as soon as the player account loads.
  const acts = document.createElement("div");
  acts.className = "ap-actions";
  const tabBtn = (tab) => head.querySelector(`.pp-tabs [data-tab="${tab}"]`);
  acts.innerHTML = (d.actions ?? []).filter(([t]) => tabBtn(t) && !tabBtn(t).hidden)
    .map(([t, label]) => `<button type="button" class="ap-btn" data-ap-tab="${esc(t)}">${esc(label)}</button>`).join("")
    + `<button type="button" class="ap-btn ap-icon" data-ap-more aria-label="Profile options and sharing" aria-haspopup="dialog">${ICON.more}</button>`;
  const markTabs = () => acts.querySelectorAll("[data-ap-tab]").forEach((b) => b.setAttribute("aria-pressed", String(tabBtn(b.dataset.apTab)?.getAttribute("aria-selected") === "true")));
  acts.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.apTab) {
      const t = tabBtn(b.dataset.apTab);
      // Pressed again, it goes back to the first tab (Feed, Overview, Stats).
      (t?.getAttribute("aria-selected") === "true" ? head.querySelector('.pp-tabs [role="tab"]:not([hidden])') : t)?.click();
      markTabs();
      head.querySelector(".ap-sections")?.scrollIntoView({ block: "start", behavior: "smooth" });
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

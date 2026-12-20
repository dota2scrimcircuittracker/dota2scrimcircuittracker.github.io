// The Gallery tab (#/gallery/<sub-tab>, in the league you were last in; #/<league>/gallery and /cards still work): everyone's
// custom cards first, then the Feed, the Arcana Cup, your card dex, customizing, packs and recycling as sub-tabs, on a full
// page with the site's header and sub-tab bar. The same code as the collection dialog
// (parts/collection.js); the address follows the open sub-tab.
import { app, pageHead, addressOf, setRoutedAt, subtabsMoved, sideBar, keepTabInView } from "../core.js";
import { openCollection } from "../parts/collection.js";
import {localCosmeticsReview} from '../lib/local-cosmetics-review.js';
import {localShopTest} from '../lib/local-shop-test.js';
import {localArcanaIdeas} from '../lib/arcana-ideas.js';
import {localMiniCards} from '../lib/mini-cards.js';
import {localWave3Review} from '../lib/wave3-review.js';
import {applyEquipment} from '../lib/cosmetics.js';
import { GALLERY_TABS as TABS } from "../lib/pagetabs.js";
import { CUP } from "../lib/arcana-cup.js";
import { cardNav } from "../parts/app-gallery.js";

// The page's title by section. The Arcana Cup gets its own name and an info bubble with its rules
// (parts/arcana-cup.js fills both in), so nothing but its tabs sits above the cards.
const SUB = "What the league is pulling and saving, everyone's custom cards, and your own packs and collection.";
const headFor = (tab) => tab === "cup"
  ? [`<span data-cup-title>${CUP.name}</span><button type="button" class="cup-info-btn" data-cup-info aria-label="How the Arcana Cup works and what you win">i</button>`, ""]
  : ["Gallery", SUB];

// bare: opened at #/gallery, so the address keeps no league in it.
export function renderGallery(src, segment, bare = false) {
  if (segment === "log") segment = "feed"; // the Feed replaced the Log
  if (segment === "gallery") segment = ""; // Gallery moved to plain #/gallery
  if (segment && !TABS.some(([, , value]) => value === segment)) {
    app.innerHTML = `${pageHead(src.kicker, "Card page unavailable")}<p><a href="#/gallery">Browse cards</a> · <a href="#/gallery/feed">Go to Feed</a></p>`;
    return;
  }
  // ?arcanaIdeas=1 on loopback: prototypes of arcana ideas (lib/arcana-ideas.js), in place of the Gallery.
  const ideas=localArcanaIdeas();
  if(ideas){
    app.innerHTML=`${pageHead(src.kicker,ideas.round==="2"?"Arcana ideas, round 2":"Arcana ideas",ideas.round==="2"?"Five takes each on Split Frame, Twin Card and Living Border. Local preview only: nothing here is live or saved.":"Nine prototypes on real cards. Local preview only: nothing here is live or saved.")}${ideas.html}`;
    ideas.wire(app);
    return;
  }
  // ?wave3=1 on loopback: the November 3 wave on real cards (lib/wave3-review.js), in place of the Gallery.
  const wave3=localWave3Review();
  if(wave3){
    app.innerHTML=`${pageHead(src.kicker,"Wave 3 cosmetics",`${wave3.count} new items on real cards. Approve, ask for changes or cut each one, with a note if you like. Local only: nothing here is live.`)}${wave3.html}`;
    wave3.wire(app);
    return;
  }
  // ?miniCards=1 on loopback: every card in the Winter Mini pull pool (lib/mini-cards.js), in place of the Gallery.
  const miniCards=localMiniCards();
  if(miniCards){
    app.innerHTML=`${pageHead(src.kicker,"Winter Mini player cards","Every confirmed mini player (captains and players) and their cards. Every card Winter player packs can deal. The cards players made move up to the rarest slots; generated cards fill the rest, so each player has a common, rare, epic and legendary. Local review only.")}<div class="mc-host"></div>`;
    return miniCards.mount(app.querySelector('.mc-host'));
  }
  const open = (TABS.find(([, , s]) => s === (segment ?? "")) ?? TABS[0])[0];
  const bar = `<div class="pp-tabs" role="tablist" aria-label="Gallery sections">${TABS.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === open}" tabindex="${id === open ? 0 : -1}">${label}</button>`).join("")}</div>`;
  app.innerHTML = `${pageHead(src.kicker, "Gallery", SUB, bar)}<div class="collection-host"></div>`;
  const selectSection = document.documentElement.classList.contains("app-mode") ? cardNav(app, TABS) : null;
  if (selectSection && open === "customize") {
    const host = app.querySelector(".collection-host");
    host.innerHTML = '<div class="app-editor-access"><a href="#/gallery/collection">Back to Cards</a><p role="status">Loading your design…</p></div>';
  }
  const setHead = (tab) => {
    selectSection?.(tab);
    const [title, sub] = headFor(tab), h1 = app.querySelector(".page-head h1"), p = app.querySelector(".page-head .pp-sub");
    h1.innerHTML = title; p.textContent = sub; p.hidden = !sub;
    if (selectSection && tab !== "cup") h1.textContent = TABS.find(([id]) => id === tab)[1];
    app.querySelectorAll("[data-cup-lanes], [data-cup-when]").forEach((el) => el.remove());
    if (tab === "cup") { // the Artistic / Funny switch, and the round and its clock at the top right
      h1.insertAdjacentHTML("afterend", '<div class="cup-lanes" data-cup-lanes></div>');
      app.querySelector(".page-head .kicker").insertAdjacentHTML("afterend", '<div class="cup-when" data-cup-when></div>');
    }
  };
  setHead(open);
  const tabBar = app.querySelector(".pp-tabs");
  if (subtabsMoved()) sideBar([{ label: "Sections", el: tabBar }], () => tabBar.querySelector('[aria-selected="true"]')?.textContent.trim());
  const revealTab = keepTabInView(tabBar);
  // ?slot=<n> (1-based, from a profile's empty "Add card" slot) opens Customize on that card.
  const slot = Number(new URLSearchParams(location.search).get("slot"));
  const shopTest=localShopTest(), review=shopTest?null:localCosmeticsReview();
  if(shopTest)app.querySelector('.collection-host').insertAdjacentHTML('beforebegin','<p class="local-collection-review">Local shop test · Fake account with test tokens, saved in this browser only. Nothing reaches a real account. <a href="?testShop=reset#/gallery/shop">Reset to 30</a></p>');
  if(review)app.querySelector('.collection-host').insertAdjacentHTML('beforebegin',`<p class="local-collection-review">Local cosmetics review · ${review.all?'Every item unlocked, local-only ones included':'New borders, finishes &amp; signatures only'}. Saved designs stay in this browser.</p>`);
  return openCollection({
    ...(shopTest??review),
    slot: Number.isSafeInteger(slot) && slot >= 1 ? slot - 1 : null,
    page: app.querySelector(".collection-host"), tabBar, tab: open,
    onTab: (t) => {
      setHead(t);
      const s = TABS.find(([id]) => id === t)[2];
      const url = new URL(addressOf(`${bare || selectSection ? "#" : src.root}/gallery${s ? `/${s}` : ""}`), location.href);
      if (review) url.searchParams.set("reviewCosmetics", review.all ? "all" : "1");
      if (shopTest) url.searchParams.set("testShop", "1");
      if (new URLSearchParams(location.search).has("cupPractice")) url.searchParams.set("cupPractice", "1");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
      setRoutedAt(location.href);
      // The collection redraws in place. Sync the app's active tab and editor
      // without routing a second time and losing the current pack or card.
      if (selectSection) window.dispatchEvent(new HashChangeEvent("hashchange"));
      requestAnimationFrame(() => revealTab());
    },
  });
}

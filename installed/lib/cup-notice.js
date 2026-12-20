// Arcana Cup launch notice: once per visitor, until entries close, a small card asks them to
// design a card and enter it. Dismissed (either button) it never shows again for this cup.
// Players with a collection also get it in their notifications (the Worker's cupOpening), which
// puts this card away.
import { CUP } from "./arcana-cup.js";

const SEEN_KEY = `cup-notice-${CUP.id}`;
const DAY = 864e5;

// Shown only while entries are open and the visitor hasn't dismissed it.
export const shouldShowCupNotice = (now, seen, cup = CUP) => !seen && now < cup.votingAt;

// "7 days left" ... "2 days left", then "Last day" for the final 24 hours.
export function timeLeft(now, cup = CUP) {
  const days = Math.ceil((cup.votingAt - now) / DAY);
  return days >= 2 ? `${days} days left` : "Last day";
}

// The notification every player with a collection gets once, when a cup opens for entries.
export const openingText = (cup = CUP) => `${cup.name} is open. Enter up to ${cup.maxEntries} of your cards by ${closesText(cup)}, when voting starts. The top 3 in each lane become Arcana player cards for ${cup.packs}.`;

// When entries close, in the league's time zone: "Fri, Jan 1, 12 AM ET".
export const closesText = (cup = CUP) => `${new Date(cup.votingAt).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric" })} ET`;

function seen() { try { return !!localStorage.getItem(SEEN_KEY); } catch { return false; } }
function markSeen() { try { localStorage.setItem(SEEN_KEY, "1"); } catch { /* not remembered */ } }

let card = null, watch = null;
function close() { markSeen(); watch?.disconnect(); watch = null; card?.remove(); card = null; }
export const dropCupNotice = (id) => { if (id === CUP.id) close(); };

function show(go) {
  if (card || !shouldShowCupNotice(Date.now(), seen())) return;
  card = document.createElement("div");
  card.className = "tour-invite cup-notice";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Arcana Cup");
  card.innerHTML = `<b>${CUP.name} is open</b><em>${timeLeft(Date.now())}</em>
    <span>This one is for ${CUP.packs}. Design a card and enter up to ${CUP.maxEntries} by ${closesText()}.
    The top 3 in each lane become Arcana player cards.</span>
    <div class="tour-btns"><button type="button" class="tour-btn cup-later">Later</button><button type="button" class="tour-btn tour-primary cup-go">Enter the Cup</button></div>`;
  card.querySelector(".cup-later").onclick = close;
  card.querySelector(".cup-go").onclick = () => { close(); go("#/gallery/cup"); };
  // In the app the floating notice covers the card votes and pack controls.
  // Show the Cup and its deadline after the first Feed post, in the page's scroll flow.
  const app = document.querySelector(".app-mode #app");
  if (app) {
    card.classList.add("app-cup-banner");
    card.setAttribute("role", "region");
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.append(card.querySelector("b"), card.querySelector("em"));
    details.append(summary, card.querySelector("span"));
    card.prepend(details);
    const later = card.querySelector(".cup-later");
    later.setAttribute("aria-label", "Dismiss Cup notice");
    later.textContent = "×";
    const place = () => {
      const first = app.querySelector('.collection-body[data-collection-view="feed"] .feed-list > .feed-post');
      if (!first) card.remove();
      else if (first.nextElementSibling !== card) first.after(card);
    };
    watch = new MutationObserver(place);
    watch.observe(app, { childList: true, subtree: true });
    place();
  } else document.body.append(card);
}

// here() is the current "#/..." route; go(href) navigates in-app.
export function initCupNotice({ go, here }) {
  if (!shouldShowCupNotice(Date.now(), seen())) return;
  // After the first page renders, and never on top of the tour or its invite.
  const wait = Date.now() + 8000;
  const tick = () => {
    if (!shouldShowCupNotice(Date.now(), seen())) return;
    if (here().startsWith("#/gallery/cup")) return markSeen();
    const busy = document.querySelector(".tour-invite:not(.cup-notice)") || document.body.classList.contains("touring") || document.body.classList.contains("tour-pick");
    if (busy || (!document.getElementById("app")?.children.length && Date.now() < wait)) return void setTimeout(tick, 1000);
    // Checked again when it shows: the tour invite may have appeared in the meantime.
    setTimeout(() => (document.querySelector(".tour-invite") ? tick() : show(go)), 1500);
  };
  tick();
}

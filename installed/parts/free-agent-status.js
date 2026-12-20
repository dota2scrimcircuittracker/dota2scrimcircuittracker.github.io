// A free agent's status on their profile (lib/free-agents.js): everyone sees a live listing's
// status under the name; on your own profile it asks you to set one or keep it current. A card in
// the corner of the other pages sends you there when it's due.
import { esc, SOURCES, ALL_DIVS, divLite, here, navigate, playerHref } from "../core.js";
import { steamAccount, getFreeAgent, saveFreeAgent, deleteFreeAgent } from "../lib/store.js";
import { STATUSES, statusOf, isStale, statusPrompt, canSwitch, STALE_DAYS, ASK_AGAIN_DAYS } from "../lib/free-agents.js";
import { playoffs, NEXT_SEASON } from "../lib/divisions.js";
import { rosterTeams } from "../lib/scheduler.js";

const DAY = 864e5, CARD_AGAIN_DAYS = 7;
const BOARD = () => `${SOURCES.all.root}/free-agents`;

// "Don't ask until" times, per account in this browser.
const until = (k, a) => { try { return Number(localStorage.getItem(`fa-${k}-${a}`)) || 0; } catch { return 0; } };
const wait = (k, a, days) => { try { localStorage.setItem(`fa-${k}-${a}`, String(Date.now() + days * DAY)); } catch { /* asks again next visit */ } };
// The corner card closed in this window: a fresh window asks again.
const closedHere = (a) => { try { return sessionStorage.getItem(`fa-card-${a}`) === "1"; } catch { return false; } };
const closeHere = (a) => { try { sessionStorage.setItem(`fa-card-${a}`, "1"); } catch { /* asks again next page load */ } };

export function loadFreeAgentStyles() {
  if (document.querySelector("link[data-fa-css]")) return;
  const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "free-agents.css" });
  link.dataset.faCss = "";
  document.head.append(link);
}

// On any AD2L roster this season? Null when a division didn't load, so nobody is asked by mistake.
async function rostered(account) {
  const leagues = await Promise.all(ALL_DIVS.map(async (key) => ({ key, data: await divLite(key).catch(() => null) })));
  if (rosterTeams(account, leagues).length) return true;
  return leagues.some((l) => !l.data) ? null : false;
}
async function promptFor(account, listing) {
  const onRoster = listing ? null : await rostered(account);
  return statusPrompt({ listing, onRoster, offseason: playoffs, quietUntil: until("quiet", account) });
}
const agoDays = (d) => { const n = Math.floor((Date.now() - d) / DAY); return n < 1 ? "today" : n === 1 ? "yesterday" : `${n} days ago`; };

const live = { me: steamAccount, get: getFreeAgent, save: saveFreeAgent, remove: deleteFreeAgent };

// Adds the status to the profile of account `key`, inside its header (host holds .page-head).
export async function mountFreeAgentStatus(host, key, api = live) {
  const head = host.querySelector(".page-head");
  const [me, listing] = await Promise.all([api.me().catch(() => null), api.get(key)]);
  const own = Number(me) === Number(key);
  const kind = own ? await promptFor(me, listing) : null;
  if (!head?.isConnected) return;
  head.querySelectorAll(".pp-fa, .fa-ask").forEach((x) => x.remove());
  const fresh = listing && !isStale(listing);
  if (!fresh && !kind) return;
  loadFreeAgentStyles();

  if (fresh) {
    const st = statusOf(listing.status);
    const p = document.createElement("p");
    p.className = `pp-fa fa-s-${listing.status}`;
    p.innerHTML = `<a href="${BOARD()}">${esc(st?.label ?? "")}</a> <span>${listing.status === "stack" ? "needs " : ""}${[...listing.positions].sort().map((n) => `Pos ${n}`).join(", ")} · updated ${agoDays(listing.updatedAt)}</span>`;
    (head.querySelector(".pp-sub") ?? head.querySelector("h1")).after(p);
  }
  if (!kind) return;

  const box = document.createElement("section");
  box.className = `fa-ask${kind === "listed" ? "" : " fa-ask-due"}`;
  box.setAttribute("aria-label", "Your free agent status");
  const title = { new: "Are you looking for a team?", roster: `Is your team staying together for ${NEXT_SEASON.long}?`, due: "Is your status still right?", hidden: "Your listing is hidden", listed: "Your free agent status" }[kind];
  const text = { new: "You're not on an AD2L roster. Set a status so captains can find you.",
    roster: "If not, or you're open to a move, set a status so captains can find you.",
    due: `You last updated it ${listing ? agoDays(listing.updatedAt) : ""}. Listings drop off the board after ${STALE_DAYS} days.`,
    hidden: `It wasn't updated for ${STALE_DAYS} days. Confirm your status to put it back on the board.`,
    listed: "Shown here and on the Free agents board." }[kind];
  box.innerHTML = `<div class="fa-ask-text"><b>${title}</b> <span>${text}</span></div>
    <div class="fa-ask-pick" role="group" aria-label="Status">${STATUSES.map((s) => `<button type="button" class="fa-filter" data-status="${s.id}" aria-pressed="${listing?.status === s.id}" title="${esc(s.sub)}">${esc(s.label)}</button>`).join("")}</div>
    <div class="fa-ask-acts">${kind === "due" || kind === "hidden" ? `<button type="button" class="primary" data-act="keep">Yes, still right</button>` : ""}
      ${listing ? `<button type="button" class="linkish" data-act="edit">Edit listing</button><button type="button" class="linkish" data-act="found">Found a team</button>`
        : `<button type="button" class="linkish" data-act="no">${kind === "roster" ? "Staying with my team" : "Not looking"}</button>`}</div>
    <p class="fa-ask-msg" role="alert"></p>`;
  head.append(box);

  const run = async (fn) => {
    box.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    try { await fn(); await mountFreeAgentStatus(host, key, api); }
    catch (e) {
      console.warn(e);
      box.querySelector(".fa-ask-msg").textContent = `Couldn't save it: ${e.message}`;
      box.querySelectorAll("button").forEach((b) => { b.disabled = false; });
    }
  };
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const to = b.dataset.status;
    if (to) {
      // A new listing, or one to or from a stack, needs more than a status: finish on the form.
      if (listing && canSwitch(listing.status, to)) run(() => api.save({ ...listing, status: to }));
      else navigate(`${BOARD()}?post=${to}`);
    }
    if (b.dataset.act === "keep") run(() => api.save(listing));
    if (b.dataset.act === "edit") navigate(`${BOARD()}?post=${listing.status}`);
    if (b.dataset.act === "no") { wait("quiet", me, ASK_AGAIN_DAYS); box.remove(); }
    if (b.dataset.act === "found" && confirm("Take your listing off the Free agents board?")) run(async () => { await api.remove(); wait("quiet", me, ASK_AGAIN_DAYS); });
  });
}

// The corner card, for a signed-in player with no status (every fresh window until they set one or
// say they're not looking), or with one that needs confirming (at most once a week).
// Never over the tour or another notice, nor where the status is already asked.
export async function initFreeAgentCard(api = live, pause = 1500) {
  // The app has a permanent entry on Me. Never cover a post with a second invitation.
  if (document.documentElement.classList.contains("app-mode")) return;
  const me = await api.me().catch(() => null);
  if (me == null || closedHere(me)) return;
  const listing = await api.get(me);
  if (listing && until("card", me) > Date.now()) return;
  const kind = await promptFor(me, listing);
  if (!kind || kind === "listed") return;
  const there = () => here().includes(`/player/${me}`) || here().includes("/free-agents");
  const tick = () => {
    if (there()) return;
    if (document.querySelector(".tour-invite, .notice-stack > *") || document.body.matches(".touring, .tour-pick")) return void setTimeout(tick, 3000);
    const card = document.createElement("div");
    card.className = "tour-invite cup-notice";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Free agent status");
    card.innerHTML = `<b>${kind === "new" ? "Looking for a team?" : kind === "roster" ? `Is your team staying for ${NEXT_SEASON.long}?` : "Is your free agent status still right?"}</b>
      <span>${kind === "roster" ? "Let captains know on your profile if you're looking or open to a move." : kind === "new" ? "Set your status on your profile so captains can find you." : "Update your status on your profile to stay on the Free agents board."}</span>
      <div class="tour-btns"><button type="button" class="tour-btn" data-x>Later</button><button type="button" class="tour-btn tour-primary" data-go>Update my status</button></div>`;
    const close = () => { closeHere(me); if (listing) wait("card", me, CARD_AGAIN_DAYS); card.remove(); removeEventListener("hashchange", onMove); };
    const onMove = () => { if (there()) close(); };
    addEventListener("hashchange", onMove);
    card.querySelector("[data-x]").onclick = close;
    card.querySelector("[data-go]").onclick = async () => { close(); navigate(await import("./me.js").then((m) => m.myProfileHref()).catch(() => null) ?? playerHref(SOURCES.ad2l, String(me))); };
    document.body.append(card);
  };
  setTimeout(tick, pause);
}

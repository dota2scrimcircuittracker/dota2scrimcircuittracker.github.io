// The installed app's Packs page. Keep the original Open action, pack index and
// reveal handler as the source of truth. Only the arrangement changes here.
import { packName } from "../lib/pack-types.js";

export const appPacks = (host) => !!host.closest(".app-mode .collection-page");
const behavior = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";

export function arrangePacks(host, packs) {
  if (!appPacks(host)) return;
  const intro = host.querySelector(".pack-intro");
  const info = document.createElement("details");
  info.className = "app-pack-info";
  info.innerHTML = "<summary>Contents &amp; odds</summary>";
  info.append(...intro.querySelectorAll(":scope > p, :scope > details"));
  intro.append(info);
  const signIn = host.querySelector("[data-signin]");
  if (signIn) {
    signIn.classList.add("app-pack-connect");
    signIn.textContent = "Connect Steam to see your packs";
    info.before(signIn);
  }
  const guide = intro.querySelector(".pack-offer-guide");
  if (guide) host.append(guide);

  // Identical packs use the first available index. Redrawing after a successful
  // open recalculates the count and indices, including non-adjacent upgrades.
  const groups = new Map();
  for (const button of host.querySelectorAll(".pack-box.available")) {
    const key = packs?.[button.dataset.open] ?? (button.hasAttribute("data-wp-open") ? "player" : "sealed");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(button);
  }
  for (const [kind, [first, ...copies]] of groups) {
    copies.forEach((b) => b.remove());
    const title = first.querySelector("strong");
    if (kind === "common") title.textContent = packName(kind);
    if (copies.length) title.insertAdjacentHTML("beforeend", ` <b>×${copies.length + 1}</b>`);
    first.insertAdjacentHTML("beforeend", '<span class="app-pack-open">Open</span>');
  }
}

// In any reveal order, skip cards already flipped and wrap back to the first
// one still face down. The only action left once they're all up is to return.
export function packStep(revealed, current) {
  if (!revealed[current]) return { label: "Reveal card", index: current };
  const next = revealed.indexOf(false, current + 1);
  const index = next < 0 ? revealed.indexOf(false) : next;
  return { label: index < 0 ? "Back to packs" : "Next card", index };
}

// Native horizontal scrolling gives the phone control of gestures and vertical
// scrolling. Numbered buttons also let you jump to a pull without swiping.
export function mountPackDeck(results) {
  if (!appPacks(results)) return;
  const row = results.querySelector(".reward-row, .wp-pulls");
  const cards = [...row.querySelectorAll(":scope > .reward-card, :scope > .wp-pull")];
  if (!cards.length) return;
  const flipped = (card) => card.classList.contains("revealed");
  const flip = (card) => {
    if (!flipped(card)) (card.querySelector("[data-wp-flip]") ?? card).click();
  };
  results.classList.add("app-pack-deck");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "Pack cards");
  row.insertAdjacentHTML("afterend", `<div class="app-pack-steps" role="group" aria-label="Choose a card">
    ${cards.map((_, i) => `<button type="button">${i + 1}</button>`).join("")}
  </div><div class="app-pack-actions">
    <button type="button" data-pack-advance></button>
    <button type="button" data-pack-all>Reveal all</button>
  </div>`);
  const steps = [...results.querySelectorAll(".app-pack-steps button")];
  const advance = results.querySelector("[data-pack-advance]");
  const all = results.querySelector("[data-pack-all]");
  let current = 0;
  function update() {
    const step = packStep(cards.map(flipped), current);
    advance.textContent = step.label;
    all.hidden = step.index < 0;
    steps.forEach((step, i) => {
      const open = flipped(cards[i]);
      step.setAttribute("aria-current", String(i === current));
      const detail = cards[i].getAttribute("aria-label") || cards[i].querySelector(".wp-rarity")?.textContent;
      step.setAttribute("aria-label", `Card ${i + 1} of ${cards.length}, ${open ? detail || "revealed" : "face down"}`);
      if (open) step.style.setProperty("--tone", cards[i].style.getPropertyValue("--rarity"));
      step.classList.toggle("opened", open);
    });
  }
  const go = (i) => {
    const card = cards[i];
    row.scrollTo({ left: card.offsetLeft + (card.offsetWidth - row.clientWidth) / 2, behavior: behavior() });
  };
  steps.forEach((step, i) => { step.onclick = () => go(i); });
  row.addEventListener("scroll", () => {
    const center = row.scrollLeft + row.clientWidth / 2;
    const i = cards.findIndex((c) => Math.abs(c.offsetLeft + c.offsetWidth / 2 - center) < c.offsetWidth / 2 + 1);
    if (i !== -1 && i !== current) { current = i; update(); }
  }, { passive: true });
  row.addEventListener("click", (e) => {
    const card = e.target.closest(".reward-card, .wp-pull");
    if (!card) return;
    const i = cards.indexOf(card);
    if (e.isTrusted && i !== current && i >= 0) go(i);
    update();
  });
  advance.onclick = () => {
    const { index } = packStep(cards.map(flipped), current);
    if (index === current) return flip(cards[current]);
    if (index >= 0) return go(index);
    const packs = results.closest(".collection-body").querySelector(".pack-switch, .app-pack-info");
    packs.querySelector("[aria-selected=true], summary").focus({ preventScroll: true });
    packs.scrollIntoView({ block: "start", behavior: behavior() });
  };
  all.onclick = () => {
    // Reveal in place. Don't trigger navigation for each offscreen card.
    cards.forEach(flip);
    advance.focus({ preventScroll: true });
  };
  update();
}

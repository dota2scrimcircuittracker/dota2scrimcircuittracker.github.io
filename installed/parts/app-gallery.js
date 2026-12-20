// The installed app hides the site's long row of tabs. These use the regular
// routes so Back and the Home tab still work. Me keeps the rest of the sections.
export function cardNav(app, tabs) {
  const head = app.querySelector(".page-head");
  const nav = document.createElement("nav");
  nav.className = "app-card-nav";
  nav.setAttribute("aria-label", "Cards");
  const keys = ["gallery", "collection", "packs", "recycle", "shop", "cup"]
    .filter((key) => tabs.some(([id]) => id === key));
  const local = new URLSearchParams();
  if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    const query = new URLSearchParams(location.search);
    for (const key of ["testShop", "reviewCosmetics", "cupPractice"]) {
      if (query.has(key)) local.set(key, query.get(key).replace(/-reset$/, "").replace(/^reset$/, "1"));
    }
  }
  const cardLinks = () => keys.map((key) => {
    const [, label, segment] = tabs.find(([id]) => id === key);
    return `<a href="#/gallery${segment ? "/" + segment : ""}${local.size ? "?" + local : ""}" data-section="${key}">${label}</a>`;
  }).join("");
  head.after(nav);
  nav.addEventListener("click", (event) => {
    const a = event.target.closest("a");
    if (!a) return;
    // Respect the collection's busy lock, particularly while opening a pack.
    if (a.hasAttribute("aria-current") || app.querySelector(`[data-tab="${a.dataset.section}"]:disabled`)) event.preventDefault();
  });
  return (current) => {
    nav.innerHTML = cardLinks();
    nav.hidden = !keys.includes(current);
    head.classList.toggle("app-card-heading", !nav.hidden && current !== "cup");
    for (const a of nav.children) {
      if (a.dataset.section === current) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    const active = nav.querySelector("[aria-current]");
    if (active) nav.scrollLeft = active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.clientWidth) / 2;
  };
}

// Keep a newly opened pack's items near the top. Reparent the existing
// controls, so preview, card selection and saving still use their own handlers.
export function collectionPanel(body, { label, preview, editing, editable, signIn }) {
  const panel = document.createElement("details");
  panel.className = "app-design-panel";
  const summary = document.createElement("summary");
  summary.textContent = preview ? "Card preview" : editable ? `Design & settings · ${label}` : "Card preview";
  const slots = body.querySelector(".card-slots"), prefs = body.querySelector(".card-preferences");
  const card = body.querySelector(".dex-card-preview");
  panel.append(summary, card, slots);
  if (prefs) panel.append(prefs);
  panel.open = preview || editing;
  body.querySelector(".dex-progress").after(panel);
  if (!editable) {
    const button = document.createElement("button");
    button.className = "app-dex-login";
    button.type = "button";
    button.textContent = "Connect Steam to see your collection";
    button.onclick = signIn;
    panel.before(button);
  }
  for (const group of body.querySelectorAll(".dex-chips")) {
    const active = group.querySelector('[aria-pressed="true"]');
    if (active) group.scrollLeft = active.offsetLeft - group.offsetLeft - 20;
  }
  if (preview && !editing) panel.scrollIntoView({ block: "start" });
}

const normalize = (text) => String(text ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export function matchCards(cards, query, nameOf, teamOf) {
  const terms = normalize(query).trim().split(/\s+/);
  if (!terms[0]) return cards;
  return cards.filter((c) => {
    const text = normalize([nameOf(c), teamOf(c), c.name ?? `Card ${c.slot + 1}`].join(" "));
    return terms.every((term) => text.includes(term));
  });
}

// One screen of cards at a time. A player can go from a grid page to large
// cards and back without losing their place or instantiating the entire league.
export function galleryPage(total, index, large) {
  const size = large ? 1 : 6;
  const start = Math.floor(Math.max(0, Math.min(index, total - 1)) / size) * size;
  return { start, end: Math.min(start + size, total), size };
}

const gridIcon = '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>';
const singleIcon = '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 16h8"/>';
const icon = (shape) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${shape}</svg>`;

export function phoneGallery(body, { viewer, signIn, sort, select, nameOf, teamOf, isNew, paint, wire, filter }) {
  const panel = document.createElement("section");
  panel.className = "phone-gallery";
  panel.setAttribute("aria-label", "Player card gallery");
  panel.innerHTML = `<div class="ag-tools">
    <label class="ag-search">${icon('<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>')}
      <input type="search" aria-label="Find a player, team or card" placeholder="Player, team or card" autocomplete="off" enterkeyhint="search"></label>
    <select aria-label="Sort cards" data-gallery-sort><option value="newest">Newest</option><option value="rarity">Rarity</option><option value="votes">Votes</option><option value="name">Name</option></select>
    <button type="button" data-layout></button></div>
    <div class="ag-summary"><span role="status"></span>
      ${viewer == null ? '<button type="button" data-signin>Sign in to rate</button>' : '<button type="button" data-gallery-unrated aria-pressed="false">Unrated by me</button>'}
    </div>
    ${filter}<div class="gallery-grid" data-page-fit></div>
    <div class="ag-empty" hidden><p></p><button type="button">Clear filters</button></div>
    <nav class="ag-pages" aria-label="Browse cards"><button type="button" data-prev>‹ Prev</button>
      <span aria-live="polite"></span><button type="button" data-next>Next ›</button></nav>`;
  body.replaceChildren(panel);
  const find = (sel) => panel.querySelector(sel);
  const grid = find(".gallery-grid"), search = find("input"), order = find("select");
  const layout = find("[data-layout]"), unrated = find("[data-gallery-unrated]");
  const pages = find(".ag-pages"), empty = find(".ag-empty");
  const saved = history.state?.cardGallery;
  let large = false, index = saved?.index ?? 0, matches = [], timer;
  try { large = localStorage.getItem("app-gallery-large") === "1"; } catch {}
  order.value = sort;
  search.value = saved?.query ?? "";
  if (unrated) unrated.ariaPressed = String(!!saved?.unrated);
  wire(grid);

  function render() {
    if (!grid.isConnected) return;
    const { start, end, size } = galleryPage(matches.length, index, large);
    index = start;
    const cards = matches.slice(start, end);
    history.replaceState({ ...history.state, cardGallery: { index, query: search.value, unrated: unrated?.ariaPressed === "true" } }, "");
    const fresh = matches.filter(isNew).length;
    find('[role="status"]').textContent = `${matches.length} card${matches.length === 1 ? "" : "s"}${fresh ? ` · ${fresh} new` : ""}`;
    layout.setAttribute("aria-label", large ? "Show grid" : "Show large cards");
    layout.innerHTML = icon(large ? gridIcon : singleIcon);
    grid.classList.toggle("ag-large", large);
    empty.hidden = !!cards.length;
    if (!cards.length) {
      const filtering = search.value.trim() || unrated?.ariaPressed === "true";
      find(".ag-empty p").textContent = filtering ? "No cards match these filters." : "No custom cards yet.";
      find(".ag-empty button").hidden = !filtering;
    }
    pages.hidden = matches.length <= size;
    find("[data-prev]").disabled = start === 0;
    find("[data-next]").disabled = end === matches.length;
    find(".ag-pages span").textContent = matches.length ? `${large ? end : `${start + 1}–${end}`} of ${matches.length}` : "";
    grid.replaceChildren(...cards.map((card) => {
      const fig = document.createElement("figure");
      fig.dataset.gallery = `${card.account}:${card.slot}`;
      fig.classList.toggle("gallery-new", isNew(card));
      return fig;
    }));
    cards.forEach((card, i) => paint(grid.children[i], card));
  }
  function refresh(reset = false) {
    if (!panel.isConnected) return;
    if (reset) index = 0;
    matches = matchCards(select(order.value, unrated?.ariaPressed === "true"), search.value, nameOf, teamOf);
    render();
  }
  function step(direction) {
    const { start, end, size } = galleryPage(matches.length, index, large);
    if (direction > 0 ? end === matches.length : !start) return;
    index = start + size * direction;
    render();
    if (grid.getBoundingClientRect().top < 48) grid.scrollIntoView({ block: "start" });
  }
  find("[data-prev]").onclick = () => step(-1);
  find("[data-next]").onclick = () => step(1);
  find("[data-signin]")?.addEventListener("click", signIn);
  if (unrated) unrated.onclick = () => {
    unrated.ariaPressed = String(unrated.ariaPressed !== "true");
    refresh(true);
  };
  layout.onclick = () => {
    large = !large;
    try { localStorage.setItem("app-gallery-large", large ? "1" : "0"); } catch {}
    render();
  };
  search.oninput = () => { clearTimeout(timer); timer = setTimeout(() => refresh(true), 130); };
  search.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) search.blur(); };
  order.onchange = () => {
    try { localStorage.setItem("gallery-sort", order.value); } catch {}
    refresh(true);
  };
  find(".ag-empty button").onclick = () => {
    search.value = "";
    if (unrated) unrated.ariaPressed = "false";
    refresh(true);
    search.focus();
  };
  let down;
  grid.addEventListener("touchstart", (e) => {
    down = e.touches.length === 1 ? e.touches[0] : null;
  }, { passive: true });
  grid.addEventListener("touchcancel", () => { down = null; });
  grid.addEventListener("touchend", (e) => {
    if (!down) return;
    const dx = e.changedTouches[0].clientX - down.clientX, dy = e.changedTouches[0].clientY - down.clientY;
    down = null;
    if (Math.abs(dx) > Math.max(55, 2 * Math.abs(dy))) step(dx < 0 ? 1 : -1);
  }, { passive: true });
  refresh();
  return refresh;
}

import { visitGuard } from "../lib/visit.js";
// A past mini's Draft page (#/<mini>/draft): its player auction, pick by pick, read against how the
// mini went. The numbers come from lib/auction.js; the auction itself from public/data/<mini>-auction.json
// (the sync's --mini mode). Tabs (lib/pagetabs.js DRAFT_PAGE_TABS): Draft board, Value, Teams, Bid wars,
// Market. Charts are small inline SVGs with one shared hover tooltip (data-tip on each mark); a player's dot or bar
// opens their page. Players go by the name the rest of the site uses, not the one they signed up with.
import { app, pageHead, esc, fmt, floorOf, teamLink, playerHref, playerTabs, wirePlayerTabs, sortableTable, playerCommonNames } from "../core.js";
import { pageTabs, DRAFT_PAGE_TABS } from "../lib/pagetabs.js";
import { readDraft, market, bidWars, fitLine, placeLabels } from "../lib/auction.js";
import { nicknameOf } from "../lib/nicknames.js";
import { tierList } from "../lib/tiers.js";
import { hasDetails } from "../lib/stats.js";
import { tierRef } from "../parts/tiers.js";
import { loading, errorBox } from "../parts/lanes.js";
import { NEXT_MINI, miniStatus } from "../lib/minis.js";

const money = (v) => (v == null ? "—" : `$${fmt(Math.round(v))}`);
const signed = (v) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}`);
const clock = (s) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const ordinal = (n) => `${n}${[, "st", "nd", "rd"][n % 100 >> 3 ^ 1 && n % 10] || "th"}`;
const POS = ["Carry", "Mid", "Offlane", "Soft support", "Hard support"];

// A player's own 1–5 rating for each position: five cells, brighter = keener. Their top ones are marked.
const posCells = (l) => `<span class="au-pos" title="${l.pos.map((v, i) => `Pos ${i + 1} ${POS[i]}: ${v ?? "—"}/5`).join("\n")}">${l.pos.map((v, i) => `<b class="${l.main_pos.includes(i + 1) ? "au-top" : ""}" style="--v:${v ?? 0}">${i + 1}</b>`).join("")}</span>`;
const who = (src, l) => (l.account_id ? `<a href="${playerHref(src, String(l.account_id))}">${esc(l.name)}</a>` : esc(l.name));
const team = (src, t) => teamLink(src, `Team ${t.captain ?? t}`, t.team ?? null);
const lotTeam = (src, name, id) => (name ? teamLink(src, `Team ${name}`, id) : "—");
const tierTag = (l) => (l.tier ? `<span class="rc-tier t-${l.tier}" title="${l.tier} tier in the mini">${l.tier}</span>` : "");

// ---------- charts ----------

// Full-width charts get a wide, short canvas on big screens; phones a small one, so text stays legible.
const PHONE = () => matchMedia("(max-width: 560px)").matches;
const canvas = (wide) => (PHONE() ? { W: 380, H: 320 } : wide && matchMedia("(min-width: 900px)").matches ? { W: 1200, H: 400 } : {});
// A chart mark that opens the player's page. Out of the tab order: every player is linked in the lists too.
const mark = (href, tip, label, inner) => (href ? `<a class="au-mark" href="${href}" tabindex="-1" aria-label="${esc(label)}" data-tip="${esc(tip)}">${inner}</a>` : `<g class="au-mark" data-tip="${esc(tip)}">${inner}</g>`);
const W = 640, H = 300, WIDTH = W, HEIGHT = H, PAD = { l: 60, r: 16, t: 14, b: 44 };
const scale = (lo, hi, a, b) => (v) => (hi === lo ? (a + b) / 2 : a + ((v - lo) / (hi - lo)) * (b - a));
const ticks = (lo, hi, n = 5) => { const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / n || 1))); const s = [1, 2, 5, 10].map((m) => m * step).find((x) => (hi - lo) / x <= n) ?? step * 10; const out = []; for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) out.push(v); return out; };
function axes(x, y, xt, yt, { xFmt = String, yFmt = String, xLabel = "", yLabel = "", W = WIDTH, H = HEIGHT } = {}) {
  return `<g class="au-grid">${yt.map((v) => `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${PAD.l - 8}" y="${y(v) + 4}" text-anchor="end">${yFmt(v)}</text>`).join("")}
    ${xt.map((v) => `<text x="${x(v)}" y="${H - PAD.b + 18}" text-anchor="middle">${xFmt(v)}</text>`).join("")}</g>
    <text class="au-axis" x="${(PAD.l + W - PAD.r) / 2}" y="${H - 4}" text-anchor="middle">${esc(xLabel)}</text>
    <text class="au-axis" transform="translate(10 ${(PAD.t + H - PAD.b) / 2}) rotate(-90)" text-anchor="middle">${esc(yLabel)}</text>`;
}
// Dota rank bands by MMR, shaded behind the MMR chart: 770 MMR a medal up to Divine (1,000), Immortal from 5,620.
const RANK_BANDS = [
  ["Herald", 0, "#a39a86"], ["Guardian", 770, "#8fb0b4"], ["Crusader", 1540, "#5fb8a4"], ["Archon", 2310, "#7cbf63"],
  ["Legend", 3080, "#6aa9d4"], ["Ancient", 3850, "#6a8fe0"], ["Divine", 4620, "#a685e8"], ["Immortal", 5620, "#d9b25a"],
].map(([label, lo, color], i, all) => ({ label, lo, hi: all[i + 1]?.[1], color, cls: i % 2 ? "odd" : "" }));
// Dots with an optional fitted line. `labels`: points named on the chart, most important first (the rest by
// hover; one with no free room is left out). `bands`: shaded x ranges ({ lo, hi?, label, cls }) behind
// everything else. `zones`: [above, below] names for the two sides of the line, tinted.
let plots = 0;
function scatter(points, { fit = null, xLabel, yLabel, xFmt, yFmt, labels = [], bands = [], zones = null, aria, W = WIDTH, H = HEIGHT }) {
  if (!points.length) return "";
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const xlo = Math.min(0, ...xs), xhi = Math.max(...xs), ylo = Math.min(...ys), yhi = Math.max(...ys), clip = `au-clip-${++plots}`;
  const padY = (yhi - ylo) * .06 || 1;
  const x = scale(xlo, xhi, PAD.l + 8, W - PAD.r - 8), y = scale(ylo - padY, yhi + padY, H - PAD.b, PAD.t);
  const box = { x0: PAD.l, x1: W - PAD.r, y0: PAD.t, y1: H - PAD.b };
  // The line across the whole plot, cut off at its edges.
  const at = (px) => y(fit.a + fit.b * (xlo + ((px - PAD.l - 8) / (W - PAD.l - PAD.r - 16)) * (xhi - xlo)));
  const ends = fit ? [at(box.x0), at(box.x1)] : null;
  const side = (cls, edge) => `<polygon class="au-zone ${cls}" points="${box.x0},${ends[0]} ${box.x1},${ends[1]} ${box.x1},${edge} ${box.x0},${edge}"/>`;
  const line = fit ? `<g clip-path="url(#${clip})">${zones ? side("up", box.y0) + side("down", box.y1) : ""}<line class="au-fit" x1="${box.x0}" x2="${box.x1}" y1="${ends[0]}" y2="${ends[1]}"/></g>` : "";
  const zoneText = fit && zones ? `<text class="au-zlabel up" x="${box.x0 + 10}" y="${box.y0 + 16}">${esc(zones[0])}</text><text class="au-zlabel down" x="${box.x1 - 10}" y="${box.y1 - 9}" text-anchor="end">${esc(zones[1])}</text>` : "";
  const blocked = zoneText ? [{ x0: box.x0, x1: box.x0 + 10 + zones[0].length * 8, y0: box.y0, y1: box.y0 + 20 }, { x0: box.x1 - 10 - zones[1].length * 8, x1: box.x1, y0: box.y1 - 22, y1: box.y1 }] : [];
  const shade = bands.filter((b) => b.lo < xhi && (b.hi ?? Infinity) > xlo).map((b) => {
    const x1 = b.lo <= xlo ? box.x0 : x(b.lo), x2 = b.hi == null || b.hi >= xhi ? box.x1 : x(b.hi);
    return `<g class="au-band ${b.cls ?? ""}"${b.color ? ` style="--band:${b.color}"` : ""}><rect x="${x1}" y="${PAD.t}" width="${x2 - x1}" height="${H - PAD.b - PAD.t}"/>${PHONE() ? "" : `<text x="${x1 + 4}" y="${PAD.t + (b.cls === "odd" ? 25 : 12)}">${esc(b.label)}</text>`}</g>`;
  }).join("");
  const dots = points.map((p) => ({ x: x(p.x), y: y(p.y) }));
  const named = placeLabels(labels.map((p) => ({ x: x(p.x), y: y(p.y), text: p.label })), dots, box, { blocked });
  return `<svg class="au-chart" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(aria)}"><clipPath id="${clip}"><rect x="${box.x0}" y="${box.y0}" width="${box.x1 - box.x0}" height="${box.y1 - box.y0}"/></clipPath>${shade}${axes(x, y, ticks(xlo, xhi), ticks(ylo, yhi), { xFmt, yFmt, xLabel, yLabel, W, H })}${line}${zoneText}
    ${points.map((p, i) => mark(p.href, p.tip, p.label, `<circle class="au-dot ${p.cls ?? ""}" cx="${dots[i].x}" cy="${dots[i].y}" r="5.5"/>`)).join("")}
    ${named.map((l) => `<text class="au-label" x="${l.lx}" y="${l.ly}">${esc(l.text)}</text>`).join("")}</svg>`;
}

// ---------- page ----------

export async function renderAuction(src) {
  const stillHere = visitGuard();
  app.innerHTML = loading(src.kicker, "The Draft");
  let d, a;
  try {
    d = await src.data();
    const res = await fetch(`data/${src.key}-auction.json`, { cache: "no-cache" });
    if (!res.ok) throw new Error("This mini's auction hasn't been published yet.");
    a = await res.json();
  } catch (e) { if (!stillHere()) return; app.innerHTML = `${pageHead(src.kicker, "The Draft")}${errorBox(e)}`; return; }

  // Each player's rating in the mini (its own tier list, against its own field).
  const here = location.hash;
  const detailed = (await src.load()).filter(hasDetails), model = await tierRef(src);
  const tl = tierList(detailed, { model, minGames: floorOf(src) });
  const rated = new Map([...tl.tiers.flatMap(({ tier, players }) => players.map((p) => ({ ...p, tier }))), ...tl.unranked].map((p) => [String(p.key), { rating: p.rating, tier: p.tier ?? null, games: p.games }]));
  const names = await playerCommonNames();
  if (!stillHere() || location.hash !== here) return; // moved on while loading
  const named = (p) => ({ ...p, signup: p.name, name: nicknameOf(p.account_id) ?? names[p.account_id]?.name ?? p.name });
  a = { ...a, captains: a.captains.map(named), lots: a.lots.map(named) };
  // Their other names: the one they signed up with, then what they've played under elsewhere.
  const plain = (n) => n.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const akaOf = (l) => [l.signup, ...(names[l.account_id]?.aka ?? [])].filter((n, i, all) => plain(n) !== plain(l.name) && all.findIndex((m) => plain(m) === plain(n)) === i).slice(0, 2);
  const r = readDraft(a, d, rated), m = market(r.lots), wars = bidWars(r.lots, 6), h = r.headline;
  // The current mini has no champion until it's over (lib/minis.js miniStatus).
  const playing = src.key === NEXT_MINI.key && miniStatus(NEXT_MINI) !== "done";
  const champ = playing ? null : h.champion;

  // ---- headline ----
  const tiles = [
    ["Spent", money(h.total), `of ${money(h.budget_total)} in budgets · ${money(h.left_total)} left unspent`],
    ["Players bought", String(h.players), `${money(h.avg)} average · ${money(h.median)} median${h.free ? ` · ${h.free} for $0` : ""}`],
    ["Bids", fmt(h.bids), `${h.all_ins} all-in · ${clock(h.duration)} of drafting`],
    ["Priciest", h.priciest ? who(src, h.priciest) : "—", h.priciest ? `${money(h.priciest.price)} to ${esc(h.priciest.buyer)}` : ""],
    ["Biggest bid war", h.war ? who(src, h.war) : "—", h.war ? `${h.war.bids} bids from ${h.war.bidders} captains · ${money(h.war.price)}` : ""],
    ["Champion", champ ? team(src, champ) : "—", champ ? `${champ.wins}–${champ.losses} · spent ${money(champ.spent)}, ${ordinal(champ.spend_rank)} most of ${r.teams.length}` : playing ? `Decided ${new Date(`${NEXT_MINI.nights.at(-1)}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""],
  ];
  const r2 = (f) => (f ? Math.round(f.r2 * 100) : null);
  const story = m.mmr && r.fit ? `<div class="au-story reveal">
      <b>${r2(m.mmr) >= 50 ? "MMR set the price." : "MMR only partly set the price."} ${r2(r.fit) < 25 ? "The price barely called the mini." : r2(r.fit) < 50 ? "The price only partly called the mini." : "And the price called the mini."}</b>
      <span>MMR explains <em>${r2(m.mmr)}%</em> of what a player went for (about ${money(m.mmr.b * 1000)} per 1,000 MMR). Price explains <em>${r2(r.fit)}%</em> of how they played: their tier rating in the mini.
      ${champ ? ` The champions spent the ${ordinal(champ.spend_rank)} most.` : ""}${h.per_win ? ` Across the draft a game win cost ${money(h.per_win)}.` : ""}</span></div>` : "";

  // ---- Draft board ----
  const boardNote = `<p class="table-note">Every player in the order they were put up. Rating: their tier rating in the mini (${floorOf(src)}+ games for a letter); value: how far that sits above (+) or below (−) what their price predicted (the line on Value). Hover a name for the player's own pitch.</p>`;

  // ---- Value ----
  const ratedLots = r.lots.filter((l) => l.value != null);
  const steals = [...ratedLots].sort((x, y) => y.value - x.value).slice(0, 8);
  const overpays = [...ratedLots].sort((x, y) => x.value - y.value).slice(0, 8);
  const href = (l) => (l.account_id ? playerHref(src, String(l.account_id)) : null);
  const pts = ratedLots.map((l) => ({ x: l.price, y: l.rating, label: l.name, href: href(l), cls: l.value >= 0 ? "up" : "down", tip: `${l.name} · ${money(l.price)} to ${l.buyer} · rating ${l.rating} (${signed(l.value)} vs price) · ${l.wins}–${l.games - l.wins}` }));
  const callouts = [0, 1, 2, 3, 4, 5].flatMap((i) => [steals[i], overpays[i]]).filter(Boolean).slice(0, PHONE() ? 4 : 12).map((l) => pts[ratedLots.indexOf(l)]);
  // A ranked list: the figure on the right, its size as a bar behind the row. `size`: 0-1.
  const rankRow = (l, v, tone, size, sub) => `<li style="--w:${Math.round(size * 100)}%">${who(src, l)}${tierTag(l)}<span class="au-v ${tone}">${v}</span><small>${sub}</small></li>`;
  const topValue = Math.max(1, ...ratedLots.map((l) => Math.abs(l.value)));
  const valueRow = (l) => rankRow(l, signed(l.value), l.value >= 0 ? "up" : "down", Math.abs(l.value) / topValue, `${money(l.price)} · ${esc(l.buyer ?? "")} · rating ${l.rating} · ${l.wins}–${l.games - l.wins}`);
  const ledger = (tone, title, note, rows) => `<section class="au-ledger ${tone}"><h3>${title}</h3><p class="table-note">${note}</p><ol class="au-list">${rows.join("")}</ol></section>`;
  const perWin = r.lots.filter((l) => l.wins >= 2 && l.price != null).sort((x, y) => x.per_win - y.per_win);
  const winRow = (l, tone) => rankRow(l, money(l.per_win), tone, l.per_win / (perWin.at(-1).per_win || 1), `${money(l.price)} · ${l.wins} wins · ${esc(l.buyer ?? "")}`);
  const valueHtml = `<div class="au-panel-grid">
      <div class="au-plot au-wide"><h3>Price against how they played</h3>
        <p class="table-note">Each dot is a bought player with 2+ games: what they cost, and their tier rating in the mini. The line is what a price usually bought. Click a dot for their profile.</p>
        ${scatter(pts, { fit: r.fit, xLabel: "Price", yLabel: "Tier rating in the mini", xFmt: (v) => `$${v}`, yFmt: String, labels: callouts, zones: ["Outplayed the price", "Fell short of it"], ...canvas(true), aria: "Price against tier rating, one dot per player" })}
        <p class="au-legend"><span><i class="up"></i> above the line</span><span><i class="down"></i> below it</span>${r.fit ? `<span>The line: rating ${Math.round(r.fit.a)} at $0, ${signed(r.fit.b * 100)} per $100</span>` : ""}</p></div>
      ${ledger("up", "Steals", "Played furthest above what they cost.", steals.map(valueRow))}
      ${ledger("down", "Overpays", "Played furthest below what they cost.", overpays.map(valueRow))}
      ${ledger("up", "Cheapest per win", "Price divided by game wins, players with 2+ wins.", perWin.slice(0, 8).map((l) => winRow(l, "up")))}
      ${ledger("down", "Priciest per win", "The same, highest price per win first.", [...perWin].reverse().slice(0, 8).map((l) => winRow(l, "down")))}
    </div>`;

  // ---- Teams ----
  const maxBudget = Math.max(...r.teams.map((t) => t.budget));
  const early = (t) => (t.avg_pick == null ? "" : t.avg_pick <= 30 ? "spent early" : t.avg_pick >= 50 ? "waited" : "spread it out");
  const teamCard = (t) => `<article class="au-team ${t.finish === 1 ? "champ" : ""}">
      <header><span class="au-finish">${ordinal(t.finish)}</span><div><b>${team(src, t)}</b><small>${t.wins}–${t.losses} in games · ${t.per_win != null ? `${money(t.per_win)} a win` : "no wins"}</small></div></header>
      <div class="au-budget" style="--w:${(t.budget / maxBudget) * 100}%" title="Budget ${money(t.budget)}">
        ${t.buys.map((l) => `<i style="flex:${Math.max(l.price, 0.0001)}" data-tip="${esc(`${l.name} · ${money(l.price)} · pick ${l.pick}`)}"></i>`).join("")}${t.left ? `<i class="left" style="flex:${t.left}" data-tip="${esc(`Left unspent · ${money(t.left)}`)}"></i>` : ""}</div>
      <p class="au-tmeta">${money(t.spent)} of ${money(t.budget)} · ${ordinal(t.spend_rank)} in spend · ${early(t)}${t.top_share != null ? ` · biggest buy ${Math.round(t.top_share * 100)}% of budget` : ""}${t.value != null ? ` · value ${signed(t.value)}` : ""}</p>
      <ol class="au-buys"><li class="au-cap">${who(src, t.cap)}${tierTag(t.cap)}<span class="au-cap-tag">Captain</span><small>${t.cap.games ? `${t.cap.wins}–${t.cap.games - t.cap.wins}` : "no games"}</small></li>${t.buys.map((l) => `<li>${who(src, l)}${tierTag(l)}<span>${money(l.price)}</span><small>${l.games ? `${l.wins}–${l.games - l.wins}` : "no games"}${l.value != null ? ` · ${signed(l.value)}` : ""}</small></li>`).join("")}</ol>
    </article>`;
  const teamsHtml = `<p class="table-note">Captains drafted on different budgets (stronger captains got less to spend). Each bar is a captain's budget at scale, split into their four buys and what they left. Ordered by finish: game wins.</p>
    <div class="au-teams">${[...r.teams].sort((x, y) => x.finish - y.finish).map(teamCard).join("")}</div>`;

  // ---- Bid wars ----
  const warCard = (l) => {
    const hs = l.history, t0 = hs[0].t, t1 = Math.max(hs.at(-1).t, t0 + 1), top = Math.max(...hs.map((b) => b.amount), 1);
    const x = scale(t0, t1, 8, 312), y = scale(0, top, 110, 10);
    const path = hs.map((b, i) => (i ? `H${x(b.t)} V${y(b.amount)}` : `M${x(b.t)} ${y(b.amount)}`)).join(" ");
    const captains = [...new Set(hs.map((b) => r.teams.find((t) => t.team === b.team)?.captain).filter(Boolean))];
    return `<article class="au-war">
      <header><b>${who(src, l)}</b>${tierTag(l)}<span>${money(l.price)}</span></header>
      <svg viewBox="0 0 320 120" class="au-spark" role="img" aria-label="${esc(`${l.name}: bids from ${money(l.opening)} to ${money(l.price)}`)}"><path d="${path}"/>${hs.map((b) => `<circle cx="${x(b.t)}" cy="${y(b.amount)}" r="${b.all_in ? 4.5 : 3}" class="${b.all_in ? "allin" : ""}" data-tip="${esc(`${money(b.amount)} · ${r.teams.find((t) => t.team === b.team)?.captain ?? "?"}${b.all_in ? " · all in" : ""}`)}"/>`).join("")}</svg>
      <p>${l.bids} bids from ${l.bidders} captains over ${clock(l.war_seconds)} · opened at ${money(l.opening)} by ${esc(l.opener ?? "?")} · won by ${lotTeam(src, l.buyer, l.sold_to)}${l.all_ins ? ` · ${l.all_ins} all-in` : ""}</p>
      <small>In it: ${captains.map(esc).join(", ")}</small>
      <small>After: ${l.games ? `${l.wins}–${l.games - l.wins}${l.rating != null ? `, rating ${l.rating} (${signed(l.value)} vs price)` : ""}` : "no games found"}</small>
    </article>`;
  };
  const warsHtml = `<p class="table-note">The longest fights: the most bids on one player. Each step is a bid; a bigger dot is an all-in.</p><div class="au-wars">${wars.map(warCard).join("")}</div>`;

  // ---- Market ----
  const maxP = Math.max(...m.rolling.map((p) => p.price), 1);
  // Full card width: a wide, short canvas so the bars don't grow tall on big screens.
  const { W: PW = W, H: PH = H } = canvas(true);
  const bx = scale(0.5, m.rolling.length + 0.5, PAD.l, PW - PAD.r), by = scale(0, maxP, PH - PAD.b, PAD.t), bw = Math.max(2, (PW - PAD.l - PAD.r) / m.rolling.length - 2);
  const pickChart = `<svg class="au-chart" viewBox="0 0 ${PW} ${PH}" role="img" aria-label="Price by pick number, with a rolling average">
      ${axes(bx, by, ticks(1, m.rolling.length).filter((v) => v >= 1), ticks(0, maxP), { xFmt: (v) => `#${v}`, yFmt: (v) => `$${v}`, xLabel: "Pick (order put up)", yLabel: "Price", W: PW, H: PH })}
      ${m.rolling.map((p, i) => { const l = r.lots[p.pick - 1]; return mark(href(l), `${l.name} · pick #${p.pick} · ${money(p.price)} to ${l.buyer}`, l.name, `<rect class="au-bar" x="${bx(i + 1) - bw / 2}" y="${by(p.price)}" width="${bw}" height="${Math.max(0, by(0) - by(p.price))}" rx="2"/>`); }).join("")}
      <path class="au-avg" d="${m.rolling.map((p, i) => `${i ? "L" : "M"}${bx(i + 1)} ${by(p.avg)}`).join(" ")}"/></svg>`;
  const posMax = Math.max(...m.byPos.map((p) => p.median ?? 0), 1);
  // MMR chart: redrawn when a position is picked.
  let mmrPos = 0;
  const mmrLots = r.lots.filter((l) => l.mmr && l.price != null);
  const mmrChart = () => {
    const lots = mmrPos ? mmrLots.filter((l) => l.main_pos.includes(mmrPos)) : mmrLots;
    const fit = mmrPos ? fitLine(lots.map((l) => ({ x: l.mmr, y: l.price }))) : m.mmr;
    const pts = lots.map((l) => ({ x: l.mmr, y: l.price, label: l.name, href: href(l), tip: `${l.name}${akaOf(l).length ? ` (aka ${akaOf(l).join(", ")})` : ""} · ${fmt(l.mmr)} MMR · ${money(l.price)} · ${l.main_pos.map((p) => `Pos ${p}`).join("/") || "no position"}` }));
    const note = `${mmrPos ? `Pos ${mmrPos} ${POS[mmrPos - 1]}: ${lots.length} players. ` : ""}${fit ? `About ${money(fit.b * 1000)} more per 1,000 MMR; MMR explains ${r2(fit)}% of price.` : "Too few players for a line."}`;
    return `<p class="table-note">${note}</p>${scatter(pts, { fit, xLabel: "MMR", yLabel: "Price", xFmt: (v) => (v >= 1000 ? `${v / 1000}k` : String(v)), yFmt: (v) => `$${v}`, bands: RANK_BANDS, ...canvas(false), aria: "MMR against price, one dot per player, rank ranges shaded" })}`;
  };
  const mmrFilter = `<div class="au-filter" role="group" aria-label="Show one position">${[0, 1, 2, 3, 4, 5].map((p) => `<button type="button" data-mmr-pos="${p}" aria-pressed="${p === 0}"${p ? ` title="Players who rated Pos ${p} ${POS[p - 1]} highest"` : ""}>${p ? `Pos ${p}` : "All"}</button>`).join("")}</div>`;
  const marketHtml = `<div class="au-panel-grid">
      <div class="au-plot au-wide"><h3>Prices fell as purses emptied</h3>
        <div class="au-quarters">${m.quarters.map((q, i) => `<div><small>${["First", "Second", "Third", "Last"][i]} quarter</small><b>${money(q)}</b><span>average</span></div>`).join("")}</div>
        ${pickChart}<p class="au-legend"><span><i class="bar"></i> price</span><span><i class="avg"></i> rolling average of 9 picks</span></p></div>
      <div class="au-plot"><h3>Price by position</h3><p class="table-note">Median price by the position a player rated highest (a tie counts for both).</p>
        <div class="au-hbars">${m.byPos.map((p) => `<div data-tip="${esc(`Pos ${p.pos} ${POS[p.pos - 1]} · ${p.players} players · median ${money(p.median)} · average ${money(p.avg)}`)}"><span>Pos ${p.pos} <small>${POS[p.pos - 1]}</small></span><i style="width:${((p.median ?? 0) / posMax) * 100}%"></i><b>${money(p.median)}</b></div>`).join("")}</div></div>
      <div class="au-plot"><h3>MMR set the price</h3>${mmrFilter}<div id="au-mmr">${mmrChart()}</div></div>
    </div>`;

  const tabs = playerTabs(pageTabs(DRAFT_PAGE_TABS, src, [
    ["board", `${boardNote}<div id="au-board"></div>`],
    ["value", valueHtml],
    ["teams", teamsHtml],
    ["wars", warsHtml],
    ["market", marketHtml],
  ]), { label: "Draft sections", store: "draftTab" });

  app.innerHTML = `<div class="au-page">${pageHead(src.kicker, "The Draft", `${esc(a.name)} · the player auction, ${new Date(a.closed * 1000).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}: ${r.teams.length} captains, ${h.players} players. What each pick cost, and what it bought.`)}
    <div class="cards au-tiles reveal">${tiles.map(([k, v, s], i) => `<div class="card${k === "Champion" ? " au-champ" : ""}" style="--i:${i}"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`).join("")}</div>
    ${story}
    <div class="au-tabbar">${tabs.bar}</div>${tabs.panels}
    <div class="au-tip" hidden></div></div>`;
  wirePlayerTabs();

  sortableTable(document.getElementById("au-board"), [
    ["pick", "Pick"],
    ["name", "Player", (v, row) => `<span class="au-name" title="${esc(row.blurb ?? "")}">${who(src, row)}</span><small class="au-aka">${akaOf(row).length ? `aka ${esc(akaOf(row).join(", "))}` : ""}</small>`, "l"],
    ["pos_sort", "Positions", (v, row) => posCells(row), "l"],
    ["mmr", "MMR", (v) => (v ? fmt(v) : "—")],
    ["nominator", "Put up by", (v, row) => `${esc(v ?? "—")}${row.self_nominated ? ' <small class="au-self" title="Put up by the captain who bought them">own</small>' : ""}`, "l"],
    ["buyer", "Bought by", (v, row) => lotTeam(src, v, row.sold_to), "l"],
    ["price", "Price", (v) => `<span class="au-price"><span class="au-fill" style="width:${((v ?? 0) / (h.priciest?.price || 1)) * 100}%"></span>${money(v)}</span>`, "l"],
    ["bids", "Bids"], ["bidders", "Captains"],
    ["record", "W–L", (v, row) => (row.games ? `${row.wins}–${row.games - row.wins}` : "—")],
    ["rating", "Rating", (v, row) => (v == null ? "—" : `<span class="au-rate">${tierTag(row)}${v}</span>`)],
    ["value", "Value", (v) => `<span class="au-v ${v == null ? "" : v >= 0 ? "up" : "down"}">${signed(v)}</span>`],
  ], r.lots.map((l) => ({ ...l, pos_sort: l.main_pos[0] ?? 9, record: l.games ? l.wins / l.games : -1 })), "pick", { toolbar: true, dir: "asc", nullsLast: true });

  // Position filter on the MMR chart.
  const mmrBox = document.getElementById("au-mmr");
  app.querySelector(".au-filter")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mmr-pos]");
    if (!b) return;
    mmrPos = Number(b.dataset.mmrPos);
    for (const x of e.currentTarget.querySelectorAll("[data-mmr-pos]")) x.setAttribute("aria-pressed", String(x === b));
    mmrBox.innerHTML = mmrChart();
  });
  // One tooltip for every chart mark and budget segment (data-tip): the name, then the rest. On a touch
  // screen the first tap on a mark shows it and the second opens the player.
  const page = app.querySelector(".au-page"), tip = page.querySelector(".au-tip");
  let shown = null;
  const show = (el, e) => {
    shown = el; tip.hidden = !el;
    if (!el) return;
    const [name, ...rest] = el.dataset.tip.split(" · "), b = document.createElement("b");
    b.textContent = name;
    tip.replaceChildren(b, rest.join(" · "));
    const x = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14)), y = e.clientY + 16 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 10 : e.clientY + 16;
    tip.style.transform = `translate(${x}px, ${y}px)`;
  };
  const touch = (e) => e.pointerType === "touch";
  page.addEventListener("pointermove", (e) => { if (!touch(e)) show(e.target.closest("[data-tip]"), e); });
  page.addEventListener("pointerleave", (e) => { if (!touch(e)) show(null); });
  page.addEventListener("click", (e) => {
    if (!touch(e)) return;
    const el = e.target.closest("[data-tip]");
    if (el && el !== shown) e.preventDefault();
    show(el, e);
  });
}

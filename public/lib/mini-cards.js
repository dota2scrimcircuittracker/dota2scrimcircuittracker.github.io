// Every card Winter player packs can deal, per player: public/data/player-pack-pool.json
// (scripts/gen/gen-pack-pool.js, lib/pack-pool.js) drawn as the Packs tab draws it (parts/player-packs.js).
// Made cards sit on top (with the rarity votes gave them); generated cards fill the rest. Each card says
// where a pulled copy's main stat comes from. Loopback only (?miniCards=1 on the Gallery): a review page.
import { loadPackView, paintCards, RARITY_COLOR } from "../parts/player-packs.js";
import { PAINT_FILTER } from "../parts/player-card.js";
import { METRICS } from "./tiers.js";
import { statsFor } from "./card-bonus.js";
import { esc } from "../core.js";

const label = (r) => r[0].toUpperCase() + r.slice(1);
const statName = (s) => METRICS[s]?.label ?? s;

export function localMiniCards() {
  if (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) || new URLSearchParams(location.search).get("miniCards") !== "1") return null;
  return {
    async mount(host) {
      host.innerHTML = `<p class="mc-status">Loading the pool…</p>`;
      const v = await loadPackView();
      const rows = [...v.players.values()].sort((a, b) => b.cards.filter((c) => c.made).length - a.cards.filter((c) => c.made).length || a.pos - b.pos || v.nameOf(a.account).localeCompare(v.nameOf(b.account)));
      const all = rows.flatMap((p) => p.cards), count = (f) => all.filter(f).length;
      const designs = [];
      const mainText = (p, c) => (c.main && statsFor(p.pos).includes(c.main) ? `Main: ${statName(c.main)} (chosen)` : p.best.length ? `Main: one of ${p.best.map(statName).join(", ")}` : "Main: any Pos " + p.pos + " stat (no games)");
      const cardHtml = (p, c) => {
        const { html, design } = v.cardHtml(p.account, c.rarity, p.pos, c.entry);
        designs.push(design ? { design, account: p.account } : null);
        const note = c.made ? (c.was !== c.rarity ? ` · made, was ${label(c.was)}` : " · made") : c.rarity === "common" ? " · default" : " · generated";
        return `<figure class="mc-card${!c.made && c.rarity !== "common" ? " mc-new" : ""}" data-pp-card="${designs.length - 1}" style="--mc-color:${RARITY_COLOR[c.rarity]}">${html}<figcaption><strong>${label(c.rarity)}</strong>${note}<span>${esc(mainText(p, c))} + 2 random subs</span></figcaption></figure>`;
      };
      host.innerHTML = PAINT_FILTER + `<p class="mc-summary">${rows.length} players · ${["arcana", "legendary", "epic", "rare", "common"].map((r) => `<b style="color:${RARITY_COLOR[r]}">${count((c) => c.rarity === r)} ${r}</b>`).join(" · ")} · ${count((c) => c.made)} made · ${count((c) => !c.made)} generated · ${rows.filter((p) => p.best.length).length} with best stats · pool from ${esc(v.updated ?? "?")}</p>`
        + `<div class="mc-list">${rows.map((p) => `<section class="mc-player"><h3>${esc(v.nameOf(p.account))} <small>Pos ${p.pos} · ${p.cards.filter((c) => c.made).length} made · best: ${p.best.length ? esc(p.best.map(statName).join(", ")) : "no league games"}</small></h3><div class="mc-row">${p.cards.map((c) => cardHtml(p, c)).join("")}</div></section>`).join("")}</div>`;
      paintCards(host, designs, v.nameOf);
    },
  };
}

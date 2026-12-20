import { DIVISIONS, NEXT_SEASON, slugOf } from "./divisions.js";
import { MINIS, NEXT_MINI } from "./minis.js";
import { PAST_SEASONS } from "./seasons-past.js";

export const leagueRoots = [
  ...DIVISIONS.flatMap((d) => [slugOf(d), ...(d.views ?? []).map((v) => `${slugOf(d)}/${v}`)]),
  ...new Set([...MINIS, NEXT_MINI, ...PAST_SEASONS].map((d) => d.key)), "all",
];
const roots = new Set(leagueRoots);
const miniRoots = new Set([...MINIS, NEXT_MINI].map((d) => d.key));
const legacyTabs = { matches: "matches", crosstable: "cross", race: "race" };

// Parse a complete segment once. The router and the installed shell share these aliases.
export function destination(hash) {
  const path = String(hash || "#/").split("?")[0].replace(/\/+$/, "") || "#";
  const bits = path.slice(2).split("/");
  let root = bits[0], start = 1;
  if (roots.has(`${root}/${bits[1]}`)) { root += "/" + bits[1]; ++start; }
  const league = roots.has(root);
  const parts = league ? bits.slice(start) : bits;
  const [area = "", id = ""] = parts;
  if (area === "cards" || area === "gallery") {
    const segment = id === "log" ? "feed" : id === "gallery" ? "" : id;
    const valid = parts.length <= 2 && ["", "feed", "collection", "customize", "packs", "recycle", "shop", "cup"].includes(segment);
    const canonical = `${league ? "#/" + root : "#"}/gallery${segment ? "/" + segment : ""}`;
    return { root, area: "gallery", segment, valid, hash: valid ? canonical : path,
      owner: !valid ? null : segment === "feed" ? "home" : segment === "customize" ? "create" : "me" };
  }
  if (!league) {
    const owner = area === "me" ? "me" : ["", "leagues", "ad2l", "wrapped", NEXT_SEASON.key].includes(area) ? "leagues" : null;
    return { hash: path === "#" ? "#/" : path, area, owner, valid: true };
  }
  const oldTab = Object.hasOwn(legacyTabs, area) ? legacyTabs[area] : null;
  const alias = oldTab ? "" : area === "draft" && !miniRoots.has(root) ? "heroes" : area === "tiers" ? "players" : null;
  const tab = oldTab ?? (alias === "heroes" ? "draft" : alias === "players" ? "tiers" : null);
  const canonical = alias == null ? path : `#/${root}/${alias}`;
  const owner = ["player", "players", "heroes", "hero"].includes(alias ?? area) ? "stats" : "leagues";
  return { hash: canonical, area: alias ?? area, root, owner, tab, valid: alias == null || parts.length === 1 };
}

export function compatibleQuery(area, next, search) {
  if (area !== next) return "";
  const args = new URLSearchParams(search), keep = new URLSearchParams();
  const keys = area === "search" ? ["q", "type", "exact", "table", "card", "cols", "sort"] :
    area === "content" || area === "week" ? ["section", "week"] : ["tab"];
  for (const k of keys) if (args.has(k)) keep.set(k, args.get(k));
  return keep.size ? "?" + keep : "";
}

export function postLink(post, comment) {
  const args = new URLSearchParams();
  if (post) args.set("post", post);
  if (comment && post) args.set("comment", comment);
  return "#/gallery/feed" + (args.size ? "?" + args : "");
}

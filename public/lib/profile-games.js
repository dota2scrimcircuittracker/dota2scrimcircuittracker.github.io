// Every league's games split by team, so a profile's All leagues view (parts/combined.js) loads only
// the teams its player played for. The deploy writes the files (scripts/deploy/profile-games.js).
// No page code; tested in test/profile-games.test.js.
import { playerKey } from "./stats.js";

// A game is in both teams' files, whole. Keeps what the games need from the division file (whether
// it's a mini, the teams for their tags and a mini's names), not its series or pubs.
// leagues: [[league key, its data file], ...] -> { files: { <name>: data }, index: { files: [name],
// players: { <player key>: [index in files] } } }. A player is only listed under teams they played for.
export function splitByTeam(leagues) {
  const files = {}, names = [], players = {};
  for (const [key, d] of leagues) {
    const at = {};
    for (const g of d.games ?? []) for (const side of ["a", "b"]) {
      const mine = (g.players ?? []).filter((p) => p.team === side);
      if (!mine.length) continue;
      const name = `${key}-${g[`team_${side}_id`] ?? "x"}`;
      if (!(name in at)) {
        at[name] = names.push(name) - 1;
        files[name] = { ...(d.mini && { mini: d.mini }), teams: d.teams, games: [] };
      }
      const { games } = files[name];
      if (games.at(-1) !== g) games.push(g); // both sides without an id share a file
      for (const p of mine) {
        const k = playerKey(p), list = k == null ? null : (players[k] ??= []);
        if (list && !list.includes(at[name])) list.push(at[name]);
      }
    }
  }
  return { files, index: { files: names, players } };
}

// { league key: [file names] } for one player; {} when they're in none, null without an index.
export function filesFor(index, key) {
  if (!index?.files) return null;
  const out = {};
  for (const i of index.players?.[key] ?? []) { const f = index.files[i]; (out[f.slice(0, f.indexOf("-"))] ??= []).push(f); }
  return out;
}

// Several teams' games as one list: a game between two of them once.
export const mergeGames = (lists) => [...new Map(lists.flat().map((m) => [String(m.id), m])).values()];

// A gzipped JSON response. GitHub Pages sends .gz files as they are; a host that marks them
// gzip-encoded has the browser unzip them first, so look at the bytes.
export async function unzipJson(res) {
  if (!res.ok) throw new Error("Profile file unavailable.");
  const body = new Uint8Array(await res.arrayBuffer());
  if (body[0] !== 0x1f || body[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(body));
  return new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
}

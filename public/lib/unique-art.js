// A picture per player, none twice, for cards drawn from the player's own art (no saved design). Players
// can share a hero; they get different art of it (lib/card-art.js cardArtOptions: the site's art,
// the portrait, the cut-out, the full render, any extra art).
// players: [{ account, heroes: [{ hero, games, wins }] }] (their played heroes, any order).
// artOf(hero) -> that hero's art ids, best first (ids may be null for the site default).
// all: every hero name, for a player with no games.
// Whoever played their top hero most picks first and takes its first free art; a player whose top
// hero's art is all taken goes on to their next hero. Ties: the lower account, so it's stable.
// used: pictures already taken ("hero|art"), shared across calls so a second round (a second card per
// player) never repeats the first; filled in as it goes.
// -> Map(account -> { hero, art })
export function uniqueArt(players, artOf, all = [], used = new Set()) {
  const byGames = (a, b) => b.games - a.games || b.wins - a.wins || a.hero.localeCompare(b.hero);
  const lists = players.map((p) => ({ account: p.account, list: [...(p.heroes ?? [])].sort(byGames) }))
    .sort((a, b) => (b.list[0]?.games ?? -1) - (a.list[0]?.games ?? -1) || a.account - b.account);
  const out = new Map(), key = (hero, art) => `${hero}|${art}`;
  const take = (account, hero) => {
    const art = artOf(hero).find((id) => !used.has(key(hero, id)));
    if (art === undefined) return false;
    used.add(key(hero, art));
    out.set(account, { hero, art });
    return true;
  };
  for (const l of lists) {
    if (l.list.some((h) => take(l.account, h.hero))) continue;
    // No games, or every picture of every hero they play is taken: a hero by their account, then onwards.
    for (let i = 0; i < all.length && !out.has(l.account); i++) take(l.account, all[(l.account + i) % all.length]);
  }
  return out;
}

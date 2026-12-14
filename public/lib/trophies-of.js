// Reading data/trophies.json (lib/trophies.js makes it). Its own file so a profile doesn't load the
// season results code with it. Tested in test/trophies.test.js.

// One player's trophies, AD2L seasons first, each group newest first:
// [{ id, season, name, mini, place, label, team }].
export function trophiesOf(leagues, account) {
  const key = String(account), out = [];
  for (const l of leagues ?? []) for (const t of l.podium) {
    if (t.players.includes(key)) out.push({ id: l.id, season: l.season, name: l.name, mini: !!l.mini, at: l.at, place: t.place, label: t.label, team: t.team });
  }
  return out.sort((a, b) => a.mini - b.mini || b.at - a.at || a.place - b.place);
}

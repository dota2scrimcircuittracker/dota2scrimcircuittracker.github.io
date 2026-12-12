// The deploy's data/card-data.json gives cards the same numbers as every division's games do.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { packCardData, unpackCardData, cardStats, mainPositions, tierMap } from "../public/lib/card-stats.js";
import { tierModel, tierList, MIN_GAMES } from "../public/lib/tiers.js";
import { withDerived, isRemake, hasDetails } from "../public/lib/stats.js";
import { asAd2l } from "../public/lib/unticketed.js";
import { DIVISIONS } from "../public/lib/divisions.js";

const raws = DIVISIONS.map((d) => [d, `public/data/${d.key}.json`]).filter(([, f]) => existsSync(f)).map(([d, f]) => [d, JSON.parse(readFileSync(f, "utf8"))]);
// As core.js divGames and allLoad list them.
const gamesOf = (raw, uploads = []) => {
  const d = { ...raw, games: raw.games.filter((g) => !isRemake(g)).map((g) => withDerived({ ...g, createdAt: new Date(g.start_time * 1000) })) };
  return [...d.games, ...uploads.map((u) => withDerived(asAd2l(u, d)))].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
};
// One upload: a real game under other ids, with players known by name only, as a screenshot gives them.
const [, first] = raws[0] ?? [];
const g = first?.games.find((x) => x.players?.length === 10);
const upload = g && { ...g, id: "upload", createdAt: new Date(g.start_time * 1000 + 1), players: g.players.map(({ account_id, player_key, ...p }) => p) };

test("card-data.json round-trips to the same stats, positions and tiers", { skip: !raws.length && "no data files" }, () => {
  const ups = (i) => (i === 0 ? [upload] : []);
  const lists = raws.map(([, raw], i) => gamesOf(raw, ups(i)));
  const all = lists.flat().sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const got = unpackCardData(JSON.parse(JSON.stringify(packCardData(raws.map(([d, raw], i) => ({ key: d.key, label: () => d.short, raw, uploads: ups(i) }))))));
  const numbered = (m) => new Map([...m].filter(([a]) => typeof a === "number"));
  assert.ok(got.stats.size > 100);
  assert.deepEqual(got.stats, numbered(cardStats(all)));
  assert.deepEqual(got.mainPos, numbered(mainPositions(all)));
  assert.deepEqual(got.tiers, tierMap(...lists.map((l) => { const m = l.filter(hasDetails); return tierList(m, { model: tierModel(m, { minGames: MIN_GAMES }), minGames: MIN_GAMES }); })));
  assert.equal(got.teams.length, raws.reduce((n, [, r]) => n + r.teams.length, 0));
});

test("a private upload is left out", { skip: !raws.length && "no data files" }, () => {
  const [d, raw] = raws[0], pack = (uploads) => packCardData([{ key: d.key, label: () => d.short, raw, uploads }]);
  assert.deepEqual(pack([{ ...upload, private: true }]), pack([]));
  assert.notDeepEqual(pack([upload]), pack([]));
});

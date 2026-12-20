import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { recoverSeason48 } from "../installed/lib/season-recovery.js";
import { liteDivision, wrappedDivision } from "../public/lib/lite.js";
import { isPostseason, SEASON } from "../public/lib/divisions.js";
import { playoffWeeks } from "../public/lib/fantasy.js";
import { leagueOver } from "../public/lib/predict-achievements.js";

const counts = { ad2l: [10, 27], challenger: [10, 28], conqueror: [10, 22], explorer: [6, 11], voyager: [8, 18], warrior: [10, 24] };
// Recreate the missing bracket even after it returns to the regular sync.
function fixture(key) {
  const d = JSON.parse(readFileSync(new URL("../public/data/" + key + ".json", import.meta.url), "utf8"));
  const removed = new Set(d.series.filter(isPostseason).map(s => s.id));
  return { ...d, series: d.series.filter(s => !removed.has(s.id)),
    games: d.games.map(g => removed.has(g.series_id) ? { ...g, series_id: null } : g) };
}

test("installed S48 restores only the verified series and game links in every data format", { skip: SEASON.name !== "S48" }, () => {
  for (const [key, [added, linked]] of Object.entries(counts)) {
    const full = fixture(key);
    for (const [suffix, raw] of [["", full], ["-lite", liteDivision(full)], ["-wrapped", wrappedDivision(full)]]) {
      const file = "data/" + key + suffix + ".json";
      const out = recoverSeason48(file, raw);
      assert.equal(out.series.length, raw.series.length + added, file);
      assert.equal(out.games.length, raw.games.length);
      assert.deepEqual(out.series.slice(0, raw.series.length), raw.series);
      const rows = new Map(out.series.slice(raw.series.length).map(s => [s.id, s]));
      const changes = out.games.filter((g, i) => g !== raw.games[i]);
      assert.equal(changes.length, linked, file);
      for (const g of changes) {
        const original = raw.games.find(x => x.match_id === g.match_id);
        assert.equal(original.series_id, null);
        assert.deepEqual(g, { ...original, series_id: g.series_id });
        const s = rows.get(g.series_id);
        assert.deepEqual(new Set([s.home, s.away]), new Set([g.team_a_id, g.team_b_id]));
      }
      assert.equal(recoverSeason48(file, out), out, "already restored");
      if (key === "voyager") {
        assert.equal(leagueOver(key, out), true);
        assert.ok(playoffWeeks(key, out.series, out.teams).find(w => w.key === "2026-10-26")?.teams.size);
      }
    }
  }
});

test("installed S48 never overwrites changed results, conflicts, partial brackets or unrelated seasons", { skip: SEASON.name !== "S48" }, () => {
  const raw = fixture("ad2l");
  const recover = data => recoverSeason48("data/ad2l.json", data);
  const restored = recover(raw);
  const first = restored.series.at(-1);
  const i = restored.games.findIndex(g => g.series_id === first.id);
  const edit = props => ({ ...raw, games: raw.games.map((g, n) => n === i ? { ...g, ...props } : g) });
  for (const other of [
    { ...raw, league_id: 0 }, { ...raw, playon_season_id: 0 }, { ...raw, season: "S49" },
    { ...raw, mini: true }, { ...raw, teams: raw.teams.filter(t => t.id !== first.home) },
    { ...raw, series: [...raw.series, { ...first, home_score: 9 }] },
    { ...raw, series: [...raw.series, { ...first, id: 99999 }] },
    { ...raw, games: raw.games.filter((_, n) => n !== i) },
    edit({ series_id: 98765 }), edit({ winner: "changed" }), edit({ start_time: 1 }), edit({ team_b_id: 0 }),
  ]) assert.equal(recover(other), other);
  assert.equal(recoverSeason48("data/heroic.json", raw), raw);
  const supplied = edit({ series_id: first.id, latest: true });
  assert.equal(recover(supplied).games[i], supplied.games[i]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { splitByTeam, filesFor, mergeGames, unzipJson } from "../public/lib/profile-games.js";
import { byPlayer } from "../public/lib/timeline.js";

const game = (id, a, b, as, bs) => ({ id, team_a_id: a, team_b_id: b, players: [...as.map((x) => ({ account_id: x, player_key: String(x), team: "a" })), ...bs.map((x) => ({ account_id: x, player_key: String(x), team: "b" }))] });

test("a player's files are the teams they played for, a stand-in's included", () => {
  const g1 = game(1, 10, 20, [1], [2]), g2 = game(2, 30, 10, [3], [1]), g3 = game(3, 20, 30, [1], [3]);
  const { files, index } = splitByTeam([["s46a", { teams: [], series: [1], games: [g1, g2] }], ["s47a", { mini: true, teams: [], games: [g3] }]]);
  assert.deepEqual(filesFor(index, "1"), { s46a: ["s46a-10"], s47a: ["s47a-20"] });
  assert.deepEqual(filesFor(index, "2"), { s46a: ["s46a-20"] });
  assert.deepEqual(filesFor(index, "99"), {});
  assert.equal(filesFor(null, "1"), null);
  assert.deepEqual(files["s46a-10"], { teams: [], games: [g1, g2] });
  assert.equal(files["s47a-20"].mini, true);
});

test("games without team ids or players, and a player on both teams of a game", () => {
  const { files, index } = splitByTeam([["m", { teams: [], games: [game(1, null, null, [1], [2]), { id: 2 }] }]]);
  assert.deepEqual(index.files, ["m-x"]);
  assert.equal(files["m-x"].games.length, 1);
  assert.deepEqual(filesFor(index, "2"), { m: ["m-x"] });
  assert.deepEqual(mergeGames([[{ id: 1 }, { id: 2 }], [{ id: "2" }, { id: 3 }]]).map((m) => +m.id), [1, 2, 3]);
});

test("a gzipped file reads the same whether or not the host unzips it; a missing one throws", async () => {
  const body = JSON.stringify({ games: [{ id: 1, name: "Ünï" }] });
  assert.deepEqual(await unzipJson(new Response(gzipSync(body))), JSON.parse(body));
  assert.deepEqual(await unzipJson(new Response(body)), JSON.parse(body));
  await assert.rejects(unzipJson(new Response("", { status: 404 })));
});

for (const key of ["s47champion", "heroic", "winter25"]) {
  const file = `public/data/${key}.json`;
  test(`every ${key} player gets the same games as from the whole file`, { skip: !existsSync(file) && "no data file" }, () => {
    const d = JSON.parse(readFileSync(file, "utf8")), { files, index } = splitByTeam([[key, d]]);
    const keys = new Set(d.games.flatMap((g) => (g.players ?? []).map((p) => p.player_key)));
    assert.ok(keys.size > 30);
    const order = (ms) => ms.toSorted((a, b) => String(a.id).localeCompare(String(b.id)));
    for (const k of keys) {
      const mine = byPlayer(k), got = mergeGames((filesFor(index, k)[key] ?? []).map((f) => files[f].games));
      assert.deepEqual(order(got.filter((m) => m.players?.some(mine))), order(d.games.filter((m) => m.players?.some(mine))));
    }
  });
}

import test from "node:test";
import assert from "node:assert/strict";
import { pastPlayersIndex, mayHavePlayed } from "../public/lib/past-players.js";

const game = (...ids) => ({ players: ids.map((id) => ({ account_id: id, player_key: String(id) })) });

test("the past-season index says which divisions a player has a game in", () => {
  const ix = pastPlayersIndex([["s46a", { games: [game(1, 2), game(1, 3)] }], ["s47a", { games: [game(1)] }]]);
  assert.deepEqual(ix, { leagues: ["s46a", "s47a"], players: { 1: [0, 1], 2: [0], 3: [0] } });
  assert.equal(mayHavePlayed(ix, "s47a", "1"), true);
  assert.equal(mayHavePlayed(ix, "s47a", "2"), false);
  assert.equal(mayHavePlayed(ix, "s46a", "99"), false);
});

test("a league the index doesn't cover, or no index, still gets loaded", () => {
  const ix = pastPlayersIndex([["s46a", { games: [game(1)] }]]);
  assert.equal(mayHavePlayed(ix, "winter26", "99"), true);
  assert.equal(mayHavePlayed(null, "s46a", "99"), true);
});

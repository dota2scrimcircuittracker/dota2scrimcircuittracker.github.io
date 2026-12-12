import { test } from "node:test";
import assert from "node:assert/strict";
import { isPrivateTeam, newTeamId, teamFromDoc, teamDoc, teamProblem, MAX_PLAYERS } from "../public/lib/private-teams.js";
import { typedAccount } from "../public/lib/steam-id.js";
import { offerProblem, myRequests } from "../public/lib/scheduler.js";
import { teamCalendar } from "../public/lib/availability.js";

const DIVS = ["ad2l", "heroic"];
const P = (n) => ({ account_id: n, name: `P${n}` });
const ok = { name: "Next Up", div: "heroic", owner: 100, players: [P(100), P(200)] };

test("new team ids are safe whole numbers, far above PlayOn's, and fit the rules' id pattern", () => {
  for (const r of [0, 0.5, 0.9999999999]) {
    const id = newTeamId(r);
    assert.ok(Number.isSafeInteger(id) && isPrivateTeam(id));
    assert.match(String(id), /^[1-9][0-9]{12,15}$/);
  }
  assert.equal(isPrivateTeam(15047), false);
});

test("a team survives being saved and read back", () => {
  const d = teamDoc({ ...ok, name: "  Next Up " });
  assert.deepEqual(d, { v: 1, name: "Next Up", div: "heroic", owner: 100, members: [100, 200], names: { 100: "P100", 200: "P200" } });
  assert.deepEqual(teamFromDoc("1000000000005", d), { div: "heroic", id: 1000000000005, name: "Next Up", private: true, owner: 100, players: [P(100), P(200)] });
});

test("teamProblem checks name, division and players", () => {
  assert.equal(teamProblem(ok, DIVS), null);
  assert.match(teamProblem({ ...ok, name: " x " }, DIVS), /name/);
  assert.match(teamProblem({ ...ok, name: "x".repeat(41) }, DIVS), /under 41/);
  assert.match(teamProblem({ ...ok, div: "nope" }, DIVS), /division/);
  assert.match(teamProblem({ ...ok, players: [P(200)] }, DIVS), /your own team/);
  assert.match(teamProblem({ ...ok, players: [P(100), P(200), P(200)] }, DIVS), /twice/);
  assert.match(teamProblem({ ...ok, players: [P(100), { account_id: 5, name: " " }] }, DIVS), /name and a Steam/);
  assert.match(teamProblem({ ...ok, players: [...Array(MAX_PLAYERS + 1)].map((_, i) => P(100 + i)) }, DIVS), /can have/);
});

test("typedAccount reads ids and profile links, and leaves names alone", () => {
  assert.equal(typedAccount("133622220"), 133622220);
  assert.equal(typedAccount("https://www.dotabuff.com/players/133622220/matches"), 133622220);
  assert.equal(typedAccount("https://steamcommunity.com/profiles/76561198093887948"), 133622220);
  for (const s of ["420", "monica", "https://steamcommunity.com/id/monica", ""]) assert.equal(typedAccount(s), null);
});

test("a private team asks for, answers and lists scrims like a roster team", () => {
  const now = Date.UTC(2026, 11, 12), start = new Date(now + 864e5);
  const t = { div: "heroic", id: 1000000000005, name: "Next Up" };
  const r = { id: "r1", div: "heroic", team: 7, team_name: "Owls", open_to: ["heroic"], start, best_of: 2, status: "open" };
  assert.equal(offerProblem(r, t, now), null);
  assert.match(offerProblem({ ...r, team_name: "next up" }, t, now), /same name/);
  assert.equal(myRequests([{ ...r, team: t.id }], [], [t], now).length, 1);
  const won = { ...r, status: "confirmed", opp_div: "heroic", opp_team: t.id, opp_name: t.name };
  assert.deepEqual(teamCalendar([], [won], t, now).map((e) => e.title), ["Scrim vs Owls"]);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSearchIndex, searchIndex, fold, mergePlayers } from "../public/lib/search.js";

const champ = {
  teams: [
    { id: 1, name: "Void Walkers", players: [{ name: "Hex", captain: true, account_id: 11 }, { name: "Dops32", account_id: 12 }] },
    { id: 2, name: "Hexagon Club", players: [{ name: "Rune", account_id: 21 }] },
  ],
  games: [
    { start_time: 100, team_a: "Void Walkers", team_b: "Hexagon Club", team_a_id: 1, team_b_id: 2, players: [
      { team: "a", name: "HexOnSteam", player_key: "11", team_name: "Void Walkers" },
      { team: "b", name: "Ringer", player_key: "99", team_name: "Hexagon Club", standin: true },
      { team: "b", name: "account 5", player_key: "5" },
    ] },
  ],
};
const heroic = {
  teams: [{ id: 7, name: "Aegis Hex", division: "B", players: [{ name: "Hexley", account_id: 70 }] }],
  games: [],
};
const leagues = [
  { key: "ad2l", label: "Champion", root: "#/champion", data: champ },
  { key: "heroic", label: "Heroic/Aegis", root: "#/heroic", data: heroic, views: ["a", "b"] },
];
const scrims = { label: "Scrims", matches: [{ createdAt: 5, team_a: "Void Walkers", team_b: "Pub Stars", players: [{ team: "b", name: "Solo Andy" }] }] };
const idx = buildSearchIndex(leagues, scrims);

test("players carry their team and league; teams their league", () => {
  const hex = searchIndex(idx, "hex").find((r) => r.kind === "player" && r.name === "Hex");
  assert.equal(hex.team, "Void Walkers");
  assert.equal(hex.leagueLabel, "Champion");
  assert.equal(hex.captain, true);
  assert.equal(hex.href, "#/champion/player/11");
  assert.equal(hex.teamHref, "#/champion/teams/1");
});

test("sub-division teams and players link into their division", () => {
  const [t] = searchIndex(idx, "aegis hex");
  assert.equal(t.href, "#/heroic/b/teams/7");
  assert.equal(t.leagueLabel, "Heroic/Aegis · Div B");
  const p = searchIndex(idx, "hexley")[0];
  assert.equal(p.href, "#/heroic/b/player/70");
  assert.equal(p.team, "Aegis Hex");
});

test("stand-ins from games, tagged with the team they played for; junk names skipped", () => {
  const r = searchIndex(idx, "ringer")[0];
  assert.equal(r.standin, true);
  assert.equal(r.team, "Hexagon Club");
  assert.equal(searchIndex(idx, "account").length, 0);
});

test("in-game names find the rostered player", () => {
  const r = searchIndex(idx, "hexonsteam")[0];
  assert.equal(r.name, "Hex");
  assert.equal(r.alias, "HexOnSteam");
});

test("exact and prefix matches rank first; the same team shows once per league", () => {
  const names = searchIndex(idx, "hex").map((r) => `${r.name}|${r.league}`);
  assert.equal(names[0], "Hex|ad2l");
  const voids = searchIndex(idx, "void").map((r) => r.league);
  assert.deepEqual(voids.sort(), ["ad2l", "scrim"]);
});

test("scrim players and teams", () => {
  const p = searchIndex(idx, "solo")[0];
  assert.equal(p.leagueLabel, "Scrims");
  assert.equal(p.team, "Pub Stars");
  assert.equal(p.href, "#/scrims/player/solo%20andy");
  assert.equal(p.teamHref, "#/scrims/teams/pub-stars");
  const t = searchIndex(idx, "pub stars").find((r) => r.kind === "team");
  assert.deepEqual(t.players, ["Solo Andy"]);
});

test("fold ignores case and accents", () => {
  assert.equal(fold("  ÉLAN "), "elan");
});

test("a player in several leagues is one result: rostered AD2L profile, every league listed", () => {
  const lgs = [
    { key: "ad2l", label: "Champion", root: "#/champion", data: champ },
    { key: "warrior", label: "Warrior", root: "#/warrior", data: { teams: [{ id: 3, name: "Late Bloomers", players: [] }], games: [
      { start_time: 50, team_a_id: 3, team_b_id: 4, team_a: "Late Bloomers", team_b: "X", players: [{ team: "a", name: "Hex Sub", player_key: "11" }] }] } },
  ];
  const sc = { label: "Scrims", matches: [{ createdAt: 9, team_a: "Pub Stars", team_b: "Y", players: [{ team: "a", name: "Hex", player_key: "11" }] }] };
  const all = buildSearchIndex(lgs, sc);
  const raw = searchIndex(all, "hex").filter((r) => r.kind === "player" && r.account === "11");
  assert.equal(raw.length, 3);
  const merged = mergePlayers(searchIndex(all, "hex")).filter((r) => r.kind === "player" && r.account === "11");
  assert.equal(merged.length, 1);
  assert.equal(merged[0].href, "#/champion/player/11");
  assert.deepEqual(merged[0].leagues.map((l) => l.league), ["ad2l", "warrior", "scrim"]);
  assert.ok(merged[0].terms.includes("Hex Sub"));
  // Stand-ins only: the AD2L stand-in profile wins over scrims.
  const sub = mergePlayers(buildSearchIndex([lgs[1]], sc).filter((e) => e.account === "11"));
  assert.equal(sub.length, 1);
  assert.equal(sub[0].href, "#/warrior/player/11");
});

test("short tags; a merged player shows the team they last played for, the mini included", () => {
  const mini = { teams: [{ id: 50, name: "Team Hex", players: [{ name: "Hex", account_id: 11, captain: true }] }], games: [
    { start_time: 500, team_a_id: 50, team_b_id: 51, team_a: "Team Hex", team_b: "Z", players: [{ team: "a", name: "Hex", player_key: "11" }] }] };
  const lgs = [
    { key: "ad2l", label: "Champion", root: "#/champion", data: champ },
    { key: "heroic", label: "Heroic/Aegis", root: "#/heroic", data: heroic, views: ["a", "b"] },
    { key: "winter26", label: "Winter Mini 2026", root: "#/winter26", data: mini, mini: true, tag: "Mini" },
  ];
  const all = buildSearchIndex(lgs);
  assert.equal(all.find((e) => e.name === "Hexley").tag, "Heroic B");
  const [hex] = mergePlayers(all).filter((e) => e.account === "11");
  assert.equal(hex.href, "#/champion/player/11"); // the S48 profile, which combines the mini
  assert.equal(hex.team, "Team Hex");
  assert.equal(hex.captain, true);
  assert.equal(hex.standin, false);
  assert.deepEqual(hex.leagues.map((l) => l.tag), ["Mini", "Champ"]);
});

test("a rostered player who last subbed for another team shows that team as a stand-in", () => {
  const d = { teams: [{ id: 1, name: "Home", players: [{ name: "Sub", account_id: 8 }] }, { id: 2, name: "Away", players: [] }],
    games: [{ start_time: 9, team_a_id: 1, team_b_id: 2, players: [{ team: "b", name: "Sub", player_key: "8" }] }] };
  const [e] = buildSearchIndex([{ key: "warrior", label: "Warrior", root: "#/warrior", data: d }]).filter((x) => x.kind === "player");
  assert.equal(e.team, "Away");
  assert.equal(e.standin, true);
  assert.equal(e.rostered, true);
  assert.equal(e.href, "#/warrior/player/8");
});

test("a bye week's roster is no team: real leagues win, and a player on nothing else shows no team", () => {
  const bye = { teams: [{ id: 9, name: "Warrior Bye Week", players: [{ name: "Hex", account_id: 11 }, { name: "Admin", account_id: 77 }] }], games: [] };
  const all = buildSearchIndex([
    { key: "warrior", label: "Warrior", root: "#/warrior", data: bye },
    { key: "ad2l", label: "Champion", root: "#/champion", data: champ },
  ]);
  const of = (a) => mergePlayers(all).filter((e) => e.account === a);
  assert.deepEqual(of("11").map((e) => [e.href, e.team]), [["#/champion/player/11", "Void Walkers"]]);
  assert.deepEqual(of("77").map((e) => [e.href, e.team]), [["#/warrior/player/77", null]]);
});

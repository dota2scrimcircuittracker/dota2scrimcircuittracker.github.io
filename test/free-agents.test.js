import { test } from "node:test";
import assert from "node:assert/strict";
import { listingProblem, boardRows, statusCounts, isStale, ordinal, STALE_DAYS, statusPrompt, canSwitch } from "../public/lib/free-agents.js";

const DIVS = ["ad2l", "warrior"];
const NOW = Date.UTC(2026, 10, 22);
const ok = { name: "Fume", status: "lft", positions: [1], divs: ["ad2l"], need: 0, server: "US East", times: "", strengths: ["laner"], contact: "fume#1", note: "" };

test("a complete listing passes", () => assert.equal(listingProblem(ok, DIVS), null));

test("listing problems name the field", () => {
  assert.match(listingProblem({ ...ok, name: " " }, DIVS), /name/);
  assert.match(listingProblem({ ...ok, status: "x" }, DIVS), /status/);
  assert.match(listingProblem({ ...ok, positions: [] }, DIVS), /position/);
  assert.match(listingProblem({ ...ok, positions: [6] }, DIVS), /Unknown position/);
  assert.match(listingProblem({ ...ok, positions: [2, 2] }, DIVS), /once/);
  assert.match(listingProblem({ ...ok, divs: ["nope"] }, DIVS), /division/);
  assert.match(listingProblem({ ...ok, contact: "" }, DIVS), /reach/);
  assert.match(listingProblem({ ...ok, strengths: ["laner", "drafter", "comms", "flex", "pool"] }, DIVS), /up to 4/);
  assert.match(listingProblem({ ...ok, server: "Mars" }, DIVS), /server/);
});

test("a stack needs a player count, others need 0", () => {
  assert.match(listingProblem({ ...ok, status: "stack", need: 0 }, DIVS), /how many/);
  assert.equal(listingProblem({ ...ok, status: "stack", need: 2 }, DIVS), null);
  assert.match(listingProblem({ ...ok, need: 1 }, DIVS), /how many/);
});

const at = (days) => new Date(NOW - days * 864e5);
const L = [
  { ...ok, account: 1, name: "A", status: "lft", positions: [1], divs: ["ad2l"], updatedAt: at(1) },
  { ...ok, account: 2, name: "B", status: "stack", need: 2, positions: [4, 5], divs: ["warrior"], updatedAt: at(2) },
  { ...ok, account: 3, name: "C", status: "open", positions: [2, 3], divs: ["ad2l", "warrior"], updatedAt: at(0.5) },
  { ...ok, account: 4, name: "Old", status: "lft", positions: [1], divs: ["ad2l"], updatedAt: at(STALE_DAYS + 1) },
];
const SEASON = { 1: { r: 50, pl: 3, of: 8, t: "Team One", h: ["Juggernaut"] }, 3: { r: 80, pl: 1, of: 8, t: "Team Three", h: [] } };

test("stale listings drop off", () => {
  assert.equal(isStale(L[3], NOW), true);
  assert.deepEqual(boardRows(L, SEASON, {}, NOW).map((r) => r.name), ["C", "A", "B"]);
});

test("filters narrow by status, position, division and text", () => {
  const names = (f) => boardRows(L, SEASON, f, NOW).map((r) => r.name);
  assert.deepEqual(names({ status: "stack" }), ["B"]);
  assert.deepEqual(names({ pos: "5" }), ["B"]);
  assert.deepEqual(names({ div: "warrior" }), ["C", "B"]);
  assert.deepEqual(names({ q: "jugg" }), ["A"]);
  assert.deepEqual(names({ q: "team three" }), ["C"]);
});

test("sorts by rating and by placing, unrated last", () => {
  assert.deepEqual(boardRows(L, SEASON, { sort: "rating" }, NOW).map((r) => r.name), ["C", "A", "B"]);
  assert.deepEqual(boardRows(L, SEASON, { sort: "place" }, NOW).map((r) => r.name), ["C", "A", "B"]);
});

test("season numbers ride along by account", () => {
  assert.equal(boardRows(L, SEASON, {}, NOW).find((r) => r.name === "A").last.t, "Team One");
  assert.equal(boardRows(L, SEASON, {}, NOW).find((r) => r.name === "B").last, null);
});

test("status counts skip stale listings", () => assert.deepEqual(statusCounts(L, NOW), { lft: 1, open: 1, stack: 1, standin: 0 }));

test("ordinals", () => assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]));

test("statusPrompt asks free agents, and rostered players only between seasons", () => {
  const at = (days) => ({ status: "lft", updatedAt: new Date(NOW - days * 864e5) });
  assert.equal(statusPrompt({ listing: null, onRoster: false }, NOW), "new");
  assert.equal(statusPrompt({ listing: null, onRoster: true }, NOW), null);
  assert.equal(statusPrompt({ listing: null, onRoster: true, offseason: true }, NOW), "roster");
  assert.equal(statusPrompt({ listing: null, onRoster: true, offseason: true, quietUntil: +NOW + 1 }, NOW), null);
  assert.equal(statusPrompt({ listing: null, onRoster: null, offseason: true }, NOW), null);
  assert.equal(statusPrompt({ listing: null, onRoster: null }, NOW), null); // rosters didn't load
  assert.equal(statusPrompt({ listing: null, onRoster: false, quietUntil: +NOW + 1 }, NOW), null);
  assert.equal(statusPrompt({ listing: at(3), onRoster: true }, NOW), "listed");
  assert.equal(statusPrompt({ listing: at(15), quietUntil: +NOW + 1 }, NOW), "due");
  assert.equal(statusPrompt({ listing: at(31) }, NOW), "hidden");
});

test("only a stack needs the form to switch", () => {
  assert.equal(canSwitch("lft", "open"), true);
  assert.equal(canSwitch("stack", "lft"), false);
  assert.equal(canSwitch("lft", "stack"), false);
});

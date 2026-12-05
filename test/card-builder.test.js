import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCard, cardParams, cardState, rankOf, autoStats, leaderOf, autoLook, parseLook, subjectOf, rowNamed, LOOK_DEFAULTS, MAX_STATS, statsNamed, unitsOf, unitField, unitAt, unitsFor, bestUnit, unitFacts, unitLabel } from "../public/lib/card-builder.js";

// Three players: Ann leads KDA, Bo leads GPM (ties with Cy), Cy has 1 game (under the 3-game minimum).
const cell = (v, n = 10) => ({ v, n, of: null });
const rows = [
  { id: "ann", name: "Ann", team: "Alpha", cells: { games: cell(10), kda: cell(5), avg_gpm: cell(400), deaths_pg: cell(3) } },
  { id: "bo", name: "Bo", team: "Bravo", cells: { games: cell(9), kda: cell(3), avg_gpm: cell(600), deaths_pg: cell(5) } },
  { id: "cy", name: "Cy Twin", team: "Alpha", cells: { games: cell(1, 1), kda: cell(9, 1), avg_gpm: cell(600, 1), deaths_pg: cell(1, 1) } },
];

test("state round-trips through the address and drops unknown values", () => {
  const st = cardState("player", { who: "ann", stats: ["kda", "avg_gpm"], hero: "Lina", finish: "satin", enter: "pop", tone: 2, head: "Hi" });
  const back = parseCard(cardParams(st));
  assert.deepEqual(back, st);
  const bad = parseCard(new URLSearchParams("card=player&stats=kda,nope,kda&enter=spin&tone=9&motion=pan"));
  assert.deepEqual(bad.stats, ["kda"]);
  assert.equal(bad.enter, "rise");
  assert.equal(bad.tone, LOOK_DEFAULTS.tone);
  assert.equal(bad.motion, "pan");
  assert.equal(bad.shape, "story");
  assert.equal(parseCard(new URLSearchParams("card=hero&shape=square")).shape, "square");
  assert.equal(parseCard(new URLSearchParams("card=nope")), null);
  // Defaults stay out of the address.
  assert.equal(cardParams(cardState("team")).toString(), "card=team");
});

test("stats cap at MAX_STATS", () => {
  const all = ["games", "win_rate", "kda", "avg_gpm", "avg_xpm", "avg_kp", "kills_pg", "deaths_pg"];
  assert.equal(parseCard(new URLSearchParams(`card=player&stats=${all.join(",")}`)).stats.length, MAX_STATS);
});

test("ranks respect the minimum and lower-is-better columns", () => {
  assert.deepEqual(rankOf(rows, "ann", "player", "kda", 3), { rank: 1, of: 2 });
  assert.deepEqual(rankOf(rows, "ann", "player", "kda", 0), { rank: 2, of: 3 });
  assert.deepEqual(rankOf(rows, "ann", "player", "deaths_pg", 3), { rank: 1, of: 2 }); // fewer deaths is better
  assert.equal(rankOf(rows, "cy", "player", "kda", 3), null);
  assert.equal(leaderOf(rows, "player", "avg_gpm").id, "bo");
  assert.equal(leaderOf(rows, "player", "deaths_pg").id, "ann");
});

test("auto stats lead with where they rank best and skip volume counts", () => {
  const ann = autoStats(rows, "ann", "player", { min: 3, count: 2 });
  assert.ok(!ann.includes("games"));
  assert.deepEqual(new Set(ann), new Set(["kda", "deaths_pg"]));
  assert.equal(autoStats(rows, "bo", "player", { min: 3, count: 1 })[0], "avg_gpm");
});

test("auto look is stable per seed and picks from the lists given", () => {
  const lists = { finishes: ["a", "b", "c"], borders: ["x", "y"], sigs: [], wallHero: "Lina" };
  const one = autoLook("ann|0", lists), again = autoLook("ann|0", lists);
  assert.deepEqual(one, again);
  assert.ok(lists.finishes.includes(one.finish) && lists.borders.includes(one.border));
  assert.equal(one.sig, "none");
  assert.equal(one.hero, "Lina");
  const seen = new Set(Array.from({ length: 12 }, (_, i) => JSON.stringify(autoLook(`ann|${i}`, lists))));
  assert.ok(seen.size > 1, "shuffling gives other looks");
});

const catalog = {
  finishes: [{ id: "inferno", name: "Inferno" }, { id: "satin", name: "Satin" }, { id: "fx-arc", name: "Arc Lightning" }],
  borders: [{ id: "gold", name: "Gold Border" }, { id: "smoke-solar", name: "Solar Corona Border" }],
  sigs: [{ id: "gold-ink", name: "Gold Ink" }, { id: "silver-ink", name: "Silver Ink" }],
  heroes: ["Juggernaut", "Lina", "Storm Spirit"],
};

test("reading a description: look words come out, the rest is left for the search", () => {
  const r = parseLook("Cev's KDA and GPM with an inferno finish, solar corona border, pop in, purple", catalog);
  assert.equal(r.look.finish, "inferno");
  assert.equal(r.look.border, "smoke-solar");
  assert.equal(r.look.enter, "pop");
  assert.equal(r.look.tone, 5);
  assert.equal(r.rest, "cev kda gpm");
});

test("reading a description: wallpapers, signatures, bare names, leaders and random", () => {
  assert.equal(parseLook("Juggernaut win rate on a Storm Spirit wallpaper", catalog).look.hero, "Storm Spirit");
  assert.equal(parseLook("Juggernaut win rate on a Storm Spirit wallpaper", catalog).rest, "juggernaut win rate");
  assert.equal(parseLook("background of Lina", catalog).look.hero, "Lina");
  assert.equal(parseLook("silver ink signature", catalog).look.sig, "silver-ink");
  assert.equal(parseLook("signed", catalog).look.sig, "gold-ink");
  assert.equal(parseLook("arc lightning", catalog).look.finish, "fx-arc");
  // One word before the keyword, part of a longer name: the item whose id it is, else the shortest name with it.
  const gold = parseLook("gold border, green", { ...catalog, borders: [{ id: "gold-laurel", name: "Gold Laurel" }, { id: "gold", name: "Royal Gold" }] });
  assert.equal(gold.look.border, "gold");
  assert.equal(gold.look.tone, 3);
  assert.equal(parseLook("solar border", catalog).look.border, "smoke-solar");
  assert.equal(parseLook("still wallpaper no model", catalog).look.motion, "still");
  assert.equal(parseLook("no model", catalog).look.model, "none");
  assert.equal(parseLook("square", catalog).look.shape, "square");
  assert.ok(parseLook("best warder", catalog).leader);
  const lw = parseLook("best warder in Champion", { ...catalog, leagues: { champion: "champion" } });
  assert.equal(lw.league, "champion");
  assert.equal(lw.rest, "best wards");
  const s = parseLook("surprise me", catalog);
  assert.ok(s.random);
  assert.deepEqual(s.look, {});
});

test("a search result becomes a subject and stats", () => {
  const topic = (id, table) => ({ id, table });
  const res = { direct: [{ entity: { kind: "player", name: "Cev", league: "champion" }, topic: topic("kda", { player: ["kda"] }) }],
    cards: [{ topic: topic("gpm", { player: ["avg_gpm", "games"], team: ["kills_for"] }) }], names: [], table: null };
  assert.deepEqual(subjectOf(res), { kind: "player", name: "Cev", league: "champion", stats: ["kda", "avg_gpm"] });
  const noName = { direct: [], cards: [{ topic: topic("obs", { player: ["obs_pg"] }) }], names: [], table: null };
  assert.deepEqual(subjectOf(noName), { kind: "player", name: null, league: null, stats: ["obs_pg"] });
  assert.equal(rowNamed(rows, "cy").id, "cy");
  assert.equal(rowNamed(rows, "ANN").id, "ann");
  assert.equal(rowNamed(rows, null), null);
});

test("stats by their own names, for words the search doesn't know", () => {
  assert.deepEqual(statsNamed("player", "best healing"), ["healing_pg"]);
  assert.deepEqual(statsNamed("player", "games"), []);
  assert.deepEqual(statsNamed("player", "zzzz"), []);
});

// Games: Alpha (Ann + 4) vs Bravo (Bo + 4). Two scrims an hour apart make one series; a third the
// next day is its own; an AD2L pair shares a series id across a day.
const HOUR = 3600;
const p = (name, team, hero, gpm) => ({ name, team, hero, gpm, xpm: 500, kills: 5, deaths: 2, assists: 7, hero_damage: 20000, net_worth: gpm * 30, team_name: team === "a" ? "Alpha" : "Bravo" });
const game = (id, t, annGpm, extra = {}) => ({
  id, start_time: t, duration_sec: 1800, team_a: "Alpha", team_b: "Bravo", winner: annGpm > 500 ? "a" : "b", score_a: 30, score_b: 20,
  players: [p("Ann", "a", annGpm > 500 ? "Lina" : "Pudge", annGpm), ...[1, 2, 3, 4].map((i) => p(`A${i}`, "a", `H${i}`, 300)), p("Bo", "b", "Juggernaut", 550), ...[1, 2, 3, 4].map((i) => p(`B${i}`, "b", `J${i}`, 300))],
  ...extra,
});
const games = [game(101, 0, 400), game(102, HOUR, 700), game(103, 30 * HOUR, 600), game(104, 60 * HOUR, 450, { series_id: 9 }), game(105, 90 * HOUR, 450, { series_id: 9 })];

test("a card can be about one game or one series, and the address keeps it", () => {
  const st = cardState("player", { who: "ann", unit: "game", at: "102" });
  assert.equal(cardParams(st).get("game"), "102");
  assert.deepEqual(parseCard(cardParams(st)), st);
  assert.equal(parseCard(new URLSearchParams("card=team&series=")).unit, "series");
  assert.equal(parseCard(new URLSearchParams("card=hero&game=1")).unit, "", "hero cards cover the season");
});

test("games group into series by id, else by the same two teams within 4 hours", () => {
  assert.deepEqual(unitsOf(games, "series").map((u) => u.matches.map((m) => m.id)), [[101, 102], [103], [104, 105]]);
  assert.equal(unitsOf(games, "game").length, 5);
});

test("a subject's games rank against every game in the league", () => {
  const f = unitField("player", "game", { matches: games });
  const best = bestUnit(f, "ann", "player", "avg_gpm");
  assert.equal(best.key, "102");
  assert.deepEqual(rankOf(f.rows, "102|ann", "player", "avg_gpm", 0), { rank: 1, of: 50 });
  assert.equal(unitsFor(f, "ann")[0].key, "105", "newest first");
  assert.equal(unitAt(unitField("player", "series", { matches: games }), "105").key, "104", "any game finds its series");
  const fx = unitFacts(best, "player", "ann");
  assert.equal(fx.opp, "Bravo"); assert.equal(fx.hero, "Lina"); assert.equal(fx.wins, 1);
  assert.equal(leaderOf(f.rows, "player", "avg_gpm", 0).id, "102|ann");
  // One game's stats leave out records and counts, and "/ game" goes.
  const auto = autoStats(f.rows, "102|ann", "player", { min: 0, unit: "game" });
  assert.ok(!auto.includes("win_rate") && !auto.includes("games"));
  assert.equal(unitLabel("game", "Kills / game"), "Kills");
  assert.equal(unitLabel("series", "Kills / game"), "Kills / game");
});

test("reading a description: best, last, vs and match ids", () => {
  const a = parseLook("Fav's best game highlighting gpm and dmg", catalog);
  assert.equal(a.unit, "game"); assert.ok(a.leader); assert.equal(a.rest, "fav best gpm dmg");
  const b = parseLook("Fav last series against Gods of War with gpm", catalog);
  assert.equal(b.unit, "series"); assert.equal(b.when, "last"); assert.equal(b.vs, "gods of war"); assert.equal(b.rest, "fav gpm");
  const c = parseLook("http://localhost:3000/#/ad2l/game/8012345678", catalog);
  assert.equal(c.game, "8012345678"); assert.equal(c.unit, "game");
  assert.equal(parseLook("Cev's KDA", catalog).unit, null);
});

test("auto stats count ties against a stat", () => {
  const tie = [0, 1, 2, 3].map((i) => ({ id: `t${i}`, name: `T${i}`, cells: { fb_taken: { v: 1, n: 1, of: null }, kill_diff: { v: i === 0 ? 9 : i, n: 1, of: null }, kills_for: { v: 40 - i, n: 1, of: null } } }));
  tie[3].cells.fb_taken.v = 0;
  assert.deepEqual(new Set(autoStats(tie, "t0", "team", { min: 0, count: 2, unit: "game" })), new Set(["kill_diff", "kills_for"]));
});

test("matchLook suits the wallpaper's colour", async () => {
  const { matchLook, hueOfItem } = await import("../public/lib/card-builder.js");
  const { CATALOG } = await import("../public/lib/cosmetics-catalog.js");
  const of = (t) => CATALOG.filter((i) => i.type === t);
  assert.equal(hueOfItem({ name: "Gold Ink" }), 50);
  assert.equal(hueOfItem({ name: "Inferno Finish" }), 25);
  assert.equal(hueOfItem({ name: "Silver Ink" }), null);
  const opts = { finishes: of("finish"), borders: of("border"), sigs: of("autograph") };
  const fire = matchLook("x", [230, 90, 20], opts), ice = matchLook("x", [60, 170, 240], opts), grey = matchLook("x", [120, 120, 125], opts);
  assert.equal(fire.tone, 2);
  assert.equal(ice.tone, 6);
  const hueOfId = (t, id) => hueOfItem(of(t).find((i) => i.id === id));
  const near = (h, want) => h != null && Math.min(Math.abs(h - want), 360 - Math.abs(h - want)) <= 40;
  assert.ok(near(hueOfId("finish", fire.finish), 25), fire.finish);
  assert.ok(near(hueOfId("finish", ice.finish), 200), ice.finish);
  assert.equal(hueOfId("finish", grey.finish), null);
  // Pressing again shuffles among matches but stays matched.
  for (let k = 0; k < 8; k++) assert.ok(near(hueOfId("autograph", matchLook(`x|${k}`, [230, 90, 20], opts).sig), 25));
  assert.equal(matchLook("x", [230, 90, 20], { ...opts, sigs: [] }).sig, "none");
});

test("reading a description: match the wallpaper", () => {
  const a = parseLook("Fav's GPM on a Juggernaut wallpaper, match the wallpaper", { heroes: ["Juggernaut"] });
  assert.equal(a.matchWall, true);
  assert.notEqual(a.unit, "game");
  assert.equal(a.look.hero, "Juggernaut");
  assert.equal(parseLook("Fav's best match").matchWall, false);
  assert.equal(parseLook("Fav's best match").unit, "game");
});

# Maintaining the site

How it's built, synced, deployed and changed. What it does for visitors: [features.md](features.md).

## Run it

```
npm install
npm start               # http://localhost:3000 — serves public/ like GitHub Pages does
npm test                # logic tests; the OCR tests run only if test-screenshots/ exists
npm run ocr:check       # OCR accuracy on the local test screenshots
npm run ocr:robustness  # the same game at other sizes, crops and JPEG
npm run ocr:wide        # the test screenshots inside wider captures (the second OCR pass)
npm run rules:test      # evaluate the Firestore rules against sample requests (no deploy)
```

The deploy build (preview pages, sitemap, trimmed data files, `404.html`) locally:

```
cp -r public _site && node scripts/deploy/version-scripts.js _site && node scripts/deploy/share-pages.js _site && node scripts/deploy/lite-data.js _site && node scripts/deploy/profile-games.js _site && node scripts/deploy/card-data.js _site && cp _site/index.html _site/404.html
node server.js _site    # serves it like GitHub Pages (PORT=3001 to run beside npm start)
```

`public/firebase-config.js` isn't committed: run `FIREBASE_WEB_API_KEY=... npm run config:write`
once (see "Firebase key").

## Code layout

- `public/index.html`, `public/style.css`, `public/app.js` — the page, the styles, and the router
  and startup (league menu, time machine bar, search box, settings, footer sync time).
- `public/core.js` — what every page uses: escaping and formatting, page headers and breadcrumbs,
  the divisions' data (loading, caches, trimmed copies, the time machine), the scrim list, page
  tabs, sortable tables, the upload/edit lock. It imports no page, so it runs first.
- `public/parts/` — pieces several pages share: lanes, items, combat, draft, tiers, analysis,
  ranks.
- `public/pages/` — one file per page: games (scrim standings and the game page), standings
  (AD2L Teams tab), players, player, heroes, hero, week, teams, and upload, predict and drafter, which load
  on first visit.
- `public/lib/` — logic with no page code, most of it tested in `test/`: `stats.js`
  (leaderboards), `tiers.js` (tier list), `store.js` (Firestore), `divisions.js` (the divisions
  table), `share.js` (shareable paths), `pagetabs.js` (the team, player, hero and standings
  tabs: the one list both the page's tab bar and the nav dropdowns read, so add a tab there),
  `ocr/` (the screenshot reader, shared by the site and the
  Node tests; only `engine-browser.js` / `lib/ocr-node.js` differ), and the rest.
- `scripts/` — `sync/` (the AD2L sync and its helpers), `deploy/` (build steps the Pages workflow
  runs), `gen/` (regenerate data files, preview cards, CDN hashes), `backfill/` (refill fields
  from the sync cache), `rules/` (Firestore rules tools), `firebase/` (one-off project setup),
  `ocr/` (OCR dev tools); `feedback.cjs` (feedback tickets) stays at the top.

Where features live in `public/lib/`: search `search.js` (pop-up), `sitesearch.js` + `topics.js` (results page), `tables.js` (its tables; UI in `parts/tables.js`); feedback `feedback.js` (review:
`feedback-review.js`); tour `tour.js`; scrim schedule `fixtures.js`; predictions and the model
`predict.js`; strength of schedule `schedule.js` (AD2L's definition); the playoff picture
`playoffs.js` (its page part `parts/playoffs.js`; the AD2L rules it follows are in its header,
re-check them each season); the draft model `cmdraft.js` (its page part `parts/cmdraft.js`); laning `lanes.js`; combat `combat.js` (charts `combat-charts.js`); items `items.js`,
the "Items & fights" chart `itemlead.js`; gold `timeline.js`, charts `charts.js`; maps `wardmap.js`,
`deathmap.js`, `towermap.js`, `fightmap.js`, the shared overlays `maplayers.js`; vision `vision.js`
(the line of sight, shared with the sync) and `visionmap.js`; unticketed uploads `unticketed.js`; the Arcana Cup `arcana-cup.js` (page part `parts/arcana-cup.js`; Fav removes entries there; a new cup = a new row at the end of `CUPS`, old rows stay; `ARCANA_CUP_ID` is the cup whose podium is the Arcana cards in packs, moved to the new cup only once it is settled and its packs open);
visitor counts `visits.js`; trimmed files `lite.js`. The player page's Compare tab is
`parts/compare.js` (picks in the address as `?vs=key,key`).

Tier scoring versions (`lib/tiers.js`, `VERSIONS`): every tunable number (points, multiplier
ranges, padding, curve width) lives in a version. `LIVE` is what the whole site uses and the
tier list selects by default (currently `playoff`, the only version: the pre-playoff model was
removed 2026-12-19). The Model selector shows only when there are two or more versions, each with
its own (i) bubbles and "How it's scored". Add experimental models as separate versions;
switching the default means setting `LIVE` to that version.

Page text: no explainer prose on the pages. Explanations go in the (i) bubbles
(`lib/glossary.js`). One rule in `style.css` hides `.table-note`, `.wm-intro`, `.wm-note`,
`.po-lead`, `.sort-hint` and `.explain` (the "How it works" sections). A note that holds data,
an empty state or a warning gets the `keep` class to stay visible, and a grey note holding a
button (a "→" link to another tab) stays too.

Loading: the first page waits only for what it draws. Upload and Predict load on first visit;
the screenshot reader (and Tesseract) on the first upload; the guided tour and Feedback after
the first page; the known player names for the review form on the upload page. A page loads its
own division in full and every other division as a trimmed copy (below).

A desktop page that runs up to 25% past the window shrinks to fit it, so the footer shows without scrolling
  (`public/lib/fit-page.js`; its CSS is "Fit the window" in `style.css`). The card editor and recycling never shrink.

## Deploy

Every push to `main` deploys to GitHub Pages (`.github/workflows/pages.yml`). It copies `public/`
to `_site/` and adds:

- **Script versions** (`scripts/deploy/version-scripts.js`, first, so every page copy has them): the
  import map in index.html sends each script to an address with a hash of its contents
  (`/lib/stats.js?v=1a2b3c4d`). GitHub Pages lets browsers keep a file for 10 minutes, so without
  it a visitor could run a new page on an old script just after a deploy. Stylesheets aren't
  versioned. A tab left open through a deploy can still meet an old script: the router then
  reloads the page once (`public/lib/stale-build.js`).
- **Page copies** (`scripts/deploy/share-pages.js`) at each shareable path (`/warrior/players/`
  …): the app's index.html with that page's title, description, canonical and preview card, so
  search engines index each page (they ignore `#/…`) and Discord shows a preview. Old `/ad2l/…`
  paths forward to `/champion/…`.
  Pages without one (player pages, a week other than the latest, uploaded games) keep `/#/…`.
- **`sitemap.xml`** (same script), named in `public/robots.txt`.
- **Card data**, `data/card-data.json` (`scripts/deploy/card-data.js`, `public/lib/card-stats.js`): every
  player's card numbers, position, tier and team, uploaded games included, so the Gallery, Feed and
  Arcana Cup draw cards without every division's games (`public/parts/card-data.js`). Not written when
  the uploads can't be read; the site then works the cards out from the full files, as under
  `npm start`. An upload made after a deploy reaches these cards at the next one.
- **Trimmed division files**, `data/<division>-lite.json` (`scripts/deploy/lite-data.js`,
  `public/lib/lite.js`): the division file without timelines, ward and building maps, items or
  pubs, about a third of the download, for the "overall" ranks and search on other divisions'
  pages. `test/lite.test.js` checks the ranks and search come out the same from both; if a stat
  starts reading a dropped field, it fails. Without them (`npm start`), the full files load.
- **Profile files**, `data/profile/` (`scripts/deploy/profile-games.js`, `public/lib/profile-games.js`):
  one gzipped file per team per league with every detail of that team's games, and `index.json`, which
  lists the files each player is in. A profile's All leagues view loads only those, not whole
  divisions. The same step rewrites the division files without line breaks, which makes room for
  them. Without them (`npm start`), the full files load. `test/profile-games.test.js` checks both
  give the same games.
- **`404.html`**, a copy of the app: GitHub Pages serves it for any other address, and the app
  opens that route.

After a push deploys, `scripts/deploy/discord-updates.cjs` posts the commit subjects that change
the site to the Discord updates channel (`DISCORD_UPDATES_WEBHOOK` secret; sync commits are
skipped; `[skip announce]` in a message skips it).

The post only goes up after the deploy job succeeds (the `announce` job `needs: deploy`). Every bullet should link to the page it is about: in a `Discord:` line write `[label](/champion/predict/?tab=board)`, a path starting with `/` is that page on the site, and a line can have several links. A bullet with no link gets one to the home page and a warning in the job log. Check with `node scripts/deploy/discord-updates.cjs --dry-run origin/main HEAD`.

**Link previews:** every page has a 1200×630 card, `public/img/og/<league>.png` (`site.png` for
the home page): the brand mark in the league's colours and the league name in the site font.
Committed; `python scripts/gen/gen-og-images.py` redraws them after a league or colour changes
(Pillow, and the site's fonts in `.cache/fonts`: the script says where to get them). The tab icon
is `public/favicon.svg`, the header's brand mark.

**Third-party scripts** carry integrity hashes: an import map in `public/index.html` for the ES
modules (Firebase, Tesseract, modern-screenshot) and `COUNT_JS_INTEGRITY` in `public/lib/visits.js`
for GoatCounter. The browser refuses a file that doesn't match. After changing a CDN URL or
version, run `node scripts/gen/cdn-integrity.js` (`--check` only reports);
`test/integrity.test.js` fails if a CDN URL in the code has no hash. Tesseract's worker, WASM and
language files load on its own defaults, without hashes.

## AD2L data and the sync

Each division is a static file, `public/data/<division>.json`, built from public data (no keys):

```
npm run sync -- warrior   # one division (a key from public/lib/divisions.js); ~3 min first run, cached after
npm run sync:all          # every division, one after another (scripts/sync/sync-all.js)
git commit -am "Update AD2L data" && git push   # by hand only; the auto sync does this itself
```

**Auto sync:** `.github/workflows/sync.yml` runs `sync-all.js` twice a day (midnight and noon
Pacific) plus Thursday 9pm Pacific after league night (run it by hand from the Actions tab too), commits `public/data/` when anything but the
timestamp changed, and starts the Pages deploy. That picks up new schedules for predictions,
results, newly parsed replays and pubs. A division that fails (PlayOn down, OpenDota rate limit)
doesn't stop the others; the run shows red. The sync caches (`.cache/`) carry over between runs.

**How it finds games:** PlayOn gives the division's teams, rosters (account ids + smurfs) and
series scores; OpenDota has no match list for this amateur league, so the sync walks every
rostered account's practice-lobby games since the season started and keeps the ones tagged with
the season's Dota league id (S48: 20077) where both sides are the division's rosters (3+ of 5 players, which
also drops cross-division games). Stand-ins are kept and labelled. Coverage on the first run: 38
of the 40 games the series scores said were played (a game is missed if nobody on either side has
public match history for it). `--season`, `--league` and `--out` override the table's values.

**Divisions and seasons** are one table, `public/lib/divisions.js`: key, address, name, PlayOn
season id, menu order, colours, sub-divisions, and the season name and Dota league id. The menu,
routes, share paths, colours, Firestore collections, sync, preview pages and preview cards all
read it. A new division or season:

1. Edit `public/lib/divisions.js` (PlayOn ids are on dota.playon.gg/seasons; the Dota league id
   is on OpenDota's league list).
2. `npm run sync -- <key>` for each new or changed division.
3. Redraw the preview cards: `python scripts/gen/gen-og-images.py`.
4. Add the division to the Firestore rules by hand (`knownColl()` regex and the two league
   lists; see "Firestore rules"). `test/divisions.test.js` fails until the repo copy has it.
   A new mini or past season needs its `knownColl()` name too, for uploads (`test/unticketed.test.js`).
5. A new patch for vision: add its map dump to `VISION_MAPS` (`public/lib/vision.js`, keyed by
   OpenDota patch id); until then its games get no vision numbers.
6. Season phase (`SEASON` in the same file): a new season starts `phase: "regular"`,
   `finished: false`, `regularEnd: null`, `regularIds: []`.

**Season over.** Set `finished: true` in `SEASON` after the last grand final. The Playoffs stamp goes, the home
page tags the season Finished, and the current mini (`NEXT_MINI`) takes the top of the home page and league menu;
after its last night `NEXT_SEASON` does (`currentLeague` in `lib/minis.js`).

**Playoffs.** When the group stage ends, set `phase: "playoffs"` and `regularEnd` (unix seconds,
after the last group-stage night). Series PlayOn posts after `regularEnd` are the postseason:
- The table, SoS, crosstable and team records ignore them (`groupStage`).
- Up next and Predict read them as best-of with no tie. Predict cards take a winner only, which
  the existing Firestore rules already allow.
- Each one is matched to its week 8 tiebreaker or bracket match by its two teams
  (`postseason` in `lib/playoffs.js`). Played ones settle that match on the Bracket tab.
- The bracket locks at the first bracket series' start. Each decided bracket match whose winner
  a person picked in a bracket saved before then scores 1 on the Leaderboard (Bracket and Total
  columns).
- Every AD2L league gets a Playoffs stamp in the top bar.

PlayOn posts a division's bracket as a separate season ("S48 Explorer League Playoffs", 678). The
sync finds it by that name in PlayOn's League menu and adds its series; unfilled slots (TBD) are
skipped until PlayOn names both teams. A posted series settles seed 1's pick before it's played.
Heroic/Aegis has two ("S48 Heroic League Playoffs", "S48 Aegis League Playoffs"): the sync splits
the season name on "/". Their brackets start all 8 upper, round 1 read from the posted series.

The bracket shapes follow PlayOn's S48 brackets (`lib/playoffs.js` bracket). If PlayOn's layout
changes after people have sent brackets, change the shape; brackets with matches that no longer
have a pick get the "Fix your bracket" prompt (docs/features.md, Submitted playoff bracket).

A group-stage make-up played after `regularEnd` would read as postseason: add its series id to
`regularIds`. The bracket shape, Bo3/Bo5 and the S47 lower-bracket crossover are the site's
reading of the rules (`lib/playoffs.js` header). Check them against PlayOn's bracket when it's
posted.

### Fields the sync writes, and backfills

Backfills refill a field for games already synced, from the cached OpenDota matches
(`.cache/opendota`) with no network calls; the sync writes the field for new games either way.

- **Items** — `items` and `item_times` per player (`public/lib/items.js`):
  `node scripts/backfill/items-backfill.js`. After a patch adds items:
  `node scripts/gen/gen-item-meta.js` regenerates `public/lib/items-data.js`.
- **Fantasy card art** — one image and style per hero in `scripts/gen/hero-art-picks.json`
  (Fav's picks; `src` is the original URL). After editing it or when a new hero needs art:
  `node scripts/gen/gen-hero-art.js` rewrites `public/img/hero-art/` and `public/lib/hero-art.js`.
- **Laning** — `lane_role` (OpenDota's own lanes; older games fall back to positions: 1+5 safe,
  2 mid, 3+4 off), `roaming`, `lh10`, `dn10`: `node scripts/backfill/lanes-backfill.js`.
- **Combat** — per player `apm`, `tf_part`, `first_blood`, `multi`, `streaks`, `kill_t`,
  `runes`, `courier_kills`, `max_hit`, `pings`, `bench`, `smoke_kill_t` (seconds of kills
  OpenDota flags as out of smoke); per game `pauses`, `fight_smokes` (smokes each side used in
  each teamfight; both read by `public/lib/smokemap.js`) (`scripts/sync/combat-fields.js`): `node scripts/backfill/combat-backfill.js`.
- **First blood** — per game `first_blood_at` [second, killer, victim] (player indexes;
  OpenDota's flagged killer at their first kill; its own `first_blood_time` reads 0 for kills
  before the horn, so it isn't used) and per player `first_blood` / `first_death`.
- **Buybacks** — `buybacks` (seconds of each): `node scripts/backfill/buybacks-backfill.js`.
- **Vision** — per game `vision` (each team's observer coverage per minute), per player
  `new_vision` (`scripts/sync/vision.js`, sharing `public/lib/vision.js` with the browser):
  `node scripts/backfill/vision-backfill.js`. Coverage counts the walkable map outside each
  team's base (2,600 units round its Ancient). The Vision map's Range mode works out what's lit
  once per stretch between ward, tower and day/night changes (`litOver` in `lib/vision.js`; a
  whole game ≈ 0.2 s). The map dumps (64-unit tiles of elevation, trees,
  walkable ground and blockers) come from
  [leamare/dota-map-coordinates](https://github.com/leamare/dota-map-coordinates), downloaded into
  `.cache/vision/` on first use and not committed (the repo has no licence); the site's Vision map
  fetches them straight from GitHub, so the site never serves them.
- **Draft files** — `public/data/<division>-draft.json`, loaded only by the game page's Draft
  tab and the Drafter: hero names, each hero's ranked picks and wins per bracket (OpenDota
  `/heroStats`, one call per division), and every rostered player's games in the last 390 days
  (main account, smurfs merged), one player per line so the auto sync's timestamp-only check sees
  real changes. They come from the same `/players/{id}/matches` call the sync already makes, with
  `project=` adding last hits, GPM, healing, lane and lobby rank, so the draft model costs one
  extra OpenDota call per division per run. The deploy's trimmed copies skip them.
- **Draft model** — `public/lib/cmdraft.js` is a port of Project Sybil's model
  (`packages/sybil/{cmDraft,cmPlayers,leagueReading,math}.ts`, ybabts/Project-Sybil; ideas are
  shared both ways). It was checked against Sybil's TypeScript, run through Node's
  `--experimental-strip-types`, on random histories: largest difference 0. `test/cmdraft.test.js`
  holds its pieces. The weights and the hero-by-position shares are Sybil's fit:
  after Sybil refits, `node scripts/gen/gen-sybil-fitted.js <Project-Sybil checkout>` rewrites
  `public/lib/sybil-fitted.js`. The site's odds average Sybil's pre-draft chance with the team
  ratings (`lib/predict.js` gameChance; `ratings.draft` is set by `parts/cmdraft.js` withDraft,
  or `draftTable` / `draftAt` for a replay). Any new page that shows a chance must attach it.
  Counter/synergy tables would plug into `stateFeatures` (`counters`/`synergy`, 0 for now).
- **Detail files** — `public/data/<division>-detail.json`: every player's purchases and skill
  build per game, loaded only by game pages (Build order) and hero pages (Skill build). Ability
  names: `public/lib/abilities-data.js`, regenerated by `node scripts/gen/gen-ability-meta.js`
  after a patch (`gen-hero-meta.js` does the same for heroes).
- **Towers** — `buildings` from OpenDota's building kills; the map spots are hand-placed.
- **Ward maps** are drawn on `public/img/minimap.webp`, lined up by its two fountains against where
  players stand before the horn (both axes 4.25 px per map unit).

**Past minis** (`public/lib/minis.js`) are built once, by hand, and committed: `npm run sync -- --mini
<key>`. PlayOn has no minis, so rosters come from each mini's player auction
(`ad2l.api.playerbase.fun/api/auctions/<id>/state/`, the endpoint its auction page reads): 20
captains, 4 players bought each, with the price. Captains have no account there; the sync takes the
account that's on the team's side in most of its games. Games: each bought player's practice
lobbies in the 60 days from the auction that 3+ bought players were in, kept if ticketed to the
mini's Dota league. Series: the same two teams on the same evening. The whole auction also goes to
`public/data/<key>-auction.json` (~55 KB, loaded only by the Draft tab): captains and what they had
left, every player put up (nominator and time, MMR, their 1–5 position ratings, their pitch, buyer and
price) and every bid as `[lot, team, amount, unix, all-in]`. No pubs, ranks, hero totals or
draft history (those would be today's). Auction lists, lobby lists and match details are cached for
good under `.cache/` (`minis/`, `opendota/`). A new mini: add its auction id, Dota league id
(OpenDota's league list) and auction date to `minis.js`, then sync it. Winter Tournament 3
(league 15975) had no auction on playerbase, so it isn't listed.

**The next mini** (Winter Mini 2026: `NEXT_MINI` in `minis.js`, `#/winter26/`, `pages/mini.js`) has no
league files before its auction, so it's a page of its own: the format, the dates and who has signed
up. The sync's "Winter Mini sign-ups" step runs `scripts/sync/mini-signups.js`, which reads the Players
tab of the admins' info sheet (the public gviz CSV, no key) into `public/data/winter-mini-signups.json`.
It keeps name, MMR, position ratings, captain and blurb only, never the Discord ID, Steam link or MMR
screenshot. The page is the captains' war room (tabs: Scouting, Captains, My plan, War room,
How it works; `pages/mini.js`, `parts/mini-room.js`, numbers in `lib/mini-draft.js`, tested in
`test/mini-draft.test.js`). Its data:
- `public/data/mini-history.json`: each sign-up's past minis, from the past minis' files by
  `node scripts/minis/mini-history.js`; rerun when a past mini is resynced or added.
- `public/data/trophies.json`: how every team finished in each finished division and mini and who played for them (the profiles'
  trophy case), from the league files by `node scripts/gen/gen-trophies.js`. The sync runs it; run it by hand after adding a past
  season or mini. A league whose file is gone or replaced keeps the trophies already in it.
- `public/data/mini-scout.json`: each sign-up's league form (tier list rating per division, this season
  and last) and past captaining, by `node scripts/minis/mini-scout.js`. The sync's "Winter Mini
  scouting" step reruns it after the sign-ups.
- `public/data/mini-captains.json`: past captains' MMR and budget (our auction files don't keep their
  MMR), for the budget estimates. `node scripts/minis/mini-captains.js` reads the closed auctions once;
  rerun only when a past mini is added.

The price model and its backtest are described at the top of `lib/mini-draft.js`. The live room is
pushed: each open war room keeps one WebSocket to the steam-auth Worker's `/auction/live`
(`workers/steam-auth/src/auction-live.js`). One `AuctionHub` Durable Object per target (`?id=<n>`, or
`?after=<last past mini's id>` to find it) reads playerbase.fun once a second for everyone watching and
sends only what changed (`lib/auction-patch.js`: the ~280 KB state trimmed to what `fromFeed` reads, then
diffed; a bid is a few hundred bytes), with a beat every 5 s. It stops when the last viewer leaves, and uses
a plain timer, not alarms or storage (free-plan limits). Cost: one Worker request per viewer per visit.
If the push fails, goes quiet for 12 s or says playerbase isn't answering, the room falls back to reading
it itself every 3 s ("Live (backup)" in the pill) and retries the push (1 s, 3 s, 5 s, 10 s, then every 30 s).
playerbase's CORS only lets `localhost:3000` read it from a browser, so the backup goes through the
Worker's `GET /auction/<id>` (`workers/steam-auth/src/auction.js`: our origins only, numeric ids, 1 s edge
cache, trimmed, nothing stored). The hub finds the auction by itself (the backup does the same): every 10 s
it reads playerbase's auction list (the backup uses the Worker's `GET /auctions`, 10 s cache) and follows
the newest auction with an id above every past mini's (`pickAuction`), then checks every 30 s for a newer
one (a test auction gives way to the real one).
`NEXT_MINI.auction`, once set, skips the search. A pasted link pins that auction (a pasted past one isn't
kept to the next visit); "Follow automatically" goes back to searching, Disconnect stops it. Plans and hand-run rooms
stay in the visitor's browser (localStorage `winter26-plan`, `winter26-room`).

After the auction (done Dec 8): winter26 is in `MINIS` (`league: null`) and synced with
`node scripts/sync/ad2l-sync.js --mini winter26`; the war room route is gone. Captains' accounts come
from the sign-ups (each captain's draft money is unique) until games show them. Still to do: set
`league` once AD2L tickets the games, then resync it during the mini (a live mini re-reads player
lobbies older than 6 hours). Keep `NEXT_MINI` until the mini is over: the Fantasy tab, the hub line and
the Draft tab's champion read it. Then remove it and the two sync steps. The next season (`NEXT_SEASON` in
`divisions.js`, `#/s49/`) shows last season's format until AD2L posts its divisions.

**Past seasons** (`public/lib/seasons-past.js`: S47 back to S30 (S38 had no Explorer; S37 to S35 no Heroic; up to S34 the divisions were Crusader, Archon, Contender, Intermediate and Divine; S30 no Crusader), Heroic and Aegis apart in S47 and S46) are
built once the same way: `npm run sync -- --past <key>`. Teams and group-stage series come from the
division's PlayOn season. PlayOn keeps only each team's current roster (its match pages show
today's too), so who played for whom is worked out from the season's games, every division at once
(`scripts/sync/season-teams.js`, tested in `test/season-teams.test.js`). OpenDota lists every game of the
season's Dota league (`/leagues/<id>/matchIds`; ids in the table). Games are grouped into lineups (3+ players in
common), then each lineup is matched to the PlayOn team whose schedule it fits: who it met, which night, the score.
Today's rosters are only a hint. A roster spot takes a quarter of the team's games (at most 3); fewer is a stand-in.
`npm run sync -- --past <key> --check` compares the result with the file already there and writes nothing.
A team deleted from PlayOn since ("TBD / Bye" on its matches) is kept as "Deleted team" when a division has just one
(S42 Voyager's champion); matches PlayOn's bracket page doesn't link go in the table's `extra`. "Bye" and
"Winner of" teams that never played or scored are byes, renamed "Bye Week"; a test team, or one that never played, goes in the table's `drop`. `names` renames a team (S40 Warrior's
"Slugcats (4 Wins - Bye Week)" would read as a bye), and `sides` names a team PlayOn left blank on a match.
At OpenDota's daily limit (about 3,000 calls; a season takes 600 to 900) the sync waits for the reset at 00:02 UTC and carries on.
OpenDota's list for S40 back to S32 stops at the newest 500 games, so the first week is cut off: the sync finds those games in
the players' own histories (`cutGames`). Games played up to 8 days off PlayOn's date join the series with their score (`offDate`).
A playoff series PlayOn lost with a deleted team goes in the table's `made`, read off the games and the bracket
(S39 Explorer's and Challenger's round 1). A past score over 3 counts 1–0 to the side PlayOn has ahead (S39 Voyager's upper final, 5–2 with no games).
S40 Explorer/Voyager's bracket and all of S37's and S36's are gone from PlayOn (`playoffs: null`; S36 Explorer's page, 495, was
never played): their playoff series are made from the games and marked
`loose` (`lib/divisions.js` bracketLost). The Bracket tab lists them, with no rounds, places, champion or trophies.
`fromGames` in the table shows them as a bracket, labelled "worked out from the games", when the games make all of it, round 1 to the grand
final (`test/past-seasons.test.js` checks every match has a winner): nine of S37's and S36's. S37 Explorer and Warrior each miss a series.
`proved` in the table shows them as a real bracket, when another source names the champion and agrees with the bracket the games make: S37
Voyager, from PRESTIGE WORLDWIDE's season review on Medium (linked in the table's comment). One with a game OpenDota doesn't have gets its
score from the table's `scores`: from that review, or the winner read off who played on (S37 Champion's Sokka's Boomerang v WAKANDA MADE IN CHYNA). `sides` takes `[home, away]` where PlayOn left a placeholder on a tiebreaker ("Winner of"), and `times`
moves a series PlayOn dated wrong (a S37 Champion week in 2022). A lobby abandoned and played again is left out: the same players are in
the next game before it ends (`abandoned`). PlayOn's score stands over the games': an admin can reverse one later (S36 Conqueror's Avesta v
Dommy Mommy; the match page's comments say so).
S35 and older brackets have other shapes, and PlayOn's page doesn't link every match or say who went where. The table's `bracket`
(`[shape, first match id]`) does, from AD2L's own records: `scripts/sync/past-brackets.js` holds the shapes, the sync writes each playoff
series' `to` (`[the winner's next series, the loser's]`), and `lib/playoffs.js` linkedBracket draws the bracket from those links
(`test/past-brackets.test.js`). In the 8-team ones PlayOn's round 1 (1–0, dated the last group night) only sorted the seeds, so it's left out.
`byes` lists a bracket's 1–0 matches nobody had to play, and `deleted` names the id behind "TBD / Bye" (its name, in `names`, is the one its own
games carry). S35 Explorer's and Champion's finals have no score at AD2L: `sides` names the other finalist, and the 2–0s are the games'.
S34 Intermediate's upper final is AD2L's 2–0 to Pot Of Greed, though 1 Courier 5 Cores won its games 2–1: they forfeited, and the lower final
played before that ruling (Pot of Lust 2–0 Pot Of Greed, Apr 21) belongs to no series.
S32 Crusader's last group night names two teams wrong at AD2L (another GRIN Smoke, another Pot): `sides` and `drop` put the ones who played.
S31 Divine's final stays AD2L's 3–2 to Dark Horse Vitality, though its five games on OpenDota are 3–2 to You're Cut Off; nothing on the match page says why.
S30 Archon, Contender and Intermediate played round 1 on a bracket AD2L then drew again, filling the new one's round 1 in with placeholders: the third
number in `bracket` is the played round 1's first id, linked to round 2 by its teams. S30's first night was on Season 29's league ticket (`early`). PlayOn's Wins column gives 2 for a week with no match; ours doesn't.
The playoffs are the bracket's own PlayOn season (`playoffs` in the table: S47's 662–669, not
linked from today's menu). The file is a finished league: every series carries `post` (group stage
or playoffs; `lib/divisions.js` isPostseason reads it before SEASON's dates), `regular_end` says when
its group stage ended (`regularEndOf`), and each played playoff series has `best_of` from its score
(`seriesBestOf`), so a Bo3 final reads as over. The bracket's slots come from round 1 as played
(`lib/playoffs.js` playedSeeds; one match can be a week late), not the table: S47 Challenger put its 5th team in the upper
bracket, and Heroic's upper round 1 was 1 v 2. The bracket follows PlayOn's lower-round pairings
when they cross the other way. A playoff game with no series joins its pair's one postseason
series (Conqueror's final, a week late); one from before its series' night leaves it; a series
PlayOn left tied is scored from its night's games (Heroic's 2–2, really 1–2). No pubs, ranks, hero
totals, draft history or parse requests (the replays have expired). A new past season: add its divisions' PlayOn ids, Dota
league id and last night to the table (oldest season first) and its months to `SPANS`, sync each, set each `hero`
(most-picked with hero art, no two in a season the same), add its collections to `knownColl()` in the Firestore rules, then run
`gen-trophies.js`, `gen-player-names.js` and `gen-past-players.js` (who played in which past season, so a profile loads only those files under `npm start`; the deploy has smaller ones).
S44's, S43's and S41's opening nights (May 22 and Jan 30, 2025; May 23, 2024) are mostly missing: OpenDota's lists for those leagues don't have the games.
The Winter Mini's scouting files use only the newest past season.

**Contact address.** The sync's user agent carries a contact address only from the
`SYNC_CONTACT` environment variable (the repo secret of that name for `sync.yml`); none is kept in
the code.

## STRATZ (Dota Plus hero levels)

OpenDota and the Steam Web API have no Dota Plus hero levels; STRATZ's GraphQL API does
(`scripts/stratz/stratz.js`, `player.dotaPlus`: one dated row per level reached on a hero). It
needs a token from stratz.com/api: the `STRATZ_API_KEY` repository secret in Actions, or
`STRATZ_API_KEY=... node ...` locally. A key may be used from 2 IP addresses per 15 minutes and
every Actions run is a new one, so the client waits for a slot when STRATZ says it's full.

- **The sync** runs `scripts/stratz/hero-levels.js` after the divisions: every rostered account,
  every account in a league game and every account with pubs, written to
  `public/data/hero-levels.json` (`accounts[id][heroId] = [level, unix hour, ...]`, one line
  per account so the timestamp-only check still works). STRATZ failing keeps the last levels.
- **STRATZ lists levels from 11 up** (almost every hero's first row is 11), so lower levels show
  no badge; private or anonymous profiles neither.
- **The site** (`public/lib/hero-levels.js`): pages write an empty `plusSlot(account, hero, time)`
  and the file, loaded once after startup, fills every slot with the badge. With a game's start
  time it's the level the player had then. Tiers: Bronze 1, Silver 6, Gold 12, Platinum 18,
  Master 25, Grandmaster 30 (the game's, and STRATZ's `HERO_LEVEL_STEPS`). The art is Valve's
  badges as STRATZ serves them (`cdn.stratz.com/images/dota2/plus/hero_badge_<1-6>.png`), saved
  as 96px WebP in `public/img/hero-badges/<tier>.webp`, with the level drawn on top.
- **Cards**: the badge is the layout part `plus`, off until the owner turns it on in Card
  layout (`lib/card-layout.js`). The collection Worker checks layouts with the same file, so
  **redeploy the Worker** (`cd workers/steam-auth && npx wrangler deploy`) after changing it, or
  it drops the setting when a card is saved.
- `scripts/stratz/stratz-probe.js` (the **STRATZ probe** workflow) lists the schema's Dota Plus
  fields and checks the key; on a `claude/` branch it also refreshes `hero-levels.json` there.

## Firebase key

`public/firebase-config.js` is not committed. The Pages workflow writes it from the
`FIREBASE_WEB_API_KEY` repository secret; locally, run `FIREBASE_WEB_API_KEY=... npm run
config:write` once. It's a public web key by design (the browser receives it), so what actually
protects the project is the key's website restriction (only our GitHub Pages sites and localhost:
`scripts/firebase/restrict-api-key.cjs`; `check-api-key.cjs` shows it) and the Firestore rules.

Scrim data lives in Firestore (the shared `pistachio-kitchen` Firebase project, under
`scrimLeague/`): scrims in `matches`, unticketed AD2L games in `<division>_unticketed`, AD2L and
scrim picks in `predictions` (`league` says which), the scrim schedule in `scrim_fixtures`, scrim
scheduler requests and answers in `scrim_requests` and `scrim_offers` (Steam session; confirming one
writes its `scrim_fixtures` entry in the same batch), the player schedule in `player_availability`
(`<div>_<team>_<account>`) and `team_events`, casts
in `casts` (`league`, `game` = the page's game ID, `url`, `caster`; up to 20 per game), feedback
in `feedback/{id}` (items in `…/items/{n}`, limits in `feedback_limits/{uid}`).

## Steam sign-in Worker (fantasy)

`workers/steam-auth/` is a Cloudflare Worker (account jonahbyu@gmail.com, subdomain
`ad2lstats.workers.dev`). `/login?return=<page>` sends the visitor to Steam; `/callback` confirms
the reply with Steam and redirects back with `#fantasy-token=<Firebase custom token>` (app.js
signs in with it). Only the site and the two localhost previews may receive a token
(`ALLOWED_ORIGINS`). The signing key is the Worker secret `FIREBASE_SA` (a service-account JSON
key, firebase-adminsdk, set in the Cloudflare dashboard; never in the repo). Tests:
`test/steam-auth.test.js`.

Steam players on no roster (`src/scout.js`, Durable Object `ScoutStore`): each has an entry
with their Steam name, avatar and scout report (rank, 30 days of pubs, all-time heroes; the
sync's `pubs` and `totals` formats). Their own browser builds the report from OpenDota
(`lib/scout-report.js`) on sign-in when the saved one is missing or over 6 hours old and sends
it with `POST /scout` (Bearer Firebase ID token; the Worker keeps only the known fields and stamps
the time); everyone else reads the saved copy with `GET /scout/<account>`. `GET /scout/players`
lists names for the Gallery, Feed and search. The Worker can't read OpenDota itself: OpenDota
answers it with 429 "daily api limit exceeded" (its keyless limit is per IP and Cloudflare's IPs
are shared). Tests: `test/scout.test.js`.

Feed posts (`lib/feed.js`, Worker `src/cosmetics.js`): player posts are `post:u:<account>:<ms>`
rows next to card posts, each image its own `media:<post>:<n>` row (bytes plus the type read
from them; max 4 × 700 KB), served at `GET /cosmetics/media/<post>/<n>` sandboxed and cached
for good. Posting goes to `POST /cosmetics/post` (larger size limit than `/cosmetics`); the
Worker first runs each image past Workers AI (`src/image-check.js`, binding `AI`, model
`@cf/mistralai/mistral-small-3.1-24b-instruct`) and refuses the post if any image is flagged or
can't be checked. A post may carry `poll: {options, ends}` (`lib/feed.js` `buildPoll`); votes are the `poll:<post>` row, account → option index (action `poll-vote`, refused after `ends` and for players banned from reacting), served in the feed as `poll.votes`, one list of accounts per option. The word filter is `lib/moderation.js`. Bans are the vault's `feed-bans` row,
account → `{at, until, scope}` with scope any of `post`, `comment`, `react` (a row with no scope
bans all three; Fav: actions `ban` with `scope`, `feed-bans`); unfollows are each player's `unfollowed` list (action
`follow`). Auto-posts follow each player's `feedAuto` (`lib/feed.js` `feedAutoOf`, action
`feed-auto`): a saved card posts only with `cards` on; an opened pack's `pull:` row keeps only the
cards of the chosen rarities, plus `screens` when on, and isn't written if that leaves nothing.
`GET /cosmetics/feed?account=<id>` is one player's posts (the profile's Feed tab,
`parts/collection.js` `mountProfileFeed`). Tests: `test/feed.test.js`, `test/highlights.test.js`.

```bash
cd workers/steam-auth && npx wrangler deploy     # after changing src/index.js
npx wrangler secret list                          # FIREBASE_SA should be listed
```

## Firestore rules

The project has one ruleset shared with Cookbook and Maze Racer, deployed from the Cookbook repo.
This app's block lives in `firebase/scrimleague.rules`. To change it:

```
# edit firebase/scrimleague.rules, then:
node scripts/rules/fetch-live-rules.cjs                  # does the Cookbook copy match what's live?
node scripts/rules/merge-rules.cjs ../Cookbook/firestore.rules
npm run rules:test -- ../Cookbook/firestore.rules         # must all PASS
cd ../Cookbook && npx firebase deploy --only firestore:rules --project pistachio-kitchen
```

Rules are limited to 1000 evaluated expressions per request; per-player checks are packed tight to
fit (see the comment in the rules file). Re-run the dry test after any change. `RULES_DEBUG=1`
prints the source of the expressions that failed. Feedback tickets are batched writes, so their
tests mock the other documents in the batch (`functionMocks`); the test API reads strings starting
with `/` as paths, and a null field in a mocked stored document didn't compare equal to null
there. That's why items store the full `page` URL and empty rate-limit slots hold the 1970 epoch.
`scripts/rules/rules-live-test.js` tests against the live database and writes one fake match; its
header says how to delete it.

## Feedback tickets

Reviewing (your Firebase login): `node scripts/feedback.cjs list`, `show FB-XXXXXX` (saves the
screenshots and a replay file in gitignored `public/_dev/feedback/`), `done FB-XXXXXX "summary"`
(deletes it and its Discord post, reposts today's digest without it, logs it in
`docs/feedback-log.md`). With `npm start` running,
`http://localhost:3000/?fbreview=FB-XXXXXX` replays a ticket on the real pages (the dev server runs
`show` for it on first open if its replay file isn't there yet): its marks,
pins and notes drawn where the visitor made them, a clicked element found again by its selector,
and a panel to step through the notes (`public/lib/feedback-review.js`, loaded on localhost only).
A scheduled task on Jonah's PC (`check` / `emailed`) emails each new ticket and a daily digest.

Tickets on profiles: `link FB-XXXXXX <account>` (or `none`) shows a ticket on that player's profile
(`public/parts/profile-tickets.js`) as open; check the name on the ticket against the profile
first. Tickets sent while signed in with Steam link themselves on the next `discord` run. `done`
turns a linked ticket to implemented, which profiles show for a week. Profiles read the public
`feedback_status` collection (ID, first note trimmed, status), which only this script writes.

## Editing and deleting uploads

The league password (in `public/core.js`) is a speed bump, not security: the rules let any
signed-in visitor edit or delete an upload. The admin can also delete from the command line:

```
npx firebase firestore:delete scrimLeague/data/matches/<id> --project pistachio-kitchen
```

## Visitor counts

GoatCounter (`public/lib/visits.js`, site code `jonahbyu`, dashboard
https://jonahbyu.goatcounter.com): no cookies, no personal data, each page change one view (path +
route). GoatCounter ignores localhost; open the site once with `#toggle-goatcounter` on the end of
the address to stop counting your own browser. `#/stats` itself isn't counted.

`#/stats` (`public/pages/stats.js`) is Fav's page: every page and route hour by hour (bars, a day ×
hour table with the numbers, a row per path that opens its own table), for 24 hours to 90 days.
It asks the Worker's `GET /stats?start=&end=` (`workers/steam-auth/src/stats.js`, Bearer Firebase ID
token), which answers only the admin account (`ADMIN_ACCOUNT` in `lib/pack-gifts.js`) and reads
GoatCounter's API with the Worker secret `GOATCOUNTER_TOKEN` (a GoatCounter API key with "Read
statistics"; `npx wrangler secret put GOATCOUNTER_TOKEN`). The numbers are GoatCounter's visitors
(one per browser session per page), in the timezone set in GoatCounter's settings. Tests:
`test/stats.test.js`.

## OCR test material

`test-screenshots/` and `data/sample-game1.json` (real screenshots and their hand-checked
transcription, with other players' gamertags) stay local and gitignored; tests that need them skip
when they're missing. `npm run ocr:robustness` and `npm run ocr:wide` score the reader on them
(results in [features.md](features.md#whats-read-and-how-well)).

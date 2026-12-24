// A past mini's player auction, read against how the mini went (the Draft tab, pages/auction.js).
// `a`: the mini's auction file (public/data/<mini>-auction.json, written by the sync's --mini mode):
//   captains [{ team, name, account_id, left }], lots [{ id, name, account_id, mmr, pos[5] (the
//   player's own 1-5 rating for each position), blurb, nominated_by, nominated_at, sold_to, price,
//   sold_at }] in nomination order, bids [[lot, team, amount, unix, all-in]] in time order.
// `d`: the mini's data file (teams, games). `rated`: account id (string) -> { rating, tier, games }
// from the mini's tier list (tier null under its minimum games).
// No page code here; tested in test/auction.test.js.

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const mean = (xs) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : null);

// The positions a player rated highest (several on a tie), 1-5. Null ratings are ignored.
export function mainPositions(pos) {
  const vals = (pos ?? []).map((v) => (v == null ? -1 : v));
  const max = Math.max(...vals);
  return max < 0 ? [] : vals.flatMap((v, i) => (v === max ? [i + 1] : []));
}

// Each account's games, wins, kills, deaths and assists in the mini (main account: player_key).
export function gameStats(d) {
  const by = new Map();
  for (const g of d.games ?? []) for (const p of g.players ?? []) {
    const k = String(p.player_key ?? p.account_id ?? "");
    if (!k) continue;
    const s = by.get(k) ?? by.set(k, { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, standin_games: 0 }).get(k);
    s.games++; if (g.winner === p.team) s.wins++;
    s.kills += p.kills ?? 0; s.deaths += p.deaths ?? 0; s.assists += p.assists ?? 0;
    if (p.standin) s.standin_games++;
  }
  return by;
}

// Each team's game record from the games: team id -> { games, wins }.
export function teamRecords(d) {
  const by = new Map((d.teams ?? []).map((t) => [t.id, { games: 0, wins: 0 }]));
  for (const g of d.games ?? []) for (const [id, side] of [[g.team_a_id, "a"], [g.team_b_id, "b"]]) {
    const r = by.get(id) ?? by.set(id, { games: 0, wins: 0 }).get(id);
    r.games++; if (g.winner === side) r.wins++;
  }
  return by;
}

// Least squares y = a + b·x over points [{ x, y }]: { a, b, r2 }; null under 3 points or no spread in x.
export function fitLine(points) {
  if (points.length < 3) return null;
  const mx = mean(points.map((p) => p.x)), my = mean(points.map((p) => p.y));
  const sxx = points.reduce((t, p) => t + (p.x - mx) ** 2, 0);
  if (!sxx) return null;
  const b = points.reduce((t, p) => t + (p.x - mx) * (p.y - my), 0) / sxx, a = my - b * mx;
  const ssTot = points.reduce((t, p) => t + (p.y - my) ** 2, 0);
  const ssRes = points.reduce((t, p) => t + (p.y - (a + b * p.x)) ** 2, 0);
  return { a, b, r2: ssTot ? 1 - ssRes / ssTot : 0 };
}

// The other names each auctioned player goes by: their AD2L roster name and in-game names in other
// leagues' files (`leagues`: division data, nicknames already applied). By account id, most-seen
// first, at most `max`; a name that only differs from the auction name by case or symbols is dropped.
export function akaNames(lots, leagues, { max = 2 } = {}) {
  const key = (n) => String(n ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const want = new Map(lots.filter((l) => l.account_id != null).map((l) => [String(l.account_id), key(l.name)]));
  const seen = new Map();
  const add = (p) => {
    const id = String(p?.account_id ?? ""), own = want.get(id);
    if (own == null) return;
    for (const n of [p.name, p.inGameName]) {
      const k = key(n);
      if (!k || k === own || /^account\d+$|^anonymous$/.test(k)) continue;
      const c = seen.get(id) ?? seen.set(id, new Map()).get(id), e = c.get(k) ?? c.set(k, { name: n.trim(), n: 0 }).get(k);
      e.n++;
    }
  };
  for (const d of leagues) {
    for (const t of d?.teams ?? []) for (const p of t.players ?? []) add(p);
    for (const g of d?.games ?? []) for (const p of g.players ?? []) add(p);
  }
  return new Map([...seen].map(([id, c]) => [id, [...c.values()].sort((x, y) => y.n - x.n).slice(0, max).map((e) => e.name)]));
}

// The name each account goes by on the site, for people who signed up to the auction under another
// one. `seasons`: league data grouped by season, newest first. The newest season they were rostered in
// decides (their most-seen name there), then the newest they stood in for. By account id; no entry for
// someone in none of them.
export function commonNames(seasons) {
  const out = new Map(), keyOf = (p) => String(p.player_key ?? p.account_id ?? "");
  for (const rostered of [true, false]) for (const leagues of seasons) {
    const seen = new Map(), onRoster = new Set();
    const add = (p, n) => {
      const id = keyOf(p), name = p.name?.trim();
      // Nor a name with nothing to see in it (S33 Divine's is one private-use character).
      if (!id || !name || /^(account ?\d+|anonymous)$|^[\p{C}\p{Z}]*$/iu.test(name)) return;
      const c = seen.get(id) ?? seen.set(id, new Map()).get(id);
      c.set(name, (c.get(name) ?? 0) + n);
    };
    for (const d of leagues) {
      for (const t of d?.teams ?? []) for (const p of t.players ?? []) { onRoster.add(keyOf(p)); add(p, 1); }
      for (const g of d?.games ?? []) for (const p of g.players ?? []) add(p, 1);
    }
    for (const [id, c] of seen) if (!out.has(id) && (!rostered || onRoster.has(id))) out.set(id, [...c].sort((x, y) => y[1] - x[1])[0][0]);
  }
  return out;
}

// Where a chart's name labels go without covering each other, a dot or `blocked` boxes. `labels`:
// [{ x, y, text }] at their dots, most important first; `dots`: every dot's { x, y }; `box`: the plot's
// { x0, x1, y0, y1 }. Each gets the first free spot around its dot ({ ...label, lx, ly }, ly the text's
// baseline); one with no free spot is left out.
export function placeLabels(labels, dots, box, { char = 7.8, size = 11, r = 5, blocked = [] } = {}) {
  const taken = [...blocked], gap = r + 4;
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  return labels.flatMap((l) => {
    // Japanese, Chinese and Korean letters are about twice as wide.
    const w = [...l.text].reduce((t, c) => t + (c.codePointAt(0) > 0x2e7f ? 1.7 : 1) * char, 0), mid = l.y + size * 0.36;
    const spots = [[l.x + gap, mid], [l.x - gap - w, mid], [l.x - w / 2, l.y - gap], [l.x - w / 2, l.y + gap + size * 0.8],
      [l.x + r, l.y - gap], [l.x + r, l.y + gap + size * 0.8], [l.x - r - w, l.y - gap], [l.x - r - w, l.y + gap + size * 0.8]];
    for (const [lx, ly] of spots) {
      const b = { x0: lx - 2, x1: lx + w + 2, y0: ly - size, y1: ly + 3 };
      if (b.x0 < box.x0 || b.x1 > box.x1 || b.y0 < box.y0 || b.y1 > box.y1 || taken.some((t) => hit(b, t))) continue;
      if (dots.some((d) => (d.x !== l.x || d.y !== l.y) && hit(b, { x0: d.x - r, x1: d.x + r, y0: d.y - r, y1: d.y + r }))) continue;
      taken.push(b);
      return [{ ...l, lx, ly }];
    }
    return [];
  });
}

// The whole read: every lot with its auction story and its outcome, every team's draft and
// result, the price-to-rating line, and the headline numbers. `minGames`: games a player needs for
// their rating to count toward value (fewer: shown, but not judged).
export function readDraft(a, d, rated = new Map(), { minGames = 2 } = {}) {
  const stats = gameStats(d), records = teamRecords(d);
  const captainOf = new Map(a.captains.map((c) => [c.team, c]));
  const bidsOn = new Map();
  for (const b of a.bids) (bidsOn.get(b[0]) ?? bidsOn.set(b[0], []).get(b[0])).push(b);
  const spent = new Map();
  for (const l of a.lots) if (l.sold_to != null) spent.set(l.sold_to, (spent.get(l.sold_to) ?? 0) + (l.price ?? 0));
  const budget = (team) => (captainOf.get(team)?.left ?? 0) + (spent.get(team) ?? 0);

  const lots = a.lots.map((l, i) => {
    const bids = bidsOn.get(l.id) ?? [];
    const st = stats.get(String(l.account_id)) ?? { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 };
    const r = rated.get(String(l.account_id));
    return {
      ...l, pick: i + 1,
      buyer: captainOf.get(l.sold_to)?.name ?? null, nominator: captainOf.get(l.nominated_by)?.name ?? null,
      self_nominated: l.nominated_by != null && l.nominated_by === l.sold_to,
      main_pos: mainPositions(l.pos), flex: (l.pos ?? []).filter((v) => v >= 4).length,
      bids: bids.length, bidders: new Set(bids.map((b) => b[1])).size, all_ins: bids.filter((b) => b[4]).length,
      opening: bids[0]?.[2] ?? null, opener: captainOf.get(bids[0]?.[1])?.name ?? null,
      war_seconds: bids.length > 1 ? bids.at(-1)[3] - bids[0][3] : 0,
      history: bids.map((b) => ({ t: b[3], amount: b[2], team: b[1], all_in: !!b[4] })),
      budget_share: l.sold_to != null && budget(l.sold_to) ? (l.price ?? 0) / budget(l.sold_to) : null,
      games: st.games, wins: st.wins, kda: st.games ? (st.kills + st.assists) / Math.max(1, st.deaths) : null,
      rating: r && st.games >= minGames ? r.rating : null, tier: r?.tier ?? null,
      per_win: st.wins ? (l.price ?? 0) / st.wins : null,
    };
  });

  // Value: the line through price -> rating for every rated sold player; a player's value is how
  // far their rating sits above (a steal) or below (an overpay) what their price predicted.
  const ratedLots = lots.filter((l) => l.price != null && l.rating != null);
  const fit = fitLine(ratedLots.map((l) => ({ x: l.price, y: l.rating })));
  for (const l of lots) l.value = fit && l.rating != null && l.price != null ? l.rating - (fit.a + fit.b * l.price) : null;

  const teams = a.captains.map((c) => {
    const buys = lots.filter((l) => l.sold_to === c.team).sort((x, y) => (y.price ?? 0) - (x.price ?? 0));
    const rec = records.get(c.team) ?? { games: 0, wins: 0 };
    const s = spent.get(c.team) ?? 0;
    // The captain as a roster member: their own games and tier in the mini (not the team's).
    const cs = stats.get(String(c.account_id)) ?? { games: 0, wins: 0 };
    const cr = rated.get(String(c.account_id));
    const cap = { name: c.name, account_id: c.account_id, games: cs.games, wins: cs.wins, tier: cr?.tier ?? null };
    return {
      team: c.team, captain: c.name, account_id: c.account_id, cap, budget: budget(c.team), spent: s, left: c.left,
      buys, nominated: lots.filter((l) => l.nominated_by === c.team).length,
      // When they spent: the average pick number of their buys (low = early).
      avg_pick: mean(buys.map((l) => l.pick)), top_share: buys[0]?.budget_share ?? null,
      games: rec.games, wins: rec.wins, losses: rec.games - rec.wins,
      per_win: rec.wins ? s / rec.wins : null,
      value: buys.some((l) => l.value != null) ? buys.reduce((t, l) => t + (l.value ?? 0), 0) : null,
    };
  });
  // Finish: most game wins, then best win rate, then fewest games (an even record over fewer games
  // ranks lower than over more: the deeper run).
  const order = [...teams].sort((x, y) => y.wins - x.wins || (y.games ? y.wins / y.games : 0) - (x.games ? x.wins / x.games : 0) || y.games - x.games);
  for (const t of teams) t.finish = order.indexOf(t) + 1;
  const bySpend = [...teams].sort((x, y) => y.spent - x.spent);
  for (const t of teams) t.spend_rank = bySpend.indexOf(t) + 1;

  const sold = lots.filter((l) => l.price != null);
  const prices = sold.map((l) => l.price);
  const total = prices.reduce((t, x) => t + x, 0);
  const champ = order[0];
  return {
    lots, teams, fit,
    headline: {
      total, players: sold.length, avg: mean(prices), median: median(prices), bids: a.bids.length,
      all_ins: a.bids.filter((b) => b[4]).length,
      budget_total: teams.reduce((t, x) => t + x.budget, 0), left_total: teams.reduce((t, x) => t + x.left, 0),
      priciest: [...sold].sort((x, y) => y.price - x.price)[0] ?? null,
      war: [...lots].sort((x, y) => y.bids - x.bids || y.bidders - x.bidders)[0] ?? null,
      steal: [...lots].filter((l) => l.value != null).sort((x, y) => y.value - x.value)[0] ?? null,
      overpay: [...lots].filter((l) => l.value != null).sort((x, y) => x.value - y.value)[0] ?? null,
      free: sold.filter((l) => l.price === 0).length,
      champion: champ ?? null,
      duration: a.lots.length ? (Math.max(...a.lots.map((l) => l.sold_at ?? 0)) - Math.min(...a.lots.map((l) => l.nominated_at ?? Infinity))) : 0,
      per_win: (() => { const w = teams.reduce((t, x) => t + x.wins, 0); return w ? total / w : null; })(),
    },
  };
}

// How prices moved: each pick's price with a rolling average over `window` picks, the average
// in each quarter of the draft, the median by main position (a player rating two positions top
// counts for both), and the MMR -> price line.
export function market(lots, { window = 9 } = {}) {
  const sold = lots.filter((l) => l.price != null);
  const rolling = sold.map((l, i) => {
    const w = sold.slice(Math.max(0, i - (window >> 1)), i + (window >> 1) + 1);
    return { pick: l.pick, price: l.price, avg: mean(w.map((x) => x.price)) };
  });
  const q = Math.ceil(sold.length / 4);
  const quarters = [0, 1, 2, 3].map((i) => mean(sold.slice(i * q, (i + 1) * q).map((l) => l.price)));
  const byPos = [1, 2, 3, 4, 5].map((pos) => {
    const here = sold.filter((l) => l.main_pos.includes(pos));
    return { pos, players: here.length, median: median(here.map((l) => l.price)), avg: mean(here.map((l) => l.price)) };
  });
  const withMmr = sold.filter((l) => l.mmr);
  return { rolling, quarters, byPos, mmr: fitLine(withMmr.map((l) => ({ x: l.mmr, y: l.price }))) };
}

// The longest bidding fights: the lots with the most bids (then most captains in), top `n`.
export const bidWars = (lots, n = 6) => [...lots].filter((l) => l.bids > 1).sort((x, y) => y.bids - x.bids || y.bidders - x.bidders).slice(0, n);

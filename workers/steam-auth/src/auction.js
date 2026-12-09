// GET /auction/<id>: a playerbase.fun auction's live state (who's up, bids, sales, purses) for the
// Winter Mini war room (public/parts/mini-room.js). The auction site only lets localhost:3000 read
// it from a browser, so the live site reads it through here. Trimmed to the fields the room reads
// (lib/auction-patch.js): ~280 KB upstream. The live push is auction-live.js; this is its backup. Read-only: no secrets, nothing stored.
// Our pages only (allowedOrigins), a numeric id only, GET only, so this isn't an open proxy. Cached 1 s
// at the edge so a room full of viewers polling every 1.5 s costs the auction site about a read a second.
// GET /auctions: the auction site's list of auctions (id, name, state, updated), so the war room finds
// the mini's auction by itself once the admins make it. Cached 10 s.
import { trimState } from "../../../public/lib/auction-patch.js";
const UPSTREAM = (id) => `https://ad2l.api.playerbase.fun/api/auctions/${id}/state/?format=json`;
const LIST = "https://ad2l.api.playerbase.fun/api/auctions/?format=json";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

export async function auctionRequest(req, allowedOrigins, fetcher = fetch) {
  const origin = req.headers.get("origin"), url = new URL(req.url);
  if (origin && !allowedOrigins.includes(origin)) return json({ error: "Unknown origin." }, 403);
  const headers = { "Access-Control-Allow-Origin": origin ?? allowedOrigins[0], Vary: "Origin", "Access-Control-Allow-Methods": "GET, OPTIONS", "Cache-Control": "no-store" };
  const respond = (r) => new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") ?? "application/json", ...headers } });
  if (req.method === "OPTIONS") return respond(new Response(null, { status: 204 }));
  const list = url.pathname === "/auctions";
  const id = /^\/auction\/(\d{1,7})$/.exec(url.pathname)?.[1];
  if (req.method !== "GET" || (!id && !list)) return respond(json({ error: "Not found." }, 404));
  try {
    // A generic user agent: no contact address goes to playerbase.fun.
    const opts = (ttl) => ({ headers: { "user-agent": "dota-scrim-league/0.1", accept: "application/json" }, cf: { cacheTtl: ttl, cacheEverything: true } });
    if (list) {
      const r = await fetcher(LIST, opts(10));
      if (!r.ok) return respond(json({ error: `The auction site answered ${r.status}.` }, 502));
      const body = await r.json(), all = Array.isArray(body) ? body : body?.results ?? [];
      return respond(json(all.filter((a) => Number.isInteger(a?.id)).map((a) => ({ id: a.id, name: String(a.name ?? ""), state: String(a.auction_state ?? ""), updated: a.updated ?? null }))));
    }
    const r = await fetcher(UPSTREAM(id), opts(1));
    if (r.status === 404) return respond(json({ error: "No auction with that number." }, 404));
    if (!r.ok) return respond(json({ error: `The auction site answered ${r.status}.` }, 502));
    return respond(json(trimState(await r.json())));
  } catch {
    return respond(json({ error: "Couldn't reach the auction site." }, 502));
  }
}

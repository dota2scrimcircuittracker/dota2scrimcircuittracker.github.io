// GET /auction/live?id=<n> | ?after=<n> (WebSocket): the war room's live feed, pushed. One AuctionHub
// (a Durable Object) per target reads playerbase.fun once a second for everyone watching and sends each
// viewer only what changed (lib/auction-patch.js), so a move on playerbase reaches every open war room
// within about a second, and a room full of viewers costs one connection each instead of a read every
// few seconds each. ?after=<n>: no auction number yet; the hub looks for the newest auction above n
// (the past minis') itself, like the war room's find().
//
// Messages to the viewer (JSON):
//   { t: "full", id, v, data }   the whole (trimmed) state; on connecting and when the auction changes
//   { t: "patch", id, v, ops }   what changed since version v - 1 (applyPatch)
//   { t: "beat", id, v, ok, age, err }  every 5 s: ok = the last read worked; age = ms since it did
// Nothing is read from the viewer. The hub stops reading when the last viewer leaves.
// No alarms and no storage: a plain timer, since each setAlarm counts as a stored row on the free plan.
import { trimState, diffState } from "../../../public/lib/auction-patch.js";
import { pickAuction } from "../../../public/lib/mini-draft.js";

const STATE = (id) => `https://ad2l.api.playerbase.fun/api/auctions/${id}/state/?format=json`;
const LIST = "https://ad2l.api.playerbase.fun/api/auctions/?format=json";
const EVERY = 1000, CLOSED_EVERY = 10000, FIND = 10000, REFIND = 30000, BEAT = 5000, STALE = 10000, TIMEOUT = 8000;
const CLOSED = /CLOSED|FINISHED|DONE|COMPLETE/i;
const HEADERS = { "user-agent": "dota-scrim-league/0.1", accept: "application/json" }; // no contact address

// The route: our pages only, a WebSocket only, a numeric target only. Hands the socket to the hub.
export async function liveRequest(req, env, allowedOrigins) {
  const origin = req.headers.get("origin"), url = new URL(req.url);
  if (!origin || !allowedOrigins.includes(origin)) return new Response("Unknown origin.", { status: 403 });
  if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("WebSocket only.", { status: 426 });
  const id = url.searchParams.get("id"), after = url.searchParams.get("after");
  const name = /^\d{1,7}$/.test(id ?? "") ? `id:${Number(id)}` : /^\d{1,7}$/.test(after ?? "") ? `after:${Number(after)}` : null;
  if (!name) return new Response("Give ?id=<n> or ?after=<n>.", { status: 400 });
  const hub = env.AUCTION_HUB.get(env.AUCTION_HUB.idFromName(name));
  const fwd = new URL(req.url); fwd.search = `?${name.replace(":", "=")}`;
  return hub.fetch(new Request(fwd, req));
}

export class AuctionHub {
  constructor(ctx, env, { fetcher = (u, o) => fetch(u, o), timers = true } = {}) {
    this.fetcher = fetcher; this.timers = timers;
    this.socks = new Set();
    this.id = null; this.after = null; // set by the first viewer (the hub's name fixes them)
    this.data = null; this.v = 0; this.okAt = 0; this.err = ""; this.looked = 0;
    this.timer = null; this.beat = null; this.busy = false;
  }

  async fetch(req) {
    const q = new URL(req.url).searchParams;
    this.target(q);
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    this.add(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  target(q) {
    if (this.id != null || this.after != null) return;
    if (q.get("id")) this.id = Number(q.get("id")); else this.after = Number(q.get("after") ?? 0);
  }

  // A viewer joins: send what we have, then keep them posted.
  add(sock) {
    this.socks.add(sock);
    const drop = () => { this.socks.delete(sock); if (!this.socks.size) this.stop(); };
    sock.addEventListener("close", drop); sock.addEventListener("error", drop);
    if (this.data) this.send(sock, this.full());
    this.send(sock, this.beatMsg());
    this.start();
  }

  send(sock, msg) { try { sock.send(typeof msg === "string" ? msg : JSON.stringify(msg)); } catch { this.socks.delete(sock); } }
  broadcast(msg) { const s = JSON.stringify(msg); for (const sock of [...this.socks]) this.send(sock, s); }
  full() { return { t: "full", id: this.id, v: this.v, data: this.data }; }
  beatMsg(now = Date.now()) {
    return { t: "beat", id: this.id, v: this.v, ok: !!this.okAt && now - this.okAt < STALE, age: this.okAt ? now - this.okAt : null, err: this.err };
  }

  start() {
    if (!this.timers) return;
    if (!this.beat) this.beat = setInterval(() => this.broadcast(this.beatMsg()), BEAT);
    if (!this.timer && !this.busy) this.loop();
  }
  stop() { clearTimeout(this.timer); clearInterval(this.beat); this.timer = null; this.beat = null; }
  async loop() {
    this.timer = null;
    if (!this.socks.size) return this.stop();
    const t = Date.now(), wait = await this.tick();
    // A read starts every `wait` ms, however long the last one took (at least 250 ms apart).
    if (this.socks.size && this.timers) this.timer = setTimeout(() => this.loop(), Math.max(250, wait - (Date.now() - t)));
  }

  async get(url) {
    const r = await this.fetcher(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT) });
    if (r.status === 404) throw Object.assign(new Error("No auction with that number."), { gone: true });
    if (!r.ok) throw new Error(`The auction site answered ${r.status}.`);
    return r.json();
  }

  // One round: (looking for the auction if we have no number) read its state, push any change.
  // Returns how long to wait before the next round.
  async tick(now = Date.now()) {
    if (this.busy) return EVERY;
    this.busy = true;
    try {
      if (this.after != null && now - this.looked >= (this.id ? REFIND : FIND)) {
        this.looked = now;
        try {
          const found = pickAuction(await this.get(LIST), this.after);
          if (found && found > (this.id ?? 0)) { this.id = found; this.data = null; this.okAt = 0; }
          if (!this.id) { this.okAt = Date.now(); this.err = ""; }
        } catch (e) { if (!this.id) this.err = e.message || "Couldn't reach the auction site."; }
      }
      if (!this.id) return FIND;
      try {
        const data = trimState(await this.get(STATE(this.id)));
        if (!this.data) { this.data = data; this.v++; this.broadcast(this.full()); }
        else {
          const ops = diffState(this.data, data);
          if (ops.length) { this.data = data; this.v++; this.broadcast({ t: "patch", id: this.id, v: this.v, ops }); }
        }
        this.okAt = Date.now(); this.err = "";
        return CLOSED.test(data.auction?.auction_state ?? "") ? CLOSED_EVERY : EVERY;
      } catch (e) {
        this.err = e.name === "TimeoutError" ? "The auction site is slow to answer." : e.message || "Couldn't reach the auction site.";
        return e.gone ? FIND : EVERY;
      }
    } finally { this.busy = false; }
  }
}

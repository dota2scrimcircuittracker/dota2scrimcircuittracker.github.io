// The match-day card at the top of the app's Feed (parts/app-home.js): your team's next series in
// the coming week, or for a day after it, its result. A series coming up within 18 hours wins over
// a result, so match night always shows the match. Series: { id, time, home, away, home_score,
// away_score } with team ids and unix seconds; unplayed series have no score (lib/schedule.js).
import { isPlayed } from "./schedule.js";

export const SOON = 7 * 86400;   // how far ahead the next series shows
export const AFTER = 30 * 3600;  // how long a result shows after its start time
export const NEAR = 18 * 3600;   // a series this close beats a result
export const LIVE = 6 * 3600;    // a started series without a result counts as on for this long

export function matchDay(teamId, { teams = [], series = [] } = {}, now = Date.now() / 1000) {
  if (teamId == null) return null;
  const bye = new Set(teams.filter((t) => /\bbye week\b/i.test(t.name ?? "")).map((t) => t.id));
  const name = new Map(teams.map((t) => [t.id, t.name]));
  const ours = series.filter((s) => s.time && (s.home === teamId || s.away === teamId) && !bye.has(s.home) && !bye.has(s.away));
  const opp = (s) => (s.home === teamId ? s.away : s.home);
  const team = (id) => ({ id, name: name.get(id) ?? "TBD" });
  const next = ours.filter((s) => !isPlayed(s) && s.time > now - LIVE && s.time - now < SOON).sort((a, b) => a.time - b.time)[0];
  const last = ours.filter((s) => isPlayed(s) && s.time <= now && now - s.time < AFTER).sort((a, b) => b.time - a.time)[0];
  if (next && (!last || next.time - now < NEAR)) {
    return { kind: "next", series: next, us: team(teamId), them: team(opp(next)), time: next.time, live: next.time <= now };
  }
  if (last) {
    const home = last.home === teamId, us = home ? last.home_score : last.away_score, them = home ? last.away_score : last.home_score;
    return { kind: "result", series: last, us: team(teamId), them: team(opp(last)), score: [us, them], result: us > them ? "w" : us < them ? "l" : "t" };
  }
  return null;
}

// "Tonight 8:00 PM", "Tomorrow 8:00 PM", "Sunday 8:00 PM", or "On now" once it has started.
export function whenLabel(time, now = Date.now() / 1000, locale) {
  if (time <= now) return "On now";
  const at = new Date(time * 1000), today = new Date(now * 1000);
  const clock = at.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const day = (d) => Math.floor((d.getTime() - d.getTimezoneOffset() * 6e4) / 864e5);
  const diff = day(at) - day(today);
  if (diff === 0) return `${at.getHours() >= 17 ? "Tonight" : "Today"} ${clock}`;
  if (diff === 1) return `Tomorrow ${clock}`;
  return `${at.toLocaleDateString(locale, { weekday: "long" })} ${clock}`;
}

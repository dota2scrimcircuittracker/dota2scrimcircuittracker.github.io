// Dota account ids from whatever a person or a feed gives.

// A Dota account id (32-bit, as a string) from "133622220", 133622220, a 64-bit SteamID
// ("76561198093887948"), "[U:1:133622220]", or a dotabuff / opendota / stratz / steamcommunity
// link. "" when there's none.
const STEAM64 = 76561197960265728n;
export function accountOf(v) {
  if (v == null || v === "") return "";
  const s = String(v).trim();
  const u = s.match(/\[?U:1:(\d+)\]?/i);
  if (u) return u[1];
  const link = s.match(/(?:players|player|profiles)\/(\d{3,20})/i);
  const d = link ? link[1] : /^\d{1,20}$/.test(s) ? s : "";
  if (!d) return "";
  const n = BigInt(d);
  return String(n >= STEAM64 ? n - STEAM64 : n);
}

// The same from a search box, as a number, or null. Short numbers are left to the name search:
// a player can be called "420".
export function typedAccount(text) {
  const s = String(text ?? "").trim();
  if (/^\d{1,5}$/.test(s)) return null;
  const a = Number(accountOf(s));
  return a > 0 && a < 2 ** 32 ? a : null;
}

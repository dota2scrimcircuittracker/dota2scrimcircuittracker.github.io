// Players removed from the site. The Steam sign-in
// Worker refuses them (no new token, no collection or scout requests with an old one), the mini
// sign-up sync skips them, and Fav's `account-purge` action (workers/steam-auth/src/cosmetics.js)
// deletes what the vault held for them. Account ids are the 32-bit Dota ids, as strings.
export const REMOVED_ACCOUNTS = new Set([
  '1038907061', // 2026-12-03
  '4000000001', // 2026-12-14
]);

export const isRemovedAccount = (account) => REMOVED_ACCOUNTS.has(String(account ?? ''));

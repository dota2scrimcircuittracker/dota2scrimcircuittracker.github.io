// Push notifications in the app: this phone signs up with the browser's push service, and the Worker
// (workers/steam-auth/src/webpush.js) sends it your notices: replies, comments, mentions and Fav's
// updates. The service worker (public/sw.js) shows them and opens the post when tapped.
// Keep the full collection and artwork modules out of normal website boot.
const collectionAction = (...args) => import("../lib/cosmetics.js").then((m) => m.collectionAction(...args));

// The site's VAPID public key; its private half is the Worker's VAPID_PRIVATE secret.
const VAPID_PUBLIC = "BGrGnY4SQ3u0Yi_XP7JhnjOWYYwuUC_i4vksaPflKyLO_u-A8ZU-EqEG4G5J0OM6iPn2NshIg0NwabRsG6ZDfm8";
const keyBytes = () => Uint8Array.from(atob(VAPID_PUBLIC.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
// iPhones only offer push to the app added to the Home Screen.
const iosBrowser = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone && !matchMedia("(display-mode: standalone)").matches;

async function current() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return { reg, sub: await reg?.pushManager.getSubscription().catch(() => null) };
}
// "on", "off", "blocked" (denied in the phone's settings), "install" (an iPhone outside the app),
// or "unsupported".
export async function pushState() {
  if (!pushSupported()) return iosBrowser() ? "install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return (await current()).sub && Notification.permission === "granted" ? "on" : "off";
}
// Call from a tap: iPhones only ask for permission then.
export async function turnOnPush() {
  if (await Notification.requestPermission() !== "granted") throw new Error("Notifications weren't allowed.");
  const reg = await navigator.serviceWorker.register("/app-sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes() });
  await collectionAction("push-subscribe", { sub: sub.toJSON() });
}
export async function turnOffPush() {
  const { sub } = await current();
  if (!sub) return;
  await collectionAction("push-unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

// Cold starts use normal routing. Warm windows, including ordinary tabs, use the same address.
export function wirePushOpen() {
  navigator.serviceWorker?.addEventListener("message", async (e) => {
    if (e.data?.type !== "open-post" || typeof e.data.url !== "string") return;
    const url = new URL(e.data.url, location.origin);
    if (url.origin !== location.origin) return;
    const query = new URLSearchParams(url.hash.split("?")[1]);
    const post = query.get("post") || url.searchParams.get("post");
    const comment = query.get("comment") || url.searchParams.get("comment");
    const [{ navigate }, { postLink }] = await Promise.all([import("../core.js"), import("../lib/app-routes.js")]);
    if (post) navigate(postLink(post, comment));
    else navigate(url.hash === "#/gallery/cup" ? url.hash : "#/gallery/feed");
  });
}

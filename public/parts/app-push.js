// Push notifications in the app: this phone signs up with the browser's push service, and the Worker
// (workers/steam-auth/src/webpush.js) sends it your notices: replies, comments, mentions and Fav's
// updates. The service worker (public/sw.js) shows them and opens the post when tapped.
import { collectionAction } from "../lib/cosmetics.js";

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
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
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

// A tapped notification opens its post (sw.js): a message when the app is open, or the address
// it opened with (/#/gallery/feed?post=<id>).
export function wirePushOpen() {
  // The post can sit in the hash's query or, once the router has tidied the address, in the search.
  const postIn = (u) => /[#&?]post=([^&]+)/.exec(u.hash)?.[1] ?? u.searchParams.get("post");
  const open = async (href) => {
    const id = postIn(new URL(href, location.href));
    if (!id) return;
    const search = new URLSearchParams(location.search); search.delete("post");
    history.replaceState(history.state, "", `${location.pathname}${search.size ? `?${search}` : ""}#/gallery/feed`);
    const { goGallery } = await import("./collection.js");
    goGallery("feed", decodeURIComponent(id));
  };
  navigator.serviceWorker?.addEventListener("message", (e) => { if (e.data?.type === "open-post") open(e.data.url); });
  // Opened by the notification: once the Feed has drawn (for up to 10 seconds), as if from inside.
  if (!postIn(new URL(location.href))) return;
  const start = location.href, ready = () => document.querySelector("#app .feed-list");
  if (ready()) { open(start); return; }
  const watch = new MutationObserver(() => { if (ready()) { watch.disconnect(); clearTimeout(stop); open(start); } });
  const stop = setTimeout(() => watch.disconnect(), 10000);
  watch.observe(document.getElementById("app") ?? document.body, { childList: true, subtree: true });
}

// Web Push from the Worker: one request to a browser's push service (RFC 8030), signed with the
// site's VAPID key (RFC 8292) and carrying an aes128gcm-encrypted payload (RFC 8291), so only the
// phone that subscribed can read it. The key pair: the public half is in public/parts/app-push.js,
// the private half is the VAPID_PRIVATE secret (a P-256 JWK). Plain WebCrypto, no libraries.

const enc = new TextEncoder();
export const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), (c) => c.charCodeAt(0));
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };

// Only the browsers' own push services: the Worker never sends to any other address.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[\w-]+\.push\.apple\.com$/, /^[\w-]+\.notify\.windows\.com$/];
export function pushEndpointOk(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return false;
  try { const u = new URL(endpoint); return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((h) => h.test(u.hostname)); } catch { return false; }
}
// A subscription as PushSubscription.toJSON() gives it, checked: { endpoint, keys: { p256dh, auth } }.
export function cleanSubscription(sub) {
  const endpoint = sub?.endpoint, p256dh = String(sub?.keys?.p256dh ?? ''), auth = String(sub?.keys?.auth ?? '');
  if (!pushEndpointOk(endpoint) || !/^[\w-]{86,88}$/.test(p256dh) || !/^[\w-]{21,24}$/.test(auth)) return null;
  if (unb64u(p256dh).length !== 65 || unb64u(auth).length !== 16) return null;
  return { endpoint, keys: { p256dh, auth } };
}

async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

// RFC 8291: the payload in one aes128gcm record, for the subscriber's p256dh key and auth secret.
// `salt` and `local` (an ECDH key pair) are for tests; real sends make fresh ones.
export async function encryptPayload(sub, payload, { salt = crypto.getRandomValues(new Uint8Array(16)), local = null } = {}) {
  const uaPublic = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const pair = local ?? await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const peer = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, pair.privateKey, 256));
  const ikm = await hkdf(auth, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const body = concat(typeof payload === 'string' ? enc.encode(payload) : payload, new Uint8Array([2])); // 2: the last record
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, body));
  const head = new Uint8Array(21); head.set(salt); new DataView(head.buffer).setUint32(16, 4096); head[20] = 65;
  return concat(head, asPublic, sealed);
}

// RFC 8292: a short-lived ES256 token for the push service's origin. `jwk` is the private key.
export async function vapidHeader(endpoint, jwk, subject, now = Date.now()) {
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${b64u(concat(new Uint8Array([4]), unb64u(jwk.x), unb64u(jwk.y)))}`;
}

// Sends one push. Resolves to the push service's status: 201 sent, 404/410 the phone unsubscribed.
export async function sendPush(sub, data, { jwk, subject, ttl = 86400, fetcher = fetch }) {
  if (!pushEndpointOk(sub?.endpoint)) return 400;
  const r = await fetcher(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidHeader(sub.endpoint, jwk, subject), TTL: String(ttl), Urgency: 'normal', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' },
    body: await encryptPayload(sub, JSON.stringify(data)),
  });
  return r.status;
}

// What a notice (lib/feed.js pushNotice) says on the lock screen, and where tapping it goes.
export function noticePush(n) {
  const from = n.fromName || 'Someone';
  const title = { reply: `${from} replied to your comment`, mention: `${from} mentioned you`, comment: `${from} commented on your post`, announce: 'Fav posted an update' }[n.kind] ?? 'AD2L';
  const target = n.post ? `?post=${encodeURIComponent(n.post)}${n.comment ? `&comment=${encodeURIComponent(n.comment)}` : ''}` : '';
  return { title, body: String(n.text ?? '').slice(0, 120), url: '/#/gallery/feed' + target, tag: n.post ? `post-${n.post}` : 'ad2l' };
}

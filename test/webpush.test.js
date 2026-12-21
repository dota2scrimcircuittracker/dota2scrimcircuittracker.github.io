import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptPayload, vapidHeader, sendPush, pushEndpointOk, cleanSubscription, noticePush, b64u, unb64u } from '../workers/steam-auth/src/webpush.js';
import { CosmeticsVault } from '../workers/steam-auth/src/cosmetics.js';

const ec = (name, use) => crypto.subtle.generateKey({ name, namedCurve: 'P-256' }, true, use);
const dec = new TextDecoder(), enc = new TextEncoder();
async function hkdf(salt, ikm, info, n) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, n * 8));
}
// A phone: its key pair and auth secret, as PushSubscription.toJSON() gives them.
async function phone(endpoint = 'https://fcm.googleapis.com/fcm/send/abc123') {
  const pair = await ec('ECDH', ['deriveBits']), auth = crypto.getRandomValues(new Uint8Array(16));
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { pair, pub, auth, sub: { endpoint, keys: { p256dh: b64u(pub), auth: b64u(auth) } } };
}
// What the phone's browser does with an aes128gcm body (RFC 8291, read side).
async function decrypt(p, body) {
  const salt = body.slice(0, 16), idlen = body[20], as = body.slice(21, 21 + idlen), sealed = body.slice(21 + idlen);
  assert.equal(new DataView(body.buffer, body.byteOffset).getUint32(16), 4096);
  const peer = await crypto.subtle.importKey('raw', as, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, p.pair.privateKey, 256));
  const info = new Uint8Array([...enc.encode('WebPush: info\0'), ...p.pub, ...as]);
  const ikm = await hkdf(p.auth, shared, info, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, sealed));
  assert.equal(plain.at(-1), 2);
  return dec.decode(plain.slice(0, -1));
}
const vapidKey = async () => crypto.subtle.exportKey('jwk', (await ec('ECDSA', ['sign', 'verify'])).privateKey);

test('the payload decrypts on the phone it was sent to, and not on another', async () => {
  const p = await phone(), other = await phone();
  const body = await encryptPayload(p.sub, '{"title":"hi"}');
  assert.equal(await decrypt(p, body), '{"title":"hi"}');
  await assert.rejects(decrypt({ ...other, auth: other.auth }, body));
});

test('the VAPID token is signed by the key it names, for the push service origin', async () => {
  const jwk = await vapidKey(), now = 1_800_000_000_000;
  const h = await vapidHeader('https://fcm.googleapis.com/fcm/send/x', jwk, 'https://example.test', now);
  const [, t, k] = h.match(/^vapid t=([^,]+), k=(.+)$/);
  const [head, claims, sig] = t.split('.');
  assert.deepEqual(JSON.parse(dec.decode(unb64u(claims))), { aud: 'https://fcm.googleapis.com', exp: now / 1000 + 43200, sub: 'https://example.test' });
  const pub = await crypto.subtle.importKey('raw', unb64u(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64u(sig), enc.encode(`${head}.${claims}`)));
});

test('only the browsers\' push services are taken', () => {
  for (const ok of ['https://fcm.googleapis.com/fcm/send/a', 'https://web.push.apple.com/QH', 'https://api.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-by3p.notify.windows.com/w/?token=1'])
    assert.ok(pushEndpointOk(ok), ok);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://evil.com/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.com/x', 'https://localhost/x', '', null, 'x'.repeat(2000)])
    assert.ok(!pushEndpointOk(bad), String(bad).slice(0, 40));
});

test('a subscription needs a 65-byte key and a 16-byte secret', async () => {
  const p = await phone();
  assert.deepEqual(cleanSubscription({ ...p.sub, extra: 1 }), p.sub);
  assert.equal(cleanSubscription({ ...p.sub, keys: { ...p.sub.keys, auth: 'short' } }), null);
  assert.equal(cleanSubscription({ ...p.sub, endpoint: 'https://evil.com/' }), null);
});

test('sendPush posts the encrypted body with the push headers', async () => {
  const p = await phone(), jwk = await vapidKey(), seen = [];
  const status = await sendPush(p.sub, { title: 'x' }, { jwk, subject: 's', fetcher: async (url, init) => { seen.push({ url, init }); return { status: 201 }; } });
  assert.equal(status, 201);
  assert.equal(seen[0].url, p.sub.endpoint);
  assert.equal(seen[0].init.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(JSON.parse(await decrypt(p, seen[0].init.body)).title, 'x');
});

test('noticePush: the lock-screen line and the post it opens', () => {
  assert.deepEqual(noticePush({ kind: 'reply', fromName: 'Tkhi', text: 'gg', post: 'u:1:2' }), { title: 'Tkhi replied to your comment', body: 'gg', url: '/#/gallery/feed?post=u%3A1%3A2', tag: 'post-u:1:2' });
  assert.equal(noticePush({ kind: 'announce', post: 'u:1' }).title, 'Fav posted an update');
  assert.equal(noticePush({kind:'reply',post:'u:302:1',comment:'r-20'}).url,'/#/gallery/feed?post=u%3A302%3A1&comment=r-20');
});

test('vault: a phone signs up, a reply to its player is pushed by the alarm, a gone phone is dropped', async () => {
  const rows = new Map(), storage = {
    get: async (k) => structuredClone(rows.get(k)), put: async (k, v) => rows.set(k, structuredClone(v)), delete: async (k) => rows.delete(k),
    list: async ({ prefix, limit = Infinity }) => new Map([...rows].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, limit).map(([k, v]) => [k, structuredClone(v)])),
  };
  let alarm = null;
  storage.getAlarm = async () => alarm; storage.setAlarm = async (t) => { alarm = t; };
  storage.transaction = (fn) => fn(storage);
  const jwk = await vapidKey(), vault = new CosmeticsVault({ storage }, { VAPID_PRIVATE: JSON.stringify(jwk) });
  const sent = [];
  vault.pushFetch = async (url, init) => { sent.push({ url, init }); return { status: url.includes('gone') ? 410 : 201 }; };
  let n = 0;
  const as = (account, body) => vault.fetch(new Request(`https://vault/action?account=${account}`, { method: 'POST', body: JSON.stringify({ requestId: `push-request-${String(++n).padStart(6, '0')}`, ...body }) }));
  const a = await phone(), gone = await phone('https://fcm.googleapis.com/fcm/send/gone');
  assert.equal((await as(301, { action: 'push-subscribe', sub: { ...a.sub, endpoint: 'https://evil.com/x' } })).status, 400);
  assert.equal((await (await as(301, { action: 'push-subscribe', sub: a.sub })).json()).push, 1);
  assert.equal((await (await as(301, { action: 'push-subscribe', sub: gone.sub })).json()).push, 2);
  assert.equal((await (await as(301, { action: 'push-subscribe', sub: a.sub })).json()).push, 2); // the same phone again
  // A notice for 301 queues one push and sets the alarm; one for 302, who has no phone, queues none.
  await as(301, { action: 'session' }); await as(302, { action: 'session' });
  await vault.ctx.storage.transaction(async (txn) => { await vault.notify(txn, '301', { kind: 'reply', post: 'u:302:1', fromName: 'B', text: 'nice', at: Date.now() }); await vault.notify(txn, '302', { kind: 'reply', post: 'u:301:1', text: 'x', at: Date.now() }); });
  assert.equal([...rows.keys()].filter((k) => k.startsWith('pushq:')).length, 1);
  assert.ok(alarm);
  await vault.alarm();
  assert.equal(sent.length, 2);
  assert.equal(JSON.parse(await decrypt(a, sent.find((s) => !s.url.includes('gone')).init.body)).title, 'B replied to your comment');
  assert.equal([...rows.keys()].filter((k) => k.startsWith('pushq:')).length, 0);
  assert.deepEqual((await storage.get('push:301')).map((s) => s.endpoint), [a.sub.endpoint]);
  const notice = { kind: 'comment', post: 'u:301:1', from: '302', text: 'Hello', at: Date.now() };
  await vault.notify(storage, '301', notice);
  assert.equal((await storage.list({prefix:'pushq:'})).size, 1);
  const previous = (await storage.get('user:301')).notices;
  assert.equal((await as(301,{action:'block',target:'302',block:true})).status,200);
  await vault.alarm();
  assert.equal(sent.length, 2);
  assert.equal((await storage.list({prefix:'pushq:'})).size, 0);
  await vault.notify(storage, '301', notice);
  assert.deepEqual((await storage.get('user:301')).notices, previous);
  assert.equal((await storage.list({prefix:'pushq:'})).size, 0);
  // Signing out of push on the last phone removes the row.
  assert.equal((await (await as(301, { action: 'push-unsubscribe', endpoint: a.sub.endpoint })).json()).push, 0);
  assert.equal(rows.has('push:301'), false);
});

test('vault: Fav\'s Notify reaches every player and Fav too, as a notice and a push', async () => {
  const { ADMIN_ACCOUNT } = await import('../public/lib/pack-gifts.js');
  const rows = new Map(), storage = {
    get: async (k) => structuredClone(rows.get(k)), put: async (k, v) => rows.set(k, structuredClone(v)), delete: async (k) => rows.delete(k),
    list: async ({ prefix, limit = Infinity }) => new Map([...rows].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, limit).map(([k, v]) => [k, structuredClone(v)])),
  };
  let alarm = null;
  storage.getAlarm = async () => alarm; storage.setAlarm = async (t) => { alarm = t; };
  storage.transaction = (fn) => fn(storage);
  const vault = new CosmeticsVault({ storage }, { VAPID_PRIVATE: JSON.stringify(await vapidKey()) });
  const sent = [];
  vault.pushFetch = async (url, init) => { sent.push({ url, init }); return { status: 201 }; };
  let n = 0;
  const as = async (account, body) => (await vault.fetch(new Request(`https://vault/action?account=${account}`, { method: 'POST', body: JSON.stringify({ requestId: `notify-request-${String(++n).padStart(6, '0')}`, ...body }) }))).json();
  const favPhone = await phone(), playerPhone = await phone('https://fcm.googleapis.com/fcm/send/player');
  for (const a of [ADMIN_ACCOUNT, '302']) await as(a, { action: 'session' });
  await as(ADMIN_ACCOUNT, { action: 'push-subscribe', sub: favPhone.sub });
  await as('302', { action: 'push-subscribe', sub: playerPhone.sub });
  const post = (await as(ADMIN_ACCOUNT, { action: 'post', text: 'Feedback form is up' })).post.id;
  const r = await as(ADMIN_ACCOUNT, { action: 'post-notify', post });
  assert.equal(r.sent, 2);
  // Fav's own copy is in the state the action returns and in what the vault keeps.
  const mine = (s) => (s.notices ?? []).filter((x) => x.kind === 'announce' && x.post === post);
  assert.equal(mine(r.state).length, 1);
  assert.equal(mine(rows.get(`user:${ADMIN_ACCOUNT}`)).length, 1);
  assert.equal(mine(rows.get('user:302')).length, 1);
  await vault.alarm();
  assert.equal(sent.length, 2);
  for (const p of [favPhone, playerPhone]) {
    const s = sent.find((x) => x.url === p.sub.endpoint);
    assert.equal(JSON.parse(await decrypt(p, s.init.body)).title, 'Fav posted an update');
  }
  // Pressing Notify again replaces the earlier notice, for Fav as for everyone.
  await as(ADMIN_ACCOUNT, { action: 'post-notify', post });
  assert.equal(mine(rows.get(`user:${ADMIN_ACCOUNT}`)).length, 1);
  assert.equal(mine(rows.get('user:302')).length, 1);
});

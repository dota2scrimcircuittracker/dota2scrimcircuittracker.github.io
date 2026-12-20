import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { CosmeticsVault } from '../workers/steam-auth/src/cosmetics.js';
import { sharedPull } from '../workers/steam-auth/src/feed-settings.js';
import { DEFAULT_EQUIPMENT } from '../public/lib/cosmetics-catalog.js';
import * as web from '../public/lib/feed.js';

// The installed overlay gets its unchanged dependencies from public/ at build time.
const installed = new URL('../installed/lib/feed.js', import.meta.url);
const hook = registerHooks({
  resolve(id, context, next) {
    return context.parentURL === installed.href && id.startsWith('./')
      ? next(new URL(id, new URL('../public/lib/', import.meta.url)).href, context)
      : next(id, context);
  },
});
const app = await import(installed.href).finally(() => hook.deregister());

function fixture() {
  const rows = new Map([['pulls-backfilled', true], ['posts-backfilled', true]]);
  const storage = {
    get: async k => structuredClone(rows.get(k)),
    put: async (k,v) => rows.set(k,structuredClone(v)),
    delete: async k => rows.delete(k),
    list: async ({prefix}) => new Map([...rows].filter(([k]) => k.startsWith(prefix))),
    transaction: fn => fn(storage),
  };
  const vault = new CosmeticsVault({storage});
  let n = 0;
  const act = async (account, action, options = {}) => {
    const response = await vault.fetch(new Request(`https://vault/action?account=${account}`, {
      method: 'POST', body: JSON.stringify({action, requestId: 'feed-setting-request-' + ++n, ...options}),
    }));
    return { status: response.status, ...await response.json() };
  };
  return {act, storage, vault};
}

test('website and app sharing choices round-trip without changing the legacy Arcana default', async () => {
  const {act} = fixture();
  const save = (action, details) => act('101', action, details);
  const off = {cards:false, rarities:[], screens:false};
  const original = (await save('session')).state;
  const rewards = [{key:'arcana'}, {key:'arcana',duplicate:true}, {key:'rare'}, {key:'rare',duplicate:true}];
  const post = s => sharedPull(s, rewards, ['screen'], key => key);
  const legacy = (await save('feed-auto',off)).state;
  assert.deepEqual(legacy.feedAuto,off);
  assert.deepEqual(app.feedAutoOf(legacy).rarities,['arcana']);
  assert.deepEqual(post(original), {items:['arcana','arcana']});
  assert.deepEqual(post(legacy),post(original));
  const optedOut = (await app.saveFeedAuto(save,off)).state;
  assert.deepEqual(optedOut.feedAuto,{...off,arcana:false});
  assert.equal(post(optedOut),null);
  assert.match(app.sharingMessage(optedOut,'pack'),/won’t post/);
  const regular = {cards:true,rarities:['rare'],screens:true};
  const changed = (await save('feed-auto',regular)).state;
  assert.deepEqual(web.feedAutoOf(changed),regular);
  assert.deepEqual(app.feedAutoOf(changed),regular);
  assert.deepEqual(post(changed),{items:['rare'],screens:['screen']});
  const optedIn = (await app.saveFeedAuto(save,{...regular,rarities:['rare','arcana']})).state;
  assert.deepEqual(post(optedIn),{items:['arcana','arcana','rare'],screens:['screen']});
  assert.deepEqual(web.feedAutoOf(optedIn),regular);
  assert.equal((await save('feed-auto',{...off,arcana:'false'})).status,400);
  assert.equal((await save('feed-auto',{...off,rarities:['arcana']})).status,400);
  assert.equal((await save('feed-auto',off)).state.feedAuto.arcana,true);
  await assert.rejects(app.saveFeedAuto(async () => ({state:legacy}),off),/confirm the Arcana/);
});

test('replies identify the exact comment and mark only the signed-in recipient’s selected notice', async () => {
  const {act,storage,vault} = fixture();
  for (const id of ['101','202','303']) await act(id,'session');
  await act('101','equip',{equipment:{...DEFAULT_EQUIPMENT,hue:40}});
  const post = (await (await vault.fetch(new Request('https://vault/feed'))).json()).posts[0].id;
  const top = (await act('202','comment',{post,text:'clean'})).comments[0];
  const reply = (await act('303','comment',{post,text:'agreed',reply:top.id})).comments[1];
  const owner = await storage.get('user:101'), writer = await storage.get('user:202');
  assert.deepEqual(owner.notices.map(n=>n.comment),[top.id,reply.id]);
  assert.equal(writer.notices[0].comment,reply.id);
  const selected = app.noticeId(owner.notices[1]);
  const ignored = (await act('202','notices-seen',{account:'101',ids:[selected]})).state;
  assert.equal(app.unreadNotices(ignored).length,1);
  assert.equal(app.unreadNotices(await storage.get('user:101')).length,2);
  const read = (await act('101','notices-seen',{ids:[selected]})).state;
  assert.deepEqual(app.unreadNotices(read).map(n=>n.comment),[top.id]);
  assert.equal(web.unreadNotices(read).length,2);
  for (const ids of [null, 'all', [42], Array(31).fill(selected)]) {
    assert.equal((await act('101','notices-seen',{ids})).status,400);
  }
  const all = (await act('101','notices-seen')).state;
  assert.equal(web.unreadNotices(all).length,0);
  assert.equal(app.unreadNotices(all).length,0);
  assert.equal(app.unreadNotices(await storage.get('user:202')).length,1);
});

test('legacy inbox keeps receiving notices after blocking, app filters old ones and suppresses new ones', async () => {
  const {act,storage,vault} = fixture();
  const notify = at => vault.notify(storage,'101',{kind:'comment',post:'u:101:1',from:'202',at});
  await act('101','session');
  await notify(1);
  await act('101','block',{target:'202'});
  await notify(2);
  const legacy = await storage.get('user:101');
  assert.equal(web.unreadNotices(legacy).length,2);
  assert.equal(app.unreadNotices(legacy).length,0);
  await act('101','feed-auto',{cards:false,screens:false,rarities:[],arcana:false});
  await notify(3);
  assert.deepEqual((await storage.get('user:101')).notices,legacy.notices);
});

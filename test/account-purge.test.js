import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CosmeticsVault,cosmeticsRequest,purgeAccount,forgetPlayer} from '../workers/steam-auth/src/cosmetics.js';
import {ScoutStore,scoutRequest} from '../workers/steam-auth/src/scout.js';
import worker from '../workers/steam-auth/src/index.js';
import {ADMIN_ACCOUNT} from '../public/lib/pack-gifts.js';
import {REMOVED_ACCOUNTS,isRemovedAccount} from '../public/lib/removed-accounts.js';
import {readSignups} from '../scripts/sync/mini-signups.js';

const memory=()=>{
  const rows=new Map(),storage={get:async k=>structuredClone(rows.get(k)),put:async(k,v)=>rows.set(k,structuredClone(v)),delete:async k=>rows.delete(k),
    list:async({prefix=''}={})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)]))};
  storage.transaction=fn=>fn(storage);
  return {rows,storage};
};
const GONE='1038907061',OTHER='222',ADMIN=ADMIN_ACCOUNT;

function seeded() {
  const m=memory(),r=m.rows;
  r.set(`user:${GONE}`,{nickname:'gone'});r.set(`appearance:${GONE}`,{x:1});r.set(`packslots:${GONE}`,{designs:[]});
  r.set(`receipt:${GONE}:abc`,{action:'open'});r.set(`votes:${GONE}:k1`,{[OTHER]:'rare'});r.set(`selfrating:${GONE}:k1`,'epic');
  r.set(`user:${OTHER}`,{following:[GONE,'9'],blocked:[GONE],notices:[{from:GONE,kind:'ping'},{from:'9',kind:'ping'}]});
  r.set(`user:${ADMIN}`,{following:[GONE]});
  r.set(`votes:${OTHER}:k2`,{[GONE]:'legendary',[ADMIN]:'rare'});
  r.set(`post:u:${GONE}:5`,{text:'hi',images:[{}]});r.set(`media:u:${GONE}:5:0`,'bytes');r.set(`react:u:${GONE}:5`,{[OTHER]:'fire'});
  r.set(`post:u:${OTHER}:6`,{text:'yo'});r.set(`react:u:${OTHER}:6`,{[GONE]:'fire',[ADMIN]:'fire'});
  r.set(`comments:u:${OTHER}:6`,[{id:'c1',account:Number(GONE),text:'mine'},{id:'c2',account:Number(OTHER),text:'theirs',reactions:{[GONE]:'x'}}]);
  r.set(`pull:000000000000001:${GONE}:req`,{account:GONE,items:['a']});
  r.set('feed-bans',{[GONE]:{at:1},[OTHER]:{at:2}});
  r.set(`cup:1:entry:e1`,{id:'e1',account:GONE,design:{a:1}});r.set(`cup:1:entry:e2`,{id:'e2',account:OTHER,design:{a:2}});
  r.set(`cup:1:artistic:votes:m1`,{[GONE]:'e2',[OTHER]:'e1'});r.set(`cup:1:strikes:${GONE}`,1);
  r.set(`cup:1:artistic:thread:m1`,[{id:'t1',account:GONE,text:'x'}]);
  r.set('stripe:cs_1',{account:GONE,cents:500});r.set('order:o1',{account:OTHER});
  return m;
}

test('account-purge removes everything the vault keeps for a player, and keeps payments',async()=>{
  const {rows,storage}=seeded();
  const removed=await purgeAccount(storage,GONE,123,ADMIN);
  const left=[...rows.keys()].filter(k=>k.includes(GONE));
  assert.deepEqual(left,[],`left: ${left}`);
  assert.deepEqual(rows.get(`user:${OTHER}`),{following:['9'],blocked:[],notices:[{from:'9',kind:'ping'}]});
  assert.deepEqual(rows.get(`user:${ADMIN}`),{following:[GONE]},'the caller row is cleaned by the action, not here');
  assert.deepEqual(rows.get(`votes:${OTHER}:k2`),{[ADMIN]:'rare'});
  assert.deepEqual(rows.get(`react:u:${OTHER}:6`),{[ADMIN]:'fire'});
  assert.ok(rows.get(`comments:u:${OTHER}:6`).every(c=>String(c.account)!==GONE||c.removed));
  assert.deepEqual(rows.get('feed-bans'),{[OTHER]:{at:2}});
  assert.equal(rows.get('cup:1:entry:e1').removed,123);
  assert.equal(rows.get('cup:1:entry:e2').removed,undefined);
  assert.deepEqual(rows.get('cup:1:artistic:votes:m1'),{[OTHER]:'e1'});
  assert.ok(rows.has('stripe:cs_1'));
  assert.equal(removed.paymentsKept,1);
  assert.equal(removed.posts,2);
});

test('forgetPlayer returns the same row when the player is not in it',()=>{
  const s={following:['1']};
  assert.equal(forgetPlayer(s,GONE),s);
  assert.deepEqual(forgetPlayer({following:[GONE]},GONE),{following:[]});
});

test('only Fav can purge, through the vault action',async()=>{
  const {rows,storage}=seeded(),vault=new CosmeticsVault({storage});
  const act=(account,body)=>vault.fetch(new Request(`https://vault/action?account=${account}`,{method:'POST',body:JSON.stringify({requestId:`req-${Math.random().toString(36).slice(2)}-0000000000`,...body})}));
  assert.equal((await act(OTHER,{action:'account-purge',target:GONE})).status,400);
  assert.ok(rows.has(`user:${GONE}`));
  assert.equal((await act(ADMIN,{action:'account-purge',target:ADMIN})).status,400);
  const res=await act(ADMIN,{action:'account-purge',target:GONE}),out=await res.json();
  assert.equal(res.status,200,out.error);
  assert.equal(out.target,GONE);
  assert.deepEqual(rows.get(`user:${ADMIN}`).following,[]);
  assert.ok(!rows.has(`user:${GONE}`));
});

test('removed accounts get no Steam token, no collection, no scout entry',async()=>{
  assert.ok(REMOVED_ACCOUNTS.has(GONE)&&isRemovedAccount(Number(GONE))&&!isRemovedAccount(OTHER)&&!isRemovedAccount(undefined));
  const original=globalThis.fetch;
  try {
    // Firebase says the token is his.
    globalThis.fetch=async()=>Response.json({users:[{localId:`steam:${GONE}`}]});
    const seen=[];
    const env={FIREBASE_WEB_API_KEY:'k',COSMETICS:{idFromName:()=>0,get:()=>({fetch:async req=>{seen.push(req.url);return Response.json({ok:true});}})}};
    const post=await cosmeticsRequest(new Request('https://w/cosmetics',{method:'POST',headers:{authorization:'Bearer t'},body:JSON.stringify({action:'session'})}),env,['https://site.test']);
    assert.equal(post.status,403);
    const get=await cosmeticsRequest(new Request(`https://w/cosmetics/collection/${GONE}`),env,['https://site.test']);
    assert.equal(get.status,404);
    assert.deepEqual(seen,[]);
    const {storage}=memory();await storage.put(`scout:${GONE}`,{account:Number(GONE),name:'x'});await storage.put(`scout:${OTHER}`,{account:Number(OTHER),name:'y'});
    const store=new ScoutStore({storage}),senv={SCOUT:{idFromName:()=>0,get:()=>({fetch:(u,init)=>store.fetch(u instanceof Request?u:new Request(u,init))})},FIREBASE_WEB_API_KEY:'k'};
    assert.equal((await scoutRequest(new Request(`https://w/scout/${GONE}`),senv,['https://site.test'])).status,404);
    assert.deepEqual((await (await scoutRequest(new Request('https://w/scout/players'),senv,['https://site.test'])).json()).map(p=>String(p.account)),[OTHER]);
    assert.equal((await scoutRequest(new Request('https://w/scout',{method:'POST',headers:{authorization:'Bearer t'},body:'{}'}),senv,['https://site.test'])).status,403);
    await store.fetch(new Request(`https://scout/?account=${GONE}`,{method:'DELETE'}));
    assert.equal(await storage.get(`scout:${GONE}`),undefined);
    // Steam confirms the sign-in, but no token is minted.
    globalThis.fetch=async()=>new Response('ns:http://specs.openid.net/auth/2.0\nis_valid:true\n');
    const ret='http://localhost:3000/';
    const cb=new URL('https://w/callback');cb.searchParams.set('return',ret);
    const params={'openid.mode':'id_res','openid.op_endpoint':'https://steamcommunity.com/openid/login','openid.return_to':cb.toString(),'openid.claimed_id':`https://steamcommunity.com/openid/id/${BigInt(GONE)+76561197960265728n}`};
    for(const [k,v] of Object.entries(params))cb.searchParams.set(k,v);
    const login=await worker.fetch(new Request(cb),{FIREBASE_SA:'{}'});
    assert.equal(login.status,403);
  } finally {globalThis.fetch=original;}
});

test('the mini sign-up sync skips removed players',()=>{
  const rows=[['Timestamp','Dotabuff link','MMR','Pos 1','Pos 2','Pos 3','Pos 4','Pos 5','Captain?','Tell us about yourself'],
    ['t',`https://www.dotabuff.com/players/${GONE}`,'3800','1','1','1','1','1','Yes',''],
    ['t',`https://www.dotabuff.com/players/${OTHER}`,'3000','1','1','1','1','1','No','']];
  assert.deepEqual(readSignups(rows).map(s=>String(s.account_id)),[OTHER]);
});

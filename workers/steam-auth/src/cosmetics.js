import { grantLogin, applyPackGrants, rollPack, recycleCards, ARCANA_PACK, openArcanaUpgrade, saveCardDesign, setCardPreferences, setCardName, setCardOrder, CARD_SLOTS, slotCount, cardAppearance, cardDesignState, setNickname, shownNickname, setProfileBackground, setWrappedPin } from '../../../public/lib/cosmetics-engine.js';
import { designKey, castVote, tally, RATINGS, isPlainDesign } from '../../../public/lib/card-ratings.js';
import { openingText, delayText } from '../../../public/lib/cup-notice.js';
import { statsFor } from '../../../public/lib/card-bonus.js';
import { PACK_CARDS_MAX, beforeLock, tiebreakOpen, WINTER } from '../../../public/lib/winter.js';
import { assignSlots, selfDecides } from '../../../public/lib/player-cards.js';
import { packCardList, packLocksOf } from '../../../public/lib/pack-card-list.js';
import { itemByKey } from '../../../public/lib/cosmetics-catalog.js';
import { isAdmin, ADMIN_ACCOUNT, giftPacks, clearGifts, sendPack } from '../../../public/lib/pack-gifts.js';
import { claimAchievement, fantasyFacts } from '../../../public/lib/achievements.js';
import { checkImages } from './image-check.js';
import { isRemovedAccount } from '../../../public/lib/removed-accounts.js';
import { refillPlayerPacks, spendPlayerPack, openPlayerPack, applyPlayerPackGrants } from '../../../public/lib/player-packs.js';
import { makeBuild, fantasyCards, PLAYER_BUILDS_OPEN } from '../../../public/lib/player-collection.js';
import { miniNights, checkLineup } from '../../../public/lib/mini-fantasy.js';
import { cleanSubscription, pushEndpointOk, sendPush, noticePush } from './webpush.js';
import { isPostId, postOwner, toggleReaction, reactionTally, addComment, deleteComment, dropCommenter, reactToComment, pushNotice, isBlocked, cardPostId, FEED_PAGE, COMMENT_GAP, POST_GAP, MAX_IMAGES, MAX_IMAGE_BYTES, userPostId, buildUserPost, canRemovePost, feedAutoOf, dedupePulls, mergePull, mergePulls, PULL_MERGE_MS, packHistory, setFollow, setBlock, setBan, isBanned, feedTypesOf, feedExcludesOf, feedShows, feedSortOf, feedRangeOf, FEED_RANGES, FEED_TYPES, postScore, sortFeed, castPollVote, pollTally } from '../../../public/lib/feed.js';
import { saveSharing, sharedPull, readNotices } from './feed-settings.js';
import { pingTargets, plainMentions } from '../../../public/lib/mentions.js';
import { CUP, CUPS, ARCANA_CUP_ID, PRIZES, CATEGORIES, MAX_STRIKES, categoryOf, entryId, seedBracket, buildBracket, dueMatches, forfeits, isVotable, decideMatch, placings, podium, arcanaCards, phaseAt, threadAccess, cardsOf, matchReady, cleanPick, countVotes, pickLateSeat, lateSeats, lateOpen, roundLength, tieStep, TIE_EXTRA } from '../../../public/lib/arcana-cup.js';
import { buyItem, creditTokens, tokensForPayment, bundleFor, reverseTokens, giftItem, buySlot, orderCommission, refundCommission, refundable, REFUND_WINDOW_MS } from '../../../public/lib/shop.js';

// A player's Fantasy entries from Firestore. The collection is public to read (firebase/scrimleague.rules),
// so no credentials: this asks for just their documents. Throws if Firestore can't be reached.
const FIRESTORE_DATA='https://firestore.googleapis.com/v1/projects/pistachio-kitchen/databases/(default)/documents/scrimLeague/data';
export async function firestoreWhere(collectionId,field,value,fetcher=fetch) {
  const r=await fetcher(`${FIRESTORE_DATA}:runQuery`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({structuredQuery:{from:[{collectionId}],where:{fieldFilter:{field:{fieldPath:field},op:'EQUAL',value}},limit:500}})});
  if(!r.ok)throw new Error('League data is unavailable. Try again shortly.');
  return (await r.json()).filter(row=>row.document).map(row=>row.document.fields??{});
}
export const fantasyEntries=async(account,fetcher=fetch)=>(await firestoreWhere('fantasy','account',{integerValue:String(account)},fetcher)).map(f=>({week:f.week?.stringValue}));
// Predictions and brackets made while signed in are saved under uid "steam:<account>" (lib/store.js).
export const madeCount=async(collectionId,account,fetcher=fetch)=>(await firestoreWhere(collectionId,'uid',{stringValue:`steam:${account}`},fetcher)).length;
// A player's League achievements (public/lib/league-achievements.js), from the file the site's
// deploy writes. Missing or unreachable: none, so they stay unearned rather than failing the count.
const LEAGUE_FILE='https://dota2scrimcircuittracker.github.io/data/league-achievements.json';
// What Winter player packs draw from (scripts/gen/gen-pack-pool.js, lib/pack-pool.js), as the site serves it.
const PACK_POOL_FILE='https://dota2scrimcircuittracker.github.io/data/player-pack-pool.json';
export async function leagueFacts(account,fetcher=fetch) {
  const r=await fetcher(LEAGUE_FILE,{cf:{cacheTtl:300}});
  if(!r.ok)return {};
  return (await r.json())?.[account]??{};
}
const json=(value,status=200)=>Response.json(value,{status});
const secureRandom=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;
// Feed post images arrive as base64; anything that doesn't decode is refused.
const decodeImage=b64=>{
  if(typeof b64!=='string'||b64.length>Math.ceil(MAX_IMAGE_BYTES/3)*4+8)throw new Error(`Each image must be under ${Math.round(MAX_IMAGE_BYTES/1024)} KB.`);
  let bin;try {bin=atob(b64);} catch {throw new Error('That image could not be read.');}
  return Uint8Array.from(bin,c=>c.charCodeAt(0));
};

// Restore pre-fix screen-pack openings once. Display failures were not reported to the
// server, so all old screen-only openings receive replacements; discoveries are preserved.
export function restoreScreenPacks(state, receipts, now=Date.now()) {
  if(state.screenPackRecovery==='images-v1')return state;
  const count=[...receipts.values()].filter(r=>r.action==='open'&&!r.openedAt&&r.result?.rewards?.length===0&&r.result?.screens?.length>0).length;
  return {...state,screenPackRecovery:'images-v1',packs:[...state.packs,...Array(count).fill('screens')],
    ...(count?{gifts:[...(state.gifts??[]),{kind:'pack',tier:'screens',count,note:'Replacement packs for the loading-screen display issue. Your collected screens are still yours.',at:now}].slice(-20)}:{})};
}

// Legendary recycles used to drop an arcana tool straight into the inventory; they now make an arcana
// pack (ARCANA_PACK). Once per account in REPACK_ACCOUNTS: each old legendary recycle's tool (receipt
// result.arcana) goes back into an unopened arcana pack, if a copy is still there to take back.
export const REPACK_ACCOUNTS=new Set([String(ADMIN_ACCOUNT)]);
export function repackRecycledArcana(state, receipts, now=Date.now()) {
  if(state.arcanaRecycleRepack)return state;
  const inventory={...state.inventory},packs=[...state.packs];
  for(const r of receipts.values()) {
    const key=r?.action==='recycle'&&!r.result?.minimum&&r.result?.arcana;
    if(typeof key!=='string'||!(inventory[key]>0))continue;
    inventory[key]-=1;if(!inventory[key])delete inventory[key];
    packs.push(ARCANA_PACK);
  }
  const count=packs.length-state.packs.length;
  return {...state,arcanaRecycleRepack:true,inventory,packs,
    ...(count?{gifts:[...(state.gifts??[]),{kind:'pack',tier:ARCANA_PACK,count,note:'Your legendary recycle, as an arcana pack to open.',at:now}].slice(-20)}:{})};
}

// The pull log: one row per opened pack that dealt an epic or legendary card, keyed by time.
const LOGGED=['epic','legendary'];
const pullRow=(account,openedAt,packType,rewards)=>{const items=(rewards??[]).map(r=>r.key).filter(k=>LOGGED.includes(itemByKey(k)?.rarity));return items.length?{account,at:openedAt,packType,items}:null;};
// A pack opened now posts what the player's auto-post settings let through (lib/feed.js pullPost).
const autoPullRow=(state,account,openedAt,packType,result)=>{const post=sharedPull(state,result.rewards,result.screens,k=>itemByKey(k)?.rarity);return post&&{account,at:openedAt,packType,...post};};
const pullKey=(at,account,requestId)=>`pull:${String(at).padStart(15,'0')}:${account}:${requestId}`;

// One serialized vault for this league. Inventory, receipts, daily grants and appearance
// writes commit together. Browser input never supplies drop odds, items or counts.
// Refusals while a Winter pack card is locked (pack-lock), until packs open.
const LOCKED_DESIGN='This card is locked for Winter packs until Dec 5.',LOCKED_CARD='That card is locked.';
// Refusal once pack cards lock for the first Winter mini (WINTER.lockAt).
const PACKS_LOCKED='Pack cards locked on Thu Dec 3.';
// One player's stored pack card freeze, if it belongs to the current lock. The lock was moved later
// (Mon Nov 23 to Thu Dec 3), so a freeze made before WINTER.lockAt is from the old lock: ignored, and
// the cards follow votes live again until the new lock freezes them afresh.
async function freezeOf(storage,account) {
  const stored=await storage.get(`packslots:${account}`);
  return stored&&stored.frozenAt>=WINTER.lockAt?stored:null;
}
// A freeze's rarity slots from its designs (packSlots): each seat holds the design as it was.
function frozenSlots(designs) {
  const slots={};
  for(const [rarity,seat] of Object.entries(assignSlots(designs))) {
    const d=Number.isInteger(seat)&&designs.find(x=>x.slot===seat);
    slots[rarity]=d?{slot:d.slot,design:d.design,main:d.main,designKey:d.designKey}:seat;
  }
  return slots;
}
// Collection actions that can settle the Arcana Cup (cupSettle, cupSettleCategory, cupMatch, and
// cupPodiums before the Cup is awarded). Settling can write user rows (prize packs, cup notices),
// the caller's own included, so these settle once at the start of the transaction, before the
// caller's row is read: the action then builds on a row that already has the prize, and the
// settles inside the action find nothing left to do.
const CUP_SETTLING=new Set(['cup-enter','cup-vote','cup-comment','cup-comment-delete','cup-extend','pack-cards']);
// Backstop: the user rows a Cup settle wrote during one collection action, by transaction. An
// action whose own row was written after it was read is refused (rolled back) rather than
// overwriting what the Cup sent.
const CUP_TOUCHED=new WeakMap(),cupTouched=(txn,key)=>CUP_TOUCHED.get(txn)?.add(key);

// One player out of the Feed: their posts and pulls (with images, reactions and comments), their
// comments, their reactions on posts and comments, their poll votes.
export async function purgeFeed(txn,a) {
  a=String(a);
  const pin=await txn.get('feed-pin'),removed={posts:0,comments:0,reactions:0,votes:0};
  const drop=async(post,row)=>{
    const stored=await txn.get(row);
    for(let i=0;i<(stored?.images?.length??0);i++)await txn.delete(`media:${post}:${i}`);
    for(const c of await txn.get(`comments:${post}`)??[])if(c.image)await txn.delete(`cmedia:${post}:${c.id}`);
    for(const k of [row,`react:${post}`,`comments:${post}`,`poll:${post}`])await txn.delete(k);
    if(pin===post)await txn.delete('feed-pin');
    removed.posts++;
  };
  for(const p of [`post:c:${a}:`,`post:u:${a}:`])for(const k of [...(await txn.list({prefix:p})).keys()])await drop(k.slice(5),k);
  for(const k of [...(await txn.list({prefix:'pull:'})).keys()])if(k.split(':')[2]===a)await drop(`p:${k.slice(5)}`,k);
  for(const [k,r] of await txn.list({prefix:'react:'}))if(r&&a in r){const {[a]:_,...rest}=r;await txn.put(k,rest);removed.reactions++;}
  for(const [k,list] of await txn.list({prefix:'comments:',limit:20000})) {
    const mine=(list??[]).filter(c=>String(c.account)===a&&!c.removed).length,reacted=(list??[]).filter(c=>c.reactions&&a in c.reactions).length;
    if(!mine&&!reacted)continue;
    const next=dropCommenter(list,a),post=k.slice(9);
    for(const c of list)if(c.image&&!next.find(x=>x.id===c.id)?.image)await txn.delete(`cmedia:${post}:${c.id}`);
    await txn.put(k,next);removed.comments+=mine;removed.reactions+=reacted;
  }
  for(const [k,v] of await txn.list({prefix:'poll:'}))if(v&&a in v){const {[a]:_,...rest}=v;await txn.put(k,rest);removed.votes++;}
  return removed;
}

// Another player's row without `a` in it: not followed, blocked or unfollowed, no notices from them.
// The same object back when nothing changes.
export function forgetPlayer(state,a) {
  if(!state)return state;
  a=String(a);
  const lists=['following','blocked','unfollowed'].filter(f=>Array.isArray(state[f])&&state[f].some(x=>String(x)===a));
  const notices=(state.notices??[]).filter(n=>String(n.from??'')!==a);
  if(!lists.length&&notices.length===(state.notices??[]).length)return state;
  const next={...state};
  for(const f of lists)next[f]=state[f].filter(x=>String(x)!==a);
  if(state.notices)next.notices=notices;
  return next;
}

// Fav's account-purge: everything the vault holds for player `a`. Their own rows (collection,
// appearance, frozen pack cards, receipts, card ratings and self-ratings), their Feed (purgeFeed),
// the ratings they gave, their Cup votes, comments and strikes, their Cup entries (taken out of
// the bracket as removed, so past brackets still add up), any Feed ban, and their name in other
// players' follows, blocks and notices (`skip` is the caller's row: the caller cleans that one).
// Shop payments and orders (stripe:, order:) are kept as the record of money paid: the count is
// returned so Fav can see whether there are any.
export async function purgeAccount(txn,a,now=Date.now(),skip=null) {
  a=String(a);
  const removed={rows:0,...await purgeFeed(txn,a),ratingsGiven:0,cupVotes:0,cupComments:0,cupEntries:0,players:0,paymentsKept:0};
  for(const k of [`user:${a}`,`appearance:${a}`,`packslots:${a}`,`pbuilds:${a}`,...(await txn.list({prefix:'mfl:'})).keys()].filter(k=>!k.startsWith('mfl:')||k.endsWith(`:${a}`)))if(await txn.get(k)!==undefined){await txn.delete(k);removed.rows++;}
  for(const p of [`receipt:${a}:`,`votes:${a}:`,`selfrating:${a}:`,`pcards:${a}:`])for(const k of [...(await txn.list({prefix:p,limit:20000})).keys()]){await txn.delete(k);removed.rows++;}
  for(const [k,v] of await txn.list({prefix:'votes:',limit:20000}))if(v&&a in v){const {[a]:_,...rest}=v;await txn.put(k,rest);removed.ratingsGiven++;}
  for(const [k,v] of await txn.list({prefix:'cup:',limit:20000})) {
    const parts=k.split(':');
    if(parts[2]==='strikes'&&parts[3]===a){await txn.delete(k);removed.rows++;}
    else if(parts[2]==='entry'&&String(v?.account)===a&&!v.removed){await txn.put(k,{...v,removed:now});removed.cupEntries++;}
    else if(parts[3]==='votes'&&v&&a in v){const {[a]:_,...rest}=v;await txn.put(k,rest);removed.cupVotes++;}
    else if(parts[3]==='thread'&&Array.isArray(v)&&v.some(c=>String(c.account)===a||(c.reactions&&a in c.reactions))){
      removed.cupComments+=v.filter(c=>String(c.account)===a&&!c.removed).length;await txn.put(k,dropCommenter(v,a));
    }
  }
  const bans=await txn.get('feed-bans');
  if(bans&&a in bans){const {[a]:_,...rest}=bans;await txn.put('feed-bans',rest);}
  for(const [k,state] of await txn.list({prefix:'user:',limit:5000})) {
    if(k===`user:${skip}`)continue;
    const next=forgetPlayer(state,a);
    if(next!==state){await txn.put(k,next);removed.players++;}
  }
  for(const p of ['stripe:','order:'])for(const v of (await txn.list({prefix:p,limit:20000})).values())if(String(v?.account)===a)removed.paymentsKept++;
  return removed;
}

const MAX_PUSH_SUBS=3, PUSH_ROWS=12, PUSH_SENDS=30; // phones per player; queue rows and sends per alarm
export class CosmeticsVault {
  constructor(ctx,env={}) {this.ctx=ctx;this.env=env;}
  // The token shop (lib/shop.js) is off until the Worker's SHOP_ENABLED variable is "on".
  get shopOn() {return this.env?.SHOP_ENABLED==='on';}
  // A paid Stripe checkout, once per session. The Worker made the checkout with the player's account on
  // it, so a bundle credits that account; one whose account has no collection waits for Fav to assign it.
  // Paid means paid: it credits even if the shop has been switched off since.
  async stripePayment(p) {
    return this.ctx.storage.transaction(async txn=>{
      const key=`stripe:${p.id}`;
      if(await txn.get(key))return {duplicate:true};
      const tokens=tokensForPayment(p.cents,p.currency),user=p.account&&await txn.get(`user:${p.account}`);
      const row={at:this.now(),amount:(p.cents/100).toFixed(2),currency:String(p.currency).toUpperCase(),tokens,account:p.account??null,status:!tokens?'ignored':user?'credited':'unmatched'};
      if(row.status==='credited')await txn.put(`user:${p.account}`,creditTokens(user,tokens,key));
      await txn.put(key,row);
      return row;
    });
  }
  // One player's four voted pack cards (lib/pack-card-list.js packCardList): stored once the owner
  // changed anything, else derived from their slots, so a player who never touched them is still
  // entered. Each with raw votes, self-rating and main stat (main null = the default for their
  // position): what assignSlots needs. Internal: the public /player-cards route hides the votes.
  async packDesigns(storage,account,ownerState) {
    const state=ownerState??await storage.get(`user:${account}`);
    if(!state)return [];
    const cardDesigns=cardDesignState(state).cardDesigns,designs=[];
    for(const p of packCardList({...state,cardDesigns}).voted) {
      const d=cardDesigns[p.slot],key=designKey(d);
      designs.push({slot:p.slot,main:p.main,savedAt:state.cardSavedAt?.[p.slot]??0,design:d,designKey:key,votes:await storage.get(`votes:${account}:${key}`)??{},self:await storage.get(`selfrating:${account}:${key}`)??null});
    }
    return designs;
  }
  // The Arcana Cup podiums as arcanaCards takes them ({ <category>: { order, entries } }), from the
  // podium stored when each bracket was awarded (cupSettleCategory): fixed from then on, the same
  // three that got the prize packs. null until every category is awarded (then cupPodiums settles).
  async storedPodiums(storage) {
    const out={},cup=this.arcanaCup;
    for(const category of Object.keys(CATEGORIES)) {
      const p=`cup:${cup.id}:${category}:`,top=await storage.get(`${p}awarded`)&&await storage.get(`${p}podium`);
      if(!top)return null;
      out[category]={order:top.map(e=>e.id),entries:top};
    }
    return out;
  }
  // The same, settling first when a bracket isn't awarded yet. txn: a transaction (cupSettle may
  // seed or settle the Cup, as the public /cup read does).
  async cupPodiums(txn) {
    const stored=await this.storedPodiums(txn);
    if(stored)return stored;
    const out={};
    for(const [category,v] of Object.entries(await this.cupSettle(txn,this.now(),this.arcanaCup)))out[category]={order:v.podium?.map(e=>e.id)??null,entries:v.podium??[]};
    return out;
  }
  // One player's arcana pack cards (spec 1 "Arcana"): their entries on the Arcana Cup podium (top 3
  // of each settled bracket, lib/arcana-cup.js arcanaCards), each with the main stat they chose
  // (packArcanaMains, by entry id; null = their position's default). Never frozen per player: the
  // podium can't change once awarded, and mains can't change after the close (pack-cards refuses).
  // podiums: cupPodiums or storedPodiums. No settled bracket, no arcana cards.
  arcanaFor(podiums,account,ownerState) {
    const mine=arcanaCards(podiums).filter(c=>c.account===String(account));
    if(!mine.length)return [];
    const mains=ownerState?.packArcanaMains??{};
    return mine.map(c=>({...c,main:typeof mains[c.entry]==='string'?mains[c.entry]:null}));
  }
  // One player's pack card per rarity (lib/player-cards.js assignSlots). Before the lock (end of Mon
  // Thu Dec 3) it follows votes live: { common|rare|epic|legendary: slot | "default" | null }.
  // After the lock it's frozen: worked out once, stored as packslots:<account>, and read from there
  // ever after, so later edits and votes change nothing. Votes keep counting after the lock, but every
  // vote, edit or self-rating that could touch a player's pack cards freezes them first, so a late
  // freeze equals one at the lock. The freeze keeps each design's votes and self-rating as they were
  // (designs), so a tiebreak pick (self-rate on Fri Dec 4) can work the slots out again. Only the
  // four voted slots freeze; arcana cards are read from the Cup (arcanaFor). Pass a transaction's
  // storage when writing.
  // A player with no pack cards (or no account) gets the default common and no stored freeze, unless
  // `keep` (an equip after the close): then the empty freeze is stored too, so a first design saved
  // after the close never becomes a pack card.
  async packSlots(storage,account,keep=false) {
    if(beforeLock(this.now()))return assignSlots(await this.packDesigns(storage,account));
    const k=`packslots:${account}`,stored=await freezeOf(storage,account);
    if(stored)return stored;
    const designs=await this.packDesigns(storage,account);
    if(!designs.length&&!keep)return {frozenAt:null,slots:{common:'default',rare:null,epic:null,legendary:null}};
    const kept=designs.map(({slot,main,savedAt,design,designKey,votes,self})=>({slot,main,savedAt,design,designKey,votes,self}));
    const frozen={frozenAt:this.now(),slots:frozenSlots(kept),designs:kept};
    await storage.put(k,frozen);
    return frozen;
  }
  // The design keys whose votes decide one player's pack cards: the frozen ones once frozen, else the
  // four voted designs (stored or derived). Votes are per design, so a copy of one of these in another
  // slot (or a cup entry of it) shares its votes. Arcana cards aren't voted, so they don't count.
  // ownerState: the owner's user row, if already read.
  async nominatedKeys(storage,owner,ownerState) {
    const frozen=await freezeOf(storage,owner);
    if(frozen)return new Set(Object.entries(frozen.slots).filter(([r,x])=>r!=='arcana'&&x&&typeof x==='object'&&!Array.isArray(x)).map(([,x])=>x.designKey));
    const state=ownerState??await storage.get(`user:${owner}`);
    if(!state)return new Set();
    const designs=cardDesignState(state).cardDesigns;
    return new Set(packCardList({...state,cardDesigns:designs}).voted.map(p=>designKey(designs[p.slot])));
  }
  // A refund or chargeback on a paid checkout: the tokens it bought come back out, in proportion to the
  // money returned (rounded up). Stripe sends the running refunded total, so a repeat takes nothing
  // more. Tokens already spent can't come back; they're kept on the row as `owed`. A payment never
  // credited is only marked, so Fav can no longer assign it.
  async stripeReversal(r) {
    return this.ctx.storage.transaction(async txn=>{
      const key=`stripe:${r.id}`,row=await txn.get(key);
      if(!row)return {unknown:true};
      const due=Math.min(row.tokens,Math.ceil(row.tokens*r.cents/Math.max(1,r.total)))-(row.reversed??0);
      if(due<=0)return row;
      const credited=row.status!=='unmatched'&&row.status!=='ignored'&&row.account,user=credited&&await txn.get(`user:${row.account}`);
      let owed=row.owed??0;
      if(user){const out=reverseTokens(user,due);await txn.put(`user:${row.account}`,out.state);owed+=out.owed;}
      const next={...row,reversed:(row.reversed??0)+due,owed,status:r.kind,reversedAt:this.now()};
      await txn.put(key,next);
      return next;
    });
  }
  // The Arcana Cup (lib/arcana-cup.js). Tests swap the cup's times and the clock.
  get cup() {return this.cupConfig??CUP;}
  // A cup by id: the current one when no id is given, null for an unknown one.
  cupFor(id) {return id==null||Number(id)===this.cup.id?this.cup:CUPS.find(c=>c.id===Number(id))??null;}
  // The cup whose podium is the Arcana player cards (ARCANA_CUP_ID), which can be a past one.
  get arcanaCup() {return this.cupFor(ARCANA_CUP_ID);}
  // buildsOpen: tests open card building (lib/player-collection.js PLAYER_BUILDS_OPEN) before it's live.
  now() {return this.clock?.()??Date.now();}
  // The player pack pool from the live site, kept 5 minutes. Read before a transaction, never inside one.
  // Tests set packPoolSource (() => Response).
  async packPool() {
    if(this.poolCache&&this.poolCache.at>Date.now()-300000)return this.poolCache.players;
    let players=null;
    try {const r=await (this.packPoolSource??(()=>fetch(PACK_POOL_FILE,{cf:{cacheTtl:300}})))();if(r.ok)players=(await r.json())?.players;} catch {}
    if(!Array.isArray(players)||!players.length)throw new Error("Player packs aren't ready yet.");
    this.poolCache={at:Date.now(),players};
    return players;
  }
  // Every player card copy this player pulled, oldest first: one stored row per pack (pcards:<account>:<at>:<request>).
  async playerCardsOwned(storage,account) {
    return [...(await storage.list({prefix:`pcards:${account}:`,limit:20000})).values()].flat();
  }
  async cupEntries(txn,cup=this.cup) {return [...(await txn.list({prefix:`cup:${cup.id}:entry:`})).values()];}
  // The Arcana Cup runs one double-elimination bracket per category (lib/arcana-cup.js CATEGORIES).
  // Each is seeded the first time anyone looks after entries close, settles every match that has
  // closed or has a removed card (in order, so winners fill the next round), and once the grand
  // final is settled sends 1st to 3rd of that bracket their packs. Fav's removed entries are kept
  // but forfeit, and never win a prize. Returns every category as everyone sees it.
  // One-time reopens Fav asked for, each applied once, in order: drop the listed results, add hours
  // to rounds (extend: { step: hours }, which moves every later round back), give a reopened match
  // its own window from now (open: { match, until }), and tell every signed-in player.
  // 2026-11-11 lf: a deploy from a branch with the old cup times settled the Artistic losers final
  // 0-0 before it opened; it gets 48 hours.
  // 2026-11-11 wf: the Artistic winners final was a 2-2 tie (settled on ratings); it reopens for 48
  // hours with its votes kept, and the losers final (48h) and grand final move back behind it.
  async cupReopen(txn,cup=this.cup) {
    if(this.cupConfig||cup.id!==1)return;
    const REOPENS=[
      {key:'2026-11-11-lf',category:'artistic',drop:['l7-0','gf'],extend:{8:24}},
      {key:'2026-11-11-wf',category:'artistic',drop:['w4-0','l7-0','gf'],extend:{7:48},open:{match:'w4-0',until:Date.UTC(2026,10,13,4)},
        notice:'The Artistic winners final ended in a 2-2 tie, so it is open again for 48 hours. Vote by 11pm ET Thursday, Nov 12. The losers final and grand final follow.'},
    ];
    for(const r of REOPENS) {
      const done=`cup:1:reopened:${r.key}`;
      if(await txn.get(done))continue;
      const now=Date.now(),p=`cup:1:${r.category}:`,results={...(await txn.get(`${p}results`)??{})};
      for(const id of r.drop)delete results[id];
      await txn.put(`${p}results`,results);
      const ek='cup:1:extend',extend={...(await txn.get(ek)??{})};
      for(const [step,hours] of Object.entries(r.extend??{}))extend[step]=(extend[step]??0)+hours*36e5;
      await txn.put(ek,extend);
      if(r.open)await txn.put(`${p}reopen`,{...(await txn.get(`${p}reopen`)??{}),[r.open.match]:{opensAt:now,closesAt:r.open.until}});
      if(r.notice) {
        const notice={kind:'cup',step:null,closesAt:r.open?.until??null,from:ADMIN_ACCOUNT,fromName:'Fav',text:r.notice,at:now};
        for(const [k,state] of await txn.list({prefix:'user:',limit:5000}))
          if(k!==`user:${ADMIN_ACCOUNT}`){await txn.put(k,pushNotice({...state,notices:(state.notices??[]).filter(n=>n.kind!=='cup')},notice));cupTouched(txn,k);}
      }
      await txn.put(done,now);
    }
  }
  async cupSettle(txn,now=this.now(),cup=this.cup) {
    await this.cupReopen(txn,cup);
    await this.cupOpening(txn,now,cup);
    const out={},all=await this.cupEntries(txn,cup);
    await this.cupTies(txn,now,cup,all);
    for(const category of Object.keys(CATEGORIES))out[category]=await this.cupSettleCategory(txn,now,category,all.filter(e=>e.category===category),cup);
    return out;
  }
  // Entries are open: everyone with a collection hears about it, once a cup, the first time anything
  // asks for the cup after the Worker that opens it is deployed. A cup pushed back while entries are
  // open (delayedDays) tells everyone the new date the same way, once a date.
  async cupOpening(txn,now,cup) {
    if(cup.format!=='groups'||now>=cup.votingAt)return;
    const done=`cup:${cup.id}:opening-sent`,opened=await txn.get(done),delayed=cup.delayedDays?`cup:${cup.id}:delay-sent:${cup.votingAt}`:null;
    if(opened&&(!delayed||await txn.get(delayed)))return;
    if(!opened)await txn.put(done,now);
    if(delayed)await txn.put(delayed,now);
    const notice={kind:'cup',opens:cup.id,step:null,closesAt:cup.votingAt,from:ADMIN_ACCOUNT,fromName:'Fav',text:opened?delayText(cup):openingText(cup),at:now};
    for(const [k,state] of await txn.list({prefix:'user:',limit:5000})) {
      await txn.put(k,pushNotice({...state,notices:(state.notices??[]).filter(x=>x.kind!=='cup')},notice));cupTouched(txn,k);
    }
  }
  // A closed round with a tie that Fav's vote can't break stays open 24 more hours, once, in both lanes
  // (lib/arcana-cup.js tieStep). Runs before anything settles; everyone signed in hears about it.
  async cupTies(txn,now,cup,all) {
    if(cup.format!=='groups'||now<cup.votingAt)return;
    const ek=`cup:${cup.id}:extend`,tk=`cup:${cup.id}:tied`,extend={...(await txn.get(ek)??{})},tied={...(await txn.get(tk)??{})},lanes={};
    let due=false;
    for(const category of Object.keys(CATEGORIES)) {
      const p=`cup:${cup.id}:${category}:`,seeded=await txn.get(`${p}seeds`);
      if(!seeded?.seeds||seeded.at<cup.votingAt)continue; // cupSettleCategory seeds it
      const lane=lanes[category]={seeds:seeded.seeds,results:await txn.get(`${p}results`)??{},late:await txn.get(`${p}late`)??{},reopen:await txn.get(`${p}reopen`)??{},info:{},votes:{}};
      due||=dueMatches(buildBracket(lane.seeds,lane.results,{...cup,extend,late:lane.late,reopen:lane.reopen}),now).length>0;
    }
    if(!due)return; // the ballots are only read when a round has closed
    for(const [category,lane] of Object.entries(lanes)) {
      const vp=`cup:${cup.id}:${category}:votes:`;
      for(const [k,v] of await txn.list({prefix:vp}))lane.votes[k.slice(vp.length)]=v;
      for(const e of all)if(e.category===category)lane.info[e.id]={at:e.at,removed:!!e.removed,ratings:tally(await txn.get(`votes:${e.account}:${e.key}`)).total};
    }
    for(let hold;(hold=tieStep({...cup,extend,tied},lanes,now,String(ADMIN_ACCOUNT)));) {
      extend[hold.step]=(extend[hold.step]??0)+TIE_EXTRA;tied[hold.step]=hold.matches;
      await txn.put(ek,extend);await txn.put(tk,tied);
      if(hold.closesAt<=now)continue; // nobody looked for a day: that time has passed too
      const n=hold.matches.length,notice={kind:'cup',step:hold.step,closesAt:hold.closesAt,from:ADMIN_ACCOUNT,fromName:'Fav',text:`${n===1?'A matchup':`${n} matchups`} in ${cup.name} ended in a tie, so round ${hold.step+1} stays open for ${Math.ceil((hold.closesAt-now)/36e5)} more hours. Your vote can break it.`,at:now};
      for(const [k,state] of await txn.list({prefix:'user:',limit:5000}))
        if(k!==`user:${ADMIN_ACCOUNT}`){await txn.put(k,pushNotice({...state,notices:(state.notices??[]).filter(x=>x.kind!=='cup')},notice));cupTouched(txn,k);}
    }
  }
  async cupSettleCategory(txn,now,category,entries,base=this.cup) {
    const p=`cup:${base.id}:${category}:`,cup={...base,extend:await txn.get(`cup:${base.id}:extend`)??{},late:await txn.get(`${p}late`)??{},reopen:await txn.get(`${p}reopen`)??{}};
    if(now<cup.votingAt)return {entries,rounds:null,phase:'entries',order:null,late:null};
    let seeded=await txn.get(`${p}seeds`);
    // Seeded before the close moved later (a worker with the old close kept running): drop that
    // bracket with its results, votes and threads, and seed again now that entries have closed.
    if(seeded&&seeded.at<cup.votingAt){for(const k of (await txn.list({prefix:p})).keys())await txn.delete(k);seeded=null;}
    if(!seeded){const onTime=entries.filter(e=>e.at<cup.votingAt);seeded={seeds:onTime.length>=2?seedBracket(onTime,secureRandom,cup):null,at:now};await txn.put(`${p}seeds`,seeded);}
    if(!seeded.seeds)return {entries,rounds:null,phase:'cancelled',order:null,late:null};
    const info={};
    for(const e of entries)info[e.id]={at:e.at,removed:!!e.removed,ratings:tally(await txn.get(`votes:${e.account}:${e.key}`)).total};
    const results=await txn.get(`${p}results`)??{};
    let rounds=buildBracket(seeded.seeds,results,cup),due,changed=false;
    while((due=[...new Map([...dueMatches(rounds,now),...forfeits(rounds,info)].map(m=>[m.id,m])).values()]).length){
      for(const m of due)results[m.id]=decideMatch(m,await txn.get(`${p}votes:${m.id}`),info,String(ADMIN_ACCOUNT));
      changed=true;rounds=buildBracket(seeded.seeds,results,cup);
    }
    if(changed)await txn.put(`${p}results`,results);
    const order=placings(rounds,info);
    // Settled: 1st to 3rd get their prize packs once, and the podium is stored with them (the Arcana
    // player cards, storedPodiums): fixed from then on, even if Fav removes an entry later. A bracket
    // awarded before the podium was stored gets it stored on its next settle.
    let top=order&&await txn.get(`${p}podium`);
    if(order&&!await txn.get(`${p}awarded`)) {
      top=podium(order,entries,PRIZES.length);
      for(const [place,e] of top.entries()){
        const key=`user:${e.account}`,state=await txn.get(key);
        if(state){await txn.put(key,giftPacks(state,{kind:'pack',tier:PRIZES[place],note:`${cup.name} ${CATEGORIES[category].name}: ${['1st','2nd','3rd'][place]} place`},now));cupTouched(txn,key);}
      }
      await txn.put(`${p}awarded`,now);
      await txn.put(`${p}podium`,top);
    }
    else if(order&&!top){top=podium(order,entries,PRIZES.length);await txn.put(`${p}podium`,top);}
    // Last-minute entries: open while round 1 is voted, as long as a losers round-1 seat is empty.
    const seats=lateSeats(seeded.seeds,cup).filter(s=>!cup.late[s]);
    return {entries,rounds,phase:phaseAt(now,rounds,cup),order,podium:order?top:null,seeds:seeded.seeds,late:{open:lateOpen(now,cup)&&seats.length>0,seats:seats.length,closesAt:cup.votingAt+roundLength(0,cup)}};
  }
  // One matchup, settled as of now, with who may read and write its thread (lib/arcana-cup.js threadAccess).
  async cupMatch(txn,now,category,matchId,account,cup=this.cup) {
    const view=(await this.cupSettle(txn,now,cup))[category];
    const m=view.rounds?.flat().find(x=>x.id===matchId);
    if(!m||!matchReady(m))return null;
    const p=`cup:${cup.id}:${category}:`,votes=await txn.get(`${p}votes:${m.id}`)??{};
    const owner=view.entries.some(e=>cardsOf(m).includes(e.id)&&e.account===account);
    return {m,view,votes,pick:votes[account]??null,access:threadAccess(m,now,{pick:votes[account]??null,owner,admin:isAdmin(account)})};
  }
  // The pull log, filled once from the pack receipts opened before it existed.
  async backfillPulls() {
    if(await this.ctx.storage.get('pulls-backfilled'))return;
    const rows={};let after;
    for(;;) {
      const page=await this.ctx.storage.list({prefix:'receipt:',limit:256,...(after?{startAfter:after}:{})});
      for(const [k,r] of page) {
        if(r?.action!=='open'||!r.openedAt)continue;
        const [,acct,id]=k.split(':'),row=pullRow(acct,r.openedAt,r.packType,r.result?.rewards);
        if(row)rows[pullKey(r.openedAt,acct,id)]=row;
      }
      if(page.size<256)break;after=[...page.keys()].at(-1);
    }
    for(const [k,v] of Object.entries(rows))await this.ctx.storage.put(k,v);
    await this.ctx.storage.put('pulls-backfilled',true);
  }
  // Card posts for designs saved before the Feed existed: one per changed card, at its save time.
  async backfillPosts() {
    if(await this.ctx.storage.get('posts-backfilled'))return;
    for(const [k,state] of await this.ctx.storage.list({prefix:'user:',limit:5000})) {
      const account=k.slice(5),designs=cardDesignState(state).cardDesigns;
      for(let slot=0;slot<designs.length;slot++) {
        const design=designs[slot],at=state.cardSavedAt?.[slot];
        if(at&&!isPlainDesign(design))await this.ctx.storage.put(`post:c:${account}:${slot}:${at}`,{kind:'card',account,slot,design,at});
      }
    }
    await this.ctx.storage.put('posts-backfilled',true);
  }
  async postById(id,storage=this.ctx.storage) {
    if(id.startsWith('c:')||id.startsWith('u:')){const p=await storage.get(`post:${id}`);return p&&{id,...p};}
    const p=await storage.get(`pull:${id.slice(2)}`);return p&&{id,kind:'pull',...p};
  }
  // Leave the website inbox alone for accounts with no installed-app settings or phone.
  async skipAppNotice(txn,to,state,notice) {
    if(!isBlocked(state,notice.from))return false;
    return typeof state.feedAuto?.arcana==='boolean'||!!(await txn.get(`push:${to}`))?.length;
  }
  // A Feed notice (lib/feed.js pushNotice) for a player who has a collection; others never signed in.
  async notify(txn,to,notice) {
    const toState=await txn.get(`user:${to}`);
    if(toState&&!await this.skipAppNotice(txn,to,toState,notice)){await txn.put(`user:${to}`,pushNotice(toState,notice));await this.queuePush(txn,to,notice);}
  }
  // Push notifications (src/webpush.js): a notice for a player whose phone signed up is queued in the
  // same transaction as the notice, and the alarm sends the queue a few at a time (a request may make
  // only so many fetches).
  async queuePush(txn,to,notice) {
    if(!(await txn.get(`push:${to}`))?.length)return;
    await txn.put(`pushq:${String(notice.at).padStart(15,'0')}:${to}:${crypto.randomUUID().slice(0,8)}`,{to:String(to),notice});
    if(txn.getAlarm&&!(await txn.getAlarm()))await txn.setAlarm(Date.now()+500);
  }
  async alarm() {
    const storage=this.ctx.storage,rows=[...await storage.list({prefix:'pushq:',limit:PUSH_ROWS})];
    let jwk=null;try {jwk=JSON.parse(this.env?.VAPID_PRIVATE??'null');} catch {}
    const subject=this.env?.VAPID_SUBJECT||'https://dota2scrimcircuittracker.github.io';
    let sends=0;
    for(const [k,{to,notice}] of rows) {
      // A player may have blocked the sender after this delivery was queued.
      const recipient=await storage.get(`user:${to}`);
      if(!recipient||isBlocked(recipient,notice.from)){await storage.delete(k);continue;}
      const subs=await storage.get(`push:${to}`)??[],gone=new Set();
      if(sends&&sends+subs.length>PUSH_SENDS)break; // the rest wait for the next alarm
      // Without the key, or a day late, the notice still waits in the heart; only the push is dropped.
      if(jwk&&Date.now()-notice.at<864e5)for(const sub of subs) {
        sends++;
        const status=await sendPush(sub,noticePush(notice),{jwk,subject,fetcher:this.pushFetch??fetch}).catch(()=>0);
        if(status===404||status===410||status===400)gone.add(sub.endpoint);
      }
      if(gone.size){const left=subs.filter(s=>!gone.has(s.endpoint));left.length?await storage.put(`push:${to}`,left):await storage.delete(`push:${to}`);}
      await storage.delete(k);
    }
    if((await storage.list({prefix:'pushq:',limit:1})).size)await storage.setAlarm?.(Date.now()+1000);
  }
  // What the achievements (lib/achievements.js) count, read from what the vault stores.
  async achievementFacts(txn,account,saved) {
    const posts=(await txn.list({prefix:`post:u:${account}:`})).size;
    let rated=0,legendaryVotes=0,comments=0;
    // Comments on other players' posts only, so commenting on your own can't farm it.
    for(const [k,list] of await txn.list({prefix:'comments:',limit:20000}))if(!k.startsWith(`comments:u:${account}:`))comments+=(list??[]).filter(c=>String(c.account)===String(account)&&!c.removed).length;
    for(const [k,v] of await txn.list({prefix:'votes:',limit:20000}))if(v?.[account]&&!k.startsWith(`votes:${account}:`))rated++;
    // Followers: other players whose own following list has this account.
    let followers=0;
    for(const [k,u] of await txn.list({prefix:'user:',limit:20000}))if(k!==`user:${account}`&&(u?.following??[]).includes(String(account)))followers++;
    for(const d of cardDesignState(saved).cardDesigns)if(d)legendaryVotes=Math.max(legendaryVotes,tally(await txn.get(`votes:${account}:${designKey(d)}`)).counts.legendary);
    return {...await leagueFacts(account).catch(()=>({})),...fantasyFacts(await fantasyEntries(account).catch(()=>null)),predictions:await madeCount('predictions',account).catch(()=>0),brackets:await madeCount('brackets',account).catch(()=>0),heroGrids:saved.achievementEvents?.heroGrid?1:0,packsSent:saved.packsSent??0,drafts:saved.achievementEvents?.draft?1:0,posts,comments,follows:(saved.following??[]).length,followers,rated,cards:(saved.cardDesigns??[]).filter(Boolean).length,legendaryVotes,nickname:saved.nickname?1:0,background:saved.profileBackground?1:0,signature:saved.profileBackground?.sig?1:0};
  }
  async fetch(req) {
    const url=new URL(req.url);
    if(req.method==='POST' && url.pathname==='/stripe') return json(await this.stripePayment(await req.json()));
    if(req.method==='POST' && url.pathname==='/stripe-reverse') return json(await this.stripeReversal(await req.json()));
    if(url.pathname==='/appearances') {
      const rows=await this.ctx.storage.list({prefix:'appearance:',limit:5000});
      return json(Object.fromEntries([...rows].map(([k,v])=>[k.slice(11),v])));
    }
    // The gallery: every saved design anyone has changed from the default card, with its ratings.
    if(url.pathname==='/gallery') {
      const users=await this.ctx.storage.list({prefix:'user:',limit:5000});
      const votes=await this.ctx.storage.list({prefix:'votes:',limit:20000}), cards=[];
      for(const [k,state] of users) {
        const account=k.slice(5),prefs=cardDesignState(state);
        prefs.cardDesigns.forEach((design,slot)=>{
          if(isPlainDesign(design))return;
          const key=designKey(design);
          cards.push({account,slot,key,design,name:prefs.cardNames[slot],primary:slot===prefs.primaryCard,at:state.cardSavedAt?.[slot]??null,nickname:shownNickname(state),...tally(votes.get(`votes:${account}:${key}`))});
        });
      }
      return json({cards});
    }
    // The Arcana Cup for everyone: the bracket, settled results and placings. Other players'
    // entries stay hidden until entries close (only the count shows); live vote counts never show,
    // only each settled result's.
    // ?id=<n>: a past cup's results.
    if(url.pathname==='/cup') {
      const cup=this.cupFor(url.searchParams.get('id'));
      if(!cup)return json({error:'There is no such cup.'},404);
      const view=await this.ctx.storage.transaction(txn=>this.cupSettle(txn,this.now(),cup)),nicknames={},categories={};
      for(const [category,v] of Object.entries(view)) {
        const open=v.phase==='entries';
        categories[category]={phase:v.phase,count:v.entries.length,rounds:v.rounds,order:v.order,late:v.late,entries:open?[]:await Promise.all(v.entries.map(async e=>{
          nicknames[e.account]=shownNickname(await this.ctx.storage.get(`user:${e.account}`));
          return {...e,design:e.removed?null:e.design,...tally(await this.ctx.storage.get(`votes:${e.account}:${e.key}`))};
        }))};
      }
      // How many comments each matchup's thread has (never what they say or how the vote stands).
      const threadCounts={};
      for(const category of Object.keys(CATEGORIES)) {
        const pre=`cup:${cup.id}:${category}:thread:`;threadCounts[category]={};
        for(const [k,v] of await this.ctx.storage.list({prefix:pre}))threadCounts[category][k.slice(pre.length)]=(v??[]).filter(c=>!c.removed).length;
      }
      return json({cup:{...cup,tied:await this.ctx.storage.get(`cup:${cup.id}:tied`)??{}},categories,nicknames,threadCounts,serverNow:this.now()});
    }
    // The newest 150 epic and legendary pulls, with each puller's shown nickname. The first call
    // fills the log from the pack receipts opened before it existed.
    if(url.pathname==='/pulls') {
      await this.backfillPulls();
      const pulls=[...(await this.ctx.storage.list({prefix:'pull:'})).values()].sort((a,b)=>b.at-a.at).slice(0,150);
      const nicknames={};
      for(const a of new Set(pulls.map(p=>p.account)))nicknames[a]=shownNickname(await this.ctx.storage.get(`user:${a}`));
      return json({pulls:pulls.map(p=>({...p,nickname:nicknames[p.account]}))});
    }
    // Winter Mini Fantasy lineups (lib/mini-fantasy.js), each with its entrant's shown nickname. A night's
    // picks stay hidden until it locks: before then only who has entered shows.
    if(url.pathname==='/mini-fantasy') {
      const now=this.now(),locks=new Map((this.miniNights??miniNights()).map(n=>[n.key,n.lock])),nicknames={};
      const entries=[...(await this.ctx.storage.list({prefix:'mfl:'})).values()].filter(e=>locks.has(e.night));
      for(const a of new Set(entries.map(e=>e.account)))nicknames[a]=shownNickname(await this.ctx.storage.get(`user:${a}`));
      return json({serverNow:now,entries:entries.map(e=>({...(now>=locks.get(e.night)?e:{account:e.account,night:e.night,at:e.at}),nickname:nicknames[e.account]}))});
    }
    // A player post's image (lib/feed.js): ?post and ?n, served with the type its bytes showed.
    if(url.pathname==='/media') {
      const post=url.searchParams.get('post'),n=Number(url.searchParams.get('n'));
      const row=isPostId(post)&&post.startsWith('u:')&&Number.isInteger(n)&&n>=0&&n<MAX_IMAGES&&await this.ctx.storage.get(`media:${post}:${n}`);
      if(!row)return json({error:'Not found.'},404);
      return new Response(row.bytes,{headers:{'Content-Type':row.type}});
    }
    // A comment's picture: ?post and ?comment.
    if(url.pathname==='/cmedia') {
      const post=url.searchParams.get('post'),comment=url.searchParams.get('comment');
      const row=isPostId(post)&&post.startsWith('u:')&&/^[a-z0-9]+-\d{1,10}$/.test(comment??'')&&await this.ctx.storage.get(`cmedia:${post}:${comment}`);
      if(!row)return json({error:'Not found.'},404);
      return new Response(row.bytes,{headers:{'Content-Type':row.type}});
    }
    // The Feed (lib/feed.js): FEED_PAGE posts older than ?before, newest first, or the one ?post,
    // each with its reactions and comments, plus the shown nickname of everyone in them. ?account
    // keeps one player's posts (their profile's Feed tab). ?type keeps one kind (FEED_TYPES), and
    // ?sort=top or trending ranks by score (postScore), paged by ?offset instead of ?before.
    if(url.pathname==='/feed') {
      await this.backfillPulls();await this.backfillPosts();
      const one=url.searchParams.get('post'),before=Number(url.searchParams.get('before'))||Infinity,who=url.searchParams.get('account');
      const type=feedTypesOf(url.searchParams.get('type')),exclude=feedExcludesOf(url.searchParams.get('exclude')),sort=feedSortOf(url.searchParams.get('sort')),offset=Math.max(0,Math.floor(Number(url.searchParams.get('offset'))||0));
      if(who!=null&&!/^\d{1,10}$/.test(who))return json({error:'Invalid account.'},400);
      const from=url.searchParams.get('from')==null?null:new Set(url.searchParams.get('from').split(',').filter(a=>/^\d{1,10}$/.test(a)).slice(0,150));
      const range=feedRangeOf(url.searchParams.get('range')),pinId=await this.ctx.storage.get('feed-pin');
      let posts,pinned=null;
      if(one) {
        if(!isPostId(one))return json({error:'Choose a post.'},400);
        const p=await this.postById(one);posts=p?[p]:[];
      } else {
        const rows=who==null?[...await this.ctx.storage.list({prefix:'post:'})]:[...await this.ctx.storage.list({prefix:`post:c:${who}:`}),...await this.ctx.storage.list({prefix:`post:u:${who}:`})];
        const cards=rows.map(([k,v])=>({id:k.slice(5),...v}));
        const pulls=mergePulls(dedupePulls([...(await this.ctx.storage.list({prefix:'pull:'}))].map(([k,v])=>({id:`p:${k.slice(5)}`,kind:'pull',...v})),k=>itemByKey(k)?.rarity==='arcana')).filter(p=>who==null||String(p.account)===who);
        posts=[...cards,...pulls].filter(p=>feedShows(type,exclude,p));
        if(from)posts=posts.filter(p=>from.has(String(p.account)));
        // Fav's pinned post leads the first page of the whole Feed and is left out of the rest.
        if(pinId){
          if(who==null&&!from&&before===Infinity&&!offset){const p=await this.postById(pinId);if(p&&feedShows(type,exclude,p))pinned={...p,pinned:true};}
          if(who==null)posts=posts.filter(p=>p.id!==pinId);
        }
        if(sort==='top'&&range!=='all')posts=posts.filter(p=>p.at>=Date.now()-FEED_RANGES[range].ms);
        if(sort==='new')posts=posts.filter(p=>p.at<before).sort((a,b)=>b.at-a.at);
        else {
          const reacts=await this.ctx.storage.list({prefix:'react:'}),comments=await this.ctx.storage.list({prefix:'comments:'}),polls=await this.ctx.storage.list({prefix:'poll:'});
          for(const p of posts)p.score=postScore(reacts.get(`react:${p.id}`),comments.get(`comments:${p.id}`),polls.get(`poll:${p.id}`));
          posts=sortFeed(posts,sort,Date.now()).slice(offset);
        }
      }
      const more=posts.length>FEED_PAGE;posts=posts.slice(0,FEED_PAGE);
      if(pinned)posts.unshift(pinned);
      const nicknames={};
      for(const p of posts) {
        p.reactions=reactionTally(await this.ctx.storage.get(`react:${p.id}`));
        p.comments=await this.ctx.storage.get(`comments:${p.id}`)??[];
        if(p.poll)p.poll={...p.poll,votes:pollTally(await this.ctx.storage.get(`poll:${p.id}`),p.poll)};
        for(const a of [p.account,...p.comments.map(c=>c.account)])if(!(a in nicknames))nicknames[a]=shownNickname(await this.ctx.storage.get(`user:${a}`));
      }
      return json({posts,more,nicknames});
    }
    const account=url.searchParams.get('account');
    if(!/^\d{1,10}$/.test(account??'')) return json({error:'Invalid account.'},400);
    // Each saved design's ratings (lib/card-ratings.js), by the design's fingerprint.
    if(req.method==='GET' && url.pathname==='/ratings') {
      const state=await this.ctx.storage.get(`user:${account}`);
      const designs=state?cardDesignState(state).cardDesigns:[];
      const cards=await Promise.all(designs.map(async(design,slot)=>{
        if(!design)return null;
        const key=designKey(design);
        return {slot,key,...tally(await this.ctx.storage.get(`votes:${account}:${key}`))};
      }));
      return json({cards});
    }
    // The player card copies someone pulled from player packs (lib/player-packs.js openPlayerPack), oldest
    // first: [{ id, account, pos, rarity, entry, main: { stat, pct }, subs, at }]. Public, like a collection.
    // builds: { player account: the card they built for that player (lib/player-collection.js makeBuild) }.
    if(req.method==='GET' && url.pathname==='/player-inventory')return json({cards:await this.playerCardsOwned(this.ctx.storage,account),builds:await this.ctx.storage.get(`pbuilds:${account}`)??{}});
    // One player's pack cards, stored or derived: vote counts only, never who voted what (like
    // /ratings). designs: the four voted ones in order. arcana: their Arcana Cup podium cards (always
    // read from the Cup, never frozen per player), each { entry, key, design, main, category, place }; the
    // entry's design is already public on /cup. locks: the slots locked until packs open. The
    // owner's self-rating is public on purpose.
    if(req.method==='GET' && url.pathname==='/player-cards') {
      // After the lock: locked, with the frozen slots (designs are public, as in the Gallery), the
      // frozen designs' vote counts and self-ratings, and which are tied (the owner's rating decides).
      // tiebreak: the tiebreak window is open, so tied cards can pick now.
      const state=await this.ctx.storage.get(`user:${account}`),locked=!beforeLock(this.now());
      const frozen=locked&&await this.ctx.storage.transaction(txn=>this.packSlots(txn,account));
      const designs=locked?(frozen.designs??[]):await this.packDesigns(this.ctx.storage,account,state);
      const lockedInfo=locked?{slots:frozen.slots,tiebreak:tiebreakOpen(this.now()),tied:designs.filter(d=>selfDecides(designs,d.slot)).map(d=>d.slot)}:{};
      // Once every bracket is awarded the podiums are stored: read them, no settle.
      const podiums=await this.storedPodiums(this.ctx.storage)??await this.ctx.storage.transaction(txn=>this.cupPodiums(txn));
      const arcana=this.arcanaFor(podiums,account,state);
      return json({locked,designs:designs.map(({votes,design,designKey,...d})=>({...d,...tally(votes)})),arcana:arcana.map(({entry,key,design,main,category,place})=>({entry,key,design,main,category,place})),locks:[...packLocksOf(state,this.now())].sort((a,b)=>a-b),...lockedInfo});
    }
    // Anyone's achievement progress, for their profile. Counting scans the whole vault, so each
    // account's answer is kept for 5 minutes.
    if(req.method==='GET' && url.pathname==='/achievements') {
      const cached=(this.achievementCache??=new Map()).get(account);
      if(cached&&cached.at>Date.now()-300000)return json(cached.value);
      const saved=await this.ctx.storage.get(`user:${account}`);
      const value=saved?{facts:await this.achievementFacts(this.ctx.storage,account,saved),claims:saved.achievementClaims??{}}:{facts:{},claims:{}};
      this.achievementCache.set(account,{at:Date.now(),value});
      return json(value);
    }
    if(req.method==='GET') {
      const state=await this.ctx.storage.get(`user:${account}`);
      // Followers: other players whose following list has this account (as in achievementFacts).
      let followers=0;
      for(const [k,u] of await this.ctx.storage.list({prefix:'user:',limit:20000}))if(k!==`user:${account}`&&(u?.following??[]).includes(String(account)))followers++;
      return json({followers,following:(state?.following??[]).length,inventory:state?.inventory??{},screens:state?.screens??[],achievements:state?.achievementClaims??{},equipment:state?.equipment??null,nickname:shownNickname(state),background:state?.profileBackground??null,wrappedPin:state?.wrappedPin??null,cardSavedAt:state?.cardSavedAt??[],...(state?cardDesignState(state):{})});
    }
    let body;try {body=await req.json();} catch {return json({error:'Invalid request.'},400);}
    // Which designs this player has rated, and how: "<owner>:<design key>" → rating. A read, so
    // no receipt.
    if(body.action==='my-votes') {
      const mine={};
      for(const [k,v] of await this.ctx.storage.list({prefix:'votes:',limit:20000}))if(v?.[account])mine[k.slice(6)]=v[account];
      return json({votes:mine});
    }
    // This player's Arcana Cup entries and their pick in each match. A read, so no receipt.
    if(body.action==='cup-mine') {
      const cup=this.cupFor(body.cup);
      if(!cup)return json({error:'There is no such cup.'},400);
      const p=`cup:${cup.id}:`,votes={};
      for(const category of Object.keys(CATEGORIES))for(const [k,v] of await this.ctx.storage.list({prefix:`${p}${category}:votes:`}))if(v?.[account])votes[`${category}:${k.slice(`${p}${category}:votes:`.length)}`]=v[account];
      return json({entries:(await this.cupEntries(this.ctx.storage,cup)).filter(e=>e.account===account&&!e.removed),votes,strikes:await this.ctx.storage.get(`${p}strikes:${account}`)??0,maxStrikes:MAX_STRIKES});
    }
    // A matchup's discussion thread. While the match is live it opens only once you have voted in it
    // (or own a card in it, or are Fav); then it also shows the live vote count. A read, so no receipt.
    if(body.action==='cup-thread') {
      const category=categoryOf(body.category),cup=this.cupFor(body.cup);
      if(!category)return json({error:'Choose Artistic or Funny.'},400);
      if(!cup)return json({error:'There is no such cup.'},400);
      const now=this.now(),found=await this.ctx.storage.transaction(txn=>this.cupMatch(txn,now,category,String(body.match??''),account,cup));
      if(!found)return json({error:'That matchup is not in the bracket yet.'},400);
      const {m,votes,pick,access}=found,tk=`cup:${cup.id}:${category}:thread:${m.id}`,comments=await this.ctx.storage.get(tk)??[];
      if(!access.read)return json({locked:true,count:comments.filter(c=>!c.removed).length,live:isVotable(m,now),serverNow:now});
      const counts=m.result?m.result.votes:countVotes(m,votes);
      const nicknames={};
      for(const a of new Set(comments.map(c=>c.account)))nicknames[a]=shownNickname(await this.ctx.storage.get(`user:${a}`));
      return json({comments,nicknames,counts,mine:pick,canComment:access.write,live:isVotable(m,now),serverNow:now});
    }
    // Fav's view of every entry, hidden or not, with each player's strikes. A read, so no receipt.
    if(body.action==='cup-all') {
      if(!isAdmin(account))return json({error:'Only Fav can review entries.'},403);
      const p=`cup:${this.cup.id}:strikes:`,strikes={},nicknames={},entries=await this.cupEntries(this.ctx.storage);
      for(const [k,v] of await this.ctx.storage.list({prefix:p}))strikes[k.slice(p.length)]=v;
      for(const a of new Set(entries.map(e=>e.account)))nicknames[a]=shownNickname(await this.ctx.storage.get(`user:${a}`));
      return json({entries,strikes,nicknames,maxStrikes:MAX_STRIKES});
    }
    // The facts behind this player's achievements. A read, so no receipt.
    if(body.action==='achievements') {
      const saved=await this.ctx.storage.get(`user:${account}`);
      if(!saved)return json({facts:{},claims:{}});
      return json({facts:await this.achievementFacts(this.ctx.storage,account,saved),claims:saved.achievementClaims??{}});
    }
    // Every pack this player has opened, from their pack receipts (lib/feed.js packHistory). Their own
    // only: the account is the signed-in one. A read, so no receipt.
    // Your own Winter Mini Fantasy lineups, every night, picks shown. A read, so no receipt.
    if(body.action==='mini-mine')return json({entries:[...(await this.ctx.storage.list({prefix:'mfl:'})).values()].filter(e=>e.account===account),serverNow:this.now()});
    if(body.action==='pack-history')return json({packs:packHistory(await this.ctx.storage.list({prefix:`receipt:${account}:`}))});
    // A phone signs up for push notifications of this player's notices, or stops (src/webpush.js).
    // Only the browsers' own push services are taken; a player keeps their newest few phones.
    if(body.action==='push-subscribe'||body.action==='push-unsubscribe') {
      const key=`push:${account}`,endpoint=body.action==='push-subscribe'?body.sub?.endpoint:body.endpoint;
      if(!pushEndpointOk(endpoint))return json({error:'Unknown push service.'},400);
      const subs=(await this.ctx.storage.get(key)??[]).filter(s=>s.endpoint!==endpoint);
      if(body.action==='push-subscribe') {
        const sub=cleanSubscription(body.sub);
        if(!sub)return json({error:'Invalid push subscription.'},400);
        subs.push({...sub,at:Date.now()});
      }
      const kept=subs.slice(-MAX_PUSH_SUBS);
      kept.length?await this.ctx.storage.put(key,kept):await this.ctx.storage.delete(key);
      return json({push:kept.length});
    }
    // Fav's list of players banned from the Feed (lib/feed.js setBan), with their shown nicknames.
    if(body.action==='feed-bans') {
      if(!isAdmin(account))return json({error:'Only Fav can see bans.'},403);
      const bans=await this.ctx.storage.get('feed-bans')??{},nicknames={};
      for(const a of Object.keys(bans))nicknames[a]=shownNickname(await this.ctx.storage.get(`user:${a}`));
      return json({bans,nicknames});
    }
    try {
      // A player pack draws from the pool file, fetched before the transaction.
      // A lineup can do without it: built cards still play.
      const pool=['open-player','build-player'].includes(body.action)?await this.packPool():body.action==='mini-lineup'?await this.packPool().catch(()=>[]):null;
      const result=await this.ctx.storage.transaction(async txn=>{
        // Settle the Cup before reading the caller's row, so a prize it sends them is in `saved`.
        if(CUP_SETTLING.has(body.action))await this.cupSettle(txn,this.now(),body.action==='pack-cards'?this.arcanaCup:this.cup);
        const key=`user:${account}`, saved=await txn.get(key);
        CUP_TOUCHED.set(txn,new Set());
        if(body.action==='session') {
          let state=grantLogin(saved);
          if(state.screenPackRecovery!=='images-v1')state=restoreScreenPacks(state,await txn.list({prefix:`receipt:${account}:`}));
          if(!state.arcanaRecycleRepack&&REPACK_ACCOUNTS.has(String(account)))state=repackRecycledArcana(state,await txn.list({prefix:`receipt:${account}:`}));
          state=refillPlayerPacks(applyPackGrants(state,Date.now(),account),this.now());state=applyPlayerPackGrants(state,this.now());await txn.put(key,state);return {state};
        }
        if(!saved) throw new Error('Load your collection first.');
        if(!/^[\w-]{16,80}$/.test(body.requestId??'')) throw new Error('Invalid request ID.');
        const receipt=`receipt:${account}:${body.requestId}`, old=await txn.get(receipt);
        if(old) {
          if(old.action!==body.action) throw new Error('Request ID already used.');
          // Feed receipts intentionally keep only the post id. On a safe retry, read the current
          // value back so the browser receives the same response shape as the original request.
          if(old.action==='react')return {...old.result,state:saved,reactions:reactionTally(await txn.get(`react:${old.result.post}`))};
          if(old.action==='post')return {state:saved,post:await this.postById(old.result.post,txn)};
          if(old.action==='post-delete')return {state:saved,removed:old.result.post};
          if(old.action==='poll-vote'){const p=await this.postById(old.result.post,txn);return {state:saved,post:old.result.post,votes:p?.poll?pollTally(await txn.get(`poll:${old.result.post}`),p.poll):[]};}
          if(['comment','comment-delete','comment-react'].includes(old.action))return {...old.result,state:saved,comments:await txn.get(`comments:${old.result.post}`)??[]};
          return {...old.result,state:saved};
        }
        let result;
        if(body.action==='open') result=rollPack(saved,body.packIndex,secureRandom);
        // A Winter player pack: five copies, one per position, each with its main and two subs. Copies are
        // stored apart from the user row (pcards:), one row per pack, so the row never outgrows storage.
        else if(body.action==='open-player') {
          const at=this.now(),state=spendPlayerPack(refillPlayerPacks(saved,at),at);
          const pulls=openPlayerPack(pool,secureRandom).map((c,i)=>({id:`${body.requestId}:${i}`,...c,at}));
          await txn.put(`pcards:${account}:${String(at).padStart(15,'0')}:${body.requestId}`,pulls);
          result={state,pulls};
        }
        // Your card for one player: a main you pulled and two subs you rolled for them at that rarity.
        else if(body.action==='build-player') {
          if(!(this.buildsOpen??PLAYER_BUILDS_OPEN)) throw new Error('Building cards opens with Winter Fantasy. Your pulls are saved.');
          const player=pool.find(p=>Number(p.account)===Number(body.player));
          if(!player) throw new Error('That player has no cards.');
          const build={...makeBuild(player,await this.playerCardsOwned(txn,account),{key:String(body.key??''),main:String(body.main??''),subs:Array.isArray(body.subs)?body.subs.slice(0,8):[]}),at:this.now()};
          const builds={...(await txn.get(`pbuilds:${account}`)??{}),[build.account]:build};
          await txn.put(`pbuilds:${account}`,builds);
          result={state:saved,build,builds};
        }
        // Your Winter Mini Fantasy lineup for a night: five players you've built cards for, each card's
        // bonuses copied in as they are now. Refused once the night locks (the Worker's clock).
        else if(body.action==='mini-lineup') {
          if(!(this.buildsOpen??PLAYER_BUILDS_OPEN)) throw new Error('Winter Fantasy lineups open with card building.');
          // Any player you've pulled can play: your build, else their default card (lib/player-collection.js).
          const cards=fantasyCards(pool,await this.playerCardsOwned(txn,account),await txn.get(`pbuilds:${account}`)??{});
          const lineup=checkLineup(cards,{night:String(body.night??''),picks:body.picks,captain:body.captain},this.miniNights??miniNights(),this.now());
          const entry={account,...lineup,at:this.now()};
          await txn.put(`mfl:${lineup.night}:${account}`,entry);
          result={state:saved,entry};
        }
        else if(body.action==='claim-bonus') {
          if(!['feedback','tour','discord'].includes(body.source)) throw new Error('Choose a valid pack offer.');
          const claims={...(saved.bonusPackClaims??{})};
          if(claims[body.source] || saved.bonusPackClaimed===body.source || saved.bonusPackClaimed===true) return {state:saved,source:body.source,alreadyClaimed:true};
          claims[body.source]=true;
          result={state:{...saved,packs:[...(saved.packs??[]),'common'],bonusPackClaims:claims},source:body.source};
        }
        // Something the browser did that the Worker can't see (lib/achievement-events.js). Only your own
        // account is credited, once each.
        else if(body.action==='record-event') {
          if(!['heroGrid','draft'].includes(body.event))throw new Error('Unknown event.');
          result={state:saved.achievementEvents?.[body.event]?saved:{...saved,achievementEvents:{...(saved.achievementEvents??{}),[body.event]:Date.now()}}};
        }
        else if(body.action==='claim-achievement')result={state:claimAchievement(saved,String(body.id??''),await this.achievementFacts(txn,account,saved)),id:String(body.id)};
        else if(body.action==='recycle') result=recycleCards(saved,body.selections);
        else if(body.action==='open-arcana') result=openArcanaUpgrade(saved);
        else if(['buy','shop-purchases','refund-request','shop-payments','shop-assign','buy-slot','gift-item','commission','shop-orders','shop-order-close'].includes(body.action)&&!this.shopOn) throw new Error('The shop is not open yet.');
        else if(body.action==='buy') result=buyItem(saved,String(body.item??''));
        // Your bundles from the last REFUND_WINDOW_MS, for the shop's refund button.
        else if(body.action==='shop-purchases') {
          const purchases=[];
          for(const key of (saved.tokenPayments??[]).slice(-20).filter(k=>k.startsWith('stripe:'))) {
            const row=await txn.get(key);
            if(row?.account===String(account)&&this.now()-row.at<REFUND_WINDOW_MS)purchases.push({id:key.slice(7),amount:row.amount,tokens:row.tokens,at:row.at,status:row.status,refundRequested:row.refundRequested??null});
          }
          result={state:saved,purchases};
        }
        // A refund request (lib/shop.js refundable): marked here once, then the browser files the ticket.
        else if(body.action==='refund-request') {
          const id=String(body.payment??''),key=`stripe:${id}`,row=/^cs_\w{6,200}$/.test(id)&&await txn.get(key);
          if(!row||row.account!==String(account))throw new Error('That purchase is not yours.');
          if(row.refundRequested)throw new Error('You already asked for a refund on that one.');
          if(!refundable(row,account,this.now()))throw new Error('Refunds are only for the first 24 hours after buying.');
          await txn.put(key,{...row,refundRequested:this.now()});
          result={state:saved,refund:{id,amount:row.amount,tokens:row.tokens,at:row.at,unspent:Math.min(row.tokens,saved.tokens??0)}};
        }
        else if(body.action==='buy-slot') result=buySlot(saved);
        // A card bought for another player (lib/shop.js giftItem); they get the gift notice.
        else if(body.action==='gift-item') {
          const target=String(body.target??'');
          if(!/^\d{1,10}$/.test(target))throw new Error('Choose a player.');
          if(target===account)throw new Error('Buy it in the shop instead.');
          const to=await txn.get(`user:${target}`);
          if(!to)throw new Error("That player hasn't connected Steam yet.");
          const sent=giftItem(saved,to,{key:String(body.item??''),from:account,fromName:shownNickname(saved),note:body.note});
          await txn.put(`user:${target}`,sent.recipient);
          result={state:sent.sender,sent:{target,item:body.item,price:sent.price}};
        }
        // A commission (lib/shop.js orderCommission): tokens now, Fav makes it with the player.
        else if(body.action==='commission') {
          const {state,order}=orderCommission(saved,body,this.now());
          const id=`${order.at}:${account}`;
          await txn.put(`order:${id}`,{...order,account});
          result={state,order:{id,...order}};
        }
        else if(body.action==='shop-orders') {
          if(!isAdmin(account))throw new Error('Only Fav can see orders.');
          const orders=[...await txn.list({prefix:'order:'})].map(([k,o])=>({id:k.slice(6),...o}));
          const nicknames={};for(const o of orders)nicknames[o.account]??=shownNickname(await txn.get(`user:${o.account}`));
          result={state:saved,orders,nicknames};
        }
        // Fav closes an order as done, or refunds its tokens.
        else if(body.action==='shop-order-close') {
          if(!isAdmin(account))throw new Error('Only Fav can close orders.');
          const id=String(body.order??''),order=await txn.get(`order:${id}`);
          if(order?.status!=='open')throw new Error('That order is not open.');
          if(!['done','refunded'].includes(body.status))throw new Error('Choose done or refunded.');
          // A refund needs somewhere to go: the order stays open rather than losing the tokens.
          const owner=order.account===String(account)?null:await txn.get(`user:${order.account}`);
          if(body.status==='refunded'&&order.account!==String(account)&&!owner)throw new Error("That player's collection is gone, so there's nowhere to refund to.");
          await txn.put(`order:${id}`,{...order,status:body.status,closedAt:this.now()});
          if(body.status==='refunded') {
            if(!owner)result={state:refundCommission(saved,order)};
            else {await txn.put(`user:${order.account}`,refundCommission(owner,order));result={state:saved};}
          } else result={state:saved};
        }
        // Fav: paid checkouts whose account has no collection, and giving one to a player.
        else if(body.action==='shop-payments') {
          if(!isAdmin(account))throw new Error('Only Fav can see payments.');
          // Unmatched payments, and refund requests Fav hasn't refunded in Stripe yet.
          result={state:saved,payments:Object.fromEntries([...await txn.list({prefix:'stripe:'})].filter(([,r])=>r.status==='unmatched'||(r.refundRequested&&r.status==='credited')).map(([k,r])=>[k.slice(7),r]))};
        }
        else if(body.action==='shop-assign') {
          if(!isAdmin(account))throw new Error('Only Fav can assign payments.');
          const id=String(body.payment??''),row=await txn.get(`stripe:${id}`),target=String(body.target??''),user=await txn.get(`user:${target}`);
          if(row?.status!=='unmatched')throw new Error('That payment is not waiting.');
          if(!/^\d{1,10}$/.test(target)||!user)throw new Error('That player has no collection yet.');
          const credited=creditTokens(user,row.tokens,`stripe:${id}`);
          await txn.put(`stripe:${id}`,{...row,status:'credited',account:target,assignedAt:this.now()});
          if(target===String(account))result={state:credited};
          else {await txn.put(`user:${target}`,credited);result={state:saved};}
        }
        // cardSavedAt: when each card's design last changed (the Gallery's Newest sort).
        else if(body.action==='equip') {
          const slot=body.cardSlot??saved.primaryCard??0,before=cardDesignState(saved).cardDesigns[slot];
          // A locked pack card (pack-lock) can't be re-saved or cleared until packs open.
          if(packLocksOf(saved,this.now()).has(slot))throw new Error(LOCKED_DESIGN);
          // After the close, freeze before a pack card's design changes, so the freeze keeps it. Pack
          // cards are derived from slots (lib/pack-card-list.js), so any save can change which designs
          // they are (a new design in an earlier slot moves the four): freeze first whenever the list
          // or one of its designs would change. A late freeze equals one at the close.
          const next=saveCardDesign(saved,body.equipment,body.cardSlot);
          if(!beforeLock(this.now())) {
            const was=packCardList({...saved,cardDesigns:cardDesignState(saved).cardDesigns}),will=packCardList({...next,cardDesigns:cardDesignState(next).cardDesigns});
            const inList=was.voted.some(p=>p.slot===slot);
            const keys=await this.nominatedKeys(txn,account,saved),after=next.cardDesigns[slot];
            if(inList||JSON.stringify(was)!==JSON.stringify(will)||(before&&keys.has(designKey(before)))||(after&&keys.has(designKey(after))))await this.packSlots(txn,account,true);
          }
          const savedAt=Array.from({length:slotCount(saved)},(_,i)=>saved.cardSavedAt?.[i]??null);
          const design=next.cardDesigns[slot],changed=!before||designKey(before)!==designKey(design);
          let posts=Array.from({length:slotCount(saved)},(_,i)=>saved.lastPosts?.[i]??null);
          if(changed) {
            const now=Date.now();savedAt[slot]=now;
            // A changed design goes in the Feed (lib/feed.js cardPostId), unless the player turned
            // card posts off.
            if(!isPlainDesign(design)&&feedAutoOf(saved).cards) {
              const lastId=posts[slot],last=lastId&&await txn.get(`post:${lastId}`);
              const id=cardPostId(account,slot,now,last&&{id:lastId,at:last.at});
              // Past the window the old post is replaced, with its reactions and comments.
              if(lastId&&id!==lastId) {
                for(const c of await txn.get(`comments:${lastId}`)??[])if(c.image)await txn.delete(`cmedia:${lastId}:${c.id}`);
                for(const k of [`post:${lastId}`,`react:${lastId}`,`comments:${lastId}`])await txn.delete(k);
                if(await txn.get('feed-pin')===lastId)await txn.delete('feed-pin');
              }
              await txn.put(`post:${id}`,{kind:'card',account,slot,design,at:now});
              posts=posts.map((p,i)=>i===slot?id:p);
            }
          }
          result={state:{...next,cardSavedAt:savedAt,lastPosts:posts}};
        }
        else if(body.action==='card-settings')result={state:setCardPreferences(saved,body)};
        else if(body.action==='card-name')result={state:setCardName(saved,body.cardSlot,body.name)};
        else if(body.action==='card-order')result={state:setCardOrder(saved,body.order)};
        else if(body.action==='nickname')result={state:setNickname(saved,body)};
        else if(body.action==='profile-background')result={state:setProfileBackground(saved,body)};
        else if(body.action==='wrapped-pin')result={state:setWrappedPin(saved,body)};
        else if(body.action==='gift') {
          // Fav only: packs, card items or a loading screen into another player's collection, with a
          // notice they see next visit.
          if(!isAdmin(account))throw new Error('Only Fav can gift packs.');
          const target=String(body.target??'');
          if(!/^\d{1,10}$/.test(target))throw new Error('Choose a player.');
          const targetKey=`user:${target}`,given=giftPacks((target===account?saved:await txn.get(targetKey))??grantLogin(null),body);
          if(target===account)result={state:given,gift:{target,kind:body.kind??'pack',tier:body.tier,item:body.item,count:body.count}};
          else {await txn.put(targetKey,given);result={state:saved,gift:{target,kind:body.kind??'pack',tier:body.tier,item:body.item,count:body.count}};}
        }
        // A player sending another a pack from their own inventory (lib/pack-gifts.js sendPack).
        else if(body.action==='send-pack') {
          const target=String(body.target??'');
          if(!/^\d{1,10}$/.test(target))throw new Error('Choose a player.');
          if(target===account)throw new Error("You can't send a pack to yourself.");
          const to=await txn.get(`user:${target}`);
          if(!to)throw new Error("That player hasn't connected Steam yet.");
          const sent=sendPack(grantLogin(saved),to,{index:body.packIndex,from:account,fromName:shownNickname(saved),note:body.note});
          await txn.put(`user:${target}`,sent.recipient);
          result={state:sent.sender,sent:{target,pack:sent.pack}};
        }
        else if(body.action==='gifts-seen')result={state:clearGifts(saved)};
        // The Feed (lib/feed.js): reactions and comments on any post, replies and reactions on its
        // comments; a comment notifies the post's owner, a reply the comment's writer.
        else if(['react','comment','comment-delete','comment-react'].includes(body.action)) {
          const post=String(body.post??''),owner=postOwner(post);
          const kind=body.action==='comment'?'comment':'react';
          if(body.action!=='comment-delete'&&isBanned(await txn.get('feed-bans'),account,Date.now(),kind))throw new Error(kind==='comment'?'Fav has banned you from commenting.':'Fav has banned you from reacting.');
          if(!await this.postById(post,txn))throw new Error('That post is gone.');
          if(body.action==='react') {
            const reactions=toggleReaction(await txn.get(`react:${post}`),account,body.emoji);
            await txn.put(`react:${post}`,reactions);
            result={state:saved,post,reactions:reactionTally(reactions)};
          } else if(body.action==='comment') {
            const now=Date.now();
            if(now-(saved.lastCommentAt??0)<COMMENT_GAP)throw new Error('Wait a moment before commenting again.');
            const image=body.image==null?null:decodeImage(body.image);
            const before=await txn.get(`comments:${post}`);
            const {comments,comment,parent}=addComment(before,{account,text:body.text,at:now,reply:body.reply,image});
            await txn.put(`comments:${post}`,comments);
            if(image)await txn.put(`cmedia:${post}:${comment.id}`,{type:comment.image.type,bytes:image});
            // The oldest comments fall off the end of the list; their pictures go with them.
            for(const gone of (before??[]).filter(c=>c.image&&!comments.some(x=>x.id===c.id)))await txn.delete(`cmedia:${post}:${gone.id}`);
            const notify=(to,kind)=>this.notify(txn,to,{kind,post,comment:comment.id,from:account,fromName:shownNickname(saved),text:plainMentions(comment.text).slice(0,120),at:now});
            if(parent&&parent.account!==account)await notify(parent.account,'reply');
            if(owner!==account&&owner!==parent?.account)await notify(owner,'comment');
            // @mentions (lib/mentions.js): anyone not already told above.
            for(const to of pingTargets(comment.text,body.mentions,account))if(to!==parent?.account&&to!==owner)await notify(to,'mention');
            result={state:{...saved,lastCommentAt:now},post,comments};
          } else if(body.action==='comment-react') {
            const comments=reactToComment(await txn.get(`comments:${post}`),String(body.comment??''),account,body.emoji);
            await txn.put(`comments:${post}`,comments);
            result={state:saved,post,comments};
          } else {
            const before=await txn.get(`comments:${post}`);
            const comments=deleteComment(before,String(body.comment??''),account,{owner,admin:isAdmin(account)});
            await txn.put(`comments:${post}`,comments);
            for(const gone of before.filter(c=>c.image&&!comments.find(x=>x.id===c.id)?.image))await txn.delete(`cmedia:${post}:${gone.id}`);
            result={state:saved,post,comments};
          }
        }
        // A player's own Feed post: text, images, a clip link and a highlighted game (lib/feed.js).
        else if(body.action==='post') {
          const now=Date.now();
          if(isBanned(await txn.get('feed-bans'),account,now,'post'))throw new Error('Fav has banned you from posting.');
          if(now-(saved.lastPostAt??0)<POST_GAP)throw new Error('Wait a moment before posting again.');
          if(!Array.isArray(body.images??[]))throw new Error('Choose images to add.');
          const images=(body.images??[]).slice(0,MAX_IMAGES+1).map(decodeImage),id=userPostId(account,now);
          const post=buildUserPost({account,at:now,text:body.text,clip:body.clip,game:body.game,images,poll:body.poll??null,wrapped:body.wrapped??null});
          await txn.put(`post:${id}`,post);
          for(let i=0;i<images.length;i++)await txn.put(`media:${id}:${i}`,{type:post.images[i].type,bytes:images[i]});
          for(const to of pingTargets(post.text,body.mentions,account))await this.notify(txn,to,{kind:'mention',post:id,from:account,fromName:shownNickname(saved),text:plainMentions(post.text).slice(0,120),at:now});
          result={state:{...saved,lastPostAt:now},post:{id,...post,...(post.poll?{poll:{...post.poll,votes:pollTally({},post.poll)}}:{}),reactions:{},comments:[]}};
        }
        // A vote on a poll post (lib/feed.js castPollVote): one choice each, changeable until it
        // ends. Banned from reacting means banned from voting.
        else if(body.action==='poll-vote') {
          const post=String(body.post??''),now=Date.now();
          if(!isPostId(post)||!post.startsWith('u:'))throw new Error('Choose a poll.');
          if(isBanned(await txn.get('feed-bans'),account,now,'react'))throw new Error('Fav has banned you from voting.');
          const stored=await txn.get(`post:${post}`);
          if(!stored)throw new Error('That post is gone.');
          const votes=castPollVote(await txn.get(`poll:${post}`),account,body.option??null,stored.poll,now);
          await txn.put(`poll:${post}`,votes);
          result={state:saved,post,votes:pollTally(votes,stored.poll)};
        }
        // The poster removes their post; Fav removes any (a saved card's or a pull's too), with its
        // images, reactions and comments.
        else if(body.action==='post-delete') {
          const post=String(body.post??'');
          if(!canRemovePost(post,account,isAdmin(account)))throw new Error('Only the poster can remove this post.');
          const stored=await this.postById(post,txn),row=post.startsWith('p:')?`pull:${post.slice(2)}`:`post:${post}`;
          if(!stored)throw new Error('That post is gone.');
          for(let i=0;i<(stored.images?.length??0);i++)await txn.delete(`media:${post}:${i}`);
          for(const c of await txn.get(`comments:${post}`)??[])if(c.image)await txn.delete(`cmedia:${post}:${c.id}`);
          for(const k of [row,`react:${post}`,`comments:${post}`,`poll:${post}`])await txn.delete(k);
          if(await txn.get('feed-pin')===post)await txn.delete('feed-pin');
          result={state:saved,removed:post};
        }
        // Fav removes a player from the site (lib/removed-accounts.js): everything purgeAccount
        // deletes. The Worker also clears their scout entry and refuses their sign-ins.
        else if(body.action==='account-purge') {
          if(!isAdmin(account))throw new Error('Only Fav can remove players.');
          const target=String(body.target??'');
          if(!/^\d{1,10}$/.test(target))throw new Error('Choose a player.');
          if(target===account)throw new Error("That account can't be removed.");
          result={state:forgetPlayer(saved,target),target,removed:await purgeAccount(txn,target,this.now(),account)};
        }
        // Fav pins one post to the top of the Feed, or unpins it (body.pinned false).
        else if(body.action==='post-pin') {
          if(!isAdmin(account))throw new Error('Only Fav can pin posts.');
          const post=String(body.post??'');
          if(!isPostId(post))throw new Error('Choose a post.');
          if(body.pinned===false){if(await txn.get('feed-pin')===post)await txn.delete('feed-pin');}
          else{if(!await this.postById(post,txn))throw new Error('That post is gone.');await txn.put('feed-pin',post);}
          result={state:saved,post};
        }
        // Fav sends a post (a poll, an update) to every player's notices. Pressing it again on the
        // same post replaces the earlier one instead of stacking. Fav gets a copy too, to see what
        // players get; it goes back as this action's state, since that is what is saved for Fav.
        else if(body.action==='post-notify') {
          if(!isAdmin(account))throw new Error('Only Fav can notify players.');
          const post=String(body.post??'');
          if(!isPostId(post))throw new Error('Choose a post.');
          const stored=await this.postById(post,txn);
          if(!stored)throw new Error('That post is gone.');
          const text=String(body.text??'').trim().slice(0,120)||plainMentions(stored.text??'').slice(0,120)||'New from Fav',now=Date.now();
          const notice={kind:'announce',post,from:account,fromName:'Fav',text,at:now};
          let sent=0,mine=saved;
          const withNotice=(state)=>pushNotice({...state,notices:(state.notices??[]).filter(n=>!(n.kind==='announce'&&n.post===post))},notice);
          for(const [k,state] of await txn.list({prefix:'user:',limit:5000})) {
            const to=k.slice(5);
            if(await this.skipAppNotice(txn,to,state,notice))continue;
            if(to===account)mine=withNotice(saved);
            else await txn.put(k,withNotice(state));
            sent++;
            await this.queuePush(txn,to,notice);
          }
          result={state:mine,post,sent};
        }
        // Fav bans a player from posting, commenting or reacting (body.scope, all three when left
        // out), for some days or until lifted.
        else if(body.action==='ban') {
          if(!isAdmin(account))throw new Error('Only Fav can ban players.');
          if(String(body.target)===account)throw new Error("You can't ban yourself.");
          const days=body.days==null?null:Number(body.days);
          if(days!=null&&!(Number.isInteger(days)&&days>0&&days<=365))throw new Error('Choose 1 to 365 days.');
          const bans=setBan(await txn.get('feed-bans'),body.target,body.banned!==false,{at:Date.now(),days,...(body.scope==null?{}:{scope:body.scope})});
          await txn.put('feed-bans',bans);
          result={state:saved,bans};
        }
        else if(body.action==='follow')result={state:setFollow(saved,account,body.target,body.follow!==false)};
        else if(body.action==='block')result={state:setBlock(saved,account,body.target,body.block!==false)};
        else if(body.action==='feed-auto')result={state:saveSharing(saved,body)};
        else if(body.action==='notices-seen')result={state:readNotices(saved,Date.now(),body.ids)};
        else if(body.action==='rate') {
          // One vote per voter per design, never your own; the design is read here, not sent.
          const target=String(body.target??'');
          if(!/^\d{1,10}$/.test(target))throw new Error('Choose a player card.');
          if(target===account)throw new Error("Rate other players' cards, not your own.");
          const owner=await txn.get(`user:${target}`);
          if(!owner||!Number.isInteger(body.cardSlot)||body.cardSlot<0||body.cardSlot>=slotCount(owner))throw new Error('Choose one of their cards.');
          const design=cardDesignState(owner).cardDesigns[body.cardSlot];
          if(!design)throw new Error('That card has no saved design.');
          const key=designKey(design),votesKey=`votes:${target}:${key}`;
          // After the lock votes still count, but the owner's pack cards freeze first, so this vote
          // doesn't move them.
          if(!beforeLock(this.now()))await this.packSlots(txn,target);
          const votes=castVote(await txn.get(votesKey),account,body.rating??null);
          await txn.put(votesKey,votes);
          result={state:saved,rating:{slot:body.cardSlot,key,mine:votes[account]??null,...tally(votes)}};
        }
        else if(body.action==='pack-cards') {
          // The owner's own choice of pack cards (spec 1, 1.1, 2.3): up to 4 voted designs, each with
          // its main bonus stat (null = the default for their position), and optionally main stats
          // for their arcana cards (arcana: [{entry, main}], only entries of theirs on the Arcana Cup
          // podium; stored as packArcanaMains by entry id, null clears). Until this is sent, pack
          // cards are derived from slots (lib/pack-card-list.js). A locked card (pack-lock) must stay
          // in the four with its stat. The stat is checked against every position: a card's position
          // comes from games, so it's re-checked when the pool is built.
          if(!beforeLock(this.now()))throw new Error(PACKS_LOCKED);
          if(!Array.isArray(body.cards))throw new Error('Choose your pack cards.');
          const list=body.cards;
          if(list.length>PACK_CARDS_MAX)throw new Error(`Choose up to ${PACK_CARDS_MAX} pack cards.`);
          const designs=cardDesignState(saved).cardDesigns,seen=new Set(),all=new Set([1,2,3,4,5].flatMap(statsFor));
          const checkCard=(c)=>{
            if(!Number.isInteger(c?.slot)||c.slot<0||c.slot>=slotCount(saved))throw new Error('Choose one of your cards.');
            if(isPlainDesign(designs[c.slot]))throw new Error('That card has no saved design.');
            if(c.main!=null&&!all.has(c.main))throw new Error('Choose a bonus stat.');
            return {slot:c.slot,main:c.main??null};
          };
          const packCards=list.map((c)=>{
            const card=checkCard(c);
            if(seen.has(card.slot))throw new Error('Each card can be a pack card once.');
            seen.add(card.slot);
            return card;
          });
          let next={...saved,packCards};
          const locks=packLocksOf(saved,this.now());
          if(locks.size) {
            const was=packCardList({...saved,cardDesigns:designs}).voted,will=packCardList({...next,cardDesigns:designs}).voted;
            for(const slot of locks){const a=was.find(p=>p.slot===slot),b=will.find(p=>p.slot===slot);if(a&&(!b||b.main!==a.main))throw new Error(LOCKED_CARD);}
          }
          if(body.arcana!==undefined) {
            if(!Array.isArray(body.arcana))throw new Error('Choose your arcana cards.');
            const mine=new Set(this.arcanaFor(await this.cupPodiums(txn),account,saved).map(c=>c.entry)),mains={...(saved.packArcanaMains??{})};
            for(const c of body.arcana) {
              const entry=String(c?.entry??'');
              if(!mine.has(entry))throw new Error('That arcana card is not yours.');
              if(c.main!=null&&!all.has(c.main))throw new Error('Choose a bonus stat.');
              if(c.main==null)delete mains[entry];else mains[entry]=c.main;
            }
            next={...next,packArcanaMains:mains};
          }
          result={state:next};
        }
        else if(body.action==='pack-lock') {
          // Locks one of the four pack cards until packs open (spec 1.1 "Lock."): its design, stat
          // and place in the four can't change, so its votes can't be reset by accident. Final: the
          // player can't unlock. The four are stored as they are now (packCards), so a later design
          // in an earlier slot can't move a locked card out. Only before the lock: the lock freezes
          // the four anyway, and locks are ignored from WINTER.opensAt on.
          if(!beforeLock(this.now())||this.now()>=WINTER.opensAt)throw new Error(PACKS_LOCKED);
          const designs=cardDesignState(saved).cardDesigns,voted=packCardList({...saved,cardDesigns:designs}).voted;
          if(!Number.isInteger(body.slot)||!voted.some(p=>p.slot===body.slot))throw new Error('Lock one of your four pack cards.');
          const packLocks=[...new Set([...(Array.isArray(saved.packLocks)?saved.packLocks:[]),body.slot])].sort((a,b)=>a-b);
          result={state:{...saved,packCards:voted,packLocks}};
        }
        else if(body.action==='self-rate') {
          // The owner's own rating of one of their designs: only breaks ties in the rarity slots.
          // Kept apart from votes:, so it's never counted as a community vote. Before the lock it
          // changes the live slots. After it, only in the tiebreak window (Fri Dec 4) and only on a
          // tied card (selfDecides): the pick goes into the freeze and the slots are worked out again.
          const now=this.now();
          if(!beforeLock(now)&&!tiebreakOpen(now))throw new Error(now<WINTER.tiebreakAt?'Tied cards pick their rarity on Fri Dec 4.':'Pack cards are set: packs are open.');
          if(!Number.isInteger(body.cardSlot)||body.cardSlot<0||body.cardSlot>=slotCount(saved))throw new Error('Choose one of your cards.');
          const rating=body.rating??null;
          if(rating!=null&&!RATINGS.includes(rating))throw new Error('Choose common, rare, epic or legendary.');
          if(beforeLock(now)) {
            const design=cardDesignState(saved).cardDesigns[body.cardSlot];
            if(!design)throw new Error('That card has no saved design.');
            const k=`selfrating:${account}:${designKey(design)}`;
            if(rating==null)await txn.delete(k);else await txn.put(k,rating);
          } else {
            const frozen=await this.packSlots(txn,account),designs=frozen.designs??[];
            if(!designs.some(d=>d.slot===body.cardSlot))throw new Error('That card is not one of your pack cards.');
            if(!selfDecides(designs,body.cardSlot))throw new Error("That card isn't tied: votes decide its rarity.");
            const next=designs.map(d=>d.slot===body.cardSlot?{...d,self:rating}:d);
            await txn.put(`packslots:${account}`,{...frozen,designs:next,slots:frozenSlots(next)});
          }
          result={state:saved,selfRating:{slot:body.cardSlot,rating}};
        }
        else if(body.action==='cup-enter') {
          // One of your saved cards, copied as it is now, into Artistic or Funny. Up to three in all, two at most
          // in one category, different designs, until entries close; three removals by Fav and you can't enter.
          // After that, while round 1 is voted, a last-minute entry takes an empty losers round-1 seat.
          const cup=this.cup,category=categoryOf(body.category),now=this.now(),lateEntry=now>=cup.votingAt;
          if(lateEntry&&!lateOpen(now,{...cup,extend:await txn.get(`cup:${cup.id}:extend`)??{}}))throw new Error('Entries are closed.');
          if(!category)throw new Error('Choose Artistic or Funny.');
          if(!Number.isInteger(body.cardSlot)||body.cardSlot<0||body.cardSlot>=slotCount(saved))throw new Error('Choose one of your cards.');
          if((await txn.get(`cup:${cup.id}:strikes:${account}`)??0)>=MAX_STRIKES)throw new Error('Fav removed too many of your entries, so you can no longer enter the cup.');
          const prefs=cardDesignState(saved),design=prefs.cardDesigns[body.cardSlot];
          if(isPlainDesign(design))throw new Error('Customize this card before entering it.');
          const every=(await this.cupEntries(txn)).filter(e=>e.account===account),mine=every.filter(e=>!e.removed),key=designKey(design);
          if(mine.length>=cup.maxEntries)throw new Error(`You can enter ${cup.maxEntries} cards. Withdraw one to enter another.`);
          if(mine.filter(e=>e.category===category).length>=cup.maxPerCategory)throw new Error(`You can enter ${cup.maxPerCategory} cards in ${CATEGORIES[category].name}. Enter this one in the other category, or withdraw one.`);
          if(mine.some(e=>e.key===key))throw new Error("You have already entered this design.");
          const n=[1,2,3,4,5,6].find(i=>!every.some(e=>e.id===entryId(account,i)));
          const entry={id:entryId(account,n),account,category,slot:body.cardSlot,name:prefs.cardNames[body.cardSlot]??null,design,key,at:now};
          if(lateEntry) {
            const view=await this.cupSettleCategory(txn,now,category,(await this.cupEntries(txn)).filter(e=>e.category===category));
            if(!view.late?.open)throw new Error(view.seeds?`The ${CATEGORIES[category].name} losers bracket is full.`:'Entries are closed.');
            // A random empty seat, not one facing your own last-minute card if another is free.
            const lk=`cup:${cup.id}:${category}:late`,late=await txn.get(lk)??{},seat=pickLateSeat(view.seeds,late,new Set(mine.map(e=>e.id)),secureRandom,cup);
            Object.assign(entry,{late:seat});
            await txn.put(lk,{...late,[seat]:entry.id});
          }
          await txn.put(`cup:${cup.id}:entry:${entry.id}`,entry);
          result={state:saved,entry};
        }
        else if(body.action==='cup-withdraw') {
          const k=`cup:${this.cup.id}:entry:${String(body.entry??'')}`,entry=await txn.get(k);
          if(!entry||entry.account!==account||entry.removed)throw new Error('Choose one of your entries.');
          if(this.now()>=this.cup.votingAt)throw new Error('Entries are closed, so entries stay in.');
          await txn.delete(k);
          result={state:saved,removed:entry.id};
        }
        else if(body.action==='cup-remove') {
          // Fav's call, any time. Before voting the entry is deleted; once voting has started it
          // stays in the bracket as a forfeit. Either way it is a strike against its owner.
          if(!isAdmin(account))throw new Error('Only Fav can remove entries.');
          const k=`cup:${this.cup.id}:entry:${String(body.entry??'')}`,entry=await txn.get(k);
          if(!entry||entry.removed)throw new Error('Choose an entry that is still in.');
          if(this.now()<this.cup.votingAt)await txn.delete(k);else await txn.put(k,{...entry,removed:this.now()});
          const sk=`cup:${this.cup.id}:strikes:${entry.account}`,strikes=(await txn.get(sk)??0)+1;
          await txn.put(sk,strikes);
          result={state:saved,removed:entry.id,owner:entry.account,strikes};
        }
        else if(body.action==='cup-vote') {
          // One pick per voter per match, changeable while it is open; null takes it back. Two cards: the
          // card's id. A group: [2-vote card, 1-vote card] (lib/cup-groups.js).
          const now=this.now(),category=categoryOf(body.category);
          if(!category)throw new Error('Choose Artistic or Funny.');
          const view=(await this.cupSettle(txn,now))[category];
          const m=view.rounds?.flat().find(x=>x.id===body.match);
          if(!m||!isVotable(m,now))throw new Error('That matchup is not open for votes.');
          if(view.entries.some(e=>cardsOf(m).includes(e.id)&&e.account===account))throw new Error("You can't vote in a matchup with your card in it.");
          const pick=body.pick==null?null:cleanPick(m,body.pick,Object.fromEntries(view.entries.map(e=>[e.id,e])));
          const k=`cup:${this.cup.id}:${category}:votes:${m.id}`,votes={...(await txn.get(k)??{})};
          if(pick==null)delete votes[account];else votes[account]=pick;
          await txn.put(k,votes);
          result={state:saved,match:m.id,mine:pick};
        }
        else if(body.action==='cup-comment') {
          // One line in a live matchup's thread, once you have voted in it (lib/arcana-cup.js threadAccess).
          const now=this.now(),category=categoryOf(body.category);
          if(!category)throw new Error('Choose Artistic or Funny.');
          if(isBanned(await txn.get('feed-bans'),account,Date.now(),'comment'))throw new Error('Fav has banned you from commenting.');
          const found=await this.cupMatch(txn,now,category,String(body.match??''),account);
          if(!found)throw new Error('That matchup is not open.');
          if(!isVotable(found.m,now))throw new Error('This matchup is closed, so its thread is read-only.');
          if(!found.access.write)throw new Error('Vote in this matchup to join its thread.');
          if(Date.now()-(saved.lastCommentAt??0)<COMMENT_GAP)throw new Error('Wait a moment before commenting again.');
          const tk=`cup:${this.cup.id}:${category}:thread:${found.m.id}`,{comments}=addComment(await txn.get(tk),{account,text:body.text,at:Date.now(),reply:body.reply});
          await txn.put(tk,comments);
          result={state:{...saved,lastCommentAt:Date.now()},match:found.m.id,comments};
        }
        else if(body.action==='cup-comment-delete') {
          // The writer or Fav; a comment with replies stays as a "removed" placeholder.
          const category=categoryOf(body.category),cup=this.cupFor(body.cup),found=category&&cup&&await this.cupMatch(txn,this.now(),category,String(body.match??''),account,cup);
          if(!found)throw new Error('That matchup is not in the bracket.');
          const tk=`cup:${cup.id}:${category}:thread:${found.m.id}`,comments=deleteComment(await txn.get(tk),String(body.comment??''),account,{owner:null,admin:isAdmin(account)});
          await txn.put(tk,comments);
          result={state:saved,match:found.m.id,comments};
        }
        else if(body.action==='cup-extend') {
          // Fav gives the round that is open now more time (1 to 72 hours), for every bracket at once.
          // Later rounds move back by the same amount.
          if(!isAdmin(account))throw new Error('Only Fav can extend a round.');
          const hours=Number(body.hours);
          if(!(Number.isInteger(hours)&&hours>=1&&hours<=72))throw new Error('Choose 1 to 72 hours.');
          const now=this.now(),views=await this.cupSettle(txn,now),open=Object.values(views).flatMap(v=>v.rounds?.flat()??[]).find(m=>isVotable(m,now));
          if(!open)throw new Error('No round is open right now.');
          const ek=`cup:${this.cup.id}:extend`,extend={...(await txn.get(ek)??{})};
          extend[open.step]=(extend[open.step]??0)+hours*36e5;
          await txn.put(ek,extend);
          // Every signed-in player hears about it. A newer cup notice replaces the last one.
          const closesAt=open.closesAt+hours*36e5,notice={kind:'cup',step:open.step,closesAt,from:account,fromName:'Fav',text:`Round ${open.step+1} has ${hours} more hours: voting closes in ${Math.round((closesAt-now)/36e5)} hours.${open.step<Math.max(...Object.values(views).flatMap(v=>v.rounds?.flat()??[]).map(m=>m.step))?' The next round opens right after.':''}`,at:now};
          let sent=0;
          for(const [k,state] of await txn.list({prefix:'user:',limit:5000})) {
            if(k===`user:${account}`)continue;
            await txn.put(k,pushNotice({...state,notices:(state.notices??[]).filter(n=>n.kind!=='cup')},notice));sent++;
          }
          result={state:saved,step:open.step,extend,sent};
        }
        else if(body.action==='cup-rate') {
          // Rating an entry is rating its design: the same votes as the Gallery and profiles.
          if(this.now()<this.cup.votingAt)throw new Error('Entries can be rated once voting starts.');
          const entry=await txn.get(`cup:${this.cup.id}:entry:${String(body.entry??'')}`);
          if(!entry)throw new Error('Choose a card in the cup.');
          if(entry.account===account)throw new Error("Rate other players' cards, not your own.");
          // The same votes as the owner's pack cards: after the lock they freeze first (as 'rate').
          if(!beforeLock(this.now()))await this.packSlots(txn,entry.account);
          const votesKey=`votes:${entry.account}:${entry.key}`,votes=castVote(await txn.get(votesKey),account,body.rating??null);
          await txn.put(votesKey,votes);
          result={state:saved,rating:{slot:entry.slot,key:entry.key,mine:votes[account]??null,...tally(votes)}};
        }
        else throw new Error('Unknown collection action.');
        // Backstop for every other path that could touch a locked pack card (card settings, recycle,
        // future tools): its design, stat and place in the four stay as they were until packs open.
        const locks=body.action==='pack-lock'?new Set():packLocksOf(saved,this.now());
        if(locks.size&&result.state!==saved) {
          const a=cardDesignState(saved).cardDesigns,b=cardDesignState(result.state).cardDesigns;
          const was=packCardList({...saved,cardDesigns:a}).voted,will=packCardList({...result.state,cardDesigns:b}).voted;
          for(const slot of locks) {
            if(!a[slot])continue;
            if(!b[slot]||designKey(a[slot])!==designKey(b[slot]))throw new Error(LOCKED_DESIGN);
            const x=was.find(p=>p.slot===slot),y=will.find(p=>p.slot===slot);
            if(x&&(!y||y.main!==x.main))throw new Error(LOCKED_CARD);
          }
          if(JSON.stringify(result.state.packLocks??[])!==JSON.stringify(saved.packLocks??[]))throw new Error(LOCKED_CARD);
        }
        // A Cup settle inside the action wrote this row after it was read: refuse rather than lose it.
        if(CUP_TOUCHED.get(txn)?.has(key))throw new Error('The Arcana Cup just updated. Try again.');
        await txn.put(key,result.state);
        if(['equip','card-settings','nickname','buy-slot'].includes(body.action)) await txn.put(`appearance:${account}`,cardAppearance(result.state));
        const openedAt=Date.now();
        // Feed receipts keep only the post: its comments can be long and are read fresh anyway.
        await txn.put(receipt,{action:body.action,result:['react','comment','comment-delete','comment-react','poll-vote'].includes(body.action)?{post:result.post}:body.action==='post'?{post:result.post.id}:body.action==='post-delete'?{post:result.removed}:result,...(body.action==='open'?{openedAt,packType:saved.packs[body.packIndex]}:{})});
        const pull=body.action==='open'&&autoPullRow(saved,account,openedAt,saved.packs[body.packIndex],result);
        // A pack opened soon after the player's last pull post joins that post (lib/feed.js mergePull).
        if(pull){
          const recent=[...(await txn.list({prefix:'pull:',reverse:true,limit:100}))].find(([,v])=>String(v.account)===String(account));
          if(recent&&openedAt-recent[1].at<=PULL_MERGE_MS)await txn.put(recent[0],mergePull(recent[1],pull));
          else await txn.put(pullKey(openedAt,account,body.requestId),pull);
        }
        return result;
      });
      return json({...result,serverNow:Date.now()});
    } catch(e) {return json({error:e.message},400);}
  }
}

// Compares two secrets in constant time (both hashed first, so length doesn't leak either).
async function sameSecret(a,b) {
  const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))));
  const u=new Uint8Array(x),v=new Uint8Array(y);let diff=0;for(let i=0;i<u.length;i++)diff|=u[i]^v[i];
  return diff===0;
}

export async function cosmeticsRequest(req,env,allowedOrigins) {
  const origin=req.headers.get('origin'), url=new URL(req.url);
  // Stripe's webhook (server to server, signed with STRIPE_WEBHOOK_SECRET). Off until that secret is
  // set. A paid checkout credits; a refund or a new dispute takes the tokens back; every other event
  // is acknowledged and dropped.
  if(url.pathname==='/cosmetics/stripe') {
    if(req.method!=='POST'||!env.STRIPE_WEBHOOK_SECRET||!env.COSMETICS) return json({error:'Not found.'},404);
    const event=await stripeEvent(req,String(env.STRIPE_WEBHOOK_SECRET).trim());
    if(!event) return json({error:'Unknown sender.'},403);
    const s=event.data?.object;
    if(['charge.refunded','charge.dispute.created'].includes(event.type)) {
      const refund=event.type==='charge.refunded',cents=refund?s?.amount_refunded:s?.amount,total=refund?s?.amount:s?.amount;
      if(!/^pi_\w{6,200}$/.test(String(s?.payment_intent??''))||!Number.isSafeInteger(cents)||!Number.isSafeInteger(total)) return json({ignored:true});
      // The charge doesn't name its checkout, so ask Stripe which one made this payment.
      const id=await checkoutFor(s.payment_intent,env);
      if(!id) return json({ignored:true});
      const vault=env.COSMETICS.get(env.COSMETICS.idFromName('league-v1'));
      return vault.fetch(new Request('https://vault/stripe-reverse',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,cents,total,kind:refund?'refunded':'disputed'})}));
    }
    if(!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)||s?.payment_status!=='paid') return json({ignored:true});
    if(!/^cs_\w{6,200}$/.test(String(s.id??''))||!Number.isSafeInteger(s.amount_total)) return json({error:'Invalid request.'},400);
    const vault=env.COSMETICS.get(env.COSMETICS.idFromName('league-v1'));
    const payment={id:s.id,account:/^\d{1,10}$/.test(s.client_reference_id??'')?s.client_reference_id:null,cents:s.amount_total,currency:String(s.currency??'')};
    return vault.fetch(new Request('https://vault/stripe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payment)}));
  }
  if(origin && !allowedOrigins.includes(origin)) return json({error:'Unknown origin.'},403);
  const headers={'Access-Control-Allow-Origin':origin??allowedOrigins[0],'Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Cache-Control':'no-store'};
  const respond=r=>new Response(r.body,{status:r.status,headers:{...Object.fromEntries(r.headers),...headers}});
  if(req.method==='OPTIONS') return respond(new Response(null,{status:204}));
  if(!env.COSMETICS) return respond(json({error:'The collection service is not configured yet.'},503));
  const vault=env.COSMETICS.get(env.COSMETICS.idFromName('league-v1'));
  if(req.method==='GET' && url.pathname==='/cosmetics/appearances') return respond(await vault.fetch('https://vault/appearances'));
  if(req.method==='GET' && url.pathname==='/cosmetics/gallery') return respond(await vault.fetch('https://vault/gallery'));
  if(req.method==='GET' && url.pathname==='/cosmetics/cup') return respond(await vault.fetch(`https://vault/cup${url.searchParams.has('id')?`?id=${encodeURIComponent(url.searchParams.get('id'))}`:''}`));
  if(req.method==='GET' && url.pathname==='/cosmetics/pulls') return respond(await vault.fetch('https://vault/pulls'));
  if(req.method==='GET' && url.pathname==='/cosmetics/mini-fantasy') return respond(await vault.fetch('https://vault/mini-fantasy'));
  if(req.method==='GET' && url.pathname==='/cosmetics/feed') return respond(await vault.fetch(`https://vault/feed${url.search}`));
  // Feed post images: served as stored, cached for good (a post's images never change), and
  // sandboxed so a file can never run as a page.
  const media=/^\/cosmetics\/media\/(u:\d{1,10}:\d{1,15})\/(\d)$/.exec(url.pathname.replace(/%3A/gi,':'));
  if(req.method==='GET' && media) {
    const r=await vault.fetch(`https://vault/media?post=${encodeURIComponent(media[1])}&n=${media[2]}`);
    return new Response(r.body,{status:r.status,headers:{'Content-Type':r.headers.get('content-type'),'Access-Control-Allow-Origin':'*','Cache-Control':r.ok?'public, max-age=31536000, immutable':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }
  const cmedia=/^\/cosmetics\/cmedia\/(u:\d{1,10}:\d{1,15})\/([a-z0-9]+-\d{1,10})$/.exec(url.pathname.replace(/%3A/gi,':'));
  if(req.method==='GET' && cmedia) {
    const r=await vault.fetch(`https://vault/cmedia?post=${encodeURIComponent(cmedia[1])}&comment=${cmedia[2]}`);
    return new Response(r.body,{status:r.status,headers:{'Content-Type':r.headers.get('content-type'),'Access-Control-Allow-Origin':'*','Cache-Control':r.ok?'public, max-age=31536000, immutable':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
  }
  // A removed player (lib/removed-accounts.js) has no public collection, achievements, ratings or cards.
  const namedAccount=/^\/cosmetics\/(?:collection|achievements|ratings|player-cards|player-inventory)\/(\d{1,10})$/.exec(url.pathname)?.[1];
  if(req.method==='GET' && isRemovedAccount(namedAccount)) return respond(json({error:'Not found.'},404));
  const publicAccount=/^\/cosmetics\/collection\/(\d{1,10})$/.exec(url.pathname)?.[1];
  if(req.method==='GET' && publicAccount) return respond(await vault.fetch(`https://vault/collection?account=${publicAccount}`));
  const achAccount=/^\/cosmetics\/achievements\/(\d{1,10})$/.exec(url.pathname)?.[1];
  if(req.method==='GET' && achAccount) return respond(await vault.fetch(`https://vault/achievements?account=${achAccount}`));
  const ratedAccount=/^\/cosmetics\/ratings\/(\d{1,10})$/.exec(url.pathname)?.[1];
  if(req.method==='GET' && ratedAccount) return respond(await vault.fetch(`https://vault/ratings?account=${ratedAccount}`));
  const pcAccount=/^\/cosmetics\/player-cards\/(\d{1,10})$/.exec(url.pathname)?.[1];
  if(req.method==='GET' && pcAccount) return respond(await vault.fetch(`https://vault/player-cards?account=${pcAccount}`));
  const invAccount=/^\/cosmetics\/player-inventory\/(\d{1,10})$/.exec(url.pathname)?.[1];
  if(req.method==='GET' && invAccount) return respond(await vault.fetch(`https://vault/player-inventory?account=${invAccount}`));
  // Feed posts carry images, so they go to their own path with a larger size limit.
  const limit=url.pathname==='/cosmetics/post'?Math.ceil(MAX_IMAGES*MAX_IMAGE_BYTES*4/3)+16000:12000;
  if(req.method!=='POST' || !['/cosmetics','/cosmetics/post'].includes(url.pathname)) return respond(json({error:'Not found.'},404));
  if(!env.FIREBASE_WEB_API_KEY) return respond(json({error:'Collection authentication is not configured yet.'},503));
  const token=/^Bearer (.+)$/.exec(req.headers.get('authorization')??'')?.[1];
  if(!token) return respond(json({error:'Sign in with Steam first.'},401));
  try {
    // The site's Firebase web key requires an allowed HTTP referrer. Use only the
    // origin validated above; the Firebase ID token still verifies account identity.
    const verification=await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`,{method:'POST',headers:{'Content-Type':'application/json','Referer':`${origin??allowedOrigins[0]}/`},body:JSON.stringify({idToken:token})});
    const data=await verification.json(), user=data.users?.[0];
    if(!verification.ok && !['INVALID_ID_TOKEN','TOKEN_EXPIRED','USER_DISABLED','USER_NOT_FOUND'].includes(data.error?.message)) return respond(json({error:'Collection authentication is temporarily unavailable. Please try again.'},503));
    const account=/^steam:(\d{1,10})$/.exec(user?.localId??'')?.[1];
    if(!verification.ok || !account || user.disabled) return respond(json({error:'Your Steam session expired. Sign in again.'},401));
    if(isRemovedAccount(account)) return respond(json({error:'This account has been removed from the site.'},403));
    if(Number(req.headers.get('content-length')??0)>limit) return respond(json({error:'Request too large.'},413));
    const body=await req.text();if(body.length>limit) return respond(json({error:'Request too large.'},413));
    // Images are checked by the AI filter (image-check.js) before the vault sees the post.
    // Anything carrying a picture (a post, or a comment with an image) must come through
    // /cosmetics/post, so it can't reach the vault from /cosmetics without being checked.
    let parsed;try {parsed=JSON.parse(body);} catch {parsed=null;}
    const hasImages=parsed?.action==='post'||(parsed?.action==='comment'&&parsed.image!=null);
    if(hasImages && url.pathname!=='/cosmetics/post') return respond(json({error:'Invalid request.'},400));
    if(parsed?.action==='stripe-checkout') return respond(await stripeCheckout(parsed,account,env,origin??allowedOrigins[0]));
    if(url.pathname==='/cosmetics/post') {
      if(!['post','comment'].includes(parsed?.action)) return respond(json({error:'Invalid request.'},400));
      const images=parsed.action==='comment'?(typeof parsed.image==='string'?[parsed.image]:[]):parsed.images;
      try {await checkImages(env.AI,Array.isArray(images)?images.slice(0,MAX_IMAGES):[]);} catch(e) {return respond(json({error:e.message},400));}
    }
    const answer=await vault.fetch(new Request(`https://vault/action?account=${account}`,{method:'POST',headers:{'Content-Type':'application/json'},body}));
    // A purged player's scout entry (scout.js) goes too.
    if(parsed?.action==='account-purge'&&answer.ok&&env.SCOUT)await env.SCOUT.get(env.SCOUT.idFromName('scout-v1')).fetch(`https://scout/?account=${encodeURIComponent(String(parsed.target))}`,{method:'DELETE'});
    return respond(answer);
  } catch {return respond(json({error:'The collection service is temporarily unavailable.'},503));}
}

// A Stripe Checkout for one bundle (lib/shop.js BUNDLES), made here so the price and the account on it
// can't be changed by the browser. Stripe sends the player back to the page they left from.
export async function stripeCheckout(body,account,env,site) {
  if(env.SHOP_ENABLED!=='on') return json({error:'The shop is not open yet.'},400);
  if(!env.STRIPE_SECRET_KEY) return json({error:'Payments are not set up yet.'},503);
  const bundle=bundleFor(body.dollars);
  if(!bundle) return json({error:'Choose a bundle.'},400);
  const path=/^\/(?!\/)[\w/.-]{0,80}$/.test(body.path??'')?body.path:'/', hash=/^#\/[\w/?=&.-]{0,120}$/.test(body.hash??'')?body.hash:'';
  const form=new URLSearchParams({
    mode:'payment',
    'line_items[0][quantity]':'1',
    'line_items[0][price_data][currency]':'usd',
    'line_items[0][price_data][unit_amount]':String(bundle.dollars*100),
    'line_items[0][price_data][product_data][name]':`${bundle.tokens} tokens`,
    client_reference_id:account,
    'metadata[account]':account,
    'payment_intent_data[metadata][account]':account,
    success_url:`${site}${path}?paid=1${hash}`,
    cancel_url:`${site}${path}${hash}`,
  });
  const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{'Authorization':`Bearer ${env.STRIPE_SECRET_KEY}`,'Content-Type':'application/x-www-form-urlencoded'},body:form});
  const s=await r.json().catch(()=>({}));
  if(!r.ok||!s.url) {console.log('stripe checkout failed',r.status,s.error?.code??'');return json({error:'Checkout could not start. Try again.'},502);}
  return json({url:s.url});
}

// The checkout session that made a payment, from Stripe; null if there's none or Stripe can't say.
async function checkoutFor(paymentIntent,env) {
  if(!env.STRIPE_SECRET_KEY) return null;
  const r=await fetch(`https://api.stripe.com/v1/checkout/sessions?payment_intent=${encodeURIComponent(paymentIntent)}&limit=1`,{headers:{'Authorization':`Bearer ${env.STRIPE_SECRET_KEY}`}});
  const id=r.ok?(await r.json().catch(()=>({}))).data?.[0]?.id:null;
  if(!r.ok)console.log('stripe session lookup failed',r.status);
  return /^cs_\w{6,200}$/.test(String(id??''))?id:null;
}

// A Stripe webhook's body, if its Stripe-Signature is ours and under five minutes old; otherwise null.
export async function stripeEvent(req,secret,now=Date.now()) {
  const body=await req.text(),sig=req.headers.get('stripe-signature')??'';
  const t=/(?:^|,)t=(\d+)/.exec(sig)?.[1],sent=[...sig.matchAll(/(?:^|,)v1=([0-9a-f]{64})/g)].map(m=>m[1]);
  if(!t||!sent.length||Math.abs(now/1000-Number(t))>300) return null;
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const mac=[...new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(`${t}.${body}`)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  // Every character compared, so the time taken says nothing about how much matched.
  if(!sent.some(v=>[...v].reduce((d,c,i)=>d|(c.charCodeAt(0)^mac.charCodeAt(i)),0)===0)) return null;
  try {return JSON.parse(body);} catch {return null;}
}

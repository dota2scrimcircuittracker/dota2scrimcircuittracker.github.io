import { esc, fmt, SOURCES, pageList, navigate, setRoutedAt } from '../core.js';
import { visitGuard } from '../lib/visit.js';
import { cardSession, packType } from '../lib/gallery-state.js';
import { postLink } from '../lib/app-routes.js';
import { sharingMessage } from '../lib/feed.js';
import { readableName, commonName } from '../lib/nicknames.js';
import { cardData, NO_CARD_DATA } from './card-data.js';
import { steamAccount, steamLoginUrl, listCards } from '../lib/store.js';
import { repaintDesign } from '../lib/card-repaint.js';
import { CATALOG, DEFAULT_EQUIPMENT, PARTICLE_FINISHES, particleLayerHtml, hasParticleAmount, isFxBorder, collectionState, collectionAction, publicCollection, applyEquipment, cardRatings, galleryCards, myCardVotes, playerCards } from '../lib/cosmetics.js';
import { isThemedPack, parsePack, themedLabel, oddsText, ODDS_ROWS } from '../lib/pack-types.js';
import { TIERS, itemByKey } from '../lib/cosmetics-catalog.js';
import { signatureHtml, renderedName, signatureSize, maxSignatureSize } from '../lib/signatures.js';
import { createPlayerCards, PAINT_FILTER, wirePlayerCards, fitDesignCards } from './player-card.js';
import { startSteamSignIn, steamName, myName } from './me.js';
import { HERO_META } from '../lib/hero-meta.js';
import { cardArtOptions, CARD_STYLES, defaultCardCrop, cardArtwork, screenArt, SCREEN_COUNT } from '../lib/card-art.js';
import { cardDesignState, cardSlotName, shownNickname, RECYCLE_COST, MAX_EMBLEMS, CARD_SLOTS, MAX_FINISH_LAYERS, finishStackLimit, hasArcanaUpgrade, doubleFinishCopies } from '../lib/cosmetics-engine.js';
import { toolArtHtml, livingBorderHtml } from '../lib/card-arcana.js';
import { TWIN_TURNS } from '../lib/cosmetics-arcana-catalog.js';
import { availablePackOffers, completedPackOffers, markPackOfferClaimed } from '../lib/bonus-offers.js';
import { startFeedback } from '../lib/feedback.js';
import { showProfileBackground, mountBackgroundButton, letterCaseHtml, drawLetterCase } from './profile-background.js';
import { FRONT_PARTS, BACK_STATS, MAX_BACK_STATS, MAX_NAME, backStats, backPartShown, applyLayout, shownByDefault } from '../lib/card-layout.js';
import './pack-gifts.js'; // the "Fav sent you packs" notice
import './feed-notice.js'; // the "new comments on your posts" notice
import { drawFeed } from './feed.js';
import { mountRating } from './card-rating.js';
import { phoneGallery, collectionPanel } from './app-gallery.js';
import { drawCup } from './arcana-cup.js';
import { liftPerf } from '../lib/perf-mode.js';
import { ARCANA_COLOR, upgradeTileHtml, upgradeStatus, playArcanaReveal, doubleArt } from './arcana.js';
import { drawShop } from './shop.js';
import { GALLERY_TABS } from '../lib/pagetabs.js'; // the dialog's tabs: the Gallery page's, same order
import { SCREEN_ART } from '../lib/screen-art-data.js';
import { ALL_SCREENS } from '../lib/legendary-screens.js';
import { strangerNames, knownNames } from '../lib/scout.js';
import {effectControlsHtml,normalizeSettings as normalizeEffect,finishPlacement,EDITABLE_FINISHES} from '../lib/cosmetics-expansion-settings.js';
import {particleControlsHtml,normalizeParticles} from '../lib/cosmetics-particle-groups.js';
import {expansionBorderSwatchHtml,expansionFinishSwatchHtml,expansionFinishHtml,defaultExpansionEmblems,borderEmblemList,hasExpansionEmblems} from '../lib/cosmetics-expansion.js';
import {createEditorDrafts,positionAtPointer} from '../lib/card-editor-workspace.js';
import {mountCardEditorUI} from './card-editor-ui.js';
import {mountPackCards} from './pack-cards.js';
import {mountPlayerPacks} from './player-packs.js';
import {appPacks, arrangePacks, mountPackDeck} from './app-packs.js';
import {refillPlayerPacks} from '../lib/player-packs.js';
import {NEXT_MINI} from '../lib/minis.js';
import {arcanaPlaceText} from '../lib/pack-card-view.js';
import {cupRewardHtml} from '../lib/cup-rewards.js';

const pointerPoint=e=>({x:e.clientX,y:e.clientY});
const dragBounds=(el,contents=false)=>{
  if(contents){const range=document.createRange();range.selectNodeContents(el);const bounds=range.getBoundingClientRect();if(bounds.width&&bounds.height)return bounds;}
  return el.getBoundingClientRect();
};
const dragGrab=(el,e,contents=false)=>{const bounds=dragBounds(el,contents);return {x:e.clientX-bounds.left,y:e.clientY-bounds.top};};
const dragFrame=face=>{
  const rect=face.getBoundingClientRect(),sx=rect.width/face.offsetWidth,sy=rect.height/face.offsetHeight;
  return {left:rect.left+face.clientLeft*sx,top:rect.top+face.clientTop*sy,width:face.clientWidth*sx,height:face.clientHeight*sy};
};

let packView=(()=>{try{return localStorage.getItem('ad2l-pack-view');}catch{return null;}})()==='player'?'player':'normal';
const gift=`<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 13h24v6H4zm2 6h20v11H6zm10-6v17M16 13C4 13 5 2 11 4c4 1 5 9 5 9zm0 0c12 0 11-11 5-9-4 1-5 9-5 9z"/></svg>`;
const colors={common:'#abb3be',rare:'#80c4ff',epic:'#d7a3ff',legendary:'#ffd879',arcana:'#ff5ab4'};
const COLLECTION_TOTAL=CATALOG.length+SCREEN_COUNT;
// `translation` is the legacy save/inventory key; players know these as modifiers.
// `namefx` (signature effects) are modifiers too; they stack with a language modifier.
const typeLabel=type=>type==='translation'||type==='namefx'?'modifier':type==='living'?'living border':type==='tool'?'arcana':type;
// An item's type and rarity in one line, said once when they match (an arcana tool is just "arcana").
const kindText=(i,typeFirst=false)=>{const t=typeLabel(i.type);return t===i.rarity?t:typeFirst?`${t} · ${i.rarity}`:`${i.rarity} · ${t}`;};
export function swatch(item,name='Scionara') {
  // Arcana tools show what they do; a living border runs on a small gold frame.
  if(item.type==='tool')return `<span class="collection-swatch tool-swatch">${toolArtHtml(item)}</span>`;
  if(item.type==='living')return `<span class="collection-swatch living-swatch">${livingBorderHtml({living:item.id})}</span>`;
  if(item.type==='autograph') return `<span class="collection-swatch signature-sample">${signatureHtml({...DEFAULT_EQUIPMENT,autograph:item.id},myName()??name).replace('card-autograph','collection-signature')}</span>`;
  if(item.type==='translation')return `<span class="collection-swatch translation-swatch ${item.id}">${esc(item.preview)}</span>`;
  if(item.expansion){
    if(item.type==='border')return `<span class="collection-swatch expansion-swatch expansion-border-swatch">${expansionBorderSwatchHtml(item)}</span>`;
    return `<span class="collection-swatch expansion-swatch expansion-finish-swatch"><span class="cosmetic-mini-card"><span class="cosmetic-mini-art" aria-hidden="true"></span>${expansionFinishSwatchHtml(item)}</span></span>`;
  }
  // A personal border drawn by a smoke style (Brown Wisp) runs it live on the swatch; the CSS frame stays as the
  // no-WebGL fallback. (The 36 smoke- review items keep the static swatch: that many live effects is too heavy.)
  const live=item.type==='border'&&item.smoke&&!item.id.startsWith('smoke-')?`<span class="smoke-fx smoke-border" data-smoke="${item.smoke}" data-smoke-mode="border" aria-hidden="true"></span>`:'';
  // A finish shows what it does on a card: the card's own overlay and, for particle finishes, its particles.
  const inner=item.type==='finish'?`<span class="cosmetic-overlay" aria-hidden="true"></span>${particleLayerHtml(item.id,{},16)}`:item.symbol??'';
  return `<span class="collection-swatch ${item.type==='finish'?'finish-swatch':''}" data-texture="${item.texture??'metal'}" data-finish="${item.id}" style="--a:${item.a??'#536282'};--b:${item.b??'#151a29'}">${inner}${live}</span>`;
}
// Grouped by type (catalog order), common to legendary within each type.
const TYPE_ORDER=[...new Set(CATALOG.map(i=>i.type))];
const DEX_ORDER=[...CATALOG].sort((a,b)=>TYPE_ORDER.indexOf(a.type)-TYPE_ORDER.indexOf(b.type)||TIERS.indexOf(a.rarity)-TIERS.indexOf(b.rarity));
const dexHtml=(inventory,filter='all',status='all',name,equipment=DEFAULT_EQUIPMENT,editable=false,rarity='all',newOnly=false)=>DEX_ORDER.filter(i=>(!newOnly||i.expansion)&&(filter==='all'||i.type===filter||(filter==='translation'&&i.type==='namefx'))&&(rarity==='all'||i.rarity===rarity)&&(status==='all'||(status==='owned'?(inventory[i.key]??0)>0:!inventory[i.key]))).map((i)=>{
  const n=inventory[i.key]??0;
  const equipped=equipment[i.type]===i.id;
  return `<article class="dex-item ${n?'collected':'uncollected'}${equipped?' equipped':''}" style="--rarity:${colors[i.rarity]}"><button type="button" class="dex-preview-choice" data-preview="${i.key}" aria-label="Preview ${esc(i.name)}">${swatch(i,name)}<span>Preview</span></button><small>${esc(kindText(i,true))}</small><strong>${esc(i.name)}</strong><span>${n?`Owned ×${n}`:'Not collected'}</span>${equipped?'<span class="equipped-label">Equipped</span>':''}${n&&editable&&i.type!=='tool'?`<button type="button" data-equip="${i.key}" ${equipped?'disabled aria-pressed="true"':'aria-pressed="false"'}>${equipped?'Equipped':'Equip'}</button>`:''}</article>`;
}).join('');
// Pack loading screens in the Collection tab ("loading screens" type): every one, collected or not,
// each previewable on the card. Steam rarities, so the hero filter stands in for the rarity one.
const SCREEN_PACK_COLOR='#7fd6c2';
const SCREEN_HEROES=[...new Set(SCREEN_ART.map(s=>s.hero).filter(Boolean))].sort();
const screenDexHtml=(owned,status,hero,preview,empty='<p>No loading screens match.</p>')=>ALL_SCREENS.filter(s=>(hero==='all'||(hero==='any'?!s.hero:s.hero===hero))&&(status==='all'||(status==='owned')===owned.has(s.id))).map(s=>{
  const art=screenArt(s.id),have=owned.has(s.id);
  return `<article class="dex-item dex-screen ${have?'collected':'uncollected'}" style="--rarity:${s.legendary?colors.legendary:SCREEN_PACK_COLOR}"><button type="button" class="dex-preview-choice" data-preview-screen="${s.id}" aria-pressed="${preview===s.id}" aria-label="Preview ${esc(s.label)}"><img src="${esc(art.src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><span>Preview</span></button><small>${s.legendary?`Legendary background · ${s.drops===false?'Gift only':'Normal and loading screen packs'}`:`Loading screen · ${esc(s.hero??'Any hero')}`}</small><strong>${esc(s.label)}</strong><span>${have?'Collected':'Not collected'}</span></article>`;
}).join('')||empty;

// Your own packs and collection always open on the Gallery page, never as a dialog: in the league
// whose tabs are showing, else #/gallery (the league you were last in). focus: a Feed post to pin.
export function goGallery(tab='packs',focus=null){
  if(tab==='log')tab='feed';
  navigate(tab==='feed' ? postLink(focus) : '#/gallery'+(tab==='gallery'?'':'/'+tab));
}

// The collection as a dialog, or with `page` (an element) as a full page: the Gallery tab
// (pages/gallery.js), whose own sub-tab bar (`tabBar`, the site's tabs, [data-tab] buttons)
// switches the sections. onTab hears each tab change so the address can follow it.
// focus: a Feed post to pin at the top (from a comment notice).
export async function openCollection({tab='packs',viewAccount=null,cardHtml=null,name=null,adapter=null,page=null,tabBar=null,onTab=null,focus=null,slot=null}={}) {
  const current=visitGuard();
  const query=new URLSearchParams(location.search);
  const mobile=!!page && document.documentElement.classList.contains('app-mode');
  const setQuery=(key,value)=>{
    if(!page || !page.isConnected || !current())return;
    const url=new URL(location.href);
    if(value==null)url.searchParams.delete(key);else url.searchParams.set(key,value);
    history.replaceState(history.state,'',url);
    setRoutedAt(location.href);
  };
  const localQuery=()=> {
    const p=new URLSearchParams();
    if(adapter)for(const k of ['testShop','reviewCosmetics','fantasy_now'])if(query.has(k))p.set(k,query.get(k).replace(/-reset$/,'').replace(/^reset$/,'1'));
    return p.size?'&'+p:'';
  };
  if(tab==='log')tab='feed'; // the Feed replaced the Log
  const own=adapter?.account??await steamAccount().catch(()=>null), target=viewAccount??own, editable=target!=null&&target===own;
  if(!current() || (page && !page.isConnected))return;
  if(tab==='packs')packView=packType(query,packView);
  name=name??steamName(target)??'Your Name';
  let state=editable?(adapter?.state??collectionState()):null, inventory={}, busy=false, filter='all', rarity='all', status='owned', rewards=[], rewardScreens=[], rewardRevealed=[], confirming=false;
  const packSession=cardSession(editable?own:null,'reveal',!!adapter);
  if(adapter?.resetPreview)packSession.clear();
  const previous=packSession.read();
  if(previous && Array.isArray(previous.rewards) && Array.isArray(previous.rewardScreens) && Array.isArray(previous.rewardRevealed)){
    ({ rewards, rewardScreens, rewardRevealed }=previous);
  }
  const keepReveal=()=>packSession.write({rewards,rewardScreens,rewardRevealed});
  const action=adapter?.action??collectionAction;
  let selectedSlot=state?.primaryCard??0, publicDesigns=null, previewItem=null, previewScreen=null, screenHero='all', dexPage=0;
  const designs=()=>cardDesignState(state??publicDesigns??{equipment});
  const selectedEquipment=()=>({...DEFAULT_EQUIPMENT,...(designs().cardDesigns[selectedSlot]??state?.equipment??equipment)});
  let clockOffset=0, timerRetryAt=0;
  const dialog=document.createElement(page?'section':'dialog');dialog.className=page?'collection-dialog collection-page':'collection-dialog';dialog.setAttribute('aria-labelledby','collection-title');
  const closeView=()=>{if(!page)dialog.close();}, tabsHost=tabBar??dialog;
  const shownName=()=>shownNickname(state)??name;
  dialog.innerHTML=`${page?'':`<div class="collection-head"><div><small>AD2L COLLECTION</small><h2 id="collection-title">Your collection</h2></div><div class="collection-head-actions"><button type="button" data-feedback title="Suggest a change: mark up the collection and say what you'd change">Feedback</button><button type="button" data-close aria-label="Close collection">×</button></div></div><nav class="collection-tabs" aria-label="Collection sections">${GALLERY_TABS.map(([t,label])=>`<button type="button" data-tab="${t}">${label}</button>`).join('')}</nav>`}${page?'<p class="collection-message" role="status" aria-live="polite"></p><div class="collection-body"></div>':'<div class="collection-body"></div><p class="collection-message" role="status" aria-live="polite"></p>'}`;
  if(page)page.replaceChildren(dialog);
  else {document.querySelector('dialog.collection-dialog')?.close();document.querySelector('dialog.collection-dialog')?.remove();document.body.append(dialog);dialog.showModal();}
  const body=dialog.querySelector('.collection-body'), message=dialog.querySelector('.collection-message');
  if(target!=null&&!editable) {
    const title=dialog.querySelector('#collection-title');
    if(title)title.textContent=`${name}'s collection`;
    dialog.querySelector('.collection-tabs')?.remove();
    tab='collection';
  }
  body.innerHTML='<p>Loading collection…</p>';
  tabsHost.querySelectorAll('[data-tab]').forEach(b=>b.disabled=true);
  let equipment={...DEFAULT_EQUIPMENT,...state?.equipment}, initialEquipment=JSON.stringify(equipment);
  // Customize undo history (Ctrl+Z / Ctrl+Y) for the card being edited. Changes in quick succession, like one slider drag, are one step.
  let editHistory={slot:null,undo:[],redo:[],last:null,at:0},editorKeys=null,miscSlot=null;
  const editorDrafts=createEditorDrafts();let editorUI=null;
  const savedDraft=i=>cardSession(editable?own:null,'design-'+i,!!adapter);
  // Twin Card: the editor works on the card's front or its back (equipment.twin.design). While on the back,
  // `equipment` is the back and the front waits in frontStash; whole() is the card as it saves.
  let side='front',frontStash=null;
  const whole=()=>side==='back'?{...frontStash,twin:{...frontStash.twin,design:equipment}}:equipment;
  const leaveBack=()=>{if(side==='back')equipment=whole();side='front';frontStash=null;};
  const freshHistory=()=>{editHistory={slot:selectedSlot,undo:[],redo:[],last:null,at:0};};
  const rememberEditor=()=>{
    if(!editable || !editorUI || !body.isConnected || !current() || !body.querySelector('.card-editor'))return;
    const draft={equipment:whole(),baseline:initialEquipment,history:editHistory,view:editorUI.capture()};
    editorDrafts.set(selectedSlot,draft);
    const local=savedDraft(selectedSlot);
    if(JSON.stringify(draft.equipment)===initialEquipment && designs().cardDesigns[selectedSlot])local.clear();
    else local.write({equipment:draft.equipment,view:draft.view,baseline:initialEquipment,server:designs().cardDesigns[selectedSlot]});
  };
  page?.addEventListener('app-close-editor',e=>{
    if(busy){e.preventDefault();return;}
    rememberEditor();
  });
  const say=text=>{
    const inEditor=tab==='customize' && (mobile || body.classList.contains('editor-workspace'));
    message.textContent=inEditor && (text==='Unsaved card changes'||text==='Saving…'||text===`Card ${selectedSlot+1} saved.`)?'':text;
    if(text==='Unsaved card changes')rememberEditor();
    editorUI?.refresh();
    if(['Your Steam session expired. Sign in again.','Sign in with Steam first.','Sign in with Steam to collect cards.'].includes(text)) {
      const link=document.createElement('a');
      link.href=steamLoginUrl(location.origin+location.pathname+location.search);
      link.textContent=text;
      link.onclick=e=>{e.preventDefault();closeView();startSteamSignIn();};
      message.replaceChildren(link);
    }
  };
  const disabledBefore=new WeakMap();
  const setBusy=value=>{busy=value;[dialog,tabBar].filter(Boolean).flatMap(el=>[...el.querySelectorAll('button:not([data-close]),input,select')]).forEach(b=>{if(value){disabledBefore.set(b,b.disabled);b.disabled=true;}else if(disabledBefore.has(b)){b.disabled=disabledBefore.get(b);disabledBefore.delete(b);}});};
  const run=async(actionName,details,success)=>{
    if(busy)return;setBusy(true);say('Saving…');
    if(actionName==='equip')details={...details,cardSlot:selectedSlot};
    try {const data=await action(actionName,details);if(data.serverNow)clockOffset=data.serverNow-Date.now();state=data.state??state;inventory=state.inventory??{};if(current() && body.isConnected){success?.(data);say('');}return data;}
    catch(e){say(e.message);return null;}finally{setBusy(false);editorUI?.refresh();}
  };
  dialog.querySelector('[data-close]')?.addEventListener('click',()=>dialog.close());
  dialog.querySelector('[data-feedback]')?.addEventListener('click',()=>startFeedback());
  dialog.addEventListener('click',e=>{if(!page && e.target===dialog)dialog.close();});
  dialog.addEventListener('close',()=>{if(dialog.open)return;/* feedback mode reopening it */if(dialog._revealTimer)clearTimeout(dialog._revealTimer);clearInterval(dialog._packTimer);dialog.remove();liftPerf();});
  tabsHost.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{if(b.dataset.tab==='customize')return goCustomize();tab=b.dataset.tab;onTab?.(tab);draw();});
  try {
    if(editable) {
      const data=adapter?{state:adapter.state}:await action('session');
      if(!current() || !dialog.isConnected)return;
      if(data.serverNow)clockOffset=data.serverNow-Date.now();
      state=data.state;
      selectedSlot=Number.isInteger(slot) && slot>=0 && slot<designs().cardDesigns.length ? slot : state.primaryCard??0;
      inventory=state.inventory??{};
      if(tab==='collection'){
        const item=query.get('item'), screen=query.get('screen');
        if(item && inventory[item])previewItem=itemByKey(item);
        if(screen && state.screens?.includes(screen)){filter='screen';previewScreen=screen;}
      }
      equipment=structuredClone(selectedEquipment());
      initialEquipment=JSON.stringify(equipment);
      for(let i=0;i<designs().cardDesigns.length;i++){
        const local=savedDraft(i);
        if(adapter?.resetPreview)local.clear();
        const draft=local.read();
        if(!draft?.equipment || typeof draft.baseline!=='string')continue;
        if(JSON.stringify(draft.server)!==JSON.stringify(designs().cardDesigns[i])){local.clear();continue;}
        editorDrafts.set(i,{...draft,history:{slot:i,undo:[],redo:[],last:null,at:0}});
      }
    }
    else if(target!=null) {
      const data=await publicCollection(target);
      if(!current()||!dialog.isConnected)return;
      if(!data?.inventory)throw new Error('Collection unavailable');
      publicDesigns=data;selectedSlot=data.primaryCard??0;inventory=data.inventory;
      equipment={...DEFAULT_EQUIPMENT,...data.equipment};
    }
  } catch(e){
    if(!current() || !dialog.isConnected)return;
    if(!editable && target!=null){
      body.innerHTML='<h3>Collection unavailable</h3><p>We couldn’t load this player’s cards.</p><button type="button" data-retry>Try again</button>';
      body.querySelector('[data-retry]').onclick=()=>{closeView();openCollection({tab,viewAccount,cardHtml,name,adapter,slot});};
      return;
    }
    if(state || !['shop','customize','collection','recycle','packs'].includes(tab))say(e.message);
  }
  if(!current() || !dialog.isConnected)return;
  // Use the site's existing shared card, including its artwork choices and crop.
  if(!cardHtml)cardHtml=document.querySelector(`.ft-card[data-pick="${target}"]:not([data-frozen])`)?.outerHTML??null;
  // Otherwise it's built the first time a tab that uses it opens: the Gallery, Feed and Arcana Cup
  // don't, so they never wait for it.
  let cardReady=null;
  const usesCard=t=>!['gallery','feed','cup'].includes(t);
  const prepareCard=()=>cardReady??=(async()=>{
    // Your record, heroes and team from every division's games and rosters, as on Fantasy.
    const [cards,data]=target==null?[new Map(),NO_CARD_DATA]:await Promise.all([listCards().catch(()=>new Map()),cardData().catch(()=>NO_CARD_DATA)]);
    const team=data.teams.find(t=>t.players.some(p=>p.account_id===Number(target)));
    name=team?.players.find(p=>p.account_id===Number(target))?.name??name; // the name the site shows for you
    cardHtml=PAINT_FILTER+createPlayerCards([],{cards,data,teams:data.teams,tiers:data.tiers}).card({account:Number(target??0),name,team:team?.name??'AD2L'},null,{own:true});
  })();
  const signIn=()=>{closeView();startSteamSignIn();};
  function sharing(kind){
    if(!editable)return;
    const note=document.createElement('div');
    note.className='app-sharing';
    const details=document.createElement('span');
    details.textContent=kind==='player'?'Opening a player pack won’t post to the Feed.':sharingMessage(adapter?state:collectionState()??state,kind);
    note.append(details);
    if(!adapter && kind!=='player'){
      details.dataset.sharingKind=kind;
      details.dataset.sharingAccount=String(own);
      const b=document.createElement('button');
      b.type='button';b.className='linkish';b.textContent='Sharing';
      b.onclick=async()=>{const {openSocialSettings}=await import('./me.js');await openSocialSettings();};
      note.append(b);
    }
    if(kind==='card')body.querySelector('.editor-design-header')?.after(note);
    else (body.querySelector('.pack-switch')??body.firstElementChild)?.after(note);
  }
  function cardSlotsHtml() {
    const prefs=designs();
    return `<div class="card-slots" aria-label="Saved card designs">${prefs.cardDesigns.map((design,i)=>`<button type="button" data-card-slot="${i}" aria-pressed="${i===selectedSlot}">${esc(cardSlotName(prefs,i))}<small>${i===prefs.primaryCard?'Primary':design?'Saved':editable?'Create design':'Empty'}</small></button>`).join('')}</div>${editable?`<div class="card-preferences"><form class="card-slot-name" data-slot-name><label>Design name <input name="name" maxlength="${MAX_NAME}" placeholder="Card ${selectedSlot+1}" value="${esc(prefs.cardNames[selectedSlot]??'')}"></label><button type="submit">Save name</button></form><button type="button" data-primary ${selectedSlot===prefs.primaryCard||!prefs.cardDesigns[selectedSlot]?'disabled':''}>${selectedSlot===prefs.primaryCard?'Primary card':'Make primary'}</button><label><input type="checkbox" data-shuffle ${prefs.shuffleCards?'checked':''}> Shuffle saved cards for other viewers</label></div>`:''}`;
  }
  function wireCardSlots() {
    body.querySelectorAll('[data-card-slot]').forEach(b=>{b.disabled=busy||(!editable&&!designs().cardDesigns[Number(b.dataset.cardSlot)]);b.onclick=()=>{
      if(tab==='customize')rememberEditor();leaveBack();editorUI?.destroy();editorUI=null;
      previewItem=null;selectedSlot=Number(b.dataset.cardSlot);
      if(tab==='collection'||tab==='customize')setQuery('slot',selectedSlot+1);
      const draft=editorDrafts.get(selectedSlot);equipment=draft?.equipment??structuredClone(selectedEquipment());initialEquipment=draft?.baseline??JSON.stringify(equipment);editHistory=draft?.history??{slot:selectedSlot,undo:[],redo:[],last:null,at:0};
      if(editable&&!designs().cardDesigns[selectedSlot])goCustomize();else draw();
    };});
    body.querySelector('[data-primary]')?.addEventListener('click',async()=>{const data=await run('card-settings',{primaryCard:selectedSlot});if(data){draw();say(`${cardSlotName(designs(),selectedSlot)} is now primary.`);}});
    body.querySelector('[data-slot-name]')?.addEventListener('submit',async e=>{e.preventDefault();const name=e.target.elements.name.value;const data=await run('card-name',{cardSlot:selectedSlot,name});if(data){draw();say(name.trim()?`Named it ${cardSlotName(designs(),selectedSlot)}.`:`Back to ${cardSlotName(designs(),selectedSlot)}.`);}});
    body.querySelector('[data-shuffle]')?.addEventListener('change',async e=>{const enabled=e.target.checked;const data=await run('card-settings',{shuffleCards:enabled});draw();if(data)say(enabled?'Other viewers will see a shuffled saved design.':'Other viewers will see your primary card.');});
  }
  // Customize is always the Gallery's page, never this dialog: from the dialog it closes and goes there, on the card picked here.
  function goCustomize() {
    if(!page){dialog.close();navigate(`#/gallery/customize${editable?`?slot=${selectedSlot+1}`:''}`);return;}
    if(mobile && tab!=='customize'){
      if(tab==='collection')setQuery('slot',selectedSlot+1);
      navigate(`#/gallery/customize?slot=${selectedSlot+1}${localQuery()}`);
      return;
    }
    if(tab!=='customize'){tab='customize';onTab?.(tab);}
    draw();
  }
  function draw() {
    if(tab!=='customize'){rememberEditor();leaveBack();editorUI?.destroy();editorUI=null;body.classList.remove('editor-workspace');}
    else if(!editorUI){const draft=editorDrafts.get(selectedSlot);if(draft){equipment=draft.equipment;initialEquipment=draft.baseline;editHistory=draft.history;}}
    body._feedToken=null; // cancel a Feed request that finishes after another tab was chosen
    body.dataset.collectionView=tab;liftPerf();body.classList.remove('feed-body'); // the Feed's two-column layout (parts/feed.js) is the Feed's alone
    tabsHost.querySelectorAll('[data-tab]').forEach(b=>{b.setAttribute(tabBar?'aria-selected':'aria-pressed',String(b.dataset.tab===tab));if(tabBar)b.tabIndex=b.dataset.tab===tab?0:-1;b.disabled=busy;});
    if(tab!=='customize')editHistory.slot=null;
    if(editable && !state && ['customize','recycle','packs','collection'].includes(tab)){
      body.innerHTML='<section class="app-editor-access panel"><h2>Collection unavailable</h2><p>Reconnect to see your saved items and designs. Local drafts are still on this device.</p><button type="button" data-retry>Try again</button> <a href="#/gallery">Browse cards</a></section>';
      body.querySelector('[data-retry]').onclick=async()=>{
        const result=await run('session',{});
        if(result?.state && current() && body.isConnected){
          if(page) navigate(`#/gallery/${tab}${location.search}`, {replace:true});
          else {closeView();openCollection({tab,viewAccount,cardHtml,name,adapter,slot});}
        }
      };
      body.querySelector('a').onclick=closeView;
      return;
    }
    if(!editable && (tab==='customize'||tab==='recycle')){
      body.innerHTML=`<section class="app-editor-access panel"><h2>${tab==='customize'?'Design a card':'Recycle duplicates'}</h2><p>Sign in with Steam to ${tab==='customize'?'create and save a player card':'turn duplicate items into upgrade packs'}.</p><button class="primary" type="button" data-login>Sign in with Steam</button> <a href="#/gallery">Browse cards</a></section>`;
      body.querySelector('[data-login]').onclick=signIn;
      body.querySelector('a').onclick=closeView;
      return;
    }
    if(!cardHtml&&usesCard(tab)){body.innerHTML='<p>Loading collection…</p>';prepareCard().then(()=>{if(current()&&body.isConnected&&usesCard(tab))draw();});return;}
    if(tab==='packs')drawPacks();else if(tab==='collection')drawDex();else if(tab==='customize')drawEditor();else if(tab==='gallery')drawGallery(body,{viewer:own,signIn});else if(tab==='cup')drawCup(body,{viewer:own,signIn});else if(tab==='shop')drawShop(body,{state,editable,viewer:own,signIn,run,swatch,colors,typeLabel,name:shownName(),redraw:draw});else if(tab==='feed'){drawFeed(body,{viewer:own,signIn,action,swatch,colors,typeLabel,ago,focus});focus=null;}else drawRecycle();
  }
  function drawPacks() {
    const packs=state?.packs??[],normal=packs.filter(p=>p==='common').length;
    // Winter player packs (parts/player-packs.js) sit behind a switch at the top: Packs (cosmetics) or Player packs.
    const playerPacksOn=editable&&(!adapter||adapter.playerInventory);
    const packSwitch=()=>`<div class="pack-switch" role="tablist" aria-label="Pack type">${[['normal','Cosmetics',packs.length+(state?.arcanaSealed?1:0)],['player','Player packs',state?.playerPacks??0]].map(([k,l,n])=>`<button type="button" role="tab" data-pack-view="${k}" aria-selected="${packView===k}">${l}<span data-pack-count="${k}">${n}</span></button>`).join('')}</div>`;
    const wirePackSwitch=()=>body.querySelectorAll('[data-pack-view]').forEach(b=>b.onclick=()=>{if(packView===b.dataset.packView)return;packView=b.dataset.packView;setQuery('pack',packView);try{localStorage.setItem('ad2l-pack-view',packView);}catch{}drawPacks();});
    const fromFantasy=query.get('from')==='fantasy';
    const fantasyHref=`#/${NEXT_MINI.key}/fantasy?tab=${fromFantasy?'lineup':'cards'}${localQuery()}`;
    const packNote=()=>{
      sharing(packView==='player' && playerPacksOn?'player':'pack');
      if(fromFantasy)body.insertAdjacentHTML('afterbegin',`<a class="app-pack-return" href="${esc(fantasyHref)}">← Back to Winter lineup</a>`);
    };
    if(playerPacksOn&&packView==='player'){
      body.innerHTML=packSwitch()+'<section class="wp-section"></section>';wirePackSwitch();packNote();
      mountPlayerPacks(body.querySelector('.wp-section'),{getState:()=>state,run,account:own,offset:()=>clockOffset,inventory:adapter?.playerInventory,builds:adapter?.playerBuilds,fantasyHref,
        onCount:n=>{const c=body.querySelector('[data-pack-count="player"]');if(c)c.textContent=n;}});
      return;
    }
    const offers=editable?availablePackOffers(state):[];
    const done=completedPackOffers(state),steps=[['feedback','Send Feedback',appPacks(body)?'Tap Feedback at the bottom of the page.':'Use the Feedback button in the top bar.'],['tour','Take the New here? tour','Finish the basic site tour.'],['discord','Join the Discord','Use the Discord link in the footer.']].filter(([s])=>!done.has(s));
    const offerGuide=steps.length?`<aside class="pack-offer-guide"><strong>Earn ${steps.length===1?'1 more bonus pack':`up to ${steps.length} bonus packs`}</strong><span>Complete each action once. Every one gives you an extra pack.</span><div class="pack-offer-steps" style="--steps:${steps.length}">${steps.map(([,t,d],i)=>`<div><b>${i+1}</b><strong>${t}</strong><small>${d}</small></div>`).join('')}</div></aside>`:'';
    const offerLabel=offers.map(s=>s==='feedback'?'feedback':s==='tour'?'the basic site tour':'joining Discord').join(' · ');
    body.innerHTML=`<div class="pack-intro"><div class="gift-hero">${gift}</div><h3>${editable?`${packs.length} packs ready`:'Collect your first cards'}</h3><p>Three cards in every pack. Any mix of borders, finishes, signature styles and legendary name rendering. Plus two loading screens you don't have yet, to use as card art, and a 4% chance of a legendary background. Loading screen packs have the same chance.</p><p class="pack-odds">69% Common · 17% Rare · 10% Epic · 4% Legendary · <b style="color:${ARCANA_COLOR}">0.25% Arcana</b> <small>Odds per card in a normal pack. Any card in any pack can be arcana, up to 7.5% in a legendary pack.</small></p><details class="pack-odds-all"><summary>Odds for every pack</summary><table><thead><tr><th>Pack</th><th>Each item is</th></tr></thead><tbody>${ODDS_ROWS.map(([p,n,what])=>`<tr><td>${n}<small>${what}</small></td><td>${oddsText(p)}</td></tr>`).join('')}</tbody></table><small>A pack's rarity is its minimum. Where a kind has no items at a rarity, those rolls move up to the next one it has.</small></details><p>Three welcome packs when you first connect Steam. Earn one normal pack every eight hours, stored up to three. Upgrade packs are stored separately.</p>${offerLabel?`<aside class="pack-offer" role="status"><strong>Bonus pack unlocked</strong><span>You completed ${offerLabel}. Claim your one-time extra pack.</span><button type="button" data-claim-bonus>Claim bonus pack</button></aside>`:''}</div>${editable?`<div class="pack-list">${state?.arcanaSealed?`<button type="button" data-open-arcana class="pack-box available arcana-sealed" style="--rarity:${ARCANA_COLOR}"><span class="arcana-seal" aria-hidden="true"><i></i></span><strong>Arcana upgrade</strong><small>Sealed · open to unlock double finishes</small></button>`:''}${packs.map((min,i)=>`<button type="button" data-open="${i}" class="pack-box available" style="--rarity:${min==='screens'?SCREEN_PACK_COLOR:colors[parsePack(min).tier??min]}">${gift}<strong>${min==='screens'?'Loading screen pack':isThemedPack(min)?themedLabel(min):min==='common'?'Normal / welcome pack':`${min} upgrade pack`}</strong><small>${min==='screens'?'5 new loading screens + 4% legendary background':isThemedPack(min)?'3 '+parsePack(min).kind+' items':'3 cards + 2 screens'}</small>${min==='screens'?'':`<small class="pack-box-odds">${oddsText(min)}</small>`}</button>`).join('')}${normal<3?`<div class="pack-box charging" style="--rarity:${colors.common}">${gift}<strong>Next pack</strong><b data-pack-timer>--:--:--</b><small>${normal} / 3 normal packs stored</small></div>`:''}</div>`:'<button type="button" data-signin>Connect Steam</button>'}${editable?'<p class="pack-countdown" data-pack-countdown></p>':''}<div class="pack-results" aria-live="polite"></div>`;
    body.querySelector('.pack-intro')?.insertAdjacentHTML('beforeend',offerGuide);
    if(playerPacksOn){body.insertAdjacentHTML('afterbegin',packSwitch());wirePackSwitch();}
    arrangePacks(body,packs);packNote();
    body.querySelector('[data-signin]')?.addEventListener('click',signIn);
    body.querySelector('[data-claim-bonus]')?.addEventListener('click',async()=>{const source=offers[0],data=await run('claim-bonus',{source});if(data){try{localStorage.removeItem(`ad2l-pack-offer:${source}`);}catch{}markPackOfferClaimed(source);drawPacks();say(data.alreadyClaimed?'This bonus was already claimed. Your collection is up to date.':'Bonus pack added to your collection.');}});
    body.querySelector('[data-open-arcana]')?.addEventListener('click',async()=>{
      if(busy)return;const data=await run('open-arcana');if(!data)return;
      await playArcanaReveal();
      rewards=[{key:'arcana:upgrade',upgrade:true}];rewardScreens=[];rewardRevealed=[true];keepReveal();
      drawPacks();body.querySelector('.pack-results')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest'});
    });
    body.querySelectorAll('[data-open]').forEach(b=>b.onclick=async()=>{
      if(confirming)return;
      // A pack still face down: flip the rest of it first, let the flips land, then ask before opening another.
      const left=body.querySelectorAll('.pack-results [data-reveal]:not(.revealed)');
      if(left.length) {
        confirming=true;left.forEach(c=>c.click());
        await new Promise(r=>setTimeout(r,matchMedia('(prefers-reduced-motion: reduce)').matches?50:900));
        const sure=confirm('Are you sure you want to open a new pack? The rest of this pack is revealed above.');
        confirming=false;if(!sure||!b.isConnected)return;
      }
      const data=await run('open',{packIndex:Number(b.dataset.open)});if(!data)return;
      rewards=data.rewards;rewardScreens=data.screens??[];rewardRevealed=[];keepReveal();
      drawPacks();body.querySelector('.pack-results')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:appPacks(body)?'start':'nearest'});
    });
    updateCountdown();
    if(rewards.length||rewardScreens.length)showRewards();
  }
  function updateCountdown() {
    const label=body.querySelector('[data-pack-countdown]');if(!label||!state)return;
    const count=state.packs.filter(p=>p==='common').length;
    if(count>=3){label.textContent=`Normal packs: ${count} / 3. Storage full. Open one to start the eight-hour countdown.`;return;}
    label.textContent='';
    const timer=body.querySelector('[data-pack-timer]');
    if(state.nextPackAt==null){if(timer)timer.textContent='Soon';return;}
    const seconds=Math.max(0,Math.ceil((state.nextPackAt-Date.now()-clockOffset)/1000));
    const parts=[Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60].map(n=>String(n).padStart(2,'0'));
    if(timer)timer.textContent=parts.join(':');
    if(!seconds&&!busy&&Date.now()>timerRetryAt){timerRetryAt=Date.now()+15000;run('session',{}).then(data=>{if(data&&dialog.isConnected&&tab==='packs')drawPacks();});}
  }
  dialog._packTimer=setInterval(()=>{if(!dialog.isConnected){clearInterval(dialog._packTimer);clearTimeout(dialog._revealTimer);return;}updateCountdown();},1000);
  // A legendary reveal, once the flip is nearly done: a gold flash, two shockwaves and a spray of sparkles thrown out from the card.
  function legendaryBurst(card) {
    card.classList.add('legendary-burst');
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const fx=document.createElement('span');fx.className='legendary-fx';fx.setAttribute('aria-hidden','true');
    fx.innerHTML='<i class="legendary-flash"></i><i class="legendary-ring"></i><i class="legendary-ring"></i>'+Array.from({length:36},(_,n)=>{
      const a=n/36*Math.PI*2+Math.random()*.3,d=90+Math.random()*130;
      return `<i class="legendary-spark${n%3?'':' star'}" style="--x:${(Math.cos(a)*d).toFixed(1)}px;--y:${(Math.sin(a)*d).toFixed(1)}px;--s:${(.6+Math.random()*.9).toFixed(2)};--t:${(700+Math.random()*700)|0}ms;--d:${(Math.random()*180)|0}ms"></i>`;
    }).join('');
    // Over the card, not inside it: the flipping card is a 3D scene that would clip and split the burst.
    Object.assign(fx.style,{left:`${card.offsetLeft}px`,top:`${card.offsetTop}px`,width:`${card.offsetWidth}px`,height:`${card.offsetHeight}px`});
    card.parentElement.append(fx);setTimeout(()=>fx.remove(),2200);
  }
  function showRewards() {
    const host=body.querySelector('.pack-results');if(!host)return;
    clearTimeout(dialog._revealTimer);
    // Every card and loading screen is dealt face down side by side; each flips when clicked, in any order.
    const shown=rewardScreens.map(screenArt).filter(Boolean),total=rewards.length+shown.length;
    const done=()=>Array.from({length:total}).every((_,i)=>rewardRevealed[i]);
    const faceDown=(i,rarity,label,front,flavour='')=>{const open=!!rewardRevealed[i];return `<button type="button" class="reward-card opening-prismatic ${flavour} ${open?'revealed':''}" style="--rarity:${rarity};--delay:${i*90}ms" aria-label="${open?esc(label):`Reveal card ${i+1} of ${total}`}" data-reveal="${i}"><span class="reward-back">${gift}<b>AD2L</b></span><span class="reward-front">${front}</span></button>`;};
    // An item this page doesn't know yet (the server's catalog is newer): still show the slot instead of failing the whole reveal.
    const cardHtml=(r,i)=>{if(r.upgrade)return faceDown(i,ARCANA_COLOR,'Arcana upgrade: double finish',`${doubleArt('reward')}<small>arcana upgrade</small><strong>Double finish</strong><span>Stack a second finish on your card. Each arcana card adds a layer, up to ${MAX_FINISH_LAYERS}. Set it in Customize.</span>`,'reward-legendary reward-arcana');const tool=r.arcana&&itemByKey(r.key);if(tool)return faceDown(i,ARCANA_COLOR,tool.name,`${toolArtHtml(tool)}<small>arcana</small><strong>${esc(tool.name)}</strong><span>${r.duplicate?'Another copy':'New'}. ${tool.key==='tool:double-finish'?'Stack finishes in Customize.':'Give your card a back in Customize.'}</span>`,'reward-legendary reward-arcana');if(r.arcana)return faceDown(i,ARCANA_COLOR,'Arcana card','<span class="reward-arcana-gem" aria-hidden="true"></span><small>arcana</small><strong>Arcana card</strong><span>'+(r.key==='arcana:owed'?'Arrives when arcana cards are released':'Added to your collection')+(state?.arcanaSealed?'. Open your Arcana upgrade in Packs.':'')+'</span>','reward-legendary reward-arcana');const item=itemByKey(r.key);if(!item)return faceDown(i,colors.common,'New item','<small>New item</small><strong>Refresh the page to see it</strong><span>Added to your collection</span>');return faceDown(i,colors[item.rarity],`${item.name}, ${item.rarity}, ${r.duplicate?'duplicate':'new discovery'}`,`${swatch(item,name)}<small>${kindText(item)}</small><strong>${esc(item.name)}</strong><span>${r.duplicate?'Duplicate':'New discovery'}</span>`,item.rarity==='legendary'?'reward-legendary':'');};
    const screenHtml=(sc,j)=>faceDown(rewards.length+j,sc.legendary?colors.legendary:colors[sc.rarity]??'#eac47e',`${sc.label}, loading screen for ${sc.hero??'any hero'}`,`<img src="${esc(sc.src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><small>${sc.legendary?'Legendary background':`Loading screen · ${esc(sc.hero??'Any hero')}`}</small><strong>${esc(sc.label)}</strong><span>New</span>`,`reward-screen-card${sc.legendary?' reward-legendary':''}`);
    const heading=()=>done()?'Pack opened':`Revealed ${rewardRevealed.filter(Boolean).length} of ${total}`;
    const extras=()=>rewards[0]?.upgrade?'<button type="button" data-view-customize>Try it in Customize</button>':`${shown.length?'<p class="muted">Use loading screens as your card background in Customize, on the hero shown.</p>':''}<button type="button" data-view-dex>View collection</button>`;
    const wireExtras=()=>{
      host.querySelector('[data-view-dex]')?.addEventListener('click',()=>{
        if(mobile){
          const first=rewards.find(r=>itemByKey(r.key));
          const choice=first?'item='+encodeURIComponent(first.key):shown.length?'screen='+encodeURIComponent(shown[0].id):'slot='+(selectedSlot+1);
          navigate('#/gallery/collection?'+choice+localQuery());
          return;
        }
        tab='collection';if(!rewards.length)filter='screen';
        onTab?.(tab);
        draw();
      });
      host.querySelector('[data-view-customize]')?.addEventListener('click',()=>{rewards=[];rewardScreens=[];rewardRevealed=[];packSession.clear();goCustomize();});
    };
    host.innerHTML=`<h3 data-reward-heading>${heading()}</h3><div class="reward-row" style="--cards:${total}">${rewards.map(cardHtml).join('')}${shown.map(screenHtml).join('')}</div><p class="reward-instruction" data-reveal-prompt>${done()?'':'Click each card to reveal it.'}</p><div data-reward-extras>${done()?extras():''}</div>`;
    wireExtras();
    host.querySelectorAll('[data-reveal]').forEach(card=>card.onclick=()=>{
      const i=Number(card.dataset.reveal);if(rewardRevealed[i])return;
      rewardRevealed[i]=true;keepReveal();card.classList.add('revealed');card.setAttribute('aria-label',card.querySelector('.reward-front').textContent);
      if(card.classList.contains('reward-legendary'))setTimeout(()=>card.isConnected&&legendaryBurst(card),matchMedia('(prefers-reduced-motion: reduce)').matches?0:320);
      host.querySelector('[data-reward-heading]').textContent=heading();
      if(!done())return;
      host.querySelector('[data-reveal-prompt]').textContent='';
      dialog._revealTimer=setTimeout(()=>{const slot=host.querySelector('[data-reward-extras]');if(!slot?.isConnected)return;slot.innerHTML=extras();wireExtras();},matchMedia('(prefers-reduced-motion: reduce)').matches?0:760);
    });
    mountPackDeck(host);
  }
  // Each design's tile shows it on your card, so its animation plays as it would for real. A tile
  // draws its card when it scrolls into view: the whole collection at once would be hundreds of cards.
  let dexThumbs=null;
  function drawDexThumbs(grid,savedEquipment) {
    dexThumbs?.disconnect();
    const face=Object.assign(document.createElement('template'),{innerHTML:cardHtml}).content.querySelector('.ft-card');
    if(!face)return;
    dexThumbs=new IntersectionObserver(entries=>entries.forEach(({isIntersecting,target})=>{
      if(!isIntersecting)return;dexThumbs.unobserve(target);
      const item=itemByKey(target.dataset.preview),eq={...savedEquipment,[item.type]:item.id};
      if(item.type==='tool')return;
      if((item.type==='translation'||item.type==='namefx')&&eq.autograph==='none')eq.autograph='brush-ink';
      const card=face.cloneNode(true),box=document.createElement('span');box.className='dex-thumb';box.append(card);
      card.dataset.designSlot=selectedSlot;card.classList.remove('flipped');card.querySelectorAll('button').forEach(b=>b.remove());
      target.querySelector('.collection-swatch')?.replaceWith(box);
      applyEquipment(card,eq,shownName());
    }),{rootMargin:'300px'});
    grid.querySelectorAll('.dex-item:not(.dex-screen) [data-preview]').forEach(b=>dexThumbs.observe(b));
  }
  const dexPills=(key,label,options,current)=>`<div class="dex-chips" role="group" aria-label="${label}">${options.map(([v,text,color])=>`<button type="button" data-dex-pill="${key}" data-value="${v}" aria-pressed="${v===current}"${color?` style="--rarity:${color}"`:''}>${esc(text)}</button>`).join('')}</div>`;
  function drawDex() {
    const appDex=!!body.closest('.app-mode .collection-page');
    const editing=slot===selectedSlot||!!body.querySelector('.app-design-panel[open]');
    if(appDex&&!editable&&status==='owned'&&!body.querySelector('.app-design-panel'))status='all';
    const reviewCatalog=adapter?.expansionReview?CATALOG.filter(i=>i.expansion):CATALOG;
    const count=reviewCatalog.filter(i=>inventory[i.key]>0).length;
    const total=adapter?.expansionReview?reviewCatalog.length:COLLECTION_TOTAL;
    const savedEquipment=selectedEquipment();
    const previewEquipment=previewItem?{...savedEquipment,[previewItem.type]:previewItem.id}:{...savedEquipment};
    const owned=new Set(adapter?.expansionReview?[]:state?.screens??publicDesigns?.screens??[]),screen=previewScreen&&ALL_SCREENS.find(s=>s.id===previewScreen);
    if(screen)previewEquipment.baseCard={...(savedEquipment.baseCard??{}),hero:screen.hero?HERO_META.find(([,n])=>n===screen.hero)?.[0]??null:savedEquipment.baseCard?.hero??null,art:screen.id,crop:null};
    // A name-rendering preview needs a signature to make the script visible.
    if((previewItem?.type==='translation'||previewItem?.type==='namefx')&&previewEquipment.autograph==='none')previewEquipment.autograph='brush-ink';
    // The Double finish item sits with the finishes and in the Arcana filter, collected or not.
    const upgrade=upgradeStatus(state),showUpgrade=upgrade!=='missing'&&!doubleFinishCopies(state)&&!adapter?.expansionReview&&['all','finish'].includes(filter)&&['all','arcana'].includes(rarity)&&(status==='all'||(status==='owned')===(upgrade!=='missing'));
    body.innerHTML=`${cardSlotsHtml()}<div class="dex-progress"><strong>${count+owned.size} / ${total} collected</strong><progress max="${total}" value="${count+owned.size}" aria-label="Collection completion"></progress></div><div class="dex-layout"><div><div class="dex-filters">${dexPills('type','Type',[['all','All'],...(adapter?.expansionReview?['border','finish','autograph']:['border','living','finish','autograph','translation','tool','screen']).map(t=>[t,t==='screen'?'Loading screens':typeLabel(t)])],filter)}${filter==='screen'?`<label>Hero <select data-screen-hero><option value="all">all</option><option value="any">any hero (events, teams)</option>${SCREEN_HEROES.map(h=>`<option value="${esc(h)}">${esc(h)}</option>`).join('')}</select></label>`:dexPills('rarity','Rarity',[['all','All'],...TIERS.map(t=>[t,t,colors[t]]),['arcana','arcana',ARCANA_COLOR]],rarity)}${dexPills('status','Show',[['all','All'],['owned','Collected'],['missing','Not collected']],status)}</div><div class="dex-grid">${showUpgrade?upgradeTileHtml(state):''}${filter==='screen'?screenDexHtml(owned,status,screenHero,previewScreen):dexHtml(inventory,filter,status,name,savedEquipment,editable,rarity,!!adapter?.expansionReview)+(!adapter?.expansionReview&&filter==='all'&&rarity==='all'?screenDexHtml(owned,status,'all',previewScreen,''):'')}</div></div><aside class="dex-card-preview"><h3>${previewItem||screen?'Card preview':editable?'Your equipped card':'Equipped card'}</h3>${previewItem||screen?`<p class="dex-preview-note">Previewing ${esc(previewItem?.name??screen.label)}${(previewItem?inventory[previewItem.key]>0:owned.has(screen.id))?'':' - Not collected'}. Your saved card is unchanged.</p><button type="button" data-clear-preview>Show equipped card</button>`:''}<div data-dex-card>${cardHtml}</div><dl>${['border','finish','autograph','translation'].map(type=>`<dt>${type==='autograph'?'Signature':type==='translation'?'Name rendering':type}</dt><dd>${esc(itemByKey(`${type}:${previewEquipment[type]}`)?.name??({border:'Default grey',finish:'No finish',autograph:'No signature',translation:'Original name'}[type]))}</dd>`).join('')}</dl>${editable?'<button type="button" data-customize-card>Edit card design</button><p>Equip an item to save and update your card immediately.</p>':''}</aside></div>`;
    wireCardSlots();
    const preview=body.querySelector('[data-dex-card] .ft-card');preview.dataset.designSlot=selectedSlot;preview.classList.remove('flipped');preview.querySelectorAll('button').forEach(b=>b.remove());applyEquipment(preview,previewEquipment,shownName());
    if(appDex)collectionPanel(body,{label:cardSlotName(designs(),selectedSlot),preview:!!(previewItem||screen),editing,editable,signIn});
    body.querySelectorAll('[data-preview]').forEach(b=>{b.setAttribute('aria-pressed',String(previewItem?.key===b.dataset.preview));b.onclick=()=>{previewItem=itemByKey(b.dataset.preview);previewScreen=null;drawDex();};});
    body.querySelectorAll('[data-preview-screen]').forEach(b=>b.onclick=()=>{previewScreen=b.dataset.previewScreen;previewItem=null;drawDex();});
    body.querySelector('[data-clear-preview]')?.addEventListener('click',()=>{previewItem=null;previewScreen=null;drawDex();});
    body.querySelector('[data-customize-card]')?.addEventListener('click',()=>{equipment={...savedEquipment};initialEquipment=JSON.stringify(equipment);goCustomize();});
    const sh=body.querySelector('[data-screen-hero]');
    // Three rows of designs a page, however many columns fit; a new filter starts at page 1.
    const grid=body.querySelector('.dex-grid'),cols=getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length||4;
    pageList(grid,{size:cols*3,page:dexPage,onChange:p=>dexPage=p});
    drawDexThumbs(grid,savedEquipment);
    const refilter=()=>{if(dexPage>0)dexPage=0;drawDex();};
    if(sh){sh.value=screenHero;sh.onchange=()=>{screenHero=sh.value;refilter();};}
    body.querySelector('[data-arcana-upgrade]')?.addEventListener('click',e=>{const st=e.currentTarget.dataset.arcanaUpgrade;if(st==='sealed'){tab='packs';if(appDex)onTab?.(tab);draw();}else if(st==='owned'){equipment={...savedEquipment};initialEquipment=JSON.stringify(equipment);goCustomize();}else{rarity='arcana';refilter();}});
    body.querySelectorAll('[data-dex-pill]').forEach(b=>b.onclick=()=>{const v=b.dataset.value;if(b.dataset.dexPill==='type')filter=v;else if(b.dataset.dexPill==='rarity')rarity=v;else status=v;refilter();});
    body.querySelectorAll('[data-equip]').forEach(b=>{b.onclick=async()=>{
      const item=itemByKey(b.dataset.equip),next={...savedEquipment,[item.type]:item.id};
      const data=await run('equip',{equipment:next});
      if(data){previewItem=null;equipment=selectedEquipment();initialEquipment=JSON.stringify(equipment);drawDex();say(`${item.name} equipped. Card saved.`);}
    };});
  }
  const ownedStyles=type=>CATALOG.filter(i=>i.type===type&&inventory[i.key]>0&&(!adapter?.expansionReview||i.expansion)).sort((a,b)=>adapter?.expansionReview?Number(!!b.expansion)-Number(!!a.expansion):0);
  function visualStyleChoices(type) {
    const fallback=type==='border'?{id:DEFAULT_EQUIPMENT.border,name:'Default grey',type,rarity:'standard',texture:'metal',a:'#92969c',b:'#41454c'}:{id:DEFAULT_EQUIPMENT.finish,name:'No finish',type,rarity:'standard',texture:'metal',a:'#536282',b:'#151a29'};
    const items=[...(adapter?.expansionReview&&type==='border'?[]:[fallback]),...ownedStyles(type)];
    return `<fieldset class="visual-style-options"><legend>${type==='border'?'Border':'Finish'}</legend><p>${type==='border'?'Choose the frame around your card.':'Choose the animated surface treatment.'}</p><div class="visual-style-strip style-rows-${type==='border'?2:3}">${items.map(item=>`<button type="button" data-style-choice="${type}" data-choice="${item.id}" aria-pressed="${equipment[type]===item.id}" ${editable?'':'disabled'}>${swatch(item,name)}<strong>${esc(item.name)}</strong><small data-choice-status>${equipment[type]===item.id?'Selected':esc(item.rarity)}</small></button>`).join('')}</div>${type==='finish'?finishStackChoices():''}</fieldset>`;
  }
  // The Arcana upgrade (lib/cosmetics-engine.js): finishes drawn over the main one, one per arcana card owned.
  function finishStackChoices() {
    if(!hasArcanaUpgrade(state))return `<p class="finish-stack-locked">Double finish: stack finishes on one card, one layer per copy you own, up to ${MAX_FINISH_LAYERS}. Get it in the Shop${state?.arcanaSealed?'. You also have one sealed in Packs: open it there':''}.</p>`;
    return `<div class="finish-stack-options"><strong>Double finish</strong><p>Pick up to ${finishStackLimit(state)+1} finishes above (${finishStackLimit(state)+1} of ${MAX_FINISH_LAYERS} layers); the first you pick is the bottom layer. Each Double finish you own adds one.</p><ol class="finish-stack-order" data-stack-order aria-label="Finish layers, top first"></ol></div>`;
  }
  // Living borders (legendary): a moving effect over the equipped border. Shown once you own one.
  function livingChoices() {
    const items=ownedStyles('living');
    if(!items.length)return '';
    const cur=equipment.living??'none';
    return `<fieldset class="visual-style-options living-options"><legend>Living border</legend><p>A moving effect over your border, in its colours.</p><div class="visual-style-strip">${[{id:'none',name:'None'},...items].map(item=>`<button type="button" data-style-choice="living" data-choice="${item.id}" aria-pressed="${cur===item.id}" ${editable?'':'disabled'}>${item.id==='none'?'<span class="collection-swatch living-swatch"></span>':swatch(item,name)}<strong>${esc(item.name)}</strong><small data-choice-status>${cur===item.id?'Selected':item.id==='none'?'standard':esc(item.rarity)}</small></button>`).join('')}</div></fieldset>`;
  }
  // Twin Card (arcana tools): the card's back is a second design instead of stats, built with the preview's Back button.
  function twinChoices() {
    const turns=TWIN_TURNS.filter(t=>inventory[`tool:twin-${t}`]>0);
    if(!turns.length)return '';
    const tw=whole().twin;
    return `<fieldset class="twin-options"><legend>Twin Card</legend><p>${tw?'The back of your card is a second design instead of stats. Pick Back over the preview to change its artwork, border or anything else, and Preview turn to watch the card turn.':'Pick a turn to give your card a designed back instead of stats, then Back over the preview to build it.'}</p><div class="visual-style-strip twin-turn-strip" role="group" aria-label="How your card turns">${[['','No back'],...turns.map(t=>[t,itemByKey('tool:twin-'+t).name.replace('Twin Card: ','')])].map(([t,label])=>`<button type="button" data-twin-turn="${t}" aria-pressed="${(tw?.turn??'')===t}" ${editable?'':'disabled'}><span class="collection-swatch tool-swatch">${t?toolArtHtml(itemByKey('tool:twin-'+t)):''}</span><strong>${esc(label)}</strong><small>${(tw?.turn??'')===t?'Selected':t?'Twin Card':'Stats on the back'}</small></button>`).join('')}</div></fieldset>`;
  }
  function visualTextChoices(type) {
    if(adapter?.expansionReview&&type!=='autograph')return '';
    const items=[{id:DEFAULT_EQUIPMENT[type],name:type==='autograph'?'No signature':type==='namefx'?'No effect':'No modifier'},...ownedStyles(type)];
    if(type==='namefx'&&items.length<2)return ''; // shown once you own one
    return `<fieldset class="visual-text-options"><legend>${type==='autograph'?'Signature style':type==='namefx'?'Signature effect (works with any modifier above)':'Modifier'}</legend><div>${items.map(item=>`<button type="button" data-text-choice="${type}" data-choice="${item.id}" aria-pressed="${equipment[type]===item.id}" ${editable?'':'disabled'}><span data-text-choice-preview></span><strong>${esc(item.name)}</strong><small data-choice-status>${equipment[type]===item.id?'Selected':'Select'}</small></button>`).join('')}</div></fieldset>`;
  }
  function drawEditor() {
    // Redrawing replaces the editor, which would otherwise jump the dialog (or page) back to the top.
    const scroller=body.closest('dialog')??document.scrollingElement,keepY=scroller.scrollTop;
    const imageOpen=body.querySelector('[data-image-settings]')?.open??false;
    const editorView=editorUI?.capture()??editorDrafts.get(selectedSlot)?.view??{};editorUI?.destroy();editorUI=null;
    if(!equipment.baseCard) {
      const template=document.createElement('template');template.innerHTML=cardHtml;
      const card=template.content.querySelector('.ft-card');
      equipment.baseCard={hero:Number(card.dataset.cardHero)||null,pos:Number(card.dataset.cardPos)||null,art:card.dataset.cardArt||null,style:card.dataset.cardStyle||null,crop:JSON.parse(card.dataset.cardCrop||'null')};
      initialEquipment=JSON.stringify(equipment);
    }
    if(editHistory.slot!==selectedSlot)editHistory={slot:selectedSlot,undo:[],redo:[],last:null,at:0};
    const track=()=>{const h=editHistory,now=JSON.stringify(equipment);if(h.last!=null&&now!==h.last){if(Date.now()-h.at>600){h.undo.push(h.last);if(h.undo.length>100)h.undo.shift();}h.redo=[];h.at=Date.now();}h.last=now;};
    track();
    const base=equipment.baseCard;
    const template=document.createElement('template');template.innerHTML=cardHtml;
    const effectiveHero=base.hero||Number(template.content.querySelector('.ft-card').dataset.autoHero);
    // Any-hero screens (events, teams, couriers) sit under their own Miscellaneous entry, not every hero's list.
    const misc=miscSlot===selectedSlot||(()=>{const s=String(base.art??'').startsWith('scr:')&&screenArt(base.art);return !!s&&s.hero==null;})();
    const artOptions=cardArtOptions(effectiveHero,state?.screens??(String(base.art??'').startsWith('scr:')?[base.art]:[]));
    body.innerHTML=`${editable?'<div data-name-editor></div>':''}${cardSlotsHtml()}<div class="card-editor"><div data-card-editor><div class="editor-preview-heading"><strong>${side==='back'?'Back of card':'Live preview'}</strong><span>Changes stay local until you save.</span></div>${cardHtml}<p>Drag the artwork to adjust its framing. Drag the signature separately; arrow keys move the focused signature one step.</p></div><div class="card-editor-controls"><div class="part-panel" data-part-panel hidden></div><details class="card-settings" data-image-settings ${imageOpen?'open':''}><summary><strong>Artwork</strong><span>Hero, background, crop, and color</span></summary><div><label>Hero<select data-base="hero"><option value="">Most played hero</option><option value="misc">Miscellaneous</option>${[...HERO_META].sort((a,b)=>a[1].localeCompare(b[1])).map(([id,name])=>`<option value="${id}">${esc(name)}</option>`).join('')}</select></label><div data-image-gallery></div><details class="image-adjustments"><summary>Hue &amp; positioning</summary><div><label>Hue <output data-hue-value>${equipment.hue??0}</output><input type="range" data-hue min="0" max="360" value="${equipment.hue??0}"></label>${[['x','Image horizontal',0,100,1],['y','Image vertical',0,100,1],['zoom','Image zoom',1,3,.01],['rot','Image rotation',-180,180,1]].map(([key,label,min,max,step])=>`<label>${label}<input type="range" data-crop="${key}" min="${min}" max="${max}" step="${step}" value="${(base.crop??defaultCardCrop(cardArtwork(effectiveHero,base)))[key]??0}"></label>`).join('')}<div class="crop-turn"><button type="button" data-crop-flip>Mirror left/right</button> <button type="button" data-crop-turn>Mirror top/bottom</button></div></div></details></div></details><section class="appearance-settings"><header><div><small>Card treatment</small><h3>Appearance</h3></div><span>Only your collected styles appear here.</span></header><div class="appearance-choice-columns"><div class="border-choice-column">${visualStyleChoices('border')}${livingChoices()}</div>${visualStyleChoices('finish')}</div>${twinChoices()}<label class="emblem-toggle"><input type="checkbox" data-emblem ${equipment.emblem===false?'':'checked'} ${editable?'':'disabled'}> Show border symbol</label>${editable?'<button type="button" class="emblem-add" data-emblem-add>Add a symbol</button>':''}</section><details class="card-settings" open><summary><strong>Text &amp; signature</strong><span>Name style, modifier, and placement</span></summary><div>${visualTextChoices('autograph')}${visualTextChoices('translation')}${visualTextChoices('namefx')}${letterCaseHtml(editable)}<label class="plate-text" data-plate-text-wrap ${equipment.autograph==='license-plate'?'':'hidden'}>Plate top text <input type="text" data-plate-text maxlength="20" placeholder="AD2L · SCRIM LEAGUE" value="${esc(equipment.plateText??'')}" ${editable?'':'disabled'}></label><p>Signatures use your player name.</p><details class="image-adjustments"><summary>Signature positioning</summary><div>${[['x','Horizontal',0,100],['y','Vertical',0,100],['size','Size',5,maxSignatureSize(equipment,shownName())],['rotation','Rotation',-180,180]].map(([k,label,min,max])=>`<label>${label} <output data-value="${k}">${Math.round(equipment[k])}</output><input type="range" data-position="${k}" min="${min}" max="${max}" value="${equipment[k]}"></label>`).join('')}<button type="button" data-reset>Reset signature placement</button></div></details></div></details>${layoutControlsHtml()}<div class="editor-savebar">${[['particleSpeed','Finish speed'],['particleAmount','Particle amount'],['borderSpeed','Border speed']].map(([k,label])=>`<label class="particle-speed-control" data-tune-control="${k}">${label} <output data-tune-value="${k}">${equipment[k]}%</output><input type="range" data-tune="${k}" min="50" max="200" step="10" value="${equipment[k]}" ${editable?'':'disabled'}></label>`).join('')}<div class="particle-group-host" data-particle-controls="border" hidden></div><div class="particle-group-host" data-particle-controls="finish" hidden></div><button type="button" data-save>Save card ${selectedSlot+1}</button></div></div></div>`;
    wireCardSlots();
    if(editable)mountNameEditor(body.querySelector('[data-name-editor]'),{state,inGame:name,action,onSaved:next=>{state=next;draw();say(shownNickname(next)?`Showing ${shownNickname(next)} on your cards and profile.`:'Showing your in-game name.');}});
    const card=body.querySelector('.ft-card');card.dataset.designSlot=selectedSlot;card.classList.remove('flipped');fitDesignCards(card);
    card.querySelectorAll('button').forEach(b=>b.remove());
    // Twin Card: the preview shows the side being edited (card-arcana.css). The other side is a copy of this
    // card with that side's design, seen when Preview turn plays the turn (parts/card-editor-ui.js).
    {
      const tw=whole().twin;let wrap=card.parentElement.classList.contains('ft-twin')?card.parentElement:null;
      wrap?.querySelectorAll(':scope > .ft-twin-b').forEach(b=>b.remove());
      if(tw){
        if(!wrap){wrap=document.createElement('div');card.before(wrap);wrap.append(card);}
        wrap.className='ft-twin';wrap.dataset.twin=tw.turn;
        const other=card.cloneNode(true);other.classList.add('ft-twin-b');other.setAttribute('aria-hidden','true');other.removeAttribute('data-preview-paused');
        const {twin,...front}=side==='back'?frontStash:equipment;
        wrap.append(other);applyEquipment(other,side==='back'?front:tw.design,shownName());
      } else if(wrap){wrap.classList.remove('ft-twin');delete wrap.dataset.twin;}
    }
    let movingFinish=false;
    const update=()=>{track();applyEquipment(card,equipment,shownName());wireSignature();wireFinishPlacement();body.querySelectorAll('[data-back-section]').forEach(input=>input.checked=backPartShown(equipment.layout,input.dataset.backSection));say(JSON.stringify(whole())===initialEquipment?'':'Unsaved card changes');};
    body.querySelector('.appearance-settings').insertAdjacentHTML('afterend','<div data-effect-controls></div>');
    const effectHost=body.querySelector('[data-effect-controls]');
    const drawEffects=()=>{effectHost.innerHTML=effectControlsHtml(equipment);effectHost.hidden=!effectHost.innerHTML;effectHost.querySelectorAll('input,button').forEach(input=>input.disabled=!editable);const move=effectHost.querySelector('[data-finish-move]');if(move){move.setAttribute('aria-pressed',String(movingFinish));move.textContent=movingFinish?'Done positioning finish':'Move finish on card';}};
    effectHost.oninput=event=>{
      const input=event.target.closest('[data-effect]');if(!input||!editable)return;
      equipment.finishSettings??={};const s=normalizeEffect('finish-'+equipment.finish,equipment.finishSettings[equipment.finish]);
      s[input.dataset.effect]=Number(input.value);equipment.finishSettings[equipment.finish]=s;
      effectHost.querySelector(`[data-effect-value="${input.dataset.effect}"]`).textContent=input.value;update();
    };drawEffects();
    effectHost.onclick=event=>{
      if(!editable)return;
      if(event.target.closest('[data-finish-move]')){movingFinish=!movingFinish;drawEffects();wireFinishPlacement();if(movingFinish&&!body.classList.contains('editor-workspace'))card.scrollIntoView({block:'center',behavior:'smooth'});}
      if(event.target.closest('[data-finish-reset]')){if(equipment.finishSettings)delete equipment.finishSettings[equipment.finish];drawEffects();update();}
    };
    function wireFinishPlacement(){
      card.querySelectorAll('.finish-position-handle').forEach(el=>el.remove());
      if(!editable||!movingFinish||!EDITABLE_FINISHES.includes(equipment.finish))return;
      const id=equipment.finish,s=normalizeEffect('finish-'+id,equipment.finishSettings?.[id]),face=card.querySelector('.ft-front');
      const handle=document.createElement('button');handle.type='button';handle.className='finish-position-handle';handle.setAttribute('aria-label',`Move ${itemByKey('finish:'+id).name} finish`);handle.title='Drag to move finish; arrow keys move one step; Escape finishes positioning';
      const place=()=>{handle.style.left=`calc(${s.x}% + ${1-s.x/50} * var(--frame))`;handle.style.top=`calc(${s.y}% + ${1-s.y/50} * var(--frame))`;};
      const sync=()=>{
        equipment.finishSettings??={};equipment.finishSettings[id]=s;
        const group=card.querySelector('[data-finish-transform]'),p=finishPlacement(id,s);if(group){group.setAttribute('transform',p.transform);group.setAttribute('opacity',p.opacity);}
        for(const k of ['x','y']){const input=effectHost.querySelector(`[data-effect="${k}"]`);if(input)input.value=s[k];const output=effectHost.querySelector(`[data-effect-value="${k}"]`);if(output)output.textContent=s[k];}
        place();say('Unsaved card changes');
      };
      place();card.querySelector('.ft-flip').append(handle);
      handle.onpointerdown=e=>{
        if(e.button!==0)return;e.preventDefault();e.stopPropagation();handle.setPointerCapture(e.pointerId);
        const grab=dragGrab(handle,e);
        handle.onpointermove=ev=>{Object.assign(s,positionAtPointer(s,pointerPoint(ev),grab,dragBounds(handle),dragFrame(face)));sync();};
        handle.onpointerup=handle.onpointercancel=()=>{handle.onpointermove=null;update();card.querySelector('.finish-position-handle')?.focus({preventScroll:true});};
      };
      handle.onkeydown=e=>{
        if(e.key==='Escape'){e.preventDefault();movingFinish=false;drawEffects();wireFinishPlacement();return;}
        const d={ArrowLeft:['x',-1],ArrowRight:['x',1],ArrowUp:['y',-1],ArrowDown:['y',1]}[e.key];if(!d)return;e.preventDefault();s[d[0]]=Math.max(0,Math.min(100,s[d[0]]+d[1]));sync();update();card.querySelector('.finish-position-handle')?.focus({preventScroll:true});
      };
    }
    // Per-card tuning sliders, each shown only when what's equipped uses it.
    const tuneShown={particleSpeed:()=>PARTICLE_FINISHES.includes(equipment.finish),particleAmount:()=>hasParticleAmount(equipment.finish),borderSpeed:()=>isFxBorder(equipment.border)};
    // Count, size and speed for each particle group of the equipped border and finish (lib/cosmetics-particle-groups.js).
    const particleStore=type=>type==='border'?(equipment.borderSettings??={}):(equipment.finishSettings??={});
    const drawParticles=()=>body.querySelectorAll('[data-particle-controls]').forEach(host=>{
      const type=host.dataset.particleControls,id=equipment[type],drawn=`${id}:${JSON.stringify((type==='border'?equipment.borderSettings:equipment.finishSettings)?.[id]??null)}`;
      if(host.dataset.drawn!==drawn){host.innerHTML=particleControlsHtml(type,id,(type==='border'?equipment.borderSettings:equipment.finishSettings)?.[id]);host.dataset.drawn=drawn;}
      host.hidden=!host.innerHTML;host.querySelectorAll('input,button').forEach(input=>input.disabled=!editable);
    });
    body.querySelectorAll('[data-particle-controls]').forEach(host=>{
      const type=host.dataset.particleControls;
      host.oninput=event=>{
        const input=event.target.closest('[data-particle]');if(!input||!editable)return;
        const id=equipment[type],store=particleStore(type),s=type==='finish'?normalizeEffect('finish-'+id,store[id]):normalizeParticles(type,id,store[id]);
        s[input.dataset.particle]=Number(input.value);store[id]=s;
        host.querySelector(`[data-particle-value="${input.dataset.particle}"]`).textContent=input.value;host.dataset.drawn=`${id}:${JSON.stringify(s)}`;update();
      };
      host.onclick=event=>{
        if(!editable||!event.target.closest('[data-particle-reset]'))return;
        const id=equipment[type],store=particleStore(type);
        if(type==='finish'&&EDITABLE_FINISHES.includes(id)){const s=normalizeEffect('finish-'+id,store[id]);Object.assign(s,normalizeParticles('finish',id,{}));store[id]=s;}else delete store[id];
        drawParticles();update();
      };
    });
    const syncTuneControls=()=>{drawParticles();body.querySelectorAll('[data-tune]').forEach(input=>{const k=input.dataset.tune;input.closest('[data-tune-control]').hidden=!tuneShown[k]();input.value=equipment[k];body.querySelector(`[data-tune-value="${k}"]`).textContent=`${equipment[k]}%`;});};
    body.querySelectorAll('[data-tune]').forEach(input=>{input.oninput=()=>{equipment[input.dataset.tune]=Number(input.value);syncTuneControls();update();};});syncTuneControls();
    const layoutTools=wireLayout(card,update,target=>editorUI?.select(target,false),track);
    // Keys: Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo, Delete removes the selected part or symbol, Escape closes its menu.
    const restore=(from,to)=>{
      const h=editHistory;if(!h[from].length)return;
      h[to].push(JSON.stringify(equipment));h.last=h[from].pop();h.at=0;equipment=JSON.parse(h.last);
      drawEditor();
      say(JSON.stringify(equipment)===initialEquipment?'':'Unsaved card changes');
    };
    editorKeys?.abort();editorKeys=new AbortController();
    const keys=editorKeys;
    document.addEventListener('keydown',e=>{
      if(!card.isConnected){keys.abort();return;}
      const t=e.target,typing=t.closest?.('textarea,select,[contenteditable]')||(t.tagName==='INPUT'&&!['range','checkbox','radio','button','color'].includes(t.type));
      if(typing||e.altKey||!editable)return;
      const k=e.key.toLowerCase(),panel=body.querySelector('[data-part-panel]');
      if(e.ctrlKey||e.metaKey){if(k==='z'||k==='y'){e.preventDefault();if(k==='y'||e.shiftKey)restore('redo','undo');else restore('undo','redo');}return;}
      if(!panel||panel.hidden)return;
      if(e.key==='Delete'||e.key==='Backspace'){const b=panel.querySelector('[data-pp-show].pp-remove,[data-em-remove]');if(b){e.preventDefault();b.click();}}
      else if(e.key==='Escape')panel.querySelector('[data-pp-close],[data-em-close],[data-art-close]')?.click();
    },{signal:keys.signal});
    const refreshTextChoices=()=>{body.querySelectorAll('[data-text-choice]').forEach(button=>{
      const type=button.dataset.textChoice,id=button.dataset.choice,selected=equipment[type]===id;
      button.setAttribute('aria-pressed',String(selected));button.querySelector('[data-choice-status]').textContent=selected?'Selected':'Select';
      const preview=button.querySelector('[data-text-choice-preview]');
      if(type==='autograph')preview.innerHTML=id==='none'?'<span class="no-signature-preview">—</span>':`<span class="collection-swatch signature-sample">${signatureHtml({...equipment,autograph:id},myName()??shownName()).replace('card-autograph','collection-signature')}</span>`;
      else if(type==='namefx'){const fx=itemByKey(`namefx:${id}`);preview.className='name-rendering-preview namefx-preview';preview.textContent=renderedName(shownName(),equipment.translation,equipment.letterCase);preview.style.cssText=fx?`color:${fx.a};text-shadow:0 0 6px ${fx.b},0 0 12px ${fx.b}`:'';}
      else {preview.className=`name-rendering-preview ${id}`;preview.textContent=renderedName(shownName(),id,equipment.letterCase);}
    });drawLetterCase(body,equipment.translation,equipment.letterCase,shownName());const plate=body.querySelector('[data-plate-text-wrap]');if(plate)plate.hidden=equipment.autograph!=='license-plate';};
    body.querySelectorAll('[data-text-choice]').forEach(button=>button.onclick=()=>{equipment[button.dataset.textChoice]=button.dataset.choice;refreshTextChoices();update();});
    body.querySelectorAll('[data-letter-case]').forEach(button=>button.onclick=()=>{if(button.dataset.letterCase==='upper')equipment.letterCase='upper';else delete equipment.letterCase;refreshTextChoices();update();});
    // License Plate's top band (lib/cosmetics-wave2-signatures.js): blank shows the league's name.
    const plateInput=body.querySelector('[data-plate-text]');
    if(plateInput)plateInput.oninput=()=>{const v=plateInput.value.toUpperCase().replace(/[^A-Z0-9 .·'&!-]/g,'');if(plateInput.value!==v)plateInput.value=v;if(v.trim())equipment.plateText=v.trim();else delete equipment.plateText;update();};
    refreshTextChoices();
    // With Double finish the finish list picks several: the main finish, then each stacked layer.
    const stacking=()=>hasArcanaUpgrade(state)&&finishStackLimit(state)>0;
    const finishLayers=()=>{const stack=(equipment.finishStack??[]).filter(id=>id!==equipment.finish);return equipment.finish===DEFAULT_EQUIPMENT.finish?stack:[equipment.finish,...stack];};
    const refreshStyleChoices=()=>body.querySelectorAll('[data-style-choice]').forEach(button=>{const type=button.dataset.styleChoice;
      if(type==='finish'&&stacking()&&button.dataset.choice!==DEFAULT_EQUIPMENT.finish){const layers=finishLayers(),at=layers.indexOf(button.dataset.choice);button.setAttribute('aria-pressed',String(at>=0));button.querySelector('[data-choice-status]').textContent=at<0?itemByKey(`finish:${button.dataset.choice}`)?.rarity??'':layers.length>1?`Layer ${at+1}`:'Selected';return;}
      const selected=(equipment[type]??'none')===button.dataset.choice;button.setAttribute('aria-pressed',String(selected));button.querySelector('[data-choice-status]').textContent=selected?'Selected':itemByKey(`${type}:${button.dataset.choice}`)?.rarity??'standard';});
    body.querySelectorAll('[data-style-choice]').forEach(button=>button.onclick=()=>{if(button.dataset.styleChoice==='border')body.querySelector('[data-em-close]')?.click();if(button.dataset.styleChoice==='finish')movingFinish=false;
      if(button.dataset.styleChoice==='finish'&&stacking()){
        const id=button.dataset.choice,layers=finishLayers(),max=finishStackLimit(state)+1;
        let next=id===DEFAULT_EQUIPMENT.finish?[]:layers.includes(id)?layers.filter(f=>f!==id):layers.length<max?[...layers,id]:null;
        if(!next){say(`All ${max} layers are in use. Unselect one first.`);return;}
        equipment.finish=next[0]??DEFAULT_EQUIPMENT.finish;if(next.length>1)equipment.finishStack=next.slice(1);else delete equipment.finishStack;
      }
      else equipment[button.dataset.styleChoice]=button.dataset.choice;refreshStyleChoices();syncTuneControls();drawEffects();update();});
    refreshStyleChoices();
    const refreshStackChoices=()=>{
      const stack=(equipment.finishStack??[]).filter(id=>id!==equipment.finish);
      body.querySelectorAll('[data-stack-choice]').forEach(button=>{
        const id=button.dataset.stackChoice,main=id===equipment.finish,on=stack.includes(id);
        button.setAttribute('aria-pressed',String(on));button.disabled=!editable||main||(!on&&stack.length>=finishStackLimit(state));
        button.querySelector('[data-choice-status]').textContent=main?'Main finish':on?`Layer ${stack.indexOf(id)+2}`:stack.length>=finishStackLimit(state)?'Full':'Stack';
      });
      // Layer order, top first: the bottom layer is the main finish, so moving one there makes it the main.
      // With no main finish only the stacked ones are listed.
      const order=body.querySelector('[data-stack-order]');if(!order)return;
      const plain=equipment.finish===DEFAULT_EQUIPMENT.finish,layers=plain?stack:[equipment.finish,...stack],top=layers.length-1,label=id=>itemByKey(`finish:${id}`)?.name??id;
      order.hidden=!stack.length;
      order.innerHTML=stack.length?[...layers].reverse().map((id,n)=>{const at=top-n;return `<li><b>${at===top?'Top':at===0?'Bottom':'Middle'}</b><span>${esc(label(id))}</span><button type="button" data-layer-move="${at}" data-dir="1" aria-label="Move ${esc(label(id))} up" ${at===top||!editable?'disabled':''}>↑</button><button type="button" data-layer-move="${at}" data-dir="-1" aria-label="Move ${esc(label(id))} down" ${at===0||!editable?'disabled':''}>↓</button></li>`;}).join(''):'';
      order.querySelectorAll('[data-layer-move]').forEach(b=>b.onclick=()=>{
        const at=Number(b.dataset.layerMove),to=at+Number(b.dataset.dir),next=[...layers];
        [next[at],next[to]]=[next[to],next[at]];
        if(plain)equipment.finishStack=next;else{equipment.finish=next[0];equipment.finishStack=next.slice(1);}movingFinish=false;
        refreshStyleChoices();refreshStackChoices();syncTuneControls();drawEffects();update();
      });
    };
    body.querySelectorAll('[data-stack-choice]').forEach(button=>button.onclick=()=>{
      const id=button.dataset.stackChoice,stack=(equipment.finishStack??[]).filter(f=>f!==equipment.finish);
      const next=stack.includes(id)?stack.filter(f=>f!==id):[...stack,id].slice(0,finishStackLimit(state));
      if(next.length)equipment.finishStack=next;else delete equipment.finishStack;
      refreshStackChoices();update();
    });
    body.querySelectorAll('[data-style-choice="finish"]').forEach(button=>button.addEventListener('click',refreshStackChoices));
    refreshStackChoices();
    function drawImageGallery() {
      const host=body.querySelector('[data-image-gallery]'),scrolls=[...host.querySelectorAll('.image-choice-strip')].map(el=>el.scrollLeft);
      const currentArt=cardArtwork(effectiveHero,base);
      const thumbnail=(art,style)=>art?`<span class="ft-art-thumb ${esc(art.cls??'')}" data-style="${esc(style)}"><span class="ft-art"><img src="${esc(art.src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span></span>`:'<span class="image-choice-empty">Choose a hero</span>';
      host.innerHTML=`<fieldset class="image-choice-group"><legend>Background</legend><div class="image-choice-strip">${artOptions.filter(art=>art.id!=null&&(art.hero===null)===misc).map(art=>`<button type="button" data-image-choice="art" data-choice="${esc(art.id??'')}" aria-pressed="${(base.art??null)===art.id}" ${editable?'':'disabled'}>${thumbnail(art,currentArt?.style??'stencil')}<strong>${esc(art.label)}</strong></button>`).join('')||(misc?'<p>No event, team or courier screens yet. They come from packs.</p>':'<p>Choose a hero to see backgrounds.</p>')}</div></fieldset><fieldset class="image-choice-group"><legend>Image style</legend><div class="image-choice-strip">${CARD_STYLES.map(([id,label])=>`<button type="button" data-image-choice="style" data-choice="${id==='plain'?'':id}" aria-pressed="${(base.style??'plain')===id}" ${editable?'':'disabled'}>${thumbnail(currentArt,id)}<strong>${label}</strong></button>`).join('')}</div></fieldset>`;
      host.querySelectorAll('.image-choice-strip').forEach((el,i)=>el.scrollLeft=scrolls[i]??0);
      host.querySelectorAll('[data-image-choice]').forEach(button=>button.onclick=()=>{
        const type=button.dataset.imageChoice;base[type]=button.dataset.choice||null;
        if(type==='art') {if(base.art&&!base.hero)base.hero=effectiveHero;base.crop=null;body.querySelectorAll('[data-crop]').forEach(input=>input.value=defaultCardCrop(cardArtwork(effectiveHero,base))[input.dataset.crop]??0);}
        update();drawImageGallery();
        host.querySelector(`[data-image-choice="${type}"][data-choice="${CSS.escape(button.dataset.choice)}"]`)?.focus({preventScroll:true});
      });
    }
    drawImageGallery();
    body.querySelectorAll('[data-base]').forEach(s=>{
      const key=s.dataset.base;s.value=key==='hero'&&misc?'misc':base[key]??'';
      s.onchange=()=>{if(key==='hero'){miscSlot=s.value==='misc'?selectedSlot:null;if(miscSlot!=null){drawEditor();return;}}base[key]=key==='hero'?(Number(s.value)||null):(s.value||null);if(key==='hero'){base.art=null;base.crop=null;drawEditor();}else {if(key==='art'){if(base.art&&!base.hero)base.hero=effectiveHero;base.crop=null;}update();}};
    });
    body.querySelector('[data-emblem]').onchange=e=>{equipment.emblem=e.target.checked;update();};
    body.querySelector('[data-hue]').oninput=e=>{equipment.hue=Number(e.target.value);body.querySelector('[data-hue-value]').textContent=equipment.hue;update();};
    body.querySelectorAll('[data-crop]').forEach(input=>input.oninput=()=>{base.crop??=defaultCardCrop(cardArtwork(effectiveHero,base));base.crop[input.dataset.crop]=Number(input.value);update();});
    const cropOf=()=>base.crop??=defaultCardCrop(cardArtwork(effectiveHero,base));
    body.querySelector('[data-crop-flip]').onclick=()=>{const c=cropOf();c.flip=!c.flip;update();};
    body.querySelector('[data-crop-turn]').onclick=()=>{const c=cropOf();c.flip=!c.flip;c.rot=((c.rot??0)+180>180)?(c.rot??0)-180:(c.rot??0)+180;body.querySelector('[data-crop="rot"]').value=c.rot;update();};
    body.querySelectorAll('[data-position]').forEach(input=>input.oninput=()=>{equipment[input.dataset.position]=Number(input.value);syncControls();update();});
    const syncControls=()=>{body.querySelectorAll('[data-position]').forEach(input=>{if(input.dataset.position==='size')input.max=maxSignatureSize(equipment,shownName());input.value=equipment[input.dataset.position];body.querySelector(`[data-value="${input.dataset.position}"]`).textContent=Math.round(equipment[input.dataset.position]);});};
    const front=card.querySelector('.ft-front');let pan=null;
    front.onpointerdown=e=>{
      if(!editable||busy||!effectiveHero||e.button!==0||e.target.closest('.card-autograph,[data-part],.cosmetic-emblem,.sig-wheel,a,button'))return;
      const rect=front.getBoundingClientRect();
      pan={id:e.pointerId,x:e.clientX,y:e.clientY,width:rect.width,height:rect.height,crop:{...(base.crop??defaultCardCrop(cardArtwork(effectiveHero,base)))}};
      front.setPointerCapture(e.pointerId);front.classList.add('panning');e.preventDefault();
    };
    front.onpointermove=e=>{
      if(!pan||e.pointerId!==pan.id)return;
      const dx=e.clientX-pan.x,dy=e.clientY-pan.y;if(Math.abs(dx)+Math.abs(dy)<2)return;
      base.crop=nudgeCrop(pan.crop,dx,dy,pan.width,pan.height,card.querySelector('.ft-art img'));
      card.classList.add('ft-custom-crop');for(const k of ['x','y']){card.style.setProperty(`--art-${k}`,`${base.crop[k]}%`);card.style.setProperty(`--art-${k}f`,base.crop[k]/100);}card.style.setProperty('--art-zoom',base.crop.zoom);card.style.setProperty('--art-rot',`${base.crop.rot??0}deg`);card.style.setProperty('--art-flip',base.crop.flip?-1:1);
      body.querySelectorAll('[data-crop]').forEach(input=>input.value=base.crop[input.dataset.crop]??0);say('Unsaved card changes');
    };
    const stopPan=e=>{if(pan?.id!==e.pointerId)return;pan=null;front.classList.remove('panning');if(front.hasPointerCapture(e.pointerId))front.releasePointerCapture(e.pointerId);};
    front.onpointerup=stopPan;front.onpointercancel=stopPan;front.onlostpointercapture=()=>{pan=null;front.classList.remove('panning');};
    function wireSignature() {
      // A new style, modifier or case moves where the signature stops growing.
      const sizeInput=body.querySelector('[data-position="size"]');if(sizeInput){sizeInput.max=maxSignatureSize(equipment,shownName());sizeInput.value=equipment.size;}
      const prior=card.querySelector('.card-autograph');if(prior?._editorMoveSync)prior.removeEventListener('pointermove',prior._editorMoveSync);
      card.querySelectorAll('.sig-wheel:not(.part-wheel)').forEach(w=>w.remove());
      const sig=card.querySelector('.card-autograph');if(!sig)return;sig.tabIndex=editable?0:-1;sig.setAttribute('role','img');
      sig.onpointerdown=e=>{
        if(!editable)return;e.preventDefault();const face=card.querySelector('.ft-front'),grab=dragGrab(sig,e);sig.setPointerCapture(e.pointerId);
        sig.onpointermove=ev=>{Object.assign(equipment,positionAtPointer(equipment,pointerPoint(ev),grab,dragBounds(sig),dragFrame(face)));sig.style.left=equipment.x+'%';sig.style.top=equipment.y+'%';syncControls();say('Unsaved card changes');};
        sig.onpointerup=()=>{sig.onpointermove=null;};sig.onpointercancel=sig.onpointerup;
      };
      // Rotation wheel: a ring round the signature with a handle at its angle; drag the handle to turn it.
      if(editable) {
        const front=card.querySelector('.ft-front'),wheel=document.createElement('div'),dot=document.createElement('button');
        wheel.className='sig-wheel';dot.type='button';dot.className='sig-wheel-handle';dot.setAttribute('aria-label','Rotate signature');dot.title='Drag to rotate (Shift snaps to 15°)';
        const grow=document.createElement('button');grow.type='button';grow.className='sig-size-handle';grow.setAttribute('aria-label','Resize signature');grow.title='Drag to resize';
        wheel.append(dot,grow);front.append(wheel);
        const place=()=>{const d=Math.max(72,sig.offsetWidth+28);wheel.style.width=wheel.style.height=d+'px';wheel.style.setProperty('--wheel-r',d/2+'px');wheel.style.left=equipment.x+'%';wheel.style.top=equipment.y+'%';dot.style.setProperty('--wheel-angle',equipment.rotation+'deg');};
        place();
        const sync=()=>{place();sig.style.left=equipment.x+'%';sig.style.top=equipment.y+'%';};
        sig._editorMoveSync=sync;sig.addEventListener('pointermove',sync);
        dot.onpointerdown=e=>{
          e.preventDefault();e.stopPropagation();dot.setPointerCapture(e.pointerId);wheel.classList.add('turning');
          dot.onpointermove=ev=>{
            const r=wheel.getBoundingClientRect();let a=Math.atan2(ev.clientY-(r.top+r.height/2),ev.clientX-(r.left+r.width/2))*180/Math.PI;
            if(ev.shiftKey)a=Math.round(a/15)*15;else for(const t of [-180,-90,0,90,180])if(Math.abs(a-t)<3)a=t;
            equipment.rotation=Math.round(a);sig.style.setProperty('--placement-rotation',equipment.rotation+'deg');place();syncControls();say('Unsaved card changes');
          };
          dot.onpointerup=dot.onpointercancel=()=>{dot.onpointermove=null;wheel.classList.remove('turning');};
        };
        // Size handle: drag away from the signature to make it bigger, towards it to shrink it.
        grow.onpointerdown=e=>{
          e.preventDefault();e.stopPropagation();grow.setPointerCapture(e.pointerId);wheel.classList.add('turning');
          const r=wheel.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,dist=ev=>Math.max(8,Math.hypot(ev.clientX-cx,ev.clientY-cy));
          const d0=dist(e),size0=equipment.size;
          grow.onpointermove=ev=>{
            equipment.size=Math.round(Math.max(5,Math.min(maxSignatureSize(equipment,shownName()),size0*dist(ev)/d0))*2)/2;
            sig.style.setProperty('--signature-size',(sig.classList.contains('exp-autograph')?equipment.size:signatureSize(equipment.size,renderedName(shownName(),equipment.translation,equipment.letterCase)))+'cqi');place();syncControls();say('Unsaved card changes');
          };
          grow.onpointerup=grow.onpointercancel=()=>{grow.onpointermove=null;wheel.classList.remove('turning');};
        };
      }
      sig.onkeydown=e=>{const d={ArrowLeft:['x',-1],ArrowRight:['x',1],ArrowUp:['y',-1],ArrowDown:['y',1]}[e.key];if(!editable||!d)return;e.preventDefault();equipment[d[0]]=Math.max(0,Math.min(100,equipment[d[0]]+d[1]));syncControls();update();card.querySelector('.card-autograph').focus();};
    }
    body.querySelector('[data-save]').disabled=!editable;
    const twinTurns=body.querySelectorAll('[data-twin-turn]');
    // A new back starts as a copy of the front, so changing its artwork is one step.
    const newBack=()=>{const {twin,...front}=structuredClone(equipment);return front;};
    twinTurns.forEach(b=>b.onclick=()=>{
      const turn=b.dataset.twinTurn;if(turn===(whole().twin?.turn??''))return;
      if(!turn){leaveBack();equipment.twin=null;freshHistory();}
      else {const f=side==='back'?frontStash:equipment;f.twin=f.twin?{...f.twin,turn}:{turn,design:newBack()};}
      drawEditor();say(JSON.stringify(whole())===initialEquipment?'':'Unsaved card changes');
    });
    // The preview's Front / Back (parts/card-editor-ui.js): with a twin on, Back is the twin's design, not stats.
    const setSide=toBack=>{
      if(!whole().twin)return false;if(toBack===(side==='back'))return toBack;
      if(!toBack)leaveBack();
      else {frontStash=equipment;equipment=structuredClone(equipment.twin.design);side='back';}
      freshHistory();drawEditor();say(JSON.stringify(whole())===initialEquipment?'':'Unsaved card changes');return true;
    };
    body.querySelector('[data-save]').onclick=async()=>{const data=await run('equip',{equipment:whole()},()=>{initialEquipment=JSON.stringify(whole());document.querySelectorAll(`.ft-card[data-pick="${own}"]:not(.ft-twin-b)`).forEach(c=>{const design=repaintDesign(c,state);if(design)applyEquipment(c,design,c.dataset.playerName??name);});});if(data){
      savedDraft(selectedSlot).clear();
      editorDrafts.delete(selectedSlot);
      if(!current() || !body.isConnected)return;
      const back=side==='back';side='front';frontStash=null;equipment=structuredClone(selectedEquipment());initialEquipment=JSON.stringify(equipment);if(back&&equipment.twin){frontStash=equipment;equipment=structuredClone(equipment.twin.design);side='back';freshHistory();}drawEditor();say(`Card ${selectedSlot+1} saved.`);}};
    body.querySelector('[data-reset]').onclick=()=>{Object.assign(equipment,{x:50,y:60,size:15,rotation:-7});syncControls();update();};
    // Read-only: every control off but Show the back, which only looks.
    if(!editable)body.querySelectorAll('input,select,button:not([data-layout-flip])').forEach(n=>n.disabled=true);
    update();
    const emptySlot=()=>designs().cardDesigns.findIndex((d,i)=>!d&&!editorDrafts.has(i)&&i!==selectedSlot);
    editorUI=mountCardEditorUI({body,card,view:editorView,onFace:setSide,twinBack:()=>side==='back',
      getState:()=>({equipment:whole(),baseline:initialEquipment,history:editHistory,editable,busy,hasSaved:!!designs().cardDesigns[selectedSlot],canDuplicate:emptySlot()>=0,dirtySlots:Array.from({length:designs().cardDesigns.length},(_,i)=>i).filter(i=>{if(i===selectedSlot)return false;const d=editorDrafts.get(i);return d&&(JSON.stringify(d.equipment)!==d.baseline||!designs().cardDesigns[i]);})}),
      onUndo:()=>restore('undo','redo'),onRedo:()=>restore('redo','undo'),
      onRevert:()=>{
        savedDraft(selectedSlot).clear();
        if(side==='back'){leaveBack();freshHistory();}
        if(!designs().cardDesigns[selectedSlot]){editorDrafts.delete(selectedSlot);editorUI?.destroy();editorUI=null;selectedSlot=designs().primaryCard;setQuery('slot',selectedSlot+1);const draft=editorDrafts.get(selectedSlot);equipment=draft?.equipment??structuredClone(selectedEquipment());initialEquipment=draft?.baseline??JSON.stringify(equipment);editHistory=draft?.history??{slot:selectedSlot,undo:[],redo:[],last:null,at:0};drawEditor();return;}
        editHistory.undo.push(JSON.stringify(equipment));editHistory.redo=[];equipment=JSON.parse(initialEquipment);editHistory.last=JSON.stringify(equipment);editHistory.at=0;drawEditor();
      },
      onDuplicate:()=>{const slot=emptySlot();if(slot<0)return;rememberEditor();leaveBack();const copy=structuredClone(equipment);editorUI?.destroy();editorUI=null;selectedSlot=slot;setQuery('slot',slot+1);equipment=copy;initialEquipment=JSON.stringify(selectedEquipment());editHistory={slot,undo:[],redo:[],last:null,at:0};drawEditor();say(`Draft copied to Card ${slot+1}. Save when ready.`);},
      onTarget:(target,selection)=>{movingFinish=target==='finish';drawEffects();wireFinishPlacement();layoutTools.selectTarget(target,selection);},
      onCompare:saved=>{if(saved)applyEquipment(card,JSON.parse(initialEquipment),shownName());else update();},
      onSettled:()=>{track();rememberEditor();},
      onDestroy:layoutTools.close,
    });
    sharing('card');
    rememberEditor();
    scroller.scrollTop=keepY;
  }
  // Layout (lib/card-layout.js): the card's name and its size, each front part shown or hidden,
  // sized and dragged anywhere, and the back's stats and sections.
  const layoutOf=()=>equipment.layout??={name:null,nameSize:100,front:{},back:{stats:null,positions:true,heroes:true}};
  function layoutControlsHtml() {
    const L=equipment.layout,role=Number(new DOMParser().parseFromString(cardHtml,'text/html').querySelector('.ft-card')?.dataset.role)||0;
    const stats=backStats(L,role),part=k=>L?.front?.[k];
    const statSelect=i=>`<select data-back-stat="${i}" aria-label="Back stat ${i+1}"><option value="">Empty</option>${BACK_STATS.map(([k,label])=>`<option value="${k}"${stats[i]===k?' selected':''}>${esc(label)}</option>`).join('')}</select>`;
    return `<details class="card-settings card-layout-settings" data-layout-face="front"><summary><strong>Front layout</strong><span>Name, text, and placement</span></summary><div>
      <label>Card name <input type="text" data-layout-name maxlength="${MAX_NAME}" placeholder="${esc(name)}" value="${esc(L?.name??'')}"></label>
      <label>Name size <output data-layout-namesize-value>${equipment.textSize??100}%</output><input type="range" data-layout-namesize min="50" max="200" value="${equipment.textSize??100}"></label>
      <fieldset class="layout-parts"><legend>Front</legend><p>Drag any text on the card to move it.</p>${FRONT_PARTS.map(([k,label])=>`<div class="layout-part"><label><input type="checkbox" data-part-show="${k}"${(part(k)?.show??shownByDefault(k))?' checked':''}> ${label}</label><input type="range" data-part-size="${k}" min="40" max="250" value="${part(k)?.size??100}" aria-label="${label} size"><button type="button" data-part-reset="${k}">Reset</button></div>`).join('')}</fieldset>
      <button type="button" data-layout-reset="front">Reset front layout</button>
    </div></details><details class="card-settings card-layout-settings" data-layout-face="back"><summary><strong>Back layout</strong><span>Stats, positions, and heroes</span></summary><div>
      <fieldset class="layout-back"><legend>Show on back</legend>
      ${[['tier','Tier & rating'],['team','Team'],['plus','Dota Plus hero levels']].map(([key,label])=>`<label><input type="checkbox" data-back-section="${key}"${backPartShown(L,key)?' checked':''}> ${label}</label>`).join('')}
      <p>Dota Plus levels appear beside top heroes when available.</p></fieldset>
      <fieldset class="layout-back"><legend>Back</legend><div class="layout-stats">${Array.from({length:MAX_BACK_STATS},(_,i)=>statSelect(i)).join('')}</div>
      <label><input type="checkbox" data-back-section="positions"${L?.back?.positions===false?'':' checked'}> Positions played</label>
      <label><input type="checkbox" data-back-section="heroes"${L?.back?.heroes===false?'':' checked'}> Top heroes</label></fieldset>
      <button type="button" data-layout-reset="back">Reset back layout</button>
    </div></details>`;
  }
  function wireLayout(card,update,onTarget=()=>{},track=()=>{}) {
    const front=card.querySelector('.ft-front'),q=sel=>body.querySelector(sel);
    q('[data-layout-name]').oninput=e=>{layoutOf().name=e.target.value.trim()||null;update();};
    // Name size scales the signature's lettering only; its flourish keeps the Signature section's Size.
    q('[data-layout-namesize]').oninput=e=>{const v=Number(e.target.value);equipment.textSize=v;q('[data-layout-namesize-value]').textContent=`${v}%`;update();};
    const partOf=k=>layoutOf().front[k]??={show:shownByDefault(k),x:null,y:null,size:100};
    body.querySelectorAll('[data-part-show]').forEach(b=>b.onchange=()=>{partOf(b.dataset.partShow).show=b.checked;update();});
    body.querySelectorAll('[data-part-size]').forEach(r=>r.oninput=()=>{partOf(r.dataset.partSize).size=Number(r.value);update();});
    body.querySelectorAll('[data-part-reset]').forEach(b=>b.onclick=()=>{delete layoutOf().front[b.dataset.partReset];const k=b.dataset.partReset;body.querySelector(`[data-part-show="${k}"]`).checked=shownByDefault(k);body.querySelector(`[data-part-size="${k}"]`).value=100;update();});
    const readStats=()=>{const keys=[...body.querySelectorAll('[data-back-stat]')].map(s=>s.value).filter(Boolean);layoutOf().back.stats=[...new Set(keys)];update();};
    body.querySelectorAll('[data-back-stat]').forEach(s=>s.onchange=readStats);
    body.querySelectorAll('[data-back-section]').forEach(b=>b.onchange=()=>{layoutOf().back[b.dataset.backSection]=b.checked;update();});
    body.querySelectorAll('[data-layout-reset]').forEach(button=>button.onclick=()=>{
      if(equipment.layout){const layout=layoutOf();if(button.dataset.layoutReset==='front'){layout.name=null;layout.nameSize=100;layout.front={};}else layout.back={stats:null,positions:true,heroes:true};}
      drawEditor();
    });
    let partClick=false;
    // Preserve the grabbed point when a full-width plate row becomes a free-standing object.
    front.addEventListener('pointerdown',e=>{
      const el=e.target.closest('[data-part]');if(!el||!editable||busy||e.button!==0)return;
      e.preventDefault();e.stopPropagation();
      const k=el.dataset.part,grab=dragGrab(el,e,true);
      const p=equipment.layout?.front?.[k]??{show:shownByDefault(k),x:null,y:null,size:100};
      const at=ev=>{layoutOf().front[k]=p;p.x??=50;p.y??=50;applyLayout(card,equipment.layout,name);Object.assign(p,positionAtPointer(p,pointerPoint(ev),grab,dragBounds(el,true),dragFrame(front)));applyLayout(card,equipment.layout,name);say('Unsaved card changes');};
      const start={x:e.clientX,y:e.clientY};let moved=false;
      const move=ev=>{if(!moved&&Math.hypot(ev.clientX-start.x,ev.clientY-start.y)<4)return;moved=true;partClick=true;at(ev);};
      const up=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);if(moved)update();selectPart(k);};
      addEventListener('pointermove',move);addEventListener('pointerup',up);
    },true);
    // Clicking a part opens its menu at the top of the right-hand column: remove, size, rotate, layer.
    const panel=q('[data-part-panel]');
    function selectPart(k) {
      onTarget('text');
      card.querySelectorAll('.part-selected').forEach(n=>n.classList.remove('part-selected'));
      front.querySelector(`[data-part="${k}"]`)?.classList.add('part-selected');
      const label=FRONT_PARTS.find(([key])=>key===k)[1],p=equipment.layout?.front?.[k]??{show:shownByDefault(k),x:null,y:null,size:100},opening=panel.hidden||panel.dataset.for!==k;
      const commit=()=>{layoutOf().front[k]=p;};
      panel.hidden=false;panel.dataset.for=k;
      panel.innerHTML=`<strong>${esc(label)}</strong><label>Size <output>${p.size}%</output><input type="range" data-pp="size" min="40" max="250" value="${p.size}"></label><label>Rotation <output>${p.rot??0}°</output><input type="range" data-pp="rot" min="-180" max="180" value="${p.rot??0}"></label><label>Layer <output>${p.z??0}</output><input type="range" data-pp="z" min="-10" max="10" value="${p.z??0}"></label><div><button type="button" data-pp-back>Send back</button> <button type="button" data-pp-forward>Bring forward</button> <button type="button" data-pp-reset>Reset</button> <button type="button" data-pp-show ${p.show?'class="pp-remove"':''}>${p.show?'Remove from card':'Put back on card'}</button> <button type="button" data-pp-close>Close</button></div>`;
      const sync=()=>{const c=body.querySelector(`[data-part-show="${k}"]`),r=body.querySelector(`[data-part-size="${k}"]`);if(c)c.checked=p.show;if(r)r.value=p.size;};
      panel.querySelector('[data-pp-show]').onclick=()=>{p.show=!p.show;commit();update();selectPart(k);sync();};
      panel.querySelectorAll('[data-pp]').forEach(r=>r.oninput=()=>{p[r.dataset.pp]=Number(r.value);commit();r.previousElementSibling.textContent=r.dataset.pp==='size'?`${r.value}%`:r.dataset.pp==='rot'?`${r.value}°`:r.value;update();sync();partWheelPlace?.();});
      const nudge=d=>{p.z=Math.max(-10,Math.min(10,(p.z??0)+d));commit();update();selectPart(k);};
      panel.querySelector('[data-pp-back]').onclick=()=>nudge(-1);
      panel.querySelector('[data-pp-forward]').onclick=()=>nudge(1);
      panel.querySelector('[data-pp-reset]').onclick=()=>{delete layoutOf().front[k];update();selectPart(k);sync();};
      panel.querySelector('[data-pp-close]').onclick=()=>{panel.hidden=true;clearPart();};
      // Bring the menu into view only when it opens for a new part, not on every slider or button inside it.
      if(opening&&!body.classList.contains('editor-workspace'))panel.scrollIntoView({block:'nearest'});
      // The same rotation ring the signature has, round the selected part.
      front.querySelectorAll('.part-wheel').forEach(w=>w.remove());
      const el=front.querySelector(`[data-part="${k}"]`);
      if(editable&&el&&p.show){
        const wheel=document.createElement('div'),dot=document.createElement('button');
        wheel.className='sig-wheel part-wheel';dot.type='button';dot.className='sig-wheel-handle';dot.setAttribute('aria-label',`Rotate ${label}`);dot.title='Drag to rotate (Shift snaps to 15°)';
        wheel.append(dot);front.append(wheel);
        const place=()=>{const fr=front.getBoundingClientRect(),b=el.getBoundingClientRect(),d=Math.max(64,Math.max(b.width,b.height)/(front.currentCSSZoom||1)+28);
          wheel.style.width=wheel.style.height=d+'px';wheel.style.setProperty('--wheel-r',d/2+'px');
          const z=front.currentCSSZoom||1;wheel.style.left=(b.left+b.width/2-fr.left)/z+'px';wheel.style.top=(b.top+b.height/2-fr.top)/z+'px';dot.style.setProperty('--wheel-angle',(p.rot??0)+'deg');};
        place();partWheelPlace=place;
        dot.onpointerdown=e=>{
          e.preventDefault();e.stopPropagation();dot.setPointerCapture(e.pointerId);wheel.classList.add('turning');
          dot.onpointermove=ev=>{
            const r=wheel.getBoundingClientRect();let a=Math.atan2(ev.clientY-(r.top+r.height/2),ev.clientX-(r.left+r.width/2))*180/Math.PI;
            if(ev.shiftKey)a=Math.round(a/15)*15;else for(const t of [-180,-90,0,90,180])if(Math.abs(a-t)<3)a=t;
            p.rot=Math.round(a);commit();applyLayout(card,equipment.layout,name);dot.style.setProperty('--wheel-angle',p.rot+'deg');
            const ri=panel.querySelector('[data-pp="rot"]');if(ri){ri.value=p.rot;ri.previousElementSibling.textContent=p.rot+'°';}say('Unsaved card changes');
          };
          dot.onpointerup=dot.onpointercancel=()=>{dot.onpointermove=null;wheel.classList.remove('turning');update();};
        };
      }
    }
    // Border symbols: drag one anywhere on the card; clicking it opens its menu (size, add another, remove).
    // The first drag turns the default top symbol into a placed one (equipment.emblems).
    const emblemEls=()=>[...card.querySelectorAll('.cosmetic-emblem')];
    const persistEmblems=list=>{if(hasExpansionEmblems(equipment.border)){equipment.borderEmblems??={};equipment.borderEmblems[equipment.border]=list;}else equipment.emblems=list;};
    const emblemsOf=(initialize=true)=>{
      if(hasExpansionEmblems(equipment.border)){
        if(!equipment.borderEmblems?.[equipment.border]){const initial=structuredClone(borderEmblemList(equipment));if(!initialize)return initial;persistEmblems(initial);update();}
        return equipment.borderEmblems[equipment.border];
      }
      if(!equipment.emblems){
        const defaults=defaultExpansionEmblems(equipment.border);if(defaults){if(!initialize)return defaults;equipment.emblems=defaults;update();return equipment.emblems;}
        const r=front.getBoundingClientRect(),b=emblemEls()[0]?.getBoundingClientRect(),pct=(v,n)=>Math.round(v/n*1000)/10;
        const initial=[{x:b?pct(b.left+b.width/2-r.left,r.width):50,y:b?pct(b.top+b.height/2-r.top,r.height):4,size:100}];if(!initialize)return initial;equipment.emblems=initial;update();
      }
      return equipment.emblems;
    };
    function selectEmblem(i) {
      onTarget('symbols');
      clearPart();const list=emblemsOf(false),m=list[i];if(!m)return;const commit=()=>persistEmblems(list);
      const mark=()=>emblemEls().forEach((n,j)=>n.classList.toggle('part-selected',j===i));mark();
      panel.hidden=false;panel.dataset.for="";panel.dataset.symbolIndex=String(i);
      panel.innerHTML=`<strong>Border symbol ${i+1} of ${list.length}</strong><label>Size <output>${m.size}%</output><input type="range" data-em-size min="50" max="300" value="${m.size}"></label><label>Rotation <output>${m.rotation??0}°</output><input type="range" data-em-rotation min="-180" max="180" value="${m.rotation??0}"></label><div><button type="button" data-em-add ${list.length>=MAX_EMBLEMS?'disabled':''}>Add another</button> <button type="button" data-em-remove class="pp-remove">Remove</button> <button type="button" data-em-close>Close</button></div><small>Drag a symbol to move it; drag its gold handle to rotate (Shift snaps to 15°). Up to ${MAX_EMBLEMS}.</small>`;
      panel.querySelector('[data-em-size]').oninput=e=>{m.size=Number(e.target.value);commit();e.target.previousElementSibling.textContent=`${m.size}%`;update();mark();partWheelPlace?.();};
      panel.querySelector('[data-em-rotation]').oninput=e=>{m.rotation=Number(e.target.value);commit();e.target.previousElementSibling.textContent=`${m.rotation}°`;update();mark();partWheelPlace?.();};
      panel.querySelector('[data-em-add]').onclick=()=>{list.push({x:Math.min(95,m.x+8),y:Math.min(95,m.y+8),size:m.size,...(m.rotation?{rotation:m.rotation}:{})});commit();update();selectEmblem(list.length-1);};
      panel.querySelector('[data-em-remove]').onclick=()=>{
        if(list.length>1){list.splice(i,1);commit();}
        else {if(equipment.borderEmblems?.[equipment.border])delete equipment.borderEmblems[equipment.border];else delete equipment.emblems;equipment.emblem=false;const box=q('[data-emblem]');if(box)box.checked=false;}
        update();panel.hidden=true;clearPart();
      };
      panel.querySelector('[data-em-close]').onclick=()=>{panel.hidden=true;clearPart();};
      if(editable){
        const wheel=document.createElement('div'),dot=document.createElement('button');
        wheel.className='sig-wheel part-wheel emblem-wheel';dot.type='button';dot.className='sig-wheel-handle';dot.setAttribute('aria-label',`Rotate border symbol ${i+1}`);dot.title='Drag to rotate (Shift snaps to 15°)';wheel.append(dot);card.querySelector('.ft-flip').append(wheel);
        const place=()=>{const el=emblemEls()[i];if(!el)return;const d=Math.max(64,Math.max(el.offsetWidth,el.offsetHeight)+28);wheel.style.width=wheel.style.height=d+'px';wheel.style.setProperty('--wheel-r',d/2+'px');wheel.style.left=(front.offsetLeft+front.clientLeft+m.x/100*front.clientWidth)+'px';wheel.style.top=(front.offsetTop+front.clientTop+m.y/100*front.clientHeight)+'px';dot.style.setProperty('--wheel-angle',(m.rotation??0)+'deg');};
        place();partWheelPlace=place;
        dot.onpointerdown=e=>{
          e.preventDefault();e.stopPropagation();dot.setPointerCapture(e.pointerId);wheel.classList.add('turning');
          dot.onpointermove=ev=>{const r=wheel.getBoundingClientRect();let angle=Math.atan2(ev.clientY-r.top-r.height/2,ev.clientX-r.left-r.width/2)*180/Math.PI;if(ev.shiftKey)angle=Math.round(angle/15)*15;else for(const snap of [-180,-90,0,90,180])if(Math.abs(angle-snap)<3)angle=snap;m.rotation=Math.round(angle);commit();emblemEls()[i]?.style.setProperty('--emblem-rotation',m.rotation+'deg');const input=panel.querySelector('[data-em-rotation]');input.value=m.rotation;input.previousElementSibling.textContent=m.rotation+'°';place();say('Unsaved card changes');};
          dot.onpointerup=dot.onpointercancel=()=>{dot.onpointermove=null;wheel.classList.remove('turning');update();mark();place();};
        };
      }
    }
    // "Add a symbol" turns symbols back on if they were off, then adds one in the middle of the card.
    q('[data-emblem-add]')?.addEventListener('click',()=>{
      if(equipment.emblem===false){if(equipment.borderEmblems?.[equipment.border])delete equipment.borderEmblems[equipment.border];else delete equipment.emblems;equipment.emblem=true;const box=q('[data-emblem]');if(box)box.checked=true;update();}
      const list=emblemsOf();
      if(list.length>=MAX_EMBLEMS)return say(`Up to ${MAX_EMBLEMS} border symbols.`);
      list.push({x:50,y:50,size:100});update();selectEmblem(list.length-1);
    });
    let emblemClick=false; // the click after a symbol drag lands on the card once the symbols redraw: skip it
    card.querySelector('.ft-flip').addEventListener('pointerdown',e=>{
      const el=e.target.closest('.cosmetic-emblem');emblemClick=!!el;if(!el||!editable||e.button!==0)return;
      e.preventDefault();e.stopPropagation();
      const i=emblemEls().indexOf(el),list=emblemsOf(false),m=list[i];if(!m)return;
      const grab=dragGrab(el,e),start=pointerPoint(e);let moved=false;
      const move=ev=>{
        if(!moved&&Math.hypot(ev.clientX-start.x,ev.clientY-start.y)<4)return;moved=true;
        Object.assign(m,positionAtPointer(m,pointerPoint(ev),grab,dragBounds(emblemEls()[i]),dragFrame(front)));
        persistEmblems(list);const n=emblemEls()[i];if(n){const outside=n.parentElement.classList.contains('ft-flip');n.style.left=outside?`calc(${m.x}% + ${1-m.x/50} * var(--frame))`:`${m.x}%`;n.style.top=outside?`calc(${m.y}% + ${1-m.y/50} * var(--frame))`:`${m.y}%`;}say('Unsaved card changes');
      };
      const up=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);update();selectEmblem(i);};
      addEventListener('pointermove',move);addEventListener('pointerup',up);
    },true);
    let partWheelPlace=null;
    const clearPart=()=>{card.querySelectorAll('.part-wheel,.part-selected').forEach(n=>n.classList.contains('part-wheel')?n.remove():n.classList.remove('part-selected'));partWheelPlace=null;};
    // Framing view: opened with the Artwork menu, it gets its own column on the far right and shows the whole
    // picture (rotation, mirror, zoom and hue applied) under a fixed card-shaped box. Dragging the picture there
    // reframes the card live. It stays open while other menus are used and closes only with its own button.
    const host=card.querySelector('.ft-art'),cardImg=()=>card.querySelector('.ft-art img');
    const cropNow=()=>{const b=equipment.baseCard;return b.crop??defaultCardCrop(cardArtwork(b.hero||Number(card.dataset.autoHero),b));};
    const setCrop=c=>{
      equipment.baseCard.crop=c;track();card.classList.add('ft-custom-crop');
      for(const [k,v] of [['x',`${c.x}%`],['y',`${c.y}%`],['xf',c.x/100],['yf',c.y/100],['zoom',c.zoom],['rot',`${c.rot??0}deg`],['flip',c.flip?-1:1]])card.style.setProperty(`--art-${k}`,v);
      body.querySelectorAll('[data-crop]').forEach(input=>input.value=c[input.dataset.crop]??0);say('Unsaved card changes');
    };
    let framing=null;
    const stopFraming=()=>{framing?.observer.disconnect();framing?.sizing.disconnect();framing?.stage.remove();framing=null;};
    function startFraming(sync) {
      if(framing?.stage.isConnected){framing.sync=sync;framing.draw();return;}
      stopFraming();const editorGrid=q('.card-editor');if(!host||!editorGrid)return;
      const stage=document.createElement('div');stage.className='art-stage';
      stage.innerHTML='<div class="art-stage-head"><strong>Framing</strong><button type="button" data-stage-close aria-label="Close framing view">Close</button></div><div class="art-stage-view"><img alt="" draggable="false"><div class="art-stage-box"></div></div><small>Drag the picture under the box. The card updates as you go.</small>';
      editorGrid.append(stage);stage.querySelector('[data-stage-close]').onclick=stopFraming;
      const view=stage.querySelector('.art-stage-view'),pic=view.querySelector('img'),box=view.querySelector('.art-stage-box');
      const draw=()=>{
        const src=cardImg(),W=host.offsetWidth,H=host.offsetHeight;if(!src||!W||!H)return;
        if(pic.src!==src.src)pic.src=src.src;
        const nw=src.naturalWidth,nh=src.naturalHeight,vw=view.clientWidth;if(!nw||!nh||!vw)return;
        const c=cropNow(),k=Math.max(W/nw,H/nh),imageW=nw*k,imageH=nh*k;
        const ox=c.x/100*imageW,oy=c.y/100*imageH,left=-c.x/100*(imageW-W),top=-c.y/100*(imageH-H),angle=(c.rot??0)*Math.PI/180;
        // Fit the complete transformed wallpaper and the card crop into the secondary view.
        const corners=[[0,0],[imageW,0],[0,imageH],[imageW,imageH]].map(([x,y])=>{
          const dx=(x-ox)*(c.flip?-1:1),dy=y-oy;
          return [left+ox+c.zoom*(Math.cos(angle)*dx-Math.sin(angle)*dy),top+oy+c.zoom*(Math.sin(angle)*dx+Math.cos(angle)*dy)];
        });
        const minX=Math.min(0,...corners.map(p=>p[0])),maxX=Math.max(W,...corners.map(p=>p[0])),minY=Math.min(0,...corners.map(p=>p[1])),maxY=Math.max(H,...corners.map(p=>p[1]));
        const sc=Math.min((vw-16)/(maxX-minX),(Math.min(330,vw*1.1)-16)/(maxY-minY)),iw=imageW*sc,ih=imageH*sc;
        const bx=(vw-(maxX-minX)*sc)/2-minX*sc,by=8-minY*sc;view.style.height=`${(maxY-minY)*sc+16}px`;
        const bw=W*sc,bh=H*sc;
        const filter=getComputedStyle(src).filter;
        box.style.cssText=`left:${bx}px;top:${by}px;width:${bw}px;height:${bh}px`;
        // Same geometry as the card's object-position + transform-origin, drawn unclipped.
        pic.style.cssText=`width:${iw}px;height:${ih}px;left:${bx-c.x/100*(iw-bw)}px;top:${by-c.y/100*(ih-bh)}px;transform-origin:${c.x/100*iw}px ${c.y/100*ih}px;transform:scale(${c.zoom}) rotate(${c.rot??0}deg) scaleX(${c.flip?-1:1});filter:${filter==='none'?'':filter} hue-rotate(${Number(equipment.hue)||0}deg)`;
        framing.scale=sc;
      };
      pic.onload=draw;
      view.onpointerdown=e=>{
        if(e.button!==0)return;e.preventDefault();view.setPointerCapture(e.pointerId);view.classList.add('panning');
        const start={x:e.clientX,y:e.clientY,crop:{...cropNow()},scale:framing?.scale};
        view.onpointermove=ev=>{const s=start.scale;if(s)setCrop(nudgeCrop(start.crop,(ev.clientX-start.x)/s,(ev.clientY-start.y)/s,host.offsetWidth,host.offsetHeight,cardImg()));};
        view.onpointerup=view.onpointercancel=()=>{view.onpointermove=null;view.classList.remove('panning');};
      };
      const observer=new MutationObserver(()=>{draw();framing?.sync();});
      observer.observe(card,{attributes:true,subtree:true,attributeFilter:['style','class','data-style','src']});
      const sizing=new ResizeObserver(draw);
      framing={stage,observer,sizing,sync,draw,scale:0};sizing.observe(view);sizing.observe(host);draw();
    }
    // Artwork menu in the same right-hand slot: hue, framing sliders and mirrors. It opens when the art is clicked or
    // rotated, along with the framing stage. Horizontal and Vertical move the picture straight across and up/down
    // on screen at any rotation; the rest drive the Artwork section's own inputs.
    function openArtPanel() {
      onTarget('artwork');
      clearPart();
      const real=k=>q(k==='hue'?'[data-hue]':`[data-crop="${k}"]`);if(!real('x'))return;
      const valueOf=k=>k==='hue'?Number(equipment.hue)||0:cropNow()[k]??0;
      const row=([k,label,min,max,step])=>`<label>${label} <output>${valueOf(k)}</output><input type="range" data-art="${k}" min="${min}" max="${max}" step="${step}" value="${valueOf(k)}" data-last="${valueOf(k)}"></label>`;
      panel.hidden=false;panel.dataset.for="";
      panel.innerHTML=`<strong>Artwork</strong>${[['hue','Hue',0,360,1],['x','Horizontal',0,100,1],['y','Vertical',0,100,1],['zoom','Zoom',1,3,.01],['rot','Rotation',-180,180,1]].map(row).join('')}<div><button type="button" data-art-flip>Mirror left/right</button> <button type="button" data-art-turn>Mirror top/bottom</button> <button type="button" data-art-close>Close</button></div><small>Drag the picture on the card or in the framing view.</small>`;
      let held=null;
      const sync=()=>panel.querySelectorAll('[data-art]').forEach(i=>{if(i===held)return;const v=valueOf(i.dataset.art);i.value=i.dataset.last=v;i.previousElementSibling.textContent=v;});
      panel.querySelectorAll('[data-art]').forEach(i=>i.oninput=()=>{
        const k=i.dataset.art;held=i;queueMicrotask(()=>{held=null;});i.previousElementSibling.textContent=i.value;
        if(k==='x'||k==='y'){
          const d=Number(i.value)-Number(i.dataset.last),W=host.offsetWidth,H=host.offsetHeight;i.dataset.last=i.value;
          setCrop(nudgeCrop(cropNow(),k==='x'?-d*W/100:0,k==='y'?-d*H/100:0,W,H,cardImg()));
        } else {const r=real(k);r.value=i.value;r.dispatchEvent(new Event('input'));}
      });
      panel.querySelector('[data-art-flip]').onclick=()=>{q('[data-crop-flip]').click();};
      panel.querySelector('[data-art-turn]').onclick=()=>{q('[data-crop-turn]').click();openArtPanel();};
      panel.querySelector('[data-art-close]').onclick=()=>{panel.hidden=true;};
      startFraming(sync);
    }
    q('[data-crop="rot"]').addEventListener('input',()=>{if(panel.hidden||!panel.querySelector('[data-art]'))openArtPanel();});
    q('[data-crop-turn]').addEventListener('click',()=>{if(panel.hidden||!panel.querySelector('[data-art]'))openArtPanel();});
    // The artwork and signature have their own sections: a click opens the matching one.
    front.addEventListener('click',e=>{
      if(partClick||emblemClick||e.target.closest('.part-wheel,.cosmetic-emblem')){partClick=false;emblemClick=false;return;}
      if(e.target.closest('[data-part]')){card.classList.remove('sig-selected');return;}
      clearPart();panel.hidden=true;
      const open=sel=>{const d=q(sel);if(d){d.open=true;if(!body.classList.contains('editor-workspace'))d.scrollIntoView({block:'nearest'});}};
      const onSig=!!e.target.closest('.sig-wheel,.card-autograph');
      card.classList.toggle('sig-selected',onSig);
      if(onSig){onTarget('signature');open('.card-settings:has([data-position])');}
      else openArtPanel();
    });
    return {selectTarget(target,selection){clearPart();panel.hidden=true;if(target==='artwork')openArtPanel();else if(target==='symbols'){if(emblemEls().length)selectEmblem(Math.min(emblemEls().length-1,Math.max(0,Number(selection)||0)));}else if(target==='text')selectPart(FRONT_PARTS.some(([key])=>key===selection)?selection:'name');},close:stopFraming};
  }
  // Recycle: your spare copies (all but the last of each) as cards, dragged (or clicked) into a
  // ten-slot bin. The bin takes one rarity, set by the first card in it.
  function drawRecycle() {
    if(!editable){body.innerHTML='<p>Sign in with Steam to recycle duplicate cards.</p>';return;}
    const bin=[];
    const spare=k=>(inventory[k]??0)-1-(state?.bought?.[k]??0)-bin.filter(x=>x===k).length; // shop-bought copies stay out (lib/shop.js)
    const binTier=()=>bin.length?itemByKey(bin[0]).rarity:null;
    const fits=i=>bin.length<RECYCLE_COST&&spare(i.key)>0&&(!binTier()||binTier()===i.rarity);
    const prize=t=>t==='legendary'?'1 arcana card':`${TIERS[TIERS.indexOf(t)+1]} pack`;
    const binIcon=`<svg class="recycle-bin-icon" viewBox="0 0 64 64" aria-hidden="true"><g class="recycle-bin-lid"><path d="M10 15h44"/><path d="M25 15v-5h14v5"/></g><path d="M14 21l4 35h28l4-35z"/><path d="M26 29v20M32 29v20M38 29v20"/></svg>`;
    body.innerHTML=`<div class="recycle-head"><h3>${RECYCLE_COST} duplicates → an upgrade pack</h3><p>Drag spare copies into the bin, or click them. ${RECYCLE_COST} of one rarity make an upgrade pack whose three cards are all at least the next rarity. Your last copy of each card stays safe. ${RECYCLE_COST} legendaries make 1 random arcana card.</p></div><div class="recycle-layout"><div class="recycle-pool"></div><aside class="recycle-bin" data-bin aria-label="Recycle bin"><div class="recycle-bin-drop">${binIcon}<strong data-bin-label></strong></div><ol class="recycle-slots"></ol><button type="button" data-recycle disabled>Recycle 0 / ${RECYCLE_COST}</button><button type="button" class="linkish" data-empty-bin hidden>Empty bin</button></aside></div>`;
    const pool=body.querySelector('.recycle-pool'),binEl=body.querySelector('[data-bin]');
    const paint=()=>{
      const groups=TIERS.map(t=>[t,CATALOG.filter(i=>i.rarity===t&&(inventory[i.key]??0)>1)]).filter(([,items])=>items.length);
      pool.innerHTML=groups.map(([t,items])=>`<section class="recycle-group"><h4 style="--rarity:${colors[t]}">${t} <small>→ ${prize(t)}</small></h4><div class="recycle-grid">${items.map(i=>{const n=spare(i.key);return `<button type="button" class="recycle-card${n?'':' spent'}" data-key="${i.key}" style="--rarity:${colors[i.rarity]}" ${fits(i)?'':'aria-disabled="true"'} title="${n?(fits(i)?'Drag into the bin':bin.length>=RECYCLE_COST?'The bin is full':`The bin holds ${binTier()} cards`):'No spare copies left'}">${swatch(i,name)}<small>${i.type}</small><strong>${esc(i.name)}</strong><span class="recycle-spare">${n} spare</span></button>`;}).join('')}</div></section>`).join('')||'<p class="recycle-empty">No duplicates yet. Open packs, and any card you get twice shows up here.</p>';
      const tier=binTier();
      binEl.style.setProperty('--rarity',tier?colors[tier]:'#7d7489');
      binEl.classList.toggle('full',bin.length===RECYCLE_COST);
      binEl.querySelector('[data-bin-label]').textContent=tier?`${bin.length} / ${RECYCLE_COST} ${tier} → ${prize(tier)}`:'Drop duplicates here';
      binEl.querySelector('.recycle-slots').innerHTML=Array.from({length:RECYCLE_COST},(_,s)=>{const i=bin[s]&&itemByKey(bin[s]);return i?`<li><button type="button" class="recycle-slot filled" data-slot="${s}" style="--rarity:${colors[i.rarity]}" aria-label="Take ${esc(i.name)} out of the bin">${swatch(i,name)}<span>${esc(i.name)}</span><b aria-hidden="true">×</b></button></li>`:'<li><span class="recycle-slot"></span></li>';}).join('');
      const go=binEl.querySelector('[data-recycle]');go.textContent=`Recycle ${bin.length} / ${RECYCLE_COST}`;go.disabled=busy||bin.length!==RECYCLE_COST;
      binEl.querySelector('[data-empty-bin]').hidden=!bin.length;
      pool.querySelectorAll('.recycle-card').forEach(b=>{b.onclick=()=>{if(b._dragged){b._dragged=false;return;}add(b.dataset.key);};b.onpointerdown=e=>drag(e,b);});
      binEl.querySelectorAll('[data-slot]').forEach(b=>b.onclick=()=>{bin.splice(Number(b.dataset.slot),1);paint();});
    };
    const add=key=>{
      const i=itemByKey(key);
      if(!fits(i)){say(spare(key)<1?`No spare ${i.name} left.`:bin.length>=RECYCLE_COST?'The bin is full. Recycle, or take a card out.':`The bin holds ${binTier()} cards. Empty it to recycle ${i.rarity}.`);binEl.classList.remove('reject');void binEl.offsetWidth;binEl.classList.add('reject');return;}
      bin.push(key);say('');paint();
      const slot=binEl.querySelectorAll('.recycle-slot.filled')[bin.length-1];slot?.classList.add('arrived');
    };
    // Drag: past a few pixels the card's swatch follows the pointer; dropping it on the bin adds one copy.
    const drag=(e,card)=>{
      if(busy||e.button!==0)return;
      const start={x:e.clientX,y:e.clientY},item=itemByKey(card.dataset.key);let ghost=null,offset=null;
      const over=ev=>{const r=binEl.getBoundingClientRect();return ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom;};
      const move=ev=>{
        if(!ghost){
          if(Math.abs(ev.clientX-start.x)+Math.abs(ev.clientY-start.y)<6)return;
          ghost=document.createElement('div');ghost.className='recycle-ghost';ghost.style.setProperty('--rarity',colors[item.rarity]);ghost.innerHTML=swatch(item,name);
          dialog.append(ghost);const r=ghost.getBoundingClientRect();offset={x:r.left,y:r.top};// the dialog can be the fixed-position containing block
          card.classList.add('lifted');binEl.classList.add('awaiting');
        }
        ghost.style.transform=`translate(${ev.clientX-offset.x-60}px,${ev.clientY-offset.y-36}px) rotate(${Math.max(-12,Math.min(12,(ev.clientX-start.x)/20))}deg)`;
        const on=over(ev);binEl.classList.toggle('over',on&&fits(item));binEl.classList.toggle('refuse',on&&!fits(item));
      };
      const up=ev=>{
        removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);
        binEl.classList.remove('over','refuse','awaiting');card.classList.remove('lifted');
        if(!ghost)return;
        card._dragged=true;setTimeout(()=>card._dragged=false,0);ghost.remove();
        if(ev.type==='pointerup'&&over(ev))add(item.key);
      };
      addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',up);
    };
    binEl.onanimationend=()=>binEl.classList.remove('reject');
    binEl.querySelector('[data-empty-bin]').onclick=()=>{bin.length=0;say('');paint();};
    binEl.querySelector('[data-recycle]').onclick=async()=>{
      const selections={};bin.forEach(k=>selections[k]=(selections[k]??0)+1);
      const data=await run('recycle',{selections});if(!data)return;
      binEl.classList.add('crushing');
      const done=()=>{
        if(!dialog.isConnected||tab!=='recycle')return;
        if(!data.minimum){draw();say(itemByKey(data.arcana)?`Arcana added: ${itemByKey(data.arcana).name}.`:data.arcana?'Arcana card added to your collection.':'Arcana card earned. It arrives when arcana cards are released.');return;}
        tab='packs';packView='normal';onTab?.(tab);setQuery('pack',packView);draw();say(`Upgrade pack ready: ${data.minimum} or better on all three cards.`);
      };
      setTimeout(done,matchMedia('(prefers-reduced-motion: reduce)').matches?0:900);
    };
    paint();
  }
  draw();
}

export async function mountGift() {
  let button=document.getElementById('collection-gift');
  if(!button){button=document.createElement('button');button.id='collection-gift';button.className='collection-gift';button.type='button';button.innerHTML=gift+'<span></span>';document.getElementById('me')?.before(button);button.onclick=()=>navigate('#/gallery/packs?pack=normal');}
  const account=await steamAccount().catch(()=>null);
  button.title='Packs and collection';button.setAttribute('aria-label','Open packs and collection');
  if(account!=null) {
    try {const {state}=await collectionAction('session');updateGift(state);}catch {button.title='Packs and collection · service unavailable';}
  }
}
// Move the card art (dx,dy) screen pixels in its W×H window and return the new crop. The picture's position and
// transform-origin both move with x/y, so solve J·Δ=(dx,dy) for the framing change Δ (J: how the picture moves per
// 1%); that keeps it under the pointer even when rotated, mirrored or zoomed.
function nudgeCrop(crop,dx,dy,W,H,img) {
  const clamp=n=>Math.round(Math.max(0,Math.min(100,n))*10)/10,nw=img?.naturalWidth,nh=img?.naturalHeight;
  let px=-dx/W*100,py=-dy/H*100;
  if(nw&&nh){
    const k=Math.max(W/nw,H/nh),ox=nw*k-W,oy=nh*k-H,s=crop.zoom,r=(crop.rot??0)*Math.PI/180,f=crop.flip?-1:1;
    const m=[[s*Math.cos(r)*f,-s*Math.sin(r)],[s*Math.sin(r)*f,s*Math.cos(r)]];
    const j=[[W/100+m[0][0]*(-ox-W)/100,m[0][1]*(-oy-H)/100],[m[1][0]*(-ox-W)/100,H/100+m[1][1]*(-oy-H)/100]];
    const det=j[0][0]*j[1][1]-j[0][1]*j[1][0];
    if(Math.abs(det)>1e-3*(W/100)*(H/100)){px=(j[1][1]*dx-j[0][1]*dy)/det;py=(-j[1][0]*dx+j[0][0]*dy)/det;}
  }
  return {...crop,x:clamp(crop.x+px),y:clamp(crop.y+py)};
}
// The gift button's bubbles: packs ready (gold, top) and, under it, Winter player packs ready (blue). The
// player count is worked out on this clock, so a pack that comes in while the page is open shows up.
let playerPackTimer=0;
function updateGift(state) {
  const b=document.getElementById('collection-gift');
  if(!b)return;
  const offer=availablePackOffers(state).length>0,packs=state?.packs?.length??0;
  const due=state?.playerPacks!=null?refillPlayerPacks(state,Date.now()):null,players=due?.playerPacks??0;
  b.querySelector('span').textContent=packs||'';
  let bubble=b.querySelector('.gift-players');
  if(!bubble){
    bubble=document.createElement('span');bubble.className='gift-players';b.append(bubble);
    // The blue bubble opens the player packs; so does the button when they're the only ones ready.
    b.addEventListener('click',e=>{
      if(!Number(bubble.textContent)||(e.target!==bubble&&b.querySelector('span').textContent))return;
      e.stopImmediatePropagation();
      navigate('#/gallery/packs?pack=player');
    },true);
  }
  bubble.textContent=players||'';bubble.title=players?`${players} player pack${players===1?'':'s'} ready`:'';
  b.classList.toggle('has-offer',offer);
  const also=players?`; ${players} player pack${players===1?'':'s'} ready`:'';
  b.setAttribute('aria-label',(offer?`Bonus pack offer available; ${packs} packs available`:`Packs and collection: ${packs} packs available`)+also);
  clearTimeout(playerPackTimer);
  if(due?.nextPlayerPackAt)playerPackTimer=setTimeout(()=>updateGift(collectionState()??state),Math.max(1000,due.nextPlayerPackAt-Date.now()+1000));
}
addEventListener('collection-change',e=>{
  const {state,account}=e.detail;
  updateGift(state);
  for(const label of document.querySelectorAll('[data-sharing-kind]')){
    if(label.dataset.sharingAccount===String(account))label.textContent=sharingMessage(state,label.dataset.sharingKind);
  }
});
addEventListener('pack-offer-change',()=>updateGift(collectionState()));

// The AD2L Wrapped card a player pinned (pages/wrapped.js), under their profile head.
function showWrappedPin(host,pin,account) {
  host.querySelector('.wr-pinned')?.remove();
  if(!pin)return;
  import('../pages/wrapped.js').then(m=>m.pinnedCardHtml(pin,account)).then(html=>{if(html)host.querySelector('.pp-head')?.insertAdjacentHTML('afterend',html);}).catch(()=>{});
}
export async function mountProfileCollection(host,{account,name,matches,team,tier}) {
  const section=document.createElement('section');section.className='profile-collection panel';section.innerHTML='<h3>Card collection</h3><p>Loading collection…</p>';
  // On a tabbed profile it heads the Feed tab only; the scouted page (no tabs) shows it under the head.
  const feedTab=host.querySelector('#pp-panel-feed');if(feedTab)feedTab.prepend(section);else host.querySelector('.page-head')?.after(section);
  try {
    const [data,cards]=await Promise.all([publicCollection(account).catch(()=>({inventory:{},unavailable:true})),listCards().catch(()=>new Map())]);if(!section.isConnected)return;
    if(data.equipment)cards.set(account,{...cards.get(account),cosmetics:{...data.equipment,nickname:data.nickname??null}});
    profileTitle(readableName(data.nickname),name);profileFollows(data);showProfileBackground(data.background,readableName(data.nickname)??name);showWrappedPin(host,data.wrappedPin,account);
    const count=CATALOG.filter(i=>data.inventory?.[i.key]>0).length+new Set(data.screens??[]).size,renderer=createPlayerCards(matches,{cards,tiers:new Map(tier?[[String(account),tier]]:[])});
    const preferences=cardDesignState(data),player={account,name,team:team??'AD2L'};
    const cardHtml=PAINT_FILTER+renderer.card(player,null,{own:true,equipmentOverride:preferences.cardDesigns[preferences.primaryCard]});
    const showcase=preferences.cardOrder.map(i=>[preferences.cardDesigns[i],i]).map(([equipment,i])=>equipment?`<figure>${renderer.card(player,null,{own:true,equipmentOverride:equipment}).replace('data-pick=',`data-design-slot="${i}" data-pick=`)}<figcaption>${esc(cardSlotName(preferences,i))}${i===preferences.primaryCard?' · Primary':''}</figcaption></figure>`:'').join('');
    // The collection's heading, count and button sit above the cards; your own name and background
    // settings get a column of their own beside them (below).
    section.innerHTML=`<div class="profile-collection-main"><div class="profile-collection-head"><h3>Card collection</h3>${!data.inventory||data.unavailable?'<p>Collection service is currently unavailable.</p>':`<strong>${count} / ${COLLECTION_TOTAL} discovered</strong><progress value="${count}" max="${COLLECTION_TOTAL}" aria-label="Collection completion"></progress>`}<button type="button" data-profile-collection>View collection & cards</button>${preferences.shuffleCards?'<p>Saved cards are on shuffle for other viewers.</p>':''}</div><div class="profile-collection-card profile-card-designs">${PAINT_FILTER}${showcase||`<figure>${cardHtml}</figure>`}</div></div>`;
    section.querySelector('[data-profile-collection]').onclick=()=>openCollection({tab:'collection',viewAccount:account,cardHtml,name});
    fitDesignCards(section);
    wirePlayerCards(section.querySelector('.profile-collection-card'));
    // Community ratings under each card; the owner also gets a Winter pack cards line and dialog (parts/pack-cards.js).
    if(showcase)Promise.all([mountRatings(section,account,design=>renderer.card(player,null,{own:true,equipmentOverride:design})).catch(()=>{}),steamAccount().catch(()=>null)]).then(([,viewer])=>{
      const own=viewer!=null&&String(viewer)===String(account);
      return mountPackCards(section,{account,own,designs:preferences.cardDesigns,nameOf:slot=>cardSlotName(preferences,slot),cardHtml:design=>renderer.card(player,null,{own:true,equipmentOverride:design}),fit:fitDesignCards,fetchCards:playerCards,act:collectionAction});
    }).catch(()=>{});
    // An Arcana Cup winner's reward video takes the achievements column's place, left of the cards (lib/cup-rewards.js).
    const reward=cupRewardHtml(account,esc);
    if(reward){const v=document.createElement('div');v.className='cup-reward';v.innerHTML=reward;section.prepend(v);}
    const mountAch=(own)=>{if(reward)return;const ach=document.createElement('div');section.append(ach);import('./achievements.js').then(m=>m.mountAchievementSummary(ach,account,...(own?[]:[false]))).catch(()=>ach.remove());};
    steamAccount().catch(()=>null).then(async viewer=>{
      if(!section.isConnected)return;
      // Anyone else's profile: their achievement progress and claims, in the same column.
      if(String(viewer)!==String(account)){
        if(data.unavailable)return;
        mountFollowButton(data,account,viewer);
        mountAch(false);
        return;
      }
      // Achievement progress is its own column right of the collection (parts/achievements.js, loaded on demand).
      mountAch(true);
      // Your empty card slots show as outlines with an Add button that goes to that slot on the Gallery's Customize tab.
      const designsBox=section.querySelector('.profile-card-designs');
      preferences.cardDesigns.forEach((design,i)=>{
        if(design||!designsBox)return;
        const fig=document.createElement('figure');fig.className='card-slot-empty';fig.dataset.emptySlot=i;
        fig.innerHTML=`<button type="button" aria-label="Add a design to ${esc(cardSlotName(preferences,i))}"><span aria-hidden="true">+</span>Add card</button><figcaption>${esc(cardSlotName(preferences,i))}</figcaption>`;
        fig.querySelector('button').onclick=()=>navigate(`#/gallery/customize?slot=${i+1}`);
        const at=s=>preferences.cardOrder.indexOf(s);
        const after=[...designsBox.querySelectorAll(':scope>figure')].find(f=>at(figureSlot(f))>at(i));
        designsBox.insertBefore(fig,after??null);
      });
      if(designsBox)wireCardOrder(designsBox);
      const state=collectionState()??(await collectionAction('session')).state;
      const info=document.createElement('div');info.className='profile-collection-info';section.querySelector('.profile-collection-main').after(info);
      const host=document.createElement('div');info.append(host);
      mountNameEditor(host,{state,inGame:name,onSaved:next=>profileTitle(next.showNickname?readableName(next.nickname):null,name)});
      const bg=document.createElement('div');info.append(bg);mountBackgroundButton(bg,{state,name:shownNickname(state)??name});
    }).catch(()=>{});
  } catch {if(section.isConnected)section.innerHTML='<h3>Card collection</h3><p>Collection service is unavailable. Try again shortly.</p><button type="button">View designs</button>';section.querySelector('button')?.addEventListener('click',()=>openCollection({tab:'collection',viewAccount:account,name}));}
}

const figureSlot=f=>Number(f.querySelector('[data-design-slot]')?.dataset.designSlot??f.dataset.emptySlot);
// Your own profile: drag a card (or an empty slot) sideways to change the order your cards show in.
// A mouse drags after a few pixels; a finger holds for a moment first, so the page still scrolls.
// The order saves on drop (Worker action card-order); the click that ends a drag doesn't flip the card.
function wireCardOrder(box) {
  box.classList.add('cards-reorderable');
  const hint=document.createElement('p');hint.className='card-order-hint';hint.setAttribute('role','status');hint.textContent='Drag your cards to reorder them.';
  box.after(hint);
  let drag=null,justDragged=false;
  const order=()=>{
    const shown=[...box.querySelectorAll(':scope>figure:not(.card-arcana-only)')].map(figureSlot);
    return [...shown,...cardOrderFallback(shown)];
  };
  const move=e=>{
    if(!drag)return;
    if(!drag.started){
      const far=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6;
      if(far&&drag.touch)return stop(); // a finger moved before the hold: it's a scroll
      if(far)start();
      return;
    }
    const over=[...box.querySelectorAll(':scope>figure:not(.card-arcana-only)')].find(f=>{if(f===drag.fig)return false;const r=f.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;});
    if(!over)return;
    const r=over.getBoundingClientRect();
    box.insertBefore(drag.fig,e.clientX<r.left+r.width/2?over:over.nextSibling);
  };
  // A held finger mustn't scroll the page while dragging.
  const holdTouch=e=>{if(drag?.started)e.preventDefault();};
  const start=()=>{if(!drag)return;drag.started=true;drag.fig.classList.add('card-dragging');box.classList.add('cards-dragging');};
  const stop=()=>{
    const was=drag;drag=null;
    removeEventListener('pointermove',move);removeEventListener('pointerup',drop);removeEventListener('pointercancel',drop);removeEventListener('touchmove',holdTouch);
    if(!was)return null;
    clearTimeout(was.timer);was.fig.classList.remove('card-dragging');box.classList.remove('cards-dragging');
    return was;
  };
  const drop=async()=>{
    const was=stop();if(!was?.started)return;
    justDragged=true;setTimeout(()=>justDragged=false,0);
    const next=order();if(next.join()===was.before.join())return;
    hint.textContent='Saving order…';
    try {await collectionAction('card-order',{order:next});hint.textContent='Order saved.';}
    catch(err){hint.textContent=err.message;}
  };
  box.addEventListener('click',e=>{if(justDragged){e.preventDefault();e.stopPropagation();}},true);
  box.addEventListener('dragstart',e=>e.preventDefault());
  box.addEventListener('contextmenu',e=>{if(drag)e.preventDefault();});
  box.addEventListener('pointerdown',e=>{
    const fig=e.target.closest('.cards-reorderable>figure:not(.card-arcana-only)');
    if(drag||!fig||e.button!==0||e.target.closest('.card-rating, input, select, textarea'))return;
    const touch=e.pointerType!=='mouse';
    drag={fig,x:e.clientX,y:e.clientY,started:false,touch,before:order(),timer:touch?setTimeout(start,350):0};
    addEventListener('pointermove',move);addEventListener('pointerup',drop);addEventListener('pointercancel',drop);addEventListener('touchmove',holdTouch,{passive:false});
  });
}
// Slots not on the page (none today: every slot shows, saved or empty) keep their place at the end.
const cardOrderFallback=shown=>Array.from({length:CARD_SLOTS},(_,i)=>i).filter(i=>!shown.includes(i));

// Ratings under a profile's saved cards. A player's Arcana Cup podium cards (the arcana player cards,
// lib/arcana-cup.js arcanaCards) aren't voted: a saved card with the same design shows its Arcana
// rarity instead, and one no longer in their saved slots shows as an extra card (cup design, frozen)
// at the front, outside the drag order. cardHtml(design) -> a card's HTML.
async function mountRatings(section,account,cardHtml) {
  const [cards,viewer,pack]=await Promise.all([cardRatings(account),steamAccount().catch(()=>null),playerCards(account).catch(()=>null)]);
  const votes=viewer==null?{}:await myCardVotes().catch(()=>({}));
  if(!section.isConnected)return;
  const arcana=new Map((pack?.arcana??[]).map(c=>[c.key,c])),shown=new Set();
  for(const r of cards) {
    const fig=r&&section.querySelector(`[data-design-slot="${r.slot}"]`)?.closest('figure');
    if(!fig)continue;
    const a=arcana.get(r.key);
    if(a){shown.add(a.key);fig.classList.add('card-arcana');fig.insertAdjacentHTML('beforeend',arcanaRarityHtml(a));}
    else mountRating(fig,account,r,{viewer,votes});
  }
  const box=section.querySelector('.profile-card-designs');
  const extra=[...arcana.values()].filter(a=>!shown.has(a.key)&&a.design);
  if(!box||!extra.length)return;
  for(const a of extra.reverse()) {
    const fig=document.createElement('figure');fig.className='card-arcana card-arcana-only';
    fig.innerHTML=`${cardHtml(a.design)}<figcaption>Arcana card</figcaption>${arcanaRarityHtml(a)}`;
    // Frozen: a repaint of your saved designs (lib/card-repaint.js) leaves this card's own design alone.
    fig.querySelectorAll('.ft-card').forEach(c=>{c.dataset.frozen='';});
    const first=box.querySelector(':scope>figure');if(first)first.before(fig);else box.append(fig);
    fitDesignCards(fig);
  }
  wirePlayerCards(box);
}
const arcanaRarityHtml=a=>`<div class="card-rating card-arcana-rarity"><p class="card-rating-pick"><b class="cup-arcana">Arcana</b></p><p class="card-arcana-from">${esc(arcanaPlaceText(a))}</p></div>`;

// The Gallery: every saved card anyone in the league has changed, with its rating. Sorted by the
// community's rating (legendary first; among equals, the clearer verdict, then more votes), by
// votes, by newest change (the default), or by name; the sort is remembered in this browser. "Not rated
// by me" leaves the cards a signed-in player can still rate. Two rows a page, and only the open
// page's cards are built.
const PICK_RANK={legendary:4,epic:3,rare:2,common:1};
async function drawGallery(body,{viewer,signIn}) {
  const visit=visitGuard();
  const run=body._galleryRun={}, phone=!!body.closest('.app-mode .collection-page');
  const current=()=>visit()&&body.isConnected&&body._galleryRun===run&&body.dataset.collectionView==='gallery';
  body.innerHTML='<p>Loading gallery…</p>';
  let cards,votes,data,overrides,strangers;
  try {
    [cards,votes,data,overrides,strangers]=await Promise.all([galleryCards(),viewer==null?{}:myCardVotes().catch(()=>({})),
      cardData().catch(()=>NO_CARD_DATA),listCards().catch(()=>new Map()),knownNames().catch(()=>new Map())]);
  } catch(e) {
    if(!current())return;
    if(!phone){body.innerHTML=`<p>${esc(e.message)}</p>`;return;}
    body.innerHTML='<div class="ag-empty"><p role="alert">Couldn’t load the gallery.</p><button type="button">Try again</button></div>';
    body.querySelector('button').onclick=()=>drawGallery(body,{viewer,signIn});
    return;
  }
  if(!current())return;
  const roster=new Map(data.teams.flatMap(t=>t.players.map(p=>[String(p.account_id),{name:p.name,team:t.name,league:t.league}])));
  const renderer=createPlayerCards([],{cards:overrides,data,teams:data.teams,tiers:data.tiers});
  // Players on no roster go by their Steam name (lib/scout.js): the ones the Worker knows now, the rest below.
  const nameOf=c=>commonName(c.account)??readableName(c.nickname)??roster.get(c.account)?.name??strangers.get(String(c.account))??steamName(Number(c.account))??c.design.layout?.name??`Player ${c.account}`;
  const share=c=>c.total?c.counts[c.pick]/c.total:0;
  // A card changed since this browser last opened the Gallery is new (highlighted), except your own.
  let lastSeen=0;
  try {lastSeen=Number(localStorage.getItem('gallery-seen'))||0;localStorage.setItem('gallery-seen',String(Date.now()));} catch {}
  const isNew=c=>c.at>lastSeen&&String(c.account)!==String(viewer);
  const SORTS=['newest','rarity','votes','name'];
  let sort='newest',unrated=false,page=0;
  try {const saved=localStorage.getItem('gallery-sort');if(SORTS.includes(saved))sort=saved;} catch {}
  // Pages hold two rows of however many columns fit; a resize re-pages from the same first card.
  const paginate=()=>{
    const grid=body.querySelector('.gallery-grid');if(!grid)return;
    const cols=Math.max(1,getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length),size=cols*2;
    if(grid._size&&grid._size!==size&&page>=0)page=Math.floor(page*grid._size/size);
    grid._size=size;pageList(grid,{size,page,slack:1,onChange:p=>{page=p;fill();}});fill();
  };
  if(!phone){
    let resizeTimer,width=body.clientWidth;
    const watch=new ResizeObserver(()=>{if(!current()){watch.disconnect();return;}if(body.clientWidth===width)return;width=body.clientWidth;clearTimeout(resizeTimer);resizeTimer=setTimeout(paginate,150);});
    watch.observe(body);
  }
  // Each card is built only when its page is shown: the grid holds an empty figure per card so
  // the pager can count them, and fill() draws the ones on the open page (or all, after Show all).
  let drawn=[];
  const fill=()=>{
    const grid=body.querySelector('.gallery-grid');if(!grid)return;
    for(const fig of grid.querySelectorAll('figure[data-gallery-i]:not(.pg-off):not([data-filled])')){
      const c=drawn[Number(fig.dataset.galleryI)];if(!c)continue;
      fig.dataset.filled='';
      paint(fig,c);
    }
  };
  const paint=(fig,c)=>{
      const r=roster.get(c.account),player={account:Number(c.account),name:nameOf(c),team:r?.team??'AD2L'};
      const link=`${SOURCES[r?.league]?.root??'#/all'}/player/${c.account}`; // every Steam player has a profile (parts/scouted.js)
      fig.innerHTML=`${renderer.card(player,null,{own:true,equipmentOverride:c.design}).replace('data-pick=',`data-design-slot="${c.slot}" data-pick=`)}<figcaption>${isNew(c)?'<span class="gallery-new-tag">New</span> ':''}${link?`<a href="${link}">${esc(player.name)}</a>`:esc(player.name)} · ${esc(c.name??`Card ${c.slot+1}`)}${c.primary?' · Primary':''}</figcaption>`;
      fig.querySelector('figcaption a')?.addEventListener('click',()=>body.closest('dialog.collection-dialog')?.close());
      fitDesignCards(fig);
      // A vote updates that card's numbers in place; the order holds until the sort or filter changes.
      mountRating(fig,c.account,c,{viewer,votes,onVote:next=>Object.assign(c,next)});
  };
  const select=(sort,unrated)=>cards.filter(c=>!unrated||(String(c.account)!==String(viewer)&&votes[`${c.account}:${c.key}`]==null)).sort((a,b)=>
      (sort==='rarity'?(PICK_RANK[b.pick]??0)-(PICK_RANK[a.pick]??0)||share(b)-share(a)||b.total-a.total
      :sort==='votes'?b.total-a.total||(PICK_RANK[b.pick]??0)-(PICK_RANK[a.pick]??0)
      :sort==='newest'?(b.at??0)-(a.at??0)
      :0)||nameOf(a).localeCompare(nameOf(b))||a.slot-b.slot);
  const draw=()=>{
    const shown=select(sort,unrated);
    const fresh=shown.filter(isNew).length;
    body.innerHTML=`<div class="gallery-bar"><label>Sort <select data-gallery-sort><option value="newest">Newest</option><option value="rarity">Rarity (voted)</option><option value="votes">Most votes</option><option value="name">Player name</option></select></label>
      ${viewer!=null?`<label class="gallery-unrated"><input type="checkbox" data-gallery-unrated${unrated?' checked':''}> Not rated by me</label>`:'<button type="button" class="linkish" data-signin>Sign in with Steam to rate cards</button>'}
      <span class="gallery-count">${fresh?`<b class="gallery-fresh">${fresh} new</b> · `:''}${shown.length} card${shown.length===1?'':'s'}</span></div>
      ${PAINT_FILTER}<div class="gallery-grid" data-page-fit>${shown.map((c,i)=>`<figure data-gallery="${c.account}:${c.slot}" data-gallery-i="${i}"${isNew(c)?' class="gallery-new"':''}></figure>`).join('')||`<p>${unrated?"You've rated every card here.":'No custom cards yet.'}</p>`}</div>`;
    drawn=shown;
    body.querySelector('[data-gallery-sort]').value=sort;
    body.querySelector('[data-gallery-sort]').onchange=e=>{sort=e.target.value;page=0;try {localStorage.setItem('gallery-sort',sort);} catch {}draw();};
    body.querySelector('[data-gallery-unrated]')?.addEventListener('change',e=>{unrated=e.target.checked;page=0;draw();});
    body.querySelector('[data-signin]')?.addEventListener('click',signIn);
    const grid=body.querySelector('.gallery-grid');wirePlayerCards(grid);paginate();
  };
  const refreshPhone=phone&&phoneGallery(body,{viewer,signIn,sort,select,nameOf,teamOf:c=>roster.get(String(c.account))?.team,
    isNew,paint,wire:wirePlayerCards,filter:PAINT_FILTER});
  if(!phone)draw();
  // Names the Worker doesn't have come from OpenDota, which can be slow: the cards show first, and the
  // ones whose name turns up are drawn again.
  const unnamed=[...new Set(cards.map(c=>String(c.account)).filter(a=>!roster.has(a)&&!strangers.has(a)))];
  if(!unnamed.length)return;
  const late=await strangerNames(unnamed).catch(()=>new Map());
  if(!late.size||!body.isConnected||body._galleryRun!==run||body.dataset.collectionView!=='gallery')return;
  const before=new Map(cards.map(c=>[c,nameOf(c)]));
  for(const [a,n] of late)strangers.set(a,n);
  const renamed=new Set(cards.filter(c=>nameOf(c)!==before.get(c)));
  if(!renamed.size)return;
  if(phone){refreshPhone();return;}
  if(sort==='name'){draw();return;}
  body.querySelectorAll('figure[data-filled]').forEach(f=>{if(renamed.has(drawn[Number(f.dataset.galleryI)]))delete f.dataset.filled;});
  fill();
}

// "5m ago" for the Feed (parts/feed.js).
const ago=at=>{const m=Math.round((Date.now()-at)/60000);return m<1?'just now':m<60?`${m}m ago`:m<1440?`${Math.round(m/60)}h ago`:`${Math.round(m/1440)}d ago`;};

// A profile's Feed tab (parts/feed.js with `account`): that player's posts, and on your own
// profile your auto-post settings. box sits in the tab's panel; the feed loads the first time the
// panel shows.
export async function mountProfileFeed(box,account) {
  const panel=box.closest('[hidden]')??box.closest('.pp-panel');
  if(panel?.hidden) {
    await new Promise(resolve=>{const watch=new MutationObserver(()=>{if(!panel.hidden){watch.disconnect();resolve();}});watch.observe(panel,{attributes:true,attributeFilter:['hidden']});});
    if(!box.isConnected)return;
  }
  const body=document.createElement('div');body.className='collection-body';body.dataset.collectionView='feed';
  const wrap=document.createElement('section');wrap.className='collection-dialog collection-page profile-feed';wrap.append(body);box.replaceChildren(wrap);
  const viewer=await steamAccount().catch(()=>null);
  await drawFeed(body,{viewer,signIn:startSteamSignIn,action:collectionAction,swatch,colors,typeLabel,ago,account:String(account)});
}

// Your name on the site (lib/cosmetics-engine.js setNickname): a nickname, and which name shows on
// your cards and profile. In Gallery › Customize and on your own profile. inGame is the name you
// play under; action saves (collectionAction, or the dialog's own); onSaved gets the new state.
export function mountNameEditor(host,{state,inGame,action=collectionAction,onSaved}) {
  if(!host||!state)return;
  const show=state.showNickname&&state.nickname;
  host.innerHTML=`<form class="name-editor"><h4>Your name</h4><p>A nickname shows on your cards and your profile, with your in-game name in brackets on the profile.</p>
    <label>Nickname <input name="nickname" maxlength="${MAX_NAME}" autocomplete="off" value="${esc(state.nickname??'')}" placeholder="Pick a nickname"></label>
    <fieldset><legend>Show</legend><label><input type="radio" name="show" value="nick"${show?' checked':''}> Nickname</label><label><input type="radio" name="show" value="game"${show?'':' checked'}> In-game name${inGame?` (${esc(inGame)})`:''}</label></fieldset>
    <button type="submit">Save name</button><span class="name-editor-msg" role="status" aria-live="polite"></span></form>`;
  const form=host.querySelector('form'),msg=form.querySelector('.name-editor-msg');
  form.nickname.addEventListener('input',()=>{if(form.nickname.value.trim()&&!form.nickname.dataset.touched){form.nickname.dataset.touched='1';form.show.value='nick';}});
  form.onsubmit=async e=>{
    e.preventDefault();
    const nickname=form.nickname.value.trim()||null,showNickname=form.show.value==='nick';
    form.querySelector('button').disabled=true;msg.textContent='Saving…';
    try {const data=await action('nickname',{nickname,showNickname});msg.textContent=showNickname?`Showing ${nickname}.`:'Showing your in-game name.';onSaved?.(data.state);}
    catch(err){msg.textContent=err.message;}
    finally{form.querySelector('button').disabled=false;}
  };
}
// Followers and following counts beside the profile's name (Worker GET /collection/<account>).
function profileFollows({followers,following}) {
  const h1=document.querySelector('.pp-head .h1-name, .page-head .h1-name')?.closest('h1');if(!h1||followers==null)return;
  const p=h1.parentElement.querySelector('.pp-follows')??document.createElement('p');p.className='pp-follows';
  p.innerHTML=`<span><strong>${fmt(followers)}</strong> ${followers===1?'follower':'followers'}</span><span><strong>${fmt(following)}</strong> following</span>`;
  if(!p.isConnected)h1.after(p);
}
// Follow / Following beside someone else's follower count. Signed out, it signs you in first.
// Hovering Following offers Unfollow; a blocked player has to be unblocked from the Feed first.
async function mountFollowButton(data,account,viewer) {
  const p=document.querySelector('.pp-follows');if(!p)return;
  const target=String(account),btn=document.createElement('button');btn.type='button';btn.className='pp-follow';
  let following=false;
  const paint=()=>{btn.classList.toggle('is-following',following);btn.setAttribute('aria-pressed',String(following));btn.innerHTML=viewer==null?'Follow':following?'<span class="pp-follow-on">Following</span><span class="pp-follow-off">Unfollow</span>':'Follow';btn.title=viewer==null?'Sign in with Steam to follow':following?'Unfollow':'Follow to see their posts in your Feed';};
  if(viewer!=null){
    const state=collectionState()??(await collectionAction('session').catch(()=>null))?.state;
    following=(state?.following??[]).includes(target);
  }
  const note=document.createElement('span');note.className='pp-follow-note';note.setAttribute('role','status');
  paint();p.append(btn,note);
  btn.onclick=async()=>{
    if(viewer==null)return startSteamSignIn();
    const next=!following;btn.disabled=true;
    try {
      const res=await collectionAction('follow',{target,follow:next});
      following=(res.state?.following??[]).includes(target);
      if(following!==next)throw new Error('Could not update.');
      data.followers=Math.max(0,data.followers+(following?1:-1));profileFollows(data);p.append(btn,note);note.textContent='';
    } catch(err){note.textContent=err.message;}
    finally{btn.disabled=false;paint();}
  };
}
// A profile's title: the nickname they show, then their in-game name in brackets.
function profileTitle(nickname,inGame) {
  const h=document.querySelector('.pp-head .h1-name, .page-head .h1-name');if(!h)return;
  h.dataset.inGame??=inGame;
  h.innerHTML=nickname&&nickname!==h.dataset.inGame?`${esc(nickname)} <small class="h1-ingame">(${esc(h.dataset.inGame)})</small>`:esc(h.dataset.inGame);
}

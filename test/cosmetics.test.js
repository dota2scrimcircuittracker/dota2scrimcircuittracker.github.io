import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,TIERS,PACK_ODDS,DEFAULT_EQUIPMENT} from '../public/lib/cosmetics-catalog.js';
import {grantLogin,rollPack,recycleCards,ARCANA_CARDS,equipCosmetics,saveCardDesign,setCardPreferences,setCardName,setCardOrder,cardSlotName,CARD_SLOTS,cardDesignState,cardAppearance,selectedCardDesign,setProfileBackground,profileBackgroundOf} from '../public/lib/cosmetics-engine.js';
import {japaneseName,cyrillicName,greekName,runicName,koreanName,chineseName,thaiName,renderedName,signatureHtml,maxSignatureSize} from '../public/lib/signatures.js';
import {CosmeticsVault,cosmeticsRequest} from '../workers/steam-auth/src/cosmetics.js';

test('approved collection has all tiers, no language samples in signature drops',()=>{
  assert.equal(new Set(CATALOG.map(i=>i.key)).size,CATALOG.length);
  // 284 card items (Black Smoke the latest), 6 living borders, 6 arcana tools (lib/cosmetics-arcana-catalog.js) and the 36 living
  // effects as a border, a finish and a signature effect modifier each (SMOKE_CATALOG).
  assert.equal(CATALOG.length,429);
  assert.deepEqual(PACK_ODDS,{common:69,rare:17,epic:10,legendary:4});
  for(const tier of TIERS)assert.ok(CATALOG.some(i=>i.rarity===tier));
  for(const item of CATALOG.filter(i=>i.type==='autograph')) {assert.equal(item.sample,undefined);assert.equal(item.script,undefined);}
  assert.ok(CATALOG.filter(i=>i.type==='translation').every(i=>i.rarity==='legendary'));
});
test('eight-hour refill accrues offline up to three, pauses at capacity and resumes after opening',()=>{
  const now=new Date('2026-10-13T00:00:00Z'),first=grantLogin(null,now);
  assert.equal(first.packs.length,3);assert.equal(first.nextPackAt,null);
  assert.deepEqual(grantLogin(first,new Date('2026-11-01')),first);
  let state=rollPack(first,0,()=>0,now).state;
  assert.equal(state.nextPackAt,now.getTime()+8*3600000);
  state=rollPack(state,0,()=>0,now).state;state=rollPack(state,0,()=>0,now).state;
  assert.equal(grantLogin(state,new Date('2026-10-13T07:59:59Z')).packs.length,0);
  assert.equal(grantLogin(state,new Date('2026-10-13T08:00:00Z')).packs.length,1);
  assert.equal(grantLogin(state,new Date('2026-10-13T16:00:00Z')).packs.length,2);
  const full=grantLogin(state,new Date('2026-11-01'));assert.equal(full.packs.length,3);assert.equal(full.nextPackAt,null);
  const opened=rollPack(full,0,()=>0,new Date('2026-11-01')).state;
  assert.equal(opened.nextPackAt,new Date('2026-11-01T08:00:00Z').getTime());
  const legacy={...first,v:1,packs:['common','common','common','common','rare'],lastDay:'2026-10-12'};
  assert.equal(grantLogin(legacy,now).packs.length,5);
  const withUpgrade={...state,packs:['rare','epic']};
  assert.equal(grantLogin(withUpgrade,new Date('2026-11-01')).packs.length,5);
});
test('roll boundaries follow exact odds; packs contain three and do not mutate input',()=>{
  const first=grantLogin(null),seq=[.6882,0,.6884,0,.8580,0];let at=0;
  const result=rollPack(first,0,()=>seq[at++]??.99);
  assert.deepEqual(result.rewards.map(r=>CATALOG.find(i=>i.key===r.key).rarity),['common','rare','epic']);
  assert.equal(result.state.packs.length,2);assert.equal(first.packs.length,3);
  const legend=rollPack(first,0,()=>.994);assert.ok(legend.rewards.every(r=>CATALOG.find(i=>i.key===r.key).rarity==='legendary'));
  assert.throws(()=>rollPack(first,-1));assert.throws(()=>rollPack(first,3));
});
test('recycling protects last copies and only accepts ten extras of one tier',()=>{
  const common=CATALOG.find(i=>i.rarity==='common'),rare=CATALOG.find(i=>i.rarity==='rare'),legend=CATALOG.find(i=>i.rarity==='legendary');
  const state={...grantLogin(null),inventory:{[common.key]:11,[rare.key]:11,[legend.key]:11}};
  const result=recycleCards(state,{[common.key]:10});assert.equal(result.state.inventory[common.key],1);assert.equal(result.state.packs.at(-1),'rare');
  assert.throws(()=>recycleCards({...state,inventory:{[common.key]:10}},{[common.key]:10}),/last copy/);
  assert.throws(()=>recycleCards(state,{[common.key]:9,[rare.key]:1}),/same rarity/);
  assert.throws(()=>recycleCards(state,{[common.key]:5}),/exactly 10/);
  const arcana=recycleCards(state,{[legend.key]:10});
  // Ten legendaries make an arcana pack: one card, an arcana tool (lib/cosmetics-arcana-catalog.js).
  assert.equal(arcana.state.inventory[legend.key],1);assert.equal(arcana.minimum,'arcana');assert.equal(arcana.arcana,undefined);
  assert.deepEqual(arcana.state.packs,[...state.packs,'arcana']);
  assert.equal(arcana.state.arcanaOwed,undefined);assert.equal(arcana.state.arcanaSealed,undefined);
  const pack=rollPack(arcana.state,arcana.state.packs.length-1,()=>0);
  assert.equal(pack.rewards.length,1);assert.equal(pack.rewards[0].arcana,true);assert.equal(pack.rewards[0].key,'tool:double-finish');
  assert.equal(pack.state.inventory['tool:double-finish'],1);assert.deepEqual(pack.screens,[]);assert.deepEqual(pack.state.packs,state.packs);
  for(let n=0;n<20;n++)assert.match(rollPack(arcana.state,arcana.state.packs.length-1).rewards[0].key,/^tool:/);
  // An arcana pack never repeats a Twin Card the player owns; Double finish can repeat (it stacks).
  const tools=CATALOG.filter(i=>i.type==='tool').map(i=>i.key),twins=tools.filter(k=>k!=='tool:double-finish');
  const ownsAllButOne={...arcana.state,inventory:{...arcana.state.inventory,'tool:double-finish':1,...Object.fromEntries(twins.slice(1).map(k=>[k,1]))}};
  for(let n=0;n<40;n++)assert.ok(['tool:double-finish',twins[0]].includes(rollPack(ownsAllButOne,ownsAllButOne.packs.length-1).rewards[0].key));
  const ownsAll={...arcana.state,inventory:{...arcana.state.inventory,...Object.fromEntries(tools.map(k=>[k,1]))}};
  for(let n=0;n<20;n++)assert.equal(rollPack(ownsAll,ownsAll.packs.length-1).rewards[0].key,'tool:double-finish');
  for(const minimum of TIERS.slice(1)) {
    const upgraded={...state,packs:[minimum]};
    for(let n=0;n<50;n++)assert.ok(rollPack(upgraded,0).rewards.every(r=>r.arcana||TIERS.indexOf(CATALOG.find(i=>i.key===r.key).rarity)>=TIERS.indexOf(minimum)));
  }
});
test('equipment requires ownership and bounded placement; signatures only use the player name',()=>{
  const first=grantLogin(null),sig=CATALOG.find(i=>i.type==='autograph');
  assert.throws(()=>equipCosmetics(first,{autograph:sig.id}),/Collect/);
  const state={...first,inventory:{[sig.key]:1,'translation:japanese':1}};
  const equipped=equipCosmetics(state,{autograph:sig.id,translation:'japanese',x:23,y:78,size:12,rotation:30,text:'Scionara'});
  assert.equal(equipped.equipment.x,23);assert.equal(first.equipment.autograph,'none');
  assert.equal(japaneseName('Scionara'),'シオナラ');
  assert.equal(japaneseName('Sayonara'),'サヨナラ');
  assert.equal(cyrillicName('Scionara'),'скионара');
  assert.equal(greekName('Scionara'),'σκιοναρα');
  assert.equal(runicName('Scionara'),'ᛋᚲᛁᛟᚾᚨᚱᚨ');
  assert.equal(koreanName('Scionara'),'시나라');
  assert.equal(koreanName('Shane Young'),'샨 융');
  assert.equal(chineseName('Topson'),'托普森');
  assert.equal(thaiName('James'),'จาเมส');
  for(const item of CATALOG.filter(i=>i.type==='translation'))assert.equal(item.preview,`Fav → ${renderedName('Fav',item.id)}`);
  assert.equal(renderedName('Scionara','none'),'Scionara');
  assert.equal(equipped.equipment.text,'');
  assert.match(signatureHtml(equipped.equipment,'Scionara'),/シオナラ/);
  assert.match(signatureHtml({...equipped.equipment,translation:'none',text:'unwanted custom text'},'<img>'),/&lt;img&gt;/);
  assert.doesNotMatch(signatureHtml({...equipped.equipment,translation:'none',text:'unwanted custom text'},'Name'),/unwanted custom text/);
  for(const raw of [{x:NaN},{x:101},{size:100},{rotation:-181}])assert.throws(()=>equipCosmetics(state,raw));
});
test('base card artwork and hue are validated and preserved when swapping cosmetics',()=>{
  const state=grantLogin(null);
  const saved=equipCosmetics(state,{baseCard:{hero:74,art:'vert',style:'cinema',crop:{x:22,y:35,zoom:1.5}},hue:120});
  assert.equal(saved.equipment.baseCard.hero,74);assert.equal(saved.equipment.hue,120);
  const fast=equipCosmetics(saved,{particleSpeed:180});assert.equal(fast.equipment.particleSpeed,180);
  assert.equal(equipCosmetics(fast,{}).equipment.particleSpeed,180);
  const tuned=equipCosmetics(fast,{particleAmount:60,borderSpeed:150});assert.deepEqual([tuned.equipment.particleSpeed,tuned.equipment.particleAmount,tuned.equipment.borderSpeed],[180,60,150]);
  assert.deepEqual([equipCosmetics(tuned,{}).equipment.particleAmount,equipCosmetics(tuned,{}).equipment.borderSpeed],[60,150]);
  const swapped=equipCosmetics(saved,{});assert.deepEqual(swapped.equipment.baseCard,saved.equipment.baseCard);assert.equal(swapped.equipment.hue,120);
  for(const raw of [{hue:361},{hue:'30'},{particleSpeed:49},{particleSpeed:201},{particleSpeed:'100'},{particleAmount:49},{particleAmount:201},{borderSpeed:49},{borderSpeed:'100'},{baseCard:{hero:9999}},{baseCard:{hero:74,art:'bad'}},{baseCard:{hero:74,style:'bad'}},{baseCard:{hero:74,crop:{x:101,y:0,zoom:1}}}])assert.throws(()=>equipCosmetics(state,raw));
});
test('five saved designs preserve the existing card; primary and viewer shuffle use only saved slots',()=>{
  const original=grantLogin(null),legacyEquipment=structuredClone(original.equipment);
  assert.deepEqual(cardDesignState(original).cardDesigns,[legacyEquipment,null,null,null,null]);
  let state=saveCardDesign(original,{hue:120,baseCard:{hero:74,art:'vert'}},1);
  assert.deepEqual(state.equipment,legacyEquipment);assert.equal(state.cardDesigns[1].hue,120);
  assert.deepEqual(original.equipment,legacyEquipment);assert.equal(original.cardDesigns,undefined);
  assert.throws(()=>setCardPreferences(state,{primaryCard:2}),/Save/);
  state=setCardPreferences(state,{primaryCard:1,shuffleCards:true});
  assert.equal(state.equipment.hue,120);
  const appearance=cardAppearance(state);
  assert.equal(selectedCardDesign(appearance,true,.99).hue,120);
  assert.deepEqual(selectedCardDesign(appearance,false,0),legacyEquipment);
  assert.equal(selectedCardDesign(appearance,false,.99).hue,120);
  state=saveCardDesign(state,{hue:240,baseCard:{hero:21,art:'vert'}},2);
  assert.equal(selectedCardDesign(cardAppearance(state),false,.99).hue,240);
  state=setCardPreferences(state,{shuffleCards:false});
  assert.equal(selectedCardDesign(cardAppearance(state),false,.99).hue,120);
  state=saveCardDesign(state,{hue:60,baseCard:{hero:21,art:'vert'}},4);assert.equal(state.cardDesigns[4].hue,60);
  for(const slot of [-1,CARD_SLOTS,1.5])assert.throws(()=>saveCardDesign(state,{},slot));
  assert.throws(()=>saveCardDesign(state,{border:'rose'},2),/Collect/);
  assert.throws(()=>setCardPreferences(state,{shuffleCards:'yes'}));
  assert.deepEqual(state.packs,original.packs);assert.deepEqual(state.inventory,original.inventory);
});
test('card slots take a name, or fall back to Card N',()=>{
  let state=grantLogin(null);
  assert.equal(cardSlotName(cardDesignState(state),3),'Card 4');
  state=setCardName(state,3,'  Night   shift ');
  assert.equal(cardSlotName(cardDesignState(state),3),'Night shift');
  assert.equal(cardDesignState(state).cardNames.length,CARD_SLOTS);
  assert.equal(cardSlotName(cardDesignState(setCardName(state,3,'')),3),'Card 4');
  for(const [slot,name] of [[5,'x'],[-1,'x'],[0,'<b>'],[0,'x'.repeat(25)]])assert.throws(()=>setCardName(state,slot,name));
});
test('vault persists grants, ignores replayed opens and rejects forged equip',async()=>{
  const rows=new Map(),storage={get:async k=>structuredClone(rows.get(k)),put:async(k,v)=>rows.set(k,structuredClone(v)),list:async({prefix})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)))};storage.transaction=fn=>fn(storage);
  const vault=new CosmeticsVault({storage});
  const request=body=>vault.fetch(new Request('https://vault/action?account=101',{method:'POST',body:JSON.stringify(body)}));
  assert.deepEqual((await (await request({action:'session'})).json()).state.packs,['common','common','common','screens','screens','screens']);
  assert.equal((await (await request({action:'session'})).json()).state.packs.length,6);
  const input={action:'open',packIndex:0,requestId:'a-unique-request-12345'};
  const result=await (await request(input)).json();assert.equal(result.rewards.length,3);
  assert.deepEqual((await (await request(input)).json()).rewards,result.rewards);
  assert.equal(rows.get('user:101').packs.length,5);
  assert.equal((await request({action:'equip',requestId:'another-request-12345',equipment:{border:'madeup'}})).status,400);
  assert.equal((await request({action:'equip',requestId:'equipment-request-12345',equipment:DEFAULT_EQUIPMENT})).status,200);
  const pub=await (await vault.fetch(new Request('https://vault/collection?account=101'))).json();assert.equal(pub.packs,undefined);assert.ok(pub.inventory);
  assert.ok((await (await vault.fetch(new Request('https://vault/appearances'))).json())['101']);
});
test('API refuses wrong origins and unauthenticated or forged sessions',async()=>{
  const env={COSMETICS:{idFromName:()=>0,get:()=>({fetch:()=>{throw new Error('Should not access vault');}})},FIREBASE_WEB_API_KEY:'test'};
  assert.equal((await cosmeticsRequest(new Request('https://worker/cosmetics',{method:'POST',headers:{origin:'https://evil.test'}}),env,['https://site.test'])).status,403);
  assert.equal((await cosmeticsRequest(new Request('https://worker/cosmetics',{method:'POST'}),env,['https://site.test'])).status,401);
  const original=globalThis.fetch;globalThis.fetch=async()=>Response.json({users:[{localId:'anonymous'}]});
  try {assert.equal((await cosmeticsRequest(new Request('https://worker/cosmetics',{method:'POST',headers:{authorization:'Bearer forged'}}),env,['https://site.test'])).status,401);}finally{globalThis.fetch=original;}
});
test('already claimed bonus offers reconcile state without issuing another pack',async()=>{
  const rows=new Map(),storage={get:async k=>structuredClone(rows.get(k)),put:async(k,v)=>rows.set(k,structuredClone(v)),list:async({prefix})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)))};storage.transaction=fn=>fn(storage);
  const vault=new CosmeticsVault({storage});
  const request=body=>vault.fetch(new Request('https://vault/action?account=202',{method:'POST',body:JSON.stringify(body)}));
  await request({action:'session'});
  for(const source of ['tour','discord']) {
    const first=await (await request({action:'claim-bonus',source,requestId:`first-${source}-request-12345`})).json();
    const retry=await (await request({action:'claim-bonus',source,requestId:`second-${source}-request-12345`})).json();
    assert.equal(retry.alreadyClaimed,true);assert.equal(retry.state.packs.length,first.state.packs.length);
    assert.equal(retry.state.bonusPackClaims[source],true);
  }
  const saved=rows.get('user:202');saved.bonusPackClaimed=true;rows.set('user:202',saved);
  const legacy=await (await request({action:'claim-bonus',source:'feedback',requestId:'legacy-feedback-request-12345'})).json();
  assert.equal(legacy.alreadyClaimed,true);assert.equal(legacy.state.packs.length,saved.packs.length);
});

test('API verifies Steam sessions with the allowed site referrer and distinguishes service failures',async()=>{
  const env={COSMETICS:{idFromName:()=>0,get:()=>({fetch:async req=>{
    assert.equal(new URL(req.url).searchParams.get('account'),'101');
    return Response.json({state:grantLogin(null)});
  }})},FIREBASE_WEB_API_KEY:'test'};
  const request=()=>new Request('https://worker/cosmetics',{method:'POST',headers:{origin:'http://localhost:3000',authorization:'Bearer fresh-token'},body:JSON.stringify({action:'session'})});
  const original=globalThis.fetch;
  try {
    globalThis.fetch=async(url,options)=>{
      assert.equal(options.headers.Referer,'http://localhost:3000/');
      assert.deepEqual(JSON.parse(options.body),{idToken:'fresh-token'});
      return Response.json({users:[{localId:'steam:101'}]});
    };
    const response=await cosmeticsRequest(request(),env,['http://localhost:3000']);
    assert.equal(response.status,200);assert.equal((await response.json()).state.packs.length,3);
    globalThis.fetch=async()=>Response.json({error:{message:'Requests from referer <empty> are blocked.'}},{status:403});
    assert.equal((await cosmeticsRequest(request(),env,['http://localhost:3000'])).status,503);
    globalThis.fetch=async()=>Response.json({error:{message:'TOKEN_EXPIRED'}},{status:400});
    assert.equal((await cosmeticsRequest(request(),env,['http://localhost:3000'])).status,401);
  } finally {globalThis.fetch=original;}
});

test('border symbol can be turned off and back on; only false is stored',()=>{
  const state={inventory:{},equipment:{...DEFAULT_EQUIPMENT}};
  const off=equipCosmetics(state,{emblem:false});
  assert.equal(off.equipment.emblem,false);
  assert.equal(equipCosmetics(off,{}).equipment.emblem,false);
  assert.equal('emblem' in equipCosmetics(off,{emblem:true}).equipment,false);
  assert.throws(()=>equipCosmetics(state,{emblem:'no'}),/border symbol/);
});
test('profile background: owned screen, header or page, valid framing; null clears it',()=>{
  const state={...grantLogin(null),screens:['scr:aaa']};
  assert.deepEqual(setProfileBackground(state,{background:{id:'scr:aaa'}}).profileBackground,{id:'scr:aaa',place:'head',x:50,y:30,zoom:1,dim:45,style:null,hue:0,text:'auto',sig:null});
  assert.deepEqual(setProfileBackground(state,{background:{id:'scr:aaa',place:'page',x:10,y:90,zoom:2,dim:80,style:'ember',hue:200}}).profileBackground,{id:'scr:aaa',place:'page',x:10,y:90,zoom:2,dim:80,style:'ember',hue:200,text:'auto',sig:null});
  assert.equal(setProfileBackground(state,{background:null}).profileBackground,null);
  assert.throws(()=>setProfileBackground(state,{background:{id:'scr:bbb'}}),/Collect this loading screen/);
  assert.throws(()=>setProfileBackground(state,{background:{id:'scr:aaa',place:'side'}}),/header or the whole page/);
  assert.throws(()=>setProfileBackground(state,{background:{id:'scr:aaa',zoom:5}}),/framing/);
  assert.throws(()=>setProfileBackground(state,{background:{id:'scr:aaa',dim:95}}),/dim/);
  assert.throws(()=>setProfileBackground(state,{background:{id:'scr:aaa',style:'glitter'}}),/image style/);
  assert.throws(()=>setProfileBackground(state,{background:{id:'scr:aaa',hue:400}}),/hue/);
  assert.equal(setProfileBackground(state,{background:{id:'scr:aaa',text:'#F2C14E'}}).profileBackground.text,'#f2c14e');
  assert.throws(()=>setProfileBackground(state,{background:{id:'scr:aaa',text:'red;background:url(x)'}}),/text colour/);
  assert.equal(setProfileBackground(state,{background:{id:'scr:aaa',text:'site'}}).profileBackground.text,'site');
  assert.equal(setProfileBackground(state,{background:{id:'scr:aaa',text:null}}).profileBackground.text,'auto');
  const sig=CATALOG.find(i=>i.type==='autograph'),mod=CATALOG.find(i=>i.type==='translation');
  const signer={...state,inventory:{[sig.key]:1}};
  assert.deepEqual(setProfileBackground(signer,{background:{id:'scr:aaa',sig:{autograph:sig.id,x:20,y:70,extra:1}}}).profileBackground.sig,{autograph:sig.id,translation:'none',x:20,y:70,size:5,rotation:-7});
  assert.throws(()=>setProfileBackground(state,{background:{id:'scr:aaa',sig:{autograph:sig.id}}}),/signature style/);
  assert.throws(()=>setProfileBackground(signer,{background:{id:'scr:aaa',sig:{autograph:sig.id,translation:mod.id}}}),/modifier/);
  assert.throws(()=>setProfileBackground(signer,{background:{id:'scr:aaa',sig:{autograph:sig.id,size:20}}}),/signature position/);
  assert.deepEqual(profileBackgroundOf('scr:aaa'),{id:'scr:aaa',place:'head',x:50,y:30,zoom:1,dim:45,style:null,hue:0,text:'auto',sig:null});
});

test('Greek and Cyrillic modifiers take lower or upper case; only upper is saved',()=>{
  assert.equal(renderedName('Fav','greek'),'φαβ');
  assert.equal(renderedName('Fav','greek','upper'),'ΦΑΒ');
  assert.equal(renderedName('Jonas','greek'),'τζονας');
  assert.equal(renderedName('Fav','cyrillic','upper'),'ФАВ');
  assert.equal(renderedName('Fav','runic','upper'),'ᚠᚨᚹ');
  assert.equal(renderedName('Fav','none','upper'),'Fav');
  const sig=CATALOG.find(i=>i.type==='autograph'),state={...grantLogin(null),inventory:{[sig.key]:1,'translation:greek':1}};
  const upper=equipCosmetics(state,{autograph:sig.id,translation:'greek',letterCase:'upper'}).equipment;
  assert.equal(upper.letterCase,'upper');
  assert.match(signatureHtml(upper,'Fav'),/ΦΑΒ/);
  assert.equal(equipCosmetics({...state,equipment:upper},{...upper,letterCase:'lower'}).equipment.letterCase,undefined);
  assert.equal(equipCosmetics({...state,equipment:upper},{autograph:sig.id}).equipment.letterCase,'upper');
  assert.throws(()=>equipCosmetics(state,{letterCase:'title'}),/upper case/);
  const bg={...state,screens:['scr:aaa']};
  assert.equal(setProfileBackground(bg,{background:{id:'scr:aaa',sig:{autograph:sig.id,translation:'greek',letterCase:'upper'}}}).profileBackground.sig.letterCase,'upper');
  assert.throws(()=>setProfileBackground(bg,{background:{id:'scr:aaa',sig:{autograph:sig.id,letterCase:1}}}),/upper case/);
});

test('pictures only go through /cosmetics/post, so the image filter cannot be skipped',async()=>{
  let vaultCalls=0,aiCalls=0;
  const env={COSMETICS:{idFromName:()=>'id',get:()=>({fetch:async()=>{vaultCalls++;return Response.json({ok:true});}})},
    AI:{run:async()=>{aiCalls++;return {response:'SAFE'};}},FIREBASE_WEB_API_KEY:'test'};
  const send=(path,body)=>cosmeticsRequest(new Request(`https://worker${path}`,{method:'POST',headers:{origin:'http://localhost:3000',authorization:'Bearer t'},body:JSON.stringify(body)}),env,['http://localhost:3000']);
  const original=globalThis.fetch;
  try {
    globalThis.fetch=async()=>Response.json({users:[{localId:'steam:101'}]});
    // A post or a comment with a picture sent to /cosmetics is refused before the vault.
    assert.equal((await send('/cosmetics',{action:'post',requestId:'aaaaaaaaaaaaaaaa',images:['AAAA']})).status,400);
    assert.equal((await send('/cosmetics',{action:'comment',post:'u:1:1',text:'hi',image:'AAAA',requestId:'aaaaaaaaaaaaaaab'})).status,400);
    // /cosmetics/post's larger size limit is only for posts and comments.
    assert.equal((await send('/cosmetics/post',{action:'open',requestId:'aaaaaaaaaaaaaaac'})).status,400);
    assert.equal(vaultCalls,0);assert.equal(aiCalls,0);
    // Ordinary actions and plain comments still work on /cosmetics.
    assert.equal((await send('/cosmetics',{action:'session'})).status,200);
    assert.equal((await send('/cosmetics',{action:'comment',post:'u:1:1',text:'hi',requestId:'aaaaaaaaaaaaaaad'})).status,200);
    assert.equal(vaultCalls,2);
  } finally {globalThis.fetch=original;}
});
test('placed border symbols are validated, kept across saves, and reset with null',()=>{
  const state=grantLogin(null);
  const saved=equipCosmetics(state,{emblems:[{x:10,y:20,size:150},{x:90.04,y:80}]});
  assert.deepEqual(saved.equipment.emblems,[{x:10,y:20,size:150},{x:90,y:80,size:100}]);
  assert.deepEqual(equipCosmetics(saved,{hue:40}).equipment.emblems,saved.equipment.emblems);
  assert.equal(equipCosmetics(saved,{emblems:null}).equipment.emblems,undefined);
  for(const emblems of [[],[{x:101,y:0}],[{x:0,y:0,size:20}],Array.from({length:13},()=>({x:1,y:1})),'x',[null]])assert.throws(()=>equipCosmetics(state,{emblems}));
});

test('card order: a profile display order of every slot, defaulting to the slot order',()=>{
  const state=grantLogin(null);
  assert.deepEqual(cardDesignState(state).cardOrder,[0,1,2,3,4]);
  const moved=setCardOrder(state,[2,0,1,4,3]);
  assert.deepEqual(cardDesignState(moved).cardOrder,[2,0,1,4,3]);
  assert.equal(state.cardOrder,undefined);
  for(const bad of [[0,1,2,3],[0,0,1,2,3],[0,1,2,3,5],'01234',null,[0,1,2,3,'4']])assert.throws(()=>setCardOrder(state,bad),/order/);
  assert.deepEqual(cardDesignState({...state,cardOrder:[9,9,9,9,9]}).cardOrder,[0,1,2,3,4]);
  // Saving a design or primary card keeps the order.
  assert.deepEqual(saveCardDesign(moved,{hue:40},1).cardOrder,[2,0,1,4,3]);
});

test('the signature size slider ends where the signature stops growing',()=>{
  const e={...DEFAULT_EQUIPMENT,autograph:'brush-ink'};
  // Classic styles cap the font at 200 / letters (min 8), rounded up to the slider's half step.
  assert.equal(maxSignatureSize(e,'Your Name'),22.5);
  assert.equal(maxSignatureSize(e,'Scionarathegreat'),12.5);
  assert.equal(maxSignatureSize(e,'Fav'),25);
  // Expansion styles stop at 90% of the card's width.
  const exp=CATALOG.find(i=>i.type==='autograph'&&i.expansion);
  assert.equal(maxSignatureSize({...e,autograph:exp.id},'Your Name'),16.5);
});

test('any pack card can be an arcana tool: the top of its roll, likelier in rarer packs',()=>{
  const edge={common:.9975,rare:.9925,epic:.975,legendary:.925};
  for(const pack of ['common','legendary','common:border','epic:signature','rare','legendary:finish']){
    const e=edge[pack.split(':')[0]];
    const hit=rollPack({packs:[pack],inventory:{},screens:[]},0,()=>e+.001);
    assert.equal(hit.rewards.length,3);
    assert.ok(hit.rewards.every(r=>r.arcana&&CATALOG.find(i=>i.key===r.key)?.type==='tool'));
    assert.equal(Object.keys(hit.state.inventory).filter(k=>k.startsWith('tool:')).reduce((n,k)=>n+hit.state.inventory[k],0),3);
    assert.equal(hit.state.arcanaOwed,undefined);
    assert.deepEqual(hit.rewards.map(r=>r.duplicate),[false,true,true]);
    const miss=rollPack({packs:[pack],inventory:{},screens:[]},0,()=>e-.001);
    assert.ok(miss.rewards.every(r=>!r.arcana&&CATALOG.find(i=>i.key===r.key)));
    assert.equal(miss.state.arcanaOwed,undefined);
  }
  // An arcana is always dealt last: a hit on the first card moves behind the other two.
  let at=0;const firstHit=rollPack({packs:['common'],inventory:{},screens:[]},0,()=>[.998,0,0,0,0,0,0,0,0,0][at++]??0);
  assert.deepEqual(firstHit.rewards.map(r=>!!r.arcana),[false,false,true]);
  assert.equal(firstHit.state.arcanaSealed,undefined);
  let cards=0,arcana=0;
  for(let n=0;n<40000;n++)for(const r of rollPack({packs:['common'],inventory:{},screens:[]},0).rewards){cards++;if(r.arcana)arcana++;}
  assert.ok(Math.abs(arcana/cards-.0025)<.001,`arcana rate ${arcana/cards}`);
  cards=0;arcana=0;
  for(let n=0;n<4000;n++)for(const r of rollPack({packs:['legendary'],inventory:{},screens:[]},0).rewards){cards++;if(r.arcana)arcana++;}
  assert.ok(Math.abs(arcana/cards-.075)<.015,`legendary arcana rate ${arcana/cards}`);
});

test('a bot key is refused: only Steam sign-ins reach the vault',async()=>{
  const env={COSMETICS:{idFromName:()=>0,get:()=>({fetch:async()=>{throw new Error('reached the vault');}})},FIREBASE_WEB_API_KEY:'k',CLAUDE_BOT_TOKEN:'old-key'};
  const r=await cosmeticsRequest(new Request('https://worker/cosmetics',{method:'POST',headers:{authorization:'Bot old-key'},body:JSON.stringify({action:'session'})}),env,['https://site.test']);
  assert.equal(r.status,401);
});

test('signature effects are modifiers that stack with a language modifier and drop as legendaries',()=>{
  const fx=CATALOG.filter(i=>i.type==='namefx');
  assert.equal(fx.length,36);assert.ok(fx.every(i=>i.rarity==='legendary'&&i.drops!==false&&i.smoke));
  const state={...grantLogin(null),inventory:{'autograph:brush-ink':1,'translation:greek':1,'namefx:smoke-inferno':1}};
  const e=equipCosmetics(state,{autograph:'brush-ink',translation:'greek',namefx:'smoke-inferno'}).equipment;
  assert.equal(e.translation,'greek');assert.equal(e.namefx,'smoke-inferno');
  assert.throws(()=>equipCosmetics(state,{namefx:'smoke-solar'}),/Collect/);
  assert.equal(equipCosmetics(state,{autograph:'brush-ink'}).equipment.namefx,'none');
  const html=signatureHtml({...DEFAULT_EQUIPMENT,autograph:'brush-ink',translation:'greek',namefx:'smoke-inferno'},'Fav');
  assert.match(html,/data-smoke="inferno"/);assert.match(html,/data-smoke-mode="sig"/);
});

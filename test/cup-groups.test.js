import {test} from 'node:test';
import assert from 'node:assert/strict';
import {groupSizes,bracketShape,groupPlan,seedGroups,groupLateSeats} from '../public/lib/cup-groups.js';
import {CUP,CUPS,buildBracket,dueMatches,decideMatch,placings,podium,phaseAt,forfeits,isVotable,cleanPick,countVotes,votesFor,movedOn,matchReady,lateSeats,pickLateSeat,seedBracket} from '../public/lib/arcana-cup.js';

const cup={id:9,format:'groups',votingAt:1000,firstRoundMs:200,roundMs:100,maxEntries:3,maxPerCategory:2};
let seed=7;const random=()=>(seed=(seed*16807)%2147483647)/2147483647;
const ids=n=>Array.from({length:n},(_,i)=>`c${i}`);
// Plays a bracket to the end; ballots(match) -> { voter: picks }.
function play(seeds,ballots,c=cup,info={}) {
  const results={};
  for(let t=c.votingAt,i=0;i<200;i++,t+=50)for(const m of [...dueMatches(buildBracket(seeds,results,c),t)])results[m.id]=decideMatch(m,ballots(m),info);
  return buildBracket(seeds,results,c);
}
const randomBallots=m=>Object.fromEntries(Array.from({length:5},(_,v)=>[v,[...m.cards].sort(()=>random()-.5).slice(0,m.picks)]));

test('cup 2 is played in groups; cup 1 keeps its own format',()=>{
  assert.equal(CUP.format,'groups');assert.equal(CUPS[0].format,undefined);
});

test('groups are five cards at most, or as close as the numbers go',()=>{
  assert.deepEqual(groupSizes(20),[5,5,5,5]);assert.deepEqual(groupSizes(16),[4,4,4,4]);assert.deepEqual(groupSizes(13),[5,4,4]);assert.deepEqual(groupSizes(6),[3,3]);assert.deepEqual(groupSizes(5),[5]);
});

test('fewer rounds than two at a time: 28 cards in 6 (was 10), 13 in 5 (was 8)',()=>{
  assert.equal(bracketShape(28).gfStep+1,6);for(const n of [13,16,20,25])assert.equal(bracketShape(n).gfStep+1,5);
  // A losers group only ever sends its top card on.
  for(const n of [5,13,16,28,40])assert.ok(groupPlan(n).filter(g=>g.bracket==='l').every(g=>g.top===1));
});

test('every size: double elimination, nobody out before a second loss, a 1v1 final, everyone placed once',()=>{
  for(let n=2;n<=64;n++){
    const plan=groupPlan(n),rounds=play(ids(n),randomBallots),all=rounds.flat(),losses={};
    assert.ok(Array.from(rounds,r=>r?.length>0).every(Boolean),`${n}: no empty round`);
    assert.ok(all.every(m=>m.result&&m.cards.every(Boolean)&&new Set(m.cards).size===m.cards.length),`${n}: all settled`);
    assert.ok(plan.every(g=>g.size>=2&&g.size<=5));
    const gf=all.find(m=>m.id==='gf');assert.equal(gf.cards.length,2);assert.equal(gf.step,rounds.length-1);
    for(const m of all.filter(m=>m.id!=='gf'))for(const id of m.cards)if(!movedOn(m,id))losses[id]=(losses[id]??0)+1;
    for(const id of ids(n))assert.equal(losses[id]??0,id===gf.cards[0]?0:id===gf.cards[1]?1:2,`${n}: ${id}`);
    for(const r of rounds){const played=r.flatMap(m=>m.cards);assert.equal(new Set(played).size,played.length,`${n}: one group a round`);}
    assert.deepEqual([...placings(rounds)].sort(),ids(n).sort());
    assert.equal(placings(rounds)[0],gf.result.order[0]);
    assert.equal(phaseAt(1e9,rounds,cup),'done');
  }
});

test('cards from one group are kept apart in the next when there is room',()=>{
  for(const n of [16,28,32])for(const g of groupPlan(n).filter(g=>g.step===1)){const from=g.seats.map(s=>s.from);assert.equal(new Set(from).size,from.length,`${n} ${g.id}`);}
});

test('seeding keeps a player\'s cards in different first groups',()=>{
  for(const n of [6,8,13,28]){
    const entries=Array.from({length:n},(_,i)=>({id:`e${i}`,account:String(Math.floor(i/2))}));
    for(let k=0;k<20;k++){
      const seeds=seedBracket(entries,random,cup),owner=id=>Math.floor(Number(id.slice(1))/2);
      assert.deepEqual([...seeds].sort(),entries.map(e=>e.id).sort());
      for(const m of buildBracket(seeds,{},cup)[0])assert.equal(new Set(m.cards.map(owner)).size,m.cards.length);
    }
  }
  assert.throws(()=>seedGroups([{id:'a',account:'1'}]));
});

test('a ballot is 2 votes and 1 vote for two different cards; one vote in the final',()=>{
  const m=buildBracket(ids(8),{},cup)[0][0],[a,b,c,d]=m.cards;
  assert.equal(m.picks,2);assert.equal(m.top,2);
  assert.deepEqual(cleanPick(m,[a,b]),[a,b]);
  for(const bad of [a,[a],[a,a],[a,'zz'],[a,b,c],null])assert.throws(()=>cleanPick(m,bad),/2 votes and another card 1 vote/);
  assert.throws(()=>cleanPick(m,[a,b],{[b]:{removed:1}}));
  assert.deepEqual([a,b,c].map(id=>votesFor(m,[a,b],id)),[2,1,0]);
  assert.deepEqual(countVotes(m,{x:[a,b],y:[c,b],z:'junk'}),{[a]:2,[b]:2,[c]:2,[d]:0});
  const gf={id:'gf',cards:['x','y'],picks:1,top:1};
  assert.deepEqual(cleanPick(gf,['x']),['x']);assert.throws(()=>cleanPick(gf,['x','y']),/one of the two/);
  assert.deepEqual(countVotes(gf,{1:['x'],2:['y'],3:['x']}),{x:2,y:1});
});

test('finishing order: votes, then 2-votes, then rarity ratings, then a fixed coin; removed cards last',()=>{
  const m={id:'w0-0',cards:['a','b','c','d'],picks:2,top:2};
  assert.deepEqual(decideMatch(m,{1:['a','b'],2:['a','c'],3:['b','c']}).order,['a','b','c','d']); // 4, 3, 2, 0
  assert.deepEqual(decideMatch(m,{1:['a','b'],2:['c','b']}).order.slice(0,3).at(-1),'b'); // 2 each: b has no 2-vote
  assert.deepEqual(decideMatch(m,{},{d:{ratings:3},c:{ratings:1}}).order.slice(0,2),['d','c']);
  assert.deepEqual(decideMatch(m,{}).order,decideMatch(m,{}).order);
  assert.equal(decideMatch(m,{1:['a','b']},{a:{removed:1}}).order.at(-1),'a');
});

test('a removed card: its group votes on until only as many are left as move on',()=>{
  const rounds=buildBracket(ids(8),{},cup),m=rounds[0][0];
  assert.deepEqual(forfeits(rounds,{[m.cards[0]]:{removed:1}}),[]);
  assert.deepEqual(forfeits(rounds,{[m.cards[0]]:{removed:1},[m.cards[1]]:{removed:1}}).map(x=>x.id),[m.id]);
  assert.ok(isVotable(m,1100));assert.ok(!isVotable(m,1200));assert.ok(!matchReady(rounds[1][0]));
  const gone={c3:{removed:1}},end=play(ids(8),()=>({}),cup,gone),entries=ids(8).map(id=>({id,account:id,removed:gone[id]?1:0}));
  assert.ok(!podium(placings(end,gone),entries).some(e=>e.id==='c3'));
});

test('last-minute entries fill the empty seats in losers round 1, and the bracket still finishes',()=>{
  const seeds=ids(13),seats=lateSeats(seeds,cup);
  assert.equal(seats.length,3);assert.deepEqual(seats,groupLateSeats(seeds));
  const late={};
  for(const id of ['x','y','z'])late[pickLateSeat(seeds,late,new Set(),random,cup)]=id;
  assert.equal(pickLateSeat(seeds,late,new Set(),random,cup),null);
  const rounds=play(seeds,randomBallots,{...cup,late});
  assert.equal(rounds.length,bracketShape(13).gfStep+1);
  assert.ok(rounds[1].filter(m=>m.bracket==='l').flatMap(m=>m.cards).includes('x'));
  assert.ok(!rounds[0].flatMap(m=>m.cards).includes('x'));
  assert.deepEqual([...placings(rounds)].sort(),[...seeds,'x','y','z'].sort());
  // Two of your own go in different groups while there is one free.
  const first=lateSeats(ids(28),cup)[0],second=pickLateSeat(ids(28),{[first]:'me-1'},new Set(['me-1']),random,cup);
  assert.notEqual(second.split(':')[0],first.split(':')[0]);
});

test('vault: a group cup takes ballots, keeps counts shut until you vote, and pays the podium',async()=>{
  const {CosmeticsVault}=await import('../workers/steam-auth/src/cosmetics.js');
  const {DEFAULT_EQUIPMENT}=await import('../public/lib/cosmetics-catalog.js');
  const rows=new Map(),storage={get:async k=>structuredClone(rows.get(k)),put:async(k,v)=>rows.set(k,structuredClone(v)),delete:async k=>rows.delete(k),list:async({prefix})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)]))};storage.transaction=fn=>fn(storage);
  const vault=new CosmeticsVault({storage});let now=500,n=0;
  vault.cupConfig={...cup,id:2,name:'Arcana Cup 2'};vault.clock=()=>now;
  const as=async(account,body)=>{const r=await vault.fetch(new Request(`https://vault/action?account=${account}`,{method:'POST',body:JSON.stringify({requestId:`group-request-${String(++n).padStart(6,'0')}`,category:'artistic',...body})}));return {status:r.status,...await r.json()};};
  const view=async()=>(await (await vault.fetch(new Request('https://vault/cup'))).json()).categories.artistic;
  const players=[701,702,703,704,705,706,707];
  for(const [i,a] of players.entries()){await as(a,{action:'session'});await as(a,{action:'equip',equipment:{...DEFAULT_EQUIPMENT,hue:10+i*20},cardSlot:0});assert.ok((await as(a,{action:'cup-enter',cardSlot:0})).entry);}
  await as(799,{action:'session'});
  now=1000;let v=await view();const m=v.rounds[0][0],[a,b,c]=m.cards,vote=pick=>as(799,{action:'cup-vote',match:m.id,pick}),thread=()=>as(799,{action:'cup-thread',match:m.id});
  assert.equal(m.cards.length,4);
  assert.equal((await as(a.split('-')[0],{action:'cup-vote',match:m.id,pick:[b,c]})).status,400); // your card is in it
  assert.equal((await vote([a])).status,400);assert.equal((await vote([a,a])).status,400);assert.equal((await vote(a)).status,400);
  assert.equal((await thread()).locked,true);
  assert.deepEqual((await vote([a,b])).mine,[a,b]);
  let t=await thread();assert.deepEqual([t.counts[a],t.counts[b],t.counts[c],t.mine],[2,1,0,[a,b]]);
  await vote([c,a]);t=await thread();assert.deepEqual([t.counts[a],t.counts[b],t.counts[c]],[1,0,2]); // changed, not added
  assert.deepEqual((await as(799,{action:'cup-mine'})).votes,{[`artistic:${m.id}`]:[c,a]});
  assert.equal((await vote(null)).mine,null);assert.equal((await thread()).locked,true);
  await vote([c,a]);
  now=1200;v=await view();assert.equal(v.rounds[0][0].result,null); // nobody voted in the other group: a 0-0 tie holds the round a day
  now=1200+864e5;v=await view();
  assert.deepEqual(v.rounds[0][0].result.order.slice(0,2),[c,a]);
  now=1e10;v=await view();
  assert.equal(v.phase,'done');assert.equal(v.order.length,7);
  const prizes=[];for(const p of players)prizes.push(...(await storage.get(`user:${p}`)).packs.filter(x=>!['common','screens'].includes(x)));
  assert.deepEqual(prizes.sort(),['epic','legendary','rare']);
  assert.equal((await as(799,{action:'cup-comment',match:m.id,text:'late'})).status,400);
});

test('ties: Fav\'s vote comes out, else the round runs one more day, else 2-votes, ratings, a coin',async()=>{
  const {decideMatch,tieStep,TIE_EXTRA,tieText}=await import('../public/lib/arcana-cup.js'),fav='99';
  const m={id:'w0-0',bracket:'w',step:0,top:2,picks:2,cards:['a','b','c','d'],closesAt:100};
  const clean={1:['a','b'],2:['a','b'],4:['b','a'],3:['c','d'],[fav]:['c','d']}; // a 5, b 4, c 4, d 2
  const x=decideMatch(m,clean,{},fav);
  assert.equal(x.tie.by,'fav');assert.deepEqual([...x.tie.cards].sort(),['b','c']);
  assert.deepEqual(x.order.slice(0,2),['a','b']);assert.equal(x.votes.c,2);assert.match(tieText(x),/Fav's vote/);
  // No vote from Fav: the round is held once, then the old order of tie-breaks.
  const {[fav]:_,...noFav}=clean,level={...noFav,5:['c','d']}; // a 5, b 4, c 4, d 2
  const seeds=ids(4),name=Object.fromEntries(['a','b','c','d'].map((k,i)=>[k,seeds[i]])),votes={'w0-0':Object.fromEntries(Object.entries(level).map(([w,p])=>[w,p.map(k=>name[k])]))};
  const lanes={funny:{seeds,results:{},info:{},votes}},close=buildBracket(seeds,{},cup)[0][0].closesAt;
  assert.equal(tieStep(cup,lanes,close-1,fav),null);
  const hold=tieStep(cup,lanes,close,fav);
  // The winners final of four cards sends one on: a leads alone, so a tie behind it changes nothing.
  assert.equal(hold,null);
  votes['w0-0']=Object.fromEntries([[1,['a','b']],[2,['b','a']]].map(([w,p])=>[w,p.map(k=>name[k])]));
  const held=tieStep(cup,lanes,close,fav);
  assert.deepEqual(held,{step:0,matches:['funny:w0-0'],closesAt:close+TIE_EXTRA});
  const longer={...cup,extend:{0:TIE_EXTRA},tied:{0:held.matches}};
  assert.equal(tieStep(longer,lanes,close+TIE_EXTRA-1,fav),null);assert.equal(tieStep(longer,lanes,close+TIE_EXTRA,fav),null);
  const live=buildBracket(seeds,{},longer)[0][0];assert.equal(live.closesAt,close+TIE_EXTRA);
  assert.equal(decideMatch(live,votes['w0-0'],{[name.b]:{ratings:3}},fav).winner,name.b);
  assert.equal(decideMatch(live,votes['w0-0'],{[name.b]:{ratings:3}},fav).tie.by,'ratings');
  assert.equal(decideMatch(live,votes['w0-0'],{},fav).tie.by,'coin');
});

test('vault: a tied round stays open a day longer for both lanes, once, and says so',async()=>{
  const {CosmeticsVault}=await import('../workers/steam-auth/src/cosmetics.js');
  const {DEFAULT_EQUIPMENT}=await import('../public/lib/cosmetics-catalog.js'),{ADMIN_ACCOUNT}=await import('../public/lib/pack-gifts.js'),{TIE_EXTRA}=await import('../public/lib/arcana-cup.js');
  const rows=new Map(),storage={get:async k=>structuredClone(rows.get(k)),put:async(k,v)=>rows.set(k,structuredClone(v)),delete:async k=>rows.delete(k),list:async({prefix})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)]))};storage.transaction=fn=>fn(storage);
  const vault=new CosmeticsVault({storage});let now=500,n=0;
  vault.cupConfig={...cup,id:2,name:'Arcana Cup 2'};vault.clock=()=>now;
  const as=async(account,body)=>{const r=await vault.fetch(new Request(`https://vault/action?account=${account}`,{method:'POST',body:JSON.stringify({requestId:`tie-request-${String(++n).padStart(8,'0')}`,category:'artistic',...body})}));return {status:r.status,...await r.json()};};
  const view=async()=>(await vault.fetch(new Request('https://vault/cup'))).json();
  for(const [i,a] of [701,702,703,704].entries()){await as(a,{action:'session'});await as(a,{action:'equip',equipment:{...DEFAULT_EQUIPMENT,hue:10+i*20},cardSlot:0});assert.ok((await as(a,{action:'cup-enter',cardSlot:0})).entry);}
  for(const a of [798,799,ADMIN_ACCOUNT])await as(a,{action:'session'});
  now=1000;let m=(await view()).categories.artistic.rounds[0][0];const [a,b,c]=m.cards,close=m.closesAt;
  await as(798,{action:'cup-vote',match:m.id,pick:[a,b]});await as(799,{action:'cup-vote',match:m.id,pick:[b,a]});
  now=close;let v=await view();m=v.categories.artistic.rounds[0][0];
  assert.equal(m.result,null);assert.equal(m.closesAt,close+TIE_EXTRA);assert.deepEqual(v.cup.tied,{0:[`artistic:${m.id}`]});
  assert.equal((await storage.get('user:701')).notices.filter(x=>x.kind==='cup').length,1);
  assert.equal((await as(798,{action:'cup-vote',match:m.id,pick:[a,c]})).status,200); // open again
  now=close+TIE_EXTRA;v=await view();m=v.categories.artistic.rounds[0][0];
  assert.equal(m.result.order[0],a);assert.equal(m.result.tie,undefined); // a 3, b 2
});
test('vault: Fav\'s vote comes out of a tie instead of holding the round',async()=>{
  const {CosmeticsVault}=await import('../workers/steam-auth/src/cosmetics.js');
  const {ADMIN_ACCOUNT}=await import('../public/lib/pack-gifts.js');
  const rows=new Map(),storage={get:async k=>structuredClone(rows.get(k)),put:async(k,v)=>rows.set(k,structuredClone(v)),delete:async k=>rows.delete(k),list:async({prefix})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)]))};storage.transaction=fn=>fn(storage);
  const vault=new CosmeticsVault({storage});let now=1000;vault.cupConfig={...cup,id:2,name:'Arcana Cup 2'};vault.clock=()=>now;
  for(let i=1;i<=4;i++)rows.set(`cup:2:entry:${i}-1`,{id:`${i}-1`,account:i,category:'funny',design:{},key:`k${i}`,at:1});
  const view=async()=>(await (await vault.fetch(new Request('https://vault/cup'))).json());
  const m=(await view()).categories.funny.rounds[0][0],[a,b]=m.cards;
  rows.set(`cup:2:funny:votes:${m.id}`,{50:[a,b],[ADMIN_ACCOUNT]:[b,a]});
  now=m.closesAt;const v=await view(),r=v.categories.funny.rounds[0][0].result;
  assert.deepEqual(v.cup.tied,{});assert.equal(r.winner,a);assert.equal(r.tie.by,'fav');assert.deepEqual([r.votes[a],r.votes[b]],[2,1]);
});

test('the page: lines join every seat filled from the same bracket, and a recap adds up',async()=>{
  const {groupEdges}=await import('../public/lib/cup-groups.js'),{roundRecap}=await import('../public/lib/arcana-cup.js');
  for(const n of [6,13,16,28]){
    const seeds=ids(n),rounds=play(seeds,randomBallots),all=rounds.flat(),by=Object.fromEntries(all.map(m=>[m.id,m]));
    for(const e of groupEdges(n)){assert.ok(by[e.to].cards.includes(by[e.from].result.order[e.place]));assert.ok(e.place<by[e.from].top);}
    for(let s=0;s<rounds.length-1;s++){const r=roundRecap(rounds,s);assert.equal(r.through.length+r.dropped.length+r.out.length,rounds[s].reduce((k,m)=>k+m.cards.length,0));}
    assert.equal(roundRecap(rounds,rounds.length-1),null);assert.equal(roundRecap(buildBracket(seeds,{},cup),0),null);assert.equal(roundRecap(rounds,-1),null);
  }
});

test('vault: opening a cup tells every player once, and not after voting starts',async()=>{
  const {CosmeticsVault}=await import('../workers/steam-auth/src/cosmetics.js');
  const build=at=>{
    const rows=new Map(),storage={get:async k=>structuredClone(rows.get(k)),put:async(k,v)=>rows.set(k,structuredClone(v)),delete:async k=>rows.delete(k),list:async({prefix})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)]))};storage.transaction=fn=>fn(storage);
    rows.set('user:801',{coins:5,notices:[{kind:'cup',text:'old round',at:1},{kind:'reply',text:'hi',at:2}]});rows.set('user:802',{coins:7});
    const vault=new CosmeticsVault({storage});vault.cupConfig={...cup,id:2,name:'Arcana Cup 2',packs:'Season 49'};vault.clock=()=>at;
    return {rows,vault,ask:()=>vault.fetch(new Request('https://vault/cup'))};
  };
  const {rows,vault,ask}=build(500);
  await ask();
  const told=rows.get('user:801').notices;
  assert.deepEqual(told.map(x=>x.kind),['reply','cup']);assert.equal(rows.get('user:801').coins,5);
  assert.deepEqual([told[1].opens,told[1].closesAt],[2,1000]);assert.match(told[1].text,/^Arcana Cup 2 is open\. Enter up to 3/);
  assert.equal(rows.get('user:802').notices.length,1);
  rows.set('user:802',{coins:7,notices:[]});await ask();
  assert.equal(rows.get('user:802').notices.length,0);
  // Pushed back while entries are open: everyone hears the new date, once.
  vault.cupConfig={...vault.cupConfig,votingAt:2000,delayedDays:5};await ask();await ask();
  const moved=rows.get('user:802').notices;
  assert.equal(moved.length,1);assert.deepEqual([moved[0].opens,moved[0].closesAt],[2,2000]);assert.match(moved[0].text,/^Arcana Cup 2 is pushed back 5 days\./);
  const late=build(1000);await late.ask();
  assert.equal(late.rows.get('user:802').notices,undefined);
});

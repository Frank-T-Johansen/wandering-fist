// Optional development test: Node.js only; no third-party modules.
// Validates rendering and client calculations against real API responses.
// Usage: node tests/frontend-smoke.js http://127.0.0.1:8080
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const base=process.argv[2]||'http://127.0.0.1:8080';
const source=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8');
const stripped=source.slice(0,source.lastIndexOf('// Start the application.'));
const mock={querySelector(){return {};},addEventListener(){},querySelectorAll(){return [];}};
const ctx=vm.createContext({document:mock,console});
vm.runInContext(stripped+'\n globalThis.test={set(c,s){catalog=c;state=s;},travel,combat,reward,shop,mercy,aftermath,finished,collection,encounterCollection,equipmentCollection,rules,actual,cost,targets,faceAllowed,roadAvailable};',ctx);
let cookie='',s,c,phases=new Set(),undoChecked=false;
async function request(url,body){const r=await fetch(base+url,body?{method:'POST',headers:{'Content-Type':'application/json','X-WF-Action':'1','Cookie':cookie},body:JSON.stringify(body)}:{headers:{'Cookie':cookie}});assert.equal(r.status,200,await r.clone().text());if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return r.json();}
async function act(a){s=await request('/api/action',{revision:s?.revision||0,...a});ctx.test.set(c,s);return s;}
(async()=>{c=await request('/api/catalog');assert.equal(c.abilityOrder.length,163);
ctx.test.set(c,null);
const roads=ctx.test.encounterCollection(),gear=ctx.test.equipmentCollection();
assert.match(roads,new RegExp('All encounters · '+c.encounterOrder.length+' designs'));
assert.match(gear,new RegExp('All equipment · '+c.itemOrder.length+' designs'));
assert.equal((roads.match(/<article class="panel road /g)||[]).length,c.encounterOrder.length);
assert.equal((gear.match(/<article class="ability gear-card /g)||[]).length,c.itemOrder.length);
assert.match(roads,/Stone Steps/);assert.match(gear,/Springstep Boots/);
assert.doesNotMatch(roads+gear,/data-action=|undefined|Already owned/);
assert.match(roads,/class="encounter-art"/);assert.match(gear,/class="item-art"/);
await act({type:'new',seed:123});assert.match(ctx.test.collection(false),/163 designs/);assert.match(ctx.test.collection(true),/12 cards/);assert.match(ctx.test.rules(),/Immediate synergy/);
for(let i=0;i<3000&&s.phase!=='finished';i++){phases.add(s.phase);const html=ctx.test[s.phase]();assert.ok(html.length>100);assert.ok(!html.includes('undefined'));let a;
 switch(s.phase){case 'travel':{let id=s.roads.find(id=>c.encounters[id].kind==='combat'&&ctx.test.roadAvailable(c.encounters[id],'a'))||s.roads.find(id=>ctx.test.roadAvailable(c.encounters[id],'a')||ctx.test.roadAvailable(c.encounters[id],'b'));a=id?{type:'encounter',encounter:id,choice:ctx.test.roadAvailable(c.encounters[id],'a')?'a':'b'}:{type:'skip_road'};break;}
 case 'combat':{let t=s.combat.player;if(!t.played.length){const opening=s.combat.round===1?s.deck.filter(card=>c.abilities[card.ability].category==='stance'):[];assert.equal(s.combat.hand.length,Math.min(Math.max(s.combat.handSize||6,opening.length),s.deck.length-(s.combat.stances||[]).length-(s.combat.spentStances||[]).length));for(const card of opening)assert.ok(s.combat.hand.some(drawn=>drawn.id===card.id&&drawn.upgraded===card.upgraded),'missing opening stance '+card.id);assert.match(html,/Draw pile/);assert.match(html,/Discard pile/);assert.match(html,/data-action="undo"[^>]*disabled/);}let card=s.combat.hand.find(card=>{let b=ctx.test.actual(card);return ctx.test.cost(b,t)<=t.energy&&(b.targetRule==='fixed'||ctx.test.targets(b,t));});a={type:'end_round'};if(card){let b=ctx.test.actual(card),target='';if(b.targetRule!=='fixed'){let m=ctx.test.targets(b,t);target=['TL','TM','TR','ML','MM','MR','BL','BM','BR'].find((_,i)=>m&(1<<i));}a={type:'play',card:card.id,target};}break;}
 case 'reward':{const id=s.reward.kind==='learn'&&s.reward.offers.find(id=>ctx.test.faceAllowed(c.abilities[id].learnFace));a=id?{type:'reward',ability:id}:{type:'reward',choice:'skip'};break;}
 case 'shop':a={type:'shop',choice:'leave'};break;
 case 'mercy':a={type:'mercy',choice:'spare'};break;
 case 'aftermath':a={type:'continue'};break;default:throw Error(s.phase);}
 if(a.type==='play'&&!undoChecked){
  const before=s;await act(a);assert.match(ctx.test.combat(),/data-action="undo"[^>]*>↶ Undo/);
  assert.doesNotMatch(ctx.test.combat(),/data-action="undo"[^>]*disabled/);
  const resumed=await request('/api/state');assert.equal(resumed.revision,s.revision);
  await act({type:'undo'});assert.deepEqual({...s,revision:before.revision},before);undoChecked=true;
 }
 await act(a);
}assert.ok(undoChecked);assert.equal(s.phase,'finished');if(s.outcome==='Death'){assert.equal(s.vitality,0);assert.ok(s.log.length<50);}else assert.equal(s.log.length,49);assert.match(ctx.test.finished(),/Journey complete/);const resumed=await request('/api/state');assert.equal(resumed.revision,s.revision);// Start another isolated test journey with a shop on the first road.
let shopID;for(let seed=0;seed<100&&!shopID;seed++){await act({type:'new',seed});shopID=s.roads.find(id=>c.encounters[id].kind==='shop'&&ctx.test.roadAvailable(c.encounters[id],'a'));}
assert.ok(shopID);await act({type:'encounter',encounter:shopID,choice:'a'});assert.equal(s.phase,'shop');assert.match(ctx.test.shop(),/Techniques for sale/);assert.match(ctx.test.shop(),/Equipment for sale/);assert.ok(s.shop.item);phases.add('shop');const offer=s.shop.offers.find(id=>ctx.test.faceAllowed(c.abilities[id].learnFace));assert.ok(offer);await act({type:'shop',choice:'learn',ability:offer});assert.ok(s.shop.used.includes('learn:'+offer));assert.match(ctx.test.shop(),/Sold/);await act({type:'shop',choice:'leave'});assert.equal(s.phase,'aftermath');
console.log('Frontend render + real HTTP smoke passed. Phases:',[...phases,'finished'].join(', '));})().catch(e=>{console.error(e);process.exitCode=1;});

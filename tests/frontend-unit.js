// Offline tests of the combat calculation and forced-road rendering.
// Run: node tests/frontend-unit.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8');
const end = source.lastIndexOf('(async()=>{try{[catalog,state]');
const ctx = vm.createContext({ document: {querySelector(){return {}},addEventListener(){}}, console });
vm.runInContext(source.slice(0, end) + '\n globalThis.test={set(c,s){catalog=c;state=s;},travel,combat,cardHTML,actual,cost,effectiveAttack,effectiveDefense,roadAvailable};', ctx);
const t = ctx.test, zero = () => Array(9).fill(0);
const ability = {id:'tiger',name:'Tiger Prowl Stance',rarity:'common',category:'stance',cost:2,affinity:40,attack:zero(),defense:zero(),next:0,persistent:0,targetRule:'fixed',stanceSynergy:32,stanceAttack:40,stanceDefense:0,upgradeKind:'stance_attack',upgradeMask:16,flavor:'Maintain pressure.'};
const strike = {...ability,id:'wide',name:'Wide Attack',category:'strike',stanceSynergy:0,stanceAttack:0,attack:[0,0,0,2,0,2,0,0,0]};
const road = {id:'watch',name:'Village Watch',kind:'combat',chapter:'1',aLabel:'Fight',aCost:0,aFace:{},forcedFace:{max:3},aEffects:'gold:3',loss:'face:-1',vitality:13,roundLimit:4,opponent:'Watch captain',description:'Test your standing.'};
const c = {abilities:{tiger:ability,wide:strike},encounters:{watch:road,checkpoint:{...road,id:'checkpoint',chapter:'common',name:'Checkpoint'},shop:{...road,id:'shop',name:'Merchant',kind:'shop',forcedFace:{}}}};
const s = {chapter:1,chapterLength:16,step:0,face:3,gold:10,vitality:20,roads:['watch','checkpoint','shop']};
t.set(c,s);
assert(t.roadAvailable(road,'a'));
assert(t.roadAvailable(c.encounters.checkpoint,'a'));
assert(!t.roadAvailable(c.encounters.shop,'a'));
assert.match(t.travel(),/Forced challenge/);
assert.match(t.travel(),/Unavailable during a forced challenge/);
assert.doesNotMatch(t.travel(),/skip_road/);
s.face=5;
assert(t.roadAvailable(c.encounters.shop,'a'));
assert.doesNotMatch(t.travel(),/Unavailable during a forced challenge/);
const card={id:1,ability:'tiger',upgraded:true};
assert.equal(t.actual(card).stanceAttack,56);
const player={energy:4,attack:[0,0,0,2,0,0,0,0,0],defense:zero(),immediate:0,persistent:32,history:32,stanceSynergy:32,stanceAttack:40,stanceDefense:448,played:[]};
assert.equal(t.cost(strike,player),1); // Same zone in two active masks only discounts once.
assert.equal(t.effectiveAttack(player).join(','),'0,0,0,3,0,0,0,0,0');
assert.equal(t.effectiveDefense(player).join(','),'0,0,0,0,0,0,1,1,1');
s.combat={encounter:'watch',round:2,enemyVitality:13,player,enemy:{attack:zero(),defense:zero(),played:[]},stances:[card],draw:[card],discard:[],hand:[{id:2,ability:'wide'}]};
const html=t.combat();
assert.match(html,/Draw pile<\/span><strong>1/);
assert.match(html,/Discard pile<\/span><strong>0/);
assert.match(html,/Active stances/);
assert.match(html,/Combat synergy/);
// Combat-long bonuses share the same wrapping grid group as synergy/history.
const synergyLabels = html => {
    const group = html.split('<div class="grid-group combat-synergy">')[1]?.split('<p class="legend">')[0];
    assert.ok(group, 'combat synergy grid group must precede its legend');
    return [...group.matchAll(/<div class="grid-label">([^<]+)<\/div>/g)].map(m=>m[1]);
};
const baseLabels = ['Immediate','All round','Combat synergy','History only'];
const stanceLabels = [...baseLabels,'Attack bonus','Defense bonus'];
assert.deepEqual(synergyLabels(html),stanceLabels);
// A newly played stance is active before end round, while an undone stance isn't.
s.combat.stances=[];
player.played=[{card,cost:2}];
assert.deepEqual(synergyLabels(t.combat()),stanceLabels);
player.played=[];
const withoutStances=t.combat();
assert.deepEqual(synergyLabels(withoutStances),baseLabels);
assert.doesNotMatch(withoutStances,/Active stances/);
s.combat.stances=[card];
assert.match(html,/deal 3 · receive 0/);
assert.doesNotMatch(html,/undefined/);
assert.match(t.cardHTML(ability),/Combat-long/);
assert.match(t.cardHTML(ability),/Attack bonus/);
console.log('Offline frontend stance, forced-road and pile checks passed.');

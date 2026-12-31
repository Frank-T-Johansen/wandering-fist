// Offline tests of the combat calculation and forced-road rendering.
// Run: node tests/frontend-unit.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8');
const end = source.lastIndexOf('// Start the application.');
const dialogContent = {}, dialog = {opened:false,showModal(){this.opened=true;}}, listeners={};
const appElement={innerHTML:'',querySelector(){return null;}}, statsElement={}, errorElement={hidden:true};
const elements={'#app':appElement,'#stats':statsElement,'#error':errorElement,'#dialog-content':dialogContent,'#dialog':dialog};
const storage=new Map();
const ctx = vm.createContext({ localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}, document: {querySelector(selector){return elements[selector]||{};},querySelectorAll(){return [];},body:{classList:{add(){},remove(){},toggle(){}}},addEventListener(type,fn){listeners[type]=fn;}}, console });
vm.runInContext(source.slice(0, end) + '\n globalThis.test={set(c,s,version=""){catalog=c;state=s;catalogVersion=version;recovering=false;},getState(){return state;},loadGame,missingCatalogReferences,travel,combat,cardHTML,actual,cost,synergyPreview,pileEntries,pileHTML,grid,effectiveAttack,effectiveDefense,roadAvailable,equipment,shop,itemCard,render,send,synergyCounts,synergyZoneMatches,deckCombatTotals,collection,effects,finished,intro,stats,openScores,leaderboard,mercy,roadCard,journeyStatistics,timeline};', ctx);
const t = ctx.test, zero = () => Array(9).fill(0);
assert.equal(vm.runInContext("view",ctx),"home");
vm.runInContext("view='game';",ctx);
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
// Rain on the Stone Road is mandatory from 11 gold, independently of Face.
{
    const rain={...road,id:'rain_on_the_stone_road',name:'Rain on the Stone Road',forcedFace:{},forcedMinGold:11,fightType:'lethal'};
    const rainCatalog={...c,encounters:{...c.encounters,[rain.id]:rain}};
    const rainState={...s,roads:[rain.id,'shop']};
    t.set(rainCatalog,rainState);
    for(let face=0;face<=10;face++)for(const gold of [0,10,11,12,100]){
        rainState.face=face;rainState.gold=gold;
        assert(t.roadAvailable(rain,'a'));
        assert.equal(t.roadAvailable(rainCatalog.encounters.shop,'a'),gold<=10);
    }
    assert.match(t.roadCard(rain,true),/Forced challenge at 11 gold or more/);
    rainState.roads=['shop'];
    assert(t.roadAvailable(rainCatalog.encounters.shop,'a'));
}
t.set(c,s);
// Noncombat alternatives on combat cards: use the same inclusive boundaries
// as the backend, and do not display win/loss effects for the alternative.
{
    const bribe={...road,bLabel:'Bribe the officials',bCost:3,bFace:{max:3},bEffects:'face:-1;heal:1',bDescription:'The guards look the other way while you pass by.',bPoints:2,mercy:true,fightType:'duel'};
    const robbers={...road,id:'robbers',name:'Wayside Robbers',forcedFace:{},forcedMinGold:8,bLabel:'Share a meal with the bandits',bCost:0,bFace:{max:6},bMaxGold:2,bEffects:'heal:2',bPoints:1,fightType:'lethal'};
    const altCatalog={...c,encounters:{...c.encounters,watch:bribe,robbers}};
    const altState={...s,roads:['watch','robbers','shop']};
    t.set(altCatalog,altState);
    for(let face=0;face<=10;face++)for(let gold=0;gold<=4;gold++){
        altState.face=face;altState.gold=gold;
        assert.equal(t.roadAvailable(bribe,'b'),face<=3&&gold>=3);
        assert.equal(t.roadAvailable(robbers,'b'),face>=4&&face<7&&gold<3);
    }
    for(let face=0;face<=10;face++)for(let gold=0;gold<=10;gold++){
        altState.face=face;altState.gold=gold;
        assert.equal(t.roadAvailable(altCatalog.encounters.shop,'a'),face>3&&gold<8);
        assert.equal(t.roadAvailable(robbers,'a'),face>3||gold>=8);
    }
    altState.face=10;altState.gold=7;
    assert(t.roadAvailable(altCatalog.encounters.shop,'a'));
    altState.gold=8;
    assert(!t.roadAvailable(altCatalog.encounters.shop,'a'));
    assert.match(t.roadCard(robbers,true),/Forced challenge at 8 gold or more/);
    const bounty={...robbers,id:'bounty',forcedFace:{min:7},forcedMinGold:null};
    t.set({...altCatalog,encounters:{...altCatalog.encounters,bounty}},{...altState,face:7,gold:0,roads:['bounty','shop']});
    assert(!t.roadAvailable(altCatalog.encounters.shop,'a'));
    t.set(altCatalog,altState);
    altState.face=3;altState.gold=3;
    assert.match(t.travel(),/Bribe the officials · 3 gold/);
    const bribeHtml=t.roadCard(bribe).split('Bribe the officials')[1];
    assert.match(bribeHtml,/-1 Face · Recover 1 vitality/);
    assert.match(bribeHtml,/The guards look the other way while you pass by/);
    assert.match(t.roadCard(bribe,true),/The guards look the other way while you pass by/);
    assert.doesNotMatch(t.roadCard(bribe,true).split('Bribe the officials')[1],/Loss or draw:|Win:|Or spare the guards/);
    assert.doesNotMatch(bribeHtml,/Loss or draw:|Win:|Or spare the guards/);
    altState.face=6;altState.gold=2;
    const mealHtml=t.roadCard(robbers).split('Share a meal with the bandits')[1];
    assert.match(mealHtml,/Requires 2 gold or less/);
    assert.match(mealHtml,/Recover 2 vitality/);
    assert.doesNotMatch(mealHtml,/Loss or draw:|Win:|Knockout ends your journey/);
    altState.gold=3;
    assert.match(t.roadCard(robbers),/Locked · Requires 2 gold or less/);
    assert.match(t.roadCard(robbers),/data-choice="b"\s+disabled/);
    assert.match(t.roadCard(robbers,true),/Requires 2 gold or less/);
    assert.doesNotMatch(t.roadCard(robbers,true),/data-action=|Locked ·/);
    // Red Lantern's free meal has its own inclusive requirements.
    const lantern={...robbers,id:'lantern',name:'Red Lantern Ambush',bFace:{max:5},bMaxGold:5};
    const lanternState={...altState,roads:['lantern','shop']};
    t.set({...altCatalog,encounters:{...altCatalog.encounters,lantern}},lanternState);
    for(let face=0;face<=10;face++)for(let gold=0;gold<=8;gold++){
        lanternState.face=face;lanternState.gold=gold;
        assert.equal(t.roadAvailable(lantern,'b'),face<=5&&gold<=5);
    }
    lanternState.face=5;lanternState.gold=5;
    assert.match(t.roadCard(lantern),/Share a meal with the bandits · Free/);
    assert.match(t.roadCard(lantern),/Requires Face 5 or below/);
    assert.match(t.roadCard(lantern),/Requires 5 gold or less/);
    assert.doesNotMatch(t.roadCard(lantern),/data-choice="b"\s+disabled/);
    for(const [kind,tip] of [['practice','recover at least your starting vitality'],['duel','injuries carry forward'],['lethal','zero vitality ends your journey']]){
        const html=t.roadCard({...lantern,fightType:kind},true);
        assert.ok(html.includes('data-fight-kind="'+kind+'"'));
        assert.ok(html.includes(tip));
    }
    t.set(altCatalog,altState);
    altState.face=0;altState.gold=2;
    assert.match(t.roadCard(bribe),/Not enough gold/);
    altState.roads=['robbers','shop'];
    assert(t.roadAvailable(robbers,'b')); // No forced watch present.
    assert(!t.roadAvailable({...robbers,chapter:'final'},'b'));
    t.set(c,s);
}
const card={id:1,ability:'tiger',upgraded:true};
assert.equal(t.actual(card).stanceAttack,56);
const player={energy:4,attack:[0,0,0,2,0,0,0,0,0],defense:zero(),immediate:0,persistent:32,history:32,stanceSynergy:32,stanceAttack:40,stanceDefense:448,played:[]};
assert.equal(t.cost(strike,player),1); // Same zone in two active masks only discounts once.
assert.equal(t.effectiveAttack(player).join(','),'0,0,0,3,0,0,0,0,0');
assert.equal(t.effectiveDefense(player).join(','),'0,0,0,0,0,0,0,0,0');
s.combat={encounter:'watch',round:2,enemyVitality:13,player,enemy:{attack:zero(),defense:zero(),played:[]},stances:[card],drawCount:1,discardCount:0,hand:[{id:2,ability:'wide'}]};
const html=t.combat();
const fullPile=t.pileHTML('draw',{drawCount:3,drawContents:[{ability:'wide',upgraded:false,count:2},{ability:'tiger',upgraded:true,count:1}]});
assert.match(fullPile,/Wide Attack/);
assert.match(fullPile,/Tiger Prowl Stance \+/);
assert.match(fullPile,/×2/);
assert.match(fullPile,/×1/);
assert.doesNotMatch(fullPile,/undefined|data-action="play"/);
assert.match(fullPile,/random display order/);

assert.match(html,/Draw pile<\/span><strong>1/);
assert.match(html,/Discard pile<\/span><strong>0/);
assert.match(html,/Active stance/);
assert.match(html,/Combat synergy/);
// Combat-long bonuses share the same wrapping grid group as synergy/history.
const synergyLabels = html => {
    const group = html.split('<div class="grid-group combat-synergy">')[1]?.split('<p class="legend">')[0];
    assert.ok(group, 'combat synergy grid group must precede its legend');
    return [...group.matchAll(/<div class="grid-label">([^<]+)<\/div>/g)].map(m=>m[1]);
};
const baseLabels = ['Immediate','All round'];
const stanceLabels = [...baseLabels,'Combat synergy','Attack bonus','Defense bonus'];
assert.deepEqual(synergyLabels(html),stanceLabels);
// A newly played stance is active before end round, while an undone stance isn't.
s.combat.stances=[];
player.played=[{card,cost:2}];
assert.deepEqual(synergyLabels(t.combat()),stanceLabels);
player.played=[];
player.stanceSynergy=player.stanceAttack=player.stanceDefense=0;
const withoutStances=t.combat();
assert.deepEqual(synergyLabels(withoutStances),baseLabels);
assert.doesNotMatch(withoutStances,/Active stance/);
// A stance in the deck makes its combat synergy relevant before activation.
s.deck=[card,...s.combat.hand];
assert.deepEqual(synergyLabels(t.combat()),[...baseLabels,'Combat synergy']);
s.combat.stances=[card];player.stanceSynergy=32;player.stanceAttack=40;
assert.deepEqual(synergyLabels(t.combat()),[...baseLabels,'Combat synergy','Attack bonus']);
player.stanceAttack=0;player.stanceDefense=448;
assert.deepEqual(synergyLabels(t.combat()),[...baseLabels,'Combat synergy','Defense bonus']);
player.stanceAttack=40;
delete s.deck;
assert.match(html,/deal 3 · receive 0/);
assert.doesNotMatch(html,/undefined/);
assert.match(t.cardHTML(ability),/Combat-long/);
assert.match(t.cardHTML(ability),/Attack bonus/);
// Armor is part of the actual damage preview, not only an information grid.
player.armor=[0,0,0,0,0,0,1,0,1];
assert.equal(t.effectiveDefense(player).join(','),'0,0,0,0,0,0,1,0,1');
player.defense=[0,0,0,0,0,0,1,2,0];
assert.equal(t.effectiveDefense(player).join(','),'0,0,0,0,0,0,3,3,1');
player.defense[6]+=2;
assert.equal(t.effectiveDefense(player).join(','),'0,0,0,0,0,0,5,3,1'); // Bonus is once, not per technique.
player.defense=zero();
s.combat.armor=player.armor;
s.combat.maxEnergy=5;s.combat.regenEnergy=3;
const gearHTML=t.combat();
assert.match(gearHTML,/4\/5 energy/);
const roundBonuses=html=>html.match(/<div class="gear-bonuses combat-round-bonuses"[^>]*>(.*?)<\/div>/s)[1];
const roundValues=html=>[...roundBonuses(html).matchAll(/data-gear-icon="([^"]+)"[^>]*><span class="gear-value">([^<]+)<\/span>/g)].map(m=>[m[1],m[2]]);
assert.deepEqual(roundValues(gearHTML),[['hand','+6'],['regeneration','+3']]);
assert.match(roundBonuses(gearHTML),/title="Draw 6: Changes how many technique cards/);
assert.match(roundBonuses(gearHTML),/title="\+3 energy regeneration: [^"]*Next round: 5"/);
assert.equal((gearHTML.match(/combat-round-bonuses/g)||[]).length,1);
assert.match(gearHTML,/<div class="energy-status"><div class="energy">.*?<div class="gear-bonuses combat-round-bonuses"/s);
assert.doesNotMatch(gearHTML,/portrait-round-info|energy per round · Next round/);
s.combat.handSize=7;s.combat.roundHealing=1;s.combat.regenEnergy=4;
assert.deepEqual(roundValues(t.combat()),[['hand','+7'],['round','+1'],['regeneration','+4']]);
assert.match(roundBonuses(t.combat()),/title="\+1 vitality this round: Restores health at the start of every combat round/);
player.energy=0;
assert.match(roundBonuses(t.combat()),/Next round: 4"/);
player.energy=4;
delete s.combat.handSize;delete s.combat.roundHealing;s.combat.regenEnergy=3;
assert.deepEqual(synergyLabels(gearHTML),[...stanceLabels,'Gear armor']);
// The compact view retains all gameplay grids and controls, including card info.
assert.match(gearHTML,/class="combat-overview" id="combat-overview"><div class="combat-layout">/);
assert.match(gearHTML,/class="panel combat-status"/);
assert.match(gearHTML,/<details class="combat-help">/);
assert.match(gearHTML,/class="hand" data-round="2" role="region"/);
assert.match(gearHTML,/class="ability combat-card /);
assert.match(gearHTML,/data-action="card_details" data-card="2"/);
assert.match(gearHTML,/data-action="end_round"/);
assert.doesNotMatch(gearHTML,/class="flavor"|class="upgrade-info"/);
assert.match(t.cardHTML(strike),/class="flavor"/);
// Stable grid hooks select the actual technique grid, independent of locale.
const firstHandCard=t.cardHTML(strike,{compact:true});
assert.deepEqual([...firstHandCard.matchAll(/data-technique-grid="([^"]+)"/g)].map(m=>m[1]),['attack','defense','affinity','synergy']);

assert.match(t.cardHTML(strike),/class="upgrade-info"/);
assert.match(t.cardHTML(ability,{compact:true}),/Replaces stance/);
// Hybrid stances keep both bonus grids, with upgrade highlights restricted to
// the changed attack or defense mask and a single combat-long corner.
{
    const hybrid={...ability,id:'hybrid',name:'Black Tortoise Stance',cost:3,affinity:4,
        stanceSynergy:256,stanceAttack:32|256,stanceDefense:16|128|256,
        upgradeKind:'stance_attack',upgradeMask:128};
    const art=t.cardHTML(hybrid);
    assert.match(art,/Attack bonus/);
    assert.match(art,/Defense bonus/);
    assert.match(art,/Combat synergy/);
    assert.match(art,/Low right: persistent/);
    assert.equal((art.match(/upgrade-change upgrade-atk/g)||[]).length,1);
    assert.doesNotMatch(art,/upgrade-change upgrade-def/);
    const turn={attack:[0,0,0,0,3,2,0,0,0],defense:[0,0,2,0,1,3,0,0,1],
        armor:zero(),stanceAttack:hybrid.stanceAttack,stanceDefense:hybrid.stanceDefense};
    assert.deepEqual(Array.from(t.effectiveAttack(turn)),[0,0,0,0,3,3,0,0,0]);
    assert.deepEqual(Array.from(t.effectiveDefense(turn)),[0,0,2,0,2,3,0,0,2]);
}

assert.match(t.cardHTML(ability,{compact:true}),/Opening hand/);
assert.match(t.cardHTML(ability),/always in your opening hand/);
assert.doesNotMatch(t.cardHTML(strike,{compact:true}),/Opening hand/);
const dynamic={...strike,id:'target',targetRule:'synergy_history',targetAmount:3};
assert.match(t.cardHTML(dynamic,{compact:true}),/Prior synergy target: \+3 attack/);
assert.match(t.cardHTML({...dynamic,targetRule:'choose_mask',targetMask:1},{compact:true}),/Choose one of TL: \+3 attack/);
// Discovery is independent of the history mask, cookie, and tutorial skip.
{
    c.abilities.target=dynamic;
    const historyCard={id:3,ability:'target'};
    const ordinaryHand=s.combat.hand;
    s.deck=[card,...ordinaryHand,historyCard];
    const historyGrid=()=>synergyLabels(t.combat()).includes('History only');
    assert(!historyGrid(),'acquired but not yet drawn');
    player.history=0;
    s.combat.hand=[...ordinaryHand,historyCard];
    assert(historyGrid(),'reveal even with no available target');
    assert.match(t.combat(),/data-tutorial-history/);
    assert.doesNotMatch(t.combat(),/data-grid-help="history" data-grid-active/);
    assert.equal(storage.get('wandering-fist-history-discovered'),'1');
    s.combat.hand=ordinaryHand;
    assert(historyGrid(),'remain visible after play or discard');
    s.combat={...s.combat,round:1};
    assert(historyGrid(),'remain visible in a new fight');
    s.deck=[card,...ordinaryHand];
    assert(!historyGrid(),'hide after forgetting last eligible technique');
    s.deck.push(historyCard);
    assert(historyGrid(),'a previously learned mechanic stays discovered');
    player.history=32;
    delete s.deck;
    delete c.abilities.target;
}

// Info remains actionable even when the card cannot be played.
player.energy=0;
const noEnergy=t.combat();
assert.match(noEnergy,/data-action="play" data-card="2" disabled/);
assert.match(noEnergy,/data-action="card_details" data-card="2"/);
listeners.click({target:{closest(){return {dataset:{action:'card_details',card:'2'}};}}});
assert.ok(dialog.opened);
assert.match(dialogContent.innerHTML,/Wide Attack/);
assert.match(dialogContent.innerHTML,/Maintain pressure/);
assert.match(dialogContent.innerHTML,/class="upgrade-info"/);
assert.doesNotMatch(dialogContent.innerHTML,/combat-card|data-action="play"/);
player.energy=4;
s.combat.last={round:1,enemyDamage:3,playerDamage:2,playerVitality:18,enemyVitality:13};
assert.match(t.combat(),/Last round: dealt 3 · received 2/);
s.combat.last=null;
const boots={id:'boots',name:'Test Boots',slot:'boots',rarity:'common',price:7,armor:[0,0,0,0,0,0,0,1,0],travelHeal:1,maxEnergy:1,regenEnergy:0,openingSynergy:128,description:'A test item.'};
c.items={boots};s.equipped={boots:'boots'};s.inventory=['boots'];s.phase='travel';s.combat=null;
assert.match(t.equipment(),/Test Boots/);
assert.match(t.equipment(),/Maximum energy<\/small><strong>5/);
assert.match(t.equipment(),/Travel healing<\/small><strong>\+1/);
// The equipped slots and Other equipment are disjoint, including after a swap.
function otherEquipment(html){
    assert.match(html,/>Other equipment<\/h2>/);
    assert.doesNotMatch(html,/>Owned equipment<\/h2>/);
    return html.split('>Other equipment</h2>')[1];
}
let gearPage=t.equipment();
assert.equal((gearPage.match(/<h3>Test Boots<\/h3>/g)||[]).length,1);
assert.match(otherEquipment(gearPage),/No unequipped equipment/);
assert.doesNotMatch(otherEquipment(gearPage),/Test Boots|data-action="equip"|data-tutorial-equip/);
c.items.spare_boots={...boots,id:'spare_boots',name:'Spare Boots',maxEnergy:0};
s.inventory=['boots','spare_boots'];
gearPage=t.equipment();
assert.match(otherEquipment(gearPage),/Spare Boots/);
assert.doesNotMatch(otherEquipment(gearPage),/Test Boots|equipped-mark/);
assert.match(otherEquipment(gearPage),/data-action="equip" data-item="spare_boots" data-tutorial-equip="true"[^>]*>Equip<\/button>/);
// Only the newest unequipped item is marked, not every spare or an equipped item.
c.items.spare_boots_2={...boots,id:'spare_boots_2',name:'New Boots'};
s.inventory.push('spare_boots_2');
const several=t.equipment();
assert.equal((several.match(/data-tutorial-equip=/g)||[]).length,1);
assert.match(several,/data-action="equip" data-item="spare_boots_2" data-tutorial-equip="true"/);
s.inventory.pop();delete c.items.spare_boots_2;
s.equipped={boots:'spare_boots'};
gearPage=t.equipment();
assert.match(otherEquipment(gearPage),/Test Boots/);
assert.doesNotMatch(otherEquipment(gearPage),/Spare Boots/);
assert.equal((gearPage.match(/<h3>Spare Boots<\/h3>/g)||[]).length,1);
assert.match(gearPage,/Maximum energy<\/small><strong>4/);
s.phase='combat';
assert.match(otherEquipment(t.equipment()),/data-action="equip" data-item="boots" disabled>Equip/);
assert.doesNotMatch(t.equipment(),/data-tutorial-equip/);
s.phase='travel';s.inventory=[];s.equipped={};
assert.match(otherEquipment(t.equipment()),/No items yet/);
s.inventory=['boots'];s.equipped={boots:'boots'};
delete c.items.spare_boots;

// Equipped gear summaries use starting totals, not carried spares or
// depleted combat armor. Each grid is included independently.
{
    const chest={...boots,id:'summary_chest',name:'Summary Chest',slot:'chest',armor:[1,0,0,0,0,0,0,2,0],openingSynergy:128,renewing:true,cursed:true,vulnerability:[0,0,0,0,0,2,0,0,0]};
    const helmet={...boots,id:'summary_helmet',name:'Summary Helmet',slot:'helmet',armor:zero(),openingSynergy:1};
    const gloves={...boots,id:'summary_gloves',name:'Summary Gloves',slot:'gloves',armor:[0,0,0,2,0,0,0,0,0],openingSynergy:0};
    const spare={...boots,id:'summary_spare',name:'Summary Spare',armor:Array(9).fill(9),openingSynergy:511};
    const fixture={...c,items:{boots,[chest.id]:chest,[helmet.id]:helmet,[gloves.id]:gloves,[spare.id]:spare}};
    const run={...s,inventory:Object.keys(fixture.items),equipped:{},refinedItems:['boots',chest.id,spare.id]};
    t.set(fixture,run);
    const overview=()=>t.equipment().split('<div class="gear-slots">')[0];
    const matrix=(label)=>overview().split('aria-label="'+label+' grid">')[1]?.split('</div>')[0];
    assert.doesNotMatch(overview(),/equipment-summary-grids|Armor grid|Synergies grid|Vulnerability grid/);
    run.equipped={gloves:gloves.id};
    assert.match(matrix('Armor'),/title="Middle left: 2"/);
    assert.equal(matrix('Synergies'),undefined);
    run.equipped={helmet:helmet.id};
    assert.equal(matrix('Armor'),undefined);
    assert.match(matrix('Synergies'),/title="High left: persistent"/);
    run.equipped={boots:'boots',chest:chest.id,helmet:helmet.id};
    const armor=matrix('Armor'),synergy=matrix('Synergies');
    assert.equal((armor.match(/class="cell/g)||[]).length,9);
    assert.equal((armor.match(/class="cell def"/g)||[]).length,2);
    assert.match(armor,/title="High left: 2"/);
    assert.match(armor,/title="Low center: 4"/);
    assert.equal((synergy.match(/class="cell/g)||[]).length,9);
    assert.equal((synergy.match(/class="cell syn"/g)||[]).length,2);
    assert.match(synergy,/title="High left: persistent"/);
    assert.match(synergy,/title="Low center: persistent"/);
    assert.match(matrix('Vulnerability'),/title="Middle right: 2"/);
    for(const [label,help] of [['Armor','Combined starting armor from equipment'],['Synergies','Combined first-round synergies from equipment'],['Vulnerability','Combined vulnerabilities from equipment']]){
        assert.ok(overview().includes('<span class="gear-term" title="'+help+'" tabindex="0" role="button" aria-haspopup="dialog">'+label+'</span>'),label);
    }
    run.phase='combat';run.combat={player:{armor:zero()}};
    assert.equal(matrix('Armor'),armor);
    assert.equal(matrix('Synergies'),synergy);
    run.phase='travel';run.combat=null;run.equipped={boots:spare.id};
    assert.match(matrix('Armor'),/title="High left: 10"/);
    assert.equal((matrix('Synergies').match(/class="cell syn"/g)||[]).length,9);
    run.inventory=run.inventory.filter(id=>id!==spare.id);
    assert.doesNotMatch(overview(),/equipment-summary-grids/,'non-owned items cannot contribute');
    t.set(c,s);
}

// Equipment bonus icons retain both the old label and its explanation.
{
    const allBonuses={...boots,cursed:true,renewing:true,maxVitality:-3,maxEnergy:1,regenEnergy:1,handSize:-1,travelHeal:1,roundHeal:1,openingSynergy:1,vulnerability:[1,0,0,0,0,0,0,0,0]};
    for(const html of [t.itemCard(allBonuses),t.itemCard(allBonuses,'',false,true)]){
        const row=html.match(/<div class="gear-bonuses"[^>]*>(.*?)<\/div>/s)[1];
        const tokens=[...row.matchAll(/<span class="gear-term gear-bonus( curse-penalty)?" data-gear-icon="([^"]+)" data-no-translate title="([^"]+)" aria-label="([^"]+)" tabindex="0" role="button" aria-haspopup="dialog">/g)];
        assert.deepEqual(tokens.map(m=>m[2]),['renewing','vitality','energy','regeneration','hand','travel','round']);
        for(const [key,label,message,value] of [
            ['renewing','Renewing armor','never wears out',null],
            ['vitality','-3 maximum vitality','does not heal you','-3'],
            ['energy','+1 max energy','Unspent energy carries','+1'],
            ['regeneration','+1 energy regeneration','including the first','+1'],
            ['hand','-1 card per round','technique cards you draw','-1'],
            ['travel','+1 travel healing','next encounter','+1'],
            ['round','+1 healing per combat round','start of every combat round','+1'],
        ]){
            const token=tokens.find(m=>m[2]===key);
            assert.ok(token,key+' needs accessible icon help');
            assert.equal(token[4],label);
            assert.ok(token[3].startsWith(label+': ')&&token[3].includes(message),label);
            assert.equal(Boolean(token[1]),Boolean(value?.startsWith('-')));
            const contents=row.slice(token.index+token[0].length);
            if(value!==null)assert.ok(contents.startsWith('<span class="gear-value">'+value+'</span>'),key);
            const glyph=value===null?contents:contents.slice(contents.indexOf('</span>')+7);
            assert.ok(glyph.startsWith(key==='vitality'?'<img class="gear-glyph gear-heart" src="/art/ui/heart.webp"':'<svg class="gear-glyph"'),key);
            if(key==='energy')assert.match(glyph,/\bviewBox="0 0 24 24"[^>]*><circle cx="12" cy="12" r="9"\/><circle cx="12" cy="12" r="2.8" fill="currentColor" stroke="none"\/><\/svg>/);
            if(key==='regeneration')assert.match(glyph,/<path d="M13.5 1.5 3.7 13h6.5/);
        }
        assert.equal(row.replace(/<[^>]+>/g,''),'-3+1+1-1+1+1','visible amounts only, not old bonus text');
        assert.doesNotMatch(row,/data-gear-icon="opening"/);
        assert.equal((html.match(/>Opening synergy<\/span>/g)||[]).length,1,'opening synergy grid remains, no duplicate line');
        for(const [label,message] of [['Armor','without spending energy'],['Opening synergy','first round only'],['Cursed','never equipped automatically'],['Vulnerability','only if damage gets through']]){
            const tag=[...html.matchAll(/<span class="gear-term" title="([^"]+)" tabindex="0" role="button" aria-haspopup="dialog">([^<]+)<\/span>/g)].find(m=>m[2]===label);
            assert.ok(tag&&tag[1].includes(message),label);
        }
    }
    assert.match(t.itemCard(boots),/data-gear-icon="wear" data-no-translate title="Wear-out armor: If you take damage in a square[^"]+Other equipment bonuses still work\."/);
    assert.match(t.itemCard(allBonuses,'',true),/title="You are wearing this item and its bonuses apply\."[^>]*>Equipped/);
    const noBonuses={...allBonuses,cursed:false,renewing:false,maxVitality:0,maxEnergy:0,regenEnergy:0,handSize:0,travelHeal:0,roundHeal:0,openingSynergy:0,vulnerability:zero()};
    assert.deepEqual(Array.from(t.itemCard(noBonuses).matchAll(/data-gear-icon="([^"]+)"/g),m=>m[1]),['wear']);
    for(const label of ['Maximum vitality','Maximum energy','Energy regenerated','Cards per round','Travel healing','Combat round healing']){
        assert.ok(t.equipment().includes('>'+label+'</small>'),label);
    }
}

// The cursed tutorial is independent of the ordinary occupied-slot hint.
// Even an empty slot can have a cursed item waiting in Other equipment.
{
    const curse={...boots,id:'curse_boots',name:'Cursed Boots',cursed:true,vulnerability:[1,0,0,0,0,0,0,0,0]};
    const latest={...curse,id:'curse_helmet',name:'Cursed Helmet',slot:'helmet'};
    c.items.curse_boots=curse;c.items.curse_helmet=latest;
    s.inventory=['curse_boots'];s.equipped={};
    let html=t.equipment();
    assert.match(html,/data-action="equip" data-item="curse_boots" data-tutorial-equip-cursed="true"[^>]*>Equip/);
    assert.doesNotMatch(html,/data-tutorial-equip="true"|Equip manually|Encounter only ·/);
    assert.match(html,/Extra damage only on unblocked hits/);
    assert.match(t.itemCard(curse,'',false,true),/reference-price"><span class="gear-term"[^>]*>Encounter only<\/span>/);
    s.inventory=['boots','curse_boots'];s.equipped={boots:'boots'};
    html=t.equipment();
    assert.match(html,/data-item="curse_boots" data-tutorial-equip-cursed="true"/);
    assert.doesNotMatch(html,/data-tutorial-equip="true"/);
    s.inventory.push('curse_helmet');
    html=t.equipment();
    assert.equal((html.match(/data-tutorial-equip-cursed=/g)||[]).length,1);
    assert.match(html,/data-item="curse_helmet" data-tutorial-equip-cursed="true"/);
    s.equipped.helmet='curse_helmet';
    assert.match(t.equipment(),/data-item="curse_boots" data-tutorial-equip-cursed="true"/);
    s.equipped.boots='curse_boots';
    assert.doesNotMatch(t.equipment(),/data-tutorial-equip-cursed/);
    assert.match(t.equipment(),/data-item="boots" data-tutorial-equip="true"/);
    s.equipped={boots:'boots'};s.phase='combat';s.combat={};
    assert.doesNotMatch(t.equipment(),/data-tutorial-equip-cursed/);
    assert.match(t.equipment(),/data-action="equip" data-item="curse_helmet" disabled/);
    s.phase='travel';s.combat=null;s.inventory=['boots'];s.equipped={boots:'boots'};
    delete c.items.curse_boots;delete c.items.curse_helmet;
    console.log('Cursed equipment tutorial targets, combat lock and compact card passed.');
}

s.deck=[];s.shop={profile:'roadside',item:'boots',offers:[],used:[]};s.phase='shop';s.inventory=[];
assert.match(t.shop(),/Equipment for sale/);
assert.match(t.shop(),/data-choice="item" data-item="boots"/);
// Armor refinement preview must match the first occupied zone, not the
// largest armor value or every occupied zone. Keep the base catalogue intact.
{
    const vest={...boots,id:'vest',name:'Breathing Vest',slot:'chest',armor:[0,0,0,0,1,0,0,0,0]};
    const headband={...boots,id:'headband',name:'Woven Headband',slot:'helmet',armor:[0,1,0,0,0,0,0,0,0]};
    const pants={...boots,id:'pants',name:'Reed Weave Trousers',slot:'pants',armor:[0,0,0,0,0,0,2,0,3]};
    const unarmored={...boots,id:'unarmored',name:'Unarmored Gloves',slot:'gloves',armor:zero()};
    const catalogue={...c,items:{...c.items,vest,headband,pants,unarmored}};
    const owned={...s,face:3,gold:10,deck:[{id:1,ability:'wide',upgraded:false}],shop:{profile:'town',item:'boots',offers:[],used:[]},
        inventory:['vest','headband','pants','unarmored'],equipped:{chest:'vest',helmet:'headband',pants:'pants'},refinedItems:[]};
    t.set(catalogue,owned);
    const gearCard=(id,html=t.shop())=>html.split('<article class="ability gear-card').find(card=>card.includes('data-choice="refine_item" data-item="'+id+'"'));
    let html=t.shop();
    assert.doesNotMatch(html,/data-choice="trade_item"|Trade ·/);
    assert.match(html,/<h2 class="combat-toolbar">Sell or improve equipment<\/h2>/);
    assert.match(gearCard('unarmored',html),/data-choice="trade_training" data-item="unarmored" >Exchange for a technique upgrade/);
    assert.doesNotMatch(html,/Exchange for a lesson/);
    assert.doesNotMatch(gearCard('vest',html),/data-choice="trade_training"/);
    const beforeExchangePrompt=JSON.stringify(owned);
    listeners.click({target:{closest(sel){return sel==='button'?{dataset:{action:'gear_service_prompt',choice:'trade_training',item:'unarmored'}}:null;}}});
    assert.match(dialogContent.innerHTML,/The selected equipment will be permanently removed\. You may choose one technique to upgrade without spending gold\./);
    assert.match(dialogContent.innerHTML,/data-action="shop" data-choice="trade_training" data-item="unarmored"/);
    assert.equal(JSON.stringify(owned),beforeExchangePrompt,'confirmation alone does not exchange equipment');
    assert.match(gearCard('vest',html),/Armor upgrade · Middle center: <strong>1 → 2<\/strong>/);
    assert.match(gearCard('headband',html),/Armor upgrade · High center: <strong>1 → 2<\/strong>/);
    assert.match(gearCard('pants',html),/Armor upgrade · Low left: <strong>2 → 3<\/strong>/);
    assert.doesNotMatch(gearCard('pants',html),/Armor upgrade · Low right:/);
    // Exactly one changed cell, showing the actual value before hover
    // and the improved value using the same renderer as techniques.
    for(const [id,zone,before,after] of [['vest','Middle center',1,2],['headband','High center',1,2],['pants','Low left',2,3]]){
        const cardHTML=gearCard(id,html);
        assert.equal((cardHTML.match(/upgrade-change upgrade-def/g)||[]).length,1,id);
        assert(cardHTML.includes('class="cell def upgrade-change upgrade-def" title="'+zone+': '+before+' → '+after+'"><span class="upgrade-before">'+before+'</span><span class="upgrade-after">'+after+'</span>'),id);
        assert.match(cardHTML,/class="upgrade-preview-trigger" data-ui="upgrade-preview" aria-pressed="false"/);
        assert.match(cardHTML,/class="secondary upgrade-confirm[^"]*"[^>]*data-choice="refine_item"/);
    }
    assert.match(gearCard('pants',html),/class="cell def" title="Low right: 3" aria-label="Low right 3">3/);
    assert.doesNotMatch(gearCard('unarmored',html),/upgrade-change|upgrade-preview-trigger/);
    assert.doesNotMatch(t.itemCard(vest),/upgrade-change|upgrade-preview-trigger/);
    assert.doesNotMatch(t.itemCard(vest,'',false,true,true),/upgrade-change|upgrade-preview-trigger/);
    const css=fs.readFileSync(path.join(__dirname,'../web/style.css'),'utf8');
    assert.match(css,/\.ability:has\(\.upgrade-preview-trigger:hover,\.upgrade-confirm:hover:not\(:disabled\)\)/);
    assert.match(gearCard('vest',html),/data-choice="refine_item" data-item="vest" data-tutorial-refine="true" >Upgrade armor · 6 gold/);
    assert.match(gearCard('unarmored',html),/data-choice="refine_item" data-item="unarmored" disabled>No armor to upgrade/);
    assert.doesNotMatch(gearCard('unarmored',html),/Armor upgrade|data-tutorial-refine/);
    assert.match(html,/data-action="shop" data-choice="leave"/);
    owned.face=6; owned.gold=5;
    assert.match(gearCard('vest'),/data-choice="refine_item" data-item="vest" data-tutorial-refine="true" >Upgrade armor · 5 gold/);
    owned.gold=4;
    assert.match(gearCard('vest'),/data-choice="refine_item" data-item="vest" data-tutorial-refine="true" disabled>Upgrade armor · 5 gold/);
    assert.match(gearCard('vest'),/Middle center: <strong>1 → 2/);
    assert.match(gearCard('vest'),/data-ui="upgrade-preview" aria-pressed="false"/);
    owned.gold=10;owned.refinedItems=['vest'];owned.shop.used=['refine_item'];
    assert.match(gearCard('vest'),/Breathing Vest \+/);
    assert.match(gearCard('vest'),/aria-label="Middle center 2">2/);
    assert.match(gearCard('vest'),/Upgraded · Middle center: <strong>1 → 2/);
    assert.match(gearCard('vest'),/disabled>Armor already upgraded/);
    assert.doesNotMatch(gearCard('vest'),/upgrade-change|upgrade-preview-trigger/);
    assert.match(gearCard('headband'),/disabled>Upgrade used this visit/);
    assert.match(gearCard('headband'),/data-ui="upgrade-preview" aria-pressed="false"/);
    assert.doesNotMatch(t.shop(),/data-tutorial-refine/);
    assert.deepEqual(vest.armor,[0,0,0,0,1,0,0,0,0]);
    owned.shop.used=[];owned.shop.profile='capital';
    assert.doesNotMatch(t.shop(),/data-choice="trade_item"|Trade ·/);
    assert.match(t.shop(),/<h2 class="combat-toolbar">Sell or improve equipment<\/h2>/);
    assert.match(gearCard('headband'),/data-tutorial-refine="true" >Upgrade armor · 5 gold/);
    assert.doesNotMatch(gearCard('vest'),/data-tutorial-refine/);
    owned.shop.profile='roadside';
    assert.match(t.shop(),/<h2 class="combat-toolbar">Sell equipment<\/h2>/);
    assert.doesNotMatch(t.shop(),/Sell or improve equipment/);
    assert.match(t.shop(),/data-choice="sell" data-item="vest"/);
    assert.doesNotMatch(t.shop(),/data-choice="trade_item"|Trade ·/);
    assert.match(t.shop(),/data-choice="item" data-item="boots"/);
    assert.doesNotMatch(t.shop(),/data-choice="trade_training"/);
    assert.doesNotMatch(t.shop(),/Armor upgrade|refine_item|data-tutorial-refine|upgrade-change|upgrade-preview-trigger/);
    t.set(c,s);
}
// Counts include duplicate copies, upgrades, and union of overlapping masks.
c.abilities.wide={...strike,next:8,persistent:8,upgradeKind:'next',upgradeMask:128};
c.abilityOrder=['tiger','wide'];s.deck=[card,{id:2,ability:'wide',upgraded:true},{id:3,ability:'wide'}];
const counts=t.synergyCounts(s.deck.map(t.actual));
assert.equal(counts.used.join(','),'0,0,0,3,0,3,0,0,0');
assert.equal(counts.given.join(','),'0,0,0,2,0,1,0,1,0');
assert.match(t.collection(true),/Synergy overview · 3 cards/);
assert.match(t.collection(true),/Synergies used/);
assert.match(t.collection(true),/Synergies given/);
assert.match(t.collection(false),/Synergy overview · 2 designs/);
assert.match(t.collection(true),/<div class="deck-summary-panels"><section class="panel deck-synergies"><h3>Synergy overview[^]*?<\/section><section class="panel deck-synergies"><h3>Deck combat totals/);
assert.doesNotMatch(t.collection(false),/deck-summary-panels/);
assert.match(t.collection(true),/Total attack/);
assert.match(t.collection(true),/Total defense/);
assert.doesNotMatch(t.collection(false),/Deck combat totals|deck-synergy-filter/);
assert.match(t.collection(true),/data-zone="3" aria-pressed="false"[^>]*>3<\/button>/);
assert.match(t.collection(true),/data-zone="7" aria-pressed="false"[^>]*>1<\/button>/);
vm.runInContext("filter.synergyZone=7",ctx);
assert.match(t.collection(true),/data-zone="7" aria-pressed="true"/);
assert.match(t.collection(true),/1 shown/);
assert.match(t.collection(true),/Synergy overview · 3 cards/);
assert.doesNotMatch(t.collection(true),/Tiger Prowl Stance/);
assert.match(t.collection(false),/2 shown/);
vm.runInContext("filter.synergyZone=0",ctx);
assert.match(t.collection(true),/No matching cards/);
vm.runInContext("filter.synergyZone=5",ctx);
assert.match(t.collection(true),/3 shown/);
vm.runInContext("filter.q='Tiger'",ctx);
assert.match(t.collection(true),/1 shown/);
vm.runInContext("filter.q='';filter.synergyZone=-1",ctx);
// Exercise the click handler without making any API calls or re-rendering
// the outer view (preserving the user's scroll position).
{
    const savedView=vm.runInContext("view",ctx);
    const replacements=[];
    ctx.document.createElement=()=>({innerHTML:'',querySelector(id){return {id};}});
    for(const id of ['#collection-items','#collection-count','#deck-synergy-filter']){
        elements[id]={replaceWith(node){replacements.push(node.id);},querySelector(){return {focus(){}};}};
    }
    vm.runInContext("view='deck'",ctx);
    const clickZone=zone=>listeners.click({target:{closest(){return {dataset:{action:'deck_synergy_filter',zone:String(zone)}};}}});
    clickZone(7);assert.equal(vm.runInContext("filter.synergyZone",ctx),7);
    clickZone(7);assert.equal(vm.runInContext("filter.synergyZone",ctx),-1);
    clickZone(3);clickZone(-1);assert.equal(vm.runInContext("filter.synergyZone",ctx),-1);
    assert.equal(replacements.length,12);
    for(const id of ['#collection-items','#collection-count','#deck-synergy-filter'])delete elements[id];
    delete ctx.document.createElement;
    vm.runInContext("view="+JSON.stringify(savedView),ctx);
}
const totals=t.deckCombatTotals([
    ...s.deck.map(t.actual),
    {...strike,attack:zero(),defense:[1,0,0,0,0,0,0,0,0],targetRule:'choose_mask',targetAmount:4},
    {...strike,attack:zero(),defense:zero(),targetRule:'synergy_history',targetAmount:6},
    {...strike,upgradeKind:'attack',upgradeCell:4,upgradeAmount:1,attack:[0,0,0,0,3,0,0,0,0]},
]);
assert.equal(totals.attack.join(','),'0,0,0,4,3,4,0,0,0');
assert.equal(totals.defense.join(','),'1,0,0,0,0,0,0,0,0');
assert.equal(totals.flexibleAttack,10);
const fixedRoad={...road,kind:'training',aEffects:'learn_named:wide',aFace:{min:9}};
assert.match(t.roadCard(fixedRoad,true),/data-action="preview_reward" data-ability="wide"/);
assert.match(t.roadCard(fixedRoad),/Locked · Requires Face 9\+/);
assert.match(t.roadCard(fixedRoad),/data-action="preview_reward" data-ability="wide"\s*>/);
assert.doesNotMatch(t.roadCard({...fixedRoad,aEffects:'learn:common:3'},true),/preview_reward/);
// Fixed lessons must look like an explicit preview, not a second claim action.
assert.match(t.roadCard(fixedRoad),/data-action="preview_reward" data-ability="wide"\s*>Preview Wide Attack<\/button>/);
const multi={...road,aEffects:'learn_named:wide',bLabel:'Learn another technique',bEffects:'learn_named:tiger',loss:'learn_named:tiger'};
for(const reference of [false,true]){
    const html=t.roadCard(multi,reference);
    assert.equal((html.match(/data-action="preview_reward"/g)||[]).length,3);
    assert.match(html,/data-ability="wide"\s*>Preview Wide Attack</);
    assert.equal((html.match(/data-ability="tiger"\s*>Preview Tiger Prowl Stance</g)||[]).length,2);
}
const tutorialState={...s,mode:'tutorial',tutorialLearn:'wide',roads:[road.id]};
t.set(c,tutorialState);
assert.match(t.roadCard({...road,aEffects:'learn:common:3'}),/data-ability="wide"\s*>Preview Wide Attack</);
assert.doesNotMatch(t.roadCard({...road,aEffects:'learn:common:3'},true),/preview_reward/);
t.set(c,s);

const beforeFixed=JSON.stringify(s);
listeners.click({target:{closest(){return {dataset:{action:'preview_reward',ability:'wide'}};}}});
assert.match(dialogContent.innerHTML,/Reward preview/);
assert.match(dialogContent.innerHTML,/Wide Attack/);
assert.match(dialogContent.innerHTML,/card-grids/);
assert.doesNotMatch(dialogContent.innerHTML,/data-action=/);
assert.equal(JSON.stringify(s),beforeFixed);
console.log('Deck synergy filter, full deck totals, and read-only fixed reward previews passed.');
assert.match(t.effects('learn:rare:3'),/1 rare, 1 uncommon, 1 common/);
assert.match(t.effects('learn:uncommon:3'),/1 uncommon, 2 common/);
assert.match(t.effects('learn:common:3'),/3 common techniques/);
assert.equal(t.effects('learn:common:2:stance'),'Choose 1 of 2 common stances');
assert.equal(t.effects('learn:uncommon:2:stance'),'Choose 1 of 2 stances (1 uncommon, 1 common)');
assert.equal(t.effects('learn:rare:2:stance'),'Choose 1 of 2 stances (1 rare, 1 uncommon)');
// Tags describe themes, not combat mechanics; use the same text in rewards
// and reference catalogues, and don't occupy height on compact hand cards.
{
    const tagged={...c,abilities:{tiger:{...ability,tags:['balance','power']},wide:{...c.abilities.wide,tags:['palm','counter']}}};
    t.set(tagged,s);
    assert.match(t.cardHTML(tagged.abilities.wide),/Technique tags">Palm · Counter/);
    assert.doesNotMatch(t.cardHTML(tagged.abilities.wide,{compact:true}),/Technique tags/);
    assert.match(t.cardHTML(t.actual(s.deck[1])),/Palm · Counter/);
    assert.match(t.effects('learn:common:3:footwork|kick|sweep'),/3 common techniques · Footwork or Kicks & knees or Sweeps/);
    assert.match(t.effects('replace:rare:3:palm'),/1 rare, 1 uncommon, 1 common\) · Palm · optionally forget/);
    const steps={...road,kind:'training',aEffects:'learn:common:3:footwork|kick|sweep'};
    assert.match(t.roadCard(steps,true),/Footwork or Kicks &amp; knees or Sweeps/);
    const initial=t.collection(false);
    assert.match(initial,/id="tag" aria-label="tags"/);
    assert.match(initial,/value="palm"/);
    vm.runInContext("filter.tag='palm'",ctx);
    assert.match(t.collection(false),/1 shown/);
    assert.doesNotMatch(t.collection(false),/Tiger Prowl Stance/);
    assert.match(t.collection(true),/2 shown/);
    vm.runInContext("filter.tag='all';filter.q='counter'",ctx);
    assert.match(t.collection(false),/1 shown/);
    vm.runInContext("filter.q=''",ctx);
    t.set(c,s);
}

c.items.trousers={...boots,id:'trousers',slot:'pants',handSize:1,maxEnergy:0,travelHeal:0};
s.equipped.pants='trousers';s.inventory=['boots','trousers'];
assert.match(t.equipment(),/Cards per round<\/small><strong>7/);
assert.match(t.equipment(),/\+1 card per round/);
s.equipped={boots:'boots'};s.inventory=['boots'];
// A successful event action must render the aftermath even without a fight result.
async function testEncounterCompletion(){
    const gift={id:'gift_of_breath',name:'The Hermit’s Breathing Lesson',kind:'event',chapter:'1',aLabel:'Accept the public humiliation',aCost:0,aFace:{min:2},aEffects:'face:-2;item:breathing_vest',bLabel:'Decline and continue',bCost:0,bEffects:'',description:'A lesson in humility.'};
    c.encounters[gift.id]=gift;
    c.items.breathing_vest={...boots,id:'breathing_vest',name:'Breathing Vest',slot:'chest',maxEnergy:0,travelHeal:0,regenEnergy:1};
    const roadState={...s,phase:'travel',revision:1,face:3,step:0,deck:[card],inventory:[],equipped:{},roads:[gift.id],log:[],messages:[]};
    const resolved={...roadState,revision:2,phase:'aftermath',face:1,roads:[],encounter:gift.id,
        inventory:['breathing_vest'],equipped:{chest:'breathing_vest'},
        log:[{name:gift.name,outcome:gift.aLabel}],messages:['Gold +5','Learned Slip Left','Face -2','Received Breathing Vest'],encounterMessages:['Face -2','Received Breathing Vest']};
    const nextRoad={...resolved,revision:3,phase:'travel',step:1,roads:['shop']};
    let calls=0;
    ctx.fetch=async (url,opts)=>{
        assert.equal(url,'/api/action');
        const req=JSON.parse(opts.body);
        const expected=[{type:'encounter',revision:1,encounter:gift.id,choice:'a'},{type:'continue',revision:2}][calls];
        assert.deepEqual(req,expected);
        const result=[resolved,nextRoad][calls++];
        return {ok:true,json:async()=>result};
    };
    t.set(c,roadState);t.render();
    assert.match(appElement.innerHTML,/Accept the public humiliation/);
    await t.send('encounter',{encounter:gift.id,choice:'a'});
    assert.equal(errorElement.hidden,true,errorElement.textContent);
    assert.match(appElement.innerHTML,/Encounter resolved/);
    assert.match(appElement.innerHTML,/<p class="encounter-messages">Face -2 · Received Breathing Vest<\/p>/);
    assert.doesNotMatch(appElement.innerHTML.split('<details class="log">')[0],/Gold \+5|Learned Slip Left/);
    assert.match(appElement.innerHTML.split('<details class="log">')[1],/Learned Slip Left/);
    assert.match(appElement.innerHTML,/data-action="continue"/);
    assert.doesNotMatch(appElement.innerHTML,/class="last-round"/);
    const nav=view=>listeners.click({target:{closest(){return {dataset:{view}};}}});
    const clickAction=type=>listeners.click({target:{closest(){return {dataset:{action:type}};}}});
    const savedAftermath=JSON.stringify(t.getState());
    nav('home');
    assert.match(appElement.innerHTML,/class="home-screen"/);
    assert.match(appElement.innerHTML,/data-action="resume_journey"/);
    assert.match(appElement.innerHTML,/Continue your journey/);
    assert.match(appElement.innerHTML,/data-action="new_prompt"/);
    assert.equal(statsElement.innerHTML,'');
    assert.doesNotMatch(appElement.innerHTML,/Journey log/);
    assert.equal(JSON.stringify(t.getState()),savedAftermath);
    const artURL=appElement.innerHTML.match(/src="(\/art\/ui\/journey\.webp\?v=[a-f0-9]{64})"/)[1];
    assert.equal(artURL.split('=')[1],require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname,'../web/art/ui/journey.webp'))).digest('hex'));
    clickAction('new_prompt');
    assert.match(dialogContent.innerHTML,/This replaces the current saved journey/);
    assert.match(dialogContent.innerHTML,/data-action="new_confirm"/);
    assert.equal(calls,1,'opening confirmation is not a POST');
    dialog.opened=false;
    clickAction('resume_journey');
    assert.match(appElement.innerHTML,/Continue travelling/);
    assert.equal(JSON.stringify(t.getState()),savedAftermath);
    assert.equal(calls,1,'home and resume are not POST requests');
    // No-save title screen and completed runs must offer different actions.
    t.set(c,null);nav('home');
    assert.match(appElement.innerHTML,/Begin your journey/);
    assert.match(appElement.innerHTML,/data-action="new"/);
    assert.match(appElement.innerHTML,/<details class="seed-options">/);
    assert.doesNotMatch(appElement.innerHTML,/data-action="resume_journey"/);
    t.set(c,{...resolved,phase:'finished'});nav('home');
    assert.match(appElement.innerHTML,/See journey result/);
    assert.match(appElement.innerHTML,/data-action="new_prompt"/);
    t.set(c,resolved);nav('game');
    console.log('Title screen, versioned art, begin/resume/result, hidden stats and safe navigation passed.');

    nav('deck');assert.match(appElement.innerHTML,/My deck/);
    nav('game');assert.match(appElement.innerHTML,/Continue travelling/);
    // The saved aftermath must also render directly after a browser reload.
    t.set(c,resolved);t.render();
    assert.match(appElement.innerHTML,/Continue travelling/);
    clickAction('continue');
    await new Promise(setImmediate);
    assert.equal(errorElement.hidden,true,errorElement.textContent);
    assert.match(appElement.innerHTML,/Encounter 2 of 16/);
    assert.match(statsElement.innerHTML,/<small>Progress<\/small><strong>2\/49/);
    assert.equal(calls,2);
    // About is the rightmost navigation tab, accessible without modifying a save.
    const index=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
    assert.match(index,/data-view="about" class="nav">About<\/button><select id="layout-select"/);
    assert.doesNotMatch(index, /data-view="(?:catalog|encounter-catalog|equipment-catalog)"/);
    const saved=JSON.stringify(nextRoad);
    nav('about');
    assert.match(appElement.innerHTML,/The Wandering Fist/);
    assert.match(appElement.innerHTML,/GNU General Public License v3\.0/);
    assert.match(appElement.innerHTML,/href="https:\/\/github\.com\/Frank-T-Johansen\/wandering-fist" target="_blank" rel="noopener noreferrer"/);
    assert.match(appElement.innerHTML,/AI was used extensively/);
    assert.match(appElement.innerHTML,/The game code is licensed under the/);
    assert.match(appElement.innerHTML,/illustrations, landscape artwork and original soundtrack were generated with AI/);
    assert.match(appElement.innerHTML,/dedicated to the public domain through CC0 1\.0/);
    assert.match(appElement.innerHTML,/href="https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/"/);
    assert.match(appElement.innerHTML,/blob\/main\/ASSETS\.md/);
    assert.match(appElement.innerHTML,/Server access logs may include IP addresses/);
    assert.match(appElement.innerHTML,/Submitting a high score is optional/);
    assert.match(appElement.innerHTML,/href="https:\/\/github\.com\/Frank-T-Johansen\/wandering-fist\/issues"/);
    assert.match(appElement.innerHTML,/href="https:\/\/github\.com\/Frank-T-Johansen\/wandering-fist\/pulls"/);
    for(const id of ['catalog','encounter-catalog','equipment-catalog']){
        assert.match(appElement.innerHTML,new RegExp('data-view="'+id+'"'));
    }
    c.encounterOrder=Object.keys(c.encounters);
    c.itemOrder=Object.keys(c.items);
    c.artwork={abilities:{wide:'/art/abilities/wide.webp?v='+'a'.repeat(64)},items:{boots:'/art/items/boots.webp?v='+'a'.repeat(64)},encounters:{watch:'/art/encounters/watch.webp?v='+'a'.repeat(64)}};
    nav('catalog');
    assert.match(appElement.innerHTML,/All techniques · 2 designs/);
    assert.match(appElement.innerHTML,/class="ability-art"/);
    assert.match(appElement.innerHTML,/data-view="catalog" class="nav active" aria-current="page"/);
    nav('encounter-catalog');
    assert.match(appElement.innerHTML,/All encounters · 4 designs/);
    assert.match(appElement.innerHTML,/class="encounter-art"/);
    assert.match(appElement.innerHTML,/Forced challenge at Face 3 or below/);
    assert.match(appElement.innerHTML,/Requires Face 2\+/);
    assert.match(appElement.innerHTML,/Accept the public humiliation · Free/);
    assert.match(appElement.innerHTML,/Breathing Vest/);
    assert.doesNotMatch(appElement.innerHTML,/Already owned|data-action="(?!preview_reward")|Unavailable during a forced challenge|face-req locked/);
    assert.match(appElement.innerHTML,/data-action="preview_reward" data-item="breathing_vest"/);
    const beforePreview=JSON.stringify(t.getState());
    listeners.click({target:{closest(){return {dataset:{action:'preview_reward',item:'breathing_vest'}};}}});
    assert.match(dialogContent.innerHTML,/Reward preview/);
    assert.match(dialogContent.innerHTML,/Breathing Vest/);
    assert.match(dialogContent.innerHTML,/Energy|energy/);
    assert.doesNotMatch(dialogContent.innerHTML,/data-action=/);
    assert.equal(JSON.stringify(t.getState()),beforePreview);
    assert.match(dialogContent.innerHTML,/Offered equipment/);
    assert.match(dialogContent.innerHTML,/Currently worn in that slot/);
    assert.match(dialogContent.innerHTML,/Already owned/);
    assert.equal((dialogContent.innerHTML.match(/<h3>Breathing Vest<\/h3>/g)||[]).length,2);
    const [baseOffered,baseCurrent]=dialogContent.innerHTML.split('<h4>Currently worn in that slot</h4>');
    assert.doesNotMatch(baseOffered,/class="equipped-mark"/);
    assert.match(baseCurrent,/class="equipped-mark"/);
    // Compare against the actual refined copy in the matching slot, never
    // against a different slot or a base-only copy of the equipped item.
    const previewGear=()=>listeners.click({target:{closest(){return {dataset:{action:'preview_reward',item:'breathing_vest'}};}}});
    const previousState=t.getState();
    c.items.comparison_vest={...c.items.breathing_vest,id:'comparison_vest',name:'Comparison Vest',armor:[0,0,0,0,3,0,0,0,0]};
    const wearing={...previousState,inventory:['comparison_vest','boots'],equipped:{chest:'comparison_vest',boots:'boots'},refinedItems:['comparison_vest']};
    t.set(c,wearing);
    const beforeWearing=JSON.stringify(wearing);
    previewGear();
    const [offered,current]=dialogContent.innerHTML.split('<h4>Currently worn in that slot</h4>');
    assert.match(offered,/<h3>Breathing Vest<\/h3>/);
    assert.doesNotMatch(offered,/Comparison Vest|Already owned|Middle center: 4/);
    assert.match(current,/<h3>Comparison Vest \+<\/h3>/);
    assert.match(current,/Middle center: 4/);
    assert.match(current,/class="equipped-mark"/);
    assert.doesNotMatch(offered,/class="equipped-mark"/);
    assert.doesNotMatch(current,/Test Boots|data-action=/);
    assert.equal(JSON.stringify(wearing),beforeWearing);
    assert.equal(c.items.comparison_vest.armor[4],3);
    t.set(c,{...wearing,equipped:{boots:'boots'}});
    previewGear();
    assert.match(dialogContent.innerHTML,/<h3>Breathing Vest<\/h3>/);
    assert.doesNotMatch(dialogContent.innerHTML,/Currently worn in that slot|reward-comparison|Empty slot|Comparison Vest|Test Boots/);
    t.set(c,null);
    previewGear();
    assert.match(dialogContent.innerHTML,/<h3>Breathing Vest<\/h3>/);
    assert.doesNotMatch(dialogContent.innerHTML,/Currently worn in that slot|reward-comparison|Empty slot/);
    t.set(c,previousState);
    delete c.items.comparison_vest;
    nav('equipment-catalog');
    assert.match(appElement.innerHTML,/All equipment · 3 designs/);
    assert.match(appElement.innerHTML,/class="item-art"/);
    assert.match(appElement.innerHTML,/Test Boots/);
    assert.match(appElement.innerHTML,/Breathing Vest/);
    assert.match(appElement.innerHTML,/7 gold/);
    assert.doesNotMatch(appElement.innerHTML,/data-action=|equipped-mark/);
    // Catalogues render without any current game and filters do not affect its save.
    t.set(c,null);
    nav('encounter-catalog');
    assert.match(appElement.innerHTML,/All encounters · 4 designs/);
    vm.runInContext("filter.chapter='common';render()",ctx);
    assert.match(appElement.innerHTML,/1 shown/);
    assert.match(appElement.innerHTML,/<h3>Checkpoint<\/h3>/);
    assert.doesNotMatch(appElement.innerHTML,/<h3>Village Watch<\/h3>/);
    vm.runInContext("filter.category='shop';render()",ctx);
    assert.match(appElement.innerHTML,/No matching encounters/);
    nav('equipment-catalog');
    assert.match(appElement.innerHTML,/3 shown/);
    vm.runInContext("filter.category='boots';filter.q='test';render()",ctx);
    assert.match(appElement.innerHTML,/1 shown/);
    assert.match(appElement.innerHTML,/<h3>Test Boots<\/h3>/);
    assert.doesNotMatch(appElement.innerHTML,/<h3>Breathing Vest<\/h3>/);
    // The curse filter is independent of rarity, slot and search, and uses
    // the catalogue flag instead of looking for a word in a description.
    c.items.curse_fixture={...c.items.breathing_vest,id:'curse_fixture',name:'Hollow Cuirass',rarity:'rare',cursed:true,openingSynergy:1,description:'A hollow shell.'};
    c.itemOrder.push('curse_fixture');
    nav('equipment-catalog');
    assert.match(appElement.innerHTML,/All equipment · 4 designs/);
    assert.match(appElement.innerHTML,/4 shown/);
    assert.match(appElement.innerHTML,/<select id="curse" aria-label="Curse status"><option value="all" selected>All equipment<\/option><option value="cursed">Cursed<\/option><option value="ordinary">Not cursed<\/option>/);
    // Exercise the actual change listener and partial replacement of the list.
    let updated='';
    const replacements=[];
    ctx.document.createElement=()=>({innerHTML:'',querySelector(id){updated=this.innerHTML;return {id};}});
    for(const id of ['#collection-items','#collection-count'])elements[id]={replaceWith(node){replacements.push(node.id);}};
    const change=(id,value)=>listeners.change({target:{id,value}});
    change('curse','cursed');
    assert.match(updated,/1 shown/);
    assert.match(updated,/<h3>Hollow Cuirass<\/h3>/);
    assert.doesNotMatch(updated,/<h3>Test Boots<\/h3>/);
    assert.match(updated,/<option value="cursed" selected>Cursed<\/option>/);
    change('category','boots');
    assert.match(updated,/No matching equipment/);
    change('category','chest');
    assert.match(updated,/1 shown/);
    change('rarity','common');
    assert.match(updated,/0 shown/);
    change('rarity','rare');
    assert.match(updated,/1 shown/);
    change('curse','ordinary');
    assert.doesNotMatch(updated,/<h3>Hollow Cuirass<\/h3>/);
    change('category','all');
    change('rarity','all');
    assert.match(updated,/3 shown/);
    assert.equal(replacements.length,16);
    assert.equal(t.getState(),null);
    delete ctx.document.createElement;
    for(const id of ['#collection-items','#collection-count'])delete elements[id];
    nav('about');nav('equipment-catalog');
    assert.match(appElement.innerHTML,/4 shown/);
    assert.match(appElement.innerHTML,/<option value="all" selected>All equipment<\/option>/);
    // A text search also intersects with the selected curse status.
    vm.runInContext("filter.curse='cursed';filter.q='Hollow';render()",ctx);
    assert.match(appElement.innerHTML,/1 shown/);
    t.set(c,nextRoad);
    const beforeCurseFilter=JSON.stringify(t.getState());
    vm.runInContext("filter.curse='ordinary';render()",ctx);
    assert.match(appElement.innerHTML,/0 shown/);
    assert.equal(JSON.stringify(t.getState()),beforeCurseFilter);
    delete c.items.curse_fixture;
    c.itemOrder.pop();
    t.set(c,null);
    nav('about');
    assert.match(appElement.innerHTML,/GNU General Public License v3\.0/);
    nav('catalog');
    assert.match(appElement.innerHTML,/2 shown/);
    t.set(c,nextRoad);
    delete c.artwork;
    nav('help');
    assert.match(appElement.innerHTML,/All stance cards in your deck appear in the opening hand/);
    assert.match(appElement.innerHTML,/if you own more stances than your hand-size limit, the opening hand expands/);
    // Rules are a complete, read-only reference, including the current stance and gear systems.
    const rulesHTML=appElement.innerHTML;
    for(const section of ['journey','round','cards','synergy','stances','gear','damage','rewards']){
        assert.equal((rulesHTML.match(new RegExp('id="rules-'+section+'"','g'))||[]).length,1);
        assert.match(rulesHTML,new RegExp('href="#rules-'+section+'"'));
    }
    for(const term of ['Maximum energy','Energy regeneration','Travel healing','Combat round healing','Opening synergy','Wear-out armor','Renewing armor','Only one stance can be active','History only','Face 0–3','Face 7–10','Face 6 or higher','knockout-only','min(4, 2 + 3) = 4','Focus Wraps','Breathing Vest','eight cards','Hand size','Practice Trousers','Flowing Form Wraps','one rare, one uncommon and one common']){
        assert.ok(rulesHTML.toLowerCase().includes(term.toLowerCase()),'Missing rules detail: '+term);
    }
    assert.doesNotMatch(rulesHTML,/undefined/);
    nav('game');
    assert.match(appElement.innerHTML,/Encounter 2 of 16/);
    assert.equal(JSON.stringify(nextRoad),saved);
    assert.equal(calls,2);
    // Both aftermath and reward use the same summary, with or without a fight.
    const fight={round:2,enemyDamage:4,playerDamage:1,playerVitality:19,enemyVitality:0};
    const battleResult={...resolved,encounter:'watch',lastFight:fight};
    t.set(c,battleResult);t.render();
    assert.match(appElement.innerHTML,/Round 2 resolved:/);
    assert.match(appElement.innerHTML,/dealt 4 and received 1 damage/);
    for(const lastFight of [undefined,fight]){
        t.set(c,{...battleResult,phase:'reward',reward:{kind:'learn',offers:['wide']},lastFight});t.render();
        assert.match(appElement.innerHTML,/Learn technique/);
        assert.match(appElement.innerHTML,/Decline reward/);
        assert.equal(appElement.innerHTML.includes('Round 2 resolved:'),!!lastFight);
    }
    // Older completed fights remain readable but must not be presented as full totals.
    t.set(c,battleResult);t.render();
    assert.match(appElement.innerHTML,/Last round only — full combat totals are unavailable/);
    assert.doesNotMatch(appElement.innerHTML,/class="fight-summary"/);
    // Reproduce the four-round screenshot: the last round alone was 6/1,
    // but the complete fight cost 9 vitality and defeated a 13 HP opponent.
    const complete={round:4,enemyDamage:6,playerDamage:1,playerVitality:11,enemyVitality:0,
        summary:{outcome:'Victory',playerStartVitality:20,enemyStartVitality:13,
            playerVitalityLost:9,enemyVitalityLost:13,playerOverkill:0,enemyOverkill:0}};
    const healed={...complete,playerVitality:13,summary:{...complete.summary,playerHealing:2}};
    t.set(c,{...battleResult,vitality:13,lastFight:healed});t.render();
    assert.match(appElement.innerHTML,/Equipment restored 2 vitality during combat/);
    assert.match(appElement.innerHTML,/Damage received counts all vitality lost/);
    const full={...battleResult,vitality:11,lastFight:complete};
    for(const phase of ['reward','aftermath','finished']){
        t.set(c,{...full,phase,deck:[card],reward:{kind:'learn',offers:['wide']},outcome:'Victory'});
        t.render();
        const html=appElement.innerHTML;
        assert.match(html,/class="fight-summary"/);
        assert.match(html,/>Victory<\/h3>/);
        assert.match(html,/Combat completed in 4 rounds/);
        assert.match(html,/Your vitality<\/small><strong>20 → 11/);
        assert.match(html,/Opponent vitality<\/small><strong>13 → 0/);
        assert.match(html,/Damage dealt \(vitality lost\)<\/small><strong>13/);
        assert.match(html,/Damage received \(vitality lost\)<\/small><strong>9/);
        assert.match(html,/<summary>Final round details<\/summary>/);
        assert.match(html,/Round 4 resolved:<\/strong> you dealt 6 and received 1 damage/);
        assert.doesNotMatch(html,/Excess damage beyond zero|Current vitality after recovery|undefined/);
    }
    // Actual vitality lost is distinct from both overkill and later recovery.
    const knockout={round:1,enemyDamage:18,playerDamage:7,playerVitality:0,enemyVitality:0,
        summary:{outcome:'Draw',playerStartVitality:4,enemyStartVitality:13,
            playerVitalityLost:4,enemyVitalityLost:13,playerOverkill:3,enemyOverkill:5}};
    t.set(c,{...full,phase:'aftermath',vitality:6,lastFight:knockout});
    t.render();
    assert.match(appElement.innerHTML,/Combat completed in 1 round<\/span>/);
    assert.match(appElement.innerHTML,/Your vitality<\/small><strong>4 → 0/);
    assert.match(appElement.innerHTML,/Damage received \(vitality lost\)<\/small><strong>4/);
    assert.match(appElement.innerHTML,/Excess damage beyond zero \(not vitality lost\): dealt 5 · received 3/);
    assert.match(appElement.innerHTML,/Current vitality after recovery and encounter effects: <strong>6\/20<\/strong> \(\+6 since combat ended\)/);
    t.set(c,{...full,phase:'aftermath',lastFight:null});
    t.render();
    assert.doesNotMatch(appElement.innerHTML,/fight-summary|Final round details/);
    t.set(c,null);
    nav('help');assert.match(appElement.innerHTML,/Rules of The Wandering Fist/);
    nav('about');
    assert.match(appElement.innerHTML,/AI-assisted development/);
    nav('game');
    assert.match(appElement.innerHTML,/Begin your journey/);
    assert.equal(calls,2);
}
// Regression: an already-open tab encounters a technique added by a deployment.
async function testCatalogueRefresh(){
    vm.runInContext("view='game';",ctx);
    const steps={...road,id:'stone_steps',name:'Stone Steps',kind:'training',
        aLabel:'Practice on the stairs',aEffects:'learn:common:3',aFace:{},forcedFace:{},
        bLabel:'Rest at the summit',bCost:0,bEffects:'heal:4'};
    const old={...c,encounters:{...c.encounters,stone_steps:steps}};
    const newTechnique={...strike,id:'left_ridge_hand',name:'Left Ridge Hand'};
    const fresh={...old,abilities:{...old.abilities,left_ridge_hand:newTechnique},
        abilityOrder:[...old.abilityOrder,newTechnique.id]};
    const before={...s,phase:'travel',revision:10,face:3,roads:[steps.id],deck:[card],
        inventory:[],equipped:{},shop:null,combat:null,log:[],messages:[]};
    const after={...before,phase:'reward',revision:11,encounter:steps.id,roads:[],
        reward:{kind:'learn',offers:['left_ridge_hand','wide']}};
    const done={...after,revision:12,phase:'aftermath',reward:null};
    const resp=(body,version='',status=200)=>({ok:status<400,status,
        headers:{get:name=>name==='X-WF-Catalog-Version'?version:null},json:async()=>body});
    const choose=()=>t.send('encounter',{encounter:steps.id,choice:'a'});
    function expectReward(name='Left Ridge Hand'){
        assert.equal(errorElement.hidden,true,errorElement.textContent);
        assert.ok(appElement.innerHTML.includes(name));
        assert.match(appElement.innerHTML,/Learn technique/);
        assert.match(appElement.innerHTML,/Decline reward/);
    }
    // The newly added technique triggers a single catalogue refresh, not a
    // repeated encounter action. The next action uses the accepted revision.
    let calls=[];
    ctx.fetch=async(url,opts)=>{
        assert.equal(opts.cache,'no-store');
        calls.push(url);
        if(url==='/api/catalog')return resp(fresh,'new');
        const req=JSON.parse(opts.body);
        assert.equal(opts.method,'POST');
        if(calls.length===1){
            assert.deepEqual(req,{type:'encounter',revision:10,encounter:steps.id,choice:'a'});
            return resp(after,'new');
        }
        assert.deepEqual(req,{type:'reward',revision:11,choice:'skip'});
        return resp(done,'new');
    };
    t.set(old,before,'old');t.render();
    assert.match(appElement.innerHTML,/Practice on the stairs/);
    await choose();expectReward();
    assert.equal(t.getState().revision,11);
    assert.deepEqual(calls,['/api/action','/api/catalog']);
    await t.send('reward',{choice:'skip'});
    assert.equal(errorElement.hidden,true,errorElement.textContent);
    assert.match(appElement.innerHTML,/Continue travelling/);
    assert.deepEqual(calls,['/api/action','/api/catalog','/api/action']);

    // Even when all IDs are known, changed card values must be refreshed.
    const rebalanced={...fresh,abilities:{...fresh.abilities,wide:{...fresh.abilities.wide,name:'Rebalanced Wide Attack'}}};
    const known={...after,reward:{kind:'learn',offers:['wide']}};
    calls=[];
    ctx.fetch=async(url)=>{calls.push(url);return url==='/api/action'?resp(known,'new'):resp(rebalanced,'new');};
    t.set(old,before,'old');await choose();expectReward('Rebalanced Wide Attack');
    assert.deepEqual(calls,['/api/action','/api/catalog']);

    // Older servers without the header still recover from missing IDs.
    calls=[];
    ctx.fetch=async(url)=>{calls.push(url);return url==='/api/action'?resp(after):resp(fresh);};
    t.set(old,before);await choose();expectReward();
    assert.deepEqual(calls,['/api/action','/api/catalog']);

    // A failed refresh keeps the accepted save and blocks further actions.
    // Reloading is GET-only, so the encounter cannot be charged twice.
    calls=[];
    ctx.fetch=async(url)=>{calls.push(url);return url==='/api/action'?resp(after,'new'):resp({error:'Unavailable'},'new',503);};
    t.set(old,before,'old');await choose();
    assert.equal(t.getState().revision,11);
    assert.match(errorElement.textContent,/Your action was saved/);
    assert.match(appElement.innerHTML,/Reload saved journey/);
    await choose();
    assert.deepEqual(calls,['/api/action','/api/catalog']);
    ctx.fetch=async(url)=>{calls.push(url);return url==='/api/state'?resp(after,'new'):resp(fresh,'new');};
    await t.loadGame();expectReward();
    assert.deepEqual(calls,['/api/action','/api/catalog','/api/state','/api/catalog']);

    // A second deployment between the action and catalogue GET is handled
    // by pairing the newer catalogue with the latest saved state.
    calls=[];
    ctx.fetch=async(url)=>{
        calls.push(url);
        return url==='/api/action'?resp(after,'middle'):url==='/api/catalog'?resp(fresh,'new'):resp(after,'new');
    };
    t.set(old,before,'old');await choose();expectReward();
    assert.deepEqual(calls,['/api/action','/api/catalog','/api/state']);

    // A stale revision (e.g. another tab) also reloads the matching catalogue.
    calls=[];
    ctx.fetch=async(url)=>{
        calls.push(url);
        return url==='/api/action'?resp({error:'Game changed'},'new',409):url==='/api/state'?resp(after,'new'):resp(fresh,'new');
    };
    t.set(old,before,'old');await choose();
    assert.match(appElement.innerHTML,/Left Ridge Hand/);
    assert.match(errorElement.textContent,/Game changed/);
    assert.deepEqual(calls,['/api/action','/api/state','/api/catalog']);

    // Unknown references elsewhere in a journey cannot crash their views.
    const missing=t.missingCatalogReferences({...before,inventory:['new_boots'],
        shop:{offers:['new_shop_card'],item:'new_hat'},
        combat:{hand:[{ability:'new_hand_card'}],enemy:{played:[{card:{ability:'new_enemy_card'}}]}}},old);
    assert.deepEqual([...missing].sort(),['abilities:new_shop_card','items:new_hat','items:new_boots','abilities:new_hand_card','abilities:new_enemy_card'].sort());
    console.log('Catalogue refresh, Stone Steps reward, accepted-action recovery, version changes and stale revisions passed.');
}
// Optional artwork retains the card's normal contents and layout.
function testArtwork(){
    const v='a'.repeat(64);
    c.artwork={abilities:{wide:'/art/abilities/wide.webp?v='+v},items:{boots:'/art/items/boots.webp?v='+v},encounters:{watch:'/art/encounters/watch.webp?v='+v}};
    t.set(c,s);
    assert.match(t.cardHTML(strike,{compact:true}),/has-art"><img class="ability-art"[^>]+aria-hidden="true"[^>]*><div class="card-top">/);
    assert.match(t.cardHTML(strike),/class="card-grids"/);
    assert.doesNotMatch(t.cardHTML(ability),/ability-art/);
    assert.match(t.itemCard(boots),/<img class="item-art"[^>]*><div class="gear-grids">/);
    const roadHTML=t.travel();
    assert.match(roadHTML,/<h3>Village Watch<\/h3><div class="road-scene has-scene-art"><img class="encounter-art"/);
    assert.equal((roadHTML.match(/class="encounter-art"/g)||[]).length,1);
    c.artwork.abilities.wide='https://example.com/unsafe.webp';
    assert.doesNotMatch(t.cardHTML(strike),/ability-art/);
    delete c.artwork;
    console.log('Optional frameless technique, gear and encounter artwork checks passed.');
}
// Theme switching must never send a game action, re-render the current
// combat, or depend on the catalogue being loaded successfully.
function testThemes(){
    const stored=new Map(), button={id:'theme-toggle',disabled:false,dataset:{}};
    const root={dataset:{theme:'dark'}}, page={innerHTML:'Current hand'};
    const meta={content:'only light',setAttribute(name,value){assert.equal(name,'content');this.content=value;}};
    const clickHandlers={};
    const document={
        documentElement:root,
        querySelector(sel){return sel==='#theme-toggle'?button:sel==='#app'?page:sel==='meta[name="color-scheme"]'?meta:{};},
        addEventListener(type,handler){clickHandlers[type]=handler;}
    };
    const localStorage={
        getItem(key){return stored.get(key)??null;},
        setItem(key,value){stored.set(key,value);}
    };
    const sandbox=vm.createContext({document,localStorage,fetch(){throw new Error('Theme must not access the API');}});
    vm.runInContext(source.slice(0,end)+'\n globalThis.themeTest={readTheme,setTheme,lock(){busy=true;recovering=true;}};',sandbox);
    const theme=sandbox.themeTest, key='wandering-fist-theme';
    const click=()=>clickHandlers.click({target:{closest(){return button;}}});
    assert.equal(theme.readTheme(),'light');
    theme.setTheme(theme.readTheme());
    assert.equal(button.textContent,'Dark mode');
    assert.equal(meta.content,'only light');
    click();
    assert.equal(root.dataset.theme,'dark');
    assert.equal(button.textContent,'Light mode');
    assert.equal(meta.content,'only dark');
    assert.equal(stored.get(key),'dark');
    assert.equal(theme.readTheme(),'dark');
    root.dataset.theme='light';
    theme.setTheme(theme.readTheme());
    assert.equal(root.dataset.theme,'dark');
    theme.lock();
    click();
    assert.equal(root.dataset.theme,'light');
    assert.equal(stored.get(key),'light');
    assert.equal(meta.content,'only light');
    assert.equal(page.innerHTML,'Current hand');
    stored.set(key,'invalid');
    assert.equal(theme.readTheme(),'light');
    sandbox.localStorage={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
    assert.equal(theme.readTheme(),'light');
    click();
    assert.equal(root.dataset.theme,'dark');
    assert.equal(page.innerHTML,'Current hand');
    const index=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
    const css=fs.readFileSync(path.join(__dirname,'../web/style.css'),'utf8');
    assert.match(index,/<html lang="en" data-theme="light" data-instance="production">/);
    assert.match(index,/<meta name="color-scheme" content="only light">[\s\S]*<link rel="stylesheet"/);
    assert.match(css,/:root\s*\{[^}]*color-scheme:only dark/);
    assert.match(css,/:root\[data-theme="light"\]\s*\{[^}]*color-scheme:only light/);
    assert.match(index,/<button type="button" id="theme-toggle"[^>]*>Dark mode<\/button>/);
    assert.match(source,/setTheme\(readTheme\(\)\);\s*loadGame\(\);/);
    assert.match(css,/:root\[data-theme="light"\]\s*\{[^}]*--art-filter:none/);
    assert.match(css,/:root\s*\{[^}]*--art-filter:invert\(1\)/);
    assert.match(css,/\.ability-art\{[^}]*filter:var\(--art-filter\)/);
    assert.match(css,/\.item-art,\.encounter-art\{[^}]*filter:var\(--art-filter\)/);
    assert.match(css,/\.road\{background:var\(--card-surface\)/);
    assert.match(css,/\.ability\{[^}]*background:var\(--card-surface\)/);
    // Upgraded defense and armor values retain their semantic blue palette.
    assert.match(css,/\.ability \.upgrade-change\.upgrade-def\s*\{outline-color:var\(--defense-upgrade-line\)\}/);
    assert.match(css,/\.ability \.upgrade-change\.upgrade-def \.upgrade-after\s*\{color:var\(--defense-upgrade-ink\);background:var\(--defense-upgrade-bg\)\}/);
    // Check the foreground and composited grid colors against the darkest
    // parchment endpoint and the actual dark card surface.
    const tokens=rule=>Object.fromEntries([...rule.matchAll(/(--[\w-]+):([^;\n}]+)/g)].map(m=>[m[1],m[2].trim()]));
    const dark=tokens(css.match(/:root\s*\{([^}]+)\}/)[1]);
    const light={...dark,...tokens(css.match(/:root\[data-theme="light"\]\s*\{([^}]+)\}/)[1])};
    const rgba=hex=>{
        let h=hex.slice(1);
        if(h.length===3||h.length===4)h=[...h].map(c=>c+c).join('');
        if(h.length===6)h+='ff';
        assert.match(h,/^[0-9a-f]{8}$/i);
        return h.match(/../g).map(c=>parseInt(c,16)/255);
    };
    const composite=(fg,bg)=>fg.slice(0,3).map((v,i)=>v*fg[3]+bg[i]*(1-fg[3]));
    const luminance=rgb=>rgb.slice(0,3).reduce((sum,v,i)=>sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),0);
    const contrast=(a,b)=>{
        const x=luminance(a),y=luminance(b);
        return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
    };
    for(const [name,palette,background] of [['dark',dark,dark['--panel']],['light',light,'#e9e1ce']]){
        const base=rgba(background),color=key=>rgba(palette['--'+key]);
        for(const key of ['ink','muted','gold','green','danger-text','locked-text']){
            assert.ok(contrast(color(key),base)>=4.5,name+' '+key+' on card');
        }
        for(const [fg,bg] of [
            ['grid-ink','grid-bg'],['attack-ink','attack-bg'],['attack-ink','hit-bg'],
            ['defense-ink','defense-bg'],['defense-upgrade-ink','defense-upgrade-bg'],['synergy-ink','synergy-bg'],['history-ink','history-bg'],
            ['grid-ink','art-grid-bg'],['attack-ink','art-attack-bg'],
            ['defense-ink','art-defense-bg'],['synergy-ink','art-synergy-bg'],
            ['button-ink','gold-fill'],['button-ink','gold-hover'],
            ['cost-ink','cost-bg'],['cost-ink','discount-bg'],
            ['card-action-ink','card-action'],['card-action-ink','card-action-hover']
        ]){
            assert.ok(contrast(color(fg),composite(color(bg),base))>=4.5,name+' '+fg+' on '+bg);
        }
        // The colored cells must remain readable regardless of artwork or
        // background underneath the card. Increase the contrast floor to 6:1.
        for(const [fg,bg] of [
            ['attack-ink','attack-bg'],['attack-ink','hit-bg'],
            ['defense-ink','defense-bg'],['defense-upgrade-ink','defense-upgrade-bg'],['synergy-ink','synergy-bg'],
            ['history-ink','history-bg'],['attack-ink','art-attack-bg'],
            ['defense-ink','art-defense-bg'],['synergy-ink','art-synergy-bg']
        ]){
            assert.equal(color(bg)[3],1,name+' '+bg+' is opaque');
            assert.ok(contrast(color(fg),color(bg))>=6,name+' '+fg+' on '+bg+' enhanced contrast');
        }
    }
    console.log('Theme switching, persistence, unavailable storage, busy/recovery state, shared artwork palette and text contrast passed.');
}
async function testScoreAndVitalityUI(){
    const final={...s,chapter:4,step:1,chapterLength:16,phase:'finished',outcome:'Victory',
        mode:'ranked',score:153,maxVitality:26,vitality:24,scoreSubmitted:false,log:[{name:'Road',outcome:'Victory'}]};
    t.set(c,final);
    t.stats();
    assert.match(statsElement.innerHTML,/title="Vitality\/Health"/);
    assert.match(statsElement.innerHTML,/24\/26/);
    assert.match(statsElement.innerHTML,/title="Face \/ Honor \/ Reputation"/);
    const portraits=new Set();
    for(let face=0;face<=10;face++){
        t.set(c,{...final,face});
        t.stats();
        assert.ok(statsElement.innerHTML.includes('aria-label="Face / Honor / Reputation: '+face+'/10"'));
        assert.ok(statsElement.innerHTML.includes('src="/art/ui/face-'+face+'.webp" alt=""><strong>'+face+'/10</strong>'));
        const image=fs.readFileSync(path.join(__dirname,'../web/art/ui/face-'+face+'.webp'));
        assert.equal(image.toString('ascii',8,12),'WEBP');
        portraits.add(require('node:crypto').createHash('sha256').update(image).digest('hex'));
    }
    assert.equal(portraits.size,11,'each Face value has distinct artwork');
    t.set(c,final);
    t.stats();
    assert.match(statsElement.innerHTML,/title="Gold"/);
    assert.match(statsElement.innerHTML,/<button[^>]*class="stat stat-nav" data-view="deck"[^>]*title="Open my deck"/);
    assert.match(statsElement.innerHTML,/title="Victory points"/);
    assert.match(statsElement.innerHTML,/class="stat chapter-stat" title="This shows which chapter of the story you are in now\."><small>Chapter<\/small><strong>Final/);
    assert.match(statsElement.innerHTML,/class="stat progress-stat" title="Current encounter out of the total; advances when you continue\."><small>Progress<\/small><strong>49\/49/);
    t.set(c,{...final,chapter:3,step:0,phase:'travel',outcome:''});
    t.stats();
    assert.match(statsElement.innerHTML,/<small>Chapter<\/small><strong>3 · Adept/);
    assert.match(statsElement.innerHTML,/<small>Progress<\/small><strong>33\/49/);
    t.set(c,{...final,chapter:4,step:0,phase:'travel',outcome:''});
    t.stats();
    assert.match(statsElement.innerHTML,/<small>Chapter<\/small><strong>Final/);
    assert.match(statsElement.innerHTML,/<small>Progress<\/small><strong>49\/49/);
    assert.equal((t.timeline().match(/class="done"/g)||[]).length,48);
    assert.match(t.timeline(),/class="current" title="Encounter 49"/);
    assert.match(t.timeline(),/aria-label="Journey progress 48 of 49"/);
    for(const [chapter,step,phase,expected] of [
        [1,0,'travel',1],[1,15,'aftermath',16],[2,0,'travel',17],
        [2,15,'shop',32],[3,0,'travel',33],[3,15,'combat',48],
        [4,0,'travel',49],[4,0,'combat',49],[4,0,'aftermath',49],[4,1,'finished',49]
    ]){
        t.set(c,{...final,chapter,step,phase,outcome:phase==='finished'?'Victory':''});
        t.stats();
        assert.ok(statsElement.innerHTML.includes('<small>Progress</small><strong>'+expected+'/49</strong>'),phase+' '+chapter+' '+step);
    }
    t.set(c,final);
    assert.equal((t.timeline().match(/class="done"/g)||[]).length,49);
    assert.doesNotMatch(t.timeline(),/class="current"/);
    // Death is recorded in the log before the normal Continue/step increment.
    t.set(c,{...final,chapter:3,step:7,outcome:'Death',log:Array.from({length:40},()=>({name:'Road',outcome:'Death'}))});
    t.stats();
    assert.match(statsElement.innerHTML,/<small>Progress<\/small><strong>40\/49/);
    // Older four-encounter chapters retain their original total.
    t.set(c,{...final,chapterLength:0,chapter:4,step:0,phase:'travel',outcome:''});
    t.stats();
    assert.match(statsElement.innerHTML,/<small>Progress<\/small><strong>13\/13/);
    // Tutorial has a current lesson statistic and keeps completed-lesson progress.
    t.set(c,{...final,mode:'tutorial',tutorialTotal:8,chapter:1,step:2,phase:'travel',outcome:''});
    t.stats();
    assert.match(statsElement.innerHTML,/<small>Lesson<\/small><strong>3\/8/);
    assert.match(statsElement.innerHTML,/<small>Progress<\/small><strong>2\/8/);
    t.set(c,final);
    t.stats();
    assert.match(statsElement.innerHTML,/laurel\.webp/);
    assert.match(t.finished(),/153 victory points/);
    assert.match(t.finished(),/maxlength="3"/);
    assert.match(t.finished(),/journey statistics and final equipment will be publicly visible/);
    final.mode='practice';
    assert.match(t.finished(),/Not eligible for ranked high scores/);
    assert.doesNotMatch(t.finished(),/data-action="submit_score"/);
    final.mode='legacy';
    assert.match(t.finished(),/Legacy journey/);
    assert.match(t.intro(),/Legacy journey/);
    assert.match(t.finished(),/Start a new journey with the seed left blank/);
    final.mode='ranked';final.outcome='Death';
    assert.match(t.finished(),/data-action="submit_score"/);
    assert.match(t.intro(),/Ranked journey/);
    final.outcome='Victory';
    final.mode='ranked';
    final.scoreSubmitted=true;
    assert.match(t.finished(),/Your score has been submitted/);
    assert.doesNotMatch(t.finished(),/data-action="submit_score"/);
    c.items.boots.maxVitality=2;
    assert.match(t.itemCard(c.items.boots),/\+2 maximum vitality/);
    delete c.items.boots.maxVitality;
    c.items.boots.roundHeal=1;
    assert.match(t.itemCard(c.items.boots),/\+1 healing per combat round/);
    delete c.items.boots.roundHeal;
    final.endBonus={gold:17,face:7,goldPoints:5,facePoints:3};
    assert.match(t.finished(),/End-of-journey bonus.*Gold bonus: \+5 VP.*Face bonus: \+3 VP/);
    delete final.endBonus;
    assert.doesNotMatch(t.finished(),/End-of-journey bonus/);
    const entry={id:'testid',ranked:true,initials:'ABC',score:153,outcome:'Victory',date:'2026-12-23T12:00:00Z',
        endBonus:{gold:8,face:2,goldPoints:2,facePoints:1},
        journey:[{name:'<script>bad</script>',outcome:'Victory',points:150}],
        equipment:{items:[
            {...boots,name:'Historical Boots',armor:[0,0,0,0,0,0,0,3,0],upgraded:true,equipped:true,renewing:true},
            {...boots,id:'other_boots',name:'<script>Spare Boots</script>',maxVitality:6,equipped:false,upgraded:false}
        ],totals:{maxVitality:20,maxEnergy:5,regenEnergy:3,handSize:6,travelHeal:1,roundHeal:0,
            armor:[0,0,0,0,0,0,0,3,0],renewingArmor:128,openingSynergy:128}}};
    ctx.fetch=async (url,opts)=>{assert.equal(url,'/api/scores');return {ok:true,json:async()=>[entry,{...entry,id:'legacyid',ranked:false,initials:'OLD',equipment:undefined,endBonus:undefined},{...entry,id:'emptygear',initials:'EMP',equipment:{items:[],totals:{maxVitality:20,maxEnergy:4,regenEnergy:3,handSize:6,travelHeal:0,roundHeal:0,armor:zero(),renewingArmor:0,openingSynergy:0}}}]};};
    await t.openScores();
    assert.match(appElement.innerHTML,/ABC/);
    assert.match(appElement.innerHTML,/153/);
    assert.match(appElement.innerHTML,/Legacy scores/);
    assert.match(appElement.innerHTML,/OLD/);
    // A current-player upgrade cannot change the archived armor or name.
    final.inventory=['boots'];final.refinedItems=['boots'];
    vm.runInContext("scoreSelection='testid';render();",ctx);
    const archived=appElement.innerHTML;
    assert.match(archived,/End-of-journey bonus.*Gold bonus: \+2 VP.*Face bonus: \+1 VP/);
    assert.match(archived,/Final equipment/);
    assert.match(archived,/1\/5 slots equipped/);
    assert.match(archived,/Maximum vitality<\/small><strong>20/);
    assert.match(archived,/Maximum energy<\/small><strong>5/);
    assert.match(archived,/Historical Boots \+<\/h3>/);
    assert.doesNotMatch(archived,/Historical Boots \+ \+|Test Boots|data-action="equip"/);
    assert.match(archived,/Other equipment/);
    assert.match(archived,/&lt;script&gt;Spare Boots&lt;\/script&gt;/);
    assert.match(archived,/\+6 maximum vitality/);
    assert.match(archived,/Combined starting armor/);
    assert.match(archived,/Renewing armor/);
    assert.match(archived,/Opening synergy/);
    assert.match(archived,/title="Low center: 3"/i);
    assert.match(appElement.innerHTML,/&lt;script&gt;bad&lt;\/script&gt;/);
    assert.doesNotMatch(appElement.innerHTML,/<script>/);
    assert.match(appElement.innerHTML,/>150<\/td>/);
    vm.runInContext("scoreSelection='legacyid';render();",ctx);
    assert.match(appElement.innerHTML,/Final equipment was not recorded for this journey/);
    assert.doesNotMatch(appElement.innerHTML,/Maximum vitality<\/small>/);
    vm.runInContext("scoreSelection='emptygear';render();",ctx);
    assert.match(appElement.innerHTML,/0\/5 slots equipped/);
    assert.match(appElement.innerHTML,/Maximum energy<\/small><strong>4/);
    assert.equal((appElement.innerHTML.match(/>Empty slot<\/p>/g)||[]).length,5);
    assert.doesNotMatch(appElement.innerHTML,/Final equipment was not recorded/);
    vm.runInContext("view='game';scoreSelection=null;",ctx);
    t.set(c,s);
    console.log('Victory points, initials UI, leaderboard, public journey escaping and vitality checks passed.');
}
function testCampaignUI(){
    const e={...road,fightType:'lethal',style:'Bandit',aPoints:3,objective:'flawless'};
    const evt={...road,id:'event',kind:'event',aLabel:'Claim the find',bLabel:'Return the purse',bCost:0,bEffects:'face:2',aPoints:1,bPoints:3,forcedFace:{}};
    t.set(c,{...s,roads:[],face:1,phase:'travel'});
    assert.match(t.roadCard(e,true),/Lethal/);
    assert.match(t.roadCard(e,true),/zero vitality ends your journey/);
    assert.match(t.roadCard(e,true),/Victory points on victory: 3/);
    assert.doesNotMatch(t.roadCard(e,true),/Objectiv[e]|without taking damage|Flawless victory/);
    assert.match(t.roadCard({...e,objective:'swift'},true),/Bonus: Win within 3 rounds · \+1 Face/);
    const practice={...e,fightType:'practice',aPoints:2,objective:'swift'};
    assert.match(t.roadCard(practice,true),/Victory points on victory: 2/);
    assert.match(t.roadCard(practice,true),/Bonus: Win within 3 rounds · \+1 victory point/);
    const rest={...e,kind:'rest',fightType:'',objective:'',aPoints:1,aLabel:'Rest',aEffects:'heal:6'};
    assert.match(t.roadCard(rest,true),/Victory points: 1/);
    assert.match(t.roadCard(evt,true),/Victory points: 1/);
    assert.match(t.roadCard(evt,true),/Victory points: 3/);
    const fight={encounter:'watch',round:1,enemyVitality:13,player:{energy:3,attack:zero(),defense:zero(),played:[]},enemy:{attack:zero(),defense:zero(),played:[]},hand:[],drawCount:6,discardCount:0};
    for(const kind of ['practice','duel','lethal']){
        for(const face of [1,2,10]){
            t.set(c,{...s,face,combat:{...fight,fightType:kind},phase:'combat'});
            assert.doesNotMatch(t.combat(),/data-action="surrender_prompt"/);
        }
        t.set(c,{...s,face:1,combat:{...fight,round:2,fightType:kind},phase:'combat'});
        assert.match(t.combat(),/data-action="surrender_prompt"[^>]*disabled/);
        t.set(c,{...s,face:2,combat:{...fight,round:2,fightType:kind},phase:'combat'});
        assert.match(t.combat(),/data-action="surrender_prompt"/);
        assert.doesNotMatch(t.combat(),/data-action="surrender_prompt"[^>]*disabled/);
    }
    // The road and combat UI must agree with the server's effective challenge.
    const adaptive={...road,objective:'no_rare',aPoints:3,fightType:'duel'};
    const rare={...strike,id:'rare_strike',rarity:'rare'};
    const adaptiveCatalog={...c,abilities:{...c.abilities,rare_strike:rare},encounters:{...c.encounters,watch:adaptive}};
    const adaptiveState={...s,phase:'travel',face:1,roads:['watch'],deck:[{id:1,ability:'wide',upgraded:false}]};
    t.set(adaptiveCatalog,adaptiveState);
    assert.match(t.roadCard(adaptive),/Bonus: Win within 3 rounds · \+1 Face/);
    assert.doesNotMatch(t.roadCard(adaptive),/Win without playing a rare technique/);
    assert.match(t.roadCard(adaptive,true),/Win without playing a rare technique if your deck contains one; otherwise win within 3 rounds · \+1 Face/);
    adaptiveState.phase='combat';adaptiveState.encounter='watch';adaptiveState.combat={...fight,fightType:'duel'};
    assert.match(t.combat(),/Bonus: Win within 3 rounds · \+1 Face/);
    adaptiveState.deck.push({id:2,ability:'rare_strike',upgraded:true});
    assert.match(t.combat(),/Bonus: Win without playing a rare technique · \+1 Face/);
    adaptiveState.phase='travel';adaptiveState.combat=null;
    assert.match(t.roadCard(adaptive),/Bonus: Win without playing a rare technique · \+1 Face/);
    assert.match(t.roadCard({...adaptive,aPoints:2}),/Bonus: Win without playing a rare technique · \+1 victory point/);
    adaptiveState.deck.pop();
    assert.match(t.roadCard({...adaptive,aPoints:2}),/Bonus: Win within 3 rounds · \+1 victory point/);
    console.log('No-rare objective follows owned techniques; reference and live combat agree.');

    const guard={...road,aPoints:2,mercy:true,aEffects:"learn_named:wide"};
    t.set({...c,encounters:{...c.encounters,watch:guard}},{...s,encounter:'watch',phase:'mercy'});
    assert.match(t.mercy(),/Spare the guards/);
    assert.match(t.mercy(),/Finish the guards and take the loot/);
    assert.match(t.mercy(),/data-action="preview_reward" data-ability="wide"\s*>Preview Wide Attack</);
    assert.match(t.mercy(),/Victory points: 3/);
    t.set({...c,encounters:{...c.encounters,watch:guard}},{...s,encounter:'watch',phase:'mercy',mercyFlawless:true,mercyBonus:1});
    assert.match(t.mercy(),/Victory points: 4/);
    assert.match(t.mercy(),/Victory points: 3/);
    assert.match(t.journeyStatistics({wins:2,losses:1,techniques:{wide:7},causeOfDeath:'Bandit &amp; road'}),/Wide Attack · 7 plays/);
    t.set(c,{...s,chapter:1,phase:'finished',mode:'ranked',outcome:'Death',vitality:0,deck:[card],log:[{name:'Bandit',outcome:'Death'}],entryPoints:[0],stats:{causeOfDeath:'Bandit',losses:1}});
    assert.match(t.finished(),/You fell in a lethal encounter/);
    assert.match(t.finished(),/Submit score/);
    assert.match(t.finished(),/Cause of death: Bandit/);
    t.set(c,s);
    console.log('Campaign fight categories, laurels, surrender, mercy and death statistics UI checks passed.');
}
function testFinalTimeoutUI(){
    const boss={...road,id:'boss',name:'The Master of the Nine Gates',chapter:'final',aPoints:200,knockoutOnly:false,fightType:'duel',vitality:44,roundLimit:8};
    const catalogue={...c,encounters:{...c.encounters,boss}};
    const r={round:8,playerVitality:13,enemyVitality:7,enemyDamage:4,playerDamage:1,summary:{outcome:'Victory',timeoutRule:'points',playerStartVitality:19,enemyStartVitality:44,playerVitalityLost:6,enemyVitalityLost:37}};
    const final={...s,chapter:4,step:0,phase:'aftermath',mode:'ranked',rulesVersion:2,encounter:'boss',vitality:13,score:273,finalResult:'Victory',deck:[card],log:[{name:'Earlier duel',outcome:'Victory'},{name:boss.name,outcome:'Victory'}],entryPoints:[3,200],lastFight:r,messages:[]};
    t.set(catalogue,final);
    const cardHTML=t.roadCard(boss,true);
    assert.match(cardHTML,/Win by knockout or by inflicting the greater proportion/);
    assert.match(cardHTML,/Victory points on victory: 200/);
    assert.doesNotMatch(cardHTML,/Knockout required|Leading on damage is not enough/);
    t.render();
    assert.match(appElement.innerHTML,/Victory on points after 8 rounds/);
    assert.match(appElement.innerHTML,/Points earned: 200/);
    assert.doesNotMatch(appElement.innerHTML,/Defeat by timeout/);
    t.set(catalogue,{...final,phase:'finished',encounter:'',outcome:'Victory',step:1});
    let html=t.finished();
    assert.match(html,/Final result: <strong>Victory<\/strong> · 273 victory points/);
    assert.match(html,/Victory on points after 8 rounds/);
    assert.match(html,/Submit score/);
    t.set(catalogue,{...final,mode:'legacy',rulesVersion:1,entryPoints:[3,150],score:153,phase:'finished',encounter:'',outcome:'Victory'});
    assert.match(t.finished(),/153 victory points/);
    assert.match(t.finished(),/>150<\/td>/);
    t.set(catalogue,{...final,mode:'legacy',rulesVersion:1,entryPoints:[],score:153,phase:'finished',encounter:'',outcome:'Victory'});
    assert.match(t.finished(),/>150<\/td>/);
    t.set(catalogue,{...final,entryPoints:[],phase:'finished',encounter:'',outcome:'Victory'});
    assert.match(t.finished(),/>200<\/td>/);
    // A defeat on points must not be described as a failed knockout.
    const defeat={...final,phase:'finished',encounter:'',outcome:'Defeat',finalResult:'Defeat',score:73,lastFight:{...r,summary:{...r.summary,outcome:'Defeat',enemyVitalityLost:12,playerVitalityLost:7}}};
    t.set(catalogue,defeat);
    assert.match(t.finished(),/Defeat on points after 8 rounds/);
    assert.doesNotMatch(t.finished(),/Defeat by timeout/);
    t.set(catalogue,{...defeat,outcome:'Draw',finalResult:'Draw',lastFight:{...r,summary:{...r.summary,outcome:'Draw'}}});
    assert.match(t.finished(),/Draw on points after 8 rounds/);
    // Already-resolved old defeats must remain defeats, not manufacture
    // a win (or points) on reload just because the catalogue changed.
    t.set(catalogue,{...defeat,mode:'legacy',lastFight:{...r,summary:{...r.summary,outcome:'Defeat',timeoutRule:undefined}}});
    html=t.finished();
    assert.match(html,/Final result: <strong>Defeat<\/strong> · 73 victory points/);
    assert.match(html,/Defeat by timeout \(previous rules\)/);
    assert.match(html,/Legacy journey \(earlier ranking rules\)/);
    assert.doesNotMatch(html,/Submit score/);
    t.set(catalogue,{...final,phase:'finished',encounter:'',outcome:'Victory',lastFight:{...r,enemyVitality:0,summary:{...r.summary,timeoutRule:undefined}}});
    assert.doesNotMatch(t.finished(),/on points after|Defeat by timeout/);
    const lethal={...road,id:'lethal',fightType:'lethal'};
    t.set({...catalogue,encounters:{...catalogue.encounters,lethal}},{...defeat,phase:'aftermath',chapter:1,encounter:'lethal',lastFight:{...r,summary:{...r.summary,outcome:'Defeat',timeoutRule:'knockout'}}});
    t.render();
    assert.match(appElement.innerHTML,/Defeat by timeout:/);
    assert.doesNotMatch(appElement.innerHTML,/previous rules/);
    t.set(c,s);
    console.log('Eight-round final duel, points, legacy result and lethal timeout UI checks passed.');
}
function testCutpurseSurrenderUI(){
    const cutpurse={...road,id:'cutpurse',name:'Roadside Cutpurse',chapter:'1',fightType:'lethal',opponentYields:true,vitality:11,roundLimit:3,aEffects:'gold:7;heal:1',aPoints:3};
    const catalogue={...c,encounters:{...c.encounters,cutpurse}};
    const base={...s,chapter:1,encounter:cutpurse.id,phase:'travel',vitality:17,deck:[card],score:3,mode:'ranked',log:[],entryPoints:[],messages:[]};
    t.set(catalogue,base);
    const html=t.roadCard(cutpurse,true);
    assert.match(html,/opponent surrenders if you lead on proportional damage after 3 rounds/);
    assert.match(html,/Full victory rewards/);
    assert.doesNotMatch(html,/Knockout ends your journey/);
    assert.match(html,/title="Lethal: zero vitality ends your journey\. Win by knockout or enemy surrender/);
    assert.doesNotMatch(html,/Leading on damage is not enough/);
    const standard=t.roadCard({...cutpurse,opponentYields:false},true);
    assert.match(standard,/title="Lethal: zero vitality ends your journey\. You must knock out the opponent before the round limit; leading on damage is not enough\."/);
    assert.doesNotMatch(standard,/<p class="effect(?: loss)?">[^<]*(?:knock out the opponent|Knockout ends your journey)/i);
    const county=t.roadCard({...cutpurse,id:'county',name:'County Patrol',mercy:true,opponentYields:false},true);
    assert.doesNotMatch(county,/Or spare the guards|Knockout ends your journey/);
    assert.match(county,/Win:.*Loss or draw:/);
    assert.doesNotMatch(standard,/opponent surrenders/);
    const f={encounter:cutpurse.id,round:3,enemyVitality:5,player:{energy:3,attack:zero(),defense:zero(),played:[]},enemy:{attack:zero(),defense:zero(),played:[]},hand:[],drawCount:0,discardCount:0,fightType:'lethal'};
    t.set(catalogue,{...base,phase:'combat',combat:f});
    assert.match(t.combat(),/Win by knockout or enemy surrender/);
    assert.doesNotMatch(t.combat(),/Knockout required · no win on points/);
    const r={round:3,playerVitality:16,enemyVitality:5,enemyDamage:6,playerDamage:4,summary:{outcome:'Victory',timeoutRule:'yield',playerStartVitality:20,enemyStartVitality:11,playerVitalityLost:4,enemyVitalityLost:6}};
    const resolved={...base,phase:'aftermath',combat:null,log:[{name:cutpurse.name,outcome:'Victory'}],entryPoints:[3],entryNotes:{0:'Opponent surrendered'},lastFight:r};
    t.set(catalogue,resolved); t.render();
    assert.match(appElement.innerHTML,/Victory by opponent surrender after 3 rounds/);
    assert.match(appElement.innerHTML,/Points earned: 3/);
    t.set(catalogue,{...resolved,lastFight:{...r,summary:{...r.summary,outcome:'Defeat',opponentWithdrew:true}},log:[{name:cutpurse.name,outcome:'Defeat'}],entryPoints:[0]});t.render();
    assert.match(appElement.innerHTML,/opponent did not surrender/);
    assert.match(appElement.innerHTML,/Your opponent respects your resolve and withdraws, leaving you alive/);
    assert.match(appElement.innerHTML,/No points earned/);
    // A saved defeat before this rule change remains a defeat.
    t.set(catalogue,{...resolved,lastFight:{...r,summary:{...r.summary,outcome:'Defeat',timeoutRule:'knockout'}},log:[{name:cutpurse.name,outcome:'Defeat'}],entryPoints:[0]});t.render();
    assert.match(appElement.innerHTML,/Defeat by timeout/);
    assert.doesNotMatch(appElement.innerHTML,/Victory by opponent surrender/);
    t.set(c,s);
    console.log('Cutpurse surrender, lethal risk and historical result UI checks passed.');
}
function testEncounterMessageScopeUI(){
    const fisherman={...road,id:'fisherman',name:'The Patient Fisherman',kind:'event',aLabel:'Learn about timing'};
    const catalogue={...c,encounters:{...c.encounters,fisherman}};
    const current=fisherman.name+': '+fisherman.aLabel;
    const previous=['Gold +5','Learned Slip Left'];
    const base={...s,phase:'reward',encounter:'fisherman',reward:{kind:'learn',offers:['wide']},
        deck:[card],combat:null,lastFight:null,log:[],messages:[...previous,current],encounterMessages:[current]};
    t.set(catalogue,base);t.render();
    const main=()=>appElement.innerHTML.split('<details class="log">')[0];
    const history=()=>appElement.innerHTML.split('<details class="log">')[1];
    assert.match(main(),/<p class="encounter-messages muted">The Patient Fisherman: Learn about timing<\/p>/);
    assert.doesNotMatch(main(),/Gold \+5|Learned Slip Left/);
    assert.match(history(),/Gold \+5/);
    assert.match(history(),/Learned Slip Left/);
    const resolved={...base,phase:'aftermath',reward:null,log:[{name:fisherman.name,outcome:fisherman.aLabel}],
        messages:[...base.messages,'Learned Feint Low'],encounterMessages:[current,'Learned Feint Low']};
    t.set(catalogue,resolved);t.render();
    assert.match(main(),/class="encounter-messages">The Patient Fisherman: Learn about timing · Learned Feint Low/);
    assert.doesNotMatch(main(),/Gold \+5|Learned Slip Left/);
    assert.match(history(),/Learned Slip Left/);
    // If a legacy server/save does not supply scoped messages, never
    // fall back to unrelated history.
    t.set(catalogue,{...base,encounterMessages:undefined});t.render();
    assert.doesNotMatch(main(),/encounter-messages|Gold \+5|Learned Slip Left/);
    assert.match(history(),/Gold \+5/);
    t.set(c,s);
    console.log('Current-encounter message isolation and legacy fallback checks passed.');
}
async function testTitleStartUI(){
    vm.runInContext("view='home';",ctx);
    t.set(c,null);t.render();
    const start={...s,phase:'travel',revision:1,deck:[card],inventory:[],equipped:{},roads:['shop'],log:[],messages:[]};
    let posts=[];
    ctx.fetch=async (url,opts)=>{
        assert.equal(url,'/api/action');posts.push(JSON.parse(opts.body));
        return {ok:true,json:async()=>({...start,revision:posts.length,mode:posts.at(-1).seed===undefined?'ranked':'practice'})};
    };
    const click=(action,id='')=>listeners.click({target:{closest:()=>({id,dataset:{action}})}});
    const tick=()=>new Promise(setImmediate);
    elements['#seed']={value:''};
    click('new');await tick();
    assert.deepEqual(posts,[{type:'new',revision:0}]);
    assert.equal(t.getState().mode,'ranked');assert.match(appElement.innerHTML,/Three roads lie ahead|Encounter 1 of 16|Forced challenge/);
    const nav=view=>listeners.click({target:{closest:()=>({dataset:{view}})}});
    nav('home');click('new_prompt');
    assert.equal(posts.length,1);
    dialog.close=function(){this.opened=false;};
    click('', 'cancel-dialog');assert.equal(posts.length,1);
    assert.equal(dialog.opened,false);assert.match(appElement.innerHTML,/Continue your journey/);
    click('new_prompt');elements['#new-seed']={value:'2026'};
    click('new_confirm');await tick();
    assert.deepEqual(posts[1],{type:'new',revision:1,seed:2026});
    assert.equal(t.getState().mode,'practice');assert.doesNotMatch(appElement.innerHTML,/class="home-screen"/);
    delete elements['#seed'];delete elements['#new-seed'];
    console.log('Begin creates a ranked run; replacing requires explicit confirmation; custom seed creates practice run.');
}
async function testGuidedModeAndShopUI(){
    const regular={...s,mode:'ranked',phase:'travel',revision:4,deck:[card],inventory:[],equipped:{},roads:['shop'],log:[],messages:[]};
    const guided={...regular,mode:'tutorial',revision:1,tutorialTotal:8,tutorialHint:{title:'The first lesson',text:'Inspect the enemy attack.',action:{type:'encounter',encounter:'shop',choice:'a'}}};
    vm.runInContext("view='home';rememberJourneySlot(false);",ctx);
    t.set(c,regular);t.render();assert.match(appElement.innerHTML,/Learn the Way/);
    let tutorialSave=null, requests=[];
    ctx.fetch=async(url,opts)=>{
        const slot=opts.headers?.['X-WF-Tutorial']==='1';
        requests.push({url,slot,body:opts.body?JSON.parse(opts.body):null});
        if(url==='/api/action'){
            assert(slot);
            if(!tutorialSave){
                assert.deepEqual(JSON.parse(opts.body),{type:'new_tutorial',revision:0});
                tutorialSave=guided;
            }else{
                assert.deepEqual(JSON.parse(opts.body),{type:'encounter',revision:1,encounter:'shop',choice:'a'});
                tutorialSave={...guided,phase:'aftermath',revision:2};
            }
        }else assert.equal(url,'/api/state');
        return {ok:true,json:async()=>slot?tutorialSave:regular};
    };
    const click=(action,attrs={})=>listeners.click({target:{closest:()=>({dataset:{action,...attrs}})}});
    const tick=()=>new Promise(setImmediate);
    click('open_tutorial');await tick();await tick();
    assert.equal(t.getState().mode,'tutorial');
    assert.match(appElement.innerHTML,/Lesson 1 of 8/);
    assert.match(appElement.innerHTML,/data-guide-action[^>]*data-action="encounter"/);
    assert.deepEqual(requests.map(r=>[r.url,r.slot]),[['/api/state',true],['/api/action',true]]);
    click('encounter',{encounter:'shop',choice:'a'});await tick();
    assert.equal(t.getState().mode,'tutorial');
    assert.equal(t.getState().revision,2);
    assert.equal(requests.at(-1).slot,true);
    click('regular_journey');await tick();
    assert.equal(t.getState().revision,4);
    assert.equal(requests.at(-1).slot,false);
    click('open_tutorial');await tick();
    assert.equal(t.getState().mode,'tutorial');
    assert.equal(requests.filter(r=>r.url==='/api/action').length,2);
    click('restart_lesson_prompt');
    assert.match(dialogContent.innerHTML,/Earlier completed lessons are kept/);
    assert.equal(requests.filter(r=>r.url==='/api/action').length,2);
    dialog.close();
    // Shop and encounter chooser share detailed cards, not a select list.
    const deck=[{id:1,ability:'tiger',upgraded:true},{id:2,ability:'wide',upgraded:false}];
    const shop={...guided,phase:'shop',encounter:'shop',gold:10,deck,shop:{profile:'roadside',offers:[],used:[]},tutorialHint:{title:'The merchant',text:'Upgrade a technique.',action:{type:'shop',choice:'upgrade',card:2}}};
    t.set(c,shop);
    click('shop_service',{choice:'upgrade'});
    assert.match(dialogContent.innerHTML,/service-card-collection/);
    assert.match(dialogContent.innerHTML,/Wide Attack/);
    assert.match(dialogContent.innerHTML,/card-grids/);
    assert.match(dialogContent.innerHTML,/upgrade-info/);
    assert.match(dialogContent.innerHTML,/data-guide-action[^>]*data-action="shop"[^>]*data-choice="upgrade"[^>]*data-card="2"/);
    assert.doesNotMatch(dialogContent.innerHTML,/<select|Tiger Prowl Stance/);
    assert.equal(requests.filter(r=>r.url==='/api/action').length,2);
    dialog.close();
    vm.runInContext("rememberJourneySlot(false);",ctx);
    t.set(c,regular);
    console.log('Guided journey uses its own save slot, resumes independently, and shares the detailed shop card chooser.');
}
async function testTooltipResetLifecycle(){
    const regular={...s,mode:'ranked',phase:'travel',revision:4,deck:[card],inventory:[],equipped:{},roads:['shop'],log:[],messages:[]};
    const guided={...regular,mode:'tutorial',revision:1,step:0,tutorialTotal:8,tutorialHint:{title:'The first lesson',text:'Inspect the enemy attack.',action:{type:'encounter',encounter:'shop',choice:'a'}}};
    let ordinarySave=null,tutorialSave=null,requests=[],rejection=0;
    const prefs=new Map(),oldCookie=Object.getOwnPropertyDescriptor(ctx.document,'cookie');
    Object.defineProperty(ctx.document,'cookie',{configurable:true,get(){return Array.from(prefs,([k,v])=>k+'='+v).join('; ');},set(value){const [key,val]=value.split(';')[0].split('=');prefs.set(key,val);}});
    const regularKey='wf_tutorial',guidedKey='wf_guided_grids';
    const slot=()=>vm.runInContext('inTutorialSlot',ctx);
    const selectSlot=v=>vm.runInContext('rememberJourneySlot('+v+');view="home";',ctx);
    const enter=()=>vm.runInContext('switchJourneySlot(true)',ctx);
    const steps=vm.runInContext('guidedGridSteps.map(step=>step.id).join(".")',ctx);
    ctx.fetch=async(url,opts)=>{
        const isGuided=opts.headers?.['X-WF-Tutorial']==='1';
        const body=opts.body?JSON.parse(opts.body):null;
        requests.push({url,slot:isGuided,body});
        if(url==='/api/catalog')return {ok:true,json:async()=>c};
        if(url==='/api/action'){
            assert(isGuided);
            if(rejection)return {ok:false,status:rejection,json:async()=>({error:'Rejected'})};
            if(body.type==='new_tutorial')tutorialSave={...guided,revision:body.revision+1};
            else if(body.type==='restart_lesson')tutorialSave={...tutorialSave,revision:body.revision+1};
            else assert.fail('Unexpected action '+body.type);
        }else assert.equal(url,'/api/state');
        return {ok:true,json:async()=>isGuided?tutorialSave:ordinarySave};
    };
    try{
        // Clearing cookies can still leave the selected slot in the tab.
        t.set(c,null);selectSlot(true);await t.loadGame();
        assert.equal(slot(),false);assert.equal(t.getState(),null);
        assert.match(appElement.innerHTML,/Begin your journey/);
        assert.doesNotMatch(appElement.innerHTML,/Return to regular journey/);
        assert.deepEqual(requests.filter(r=>r.url==='/api/state').map(r=>r.slot),[true,false]);
        assert.equal(requests.filter(r=>r.body).length,0);
        ordinarySave=regular;requests=[];selectSlot(true);await t.loadGame();
        assert.equal(slot(),false);assert.equal(t.getState(),regular);
        assert.match(appElement.innerHTML,/Continue your journey/);
        assert.equal(requests.filter(r=>r.body).length,0);
        // Starting a genuinely new tutorial clears stale guided preferences
        // (including a previous skip) without touching regular tooltips.
        prefs.set(regularKey,'v1.skip');prefs.set(guidedKey,'v1.skip');
        await enter();
        assert.equal(slot(),true);assert.equal(t.getState().mode,'tutorial');
        assert.equal(prefs.get(guidedKey),'v1');
        assert.equal(prefs.get(regularKey),'v1.skip');
        const seen='v1.'+steps;
        prefs.set(guidedKey,seen);
        // Loading and resuming an existing tutorial preserves seen tooltips.
        selectSlot(true);await t.loadGame();
        assert.equal(slot(),true);assert.match(appElement.innerHTML,/Continue lessons/);
        assert.equal(prefs.get(guidedKey),seen);
        selectSlot(false);t.set(c,regular);await enter();
        assert.equal(prefs.get(guidedKey),seen);
        // Rejected lesson actions do not modify tooltip preferences.
        rejection=400;await t.send('restart_lesson');
        assert.equal(prefs.get(guidedKey),seen);
        rejection=0;await t.send('restart_lesson');
        assert.equal(prefs.get(guidedKey),'v1');
        prefs.set(guidedKey,'v1.skip');await t.send('restart_lesson');
        assert.equal(prefs.get(guidedKey),'v1');
        assert.equal(prefs.get(regularKey),'v1.skip');
        // No lesson-one tooltips are reset when restarting lesson two.
        prefs.set(guidedKey,seen);tutorialSave={...tutorialSave,step:1};
        t.set(c,tutorialSave);await t.send('restart_lesson');
        assert.equal(prefs.get(guidedKey),seen);
        await t.send('new_tutorial');assert.equal(prefs.get(guidedKey),'v1');
        // A stale save can also be discovered in the normal HTTP 409 recovery.
        tutorialSave=null;rejection=409;await t.send('restart_lesson');
        assert.equal(slot(),false);assert.equal(t.getState(),regular);
        assert.match(appElement.innerHTML,/Continue your journey/);
        assert.equal(prefs.get(regularKey),'v1.skip');
    }finally{
        if(oldCookie)Object.defineProperty(ctx.document,'cookie',oldCookie);else delete ctx.document.cookie;
        vm.runInContext("rememberJourneySlot(false);resetTooltipProgress(false);resetTooltipProgress(true);",ctx);
        t.set(c,regular);
    }
    console.log('Missing tutorial save falls back to regular Home; new tutorial, lesson restart, rejection and resume preserve the proper tooltip preferences.');
}
testCampaignUI();
testFinalTimeoutUI();
testCutpurseSurrenderUI();
testEncounterMessageScopeUI();
testThemes();
testArtwork();

// Hypothetical discounts mirror Turn.play: replace immediate, accumulate
// persistent, replace stance only when playing a stance. No mutations.
{
    const turn={energy:4,immediate:1,persistent:2,stanceSynergy:4,history:511};
    const source={category:'guard',next:8,persistent:16};
    const result=(a,b)=>JSON.parse(JSON.stringify(t.synergyPreview(a,turn,b)));
    assert.deepEqual(result(source,{cost:3,affinity:1|8|16}),{before:2,after:1,gained:24,lost:1});
    assert.deepEqual(result(source,{cost:3,affinity:2|4}),{before:1,after:1,gained:0,lost:0});
    assert.deepEqual(result(source,{cost:1,affinity:2|16}),{before:0,after:0,gained:16,lost:0});
    assert.deepEqual(result({...source,category:'stance',stanceSynergy:32},{cost:2,affinity:4|32}),{before:1,after:1,gained:32,lost:4});
    assert.deepEqual(result({category:'guard',next:0,persistent:0},{cost:2,affinity:1}),{before:1,after:2,gained:0,lost:1});
    assert.deepEqual(result({category:'guard',next:2,persistent:2},{cost:3,affinity:2}),{before:2,after:2,gained:0,lost:0});
    assert.deepEqual(turn,{energy:4,immediate:1,persistent:2,stanceSynergy:4,history:511});
}
console.log('Synergy preview matches the hypothetical turn transition.');

// Delegated interactions can run on a mock DOM without Chromium: preview
// must not submit a turn, change the actual cost or survive a state change.
{
    const cls=()=>{const set=new Set();return {add:(...v)=>v.forEach(x=>set.add(x)),remove:(...v)=>v.forEach(x=>set.delete(x)),contains:v=>set.has(v)};};
    function handEl(id){
        const cells=Array.from({length:9},()=>({classList:cls()}));
        const badge={hidden:true,textContent:'',setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}};
        const el={dataset:{handCard:String(id)},classList:cls(),cells,badge,
            querySelectorAll(){return cells;},querySelector(){return badge;},
            closest(s){return s.startsWith('.hand')?this:null;},matches(){return true;}};
        return el;
    }
    const source=handEl(1),beneficiary=handEl(2),loser=handEl(3),elements=[source,beneficiary,loser];
    const outside={closest(){return null;}};
    const cards=[{id:1,ability:'source'},{id:2,ability:'gain'},{id:3,ability:'lose'}];
    const turn={energy:4,immediate:1,persistent:0,stanceSynergy:0,history:0};
    const run={...s,phase:'combat',combat:{hand:cards,player:turn}};
    t.set({...c,abilities:{source:{...strike,affinity:0,next:2},gain:{...strike,affinity:2},lose:{...strike,affinity:1}}},run);
    vm.runInContext("view='game';busy=false;recovering=false;",ctx);
    appElement.querySelectorAll=()=>elements;
    listeners.pointerover({pointerType:'mouse',target:source,relatedTarget:outside});
    assert(source.classList.contains('preview-source'));
    assert(beneficiary.classList.contains('preview-benefit'));
    assert(beneficiary.cells[1].classList.contains('preview-gain'));
    assert.equal(beneficiary.badge.textContent,'2 → 1');
    assert(loser.classList.contains('preview-loss'));
    assert(loser.cells[0].classList.contains('preview-lost'));
    assert.equal(loser.badge.textContent,'1 → 2');
    assert.equal(t.cost(t.actual(cards[1]),turn),2);
    listeners.pointerout({pointerType:'mouse',target:source,relatedTarget:outside});
    assert(!source.classList.contains('preview-source')&&beneficiary.badge.hidden);
    listeners.click({pointerType:'touch',target:source});
    assert(source.classList.contains('preview-source'));
    listeners.click({pointerType:'touch',target:source});
    assert(!source.classList.contains('preview-source'));
    listeners.click({pointerType:'touch',target:source});
    listeners.click({pointerType:'touch',target:beneficiary});
    assert(!source.classList.contains('preview-source')&&beneficiary.classList.contains('preview-source'));
    listeners.keydown({key:'Escape',target:beneficiary});
    assert(!beneficiary.classList.contains('preview-source'));
    listeners.focusin({target:source});
    assert(source.classList.contains('preview-source'));
    listeners.focusout({target:source,relatedTarget:outside});
    assert(!source.classList.contains('preview-source'));
    turn.energy=0;
    listeners.click({pointerType:'touch',target:source});
    assert(!source.classList.contains('preview-source'),'unplayable source is not previewed');
    turn.energy=4;
    assert.equal(turn.immediate,1);
    delete appElement.querySelectorAll;
    t.set(c,s);
}
console.log('Mock DOM mouse, touch, focus, dismissal and immutable cost checks passed.');

// Every upgrade kind previews only its changed field without changing the
// actual ability, and already upgraded copies cannot preview a second upgrade.
{
    const base={...strike,id:'preview',attack:[0,0,0,0,3,0,0,0,0],
        defense:zero(),stanceAttack:0,stanceDefense:0,affinity:0,next:0,persistent:0,
        upgradeCell:4,upgradeAmount:1,upgradeMask:16};
    const cases=[
        [{upgradeKind:'attack'},'upgrade-atk','3','4'],
        [{upgradeKind:'defense'},'upgrade-def','·','1'],
        [{upgradeKind:'cost',upgradeAmount:-1},'cost','2','1'],
        [{upgradeKind:'next'},'upgrade-syn','·','●'],
        [{upgradeKind:'round',next:16},'upgrade-syn','●','●<u>●</u>'],
        [{category:'stance',upgradeKind:'stance_attack'},'upgrade-atk','·','1'],
        [{category:'stance',upgradeKind:'stance_defense'},'upgrade-def','·','1'],
    ];
    for(const [params,cls,before,after] of cases){
        const a={...base,...params},original=JSON.stringify(a);
        t.set({...c,abilities:{preview:a}},s);
        const html=t.cardHTML(a);
        assert.match(html,/data-ui="upgrade-preview" aria-pressed="false"/);
        assert(html.includes(cls)&&html.includes('upgrade-change'),params.upgradeKind);
        assert(html.includes('<span class="upgrade-before">'+before+'</span><span class="upgrade-after">'+after+'</span>'),params.upgradeKind);
        assert.equal((html.match(/class="[^"]*upgrade-change[^"]*"/g)||[]).length,1,params.upgradeKind);
        assert.equal(JSON.stringify(a),original);
        assert.doesNotMatch(t.cardHTML(a,{compact:true}),/upgrade-change|upgrade-preview-trigger/);
        assert.doesNotMatch(t.cardHTML(a,{showUpgrade:false}),/upgrade-change|upgrade-preview-trigger/);
    }
    const a={...base,upgradeKind:'target_amount',targetRule:'synergy_history',targetAmount:1};
    const html=t.cardHTML(a);
    assert.match(html,/class="mechanic upgrade-change"/);
    assert.match(html,/upgrade-before">Choose any previously offered synergy this round: \+1 attack\.<\/span><span class="upgrade-after">Choose any previously offered synergy this round: \+2 attack\./);
    const attack={...base,upgradeKind:'attack'};
    const card={id:1,ability:'preview',upgraded:true};
    t.set({...c,abilities:{preview:attack}},s);
    const applied=t.actual(card);
    assert.equal(applied.attack[4],4);
    assert.match(t.cardHTML(applied,{card}),/upgrade-before">4<\/span><span class="upgrade-after">4<\/span>/);
    assert.equal(attack.attack[4],3);
    const cheap={...base,upgradeKind:'cost',upgradeAmount:-1,affinity:16};
    const turn={immediate:16,persistent:0,stanceSynergy:0};
    assert.match(t.cardHTML(cheap,{turn}),/upgrade-before">1<\/span><span class="upgrade-after">0<\/span>/);
    assert.equal(t.cost(cheap,turn),1);
    const uiCard={dataset:{}},attrs={};
    const uiButton={dataset:{ui:'upgrade-preview'},closest:sel=>sel==='.ability'?uiCard:null,setAttribute:(k,v)=>attrs[k]=v};
    const target={closest:sel=>sel==='button'?uiButton:null};
    const savedFetch=ctx.fetch;
    ctx.fetch=()=>{throw Error('upgrade preview must not post an action');};
    listeners.click({target,pointerType:'touch'});
    assert.equal(uiCard.dataset.upgradePreviewOpen,'true');
    assert.equal(attrs['aria-pressed'],'true');
    listeners.click({target,pointerType:'touch'});
    assert.equal(uiCard.dataset.upgradePreviewOpen,'false');
    assert.equal(attrs['aria-pressed'],'false');
    ctx.fetch=savedFetch;
    t.set(c,s);
}
console.log('All eight upgrade previews, unchanged actual values, already upgraded copies and local touch toggle passed.');

// Reported save at revision 99: round one ended successfully, but the
// player reported being unable to proceed. Test both the preceding render
// and the exact sanitized round-two state, using the real card catalogue.
async function testReportedSoftlock(){
    const {catalog,roundOne,roundTwo}=require('./softlock-fixtures').fixture();
    const response=body=>({ok:true,status:200,json:async()=>body});
    const savedFetch=ctx.fetch;
    const calls=[];
    const assertRoundTwo=()=>{
        assert.equal(t.getState().revision,99);
        assert.equal(t.getState().combat.player.energy,3);
        const html=appElement.innerHTML;
        assert.doesNotMatch(html,/undefined|NaN/);
        for(const card of roundTwo.combat.hand)assert.match(html,new RegExp('data-action="play" data-card="'+card.id+'" >'));
        assert.match(html,/data-action="end_round"  >/);
        assert.equal(errorElement.hidden,true);
    };
    try{
        vm.runInContext("view='game';rememberJourneySlot(false);",ctx);
        t.set(catalog,roundOne);t.render();
        assert.match(appElement.innerHTML,/data-action="end_round"  >/);
        assert.deepEqual([...t.missingCatalogReferences(roundTwo,catalog)],[]);
        ctx.fetch=async(url,opts)=>{
            calls.push(url);assert.equal(url,'/api/action');
            assert.deepEqual(JSON.parse(opts.body),{type:'end_round',revision:98});
            return response(roundTwo);
        };
        await t.send('end_round');assertRoundTwo();
        assert.deepEqual(calls,['/api/action']);
        // Simulate a lost response to a POST that was already committed.
        // The same action must not be replayed; a GET retrieves revision 99.
        t.set(catalog,roundOne);t.render();calls.length=0;
        ctx.AbortController=AbortController;
        ctx.setTimeout=(fn,ms)=>{assert.equal(ms,20000);return setTimeout(fn,1);};
        ctx.clearTimeout=clearTimeout;
        ctx.fetch=async(url,opts)=>{
            calls.push(url);
            if(url==='/api/action'){
                // Headers arrived, but the response body stalled.
                return {ok:true,status:200,json:()=>new Promise((resolve,reject)=>{
                    opts.signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});
                })};
            }
            return response(url==='/api/catalog'?catalog:roundTwo);
        };
        await t.send('end_round');
        assert.match(appElement.innerHTML,/Reload saved journey/);
        assert.match(errorElement.textContent,/result of your action could not be received/);
        assert.equal(vm.runInContext('busy',ctx),false);
        await t.send('end_round');assert.deepEqual(calls,['/api/action']);
        await t.loadGame();assertRoundTwo();
        assert.deepEqual(calls,['/api/action','/api/state','/api/catalog']);
        // The next card action uses the saved revision, not the previous one.
        const after=structuredClone(roundTwo);
        after.revision=100;after.combat.hand.shift();
        after.combat.player.energy=2;
        ctx.fetch=async(url,opts)=>{
            assert.equal(url,'/api/action');
            assert.deepEqual(JSON.parse(opts.body),{type:'play',revision:99,card:2});
            return response(after);
        };
        await t.send('play',{card:2});
        assert.equal(t.getState().revision,100);
        assert.equal(errorElement.hidden,true);
    }finally{
        delete ctx.AbortController;delete ctx.setTimeout;delete ctx.clearTimeout;
        ctx.fetch=savedFetch;t.set(c,s);
    }
    console.log('Reported Proud Apprentice save renders six playable cards; stalled response recovers via GET without replaying the POST.');
}

// Guided advice must be on the actual recommended card, not merely at the
// top of the combat screen. Check the mobile positioning against both sticky
// combat bars, and that a disabled card cannot receive the callout.
function testGuidedCardCallout(){
    const {catalog,roundTwo}=require('./softlock-fixtures').fixture();
    const state={...roundTwo,mode:'tutorial',tutorialTotal:8,tutorialHint:{title:'The first lesson',text:'Defend the exposed zone.',action:{type:'play',card:2},preview:{cost:1,saved:0,dealBefore:0,dealAfter:0,receiveBefore:9,receiveAfter:6}}};
    const cardHTMLByID=(html,id)=>html.split('<article class="ability').find(x=>x.includes('data-hand-card="'+id+'"'));
    t.set(catalog,state);
    let html=t.combat();
    const advised=cardHTMLByID(html,2);
    assert.match(advised,/id="guide-card-note"/);
    assert.match(advised,/Recommended: Right Gate Guard/);
    assert.match(advised,/Defend the exposed zone/);
    assert.match(advised,/Energy cost: 1/);
    assert.match(advised,/Damage received: 9 → 6/);
    assert.match(advised,/data-guide-action aria-describedby="guide-card-note" data-action="play" data-card="2"/);
    assert.equal((html.match(/id="guide-card-note"/g)||[]).length,1);
    assert.doesNotMatch(cardHTMLByID(html,5),/guide-card-note/);
    state.combat.player.energy=0;
    html=t.combat();
    assert.doesNotMatch(html,/id="guide-card-note"/);
    assert.match(html,/data-action="play" data-card="2" disabled/);
    state.tutorialHint={title:'The first lesson',text:'No affordable technique remains. End the round to regenerate energy.',action:{type:'end_round'}};
    html=t.combat();
    assert.match(html,/data-guide-action[^>]*data-action="end_round"/);
    // No additional POST from merely locating an action.
    const oldWindow=ctx.document.defaultView,oldRoot=ctx.document.documentElement,oldQuery=appElement.querySelector;
    const scrolls=[],alignments=[];
    ctx.document.documentElement={dataset:{layout:'portrait'}};
    ctx.document.defaultView={innerHeight:700,scrollBy:(x,y)=>scrolls.push([x,y])};
    appElement.querySelector=selector=>selector==='.combat-plan'?{getBoundingClientRect:()=>({top:0,bottom:180})}:selector==='.combat-toolbar'?{getBoundingClientRect:()=>({top:560,bottom:700})}:null;
    const target={scrollIntoView:opts=>alignments.push(opts),getBoundingClientRect:()=>({top:540,bottom:584}),closest:()=>null};
    const note={getBoundingClientRect:()=>({top:390})};
    ctx.scrollTarget=target;ctx.scrollNote=note;
    vm.runInContext('scrollGuidedTarget(scrollTarget,scrollNote)',ctx);
    assert.equal(alignments[0].inline,'center');
    assert.deepEqual(scrolls,[[0,117]]);
    // Compact opponent and damage-summary hints target sticky surfaces.
    for(const selector of ['.combat-plan','.combat-toolbar']){
        target.closest=s=>s===selector?{}:null;
        vm.runInContext('scrollGuidedTarget(scrollTarget)',ctx);
        assert.equal(alignments.at(-1).block,'nearest');
        assert.deepEqual(scrolls,[[0,117]]);
    }
    const oldDocumentQuery=ctx.document.querySelector;
    let guideLookups=0;
    ctx.document.querySelector=selector=>{if(selector.includes('[data-guide-action]'))guideLookups++;return oldDocumentQuery(selector);};
    vm.runInContext('view="game";tutorialActive={};locateGuidedAction(false);tutorialActive=null',ctx);
    assert.equal(guideLookups,0);
    vm.runInContext('locateGuidedAction(false)',ctx);
    assert.ok(guideLookups>0);
    ctx.document.querySelector=oldDocumentQuery;
    assert.equal(alignments.length,3);

    ctx.document.defaultView=oldWindow;ctx.document.documentElement=oldRoot;appElement.querySelector=oldQuery;
    delete ctx.scrollTarget;delete ctx.scrollNote;
    // Select a dynamic target: its dialog includes the actual target zone,
    // explanation, and strongly marked choice without another modal.
    const somersault={id:14,ability:'somersault_kick',upgraded:false};
    state.deck.push(somersault);state.combat.hand.push(somersault);
    state.combat.player.energy=3;state.combat.player.history=128;
    state.tutorialHint={title:'The challenger',text:'Choose low center in the history grid.',action:{type:'play',card:14,target:'BM'}};
    t.set(catalog,state);ctx.targetCard=somersault;
    vm.runInContext('targetDialog(targetCard)',ctx);
    assert.match(dialogContent.innerHTML,/guide-target-note/);
    assert.match(dialogContent.innerHTML,/Recommended: Low center/);
    assert.match(dialogContent.innerHTML,/data-guide-action[^>]*data-action="play_target"[^>]*data-target="BM"/);
    delete ctx.targetCard;
    dialog.close();
    t.set(c,s);
    console.log('Guided card callout, exact button, actual damage preview, sticky-bar positioning, disabled cards and target dialog passed.');
}

// Curses use the same projected damage calculation as server resolution.
{
    const z=zero(), curse={id:"curse",name:"Gravewind Boots",slot:"boots",rarity:"rare",price:19,armor:[0,0,0,0,0,0,0,2,0],renewing:true,cursed:true,maxVitality:-3,maxEnergy:2,vulnerability:[0,1,0,0,0,0,0,0,0],description:"A cursed relic."};
    const haunted={...road,id:"haunted",name:"Lonely Grave",kind:"event",aLabel:"Rob the grave",aFace:{},aCost:0,aEffects:"face:-2;cursed_item:1",bLabel:"Leave",bEffects:"face:1",bFace:{},bCost:0,forcedFace:{},forcedMinGold:null};
    const run={phase:"travel",chapter:1,chapterLength:16,step:0,face:5,gold:0,vitality:20,deck:[],inventory:[],equipped:{},roads:["haunted"]};
    t.set({...c,items:{curse},encounters:{haunted}},run);
    assert.match(t.roadCard(haunted),/Receive 1 random cursed item with a risk of being discovered/);
    assert.match(t.roadCard(haunted),/Preview possible cursed items/);
    for(const reference of [false,true]) {
        assert.match(t.roadCard(haunted,reference),/Receive 1 random cursed item with a risk of being discovered/);
        const ambush={...haunted,kind:"combat",aEffects:"cursed_item:1",fightType:"lethal",ambushOnly:true};
        assert.match(t.roadCard(ambush,reference),/Win: Receive 1 random cursed item/);
        assert.doesNotMatch(t.roadCard(ambush,reference),/risk of being discovered/);
        assert.match(t.roadCard(haunted,reference),/20% officials, 10% restless ghost/);
        assert.match(t.roadCard(haunted,reference),/lethal combat/);
        assert.doesNotMatch(t.roadCard(haunted,reference),/Lose 1 vitality/);
    }
    assert.doesNotMatch(t.roadCard(haunted),/Requires Face/);
    for(let face=0;face<=10;face++){
        for(const vitality of [1,2,20]){
            run.face=face;run.vitality=vitality;
            assert(t.roadAvailable(haunted,"a"));
            assert(t.roadAvailable(haunted,"b"));
        }
    }
    assert.match(t.itemCard(curse),/gear-bonus curse-penalty" data-gear-icon="vitality"[^>]*title="-3 maximum vitality:/);
    assert.match(t.itemCard(curse),/\+2 max energy/);
    assert.match(t.itemCard(curse),/Vulnerability/);
    run.inventory=["curse"];
    assert(!t.roadAvailable(haunted,"a"));
    assert(t.roadAvailable(haunted,"b"));
    assert.match(t.roadCard(haunted),/You have already found every cursed item/);
    run.equipped={boots:"curse"};
    assert.match(t.equipment(),/data-action="unequip"/);
    assert.match(t.equipment(),/Maximum vitality<\/small><strong>17<\/strong>/);
    const actual=vm.runInContext("damage([0,2,0,0,3,0,0,0,0],[0,1,0,0,3,0,0,0,0],[2,1,0,0,2,0,0,0,0]).join(',')",ctx);
    assert.equal(actual,"0,2,0,0,0,0,0,0,0");
    // A sold curse is still discovered, including after a public-state reload.
    run.inventory=[];run.equipped={};run.foundCursedItems=["curse"];
    assert(!t.roadAvailable(haunted,"a"));
    assert(t.roadAvailable(haunted,"b"));
    assert.match(t.roadCard(haunted),/You have already found every cursed item/);
    assert.equal(vm.runInContext("cursedCandidates().length",ctx),0);
    const curse2={...curse,id:"curse2",name:"Ashen Gauntlets",slot:"gloves"};
    t.set({...c,items:{curse,curse2},encounters:{haunted}},run);
    assert(t.roadAvailable(haunted,"a"));
    assert.equal(vm.runInContext("cursedCandidates().map(i=>i.id).join(',')",ctx),"curse2");
    assert.equal(vm.runInContext("cursedCandidates(true).map(i=>i.id).sort().join(',')",ctx),"curse,curse2");
    vm.runInContext("previewCurses()",ctx);
    assert.match(dialogContent.innerHTML,/Ashen Gauntlets/);
    assert.doesNotMatch(dialogContent.innerHTML,/Gravewind Boots/);
    vm.runInContext("previewCurses(true)",ctx);
    assert.match(dialogContent.innerHTML,/Ashen Gauntlets/);
    assert.match(dialogContent.innerHTML,/Gravewind Boots/);
    console.log("Cursed reward pool, signed stats, removal and vulnerability projection passed.");
}
testScoreAndVitalityUI().then(testEncounterCompletion).then(testCatalogueRefresh).then(testTitleStartUI).then(testGuidedModeAndShopUI).then(testTooltipResetLifecycle).then(testReportedSoftlock).then(testGuidedCardCallout).then(()=>console.log('Offline frontend stance, gear, forced-road, pile, compact combat, encounter-completion and About/rules navigation checks passed.')).catch(e=>{console.error(e);process.exitCode=1;});

// The first nonempty symbol, not merely the rendered grid, gates its tutorial.
assert.doesNotMatch(t.grid('Immediate',{help:'immediate'}),/data-grid-active/);
assert.match(t.grid('Immediate',{help:'immediate',mask:1}),/data-grid-help="immediate" data-grid-active/);
assert.match(t.grid('All round',{help:'round',persistent:8}),/data-grid-active/);
assert.match(t.grid('Attack bonus',{help:'attack-bonus',values:[1,0,0,0,0,0,0,0,0]}),/data-grid-active/);
assert.doesNotMatch(t.grid('Gear armor',{help:'armor',values:Array(9).fill(0)}),/data-grid-active/);
const pileFixture={drawCount:3,drawContents:[{ability:'a',upgraded:false,count:2},{ability:'b',upgraded:true,count:1}],discardCount:0,discardContents:[]};
assert.deepEqual(Array.from(t.pileEntries(pileFixture,'draw',()=>0),v=>v.ability),['b','a']);
assert.deepEqual(pileFixture.drawContents.map(v=>v.ability),['a','b'],'presentation shuffle does not mutate public state');
assert.equal(t.pileEntries({},'draw'),null);
assert.match(t.pileHTML('discard',pileFixture),/This pile is empty/);
assert.match(t.pileHTML('draw',{drawCount:3}),/Pile contents are unavailable/);
console.log('Individual nonempty combat-grid triggers and read-only shuffled pile projection passed.');

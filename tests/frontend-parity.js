// Test-only consumer of vectors produced by TestFrontendParity in Go.
// Run from the project root: go test -count=1 -run '^TestFrontendParity$' -v
// The Go engine (not this JavaScript test) supplies all expected values.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const fixture = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const source = fs.readFileSync(path.join(__dirname, '../web/app.js'), 'utf8');
const end = source.lastIndexOf('// Start the application.');
assert.ok(end > 0, 'app bootstrap marker not found');
const mock = {querySelector(){return {};}, querySelectorAll(){return [];}, addEventListener(){}};
const ctx = vm.createContext({document: mock, console});
vm.runInContext(source.slice(0, end) + `
    globalThis.parity = {
        set(c, s){catalog=c;state=s;},
        actual, cost, targets, synergyPreview, effectiveAttack, effectiveDefense,
        damage, combat, roadCard, roadAvailable, price, armorRefinement, equipment
    };
`, ctx);
const ui = ctx.parity;
const c = fixture.Catalog;
const plain = value => JSON.parse(JSON.stringify(value));
const idOf = card => card.ability + (card.upgraded ? '+' : '');
const sum = grid => grid.reduce((a, b) => a + b, 0);
const initialCatalog = JSON.stringify(c);
ui.set(c, null);

// Audit every real encounter and branch, not just hand-picked examples.
// Explicitly derive the expected buttons from the catalog effects; include
// both playable encounter cards and the read-only About catalogue.
let fixedRewardCount=0;
for(const id of c.encounterOrder){
    const encounter=c.encounters[id];
    const current={mode:'ranked',face:5,gold:0,roads:[id]};
    const expected=[];
    const collect=fx=>{
        for(const effect of (fx||'').split(';')){
            const [kind,rewardID]=effect.split(':');
            if(kind==='learn_named'||kind==='item'){
                const field=kind==='learn_named'?'ability':'item';
                assert.ok((field==='ability'?c.abilities:c.items)[rewardID],id+' unknown reward '+rewardID);
                expected.push(field+':'+rewardID);
            }
        }
    };
    if(encounter.aLabel){
        collect(encounter.aEffects);
        if(encounter.kind==='combat')collect(encounter.loss);
    }
    if(encounter.bLabel)collect(encounter.bEffects);
    for(const reference of [false,true]){
        ui.set(c, reference?null:current);
        const html=ui.roadCard(encounter,reference);
        const actual=[...html.matchAll(/data-action="preview_reward" data-(ability|item)="([^"]+)"\s*>/g)].map(([,field,id])=>field+':'+id);
        assert.deepEqual(actual,expected,id+' fixed reward previews (reference='+reference+')');
    }
    fixedRewardCount+=expected.length;
}
assert.ok(fixedRewardCount>0,'no fixed reward previews checked');
console.log('Fixed reward previews passed: '+fixedRewardCount+' across '+c.encounterOrder.length+' encounters, including the catalogue.');
ui.set(c,null);

for (const {Card, Actual} of fixture.Cards) {
    assert.deepEqual(plain(ui.actual(Card)), Actual, idOf(Card) + ' actual technique');
}

let plays = 0, previews = 0;
for (const v of fixture.Turns) {
    const p = v.Player, e = v.Enemy;
    const hand = v.Plays.map(play => play.Card);
    const encounter = c.encounterOrder.find(id => c.encounters[id].kind === 'combat');
    assert.ok(encounter, 'catalog has no fight');
    const state = {
        mode: 'practice', phase: 'combat', face: 3, vitality: 20, deck: hand,
        combat: {encounter, round: 1, enemyVitality: c.encounters[encounter].vitality,
            player: p, enemy: e, hand, maxEnergy: Math.max(4, p.energy)}
    };
    ui.set(c, state);
    const before = JSON.stringify(state);
    assert.deepEqual(plain(ui.effectiveAttack(p)), v.Attack, v.Name + ' attack grid');
    assert.deepEqual(plain(ui.effectiveDefense(p)), v.Defense, v.Name + ' defense grid');
    assert.deepEqual(plain(ui.damage(ui.effectiveAttack(e), ui.effectiveDefense(p))), v.ToPlayer, v.Name + ' incoming');
    assert.deepEqual(plain(ui.damage(ui.effectiveAttack(p), ui.effectiveDefense(e))), v.ToEnemy, v.Name + ' outgoing');
    // Render the full hand once (no real browser or network). Each card's
    // actual Play/Target button must agree with backend legality and cost.
    const html = ui.combat();
    assert.ok(html.includes(`If resolved now: deal ${sum(v.ToEnemy)} · receive ${sum(v.ToPlayer)}`), v.Name + ' toolbar damage');
    const buttons = new Map([...html.matchAll(/data-action="play" data-card="(\d+)"\s*(disabled)?>([^<]+)<\/button>/g)]
        .map(([, id, disabled, text]) => [Number(id), {disabled: !!disabled, text}]));
    assert.equal(buttons.size, hand.length, v.Name + ' play button count');
    for (const test of v.Plays) {
        const a = ui.actual(test.Card);
        const label = v.Name + '/' + idOf(test.Card);
        assert.equal(ui.cost(a, p), test.Cost, label + ' cost');
        assert.equal(ui.targets(a, p), test.Targets, label + ' targets');
        const button = buttons.get(test.Card.id);
        assert.ok(button, label + ' missing Play button');
        assert.equal(button.disabled, !test.Legal, label + ' legality');
        const text = test.Cost > p.energy ? 'Need energy' :
            a.targetRule !== 'fixed' && !test.Targets ? 'No target' :
            (a.targetRule === 'fixed' ? 'Play' : 'Target') + ' · ' + test.Cost + 'E';
        assert.equal(button.text, text, label + ' button label');
        for (const follow of test.Followups || []) {
            const expected = {before: follow.Before, after: follow.After, gained: follow.Gained, lost: follow.Lost};
            assert.deepEqual(plain(ui.synergyPreview(a, p, ui.actual(follow.Card))), expected,
                label + ' → ' + idOf(follow.Card));
            previews++;
        }
        plays++;
    }
    assert.equal(JSON.stringify(state), before, v.Name + ' previews modified state');
}

let choices = 0;
for (const v of fixture.Roads) {
    ui.set(c, {face: v.Face, gold: v.Gold, roads: v.Roads});
    let affordable = false;
    for (const [i, id] of v.Roads.entries()) {
        for (const [j, choice] of ['a', 'b'].entries()) {
            const allowed = ui.roadAvailable(c.encounters[id], choice);
            assert.equal(allowed, v.Allowed[i][j], `${v.Roads.join(',')} / ${id}:${choice} Face ${v.Face}, gold ${v.Gold}`);
            affordable ||= allowed;
            choices++;
        }
    }
    assert.equal(affordable, v.Affordable, 'no-road fallback at ' + JSON.stringify(v));
}

for (const v of fixture.Prices) {
    ui.set(c, {face: v.Face});
    assert.equal(ui.price(v.Base), v.Actual, `shop price ${v.Base}, Face ${v.Face}`);
}
for (const v of fixture.Armor) {
    const item = c.items[v.ItemID];
    assert.deepEqual(item.armor, v.Before, v.ItemID + ' base armor');
    const after = [...item.armor];
    const upgrade = ui.armorRefinement(item);
    if (upgrade) {
        assert.equal(upgrade.before, after[upgrade.zone], v.ItemID + ' original armor');
        after[upgrade.zone] = upgrade.after;
    }
    assert.deepEqual(after, v.After, v.ItemID + ' upgraded armor');
}
for (const v of fixture.Gear) {
    const state = {phase:'travel', inventory:v.Inventory, equipped:v.Equipped, refinedItems:v.RefinedItems};
    ui.set(c, state);
    const html = ui.equipment();
    const totals = {
        'Maximum vitality': v.Totals.maxVitality,
        'Maximum energy': v.Totals.maxEnergy,
        'Energy regenerated': v.Totals.regenEnergy,
        'Cards per round': v.Totals.handSize,
        'Travel healing': '+' + v.Totals.travelHeal,
        'Combat round healing': '+' + v.Totals.roundHeal
    };
    for (const [label, value] of Object.entries(totals)) {
        assert.ok(new RegExp(`<small(?: [^>]*)?>${label}</small><strong>${String(value).replace(/^\+/,"\\+")}</strong>`).test(html),
            label + ' differs from engine for ' + JSON.stringify(v.Equipped));
    }
}
assert.equal(JSON.stringify(c), initialCatalog, 'preview altered the catalog');
assert.ok(plays > 0 && previews > 0 && choices > 0, 'no parity cases exercised');
console.log(`Frontend parity passed: ${fixture.Cards.length} technique copies; ${plays} play buttons; ${previews} synergy estimates; ${choices} encounter options; ${fixture.Prices.length} prices; ${fixture.Armor.length} armor upgrades; ${fixture.Gear.length} equipment sets.`);

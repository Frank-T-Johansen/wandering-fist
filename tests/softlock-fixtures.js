// Sanitized real-world save and its browser projection. Load actual catalogue
// values from CSV so a later balancing change cannot silently stale a mock.
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const zones=['TL','TM','TR','ML','MM','MR','BL','BM','BR'];
function csv(file){
    const source=fs.readFileSync(path.join(root,'data',file),'utf8');
    const rows=[];let value='',row=[],quoted=false;
    for(let i=0;i<source.length;i++){
        const ch=source[i];
        if(ch==='"'){
            if(quoted&&source[i+1]==='"'){value+='"';i++;}
            else quoted=!quoted;
        }else if(ch===','&&!quoted){row.push(value);value='';}
        else if(ch==='\n'&&!quoted){row.push(value.replace(/\r$/,''));rows.push(row);row=[];value='';}
        else value+=ch;
    }
    if(value||row.length){row.push(value);rows.push(row);}
    const fields=rows.shift();
    return rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(fields.map((f,i)=>[f,r[i]||''])));
}
const mask=s=>s.split(/\s+/).reduce((m,z)=>m|(zones.includes(z)?1<<zones.indexOf(z):0),0);
const grid=s=>s.replaceAll('/','').split('').map(Number);
const bound=(r,prefix)=>Object.fromEntries(['min','max'].filter(k=>r[prefix+k+'_face']!=='').map(k=>[k,Number(r[prefix+k+'_face'])]));
function ability(r){
    return {id:r.id,name:r.name,category:r.category,rarity:r.rarity,
        cost:+r.cost,attack:grid(r.attack_grid),defense:grid(r.defense_grid),
        affinity:mask(r.affinity),next:mask(r.next_synergy),persistent:mask(r.round_synergy),
        targetRule:r.target_rule,targetMask:mask(r.target_mask),targetAmount:+r.target_amount,
        upgradeKind:r.upgrade_kind,upgradeCell:zones.indexOf(r.upgrade_cell),upgradeAmount:+r.upgrade_amount,
        upgradeMask:mask(r.upgrade_mask),stanceSynergy:mask(r.stance_synergy),stanceAttack:mask(r.stance_attack),
        stanceDefense:mask(r.stance_defense),tags:r.tags.split(/\s+/).filter(Boolean),
        flavor:r.flavor,inspiration:r.inspiration,learnFace:bound(r,'')};
}
function encounter(r){
    return {id:r.id,name:r.name,chapter:r.chapter,kind:r.kind,description:r.description,
        opponent:r.opponent,vitality:+r.vitality,roundLimit:+r.round_limit,
        fightType:r.fight_type,style:r.style,aLabel:r.option_a_label,aCost:+r.option_a_cost,
        aEffects:r.win_or_a_effects,loss:r.loss_effects,objective:r.objective,
        aPoints:+r.option_a_points,bPoints:+r.option_b_points,aFace:bound(r,'option_a_'),
        bFace:bound(r,'option_b_'),forcedFace:bound(r,'forced_')};
}
function group(cards){
    const entries=new Map();
    for(const c of cards||[]){
        const key=c.ability+'|'+!!c.upgraded;
        if(!entries.has(key))entries.set(key,{ability:c.ability,upgraded:!!c.upgraded,count:0});
        entries.get(key).count++;
    }
    return [...entries.values()].sort((a,b)=>a.ability.localeCompare(b.ability)||Number(a.upgraded)-Number(b.upgraded));
}
function publicState(save){
    const {combat,seed,randomCounter,nextId,travelPile,travelDiscard,commonPile,commonDiscard,commonReady,pending,auditId,...visible}=save;
    const {draw,discard,hand,player,enemy,last,...fight}=combat;
    return {...visible,reward:null,shop:null,combat:{
        encounter:fight.encounter,round:fight.round,fightType:fight.fightType,
        enemyVitality:fight.enemyVitality,drawCount:draw.length,discardCount:discard.length,
        drawContents:group(draw),discardContents:group(discard),hand,player,enemy,last,
        stances:null,spentStances:null,handSize:fight.handSize,maxEnergy:fight.maxEnergy,
        regenEnergy:fight.regenEnergy,roundHealing:0,armor:fight.armor,
        wornArmor:fight.wornArmor,renewingArmor:fight.renewingArmor
    }};
}
function fixture(){
    const save=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/proud_apprentice_softlock.json'),'utf8'));
    const abilities=Object.fromEntries(csv('ability.csv').map(r=>[r.id,ability(r)]));
    const encounters=Object.fromEntries(csv('travel.csv').map(r=>[r.id,encounter(r)]));
    const catalog={abilities,encounters,items:{},abilityOrder:Object.keys(abilities),encounterOrder:Object.keys(encounters)};
    const roundTwo=publicState(save);
    // The audit log shows Jump was the sole play in round one, and contains
    // the exact previous hand and opponent sequence. Reconstruct that view.
    const f=save.combat,byID=id=>save.deck.find(c=>c.id===id);
    const prior=structuredClone(save);
    prior.revision=98;prior.stats.techniques={};
    prior.messages.pop();prior.encounterMessages.pop();delete prior.lastFight;
    prior.combat={...f,round:1,pattern:0,draw:[...f.hand,...f.draw],hand:[6,1,3,9,4].map(byID),discard:[],last:null,
        player:{...f.player,energy:0,defense:abilities.jump.defense,immediate:abilities.jump.next,history:abilities.jump.next,
            played:[{card:byID(12),cost:3,handIndex:2}]},
        enemy:{...f.enemy,energy:1,attack:abilities.low_sweep.attack,
            defense:abilities.high_block.defense.map((n,i)=>n+abilities.basic_guard.defense[i]),
            immediate:abilities.basic_guard.next,history:abilities.high_block.next|abilities.low_sweep.next|abilities.basic_guard.next,
            played:['high_block','low_sweep','basic_guard'].map((id,i)=>({card:{id:0,ability:id,upgraded:false},cost:[1,1,2][i]}))}};
    return {save,catalog,roundOne:publicState(prior),roundTwo};
}
module.exports={fixture};

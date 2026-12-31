// Dependency-free localization regressions. No translation data is sent to the server.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../web',name),'utf8');
const data=read('locale-data.js'),source=read('i18n.js');
function load(languages=['en-US'],saved={},blocked=false){
    const localStorage={getItem(k){if(blocked)throw Error('blocked');return saved[k]??null;},
        setItem(k,v){if(blocked)throw Error('blocked');saved[k]=v;}};
    const context=vm.createContext({navigator:{languages},localStorage});
    vm.runInContext(data+'\n'+source+'\nthis.i18n=WF_I18N;',context);
    return context.i18n;
}
const i18n=load(),codes=['en','zh-CN','ja','ko','es','de','it','nb','fr'];
assert.deepEqual(Object.keys(i18n.languages),codes);
assert.equal(i18n.get(),'en');
for(const [preference,expected] of [['zh-TW','zh-CN'],['ja-JP','ja'],['ko-KR','ko'],['es-MX','es'],['de-AT','de'],['it-IT','it'],['no-NO','nb'],['nn-NO','nb'],['nb-NO','nb'],['fr-FR','fr'],['fr-CA','fr'],['nl-NL','en']]){
    assert.equal(load([preference]).get(),expected);
}
assert.equal(load(['nl-NL','de-DE']).get(),'de');
const prefs={};
assert.equal(load(['ja'],prefs).set('nb'),true);
assert.equal(load(['ja'],prefs).get(),'nb');
assert.equal(load(['en'],prefs).set('fr'),true);
assert.equal(load(['ja'],prefs).get(),'fr');
assert.equal(load(['ja'],{'wandering-fist-language':'invalid'}).get(),'ja');
assert.equal(i18n.set('unsupported'),false);
const blocked=load(['en'],{},true);
assert.equal(blocked.set('ko'),true);assert.equal(blocked.get(),'ko');
const t=s=>i18n.t(s);
const mixed='Choose 1 of 3 techniques (1 rare, 1 uncommon, 1 common)';
const reward='Win: +5 gold · Choose 1 of 3 common techniques';
assert.equal(t(reward),reward);
for(const code of codes.slice(1)){
    i18n.set(code);
    assert.notEqual(t('Journey'),'Journey');
    assert.notEqual(t('Straight Punch'),'Straight Punch');
    for(const reward of ['Feint Low','Breathing Vest']){
        assert.notEqual(t('Preview '+reward),'Preview '+reward);
        assert.ok(t('Preview '+reward).includes(t(reward)),code+' preview '+reward);
    }

    assert.equal(t('Straight Punch +'),t('Straight Punch')+' +');
    assert.equal(t('  Straight Punch  '),'  '+t('Straight Punch')+'  ');
    assert.equal(t('ALL'),'ALL');
    assert.equal(t('A phrase absent from the dictionary'),'A phrase absent from the dictionary');
    assert.deepEqual(t(mixed).match(/\d+/g).sort(),code==='ko'?['1','1','1','3']:['1','1','1','1','3']);
    assert.deepEqual(t(reward).match(/\d+/g).sort(),code==='ko'?['3','5']:['1','3','5']);
    assert.doesNotMatch(t(mixed),/\buncommon\b|\bcommon\b/i);
}
i18n.set('nb');
function element(tag,attrs,children=[]){return {nodeType:1,tagName:tag,childNodes:children,
    hasAttribute(k){return Object.hasOwn(attrs,k);},getAttribute(k){return attrs[k];},setAttribute(k,v){attrs[k]=v;},attrs};}
const name={nodeType:3,nodeValue:'Straight Punch'};
const scoreName={nodeType:3,nodeValue:'Journey'};
const card=element('BUTTON',{'data-action':'Journey','data-card':'42',value:'Straight Punch',title:'Journey'},[name]);
const score=element('BUTTON',{'data-no-translate':''},[scoreName]);
i18n.tree(element('DIV',{},[card,score]));
assert.equal(name.nodeValue,'Rett slag');assert.equal(card.attrs.title,'Reise');
assert.equal(card.attrs['data-action'],'Journey');assert.equal(card.attrs['data-card'],'42');
assert.equal(card.attrs.value,'Straight Punch');assert.equal(scoreName.nodeValue,'Journey');
i18n.set('en');assert.equal(t('Straight Punch'),'Straight Punch');
const html=read('index.html');
for(const code of codes)assert.ok(html.includes('value="'+code+'"'),code);
assert.ok(html.indexOf('/locale-data.js')<html.indexOf('/i18n.js')&&html.indexOf('/i18n.js')<html.indexOf('/app.js'));
console.log('Localization preference, fallback, quantities, display-only DOM and script order checks passed.');
// The strings that appeared partly English on cards in the translated UI.
const regressions=[
  'Receive Breathing Vest (1 armor · wear-out · +1 energy regeneration)',
  "Learn the boatman's step · Free",
  ' · Chapter 2',
  'Choose 1 of 3 common techniques · Footwork or Kicks & knees or Sweeps',
  'Encounter 8 of 16 in this chapter. Choose a destination; unchosen roads may return later.',
  'Raise the forearm over the brow.',
  'Individual copies can be upgraded or forgotten at encounters and shops.',
  'Choose your road, build your repertoire and defeat the final master.',
  'Select initials to read the full journey.',
  'Roadside shop',
  'The Wandering Fist',
  'Face / Honor / Reputation',
  'The heart is vitality, the coin is gold and the portrait shows your reputation (Face or honor). Gold buys lessons and equipment; reputation unlocks choices and can attract challenges. The laurels show victory points. Chapter and progress show how far you have travelled.',
  'Your reputation (Face) or wealth can force a challenge. Only marked encounters are available; some offer a noncombat way out if you meet the requirements.',
  'Return the purse to gain Face (honor and reputation) instead of gold. Face can unlock choices or attract challenges.'
];
for(const code of codes.slice(1)){
    i18n.set(code);
    for(const phrase of regressions)assert.notEqual(t(phrase),phrase,code+': '+phrase);
    assert.ok(t('Face / Honor / Reputation: 3/10').includes(t('Face / Honor / Reputation')),code+' reputation aria-label');
    assert.doesNotMatch(t(regressions[0]),/Breathing Vest|energy regeneration|wear-out| armor/);
    assert.doesNotMatch(t(regressions[1]),/boatman's step/);
    assert.doesNotMatch(t(regressions[3]),/Footwork|Kicks & knees|Sweeps/);
    assert.doesNotMatch(t(regressions[4]),/in this chapter|Choose a destination/);
    assert.equal(t('19/20'),'19/20');
    const short=['TL','TM','TR','ML','MM','MR','BL','BM','BR'].map(z=>i18n.zoneLabel(z));
    assert.equal(new Set(short).size,9,code);
}
i18n.set('zh-CN');
assert.equal(t(regressions[0]),'获得 吐纳背心（1 护甲 · 消耗 · +1 能量恢复）');
assert.equal(t(regressions[4]),'本章遭遇 8/16。选择目的地；未选道路以后可能再出现。');
assert.equal(i18n.zoneLabel('TR'),'右上');
assert.equal(i18n.zoneName('TR'),'上排右侧');
// Exercise actual DOM replacement, including an action's immutable zone ID.
function domCase(locale){
    i18n.set(locale);
    const doc={
        createDocumentFragment(){return {childNodes:[],appendChild(n){this.childNodes.push(n);}};},
        createTextNode(value){return {nodeType:3,nodeValue:value};},
        createElement(tag){return element(tag.toUpperCase(),{});}
    };
    const value={nodeType:3,nodeValue:'TR',ownerDocument:doc};
    const button=element('BUTTON',{'data-action':'play_target','data-target':'TR',title:'TR'},[value]);
    value.parentNode=button;
    button.replaceChild=(fragment,child)=>{assert.equal(child,value);button.childNodes=fragment.childNodes;};
    i18n.tree(element('DIV',{},[button]));
    const abbr=button.childNodes[1];
    assert.equal(abbr.tagName,'ABBR');
    assert.equal(abbr.textContent,i18n.zoneLabel('TR'));
    assert.equal(abbr.title,i18n.zoneName('TR'));
    assert.equal(abbr.attrs['aria-label'],abbr.title);
    assert.equal(button.attrs.title,abbr.title);
    assert.equal(button.attrs['data-target'],'TR');
    assert.equal(button.attrs['data-action'],'play_target');
}
for(const code of codes)domCase(code);
console.log('Compound rewards, travel progress, card flavour, titles, unchanged digits and localized zone hover checks passed.');

// French has the same complete display coverage and stable zone IDs.
i18n.set('fr');
assert.equal(t('The Wandering Fist'),'Le Poing errant');
assert.equal(t('Journey'),'Voyage');
assert.equal(t("Raise the forearm over the brow."),'Levez l’avant-bras au-dessus du front.');
assert.equal(t(regressions[0]),'Recevoir Gilet de respiration (1 armure · à usure · +1 régénération d’énergie)');
assert.equal(t(regressions[4]),'Rencontre 8 sur 16 dans ce chapitre. Choisissez une destination ; les chemins non choisis pourront réapparaître.');
assert.equal(t('Zone abbreviations'),'Abréviations des zones');
assert.equal(i18n.zoneLabel('TR'),'HD');
assert.equal(i18n.zoneName('TR'),'En haut à droite');
assert.equal(i18n.zoneLabel('BR'),'BD');
assert.equal(i18n.zoneLabel('TL'),'HG');
console.log('French browser locale, persisted selection, game title, examples and French zone labels passed.');

// New title screen is localized in every language and preserves old labels.
for(const code of codes.slice(1)){
    i18n.set(code);
    for(const phrase of ['A rogue-like deck-builder game','Continue your journey →','Begin your journey →','Advanced options','Your journey is saved. Continue where you left off.','Free and open source. Your progress is saved automatically.','Source code on GitHub']){
        assert.notEqual(t(phrase),phrase,code+': '+phrase);
    }
}
i18n.set('fr');assert.equal(t('Home'),'Accueil');
assert.equal(t('Continue your journey →'),'Continuer votre voyage →');
console.log('Localized title screen and navigation checks passed.');

// Use the established Chinese genre name, consistent with About.
i18n.set('zh-CN');
assert.equal(t('A rogue-like deck-builder game'),'肉鸽牌组构筑游戏');

// French uses familiar gaming terminology throughout the UI and rules.
i18n.set('fr');
assert.equal(t('A martial arts deckbuilder'),'Jeu de deckbuilding d’arts martiaux');
assert.equal(t('A rogue-like deck-builder game'),'Un jeu de deckbuilding roguelike');
assert.equal(t('Practice seed (optional)'),'Seed d’entraînement (facultatif)');
assert.equal(t('Practice journey (custom seed)'),'Voyage d’entraînement (seed personnalisé)');
assert.equal(t('Leave blank for a ranked journey. A custom seed is for practice only.'),'Laissez le champ vide pour un voyage classé. Un seed personnalisé est réservé à l’entraînement.');
assert.equal(t('Seed must be a nonnegative safe integer.'),'Le seed doit être un entier positif ou nul représentable exactement.');
for(const line of data.split('\n')){
    if(!line.includes('|'))continue;
    const french=line.split('|').at(-1);
    assert.doesNotMatch(french,/\bgraines?\b|construction de paquet/i);
}
console.log('French deckbuilding and random seed terminology checks passed.');

// The compact soundtrack controls are localized in all supported languages.
for(const code of codes.slice(1)){
    i18n.set(code);
    for(const phrase of ['Music on','Music off','Turn music on','Turn music off','Music volume','Music unavailable in this browser.','Music could not be played. Toggle to try again.','Enable screen-lock detection','Disable screen-lock detection','Screen-lock detection is unavailable or permission was denied. Music still uses visibility and focus detection.','Lethal: zero vitality ends your journey. You must knock out the opponent before the round limit; leading on damage is not enough.','Lethal: zero vitality ends your journey. Win by knockout or enemy surrender if you lead on proportional damage at the round limit.']){
        assert.notEqual(t(phrase),phrase,code+': '+phrase);
    }
}
console.log('Localized music controls passed.');

// Portrait layout and menu labels remain localized without changing mode IDs.
for(const code of codes.slice(1)){
    i18n.set(code);
    for(const label of ['Game layout','Layout: Auto','Layout: Portrait','Layout: Standard','Close menu','Show combat details','Hide combat details','Close']){
        assert.notEqual(t(label),label,code+' '+label);
    }
}
i18n.set('en');
console.log('Localized mobile layout controls passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    for(const label of ['Combat plan','Opponent','Enemy attack','Enemy defense','Incoming damage','Active synergy','Hide details']){
        assert.notEqual(t(label),label,code+' '+label);
    }
}
i18n.set('en');
console.log('Localized compact combat planning controls passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    for(const phrase of ['Loss or draw: -1 Face','Preview synergies','Preview synergies for Straight Punch','Preview: 2 → 1 energy','Round-long synergy','Synergy history']){
        assert.notEqual(t(phrase),phrase,code+' '+phrase);
    }
}
i18n.set('en');
console.log('Localized loss/draw and synergy preview labels passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    assert.notEqual(t('Test instance'),'Test instance',code);
}
i18n.set('en');

// Every contextual grid explanation and pile/preview label is translated.
const gridRows=fs.readFileSync(path.join(__dirname,'../web/locale-data.js'),'utf8').split('# v0.4.37 history technique introduction')[1].split('`')[0].trim().split('\n').filter(row=>row&&!row.startsWith('#'));
for(const code of codes.slice(1)){
    i18n.set(code);
    for(const row of gridRows){
        const [key]=row.split('|');
        const display=key.replace('{0}','7');
        // French naturally uses the same plural spelling as English.
        if(code==='fr'&&display==='Synergies') { assert.equal(t(display),display); continue; }
        assert.notEqual(t(display),display,code+': '+display);
    }
}
console.log('Localized contextual combat-grid help, preview summaries and pile text passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    for(const label of ['Preview upgrade','Hover or tap to highlight the upgrade.']){
        assert.notEqual(t(label),label,code+' '+label);
    }
}
i18n.set('en');
console.log('Localized upgrade preview controls passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    for(const label of ['Offered equipment','Currently equipped','Currently worn in that slot','This shows which chapter of the story you are in now.','This shows your current tutorial lesson.','Current encounter out of the total; advances when you continue.','Completed lessons; advances when you continue.']){
        assert.notEqual(t(label),label,code+' '+label);
    }
}
i18n.set('en');
console.log('Localized gear reward comparisons and chapter/progress hints passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    for(const label of ['Exchange for a technique upgrade','Exchanged Pilgrim Boots for a technique upgrade.','The selected equipment will be permanently removed. You may choose one technique to upgrade without spending gold.','This permanently removes the selected equipment from your inventory.','Exchanged Pilgrim Boots for a lesson.']){
        assert.notEqual(t(label),label,code+' '+label);
    }
}
i18n.set('en');
console.log('Localized equipment exchange label, confirmation and current/legacy messages passed.');


for(const code of codes.slice(1)){
    i18n.set(code);
    for(const label of ['Curse status','All equipment','Cursed','Not cursed']){
        assert.notEqual(t(label),label,code+' '+label);
    }
    const select=element('SELECT',{'aria-label':'Curse status'},[
        element('OPTION',{value:'cursed'},[{nodeType:3,nodeValue:'Cursed'}])
    ]);
    i18n.tree(element('DIV',{},[select]));
    assert.equal(select.attrs['aria-label'],t('Curse status'));
    assert.equal(select.childNodes[0].attrs.value,'cursed');
    assert.equal(select.childNodes[0].childNodes[0].nodeValue,t('Cursed'));
}
i18n.set('en');
console.log('Localized curse filter labels and unchanged filter values passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    for(const label of ['Risk: 20% officials, 10% restless ghost. Either means lethal combat. Keep the relic only if undisturbed or victorious.','Looting forbidden sites requires no minimum Face. There is a 20% risk of discovery by officials and a 10% risk of a ghost attack; both are lethal fights. The relic is awarded if undisturbed or victorious.']){
        assert.notEqual(t(label),label,code+' '+label);
    }
    const riskyReward='Receive 1 random cursed item with a risk of being discovered';
    assert.notEqual(t(riskyReward),riskyReward,code+' risky curse reward');
    assert.ok(t('-2 Face · '+riskyReward).includes(t(riskyReward)),code+' curse reward preview');
}
i18n.set('en');
console.log('Localized cursed encounter risks passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    assert.notEqual(t('Sell equipment'),'Sell equipment',code);
    assert.notEqual(t('Sell equipment'),t('Sell or improve equipment'),code);
}
i18n.set('en');
console.log('Localized roadside equipment heading passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    for(const label of ['Equip cursed equipment','Cursed items are never equipped automatically, even if the slot is empty. Review their bonuses and penalties, then press Equip if you want to wear the item.','Select one owned item per slot. New non-cursed items fill empty slots automatically.','You have already found every cursed item.','One previously undiscovered cursed item is awarded at random if you get away unnoticed or win the ambush. Cursed gear must be equipped manually.','Each cursed item can be found only once per journey, even if you sell it.']){
        assert.notEqual(t(label),label,code+' '+label);
    }
}
i18n.set('en');
console.log('Localized cursed equipment hint and auto-equip guidance passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    const rule='If your deck contains no rare techniques, the bonus for winning without playing a rare technique becomes a challenge to win within 3 rounds instead.';
    const reference='Win without playing a rare technique if your deck contains one; otherwise win within 3 rounds';
    assert.notEqual(t(rule),rule,code);
    assert.notEqual(t(reference),reference,code);
    assert.ok(t('Bonus: '+reference+' · +1 Face').includes(t(reference)),code+' reference objective');
}
i18n.set('en');
console.log('Localized adaptive objective reference and rules passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    for(const label of ['Hermit in the Cave','The Still Water Master','The Bamboo Dancer',
        'Choose 1 of 2 common stances','Choose 1 of 2 stances (1 uncommon, 1 common)',
        'Choose 1 of 2 stances (1 rare, 1 uncommon)']){
        assert.notEqual(t(label),label,code+' '+label);
    }
}
i18n.set('en');
console.log('Localized stance-only encounters and exact two-choice reward descriptions passed.');

for(const code of codes.slice(1)){
    i18n.set(code);
    for(const label of ['Journeys recorded under earlier scoring or security rules. These do not count toward the ranked list.','End-of-journey bonus','Gold bonus: +5 VP','Face bonus: +3 VP']){
        assert.notEqual(t(label),label,code+' '+label);
    }
    assert.match(t('Gold bonus: +5 VP'),/5/,code);
    assert.match(t('Face bonus: +3 VP'),/3/,code);
}
i18n.set('en');
console.log('Localized legacy scores and final resource bonuses passed.');

// Exercise the actual picker handlers without browser or DOM dependencies.
// The optional browser regression additionally checks layout and real focus.
{
    const pickerSource=read('app.js');
    const pickerCode=pickerSource.slice(pickerSource.indexOf('let languagePicker=null;'),pickerSource.indexOf('function setupLanguage(){'));
    let focused,options=[],changes=0;
    const node=()=>({dataset:{},attrs:{},events:{},style:{},
        setAttribute(k,v){this.attrs[k]=v;},
        addEventListener(k,fn){this.events[k]=fn;},
        focus(){focused=this;}
    });
    const control=node(),toggle=node(),menu=node(),select=node(),flag=node(),outside=node(),doc=node();
    const elements={'.language-control':control,'#language-toggle':toggle,'#language-menu':menu,'#language-select':select,'#language-current-flag':flag};
    menu.hidden=toggle.hidden=true;
    menu.offsetWidth=192;toggle.getBoundingClientRect=()=>({top:100,bottom:144,right:360});
    doc.defaultView={innerHeight:844};
    control.contains=n=>[control,toggle,menu,select,flag,...options].includes(n);
    Object.defineProperty(menu,'innerHTML',{set(markup){
        options=Array.from(markup.matchAll(/data-language="([^"]+)" lang="[^"]+" aria-selected="false" tabindex="-1"><img src="([^"]+)" alt="" aria-hidden="true"><span>([^<]+)<\/span>/g),([_,code,src,name])=>{
            const o=node();o.dataset.language=code;o.src=src;o.name=name;o.closest=()=>o;return o;
        });
    }});
    menu.querySelectorAll=()=>options;
    const locale=load();
    const sandbox=vm.createContext({i18n:locale,document:doc,$:s=>elements[s],esc:s=>s,tr:s=>locale.t(s),
        fetch(){assert.fail('language picker must not use the game API');},
        changeLanguage(code){changes++;locale.set(code);select.value=locale.get();sandbox.syncLanguagePicker();}
    });
    vm.runInContext(pickerCode,sandbox);
    sandbox.syncLanguagePicker();
    assert.equal(control.dataset.enhanced,'true');
    assert.equal(select.hidden,true);
    assert.equal(toggle.hidden,false);
    assert.equal(menu.hidden,true);
    assert.deepEqual(options.map(o=>o.dataset.language),codes);
    for(const o of options){
        assert.equal(o.src,'/art/ui/language-'+o.dataset.language.toLowerCase()+'.webp');
        assert.equal(o.name,locale.languages[o.dataset.language]);
        assert.equal(o.attrs['aria-selected'],String(o.dataset.language==='en'));
    }
    assert.equal(flag.src,'/art/ui/language-en.webp');
    assert.equal(toggle.attrs['aria-label'],'Language: English');
    const event=(target,key)=>({target,key,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}});
    const click=()=>toggle.events.click(event(toggle));
    const key=k=>{const e=event(focused,k);control.events.keydown(e);assert(e.prevented&&e.stopped);};
    click();assert.equal(menu.hidden,false);assert.equal(toggle.attrs['aria-expanded'],'true');assert.equal(focused,options[0]);
    key('End');assert.equal(focused,options.at(-1));key('Home');assert.equal(focused,options[0]);key('ArrowDown');assert.equal(focused,options[1]);
    key('Escape');assert.equal(menu.hidden,true);assert.equal(focused,toggle);assert.equal(changes,0);
    key('ArrowDown');assert.equal(menu.hidden,false);
    menu.events.click(event(options[1]));
    assert.equal(menu.hidden,true);assert.equal(focused,toggle);assert.equal(locale.get(),'zh-CN');assert.equal(select.value,'zh-CN');
    assert.equal(flag.src,'/art/ui/language-zh-cn.webp');
    assert.equal(options[1].attrs['aria-selected'],'true');assert.equal(options[0].attrs['aria-selected'],'false');
    assert(toggle.attrs['aria-label'].endsWith('简体中文'));assert.equal(changes,1);
    click();assert.equal(focused,options[1]);doc.events.pointerdown(event(outside));assert.equal(menu.hidden,true);
    click();control.events.focusout({relatedTarget:options[0]});assert.equal(menu.hidden,false);
    control.events.focusout({relatedTarget:outside});assert.equal(menu.hidden,true);
    click();click();assert.equal(menu.hidden,true);
    // Opening near the bottom of a smaller viewport flips the list above.
    toggle.getBoundingClientRect=()=>({top:370,bottom:414,right:120});
    doc.defaultView.innerHeight=500;click();
    assert.equal(menu.dataset.side,'top');assert.equal(menu.dataset.align,'start');
    assert.equal(menu.style.maxHeight,'358px');sandbox.closeLanguagePicker();
    assert.equal(changes,1);
}
console.log('Compact language menu flags, endonyms, local selection, keyboard and dismissal passed.');

// Verify actual icon rendering composes localized old labels and explanations,
// not an untranslated English string or a translated game-state identifier.
{
    const app=read('app.js'),code=app.slice(app.indexOf('const gearHelp={'),app.indexOf('function itemBonuses(i)'));
    const locale=load(),esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const ctx=vm.createContext({tr:s=>locale.t(s),esc});
    vm.runInContext(code+'\nthis.icon=gearBonusIcon;this.help=gearHelp;',ctx);
    const labels=[['wear','Wear-out armor',undefined],['renewing','Renewing armor',undefined],['vitality','-3 maximum vitality',-3],['energy','+1 max energy',1],['regeneration','+1 energy regeneration',1],['hand','+1 card per round',1],['travel','+1 travel healing',1],['round','+1 healing per combat round',1]];
    for(const lang of codes){
        locale.set(lang);
        for(const [key,label,value] of labels){
            const rendered=ctx.icon(key,label,value);
            const localized=locale.t(label),help=locale.t(ctx.help[key]);
            assert.ok(rendered.includes('title="'+esc(localized+': '+help)+'"'),lang+' '+key);
            assert.ok(rendered.includes('aria-label="'+esc(localized)+'"'),lang+' '+key);
            assert.ok(rendered.includes('data-no-translate'),lang);
            if(key==='regeneration'){
                const combat=ctx.icon(key,label,value,'Next round: 5');
                assert.ok(combat.includes(esc(help+' '+locale.t('Next round: 5'))+'"'),lang+' forecast');
            }
            if(lang!=='en'){assert.notEqual(localized,label,lang+' '+label);assert.notEqual(help,ctx.help[key],lang+' '+key);}
        }
    }
}
console.log('Gear icon tooltips preserve the translated signed labels and explanations in all nine languages.');


// Summary headings and their native hover titles are localized by the same
// DOM pass as ordinary equipment terms; French shares the English "Synergies".
{
    const locale=load();
    for(const lang of codes){
        locale.set(lang);
        for(const [label,help] of [['Armor','Combined starting armor from equipment'],['Synergies','Combined first-round synergies from equipment'],['Vulnerability','Combined vulnerabilities from equipment']]){
            const name={nodeType:3,nodeValue:label};
            const heading=element('SPAN',{class:'gear-term',title:help,tabindex:'0'},[name]);
            const matrix=element('DIV',{'aria-label':label+' grid'});
            locale.tree(element('DIV',{},[heading,matrix]));
            assert.equal(heading.attrs.title,locale.t(help));
            assert.equal(name.nodeValue,locale.t(label));
            assert.equal(matrix.attrs['aria-label'],locale.t(label+' grid'));
            if(lang!=='en'){
                assert.notEqual(heading.attrs.title,help,lang);
                assert.notEqual(matrix.attrs['aria-label'],label+' grid',lang);
            }
        }
    }
}
console.log('Compact equipment overview headings, accessibility labels and hover titles localized.');

for(const lang of codes.slice(1)){
    i18n.set(lang);
    for(const label of ['Round bonuses','+1 vitality this round','Draw 6','Next round: 5'])assert.notEqual(t(label),label,lang+' '+label);
}
i18n.set('en');

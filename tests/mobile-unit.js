// Dependency-free responsive layout regression. The optional browser test
// checks real element positions, touch scrolling, and viewport overflow.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../web/style.css'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
const key='wandering-fist-layout';
function load(width,height,saved,blocked=false){
    const values=new Map(saved===undefined?[]:[[key,saved]]),events={},requests=[];
    const make=()=>({dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k];}});
    const root=make(),header=make(),menu=make(),select=make(),detail=make();
    select.options=['auto','portrait','standard'].map(value=>({value}));
    const toolbar={},handHeading={},hand={scrollWidth:1000,clientWidth:350},hint=make();
    const screen={dataset:{},children:[toolbar,handHeading,hand],
        querySelector(q){return q==='.combat-toolbar'?toolbar:q==='.hand-heading'?handHeading:null;},
        get lastElementChild(){return this.children.at(-1);},
        append(el){this.children=this.children.filter(x=>x!==el);this.children.push(el);},
        insertBefore(el,next){this.children=this.children.filter(x=>x!==el);this.children.splice(this.children.indexOf(next),0,el);}};
    Object.defineProperty(toolbar,'nextElementSibling',{get(){return screen.children[screen.children.indexOf(toolbar)+1];}});
    const app={querySelector(q){return q==='.combat-screen'?screen:q==='.combat-screen .hand'?hand:q==='.hand-hint'?hint:null;}};
    const dialog={open:false},tip={open:false,showModal(){this.open=true;},close(){this.open=false;}},tipContent={};
    const selectors={'#app':app,'#dialog':dialog,'#dialog-content':{},'#layout-select':select,'#menu-toggle':menu,'.masthead':header,
        '#combat-detail-toggle':detail,'#hint-dialog':tip,'#hint-content':tipContent};
    const win={innerWidth:width,innerHeight:height,matchMedia(q){assert.equal(q,'(max-width: 600px) and (orientation: portrait)');return {matches:this.innerWidth<=600&&this.innerWidth<=this.innerHeight};},
        addEventListener(type,fn){events[type]=fn;}};
    const document={documentElement:root,defaultView:win,querySelector(q){return selectors[q]||null;},querySelectorAll(){return [];},
        addEventListener(type,fn){events[type]=fn;}};
    const context=vm.createContext({document,localStorage:{
        getItem(k){if(blocked)throw Error('storage blocked');return values.get(k)??null;},
        setItem(k,v){if(blocked)throw Error('storage blocked');values.set(k,v);}},
        fetch(...args){requests.push(args);throw Error('layout must not access the game API');}});
    vm.runInContext(source.slice(0,source.lastIndexOf('// Start the application.'))+`
       globalThis.test={applyLayout,readLayout,setLayoutPreference,isPortrait,setMenu,setCombatDetails,touchHint,combatPlan,damage,effectiveAttack,effectiveDefense,captureHandPosition,restoreHandPosition,
        getPref:()=>layoutPreference, getView:()=>view, getState:()=>state, setPractice(){state={revision:9,phase:'combat'};view='game';},
        resize(){applyLayout();}, lock(){busy=true;recovering=true;}};`,context);
    const t=context.test;t.applyLayout();
    return {t,root,header,menu,select,detail,screen,toolbar,handHeading,hand,hint,dialog,tip,tipContent,values,requests,events,win};
}
let m=load(390,844);
assert.equal(m.root.dataset.layout,'portrait');
assert.equal(m.select.value,'auto');
assert.equal(m.screen.lastElementChild,m.toolbar);
assert.equal(m.hint.hidden,false);
m.t.setPractice();const game=m.t.getState();
m.t.setMenu(true);assert.equal(m.header.dataset.menuOpen,'true');assert.equal(m.menu.attrs['aria-expanded'],'true');
m.t.setCombatDetails(true);assert.equal(m.screen.dataset.combatDetails,'open');assert.equal(m.detail.attrs['aria-expanded'],'true');
m.win.innerWidth=844;m.win.innerHeight=390;m.t.resize();
assert.equal(m.root.dataset.layout,'standard');assert.equal(m.header.dataset.menuOpen,'false');assert.equal(m.toolbar.nextElementSibling,m.handHeading);
assert.equal(m.screen.dataset.combatDetails,'open');
assert.equal(m.t.setLayoutPreference('portrait'),true);assert.equal(m.values.get(key),'portrait');
assert.equal(m.screen.lastElementChild,m.toolbar);
m.t.lock();assert.equal(m.t.setLayoutPreference('standard'),true);
m.win.innerWidth=320;m.win.innerHeight=568;m.t.resize();
assert.equal(m.root.dataset.layout,'standard');assert.equal(m.select.value,'standard');
assert.equal(m.t.setLayoutPreference('invalid'),false);assert.equal(m.values.get(key),'standard');
assert.equal(m.t.setLayoutPreference('auto'),true);assert.equal(m.root.dataset.layout,'portrait');
assert.equal(m.t.getState(),game);assert.equal(m.t.getView(),'game');assert.deepEqual(m.requests,[]);
m.hand.clientWidth=1000;m.t.resize();assert.equal(m.hint.hidden,true);
assert.equal(load(1280,900).root.dataset.layout,'standard');
assert.equal(load(600,900).root.dataset.layout,'portrait');
assert.equal(load(601,900).root.dataset.layout,'standard');
assert.equal(load(390,844,'standard').root.dataset.layout,'standard');
assert.equal(load(1280,900,'portrait').root.dataset.layout,'portrait');
assert.equal(load(390,844,'bogus').select.value,'auto');
m=load(390,844,undefined,true);assert.equal(m.select.value,'auto');
assert(m.t.setLayoutPreference('standard'));assert.equal(m.root.dataset.layout,'standard');assert.equal(m.values.size,0);
m.t.setCombatDetails(false);assert.equal(m.detail.attrs['aria-expanded'],'false');
assert.equal(m.t.touchHint({title:'Top right',closest(){return null;}}),true);
assert.equal(m.tipContent.textContent,'Top right');assert.equal(m.tip.open,true);
m.tip.close();m.dialog.open=true;
assert.equal(m.t.touchHint({title:'Face / Honor / Reputation',closest(){return null;}}),true,'hint works inside card information');
assert.equal(m.tipContent.textContent,'Face / Honor / Reputation');
m.tip.close();assert.equal(m.t.touchHint({title:'Top right',closest(){return {};}}),false,'never supersede an actual game button');
assert.equal(m.tip.open,false);assert.deepEqual(m.requests,[]);
assert.match(html,/id="menu-toggle" aria-controls="main-nav" aria-expanded="false"/);
assert.match(html,/id="layout-select"[^>]*><option value="auto">/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen \.combat-layout\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen\[data-combat-details="closed"\] \.combat-extra\{display:none\}/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen \.combat-toolbar\{[^}]*position:sticky;bottom:0/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen \.hand \.combat-card\{[^}]*min-width:154px/);
assert.match(source,/type:'hit',extra:true/);
assert.match(source,/grid\('Gear armor',\{values:p.armor,type:'def',extra:true,help:'armor'\}\)/);
assert.match(source,/target&&isPortrait\(\)&&target.closest\?\.\('\.combat-overview'\)&&!combatDetailsOpen/);
console.log('Portrait layout preference, orientation changes, saved overrides, local-only controls, combat DOM order, disclosure, touch hints, fallback and blocked storage passed.');


// The planning strip uses exactly the existing resolution and cost inputs.
m=load(375,667);
const e={opponent:'Test rival',vitality:25},f={enemyVitality:19};
const enemy={attack:[2,3,0,0,5,0,0,0,1],defense:[0,1,0,0,2,0,0,0,0],
    armor:[1,0,0,0,1,0,0,0,0],stanceAttack:2,stanceDefense:16};
const player={defense:[1,1,0,0,1,0,0,0,0],armor:[0,1,0,0,1,0,0,0,1],stanceDefense:2,
    immediate:17,persistent:16|128,stanceSynergy:256,history:4};
function plan(){
    const hits=m.t.damage(m.t.effectiveAttack(enemy),m.t.effectiveDefense(player));
    return m.t.combatPlan(f,e,player,enemy,hits,15,20);
}
function cells(markup,label){
    const part=markup.split('aria-label="'+label+' grid">')[1].split('</div>')[0];
    return Array.from(part.matchAll(/<span class="cell[^"]*"[^>]+>(.*?)<\/span>/g),x=>x[1]);
}
let board=plan();
assert.equal((board.match(/class="matrix"/g)||[]).length,4);
assert.deepEqual(cells(board,'Enemy attack'),['2','4','·','·','5','·','·','·','1']);
assert.deepEqual(cells(board,'Enemy defense'),['1','1','·','·','4','·','·','·','·']);
assert.deepEqual(cells(board,'Incoming damage'),['1','1','·','·','3','·','·','·','·']);
assert.deepEqual(cells(board,'Active synergy'),['●','·','·','·','<u>●</u>','·','·','<u>●</u>','<u>●</u>']);
assert.match(board,/15\/20/);assert.match(board,/19\/25/);
assert.equal((board.match(/id="combat-detail-toggle"/g)||[]).length,1);
// A subsequent guard eliminates central damage; a new synergy replaces the
// previous immediate mark. History still does not contribute discounts.
player.defense[4]+=4;player.immediate=64;
board=plan();
assert.deepEqual(cells(board,'Incoming damage'),['1','1','·','·','·','·','·','·','·']);
assert.deepEqual(cells(board,'Active synergy'),['·','·','·','·','<u>●</u>','·','●','<u>●</u>','<u>●</u>']);
assert.equal((board.match(/class="matrix"/g)||[]).length,4);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen \.combat-plan\{[^}]*position:sticky;top:/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen\[data-combat-details="closed"\] \.combat-overview\{display:none\}/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen \.plan-grids\{[^}]*grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
// Re-render must keep the cards at their previous viewport position.
let scrollDelta=0;
m.win.scrollY=180;m.win.scrollBy=(x,y)=>{assert.equal(x,0);scrollDelta+=y;};
const old={dataset:{encounter:'watch'},getBoundingClientRect:()=>({top:132,bottom:400})};
const anchor=m.t.captureHandPosition(old);
assert.equal(anchor.top,132);
m.t.restoreHandPosition(anchor,{dataset:{encounter:'watch'},getBoundingClientRect:()=>({top:160,bottom:430})});
assert.equal(scrollDelta,28);
m.t.restoreHandPosition(anchor,{dataset:{encounter:'other'},getBoundingClientRect:()=>({top:230,bottom:400})});
assert.equal(scrollDelta,28);
assert.equal(m.t.captureHandPosition({dataset:{encounter:'watch'},getBoundingClientRect:()=>({top:700,bottom:900})}),null);
m.t.setLayoutPreference('standard');
assert.equal(m.t.captureHandPosition(old),null);
assert.deepEqual(m.requests,[]);
console.log('Compact four-grid plan: enemy stance/armor, projected hits by zone, distinct active synergy, and same-fight vertical scroll restoration passed.');

// Equipment is directly accessible outside the menu. Only the compact combat
// header moves Journey and My deck back into the expandable menu.
assert.match(html,/data-view="game"[^>]*>Journey<\/button><button data-view="gear"[^>]*>Equipment<\/button><button data-view="deck"/);
assert.ok(css.includes('#main-nav{grid-template-columns:repeat(3,minmax(0,1fr))}'));
assert.ok(css.includes('#main-nav>:not([data-view="game"]):not([data-view="gear"]):not([data-view="deck"]){display:none}'));
assert.ok(css.includes('#main-nav>:is([data-view="game"],[data-view="deck"]){display:none}'));
console.log('Equipment navigation visible in the collapsed mobile header.');

// The service chooser uses explicit dialog styling, not :has support.
// Two columns in portrait with an independently scrollable content area.
assert.match(css,/#dialog\.service-dialog\[open\]\{[^}]*display:flex;flex-direction:column;overflow:hidden/);
assert.match(css,/#dialog\.service-dialog #dialog-content\{[^}]*overflow-y:auto/);
assert.match(css,/html\[data-layout="portrait"\] #dialog \.service-card-collection\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
assert.match(css,/\.deck-synergy-filter \.cell\{[^}]*min-height:44px/);
console.log('Responsive shop selector and touch-sized deck synergy filter styles passed.');

// Desktop summary panels share a row only in the standard layout and at a
// wide viewport. Portrait still falls back to ordinary stacked sections.
assert.match(css,/@media\(min-width:800px\)\{\s*html\[data-layout="standard"\] \.deck-summary-panels\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
assert.doesNotMatch(css,/html\[data-layout="portrait"\] \.deck-summary-panels\{[^}]*display:grid/);
console.log('Desktop deck summary columns preserve stacked portrait layout.');

// Text columns align with their headings in both ranking tables; numeric
// points on the journey detail have matching right-aligned headers and cells.
assert.match(css,/\.score-table td\{text-align:left\}/);
assert.doesNotMatch(css,/\.result td:last-child\{text-align:right\}/);
assert.match(css,/\.result \.journey-table :is\(th,td\):last-child\{text-align:right\}/);
assert.match(css,/\.score-table button\{[^}]*padding-inline-start:0/);
assert.match(css,/html\[data-layout="portrait"\] \.score-table button\{min-width:0;padding:\.2rem \.2rem \.2rem 0\}/);
console.log('Leaderboard heading and value alignment rules passed.');

// Side-by-side gear comparison at ordinary phone widths, with a safe
// single column for exceptionally narrow screens.
assert.match(css,/#dialog\.reward-comparison-dialog\[open\]\{[^}]*display:flex;flex-direction:column;overflow:hidden/);
assert.match(css,/\.reward-comparison\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
assert.match(css,/@media\(max-width:335px\)\{\.reward-comparison\{grid-template-columns:1fr\}/);
assert.match(source,/\.chapter-stat\[title\], \.progress-stat\[title\]/);
assert.equal(m.t.touchHint({title:'This shows which chapter of the story you are in now.',closest(){return null;}}),true);
assert.equal(m.tipContent.textContent,'This shows which chapter of the story you are in now.');
m.tip.close();
console.log('Equipment reward comparison and chapter/progress touch help styles passed.');
// The actual delegated hover-label activation works on a touch device,
// including when a reward preview dialog is already open.
m=load(390,844);
m.dialog.open=true;
const gearTerm={title:'Renewing armor: This armor works every round. It never wears out, even if you take damage.',
    closest(selector){return selector.includes('.gear-term[title]')?this:null;}};
m.events.click({target:gearTerm,pointerType:'touch'});
assert.equal(m.tip.open,true);
assert.equal(m.tipContent.textContent,gearTerm.title);
assert.equal(m.dialog.open,true,'help must not close the reward preview');
m.tip.close();
for(const key of ['Enter',' ']){
    let prevented=false;
    m.events.keydown({target:gearTerm,key,preventDefault(){prevented=true;}});
    assert.equal(m.tip.open,true);assert.equal(prevented,true);m.tip.close();
}
assert.deepEqual(m.requests,[]);
assert.match(css,/\.gear-term\[title\]\{[^}]*cursor:help;[^}]*text-decoration:underline dotted/);
console.log('Equipment help opens by tap and keyboard, including inside a reward dialog, without an API action.');
assert.match(css,/\.gear-bonuses\{[^}]*display:flex;flex-wrap:wrap/);
assert.match(css,/\.gear-bonus\{[^}]*display:inline-flex;[^}]*flex:0 0 auto;white-space:nowrap/);
assert.match(css,/\.gear-bonus\.curse-penalty\{color:var\(--danger-text\)/);
assert.match(css,/\.gear-bonus\.gear-term\[title\]\{text-decoration:none/);
console.log('Signed amount and glyph are an indivisible flex item, with wrapping between bonuses.');



// Enhanced language picker retains a native fallback and stays visible on
// the collapsed Home screen, without adding a row to the combat header.
assert.match(html,/<div class="language-control" data-no-translate><select id="language-select" aria-label="Language"/);
assert.match(html,/<button type="button" id="language-toggle"[^>]*aria-haspopup="listbox"[^>]*hidden><img id="language-current-flag"[^>]*><span class="language-chevron"[^>]*><\/span><\/button>/);
assert.match(html,/<div id="language-menu" role="listbox"[^>]*hidden>/);
assert.match(css,/\.language-control\[data-enhanced="true"\]\{width:3\.65rem\}/);
assert.match(css,/#language-select\[hidden\],#language-toggle\[hidden\],#language-menu\[hidden\]\{display:none\}/);
assert.match(css,/#language-toggle,html\[data-layout="portrait"\] #language-menu button\{min-height:44px\}/);
assert.match(css,/html\[data-layout="portrait"\] \.home-view \.masthead:not\(\[data-menu-open="true"\]\) #main-nav>\.language-control\{display:block/);
assert.match(css,/\.language-control::before,\.language-control::after\{[^}]*pointer-events:none/);
for(const code of ['en','zh-CN','ja','ko','es','de','it','nb','fr']){
    assert.ok(css.includes('/art/ui/language-'+code.toLowerCase()+'.webp'),code);
}
console.log('Compact flagged language picker and collapsed Home visibility passed.');


// Combat stats share atomic equipment icons once, beside the energy bar,
// and remain available in portrait without expanding combat details.
assert.match(css,/\.energy-status\{display:flex;flex-wrap:wrap;align-items:center/);
assert.match(css,/\.combat-readout\{[^}]*flex-wrap:wrap/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-readout \.pip\{width:10px;height:10px\}/);
assert.doesNotMatch(css,/portrait-round-info|\.combat-readout \.pip[^{}]*\{[^}]*display:none/);
assert.match(css,/\.combat-round-bonuses\{[^}]*max-width:100%/);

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
       globalThis.test={applyLayout,readLayout,setLayoutPreference,isPortrait,setMenu,setCombatDetails,touchHint,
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
assert.equal(m.t.touchHint({title:'Face (honor)',closest(){return null;}}),true,'hint works inside card information');
m.tip.close();assert.equal(m.t.touchHint({title:'Top right',closest(){return {};}}),false,'never supersede an actual game button');
assert.equal(m.tip.open,false);assert.deepEqual(m.requests,[]);
assert.match(html,/id="menu-toggle" aria-controls="main-nav" aria-expanded="false"/);
assert.match(html,/id="layout-select"[^>]*><option value="auto">/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen \.combat-layout\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen\[data-combat-details="closed"\] \.combat-extra\{display:none\}/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen \.combat-toolbar\{[^}]*position:sticky;bottom:0/);
assert.match(css,/html\[data-layout="portrait"\] \.combat-screen \.hand \.combat-card\{[^}]*min-width:154px/);
assert.match(source,/type:'hit',extra:true/);
assert.match(source,/grid\('Gear armor',\{values:p.armor,type:'def',extra:true\}\)/);
assert.match(source,/step.id==='armor'&&target&&isPortrait\(\)&&!combatDetailsOpen/);
console.log('Portrait layout preference, orientation changes, saved overrides, local-only controls, combat DOM order, disclosure, touch hints, fallback and blocked storage passed.');

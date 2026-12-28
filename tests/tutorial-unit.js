// Dependency-free regression for tutorial state, selectors, cookie and layout.
// Run: node tests/tutorial-unit.js
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
assert.match(html,/<dialog id="tutorial-dialog" aria-labelledby="tutorial-title" aria-describedby="tutorial-text">/);
assert.match(html,/<button id="tutorial-ok" type="button" autofocus>OK<\/button>/);
assert.match(html,/<button id="tutorial-skip" type="button" class="secondary">Skip tooltips<\/button>/);

let cookie='',lastWrite='',blocked=false,visible=new Set(),targetBySelector=new Map(),events={},renderCount=0;
const win={innerWidth:1440,innerHeight:850,location:{protocol:'https:'},addEventListener(){}};
const title={},copy={},skipLabel={},resetStatus={hidden:true},normalDialog={open:false},changelogDialog={open:false};
const modal={open:false,style:{setProperty(k,v){this[k]=v;}},dataset:{},showModal(){assert(!this.open);this.open=true;},close(){this.open=false;},getBoundingClientRect(){return {width:Math.min(368,win.innerWidth-24),height:210};}};
const elements={'#tutorial-dialog':modal,'#tutorial-title':title,'#tutorial-text':copy,'#tutorial-skip':skipLabel,'#tooltip-reset-status':resetStatus,'#dialog':normalDialog,'#changelog-dialog':changelogDialog};
const document={
  defaultView:win,
  get cookie(){if(blocked)throw Error('blocked');return cookie;},
  set cookie(v){
    if(blocked)throw Error('blocked');
    lastWrite=v;
    const pair=v.split(';')[0],name=pair.split('=')[0];
    cookie=[...cookie.split(';').map(x=>x.trim()).filter(x=>x&&!x.startsWith(name+'=')),pair].join('; ');
  },
  querySelector(s){
    if(elements[s])return elements[s];
    if(!visible.has(s))return null;
    if(!targetBySelector.has(s)){
      const classes=new Set();
      targetBySelector.set(s,{classes,classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)},
        scrollIntoView(){},getClientRects(){return [{}];},getBoundingClientRect(){return {left:40,top:125,right:Math.min(500,win.innerWidth-20),bottom:260};}});
    }
    return targetBySelector.get(s);
  },
  addEventListener(type,fn){events[type]=fn;}
};
const ctx=vm.createContext({document,console});
vm.runInContext(source.slice(0,source.lastIndexOf('// Start the application.'))+`
globalThis.test={tutorialSteps,guidedGridSteps,applyLayout,detailsVisible,setCombatDetails,maybeTutorial,acknowledgeTutorial,resetTooltips,resetTooltipProgress,closeTutorial,clearClosedTutorial,placeTutorial,readTutorialCookie,
   setPhase(phase,kind,mode='ranked'){catalog={};view='game';state=phase==='intro'?null:{phase,mode,reward:{kind}};},
   setSlot(v){inTutorialSlot=v;},setStep(v){state.step=v;},setPlan(attack,defense,played){state.combat={round:1,player:{attack:[0,0,0,0,attack,0,0,0,0],defense:[0,0,0,0,defense,0,0,0,0],played:Array.from({length:played},()=>({}))}};},mockLocate(fn){locateGuidedAction=fn;},setView(v){view=v;},getView(){return view;},getState(){return state;},
   setGear(phase,inventory,equipped,combat=null){catalog={items:{old:{id:'old',slot:'boots'},newer:{id:'newer',slot:'boots'},helmet:{id:'helmet',slot:'helmet'},curse:{id:'curse',slot:'boots',cursed:true},curse2:{id:'curse2',slot:'helmet',cursed:true}}};state={phase,inventory,equipped,combat};},
   activeTarget(){return tutorialActive?.target;},
   setBusyFlag(v){busy=v;},setRecovering(v){recovering=v;},
   reload(){closeTutorial();tutorialProgress=emptyTutorialProgress();guidedGridProgress=emptyTutorialProgress();},
   active(){return tutorialActive?.step.id;},
   mockRender(fn){render=fn;},about};
`,ctx);
const t=ctx.test,steps=t.tutorialSteps,byID=id=>[...steps,...t.guidedGridSteps].find(s=>s.id===id);
assert.equal(steps.length,36);assert.equal(new Set(steps.map(s=>s.id)).size,36);
assert.match(t.about(),/data-action="reset_tooltips"/);
t.mockRender(()=>{renderCount++;t.maybeTutorial();});
function see(...ids){visible=new Set(ids.map(id=>byID(id).target));}
function highlights(){return [...targetBySelector.values()].filter(x=>x.classes.has('tutorial-focus')).length;}
function active(id){
  assert.equal(t.active(),id);assert.equal(modal.open,!!id);assert.equal(highlights(),id?1:0);
  if(id){assert.equal(title.textContent,byID(id).title);const step=byID(id);if(step.emphasis)assert.equal(copy.innerHTML,step.text);else assert.equal(copy.textContent,step.text);}
}
function ok(id){active(id);t.acknowledgeTutorial();}
// The Home hint is new for returning players as well as new players.
t.setPhase('intro');t.setView('home');see('welcome');t.maybeTutorial();active(undefined);
see('learn-the-way');t.setSlot(true);t.maybeTutorial();active(undefined);t.setSlot(false);
t.maybeTutorial();active('learn-the-way');t.closeTutorial();
cookie='wf_tutorial=v1.skip';t.reload();t.maybeTutorial();active(undefined);
cookie='wf_tutorial=v1.welcome';t.reload();t.setPhase('travel');t.setView('home');
t.maybeTutorial();active('learn-the-way');
const savedJourney=t.getState();ok('learn-the-way');assert.equal(t.getState(),savedJourney);
assert.equal(cookie,'wf_tutorial=v1.welcome.learn-the-way');
t.reload();t.maybeTutorial();active(undefined);
cookie='';t.reload();t.setPhase('intro');t.setView('home');see('learn-the-way');
win.innerWidth=390;win.innerHeight=700;t.maybeTutorial();
active('learn-the-way');assert.match(copy.textContent,/guided tutorial journey/);
assert(Number.parseFloat(modal.style.left)>=12);
assert(Number.parseFloat(modal.style.top)+modal.getBoundingClientRect().height<=688);
ok('learn-the-way');t.reload();t.maybeTutorial();active(undefined);
win.innerWidth=1440;win.innerHeight=850;
t.setPhase('travel');see('welcome');t.maybeTutorial();active('welcome');
t.maybeTutorial();active('welcome');ok('welcome');active(undefined);
assert.equal(cookie,'wf_tutorial=v1.learn-the-way.welcome');assert.match(lastWrite,/Max-Age=31536000; Path=\/; SameSite=Lax; Secure$/);
t.reload();t.maybeTutorial();active(undefined);
t.setPhase('travel');see('resources','roads','fight-duel','forced');t.maybeTutorial();
for(const id of ['resources','roads','fight-duel','forced'])ok(id);
active(undefined);
see('fight-practice');t.maybeTutorial();ok('fight-practice');active(undefined);
see('fight-lethal');t.maybeTutorial();ok('fight-lethal');active(undefined);
see('fight-practice','fight-duel','fight-lethal');t.maybeTutorial();active(undefined);
t.setPhase('combat');see('enemy','card','zones','synergy-preview','energy','piles','resolve');
t.setBusyFlag(true);t.maybeTutorial();active(undefined);t.setBusyFlag(false);
normalDialog.open=true;t.maybeTutorial();active(undefined);normalDialog.open=false;
changelogDialog.open=true;t.maybeTutorial();active(undefined);changelogDialog.open=false;
t.setRecovering(true);t.maybeTutorial();active(undefined);t.setRecovering(false);
t.maybeTutorial();
for(const id of ['enemy','card','zones','synergy-preview','energy','piles','resolve'])ok(id);
active(undefined);
// The six ordinary grid topics have independent IDs and only target a nonempty grid.
const gridTopics=['grid-immediate','grid-round','grid-combat','grid-attack-bonus','grid-defense-bonus','grid-armor'];
for(const id of gridTopics){
  assert.match(byID(id).target,/\[data-grid-active\]/);
  see(id);t.maybeTutorial();ok(id);active(undefined);
  t.maybeTutorial();active(undefined);
}
// History is introduced by the hand card, followed immediately by its grid
// even when empty. A legacy grid acknowledgment cannot bypass the new pair.
cookie+='.grid-history';
see('history-grid');t.maybeTutorial();active(undefined);
assert.doesNotMatch(byID('history-grid').target,/data-grid-active/);
see('history-technique','history-grid','stance');t.maybeTutorial();
ok('history-technique');active('history-grid');
t.reload();see('history-grid','stance');t.maybeTutorial();ok('history-grid');active('stance');
ok('stance');active(undefined);
see('history-technique','history-grid');t.maybeTutorial();active(undefined);
for(const [kind,id] of [['learn','learn'],['upgrade','upgrade'],['remove','forget']]){
  t.setPhase('reward',kind);see(id);t.maybeTutorial();ok(id);active(undefined);
}
// An ordinary shop does not offer armor refinement. The reminder always
// points to Leave shop, and an absent refinement target does not mark it seen.
t.setPhase('shop');see('shop','shop-leave');t.maybeTutorial();ok('shop');ok('shop-leave');active(undefined);
assert(!t.readTutorialCookie().seen.has('shop-refine'));
t.reload();see('shop','shop-leave');t.maybeTutorial();active(undefined);
// If refinable equipment becomes available later, even in the same visit,
// show the new hint once. Previously seen topics and the journey are preserved.
see('shop','shop-refine','shop-leave');t.maybeTutorial();ok('shop-refine');active(undefined);
t.reload();t.maybeTutorial();active(undefined);
// Empty-slot auto-equip must not trigger the new hints. A second received
// item in the same slot triggers the first, even in the middle of a shop visit.
t.setGear('shop',['old'],{boots:'old'});t.setView('game');see('unequipped-item');t.maybeTutorial();active(undefined);
t.setGear('shop',['old','helmet'],{boots:'old',helmet:'helmet'});t.maybeTutorial();active(undefined);
// The original navigation reminder also works for a curse in an empty slot.
t.setGear('aftermath',['curse'],{});t.maybeTutorial();active('unequipped-item');
assert.match(copy.textContent,/occupied or if it is cursed/);t.closeTutorial();

t.setGear('shop',['old','newer','helmet'],{boots:'old',helmet:'helmet'});t.maybeTutorial();active('unequipped-item');
assert.equal(t.activeTarget(),targetBySelector.get(byID('unequipped-item').target));
document.documentElement={dataset:{}};
win.innerWidth=390;win.innerHeight=844;visible=new Set(['#menu-toggle']);t.applyLayout();active('unequipped-item');
assert.equal(t.activeTarget(),targetBySelector.get('#menu-toggle'));
win.innerWidth=1440;win.innerHeight=850;see('unequipped-item');t.applyLayout();active('unequipped-item');
assert.equal(t.activeTarget(),targetBySelector.get(byID('unequipped-item').target));
t.reload();visible=new Set(['#menu-toggle']);t.maybeTutorial();active('unequipped-item');
assert.equal(t.activeTarget(),targetBySelector.get('#menu-toggle')); // collapsed mobile navigation
ok('unequipped-item');active(undefined);
t.reload();see('unequipped-item');t.maybeTutorial();active(undefined);
// Do not target a disabled Equip button during combat. On the gear page,
// wait until equipment can be changed, then point to the actual action.
t.setView('gear');t.setGear('combat',['old','newer'],{boots:'old'},{});see('equip-item');t.maybeTutorial();active(undefined);
t.setGear('aftermath',['old','newer'],{boots:'old'});see('equipment','equip-item');t.maybeTutorial();ok('equipment');ok('equip-item');active(undefined);
t.reload();see('equip-item');t.maybeTutorial();active(undefined);
t.setGear('aftermath',['old','newer'],{boots:'newer'});t.maybeTutorial();active(undefined);
t.setView('deck');see('deck');t.maybeTutorial();ok('deck');active(undefined);
t.setView('gear');see('equipment');t.maybeTutorial();active(undefined);
t.setPhase('finished',null,'practice');see('score');t.maybeTutorial();active(undefined);
t.setPhase('finished');t.maybeTutorial();ok('score');active(undefined);
assert.equal(t.readTutorialCookie().seen.size,35);
// A new independent topic remains unseen for players with all previous hints acknowledged.
assert(!t.readTutorialCookie().seen.has('equip-cursed-item'));
t.setView('gear');see('equip-cursed-item','equip-item');
t.setGear('aftermath',['old'],{boots:'old'});t.maybeTutorial();active(undefined);
t.setGear('aftermath',['curse'],{boots:'curse'});t.maybeTutorial();active(undefined);
t.setGear('combat',['curse'],{},{});t.maybeTutorial();active(undefined);
// Cursed gear in either an occupied or empty slot is eligible; the ordinary
// occupied-slot tutorial must not falsely explain why a curse is unequipped.
t.setGear('aftermath',['old','curse'],{boots:'old'});
assert(!byID('equip-item').when());
t.setView('game');assert(byID('unequipped-item').when());
// The original navigation hint now describes either reason correctly.
assert.match(byID('unequipped-item').text,/occupied or if it is cursed/);
t.maybeTutorial();active(undefined);
t.setView('gear');t.maybeTutorial();active('equip-cursed-item');
assert.equal(t.activeTarget(),targetBySelector.get(byID('equip-cursed-item').target));
t.closeTutorial();
t.setGear('aftermath',['curse'],{});win.innerWidth=390;win.innerHeight=844;
t.maybeTutorial();active('equip-cursed-item');assert.match(copy.textContent,/never equipped automatically, even if the slot is empty/);
assert(Number.parseFloat(modal.style.left)>=12);
ok('equip-cursed-item');active(undefined);
assert(t.readTutorialCookie().seen.has('equip-cursed-item'));
assert.equal(t.readTutorialCookie().seen.size,36);
t.reload();t.setGear('aftermath',['curse','curse2'],{});t.maybeTutorial();active(undefined);
win.innerWidth=1440;win.innerHeight=850;

// Reset clears only tutorial progress; it doesn't send actions or change the journey.
t.setPhase('travel');const before=t.getState();t.setView('about');see('resources','roads');
t.resetTooltips();assert.equal(renderCount,1);assert.equal(t.getView(),'about');assert.equal(t.getState(),before);
assert.equal(resetStatus.hidden,false);assert.equal(resetStatus.textContent,'Tooltips reset.');active(undefined);
t.setView('game');t.maybeTutorial();active('resources');ok('resources');active('roads');
t.reload();t.maybeTutorial();active('roads'); // Acknowledgement required, not merely display.
win.innerWidth=320;win.innerHeight=568;t.placeTutorial();
assert(Number.parseFloat(modal.style.left)>=12);
assert(Number.parseFloat(modal.style.left)+modal.getBoundingClientRect().width<=308);
assert(Number.parseFloat(modal.style.top)+modal.getBoundingClientRect().height<=556);
t.acknowledgeTutorial(true);active(undefined);assert(t.readTutorialCookie().skipped);
t.reload();t.setPhase('combat');see('enemy');t.maybeTutorial();active(undefined);
t.resetTooltips();active('enemy');let prevented=false;
events.cancel({target:{id:'tutorial-dialog'},preventDefault(){prevented=true;}});
assert(prevented);active(undefined);assert(t.readTutorialCookie().skipped);
// Malformed or future cookies are ignored. Unknown IDs cannot enter progress.
cookie='other=x; wf_tutorial=v2.skip';assert.equal(t.readTutorialCookie(),null);
cookie='wf_tutorial=v1.welcome.unknown';assert.deepEqual([...t.readTutorialCookie().seen],['welcome']);
// Cookie blocking leaves the hint chain usable in memory.
blocked=true;t.reload();t.setPhase('travel');see('welcome');t.maybeTutorial();ok('welcome');active(undefined);
t.setPhase('travel');see('resources','roads');t.maybeTutorial();ok('resources');active('roads');
t.acknowledgeTutorial(true);active(undefined);see('forced');t.maybeTutorial();active(undefined);
blocked=false;win.location.protocol='http:';cookie='';t.resetTooltips();ok('forced');assert(!lastWrite.includes('Secure'));
console.log('Tutorial unit checks passed: 36 topics, one active popup, conditional targets, cookie, skip/reset, modal guards, mobile bounds and blocked cookies.');


// A portrait combat tutorial may show the complete overview, but must
// restore the player's compact/expanded choice on dismissal.
document.documentElement={dataset:{layout:'portrait'}};
const enemyTarget=targetBySelector.get(byID('enemy').target);
enemyTarget.closest=selector=>selector==='.combat-overview'?{}:null;
t.setCombatDetails(false);t.setPhase('combat');see('enemy');cookie='';t.resetTooltips();
active('enemy');assert(t.detailsVisible());ok('enemy');assert(!t.detailsVisible());
t.setCombatDetails(true);cookie='';t.resetTooltips();active('enemy');ok('enemy');assert(t.detailsVisible());
t.setCombatDetails(false);
console.log('Portrait tutorial detail expansion is temporary; manual disclosure choice preserved.');

// TCP ports share browser cookies: a test page uses its own tutorial key.
document.documentElement={dataset:{instance:'test'}};
const testCtx=vm.createContext({document,console});
vm.runInContext(source.slice(0,source.lastIndexOf('// Start the application.')),testCtx);
assert.equal(vm.runInContext('testInstance',testCtx),true);
assert.equal(vm.runInContext('tutorialCookie',testCtx),'wf_tutorial_test');
assert.equal(vm.runInContext('guidedGridCookie',testCtx),'wf_guided_grids_test');
cookie='wf_tutorial=v1.skip; wf_tutorial_test=v1.welcome';
assert.equal(vm.runInContext('readTutorialCookie().seen.has("welcome")',testCtx),true);
assert.equal(vm.runInContext('readTutorialCookie().skipped',testCtx),false);
cookie='wf_tutorial=v1.skip';
assert.equal(vm.runInContext('readTutorialCookie()',testCtx),null);
vm.runInContext('tutorialProgress.skipped=true;saveTutorialProgress();setupLanguage();',testCtx);
assert.match(lastWrite,/^wf_tutorial_test=v1.skip;/);
assert.match(document.title,/Test instance/);
console.log('Test instance uses independent tutorial cookie and visible environment title.');

// A failed scroll/modal setup or browser-driven close must not leave an
// invisible tutorial action lock. Failed topics are not recorded as seen.
document.documentElement={dataset:{layout:'standard'}};
cookie='';t.setPhase('combat');see('enemy');
const scroll=enemyTarget.scrollIntoView;
enemyTarget.scrollIntoView=()=>{throw Error('simulated scroll failure');};
t.resetTooltips();active(undefined);
assert(!t.readTutorialCookie().seen.has('enemy'));
t.maybeTutorial();active(undefined);
enemyTarget.scrollIntoView=scroll;
const show=modal.showModal;
modal.showModal=()=>{throw Error('simulated modal failure');};
t.resetTooltips();active(undefined);
assert(!t.readTutorialCookie().seen.has('enemy'));
modal.showModal=show;
t.resetTooltips();active('enemy');
modal.close();t.clearClosedTutorial();active(undefined);
assert(!t.readTutorialCookie().seen.has('enemy'));
t.maybeTutorial();active(undefined);
t.resetTooltips();active('enemy');ok('enemy');
console.log('Failed tutorial setup and unexpected native close release the action lock; reset retries the hint.');

// A new tutorial player must get the grid introduction even after opting
// out of the separate regular-journey contextual tour.
const gridIds=['guided-attack','guided-defense','guided-affinity','guided-synergy'];
const beforeIds=[...gridIds,'guided-enemy-attack','guided-enemy-defense','guided-no-technique'];
const afterIds=['guided-player-defense','guided-player-attack'],allIds=[...beforeIds,...afterIds];
assert.deepEqual(Array.from(t.guidedGridSteps,s=>s.id),allIds);
for(const [i,key] of ['attack','defense','affinity','synergy'].entries()){
  assert.match(byID(gridIds[i]).target,new RegExp('data-technique-grid="'+key+'"'));
}
assert.match(byID('guided-affinity').text,/<b>next<\/b>/);
assert.match(byID('guided-no-technique').target,/\.combat-toolbar \.status-live/);
let located=0;t.mockLocate(explicit=>{assert.equal(explicit,false);located++;});
cookie='wf_tutorial=v1.skip';t.reload();t.setSlot(true);
t.setPhase('travel',null,'tutorial');t.setStep(0);see(...allIds);t.maybeTutorial();active(undefined);
t.setPhase('combat',null,'tutorial');t.setStep(1);t.setPlan(0,0,0);t.maybeTutorial();active(undefined);
t.setStep(0);t.setView('home');t.maybeTutorial();active(undefined);
t.setView('game');t.setBusyFlag(true);t.maybeTutorial();active(undefined);t.setBusyFlag(false);
normalDialog.open=true;t.maybeTutorial();active(undefined);normalDialog.open=false;
win.innerWidth=390;win.innerHeight=700;
document.documentElement.dataset.layout='portrait';
t.maybeTutorial();active('guided-attack');assert.equal(skipLabel.textContent,'Skip lesson tooltips');
const guidedState=t.getState();
for(const id of beforeIds){
  active(id);
  assert.equal(t.activeTarget(),targetBySelector.get(byID(id).target));
  assert(Number.parseFloat(modal.style.left)>=12);
  assert(Number.parseFloat(modal.style.left)+modal.getBoundingClientRect().width<=378);
  assert(Number.parseFloat(modal.style.top)+modal.getBoundingClientRect().height<=688);
  ok(id);
}
active(undefined);assert.equal(located,1);assert.equal(t.getState(),guidedState);
assert(t.readTutorialCookie().skipped);
assert.deepEqual([...t.readTutorialCookie(true).seen],beforeIds);
t.reload();t.maybeTutorial();active(undefined);
// Only the first real contribution from a played technique triggers the
// matching totals hint. Portrait opens the full details just for that hint.
for(const id of afterIds){
  const target=document.querySelector(byID(id).target);
  target.closest=selector=>selector==='.combat-overview'?{}:null;
}
t.setCombatDetails(false);
t.setPlan(0,3,1);t.setBusyFlag(true);t.maybeTutorial();active(undefined);
t.setBusyFlag(false);t.maybeTutorial();active('guided-player-defense');assert(t.detailsVisible());
ok('guided-player-defense');active(undefined);assert(!t.detailsVisible());assert.equal(located,2);
t.reload();t.maybeTutorial();active(undefined);
t.setPlan(2,3,2);t.maybeTutorial();active('guided-player-attack');assert(t.detailsVisible());
ok('guided-player-attack');active(undefined);assert(!t.detailsVisible());assert.equal(located,3);
assert.deepEqual([...t.readTutorialCookie(true).seen],allIds);
t.reload();t.maybeTutorial();active(undefined);
// Existing cookies preserve the old hints. A hybrid triggers both post-play
// topics, not the "no technique played" projection.
cookie='wf_tutorial=v1.skip; wf_guided_grids=v1.'+gridIds.join('.');
t.reload();t.setPlan(2,3,1);t.maybeTutorial();
ok('guided-player-defense');ok('guided-player-attack');active(undefined);
assert.equal(located,4);assert(!t.readTutorialCookie(true).seen.has('guided-no-technique'));
// When no technique has been played, desktop points to the full opponent
// grids instead of opening a hidden portrait planning board.
document.documentElement.dataset.layout='standard';win.innerWidth=1440;win.innerHeight=850;
t.setPlan(0,0,0);see(...allIds);
for(const id of ['guided-enemy-attack','guided-enemy-defense']){
  visible.delete(byID(id).target);visible.add(byID(id).fallbackTarget);
}
t.maybeTutorial();active('guided-enemy-attack');assert.equal(t.activeTarget(),targetBySelector.get(byID('guided-enemy-attack').fallbackTarget));
ok('guided-enemy-attack');active('guided-enemy-defense');
assert.equal(t.activeTarget(),targetBySelector.get(byID('guided-enemy-defense').fallbackTarget));
ok('guided-enemy-defense');ok('guided-no-technique');active(undefined);assert.equal(located,5);
const oldGuidedCookie=cookie;
t.resetTooltipProgress(true,1);assert.equal(cookie,oldGuidedCookie); // No tooltips belong to lesson 2.
t.setStep(0);t.resetTooltipProgress(true,0);t.maybeTutorial();active('guided-attack');assert(t.readTutorialCookie().skipped);
ok('guided-attack');active('guided-defense');
t.acknowledgeTutorial(true);active(undefined);assert.equal(located,6);
assert(t.readTutorialCookie(true).skipped);assert(t.readTutorialCookie().skipped);
t.reload();t.maybeTutorial();active(undefined);
// A guided skip must not suppress the normal tour.
cookie='wf_guided_grids=v1.skip';t.reload();t.setSlot(false);
t.setPhase('combat');see('enemy',...allIds);t.maybeTutorial();active('enemy');
assert.equal(skipLabel.textContent,'Skip tooltips');ok('enemy');active(undefined);
// Cookie blocking still permits all hints to be dismissed.
cookie='';blocked=true;t.reload();t.setSlot(true);
t.setPhase('combat',null,'tutorial');t.setStep(0);t.setPlan(0,0,0);see(...allIds);
t.maybeTutorial();for(const id of beforeIds)ok(id);
active(undefined);t.setPlan(2,3,1);t.maybeTutorial();
for(const id of afterIds)ok(id);
active(undefined);t.maybeTutorial();active(undefined);blocked=false;
console.log('Guided combat hints: pre-play and first attack/defense triggers, compact/full targets, independent persistence, mobile details and return to recommendation passed.');

// Reset from About never changes views or either saved run. Both kinds
// of tooltips are re-enabled, but no hint is displayed until navigation.
t.setSlot(false);t.setPhase('travel');const saved=t.getState();
t.setView('home');t.setView('about');see('learn-the-way','resources','roads');
cookie='wf_tutorial=v1.skip; wf_guided_grids=v1.skip';t.reload();
t.resetTooltips();assert.equal(t.getView(),'about');assert.equal(t.getState(),saved);active(undefined);
assert.equal(t.readTutorialCookie().skipped,false);assert.equal(t.readTutorialCookie().seen.size,0);
assert.equal(t.readTutorialCookie(true).skipped,false);assert.equal(t.readTutorialCookie(true).seen.size,0);
assert.equal(resetStatus.textContent,'Tooltips reset.');
t.setView('home');t.maybeTutorial();ok('learn-the-way');active(undefined);
t.setView('game');t.setView('about');see('resources');t.resetTooltips();
assert.equal(t.getView(),'about');assert.equal(t.getState(),saved);active(undefined);
t.setView('game');t.maybeTutorial();ok('resources');active(undefined);
console.log('About reset stays on About, clears both kinds of tooltips, and preserves the saved run.');

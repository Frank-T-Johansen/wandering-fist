// Dependency-free Web Audio controller tests. No real audio or network needed.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const dir=path.join(__dirname,'../web'),script=fs.readFileSync(path.join(dir,'music.js'),'utf8');
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8'),app=fs.readFileSync(path.join(dir,'app.js'),'utf8');
for(const name of ['title','travel','shop','practice','duel','lethal','master','shop-bell']){
    const bytes=fs.readFileSync(path.join(dir,'music',name+'.mp3'));
    // The title and travel have longer, independently varying ambience loops.
    const limit=name==='shop-bell'?100000:['title','travel'].includes(name)?2100000:1500000;
    assert.ok(bytes.length>10000&&bytes.length<limit,name);
    assert.ok(bytes.toString('ascii',0,3)==='ID3'||bytes[0]===255&&(bytes[1]&224)===224);
    const digest=crypto.createHash('sha256').update(bytes).digest('hex');
    assert.ok(script.includes('/music/'+name+'.mp3?v='+digest),name);
}
assert.ok(html.indexOf('/music.js')<html.indexOf('/app.js'));
assert.match(html,/id="music-toggle"[^>]+aria-pressed="false"/);
assert.match(app,/music\?\.setScene\(view,state,catalog\)/);
assert.match(app,/id="music-volume"/);
assert.match(app,/id="screen-lock-toggle"[^>]+aria-pressed="false"/);

function harness(prefs={},opts={}){
    const state={requests:[],contexts:[],starts:[],startTimes:[],sources:[],stops:[],gains:[],delayed:new Map(),fail:new Set(),suspends:0,resumes:0,permissions:0,detectors:[],events:new Map(),intervals:new Map(),focused:true};
    const doc={hidden:false,visibilityState:'visible',hasFocus:opts.noFocusAPI?undefined:()=>state.focused,addEventListener(name,fn){state.events.set(name,fn);}};
    state.focus=(focused,notify=true)=>{state.focused=focused;if(notify)state.events.get(focused?'focus':'blur')();};
    state.poll=()=>{for(const fn of state.intervals.values())fn();};
    state.hide=hidden=>{doc.hidden=hidden;doc.visibilityState=hidden?'hidden':'visible';return state.events.get('visibilitychange')();};
    class Detector{
        static async requestPermission(){state.permissions++;return opts.permission||'granted';}
        constructor(){this.screenState='unlocked';this.userState='active';state.detectors.push(this);}
        addEventListener(name,fn){this.change=fn;}
        async start(options){this.options=options;if(opts.startFail)throw Error('permission revoked');}
        report(screen,user='active'){this.screenState=screen;this.userState=user;this.change();}
    }
    class Param{
        value=1; events=[];
        constructor(){if(opts.noHold)this.cancelAndHoldAtTime=undefined;}
        setValueAtTime(v,t){this.value=v;this.events.push({type:'set',v,t});}
        linearRampToValueAtTime(v,t){this.target=v;this.events.push({type:'ramp',v,t});}
        cancelAndHoldAtTime(){}
        cancelScheduledValues(){}
        setTargetAtTime(v){this.value=v;}
    }
    class Context{
        constructor(){this.state='suspended';this.destination={};this.currentTime=10;state.contexts.push(this);}
        async resume(){state.resumes++;if(opts.resumeFail)throw Error('gesture unavailable');this.state='running';}
        async suspend(){state.suspends++;if(opts.deferSuspend)await new Promise(resolve=>state.finishSuspend=resolve);this.state='suspended';}
        createGain(){const node={gain:new Param(),connect(){},disconnect(){}};state.gains.push(node);return node;}
        createBufferSource(){
            const source={connect(node){this.destination=node;},disconnect(){this.disconnected=true;},start(t){state.starts.push({name:this.buffer.name,loop:this.loop});state.startTimes.push(t);},stop(t){state.stops.push({name:this.buffer.name,t});}};
            state.sources.push(source);return source;
        }
        async decodeAudioData(data){if(opts.decodeFail)throw Error('invalid');return {name:data,duration:71.2};}
    }
    function response(name){return {ok:!state.fail.has(name),async arrayBuffer(){return name;}};}
    const storage={getItem(k){if(opts.blockStorage)throw Error('blocked');return prefs[k]??null;},setItem(k,v){if(opts.blockStorage)throw Error('blocked');prefs[k]=v;}};
    let intervalID=0;
    const ctx=vm.createContext({localStorage:storage,document:doc,setInterval(fn,ms){assert.equal(ms,1000);const id=++intervalID;state.intervals.set(id,fn);return id;},clearInterval(id){state.intervals.delete(id);},AbortController,IdleDetector:opts.idle?Detector:undefined,addEventListener(name,fn){state.events.set(name,fn);},AudioContext:opts.unsupported?undefined:Context,fetch(url){const name=url.split('/').pop().split('.')[0];state.requests.push(name);if(state.delayed.has(name))return new Promise(resolve=>state.delayed.set(name,()=>resolve(response(name))));return Promise.resolve(response(name));}});
    vm.runInContext(script+'\nthis.music=WF_MUSIC;',ctx);
    return {m:ctx.music,state,prefs};
}
const road={chapter:1,phase:'travel'};
const fight=(fightType,chapter=1)=>({chapter,phase:'combat',combat:{encounter:'watch',fightType,round:1}});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
    const {m,state,prefs}=harness();
    assert.equal(m.info().enabled,false);assert.equal(m.info().volume,35);
    assert.equal(m.sceneFor('home',fight('lethal'),{}),'title');
    for(const phase of ['travel','reward','mercy','aftermath','finished'])assert.equal(m.sceneFor('game',{phase},{}),'travel');
    assert.equal(m.sceneFor('game',{phase:'shop'},{}),'shop');
    assert.equal(m.sceneFor('game',fight('practice'),{}),'practice');
    assert.equal(m.sceneFor('game',fight('duel'),{}),'duel');
    assert.equal(m.sceneFor('game',fight('lethal'),{}),'lethal');
    assert.equal(m.sceneFor('game',fight('duel',4),{}),'master');
    assert.equal(m.sceneFor('game',fight('duel'),{encounters:{watch:{chapter:'final'}}}),'master');
    assert.equal(m.sceneFor('game',fight(undefined),{encounters:{watch:{fightType:'practice'}}}),'practice');
    assert.equal(m.sceneFor('game',fight(undefined),{}),'duel');
    for(const v of ['deck','gear','scores','about','help'])assert.equal(m.sceneFor(v,fight('lethal'),{}),null);
    await m.setScene('game',road,{});await m.activate();
    assert.equal(state.contexts.length,0);assert.equal(state.requests.length,0);
    await m.toggle();assert.equal(prefs['wandering-fist-music'],'on');
    assert.deepEqual(state.requests,['travel']);assert.deepEqual(state.starts,[{name:'travel',loop:true}]);
    await m.setScene('game',fight('practice'),{});assert.deepEqual(state.requests,['travel','practice']);
    assert.equal(state.stops[0].name,'travel');assert.ok(state.stops[0].t>10);
    await m.setScene('game',{...fight('practice'),combat:{...fight('practice').combat,round:4}},{});
    await m.setScene('deck',fight('practice'),{});await m.setScene('game',fight('practice'),{});
    assert.equal(state.starts.length,2);assert.equal(state.requests.length,2);
    m.setVolume(65);assert.equal(prefs['wandering-fist-music-volume'],'65');assert.equal(state.gains[0].gain.value,.65);
    m.setVolume(500);assert.equal(m.info().volume,100);m.setVolume('bad');assert.equal(m.info().volume,100);
    m.setVolume(0);assert.equal(state.gains[0].gain.value,0);
    await m.setScene('game',fight('duel'),{});await m.setScene('game',fight('lethal'),{});await m.setScene('game',fight('duel',4),{});
    assert.equal(state.starts.at(-1).name,'master');
    await m.setScene('home',fight('duel',4),{});assert.equal(state.starts.at(-1).name,'title');
    await m.toggle();assert.equal(state.stops.at(-1).name,'title');assert.equal(m.info().enabled,false);
    await m.setScene('game',road,{});assert.equal(state.requests.length,6);
    await m.toggle();assert.equal(state.starts.at(-1).name,'travel');assert.equal(state.requests.length,7); // older entries were evicted
    assert.equal(m.info().enabled,true);

    // Real four-second overlap: stay on the old scene until the new buffer
    // is ready; the gain ramps must share the same deadline.
    const cross=harness({}, {noHold:true});
    cross.state.fail.add('shop-bell'); // The cue is independent; isolate the music fade here.
    await cross.m.setScene('game',road,{});await cross.m.toggle();
    const c=cross.state,clock=c.contexts[0],shop={phase:'shop'};
    clock.currentTime=12;c.delayed.set('shop',null);
    const shopping=cross.m.setScene('game',shop,{});await tick();
    assert.equal(cross.m.info().playing,'travel');assert.equal(c.stops.length,0);
    clock.currentTime=13;c.delayed.get('shop')();await shopping;
    const roadGain=c.gains[2].gain,shopGain=c.gains[3].gain;
    assert.equal(cross.m.info().playing,'shop');
    assert.deepEqual(roadGain.events.slice(-2),[{type:'set',v:1,t:13},{type:'ramp',v:0,t:17}]);
    assert.deepEqual(shopGain.events.at(-1),{type:'ramp',v:1,t:17});
    assert.equal(c.stops[0].t,17.02);
    await cross.m.setScene('game',{...shop,gold:12},{});
    await cross.m.setScene('gear',shop,{});
    await cross.m.setScene('game',shop,{});
    assert.equal(c.starts.length,2); // purchases and reference views do not restart it
    // Leaving early must hold the interrupted fade at its true current level.
    clock.currentTime=15;await cross.m.setScene('game',road,{});
    assert.deepEqual(shopGain.events.slice(-2),[{type:'set',v:.5,t:15},{type:'ramp',v:0,t:19}]);
    assert.deepEqual(c.gains[4].gain.events.at(-1),{type:'ramp',v:1,t:19});
    assert.deepEqual(c.requests,['travel','shop-bell','shop']); // cached travel buffer; bell failure is harmless
    // Disable even while multiple previous sources are still fading.
    clock.currentTime=16;await cross.m.toggle();
    const offStops=c.stops.slice(-3);
    assert.deepEqual(offStops.map(s=>s.name),['travel','shop','travel']);
    assert.ok(offStops.every(s=>Math.abs(s.t-16.2)<1e-9));
    assert.ok(c.gains.slice(2).every(g=>g.gain.events.at(-1).v===0));

    // A failed incoming theme must leave existing music intact.
    const recover=harness();await recover.m.toggle();
    recover.state.fail.add('shop');await recover.m.setScene('game',shop,{});
    assert.equal(recover.m.info().failed,true);assert.equal(recover.m.info().playing,'title');
    assert.equal(recover.state.stops.length,0);
    await recover.m.setScene('game',road,{});assert.equal(recover.m.info().playing,'travel');

    // The entrance bell is a one-shot source on the same volume/mute bus.
    // It is scheduled independently of the (potentially slow) shop download.
    const bell=harness(),bstate=bell.state;
    await bell.m.setScene('game',road,{});await bell.m.toggle();
    const visit={phase:'shop',chapter:1,step:2,encounter:'merchant',revision:5};
    const cues=()=>bstate.starts.filter(s=>s.name==='shop-bell');
    bstate.contexts[0].currentTime=20;bstate.delayed.set('shop',null);
    const loadingShop=bell.m.setScene('game',visit,{});await tick();
    assert.deepEqual(cues(),[{name:'shop-bell',loop:false}]);
    const bellNode=bstate.sources.find(s=>s.buffer?.name==='shop-bell');
    assert.equal(bstate.startTimes[bstate.starts.findIndex(s=>s.name==='shop-bell')],21);
    assert.equal(bellNode.destination,bstate.gains[0]); // same master volume
    assert.equal(bell.m.info().playing,'travel'); // music still loading
    bstate.delayed.get('shop')();bstate.delayed.delete('shop');await loadingShop;
    assert.equal(bell.m.info().playing,'shop');
    bellNode.onended();assert.equal(bellNode.disconnected,true);
    bstate.contexts[0].currentTime=100; // past an entire music loop
    await bell.m.setScene('game',{...visit,gold:2,revision:6},{});
    await bell.m.setScene('gear',visit,{});
    await bell.m.setScene('game',visit,{});
    await bell.m.setScene('home',visit,{});
    await bell.m.setScene('game',visit,{});await tick();
    assert.equal(cues().length,1);
    assert.equal(bstate.requests.filter(n=>n==='shop-bell').length,1);
    await bell.m.setScene('game',road,{});
    const nextVisit={...visit,step:4};
    await bell.m.setScene('game',nextVisit,{});await tick();
    assert.equal(cues().length,2);assert.equal(bstate.requests.filter(n=>n==='shop-bell').length,1);
    await bell.m.toggle();assert.ok(bstate.stops.some(s=>s.name==='shop-bell'&&s.t===undefined));
    await bell.m.toggle();await tick();assert.equal(cues().length,2);

    // No cue when entering with music off, including enabling it mid-visit.
    const silent=harness();await silent.m.setScene('game',visit,{});
    assert.equal(silent.state.requests.length,0);
    await silent.m.toggle();await tick();
    assert.ok(!silent.state.requests.includes('shop-bell'));
    assert.equal(silent.state.starts[0].name,'shop');

    // A pending cue is cancelled on departure, backgrounding or mute,
    // without affecting the music controller or replaying on resume.
    for(const reason of ['leave','hide','off','late']){
        const stale=harness(),ss=stale.state;await stale.m.toggle();
        ss.delayed.set('shop-bell',null);
        await stale.m.setScene('game',visit,{});await tick();
        if(reason==='leave')await stale.m.setScene('game',road,{});
        if(reason==='hide')await ss.hide(true);
        if(reason==='off')await stale.m.toggle();
        if(reason==='late')ss.contexts[0].currentTime+=4;
        ss.delayed.get('shop-bell')();await tick();
        if(reason==='hide'){await ss.hide(false);await tick();}
        if(reason==='off'){await stale.m.toggle();await tick();}
        assert.ok(!ss.starts.some(s=>s.name==='shop-bell'),reason);
        assert.equal(stale.m.info().failed,false,reason);
    }
    // Failure of the cue alone must not silence or mark the score as failed.
    const noCue=harness();await noCue.m.toggle();noCue.state.fail.add('shop-bell');
    await noCue.m.setScene('game',visit,{});await tick();
    assert.equal(noCue.m.info().playing,'shop');assert.equal(noCue.m.info().failed,false);
    assert.ok(!noCue.state.starts.some(s=>s.name==='shop-bell'));

    // Saved On preference must still wait for a user gesture after reload.
    const reload=harness({'wandering-fist-music':'on','wandering-fist-music-volume':'42'});
    await reload.m.setScene('game',fight('lethal'),{});
    assert.equal(reload.state.contexts.length,0);assert.equal(reload.state.requests.length,0);
    await reload.m.activate();assert.equal(reload.state.starts[0].name,'lethal');assert.equal(reload.state.gains[0].gain.value,.42);

    // Ignore a slower download for an obsolete scene or after disabling.
    const race=harness();
    race.state.delayed.set('title',null);
    const initial=race.m.toggle();await tick();
    await race.m.setScene('game',fight('lethal'),{});
    assert.equal(race.state.starts[0].name,'lethal');
    race.state.delayed.get('title')();await initial;
    assert.equal(race.state.starts.length,1);
    race.state.delayed.set('duel',null);
    const next=race.m.setScene('game',fight('duel'),{});await tick();
    await race.m.toggle();race.state.delayed.get('duel')();await next;
    assert.equal(race.state.starts.length,1);assert.equal(race.m.info().enabled,false);

    // The visibility fallback pauses the existing AudioContext, preserving
    // loop position and crossfade state. No new track or fetch on return.
    const visibility=harness();
    await visibility.m.toggle();
    const v=visibility.state;
    await v.hide(true);assert.equal(v.contexts[0].state,'suspended');
    assert.equal(v.gains[1].gain.value,0);assert.equal(visibility.m.info().playing,null);
    assert.equal(visibility.m.info().enabled,true);
    await v.hide(false);await tick();
    assert.equal(v.contexts[0].state,'running');assert.equal(v.gains[1].gain.value,1);
    assert.equal(visibility.m.info().playing,'title');
    assert.equal(v.starts.length,1);assert.equal(v.requests.length,1);
    // Two notifications before the first no-op transition settles.
    v.hide(false);v.hide(true);await tick();assert.equal(v.contexts[0].state,'suspended');
    await v.hide(false);await tick();assert.equal(v.contexts[0].state,'running');
    await v.hide(true);await visibility.m.setScene('game',fight('duel'),{});
    assert.deepEqual(v.requests,['title']);await v.hide(false);await tick();
    assert.equal(v.starts.at(-1).name,'duel');assert.equal(v.requests.length,2);
    await v.hide(true);await visibility.m.toggle();const resumes=v.resumes;
    await v.hide(false);await tick();
    assert.equal(v.resumes,resumes);assert.equal(v.contexts[0].state,'suspended');
    assert.equal(visibility.m.info().enabled,false);
    await visibility.m.toggle();assert.equal(v.contexts[0].state,'running');
    v.events.get('pagehide')();await tick();assert.equal(v.contexts[0].state,'suspended');
    v.events.get('pageshow')();await tick();assert.equal(v.contexts[0].state,'running');

    // Android can minimize without reporting a hidden document. Window blur
    // and mobile/Chromium lifecycle signals independently suspend the loop.
    const background=harness();const b=background.state;
    assert.equal(b.intervals.size,0);
    await background.m.toggle();assert.equal(b.intervals.size,1);
    b.focus(false);assert.equal(b.gains[1].gain.value,0);await tick();
    assert.equal(b.contexts[0].state,'suspended');
    b.focus(true);await tick();assert.equal(b.contexts[0].state,'running');
    assert.equal(b.starts.length,1);assert.equal(b.requests.length,1);
    // No visibility or blur event: the low-frequency focus check can detect it.
    b.focus(false,false);b.poll();await tick();assert.equal(b.contexts[0].state,'suspended');
    b.focus(true,false);b.poll();await tick();assert.equal(b.contexts[0].state,'running');
    assert.equal(b.starts.length,1);
    b.events.get('freeze')();await tick();assert.equal(b.contexts[0].state,'suspended');
    b.focus(true);await tick();assert.equal(b.contexts[0].state,'suspended');
    b.events.get('resume')();await tick();assert.equal(b.contexts[0].state,'running');
    // Focus must not defeat a hidden page, and a newly visible but unfocused
    // document must remain suspended until it actually regains focus.
    await b.hide(true);b.focus(false);b.focus(true);await tick();
    assert.equal(b.contexts[0].state,'suspended');
    b.focus(false,false);await b.hide(false);await tick();
    assert.equal(b.contexts[0].state,'suspended');
    b.focus(true);await tick();assert.equal(b.contexts[0].state,'running');
    // A genuine interaction recovers a stale blur event.
    b.focus(false);await tick();b.focus(true,false);await background.m.activate();
    assert.equal(b.contexts[0].state,'running');assert.equal(b.starts.length,1);
    await background.m.toggle();assert.equal(b.intervals.size,0);
    b.focus(false);await tick();const offResumes=b.resumes;
    b.focus(true);await tick();assert.equal(b.resumes,offResumes);
    // On a browser without document.hasFocus, focus events still work.
    const eventsOnly=harness({}, {noFocusAPI:true});await eventsOnly.m.toggle();
    assert.equal(eventsOnly.state.intervals.size,0);
    eventsOnly.state.focus(false);await tick();assert.equal(eventsOnly.state.contexts[0].state,'suspended');
    eventsOnly.state.focus(true);await tick();assert.equal(eventsOnly.state.contexts[0].state,'running');

    // A visible page after reload still cannot autoplay until a gesture.
    const waiting=harness({'wandering-fist-music':'on'});
    await waiting.state.hide(true);await waiting.state.hide(false);
    assert.equal(waiting.state.contexts.length,0);assert.equal(waiting.state.requests.length,0);

    // Hide during a decode/download cannot produce audible playback.
    const hiddenLoad=harness();hiddenLoad.state.delayed.set('title',null);
    const pendingLoad=hiddenLoad.m.toggle();await tick();
    await hiddenLoad.state.hide(true);hiddenLoad.state.delayed.get('title')();await pendingLoad;
    assert.equal(hiddenLoad.state.starts.length,0);
    await hiddenLoad.state.hide(false);await tick();assert.equal(hiddenLoad.state.starts.length,1);

    // Rapid return while the hardware is still suspending must end running,
    // without restarting the loop.
    const rapid=harness({}, {deferSuspend:true});await rapid.m.toggle();
    const suspending=rapid.state.hide(true);
    rapid.state.hide(false);rapid.state.finishSuspend();await suspending;await tick();
    assert.equal(rapid.state.contexts[0].state,'running');assert.equal(rapid.state.starts.length,1);

    // If a platform refuses automatic resume, a later gesture can recover.
    const retryOptions={},retry=harness({},retryOptions);await retry.m.toggle();await retry.state.hide(true);
    retryOptions.resumeFail=true;await retry.state.hide(false);assert.equal(retry.state.contexts[0].state,'suspended');
    retryOptions.resumeFail=false;await retry.m.activate();assert.equal(retry.state.contexts[0].state,'running');
    assert.equal(retry.state.starts.length,1);
    // Idle Detection is an explicit opt-in, not an automatic permission
    // prompt on music enable; only screenState, never userState, pauses.
    assert.equal(visibility.m.info().screenLockAvailable,false);
    const lock=harness({}, {idle:true});
    await lock.m.toggle();assert.equal(lock.state.permissions,0);assert.equal(lock.state.detectors.length,0);
    await lock.m.toggleScreenLock();await tick();
    assert.equal(lock.state.permissions,1);assert.equal(lock.m.info().screenLockEnabled,true);
    const d=lock.state.detectors[0];assert.equal(d.options.threshold,60000);
    d.report('unlocked','idle');await tick();assert.equal(lock.state.contexts[0].state,'running');
    d.report('locked','idle');await tick();assert.equal(lock.state.contexts[0].state,'suspended');
    lock.state.focus(false);lock.state.focus(true);await tick();
    assert.equal(lock.state.contexts[0].state,'suspended');
    // Unlocking while the tab is hidden must not resume, nor should showing a locked tab.
    await lock.state.hide(true);d.report('unlocked');await tick();assert.equal(lock.state.contexts[0].state,'suspended');
    d.report('locked');await tick();await lock.state.hide(false);assert.equal(lock.state.contexts[0].state,'suspended');
    d.report('unlocked');await tick();assert.equal(lock.state.contexts[0].state,'running');assert.equal(lock.state.starts.length,1);
    await lock.m.toggleScreenLock();assert.equal(d.options.signal.aborted,true);
    assert.equal(lock.m.info().screenLockEnabled,false);
    d.report('locked');await tick();assert.equal(lock.state.contexts[0].state,'running');
    // Permission denial is harmless and the visibility fallback still works.
    const denied=harness({}, {idle:true,permission:'denied'});
    await denied.m.toggleScreenLock();assert.equal(denied.m.info().screenLockFailed,true);
    assert.equal(denied.state.detectors.length,0);
    await denied.m.toggle();await denied.state.hide(true);assert.equal(denied.state.contexts[0].state,'suspended');
    const revoked=harness({'wandering-fist-music':'on','wandering-fist-screen-lock':'on'},{idle:true,startFail:true});
    await revoked.m.activate();await tick();assert.equal(revoked.m.info().screenLockFailed,true);
    assert.equal(revoked.m.info().screenLockEnabled,false);assert.equal(revoked.state.permissions,0);
    assert.equal(revoked.m.info().playing,'title');
    const saved=harness({'wandering-fist-music':'on','wandering-fist-screen-lock':'on'},{idle:true});
    assert.equal(saved.state.detectors.length,0);
    await saved.m.activate();await tick();assert.equal(saved.state.detectors.length,1);
    assert.equal(saved.state.permissions,0);
    await saved.m.toggle();assert.equal(saved.state.detectors[0].options.signal.aborted,true);
    console.log('Visibility, focus and lifecycle pause/resume, suspended loop continuity, races, explicit lock permission, denial, stale callbacks and manual-off behavior passed.');

    // Failure stays local: do not repeat failed requests on every render.
    const failure=harness();
    failure.state.fail.add('title');await failure.m.toggle();
    assert.equal(failure.m.info().failed,true);assert.equal(failure.state.starts.length,0);
    await failure.m.activate();assert.equal(failure.state.requests.length,1);
    await failure.m.setScene('game',road,{});
    assert.equal(failure.state.starts[0].name,'travel');assert.equal(failure.m.info().failed,false);
    const blocked=harness({}, {blockStorage:true});await blocked.m.toggle();blocked.m.setVolume(25);assert.equal(blocked.m.info().volume,25);
    const unsupported=harness({}, {unsupported:true});assert.equal(unsupported.m.info().available,false);await unsupported.m.activate();assert.equal(unsupported.state.requests.length,0);
    console.log('Seven soundtrack hashes and entrance cue, lazy opt-in, gestures, scene selection, crossfades, no round resets, preference, race and failure isolation passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

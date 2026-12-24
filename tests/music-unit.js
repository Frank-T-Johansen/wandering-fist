// Dependency-free Web Audio controller tests. No real audio or network needed.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const dir=path.join(__dirname,'../web'),script=fs.readFileSync(path.join(dir,'music.js'),'utf8');
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8'),app=fs.readFileSync(path.join(dir,'app.js'),'utf8');
for(const name of ['title','travel','practice','duel','lethal','master']){
    const bytes=fs.readFileSync(path.join(dir,'music',name+'.mp3'));
    assert.ok(bytes.length>10000&&bytes.length<1500000);
    assert.ok(bytes.toString('ascii',0,3)==='ID3'||bytes[0]===255&&(bytes[1]&224)===224);
    const digest=crypto.createHash('sha256').update(bytes).digest('hex');
    assert.ok(script.includes('/music/'+name+'.mp3?v='+digest),name);
}
assert.ok(html.indexOf('/music.js')<html.indexOf('/app.js'));
assert.match(html,/id="music-toggle"[^>]+aria-pressed="false"/);
assert.match(app,/music\?\.setScene\(view,state,catalog\)/);
assert.match(app,/id="music-volume"/);

function harness(prefs={},opts={}){
    const state={requests:[],contexts:[],starts:[],stops:[],gains:[],delayed:new Map(),fail:new Set()};
    class Param{
        value=1;
        setValueAtTime(v){this.value=v;}
        linearRampToValueAtTime(v){this.target=v;}
        cancelAndHoldAtTime(){}
        cancelScheduledValues(){}
        setTargetAtTime(v){this.value=v;}
    }
    class Context{
        constructor(){this.state='suspended';this.destination={};this.currentTime=10;state.contexts.push(this);}
        async resume(){if(opts.resumeFail)throw Error('gesture unavailable');this.state='running';}
        createGain(){const node={gain:new Param(),connect(){},disconnect(){}};state.gains.push(node);return node;}
        createBufferSource(){
            return {connect(){},disconnect(){},start(){state.starts.push({name:this.buffer.name,loop:this.loop});},stop(t){state.stops.push({name:this.buffer.name,t});}};
        }
        async decodeAudioData(data){if(opts.decodeFail)throw Error('invalid');return {name:data,duration:71.2};}
    }
    function response(name){return {ok:!state.fail.has(name),async arrayBuffer(){return name;}};}
    const storage={getItem(k){if(opts.blockStorage)throw Error('blocked');return prefs[k]??null;},setItem(k,v){if(opts.blockStorage)throw Error('blocked');prefs[k]=v;}};
    const ctx=vm.createContext({localStorage:storage,AudioContext:opts.unsupported?undefined:Context,fetch(url){const name=url.split('/').pop().split('.')[0];state.requests.push(name);if(state.delayed.has(name))return new Promise(resolve=>state.delayed.set(name,()=>resolve(response(name))));return Promise.resolve(response(name));}});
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
    for(const phase of ['travel','reward','shop','mercy','aftermath','finished'])assert.equal(m.sceneFor('game',{phase},{}),'travel');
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

    // Failure stays local: do not repeat failed requests on every render.
    const failure=harness();
    failure.state.fail.add('title');await failure.m.toggle();
    assert.equal(failure.m.info().failed,true);assert.equal(failure.state.starts.length,0);
    await failure.m.activate();assert.equal(failure.state.requests.length,1);
    await failure.m.setScene('game',road,{});
    assert.equal(failure.state.starts[0].name,'travel');assert.equal(failure.m.info().failed,false);
    const blocked=harness({}, {blockStorage:true});await blocked.m.toggle();blocked.m.setVolume(25);assert.equal(blocked.m.info().volume,25);
    const unsupported=harness({}, {unsupported:true});assert.equal(unsupported.m.info().available,false);await unsupported.m.activate();assert.equal(unsupported.state.requests.length,0);
    console.log('Six soundtrack hashes, lazy opt-in, gestures, scene selection, crossfades, no round resets, preference, race and failure isolation passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

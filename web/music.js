'use strict';
// All sound is local, optional and independent of the saved journey. The
// controller is intentionally isolated from gameplay and score submission.
const WF_MUSIC=(()=>{
  const tracks=Object.freeze({
    title:'/music/title.mp3?v=ec3752e8daf22dcce6abe912ef2eafaef86cd85c5851b715f1549ce4d1868290',
    travel:'/music/travel.mp3?v=62e1e49f93e5cdb15243a45d22468ca7b7e1c704212b3008a42311b681a14104',
    shop:'/music/shop.mp3?v=6d97998d1c8974db1ab322a408d97d3159ad8671fb7e651319fafcab0fab71ab',
    practice:'/music/practice.mp3?v=31dc94d3deaaf2dbf7074d970a63f3d5605994e2b599172bb6d4f2078ba219f1',
    duel:'/music/duel.mp3?v=4ffef6a2d352e3037d835d5b226677109d43d13a827c6ea9ed29220cafa64ade',
    lethal:'/music/lethal.mp3?v=169a7a29d39593886c7e88b2ece958df5d67dcaa76f6488189aa93b272f1a401',
    master:'/music/master.mp3?v=cd9d44724bbe9acf36732e4dbac3f2dcb2ee96d173714908a2b608b00656ee5c'
  });
  const shopBellURL='/music/shop-bell.mp3?v=fd66fb84ca65f5f3f1f20af250d63bd2d9bdacb007489ad441455f3f27b215f2';
  const key='wandering-fist-music',levelKey='wandering-fist-music-volume',lockKey='wandering-fist-screen-lock';
  const storageGet=k=>{try{return localStorage.getItem(k);}catch{return null;}};
  const storageSet=(k,v)=>{try{localStorage.setItem(k,String(v));}catch{/* Local preference remains usable. */}};
  const AudioContextClass=globalThis.AudioContext||globalThis.webkitAudioContext;
  let enabled=storageGet(key)==='on';
  const savedVolume=storageGet(levelKey);
  let volume=savedVolume===null||!Number.isFinite(Number(savedVolume))?35:Math.max(0,Math.min(100,Number(savedVolume)));
  let context=null,master=null,gate=null,desired='title',current=null,generation=0,pending=null,failed=null;
  const crossfadeSeconds=4,startFadeSeconds=.8,offFadeSeconds=.18;
  // Track the outgoing sources as well as the current one. Turning music
  // off during a transition must silence every still-audible source.
  const voices=new Set();
  // The short entrance cue is independent of looping music and its LRU cache.
  let shopVisit=null,bellEpoch=0,bellSource=null,bellBuffer=null,bellLoading=null;
  // Browser visibility, focus and lifecycle signals are best effort. Explicit
  // lock detection is optional and only requests permission on its own button.
  const doc=globalThis.document,IdleDetectorClass=globalThis.IdleDetector;
  const lockAvailable=()=>typeof IdleDetectorClass==='function'&&typeof IdleDetectorClass.requestPermission==='function'&&typeof globalThis.AbortController==='function'&&globalThis.isSecureContext!==false;
  let lockEnabled=lockAvailable()&&storageGet(lockKey)==='on',lockBusy=false,lockFailed=false,idleRun=null,screenLocked=false,pageAway=false,frozen=false,windowBlurred=false;
  let activated=false,resumeAfterPause=false,backgroundJob=null,backgroundRevision=0,backgroundTransition=null;
  const hidden=()=>pageAway||frozen||doc?.hidden===true||doc?.visibilityState==='hidden';
  const blocked=()=>hidden()||windowBlurred||screenLocked;
  let focusTimer=null;
  function readFocus(){
    // Some mobile browsers do not deliver every focus/visibility event.
    if(!enabled||!activated||hidden()||typeof doc?.hasFocus!=='function')return;
    const blurred=!doc.hasFocus();
    if(blurred!==windowBlurred){windowBlurred=blurred;return syncBackground();}
  }
  function startFocusCheck(){
    if(focusTimer===null&&typeof doc?.hasFocus==='function'&&typeof globalThis.setInterval==='function'){
      focusTimer=globalThis.setInterval(readFocus,1000);
    }
  }
  function stopFocusCheck(){
    if(focusTimer!==null){globalThis.clearInterval(focusTimer);focusTimer=null;}
  }
  function setBlurred(value){
    if(windowBlurred!==value){windowBlurred=value;return syncBackground();}
  }
  function refreshVisibility(){
    // Returning from another app or the back-forward cache may not emit focus.
    if(!hidden()&&typeof doc?.hasFocus==='function')windowBlurred=!doc.hasFocus();
    return syncBackground();
  }
  const decoded=new Map(),loading=new Map();
  let onChange=()=>{};
  const available=()=>typeof AudioContextClass==='function';
  const info=()=>({enabled,volume,available:available(),failed:failed===desired,
    playing:blocked()||context?.state!=='running'?null:current?.name||null,
    screenLockAvailable:lockAvailable(),screenLockEnabled:lockEnabled,screenLockBusy:lockBusy,screenLockFailed:lockFailed});
  function muteBackground(){
    // Mute synchronously even if suspending the hardware takes time.
    if(gate&&context)gate.gain.setValueAtTime(blocked()?0:1,context.currentTime);
  }
  function syncBackground(){
    backgroundRevision++;muteBackground();
    if(blocked())cancelBell(); // Do not replay an interrupted entrance cue on return.
    onChange();
    if(!context||!activated)return;
    if(backgroundJob)return backgroundJob;
    // Serialize transitions: a rapid hide/show must not race suspend/resume.
    let processed=backgroundRevision;
    backgroundJob=(async()=>{
      for(;;){
        processed=backgroundRevision;
        const pause=blocked();
        if(pause){
          resumeAfterPause=true;
          if(context.state==='running'){backgroundTransition='suspend';await context.suspend();backgroundTransition=null;}
        }else if(resumeAfterPause&&enabled){
          if(context.state!=='running'){backgroundTransition='resume';await context.resume();backgroundTransition=null;}
          if(context.state==='running')resumeAfterPause=false;
        }
        if(processed===backgroundRevision)break;
      }
    })().catch(()=>{/* A browser may require another gesture to resume. */}).finally(()=>{
      backgroundJob=null;backgroundTransition=null;muteBackground();
      if(processed!==backgroundRevision){syncBackground();return;}
      if(!blocked()&&enabled&&context.state==='running')update();
      onChange();
    });
    return backgroundJob;
  }
  function stopIdle(){
    const run=idleRun;idleRun=null;run?.controller.abort();
    if(screenLocked){screenLocked=false;syncBackground();}
  }
  async function startIdle(){
    if(!enabled||!activated||!lockEnabled||idleRun)return;
    let run;
    try{
      const detector=new IdleDetectorClass(),controller=new AbortController();
      run={detector,controller};idleRun=run;
      const changed=()=>{
        if(idleRun!==run)return;
        const locked=detector.screenState==='locked';
        // Do not pause for userState==='idle': the player may be planning.
        if(screenLocked!==locked){screenLocked=locked;syncBackground();}
      };
      detector.addEventListener('change',changed);
      await detector.start({threshold:60000,signal:controller.signal});
      changed();
    }catch{
      if(run&&idleRun!==run)return; // Disabling while start is in flight.
      stopIdle();lockEnabled=false;lockFailed=true;storageSet(lockKey,'off');onChange();
    }
  }
  async function toggleScreenLock(){
    if(!lockAvailable()||lockBusy)return;
    lockFailed=false;
    if(lockEnabled){
      lockEnabled=false;storageSet(lockKey,'off');stopIdle();onChange();return;
    }
    lockBusy=true;onChange();
    try{
      if(await IdleDetectorClass.requestPermission()!=='granted'){lockFailed=true;return;}
      lockEnabled=true;storageSet(lockKey,'on');
      if(enabled&&activated)startIdle();
    }catch{lockFailed=true;}
    finally{lockBusy=false;onChange();}
  }
  function sceneFor(view,state,catalog){
    if(view==='home')return 'title';
    // Reference views retain the last primary scene, including during a fight.
    if(view!=='game')return null;
    if(state?.phase==='shop')return 'shop';
    if(state?.phase!=='combat'||!state.combat)return 'travel';
    const encounter=catalog?.encounters?.[state.combat.encounter||state.encounter];
    if(state.chapter===4||encounter?.chapter==='final')return 'master';
    const kind=state.combat.fightType||encounter?.fightType;
    return kind==='practice'||kind==='lethal'?kind:'duel';
  }
  function cache(name,buffer){
    decoded.delete(name);decoded.set(name,buffer);
    // At most two decoded tracks cached; avoid holding the full score in RAM.
    while(decoded.size>2)decoded.delete(decoded.keys().next().value);
    return buffer;
  }
  async function fetchBuffer(url){
    const response=await fetch(url,{credentials:'same-origin'});
    if(!response.ok)throw new Error('Music download failed.');
    const buffer=await context.decodeAudioData(await response.arrayBuffer());
    if(!buffer||!Number.isFinite(buffer.duration)||buffer.duration<=0)throw new Error('Music decode failed.');
    return buffer;
  }
  function bufferFor(name){
    if(decoded.has(name))return Promise.resolve(cache(name,decoded.get(name)));
    if(!loading.has(name)){
      const job=Promise.resolve().then(()=>fetchBuffer(tracks[name]))
        .then(buffer=>cache(name,buffer)).finally(()=>loading.delete(name));
      loading.set(name,job);
    }
    return loading.get(name);
  }
  function bellFor(){
    if(bellBuffer)return Promise.resolve(bellBuffer);
    if(!bellLoading)bellLoading=fetchBuffer(shopBellURL)
      .then(buffer=>{bellBuffer=buffer;return buffer;}).finally(()=>bellLoading=null);
    return bellLoading;
  }
  function cancelBell(){
    bellEpoch++;
    const source=bellSource;bellSource=null;
    if(source){try{source.stop();}catch{/* Already ended. */}}
  }
  async function ringBell(){
    cancelBell();
    if(!enabled||blocked()||context?.state!=='running')return;
    const epoch=bellEpoch,entryTime=context.currentTime;
    try{
      const buffer=await bellFor();
      if(epoch!==bellEpoch||!enabled||blocked()||desired!=='shop'||context.state!=='running')return;
      // Play about one second after entry, or as soon as decoded if slightly
      // late. Skip an excessively late arrival rather than ringing mid-visit.
      const now=context.currentTime;
      if(now>entryTime+3)return;
      const source=context.createBufferSource();
      source.buffer=buffer;source.loop=false;source.connect(master);
      source.onended=()=>{if(bellSource===source)bellSource=null;source.disconnect();};
      source.start(Math.max(entryTime+1,now));bellSource=source;
    }catch{/* A missing cue must not interfere with music or gameplay. */}
  }
  function ramp(voice,to,seconds,t){
    // Calculate the actual instantaneous gain from our own automation.
    // AudioParam.value is not consistently the current ramp value on browsers
    // without cancelAndHoldAtTime (notably older mobile browsers).
    const r=voice.ramp;
    const from=r.end<=t?r.to:r.start>=t?r.from:
      r.from+(r.to-r.from)*(t-r.start)/(r.end-r.start);
    const p=voice.gain.gain;
    if(typeof p.cancelAndHoldAtTime==='function')p.cancelAndHoldAtTime(t);
    else p.cancelScheduledValues(t);
    p.setValueAtTime(from,t);p.linearRampToValueAtTime(to,t+seconds);
    voice.ramp={from,to,start:t,end:t+seconds};
  }
  function stopNow(voice){
    voices.delete(voice);
    try{voice.source.stop();}catch{/* Already stopped. */}
  }
  function fadeOut(voice,seconds,t){
    if(!voice)return;
    const stopAt=t+seconds+.02;
    // Never extend an older fade after another rapid scene change.
    if(voice.stopAt!==null&&voice.stopAt<=stopAt)return;
    try{
      ramp(voice,0,seconds,t);
      voice.source.stop(stopAt);voice.stopAt=stopAt;
    }catch{stopNow(voice);}
  }
  function stop(){
    generation++;pending=null;current=null;cancelBell();
    const immediate=blocked()||context?.state!=='running';
    for(const voice of voices){
      if(immediate)stopNow(voice);
      else fadeOut(voice,offFadeSeconds,context.currentTime);
    }
  }
  async function update(){
    if(!enabled||blocked()||!context||context.state!=='running'||current?.name===desired||pending?.name===desired||failed===desired)return;
    const name=desired,token=++generation;
    pending={name,token};
    try{
      const buffer=await bufferFor(name);
      if(!enabled||blocked()||generation!==token||desired!==name||context.state!=='running')return;
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=buffer;source.loop=true;source.connect(gain);gain.connect(master);
      const t=context.currentTime;
      const old=current;
      const voice={name,source,gain,ramp:{from:0,to:0,start:t,end:t},stopAt:null};
      gain.gain.setValueAtTime(0,t);
      ramp(voice,1,old?crossfadeSeconds:startFadeSeconds,t);
      source.onended=()=>{voices.delete(voice);source.disconnect();gain.disconnect();};
      source.start(t);voices.add(voice);current=voice;
      // Wait until the new track is decoded and started before fading the old.
      // Both ramps overlap for four seconds. Older outgoing voices keep their
      // existing (earlier) deadlines if the scene changes again.
      fadeOut(old,crossfadeSeconds,t);
    }catch{
      if(generation===token){
        // Keep the previous scene audible if the new download fails.
        failed=name;onChange();
      }
    }finally{if(pending?.token===token)pending=null;}
  }
  function setScene(view,state,catalog){
    const next=sceneFor(view,state,catalog);
    // A purchase updates the revision, not the encounter identity. Retain
    // this key while browsing reference views or Home during the same visit.
    const visit=state?.phase==='shop'?JSON.stringify([state.mode,state.chapter,state.step,state.encounter]):null;
    if(visit===null)shopVisit=null;
    const entering=next==='shop'&&visit!==shopVisit;
    if(entering)shopVisit=visit;
    if(!next)return;
    let job;
    if(next!==desired){
      if(next!=='shop')cancelBell();
      desired=next;generation++;pending=null;failed=null;onChange();
      job=update();
    }
    if(entering)ringBell();
    return job;
  }
  async function activate(){
    // Only invoked from a user gesture. Never attempt autoplay on page load.
    if(!enabled||!available()||hidden()||screenLocked)return;
    // A trusted interaction with the game is also evidence that it is in the
    // foreground, even if the browser failed to dispatch its focus event.
    if(windowBlurred)setBlurred(false);
    try{
      if(!context){
        context=new AudioContextClass();
        master=context.createGain();master.gain.value=volume/100;
        gate=context.createGain();master.connect(gate);gate.connect(context.destination);muteBackground();
      }
      // An automatic resume may be awaiting a user gesture. Retry it while
      // handling this trusted gesture, then let the queued transition settle.
      if(backgroundTransition==='resume'&&context.state!=='running'&&!blocked())await context.resume();
      if(backgroundJob)await backgroundJob;
      if(!enabled||blocked())return;
      if(context.state!=='running')await context.resume();
      if(context.state==='running'){
        activated=true;if(enabled){startIdle();startFocusCheck();}
        if(blocked()){await syncBackground();return;}
        resumeAfterPause=false;
        if(enabled)await update();
      }
    }catch{
      // Audio failure must never block or alter the journey. The toggle can
      // be used to try again, and a user gesture can unlock a suspended device.
      if(enabled){failed=desired;onChange();}
    }
  }
  function toggle(){
    enabled=!enabled;storageSet(key,enabled?'on':'off');failed=null;onChange();
    if(!enabled){stop();stopIdle();stopFocusCheck();return;}
    return activate();
  }
  function setVolume(raw){
    const n=Number(raw);if(!Number.isFinite(n))return;
    volume=Math.max(0,Math.min(100,n));storageSet(levelKey,volume);
    if(master&&context)master.gain.setTargetAtTime(volume/100,context.currentTime,.05);
    onChange();
  }
  function setOnChange(fn){onChange=typeof fn==='function'?fn:()=>{};}
  doc?.addEventListener?.('visibilitychange',refreshVisibility);
  // Blur is only the window event, not a bubbling form-field focus change.
  globalThis.addEventListener?.('blur',()=>setBlurred(true));
  globalThis.addEventListener?.('focus',()=>setBlurred(false));
  doc?.addEventListener?.('freeze',()=>{frozen=true;syncBackground();});
  doc?.addEventListener?.('resume',()=>{frozen=false;refreshVisibility();});
  globalThis.addEventListener?.('pagehide',()=>{pageAway=true;syncBackground();});
  globalThis.addEventListener?.('pageshow',()=>{pageAway=false;frozen=false;refreshVisibility();});
  return {info,sceneFor,setScene,toggle,activate,setVolume,setOnChange,toggleScreenLock};
})();

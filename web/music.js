'use strict';
// All sound is local, optional and independent of the saved journey. The
// controller is intentionally isolated from gameplay and score submission.
const WF_MUSIC=(()=>{
  const tracks=Object.freeze({
    title:'/music/title.mp3?v=6e033c2ce8a7cb05bfafd8e40bb782bc049a905192a485c388ebc5c091a68dea',
    travel:'/music/travel.mp3?v=e983b769a5984c9b5df92f7066b950334098d836dcfc4bf9fa355103c150c009',
    practice:'/music/practice.mp3?v=31dc94d3deaaf2dbf7074d970a63f3d5605994e2b599172bb6d4f2078ba219f1',
    duel:'/music/duel.mp3?v=4ffef6a2d352e3037d835d5b226677109d43d13a827c6ea9ed29220cafa64ade',
    lethal:'/music/lethal.mp3?v=169a7a29d39593886c7e88b2ece958df5d67dcaa76f6488189aa93b272f1a401',
    master:'/music/master.mp3?v=cd9d44724bbe9acf36732e4dbac3f2dcb2ee96d173714908a2b608b00656ee5c'
  });
  const key='wandering-fist-music',levelKey='wandering-fist-music-volume';
  const storageGet=k=>{try{return localStorage.getItem(k);}catch{return null;}};
  const storageSet=(k,v)=>{try{localStorage.setItem(k,String(v));}catch{/* Local preference remains usable. */}};
  const AudioContextClass=globalThis.AudioContext||globalThis.webkitAudioContext;
  let enabled=storageGet(key)==='on';
  const savedVolume=storageGet(levelKey);
  let volume=savedVolume===null||!Number.isFinite(Number(savedVolume))?35:Math.max(0,Math.min(100,Number(savedVolume)));
  let context=null,master=null,desired='title',current=null,generation=0,pending=null,failed=null;
  const decoded=new Map(),loading=new Map();
  let onChange=()=>{};
  const available=()=>typeof AudioContextClass==='function';
  const info=()=>({enabled,volume,available:available(),failed:failed===desired,playing:current?.name||null});
  function sceneFor(view,state,catalog){
    if(view==='home')return 'title';
    // Reference views retain the last primary scene, including during a fight.
    if(view!=='game')return null;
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
  function bufferFor(name){
    if(decoded.has(name))return Promise.resolve(cache(name,decoded.get(name)));
    if(!loading.has(name)){
      const job=Promise.resolve().then(async()=>{
        const response=await fetch(tracks[name],{credentials:'same-origin'});
        if(!response.ok)throw new Error('Music download failed.');
        const buffer=await context.decodeAudioData(await response.arrayBuffer());
        if(!buffer||!Number.isFinite(buffer.duration)||buffer.duration<=0)throw new Error('Music decode failed.');
        return cache(name,buffer);
      }).finally(()=>loading.delete(name));
      loading.set(name,job);
    }
    return loading.get(name);
  }
  function fadeOut(old,seconds=.8){
    if(!old||!context)return;
    const t=context.currentTime,p=old.gain.gain;
    try{
      if(typeof p.cancelAndHoldAtTime==='function')p.cancelAndHoldAtTime(t);
      else{const value=p.value;p.cancelScheduledValues(t);p.setValueAtTime(value,t);}
      p.linearRampToValueAtTime(0,t+seconds);
      old.source.stop(t+seconds+.02);
    }catch{try{old.source.stop();}catch{/* Already stopped. */}}
  }
  function stop(){
    generation++;pending=null;
    const old=current;current=null;fadeOut(old,.18);
  }
  async function update(){
    if(!enabled||!context||context.state!=='running'||current?.name===desired||pending?.name===desired||failed===desired)return;
    const name=desired,token=++generation;
    pending={name,token};
    try{
      const buffer=await bufferFor(name);
      if(!enabled||generation!==token||desired!==name||context.state!=='running')return;
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=buffer;source.loop=true;source.connect(gain);gain.connect(master);
      const t=context.currentTime;
      gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(1,t+.8);
      source.onended=()=>{source.disconnect();gain.disconnect();};
      source.start(t);
      const old=current;current={name,source,gain};fadeOut(old);
    }catch{
      if(generation===token){
        failed=name;const old=current;current=null;fadeOut(old,.2);onChange();
      }
    }finally{if(pending?.token===token)pending=null;}
  }
  function setScene(view,state,catalog){
    const next=sceneFor(view,state,catalog);
    if(!next||next===desired)return;
    desired=next;generation++;pending=null;failed=null;onChange();
    return update();
  }
  async function activate(){
    // Only invoked from a user gesture. Never attempt autoplay on page load.
    if(!enabled||!available())return;
    try{
      if(!context){
        context=new AudioContextClass();
        master=context.createGain();master.gain.value=volume/100;master.connect(context.destination);
      }
      if(context.state!=='running')await context.resume();
      if(context.state==='running'&&enabled)await update();
    }catch{
      // Audio failure must never block or alter the journey. The toggle can
      // be used to try again, and a user gesture can unlock a suspended device.
      if(enabled){failed=desired;onChange();}
    }
  }
  function toggle(){
    enabled=!enabled;storageSet(key,enabled?'on':'off');failed=null;onChange();
    if(!enabled){stop();return;}
    return activate();
  }
  function setVolume(raw){
    const n=Number(raw);if(!Number.isFinite(n))return;
    volume=Math.max(0,Math.min(100,n));storageSet(levelKey,volume);
    if(master&&context)master.gain.setTargetAtTime(volume/100,context.currentTime,.05);
    onChange();
  }
  function setOnChange(fn){onChange=typeof fn==='function'?fn:()=>{};}
  return {info,sceneFor,setScene,toggle,activate,setVolume,setOnChange};
})();

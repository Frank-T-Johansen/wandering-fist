'use strict';
const $=s=>document.querySelector(s), app=$('#app'), dlg=$('#dialog'), dc=$('#dialog-content');
// Keep display preferences separate from the saved journey and its API.
// Older offline tests and a failed data-script load fall back to English.
const i18n=typeof WF_I18N==='undefined'?null:WF_I18N;
const music=typeof WF_MUSIC==='undefined'?null:WF_MUSIC;
const tr=s=>i18n?i18n.t(s):s;
const testInstance=document.documentElement?.dataset?.instance==='test';
const localize=root=>i18n?.tree(root);
const languageNav={home:'Home',game:'Journey',deck:'My deck',gear:'Equipment',help:'Rules',scores:'High scores',about:'About'};
// Progressively enhance the native language selector: real flag images in
// the menu, native language names, and a compact flag-only trigger.
let languagePicker=null;
const languageFlag=code=>'/art/ui/language-'+code.toLowerCase()+'.webp';
function closeLanguagePicker(restoreFocus=false){
  if(!languagePicker||languagePicker.menu.hidden)return;
  const {menu,toggle}=languagePicker;
  menu.hidden=true;toggle.setAttribute('aria-expanded','false');
  if(restoreFocus)toggle.focus({preventScroll:true});
}
function openLanguagePicker(){
  const {menu,toggle,options}=languagePicker;
  const rect=toggle.getBoundingClientRect(),w=document.defaultView;
  const above=rect.top,below=w.innerHeight-rect.bottom;
  menu.dataset.side=below<Math.min(above,options.length*44+16)?'top':'bottom';
  menu.style.maxHeight=Math.max(44,(menu.dataset.side==='top'?above:below)-12)+'px';
  menu.hidden=false;toggle.setAttribute('aria-expanded','true');
  menu.dataset.align=rect.right<menu.offsetWidth+8?'start':'end';
  (options.find(o=>o.dataset.language===i18n.get())||options[0]).focus();
}
function syncLanguagePicker(){
  const control=$('.language-control'),toggle=$('#language-toggle'),menu=$('#language-menu'),select=$('#language-select'),flag=$('#language-current-flag');
  if(!control||!toggle||!menu||!select||!flag)return;
  if(!languagePicker){
    menu.innerHTML=Object.entries(i18n.languages).map(([code,name])=>`<button type="button" role="option" data-language="${esc(code)}" lang="${esc(code)}" aria-selected="false" tabindex="-1"><img src="${languageFlag(code)}" alt="" aria-hidden="true"><span>${esc(name)}</span></button>`).join('');
    const options=Array.from(menu.querySelectorAll('[data-language]'));
    languagePicker={control,toggle,menu,options};
    toggle.addEventListener('click',e=>{
      e.stopPropagation();
      if(menu.hidden)openLanguagePicker();else closeLanguagePicker(true);
    });
    menu.addEventListener('click',e=>{
      const option=e.target.closest('[data-language]');if(!option)return;
      e.stopPropagation();closeLanguagePicker(true);changeLanguage(option.dataset.language);
    });
    control.addEventListener('keydown',e=>{
      if(e.target===toggle&&menu.hidden&&['ArrowUp','ArrowDown'].includes(e.key)){
        e.preventDefault();e.stopPropagation();openLanguagePicker();return;
      }
      if(menu.hidden)return;
      if(e.key==='Escape'||(e.key==='Tab'&&e.shiftKey)){
        e.preventDefault();e.stopPropagation();closeLanguagePicker(true);return;
      }
      const index=options.indexOf(e.target),last=options.length-1;
      const next=({ArrowDown:Math.min(last,index+1),ArrowUp:Math.max(0,index-1),Home:0,End:last})[e.key];
      if(index>=0&&Number.isInteger(next)){e.preventDefault();e.stopPropagation();options[next].focus();}
    });
    control.addEventListener('focusout',e=>{if(!control.contains(e.relatedTarget))closeLanguagePicker();});
    document.addEventListener('pointerdown',e=>{if(!control.contains(e.target))closeLanguagePicker();});
    control.dataset.enhanced='true';select.hidden=true;toggle.hidden=false;
  }
  const code=i18n.get(),label=tr('Language')+': '+i18n.languages[code];
  flag.src=languageFlag(code);toggle.title=label;toggle.setAttribute('aria-label',label);
  menu.setAttribute('aria-label',tr('Language'));
  for(const option of languagePicker.options)option.setAttribute('aria-selected',String(option.dataset.language===code));
}
function setupLanguage(){
  if(!i18n){if(testInstance){document.title='The Wandering Fist · Test instance';const title=$('#game-title');if(title)title.textContent=document.title;}return;}
  document.documentElement.lang=i18n.get();
  document.title=tr('The Wandering Fist')+(testInstance?' · '+tr('Test instance'):'');
  const title=$('#game-title');if(title)title.textContent=document.title;
  const selector=$('#language-select');
  if(selector){selector.value=i18n.get();selector.setAttribute('aria-label',tr('Language'));selector.title=tr('Language');}
  syncLanguagePicker();
  document.querySelectorAll('.masthead nav [data-view]').forEach(b=>{b.textContent=tr(languageNav[b.dataset.view]||b.textContent);});
  for(const [id,label] of Object.entries({'site-eyebrow':'A martial arts deckbuilder','footer-version':'Prototype 0.4.94','footer-motto':'Nine zones, one flowing sequence.','footer-source':'Source code on GitHub','reset':'New journey','cancel-dialog':'Cancel','tutorial-ok':'OK','tutorial-skip':'Skip tooltips','hint-close':'Close','changelog-title':'Changelog','changelog-close':'Close'})){
    const e=$('#'+id);if(e)e.textContent=tr(label);
  }
  const nav=$('.masthead nav');if(nav)nav.setAttribute('aria-label',tr('Game views'));
  const version=$('#footer-version');if(version)version.title=tr('Changelog');
  if($('#changelog-dialog')?.open)$('#changelog-list').innerHTML=changelogHTML();
  syncMusicControls();syncLayoutControls();
}
function changeLanguage(code){
  if(!i18n?.set(code))return;
  setupLanguage();setTheme(document.documentElement.dataset.theme||readTheme());
  if(!busy&&!recovering&&catalog){error('');filter.q='';render();}
  else if(!catalog&&!recovering) {const status=app.querySelector('p');if(status)status.textContent=tr('Loading the road…');}
}
// Release history is presentation-only and independent of the current journey.
function changelogHTML(){
  const rows=typeof WF_CHANGELOG_ROWS==='string'?WF_CHANGELOG_ROWS.trim().split('\n').filter(Boolean).map(row=>row.split('|')):[];
  const column=1+Math.max(0,['en','zh-CN','ja','ko','es','de','it','nb','fr'].indexOf(i18n?.get()||'en'));
  if(!rows.length)return `<p class="muted">${esc(tr('Version history is unavailable.'))}</p>`;
  return `<ol class="changelog-entries">${rows.map(row=>`<li><strong>v${esc(row[0])}</strong><span>${esc(row[column]||row[1])}</span></li>`).join('')}</ol>`;
}
function openChangelog(){
  const d=$('#changelog-dialog'),list=$('#changelog-list');
  if(!d?.showModal||!list||d.open||dlg?.open||$('#hint-dialog')?.open||tutorialDialog()?.open||tutorialActive)return;
  list.innerHTML=changelogHTML();
  d.showModal();
  list.scrollTop=0;
}
const themeKey='wandering-fist-theme';
function readTheme(){
  try{return localStorage.getItem(themeKey)==='dark'?'dark':'light';}
  catch{return 'light';}
}
function setTheme(theme,save=false){
  const current=theme==='dark'?'dark':'light';
  document.documentElement.dataset.theme=current;
  // The game, not browser auto-darkening, controls the authored palette.
  $('meta[name="color-scheme"]')?.setAttribute?.('content','only '+current);
  const button=$('#theme-toggle');
  const next=current==='dark'?'light':'dark';
  button.textContent=tr(next==='light'?'Light mode':'Dark mode');
  button.title=tr('Switch to '+next+' mode');
  if(save){try{localStorage.setItem(themeKey,current);}catch{/* Still usable with storage disabled. */}}
}
function toggleTheme(){setTheme(document.documentElement.dataset.theme==='light'?'dark':'light',true);}
// Display-only responsive preference. Use viewport dimensions, not device
// names or UA sniffing, so browser zoom, rotation and resized windows work.
const layoutKey='wandering-fist-layout',portraitQuery='(max-width: 600px) and (orientation: portrait)';
const layoutModes=['auto','portrait','standard'];
function readLayout(){
  try{const mode=localStorage.getItem(layoutKey);return layoutModes.includes(mode)?mode:'auto';}
  catch{return 'auto';}
}
let layoutPreference=readLayout(),menuOpen=false,combatDetailsOpen=false,tutorialDetailsOpen=false;
function autoPortrait(){
  const w=document.defaultView;
  return !!(w?.matchMedia?w.matchMedia(portraitQuery).matches:w?.innerWidth<=600&&w.innerWidth<=w.innerHeight);
}
function isPortrait(){return document.documentElement?.dataset?.layout==='portrait';}
function syncLayoutControls(){
  const select=$('#layout-select'),button=$('#menu-toggle');
  if(select){
    select.value=layoutPreference;select.title=tr('Game layout');select.setAttribute?.('aria-label',tr('Game layout'));
    for(const option of Array.from(select.options||[]))option.textContent=tr(({auto:'Layout: Auto',portrait:'Layout: Portrait',standard:'Layout: Standard'})[option.value]);
  }
  if(button){button.textContent=tr(menuOpen?'Close menu':'Menu');button.setAttribute?.('aria-expanded',String(menuOpen));}
  syncCombatDetails();
}
function setMenu(open){
  if(!open)closeLanguagePicker();
  menuOpen=!!open;const header=$('.masthead');if(header?.dataset)header.dataset.menuOpen=String(menuOpen);
  syncLayoutControls();
}
function applyLayout(){
  const next=layoutPreference==='auto'?(autoPortrait()?'portrait':'standard'):layoutPreference;
  if(document.documentElement?.dataset)document.documentElement.dataset.layout=next;
  if(next!=='portrait')setMenu(false);
  // A desktop tutorial may be open while the phone rotates into portrait.
  if(next==='portrait'&&tutorialActive?.target?.closest?.('.combat-overview')&&!combatDetailsOpen)tutorialDetailsOpen=true;
  syncLayoutControls();syncCombatOrder();updateHandHint();
  if(tutorialActive?.step.fallbackTarget){
    const target=tutorialFallbackTarget(tutorialActive.step,$(tutorialActive.step.target));
    if(target!==tutorialActive.target&&target?.getClientRects?.().length){
      tutorialActive.target.classList.remove('tutorial-focus');
      tutorialActive.target=target;target.classList.add('tutorial-focus');
      if(tutorialActive.guided)scrollGuidedTarget(target);
      else target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    }
  }
  hideGridHelp();clearSynergyPreview();placeTutorial();
}
function setLayoutPreference(mode,save=true){
  if(!layoutModes.includes(mode))return false;
  layoutPreference=mode;
  if(save){try{localStorage.setItem(layoutKey,mode);}catch{/* Usable without storage. */}}
  applyLayout();return true;
}
function detailsVisible(){return combatDetailsOpen||tutorialDetailsOpen;}
function syncCombatDetails(){
  const screen=app?.querySelector?.('.combat-screen'),button=$('#combat-detail-toggle'),open=detailsVisible();
  if(screen?.dataset)screen.dataset.combatDetails=open?'open':'closed';
  if(button){
    button.textContent=tr(open?'Hide details':'Details');
    const label=tr(open?'Hide combat details':'Show combat details');
    button.title=label;button.setAttribute?.('aria-label',label);
    button.setAttribute?.('aria-expanded',String(open));
  }
}
// Keep focus order consistent with visual order in either layout.
function syncCombatOrder(){
  const screen=app?.querySelector?.('.combat-screen'),toolbar=screen?.querySelector?.('.combat-toolbar'),heading=screen?.querySelector?.('.hand-heading');
  if(!toolbar||!heading)return;
  if(isPortrait()){if(screen.lastElementChild!==toolbar)screen.append(toolbar);}
  else if(toolbar.nextElementSibling!==heading)screen.insertBefore(toolbar,heading);
}
function setCombatDetails(open){
  combatDetailsOpen=!!open;syncCombatDetails();placeTutorial();
}
function syncMusicControls(){
  if(!music)return;
  const info=music.info(),button=$('#music-toggle'),slider=$('#music-volume'),value=$('#music-volume-value'),status=$('#music-status');
  if(button){
    button.textContent=tr(info.enabled?'Music on':'Music off');
    button.setAttribute('aria-pressed',String(info.enabled));
    button.title=tr(!info.available?'Music unavailable in this browser.':info.failed?'Music could not be played. Toggle to try again.':info.enabled?'Turn music off':'Turn music on');
    button.disabled=!info.available;
  }
  if(slider){slider.value=String(info.volume);slider.disabled=!info.available;slider.setAttribute('aria-label',tr('Music volume'));}
  if(value)value.textContent=info.volume+'%';
  const lock=$('#screen-lock-toggle'),lockStatus=$('#screen-lock-status');
  if(lock){
    lock.hidden=!info.screenLockAvailable;lock.disabled=!info.available||info.screenLockBusy;
    lock.textContent=tr(info.screenLockEnabled?'Disable screen-lock detection':'Enable screen-lock detection');
    lock.setAttribute('aria-pressed',String(!!info.screenLockEnabled));
  }
  if(lockStatus){lockStatus.hidden=!info.screenLockFailed;lockStatus.textContent=tr('Screen-lock detection is unavailable or permission was denied. Music still uses visibility and focus detection.');}
  if(status){status.textContent=tr(!info.available?'Music unavailable in this browser.':info.failed?'Music could not be played. Toggle to try again.':'');status.hidden=info.available&&!info.failed;}
}
function setupMusic(){
  if(!music)return;
  music.setOnChange(syncMusicControls);syncMusicControls();
  // A stored On preference still needs a browser gesture after each reload.
  document.addEventListener('click',e=>{if(e.isTrusted&&e.target.closest?.('#music-toggle, #screen-lock-toggle')==null)music.activate();},true);
}
const zones=['TL','TM','TR','ML','MM','MR','BL','BM','BR'], zoneNames=['High left','High center','High right','Middle left','Middle center','Middle right','Low left','Low center','Low right'];
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arr=x=>x||[], has=(m,i)=>!!(m&(1<<i)), count=m=>zones.reduce((n,_,i)=>n+Number(has(m,i)),0), cap=s=>s?String(s)[0].toUpperCase()+String(s).slice(1):'', titleCase=s=>String(s).replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
// Per-tab mode preference. Each mode has its own server-side save cookie.
let inTutorialSlot=false;
try{inTutorialSlot=sessionStorage.getItem('wf-journey-slot')==='tutorial';}catch{/* Storage is optional. */}
function rememberJourneySlot(tutorial){
  inTutorialSlot=tutorial;
  try{sessionStorage.setItem('wf-journey-slot',tutorial?'tutorial':'regular');}catch{/* Memory fallback. */}
}
let catalog, catalogVersion='', state=null, view='home', busy=false, recovering=false, filter={q:'',rarity:'all',category:'all',chapter:'all',tag:'all',curse:'all',synergyZone:-1};
const item=id=>catalog.items?.[id], gearSlots=['boots','pants','gloves','chest','helmet'];
const ability=id=>catalog.abilities[id], encounter=id=>catalog.encounters[id], price=n=>Math.max(1,n-(state.face>=6?1:0));
function faceAllowed(requirement,face=state?.face){return face==null||((requirement?.min==null||face>=requirement.min)&&(requirement?.max==null||face<=requirement.max));}
function faceLabel(requirement){const lo=requirement?.min,hi=requirement?.max;return lo!=null&&hi!=null?`Face ${lo}–${hi}`:lo!=null?`Face ${lo}+`:hi!=null?`Face ${hi} or below`:'';}
function faceMark(requirement,prefix='Requires '){const label=faceLabel(requirement);return label?`<p class="face-req ${faceAllowed(requirement)?'met':'locked'}">${faceAllowed(requirement)?'':'Locked · '}${esc(prefix+label)}</p>`:'';}
function forcedLabel(e){return [faceLabel(e.forcedFace),e.forcedMinGold==null?'':e.forcedMinGold+' gold or more'].filter(Boolean).join(' or ');}
function isForced(e){return (!!faceLabel(e.forcedFace)&&faceAllowed(e.forcedFace))||(e.forcedMinGold!=null&&state?.gold>=e.forcedMinGold);}
function forcedActive(){return arr(state?.roads).some(id=>isForced(encounter(id)));}
function roadAvailable(e,which){if(e.ambushOnly)return false;if(forcedActive()&&!isForced(e))return false;if(((which==='a'?e.aEffects:e.bEffects)||'').split(';').includes('cursed_item:1')&&!cursedCandidates().length)return false;return which==='a'?e.aCost<=state.gold&&faceAllowed(e.aFace):which==='b'&&e.chapter!=='final'&&!!e.bLabel&&e.bCost<=state.gold&&faceAllowed(e.bFace)&&(e.bMaxGold==null||state.gold<=e.bMaxGold);}
function chapterLength(){return state.chapterLength||4;}
function journeyTotal(){return state?.mode==='tutorial'?state.tutorialTotal:3*chapterLength()+1;}
function journeyProgress(){return state?.mode==='tutorial'?Math.min(journeyTotal(),state.step):Math.min(journeyTotal(),state.outcome==='Death'?arr(state.log).length:(state.chapter-1)*chapterLength()+state.step);}
// The timeline counts completed encounters; the header shows the encounter
// currently being undertaken. Finished journeys already include their last encounter.
function currentEncounter(){return Math.min(journeyTotal(),journeyProgress()+(state.phase==='finished'?0:1));}
function actual(card){const a=ability(card.ability);return card.upgraded?upgradedAbility(a):a;}
// One display-only implementation, shared by actual cards and previews.
function upgradedAbility(a){const b={...a,attack:[...a.attack],defense:[...a.defense]};switch(b.upgradeKind){case 'attack':b.attack[b.upgradeCell]+=b.upgradeAmount;break;case 'defense':b.defense[b.upgradeCell]+=b.upgradeAmount;break;case 'cost':b.cost+=b.upgradeAmount;break;case 'target_amount':b.targetAmount+=b.upgradeAmount;break;case 'next':b.next|=b.upgradeMask;break;case 'round':b.persistent|=b.upgradeMask;break;case 'stance_attack':b.stanceAttack|=b.upgradeMask;break;case 'stance_defense':b.stanceDefense|=b.upgradeMask;break;}return b;}
function upgradeText(a){const amt=a.upgradeAmount>0?'+'+a.upgradeAmount:a.upgradeAmount;switch(a.upgradeKind){case 'attack':return `${amt} attack · ${zones[a.upgradeCell]}`;case 'defense':return `${amt} defense · ${zones[a.upgradeCell]}`;case 'cost':return `${amt} base energy`;case 'target_amount':return `${amt} selected attack`;case 'stance_attack':case 'stance_defense':return 'Extend combat '+(a.upgradeKind==='stance_attack'?'attack':'defense')+' bonus to '+maskText(a.upgradeMask);case 'next':case 'round':return `Add ${zones.filter((_,i)=>has(a.upgradeMask,i)).join(', ')} ${a.upgradeKind==='round'?'persistent':'immediate'} synergy`;default:return '';}}
function maskText(m){return zones.filter((_,i)=>has(m,i)).join(', ');}
function targets(a,t){return a.targetRule==='choose_mask'?a.targetMask:a.targetRule==='synergy_history'?t.history:0;}
function cost(a,t){return Math.max(0,a.cost-count(a.affinity&(t.immediate|t.persistent|t.stanceSynergy)));}
// Display-only hypothetical next-technique pricing. Match Turn.play in engine.go:
// immediate synergy is replaced, round synergy accumulates, a new stance replaces the old one.
function synergyPreview(source,t,other){
  const after={immediate:source.next||0,persistent:t.persistent|source.persistent,stanceSynergy:source.category==='stance'?source.stanceSynergy:t.stanceSynergy};
  const beforeMask=other.affinity&(t.immediate|t.persistent|t.stanceSynergy),afterMask=other.affinity&(after.immediate|after.persistent|after.stanceSynergy);
  return {before:cost(other,t),after:cost(other,after),gained:afterMask&~beforeMask,lost:beforeMask&~afterMask};
}
let synergyPreviewCard=null,synergyPreviewMode='';
function handCard(element){return element?.closest?.('.hand .combat-card[data-hand-card]')||null;}
function clearSynergyPreview(){
  const popup=$('#synergy-preview-popup');if(popup){popup.hidden=true;popup.textContent='';}
  if(!synergyPreviewCard)return;
  for(const el of app.querySelectorAll('.hand .combat-card')){
    el.classList.remove('preview-source','preview-benefit','preview-loss','preview-changed');
    for(const cell of el.querySelectorAll('[data-affinity-grid] .cell'))cell.classList.remove('preview-gain','preview-lost');
    const badge=el.querySelector('.preview-cost');if(badge){badge.hidden=true;badge.textContent='';badge.removeAttribute('title');badge.removeAttribute('aria-label');}
  }
  synergyPreviewCard=null;synergyPreviewMode='';
}
function showSynergyPreview(el,mode){
  if(!el||busy||recovering||tutorialActive||dlg.open||view!=='game'||state?.phase!=='combat')return;
  if(synergyPreviewCard===el&&synergyPreviewMode===mode)return;
  clearSynergyPreview();
  const f=state.combat,t=f.player,card=arr(f.hand).find(c=>String(c.id)===el.dataset.handCard);
  if(!card)return;
  const a=actual(card);
  if(cost(a,t)>t.energy||(a.targetRule!=='fixed'&&!targets(a,t)))return;
  synergyPreviewCard=el;synergyPreviewMode=mode;el.classList.add('preview-source');
  const changes=[];
  for(const target of app.querySelectorAll('.hand .combat-card[data-hand-card]')){
    if(target===el)continue;
    const candidate=arr(f.hand).find(c=>String(c.id)===target.dataset.handCard);
    if(!candidate)continue;
    const change=synergyPreview(a,t,actual(candidate));
    if(!change.gained&&!change.lost)continue;
    const cells=target.querySelectorAll('[data-affinity-grid] .cell');
    cells.forEach((cell,i)=>{if(has(change.gained,i))cell.classList.add('preview-gain');if(has(change.lost,i))cell.classList.add('preview-lost');});
    target.classList.add('preview-changed');
    if(change.after===change.before)continue;
    changes.push({name:actual(candidate).name+(candidate.upgraded?' +':''),before:change.before,after:change.after});
    target.classList.add(change.after<change.before?'preview-benefit':'preview-loss');
    const badge=target.querySelector('.preview-cost');
    if(badge){
      badge.textContent=change.before+' → '+change.after;
      const label=tr('Preview: {0} → {1} energy'.replace('{0}',change.before).replace('{1}',change.after));
      badge.title=label;badge.setAttribute('aria-label',label);badge.hidden=false;
    }
  }
  const popup=$('#synergy-preview-popup');
  if(popup){
    // Keep the compact popup informative without making a giant hand cover the screen.
    const grouped=new Map();
    for(const c of changes){const key=JSON.stringify(c);const prior=grouped.get(key);grouped.set(key,{...c,n:(prior?.n||0)+1});}
    const entries=[...grouped.values()],limit=isPortrait()?3:5;
    popup.innerHTML=`<strong>${esc(tr('If you play {0}'.replace('{0}',a.name+(card.upgraded?' +':''))))}</strong>`+
      (entries.length?entries.slice(0,limit).map(c=>`<div class="${c.after<c.before?'preview-cheaper':'preview-costlier'}">${esc(tr(c.name))}${c.n>1?' ×'+c.n:''} · <b>${c.before} → ${c.after} E</b></div>`).join('')+
        (entries.length>limit?`<div>${esc(tr('{0} more'.replace('{0}',entries.length-limit)))}</div>`:''):`<div>${esc(tr('No other card changes energy cost.'))}</div>`);
    popup.hidden=false;placeSynergyPreview();
  }
}
function placeSynergyPreview(){
  const popup=$('#synergy-preview-popup');
  if(!popup||popup.hidden||!synergyPreviewCard)return;
  if(isPortrait()){
    const toolbar=app.querySelector('.combat-toolbar'),r=toolbar?.getBoundingClientRect(),w=document.defaultView;
    if(!w)return;
    popup.style.left='8px';popup.style.top=Math.max(8,Math.min(w.innerHeight,r?.top??w.innerHeight)-popup.getBoundingClientRect().height-8)+'px';
  }else positionCombatPopup(popup,synergyPreviewCard);
}
function bonusValues(mask){return zones.map((_,i)=>Number(has(mask,i)));}
function effectiveAttack(t){return t.attack.map((v,i)=>v+Number(v>0&&has(t.stanceAttack,i)));}
function effectiveDefense(t){return t.defense.map((v,i)=>v+(t.armor?.[i]||0)+Number(v>0&&has(t.stanceDefense,i)));}
function guideMatches(type,attrs){
  const goal=state?.mode==='tutorial'?state.tutorialHint?.action:null;if(!goal)return false;
  if(type==='play_target')return goal.type==='play'&&Number(attrs.card)===goal.card&&attrs.target===goal.target;
  if(type==='shop_service')return goal.type==='shop'&&attrs.choice===goal.choice&&!!goal.card;
  if(type!==goal.type)return false;
  return ['encounter','choice','card','ability','item'].every(k=>!goal[k]||String(attrs[k])===String(goal[k]));
}
function action(label,type,attrs={},disabled=false,cls=''){const guided=!disabled&&guideMatches(type,attrs);return `<button type="button" class="${esc(cls)}${guided?' guided-action':''}"${guided?' data-guide-action':''}${guided&&type==='play'?' aria-describedby="guide-card-note"':''} data-action="${esc(type)}"${type==='score_detail'?' data-no-translate':''} ${Object.entries(attrs).map(([k,v])=>`data-${k}="${esc(v)}"`).join(' ')} ${disabled?'disabled':''}>${esc(label)}</button>`;}
const combatGridHelp={
  'player-attack':['Attack','Your planned attack in each zone. The opponent’s defense in that same zone subtracts from it.'],
  'player-defense':['Defense','Your planned defense, including armor and applicable stance bonuses. It blocks enemy attack only in the same zone.'],
  'player-damage':['Damage received','Your predicted damage if you end the round now: enemy attack minus your defense in each zone, never below zero.'],
  'enemy-attack':['Enemy attack','The opponent’s planned attack in each zone. Defend the matching zones to prevent damage.'],
  'enemy-defense':['Enemy defense','The opponent’s planned defense in each zone. Only attack exceeding it in that zone deals damage.'],
  'enemy-damage':['Damage received','The opponent’s predicted damage if you end the round now: your attack minus their defense in each zone, never below zero.'],
  'active':['Active synergy','Combined active discounts: each matching affinity circle saves 1 energy, once per zone. Open Details to inspect the individual synergy grids.'],
  'immediate':['Immediate','A filled dot discounts the very next technique by 1 energy for each matching affinity circle. It is replaced when you play that technique.'],
  'round':['All round','An underlined synergy dot stays active for the rest of this round. Every later technique with a matching affinity can use it.'],
  'combat':['Combat synergy','Matching affinity circles save 1 energy per zone for the rest of the fight, until you replace the active stance.'],
  'history':['History only','Some techniques can target only squares where synergy has been offered this round, even if that synergy has expired. History does not reduce energy costs.'],
  'attack-bonus':['Attack bonus','Your stance adds 1 attack in each marked zone only if a technique contributes attack there. The bonus applies once per zone each round.'],
  'defense-bonus':['Defense bonus','Your stance adds 1 defense in each marked zone only if a technique contributes defense there. Armor alone does not activate it. The bonus applies once per zone each round.'],
  'armor':['Gear armor','Equipped armor is already included in your defense. Normal armor in a square wears out for the rest of this fight if damage gets through there. Renewing armor returns each round.'],
  'vulnerability':['Vulnerability','Extra damage in these zones only if damage gets through armor and defense.'],
};
function gridHelpText(key){return combatGridHelp[key]?.[1]||'';}
function gridHelpElement(target){return target?.closest?.('[data-grid-help]')||null;}
let gridHelpTarget=null;
function hideGridHelp(){
  const tip=$('#combat-grid-tooltip');if(tip)tip.hidden=true;
  gridHelpTarget?.removeAttribute?.('aria-describedby');gridHelpTarget=null;
}
// Fixed, non-interactive help outside clipping/scroll containers.
function positionCombatPopup(popup,anchor){
  if(!popup||popup.hidden||!anchor?.getBoundingClientRect)return;
  const w=document.defaultView;if(!w)return;
  const a=anchor.getBoundingClientRect(),b=popup.getBoundingClientRect(),edge=8,gap=8;
  if(a.bottom<=0||a.top>=w.innerHeight||a.right<=0||a.left>=w.innerWidth){
    if(anchor===gridHelpTarget)hideGridHelp();else clearSynergyPreview();return;
  }
  const clamp=(v,min,max)=>Math.max(min,Math.min(v,Math.max(min,max)));
  popup.style.left=clamp((a.left+a.right-b.width)/2,edge,w.innerWidth-b.width-edge)+'px';
  const above=a.top-b.height-gap,below=a.bottom+gap;
  popup.style.top=clamp(above>=edge||below+b.height>w.innerHeight-edge?above:below,edge,w.innerHeight-b.height-edge)+'px';
}
function showGridHelp(element){
  if(!element||tutorialActive||dlg.open||$('#hint-dialog')?.open)return;
  const tip=$('#combat-grid-tooltip'),help=gridHelpText(element.dataset.gridHelp);
  if(!tip||!help)return;
  hideGridHelp();gridHelpTarget=element;tip.textContent=tr(help);tip.hidden=false;
  element.setAttribute('aria-describedby',tip.id);
  positionCombatPopup(tip,element);
}
function openGridHelp(element){
  const help=gridHelpText(element?.dataset?.gridHelp),hint=$('#hint-dialog'),content=$('#hint-content');
  if(!help||!hint||!content||hint.open||tutorialActive)return false;
  hideGridHelp();content.textContent=tr(help);hint.showModal();return true;
}
function gridCellText({values=null,mask=0,persistent=0,affinity=false,showZero=false},i){
  const v=values?values[i]:0,on=values?v>0:has(mask|persistent,i),p=has(persistent,i);
  return values?(showZero?v:(v||'·')):on?(affinity?'○':p?(has(mask,i)?'●<u>●</u>':'<u>●</u>'):'●'):'·';
}
// Both versions are rendered locally. CSS reveals only the changed fields;
// no preview ever replaces the actual ability, card or turn data.
function upgradeValue(current,improved,changed){
  return changed?`<span class="upgrade-before">${current}</span><span class="upgrade-after">${improved}</span>`:current;
}
function grid(label,{values=null,mask=0,persistent=0,matched=0,type='syn',affinity=false,showZero=false,extra=false,help='',preview=null,techniqueGrid='',gearHint=''}={}){
  let cells=zones.map((z,i)=>{
    const v=values?values[i]:0,on=values?v>0:has(mask|persistent,i),p=has(persistent,i);
    const text=gridCellText({values,mask,persistent,affinity,showZero},i);
    const changed=!!preview&&has(preview.changed,i);
    const improved=changed?gridCellText({...preview,affinity,showZero},i):text;
    const classes=`cell${on?' '+type:''}${has(matched,i)?' match':''}${changed?' upgrade-change upgrade-'+type:''}`;
    const valueLabel=values?v:on?(p?'persistent'+(has(mask,i)?' and immediate':''):affinity?'affinity':'active'):'none';
    return `<span class="${classes}" title="${zoneNames[i]}: ${valueLabel}${changed&&values&&preview.values[i]!==v?' → '+preview.values[i]:''}"${changed?'':' aria-label="'+zoneNames[i]+' '+(values?v:on?'marked':'empty')+'"'}>${upgradeValue(text,improved,changed)}</span>`;
  }).join('');
  const info=help&&combatGridHelp[help]? ` data-grid-help="${esc(help)}"${(values?values.some(v=>v>0):mask|persistent)?' data-grid-active':''} tabindex="0" role="button" aria-haspopup="dialog" aria-label="${esc(label)}"`:'';
  return `<div class="grid-unit${extra?' combat-extra':''}"${info}${techniqueGrid?' data-technique-grid="'+esc(techniqueGrid)+'"':''}><div class="grid-label">${gearHint?gearTerm(label,gearHint):esc(label)}</div><div class="matrix"${label==='Gear armor'?' data-tutorial-armor':''}${affinity?' data-affinity-grid':''} aria-label="${esc(label)} grid">${cells}</div></div>`;
}
// Artwork is optional; only same-origin, versioned card assets are accepted.
function artwork(group,id,cls){const url=catalog?.artwork?.[group]?.[id];if(typeof url!=='string'||!/^\/art\/(abilities|items|encounters)\/[a-z0-9_-]+\.webp\?v=[a-f0-9]{64}$/.test(url))return '';return `<img class="${cls}" src="${esc(url)}" alt="" aria-hidden="true" loading="lazy" decoding="async">`;}
function tagLabel(tag){return ({'hand-form':'Hand shapes',arm:'Arms & elbows',kick:'Kicks & knees',grapple:'Grappling',body:'Body structure',sweep:'Sweeps'})[tag]||cap(tag);}
function techniqueRule(a,compact=false){
  if(a.category==='stance')return compact?'Opening hand · Replaces stance · combat-long.':'Combat-long: always in your opening hand. Replaces your current stance. Leaves the draw cycle once played. Attack/defense bonuses require a technique in that zone; once per zone per round.';
  if(a.targetRule==='choose_mask')return `Choose one of ${maskText(a.targetMask)}: +${a.targetAmount} attack.`;
  if(a.targetRule==='synergy_history')return compact?`Prior synergy target: +${a.targetAmount} attack.`:`Choose any previously offered synergy this round: +${a.targetAmount} attack.`;
  return '';
}
function gridDifference(before,after){
  return zones.reduce((m,_,i)=>m|(before[i]!==after[i]?1<<i:0),0);
}
function techniqueUpgradePreview(a,card){
  const base=card?.upgraded?(catalog?.abilities?.[a.id]||a):a;
  const upgraded=card?.upgraded?a:upgradedAbility(base);
  const attacks=x=>x.category==='stance'?bonusValues(x.stanceAttack):x.attack;
  const defenses=x=>x.category==='stance'?bonusValues(x.stanceDefense):x.defense;
  return {
    upgraded,
    attack:{values:attacks(upgraded),changed:gridDifference(attacks(base),attacks(upgraded))},
    defense:{values:defenses(upgraded),changed:gridDifference(defenses(base),defenses(upgraded))},
    synergy:{mask:upgraded.next,persistent:upgraded.persistent,changed:(base.next^upgraded.next)|(base.persistent^upgraded.persistent)},
    costChanged:base.cost!==upgraded.cost,
    targetChanged:base.targetAmount!==upgraded.targetAmount
  };
}
function toggleUpgradePreview(button){
  const card=button.closest?.('.ability');
  if(!card?.dataset)return;
  const open=card.dataset.upgradePreviewOpen!=='true';
  card.dataset.upgradePreviewOpen=String(open);
  button.setAttribute?.('aria-pressed',String(open));
}
function cardHTML(a,{card=null,turn=null,button='',dim=false,showUpgrade=true,compact=false}={}){
  const effective=turn?cost(a,turn):a.cost,matches=turn?a.affinity&(turn.immediate|turn.persistent|turn.stanceSynergy):0;
  const preview=showUpgrade&&!compact&&a.upgradeKind?techniqueUpgradePreview(a,card):null;
  const improved=preview?.upgraded||a,previewEffective=turn?cost(improved,turn):improved.cost;
  const costChanged=!!preview?.costChanged;
  const costHTML=upgradeValue(effective,previewEffective,costChanged);
  const baseCost=effective<a.cost||previewEffective<improved.cost
    ?`<div class="base-cost${costChanged?' upgrade-change':''}">${upgradeValue('of '+a.cost,'of '+improved.cost,costChanged)}</div>`:'';
  const rule=techniqueRule(a,compact);
  const mechanic=rule?`<p class="mechanic${preview?.targetChanged?' upgrade-change':''}">${upgradeValue(esc(rule),esc(techniqueRule(improved,compact)),!!preview?.targetChanged)}</p>`:'';
  const upgrade=showUpgrade&&!compact?`<p class="upgrade-info"><button type="button" class="upgrade-preview-trigger" data-ui="upgrade-preview" aria-pressed="false" title="Hover or tap to highlight the upgrade.">${card?.upgraded?'Upgraded':'Preview upgrade'} · ${esc(upgradeText(a))}</button></p>`:'';
  const art=artwork('abilities',a.id,'ability-art');
  return `<article class="ability ${compact?'combat-card ':''}${esc(a.rarity)} ${card?.upgraded?'upgraded':''} ${dim?'unavailable':''}${art?' has-art':''}"${a.category==='stance'?' data-tutorial-stance':''}${compact&&card?` data-hand-card="${esc(card.id)}" tabindex="0" aria-label="${esc('Preview synergies for '+a.name)}"${a.persistent?' data-tutorial-round-synergy':''}${a.targetRule==='synergy_history'?' data-tutorial-history':''}`:''}>${art}<div class="card-top"><div><h3>${esc(a.name)}${card?.upgraded?' +':''}</h3><div class="card-type">${esc(a.rarity)} · ${esc(a.category)}${card&&!compact&&card.id!=null?' · #'+card.id:''}</div></div><div class="card-costs"><div class="cost ${effective<a.cost?'discount':''}${costChanged?' upgrade-change':''}" title="${effective} energy (${a.cost} base)${costChanged&&a.cost!==improved.cost?' → '+previewEffective+' energy ('+improved.cost+' base)':''}">${costHTML}</div>${baseCost}${compact?'<span class="preview-cost" hidden></span>':''}</div></div>${!compact&&arr(a.tags).length?`<div class="card-type technique-tags" aria-label="Technique tags">${arr(a.tags).map(x=>esc(tagLabel(x))).join(' · ')}</div>`:''}${compact?'':card?(faceLabel(a.learnFace)?`<p class="face-req owned">Learned · ${esc(faceLabel(a.learnFace))} to acquire</p>`:''):faceMark(a.learnFace,'Learn with ')}<div class="card-grids">${grid(a.category==='stance'?'Attack bonus':'Attack',{values:a.category==='stance'?bonusValues(a.stanceAttack):a.attack,type:'atk',preview:preview?.attack,techniqueGrid:'attack'})}${grid(a.category==='stance'?'Defense bonus':'Defense',{values:a.category==='stance'?bonusValues(a.stanceDefense):a.defense,type:'def',preview:preview?.defense,techniqueGrid:'defense'})}${grid('Affinity',{mask:a.affinity,matched:matches,affinity:true,techniqueGrid:'affinity'})}${a.category==='stance'?grid('Combat synergy',{persistent:a.stanceSynergy}):grid('Synergy →',{mask:a.next,persistent:a.persistent,preview:preview?.synergy,techniqueGrid:'synergy'})}</div>${mechanic}${compact?'':`<p class="flavor">${esc(a.flavor)}</p>`}${upgrade}${button}</article>`;
}
function heading(kicker,title,sub=''){return `<div class="heading"><div><div class="kicker">${esc(kicker)}</div><h2>${esc(title)}</h2>${sub?`<p>${esc(sub)}</p>`:''}</div></div>`;}
function timeline(){let n=journeyProgress(),total=journeyTotal();return `<div class="timeline" aria-label="Journey progress ${n} of ${total}">${Array.from({length:total},(_,i)=>`<span class="${i<n?'done':i===n?'current':''}" title="Encounter ${i+1}"></span>`).join('')}</div>`;}
function maxHP(){return state?.maxVitality||20;}
function statIcon(id,label,value,cls=''){return `<div class="stat illustrated-stat ${cls}" role="img" title="${esc(label)}" aria-label="${esc(label)}: ${esc(value)}"><img class="stat-icon" src="/art/ui/${id}.webp" alt=""><strong>${esc(value)}</strong></div>`;}
function faceIcon(face){
  const level=Math.max(0,Math.min(10,Math.trunc(Number(face)||0)));
  return statIcon('face-'+level,'Face / Honor / Reputation',`${level}/10`);
}
function pointMark(value,label='Victory points'){return `<span class="point-mark" role="img" title="${esc(label)}: ${esc(value)}" aria-label="${esc(value)} victory points"><img src="/art/ui/laurel.webp" alt=""><strong>${esc(value)}</strong></span>`;}
const fightTypes={practice:['🤝','Practice','Practice: recover at least your starting vitality after the bout. Knockout is not fatal.'],duel:['⚔︎','Duel','Duel: injuries carry forward, but knockout is survivable. At the round limit, the greater proportion of damage wins.'],lethal:['☠︎','Lethal','Lethal: zero vitality ends your journey. Usually you must knock out your opponent to win; some opponents surrender if you lead at the round limit.']};
function fightBadge(kind,e=null){const t=fightTypes[kind]||fightTypes.duel;
  const hint=kind==='lethal'&&e?(e.opponentYields?'Lethal: zero vitality ends your journey. Win by knockout or enemy surrender if you lead on proportional damage at the round limit.':'Lethal: zero vitality ends your journey. You must knock out the opponent before the round limit; leading on damage is not enough.'):t[2];
  return `<span data-fight-kind="${esc(kind||'duel')}" class="fight-kind ${kind==='lethal'?'dangerous':kind==='practice'?'safe':'serious'}" title="${esc(hint)}"><span aria-hidden="true">${t[0]}</span> ${t[1]}</span>`;}
const objectiveNames={swift:'Win within 3 rounds',no_rare:'Win without playing a rare technique',three_rows:'Win after blocking attacks in all three rows',chain:'Win after playing 5 or more techniques in one round'};
// Match the server: a no-rare challenge needs a rare technique in the deck.
function objectiveText(e,reference=false){
  const objective=e.objective==='no_rare'&&!arr(state?.deck).some(c=>ability(c.ability)?.rarity==='rare')?'swift':e.objective;
  const name=reference&&e.objective==='no_rare'?'Win without playing a rare technique if your deck contains one; otherwise win within 3 rounds':objectiveNames[objective];
  return name?name+' · '+(e.aPoints<3?'+1 victory point':'+1 Face'):'';
}
function scoreIcon(value){return `<div class="stat score-stat" role="img" title="Victory points" aria-label="${esc(value)} victory points"><span class="laurel-score"><img src="/art/ui/laurel.webp" alt=""><strong>${esc(value)}</strong></span></div>`;}
function stats(){if(view==='home'||!state){$('#stats').innerHTML='';return;}const chap=['','Wanderer','Disciple','Adept','Final challenge'][state.chapter];$('#stats').innerHTML=statIcon('heart','Vitality/Health',`${state.vitality}/${maxHP()}`,'hp')+statIcon('gold','Gold',state.gold,'gold')+faceIcon(state.face)+scoreIcon(state.score||0)+`<button type="button" class="stat stat-nav" data-view="deck" title="Open my deck" aria-label="Open my deck"><small>Deck</small><strong>${state.deck.length}</strong></button>`+[[state.mode==='tutorial'?'Lesson':'Chapter',state.mode==='tutorial'?`${Math.min(state.step+1,journeyTotal())}/${journeyTotal()}`:`${state.chapter===4?'Final':state.chapter+' · '+chap}`,state.mode==='tutorial'?'This shows your current tutorial lesson.':'This shows which chapter of the story you are in now.','chapter-stat'],['Progress',`${state.mode==='tutorial'?journeyProgress():currentEncounter()}/${journeyTotal()}`,state.mode==='tutorial'?'Completed lessons; advances when you continue.':'Current encounter out of the total; advances when you continue.','progress-stat']].map(([l,v,tip,cls])=>`<div class="stat ${cls}" title="${esc(tip)}"><small>${esc(l)}</small><strong>${esc(v)}</strong></div>`).join('');}

function learnSummary(rarity,n,stances=false){
  const noun=stances?'stances':'techniques';
  if(n===1||rarity==='common')return `Choose 1 of ${n} ${rarity} ${noun}`;
  const parts=[];let remaining=n;
  if(rarity==='rare'&&remaining>0){parts.push('1 rare');remaining--;}
  if((rarity==='rare'||rarity==='uncommon')&&remaining>0){parts.push('1 uncommon');remaining--;}
  if(remaining>0)parts.push(`${remaining} common`);
  return `Choose 1 of ${n} ${noun} (${parts.join(', ')})`;
}
function effects(s,reference=false,curseRisk=false){return (s||'').split(';').filter(Boolean).map(t=>{let [k,v,n,tags]=t.split(':');switch(k){case 'gold':return `${Number(v)>0?'+':''}${v} gold`;case 'face':return `${Number(v)>0?'+':''}${v} Face`;case 'heal':return `Recover ${v} vitality`;case 'injury':return `Lose ${v} vitality (never below 1)`;case 'learn':case 'replace':return learnSummary(v,Number(n),tags==='stance')+(tags&&tags!=='stance'?' · '+tags.split('|').map(tagLabel).join(' or '):'')+(k==='replace'?' · optionally forget an old technique':'');case 'learn_special':return 'Choose 1 of '+n+' '+v+' techniques';case 'learn_named':return `Learn ${ability(v).name}`;case 'upgrade':return `Upgrade ${v} technique`;case 'remove':return `Forget ${v} technique`;case 'item':{const i=item(v);return i?`Receive ${i.name} (${itemSummary(i)})${!reference&&arr(state?.inventory).includes(i.id)?' · Already owned':''}`:'Receive equipment';}case 'cursed_item':return curseRisk?'Receive 1 random cursed item with a risk of being discovered':'Receive 1 random cursed item';case 'shop':return `${cap(v)} shop`;default:return t;}}).join(' · ')||'No additional effect';}
// Fixed rewards can be inspected without claiming them or choosing the road.
function cursedCandidates(reference=false){
  const found=new Set([...arr(state?.foundCursedItems),...arr(state?.inventory)]);
  return Object.values(catalog?.items||{}).filter(i=>i.cursed&&(reference||!found.has(i.id)));
}
function previewCurses(reference=false){
  const pool=cursedCandidates(reference);
  dlg.classList?.toggle('reward-comparison-dialog',true);
  dc.innerHTML=`<div class="fixed-reward-preview"><h3>Possible cursed equipment</h3><p>One previously undiscovered cursed item is awarded at random if you get away unnoticed or win the ambush. Cursed gear must be equipped manually.</p><div class="collection">${pool.map(i=>renderItemCard(i)).join('')||'<p>You have already found every cursed item.</p>'}</div></div>`;
  localize(dc);prepareTouchHints();dlg.showModal();
}
function fixedRewardPreviews(fx,reference=false){
  const buttons=[];
  for(const effect of (fx||'').split(';')){
    const [kind,id]=effect.split(':');
    const a=kind==='learn_named'?catalog?.abilities?.[id]:null,i=kind==='item'?item(id):null;
    if(kind==='cursed_item')buttons.push(action('Preview possible cursed items','preview_curses',{reference:reference?'1':'0'},false,'reward-preview'));
    if(a||i)buttons.push(action('Preview '+(a||i).name,'preview_reward',a?{ability:id}:{item:id},false,'reward-preview'));
  }
  return buttons.length?`<div class="reward-previews">${buttons.join('')}</div>`:'';
}
// Keep the reward description and its read-only previews together in every
// encounter option, including post-victory choices.
function rewardEffect(fx,reference=false,prefix='',cls='',curseRisk=false){
  return `<p class="effect${cls?' '+cls:''}">${esc(prefix+effects(fx,reference,curseRisk))}</p>${fixedRewardPreviews(fx,reference)}`;
}
function equipmentRewardComparison(i,worn){
  // The reward is the catalogue's base item; the worn copy has its actual upgrade.
  const owned=arr(state?.inventory).includes(i.id);
  return `<div class="reward-comparison"><section class="reward-comparison-pane"><h4>Offered equipment</h4>${renderItemCard(i,owned?'<p class="muted">Already owned</p>':'')}</section><section class="reward-comparison-pane"><h4>Currently worn in that slot</h4>${itemCard(worn,'',true)}</section></div>`;
}
function previewReward({ability:id,item:gearId}){
  const a=id&&catalog?.abilities?.[id],i=gearId&&item(gearId);
  if(!a&&!i)return;
  const worn=!a&&i?item(state?.equipped?.[i.slot]):null;
  const compare=!!(worn&&worn.slot===i.slot);
  dlg.classList?.toggle('reward-comparison-dialog',compare);
  dc.innerHTML=`<div class="fixed-reward-preview"><h3>Reward preview</h3>${a?cardHTML(a):compare?equipmentRewardComparison(i,worn):renderItemCard(i)}</div>`;
  localize(dc);prepareTouchHints();dlg.showModal();
}
function roadOption(e,which,reference=false){
  const isA=which==='a',label=isA?e.aLabel:e.bLabel,fee=isA?e.aCost:e.bCost,rawFX=isA?e.aEffects:e.bEffects,req=isA?e.aFace:e.bFace;
  const fx=!reference&&isA&&state?.mode==='tutorial'&&state.tutorialLearn&&arr(state.roads).includes(e.id)?(rawFX||'').replace(/(?:^|;)(?:learn|replace|learn_special):[^;]+/,m=>(m.startsWith(';')?';':'')+'learn_named:'+state.tutorialLearn):rawFX;
  if(!label)return '';
  const caption=label+(fee?` · ${fee} gold`:' · Free');
  const requirement=faceLabel(req),goldLimit=isA?null:e.bMaxGold,combat=e.kind==='combat'&&isA,vp=(isA?e.aPoints:e.bPoints)??(combat?(e.chapter==='final'?200:3):1);
  return `<div class="option"><div class="option-choice">${reference?`<strong class="reference-option">${esc(caption)}</strong>`:action(caption,'encounter',{encounter:e.id,choice:which},!roadAvailable(e,which))}${pointMark(vp,combat?'Victory points on victory':'Victory points')}</div>${reference?(requirement?`<p class="reference-condition">Requires ${esc(requirement)}</p>`:''):faceMark(req)}${goldLimit==null?'':reference?`<p class="reference-condition">Requires ${esc(goldLimit)} gold or less</p>`:`<p class="face-req ${state.gold<=goldLimit?'met':'locked'}">${state.gold<=goldLimit?'':'Locked · '}Requires ${esc(goldLimit)} gold or less</p>`}${!reference&&fee>state.gold?'<p class="face-req locked">Not enough gold</p>':''}${!reference&&forcedActive()&&!isForced(e)?'<p class="face-req locked">Unavailable during a forced challenge</p>':''}${!isA&&e.bDescription?`<p class="effect">${esc(e.bDescription)}</p>`:''}${!reference&&(fx||'').split(';').includes('cursed_item:1')&&!cursedCandidates().length?'<p class="face-req locked">You have already found every cursed item.</p>':''}${!combat&&(fx||'').split(';').includes('cursed_item:1')?'<p class="effect loss">Risk: 20% officials, 10% restless ghost. Either means lethal combat. Keep the relic only if undisturbed or victorious.</p>':''}${rewardEffect(fx,reference,combat?'Win: ':'','',!combat)}${combat&&e.opponentYields?'<p class="effect">The opponent surrenders if you lead on proportional damage after '+esc(e.roundLimit)+' rounds. Full victory rewards.</p>':combat&&e.knockoutOnly&&e.fightType!=='lethal'?'<p class="effect">You must knock out the opponent within '+esc(e.roundLimit)+' rounds. Leading on damage is not enough.</p>':''}${combat&&e.chapter==='final'&&!e.knockoutOnly&&e.fightType!=='lethal'?'<p class="effect">Win by knockout or by inflicting the greater proportion of maximum vitality as damage within '+esc(e.roundLimit)+' rounds.</p>':''}${combat&&objectiveText(e,reference)?'<p class="effect">Bonus: '+esc(objectiveText(e,reference))+'</p>':''}${combat?rewardEffect(e.loss,reference,'Loss or draw: ','loss'):''}</div>`;
}
function chapterLabel(chapter){return ({'1':'Chapter 1','2':'Chapter 2','3':'Chapter 3',common:'Shared',final:'Final challenge'})[chapter]||chapter;}
function roadCard(e,reference=false){
  const force=forcedLabel(e),combat=e.kind==='combat',art=artwork('encounters',e.id,'encounter-art');
  return `<article class="panel road ${esc(e.kind)}"><div class="kind"><span>${combat?fightBadge(e.fightType,e):esc(e.kind)}${reference?' · '+esc(chapterLabel(e.chapter)):e.chapter==='common'?' · Shared':''}</span>${!reference&&isForced(e)?'<span class="forced-mark">Forced challenge</span>':''}${combat?`<span>${e.vitality} HP · ${e.roundLimit} rounds</span>`:''}</div><h3>${esc(e.name)}</h3><div class="road-scene${art?' has-scene-art':''}">${art}<div class="road-description"><p>${esc(e.description)}</p>${combat&&e.style?`<p class="muted opponent-style">${esc(e.style)}</p>`:''}${reference&&combat?`<p class="muted reference-opponent">${esc(e.opponent)}${e.enemyEnergy?' · '+esc(e.enemyEnergy)+' energy':''}${e.knockoutOnly?' · Knockout required':''}</p>`:''}${reference&&force?`<p class="reference-condition">Forced challenge at ${esc(force)}</p>`:''}</div></div><div class="options">${roadOption(e,'a',reference)}${roadOption(e,'b',reference)}</div></article>`;
}
function travel(){if(state.mode==='tutorial')return timeline()+`<div class="roads">${arr(state.roads).map(id=>roadCard(encounter(id))).join('')}</div>`;return heading('On the road',state.chapter===4?'Choose your final challenge':forcedActive()?'Forced challenge':'Three roads lie ahead',state.chapter===4?'One final contest will determine the outcome of your journey.':`Encounter ${state.step+1} of ${chapterLength()} in this chapter. ${forcedActive()?'Your reputation or wealth has attracted a challenge. Choose one of the forced encounters and an available option.':'Choose a destination; unchosen roads may return later.'}`)+timeline()+`<div class="roads">${arr(state.roads).map(id=>roadCard(encounter(id))).join('')}</div>${!arr(state.roads).some(id=>{let e=encounter(id);return roadAvailable(e,'a')||roadAvailable(e,'b');})?`<p>${action('Continue on an uneventful road','skip_road')}</p>`:''}`;}
function hp(n,max){return `<div class="hp-track" role="img" aria-label="${n} of ${max} vitality">${Array.from({length:max},(_,i)=>`<span class="${i<n?'filled':''}"></span>`).join('')}</div>`;}
function damage(a,d,vulnerability=[]){return a.map((v,i)=>{const hit=Math.max(0,v-d[i]);return hit>0?hit+(vulnerability?.[i]||0):0;});}const sum=a=>a.reduce((n,v)=>n+v,0);
function played(t,enemy=false){return arr(t.played).map(p=>`<span class="chip">${esc(ability(p.card.ability).name)}${p.card.upgraded?' +':''}${p.target?' → '+esc(p.target):''} · ${p.cost}E</span>`).join('')||'<span class="muted">No techniques played yet.</span>';}
function fighter(label,n,max,t,hits,enemy=false){return `<section class="panel fighter"><div class="fighter-top"><h3>${esc(label)}</h3><strong>${n}/${max} vitality</strong></div>${hp(n,max)}<div class="grid-group">${grid('Attack',{values:effectiveAttack(t),type:'atk',help:enemy?'enemy-attack':'player-attack'})}${grid('Defense',{values:effectiveDefense(t),type:'def',help:enemy?'enemy-defense':'player-defense'})}${grid('Damage received',{values:hits,type:'hit',extra:true,help:enemy?'enemy-damage':'player-damage'})}</div><div class="${enemy?'intent':'played'}"><div class="kicker">${enemy?'Telegraphed sequence'+(Number.isFinite(t.energy)?` · ${sum(arr(t.played).map(p=>p.cost))}/${sum(arr(t.played).map(p=>p.cost))+t.energy}E`:''):'Your sequence'}</div>${played(t,enemy)}</div></section>`;}
// Compact portrait planning board. The masks match the cost formula exactly:
// history is deliberately excluded, and overlapping discounts count once.
function combatPlan(f,e,p,enemy,toPlayer,vitality,maximum){
  const lasting=p.persistent|p.stanceSynergy,immediate=p.immediate&~lasting,open=detailsVisible();
  return `<section class="combat-plan panel" aria-label="Combat plan"><div class="plan-header"><div class="plan-health"><span>You</span> <strong>${esc(vitality)}/${esc(maximum)}</strong></div><div class="plan-health" title="${esc(e.opponent)}"><span>Opponent</span> <strong>${esc(f.enemyVitality)}/${esc(e.vitality)}</strong></div><button type="button" class="secondary" id="combat-detail-toggle" aria-controls="combat-overview" aria-expanded="${open}" aria-label="${open?'Hide combat details':'Show combat details'}" title="${open?'Hide combat details':'Show combat details'}">${open?'Hide details':'Details'}</button></div><div class="grid-group plan-grids">${grid('Enemy attack',{values:effectiveAttack(enemy),type:'atk',help:'enemy-attack'})}${grid('Enemy defense',{values:effectiveDefense(enemy),type:'def',help:'enemy-defense'})}${grid('Incoming damage',{values:toPlayer,type:'hit',help:'player-damage'})}${grid('Active synergy',{mask:immediate,persistent:lasting,help:'active'})}</div></section>`;
}
// Progressive disclosure is a presentation preference, not combat state.
const historyDiscoveryKey='wandering-fist-history-discovered'+(testInstance?'-test':'');
let historyDiscovered=false;
try{historyDiscovered=localStorage.getItem(historyDiscoveryKey)==='1';}catch{/* Memory fallback. */}
function isHistoryTechnique(card){return catalog?.abilities?.[card?.ability]?.targetRule==='synergy_history';}
function showHistoryGrid(hand,deck){
  if(!historyDiscovered&&hand.some(isHistoryTechnique)){
    historyDiscovered=true;
    try{localStorage.setItem(historyDiscoveryKey,'1');}catch{/* Memory fallback. */}
  }
  return historyDiscovered&&(hand.some(isHistoryTechnique)||arr(deck).some(isHistoryTechnique));
}
function hasCombatSynergyTechnique(card){return !!catalog?.abilities?.[card?.ability]?.stanceSynergy;}
// Show the existing per-round quantities using the same glyphs and help as
// equipment cards. Healing is the actual amount restored this round (capped
// by maximum vitality), not the uncapped equipment modifier.
function combatRoundBonuses(f,energy,maxEnergy,regen){
  const hand=f.handSize||6,healed=f.roundHealing||0;
  return `<div class="gear-bonuses combat-round-bonuses" role="group" aria-label="Round bonuses">${gearBonusIcon('hand',`Draw ${hand}`,hand)}${healed>0?gearBonusIcon('round',`${signed(healed)} vitality this round`,healed):''}${gearBonusIcon('regeneration',`${signed(regen)} energy regeneration`,regen,`Next round: ${Math.min(maxEnergy,energy+regen)}`)}</div>`;
}
function combat(){
 let f=state.combat,e=encounter(f.encounter),p=f.player,enemy=f.enemy,toPlayer=damage(effectiveAttack(enemy),effectiveDefense(p),f.vulnerability),toEnemy=damage(effectiveAttack(p),effectiveDefense(enemy)),playedStances=arr(p.played).filter(x=>actual(x.card).category==='stance'),activeStances=[...arr(f.stances),...playedStances.map(x=>x.card)].slice(-1),maxEnergy=f.maxEnergy||4,regen=f.regenEnergy||3;
 const hand=arr(f.hand),replaced=arr(f.spentStances).length+Math.max(0,arr(f.stances).length+playedStances.length-1);
 const historyVisible=showHistoryGrid(hand,state.deck);
 const combatSynergyVisible=!!p.stanceSynergy||[...arr(state.deck),...hand].some(hasCombatSynergyTechnique);
 const header=`<div class="combat-heading"><h2>${esc(e.name)} <span class="round-number">Round ${f.round} / ${e.roundLimit}</span></h2>${fightBadge(f.fightType||'duel',e)}${e.opponentYields&&f.fightType==='lethal'?'<span class="notice" title="The opponent yields if you have inflicted a greater proportion of their maximum vitality as damage when the round limit is reached.">Win by knockout or enemy surrender</span>':e.knockoutOnly||f.fightType==='lethal'?'<span class="notice" title="You must knock out the opponent before the final round ends. Leading on damage is not enough.">Knockout required · no win on points</span>':e.chapter==='final'?'<span class="notice" title="If both fighters survive the round limit, the fighter who inflicted the greater proportion of maximum vitality as damage wins.">Win by knockout or on points</span>':''}${f.fightType&&objectiveText(e)?`<span class="combat-objective" title="Optional combat bonus">Bonus: ${esc(objectiveText(e))}</span>`:''}${f.last?`<span class="previous-round" title="Vitality after exchange: ${f.last.playerVitality} yours, ${f.last.enemyVitality} opponent’s.">Last round: dealt ${f.last.enemyDamage} · received ${f.last.playerDamage}</span>`:''}</div>`;
 const synergy=`<section class="panel combat-status" aria-label="Synergies and bonuses"><div class="grid-group combat-synergy">${grid('Immediate',{mask:p.immediate,help:'immediate'})}${grid('All round',{persistent:p.persistent,help:'round'})}${combatSynergyVisible?grid('Combat synergy',{persistent:p.stanceSynergy,help:'combat'}):''}${historyVisible?grid('History only',{mask:p.history,type:'history',extra:true,help:'history'}):''}${p.stanceAttack?grid('Attack bonus',{values:bonusValues(p.stanceAttack),type:'atk',extra:true,help:'attack-bonus'}):''}${p.stanceDefense?grid('Defense bonus',{values:bonusValues(p.stanceDefense),type:'def',extra:true,help:'defense-bonus'}):''}${arr(f.armor).some(Boolean)?grid('Gear armor',{values:p.armor,type:'def',extra:true,help:'armor'}):''}${vulnerabilityGrid(f.vulnerability,true)}</div><details class="combat-help"><summary>Synergy &amp; armor guide</summary><p class="legend">○ = affinity · ● = next technique · underlined ● = every following technique this round. Gold outline = active match. Combat synergy lasts for this fight. History only enables targeting. Stance attack and defense bonuses apply once per marked zone when techniques contribute attack or defense there. Gear armor alone does not activate stance defense. Gear armor is included in your defense; a non-renewing zone wears out if damage gets through.</p></details>${activeStances.length?`<div class="stance-status" data-tutorial-stance><strong>Active stance:</strong> ${activeStances.map(card=>esc(actual(card).name)+(card.upgraded?' +':'')).join(' · ')}</div>`:''}${f.wornArmor?`<div class="stance-status">Spent armor: ${esc(maskText(f.wornArmor))}</div>`:''}</section>`;
 const toolbar=`<div class="combat-toolbar"><div class="combat-readout"><div class="energy-status"><div class="energy">${Array.from({length:maxEnergy},(_,i)=>`<span class="pip ${i<p.energy?'on':''}" aria-hidden="true"></span>`).join('')}<span class="energy-count">${p.energy}/${maxEnergy} energy</span></div>${combatRoundBonuses(f,p.energy,maxEnergy,regen)}</div><div class="status-live">If resolved now: deal ${sum(toEnemy)} · receive ${sum(toPlayer)}</div></div><div class="row combat-actions">${f.round>=2?action('Give up · −2 Face','surrender_prompt',{},state.face<2,'secondary'):''}${action('↶ Undo','undo',{},!arr(p.played).length,'secondary')}${action('End round →','end_round')}</div></div>`;

 const cards=hand.map(card=>{
   let a=actual(card),c=cost(a,p),unavailable=c>p.energy||(a.targetRule!=='fixed'&&!targets(a,p));
   let label=c>p.energy?'Need energy':a.targetRule!=='fixed'&&!targets(a,p)?'No target':a.targetRule==='fixed'?`Play · ${c}E`:`Target · ${c}E`;
   const recommended=!unavailable&&guideMatches('play',{card:card.id});
   return cardHTML(a,{card,turn:p,compact:true,dim:unavailable,button:`${recommended?guideCardCue(a):''}<div class="card-actions">${action(label,'play',{card:card.id},unavailable)}<button type="button" class="secondary card-details" data-action="card_details" data-card="${card.id}" aria-label="Details for ${esc(a.name)}">Info</button></div>`});
 }).join('');
 return `<div class="combat-screen" data-combat-details="${detailsVisible()?'open':'closed'}">${header}${combatPlan(f,e,p,enemy,toPlayer,state.vitality,maxHP())}<div class="combat-overview" id="combat-overview"><div class="combat-layout">${fighter('You',state.vitality,maxHP(),p,toPlayer)}${fighter(e.opponent,f.enemyVitality,e.vitality,enemy,toEnemy,true)}</div>${synergy}</div>${toolbar}${state.mode==='tutorial'?guidedPanel():''}<div class="hand-heading"><h2>Your hand <span>${hand.length} card${hand.length===1?'':'s'} remaining</span></h2>${hand.length>1?'<span class="hand-hint">Scroll sideways for more cards</span>':''}</div><div class="hand" data-round="${f.round}" role="region" data-encounter="${esc(f.encounter)}" data-hand-size="${Math.max(f.handSize||6,hand.length)}" aria-label="Your hand" tabindex="0">${cards||'<p class="empty">Your hand is empty. End the round when ready.</p>'}</div><div class="piles"><button type="button" class="pile secondary" data-action="view_pile" data-pile="draw" aria-haspopup="dialog"><span>Draw pile</span><strong>${f.drawCount??arr(f.draw).length}</strong></button><div class="muted">${activeStances.length?'1 active stance':'No active stance'} · ${replaced} replaced</div><button type="button" class="pile secondary" data-action="view_pile" data-pile="discard" aria-haspopup="dialog"><span>Discard pile</span><strong>${f.discardCount??arr(f.discard).length}</strong></button></div></div>`;
}
// Full exchange summary shared by rewards and resolved encounters.
function lastRound(r){return r?`<div class="last-round"><strong>Round ${r.round} resolved:</strong> you dealt ${r.enemyDamage} and received ${r.playerDamage} damage. Vitality after exchange: ${r.playerVitality} yours, ${r.enemyVitality} opponent’s.</div>`:'';}
// Only completed fights have a summary. Older completed saves have a
// last-round result but no starting vitality, so never guess their totals.
function fightDecision(r){
  // Explain the recorded result, never change it or re-score a save.
  const f=r?.summary;
  if(!f||!(r.playerVitality>0&&r.enemyVitality>0))return '';
  if(f.timeoutRule==='yield'){
    return f.outcome==='Victory'?'Victory by opponent surrender after '+r.round+' rounds. You inflicted a greater proportion of maximum vitality as damage. Full victory rewards apply.':'Defeat at the round limit: the opponent did not surrender because you did not lead on proportional damage.';
  }
  if(f.timeoutRule==='points'){
    const why={Victory:'You inflicted a greater proportion of maximum vitality as damage.',Defeat:'Your opponent inflicted a greater proportion of maximum vitality as damage.',Draw:'Both fighters inflicted the same proportion of maximum vitality as damage.'}[f.outcome];
    return why?f.outcome+' on points after '+r.round+' rounds. '+why:'';
  }
  const e=state?.encounter?encounter(state.encounter):null;
  // Old final-challenge defeats without a recorded decision used the
  // knockout-only rule. Preserve their explanation after upgrading.
  if(f.outcome!=='Defeat'||!(f.timeoutRule==='knockout'||(!f.timeoutRule&&(state?.chapter===4||(e&&(e.knockoutOnly||e.fightType==='lethal')&&r.round>=e.roundLimit)))))return '';
  const oldFinal=!f.timeoutRule&&state?.chapter===4?' (previous rules)':'';
  return 'Defeat by timeout'+oldFinal+': you had to knock out the opponent within '+r.round+' rounds. The opponent still had '+r.enemyVitality+' vitality. Leading on damage was not enough.';
}
function fightSummary(r,currentVitality){
  if(!r)return '';
  const f=r.summary;
  if(!f)return lastRound(r)+'<p class="muted legacy-fight-summary">Last round only — full combat totals are unavailable for this saved encounter.</p>';
  const stat=(label,value,cls='')=>`<div class="fight-stat ${cls}"><small>${label}</small><strong>${esc(value)}</strong></div>`;
  const difference=currentVitality-r.playerVitality, reason=fightDecision(r);
  return `<section class="fight-summary" aria-label="Full combat summary">
    <div class="fight-summary-heading"><h3 class="fight-outcome ${f.outcome==='Victory'?'win':f.outcome==='Defeat'?'loss':''}">${esc(f.outcome)}</h3><span>Combat completed in ${r.round} ${r.round===1?'round':'rounds'}</span></div>
    <div class="fight-summary-stats">${stat('Your vitality',f.playerStartVitality+' → '+r.playerVitality)}${stat('Opponent vitality',f.enemyStartVitality+' → '+r.enemyVitality)}${stat('Damage dealt (vitality lost)',f.enemyVitalityLost,'dealt')}${stat('Damage received (vitality lost)',f.playerVitalityLost,'received')}</div>
    ${reason?`<p class="fight-summary-note">${esc(reason)}</p>`: ''}
    ${f.opponentWithdrew?'<p class="fight-summary-note">Your opponent respects your resolve and withdraws, leaving you alive.</p>':''}
    ${f.playerHealing?`<p class="fight-summary-note">Equipment restored ${esc(f.playerHealing)} vitality during combat. Damage received counts all vitality lost, including damage later healed.</p>`:''}
    ${f.enemyOverkill||f.playerOverkill?`<p class="fight-summary-note">Excess damage beyond zero (not vitality lost): dealt ${f.enemyOverkill} · received ${f.playerOverkill}.</p>`:''}
    ${Number.isFinite(currentVitality)&&difference!==0?`<p class="fight-summary-note">Current vitality after recovery and encounter effects: <strong>${currentVitality}/${maxHP()}</strong> (${difference>0?'+':''}${difference} since combat ended).</p>`:''}
    <details class="fight-summary-details"><summary>Final round details</summary>${lastRound(r)}</details>
  </section>`;
}
function encounterMessageLine(limit,muted=false){
  const message=arr(state?.encounterMessages).slice(-limit).join(' · ');
  return message?`<p class="encounter-messages${muted?' muted':''}">${esc(message)}</p>`:'';
}
// Both encounter rewards and paid shop services use the same detailed
// technique cards, including the current grids and exact upgrade benefit.
function deckServiceCards(kind,type,attrs={}){
  return state.deck.filter(c=>kind!=='upgrade'||!c.upgraded).map(c=>cardHTML(actual(c),{card:c,button:action(kind==='upgrade'?'Upgrade this card':'Forget this card',type,{...attrs,card:c.id},false,kind==='upgrade'?'upgrade-confirm':'')}));
}
function reward(){let r=state.reward,e=encounter(state.encounter),desc={learn:r.forgetAfter?'Learn a technique and optionally forget an old one.':'Add one technique to your deck, or decline.',upgrade:'Choose a card to upgrade. Each copy may be upgraded once.',remove:'Forget one technique. Your deck must retain at least eight cards.'}[r.kind];let cards=r.kind==='learn'?arr(r.offers).map(id=>cardHTML(ability(id),{button:action(faceAllowed(ability(id).learnFace)?'Learn technique':'Face requirement not met','reward',{ability:id},!faceAllowed(ability(id).learnFace))})):deckServiceCards(r.kind,'reward');return heading(e?.name||'Reward',titleCase(r.kind==='learn'?'Learn a technique':r.kind==='upgrade'?'Upgrade your technique':'Forget a technique'),desc)+fightSummary(state.lastFight,state.vitality)+`<div class="row">${action('Decline reward','reward',{choice:'skip'},false,'secondary')}</div>${encounterMessageLine(3,true)}<div class="collection">${cards.join('')}</div>`;}
function equipmentServices(sh){
  const owned=arr(state.inventory).map(item).filter(Boolean),used=arr(sh.used),special=sh.profile!=='roadside';
  if(!owned.length)return '';
  return `<h2 class="combat-toolbar">${special?'Sell or improve equipment':'Sell equipment'}</h2><div class="collection">${owned.map(i=>{
    const equipped=state.equipped?.[i.slot]===i.id,value=Math.max(1,Math.floor(i.price/2));
    const buttons=[action(`Sell · +${value} gold`,'gear_service_prompt',{choice:'sell',item:i.id},false,'secondary')];
    if(special){
      if(!equipped)buttons.push(action('Exchange for a technique upgrade','gear_service_prompt',{choice:'trade_training',item:i.id},used.includes('trade_training')||!state.deck.some(c=>!c.upgraded),'secondary'));
      const upgrade=armorRefinement(i),refined=arr(state.refinedItems).includes(i.id),serviceUsed=used.includes('refine_item');
      if(upgrade){
        const summary=`${refined?'Upgraded':'Armor upgrade'} · ${esc(zoneNames[upgrade.zone])}: <strong>${upgrade.before} → ${upgrade.after}</strong>`;
        buttons.push(`<p class="gear-refinement">${refined?summary:`<button type="button" class="upgrade-preview-trigger" data-ui="upgrade-preview" aria-pressed="false" title="Hover or tap to highlight the upgrade.">${summary}</button>`}</p>`);
      }
      const label=refined?'Armor already upgraded':!upgrade?'No armor to upgrade':serviceUsed?'Upgrade used this visit':`Upgrade armor · ${price(6)} gold`;
      // Mark a genuinely refinable item, even if the player cannot afford it yet.
      const hint=upgrade&&!refined&&!serviceUsed?{'tutorial-refine':'true'}:{};
      buttons.push(action(label,'shop',{choice:'refine_item',item:i.id,...hint},serviceUsed||refined||!upgrade||state.gold<price(6),'secondary upgrade-confirm'));
    }
    return itemCard(i,`<div class="gear-services">${buttons.join('')}</div>`,equipped,false,special);
  }).join('')}</div>`;
}
function mercy(){const e=encounter(state.encounter);return `<section class="panel intro">${heading('Victory',e.name,'The guards are at your mercy. Choose your reward.')}${fightSummary(state.lastFight,state.vitality)}<div class="option"><div class="option-choice">${action('Spare the guards','mercy',{choice:'spare'})}${pointMark(3+Number(!!state.mercyFlawless))}</div><p class="effect">+1 Face · No loot or training</p></div><div class="option"><div class="option-choice">${action('Finish the guards and take the loot','mercy',{choice:'loot'})}${pointMark(e.aPoints+(state.mercyBonus||0))}</div>${rewardEffect(e.aEffects)}</div></section>`;}
function shop(){let sh=state.shop,used=arr(sh.used),e=encounter(state.encounter);let offers=arr(sh.offers).map(id=>{let a=ability(id),p=price({common:4,uncommon:7,rare:10}[a.rarity]),sold=used.includes('learn:'+id);return cardHTML(a,{button:action(sold?'Sold':!faceAllowed(a.learnFace)?`Face locked · ${p} gold`:`Buy · ${p} gold`,'shop',{choice:'learn',ability:id},sold||p>state.gold||!faceAllowed(a.learnFace))});}).join('');return heading(e?.name||'Shop',`${cap(sh.profile)} merchant`,state.face>=6?'Your reputation grants a 1-gold discount on each purchase.':'Each service and technique can be purchased once per visit.')+`<div class="panel"><h3>Services</h3><div class="services">${action(`Upgrade technique · ${price(5)} gold`,'shop_service',{choice:'upgrade'},used.includes('upgrade')||price(5)>state.gold||!state.deck.some(c=>!c.upgraded))}${action(`Forget · ${price(5)} gold`,'shop_service',{choice:'remove'},used.includes('remove')||price(5)>state.gold||state.deck.length<=8)}${action(`Recover 6 vitality · ${price(4)} gold`,'shop',{choice:'heal'},used.includes('heal')||price(4)>state.gold||state.vitality>=maxHP())}${action('Leave shop','shop',{choice:'leave'},false,'secondary')}</div></div><h2 class="combat-toolbar">Techniques for sale · Equipment for sale</h2><div class="collection">${offers}${shopGear(sh)}</div>${equipmentServices(sh)}`; }
function aftermath(){
  const e=encounter(state.encounter),last=arr(state.log).slice(-1)[0],points=arr(state.entryPoints).slice(-1)[0];
  return `<section class="panel intro">${heading('Encounter resolved',e?.name||'Uneventful road',state.lastFight?.summary?.outcome||last?.outcome||'')}${points!=null?`<div class="row">${pointMark(points,'Points earned')}<strong>${points===0?'No points earned':'Points earned'}</strong></div>`:''}${fightSummary(state.lastFight,state.vitality)}${encounterMessageLine(6)}${action(state.chapter===4?'See journey result →':'Continue travelling →','continue')}</section>`;
}
let scores=null,scoreSelection=null;
function scoreTable(entries,withPoints=false){return `<table class="journey-table"><thead><tr><th>Encounter</th><th>Result</th>${withPoints?'<th>Points</th>':''}</tr></thead><tbody>${arr(entries).map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.outcome)}${x.note?`<div class="muted">${esc(x.note)}</div>`:''}</td>${withPoints?`<td>${esc(x.points)}</td>`:''}</tr>`).join('')}</tbody></table>`;}
function rankingTable(entries){return entries.length?`<table class="score-table"><thead><tr><th>Rank</th><th>Initials</th><th>Points</th><th>Final result</th></tr></thead><tbody>${entries.map((x,i)=>`<tr><td>${i+1}</td><td>${action(x.initials,'score_detail',{item:x.id},false,'text-button')}</td><td>${esc(x.score)}</td><td>${esc(x.outcome)}</td></tr>`).join('')}</tbody></table>`:'<p>No scores recorded yet.</p>';}
// The server awards and archives these values; do not recompute scores in JS.
function endBonusSummary(b){return b? `<p class="muted end-bonus"><strong>End-of-journey bonus</strong> · <span>Gold bonus: +${esc(b.goldPoints)} VP</span> · <span>Face bonus: +${esc(b.facePoints)} VP</span></p>`:'';}
function leaderboard(){
  if(scoreSelection){const entry=arr(scores).find(x=>x.id===scoreSelection);if(entry)return `<section class="panel result">${heading(entry.ranked?'Ranked high scores':'Legacy high scores',entry.initials+' · '+entry.score+' victory points',entry.outcome+' · '+String(entry.date).slice(0,10))}${action('Back to high scores','score_back',{},false,'secondary')}${endBonusSummary(entry.endBonus)}${journeyStatistics(entry.stats)}${scoreEquipment(entry.equipment)}${scoreTable(entry.journey,true)}</section>`;}
  const ranked=arr(scores).filter(x=>x.ranked===true),legacy=arr(scores).filter(x=>x.ranked!==true);
  return `<section class="panel result">${heading('High scores','Hall of the Wandering Fist','Ranked journeys · top 100')}${scores===null?'<p>Loading scores…</p>':rankingTable(ranked)}${legacy.length?`<h3 class="combat-toolbar">Legacy scores</h3><p class="muted">Journeys recorded under earlier scoring or security rules. These do not count toward the ranked list.</p>${rankingTable(legacy)}`:''}<p class="muted">Select initials to read the full journey.</p>${action('Refresh scores','scores_refresh',{},false,'secondary')}</section>`;
}
async function openScores(){view='scores';scoreSelection=null;scores=null;render();setBusy(true);error('');try{scores=(await request('/api/scores')).body;if(view==='scores')render();}catch(e){scores=[];error(e.message||'Could not load scores.');if(view==='scores')render();}finally{setBusy(false);}}
function journeyModeLabel(){return state.mode==='tutorial'?'Learn the Way · Unranked':state.mode==='ranked'?'Ranked journey':state.mode==='practice'?'Practice journey (custom seed)':'Legacy journey (earlier ranking rules)';}
function scoreSubmission(){if(state.mode!=='ranked')return `<p class="notice">${journeyModeLabel()} · Not eligible for ranked high scores.</p><p class="muted">Start a new journey with the seed left blank to qualify for ranked scores, even if you die.</p>`;return state.scoreSubmitted?'<p class="notice">Your score has been submitted.</p>':`<div class="score-submit"><h3>Record your score</h3><p class="muted">Your three initials, points, encounter results, journey statistics and final equipment will be publicly visible.</p><div class="row"><label>Initials <input id="score-initials" maxlength="3" minlength="3" pattern="[A-Za-z]{3}" autocomplete="off" autocapitalize="characters" size="3" aria-label="Three initials A to Z"></label>${action('Submit score','submit_score')}</div></div>`;}
function journeyStatistics(st){
  if(!st)return '';
  const values=[['Fights won',st.wins],['Fights drawn',st.draws],['Fights lost',st.losses],['Surrenders',st.surrenders],['Damage dealt',st.damageDealt],['Damage received',st.damageReceived],['Energy saved by synergy',st.energySaved],['Damage prevented by armor',st.armorPrevented],['Highest Face',st.highestFace],['Gold earned',st.goldEarned],['Gold spent',st.goldSpent]];
  const techniques=Object.entries(st.techniques||{}).sort((a,b)=>b[1]-a[1]).slice(0,5);
  return `<section class="journey-statistics"><h3>Journey statistics</h3>${st.partial?'<p class="muted">Statistics are partial for journeys started before this update.</p>':''}<div class="journey-stat-grid">${values.map(([label,value])=>`<div class="stat"><small>${esc(label)}</small><strong>${esc(value??0)}</strong></div>`).join('')}</div>${techniques.length?`<h4>Most played techniques</h4><ol>${techniques.map(([id,n])=>`<li>${esc(ability(id)?.name||titleCase(id))} · ${esc(n)} plays</li>`).join('')}</ol>`:''}${st.causeOfDeath?`<p class="notice">Cause of death: ${esc(st.causeOfDeath)}</p>`:''}</section>`;
}
function journeyEntries(){return arr(state.log).map((x,i)=>({...x,points:state.entryPoints?.[i]??(x.outcome==='Victory'?(i===state.log.length-1&&state.finalResult==='Victory'?(state.rulesVersion>=2?200:150):3):['Defeat','Death','Surrender'].includes(x.outcome)?0:1),note:state.entryNotes?.[i]}));}
function tutorialFinished(){
  const complete=state.outcome==='Tutorial complete';
  return `<section class="panel result">${heading('Learn the Way',complete?'Tutorial complete':'Your journey has ended',complete?'You have completed all eight lessons. Begin a regular journey when you are ready.':'You can restart this lesson without losing the earlier ones.')}${timeline()}${complete?'<p>'+esc(tr('Tutorial journeys are not ranked.'))+'</p>':fightSummary(state.lastFight,state.vitality)}<div class="row">${action('Return to regular journey','regular_journey')}${complete?action('Restart tutorial','new_tutorial_prompt',{},false,'secondary'):action('Restart lesson','restart_lesson_prompt',{},false,'secondary')}</div></section>`;
}
function finished(){if(state.mode==='tutorial')return tutorialFinished();let win=state.outcome==='Victory';return `<section class="panel result">${heading('Journey complete',win?'A wandering master':state.outcome==='Death'?'Your journey has ended':'The road continues',win?'You prevailed in the final challenge.':state.outcome==='Death'?'You fell in a lethal encounter.':'You completed the journey, but did not win the final contest.')}${timeline()}<p>Final result: <strong>${esc(state.outcome)}</strong> · ${state.score||0} victory points · ${state.gold} gold · Face ${state.face}/10 · ${state.deck.length} techniques</p>${endBonusSummary(state.endBonus)}${scoreSubmission()}${fightSummary(state.lastFight,state.vitality)}${journeyStatistics(state.stats)}${scoreTable(journeyEntries(),true)}<div class="row combat-toolbar"><button data-view="deck" class="secondary">Inspect final deck</button><button data-view="scores" class="secondary">High scores</button>${action('Start another journey','new_prompt')}</div></section>`;}

// Shared, read-only help on equipment cards and their stat summary. Native
// titles work even inside reward dialogs; the existing touch hint dialog also
// makes these labels accessible by tap, Enter or Space.
const gearHelp={
  armor:'Armor automatically blocks attack in the same square, without spending energy.',
  totalarmor:'Combined starting armor from equipment',
  totalvulnerability:'Combined vulnerabilities from equipment',
  totalopening:'Combined first-round synergies from equipment',
  renewing:'This armor works every round. It never wears out, even if you take damage.',
  wear:'If you take damage in a square after all defense and armor, that square loses its armor for the rest of the fight. It returns in the next fight. Other equipment bonuses still work.',
  opening:'In the first round only, each technique with a hollow circle in this square of its Affinity grid costs 1 less energy (minimum 0), even the first technique you play.',
  vitality:'Changes how much health you can have at most. Increasing this limit does not heal you.',
  energy:'Changes how much energy you can store. Unspent energy carries into the next round, up to this limit.',
  regeneration:'Changes how much energy you gain at the start of each combat round, including the first. You cannot exceed your maximum energy.',
  hand:'Changes how many technique cards you draw at the start of each round, including the first.',
  travel:'Restores the listed vitality when continuing to the next encounter.',
  round:'Restores health at the start of every combat round, including the first, up to your maximum vitality.',
  vulnerability:'Extra damage in these zones only if damage gets through armor and defense.',
  cursed:'Powerful equipment with drawbacks. It is never equipped automatically; you can equip or remove it between fights.',
  encounter:'This equipment can be found in encounters but is not sold in shops.',
  equipped:'You are wearing this item and its bonuses apply.',
};
function gearHelpAttrs(key){return `class="gear-term" title="${esc(gearHelp[key])}" tabindex="0" role="button" aria-haspopup="dialog"`;}
function gearTerm(label,key){return `<span ${gearHelpAttrs(key)}>${esc(label)}</span>`;}
// Monochrome glyphs match the ink-style interface and remain legible at
// small sizes in either theme. The existing HUD heart is used for vitality.
const gearGlyphs={
  // Dantian: a simple ring and filled center represents the Qi reservoir.
  energy:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.8" fill="currentColor" stroke="none"/>',
  regeneration:'<path d="M13.5 1.5 3.7 13h6.5l-1.7 9.5L20.3 10h-7l.2-8.5Z" fill="currentColor" stroke="none"/>',
  hand:'<rect x="6.5" y="2.5" width="13.5" height="19" rx="2"/><path d="M3.5 6.5v13a2 2 0 0 0 2 2M13.25 7.5l3.25 4.5-3.25 4.5L10 12z" fill="none"/>',
  travel:'<path d="M12 14.5C9.8 12.7 3.5 8.4 3.5 5.6 3.5 1 9.2.1 12 4.2 14.8.1 20.5 1 20.5 5.6c0 2.8-6.3 7.1-8.5 8.9Z" fill="currentColor" stroke="none"/><path d="M3.5 19.5h16.5m-4-3.5 4 3.5-4 3.5"/>',
  round:'<path d="M12 16.3C9.8 14.4 7 12.5 7 10.4 7 7.6 10.1 6.9 12 9.5c1.9-2.6 5-1.9 5 .9 0 2.1-2.8 4-5 5.9Z" fill="currentColor" stroke="none"/><path d="M20.5 8a9.4 9.4 0 1 0 .3 7.5M20.5 3.7V8h-4.3"/>',
  wear:'<path d="M12 2.2 4 5v6c0 4.7 3 8.1 8 11 5-2.9 8-6.3 8-11V5L12 2.2Z"/><path d="m13 3-4 7 5 2-4 4 2 5" stroke-width="2.1"/>',
  renewing:'<path d="M20.5 8a9.4 9.4 0 1 0 .3 7.5M20.5 3.7V8h-4.3"/><path d="m12 6.3-5 1.8v4c0 2.5 1.7 4.6 5 6.1 3.3-1.5 5-3.6 5-6.1v-4l-5-1.8Z"/>',
};
function gearGlyph(key){
  return key==='vitality'?'<img class="gear-glyph gear-heart" src="/art/ui/heart.webp" alt="" aria-hidden="true">':
    `<svg class="gear-glyph" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${gearGlyphs[key]}</svg>`;
}
function gearBonusIcon(key,label,value,extraHelp=''){
  // Translate both components before composing the title: the generic
  // localization pass must not try to translate the combined string again.
  const localized=tr(label),title=localized+': '+tr(gearHelp[key])+(extraHelp?' '+tr(extraHelp):''),numeric=value!==undefined;
  return `<span class="gear-term gear-bonus${numeric&&value<0?' curse-penalty':''}" data-gear-icon="${key}" data-no-translate title="${esc(title)}" aria-label="${esc(localized)}" tabindex="0" role="button" aria-haspopup="dialog">${numeric?`<span class="gear-value">${esc(signed(value))}</span>`:''}${gearGlyph(key)}</span>`;
}
function signed(v){return (v>0?"+":"")+v;}
function itemBonusEntries(i){return [
  ['vitality',i.maxVitality?`${signed(i.maxVitality)} maximum vitality`:'',i.maxVitality],
  ['energy',i.maxEnergy?`${signed(i.maxEnergy)} max energy`:'',i.maxEnergy],
  ['regeneration',i.regenEnergy?`${signed(i.regenEnergy)} energy regeneration`:'',i.regenEnergy],
  ['hand',i.handSize?`${signed(i.handSize)} card per round`:'',i.handSize],
  ['travel',i.travelHeal?`${signed(i.travelHeal)} travel healing`:'',i.travelHeal],
  ['round',i.roundHeal?`${signed(i.roundHeal)} healing per combat round`:'',i.roundHeal],
  ['opening',i.openingSynergy?`Opening synergy: ${maskText(i.openingSynergy)}`:''],
].filter(([,label])=>label);}
function itemBonusIcons(i){
  // The opening synergy grid already shows this modifier and its tooltip.
  const mode=i.renewing?'renewing':'wear';
  const bonuses=itemBonusEntries(i).filter(([key])=>key!=='opening');
  return `<div class="gear-bonuses" role="group" aria-label="Equipment bonuses">${gearBonusIcon(mode,i.renewing?'Renewing armor':'Wear-out armor')}${bonuses.map(([key,label,value])=>gearBonusIcon(key,label,value)).join('')}</div>`;
}
function itemBonuses(i){return itemBonusEntries(i).map(([,label])=>label);}
function vulnerabilityGrid(values,extra=false,gearHint='vulnerability'){
  return arr(values).some(Boolean)?`<div class="curse-vulnerability">${grid('Vulnerability',{values,type:'hit',extra,help:extra?'vulnerability':'',gearHint:extra?'':gearHint})}</div>`:'';
}
function itemSummary(i){return [i.cursed?'Cursed':'',`${sum(i.armor)} armor`,i.renewing?'renewing':'wear-out',...itemBonuses(i),arr(i.vulnerability).some(Boolean)?'Vulnerability':''].filter(Boolean).join(' · ');}
// Match the server's refinedArmor: +1 in the first occupied zone
// (top-left to bottom-right). Use the same preview for the owned card.
function armorRefinement(i){
  const zone=i.armor.findIndex(v=>v>0);
  return zone<0?null:{zone,before:i.armor[zone],after:i.armor[zone]+1};
}
function itemCard(i,button='',equipped=false,reference=false,showUpgrade=false){
  const refined=!reference&&arr(state?.refinedItems).includes(i.id)&&arr(state?.inventory).includes(i.id);
  let preview=null;
  if(refined||(!reference&&showUpgrade)){
    const armor=[...i.armor],upgrade=armorRefinement(i);
    if(upgrade)armor[upgrade.zone]=upgrade.after;
    if(refined)i={...i,name:i.name+' +',armor};
    else if(upgrade)preview={values:armor,changed:1<<upgrade.zone};
  }
  return renderItemCard(i,button,equipped,reference,preview);
}
function renderItemCard(i,button='',equipped=false,reference=false,preview=null){
  return `<article class="ability gear-card ${esc(i.rarity)}${i.cursed?' cursed-gear':''}"><div class="card-top"><div><h3>${esc(i.name)}</h3><div class="card-type">${esc(i.rarity)} · ${esc(i.slot)}${i.cursed?' · '+gearTerm('Cursed','cursed'):''}</div></div>${equipped?`<span class="equipped-mark">${gearTerm('Equipped','equipped')}</span>`:reference?`<span class="reference-price">${i.cursed?gearTerm('Encounter only','encounter'):esc(i.price)+' gold'}</span>`:''}</div>${artwork('items',i.id,'item-art')}<div class="gear-grids">${grid('Armor',{values:i.armor,type:'def',preview,gearHint:'armor'})}${i.openingSynergy?grid('Opening synergy',{persistent:i.openingSynergy,gearHint:'opening'}):''}${vulnerabilityGrid(i.vulnerability)}</div>${itemBonusIcons(i)}<p class="flavor">${esc(i.description)}</p>${arr(i.vulnerability).some(Boolean)?`<p class="curse-penalty">${gearTerm('Extra damage only on unblocked hits.','vulnerability')}</p>`:''}${button}</article>`;
}
function shopGear(sh){const i=item(sh.item);if(!i||i.cursed)return '<p class="muted">No new equipment in stock.</p>';const sold=arr(sh.used).includes('item:'+i.id)||arr(state.inventory).includes(i.id),p=price(i.price);return itemCard(i,action(sold?'Owned':`Buy · ${p} gold`,'shop',{choice:'item',item:i.id},sold||p>state.gold));}
function equipmentChangeAllowed(){return !!state&&['travel','shop','reward','aftermath'].includes(state.phase)&&!state.combat;}
// Inventory is appended on acquisition. Ordinary spare gear and cursed
// gear have different reasons for staying unequipped, even after a reload.
function tutorialUnequippedItem(){
  const worn=state?.equipped||{};
  return arr(state?.inventory).map(item).reverse().find(i=>i&&!i.cursed&&worn[i.slot]&&worn[i.slot]!==i.id);
}
function tutorialUnequippedCursedItem(){
  const worn=state?.equipped||{};
  return arr(state?.inventory).map(item).reverse().find(i=>i?.cursed&&worn[i.slot]!==i.id);
}
function gearStatSummary(g){
  const values=[['Maximum vitality',g.maxVitality,'vitality'],['Maximum energy',g.maxEnergy,'energy'],['Energy regenerated',g.regenEnergy,'regeneration'],['Cards per round',g.handSize,'hand'],['Travel healing','+'+g.travelHeal,'travel'],['Combat round healing','+'+g.roundHeal,'round']];
  return `<div class="stats">${values.map(([label,v,key])=>`<div class="stat"><small ${gearHelpAttrs(key)}>${esc(label)}</small><strong>${esc(v)}</strong></div>`).join('')}</div>`;
}
function scoreEquipment(snapshot){
  if(!snapshot?.totals)return '<section class="score-equipment"><h3>Final equipment</h3><p class="muted">Final equipment was not recorded for this journey.</p></section>';
  const g=snapshot.totals,items=arr(snapshot.items),worn=new Map(items.filter(i=>i.equipped).map(i=>[i.slot,i])),other=items.filter(i=>!i.equipped);
  const recordedCard=i=>renderItemCard({...i,name:i.name+(i.upgraded?' +':'')},'',i.equipped);
  return `<section class="score-equipment"><h3>Final equipment</h3><p class="muted">${worn.size}/5 slots equipped</p>${gearStatSummary(g)}<div class="grid-group score-gear-grids">${grid('Combined starting armor',{values:g.armor,type:'def',gearHint:'armor'})}${g.renewingArmor?grid('Renewing armor',{values:g.armor.map((v,z)=>has(g.renewingArmor,z)?v:0),type:'def',gearHint:'renewing'}):''}${g.openingSynergy?grid('Opening synergy',{persistent:g.openingSynergy,gearHint:'opening'}):''}${vulnerabilityGrid(g.vulnerability)}</div><div class="gear-slots">${gearSlots.map(slot=>{const i=worn.get(slot);return `<section class="panel gear-slot"><h3>${esc(cap(slot))}</h3>${i?recordedCard(i):'<p class="muted">Empty slot</p>'}</section>`;}).join('')}</div>${other.length?`<h4>Other equipment</h4><div class="collection">${other.map(recordedCard).join('')}</div>`:''}</section>`;
}
// Starting armor and first-round synergy are derived from worn gear, not
// the combat's remaining armor or the inventory's unequipped items.
function equippedGearGrids(active,refinedItems){
  const armor=Array(9).fill(0),vulnerability=Array(9).fill(0);
  let opening=0;
  for(const i of active){
    const upgrade=arr(refinedItems).includes(i.id)?armorRefinement(i):null;
    for(let z=0;z<9;z++){
      armor[z]+=(i.armor[z]||0)+(upgrade?.zone===z?1:0);
      vulnerability[z]+=i.vulnerability?.[z]||0;
    }
    opening|=i.openingSynergy||0;
  }
  const grids=(armor.some(Boolean)?grid('Armor',{values:armor,type:'def',gearHint:'totalarmor'}):'')+
    (opening?grid('Synergies',{persistent:opening,gearHint:'totalopening'}):'')+
    vulnerabilityGrid(vulnerability,false,'totalvulnerability');
  return grids?`<div class="grid-group equipment-summary-grids">${grids}</div>`:'';
}
function equipment(){
  if(!state)return heading('Equipment','Start a journey to collect equipment.');
  const worn=state.equipped||{}, owned=arr(state.inventory).map(item).filter(Boolean), other=owned.filter(i=>worn[i.slot]!==i.id), active=gearSlots.map(slot=>owned.find(i=>i.id===worn[slot]&&i.slot===slot)).filter(Boolean), total=k=>active.reduce((n,i)=>n+(i[k]||0),0), locked=!equipmentChangeAllowed(), tutorialItem=locked?null:tutorialUnequippedItem(), cursedTutorialItem=locked?null:tutorialUnequippedCursedItem();
  return heading('Equipment',`${active.length}/5 slots equipped`,locked?'Equipment is locked until combat ends.':'Select one owned item per slot. New non-cursed items fill empty slots automatically.')+`${gearStatSummary({maxVitality:Math.max(1,20+total('maxVitality')),maxEnergy:Math.max(1,4+total('maxEnergy')),regenEnergy:Math.max(1,3+total('regenEnergy')),handSize:Math.max(1,6+total('handSize')),travelHeal:total('travelHeal'),roundHeal:total('roundHeal')})}${equippedGearGrids(active,state.refinedItems)}<div class="gear-slots">${gearSlots.map(slot=>{const i=item(worn[slot]);return `<section class="panel gear-slot"><h3>${esc(cap(slot))}</h3>${i?itemCard(i,i.cursed?action('Unequip','unequip',{item:i.id},locked,'secondary'):'',true):'<p class="muted">Empty slot</p>'}</section>`;}).join('')}</div><h2 class="combat-toolbar">Other equipment</h2><div class="collection">${other.map(i=>itemCard(i,action('Equip','equip',{item:i.id,...(i.id===tutorialItem?.id?{'tutorial-equip':'true'}:{}),...(i.id===cursedTutorialItem?.id?{'tutorial-equip-cursed':'true'}:{})},locked))).join('')||(owned.length?'<p class="empty">No unequipped equipment.</p>':'<p class="empty">No items yet. Visit shops or seek item rewards on the road.</p>')}</div>`;
}
// Seeded play is optional and never the default CTA. Never replace a saved
// journey without the separate confirmation dialog.
function seedOptions(id){return `<details class="seed-options"><summary>Advanced options</summary><label>Practice seed (optional) <input id="${id}" type="number" min="0" max="9007199254740991" step="1" placeholder="Random"></label><p class="muted">Leave blank for a ranked journey. A custom seed is for practice only; the same seed may produce a different journey after an update.</p></details>`;}
function intro(){
  const completed=state?.phase==='finished';
  const primary=inTutorialSlot?action(state?.outcome==='Tutorial complete'?'Restart tutorial':state?'Continue lessons →':'Learn the Way',state?.outcome==='Tutorial complete'?'new_tutorial_prompt':'open_tutorial',{},false,'home-primary'):state?(completed?action('Begin a new journey','new_prompt',{},false,'home-primary'):action('Continue your journey →','resume_journey',{},false,'home-primary')):action('Begin your journey →','new',{},false,'home-primary');
  const secondary=inTutorialSlot?action('Return to regular journey','regular_journey',{},false,'secondary'):state?(completed?action('See journey result →','resume_journey',{},false,'secondary'):action('Start a new journey','new_prompt',{},false,'secondary')):'';
  return `<section class="home-screen" aria-labelledby="home-title">
    <header class="home-copy"><h2 id="home-title">The Wandering Fist</h2><p class="home-genre">A rogue-like deck-builder game</p><p class="home-description">Wander across a world of martial arts, combine techniques across nine zones and challenge legendary masters.</p></header>
    <img class="home-art" width="1700" height="708" src="/art/ui/journey.webp?v=5e748886667fcdaa1afc4db4c4f52310ddad61251c7d259dc656d1cb3ef91732" alt="" aria-hidden="true" decoding="async">
    <div class="home-actions">${primary}${secondary}${!inTutorialSlot?action('Learn the Way','open_tutorial',{},false,'secondary'):''}</div>
    ${!inTutorialSlot&&!state?seedOptions('seed'):''}
    <p class="home-note muted">${state?'Your journey is saved. Continue where you left off.':'Free and open source. Your progress is saved automatically.'}</p>
    ${state?`<p class="home-note muted">${esc(journeyModeLabel())}</p>`:''}
  </section>`;
}
// Counts card incidence, not hypothetical play frequency. Count each zone once
// per card even if several outgoing synergy durations overlap.
function synergyCounts(abilities){
  const used=Array(9).fill(0),given=Array(9).fill(0);
  for(const a of abilities)for(let i=0;i<9;i++){
    if(has(a.affinity,i))used[i]++;
    if(has(a.next|a.persistent|a.stanceSynergy,i))given[i]++;
  }
  return {used,given};
}
function synergyOverview(all,isDeck){
  const {used,given}=synergyCounts(all.map(({a})=>a));
  return `<section class="panel deck-synergies"><h3>Synergy overview · ${all.length} ${isDeck?'cards':'designs'}</h3><div class="grid-group">${grid('Synergies used',{values:used,showZero:true})}${grid('Synergies given',{values:given,showZero:true})}</div><p class="muted">${isDeck?'Every copy in your deck, including upgrades.':'All base technique designs.'} Counts ignore search filters and equipment. Given includes immediate, all-round and combat-long synergy, once per zone per card.</p></section>`;
}
// Match either incoming affinity or outgoing synergy of any duration.
function synergyZoneMatches(a,zone){
  return zone<0||has(a.affinity|a.next|a.persistent|a.stanceSynergy,zone);
}
function selectedSynergyZone(){return Number.isInteger(filter.synergyZone)&&filter.synergyZone>=0&&filter.synergyZone<9?filter.synergyZone:-1;}
function deckSynergyFilter(all){
  const selected=selectedSynergyZone();
  return `<section id="deck-synergy-filter" class="deck-synergy-filter"><div class="matrix" role="group" aria-label="Filter by synergy zone">${zones.map((z,i)=>{
    const n=all.filter(({a})=>synergyZoneMatches(a,i)).length;
    return `<button type="button" class="cell${n?' syn':''}" data-action="deck_synergy_filter" data-zone="${i}" aria-pressed="${selected===i}" aria-label="${esc(zoneNames[i]+' · '+n+' cards')}" title="${esc(zoneNames[i])}">${n}</button>`;
  }).join('')}</div><div><strong>Filter by synergy zone</strong><p class="muted">Select a zone to show techniques that use or give synergy there.</p><p class="muted">${selected>=0?esc(zoneNames[selected]):'All zones'}</p><button type="button" class="secondary" data-action="deck_synergy_filter" data-zone="-1"${selected<0?' disabled':''}>Clear synergy filter</button></div></section>`;
}
function deckCombatTotals(abilities){
  const attack=Array(9).fill(0),defense=Array(9).fill(0);
  let flexibleAttack=0;
  for(const a of abilities){
    if(a.category==='stance')continue;
    for(let i=0;i<9;i++){attack[i]+=a.attack[i]||0;defense[i]+=a.defense[i]||0;}
    if(a.targetRule==='choose_mask'||a.targetRule==='synergy_history')flexibleAttack+=a.targetAmount||0;
  }
  return {attack,defense,flexibleAttack};
}
function deckCombatOverview(all){
  const {attack,defense,flexibleAttack}=deckCombatTotals(all.map(({a})=>a));
  return `<section class="panel deck-synergies"><h3>Deck combat totals</h3><div class="grid-group">${grid('Total attack',{values:attack,type:'atk',showZero:true})}${grid('Total defense',{values:defense,type:'def',showZero:true})}</div>${flexibleAttack?'<p><strong>Selectable attack total:</strong> '+flexibleAttack+'</p>':''}<p class="muted">Totals include all deck copies and upgrades, not a single round. Gear and stance bonuses are excluded. Selectable attacks are counted separately.</p></section>`;
}
function collection(isDeck){let all=isDeck?arr(state?.deck).map(c=>({a:actual(c),c})):catalog.abilityOrder.map(id=>({a:ability(id),c:null}));let filtered=all.filter(({a})=>(!isDeck||synergyZoneMatches(a,selectedSynergyZone()))&&(filter.rarity==='all'||a.rarity===filter.rarity)&&(filter.category==='all'||a.category===filter.category)&&(filter.tag==='all'||arr(a.tags).includes(filter.tag))&&`${a.name} ${tr(a.name)} ${a.inspiration} ${a.flavor} ${tr(a.flavor)} ${arr(a.tags).map(tagLabel).join(' ')} ${arr(a.tags).map(x=>tr(tagLabel(x))).join(' ')} ${arr(a.tags).join(' ')}`.toLowerCase().includes(filter.q.toLowerCase()));let options=(vals,v)=>vals.map(x=>`<option value="${esc(x)}" ${x===v?'selected':''}>${esc(cap(x))}</option>`).join('');return heading(isDeck?'Your repertoire':'Reference library',isDeck?`My deck · ${all.length} cards`:`All techniques · ${all.length} designs`,isDeck?'Individual copies can be upgraded or forgotten at encounters and shops.':'Explore affinities and outgoing synergy. These are not all unlocked at the start.')+`<div class="filters"><input id="query" value="${esc(filter.q)}" placeholder="Search name, style or tag" aria-label="Search techniques"><select id="rarity" aria-label="Rarity">${options(['all','starter','common','uncommon','rare'],filter.rarity)}</select><select id="category" aria-label="Category">${options(['all','strike','guard','movement','form','stance','setup','hybrid'],filter.category)}</select>${referenceSelect('tag','tags',['all',...new Set(catalog.abilityOrder.flatMap(id=>arr(ability(id).tags)))].sort((a,b)=>a==='all'?-1:b==='all'?1:tagLabel(a).localeCompare(tagLabel(b))),tagLabel)}</div>${isDeck?deckSynergyFilter(all):''}<p class="muted" id="collection-count">${filtered.length} shown</p><div class="collection" id="collection-items">${filtered.map(({a,c})=>cardHTML(a,{card:c})).join('')||'<p class="empty">No matching cards.</p>'}</div>${isDeck?'<div class="deck-summary-panels">'+synergyOverview(all,true)+deckCombatOverview(all)+'</div>':synergyOverview(all,false)}`;}
// The public catalogues are independent of the player's save. They reuse
// the normal card renderers, with static labels instead of game actions.
const aboutViews=['about','catalog','encounter-catalog','equipment-catalog'];
function aboutNavigation(){return `<nav class="about-navigation" aria-label="About and card catalogues">${[['about','About the game'],['catalog','Techniques'],['encounter-catalog','Encounters'],['equipment-catalog','All equipment']].map(([id,label])=>`<button type="button" data-view="${id}" class="nav${view===id?' active':''}"${view===id?' aria-current="page"':''}>${label}</button>`).join('')}</nav>`;}
function referenceSelect(id,label,values,format=cap){
  return `<select id="${id}" aria-label="${esc(label)}">${values.map(v=>`<option value="${esc(v)}"${v===filter[id]?' selected':''}>${esc(v==='all'?'All '+label.toLowerCase():format(v))}</option>`).join('')}</select>`;
}
function referenceSearch(label){return `<input id="query" value="${esc(filter.q)}" placeholder="Search ${esc(label.toLowerCase())}" aria-label="Search ${esc(label.toLowerCase())}">`;}
function referenceMatches(...values){return [...values,...values.map(v=>tr(v))].join(' ').toLowerCase().includes(filter.q.toLowerCase().trim());}
function encounterCollection(){
  const all=arr(catalog.encounterOrder).map(encounter).filter(e=>!e.ambushOnly);
  const filtered=all.filter(e=>(filter.chapter==='all'||e.chapter===filter.chapter)&&(filter.category==='all'||e.kind===filter.category)&&referenceMatches(e.name,e.description,e.opponent,e.aLabel,e.bLabel));
  return heading('Reference library',`All encounters · ${all.length} designs`,'Browse every chapter, shared encounter and final challenge.')+`<div class="filters">${referenceSearch('encounters')}${referenceSelect('chapter','chapters',['all','1','2','3','common','final'],chapterLabel)}${referenceSelect('category','types',['all','combat','event','training','rest','shop'])}</div><p class="muted" id="collection-count">${filtered.length} shown</p><div class="reference-roads" id="collection-items">${filtered.map(e=>roadCard(e,true)).join('')||'<p class="empty">No matching encounters.</p>'}</div>`;
}
function equipmentCollection(){
  const all=arr(catalog.itemOrder).map(item);
  const filtered=all.filter(i=>(filter.rarity==='all'||i.rarity===filter.rarity)&&(filter.category==='all'||i.slot===filter.category)&&(filter.curse==='all'||Boolean(i.cursed)===(filter.curse==='cursed'))&&referenceMatches(i.name,i.description,i.cursed?'Cursed':'',...itemBonuses(i)));
  return heading('Reference library',`All equipment · ${all.length} designs`,'Base shop prices are shown, before any Face discount.')+`<div class="filters">${referenceSearch('equipment')}${referenceSelect('rarity','rarities',['all','common','uncommon','rare'])}${referenceSelect('category','slots',['all',...gearSlots])}<select id="curse" aria-label="Curse status">${[['all','All equipment'],['cursed','Cursed'],['ordinary','Not cursed']].map(([value,label])=>`<option value="${value}"${filter.curse===value?' selected':''}>${label}</option>`).join('')}</select></div><p class="muted" id="collection-count">${filtered.length} shown</p><div class="collection" id="collection-items">${filtered.map(i=>itemCard(i,'',false,true)).join('')||'<p class="empty">No matching equipment.</p>'}</div>`;
}
function activeCollection(){
  switch(view){
    case 'deck':return state?collection(true):null;
    case 'catalog':return collection(false);
    case 'encounter-catalog':return encounterCollection();
    case 'equipment-catalog':return equipmentCollection();
    default:return null;
  }
}
function about(){return `<section class="panel rules about" aria-labelledby="about-title">
  <div class="heading"><div><div class="kicker">About</div><h2 id="about-title">The Wandering Fist</h2>${i18n&&i18n.get()!=='en'?'<p class="muted" data-no-translate>The Wandering Fist</p>':''}</div></div>
  <p>The Wandering Fist is a single-player, roguelike deckbuilding game inspired by Asian martial arts. You play a wandering martial artist, choosing your path through a world of rival schools, masters, merchants and unexpected encounters.</p>
  <p>Develop your repertoire of techniques, combine attacks, defenses and stances through a nine-zone synergy system, and collect equipment as your journey unfolds. Your choices shape your reputation and prepare you for increasingly challenging opponents.</p>
  <p>The game is a playable prototype of a system that could also become a physical card game or a combat system for tabletop role-playing games.</p>
  <h3>Music</h3>
  <p>Original AI-generated music inspired by traditional Japanese instruments. Music is off by default; use the header button to enable it. Your volume preference is saved in this browser.</p>
  <div class="music-settings"><label for="music-volume">Music volume</label><input id="music-volume" type="range" min="0" max="100" step="1" value="35" disabled aria-label="Music volume"><output id="music-volume-value" for="music-volume"></output></div>
  <p id="music-status" role="status" hidden></p>
  <p>Music pauses when the game is hidden or loses focus, when the browser reports it. On supported browsers, enable screen-lock detection for additional protection. This requires browser permission and does not send activity data to the server.</p>
  <button type="button" class="secondary" id="screen-lock-toggle" aria-pressed="false" hidden>Enable screen-lock detection</button>
  <p id="screen-lock-status" role="status" hidden></p>
  <h3>Tooltips</h3>
  <p>Tooltips explain the game as you discover it, including in Learn the Way. Reset them to see the explanations again without changing your saved journeys or high scores.</p>
  ${action('Reset tooltips','reset_tooltips',{},false,'secondary')}
  <p id="tooltip-reset-status" role="status" hidden></p>
  <h3>Open source</h3>
  <p>The game code is licensed under the <strong>GNU General Public License v3.0 (GPL-3.0)</strong>.</p>
  <p>Source code and development: <a href="https://github.com/Frank-T-Johansen/wandering-fist" target="_blank" rel="noopener noreferrer">Frank-T-Johansen/wandering-fist on GitHub</a>.</p>
  <h3>Contribute</h3>
  <p>Found a bug or have a suggestion? Please check the <a href="https://github.com/Frank-T-Johansen/wandering-fist/issues" target="_blank" rel="noopener noreferrer">GitHub Issues</a> and open a new issue if needed. Include the game version, steps to reproduce and what you expected to happen. Screenshots are welcome.</p>
  <p>Want to help fix a bug or improve the game? Fork the repository and submit a <a href="https://github.com/Frank-T-Johansen/wandering-fist/pulls" target="_blank" rel="noopener noreferrer">pull request</a>. Contributions are welcome!</p>
  <h3>AI-assisted development</h3>
  <p>AI was used extensively in creating the game, from developing the game mechanics and cards to programming, testing and refining the prototype.</p>
  <p>The card illustrations, landscape artwork and original soundtrack were generated with AI for this project under the author's creative direction.</p>
  <p>To the extent that the project holds rights in its original visual and audio assets, they are dedicated to the public domain through CC0 1.0. No ownership of third-party rights is claimed.</p>
  <p><a href="https://github.com/Frank-T-Johansen/wandering-fist/blob/main/ASSETS.md" target="_blank" rel="noopener noreferrer">Asset credits and public-domain dedication</a> · <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener noreferrer">CC0 1.0 Universal</a></p>
  <h3>Privacy</h3>
  <p>No account is needed. Cookies remember your saved journey and tutorial progress, and display and music preferences are stored in your browser. The server keeps saved journeys and records game actions for troubleshooting and investigating scores. Server access logs may include IP addresses.</p>
  <p>Submitting a high score is optional. Your three-letter initials, result and journey details become public if you submit.</p>
</section>`;}
function rules(){return `<section class="panel rules game-rules" aria-labelledby="rules-title">
  <div class="heading"><div><h2 id="rules-title">Rules of The Wandering Fist</h2><p>Choose your road, build your repertoire and defeat the final master.</p></div></div>
  <nav class="rules-toc" aria-label="Rules sections">
    <a href="#rules-journey">Journey &amp; Face</a>
    <a href="#rules-scoring">Victory points</a>
    <a href="#rules-round">Combat round</a>
    <a href="#rules-cards">Cards &amp; zones</a>
    <a href="#rules-synergy">Synergy</a>
    <a href="#rules-stances">Stances</a>
    <a href="#rules-gear">Equipment</a>
    <a href="#rules-damage">Damage &amp; victory</a>
    <a href="#rules-rewards">Rewards &amp; shops</a>
  </nav>

  <h3 id="rules-journey">Journey &amp; Face</h3>
  <p>A new journey begins with 12 starter cards, 20 vitality, 12 gold, Face 3 and no equipment. Travel through three chapters of 16 encounters each, then choose one final challenge (49 encounters in total).</p>
  <ul>
    <li>Each regular travel step normally presents three roads. Choose one; completed encounters do not return, while unchosen ones return when their encounter deck is recycled. Each chapter has its own increasingly difficult deck; a shared deck can supply a road on about 35% of regular draws.</li>
    <li><strong>Face</strong> represents reputation and ranges from 0 to 10. Some encounter choices and techniques require a minimum or maximum Face; the limits are inclusive. A technique you already own can always be played regardless of Face.</li>
    <li>At Face 0–3, authorities may force a fight. Roadside Bounty Hunters challenge famous fighters at Face 7–10; other reputation-triggered bandit encounters target wealth and force a fight at 8 gold or more. A forced challenge restricts the available roads to displayed forced encounter cards. If several appear, choose between them. At Face 0–3 you can bribe the authorities for 3 gold, lose 1 Face (minimum 0) and recover 1 vitality instead of fighting. At Face 0–6 with 0–2 gold, bandits may share a meal (+2 vitality) instead of fighting. Both requirements must be met, and other forced encounters still take priority. If no legal choice is available, you may continue on an uneventful road. Red Lantern Ambush instead requires at most 5 Face and 5 gold for its free meal. County Patrol (Chapter 2) and Provincial Guard (Chapter 3) are lethal.</li>
    <li>Rain on the Stone Road forces a fight when offered if you have 11 gold or more.</li>
    <li>Vitality carries between encounters. Ordinary travel does not heal you without equipment that grants travel healing. Starting a new chapter restores up to 4 vitality, capped at your maximum vitality.</li>
  </ul>

  <h3 id="rules-scoring">Victory points and high scores</h3>
  <p>Free rest, shopping and other safe choices usually grant 1 point. Choices that grant Face or cost gold usually grant 2; especially meaningful sacrifices can grant 3. A practice victory grants 2 points; a duel or lethal victory normally grants 3. For guard fights, taking the loot grants 2 points and sparing the guards grants 3 instead.</p>
  <p>The laurels beside encounter choices show their base victory points. Combat victory grants the displayed base points. An optional objective can grant one extra point up to 3 or +1 Face instead. Every victory without taking any damage during the entire fight grants an additional +1 point, even above the normal cap, independently of encounter objectives and including the final challenge and mercy choices. A surviving draw grants 1, defeat or surrender grants 0, and final victory grants 200 base points. Death ends the journey and you can submit the score already earned. Playing or undoing a technique, purchasing services, and changing equipment do not earn points separately. Only a ranked journey (started without a custom seed) can submit a score. After finishing, submit three letters (A–Z) to record your score and public encounter log. Practice and legacy journeys remain playable but are not ranked. Legacy journeys began before the current ranking rules; ordinary updates do not invalidate a ranked journey.</p>

  <p>When a regular journey ends, including defeat or death, every 3 remaining gold and every 2 remaining Face grant 1 extra victory point each. Only complete groups count. These bonuses are added to the encounter points once, after the journey ends.</p>

  <p>If your deck contains no rare techniques, the bonus for winning without playing a rare technique becomes a challenge to win within 3 rounds instead.</p>

  <h3>Types of combat</h3>
  <ul><li>${fightBadge('practice')} — Bout damage is temporary; restore at least entry vitality. Keep any net equipment healing above entry vitality.</li><li>${fightBadge('duel')} — Damage persists; a knockout restores up to 6 vitality, never more than entry vitality.</li><li>${fightBadge('lethal')} — Zero vitality ends the journey, even on a double knockout. Normally, win by knockout; certain opponents may surrender if you are ahead at the round limit.</li><li>After completing at least one round, give up before committing another round for 2 Face (only if you have enough). No further exchange or rewards. Defeated guards may be spared for +1 Face and 3 points instead of taking their loot.</li></ul>
  <h3 id="rules-round">A combat round</h3>
  <ol>
    <li>At the start of a fight, your full deck is shuffled. Your starting energy is your regeneration amount, capped at your maximum energy.</li>
    <li>Draw six cards by default, plus any equipped hand-size bonuses (or fewer if the available deck runs out). All stance cards in your deck appear in the opening hand of every fight, including upgraded and duplicate copies. They occupy normal hand slots; if you own more stances than your hand-size limit, the opening hand expands to fit them all. Subsequent rounds draw normally.</li>
    <li>Inspect the opponent’s telegraphed sequence and attack and defense grids. Opponents always start with their first scripted pattern and cycle through their patterns in order. Chapter 2 combatants have 7 energy and use upgraded attacks; Chapter 3 combatants have 8 energy and more upgraded attacks. Shared encounters and final challenges have their own fixed patterns.</li>
    <li>Play affordable cards in any order. Each copy can be played once per draw. You can stop with energy remaining, and zero-cost cards can be played even at zero energy.</li>
    <li><strong>Undo</strong> reverses the most recent play, restoring the card to your hand along with its energy, targets, attack, defense and synergy effects. Repeat until the round is back at its beginning.</li>
    <li><strong>End round</strong> commits the sequence and resolves both fighters’ damage simultaneously. This cannot be undone. Discard played and unplayed cards, except played stances, which remain outside the draw cycle. If the fight continues, reset round effects and draw again. Shuffle the discard pile only when the draw pile is empty and further cards are needed.</li>
  </ol>
  <div class="rules-example">
    <strong>Energy example</strong>
    <p>Without gear, maximum energy is 4 and regeneration is 3. Round one starts at 3/4. If you end with 2 energy, the next round starts at min(4, 2 + 3) = 4. Energy regeneration and maximum energy are separate stats.</p>
  </div>

  <h3 id="rules-cards">Reading the cards and the nine zones</h3>
  <p>Combat uses the same 3×3 grid for attack, defense and synergy. High, middle and low correspond to the three rows; left and right use the defender’s frame of reference.</p>
  <p>The nine zones form a 3×3 grid: top, middle and bottom, each with left, center and right. Zone abbreviations on cards refer to these squares. Hover over an abbreviation or a grid square to see its full name.</p>
  <table class="rules-zone-map">
    <thead><tr><th scope="col">Height</th><th scope="col">Left</th><th scope="col">Center</th><th scope="col">Right</th></tr></thead>
    <tbody><tr><th scope="row">High</th><td>TL</td><td>TM</td><td>TR</td></tr><tr><th scope="row">Middle</th><td>ML</td><td>MM</td><td>MR</td></tr><tr><th scope="row">Low</th><td>BL</td><td>BM</td><td>BR</td></tr></tbody>
  </table>
  <ul>
    <li><strong>Attack (red)</strong> adds attack to the marked locations. <strong>Defense (blue)</strong> adds protection to the marked locations. Multiple cards add their values together for the round.</li>
    <li><strong>Affinity</strong> marks the zones that can discount this card; <strong>Synergy →</strong> marks what it offers to later cards. The cost circle shows the current cost; a green circle and gold affinity outlines indicate an active discount.</li>
    <li>Ordinary cards use fixed attack locations. Some cards let you choose one eligible attack zone; others select a zone from this round’s synergy history. The target selector shows the eligible zones.</li>
    <li>The Info button opens the full card including its special rules and upgrade details, even when it cannot currently be played. A plus sign on the card name identifies an upgraded copy.</li>
  </ul>

  <h3 id="rules-synergy">Synergy and energy discounts</h3>
  <table class="rules-symbols">
    <thead><tr><th scope="col">Symbol / tracker</th><th scope="col">Meaning</th></tr></thead>
    <tbody>
      <tr><th scope="row">○ Affinity</th><td>Zones from which this card can receive an energy discount.</td></tr>
      <tr><th scope="row">● Immediate synergy</th><td>Discounts only the very next card played, whether it matches or not. Each play replaces the immediate synergy.</td></tr>
      <tr><th scope="row"><u>●</u> All round</th><td>Persistent synergy accumulates and discounts every following card this round. It resets at round end.</td></tr>
      <tr><th scope="row">Combat synergy</th><td>The underlined dot on a stance card supplies its zone until the stance is replaced or the fight ends.</td></tr>
      <tr><th scope="row">History only</th><td>Records synergy offered this round, including expired immediate synergy, previous stances and opening gear synergy. It enables special targets, not discounts.</td></tr>
    </tbody>
  </table>
  <p>For each distinct square shared by a card’s affinity and any of the active synergy grids, reduce its cost by 1, to a minimum of zero. An overlap with several synergy types still counts only once. A card cannot discount itself using its own outgoing synergy. The selected attack target does not change the card’s affinity or cost.</p>
  <p>History-based techniques must select a zone already in history before they are played. History resets each round, seeded by the active stance and, in the first round only, opening gear synergy.</p>
  <div class="rules-example">
    <strong>Example: Jump → High Chop → Somersault Kick</strong>
    <p>With 4 available energy, unupgraded cards and no pre-existing synergy, Jump costs 3 and supplies immediate TL, TM and TR synergy. High Chop has TM affinity, so it costs 1 instead of 2. It deals 4 attack at TM and replaces the immediate synergy with BM. Somersault Kick has BM affinity and costs 0; it can still target TM because TM remains in history. The result is 5 attack at TM, defense 4 across the low row and defense 1 in every other zone.</p>
  </div>
  <div class="rules-example">
    <strong>Example: Horse Form → Wide Attack</strong>
    <p>Horse Form supplies All round synergy at ML and MR. Wide Attack has affinity in both zones, so its base cost of 2 becomes 0. Later cards matching those zones also receive the discount this round.</p>
  </div>

  <h3 id="rules-stances">Stances</h3>
  <p>Stances are special techniques guaranteed in the opening hand. Drawing a stance does not activate it: you must pay its current energy cost and play it. Unlike a Form, a stance supplies effects that can last the entire combat.</p>
  <ul>
    <li>Each stance provides one combat-long synergy zone and +1 attack, +1 defense, or both in its marked bonus zones, shown on its Attack bonus and Defense bonus grids. Stances can be upgraded to extend those bonus locations.</li>
    <li><strong>Defense bonus:</strong> adds +1 to each marked zone where your techniques have already provided positive defense. Armor alone does not trigger it. Adds once per zone per round, not once per card.</li>
    <li><strong>Attack bonus:</strong> adds +1 to each marked zone where you already have a positive attack. It does not generate an attack by itself and applies once per zone, not once per card.</li>
    <li><strong>Only one stance can be active.</strong> Playing a new one immediately replaces all the previous stance’s combat synergy and bonuses. The current stance determines the final bonuses on the round’s accumulated attack and defense, including cards played earlier. The old stance’s synergy remains in history until round end, but no longer discounts cards unless another active source supplies the same zone.</li>
    <li>Played stances are exhausted for the rest of the fight, even when replaced. Unplayed stances return to the discard pile normally. All stance cards return at the next fight; no stance begins active.</li>
    <li>Undo restores the previous active stance before End round; after committing, a replaced stance cannot be recovered during that combat.</li>
  </ul>

  <h3 id="rules-gear">Equipment</h3>
  <p>Acquire items from shops or encounter rewards. Gifts show their fixed reward and may require winning a fight, spending gold or sacrificing Face. You cannot receive a second copy of an item you already own.</p>
  <p>Equip up to one item per slot in <strong>Equipment</strong>. New non-cursed items automatically fill an empty slot; otherwise you choose which owned item to wear. You can change gear only between combats. Unequipped items grant no bonuses.</p>
  <p>Cursed equipment offers stronger bonuses with penalties. It is found only at forbidden locations, costs Face to obtain, and is never equipped automatically. You can unequip it between fights. Vulnerability adds damage once per marked zone only when damage gets through defense and armor.</p>
  <p>Each cursed item can be found only once per journey, even if you sell it.</p>
  <p>Looting forbidden sites requires no minimum Face. There is a 20% risk of discovery by officials and a 10% risk of a ghost attack; both are lethal fights. The relic is awarded if undisturbed or victorious.</p>
  <table class="rules-armor-zones">
    <thead><tr><th scope="col">Slot</th><th scope="col">Protected zones (depending on item)</th></tr></thead>
    <tbody>
      <tr><th scope="row">Helmet</th><td>High center (TM)</td></tr>
      <tr><th scope="row">Chest</th><td>Middle center (MM); some items also TL and TR</td></tr>
      <tr><th scope="row">Gloves</th><td>Middle left and right (ML, MR)</td></tr>
      <tr><th scope="row">Pants</th><td>Low left and right (BL, BR)</td></tr>
      <tr><th scope="row">Boots</th><td>Low center (BM)</td></tr>
    </tbody>
  </table>
  <h4>Armor and wear</h4>
  <p>Gear armor adds to your defense automatically, without spending energy. The Gear armor grid shows its current contribution. <strong>Wear-out armor</strong> is lost in a zone for the rest of combat only if damage gets through after all defense (including armor and stance) in that zone. It still protects you during the round in which it wears out. Other zones are unaffected. <strong>Renewing armor</strong> never wears out. All armor refreshes at the next fight; other equipment bonuses continue to function even after ordinary armor wears out.</p>
  <div class="rules-example">
    <strong>Armor example</strong>
    <p>If an incoming attack at BM is 3, with boots granting 1 armor and a card granting 2 defense there, you take no damage and the boots remain active. If the attack is 4 instead, you take 1 damage and that wear-out armor is spent for the rest of the fight.</p>
  </div>
  <h4>Equipment bonuses</h4>
  <table class="rules-gear-bonuses">
    <thead><tr><th scope="col">Bonus</th><th scope="col">Effect while equipped</th></tr></thead>
    <tbody>
      <tr><th scope="row">Maximum energy</th><td>Raises the energy reserve. Focus Wraps (+1 maximum) start you at 3/5 without other bonuses.</td></tr>
      <tr><th scope="row">Energy regeneration</th><td>Raises the amount gained each round, including the opening round. Breathing Vest (+1 regeneration) starts you at 4/4 without other bonuses.</td></tr>
      <tr><th scope="row">Hand size</th><td>Draw one additional card per round, including the opening round. Cloth Hand Wraps, Woven Headband, Practice Trousers, Iron Thread Trousers and Flowing Form Wraps each offer +1 instead of an energy bonus. Bonuses from different slots stack.</td></tr>
      <tr><th scope="row">Maximum vitality</th><td>Raises the maximum by 2 (common), 4 (uncommon) or 6 (rare), without granting free healing.</td></tr>
      <tr><th scope="row">Opening synergy</th><td>Grants a round-long discount zone for the first round only, present before the first card and included in history. Each item grants at most one zone; the five slots can supply at most five distinct opening zones.</td></tr>
      <tr><th scope="row">Travel healing</th><td>Restores the listed vitality when continuing to the next encounter.</td></tr>
      <tr><th scope="row">Combat round healing</th><td>Restores the listed vitality at the start of every combat round (including round one), capped at maximum vitality. Applies regardless of the combat outcome. Undo and reloading do not heal again.</td></tr>
    </tbody>
  </table>
  <p>Equipped bonuses combine (matching opening synergy zones count only once). Healing is capped at your maximum vitality (20 plus equipment bonuses). Increasing the maximum does not heal you; replacing equipment can lower your current vitality to the new cap. Energy can never exceed the equipped maximum.</p>

  <h3 id="rules-damage">Damage, victory and defeat</h3>
  <p>Calculate damage separately for each of the nine zones: <strong>damage = max(0, attack − opposing defense)</strong>. Sum all nine results for each fighter. Excess defense cannot protect another zone or carry over to the next round. Both sides lose vitality simultaneously.</p>
  <p>The Damage received grids and live damage preview show the result if you end the round now. Stance bonuses and active armor are already included in the displayed totals.</p>
  <ul>
    <li>Knocking out the opponent while remaining above zero vitality wins. If both fighters reach zero in practice or a duel, the result is a draw. In a lethal fight, the player dies.</li>
    <li>If both survive to a nonlethal fight’s round limit (including the final challenge), compare actual cumulative damage as a proportion of each fighter’s maximum vitality (your maximum includes equipment, even if you started injured). Healing does not erase damage for this comparison or the flawless bonus. Inflicting the larger proportion wins; equal proportions produce a draw.</li>
    <li>Lethal fights are normally knockout-only. A surrender-capable opponent (such as the Roadside Cutpurse) yields at the round limit if you are ahead on proportional damage, earning you the full victory rewards. A tie or a smaller proportion of damage is still a defeat. The lethal risk is unchanged. The eight-round final challenges are duels and use the normal damage comparison at the round limit.</li>
    <li>A loss or draw applies the displayed penalties, such as losing gold or Face. Practice restores at least entry vitality (keeping any net equipment healing); a duel knockout restores up to 6 (never more than entry vitality). Lethal combat at zero vitality ends the journey. The final challenge determines the result of surviving journeys.</li>
  </ul>

  <h3 id="rules-rewards">Rewards, shops and managing your deck</h3>
  <p>Schools and martial artists can teach techniques matching their advertised thematic tags (any listed tag). For example, Stone Steps teaches footwork, kicks and sweeps; palm schools teach palm techniques. The usual reward rarity mix still applies, and themed rewards only offer techniques you can learn at your current Face. Some specialist lessons still offer a mechanical category such as guarding or forms. From Chapter 2 some lessons let you forget an older card after learning. Sell equipment in shops for half its base price (rounded down, minimum 1). At town and capital merchants, exchange unequipped gear for a technique upgrade. Those merchants can also upgrade owned armor once per item for 6 gold before the Face discount; the first protected zone gains +1 armor. Sold or exchanged gear and its upgrade are lost.</p>
  <ul>
    <li>Encounters can award gold, healing, Face, equipment, new techniques, upgrades or removals. Choose from the available reward options or decline a technique, upgrade or removal. Review the outcome before selecting Continue travelling.</li>
    <li>Learn techniques from encounter rewards or buy them at shops. You may own multiple copies of the same technique. Some offers require a particular Face range; that requirement is checked only when acquiring the card. A three-choice rare reward offers one rare, one uncommon and one common technique; an uncommon reward offers one uncommon and two common techniques. Common rewards offer common techniques.</li>
    <li>An upgrade permanently improves one specific copy, at most once. Forgetting a technique permanently removes one copy; your deck must always retain at least eight cards.</li>
    <li>Shops offer techniques and one random unowned item while any remain. Each offered technique, item and service can be purchased once per visit. Better merchants may offer rarer stock.</li>
    <li>Base prices are 4, 7 and 10 gold for common, uncommon and rare techniques. Upgrading or forgetting costs 5 gold, and recovering 6 vitality costs 4 gold. Equipment has its own listed prices. At Face 6 or higher, every shop purchase costs 1 gold less (minimum 1).</li>
  </ul>
  <p>Use My deck to inspect owned techniques and Equipment to manage owned gear. Open About to browse all techniques, encounters and equipment. The synergy overview at the bottom of My deck and the Techniques catalogue counts affinity and outgoing synergy by zone across the entire collection. These pages do not advance your journey. Progress is saved automatically for this browser.</p>
</section>`;}
// A browser-only tour. Stable topic IDs, independent of game save, seed and
// rules version. Only acknowledged topics (or an explicit skip) are persisted.
const tutorialCookie=testInstance?'wf_tutorial_test':'wf_tutorial';
const guidedGridCookie=testInstance?'wf_guided_grids_test':'wf_guided_grids';
const tutorialGame=phase=>view==='game'&&(phase==='intro'?!state:state?.phase===phase);
const tutorialSteps=[
  {id:'learn-the-way',when:()=>view==='home'&&!inTutorialSlot,target:'#app .home-actions [data-action="open_tutorial"]',
    title:'Learn the Way',text:'Start a guided tutorial journey to learn how to play in eight lessons. It is unranked and does not affect your regular journey.'},
  {id:'welcome',when:()=>tutorialGame('travel'),target:'#app .heading',
    title:'Begin your journey',text:'Your journey has begun. Start with a basic deck and build your martial arts repertoire by travelling. Your progress is saved automatically in this browser.'},
  {id:'resources',when:()=>view==='game'&&!!state&&state.phase!=='finished',target:'#stats',
    title:'Your resources',text:'The heart is vitality, the coin is gold and the portrait shows your reputation (Face or honor). Gold buys lessons and equipment; reputation unlocks choices and can attract challenges. The laurels show victory points. Chapter and progress show how far you have travelled.'},
  {id:'roads',when:()=>tutorialGame('travel'),target:'#app .roads .road h3',
    title:'Choose your road',text:'Usually three encounters are offered. Read the options, their costs, rewards, consequences of a loss or draw and victory points before choosing. Unchosen encounters may return later.'},
  {id:'fight-practice',when:()=>tutorialGame('travel')||tutorialGame('combat'),target:'#app [data-fight-kind="practice"]',
    title:'Practice bouts',text:'Practice: recover at least your starting vitality after the bout. Knockout is not fatal.'},
  {id:'fight-duel',when:()=>tutorialGame('travel')||tutorialGame('combat'),target:'#app [data-fight-kind="duel"]',
    title:'Duels',text:'Duel: injuries carry forward, but knockout is survivable. At the round limit, the greater proportion of damage wins.'},
  {id:'fight-lethal',when:()=>tutorialGame('travel')||tutorialGame('combat'),target:'#app [data-fight-kind="lethal"]',
    title:'Lethal fights',text:'Lethal: zero vitality ends your journey. Usually you must knock out your opponent to win; some opponents surrender if you lead at the round limit.'},
  {id:'forced',when:()=>tutorialGame('travel'),target:'#app .roads .forced-mark',
    title:'Forced challenge',text:'Your reputation (Face) or wealth can force a challenge. Only marked encounters are available; some offer a noncombat way out if you meet the requirements.'},
  {id:'enemy',when:()=>tutorialGame('combat'),target:'#app .combat-layout .fighter:nth-child(2)',
    title:'Read your opponent',text:'The opponent has already planned this round. Red attack numbers threaten the corresponding squares on your own grid. Blue defense protects only its own square. Damage is resolved simultaneously when you end the round.'},
  {id:'card',when:()=>tutorialGame('combat'),target:'#app .hand .combat-card',
    title:'Read a technique',text:'The circle at the top is its energy cost. Attack and defense grids add to your planned totals. The lower grids show affinity (hollow circles) and the synergies this card offers (filled dots). Press Info for the full technique and upgrade.'},
  {id:'zones',when:()=>tutorialGame('combat'),target:'#app .hand .combat-card .matrix',
    title:'Zone abbreviations',text:'The nine zones form a 3×3 grid: top, middle and bottom, each with left, center and right. Zone abbreviations on cards refer to these squares. Hover over an abbreviation or a grid square to see its full name.'},
  // The history explanation is a pair: the technique introduces the mechanic,
  // then the grid explains where to find its targets, even if it is empty.
  {id:'history-technique',when:()=>tutorialGame('combat'),target:'#app .hand [data-tutorial-history]',
    title:'Using synergy history',text:'This technique attacks in one zone where synergy was offered earlier this round, even if it has expired. If no target is available, play a technique that offers synergy first.'},
  {id:'history-grid',when:()=>tutorialGame('combat')&&tutorialProgress.seen.has('history-technique'),
    target:'#app .combat-overview [data-grid-help="history"]',
    title:combatGridHelp.history[0],text:combatGridHelp.history[1]},
  ...['immediate','round','combat','attack-bonus','defense-bonus','armor'].map(key=>({
    id:'grid-'+key,when:()=>tutorialGame('combat'),
    target:`#app .combat-overview [data-grid-help="${key}"][data-grid-active]`,
    title:combatGridHelp[key][0],text:combatGridHelp[key][1]
  })),
  {id:'synergy-preview',when:()=>tutorialGame('combat'),target:'#app .hand',
    title:'Preview synergies',text:'Hover over a technique or tap its card on a phone. Other cards show their predicted energy costs and the affinity squares that change. Dashed outlines are only a preview; the Play button still uses the current cost.'},
  {id:'energy',when:()=>tutorialGame('combat'),target:'#app .energy-status',
    title:'Manage energy',text:'Techniques spend energy. Unspent energy carries into the next round, plus your regeneration, up to your maximum. Equipment can increase both values or your hand size. Green costs show a synergy discount; some cards become free.'},
  {id:'piles',when:()=>tutorialGame('combat'),target:'#app .piles',
    title:'Draw and discard piles',text:'Click either pile to inspect its cards. The draw pile is shown in random display order, not the actual draw order. When you need a card and the draw pile is empty, the discard pile is shuffled.'},
  {id:'stance',when:()=>tutorialGame('combat'),target:'#app .hand [data-tutorial-stance], #app .stance-status[data-tutorial-stance]',
    title:'Combat stances',text:'All your stance cards appear in your first hand. Only one stance is active: playing another replaces it. Its combat synergy discounts matching cards until you replace the stance or the fight ends. Its attack and defense bonuses apply once per marked square per round when a technique contributes there.'},
  {id:'resolve',when:()=>tutorialGame('combat'),target:'#app .combat-actions',
    title:'Plan, undo, then resolve',text:'The live preview shows damage dealt and received if you end the round now. Play in any order, undo as often as needed, then press End round to commit. After completing the first round, you may give up for 2 Face and forgo victory rewards.'},
  {id:'learn',when:()=>tutorialGame('reward')&&state.reward?.kind==='learn',target:'#app .collection .ability',
    title:'Learn a technique',text:'Choose a technique to add to your deck, or decline. Some lessons have thematic tags or Face requirements. Once learned, you can use that technique regardless of your future Face.'},
  {id:'upgrade',when:()=>tutorialGame('reward')&&state.reward?.kind==='upgrade',target:'#app .collection .ability',
    title:'Upgrade a technique',text:'The upgrade line describes the improvement. Each copy can be upgraded once. Choose a card to improve permanently, or decline.'},
  {id:'forget',when:()=>tutorialGame('reward')&&state.reward?.kind==='remove',target:'#app .collection .ability',
    title:'Forget a technique',text:'Removing an unwanted card makes your favourite techniques more likely to appear. You may keep the card instead; your deck must retain at least eight.'},
  {id:'shop',when:()=>tutorialGame('shop'),target:'#app .services',
    title:'Visit a shop',text:'Spend gold on techniques, equipment, upgrades, removal or healing. Each offer is limited per visit. Face 6 or higher grants a gold discount. You can leave at any time.'},
  {id:'shop-refine',when:()=>tutorialGame('shop'),target:'#app [data-tutorial-refine]',
    title:'Upgrade your armor',text:'At shops offering armor upgrades, improve an owned piece of equipment for gold. The upgrade line shows which zone gains 1 armor. Each item can be upgraded once, and you can use this service once per visit.'},
  {id:'shop-leave',when:()=>tutorialGame('shop'),target:'#app [data-action="shop"][data-choice="leave"]',
    title:'Continue your journey',text:'When you are finished shopping, press Leave shop to continue your journey. You do not need to buy anything.'},
  {id:'unequipped-item',when:()=>['game','gear'].includes(view)&&equipmentChangeAllowed()&&!!(tutorialUnequippedItem()||tutorialUnequippedCursedItem()),target:'#main-nav [data-view="gear"]',fallbackTarget:'#menu-toggle',
    title:'Equipment not automatically equipped',text:'New equipment stays in your inventory if its slot is already occupied or if it is cursed. Open Equipment to equip it manually.'},
  {id:'deck',when:()=>view==='deck'&&!!state,target:'#app .filters',
    title:'Review your deck',text:'Inspect your techniques, upgrades and tags here. Search or filter without changing your deck. The synergy grids at the bottom show which zones your deck uses and supplies.'},
  {id:'equipment',when:()=>view==='gear'&&!!state,target:'#app .gear-slots',
    title:'Wear your equipment',text:'You can equip one item in each slot between fights. Review armor and magical bonuses, and choose which items to wear. New non-cursed items automatically fill empty slots.'},
  {id:'equip-cursed-item',when:()=>view==='gear'&&equipmentChangeAllowed()&&!!tutorialUnequippedCursedItem(),target:'#app [data-tutorial-equip-cursed]',
    title:'Equip cursed equipment',text:'Cursed items are never equipped automatically, even if the slot is empty. Review their bonuses and penalties, then press Equip if you want to wear the item.'},
  {id:'equip-item',when:()=>view==='gear'&&equipmentChangeAllowed()&&!!tutorialUnequippedItem(),target:'#app [data-tutorial-equip]',
    title:'Equip your new armor',text:'This piece of armor is not equipped. Press Equip to wear it instead of the item in that slot. Your previous equipment stays in your inventory.'},
  {id:'score',when:()=>tutorialGame('finished')&&state.mode==='ranked'&&!state.scoreSubmitted,target:'#app .score-submit',
    title:'Record your score',text:'Enter three letters to publish your score, journey results and statistics. Seeded practice runs are not ranked. Publishing is optional.'},
];
const tutorialIDs=new Set(tutorialSteps.map(step=>step.id));
// First guided combat: read the hand and enemy plan before playing, then
// explain the player's own totals as the first techniques contribute to them.
const guidedBeforePlay=()=>!!state?.combat?.player&&!arr(state.combat.player.played).length;
const guidedPlayed=kind=>arr(state?.combat?.player?.played).length>0&&arr(state.combat.player[kind]).some(v=>v>0);
const guidedGridSteps=[
  {id:'guided-attack',target:'#app .hand [data-technique-grid="attack"]:has(.cell.atk)',fallbackTarget:'#app .hand [data-technique-grid="attack"]',
    title:'Attack',text:'The nine squares represent high, middle and low zones on the left, center and right. Red numbers add attack in those zones.'},
  {id:'guided-defense',target:'#app .hand [data-technique-grid="defense"]:has(.cell.def)',fallbackTarget:'#app .hand [data-technique-grid="defense"]',
    title:'Defense',text:'Blue numbers block attack in the same square. Unblocked damage reduces vitality when the round ends.'},
  {id:'guided-affinity',target:'#app .hand [data-technique-grid="affinity"]:has(.cell.syn)',fallbackTarget:'#app .hand [data-technique-grid="affinity"]',
    title:'Affinity',text:'Hollow circles mark the synergies this technique can use. On the <b>next</b> technique played, each matching active synergy saves 1 energy, down to zero.',emphasis:true},
  {id:'guided-synergy',target:'#app .hand [data-technique-grid="synergy"]:has(.cell.syn)',fallbackTarget:'#app .hand [data-technique-grid="synergy"]',
    title:'Synergy →',text:'Filled dots create openings for later techniques. Ordinary dots last until the next technique; underlined dots last the whole round.'},
  {id:'guided-enemy-attack',when:guidedBeforePlay,target:'#app .combat-plan [data-grid-help="enemy-attack"]',fallbackTarget:'#app .combat-overview [data-grid-help="enemy-attack"]',
    title:'Enemy attack',text:'Your opponent has already planned their attacks for this round. Red numbers show the zones you need to defend.'},
  {id:'guided-enemy-defense',when:guidedBeforePlay,target:'#app .combat-plan [data-grid-help="enemy-defense"]',fallbackTarget:'#app .combat-overview [data-grid-help="enemy-defense"]',
    title:'Enemy defense',text:'Your opponent has also planned their defense. Blue numbers block your attacks in those squares, so look for unprotected zones.'},
  {id:'guided-no-technique',when:guidedBeforePlay,target:'#app .combat-toolbar .status-live',
    title:'Projected damage',text:'If you end the round without playing a technique, these numbers show how much damage you deal and receive. They update as you play.'},
  {id:'guided-player-defense',when:()=>guidedPlayed('defense'),target:'#app .combat-overview [data-grid-help="player-defense"]',
    title:'Your defense',text:'The defense values from your technique have been added here. They reduce incoming damage in the matching squares this round.'},
  {id:'guided-player-attack',when:()=>guidedPlayed('attack'),target:'#app .combat-overview [data-grid-help="player-attack"]',
    title:'Your attack',text:'The attack values from your technique have been added here. Only attack that exceeds the enemy defense in each square deals damage when the round ends.'},
];
const guidedStepsForLesson=lesson=>lesson===0?guidedGridSteps:[];
const guidedGridIDs=new Set(guidedGridSteps.map(step=>step.id));
const emptyTutorialProgress=()=>({skipped:false,seen:new Set()});
let tutorialProgress=emptyTutorialProgress(),guidedGridProgress=emptyTutorialProgress(),tutorialActive=null;
const tutorialFailedTopics=new Set();
function readTutorialCookie(guided=false){
  const key=guided?guidedGridCookie:tutorialCookie,ids=guided?guidedGridIDs:tutorialIDs;
  try{
    const raw=(document.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(key+'='));
    if(!raw)return null;
    const parts=raw.slice(key.length+1).split('.');
    if(parts[0]!=='v1')return null;
    return {skipped:parts.includes('skip'),seen:new Set(parts.slice(1).filter(id=>ids.has(id)))};
  }catch{return null;}
}
function refreshTutorialProgress(guided=false){
  const saved=readTutorialCookie(guided);
  if(saved){if(guided)guidedGridProgress=saved;else tutorialProgress=saved;}
  return guided?guidedGridProgress:tutorialProgress;
}
function saveTutorialProgress(guided=false){
  // IDs are fixed strings; no personal data or game state enters this cookie.
  const progress=guided?guidedGridProgress:tutorialProgress,key=guided?guidedGridCookie:tutorialCookie;
  const value=['v1',...(progress.skipped?['skip']:[...progress.seen])].join('.');
  try{
    document.cookie=key+'='+value+'; Max-Age=31536000; Path=/; SameSite=Lax'+
      (document.defaultView?.location.protocol==='https:'?'; Secure':'');
  }catch{/* The in-memory progress still works if cookies are blocked. */}
}
function tutorialDialog(){
  const d=$('#tutorial-dialog');
  return typeof d?.showModal==='function'?d:null;
}
// Position in the viewport, preferring a side with enough room. If a phone
// has no clear side, clamp the popup rather than hide its dismissal buttons.
function placeTutorial(){
  const d=tutorialDialog(),w=document.defaultView;
  if(!d?.open||!tutorialActive||!w)return;
  const rect=tutorialActive.target.getBoundingClientRect(),box=d.getBoundingClientRect();
  const edge=12,gap=14,vw=w.innerWidth,vh=w.innerHeight;
  const clamp=(n,min,max)=>Math.max(min,Math.min(n,Math.max(min,max)));
  const x1=clamp(rect.left,0,vw),x2=clamp(rect.right,0,vw),y1=clamp(rect.top,0,vh),y2=clamp(rect.bottom,0,vh);
  const cx=(x1+x2)/2,cy=(y1+y2)/2,bw=box.width,bh=box.height;
  const left=clamp(cx-bw/2,edge,vw-bw-edge),top=clamp(cy-bh/2,edge,vh-bh-edge);
  const choices=[
    {side:'bottom',x:left,y:y2+gap,room:vh-edge-y2-gap,need:bh},
    {side:'top',x:left,y:y1-gap-bh,room:y1-gap-edge,need:bh},
    {side:'right',x:x2+gap,y:top,room:vw-edge-x2-gap,need:bw},
    {side:'left',x:x1-gap-bw,y:top,room:x1-gap-edge,need:bw},
  ];
  const fit=choices.find(p=>p.room>=p.need);
  const pos=fit||choices.reduce((best,p)=>p.room-p.need>best.room-best.need?p:best);
  const x=clamp(pos.x,edge,vw-bw-edge),y=clamp(pos.y,edge,vh-bh-edge);
  d.style.left=x+'px';d.style.top=y+'px';
  d.dataset.side=fit?pos.side:'none';
  const horizontal=pos.side==='top'||pos.side==='bottom';
  d.style.setProperty('--tutorial-arrow',clamp(horizontal?cx-x:cy-y,16,(horizontal?bw:bh)-16)+'px');
}
function closeTutorial(){
  const active=tutorialActive;
  tutorialActive=null; // Never keep the action lock after a failed/closed hint.
  active?.target.classList.remove('tutorial-focus');
  const d=tutorialDialog();
  if(d?.open)d.close();
  if(tutorialDetailsOpen){tutorialDetailsOpen=false;syncCombatDetails();}
}
function tutorialFallbackTarget(step,target){
  return !target?.getClientRects?.().length&&step.fallbackTarget?$(step.fallbackTarget):target;
}
// Optional guidance must not block a journey if the modal cannot open.
function clearClosedTutorial(){
  if(tutorialActive&&!tutorialDialog()?.open){
    tutorialFailedTopics.add(tutorialActive.step.id);
    closeTutorial();
  }
}
function maybeTutorial(){
  clearClosedTutorial();
  const d=tutorialDialog();
  if(!d||tutorialActive||d.open||dlg.open||$('#hint-dialog')?.open||$('#changelog-dialog')?.open||busy||recovering||!catalog)return;
  const guided=state?.mode==='tutorial';
  const steps=guided?(view==='game'&&state.phase==='combat'?guidedStepsForLesson(state.step):[]):tutorialSteps;
  if(!steps.length)return;
  const progress=refreshTutorialProgress(guided);
  if(progress.skipped)return;
  for(const step of steps){
    if(progress.seen.has(step.id)||tutorialFailedTopics.has(step.id))continue;
    try{
      if(step.when&&!step.when())continue;
      let target=$(step.target);
      // Reveal folded detail targets only for the current tutorial topic.
      if(target&&isPortrait()&&target.closest?.('.combat-overview')&&!combatDetailsOpen){tutorialDetailsOpen=true;syncCombatDetails();}
      target=tutorialFallbackTarget(step,target);
      if(!target?.getClientRects?.().length){if(tutorialDetailsOpen){tutorialDetailsOpen=false;syncCombatDetails();}continue;}
      hideGridHelp();clearSynergyPreview();
      tutorialActive={step,target,guided};
      target.classList.add('tutorial-focus');
      if(guided)scrollGuidedTarget(target);
      else target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      $('#tutorial-title').textContent=tr(step.title);
      const copy=$('#tutorial-text'),message=tr(step.text);
      // Escape all content, allowing only the authored emphasis markers.
      if(step.emphasis)copy.innerHTML=esc(message).replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/g,'<b>$1</b>');
      else copy.textContent=message;
      const skipButton=$('#tutorial-skip');
      if(skipButton)skipButton.textContent=tr(guided?'Skip lesson tooltips':'Skip tooltips');
      d.showModal();
      placeTutorial();
      return; // Exactly one popup; OK continues with the next relevant topic.
    }catch(e){
      console.warn('Tutorial hint could not be displayed:',step.id,e);
      tutorialFailedTopics.add(step.id); // Retry only after reload/reset, not every click.
      closeTutorial();
    }
  }
}
function acknowledgeTutorial(skip=false){
  if(!tutorialActive)return;
  const guided=tutorialActive.guided,progress=refreshTutorialProgress(guided);
  if(skip)progress.skipped=true;
  else progress.seen.add(tutorialActive.step.id);
  saveTutorialProgress(guided);
  closeTutorial();
  if(!skip)maybeTutorial();
  // After grid teaching, return to the current recommended play, especially
  // if a different card had to be scrolled into view on a phone.
  if(guided&&!tutorialActive)locateGuidedAction(false);
}
// Reset one lesson independently of completed tooltip groups and the
// regular journey. A new guided journey resets every guided topic.
function resetTooltipProgress(guided=false,lesson=null){
  const steps=guided?(lesson===null?guidedGridSteps:guidedStepsForLesson(lesson)):tutorialSteps;
  if(lesson!==null&&!steps.length)return;
  const progress=lesson===null?emptyTutorialProgress():refreshTutorialProgress(guided);
  progress.skipped=false;
  for(const step of steps){progress.seen.delete(step.id);tutorialFailedTopics.delete(step.id);}
  if(guided)guidedGridProgress=progress;else tutorialProgress=progress;
  saveTutorialProgress(guided);
}
function resetTooltips(){
  closeTutorial();
  resetTooltipProgress(false);
  resetTooltipProgress(true);
  // This is a local preference, not a journey action or navigation.
  render();
  const status=$('#tooltip-reset-status');
  if(view==='about'&&status){status.hidden=false;status.textContent=tr('Tooltips reset.');}
}

function log(){if(!state)return '';return `<details class="log"><summary>Journey log · ${arr(state.log).length} completed</summary><ul>${arr(state.log).map(x=>`<li>${esc(x.name)} — ${esc(x.outcome)}</li>`).join('')}</ul><h4>Recent events</h4><ul>${arr(state.messages).map(m=>`<li>${esc(m)}</li>`).join('')}</ul><p class="muted">${state.mode==='ranked'?'Ranked journey':state.mode==='practice'?'Practice journey · Seed: '+esc(state.seed):'Legacy journey · Unranked'}</p></details>`;}
function updateHandHint(){const hand=app?.querySelector?.('.combat-screen .hand'),hint=app?.querySelector?.('.hand-hint');if(hand&&hint)hint.hidden=hand.scrollWidth<=hand.clientWidth;}
function captureHandPosition(hand){
  const w=document.defaultView,r=hand?.getBoundingClientRect?.();
  if(!isPortrait()||tutorialActive||!w?.scrollY||!r||r.top>=w.innerHeight||r.bottom<=0)return null;
  return {top:r.top,encounter:hand.dataset?.encounter};
}
function restoreHandPosition(anchor,hand){
  if(!anchor||!hand||!isPortrait()||anchor.encounter!==hand.dataset?.encounter)return;
  const r=hand.getBoundingClientRect?.(),w=document.defaultView;
  if(r&&w?.scrollBy&&Math.abs(r.top-anchor.top)>1)w.scrollBy(0,r.top-anchor.top);
}
function guidedPanel(){
  if(state?.mode!=='tutorial'||!state.tutorialHint||state.outcome==='Tutorial complete')return '';
  const h=state.tutorialHint,a=h.action;
  const restart=a?.type==='restart_lesson';
  const replaced=a?.type==='new_tutorial';
  const card=a?.card?arr(state.deck).find(c=>c.id===a.card):null;
  const name=card?actual(card).name:a?.ability?ability(a.ability)?.name:a?.item?item(a.item)?.name:'';
  const label=a?.target&&name?name+' · '+zoneNames[zones.indexOf(a.target)]:name;
  return `<section class="panel guided-lesson" aria-label="Learn the Way"><div class="guided-heading"><strong>${esc(tr(`Lesson ${Math.min(state.step+1,journeyTotal())} of ${journeyTotal()}`))}</strong><span>${esc(tr(h.title))}</span></div><p>${esc(tr(h.text||''))}</p>${label?`<p class="guide-recommended"><strong>${esc(tr('Recommended'))}:</strong> ${esc(name?tr(name):'')}${a?.target?' · '+esc(tr(zoneNames[zones.indexOf(a.target)])):''}</p>`:''}<div class="row guided-controls">${a&&!restart&&!replaced?action('Show recommended action','guide_locate',{},false,'secondary'):''}${replaced?action('Restart tutorial','new_tutorial_prompt'):action('Restart lesson','restart_lesson_prompt',{},false,'secondary')}${action('Return to regular journey','regular_journey',{},false,'secondary')}</div></section>`;
}
// The recommendation stays beside the actual card, not above a sticky
// combat board. The explanation is shown before committing the action.
function guideExplanation(){
  const h=state?.tutorialHint,p=h?.preview;
  if(!h)return '';
  const preview=p?'<div class="guide-preview">'+esc(tr(`Energy cost: ${p.cost}`))+
    (p.saved?' · '+esc(tr(`Synergy saves ${p.saved} energy`)):'')+
    '<br>'+esc(tr('Damage dealt'))+': '+esc(p.dealBefore)+' → '+esc(p.dealAfter)+
    '<br>'+esc(tr('Damage received'))+': '+esc(p.receiveBefore)+' → '+esc(p.receiveAfter)+'</div>':'';
  return '<p>'+esc(tr(h.text||''))+'</p>'+preview;
}
function guideCardCue(a){
  return '<aside id="guide-card-note" class="guide-callout guide-card-note"><strong>'+esc(tr('Recommended'))+': '+esc(tr(a.name))+'</strong>'+guideExplanation()+'</aside>';
}
let guideFollow=false,guidePopupTarget=null;
function hideGuidePopup(){
  const popup=$('#guided-action-popup');
  if(popup)popup.hidden=true;
  guidePopupTarget=null;
}
function positionGuidePopup(){
  const popup=$('#guided-action-popup'),w=document.defaultView,target=guidePopupTarget;
  if(!target||!popup||popup.hidden||!w||!target.getBoundingClientRect)return;
  if(target.isConnected===false){hideGuidePopup();return;}
  const r=target.getBoundingClientRect(),b=popup.getBoundingClientRect(),edge=8,gap=10;
  if(r.bottom<=0||r.top>=w.innerHeight||r.right<=0||r.left>=w.innerWidth){hideGuidePopup();return;}
  const left=Math.max(edge,Math.min((r.left+r.right-b.width)/2,w.innerWidth-b.width-edge));
  const top=r.top-b.height-gap,below=r.bottom+gap;
  // Never cover the requested button, even in a cramped viewport.
  if(top<edge&&below+b.height>w.innerHeight-edge){hideGuidePopup();return;}
  const above=top>=edge;
  popup.style.left=left+'px';popup.style.top=(above?top:below)+'px';
  popup.dataset.side=above?'top':'bottom';
  popup.style.setProperty('--guide-arrow',Math.max(12,Math.min((r.left+r.right)/2-left,b.width-12))+'px');
}
function scrollGuidedTarget(target,note){
  const w=document.defaultView;
  // Portrait enemy grids and damage readout already sit in sticky bars.
  const pinned=isPortrait()&&(target.closest?.('.combat-plan')||target.closest?.('.combat-toolbar'));
  target.scrollIntoView({block:pinned?'nearest':'center',inline:'center',behavior:'instant'});
  if(pinned||!w?.scrollBy||!target.getBoundingClientRect||!isPortrait())return;
  const r=target.getBoundingClientRect();
  // The sticky enemy board and action toolbar consume different amounts of
  // space on each phone. Center the callout + action in the actual gap.
  const plan=app.querySelector('.combat-plan')?.getBoundingClientRect?.();
  const toolbar=app.querySelector('.combat-toolbar')?.getBoundingClientRect?.();
  const top=plan?.top<=8&&plan.bottom>0?plan.bottom+8:8;
  const bottom=toolbar?.bottom>=w.innerHeight-16&&toolbar.top<w.innerHeight?toolbar.top-8:w.innerHeight-8;
  if(target.closest?.('.combat-toolbar')||bottom<=top)return;
  let start=note?.getBoundingClientRect?.().top??r.top;
  if(r.bottom-start>bottom-top)start=r.top;
  const delta=(start+r.bottom-top-bottom)/2;
  if(Math.abs(delta)>1)w.scrollBy(0,delta);
}
function locateGuidedAction(explicit=true){
  if(tutorialActive||state?.mode!=='tutorial'||view!=='game'&&view!=='gear')return;
  try{
    if(explicit)guideFollow=true;
    const a=state.tutorialHint?.action;
    if(a?.type==='equip'&&view!=='gear'&&explicit){view='gear';render();}
    const target=$('#dialog[open] [data-guide-action]')||$('#app [data-guide-action]');
    if(!target?.scrollIntoView||target.disabled){
      if(explicit)error('The recommended action is unavailable. Restart this lesson to try again.');
      return;
    }
    hideGridHelp();clearSynergyPreview();hideGuidePopup();
    const note=target.closest?.('.combat-card')?.querySelector?.('.guide-card-note');
    scrollGuidedTarget(target,note);
    target.focus?.({preventScroll:true});
    // The card has a permanent arrow pointing to Play. Other actions use
    // a non-modal, non-blocking floating explanation on demand.
    const popup=$('#guided-action-popup');
    if(!note&&popup&&!dlg.open){
      popup.innerHTML='<strong>'+esc(tr('Recommended'))+'</strong>'+guideExplanation();
      guidePopupTarget=target;popup.hidden=false;positionGuidePopup();
    }
  }catch(e){console.warn('Could not locate tutorial recommendation:',e);hideGuidePopup();}
}
function syncGuidedHand(hand){
  if(state?.mode!=='tutorial'||!hand)return;
  const target=hand.querySelector?.('[data-guide-action]')?.closest?.('.combat-card');
  if(target?.getBoundingClientRect&&hand.getBoundingClientRect){
    const t=target.getBoundingClientRect(),h=hand.getBoundingClientRect();
    if(t.left<h.left)hand.scrollLeft+=t.left-h.left;else if(t.right>h.right)hand.scrollLeft+=t.right-h.right;
  }
}
function render(){hideGuidePopup();hideGridHelp();clearSynergyPreview();if(view==='game'&&!state)view='home';const oldHand=app.querySelector('.combat-screen .hand'),anchor=captureHandPosition(oldHand);closeTutorial();const handScroll=oldHand?.scrollLeft||0,helpOpen=app.querySelector('.combat-help')?.open||false;const inCombat=view==='game'&&state?.phase==='combat';document.body.classList.toggle('combat-view',inCombat);document.body.classList.toggle('home-view',view==='home');stats();const reset=$('#reset');if(reset)reset.hidden=view==='home';document.querySelectorAll('.masthead nav [data-view]').forEach(b=>{const active=b.dataset.view===(aboutViews.includes(view)?'about':view);b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});let html='';if(view==='home')html=intro();else if(view==='deck')html=state?collection(true):heading('Your repertoire','Start a journey to acquire a deck');else if(aboutViews.includes(view))html=aboutNavigation()+(view==='about'?about():activeCollection());else if(view==='gear')html=equipment();else if(view==='help')html=rules();else if(view==='scores')html=leaderboard();else if(!state)html=intro();else html=(state.mode==='tutorial'&&state.phase!=='combat'&&state.phase!=='finished'?guidedPanel():state.mode==='tutorial'&&state.phase==='finished'&&state.outcome!=='Tutorial complete'?guidedPanel():'')+({travel,combat,reward,shop,mercy,aftermath,finished}[state.phase]||(()=>'<p>Unknown save phase.</p>'))()+log();app.innerHTML=html;localize(app);localize($('#stats'));const hand=app.querySelector('.combat-screen .hand');if(hand){if(oldHand?.dataset.round===hand.dataset.round)hand.scrollLeft=handScroll;const help=app.querySelector('.combat-help');if(help)help.open=helpOpen;updateHandHint();syncGuidedHand(hand);}music?.setScene(view,state,catalog);syncMusicControls();syncLayoutControls();syncCombatOrder();restoreHandPosition(anchor,hand);prepareTouchHints();maybeTutorial();}
function error(msg){let el=$('#error');el.textContent=tr(msg||'');el.hidden=!msg;}
// A saved state can reference content added by a deployment since this tab
// loaded. Check IDs as a fallback for servers without the version header.
function missingCatalogReferences(s,c){
  if(!s)return [];
  const missing=new Set();
  function check(group,id){if(id&&!Object.prototype.hasOwnProperty.call(c?.[group]||{},id))missing.add(`${group}:${id}`);}
  function cards(list){for(const card of arr(list))check('abilities',card?.ability);}
  cards(s.deck);
  for(const id of arr(s.reward?.offers))check('abilities',id);
  for(const id of arr(s.shop?.offers))check('abilities',id);
  check('items',s.shop?.item);
  for(const id of arr(s.inventory))check('items',id);
  for(const id of Object.values(s.equipped||{}))check('items',id);
  for(const id of arr(s.roads))check('encounters',id);
  check('encounters',s.encounter);
  if(s.combat){
    const f=s.combat;
    check('encounters',f.encounter);
    for(const pile of [f.hand,f.stances,f.spentStances,f.drawContents,f.discardContents])cards(pile);
    for(const turn of [f.player,f.enemy])cards(arr(turn?.played).map(p=>p.card));
  }
  return [...missing];
}
async function request(path,opts){
  const config={cache:'no-store',...opts};
  if(inTutorialSlot&&(path==='/api/state'||path==='/api/action'))config.headers={...config.headers,'X-WF-Tutorial':'1'};
  // Cover headers and the response body. A request that stalls must not
  // leave the interface busy forever. Do not retry a possibly committed POST.
  const controller=typeof AbortController==='function'&&typeof setTimeout==='function'?new AbortController():null;
  if(controller)config.signal=controller.signal;
  const timer=controller?setTimeout(()=>controller.abort(),20000):null;
  try{
    const response=await fetch(path,config),body=await response.json();
    if(!response.ok){let e=new Error(body?.error||`HTTP ${response.status}`);e.status=response.status;throw e;}
    return {body,version:response.headers?.get('X-WF-Catalog-Version')||''};
  }catch(e){
    if(controller?.signal.aborted)throw new Error('The server response timed out.');
    throw e;
  }finally{if(timer!==null)clearTimeout(timer);}
}
// Adopt a successful POST's new revision immediately. If a deployment races
// the catalogue GET, read the saved state once more; never repeat the POST.
async function syncState(result,force=false){
  state=result.body;
  for(let attempt=0;attempt<2;attempt++){
    const mismatch=!!result.version&&result.version!==catalogVersion;
    if(force||!catalog||mismatch||missingCatalogReferences(state,catalog).length){
      const fresh=await request('/api/catalog');
      catalog=fresh.body;catalogVersion=fresh.version;force=false;
    }
    if(result.version!==catalogVersion&&(result.version||catalogVersion)){
      if(attempt===0){result=await request('/api/state');state=result.body;continue;}
      throw new Error('The game catalogue changed again while loading.');
    }
    const missing=missingCatalogReferences(state,catalog);
    if(missing.length)throw new Error('The current catalogue is missing '+missing.join(', ')+'.');
    recovering=false;
    return;
  }
}
function setBusy(on){if(on){hideGuidePopup();hideGridHelp();clearSynergyPreview();}busy=on;document.body.classList.toggle('busy',on);if(!on)maybeTutorial();}
function recoveryScreen(message){
  recovering=true;
  closeTutorial();
  if(dlg.open)dlg.close();
  error(message);
  app.innerHTML='<section class="panel intro"><h2>Could not display the saved journey</h2><p>Retry loading your saved journey. This will not start a new game or repeat your previous action.</p>'+action('Reload saved journey','reload_saved')+'</section>';localize(app);
}
// Session storage can survive deletion/expiry of the save cookies.
async function loadSelectedSave(force=false){
  await syncState(await request('/api/state'),force);
  // Only an explicit Learn the Way click may create a missing tutorial.
  if(inTutorialSlot&&!state){
    rememberJourneySlot(false);view='home';
    await syncState(await request('/api/state'));
  }
}
async function loadGame(){
  if(busy)return;
  setBusy(true);error('');
  try{
    await loadSelectedSave(true);
    render();
  }catch(e){recoveryScreen(e.message||'Could not load game.');}
  finally{setBusy(false);}
}
// Switching modes loads the other saved game before offering any new game.
async function switchJourneySlot(tutorial){
  if(busy||recovering)return;
  const oldSlot=inTutorialSlot,oldState=state,oldView=view;
  setBusy(true);error('');closeTutorial();
  if(dlg.open)dlg.close();
  rememberJourneySlot(tutorial);
  try{
    await syncState(await request('/api/state'));
    view=tutorial&&state?'game':'home';render();
  }catch(e){
    rememberJourneySlot(oldSlot);state=oldState;view=oldView;recovering=false;render();error(e.message||'Could not load game.');
    return;
  }finally{setBusy(false);}
  if(tutorial&&!state)await send('new_tutorial');
}
async function send(type,attrs={}){
  if(busy||recovering)return;
  setBusy(true);error('');
  let accepted=false;
  try{
    const next=await request('/api/action',{method:'POST',headers:{'Content-Type':'application/json','X-WF-Action':'1'},body:JSON.stringify({type,revision:state?.revision||0,...attrs})});
    accepted=true;
    // Reset the tooltip progress only after the server accepted this action.
    if(type==='new_tutorial')resetTooltipProgress(true);
    else if(type==='restart_lesson'&&Number.isInteger(next.body?.step))resetTooltipProgress(true,next.body.step);
    if(dlg.open)dlg.close();
    await syncState(next);
    if(type==='new'||type==='new_tutorial')view='game';
    render();
  }catch(e){
    if(accepted){
      recoveryScreen('Your action was saved, but the updated game could not be displayed. '+(e.message||'Please retry.'));
    }else if(e.status===409){
      try{await loadSelectedSave();if(dlg.open)dlg.close();render();error(e.message||'Game changed.');}
      catch(cause){recoveryScreen(cause.message||'Could not reload the saved journey.');}
    }else if(e.status==null||e.status>=500){
      console.warn('Action response unavailable:',e);
      recoveryScreen('The result of your action could not be received. Reload your saved journey before playing again.');
    }else{error(e.message||'Request failed.');}
  }finally{setBusy(false);}
  if(accepted&&!recovering&&guideFollow&&state?.mode==='tutorial'&&view==='game'&&state.phase==='combat')locateGuidedAction(false);
}
function touchHint(element){
  if(!element||element.closest?.('button, a, select, input'))return false;
  const title=element.title||element.getAttribute?.('title');
  const hint=$('#hint-dialog'),content=$('#hint-content');
  if(!title||!hint||!content||hint.open||tutorialActive)return false;
  content.textContent=title;hint.showModal();return true;
}
const touchHintSelector='.zone-abbr, .illustrated-stat[title], .score-stat[title], .chapter-stat[title], .progress-stat[title], .fight-kind[title], .gear-term[title]';
function prepareTouchHints(){
  if(!document.querySelectorAll)return;
  for(const el of document.querySelectorAll(touchHintSelector)){
    if(!el.closest?.('button, a, select, input')){el.setAttribute?.('tabindex','0');el.setAttribute?.('role','button');el.setAttribute?.('aria-haspopup','dialog');}
  }
}
document.addEventListener('pointerover',e=>{
  if(e.pointerType!=='mouse')return;
  const grid=gridHelpElement(e.target);if(grid&&grid!==gridHelpElement(e.relatedTarget))showGridHelp(grid);
  const card=handCard(e.target);
  if(card&&card!==handCard(e.relatedTarget))showSynergyPreview(card,'hover');
});
document.addEventListener('pointerout',e=>{
  if(e.pointerType==='mouse'&&gridHelpElement(e.target)===gridHelpTarget&&gridHelpElement(e.relatedTarget)!==gridHelpTarget)hideGridHelp();
  if(e.pointerType==='mouse'&&synergyPreviewMode==='hover'&&handCard(e.target)===synergyPreviewCard&&handCard(e.relatedTarget)!==synergyPreviewCard)clearSynergyPreview();
});
document.addEventListener('focusin',e=>{
  const grid=gridHelpElement(e.target);if(grid&&e.target.matches?.(':focus-visible'))showGridHelp(grid);
  const card=handCard(e.target);
  if(card&&e.target.matches?.(':focus-visible'))showSynergyPreview(card,'keyboard');
});
document.addEventListener('focusout',e=>{
  if(gridHelpElement(e.target)===gridHelpTarget&&gridHelpElement(e.relatedTarget)!==gridHelpTarget)hideGridHelp();
  if(synergyPreviewMode==='keyboard'&&handCard(e.target)===synergyPreviewCard&&handCard(e.relatedTarget)!==synergyPreviewCard)clearSynergyPreview();
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&gridHelpTarget){hideGridHelp();return;}
  if((e.key==='Enter'||e.key===' ')&&gridHelpElement(e.target)&&openGridHelp(gridHelpElement(e.target))){e.preventDefault();return;}
  if(e.key==='Escape'&&synergyPreviewCard){clearSynergyPreview();return;}
  if((e.key==='Enter'||e.key===' ')&&e.target===handCard(e.target)){
    e.preventDefault();if(synergyPreviewCard===e.target)clearSynergyPreview();else showSynergyPreview(e.target,'keyboard');return;
  }
  if(e.key==='Escape'&&menuOpen&&!dlg.open&&!$('#hint-dialog')?.open&&!tutorialActive){setMenu(false);$('#menu-toggle')?.focus?.();return;}
  if(e.key==='Enter'||e.key===' '){
    const target=e.target.closest?.(touchHintSelector);
    if(target&&touchHint(target))e.preventDefault();
  }
});
function pileEntries(f,kind,random=Math.random){
  const raw=f?.[kind+'Contents'];if(!Array.isArray(raw))return null;
  const entries=raw.slice();
  if(kind==='draw')for(let i=entries.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[entries[i],entries[j]]=[entries[j],entries[i]];}
  return entries;
}
function pileHTML(kind,f){
  const entries=pileEntries(f,kind),title=kind==='draw'?'Draw pile':'Discard pile';
  const note=kind==='draw'?'Cards are shown in random display order, not the order you will draw them.':'These cards will be shuffled into the draw pile when it runs out and you need another card.';
  return `<h3>${esc(title)} · ${f[kind+'Count']??0}</h3><p class="muted">${esc(note)}</p>`+
    (entries===null?'<p class="muted">Pile contents are unavailable. Reload the page after updating the server.</p>':!entries.length?'<p class="muted">This pile is empty.</p>':`<div class="pile-list">${entries.map(entry=>{
      const a=actual(entry);
      return `<details class="pile-entry"><summary><span>${esc(a.name)}${entry.upgraded?' +':''}</span><strong>×${entry.count}</strong><small>${a.cost} E</small></summary>${cardHTML(a,{card:{upgraded:entry.upgraded},showUpgrade:false})}</details>`;
    }).join('')}</div>`);
}
function openPile(kind){
  if(!['draw','discard'].includes(kind)||state?.phase!=='combat')return;
  dc.innerHTML=pileHTML(kind,state.combat);localize(dc);prepareTouchHints();dlg.showModal();
}
function cardDetailsDialog(card){dc.innerHTML=cardHTML(actual(card),{card,turn:state.combat.player});localize(dc);prepareTouchHints();dlg.showModal();}
function targetDialog(card){let a=actual(card),t=state.combat.player,m=targets(a,t);dc.innerHTML=`<h3>${esc(a.name)} · Choose a target</h3><p class="muted">Select one eligible zone for ${a.targetAmount} attack.</p>${guideMatches('play',{card:card.id})?`<aside class="guide-callout guide-target-note"><strong>${esc(tr('Recommended'))}: ${esc(tr(zoneNames[zones.indexOf(state.tutorialHint.action.target)]||''))}</strong>${guideExplanation()}</aside>`:''}<div class="matrix">${zones.map((z,i)=>has(m,i)?action(z,'play_target',{card:card.id,target:z},false,'cell syn'):`<span class="cell" aria-label="${zoneNames[i]} unavailable">·</span>`).join('')}</div>`;localize(dc);dlg.showModal();}
function serviceDialog(choice){
  if(!['upgrade','remove'].includes(choice)||state?.phase!=='shop'||!state.shop)return;
  const blocked=arr(state.shop.used).includes(choice)||state.gold<price(5)||(choice==='upgrade'?!state.deck.some(c=>!c.upgraded):state.deck.length<=8);
  if(blocked)return;
  dc.innerHTML=`<h3>${esc(choice==='upgrade'?'Upgrade a technique':'Forget a technique')}</h3><p class="muted">Price: ${price(5)} gold.</p><div class="collection service-card-collection">${deckServiceCards(choice,'shop',{choice}).join('')}</div>`;
  dlg.classList?.add('service-dialog');localize(dc);prepareTouchHints();dlg.showModal();
}
function tutorialPrompt(whole){
  dc.innerHTML=`<h3>${esc(whole?'Restart tutorial?':'Restart lesson?')}</h3><p>${esc(whole?'This resets only the tutorial. Your regular journey is unaffected.':'Return to the beginning of this lesson. Earlier completed lessons are kept.')}</p>${action(whole?'Restart tutorial':'Restart lesson',whole?'new_tutorial':'restart_lesson')}`;
  localize(dc);dlg.showModal();
}
function newPrompt(){if(inTutorialSlot){if(state)tutorialPrompt(true);else switchJourneySlot(false);return;}if(!state){view='home';render();return;}dc.innerHTML='<h3>Begin a new journey?</h3><p>This replaces the current saved journey for this browser. Leave the seed blank for ranked play; custom seeds are practice only.</p>'+seedOptions('new-seed')+'<p>'+action('Replace saved journey','new_confirm')+'</p>';localize(dc);dlg.showModal();}
function newGame(input){let raw=$(input)?.value,attrs={};if(raw!==undefined&&raw!==''){let n=Number(raw);if(!Number.isSafeInteger(n)||n<0){error('Seed must be a nonnegative safe integer.');return;}attrs.seed=n;}send('new',attrs);}
document.addEventListener('click',e=>{const b=e.target.closest('button');const card=handCard(e.target);
  if(!b&&gridHelpElement(e.target)){clearSynergyPreview();openGridHelp(gridHelpElement(e.target));return;}
  if(!b&&card){if(e.pointerType!=='mouse'){if(synergyPreviewCard===card&&synergyPreviewMode==='tap')clearSynergyPreview();else showSynergyPreview(card,'tap');}return;}
  hideGuidePopup();hideGridHelp();clearSynergyPreview();if(!b){const target=e.target.closest?.(touchHintSelector);if(target)touchHint(target);return;}if(b.disabled)return;if(b.dataset?.ui==='upgrade-preview'){toggleUpgradePreview(b);return;}if(b.id==='hint-close'){$('#hint-dialog')?.close();return;}if(b.id==='changelog-close'){$('#changelog-dialog')?.close();return;}if(b.id==='footer-version'){openChangelog();return;}if(b.id==='tutorial-ok'){acknowledgeTutorial();return;}if(b.id==='tutorial-skip'){acknowledgeTutorial(true);return;}if(b.id==='music-toggle'){music?.toggle();return;}if(b.id==='screen-lock-toggle'){music?.toggleScreenLock();return;}clearClosedTutorial();if(tutorialActive)return;if(b.id==='menu-toggle'){setMenu(!menuOpen);return;}if(b.id==='combat-detail-toggle'){setCombatDetails(!combatDetailsOpen);return;}if(b.id==='theme-toggle'){toggleTheme();return;}if(busy)return;if(b.dataset.action==='reload_saved'){loadGame();return;}if(recovering||!catalog)return;if(b.dataset.view){setMenu(false);if(b.dataset.view==='scores'){openScores();return;}view=b.dataset.view==='game'&&!state?'home':b.dataset.view;filter={q:'',rarity:'all',category:'all',chapter:'all',tag:'all',curse:'all',synergyZone:-1};render();return;}if(b.id==='reset'){newPrompt();return;}if(b.id==='cancel-dialog'){dlg.close();return;}let type=b.dataset.action;if(!type||busy)return;if(type==='reset_tooltips'){resetTooltips();return;}let d=b.dataset,attrs={};for(const k of ['encounter','choice','ability','target','item'])if(d[k]!==undefined)attrs[k]=d[k];if(d.card!==undefined)attrs.card=Number(d.card);switch(type){case 'surrender_prompt':dc.innerHTML='<h3>Give up the fight?</h3><p>You will lose 2 Face and receive no victory reward. No more damage will be resolved.</p>'+action('Confirm surrender','surrender');localize(dc);dlg.showModal();break;
case 'gear_service_prompt':{const i=item(attrs.item),message=attrs.choice==='trade_training'?'The selected equipment will be permanently removed. You may choose one technique to upgrade without spending gold.':'This permanently removes the selected equipment from your inventory.';dc.innerHTML='<h3>'+esc(i?.name||'Equipment')+'</h3><p>'+esc(message)+'</p>'+action('Confirm','shop',attrs);localize(dc);dlg.showModal();break;}
case 'submit_score':{const initials=$('#score-initials')?.value||'';if(!/^[A-Za-z]{3}$/.test(initials)){error('Enter exactly three letters A–Z.');return;}send('submit_score',{initials});break;}case 'scores_refresh':openScores();break;case 'score_detail':scoreSelection=attrs.item;render();break;case 'score_back':scoreSelection=null;render();break;case 'regular_journey':switchJourneySlot(false);break;case 'open_tutorial':if(inTutorialSlot&&state){view='game';render();}else switchJourneySlot(true);break;case 'new_tutorial_prompt':tutorialPrompt(true);break;case 'restart_lesson_prompt':tutorialPrompt(false);break;case 'guide_locate':locateGuidedAction();break;case 'resume_journey':if(state){view='game';render();}break;case 'new':if(!state)newGame('#seed');else newPrompt();break;case 'new_prompt':newPrompt();break;case 'new_confirm':newGame('#new-seed');break;case 'preview_reward':previewReward(attrs);break;case 'preview_curses':previewCurses(d.reference==='1');break;case 'deck_synergy_filter':{const zone=Number(d.zone);if(view!=='deck'||!state||!Number.isInteger(zone)||zone< -1||zone>8)break;const previous=selectedSynergyZone();filter.synergyZone=previous===zone?-1:zone;updateCollection(zone<0?previous:zone);break;}case 'view_pile':openPile(d.pile);break;case 'card_details':{const card=arr(state.combat?.hand).find(c=>c.id===attrs.card);if(card)cardDetailsDialog(card);break;}case 'play':{if(guideMatches('play',attrs))guideFollow=true;let card=arr(state.combat?.hand).find(c=>c.id===attrs.card);if(!card)return;actual(card).targetRule==='fixed'?send('play',attrs):targetDialog(card);break;}case 'play_target':if(guideMatches('play_target',attrs))guideFollow=true;send('play',attrs);break;case 'shop_service':serviceDialog(d.choice);break;default:send(type,attrs);}});
function updateCollection(focusZone=null){if(busy||recovering)return;const html=activeCollection();if(!html)return;const temp=document.createElement('div');temp.innerHTML=html;localize(temp);$('#collection-items').replaceWith(temp.querySelector('#collection-items'));$('#collection-count').replaceWith(temp.querySelector('#collection-count'));if(focusZone!==null&&view==='deck'){$('#deck-synergy-filter').replaceWith(temp.querySelector('#deck-synergy-filter'));$('#deck-synergy-filter')?.querySelector?.(`[data-zone="${focusZone}"]`)?.focus?.({preventScroll:true});}}
document.defaultView?.addEventListener('resize',applyLayout);
document.defaultView?.addEventListener('resize',placeTutorial);
document.defaultView?.addEventListener('resize',positionGuidePopup);
document.defaultView?.addEventListener('scroll',positionGuidePopup,true);
document.defaultView?.addEventListener('scroll',placeTutorial,true);
document.defaultView?.addEventListener('scroll',()=>{if(gridHelpTarget)positionCombatPopup($('#combat-grid-tooltip'),gridHelpTarget);placeSynergyPreview();},true);
dlg?.addEventListener?.('close',()=>{dlg.classList?.remove('service-dialog','reward-comparison-dialog');maybeTutorial();});
$('#hint-dialog')?.addEventListener?.('close',maybeTutorial);
$('#changelog-dialog')?.addEventListener?.('close',maybeTutorial);
$('#tutorial-dialog')?.addEventListener?.('close',clearClosedTutorial);
document.addEventListener('cancel',e=>{if(e.target.id==='tutorial-dialog'){e.preventDefault();acknowledgeTutorial(true);}},true);
document.addEventListener('input',e=>{if(e.target.id==='music-volume'){music?.setVolume(e.target.value);return;}if(e.target.id==='query'){filter.q=e.target.value;updateCollection();}});document.addEventListener('change',e=>{if(e.target.id==='layout-select'){setLayoutPreference(e.target.value);return;}if(e.target.id==='language-select'){changeLanguage(e.target.value);return;}if(['rarity','category','chapter','tag','curse'].includes(e.target.id)){filter[e.target.id]=e.target.value;updateCollection();}});
// Start the application.
applyLayout();
setupLanguage();
setupMusic();
setTheme(readTheme());
loadGame();

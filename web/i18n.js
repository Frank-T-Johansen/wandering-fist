/* Client-side presentation only. Game state, identifiers and API messages
   remain in their original format. English is always the fallback. */
'use strict';
const WF_I18N = (()=>{
  const languages = Object.freeze({en:'English','zh-CN':'简体中文',ja:'日本語',ko:'한국어',es:'Español',de:'Deutsch',it:'Italiano','nb':'Norsk (bokmål)'});
  const codes = Object.keys(languages).slice(1);
  const key='wandering-fist-language';
  const exact=new Map(), folded=new Map(), patterns=[];
  const valid=code=>Object.prototype.hasOwnProperty.call(languages,code);
  const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  // The data script is local, versioned and checked by tests. Every row has
  // all seven translations or an empty cell (intentional English fallback).
  for(const line of (globalThis.WF_LOCALE_ROWS||'').split('\n')){
    if(!line.trim()||line.startsWith('#'))continue;
    const [source,...values]=line.split('|');
    if(values.length!==codes.length)continue;
    const row=Object.fromEntries(codes.map((c,i)=>[c,values[i]]));
    exact.set(source,row);
    if(!folded.has(source.toLowerCase()))folded.set(source.toLowerCase(),row);
    if(/\{\d+\}/.test(source)){
      const ids=[],pieces=source.split(/(\{\d+\})/g);
      // Number-only placeholders for simple quantity/unit phrases, so a
      // reward list is never swallowed by a generic "number common" pattern.
      const quantity=/^\{0\} (?:energy|gold|Face|vitality|victory points|HP|rounds?|cards?(?: remaining| per round)?|rare|uncommon|common|designs|plays|attack|defense|armor|maximum vitality|max energy|base energy|selected attack|energy regeneration|travel healing|healing per combat round|replaced|shown|completed|techniques|energy per round)$/i.test(source);
      const re=new RegExp('^'+pieces.map(p=>{if(/^\{\d+\}$/.test(p)){ids.push(+p.slice(1,-1));return quantity?'([+−-]?[0-9]+(?:/[0-9]+)?)':'(.+?)';}return escapeRegex(p);}).join('')+'$','i');
      patterns.push({re,ids,row,source});
    }
  }
  // Prefer more specific patterns over generic prefixes/suffixes.
  patterns.sort((a,b)=>b.source.replace(/\{\d+\}/g,'').length-a.source.replace(/\{\d+\}/g,'').length);
  function browserLanguage(){
    const preferences=globalThis.navigator?.languages||[globalThis.navigator?.language||'en'];
    for(const preference of preferences){
      const base=String(preference).toLowerCase().split('-')[0];
      const code=base==='zh'?'zh-CN':['no','nb','nn'].includes(base)?'nb':base;
      if(valid(code))return code;
    }
    return 'en';
  }
  let locale=browserLanguage();
  try{const saved=localStorage.getItem(key);if(valid(saved))locale=saved;}catch{}
  function set(code){
    if(!valid(code))return false;
    locale=code;
    try{localStorage.setItem(key,locale);}catch{}
    return true;
  }
  function translate(input,depth=0){
    if(locale==='en'||typeof input!=='string'||depth>6||!input.trim())return input;
    const trimmed=input.trim(), lead=input.slice(0,input.indexOf(trimmed)), tail=input.slice(input.indexOf(trimmed)+trimmed.length);
    if(/^[A-Z]{3}$/.test(trimmed))return input; // Preserve high-score initials.
    const direct=exact.get(trimmed)||folded.get(trimmed.toLowerCase());
    if(direct?.[locale])return lead+direct[locale]+tail;
    // Techniques and equipment retain their original upgrade marker.
    if(trimmed.endsWith(' +')){
      const base=trimmed.slice(0,-2);return lead+translate(base,depth+1)+' +'+tail;
    }
    // Templates are anchored to the entire phrase, never raw HTML or regex
    // from player/server data. Translate each captured value independently.
    for(const {re,ids,row} of patterns){
      const match=re.exec(trimmed);
      if(!match||!row[locale])continue;
      const args={};
      ids.forEach((id,i)=>{args[id]=translate(match[i+1],depth+1);});
      return lead+row[locale].replace(/\{(\d+)\}/g,(m,n)=>args[n]??m)+tail;
    }
    if(/^[-+0-9]+ (?:rare|uncommon|common)(?:, [-+0-9]+ (?:rare|uncommon|common))+$/i.test(trimmed))return lead+trimmed.split(', ').map(p=>translate(p,depth+1)).join(', ')+tail;
    if(trimmed.includes(' · '))return lead+trimmed.split(' · ').map(p=>translate(p,depth+1)).join(' · ')+tail;
    if(trimmed.includes(' — '))return lead+trimmed.split(' — ').map(p=>translate(p,depth+1)).join(' — ')+tail;
    return input;
  }
  // Translate only presentation text/accessible attributes, not HTML,
  // datasets, selects' values, action payloads, names of input fields or IDs.
  function tree(root){
    if(locale==='en'||!root?.childNodes)return;
    for(const node of root.childNodes){
      if(node.nodeType===3){node.nodeValue=translate(node.nodeValue);continue;}
      if(node.nodeType!==1||['SCRIPT','STYLE','TEXTAREA'].includes(node.tagName)||node.hasAttribute('data-no-translate'))continue;
      for(const attr of ['title','aria-label','placeholder']){
        if(node.hasAttribute(attr))node.setAttribute(attr,translate(node.getAttribute(attr)));
      }
      tree(node);
    }
  }
  return Object.freeze({languages,valid,set,get:()=>locale,t:translate,tree});
})();

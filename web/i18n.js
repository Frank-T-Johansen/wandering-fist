/* Client-side presentation only. Game state, identifiers and API messages
   remain in their original format. English is always the fallback. */
'use strict';
const WF_I18N = (()=>{
  const languages = Object.freeze({en:'English','zh-CN':'简体中文',ja:'日本語',ko:'한국어',es:'Español',de:'Deutsch',it:'Italiano','nb':'Norsk (bokmål)',fr:'Français'});
  const codes = Object.keys(languages).slice(1);
  const key='wandering-fist-language';
  const exact=new Map(), folded=new Map(), patterns=[];
  const valid=code=>Object.prototype.hasOwnProperty.call(languages,code);
  const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  // The data script is local, versioned and checked by tests. Every row has
  // all eight translations or an empty cell (intentional English fallback).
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
  // Split only outside parenthesized equipment and rarity descriptions.
  // Match exact compound phrases and explicit compound templates first;
  // otherwise translate each separate reward/label before generic templates.
  function parts(text,separator){
    const out=[];let depth=0,start=0;
    for(let i=0;i<text.length;i++){
      if(text[i]==='('||text[i]==='（')depth++;
      if(text[i]===')'||text[i]==='）')depth=Math.max(0,depth-1);
      if(depth===0&&text.startsWith(separator,i)){
        out.push(text.slice(start,i));i+=separator.length-1;start=i+1;
      }
    }
    out.push(text.slice(start));return out;
  }
  function translate(input,depth=0){
    if(locale==='en'||typeof input!=='string'||depth>12||!input.trim())return input;
    const trimmed=input.trim(), lead=input.slice(0,input.indexOf(trimmed)), tail=input.slice(input.indexOf(trimmed)+trimmed.length);
    if(/^[A-Z]{3}$/.test(trimmed))return input; // Preserve high-score initials.
    const direct=exact.get(trimmed)||folded.get(trimmed.toLowerCase());
    if(direct?.[locale])return lead+direct[locale]+tail;
    // A text node following an inline badge can begin with a separator.
    if(/^[·—] /.test(trimmed))return lead+trimmed.slice(0,2)+translate(trimmed.slice(2),depth+1)+tail;
    // Techniques and equipment retain their original upgrade marker.
    if(trimmed.endsWith(' +')){
      const base=trimmed.slice(0,-2);return lead+translate(base,depth+1)+' +'+tail;
    }
    // Templates are anchored to the entire phrase, never raw HTML or regex
    // from player/server data. Translate each captured value independently.
    const compounds=[' · ',' — '].map(sep=>({sep,p:parts(trimmed,sep)}));
    const compound=compounds.find(x=>x.p.length>1);
    for(const {re,ids,row,source} of patterns){
      if(compound&&!source.includes(compound.sep))continue;
      const match=re.exec(trimmed);
      if(!match||!row[locale])continue;
      const args={};
      ids.forEach((id,i)=>{args[id]=translate(match[i+1],depth+1);});
      return lead+row[locale].replace(/\{(\d+)\}/g,(m,n)=>args[n]??m)+tail;
    }
    if(/^[-+0-9]+ (?:rare|uncommon|common)(?:, [-+0-9]+ (?:rare|uncommon|common))+$/i.test(trimmed))return lead+trimmed.split(', ').map(p=>translate(p,depth+1)).join(', ')+tail;
    if(compound)return lead+compound.p.map(p=>translate(p,depth+1)).join(compound.sep)+tail;
    // Tag lists use an intentionally English separator in the data; each tag
    // is translated independently, preserving the logical "or".
    if(trimmed.includes(' or ')){
      const tags=trimmed.split(' or ');
      if(tags.every(tag=>exact.has(tag)||folded.has(tag.toLowerCase())))
        return lead+tags.map(tag=>translate(tag,depth+1)).join(translate(' or ',depth+1))+tail;
    }
    return input;
  }
  // Stable internal zone IDs never change. Localize short labels only in
  // presentation text and use fully expanded names for hover/screen readers.
  const zoneNames={TL:'Top left',TM:'Top middle',TR:'Top right',ML:'Middle left',MM:'Middle center',MR:'Middle right',BL:'Bottom left',BM:'Bottom middle',BR:'Bottom right'};
  const zoneShort={
    en:['TL','TM','TR','ML','MM','MR','BL','BM','BR'],
    'zh-CN':['左上','中上','右上','左中','中央','右中','左下','中下','右下'],
    ja:['左上','上中','右上','中左','中央','中右','左下','下中','右下'],
    ko:['상좌','상중','상우','중좌','중앙','중우','하좌','하중','하우'],
    es:['SI','SC','SD','MI','MC','MD','II','IC','ID'],
    de:['OL','OM','OR','ML','MM','MR','UL','UM','UR'],
    it:['AS','AC','AD','MS','MC','MD','BS','BC','BD'],
    nb:['ØV','ØM','ØH','MV','MM','MH','NV','NM','NH'],
    fr:['HG','HM','HD','MG','MM','MD','BG','BM','BD']
  };
  const zonePattern=/\b(TL|TM|TR|ML|MM|MR|BL|BM|BR)\b/g;
  function zoneName(id){return translate(zoneNames[id]||id);}
  function zoneLabel(id){const index=Object.keys(zoneNames).indexOf(id);return index<0?id:zoneShort[locale][index];}
  function decorate(node){
    const doc=node.ownerDocument;
    if(!doc||!node.parentNode)return;
    const value=node.nodeValue;
    const tokens=value.split(zonePattern);
    if(tokens.length<2)return;
    const fragment=doc.createDocumentFragment();
    tokens.forEach((token,i)=>{
      if(i%2===0){fragment.appendChild(doc.createTextNode(token));return;}
      const el=doc.createElement('abbr');el.className='zone-abbr';
      el.textContent=zoneLabel(token);el.title=zoneName(token);
      el.setAttribute('aria-label',zoneName(token));fragment.appendChild(el);
    });
    node.parentNode.replaceChild(fragment,node);
  }
  // Translate only presentation text/accessible attributes, not HTML,
  // datasets, selects' values, action payloads, names of input fields or IDs.
  function tree(root){
    if(!root?.childNodes)return;
    for(const node of Array.from(root.childNodes)){
      if(node.nodeType===3){node.nodeValue=translate(node.nodeValue);decorate(node);continue;}
      if(node.nodeType!==1||['SCRIPT','STYLE','TEXTAREA','ABBR'].includes(node.tagName)||node.hasAttribute('data-no-translate'))continue;
      for(const attr of ['title','aria-label','placeholder']){
        if(node.hasAttribute(attr))node.setAttribute(attr,translate(node.getAttribute(attr)).replace(zonePattern,zoneName));
      }
      tree(node);
    }
  }
  return Object.freeze({languages,valid,set,get:()=>locale,t:translate,tree,zoneName,zoneLabel});
})();

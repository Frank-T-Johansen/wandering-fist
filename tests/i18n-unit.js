// Dependency-free localization regressions. No translation data is sent to the server.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../web',name),'utf8');
const data=read('locale-data.js'),source=read('i18n.js');
function load(languages=['en-US'],saved={},blocked=false){
    const localStorage={getItem(k){if(blocked)throw Error('blocked');return saved[k]??null;},
        setItem(k,v){if(blocked)throw Error('blocked');saved[k]=v;}};
    const context=vm.createContext({navigator:{languages},localStorage});
    vm.runInContext(data+'\n'+source+'\nthis.i18n=WF_I18N;',context);
    return context.i18n;
}
const i18n=load(),codes=['en','zh-CN','ja','ko','es','de','it','nb'];
assert.deepEqual(Object.keys(i18n.languages),codes);
assert.equal(i18n.get(),'en');
for(const [preference,expected] of [['zh-TW','zh-CN'],['ja-JP','ja'],['ko-KR','ko'],['es-MX','es'],['de-AT','de'],['it-IT','it'],['no-NO','nb'],['nn-NO','nb'],['nb-NO','nb'],['fr-FR','en']]){
    assert.equal(load([preference]).get(),expected);
}
assert.equal(load(['fr-FR','de-DE']).get(),'de');
const prefs={};
assert.equal(load(['ja'],prefs).set('nb'),true);
assert.equal(load(['ja'],prefs).get(),'nb');
assert.equal(load(['ja'],{'wandering-fist-language':'invalid'}).get(),'ja');
assert.equal(i18n.set('unsupported'),false);
const blocked=load(['en'],{},true);
assert.equal(blocked.set('ko'),true);assert.equal(blocked.get(),'ko');
const t=s=>i18n.t(s);
const mixed='Choose 1 of 3 techniques (1 rare, 1 uncommon, 1 common)';
const reward='Win: +5 gold · Choose 1 of 3 common techniques';
assert.equal(t(reward),reward);
for(const code of codes.slice(1)){
    i18n.set(code);
    assert.notEqual(t('Journey'),'Journey');
    assert.notEqual(t('Straight Punch'),'Straight Punch');
    assert.equal(t('Straight Punch +'),t('Straight Punch')+' +');
    assert.equal(t('  Straight Punch  '),'  '+t('Straight Punch')+'  ');
    assert.equal(t('ALL'),'ALL');
    assert.equal(t('A phrase absent from the dictionary'),'A phrase absent from the dictionary');
    assert.deepEqual(t(mixed).match(/\d+/g).sort(),code==='ko'?['1','1','1','3']:['1','1','1','1','3']);
    assert.deepEqual(t(reward).match(/\d+/g).sort(),code==='ko'?['3','5']:['1','3','5']);
    assert.doesNotMatch(t(mixed),/\buncommon\b|\bcommon\b/i);
}
i18n.set('nb');
function element(tag,attrs,children=[]){return {nodeType:1,tagName:tag,childNodes:children,
    hasAttribute(k){return Object.hasOwn(attrs,k);},getAttribute(k){return attrs[k];},setAttribute(k,v){attrs[k]=v;},attrs};}
const name={nodeType:3,nodeValue:'Straight Punch'};
const scoreName={nodeType:3,nodeValue:'Journey'};
const card=element('BUTTON',{'data-action':'Journey','data-card':'42',value:'Straight Punch',title:'Journey'},[name]);
const score=element('BUTTON',{'data-no-translate':''},[scoreName]);
i18n.tree(element('DIV',{},[card,score]));
assert.equal(name.nodeValue,'Rett slag');assert.equal(card.attrs.title,'Reise');
assert.equal(card.attrs['data-action'],'Journey');assert.equal(card.attrs['data-card'],'42');
assert.equal(card.attrs.value,'Straight Punch');assert.equal(scoreName.nodeValue,'Journey');
i18n.set('en');assert.equal(t('Straight Punch'),'Straight Punch');
const html=read('index.html');
for(const code of codes)assert.ok(html.includes('value="'+code+'"'),code);
assert.ok(html.indexOf('/locale-data.js')<html.indexOf('/i18n.js')&&html.indexOf('/i18n.js')<html.indexOf('/app.js'));
console.log('Localization preference, fallback, quantities, display-only DOM and script order checks passed.');

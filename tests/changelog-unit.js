// Read-only version history, localization, dialogs and release coverage.
// Run: node tests/changelog-unit.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const data = read('web/changelog.js');
const app = read('web/app.js');
const index = read('web/index.html');
const css = read('web/style.css');
const current = read('README.md').match(/browser prototype v([0-9.]+)/)[1];
const languages = ['en','zh-CN','ja','ko','es','de','it','nb','fr'];
const escape = text => text.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function load(withData = true) {
    const events = {};
    const dialogEvents = {};
    const list = {innerHTML:'', scrollTop:80};
    const changelog = {
        open:false,
        showModal(){assert(!this.open);this.open=true;},
        close(){this.open=false;dialogEvents.close?.();},
        addEventListener(type, fn){dialogEvents[type]=fn;}
    };
    const normal = {open:false};
    const tutorial = {open:false,showModal(){this.open=true;}};
    const hint = {open:false};
    const footer = {id:'footer-version',dataset:{}};
    const close = {id:'changelog-close',dataset:{}};
    const title = {};
    const appElement = {innerHTML:'original page',querySelector(){return null;}};
    const elements = {'#app':appElement,'#changelog-dialog':changelog,'#changelog-list':list,
        '#dialog':normal,'#tutorial-dialog':tutorial,'#hint-dialog':hint,
        '#footer-version':footer,'#changelog-close':close,'#changelog-title':title};
    const context = vm.createContext({
        console,
        document:{documentElement:{dataset:{theme:'light'}}, cookie:'',
            querySelector(sel){return elements[sel]||null;}, querySelectorAll(){return [];},
            addEventListener(type, fn){events[type]=fn;}},
        localStorage:{getItem(){return null;},setItem(){}},
        fetch(){assert.fail('Version history must not access the game API');}
    });
    vm.runInContext(read('web/locale-data.js')+'\n'+read('web/i18n.js')+'\n'+(withData?data:'')+'\n'+
        app.slice(0, app.lastIndexOf('// Start the application.'))+`
        globalThis.test={
            rows: typeof WF_CHANGELOG_ROWS==='string' ? WF_CHANGELOG_ROWS.trim().split('\\n').map(r=>r.split('|')) : [],
            language:WF_I18N, changelogHTML,setupLanguage,
            setJourney(s){catalog={};state=s;view='game';},
            getState(){return state;},getView(){return view;}
        };
        `,context);
    const click = button => events.click({target:{closest(selector){return selector==='button'?button:null;}}});
    return {t:context.test,changelog,list,normal,tutorial,hint,footer,close,title,appElement,click};
}

const u = load();
const rows = u.t.rows;
assert.equal(rows[0][0],current);
assert.equal(rows.at(-1)[0],'0.2');
assert.equal(new Set(rows.map(r=>r[0])).size, rows.length);
// The public GitHub release notes must cover the same releases exactly,
// in the same newest-first order, regardless of how detailed each note is.
const markdownVersions = Array.from(read('CHANGELOG.md').matchAll(/^## v(\d+(?:\.\d+)+)(?=\s|$)/gm), m=>m[1]);
assert.deepEqual(markdownVersions, Array.from(rows, r=>r[0]), 'CHANGELOG.md and in-game release history differ');
for (const row of rows) {
    assert.match(row[0],/^\d+\.\d+(?:\.\d+)?$/);
    assert.equal(row.length, languages.length+1, 'translation columns '+row[0]);
    assert.ok(row.slice(1).every(s=>s.trim()), 'empty translation '+row[0]);
}
function numeric(v){const a=v.split('.').map(Number);return a[0]*1000000+a[1]*1000+(a[2]||0);}
for(let i=1;i<rows.length;i++)assert.ok(numeric(rows[i-1][0])>numeric(rows[i][0]),'descending order');
const documented = ['0.2','0.2.2','0.2.3','0.2.4','0.2.5',
    ...Array.from({length:24},(_,i)=>'0.3.'+i),...Array.from({length:53},(_,i)=>'0.4.'+i)];
for(const version of documented)assert.ok(rows.some(row=>row[0]===version),'missing documented version '+version);
assert.ok(index.includes('/changelog.js?v='+current));
assert.ok(index.indexOf('/changelog.js')<index.indexOf('/app.js'));
assert.ok(index.includes('Prototype '+current+'</button>'));
assert.ok(!index.includes('Prototype '+current+' ·'));
assert.ok(app.includes("'Prototype "+current+"'"));
assert.ok(!app.includes('Prototype '+current+' ·'));
assert.match(index,/<button[^>]+id="footer-version"[^>]+aria-haspopup="dialog"[^>]+aria-controls="changelog-dialog"/);
assert.match(index,/<dialog id="changelog-dialog" aria-labelledby="changelog-title">/);
assert.match(index,/<div id="changelog-list" tabindex="0" role="region"/);
assert.match(css,/#changelog-dialog\[open\]\{[^}]*display:flex[^}]*flex-direction:column/);
assert.match(css,/#changelog-list\{[^}]*overflow-y:auto[^}]*overscroll-behavior:contain/);
assert.match(css,/#changelog-dialog\{[^}]*max-height:[^}]+overflow:hidden/);
// No catalog or save is needed to view history.
assert.equal(u.t.getState(),null);
assert.equal(u.t.getView(),'home');
u.click(u.footer);
assert.equal(u.changelog.open,true);
assert.equal(u.list.scrollTop,0);
assert.equal((u.list.innerHTML.match(/<li>/g)||[]).length,rows.length);
assert.equal(u.t.getView(),'home');
u.click(u.close);
assert.equal(u.changelog.open,false);
// Opening and closing the modal must not modify a partially played combat.
const saved = {phase:'combat',mode:'ranked',revision:123,combat:{round:2,player:{energy:1}}};
u.t.setJourney(saved);
const before = JSON.stringify(saved);
for(const [i,code] of languages.entries()){
    assert(u.t.language.set(code));
    u.t.setupLanguage();
    u.list.scrollTop=173;
    u.click(u.footer);
    assert.equal(u.changelog.open,true);
    assert.equal(u.list.scrollTop,0);
    assert.equal(u.title.textContent,u.t.language.t('Changelog'));
    assert.equal(u.footer.title,u.t.language.t('Changelog'));
    assert.equal(u.close.textContent,u.t.language.t('Close'));
    for(const row of rows)assert.ok(u.list.innerHTML.includes('<strong>v'+row[0]+'</strong><span>'+escape(row[i+1])+'</span>'),code+' '+row[0]);
    u.click(u.close);
    assert.equal(u.changelog.open,false);
    assert.equal(u.t.getState(),saved);
    assert.equal(JSON.stringify(saved),before);
    assert.equal(u.t.getView(),'game');
    assert.equal(u.appElement.innerHTML,'original page');
}
// Don't stack the history modal on another modal, or on itself.
for(const other of [u.normal,u.tutorial,u.hint]){
    other.open=true;u.click(u.footer);assert(!u.changelog.open);other.open=false;
}
u.click(u.footer);u.click(u.footer);assert(u.changelog.open);u.click(u.close);
// A missing data script fails gracefully, rather than disrupting the game.
const missing=load(false);
missing.click(missing.footer);
assert.match(missing.list.innerHTML,/Version history is unavailable/);
missing.click(missing.close);
assert(!missing.changelog.open);
console.log('Changelog: '+rows.length+' documented versions in descending order, all nine languages, local-only modal, scroll and missing-data fallback passed.');

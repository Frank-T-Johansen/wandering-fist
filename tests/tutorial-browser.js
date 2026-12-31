// Optional browser regression, separate from Go and the dependency-free Node
// tests. Requires Playwright and Chromium: node tests/tutorial-browser.js
// Use CHROMIUM_PATH to select a system Chromium executable.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http');
const fs=require('node:fs'),path=require('node:path');
const zero=()=>Array(9).fill(0);
const strike={id:'punch',name:'Straight Punch',category:'strike',rarity:'starter',cost:2,attack:[0,0,0,0,5,0,0,0,0],defense:zero(),affinity:16,next:16,persistent:0,targetRule:'fixed',upgradeKind:'attack',upgradeCell:4,upgradeAmount:1,flavor:'Direct punch.',tags:['fist']};
const guard={...strike,id:'guard',name:'Basic Guard',category:'guard',attack:zero(),defense:[0,0,0,0,5,0,0,0,0],next:16,affinity:0};
const stance={...strike,id:'stance',name:'Crane Watch Stance',category:'stance',rarity:'common',attack:zero(),stanceSynergy:2,stanceDefense:2,upgradeKind:'stance_defense',upgradeMask:1};
const historyTechnique={...strike,id:'history_test',name:'Somersault Kick',attack:zero(),targetRule:'synergy_history',targetAmount:1};
const road={id:'watch',name:'Village Watch',kind:'combat',chapter:'1',aLabel:'Fight the watch',aCost:0,aFace:{},aEffects:'gold:3',aPoints:2,loss:'face:-1',description:'Choose wisely.',fightType:'duel',opponent:'Watchman',vitality:14,roundLimit:4,forcedFace:{max:3}};
const shop={...road,id:'shop',name:'Market',kind:'shop',forcedFace:{},aLabel:'Visit shop',aEffects:'shop:roadside'};
const gear={id:'boots',name:'Springstep Boots',slot:'boots',rarity:'common',armor:[0,0,0,0,0,0,0,1,0],maxEnergy:1,price:4,description:'Sturdy boots.'};
const spareGear={...gear,id:'spare_boots',name:'Pilgrim Boots'};
const catalog={abilities:{punch:strike,stance,guard,history_test:historyTechnique},abilityOrder:['punch','stance','guard'],encounters:{watch:road,shop},encounterOrder:['watch','shop'],items:{boots:gear,spare_boots:spareGear},itemOrder:['boots','spare_boots']};
const deck=[{id:1,ability:'punch'},{id:2,ability:'stance'}];
const travel={phase:'travel',mode:'ranked',revision:1,chapter:1,chapterLength:16,step:0,face:3,gold:10,vitality:20,score:0,deck,roads:['watch','shop'],inventory:['boots'],equipped:{boots:'boots'},log:[],messages:[]};
const turn={energy:3,attack:zero(),defense:zero(),armor:gear.armor,immediate:0,persistent:0,stanceSynergy:0,stanceAttack:0,stanceDefense:0,history:0,played:[]};
const combat={...travel,phase:'combat',revision:2,encounter:'watch',roads:[],combat:{encounter:'watch',fightType:'duel',round:1,enemyVitality:14,maxEnergy:5,regenEnergy:3,handSize:6,armor:gear.armor,player:turn,enemy:{...turn,attack:strike.attack,armor:zero()},hand:deck,stances:[],drawCount:3,discardCount:1,drawContents:[{ability:'guard',upgraded:false,count:2},{ability:'punch',upgraded:true,count:1}],discardContents:[{ability:'punch',upgraded:false,count:1}]}};
const reward={...travel,phase:'reward',encounter:'watch',roads:[],revision:3,reward:{kind:'learn',offers:['punch','stance']}};
const root=path.join(__dirname,'../web');
let state=null,posts=[],beforeGuard=null,softlock=null,mockScores=[];
const server=http.createServer(async(req,res)=>{
    // The same CSP as the Go server, to catch blocked styles or scripts.
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; media-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    const pathname=new URL(req.url,'http://localhost').pathname;
    if(pathname.startsWith('/api/')){
        res.setHeader('Content-Type','application/json');
        if(pathname==='/api/action'){
            let raw='';for await(const chunk of req)raw+=chunk;
            const a=JSON.parse(raw);posts.push(a);
            if(softlock){
                if(a.type==='end_round'&&a.revision===98)state=structuredClone(softlock.roundTwo);
                else if(a.type==='play'&&a.revision===99&&a.card===2){
                    const f=state.combat,p=f.player,card=f.hand.find(c=>c.id===2),ability=softlock.catalog.abilities[card.ability];
                    state={...state,revision:100,combat:{...f,hand:f.hand.filter(c=>c.id!==2),player:{...p,energy:2,defense:ability.defense,immediate:ability.next,history:ability.next,played:[{card,cost:1}]}}};
                    if(state.mode==='tutorial')state.tutorialHint={title:'The first lesson',text:'Attack the exposed left and center.',action:{type:'play',card:5}};
                }else if(state.mode==='tutorial'&&a.type==='play'&&a.revision===100&&a.card===5){
                    const f=state.combat,p=f.player,card=f.hand.find(c=>c.id===5),ability=softlock.catalog.abilities[card.ability];
                    state={...state,revision:101,combat:{...f,hand:f.hand.filter(c=>c.id!==5),player:{...p,energy:0,attack:ability.attack,immediate:ability.next,history:p.history|ability.next,played:[...p.played,{card,cost:2}]}}};
                    state.tutorialHint={title:'The first lesson',text:'Check the predicted damage and end the round.',action:{type:'end_round'}};
                }else {res.writeHead(400);res.end(JSON.stringify({error:'Unexpected reported-save mock POST'}));return;}
            }
            else if(a.type==='new')state=travel;
            else if(a.type==='encounter')state=combat;
            else if(a.type==='end_round')state=reward;
            else if(a.type==='shop'&&a.choice==='item'&&a.item==='spare_boots'){
                state={...state,revision:state.revision+1,gold:state.gold-spareGear.price,inventory:[...state.inventory,spareGear.id],shop:{...state.shop,used:['item:'+spareGear.id]}};
            }else if(a.type==='equip'&&a.item==='spare_boots'){
                state={...state,revision:state.revision+1,equipped:{...state.equipped,boots:spareGear.id}};
            }
            else if(a.type==='play'&&state?.combat?.hand.some(c=>c.id===a.card&&c.ability==='guard')){
                beforeGuard=state;const f=state.combat,p=f.player;
                state={...state,revision:state.revision+1,combat:{...f,hand:f.hand.filter(c=>c.id!==a.card),player:{...p,energy:p.energy-guard.cost,defense:guard.defense,immediate:guard.next,history:p.history|guard.next,played:[{card:{id:a.card,ability:'guard'},cost:guard.cost}]}}};
            }else if(a.type==='undo'&&beforeGuard){state={...beforeGuard,revision:state.revision+1};beforeGuard=null;}
            else {res.writeHead(400);res.end(JSON.stringify({error:'Unexpected mock POST: '+raw}));return;}
        }
        res.end(JSON.stringify(pathname==='/api/catalog'?(softlock?.catalog||catalog):pathname==='/api/scores'?mockScores:state));return;
    }
    const name=pathname==='/'?'index.html':pathname.slice(1), file=path.join(root,name);
    if(!file.startsWith(root+'/')||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.webp':'image/webp','.html':'text/html','.mp3':'audio/mpeg','.ico':'image/x-icon','.png':'image/png'})[path.extname(file)]||'application/octet-stream');
    res.end(fs.readFileSync(file));
});
(async()=>{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.address().port;
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
    try {
        const context=await browser.newContext({locale:'en-US',viewport:{width:1440,height:850}});
        const page=await context.newPage(),errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy/.test(m.text()))errors.push(m.text());});
        const modal=page.locator('#tutorial-dialog'),title=page.locator('#tutorial-title'),focus=page.locator('.tutorial-focus');
        const ok=page.locator('#tutorial-ok'),skip=page.locator('#tutorial-skip');
        async function topic(expected){
            await modal.waitFor({state:'visible'});
            assert.equal(await title.textContent(),expected);
            assert.equal(await focus.count(),1,'one highlighted target');
            assert.equal(await page.locator('dialog[open]').count(),1,'one active modal');
            const b=await modal.boundingBox(),size=page.viewportSize();
            assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=size.width+1&&b.y+b.height<=size.height+1,JSON.stringify({expected,b,size}));
            const controls=await modal.locator('button').allTextContents();
            assert.deepEqual(controls,['OK','Skip tooltips']);
            assert.ok(await ok.isVisible()&&await skip.isVisible());
        }
        async function acknowledge(expected){await topic(expected);await ok.click();}
        async function none(){await modal.waitFor({state:'hidden'});assert.equal(await focus.count(),0);}
        const audioRequests=[];
        page.on('request',req=>{if(new URL(req.url()).pathname.startsWith('/music/'))audioRequests.push(new URL(req.url()).pathname);});
        // Stale tab selection after cookies are cleared must not create a
        // tutorial or show a return button when there is no tutorial save.
        await page.addInitScript(()=>{if(!sessionStorage.getItem('wf-journey-slot'))sessionStorage.setItem('wf-journey-slot','tutorial');});
        await page.goto(url);
        await page.locator('.home-screen').waitFor();
        assert.equal(await page.locator('[data-action="regular_journey"]').count(),0);
        assert.equal(await page.evaluate(()=>sessionStorage.getItem('wf-journey-slot')),'regular');
        await topic('Learn the Way');
        assert.equal(await focus.getAttribute('data-action'),'open_tutorial');
        assert.match(await page.locator('#tutorial-text').textContent(),/guided tutorial journey/);
        await ok.click();await none();
        assert.equal(await page.locator('#stats').isVisible(),false);
        await page.locator('.home-art').evaluate(img=>img.decode());
        assert.equal(posts.length,0);
        assert.equal(audioRequests.length,0,'no audio before consent');
        const musicToggle=page.locator('#music-toggle');
        assert.equal(await musicToggle.getAttribute('aria-pressed'),'false');
        await musicToggle.click();await page.waitForFunction(()=>WF_MUSIC.info().playing==='title');
        assert.deepEqual(audioRequests,['/music/title.mp3']);
        await page.locator('[data-view="about"]').click();
        await page.locator('#music-volume').focus();await page.locator('#music-volume').press('ArrowRight');
        assert.equal(await page.locator('#music-volume-value').textContent(),'36%');
        await page.locator('[data-view="home"]').click();await page.locator('.home-screen').waitFor();
        assert.equal(audioRequests.length,1,'reference view did not restart the title track');
        await musicToggle.click();
        assert.equal(await musicToggle.getAttribute('aria-pressed'),'false');
        assert.equal(posts.length,0,'music is a local preference');
        // Locale switches are immediately visible, survive a reload and never post a game action.
        const languages=page.locator('#language-select');
        async function verifyFlag(tab,code){
            const trigger=tab.locator('#language-toggle');
            assert(await trigger.isVisible());
            assert.equal(await trigger.getAttribute('aria-expanded'),'false');
            assert.equal(await trigger.textContent(),'','closed button has no language-name text');
            assert.equal(await tab.locator('#language-select').inputValue(),code);
            assert.equal(await tab.locator('#language-select').isVisible(),false);
            const icon=await trigger.locator('img').evaluate(async img=>{
                await img.decode();return {src:img.src,width:img.naturalWidth,height:img.naturalHeight};
            });
            assert(icon.src.endsWith('/language-'+code.toLowerCase()+'.webp'),icon.src);
            assert(icon.width>0&&icon.height>0);
        }
        async function chooseLanguage(tab,code){
            await tab.locator('#language-toggle').click();
            const menu=tab.locator('#language-menu');
            assert(await menu.isVisible());
            await menu.locator('[data-language="'+code+'"]').click();
            await verifyFlag(tab,code);
        }
        await verifyFlag(page,'en');
        const languageToggle=page.locator('#language-toggle'),languageMenu=page.locator('#language-menu');
        await languageToggle.focus();await languageToggle.press('ArrowDown');
        assert.equal(await languageToggle.getAttribute('aria-expanded'),'true');
        assert.equal(await page.locator(':focus').getAttribute('data-language'),'en');
        const options=await languageMenu.locator('[role="option"]').evaluateAll(async items=>Promise.all(items.map(async b=>{
            const img=b.querySelector('img');await img.decode();
            return [b.dataset.language,b.textContent,img.src.split('/').pop(),b.getAttribute('aria-selected')];
        })));
        assert.deepEqual(options,[
            ['en','English'],['zh-CN','简体中文'],['ja','日本語'],['ko','한국어'],['es','Español'],
            ['de','Deutsch'],['it','Italiano'],['nb','Norsk (bokmål)'],['fr','Français']
        ].map(([code,name])=>[code,name,'language-'+code.toLowerCase()+'.webp',String(code==='en')]));
        await page.keyboard.press('End');
        assert.equal(await page.locator(':focus').getAttribute('data-language'),'fr');
        await page.keyboard.press('Escape');
        assert.equal(await languageToggle.getAttribute('aria-expanded'),'false');
        assert.equal(await page.locator(':focus').getAttribute('id'),'language-toggle');
        await languageToggle.click();
        await page.locator('#game-title').click();
        assert.equal(await languageToggle.getAttribute('aria-expanded'),'false');
        await languageToggle.press('ArrowDown');
        await page.keyboard.press('Home');
        await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await verifyFlag(page,'ja');
        assert.equal(await page.locator('[data-view="game"]').textContent(),'旅路');
        assert.equal(await page.locator('html').getAttribute('lang'),'ja');
        await verifyFlag(page,'ja');
        await page.reload();
        await page.locator('[data-action="new"]').waitFor();
        assert.equal(await languages.inputValue(),'ja');
        await verifyFlag(page,'ja');
        await chooseLanguage(page,'nb');
        assert.equal(await page.locator('[data-view="game"]').textContent(),'Reise');
        await chooseLanguage(page,'fr');
        assert.equal(await page.locator('#game-title').textContent(),'Le Poing errant');
        assert.equal(await page.locator('[data-view="game"]').textContent(),'Voyage');
        assert.equal(await page.locator('html').getAttribute('lang'),'fr');
        await chooseLanguage(page,'en');
        mockScores=[{id:'old-score',ranked:false,initials:'OLD',score:42,outcome:'Defeat'}];
        await page.locator('[data-view="scores"]').click();
        await page.getByText('Journeys recorded under earlier scoring or security rules. These do not count toward the ranked list.',{exact:true}).waitFor();
        await chooseLanguage(page,'nb');
        await page.getByText('Reiser registrert under tidligere poeng- eller sikkerhetsregler. Disse teller ikke på den rangerte topplisten.',{exact:true}).waitFor();
        await chooseLanguage(page,'en');
        await page.locator('[data-view="home"]').click();
        mockScores=[];
        assert.equal(posts.length,0);
        assert.equal((await context.cookies()).find(c=>c.name==='wf_tutorial').value,'v1.learn-the-way');
        // First hint is not repeated when the page is reloaded or a new tab opens.
        await page.reload();await page.locator('[data-action="new"]').waitFor();await none();
        const tab=await context.newPage();await tab.goto(url);await tab.locator('[data-action="new"]').waitFor();
        assert.equal(await tab.locator('#tutorial-dialog[open]').count(),0);await tab.close();
        await page.locator('[data-action="new"]').click();
        for(const name of ['Begin your journey','Your resources','Choose your road','Duels','Forced challenge'])await acknowledge(name);
        await none();assert.equal(posts.length,1);
        await page.locator('[data-action="encounter"][data-encounter="watch"]').click();
        for(const name of ['Read your opponent','Read a technique','Zone abbreviations','Gear armor','Preview synergies','Manage energy','Draw and discard piles','Combat stances','Plan, undo, then resolve'])await acknowledge(name);
        await none();assert.equal(posts.length,2);
        await chooseLanguage(page,'es');
        assert.equal(await page.locator('[data-view="game"]').textContent(),'Viaje');
        assert.match(await page.locator('.hand').textContent(),/Puñetazo directo/);
        assert.equal(posts.length,2);
        await chooseLanguage(page,'en');
        assert.match(await page.locator('.hand').textContent(),/Straight Punch/);
        // Desktop hover (and keyboard focus) preview the next cost without posting or playing.
        const sourceCard=page.locator('[data-hand-card="1"]'),targetCard=page.locator('[data-hand-card="2"]');
        await sourceCard.locator('h3').hover();
        assert.equal(await targetCard.locator('.preview-cost').textContent(),'2 → 1');
        assert.match(await page.locator('#synergy-preview-popup').textContent(),/If you play Straight Punch/);
        assert.ok(await page.locator('#synergy-preview-popup').isVisible());
        assert.equal(await targetCard.locator('.preview-gain').count(),1);
        assert.equal(await targetCard.locator('.cost').textContent(),'2');
        assert.equal(await targetCard.locator('[data-action="play"]').textContent(),'Play · 2E');
        await page.locator('.hand-heading').hover();
        assert.equal(await page.locator('.preview-source').count(),0);
        assert.equal(await page.locator('#synergy-preview-popup').isVisible(),false);
        await sourceCard.focus();await page.keyboard.press('Escape');
        assert.equal(await page.locator('.preview-source').count(),0);
        assert.equal(posts.length,2);
        // Persistent help is available even for empty grids; piles do not post actions.
        const immediate=page.locator('.combat-overview [data-grid-help="immediate"]');
        assert.equal(await immediate.getAttribute('data-grid-active'),null);
        await immediate.hover();await page.locator('#combat-grid-tooltip').waitFor({state:'visible'});
        assert.match(await page.locator('#combat-grid-tooltip').textContent(),/very next technique/);
        await immediate.click();await page.locator('#hint-dialog[open]').waitFor();await page.locator('#hint-close').click();
        await page.locator('[data-pile="draw"]').click();await page.locator('#dialog[open]').waitFor();
        assert.equal(await page.locator('.pile-entry').count(),2);
        assert.match(await page.locator('#dialog-content').textContent(),/random display order/);
        await page.locator('.pile-entry summary').first().click();assert.equal(await page.locator('.pile-entry[open] .ability').isVisible(),true);
        await page.locator('#cancel-dialog').click();
        await page.locator('[data-pile="discard"]').click();await page.locator('#dialog[open]').waitFor();
        assert.equal(await page.locator('.pile-entry').count(),1);await page.locator('#cancel-dialog').click();
        assert.equal(posts.length,2);
        // Tutorial doesn't interfere with the existing technique Info dialog.
        await page.locator('[data-action="card_details"]').first().click();
        await page.locator('#dialog[open]').waitFor();
        const preview=page.locator('#dialog .upgrade-preview-trigger');
        const changed=page.locator('#dialog .upgrade-change').first();
        assert.equal(await changed.locator('.upgrade-after').isVisible(),false);
        await preview.hover();
        assert.equal(await changed.locator('.upgrade-after').isVisible(),true);
        assert.equal(await changed.locator('.upgrade-before').isVisible(),false);
        await page.locator('#dialog .ability h3').hover();
        assert.equal(await changed.locator('.upgrade-after').isVisible(),false);
        await page.keyboard.press('Escape');await none();
        await page.locator('[data-view="home"]').click();
        await page.locator('.home-screen').waitFor();await none();assert.equal(posts.length,2);
        await page.locator('[data-action="new_prompt"]').click();await page.locator('#dialog[open]').waitFor();
        await page.locator('#cancel-dialog').click();assert.equal(posts.length,2);
        await page.locator('[data-action="resume_journey"]').click();await page.locator('.combat-screen').waitFor();assert.equal(posts.length,2);
        await page.reload();await page.locator('[data-action="resume_journey"]').click();await page.locator('.combat-screen').waitFor();await none();
        await page.locator('[data-action="end_round"]').click();
        await acknowledge('Learn a technique');await none();assert.equal(posts.length,3);
        await page.locator('[data-view="deck"]').click();
        await topic('Review your deck');await skip.click();await none();
        assert.equal((await context.cookies()).find(c=>c.name==='wf_tutorial').value,'v1.skip');
        // Reset changes only tooltip preferences and stays on About.
        await page.reload();
        await page.locator('[data-action="resume_journey"]').waitFor();
        await page.locator('[data-view="about"]').click();
        await page.locator('[data-action="reset_tooltips"]').click();
        await page.locator('#tooltip-reset-status').waitFor();assert.equal(await page.locator('.about').count(),1);await none();
        await page.locator('[data-view="home"]').click();await page.locator('.home-screen').waitFor();await topic('Learn the Way');
        await skip.click();await none();assert.equal(posts.length,3);
        await page.reload();await page.locator('[data-action="resume_journey"]').click();await page.locator('.collection').waitFor();await none();
        await page.locator('[data-view="gear"]').click();await page.locator('.gear-slots').waitFor();await none();
        await page.locator('[data-view="about"]').click();await page.locator('[data-action="reset_tooltips"]').click();
        await page.locator('#tooltip-reset-status').waitFor();await none();
        await page.locator('[data-view="game"]').click();
        await acknowledge('Your resources');await topic('Learn a technique');assert.equal(posts.length,3);
        // Unacknowledged hints resume after reload; once acknowledged they stay done.
        await page.reload();await acknowledge('Learn the Way');await page.locator('[data-action="resume_journey"]').click();await acknowledge('Learn a technique');await none();
        await page.locator('[data-view="gear"]').click();await acknowledge('Wear your equipment');await none();
        // Responsive position, keyboard dismissal, and reset during combat.
        state=combat;
        await page.setViewportSize({width:375,height:667});await page.reload();await page.locator('[data-action="resume_journey"]').click();
        await topic('Read your opponent');
        await page.setViewportSize({width:320,height:568});await topic('Read your opponent');
        if(process.env.TUTORIAL_SCREENSHOT)await page.screenshot({path:process.env.TUTORIAL_SCREENSHOT});
        await page.keyboard.press('Escape');await none();
        await page.locator('#menu-toggle').click();
        await page.locator('[data-view="about"]').click();await page.locator('[data-action="reset_tooltips"]').click();
        await page.locator('#tooltip-reset-status').waitFor();await none();
        await page.locator('[data-view="game"]').click();
        for(const name of ['Your resources','Read your opponent','Read a technique','Zone abbreviations','Gear armor','Preview synergies','Manage energy','Draw and discard piles','Combat stances','Plan, undo, then resolve'])await acknowledge(name);
        await none();assert.equal(posts.length,3);
        // Cookie-blocked browsers can still dismiss and skip within one page.
        const blocked=await browser.newContext({locale:'en-US'});
        await blocked.addInitScript(()=>Object.defineProperty(document,'cookie',{get(){throw Error('blocked');},set(){throw Error('blocked');}}));
        const blockedPage=await blocked.newPage();await blockedPage.goto(url);await blockedPage.locator('#tutorial-ok').click();await blockedPage.locator('[data-action="resume_journey"]').click();
        await blockedPage.locator('#tutorial-ok').click();await blockedPage.locator('#tutorial-skip').click();
        await blockedPage.locator('#tutorial-dialog').waitFor({state:'hidden'});
        await blockedPage.locator('[data-view="gear"]').click();
        assert.equal(await blockedPage.locator('#tutorial-dialog[open]').count(),0);
        // Phone portrait geometry, real touch interactions, rotation and persistence.
        // Give the hand six cards so browsing must scroll horizontally at phone widths.
        const six=Array.from({length:6},(_,i)=>({id:i+1,ability:i===0?'guard':i===1?'stance':'punch'}));
        state={...combat,deck:six,combat:{...combat.combat,hand:six,roundHealing:1}};
        const phone=await browser.newContext({locale:'en-US',isMobile:true,hasTouch:true,colorScheme:'dark',viewport:{width:390,height:844}});
        await phone.addCookies([{name:'wf_tutorial',value:'v1.skip',url}]);
        const mobile=await phone.newPage();
        mobile.on('pageerror',e=>errors.push(e.message));
        // OS dark preference must not override the game's default light mode.
        // Where Chromium supports it, exercise browser auto-darkening as well.
        const cdp=await phone.newCDPSession(mobile);
        try{await cdp.send('Emulation.setAutoDarkModeOverride',{enabled:true});}
        catch(e){console.warn('Auto-dark emulation unavailable:',e.message);}
        await mobile.goto(url);
        await mobile.locator('.home-screen').waitFor();
        assert.equal(await mobile.locator('#menu-toggle').getAttribute('aria-expanded'),'false');
        assert.equal(await mobile.locator('#language-toggle').isVisible(),true);
        await verifyFlag(mobile,'en');
        await mobile.locator('[data-action="resume_journey"]').tap();
        await mobile.locator('.combat-screen').waitFor();
        const menu=mobile.locator('#menu-toggle'),layout=mobile.locator('#layout-select');
        const details=mobile.locator('#combat-detail-toggle'),hand=mobile.locator('.combat-screen .hand');
        assert.equal(await mobile.locator('html').getAttribute('data-layout'),'portrait');
        assert.equal(await menu.getAttribute('aria-expanded'),'false');
        assert.equal(await layout.isVisible(),false);
        assert.equal(await mobile.locator('#language-toggle').isVisible(),false);
        assert.equal(await mobile.locator('[data-view="gear"]').isVisible(),true);
        assert.equal(await mobile.locator('[data-view="deck"]').isVisible(),false);
        // Real touch: tap the card body to preview, tap again to dismiss.
        const touchSource=hand.locator('[data-hand-card="1"]'),touchTarget=hand.locator('[data-hand-card="2"]');
        const beforePreviewPosts=posts.length;
        await touchSource.locator('h3').tap();
        assert.equal(await touchTarget.locator('.preview-cost').textContent(),'2 → 1');
        assert.equal(await hand.locator('.preview-benefit').count(),5);
        assert.ok(await mobile.locator('#synergy-preview-popup').isVisible());
        const bubble=await mobile.locator('#synergy-preview-popup').boundingBox();
        assert.ok(bubble.x>=0&&bubble.x+bubble.width<=390&&bubble.y>=0&&bubble.y+bubble.height<=844);

        assert.equal(await touchTarget.locator('.cost').textContent(),'2');
        await touchSource.locator('h3').tap();
        assert.equal(await hand.locator('.preview-source').count(),0);
        await touchSource.locator('h3').tap();
        await touchTarget.locator('h3').tap();
        assert.equal(await touchTarget.evaluate(el=>el.classList.contains('preview-source')),true);
        await mobile.locator('.hand-heading').tap();
        assert.equal(await hand.locator('.preview-source').count(),0);
        assert.equal(posts.length,beforePreviewPosts);

        for(const width of [320,375,390,430]){
            await mobile.setViewportSize({width,height:800});
            assert.equal(await mobile.locator('html').getAttribute('data-layout'),'portrait');
            const grids=await mobile.locator('.combat-plan .matrix').evaluateAll(xs=>xs.map(e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width};}));
            assert.equal(grids.length,4);assert.ok(grids.every(g=>g.y===grids[0].y&&g.w>=58));
            assert.ok(grids.every((g,i)=>i===0||grids[i-1].x+grids[i-1].w<=g.x+1));
            assert.equal(await mobile.locator('.combat-overview').isVisible(),false);
            assert.deepEqual(await mobile.locator('.combat-round-bonuses .gear-value').allTextContents(),['+6','+1','+3']);
            assert.equal(await mobile.locator('.combat-round-bonuses .gear-bonus:visible').count(),3);
            assert.equal(await mobile.locator('.energy-status .pip:visible').count(),5);
            const fits=await mobile.locator('.combat-round-bonuses .gear-bonus').evaluateAll(xs=>xs.every(e=>{
                const b=e.getBoundingClientRect(),v=e.querySelector('.gear-value').getBoundingClientRect(),g=e.querySelector('.gear-glyph').getBoundingClientRect();
                return b.left>=0&&b.right<=innerWidth+1&&Math.abs((v.top+v.bottom)-(g.top+g.bottom))<3;
            }));
            assert.ok(fits,'round bonus numbers and icons fit at '+width);
            assert.ok(await hand.evaluate(e=>e.scrollWidth>e.clientWidth));
            assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal page overflow at '+width);
            assert.ok(await mobile.locator('.combat-card').first().evaluate(e=>e.getBoundingClientRect().width>=154));
            assert.equal(await mobile.locator('[data-action="end_round"]').evaluate(e=>getComputedStyle(e).minHeight),'44px');
        }
        assert.equal(await mobile.locator('.combat-extra:visible').count(),0);
        const beforeRoundHelp=posts.length;
        await mobile.locator('.combat-round-bonuses [data-gear-icon="regeneration"]').tap();
        await mobile.locator('#hint-dialog[open]').waitFor();
        assert.match(await mobile.locator('#hint-content').textContent(),/Next round: 5/);
        await mobile.locator('#hint-close').tap();
        assert.equal(posts.length,beforeRoundHelp);
        await details.tap();assert.equal(await details.getAttribute('aria-expanded'),'true');
        assert.equal(await mobile.locator('.combat-overview').isVisible(),true);
        assert.equal(await mobile.locator('.combat-overview [data-grid-help="history"]').count(),0);
        await mobile.locator('.combat-overview [data-grid-help="immediate"]').tap();
        await mobile.locator('#hint-dialog[open]').waitFor();
        assert.match(await mobile.locator('#hint-content').textContent(),/discounts the very next technique/);
        await mobile.locator('#hint-close').tap();

        assert.ok(await mobile.locator('.combat-extra:visible').count()>=3);
        await details.tap();assert.equal(await mobile.locator('.combat-extra:visible').count(),0);
        // Short portrait viewport: after scrolling down to the hand, the four
        // maps remain completely in the viewport and the round toolbar is visible.
        await mobile.setViewportSize({width:375,height:600});
        await mobile.evaluate(()=>{
            const plan=document.querySelector('.combat-plan'),hand=document.querySelector('.hand');
            window.scrollTo(0,window.scrollY+hand.getBoundingClientRect().top-plan.getBoundingClientRect().height-8);
        });
        const sticky=await mobile.locator('.combat-plan').boundingBox();
        const bar=await mobile.locator('.combat-toolbar').boundingBox();
        assert.ok(sticky.y>=-1&&sticky.y+sticky.height<=600,'combat plan stays visible');
        assert.ok(bar.y>=0&&bar.y+bar.height<=601,'round controls stay visible');
        assert.ok(sticky.y+sticky.height<bar.y,'sticky controls do not overlap');
        await hand.evaluate(e=>{e.scrollLeft=e.scrollWidth;});
        await hand.locator('[data-action="card_details"]').last().tap();
        await mobile.locator('#dialog[open]').waitFor();await mobile.locator('#cancel-dialog').tap();
        await mobile.locator('#stats .illustrated-stat').first().tap();
        await mobile.locator('#hint-dialog[open]').waitFor();
        assert.equal(await mobile.locator('#hint-content').textContent(),'Vitality/Health');
        await mobile.locator('#hint-close').tap();
        await mobile.locator('.combat-plan [data-grid-help="active"]').tap();
        await mobile.locator('#hint-dialog[open]').waitFor();
        assert.match(await mobile.locator('#hint-content').textContent(),/Combined active discounts/);
        await mobile.locator('#hint-close').tap();
        await mobile.locator('[data-pile="draw"]').tap();
        await mobile.locator('#dialog[open]').waitFor();
        assert.equal(await mobile.locator('.pile-entry').count(),2);
        await mobile.locator('#cancel-dialog').tap();
        assert.ok(await mobile.locator('.combat-screen').evaluate(e=>e.lastElementChild.classList.contains('combat-toolbar')));
        if(process.env.PORTRAIT_SCREENSHOT)await mobile.screenshot({path:process.env.PORTRAIT_SCREENSHOT,fullPage:true});
        await mobile.setViewportSize({width:844,height:390});
        assert.equal(await mobile.locator('html').getAttribute('data-layout'),'standard');
        assert.equal(await layout.isVisible(),true);
        await layout.selectOption('portrait');
        assert.equal(await mobile.locator('html').getAttribute('data-layout'),'portrait');
        await mobile.setViewportSize({width:390,height:844});await mobile.reload();
        await mobile.locator('[data-action="resume_journey"]').tap();
        await menu.tap();assert.equal(await layout.inputValue(),'portrait');
        await layout.selectOption('standard');
        assert.equal(await mobile.locator('html').getAttribute('data-layout'),'standard');
        await layout.selectOption('auto');
        assert.equal(await mobile.locator('html').getAttribute('data-layout'),'portrait');
        if(await menu.getAttribute('aria-expanded')==='false')await menu.tap();
        for(const code of ['fr','de','zh-CN','ja','ko','es','it','nb','en']){
            await chooseLanguage(mobile,code);
            await verifyFlag(mobile,code);
            assert.equal(await mobile.locator('html').getAttribute('data-layout'),'portrait');
            assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal page overflow in '+code);
        }
        await mobile.locator('[data-view="deck"]').tap();
        assert.equal(await menu.getAttribute('aria-expanded'),'false');
        const firstTwo=await mobile.locator('.collection>.ability').evaluateAll(xs=>xs.slice(0,2).map(e=>e.getBoundingClientRect().y));
        assert.equal(firstTwo[0],firstTwo[1]);
        async function checkPalette(mode,foreground,background){
            const palette=await mobile.evaluate(()=>{
                const root=document.documentElement,css=getComputedStyle(root);
                const cell=document.querySelector('.collection>.ability .cell.def');
                const style=getComputedStyle(cell);
                return {theme:root.dataset.theme,scheme:css.colorScheme,
                    meta:document.querySelector('meta[name="color-scheme"]').content,
                    art:css.getPropertyValue('--art-filter').trim(),
                    color:style.color,bg:style.backgroundColor};
            });
            assert.equal(palette.theme,mode);
            assert.equal(palette.meta,'only '+mode);
            assert.deepEqual(palette.scheme.split(/\s+/).sort(),[mode,'only'].sort());
            assert.equal(palette.art,mode==='light'?'none':'invert(1)');
            assert.equal(palette.color,foreground);
            assert.equal(palette.bg,background);
        }
        await checkPalette('light','rgb(22, 71, 96)','rgb(195, 217, 230)');
        const deckPreview=mobile.locator('.collection>.ability').first();
        const upgradeToggle=deckPreview.locator('.upgrade-preview-trigger');
        const upgradeAfter=deckPreview.locator('.upgrade-change .upgrade-after').first();
        assert.equal(await upgradeAfter.isVisible(),false);
        await upgradeToggle.tap();
        assert.equal(await upgradeAfter.isVisible(),true);
        assert.equal(await upgradeToggle.getAttribute('aria-pressed'),'true');
        await upgradeToggle.tap();
        assert.equal(await upgradeAfter.isVisible(),false);
        assert.equal(await upgradeToggle.getAttribute('aria-pressed'),'false');
        assert.equal(await mobile.locator('[data-view="gear"]').isVisible(),true);
        assert.equal(await mobile.locator('[data-view="deck"]').isVisible(),true);
        if(process.env.LIGHT_THEME_SCREENSHOT)await mobile.screenshot({path:process.env.LIGHT_THEME_SCREENSHOT});
        await menu.tap();await mobile.locator('#theme-toggle').tap();
        await checkPalette('dark','rgb(224, 244, 255)','rgb(40, 70, 84)');
        if(process.env.DARK_THEME_SCREENSHOT)await mobile.screenshot({path:process.env.DARK_THEME_SCREENSHOT});
        if(await menu.getAttribute('aria-expanded')==='false')await menu.tap();
        await mobile.locator('#theme-toggle').tap();
        await checkPalette('light','rgb(22, 71, 96)','rgb(195, 217, 230)');
        if(await menu.getAttribute('aria-expanded')==='true')await menu.tap();
        await mobile.locator('[data-view="gear"]').tap();
        assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        state=travel;await mobile.reload();await mobile.locator('[data-action="resume_journey"]').tap();
        const roads=await mobile.locator('.roads>.road').evaluateAll(xs=>xs.map(e=>e.getBoundingClientRect().x));
        assert.ok(roads.length>1&&roads.every(x=>x===roads[0]));
        assert.equal(posts.length,3,'layout, touch hints, scrolling, reference views and rotation never post actions');
        state={...combat,deck:six,combat:{...combat.combat,hand:six}};
        await mobile.reload();await mobile.locator('[data-action="resume_journey"]').tap();
        const incoming=mobile.locator('.combat-plan .matrix[aria-label="Incoming damage grid"] .cell').nth(4);
        const activeSynergy=mobile.locator('.combat-plan .matrix[aria-label="Active synergy grid"] .cell').nth(4);
        await incoming.waitFor();assert.equal(await incoming.textContent(),'5');
        await mobile.locator('.hand [data-action="play"][data-card="1"]').tap();
        await mobile.waitForFunction(()=>document.querySelector('.combat-plan [aria-label="Incoming damage grid"] .cell:nth-child(5)').textContent==='·');
        assert.equal(await activeSynergy.textContent(),'●');
        await mobile.locator('[data-action="undo"]').tap();
        await mobile.waitForFunction(()=>document.querySelector('.combat-plan [aria-label="Incoming damage grid"] .cell:nth-child(5)').textContent==='5');
        assert.equal(await activeSynergy.textContent(),'·');assert.equal(posts.length,5,'one play and one undo');
        await phone.close();
        // New topics remain compatible with old cookies. The leave reminder is
        // independent of ownership; refinement appears only at a suitable shop.
        const shopping=await browser.newContext({locale:'en-US',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
        await shopping.addCookies([{name:'wf_tutorial',value:'v1.resources.shop',url}]);
        const shopper=await shopping.newPage();
        shopper.on('pageerror',e=>errors.push(e.message));
        state={...travel,phase:'shop',encounter:'shop',shop:{profile:'roadside',item:'',offers:[],used:[]}};
        async function visitShop(){
            await shopper.goto(url);
            // Existing progress cookies do not suppress the new Home hint.
            const seen=(await shopping.cookies()).find(c=>c.name==='wf_tutorial')?.value||'';
            if(!seen.includes('learn-the-way')&&!seen.includes('skip')){
                await shopper.locator('#tutorial-dialog').waitFor({state:'visible'});
                assert.equal(await shopper.locator('#tutorial-title').textContent(),'Learn the Way');
                assert.equal(await shopper.locator('[data-action="open_tutorial"].tutorial-focus').count(),1);
                const b=await shopper.locator('#tutorial-dialog').boundingBox(),v=shopper.viewportSize();
                assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=v.width+1&&b.y+b.height<=v.height+1);
                await shopper.locator('#tutorial-ok').tap();
            }
            await shopper.locator('[data-action="resume_journey"]').tap();
            await shopper.locator('.services').waitFor();
        }
        async function shopHint(title,selector){
            const modal=shopper.locator('#tutorial-dialog');
            await modal.waitFor({state:'visible'});
            assert.equal(await shopper.locator('#tutorial-title').textContent(),title);
            assert.equal(await shopper.locator(selector+'.tutorial-focus').count(),1);
            await shopper.locator('#tutorial-ok').tap();
            await modal.waitFor({state:'hidden'});
        }
        await visitShop();
        assert.equal(await shopper.locator('[data-tutorial-refine]').count(),0);
        await shopHint('Continue your journey','[data-action="shop"][data-choice="leave"]');
        state={...state,gold:0,shop:{...state.shop,profile:'town'}};
        await visitShop();
        await shopHint('Upgrade your armor','[data-tutorial-refine]');
        assert.equal(await shopper.locator('[data-tutorial-refine]').isDisabled(),true);
        await visitShop();
        assert.equal(await shopper.locator('#tutorial-dialog[open]').count(),0);
        assert.equal(posts.length,5,'new tutorial hints do not post actions');
        // Buy a second item in the occupied boots slot. The acquisition hint
        // appears immediately, pointing at Equipment; rotation reanchors it.
        state={...state,gold:10,shop:{...state.shop,profile:'roadside',item:spareGear.id,used:[]}};
        await visitShop();
        assert.equal(await shopper.locator('#tutorial-dialog[open]').count(),0);
        await shopper.locator('[data-action="shop"][data-choice="item"][data-item="spare_boots"]').tap();
        await shopper.locator('#tutorial-dialog[open]').waitFor();
        assert.equal(await shopper.locator('#tutorial-title').textContent(),'Equipment not automatically equipped');
        assert.equal(await shopper.locator('#main-nav [data-view="gear"].tutorial-focus').count(),1);
        await shopper.setViewportSize({width:844,height:390});
        await shopper.locator('#main-nav [data-view="gear"].tutorial-focus').waitFor();
        await shopper.setViewportSize({width:390,height:844});
        await shopper.locator('#main-nav [data-view="gear"].tutorial-focus').waitFor();
        await shopHint('Equipment not automatically equipped','#main-nav [data-view="gear"]');
        assert.equal(posts.length,6,'the acquisition hint does not post an action');
        await shopper.locator('[data-view="gear"]').tap();
        await shopper.locator('#tutorial-dialog[open]').waitFor();
        assert.equal(await shopper.locator('#tutorial-title').textContent(),'Wear your equipment');
        await shopper.locator('#tutorial-ok').tap();
        await shopHint('Equip your new armor','[data-action="equip"][data-item="spare_boots"]');
        await shopper.locator('[data-action="equip"][data-item="spare_boots"]').tap();
        await shopper.locator('.gear-slot .gear-card h3').filter({hasText:'Pilgrim Boots'}).waitFor();
        assert.equal(posts.length,7,'only purchase and explicit equip post actions');
        await visitShop();
        assert.equal(await shopper.locator('#tutorial-dialog[open]').count(),0,'both topics are remembered after the swap and reload');
        // Icon and sign stay together at the narrowest ordinary phone width.
        // Tapping a symbol explains it without posting a game action.
        const bonusRow=shopper.locator('.gear-card .gear-bonuses').first();
        const energyIcon=bonusRow.locator('[data-gear-icon="energy"]');
        await energyIcon.waitFor();
        assert.match(await energyIcon.getAttribute('title'),/^\+1 max energy: /);
        await energyIcon.tap();
        await shopper.locator('#hint-dialog[open]').waitFor();
        assert.match(await shopper.locator('#hint-content').textContent(),/^\+1 max energy: /);
        await shopper.locator('#hint-close').tap();
        await shopper.setViewportSize({width:320,height:640});
        assert.equal(await bonusRow.evaluate(row=>{
            const bounds=row.getBoundingClientRect();
            return getComputedStyle(row).flexWrap==='wrap'&&Array.from(row.children).every(token=>{
                const r=token.getBoundingClientRect(),g=token.querySelector('.gear-glyph').getBoundingClientRect(),n=token.querySelector('.gear-value')?.getBoundingClientRect();
                return r.left>=bounds.left-1&&r.right<=bounds.right+1&&(!n||Math.min(n.bottom,g.bottom)>Math.max(n.top,g.top));
            });
        }),true);
        assert.equal(posts.length,7,'equipment icon help is read-only');
        await shopping.close();
        // Only the first filled symbol in each individual grid invokes a tutorial.
        const learning=await browser.newContext({locale:'en-US',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
        await learning.addCookies([{name:'wf_tutorial',value:'v1.learn-the-way.resources.fight-duel.enemy.card.zones.synergy-preview.energy.piles.stance.resolve.grid-armor',url}]);
        const learner=await learning.newPage();learner.on('pageerror',e=>errors.push(e.message));
        const lModal=learner.locator('#tutorial-dialog'),lTitle=learner.locator('#tutorial-title');
        async function gridTopic(title,key){
            await lModal.waitFor({state:'visible'});
            assert.equal(await lTitle.textContent(),title);
            assert.equal(await learner.locator('[data-grid-help="'+key+'"][data-grid-active].tutorial-focus').count(),1);
            assert.equal(await learner.locator('#combat-detail-toggle').getAttribute('aria-expanded'),'true');
            await learner.locator('#tutorial-ok').tap();
        }
        state={...combat,combat:{...combat.combat,hand:[{id:3,ability:'guard'},{id:1,ability:'punch'}]}};
        await learner.goto(url);await learner.locator('[data-action="resume_journey"]').tap();
        await learner.locator('.hand').waitFor();assert.equal(await lModal.isVisible(),false);
        await learner.locator('[data-action="play"][data-card="3"]').tap();
        await gridTopic('Immediate','immediate');
        assert.equal(await learner.locator('[data-grid-help="history"]').count(),0);
        await lModal.waitFor({state:'hidden'});
        assert.equal(await learner.locator('#combat-detail-toggle').getAttribute('aria-expanded'),'false');
        await learner.locator('[data-action="undo"]').tap();
        await learner.locator('[data-action="play"][data-card="3"]').tap();
        await learner.locator('[data-action="undo"]:enabled').waitFor();
        assert.equal(await lModal.isVisible(),false);
        state={...state,combat:{...state.combat,stances:[{id:2,ability:'stance'}],player:{...state.combat.player,persistent:8,stanceSynergy:2,stanceAttack:4,stanceDefense:2}}};
        await learner.reload();await learner.locator('[data-action="resume_journey"]').tap();
        await gridTopic('All round','round');await gridTopic('Combat synergy','combat');await gridTopic('Attack bonus','attack-bonus');await gridTopic('Defense bonus','defense-bonus');
        await lModal.waitFor({state:'hidden'});
        assert.equal(await learner.locator('#combat-detail-toggle').getAttribute('aria-expanded'),'false');
        // Acquire a history-based card without drawing it.
        const historyCard={id:4,ability:'history_test'};
        state={...state,deck:[...state.deck,historyCard]};
        await learner.reload();await learner.locator('[data-action="resume_journey"]').tap();
        assert.equal(await learner.locator('[data-grid-help="history"]').count(),0);
        // Draw it when history is empty. Card tutorial precedes the grid.
        state={...state,combat:{...state.combat,hand:[...state.combat.hand,historyCard],player:{...state.combat.player,history:0}}};
        await learner.reload();await learner.locator('[data-action="resume_journey"]').tap();
        await lModal.waitFor({state:'visible'});
        assert.equal(await lTitle.textContent(),'Using synergy history');
        assert.equal(await learner.locator('[data-tutorial-history].tutorial-focus').count(),1);
        await learner.locator('#tutorial-ok').tap();
        await lModal.waitFor({state:'visible'});
        assert.equal(await lTitle.textContent(),'History only');
        assert.equal(await learner.locator('[data-grid-help="history"]:not([data-grid-active]).tutorial-focus').count(),1);
        assert.equal(await learner.locator('#combat-detail-toggle').getAttribute('aria-expanded'),'true');
        await learner.locator('#tutorial-ok').tap();
        await lModal.waitFor({state:'hidden'});
        assert.equal(await learner.locator('#combat-detail-toggle').getAttribute('aria-expanded'),'false');
        state={...state,combat:{...state.combat,hand:state.combat.hand.filter(c=>c.id!==historyCard.id)}};
        await learner.reload();await learner.locator('[data-action="resume_journey"]').tap();
        assert.equal(await learner.locator('[data-grid-help="history"]').count(),1);
        assert.equal(await lModal.isVisible(),false);
        await learning.close();
        // Reported round-two save: actual DOM rendering and button presses
        // in both layouts, using a real catalogue and a local mock API.
        softlock=require('./softlock-fixtures').fixture();
        for(const viewport of [{width:1440,height:850},{width:390,height:844}]){
            state=structuredClone(softlock.roundOne);
            const saved=await browser.newContext({locale:'en-US',viewport,hasTouch:viewport.width<500,isMobile:viewport.width<500});
            try{
                await saved.addCookies([{name:'wf_tutorial',value:'v1.skip',url}]);
                const player=await saved.newPage();player.on('pageerror',e=>errors.push(e.message));
                const before=posts.length;
                await player.goto(url);
                await player.locator('[data-action="resume_journey"]').click();
                await player.locator('[data-action="end_round"]').click();
                const legal=player.locator('.hand [data-action="play"]:enabled');
                await player.waitForFunction(()=>document.querySelectorAll('.hand [data-action="play"]:enabled').length===6);
                assert.equal(await legal.count(),6);
                await player.reload();
                await player.locator('[data-action="resume_journey"]').click();
                await player.locator('[data-action="play"][data-card="2"]').click();
                await player.waitForFunction(()=>!document.querySelector('.hand [data-action="play"][data-card="2"]'));
                assert.deepEqual(posts.slice(before),[{type:'end_round',revision:98},{type:'play',revision:99,card:2}]);
            }finally{await saved.close();}
        }
        // The last card of a horizontally scrolling hand must be the
        // clearly indicated action, with its reason and Play button visible.
        for(const viewport of [{width:1440,height:850},{width:390,height:700}]){
            state=structuredClone(softlock.roundTwo);
            state.mode='tutorial';state.tutorialTotal=8;state.step=0;
            state.combat.hand.push(state.combat.hand.shift());
            state.tutorialHint={title:'The first lesson',text:'Defend the exposed right zone.',action:{type:'play',card:2},preview:{cost:1,saved:0,dealBefore:0,dealAfter:0,receiveBefore:9,receiveAfter:6}};
            const guided=await browser.newContext({locale:'en-US',viewport,hasTouch:viewport.width<500,isMobile:viewport.width<500});
            try{
                await guided.addInitScript(()=>sessionStorage.setItem('wf-journey-slot','tutorial'));
                await guided.addCookies([{name:'wf_tutorial',value:'v1.skip',url}]);
                const player=await guided.newPage();player.on('pageerror',e=>errors.push(e.message));
                const before=posts.length;
                await player.goto(url);
                await player.getByRole('button',{name:'Continue lessons →'}).click();
                const gridModal=player.locator('#tutorial-dialog');
                async function guidedTopic(name,selector){
                    await gridModal.waitFor({state:'visible'});
                    assert.equal(await player.locator('#tutorial-title').textContent(),name);
                    const focused=player.locator(selector);
                    assert.equal(await focused.count(),1);
                    assert.ok(await focused.isVisible());
                    assert.equal(await player.locator('#tutorial-skip').textContent(),'Skip lesson tooltips');
                    const bounds=await gridModal.boundingBox();
                    assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=viewport.width+1&&bounds.y+bounds.height<=viewport.height+1);
                    if(name==='Affinity')assert.equal(await player.locator('#tutorial-text b').textContent(),'next');
                    if(name==='Projected damage')assert.match(await focused.textContent(),/If resolved now: deal 0 · receive 9/);
                    if(name==='Your defense'||name==='Your attack'){
                        assert.ok(await focused.locator(name==='Your defense'?'.cell.def':'.cell.atk').count()>0);
                        if(viewport.width<500)assert.equal(await player.locator('#combat-detail-toggle').getAttribute('aria-expanded'),'true');
                    }
                    await player.locator('#tutorial-ok').click();
                }
                for(const [name,key] of [['Attack','attack'],['Defense','defense'],['Affinity','affinity'],['Synergy →','synergy']]){
                    await guidedTopic(name,'[data-technique-grid="'+key+'"].tutorial-focus');
                }
                const enemyBoard=viewport.width<500?'.combat-plan':'.combat-overview';
                await guidedTopic('Enemy attack',enemyBoard+' [data-grid-help="enemy-attack"].tutorial-focus');
                await guidedTopic('Enemy defense',enemyBoard+' [data-grid-help="enemy-defense"].tutorial-focus');
                await guidedTopic('Projected damage','.combat-toolbar .status-live.tutorial-focus');
                await player.locator('#tutorial-dialog').waitFor({state:'hidden'});
                assert.equal(posts.length,before);
                const prefs=await guided.cookies();
                assert.equal(prefs.find(c=>c.name==='wf_tutorial').value,'v1.skip');
                assert.equal(prefs.find(c=>c.name==='wf_guided_grids').value,'v1.guided-attack.guided-defense.guided-affinity.guided-synergy.guided-enemy-attack.guided-enemy-defense.guided-no-technique');
                const note=player.locator('[data-hand-card="2"] .guide-card-note'),button=player.locator('[data-hand-card="2"] [data-guide-action]');
                assert.match(await note.textContent(),/Recommended: Right Gate Guard.*Defend the exposed right zone/);
                await player.locator('[data-action="guide_locate"]').click();
                assert.equal(posts.length,before);
                // Inspect before Playwright can auto-scroll the button, to
                // catch a misplaced callout behind either sticky combat bar.
                await player.waitForFunction(()=>{
                    const b=document.querySelector('[data-hand-card="2"] [data-guide-action]');
                    const r=b?.getBoundingClientRect();
                    if(!r)return false;
                    return b.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2));
                });
                const bounds=await button.boundingBox();
                assert.ok(bounds.x>=0&&bounds.x+bounds.width<=viewport.width+1);
                await button.click();
                await guidedTopic('Your defense','.combat-overview [data-grid-help="player-defense"].tutorial-focus');
                await gridModal.waitFor({state:'hidden'});
                if(viewport.width<500)assert.equal(await player.locator('#combat-detail-toggle').getAttribute('aria-expanded'),'false');
                await player.locator('[data-action="play"][data-card="5"][data-guide-action]').click();
                await guidedTopic('Your attack','.combat-overview [data-grid-help="player-attack"].tutorial-focus');
                await gridModal.waitFor({state:'hidden'});
                if(viewport.width<500)assert.equal(await player.locator('#combat-detail-toggle').getAttribute('aria-expanded'),'false');
                await player.locator('[data-action="end_round"][data-guide-action]').waitFor();
                assert.deepEqual(posts.slice(before),[{type:'play',revision:99,card:2},{type:'play',revision:100,card:5}]);
                assert.equal(await player.locator('.guide-card-note').count(),0);
            }finally{await guided.close();}
        }
        softlock=null;
        assert.deepEqual(errors,[]);
        console.log('Tutorial browser tests passed: one-at-a-time, persisted acknowledgements, skip/reset, no extra game actions, native dialogs, responsive placement, blocked cookies and CSP.');
    }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());

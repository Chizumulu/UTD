import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const base=process.argv[2] || process.env.BASE_URL || 'http://127.0.0.1:8124/';
const out=process.argv[3] || '/tmp/match-center-results';
mkdirSync(out,{recursive:true});
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{ });
// Keep the shared-header/tab-layout regression independent of live score polling.
// A fixed KST noon (05:00 CAT) is outside the normal match window; live updates
// are exercised separately by automation/live-engine/browser-replay.mjs.
const kstDay=new Date(Date.now()+9*3600000);
const layoutClock=new Date(Date.UTC(kstDay.getUTCFullYear(),kstDay.getUTCMonth(),kstDay.getUTCDate(),3));
const noticeSelectors=[['dialog.ctn-dialog[open]','.ctn-close'],['#disclaimerModal','.dc-confirm'],['#newsPopupModal','.news-popup-close-x'],['#matchdayPopupModal','.matchday-popup-btn-close']];
const fixtures=()=>{
 const league=Object.keys(matchLineups).map(key=>{const m=findOurLineupMatch(key,matchLineups[key]);return m?{kind:'league',m:{...m,roundKey:key}}:null}).find(Boolean);
 const upcoming=allRoundKeysIncludingScheduled().flatMap(key=>buildRoundMatches(key).map(m=>({...m,roundKey:key}))).find(m=>!m.isBye&&!m.movedToWeek&&!m.postponed&&!Number.isInteger(m.homeScore)&&m.homeEn&&m.awayEn);
 const cups=getDisplayCups().flatMap(cup=>cup.rounds.flatMap((round,ri)=>round.matches.map((m,mi)=>({cupId:cup.id,ri,mi,m})))).filter(x=>x.m&&x.m.home&&x.m.away&&[x.m.home,x.m.away].includes('Chizumulu United FC'));
 const fa=cups.find(x=>x.cupId==='faCup2627'&&Number.isInteger(x.m.homeScore));
 const mmb=cups.find(x=>x.cupId==='mmbelwaCup'&&!x.m.postponed);
 const faUpcoming=cups.find(x=>x.cupId==='faCup2627'&&!x.m.postponed&&!x.m.forfeit&&x.m.homeScore==null&&x.m.awayScore==null&&x.m.date&&kickoffUTCMillis(x.m.date,x.m.time)>Date.now());
 const friendly=clubFriendlyResults()[0];
 return [league,upcoming&&{kind:'upcoming',m:upcoming},fa&&{kind:'cup',...fa},mmb&&{kind:'cup',...mmb},friendly&&{kind:'friendly',m:friendly},faUpcoming&&{kind:'cup',...faUpcoming}].filter(Boolean);
};
async function dismiss(page){for(const [s,b] of noticeSelectors){const loc=page.locator(s);if(await loc.isVisible())await loc.locator(b).evaluate(e=>e.click());}}
// Reference the actual ordinary home view, not a guessed viewport-width formula.
const sharedDesktopGeometry=new WeakMap();
async function rememberDesktopGeometry(page){
 const geometry=await page.evaluate(()=>{
  const box=id=>document.querySelector(id).getBoundingClientRect();
  const main=box('#mainContent'), side=box('.app-sidebar'), shell=box('.app-shell');
  return {viewport:innerWidth,mainLeft:main.left,mainRight:main.right,sidebarLeft:side.left,sidebarRight:side.right,shellLeft:shell.left,shellRight:shell.right};
 });
 if(!sharedDesktopGeometry.has(page))sharedDesktopGeometry.set(page,new Map());
 sharedDesktopGeometry.get(page).set(geometry.viewport,geometry);
}
async function check(page,tab){
 await page.locator('#matchCenterView').waitFor({state:'visible'});
 await page.locator('#matchCenterView [aria-selected="true"][data-match-center-tab="'+tab+'"]').waitFor();
 // Check the loaded content rather than just the optional renderer's placeholder.
 await page.waitForFunction(tab=>{
  const panel=document.getElementById(tab==='details'?'matchDetailBody':'matchCompareBody');
  return panel?.children.length && !panel.hasAttribute('aria-busy') && !panel.querySelector('[aria-busy="true"]');
 },tab);
 await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.locator('#matchCenterView .modal-overlay').count(),0);
 assert.equal(await page.locator('#matchCenterView').evaluate(e=>getComputedStyle(e).position==='fixed'),false);
 const geometry=await page.locator('#matchCenterView').evaluate(e=>{
  const bounds=e.getBoundingClientRect();
  const offenders=[...e.querySelectorAll('*')].filter(n=>{
   const r=n.getBoundingClientRect(),style=getComputedStyle(n);
   return r.width>0&&r.height>0&&style.visibility!=='hidden'&&(r.right>bounds.right+2||r.left<bounds.left-2);
  }).slice(0,16).map(n=>{
   const r=n.getBoundingClientRect();return {element:n.tagName,id:n.id,cls:String(n.className?.baseVal??n.className),left:Math.round(r.left),right:Math.round(r.right)};
  });
  return {viewport:innerWidth,tab:e.dataset.tab,route:location.hash,clientWidth:e.clientWidth,scrollWidth:e.scrollWidth,offenders};
 });
 if(geometry.scrollWidth>geometry.clientWidth+2){
  await page.screenshot({path:out+'/overflow-'+geometry.viewport+'-'+tab+'.png',fullPage:true,animations:'disabled'});
 }
 assert.ok(geometry.scrollWidth<=geometry.clientWidth+2,'Match center horizontal overflow '+JSON.stringify(geometry));
 if(tab==='details'&&await page.locator('#matchDetailBody .lineup-board').count()){
  const pitch=await page.locator('#matchDetailBody .lineup-field').first().evaluate(el=>{
   const r=el.getBoundingClientRect(),board=el.closest('.lineup-board').getBoundingClientRect();
   const cards=[...el.querySelectorAll('.pp-slot')].map(card=>card.getBoundingClientRect());
   const overlap=cards.some((a,i)=>cards.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));
   const clipped=cards.some(c=>c.left<r.left-1||c.right>r.right+1||c.top<r.top-1||c.bottom>r.bottom+1);
   const rowCenters=[...new Set(cards.map(c=>Math.round((c.top+c.bottom)/2)))].sort((a,b)=>a-b);
   const rowGap=rowCenters.length>1?Math.min(...rowCenters.slice(1).map((y,i)=>y-rowCenters[i]))-Math.max(...cards.map(c=>c.height)):null;
   return {width:r.width,height:r.height,within:r.left>=board.left-2&&r.right<=board.right+2,ratio:r.width/r.height,overlap,clipped,rows:rowCenters.length,rowGap};
  });
  assert.ok(pitch.width>0&&pitch.height>0&&pitch.within,'Lineup field clipped '+JSON.stringify(pitch));
  if(geometry.viewport>=721){
   assert.ok(Math.abs(pitch.ratio-1.2)<0.04,'Desktop pitch ratio changed '+JSON.stringify(pitch));
   assert.ok(!pitch.overlap&&!pitch.clipped,'Desktop player cards overlap or clip '+JSON.stringify(pitch));
   if(pitch.rows===4)assert.ok(pitch.rowGap>=pitch.height*.02-1,'Four-row formations require visible separation for every competition '+JSON.stringify(pitch));
   const layout=await page.locator('#matchDetailBody .lineup-board').first().evaluate(board=>{
    const left=board.closest('.match-detail-left'),right=left.parentElement.querySelector('.match-detail-right');
    const b=board.getBoundingClientRect(),l=left.getBoundingClientRect(),r=right.getBoundingClientRect();
    const side=board.querySelector('.lineup-side'),list=side.querySelector('.lineup-side-list'),bench=list.getBoundingClientRect();
    const sideRect=side.getBoundingClientRect(),formation=side.querySelector('.lineup-side-form').getBoundingClientRect();
    const rows=[...list.children];
    const expected=(currentMatchDetailLineup.subsIn||[]).length+(currentMatchDetailLineup.subsUnused||[]).length+(currentMatchDetailLineup.announcedBench||[]).length;
    return {fillsWidth:Math.abs(b.left-l.left)<=1&&Math.abs(b.right-l.right)<=1,
     recordsBelow:r.top>=l.bottom-1,benchOverflow:getComputedStyle(list).overflowY,
     rows:rows.filter(e=>e.classList.contains('lineup-side-row')).length,expected,
     allRowsVisible:rows.every(e=>{const x=e.getBoundingClientRect();return x.top>=bench.top-1&&x.bottom<=bench.bottom+1&&x.bottom<=formation.top+1&&x.bottom<=sideRect.bottom+1;}),
     benchFits:list.scrollHeight<=list.clientHeight+1,sideFits:side.scrollHeight<=side.clientHeight+1};
   });
   assert.ok(layout.fillsWidth&&layout.recordsBelow,'Lineup should occupy full first row; records below '+JSON.stringify(layout));
   assert.equal(layout.benchOverflow,'visible','Bench must not have an internal scroller');
   assert.equal(layout.rows,layout.expected,'Every recorded substitute is rendered');
   assert.ok(layout.allRowsVisible&&layout.benchFits&&layout.sideFits,'Bench clipping '+JSON.stringify(layout));
  }
 }
 assert.equal(await page.locator('#rankView').isVisible(),false);
 assert.equal(await page.locator('#matchDetailModal').isVisible(),tab==='details');
 assert.equal(await page.locator('#matchCompareModal').isVisible(),tab!=='details');
 const panelWidth=await page.locator('#matchCenterView').evaluate(root=>{
   const panel=root.querySelector(root.dataset.tab==='details'?'#matchDetailModal > .modal-content':'#matchCompareModal > .modal-content');
   const box=root.getBoundingClientRect(), content=panel.getBoundingClientRect(), side=document.querySelector('.app-sidebar').getBoundingClientRect();
   const header=root.querySelector('.match-center-header').getBoundingClientRect();
   const main=document.getElementById('mainContent').getBoundingClientRect(),shell=document.querySelector('.app-shell').getBoundingClientRect();
   return {viewport:innerWidth,root:box.width,panel:content.width,sidebarLeft:side.left,sidebarRight:side.right,shellLeft:shell.left,shellRight:shell.right,rootLeft:box.left,rootRight:box.right,
     hero:root.querySelector('.fixture-info-hero').getBoundingClientRect().width,
     headerLeft:header.left,headerRight:header.right,panelLeft:content.left,panelRight:content.right,
     mainLeft:main.left,mainRight:main.right,viewportRight:document.documentElement.clientWidth};

 });
 assert.ok(Math.abs(panelWidth.root-panelWidth.panel)<=2,'Legacy compact modal width remains '+JSON.stringify(panelWidth));
 assert.ok(Math.abs(panelWidth.headerLeft-panelWidth.panelLeft)<=1&&Math.abs(panelWidth.headerRight-panelWidth.panelRight)<=1,'Header and active tab edges must align '+JSON.stringify(panelWidth));
 if(panelWidth.viewport>=881){
   const reference=sharedDesktopGeometry.get(page)?.get(panelWidth.viewport);
   assert.ok(reference,'Missing ordinary page geometry at '+panelWidth.viewport);
   for(const key of ['mainLeft','mainRight','sidebarLeft','sidebarRight','shellLeft','shellRight']){
    assert.ok(Math.abs(panelWidth[key]-reference[key])<=2,'Desktop '+key+' differs from ordinary view '+JSON.stringify({reference,panelWidth}));
   }
   assert.ok(Math.abs(panelWidth.rootLeft-panelWidth.mainLeft)<=1&&Math.abs(panelWidth.mainRight-panelWidth.rootRight)<=1,'Match center must fill shared main column exactly '+JSON.stringify(panelWidth));
 }else{
   const inset=panelWidth.viewport<=600?3:2;
   assert.ok(panelWidth.rootLeft>=10-1&&panelWidth.viewportRight-panelWidth.rootRight>=10-1,'Missing mobile gutters '+JSON.stringify(panelWidth));
   assert.ok(Math.abs(panelWidth.rootLeft-panelWidth.mainLeft-inset)<=1&&Math.abs(panelWidth.mainRight-panelWidth.rootRight-inset)<=1,'Mobile gutters should be symmetric '+JSON.stringify(panelWidth));
 }
 if(panelWidth.viewport>=1200){
   assert.ok(panelWidth.rootLeft>=panelWidth.sidebarRight-2,'Match content overlaps desktop navigation '+JSON.stringify(panelWidth));
   assert.ok(panelWidth.hero>=panelWidth.root-70,'Desktop score header does not use available width '+JSON.stringify(panelWidth));
 }
 const identity=page.locator('#matchCenterIdentity');
 if(tab!=='details'){
  const status=await identity.locator('[data-match-status]').getAttribute('data-match-status');
  const weather=page.locator('#matchCompareBody .match-center-weather');
  if(['finished','forfeit','result-pending'].includes(status)){
   assert.equal(await weather.count(),0,'Completed fixture must not allocate a weather card');
   assert.equal(await page.locator('#matchCompareBody [data-match-forecast]').count(),0);
  }
  if(status==='upcoming'&&await page.locator('#matchCompareBody .mc-broadcast-board').count()){
   assert.equal(await weather.count(),1,'Upcoming fixture retains weather');
  }
  if(tab==='compare'){
   const overlaps=await page.locator('#matchCompareBody .mc-team-col').evaluateAll(cols=>cols.flatMap(col=>{
    const badge=col.querySelector('.mc-info-side'),crest=col.querySelector('.mc-team-logo');
    if(!badge||!crest)return [];
    const b=badge.getBoundingClientRect(),c=crest.getBoundingClientRect();
    return b.width&&c.width&&b.bottom>c.top+1&&b.top<c.bottom-1&&b.right>c.left+1&&b.left<c.right-1?[col.textContent.trim()]:[];
   }));
   assert.deepEqual(overlaps,[],'Home/away badge obscures the crest');
  }
 }
 assert.equal(await identity.locator('.fixture-info-hero').count(),1);
 assert.equal(await page.locator('#matchCenterView .fixture-info-hero').count(),1,'Only one scoreboard exists');
 assert.equal(await identity.locator('.fixture-info-side').count(),2);
 assert.equal(await identity.locator('.match-center-meta').count(),1);
 assert.equal(await page.locator('#matchDetailBody :is(.friendly-result-scoreboard,.cup-lineup-result-card,.fixture-info-hero)').count(),0);
 const hero=await identity.locator('.fixture-info-hero').evaluate(node=>{
  const rect=node.getBoundingClientRect(), kids=[...node.children].map(x=>x.getBoundingClientRect());
  return {display:getComputedStyle(node).display,height:rect.height,width:rect.width,contained:kids.every(x=>x.width>0&&x.left>=rect.left-1&&x.right<=rect.right+1),horizontal:kids[0].right<=kids[1].left+1&&kids[1].right<=kids[2].left+1};
 });
 assert.ok(hero.display==='grid'&&hero.contained&&hero.horizontal&&hero.height<240,JSON.stringify(hero));
 return await page.locator('.match-center-header').evaluate(n=>({height:n.getBoundingClientRect().height,text:document.getElementById('matchCenterIdentity').textContent}));
}
try{
 for(const profile of [{width:390,height:844,lang:'ko',theme:'light'},{width:1440,height:900,lang:'ko',theme:'light'},{width:360,height:780,lang:'en',theme:'dark'},{width:768,height:1024,lang:'ny',theme:'light'}]){
  const context=await browser.newContext({viewport:{width:profile.width,height:profile.height},hasTouch:profile.width<=390,colorScheme:profile.theme,reducedMotion:'reduce',serviceWorkers:'block'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const [selector,button] of noticeSelectors){
   const notice=page.locator(selector);
   await page.addLocatorHandler(notice,()=>notice.locator(button).evaluate(e=>e.click()));
  }
  await page.clock.setFixedTime(layoutClock);
  await page.goto(new URL('?lang='+profile.lang,base).href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#mainMiniTableBody')?.children.length>0);
  await dismiss(page); if(profile.theme==='dark')await page.evaluate(()=>applyTheme('dark'));
  if(profile.width>=881){
   await rememberDesktopGeometry(page);
   if(profile.width===1440){
    await page.setViewportSize({width:1608,height:900});
    await rememberDesktopGeometry(page);
    await page.setViewportSize({width:1440,height:900});
   }
  }
  // Exercise the approved league announcement on a cold match-center route.
  // Keep stored result/statistics untouched even when the source fixture later finishes.
  const official=await page.evaluate(()=>{
   const a=Object.values(announcedMatchLineups).find(x=>x.competition==='league'&&x.starters?.length===11&&x.fixtureId);
   if(!a)throw Error('Missing official league announcement fixture');
   const player=(number,extra={})=>({number,...extra});
   const captainOf=(starters,bench=[])=>withResolvedStartingCaptain({starters,bench}).starters.filter(p=>p.captain).map(p=>p.number);
   const cases=[
    [captainOf([player(15),player(3),player(22),player(4,{captain:true})]),[4]],
    [captainOf([player(22),player(3),player(15)]),[15]],
    [captainOf([player(22),player(3)],[player(15)]),[3]],
    [captainOf([player(22),player(4)],[player(15),player(3)]),[22]],
    [captainOf([player(4)],[player(15),player(3),player(22)]),[]],
    [captainOf([player(15,{statKey:'F15'}),player(22)]),[22]]
   ];
   if(cases.some(([actual,expected])=>JSON.stringify(actual)!==JSON.stringify(expected)))throw Error('Captain fallback priority changed '+JSON.stringify(cases));
   const original={starters:[player(15),player(4)]};
   withResolvedStartingCaptain(original);
   if(original.starters.some(p=>p.captain))throw Error('Captain resolver mutated source');

   const m=buildRoundMatches(a.round).find(x=>x.fixtureId===a.fixtureId);
   if(!m)throw Error('Official league fixture missing');
   const fixture={...m,roundKey:a.round,kickoffDate:a.date,homeScore:null,awayScore:null,postponed:false,forfeit:false,movedToWeek:null};
   if(leagueAnnouncedLineupForFixture({...fixture,fixtureId:'incorrect'},announcedMatchLineups))throw Error('Wrong fixture announcement leaked');
   if(leagueAnnouncedLineupForFixture({...fixture,postponed:true},announcedMatchLineups))throw Error('Postponed fixture announcement leaked');
   openLinkedFixture(fixture);
   return {bench:a.bench?.length||0,formation:a.formation,captains:withResolvedStartingCaptain(a).starters.filter(p=>p.captain).map(p=>String(p.number))};
  });
  await page.locator('#matchDetailBody .official-match-lineup .lineup-board').waitFor();
  await check(page,'details');
  assert.equal(await page.locator('#matchDetailBody .official-match-lineup .pp-slot').count(),11,'Official starting XI missing');
  const pitchCaptains=await page.locator('#matchDetailBody .official-match-lineup .pp-card:has(.pp-badge-c)').evaluateAll(cards=>cards.map(c=>c.dataset.playerNumber));
  assert.deepEqual(pitchCaptains,official.captains,'Pitch must show explicit or resolved captain');

  assert.equal(await page.locator('#matchDetailBody .official-match-lineup .match-detail-right .nmp-chip').count(),official.bench);
  assert.ok((await page.locator('#matchDetailBody .official-match-lineup .lineup-formation-tag').textContent()).includes(official.formation));
  assert.equal(await page.evaluate(()=>currentMatchDetailLineup.subsIn.length+currentMatchDetailLineup.subsUnused.length),0,'Announced bench must not be recorded as appearances');
  await page.locator('#matchDetailBody .official-match-lineup [data-lineup-mode="list"]').click();
  assert.equal(await page.locator('#matchDetailBody .official-match-lineup .lineup-cell').count(),11,'List must include every announced position');
  const listCaptains=await page.locator('#matchDetailBody .official-match-lineup .lineup-cell:has(.lineup-captain-tag) .lineup-squad-link').evaluateAll(cells=>cells.map(c=>c.dataset.playerNumber));
  assert.deepEqual(listCaptains,official.captains,'List must show same captain as pitch');

  await page.locator('#matchDetailBody .official-match-lineup [data-lineup-mode="pitch"]').click();
  const matchPath=new URL(page.url()).hash;
  await page.locator('#matchDetailBody .lineup-board [data-coach-link]:visible').first().click();
  await page.locator('#playerProfileView.is-coach-profile').waitFor();
  assert.equal(new URL(page.url()).hash,'#/coach/mcfallen-mafuta');
  await page.locator('[data-coach-back]').click();
  await page.locator('#matchCenterView').waitFor();
  assert.equal(new URL(page.url()).hash,matchPath,'Coach back must restore match center');
  await page.locator('#matchCenterView .match-center-back').click();
  await page.locator('#matchCenterView').waitFor({state:'hidden'});
  const rows=await page.evaluate(fixtures);assert.ok(rows.length>=5,'Missing fixture case');
  for(const [i,f] of rows.entries()){
   // Exercise the actual entry controls returned by the shared card renderers,
   // in both league list configurations and all cup/friendly variants.
   const entry=await page.evaluate(({kind,m,cupId,ri,mi})=>{
    const container=document.createElement('div');container.id='test-fixture-card';document.body.append(container);
    if(kind==='cup'){
     const c=getDisplayCups().find(x=>x.id===cupId),r=c.rounds[ri];
     container.innerHTML=cupMatchCardHtml({r,m:r.matches[mi]},c.nameEn,c);
    }else if(kind==='friendly'){
     const record=clubFriendlyResults().find(x=>x.id===m.id);
     container.innerHTML=cupMatchCardHtml({r:{labelKo:'친선경기',labelEn:'Friendly',matches:[record]},m:record},'Friendly',null,true);
    }else {
     for(const openRows of [false,true]){
      const row=makeRoundRowTools(container,{openRows}).buildRow({...m,__rk:m.roundKey});
      if(row.querySelectorAll('[data-match-center-entry]').length!==1||row.querySelector('.rmd-pvbtn,.rmd-fixture-link,.rmd-btn:not([data-match-center-entry])'))throw Error('Duplicate league entry');
     }
     container.append(makeRoundRowTools(container,{openRows:true}).buildRow({...m,__rk:m.roundKey}));
    }
    const entries=container.querySelectorAll('[data-match-center-entry]');
    const result={count:entries.length,text:entries[0]?.textContent,duplicate:!!container.querySelector('.rmd-pvbtn,.rmd-fixture-link,.rmd-btn:not([data-match-center-entry])')};
    entries[0]?.click();container.remove();return result;
   },f);
   assert.equal(entry.count,1);assert.ok(entry.text);assert.equal(entry.duplicate,false);
   const detailHeader=await check(page,'details');
   if(profile.width===1440&&i===0&&await page.locator('#matchDetailBody .lineup-side-list .lineup-side-row').count()){
    // Stress-test a long bench without altering the stored fixture or player data.
    const bench=await page.locator('#matchDetailBody .lineup-side-list').evaluate(list=>{
     const side=list.closest('.lineup-side'),first=list.querySelector('.lineup-side-row'),clones=[];
     try{
      for(let j=0;j<15;j++){const row=first.cloneNode(true);row.querySelector('.lsr-name').textContent='Long substitute player name '+j;list.append(row);clones.push(row);}
      const last=clones.at(-1).getBoundingClientRect(),form=side.querySelector('.lineup-side-form').getBoundingClientRect();
      return {visible:last.bottom<=form.top+1,sideFits:side.scrollHeight<=side.clientHeight+1,benchFits:list.scrollHeight<=list.clientHeight+1};
     }finally{clones.forEach(e=>e.remove());}
    });
    assert.ok(bench.visible&&bench.sideFits&&bench.benchFits,'Long bench must grow instead of scrolling '+JSON.stringify(bench));
   }
   if(profile.width===1440&&f.cupId==='faCup2627'&&f.m.homeScore==null){
    await page.setViewportSize({width:1608,height:900});
    await check(page,'details');
    const preview=page.locator('#matchDetailBody > .linked-fixture-info > .cup-match-prediction .cup-prediction-scenario');
    if(await preview.count()){
      const geometry=await preview.evaluate(el=>{
        const caption=el.querySelector('.mc-forecast-caption');
        const bars=el.querySelector('.mc-ai-probbar');
        return {columns:getComputedStyle(el).gridTemplateColumns.split(' ').length,captionRight:caption.getBoundingClientRect().left>bars.getBoundingClientRect().right-2,overflow:el.scrollWidth>el.clientWidth+1};
      });
      const hasOther=await page.locator('#matchDetailBody > .linked-fixture-info > :is(.mc-prior-block,.fixture-info-goals)').count();
      if(!hasOther)assert.ok(geometry.columns===2&&geometry.captionRight&&!geometry.overflow,'Wide cup forecast not balanced '+JSON.stringify(geometry));
    }
    await page.screenshot({path:out+'/1608-ko-upcoming-fa-desktop.png',fullPage:true,animations:'disabled'});
    await page.setViewportSize({width:1440,height:900});
   }
   await page.waitForFunction(()=>document.querySelector('#matchCenterIdentity')?.textContent.length>5);
   const detailRoute=await page.evaluate(()=>location.hash.split('?')[0]);assert.match(detailRoute,/^#\/(?:match\/|cup\/[^/]+\/match\/|friendly\/match\/)/);
   await page.locator('#matchCenterH2hTab').click();const h2hHeader=await check(page,'h2h');
   assert.deepEqual(h2hHeader,detailHeader,'Heading changes when switching to H2H');
   await page.waitForFunction(()=>document.getElementById('matchCompareBody').children.length&&!document.getElementById('matchCompareBody').hasAttribute('aria-busy'));
   assert.ok(await page.locator('#matchCompareBody .mc-compare-meet').isVisible());
   await page.locator('#matchCenterCompareTab').click();const compareHeader=await check(page,'compare');
   assert.deepEqual(compareHeader,detailHeader,'Heading changes when switching to comparison');
   assert.equal(await page.locator('#matchCompareBody .mc-compare-meet').isVisible(),false);
   assert.ok(await page.locator('#matchCompareBody :is(.mc-broadcast-board,.match-center-limited-compare)').first().isVisible());
   assert.equal(await page.evaluate(()=>location.hash),detailRoute+'?tab=compare');
   await page.reload({waitUntil:'domcontentloaded'});await dismiss(page);await check(page,'compare');
   await page.waitForFunction(()=>document.getElementById('matchCompareBody').children.length&&!document.getElementById('matchCompareBody').hasAttribute('aria-busy'));
   await page.screenshot({path:`${out}/${profile.width}-${profile.lang}-${i}-compare.png`,animations:'disabled'});
   await page.locator('#matchCenterDetailsTab').click();await check(page,'details');
   await page.waitForFunction(()=>document.getElementById('matchDetailBody').children.length&&!document.getElementById('matchDetailBody').hasAttribute('aria-busy'));
   await page.screenshot({path:`${out}/${profile.width}-${profile.lang}-${i}-detail.png`,animations:'disabled'});
   await page.locator('#matchCenterView .match-center-back').click();await page.locator('#matchCenterView').waitFor({state:'hidden'});
   await page.waitForFunction(()=>!isMatchCenterPath(location.hash.replace(/^#\/?/,'')));
  }
  // Existing links must identify an actual Chizumulu match, never every
  // fixture in its round. Test the timestamped link and in-page player.
  const videos=await page.evaluate(()=>Object.entries(matchHighlights).map(([roundKey,url])=>{
   const candidates=buildRoundMatches(roundKey).map(m=>({...m,roundKey})).filter(m=>matchCenterHighlightLink(m)===url);
   return {roundKey,url,matches:candidates};
  }));
  assert.ok(videos.length>0);
  for(const v of videos)assert.equal(v.matches.length,1,'Ambiguous recorded highlight: '+v.roundKey);
  const video=videos.find(v=>/[?&](t|start)=/.test(v.url)) || videos[0];
  const expected=await page.evaluate(v=>matchCenterHighlightSource(v.url),video);
  const beforeVideo=page.url();
  await page.evaluate(m=>openLinkedFixture(m),video.matches[0]);
  await check(page,'details');
  const highlight=page.locator('#matchCenterHighlight');
  await highlight.waitFor({state:'visible'});
  const toggle=highlight.locator('.match-highlight-toggle');
  assert.equal(await toggle.getAttribute('aria-expanded'),'false','Highlights start collapsed');
  assert.equal(await highlight.locator('.match-highlight-player').count(),0,'No thumbnail/player before expansion');
  assert.ok(await highlight.evaluate(el=>el.getBoundingClientRect().height<=76),'Collapsed highlight must be compact');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  assert.equal(await highlight.locator('iframe').count(),0,'No player before play click');
  assert.equal(await highlight.locator('.match-highlight-external').getAttribute('href'),expected.url);
  const media=await highlight.locator('.match-highlight-player').evaluate(n=>({w:n.clientWidth,h:n.clientHeight,inside:n.scrollWidth<=n.clientWidth+1}));
  assert.ok(media.inside&&media.w>=200&&media.w<=600&&Math.abs(media.w/media.h-16/9)<0.04,'Highlight aspect ratio '+JSON.stringify(media));
  await highlight.locator('.match-highlight-play').click();
  const iframe=highlight.locator('iframe');await iframe.waitFor({state:'visible'});
  const playerUrl=new URL(await iframe.getAttribute('src'));
  assert.equal(playerUrl.hostname,'www.youtube-nocookie.com');
  assert.equal(playerUrl.pathname,'/embed/'+expected.id);
  assert.equal(Number(playerUrl.searchParams.get('start')||0),expected.start);
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  assert.equal(await highlight.locator('iframe').count(),0,'Collapsing removes the playing iframe');
  await toggle.click();
  assert.ok(await highlight.locator('.match-highlight-play').isVisible(),'Reopening restores video preview');
  await highlight.locator('.match-highlight-play').click();
  await highlight.locator('iframe').waitFor({state:'visible'});
  await page.locator('#matchCenterH2hTab').click();await check(page,'h2h');
  assert.equal(await highlight.isVisible(),false);
  assert.equal(await highlight.locator('iframe').count(),0,'Player stopped when leaving details');
  await page.locator('#matchCenterDetailsTab').click();await check(page,'details');
  assert.equal(await highlight.locator('.match-highlight-toggle').getAttribute('aria-expanded'),'false','Returning to details starts collapsed');
  assert.equal(await highlight.locator('.match-highlight-player').count(),0);
  const other=await page.evaluate(v=>buildRoundMatches(v.roundKey).map(m=>({...m,roundKey:v.roundKey})).find(m=>!m.isBye&&!m.movedToWeek&&m.homeEn&&m.awayEn&&!isMyTeamName(m.homeEn,m.homeKo)&&!isMyTeamName(m.awayEn,m.awayKo)),video);
  assert.ok(other);
  await page.evaluate(m=>openLinkedFixture(m),other);
  await check(page,'details');assert.equal(await highlight.isVisible(),false,'Other clubs must not show Chizumulu videos');
  await page.locator('#matchCenterView .match-center-back').click();
  await page.locator('#matchCenterView').waitFor({state:'hidden'});
  await page.waitForURL(beforeVideo,{timeout:10000});
  // A confirmed 4-4-2 → 4-2-3-1, 1-0 match with a single recorded goal by the MVP.
  const matchUrl=new URL(base);
  matchUrl.searchParams.set('lang',profile.lang);
  matchUrl.hash='/cup/faCup2627/match/north-r2-4';
  await page.goto(matchUrl.href,{waitUntil:'domcontentloaded'});
  await dismiss(page);
  const xi=page.locator('#utdFanMatch .ur-xi');
  const recap=page.locator('#matchDetailBody .md-recap');
  await xi.waitFor({state:'visible'});
  await recap.waitFor({state:'visible'});
  assert.equal(await xi.evaluate(el=>el.open),false);
  assert.match(await xi.locator('summary').innerText(),/4-4-2[\s\S]*4-2-3-1/);
  await xi.locator('summary').click();
  for(const [section,ids] of [['ur-in',[10,11]],['ur-out',[22,99]],['ur-move',[6,7,21]]]){
   const players=xi.locator('.'+section+' [data-player-number]');
   assert.deepEqual(await players.evaluateAll(els=>els.map(e=>Number(e.dataset.playerNumber)).sort((a,b)=>a-b)),ids);
   assert.equal(await players.locator('img').count(),ids.length);
  }
  assert.equal(await recap.locator('.mcenter-mvp[data-player-number="98"]').count(),1);
  assert.match(await recap.locator('.md-stat').textContent(),/78/);
  assert.deepEqual(await recap.locator('.mcenter-half-score').allTextContents(),['0 : 0','1 : 0','1 : 0']);
  assert.equal(await recap.locator('.mcenter-pin').count(),1);
  assert.equal(await page.locator('#matchDetailBody .mcenter-flow .md-progress').count(),1);
  assert.equal(await page.locator('#matchDetailBody .lineup-board .pp-card:not(.pp-card-in)').count(),11);
  assert.ok(await page.evaluate(()=>{
   const b=s=>document.querySelector(s).getBoundingClientRect();
   const a=b('#utdFanMatch .ur-xi'),field=b('#matchDetailBody .lineup-board'),r=b('#matchDetailBody .md-recap');
   return a.bottom<=field.top+1&&field.bottom<=r.top+1&&
    ['#utdFanMatch .ur-xi','#matchDetailBody .md-recap'].every(s=>{
     const el=document.querySelector(s);return el.scrollWidth<=el.clientWidth+1;
    });
  }),'Expanded XI above the unchanged pitch, score and MVP below it');
  await xi.locator('summary').click();
  assert.equal(await xi.evaluate(el=>el.open),false);
  await recap.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelector('.md-recap .md-portrait')?.naturalWidth>0);
  await page.screenshot({path:`${out}/${profile.width}-${profile.lang}-cup-recap.png`,animations:'disabled'});
  // Both clubs retain half the row, even when fewer than five results are available.
  await page.locator('#matchCenterCompareTab').click();
  const formRow=page.locator('#matchCompareBody .mc-form-row');
  await formRow.waitFor({state:'visible'});
  const clubs=page.locator('#matchCompareBody .mc-team-col');
  const sides=formRow.locator('.mc-form-side');
  assert.equal(await sides.count(),2);
  for(let i=0;i<2;i++){
   const club=clubs.nth(i),side=sides.nth(i);
   const name=(await club.locator('.mc-team-name').innerText()).trim();
   assert.equal(await side.getAttribute('aria-label'),name);
   assert.ok((await side.locator('.mc-form-club').innerText()).trim().startsWith(name.split(/\s+/)[0]));
   assert.equal(await side.locator('.mc-form-club img').getAttribute('src'),await club.locator('.mc-team-logo').getAttribute('src'));
  }
  assert.ok(await formRow.evaluate(row=>{
   const box=node=>node.getBoundingClientRect(),mid=node=>box(node).left+box(node).width/2;
   const [a,b]=row.querySelectorAll('.mc-form-side');
   return Math.abs(box(a).width-box(b).width)<1 && box(a).right<mid(row) && box(b).left>mid(row) &&
    [a,b].every(side=>{
     const dots=side.querySelectorAll('.mc-form-dot');
     return side.scrollWidth<=side.clientWidth+1 && dots.length>0 &&
      Math.abs((mid(dots[0])+mid(dots[dots.length-1]))/2-mid(side))<1;
    });
  }),'Centre the actual results under each club without crossing the divider');
  await formRow.screenshot({path:`${out}/${profile.width}-${profile.lang}-cup-form.png`,animations:'disabled'});
  // Compare each score with the fixture in the selected club's order, including away matches.
  const results=formRow.locator('button.mc-form-item'), tip=formRow.locator('.mc-form-tip:visible');
  const formExpected=await clubs.evaluateAll(els=>els.flatMap(el=>{
   const {en,ko}=el.querySelector('.mc-team-name').dataset;
   return computeOfficialFormGuide(en,ko).recentForm.map(m=>{
    const home=m.homeEn===en||m.homeKo===ko;
    return {score:home?[m.homeScore,m.awayScore]:[m.awayScore,m.homeScore],
     opponent:home?[m.awayEn,m.awayKo]:[m.homeEn,m.homeKo]};
   });
  }));
  assert.equal(await results.count(),formExpected.length);
  assert.equal(await tip.count(),0);
  await formRow.evaluate(row=>row.scrollIntoView({block:'center',behavior:'instant'}));
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const touch=profile.width<=390;
  for(const [i,match] of formExpected.entries()){
   const result=results.nth(i);
   if(touch)await result.tap();else await result.hover();
   await tip.waitFor({state:'visible',timeout:2500});
   assert.equal(await tip.getAttribute('id'),await result.getAttribute('aria-describedby'));
   assert.equal(await tip.locator('strong').innerText(),match.score.join(' : '));
   const opponent=await tip.locator('.mc-form-scoreline > span').last().textContent();
   assert.ok(opponent&&match.opponent.includes(opponent),opponent);
   assert.ok(await tip.evaluate(t=>{
    const r=t.getBoundingClientRect();
    return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&t.scrollWidth<=t.clientWidth+1;
   }),'Keep the whole score visible, even at the outermost results');
  }
  await page.screenshot({path:`${out}/${profile.width}-${profile.lang}-cup-tooltip.png`,animations:'disabled'});
  if(touch){
   await results.last().tap();
   assert.equal(await tip.count(),0);
   await results.first().tap();
   await formRow.locator('.mc-form-club').last().tap();
  }else{
   await page.mouse.move(1,1);
   assert.equal(await tip.count(),0);
   await results.first().focus();
   await page.keyboard.press('Tab');
   assert.equal(await tip.getAttribute('id'),await results.nth(1).getAttribute('aria-describedby'));
   await page.keyboard.press('Escape');
  }
  assert.equal(await tip.count(),0);
  // Open the two completed fixtures directly. The complete series must be readable
  // without first navigating to Compare or expanding a disclosure.
  for(const [id,route,opponent,scores] of [
   ['league','/match/id/utd-2026.ekwendeni-fc.chizumulu-united-fc','에크웬데니',['1 : 0','2 : 0','2 : 1']],
   ['cup','/cup/mmbelwaCup/match/mmbelwa-r1-14','친테체',['0 : 1','0 : 2','0 : 3','0 : 4','1 : 4']]
  ]){
   await page.goto('about:blank');
   matchUrl.hash=route;
   await page.goto(matchUrl.href,{waitUntil:'domcontentloaded'});
   await dismiss(page);
   const flow=page.locator('#matchDetailBody .mcenter-flow');
   const record=page.locator('#matchDetailBody .mcenter-record');
   await flow.waitFor({state:'visible'});
   await record.waitFor({state:'visible'});
   assert.deepEqual(await flow.locator('.md-progress').allTextContents(),scores);
   assert.equal(await flow.locator('.md-scoreline b').textContent(),scores.at(-1));
   assert.ok(await flow.locator('.md-progress').evaluateAll(nodes=>nodes.every(n=>{
    const img=n.closest('li').querySelector('.md-face').getBoundingClientRect(),score=n.getBoundingClientRect();
    return score.left>img.right&&score.top<img.bottom&&img.top<score.bottom;
   })),'Keep each score alongside its scorer');
   const series=await page.evaluate(opp=>{
    const rec=computeH2HHistory().find(r=>r.nameKo.startsWith(opp));
    return [rec.played,rec.won,rec.drawn,rec.lost];
   },opponent);
   const rows=record.locator('.md-history-row');
   assert.equal(await record.locator('details,summary,[aria-expanded]').count(),0);
   assert.equal(await rows.count(),series[0]);
   assert.equal(await record.locator('.md-history-row:visible').count(),series[0]);
   assert.deepEqual((await record.locator('.md-tally b').allTextContents()).map(Number),series.slice(1));
   assert.ok((await record.locator('.md-pair b').allTextContents()).includes(scores.at(-1)));
   for(const section of [flow,record]){
    assert.ok(await section.evaluate(el=>[el,...el.querySelectorAll('li')].every(n=>n.scrollWidth<=n.clientWidth+1)));
   }
   await record.screenshot({path:`${out}/${profile.width}-${profile.lang}-${id}-records.png`,animations:'disabled'});
  }
  assert.deepEqual(errors,[]);console.log('PASS',profile.width,profile.lang,profile.theme);
  await context.close();
 }
}finally{await browser.close();}

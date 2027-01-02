import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {classify,skipReason,validScopedPlan} from './smoke-plan.mjs';
import {checkChangedFixtures,checkPlayerAvailability} from './smoke-data-browser.mjs';
import {shardFor} from './smoke-shards.mjs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const base=new URL(process.env.SITE_URL||'http://127.0.0.1:8080/UTD/');
const out=process.env.SMOKE_OUTPUT||'smoke-results';
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const results=[];
const requestedPlan=base.hostname==='127.0.0.1'&&process.env.SMOKE_PLAN_FILE?JSON.parse(readFileSync(process.env.SMOKE_PLAN_FILE,'utf8')):null;
const plan=validScopedPlan(requestedPlan)?requestedPlan:{version:2,mode:'full',reason:requestedPlan?.reason||'full/default',scopes:[],fixtures:[],players:[],appFunctions:[]};
const shardCount=Number(process.env.SMOKE_SHARD_COUNT||'1'),shardIndex=Number(process.env.SMOKE_SHARD_INDEX||'0');
if(!Number.isInteger(shardIndex)||shardIndex<0||shardIndex>=shardCount)throw Error('invalid smoke worker index');
shardFor('validate',shardCount);
console.log('Smoke scope: '+plan.mode+' '+(plan.reason||'')+'; worker '+(shardIndex+1)+'/'+shardCount);
const errors=[];
const sameSite=url=>{try{return new URL(url).origin===base.origin}catch{return false}};
// Check both responsive archive views against the published standings, including both sides of a fixture.
async function checkArchiveScorerSeasons(page) {
 const pane=page.locator('#archiveScorersPane');
 const rows=pane.locator('tbody tr'), search=pane.locator('input');
 const scores=await rows.evaluateAll(rs=>rs.map(r=>[Number(r.cells[0].textContent),Number(r.cells[3].textContent)]));
 assert.equal(scores.length,225);
 assert.equal(scores.reduce((sum,[,g])=>sum+g,0),625);
 assert.ok(scores.every(([rank,g],i)=>rank===scores.findIndex(([,v])=>v===g)+1&&(!i||g<=scores[i-1][1])));
 assert.ok(await pane.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'archive scoring table fits');
 assert.equal(await pane.locator('select option').count(),17);
 for(const [key,n] of [['alias',31],['transfer',17]]) {
  const btn='[data-scorer-filter="'+key+'"]';
  await clickPastNewsNotice(page,btn);
  assert.equal(await rows.count(),n);
  await clickPastNewsNotice(page,btn);
 }
 for(const [name,total] of [['Amos Kaunda','4'],['Khumbo Mhone','1'],['Lyson Nkhoma','19'],['Blessings Nkhoma','2'],['Albert Tchova','1'],['Chamma Mkandawire','1'],['Norman Ndhlovu','8']]) {
  await search.fill(name);
  assert.equal(await rows.count(),1,name);
  assert.equal(await rows.locator('.pts').textContent(),total,name);
 }
 const corrected=await page.evaluate(()=>ARCHIVE_2526.chizumuluMatches.find(m=>m.date==='2026-02-03').scorers.map(g=>g.n));
 assert.equal(corrected.filter(n=>n==='디킨스 니렌다').length,2);
 assert.ok(!corrected.includes('벤자민 니렌다'));
 await search.fill('Shaban Adjoy');
 assert.equal(await rows.count(),1);
 assert.equal(await rows.locator('.pts').textContent(),'2');
 const open=async(name,total)=>{
  await search.fill(name);
  assert.equal(await rows.count(),1);
  await clickPastNewsNotice(page,'#archiveScorersPane .as-player');
  await visible(page,'#scorerSeasons');
  assert.equal(await page.locator('#scorerSeasons [aria-pressed=true]').textContent(),'25/26');
  assert.equal(await page.locator('#playerModalTotalGoals').textContent(),total);
 };
 const switchTo=async season=>clickPastNewsNotice(page,'#scorerSeasons [data-scorer-season="'+season+'"]');
 const close=async()=>{
  await clickPastNewsNotice(page,'#playerModal .close-btn');
  await page.locator('#playerModal').waitFor({state:'hidden'});
 };
 await open('Norman Ndlovu','8');
 const oldTeam=await page.locator('#playerModalTeam').textContent();
 assert.ok(oldTeam);
 assert.equal(await page.locator('#playerTimeline .timeline-row').count(),8);
 assert.ok(await page.locator('#playerTimeline .timeline-round-label').evaluateAll(labels=>labels.every(el=>{
  const range=document.createRange();
  range.selectNodeContents(el);
  return range.getClientRects().length===1 && el.getBoundingClientRect().width<=el.parentElement.clientWidth+1;
 })), 'archive dates fit on one line');
 assert.match(await page.locator('#scorerSeasonNote').textContent(),/→/);
 await switchTo('26/27');
 const current=await page.evaluate(()=>topScorersData.find(p=>p.key==='NORMAN NDLOVU'&&p.teamEn==='Mafu Stars FC').goals);
 assert.equal(await page.locator('#playerModalTotalGoals').textContent(),String(current));
 assert.notEqual(await page.locator('#playerModalTeam').textContent(),oldTeam);
 assert.equal(await page.locator('#playerTimeline .timeline-row').count(),Number(await page.locator('#playerModalMatches').textContent()));
 await close();
 await page.evaluate(()=>openPlayerModal('NORMAN NDLOVU'));
 await visible(page,'#scorerSeasons');
 assert.equal(await page.locator('#scorerSeasons [aria-pressed=true]').textContent(),'26/27');
 await switchTo('25/26');
 assert.equal(await page.locator('#playerModalTeam').textContent(),oldTeam);
 assert.equal(await page.locator('#playerModalTotalGoals').textContent(),'8');
 await close();
 await open('Bright Songa','24');
 await switchTo('26/27');
 assert.equal(await page.locator('#playerModalTotalGoals').textContent(),'—');
 assert.equal(await page.locator('#playerModalMatches').textContent(),'—');
 await visible(page,'#playerTimeline .timeline-empty');
 await close();
 await search.fill('');
}

async function checkArchiveClubResults(page) {
 const clubs=await page.evaluate(()=>{
  const data=ARCHIVE_2526;
  return data.weeks.at(-1).rows.map(({team,p,w,d,l,f,a})=>{
   const list=document.querySelector('#archiveClubBody .archive-match-list');
   const games=Array.from(list.querySelectorAll('.archive-match-row'),row=>{
    const [gf,ga]=row.querySelector('.archive-match-score b').textContent.split(' - ').map(Number);
    return {
     home:row.querySelector('.archive-match-ha-H')!==null,
     opp:row.querySelector('.archive-match-opp').textContent,
     date:row.querySelector('.archive-match-date').textContent,
     gf,ga,correct:!!row.querySelector('.archive-match-res-'+(gf>ga?'W':gf<ga?'L':'D')),
     note:row.querySelector('[data-result-note]')?.dataset.resultNote,
     credits:Array.from(row.querySelectorAll('[data-credited-goals]'),el=>({
      name:el.textContent,count:Number(el.dataset.creditedGoals)
     })),
     own:Array.from(row.querySelectorAll('[data-own-goals]'),el=>Number(el.dataset.ownGoals))
    };
   });
   const scorers=document.querySelector('#archiveClubBody .archive-scorer-list');
   const ranking=Array.from(scorers.querySelectorAll('.archive-scorer-row'),row=>({
    name:row.querySelector('.archive-scorer-name').textContent,
    rank:Number(row.querySelector('.archive-scorer-rank').textContent),
    goals:Number(row.querySelector('.archive-scorer-goals').textContent)
   }));
   const overflow=[list,scorers].some(el=>el.scrollWidth>el.clientWidth+1);
   document.querySelector('#archiveClubNextBtn').click();
   return {team,p,w,d,l,f,a,games,overflow,ranking};
  });
 });
 assert.equal(clubs.length,16);
 const notes=[];
 let verified=0,ownGoals=0;
 for(const {team,p,w,d,l,f,a,games,overflow,ranking} of clubs){
  assert.equal(overflow,false,team+' archive list overflow');
  assert.equal(games.length,30,team);
  assert.equal(new Set(games.map(g=>g.opp+':'+g.home)).size,30,team);
  assert.equal(games.filter(g=>g.home).length,15,team);
  assert.ok(games.every((g,i)=>g.correct&&(!i||games[i-1].date<g.date)),team+' result and date order');
  assert.deepEqual([games.length,games.filter(g=>g.gf>g.ga).length,games.filter(g=>g.gf===g.ga).length,
   games.filter(g=>g.gf<g.ga).length,games.reduce((n,g)=>n+g.gf,0),games.reduce((n,g)=>n+g.ga,0)],
   [p,w,d,l,f,a],team);
  for(const g of games)if(g.note)notes.push(g.date+' '+g.note);
  assert.ok(ranking.length,team+' scorer ranking');
  if(team==='Chizumulu United FC')continue;
  const tally=new Map();
  for(const g of games){
   const own=g.own.reduce((a,b)=>a+b,0);
   const named=g.credits.reduce((n,c)=>n+c.count,0);
   assert.ok(named+own<=g.gf&&(!g.note||named+own===0),team+' '+g.date+' goal attribution');
   verified+=named;
   ownGoals+=own;
   for(const {name,count} of g.credits)tally.set(name,(tally.get(name)||0)+count);
  }
  assert.equal(ranking.length,tally.size,team+' unique scorers');
  for(const [i,{name,rank,goals}] of ranking.entries()){
   assert.equal(goals,tally.get(name),team+' '+name);
   tally.delete(name);
   assert.ok(!i||goals<=ranking[i-1].goals,team+' goal order');
   assert.equal(rank,ranking.findIndex(r=>r.goals===goals)+1,team+' tied ranks');
  }
 }
 assert.deepEqual([verified,ownGoals],[581,4],'25/26 credited player goals and own goals');
 const expected=['25.10.05 noShow','25.11.23 withheld','26.01.21 withheld','26.02.25 scheduled','26.03.01 scheduled'];
 assert.deepEqual(notes.sort(),expected.flatMap(key=>[key,key]));
}
async function run(name,fn){
 const owner=shardFor(name,shardCount);
 if(owner!==shardIndex){results.push({name,delegated:true,to:owner});return;}
 const reason=skipReason(name,plan);
 if(reason){results.push({name,skipped:true,reason});console.log('SKIP '+name+' — '+reason);return;}
 const start=Date.now();
 try{await fn();results.push({name,ok:true,durationMs:Date.now()-start});console.log('PASS '+name)}
 catch(e){results.push({name,ok:false,error:String(e.message).slice(0,1000)});console.error('FAIL '+name+': '+e.message)}
}
// CI must not inflate real GA4/Clarity visitor or event statistics.
async function blockAnalytics(context){
 await context.route(/^https:\/\/(?:[^/]+\.)?(?:googletagmanager\.com|google-analytics\.com|analytics\.google\.com|clarity\.ms|doubleclick\.net)(?:\/|$)/i,route=>route.abort());
}
async function analyticsEvents(page,name='utd_screen_view'){
 return page.evaluate(n=>(window.dataLayer||[]).filter(x=>x?.[0]==='event'&&x[1]===n).map(x=>x[2]),name);
}
async function analyticsScreen(page,group,extra={}){
 await page.waitForFunction(({group,extra})=>{
  const e=(window.dataLayer||[]).filter(x=>x?.[0]==='event'&&x[1]==='utd_screen_view').at(-1)?.[2];
  return e?.screen_group===group&&Object.entries(extra).every(([k,v])=>e[k]===v);
 },{group,extra},{timeout:15000});
 return (await analyticsEvents(page)).at(-1);
}
async function checkHomeReports(page){
 const mobile=page.viewportSize().width<=880;
 for(const item of ['.uf-recap','.ur-home']){
  const selector='#utdFanHome '+item+' summary';
  await page.locator(selector).first().waitFor({state:'attached',timeout:20000});
  if(mobile)assert.equal(await page.locator(selector).first().isVisible(),false,selector+' should be hidden on mobile');
  else await visible(page,selector);
 }
 if(mobile)assert.equal(await page.locator('#utdFanHome').isVisible(),false,'no empty card on a fresh mobile home');
}
async function visible(page,selector){await page.locator(selector).first().waitFor({state:'visible',timeout:20000})}
async function filled(page,selector){
 await page.waitForFunction(sel=>{const n=document.querySelector(sel);return n&&n.children.length>0&&n.textContent.trim().length>0},selector,{timeout:30000});
 await visible(page,selector);
}
async function withoutPublicNews(p){
 await p.route(url=>url.origin===base.origin&&(url.pathname===base.pathname||url.pathname===new URL('index.html',base).pathname),async route=>{
    if(route.request().resourceType()!=='document')return route.continue();
    const res=await route.fetch();
    const html=(await res.text()).replace('<script>window.UTD_CHITEKO_PUBLIC_FEED_ENABLED=true;</script>','');
    await route.fulfill({response:res,body:html});
   });
}
// Unrelated UI cases must behave like a visitor dismissing a late news notice,
// even when the notice arrives between two ordinary locator actions. The
// dedicated notification-order case does not call dismiss or install this.
const lateNewsHandlers=new WeakSet();
const lateNewsNoticeSelector='dialog.ctn-dialog[open]:has(.ctn-snooze)';
async function installLateNewsHandler(page){
 if(lateNewsHandlers.has(page))return;
 const notice=page.locator(lateNewsNoticeSelector);
 await page.addLocatorHandler(notice,async()=>{
  console.log('Dismiss late Chiteko notice before UI action');
  await notice.locator('.ctn-snooze').first().click({timeout:5000});
 });
 lateNewsHandlers.add(page);
}
async function dismiss(page){
 if(lateNewsHandlers.has(page)){
  await page.removeLocatorHandler(page.locator(lateNewsNoticeSelector));
  lateNewsHandlers.delete(page);
 }
 for(let i=0;i<4;i++){
  for(const [modal,button] of [['dialog.ctn-dialog[open]','.ctn-close'],['#disclaimerModal','.dc-confirm'],['#newsPopupModal','.news-popup-close-x'],['#matchdayPopupModal','.matchday-popup-btn-close']]){
   if(await page.locator(modal).isVisible())await page.locator(modal+' '+button).click({timeout:5000});
  }
  await page.waitForTimeout(250);
 }
 await installLateNewsHandler(page);
}
async function actPastNewsNotice(page,action){
 await installLateNewsHandler(page);
 await action();
}
async function clickPastNewsNotice(page,selector){
 await actPastNewsNotice(page,()=>page.locator(selector).click({timeout:5000}));
}
async function showLateNewsNoticeFixture(page){
 // A locator wait itself can invoke the handler. Inspect the actual modal
 // state without actionability checks so the next ordinary UI action tests it.
 const noticeOpen=()=>page.evaluate(()=>!!document.querySelector('dialog.ctn-dialog[open]:has(.ctn-snooze)')?.getClientRects().length);
 if(!await noticeOpen()){
  await page.evaluate(async()=>{
   const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');
   const popup=createChitekoNewsPopup({onSnooze:()=>{},preview:true});
   if(!await popup.open())throw Error('Could not open the late news notice fixture');
  });
 }
 assert.ok(await noticeOpen(),'late news notice must be visible before the action');
}
async function layout(page,mobile){
 const m=await page.evaluate(()=>{
  const shell=document.querySelector('.app-shell'),main=document.querySelector('#mainContent'),side=document.querySelector('#appSidebar');
  const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,right:r.right,width:r.width}};
  return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,shell:box(shell),main:box(main),side:box(side),seoNav:!!document.querySelector('body > nav[aria-label="경기 기록 바로가기"]')};
 });
 assert.ok(!m.seoNav,'unexpected SEO navigation outside app shell');
 assert.ok(m.main.width>m.width*(mobile?0.70:0.45),'main content is compressed: '+JSON.stringify(m));
 assert.ok(m.main.x>=-4&&m.main.right<=m.width+4,'main content outside viewport: '+JSON.stringify(m));
 assert.ok(m.scroll<=m.width+8,'document horizontally overflows: '+JSON.stringify(m));
 if(!mobile)assert.ok(m.main.x>=m.side.right-4,'sidebar overlaps main content: '+JSON.stringify(m));
}
// The same desktop sidebar follows the active view. Check the rendered SVG
// and colors after the background transition, including direct archive links.
async function checkDesktopMenu(page,selected,theme){
 const archive=selected.startsWith('archiveNav'),cup=selected==='cupToggleSide';
 const {menu,dark,cupColor,cupOn,radii,settingsSize}=await page.locator('#viewToggleWrap').evaluate(async nav=>{
  const toggle=document.getElementById('cupToggleSide');
  const controls=[...nav.querySelectorAll(':scope > .view-toggle-btn')].filter(b=>b.clientHeight);
  const transitions=[...controls,toggle].flatMap(b=>b.getAnimations()).filter(a=>a.transitionProperty==='background-color');
  await Promise.allSettled(transitions.map(a=>a.finished));
  const menu=controls.map(b=>{
   const icon=b.querySelector('.side-nav-icon'),label=[...b.querySelectorAll('.lbl')].find(n=>n.getClientRects().length);
   const art=icon.querySelector('.nav-pc-art'),standard=icon.querySelector('.nav-standard');
   const box=b.getBoundingClientRect(),style=getComputedStyle(b),r=label.getBoundingClientRect();
   return {id:b.id||'community',bg:style.backgroundColor,radius:style.borderRadius,active:b.classList.contains('active'),
    color:getComputedStyle(art).color,size:icon.getBoundingClientRect().width,
    visible:getComputedStyle(art).display!=='none'&&art.getBoundingClientRect().width>0&&getComputedStyle(standard).display==='none',
    fits:r.left>=box.left-1&&r.right<=box.right+1&&r.bottom<=box.bottom+1&&r.top>=box.top-1};
  });
  const radii=[document.getElementById('sideSeasonRow'),toggle].map(el=>getComputedStyle(el).borderRadius);
  const settingsSize=getComputedStyle(document.getElementById('themeBtn')).fontSize;
  return {menu,dark:document.documentElement.dataset.theme==='dark',cupColor:getComputedStyle(toggle).backgroundColor,
   cupOn:toggle.getAttribute('aria-pressed')==='true',radii,settingsSize};
 });
 if(theme)assert.equal(dark,theme==='dark');
 // Match a fresh desktop home load, including when returning from another view.
 assert.deepEqual(radii,['6px','5px'],'season and cup corners on '+selected);
 assert.equal(settingsSize,'10.5px','sidebar settings on '+selected);
 assert.equal(menu.length,archive?4:12);
 if(archive)assert.deepEqual(menu.map(btn=>btn.id),['archiveNavMain','archiveNavWeekly','archiveNavClubs','archiveNavScorers']);
 assert.ok(menu.every(row=>row.visible&&row.fits&&row.radius==='12px'),JSON.stringify(menu));
 assert.equal(new Set(menu.map(row=>row.color)).size,archive?1:4,'icon palette for '+selected);
 assert.ok(menu.every(row=>row.size===(['viewRankBtn','viewLeagueInfoBtn','archiveNavMain'].includes(row.id)?18:22)));
 assert.deepEqual(menu.filter(row=>row.active).map(row=>row.id),cup?[]:[selected]);
 assert.equal(cupOn,cup);
 const active=dark?'rgb(36, 70, 116)':'rgb(223, 237, 255)';
 assert.equal(cup?cupColor:menu.find(row=>row.id===selected).bg,active);
 // The initial home has no hovered tile, even when a mouse is attached.
 if(theme)assert.ok(menu.filter(row=>!row.active).every(row=>row.bg===(dark?'rgb(38, 50, 69)':'rgb(245, 247, 251)')),JSON.stringify(menu));
}
async function navigate(page,view,mobile){
 // The mobile tab bar intentionally hides on downward scrolling. Return to
 // the top with an upward scroll before exercising the real navigation.
 if(mobile){
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.waitForFunction(()=>{const b=document.querySelector('#mTabbar');return b&&!b.classList.contains('is-hidden')&&b.getBoundingClientRect().top<window.innerHeight;},{},{timeout:10000});
 }
 const button={rank:'viewRankBtn',leagueRank:'viewLeagueRankBtn',leagueInfo:'viewLeagueInfoBtn',rounds:'viewRoundsBtn',stats:'viewStatsBtn',scorers:'viewScorersBtn',squad:'viewSquadBtn',predict:'viewPredictBtn',report:'viewReportBtn'}[view];
 if(!mobile)await page.locator('#'+button).click({timeout:10000});
 else if(['rank','leagueRank','rounds','stats'].includes(view)){
  await page.locator('#mTabbar [data-view="'+view+'"]').click({timeout:10000});
 }else{
  await page.locator('#mTabbar [data-view="more"]').click({timeout:10000});
  await visible(page,'#moreSheetModal');
  await page.locator('#moreSheetModal [data-view="'+view+'"]').click({timeout:10000});
 }
 if(view==='report'){
  const enabled=await page.evaluate(()=>window.UTD_CHITEKO_PUBLIC_FEED_ENABLED===true||!!window.UTD_CHITEKO_NEWS_FEED);
  if(enabled){
   await visible(page,'#chitekoNewsView');
   await page.waitForFunction(()=>document.getElementById('chitekoNewsTab')?.getAttribute('aria-selected')==='true');
   await page.waitForFunction(()=>location.hash==='#/news');
   await analyticsScreen(page,'news',{screen_key:'news/list',screen_tab:'list'});
   if(await page.evaluate(()=>window.UTD_CHITEKO_PUBLIC_FEED_ENABLED===true&&!window.UTD_CHITEKO_NEWS_FEED)){
    await visible(page,'#chitekoNewsView .ur-desk [data-record="race"]');
    await visible(page,'#chitekoNewsView .ur-week > summary');
    await visible(page,'#chitekoNewsView .ur-local > summary');
    assert.equal(await page.locator('#chitekoNewsView .ur-column').count(),5);
    assert.equal(await page.locator('#chitekoNewsView .ur-desk').count(),1);
   }
   await page.locator('#chitekoReportTab').click({timeout:10000});
   await visible(page,'#chitekoReportPanel #reportView');
   assert.equal(await page.locator('#chitekoReportTab').getAttribute('aria-selected'),'true');
   assert.equal(new URL(page.url()).hash,'#/news/report');
   console.log((mobile?'Mobile':'Desktop')+' report path: active news hub → weekly report');
  }else{
   await visible(page,'#reportView');
   assert.equal(await page.locator('#reportView').evaluate(e=>e.parentElement.id),'mainContent');
   assert.equal(await page.locator('#chitekoNewsView').isVisible(),false);
   assert.equal(new URL(page.url()).hash,'#/report');
  }
 }
 await visible(page,'#'+view+'View');
 if(!mobile)await checkDesktopMenu(page,button);
}
try{
 for(const mobile of [false,true]){
  const label=mobile?'mobile-390':'desktop-1440';
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
  await blockAnalytics(context);
  const page=await context.newPage();
  const pageErrors=[];
  page.on('pageerror',e=>pageErrors.push(e.message));
  page.on('response',r=>{
   if(sameSite(r.url())&&r.status()>=400&&['script','stylesheet'].includes(r.request().resourceType()))pageErrors.push('Local asset HTTP '+r.status()+' '+new URL(r.url()).pathname);
  });
  try{
   await run(label+' homepage and layout',async()=>{
    const response=await page.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
    assert.ok(response?.ok(),'homepage HTTP error');
    await filled(page,'#mainMiniTableBody');
    if(base.hostname==='127.0.0.1'){
     await page.waitForFunction(()=>Array.from(document.querySelectorAll('#mainMiniTableBody img[srcset]')).some(img=>img.complete&&img.naturalWidth>0&&img.currentSrc.includes('/crest-assets/')));
     const logos=await page.locator('#mainMiniTableBody img[srcset]').evaluateAll(imgs=>imgs.map(img=>({src:img.getAttribute('src'),current:img.currentSrc,width:img.naturalWidth})));
     assert.ok(logos.length>=10,'responsive league crests missing');
     assert.ok(logos.every(img=>img.src&&!img.src.includes('crest-assets/')),'original fallback lost');
     console.log(label+' responsive crests: '+JSON.stringify(logos));
     // The legacy strips still supply responsive fixture images. Verify both them
     // and the active controls on the redesigned home page.
     await page.waitForFunction(()=>['homeRecentStrip','homeUpcomingStrip'].every(id=>document.getElementById(id)?.children.length>0),null,{timeout:20000});
     await page.waitForFunction(()=>Array.from(document.querySelectorAll('#homeRecentStrip img.home-match-crest, #homeUpcomingStrip img.home-match-crest')).some(img=>img.hasAttribute('srcset')&&img.complete&&img.naturalWidth>0&&img.currentSrc.includes('/crest-assets/')),null,{timeout:20000});
     const strips=await page.locator('img.home-match-crest').evaluateAll(imgs=>imgs.filter(img=>/\.(webp|png|jpe?g)(?:[?#].*)?$/i.test(img.getAttribute('src')||'')).map(img=>({src:img.getAttribute('src'),srcset:img.getAttribute('srcset'),current:img.currentSrc})));
     assert.ok(strips.length>0,'home match raster crests missing');
     assert.ok(strips.every(img=>img.srcset),'home match crest missing responsive source');
     console.log(label+' home match crests: '+JSON.stringify(strips));
     assert.equal(await page.locator('img.league-logo[srcset],img.archive-hero-logo[srcset]').count(),2,'static NRFA responsive sources missing');
     await filled(page,'#cuHomeActions');
     const actions=await page.locator('#cuHomeActions a').evaluateAll(links=>links.map(a=>a.hash));
     assert.equal(actions.length,3);
     assert.match(actions[0],/^#\/(?:match|cup|friendly)\//);
     assert.deepEqual(actions.slice(1),['#/predict/outlook','#/club/chizumulu-united-fc']);
     assert.equal(await page.locator('.home-matches-row').first().isVisible(),false);
     const schedule=page.locator('#cuHomeSchedule');
     if(mobile)assert.equal(await schedule.locator('.cuw-match').count(),0);
     else if(!await schedule.locator('.cuw-feed').count()){
      assert.ok(await schedule.locator('.cuw-head a[href="#/rounds"]').isVisible());
      assert.equal(await schedule.locator('.cuw-match').first().getAttribute('href'),actions[0]);
      assert.equal(await page.locator('#cuHomeRecent a').last().getAttribute('href'),actions[0]);
      assert.ok(await schedule.locator('.cuw-match img').evaluateAll(images=>images.length>0&&images.every(img=>img.getAttribute('src'))));
     }
     const fonts=await page.evaluate(async()=>{
      const style=document.getElementById('utd-pretendard-fonts');
      const faces=style?.sheet?.cssRules.length||0;
      const loaded=await document.fonts.load('600 16px "Pretendard Variable"','NRFA 2026 치주물루');
      return {faces,loaded:loaded.length,status:loaded.every(f=>f.status==='loaded'),
       fontFamily:getComputedStyle(document.body).fontFamily,
       localRequests:performance.getEntriesByType('resource').filter(e=>e.name.includes('/fonts/pretendard/')).map(e=>e.name),
       googleMedia:document.querySelector('link[href*="fonts.googleapis.com/css2?family=Noto"]')?.media};
     });
     const initial=await page.evaluate(()=>{
      const preload=Array.from(document.querySelectorAll('link[rel="preload"][as="script"],link[rel="preload"][as="style"]')).map(e=>({url:e.href,as:e.as}));
      const scripts=Array.from(document.scripts).map(e=>e.src);
      const styles=Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(e=>e.href);
      return {hiddenTableRows:document.querySelectorAll('#leagueTableBody tr').length,
       heroReady:!document.getElementById('nextMatchStrip').hasAttribute('aria-busy'),
       preloads:preload.map(p=>({url:p.url,matched:(p.as==='script'?scripts:styles).includes(p.url)})),
       };
     });
     assert.equal(initial.hiddenTableRows,0,'hidden league table rendered eagerly');
     assert.ok(initial.heroReady,'next match card not initialized');
     assert.equal(initial.preloads.length,3,'critical preload missing');
     assert.ok(initial.preloads.every(p=>p.matched),'preload URL does not match actual resource');
     console.log(label+' initial render: '+JSON.stringify(initial));
     assert.equal(fonts.faces,92,'Pretendard font declarations missing');
     assert.ok(fonts.loaded>0&&fonts.status,'Pretendard sample failed to load');
     assert.match(fonts.fontFamily,/Pretendard Variable/);
     assert.ok(fonts.localRequests.some(url=>url.endsWith('.woff2')),'no local WOFF2 request');
     assert.ok(!fonts.localRequests.some(url=>url.endsWith('.css')),'redundant font CSS request');
     assert.ok(['print','all'].includes(fonts.googleMedia),'Google fallback stylesheet missing');
     console.log(label+' font delivery: '+JSON.stringify(fonts));

    }
    await dismiss(page);
    await visible(page,'#rankView');
    await visible(page,mobile?'#mTabbar':'#appSidebar');
    await layout(page,mobile);
    await analyticsScreen(page,'home',{entry_type:'entry'});
    assert.equal(await page.evaluate(()=>typeof window.UTDFan?.followEntries),'function','personal match features did not start');
    await checkHomeReports(page);
    assert.equal((await analyticsEvents(page)).length,1,'initial home must count once');
   });
   if(base.hostname==='127.0.0.1') await run(label+' official result and live timeline regression',async()=>{
    const result=await page.evaluate(()=>{
     // A finalized round moves from scheduledRounds to roundsData. Mutate the real row, not a display copy.
     const fixture=[...Object.values(roundsData),...Object.values(scheduledRounds)].flat()
      .find(m=>!m.movedToWeek&&m.fixtureId==='utd-2026.chizumulu-united-fc.lube-masters-fc');
     if(!fixture)throw Error('Expected a fixture for the official result transition');
     const kickoffMs=kickoffUTCMillis(fixture.kickoffDate,fixture.kickoffTime);
     const previous={now:Date.now,ctx:nmsStripLiveCtx,cache:leagueLiveRenderedCache,pc:nmsLiveIsPc};
     const official={homeScore:fixture.homeScore,awayScore:fixture.awayScore,forfeit:fixture.forfeit};
     const {homeEn,awayEn}=fixture;
     const match={
      homeTeam:{name:awayEn},awayTeam:{name:homeEn},status:'live',score:{home:1,away:2},
      goals:[{minuteText:"12'",scorer:'Test scorer'}],
      events:[{type:'yellow',minuteText:"45+2'",players:['Test booking']},
       {type:'sub',minuteText:"60'",players:['Test substitute']}]
     };
     const container=document.createElement('div');
     try{
      Date.now=()=>kickoffMs+120*60*1000;
      nmsLiveIsPc=()=>false;
      nmsStripLiveCtx={homeEn,awayEn,kickoffMs};
      leagueLiveRenderedCache=[match];
      fixture.homeScore=null;fixture.awayScore=null;fixture.forfeit=false;
      const live=reconcileLeagueLiveResult(match,new Set());
      nmsSyncMobileFeed(container,live);
      const details=container.querySelector('details');
      details.open=true;
      nmsSyncMobileFeed(container,{...live,events:[...match.events,{type:'end',minuteText:"90'"}]});
      const timeline={
       timestamps:[...container.querySelectorAll('details .nmc-feed-time')].map(e=>e.textContent),
       open:container.querySelector('details').open,
       icons:container.querySelectorAll('details .nmc-feed-icon :is(svg,.ev-card)').length
      };
      nmsSyncMobileFeed(container,{...live,events:[],goals:[]});
      const empty={notice:container.querySelectorAll('.nmc-feed-empty').length,toggle:!!container.querySelector('details')};
      fixture.homeScore=2;fixture.awayScore=0;
      const recorded=reconcileLeagueLiveResult({...match,pendingTableResult:true},new Set());
      nmsSyncMobileFeed(container,recorded);
      const normalRecords=container.querySelectorAll('details .nmc-feed-row').length;
      fixture.homeScore=3;fixture.forfeit=true;
      const forfeited=reconcileLeagueLiveResult({...match,pendingTableResult:true},new Set());
      nmsSyncMobileFeed(container,findNextMatchStripLiveMatch());
      return {live:live.status,recorded:recorded.status,score:recorded.score,pending:recorded.pendingTableResult,
       timeline,empty,normalRecords,forfeited,feedAfterForfeit:container.childElementCount};
     }finally{
      Object.assign(fixture,official);
      Date.now=previous.now;nmsStripLiveCtx=previous.ctx;leagueLiveRenderedCache=previous.cache;nmsLiveIsPc=previous.pc;
     }
    });
    assert.equal(result.live,'live');
    assert.equal(result.timeline.timestamps.length,4);
    assert.match(result.timeline.timestamps[2],/^45\+2/);
    assert.ok(result.timeline.icons>=3);
    assert.equal(result.timeline.open,true);
    assert.deepEqual(result.empty,{notice:1,toggle:false});
    assert.equal(result.recorded,'full_time');
    assert.deepEqual(result.score,{home:0,away:2});
    assert.equal(result.pending,false);
    assert.equal(result.normalRecords,3);
    assert.equal(result.forfeited,null);
    assert.equal(result.feedAfterForfeit,0);
   });
   if(base.hostname==='127.0.0.1') await run(label+' compact live team names and panel',async()=>{
    const result=await page.evaluate(()=>{
     const strip=document.getElementById('nextMatchStrip');
     const short=strip?.querySelector('.nmh-team .nm-short'),full=strip?.querySelector('.nmh-team .nm-full');
     if(!short||!full)throw Error('Next match team names missing');
     const wasLive=strip.classList.contains('nms-live');
     const shown=e=>getComputedStyle(e).display!=='none';
     const read=()=>({short:shown(short),full:shown(full)});
     try{
      strip.classList.remove('nms-live');const scheduled=read();
      strip.classList.add('nms-live');const live=read();
      // Measure the same schedule slot the view uses for Chizumulu commentary.
      const hero=document.getElementById('nmHero'),panel=document.getElementById('cuHomeSchedule');
      const ownLive=findNextMatchStripLiveMatch,context=nmsStripLiveCtx,active=hero.classList.contains('nm-hero-live');
      try{
       hero.classList.add('nm-hero-live');
       nmsStripLiveCtx={homeEn:'Chizumulu United FC',awayEn:'Lube Masters FC',kickoffMs:Date.now()};
       findNextMatchStripLiveMatch=()=>({homeTeam:{name:nmsStripLiveCtx.homeEn},awayTeam:{name:nmsStripLiveCtx.awayEn},
        status:'live',minute:50,score:{home:0,away:0},events:[{type:'yellow',minuteText:"45+2'",players:['Test booking']}]});
       renderCuHomeWidgets();
       const left=strip.getBoundingClientRect(),right=panel.getBoundingClientRect();
       const feed=panel.querySelector('.cuw-feed[role="region"][tabindex="0"]');
       return {scheduled,live,share:right.width/(left.width+right.width),gap:right.x-left.right,
        feed:!!feed?.offsetHeight && feed.querySelector('.cuw-event b')?.textContent.includes('45+2')};
      }finally{
       hero.classList.toggle('nm-hero-live',active);
       findNextMatchStripLiveMatch=ownLive;nmsStripLiveCtx=context;renderCuHomeWidgets();
      }
     }finally{strip.classList.toggle('nms-live',wasLive);}
    });
    assert.deepEqual(result.scheduled,mobile?{short:true,full:false}:{short:false,full:true});
    assert.deepEqual(result.live,{short:true,full:false});
    assert.equal(result.feed,true,'live commentary with stoppage time missing');
    if(!mobile){
     assert.ok(Math.abs(result.share-.30)<.005,'live feed must occupy 30%: '+JSON.stringify(result));
     assert.ok(Math.abs(result.gap-8)<=1,'incorrect gap before live feed');
    }
   });
   if(mobile&&base.hostname==='127.0.0.1') await run(label+' shared mobile crest and name rows',async()=>{
    const result=await page.evaluate(()=>{
     const original=document.getElementById('nextMatchStrip');
     const probe=original.cloneNode(true);
     probe.style.cssText='position:fixed;left:-10000px;top:0;visibility:hidden;width:'+original.getBoundingClientRect().width+'px';
     original.parentElement.append(probe);
     try{
      const teams=[...probe.querySelectorAll('.nmh-top > .nmh-team')];
      const names=teams.map(t=>t.querySelector(':scope > span:not(.nmh-crest):not(.nms-opp-rank):not(.skeleton-crest)'));
      const crests=teams.map(t=>t.querySelector(':scope > .nmh-crest'));
      probe.classList.remove('nms-live');
      teams.forEach(t=>t.querySelectorAll(':scope > .nmh-live-goals,:scope > .nms-opp-rank').forEach(x=>x.remove()));
      names[0].textContent='치주물루';
      names[1].textContent='카롱가 파이리츠 유나이티드';
      const rank=document.createElement('span');
      rank.className='nms-opp-rank';rank.textContent='2위';teams[0].append(rank);
      const measure=()=>({crest:Math.abs(crests[0].getBoundingClientRect().top-crests[1].getBoundingClientRect().top),name:Math.abs(names[0].getBoundingClientRect().top-names[1].getBoundingClientRect().top)});
      const scheduled=measure();
      probe.classList.add('nms-live');
      const scorers=document.createElement('div');scorers.className='nmh-live-goals';scorers.textContent='35′ Enosi';teams[1].append(scorers);
      const live=measure();
      return {scheduled,live};
     }finally{probe.remove();}
    });
    for(const [state,delta] of Object.entries(result)){
     assert.ok(delta.crest<=1&&delta.name<=1,state+' mobile identity heights differ: '+JSON.stringify(delta));
    }
   });
   if(base.hostname==='127.0.0.1') await run(label+' live scorer duplicate regression',async()=>{
    const result=await page.evaluate(()=>{
     const h='Chihame All Stars FC',a='Raiply FC';
     const match={homeTeam:{name:h},awayTeam:{name:a},score:{home:1,away:5},status:'live',minute:30};
     const goal=(name,minuteText,count=1,team=a)=>({type:'goal',team,minuteText,players:[{name,role:'scorer',count}]});
     const events=[goal('Pilirani Matupi','',1,h),goal("Davie Ng'oma","8'",2),goal('Test Scorer B','11th minute',2),goal('Gracious Yassin',"15'",2)];
     const apply=ev=>applyLeagueScorerCounts(ev,new Map());
     const attach=(raw,score=match.score,status='live')=>attachLeagueGoalEvents([{...match,score,status}], [{homeNameEn:h,awayNameEn:a,match:{homeScore:score.home,awayScore:score.away,status,events:normalizeLeagueGoalEvents(raw)}}])[0];
     const snapshot=attach(events.map(apply));
     const normal=attach([goal("Davie Ng'oma","8'"),goal("Davie Ng'oma","18'"),goal("Davie Ng'oma","18th minute"),goal('Gracious Yassin',"45+2'"),goal('Gracious Yassin',"45+3'")],{home:0,away:4});
     const brace=attach([applyLeagueScorerCounts(goal("Davie Ng'oma","8'"),new Map([[leagueScorerNameKey("Davie Ng'oma"),2]]))],{home:0,away:2});
     const summary=attach([goal("Davie Ng'oma","8'"),goal("Davie Ng'oma",'',1),goal("Davie Ng'oma",'',3)],{home:0,away:3},'full_time');
     const alias=attach([goal("Davie Ng'oma","8'",2,'Raiply FC'),goal("Davie Ng'oma","8th minute",2,'Raiply')],{home:0,away:1});
     const actual=attach([
      goal('Pilirani Matupi','',1,h),
      ...['Raiply FC','RAIPLY'].flatMap(team=>[goal("Davie Ng'oma",'8',1,team),goal('Zakalia Mphamba','11',1,team),goal('Gracious Yassin','15',1,team)]),
      goal("Davie Ng'oma",'',2),goal('Jason Zimba','')
     ],{home:1,away:5},'full_time');
     // Exercise actual renderer in an isolated DOM snapshot and restore its
     // live window guard and original cache immediately; no API/state write.
     const originalWindow=isLeagueMatchInLiveWindow,originalCache=leagueLiveRenderedCache;
     const originalOrientation=normalizeLeagueMatchOrientation;
     const wrap=document.getElementById('leagueLiveTicker'),scroller=document.getElementById('leagueLiveTickerScroller');
     const disclosure=wrap.querySelector('#utdLeagueScorers');
     const readScorers=match=>{
      renderLeagueLiveTicker([match]);
      const button=scroller.querySelector('button.ur-match');
      if(!button||!disclosure.hidden||button.getAttribute('aria-expanded')!=='false')throw Error('Scorers must start collapsed');
      button.click();
      if(disclosure.hidden||button.getAttribute('aria-expanded')!=='true')throw Error('Scorers did not open');
      const rows=[...disclosure.querySelectorAll('.ur-side .nmh-live-goal')].map(e=>e.textContent.trim());
      disclosure.querySelector('.ur-close').click();
      if(!disclosure.hidden||button.getAttribute('aria-expanded')!=='false')throw Error('Scorers did not close');
      return rows;
     };
     let rows=[],actualRows=[];
     try{
      isLeagueMatchInLiveWindow=()=>true;
      normalizeLeagueMatchOrientation=m=>m;
      rows=readScorers(snapshot);
      actualRows=readScorers(actual);
     }finally{
      isLeagueMatchInLiveWindow=originalWindow;
      normalizeLeagueMatchOrientation=originalOrientation;
      renderLeagueLiveTicker(originalCache);
     }
     return {snapshot,normal,brace,summary,alias,rows,actual,actualRows};
    });
    assert.deepEqual(result.snapshot.score,{home:1,away:5});
    assert.equal(result.snapshot.goals.filter(g=>!g.isHome).length,3);
    assert.deepEqual(result.snapshot.goals.filter(g=>!g.isHome).map(g=>g.minuteText),["8'","11th minute","15'"]);
    assert.equal(result.normal.goals.length,4);
    assert.equal(result.brace.goals.length,2);
    assert.equal(result.brace.goals.filter(g=>g.minuteText).length,1);
    assert.equal(result.summary.goals.length,3);
    assert.equal(result.summary.goals.filter(g=>g.minuteText).length,1);
    assert.equal(result.alias.goals.length,1);
    assert.equal(result.rows.length,4);
    assert.equal(result.actual.goals.filter(g=>!g.isHome).length,5);
    assert.equal(result.actual.goals.filter(g=>g.isHome).length,1);
    assert.equal(result.actualRows.length,5);
    assert.equal(result.actualRows.filter(r=>/×2/.test(r)).length,1);
    // The compact disclosure only prints a multiplier for multiple goals.
    assert.equal(result.actualRows.filter(r=>r&&!r.includes('×')).length,4);
    assert.ok(result.rows.every(r=>r&&!r.includes('×')),'rendered duplicate scorer counts: '+JSON.stringify(result.rows));
    assert.equal(new Set(result.rows).size,4);
    assert.equal(new Set(result.actualRows).size,5);
    console.log(label+' scorer duplicate reproduction: '+JSON.stringify({score:result.snapshot.score,rows:result.rows,normalMultiGoals:result.normal.goals.length,brace:result.brace.goals.length,summary:result.summary.goals.length,alias:result.alias.goals.length,actualRows:result.actualRows}));
   });
   for(const [view,selector] of [['leagueRank','#leagueTableBody'],['rounds','#roundMatchList'],['scorers','#scorersTableBody'],['squad','#teamInfoRecordTab'],['report','#reportViewContent'],['predict','#predictTableBody']]){
    await run(label+' '+view,async()=>{
     await dismiss(page);
     await navigate(page,view,mobile);
     await filled(page,selector);
     await analyticsScreen(page,({leagueRank:'league',squad:'club'})[view]||view);
     if(view==='rounds'){
      const active=page.locator('#roundTabBar .round-tab-btn.active .lbl');
      const header=await page.locator('#weekLabel').textContent();
      assert.equal(await active.textContent(),header,'schedule opens on the header week');
      const other=page.locator('#roundTabBar .round-tab-btn:not(.active)').first();
      const otherLabel=await other.textContent();
      await actPastNewsNotice(page,()=>other.click({timeout:5000}));
      assert.equal(await active.textContent(),otherLabel,'manual week selection');
      await clickPastNewsNotice(page,'#roundCurrentBtn');
      assert.equal(await active.textContent(),header,'Current week returns to the header week');
     }
     if(view==='squad')await visible(page,'#utdFanTeam [data-uf-follow]');
     if(view==='report'){
      await visible(page,'#reportView .report-grid');
      await filled(page,'#reportView .report-card-result');
      await filled(page,'#reportView .report-card-prediction');
      assert.equal(await page.locator('#reportView').count(),1);
      const inNews=await page.locator('#chitekoReportPanel #reportView').count()===1;
      assert.equal(new URL(page.url()).hash,inNews?'#/news/report':'#/report');
     }
     if(view==='leagueRank'){
      if(base.hostname==='127.0.0.1'){
       const result=await page.evaluate(async()=>{
        const scroller=document.getElementById('rankTableScroller'),wrap=document.getElementById('rankTableFade');
        const wait=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        if(!scroller||!wrap)throw Error('rank scroll hint missing');
        const original=scroller.scrollLeft;
        scroller.scrollLeft=0;scroller.dispatchEvent(new Event('scroll'));await wait();
        const max=scroller.scrollWidth-scroller.clientWidth;
        const start={left:wrap.classList.contains('show-left'),right:wrap.classList.contains('show-right')};
        scroller.scrollLeft=max;scroller.dispatchEvent(new Event('scroll'));await wait();
        const end={left:wrap.classList.contains('show-left'),right:wrap.classList.contains('show-right')};
        scroller.scrollLeft=original;scroller.dispatchEvent(new Event('scroll'));await wait();
        return {max,start,end};
       });
       assert.equal(result.start.left,false,'left scroll hint at start');
       assert.equal(result.start.right,result.max>4,'right scroll hint at start');
       assert.equal(result.end.right,false,'right scroll hint at end');
       assert.equal(result.end.left,result.max>4,'left scroll hint at end');
       console.log(label+' scroll fade batching: '+JSON.stringify(result));
      }
      const count=(await analyticsEvents(page)).length;
      await page.evaluate(()=>{window.showView('leagueRank');window.showView('leagueRank')});
      await page.waitForTimeout(100);
      assert.equal((await analyticsEvents(page)).length,count,'re-render must not add a screen view');
     }
     if(view==='squad'){
      await page.locator('#tiAboutBtn').click({timeout:10000});
      await visible(page,'#tiSection-about #csClubLocation');
      assert.equal(await page.locator('#csClubLocation strong').getAttribute('data-ko'),"말라위 북부주 리코마현 치주물루섬 치테코 지역");
      assert.match(await page.locator('#csClubLocation strong').textContent(),/치테코|Chiteko/);
      const locationFits=await page.locator('#csClubLocation').evaluate(e=>e.scrollWidth<=e.clientWidth+2);
      assert.ok(locationFits,'club location must fit the about facts card');
      await page.locator('#tiSquadBtn').click({timeout:10000});
      await filled(page,'#squadGroups');
      await analyticsScreen(page,'club',{screen_tab:'squad'});
     }
    });
   }
   await run(label+' league information',async()=>{
    await dismiss(page);
    await navigate(page,'leagueInfo',mobile);
    await page.waitForFunction(()=>location.hash==='#/league-info');
    assert.equal(await page.locator('#leagueRankView [onclick*="leagueInfo"]').count(),0,'no league info shortcut in ranking');
    assert.equal(await page.locator('#liClubCount').textContent(),await page.evaluate(()=>String(leagueData.length)));
    assert.equal(await page.locator('#li-panel-overview').isVisible(),true);
    if(mobile)assert.equal(await page.locator('#mTabbar .m-tab[data-view="more"]').getAttribute('aria-current'),'page');
    // Every tab must fill the same main content frame, even with short text.
    for(const tab of ['overview','structure','clubs','organizer','sponsor','history']){
     await page.locator('#li-tab-'+tab).click();
     await visible(page,'#li-panel-'+tab);
     const frame=await page.evaluate(()=>{
      const box=id=>document.getElementById(id).getBoundingClientRect();
      const main=box('mainContent'),view=box('leagueInfoView'),panel=box('li-panel-'+document.querySelector('#leagueInfoView [aria-selected="true"]').dataset.liTab);
      const hero=document.querySelector('#leagueInfoView .li-hero').getBoundingClientRect();
      return {mainWidth:main.width,mainLeft:main.left,viewWidth:view.width,viewLeft:view.left,panelWidth:panel.width,heroWidth:hero.width};
     });
     assert.ok(Math.abs(frame.viewWidth-frame.mainWidth)<=2&&Math.abs(frame.viewLeft-frame.mainLeft)<=2,label+' league info '+tab+' must fill main frame: '+JSON.stringify(frame));
     assert.ok(Math.abs(frame.panelWidth-frame.viewWidth)<=2&&Math.abs(frame.heroWidth-frame.viewWidth)<=2,label+' league info '+tab+' must preserve panel/header width: '+JSON.stringify(frame));
    }
    await page.locator('#li-tab-overview').click();
    await page.locator('#li-tab-structure').click();
    await visible(page,'#li-panel-structure');
    assert.equal(await page.locator('#li-panel-overview').isVisible(),false);
    assert.equal(await page.locator('#liGames').textContent(),await page.evaluate(()=>String((leagueData.length-1)*2)));
    await visible(page,'#liNationalExchange');
    assert.equal(await page.locator('#liRegionalChampions .lbl').count(),4);
    assert.match(await page.locator('#liNdlPromoted').textContent(),/4/);
    assert.match(await page.locator('#liNdlRelegated').textContent(),/4/);
    assert.equal(await page.locator('#liNationalExchange a[href^="https://fam.mw/"]').count(),2);
    await page.locator('#li-tab-clubs').click();
    await visible(page,'#liClubGrid');
    assert.equal(await page.locator('#liClubGrid .li-club').count(),await page.evaluate(()=>leagueData.length));
    assert.equal(await page.locator('#liClubGrid .li-club.is-mine').count(),1);
    await layout(page,mobile);
    await page.screenshot({path:join(out,label+'-league-info-clubs.png'),animations:'disabled'});
    await page.locator('#li-tab-sponsor').click();
    await visible(page,'#li-panel-sponsor');
    assert.match(await page.locator('#li-panel-sponsor').textContent(),/K70M/);
    await page.locator('#li-tab-clubs').click();
    await page.locator('#liClubGrid .li-club.is-mine').click();
    await visible(page,'#squadView');
    assert.equal(await page.locator('#leagueInfoView').isVisible(),false);
    await page.waitForFunction(()=>location.hash.startsWith('#/club/'));
    await page.goBack();
    await visible(page,'#leagueInfoView');
    await page.reload({waitUntil:'domcontentloaded'});
    await visible(page,'#leagueInfoView');
    await dismiss(page);
    await page.evaluate(()=>showCupView());
    await visible(page,'#cupView');
    assert.equal(await page.locator('#leagueInfoView').isVisible(),false);
    await navigate(page,'rank',mobile);
   });
   await run(label+' FA Cup',async()=>{
    await dismiss(page);
    await page.locator(mobile?'[data-ue-cup="faCup2627"]':'#cupToggleSide').click({timeout:10000});
    await filled(page,'#cupViewContent');
    await visible(page,'#cupView');
    if(!mobile)await checkDesktopMenu(page,'cupToggleSide');
    const first=await analyticsScreen(page,'cup');
    assert.ok(['faCup2627','mmbelwaCup'].includes(first.competition_id));
    await page.locator('#cupViewContent .cup-chip[onclick*="mmbelwaCup"]').click({timeout:10000});
    await analyticsScreen(page,'cup',{competition_id:'mmbelwaCup'});
    await page.locator('#cupTabsWrap [data-cup-tab="teams"]').click({timeout:10000});
    await analyticsScreen(page,'cup',{competition_id:'mmbelwaCup',screen_tab:'teams'});
   });
   await run(label+' poster canvas module',async()=>{
    const ok=await page.evaluate(async()=>{
     if(!window.MatchPoster){
      await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='poster.js';s.onload=resolve;s.onerror=()=>reject(Error('poster script failed'));document.head.append(s)});
     }
     const p=window.MatchPoster,c=document.createElement('canvas');
     c.width=p.SIZE.w;c.height=p.SIZE.h;const ctx=c.getContext('2d');
     p.drawResultPoster(ctx,c.width,c.height,{homeKo:'테스트 홈',awayKo:'테스트 원정',homeScore:2,awayScore:1,result:'W',isKorean:true,roundLabel:'TEST',weekLabel:'TEST',homeScorers:[],awayScorers:[]});
     return c.toDataURL('image/png').length>1000&&ctx.getImageData(20,20,1,1).data[3]>0;
    });
    assert.ok(ok,'poster canvas did not render');
   });
   await run(label+' analytics deep link and privacy',async()=>{
    const deep=await context.newPage();
    try {
     await deep.goto(new URL('#/club/chizumulu-united-fc/squad',base).href,{waitUntil:'domcontentloaded',timeout:45000});
     await analyticsScreen(deep,'club',{team_id:'chizumulu-united-fc',screen_tab:'squad',entry_type:'entry'});
     const events=await analyticsEvents(deep);
     assert.equal(events.length,1,'deep link must not count home first');
     assert.ok(events.every(e=>!e.page_location.includes('#')&&!e.page_location.includes('?')));
    }finally{await deep.close()}
   });
   await run(label+' league forecast prior and accuracy report',async()=>{
    const model=await context.newPage();
    try {
     await model.goto(new URL('#/predict/model',base).href,{waitUntil:'domcontentloaded',timeout:45000});
     await visible(model,'#aiTrackSummary .ai-track-chip-val');
     const result=await model.evaluate(()=>{
      const track=computeAiPredictionTrackRecord();
      const home='Chizumulu United FC', away='Euthini Veterans FC';
      const forecast=predictSingleMatch(home,null,away,null);
      const prior=leagueStrengthsForFixtures(computeTeamHomeAwayStrengths([]),0)(home,away);
      const hits=track.rows.filter(r=>!r.lowConfidence&&r.wdlCorrect).length;
      return {
       homeBaseline:prior.homeBaseline, awayBaseline:prior.awayBaseline,
       priorAttack:prior.teamHomeAway[home].homeAttack,
       chances:[forecast.homeWinPct,forecast.drawPct,forecast.awayWinPct],
       evaluated:track.summary.n, hits, all:track.summaryAll.n,
       brier:track.summary.avgBrierScore, scored:collectPredictionMatches().filter(m=>m.kickoffDate).length
      };
     });
     assert.ok(Math.abs(result.homeBaseline-467/229)<1e-10&&Math.abs(result.awayBaseline-226/229)<1e-10);
     assert.notEqual(result.priorAttack,1);
     assert.ok(result.chances.every(x=>x>=0&&x<=100));
     assert.ok(Math.abs(result.chances.reduce((a,b)=>a+b,0)-100)<1e-7);
     assert.equal(result.all,result.scored);
     assert.equal(await model.locator('#aiTrackSummary .ai-track-chip-val').first().textContent(),(100*result.hits/result.evaluated).toFixed(1)+'%');
     assert.equal(await model.locator('#uxTrackErrors .ai-track-chip-val').nth(1).textContent(),result.brier.toFixed(3));
     console.log(label+' 25/26 prior check '+JSON.stringify(result));
    }finally{await model.close()}
   });
   await run(label+' archive navigation and history',async()=>{
    const archive=await context.newPage();
    const archiveErrors=[];
    archive.on('pageerror',e=>archiveErrors.push(e.message));
    try {
     await archive.goto(new URL('#/archive/weekly',base).href,{waitUntil:'domcontentloaded',timeout:45000});
     await dismiss(archive);
     await visible(archive,'#archiveWeeklyPane');
     await analyticsScreen(archive,'archive');
     if(!mobile)await checkDesktopMenu(archive,'archiveNavWeekly');
     const archiveNav=tab=>mobile?'#mTabbar [data-archive-tab="'+tab+'"]':({main:'#archiveNavMain',weekly:'#archiveNavWeekly',clubs:'#archiveNavClubs',scorers:'#archiveNavScorers'})[tab];
     if(mobile){
      assert.equal(await archive.locator('#archiveNavClubs').isVisible(),false,'legacy mobile archive menu must stay hidden');
      assert.equal(await archive.locator('.ue-news').isVisible(),true,'archive must retain Chiteko News');
     }
     await clickPastNewsNotice(archive,archiveNav('clubs'));
     await visible(archive,'#archiveClubsPane');
     await archive.waitForFunction(()=>location.hash.includes('archive/clubs'));
     if(!mobile)await checkDesktopMenu(archive,'archiveNavClubs');
     await visible(archive,'#archiveClubBody .ux-archive .ux-season-bar');
     assert.equal(await archive.locator('#archiveClubBody .ux-archive-grid .ux-stat').count(),6);
     await checkArchiveClubResults(archive);
     await archive.goBack();
     await visible(archive,'#archiveWeeklyPane');
     await archive.goForward();
     await visible(archive,'#archiveClubsPane');
     await clickPastNewsNotice(archive,archiveNav('scorers'));
     await visible(archive,'#archiveScorersPane');
     await archive.waitForFunction(()=>location.hash.includes('archive/scorers'));
     if(!mobile)await checkDesktopMenu(archive,'archiveNavScorers');
     await checkArchiveScorerSeasons(archive);
     await clickPastNewsNotice(archive,archiveNav('main'));
     await visible(archive,'#archiveMainPane');
     if(!mobile)await checkDesktopMenu(archive,'archiveNavMain');
     await archive.evaluate(()=>window.exitSeasonArchive());
     await visible(archive,'#rankView');
     await archive.evaluate(()=>window.openSeasonArchive({tab:'weekly'}));
     await visible(archive,'#archiveWeeklyPane');
     await archive.evaluate(()=>window.exitSeasonArchive());
     await visible(archive,'#rankView');
     assert.deepEqual(archiveErrors,[]);
    }finally{await archive.close()}
   });
   await run(label+' archive load failure and retry',async()=>{
    const isolated=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},serviceWorkers:'block'});
    await blockAnalytics(isolated);
    const p=await isolated.newPage();
    const runtime=[];
    p.on('pageerror',e=>runtime.push(e.message));
    let requests=0;
    await p.route(/\/archive-2526\.js(?:\?|$)/,route=>{requests++;return requests===1?route.abort():route.continue()});
    try{
     await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
     await filled(p,'#mainMiniTableBody');
     await dismiss(p);
     await p.evaluate(()=>window.openSeasonArchive());
     await p.waitForFunction(()=>document.body.style.cursor!=='progress');
     assert.equal(requests,1);
     assert.ok(!await p.locator('body').evaluate(e=>e.classList.contains('season-archive')));
     await p.evaluate(()=>window.openSeasonArchive({tab:'weekly'}));
     await visible(p,'#archiveWeeklyPane');
     assert.equal(requests,2);
     assert.deepEqual(runtime,[]);
    }finally{await isolated.close()}
   });
   await run(label+' archive slow request must not override later navigation',async()=>{
    const isolated=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},serviceWorkers:'block'});
    await blockAnalytics(isolated);
    const p=await isolated.newPage();
    let release,started;
    const held=new Promise(resolve=>{release=resolve});
    const requested=new Promise(resolve=>{started=resolve});
    await p.route(/\/archive-2526\.js(?:\?|$)/,async route=>{started();await held;await route.continue()});
    try{
     await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
     await filled(p,'#mainMiniTableBody');
     await dismiss(p);
     await p.evaluate(()=>window.openSeasonArchive());
     await Promise.race([requested,new Promise((_,reject)=>setTimeout(()=>reject(Error('archive request did not start')),10000))]);
     await p.evaluate(()=>window.showView('leagueRank'));
     await visible(p,'#leagueRankView');
     release();
     await p.waitForFunction(()=>typeof ARCHIVE_2526!=='undefined'&&document.body.style.cursor!=='progress');
     await p.waitForTimeout(150);
     assert.ok(!await p.locator('body').evaluate(e=>e.classList.contains('season-archive')),'late archive response reopened a screen the visitor left');
     await visible(p,'#leagueRankView');
    }finally{release();await isolated.close()}
   });
   await run(label+' archive latest request wins',async()=>{
    const isolated=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},serviceWorkers:'block'});
    await blockAnalytics(isolated);
    const p=await isolated.newPage();
    let release,started;
    const held=new Promise(resolve=>{release=resolve});
    const requested=new Promise(resolve=>{started=resolve});
    let requests=0;
    await p.route(/\/archive-2526\.js(?:\?|$)/,async route=>{requests++;started();await held;await route.continue()});
    try{
     await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
     await filled(p,'#mainMiniTableBody');
     await dismiss(p);
     await p.evaluate(()=>window.openSeasonArchive({tab:'main'}));
     await Promise.race([requested,new Promise((_,reject)=>setTimeout(()=>reject(Error('archive request did not start')),10000))]);
     await p.evaluate(()=>window.openSeasonArchive({tab:'clubs'}));
     release();
     await visible(p,'#archiveClubsPane');
     await p.waitForFunction(()=>location.hash.includes('archive/clubs'));
     assert.equal(requests,1);
     assert.ok(!await p.locator('#archiveMainPane').isVisible());
    }finally{release();await isolated.close()}
   });
   await run(label+' JavaScript runtime',async()=>assert.deepEqual(pageErrors,[]));
  }finally{
   if(shardFor(label+' homepage and layout',shardCount)===shardIndex)await page.screenshot({path:join(out,label+'.png'),fullPage:false,timeout:10000}).catch(()=>{});
   await context.close();
  }
 }
 // Startup diagnostics: attach listeners before any document scripts execute.
 // This is a separate diagnostic context, not a change to production HTML.
 for(const scenario of ['tablet-cold','tablet-delayed-scripts','tablet-missing-round-tools']){
  await run(scenario+' startup',async()=>{
   const ctx=await browser.newContext({viewport:{width:768,height:1024},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block',locale:'ko-KR'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage();
   const faults=[];
   p.on('pageerror',e=>faults.push(String(e.stack||e.message)));
   p.on('response',r=>{if(sameSite(r.url())&&r.status()>=400&&['script','stylesheet'].includes(r.request().resourceType()))faults.push('Local asset HTTP '+r.status()+' '+new URL(r.url()).pathname)});
   let injected=0;
   if(scenario==='tablet-delayed-scripts'){
    await p.route(/\/(?:app|data|a11y|lang-ny)\.js(?:\?|$)/,async route=>{
     if(sameSite(route.request().url())){injected++;await new Promise(resolve=>setTimeout(resolve,650));}
     await route.continue();
    });
   }
   if(scenario==='tablet-missing-round-tools'){
    // Controlled incompatible-markup case; not proof of a historical cache mismatch.
    await p.route(url=>url.origin===base.origin&&url.pathname===base.pathname,async route=>{
     if(!route.request().isNavigationRequest())return route.continue();
     const response=await route.fetch();
     const html=await response.text();
     assert.match(html,/id="roundTools"/);
     injected++;
     await route.fulfill({response,body:html.replace('id="roundTools"','id="roundToolsDiagnosticMissing"')});
    });
   }
   try{
    for(let attempt=0;attempt<(scenario==='tablet-missing-round-tools'?1:3);attempt++){
     if(attempt===0)await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
     else await p.reload({waitUntil:'domcontentloaded',timeout:45000});
     // No clicks: replicate the reported error within a second of initial entry.
     await p.waitForTimeout(2200);
     if(faults.length)throw Error('Startup page errors: '+faults.join('\n').slice(0,1800));
     await p.waitForFunction(()=>{const n=document.querySelector('#mainMiniTableBody');return n&&n.children.length>0&&n.textContent.trim().length>0},null,{timeout:15000});
     assert.deepEqual(faults,[]);
    }
    if(scenario!=='tablet-cold')assert.ok(injected>0,'diagnostic interception did not run');
   }finally{
    await p.screenshot({path:join(out,scenario+'.png'),fullPage:false,timeout:5000}).catch(()=>{});
    await ctx.close();
   }
  });
 }
  if(base.hostname==='127.0.0.1')await run('external scripts slow or unavailable do not block home and Clarity queues commands',async()=>{
   const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'no-preference'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(), faults=[];
   let animeRequested=0,clarityRequested=0,releaseAnime;
   const gate=new Promise(resolve=>{releaseAnime=resolve});
   p.on('pageerror',e=>faults.push(e.message));
   await p.route('https://www.clarity.ms/tag/**',async route=>{
    clarityRequested++;
    await route.fulfill({contentType:'application/javascript',body:"window.__mockClarityCalls=Array.from(window.clarity.q||[],a=>Array.from(a));window.clarity=function(){window.__mockClarityCalls.push(Array.from(arguments))};"});
   });
   await p.route('https://cdn.jsdelivr.net/npm/animejs@4/lib/anime.iife.min.js',async route=>{
    animeRequested++;await gate;await route.abort();
   });
   try{
    await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
    await filled(p,'#mainMiniTableBody');
    assert.ok(animeRequested>0,'Anime request missing');
    assert.equal(await p.evaluate(()=>typeof window.anime),'undefined');
    await p.evaluate(()=>{window.clarity('event','diagnostic-before-interaction');document.dispatchEvent(new Event('pointerdown',{bubbles:true}));});
    await p.waitForFunction(()=>window.__mockClarityCalls?.some(a=>a[0]==='event'&&a[1]==='diagnostic-before-interaction'),null,{timeout:10000});
    await p.evaluate(()=>document.dispatchEvent(new Event('keydown',{bubbles:true})));
    releaseAnime();
    await dismiss(p);
    await visible(p,'#rankView');
    assert.equal(clarityRequested,1,'Clarity loaded more than once');
    assert.deepEqual(faults,[]);
   }finally{releaseAnime();await ctx.close()}
  });
 if(base.hostname==='127.0.0.1')await run('home hero renders before delayed secondary scripts and survives startup',async()=>{
  for(const lang of ['ko','en']){
   const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];
   let release,requested=0;
   const gate=new Promise(resolve=>{release=resolve});
   p.on('pageerror',e=>faults.push(e.message));
   await p.addInitScript(()=>{window.__heroDcl=false;document.addEventListener('DOMContentLoaded',()=>{window.__heroDcl=true;});});
   await p.route(/\/(?:lang-ny|a11y)\.js(?:\?|$)/,async route=>{requested++;await gate;await route.continue();});
   try{
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'commit',timeout:45000});
    await p.waitForFunction(()=>performance.getEntriesByName('utd-hero-ready').length===1,null,{timeout:30000});
    const before=await p.evaluate(()=>{
     const hero=document.getElementById('nextMatchStrip');
     window.__earlyHeroFirst=hero.firstElementChild;
     return {dcl:window.__heroDcl,busy:hero.hasAttribute('aria-busy'),text:hero.textContent.trim(),lang:document.documentElement.dataset.lang,ready:performance.getEntriesByName('utd-hero-ready')[0].startTime};
    });
    assert.equal(before.dcl,false);assert.equal(before.busy,false);assert.ok(before.text.length>0);assert.equal(before.lang,lang);
    assert.ok(requested>0,'secondary script gate not exercised');
    release();
    await p.waitForLoadState('domcontentloaded',{timeout:45000});
    await filled(p,'#mainMiniTableBody');
    const after=await p.evaluate(()=>({same:window.__earlyHeroFirst===document.getElementById('nextMatchStrip').firstElementChild,dcl:window.__heroDcl,nav:performance.getEntriesByType('navigation')[0].domContentLoadedEventStart}));
    assert.equal(after.same,true,'hero unnecessarily replaced at startup');
    assert.equal(after.dcl,true);assert.ok(before.ready<after.nav);
    console.log('early hero '+lang+': '+JSON.stringify({ready:before.ready,dcl:after.nav,same:after.same}));
    await dismiss(p);
    await visible(p,'#rankView');
    assert.deepEqual(faults,[]);
   }finally{release();await ctx.close()}
  }
 });
 if(base.hostname==='127.0.0.1')await run('cup view loads on demand, retries and preserves cup switches and bracket',async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  let requests=0;
  p.on('pageerror',e=>faults.push(e.message));
  await p.route(/\/cup-view\.js\?v=[a-f0-9]{16}$/,route=>++requests===1?route.abort():route.continue());
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await dismiss(p);
   await filled(p,'#mainMiniTableBody');
   assert.equal(requests,0);
   await p.evaluate(()=>{location.hash='#/cup'});
   await visible(p,'#cupViewContent button');
   assert.equal(requests,1);
   await p.locator('#cupViewContent button').first().click();
   await visible(p,'#cupTabsWrap');
   assert.equal(requests,2);
   await p.locator('#cupViewContent .cup-chip[onclick*="faCup2627"]').click();
   await p.locator('#cupTabsWrap [data-cup-tab="bracket"]').click();
   await visible(p,'#cupViewContent [data-cup-panel="bracket"].is-on');
   await filled(p,'#cupViewContent [data-cup-panel="bracket"]');
   await p.locator('#cupViewContent .cup-fa-history > summary').click();
   const table=p.locator('#cupViewContent .cup-view-toggle [data-v="table"]');
   if(await table.count()){await table.click();await visible(p,'#cupViewContent [data-rview="table"]');}
   const prize=p.locator('#cupTabsWrap [data-cup-tab="prize"]');
   if(await prize.count()){
    await prize.click();
    const krw=p.locator('#cupKrwToggle');
    if(await krw.count()){const before=await krw.getAttribute('aria-checked');await krw.click();assert.notEqual(await krw.getAttribute('aria-checked'),before);}
   }
   await p.locator('#cupViewContent .cup-chip[onclick*="mmbelwaCup"]').click();
   for(const [tab,patterns] of [['about',[/41팀|41 teams/,/K50M/,/청소년|young people/]],['schedule',[/12\/5[–~]8|5–8 Dec/]],['teams',[/41팀|41 teams/,/47팀 명단|47 listed teams/]],['prize',[/K8M/,/K50M/]]]){
    await p.locator('#cupTabsWrap [data-cup-tab="'+tab+'"]').click();
    const panel=p.locator('#cupViewContent [data-cup-panel="'+tab+'"].is-on');
    await panel.waitFor({state:'visible'});
    const content=await panel.innerText();
    for(const pattern of patterns)assert.match(content,pattern);
    if(tab==='prize'){
     const krw=p.locator('#cupKrwToggle');
     const before=await krw.getAttribute('aria-checked');
     await krw.click();
     assert.notEqual(await krw.getAttribute('aria-checked'),before);
     await krw.click();
    }
    await panel.screenshot({path:join(out,'mmbelwa-info-'+tab+'.png'),animations:'disabled'});
   }
   await p.evaluate(()=>showView('rank'));
   await visible(p,'#rankView');
   assert.equal(requests,2);
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });


 // Verify the new Mmbelwa event information and actual KRW rendering on the built site.
 if(base.hostname==='127.0.0.1')for(const width of [390,1440])for(const lang of ['ko','en']){
  await run('Mmbelwa event info and KRW prize '+width+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];p.on('pageerror',e=>faults.push(e.message));
   const label='mmbelwa-event-info-'+width+'-'+lang;
   const report={width,lang,tabs:[],panels:{},before:null,after:null,added:[],pageErrors:faults};
   try{
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    await p.evaluate(()=>{location.hash='#/cup'});
    await visible(p,'#cupTabsWrap');
    const root=p.locator('#cupViewContent');
    for(const cupId of ['faCup2627','mmbelwaCup']){
     await root.locator('.cup-chip[onclick*="'+cupId+'"]').click();
     const status=await p.evaluate(id=>getCups().find(cup=>cup.id===id)?.status,cupId);
     const labels=lang==='ko'?{upcoming:'개막',live:'진행 중',finished:'종료'}:{upcoming:'Coming soon',live:'In progress',finished:'Finished'};
     assert.equal(await root.locator('.cup-status').textContent(),labels[status]??labels.upcoming);
     assert.equal(await root.locator('.cup-chip').getByText('NEW',{exact:true}).count(),0);
     const hero=root.locator('[data-cup-panel="about"] .cup-hero');
     const toggle=hero.locator('.cup-hero-more > summary');
     const body=hero.locator('.cup-hero-more > dl');
     await toggle.waitFor({state:'visible'});
     const summary=await hero.locator('.cup-hero-desc').innerText();
     await p.evaluate(()=>document.fonts.ready);
     const closed=await hero.boundingBox();
     assert.equal(await body.isVisible(),false);
     assert.equal((await toggle.innerText()).trim(),lang==='ko'?'대회 설명 펼치기':'Show cup details');
     if(width===390)await toggle.tap();else await toggle.click();
     await body.waitFor({state:'visible'});
     assert.equal((await toggle.innerText()).trim(),lang==='ko'?'대회 설명 접기':'Hide cup details');
     assert.equal(await hero.locator('.cup-hero-desc').innerText(),summary);
     assert.match(await body.innerText(),cupId==='faCup2627'?/상위 8팀|top eight/:/리코마|Likoma/);
     // The banner's decorative glow extends outside the card. Check the disclosure itself.
     assert.ok(await hero.evaluate(el=>{
      const bounds=el.getBoundingClientRect();
      return [...el.querySelectorAll('.cup-hero-more :is(summary, dt, dd)')].every(node=>{
       const rect=node.getBoundingClientRect();
       return rect.left>=bounds.left && rect.right<=bounds.right && node.scrollWidth<=node.clientWidth+1;
      });
     }));
     await hero.screenshot({path:join(out,label+'-'+cupId+'-open.png'),animations:'disabled'});
     await toggle.press('Enter');
     assert.equal(await body.isVisible(),false);
     assert.equal((await hero.boundingBox()).height,closed.height);
    }
    report.tabs=await p.locator('#cupTabsWrap [data-cup-tab]').evaluateAll(nodes=>nodes.map(n=>({key:n.dataset.cupTab,text:n.textContent.trim()})));
    for(const tab of report.tabs.filter(t=>['about','teams','prize','schedule'].includes(t.key))){
     await p.locator('#cupTabsWrap [data-cup-tab="'+tab.key+'"]').click();
     report.panels[tab.key]=await root.innerText();
    }
    const combined=Object.values(report.panels).join('\n')+'\n'+await root.innerText();
    assert.match(combined,/K\s*50\s*M/i,'K50M sponsorship not visible');
    assert.match(combined,/41\s*(?:팀|teams)/i,'41 registrations not visible');
    const prize=p.locator('#cupTabsWrap [data-cup-tab="prize"]');
    assert.ok(await prize.count(),'Mmbelwa prize tab missing');
    await prize.click();
    report.before=await root.innerText();
    assert.match(report.before,/K\s*8\s*M/i,'K8M winner prize missing');
    assert.match(report.before,/K\s*50\s*M/i,'K50M sponsorship missing from prize tab');
    const toggle=p.locator('#cupKrwToggle');
    await toggle.waitFor({state:'visible',timeout:10000});
    if(await toggle.getAttribute('aria-checked')==='true')await toggle.click();
    report.before=await root.innerText();
    await root.screenshot({path:join(out,label+'-mwk.png'),animations:'disabled'});
    const checked=await toggle.getAttribute('aria-checked');
    await toggle.click();
    assert.notEqual(await toggle.getAttribute('aria-checked'),checked,'KRW toggle did not switch');
    report.after=await root.innerText();
    report.added=report.after.split('\n').filter(line=>!report.before.split('\n').includes(line));
    assert.match(report.added.join('\n'),/₩\s*\d|\d[\d,.]*\s*(?:만|천)?\s*원|KRW\s*\d|\d[\d,.]*\s*KRW/i,'No newly displayed numeric KRW conversion');
    for(const [amount,expected] of [['K8M',lang==='ko'?['610만원','248만원']:['₩6.1M','₩2.5M']],['K50M',lang==='ko'?['3,814만원','1,552만원']:['₩38.1M','₩15.5M']]]){
     const meta=root.locator('.cup-tier-meta').filter({hasText:amount});
     assert.equal(await meta.count(),1,'Expected unique prize meta '+amount);
     const lines=meta.locator('.cup-krw-line');
     assert.equal(await lines.count(),2);
     for(let i=0;i<2;i++){assert.ok(await lines.nth(i).isVisible(),'Hidden KRW line '+amount);assert.ok((await lines.nth(i).innerText()).includes(expected[i]),'Unexpected conversion '+amount+': '+await lines.nth(i).innerText());}
    }
    await root.screenshot({path:join(out,label+'-krw.png'),animations:'disabled'});
    assert.deepEqual(faults,[]);
   }finally{
    writeFileSync(join(out,label+'.json'),JSON.stringify(report,null,2)+'\n');
    await ctx.close();
   }
  });
 }


 // Opening badge changes at exactly 22:00 KST without reloading.
 if(base.hostname==='127.0.0.1')for(const width of [1440])for(const lang of ['ko','en']){
  await run('Cup opening badge '+width+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<881,hasTouch:width<881,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage();
   try{
    await p.clock.setFixedTime(new Date('2026-11-29T21:59:59+09:00'));
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    assert.equal(await p.locator('#cupSoonBadge').textContent(),lang==='ko'?'개막':'Coming Soon');
    assert.equal(await p.locator('#cupOpenMobileBadge').isVisible(),false);
    await p.locator(width<881?'#cupToggleMobile':'#cupToggleSide').screenshot({path:join(out,'cup-opening-before-'+width+'-'+lang+'.png'),animations:'disabled'});
    if(width<881)await p.locator('.side-crest-row').screenshot({path:join(out,'cup-opening-header-before-'+width+'-'+lang+'.png'),animations:'disabled'});
    await p.clock.setFixedTime(new Date('2026-11-29T22:00:00+09:00'));
    await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    const badge=p.locator(width<881?'#cupOpenMobileBadge':'#cupSoonBadge');
    await badge.waitFor({state:'visible'});
    assert.equal(await badge.textContent(),lang==='ko'?'개막':'Open');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+8),'opening badge overflows document');
    await p.locator(width<881?'#cupToggleMobile':'#cupToggleSide').screenshot({path:join(out,'cup-opening-'+width+'-'+lang+'.png'),animations:'disabled'});

   }finally{await ctx.close();}
  });
 }

 // Single-column home keeps the native scoreboard and rotating cup bar.
 async function checkCompactHome(page){
  await visible(page,'#nmCupPanel .nmc-sec.is-active');
  await visible(page,'#cuHomeActions a');
  await visible(page,'#cuHomeLeaders .cuw-winner');
  const compact=await page.evaluate(()=>{
   const rect=s=>document.querySelector(s).getBoundingClientRect().toJSON();
   const hidden=s=>!document.querySelector(s).getClientRects().length;
   return {poster:hidden('#cuHomePoster'),form:hidden('#cuHomeRecent'),cups:hidden('#desktopHomeCups'),
    schedule:hidden('#cuHomeSchedule'),live:!!document.querySelector('#cuHomeSchedule.cuw-has-live .cuw-feed'),
    fixtures:document.querySelectorAll('#cuHomeSchedule .cuw-match').length,actions:document.querySelectorAll('#cuHomeActions a').length,
    panels:[document.querySelector('#cuHomeResult').hidden?'#nextMatchStrip':'#cuHomeResult','#nmCupPanel','#cuHomeActions','#mainMiniRankWrap','.utd-desktop-news','#cuHomeLeaders'].map(rect),
    width:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth};
  });
  assert.ok(compact.poster&&compact.form&&compact.cups,'unexpected desktop panels on compact home');
  assert.equal(compact.schedule,!compact.live,'only CU commentary is shown on compact home');
  assert.equal(compact.fixtures,0);
  assert.equal(compact.actions,3);
  assert.ok(compact.width<=compact.viewport+1,JSON.stringify(compact));
  for(const [index,box] of compact.panels.entries()){
   assert.ok(box.height>0&&box.width>0,'missing compact panel '+index);
   if(index)assert.ok(box.top>=compact.panels[index-1].bottom-1,'compact panels overlap '+JSON.stringify(compact));
   if(index>=4){
    assert.ok(Math.abs(box.top-compact.panels[index-1].bottom-8)<=1,'compact card gap '+JSON.stringify(compact));
    assert.ok(Math.abs(box.width-compact.panels[3].width)<=1,'compact card width '+JSON.stringify(compact));
   }
  }
 }
 // Keep promotion odds centered in the available ticker, next to the standings link.
 for(const [width,lang] of [[320,'ko'],[852,'ko'],[1440,'en']]){
  await run('Integrated standings promotion header '+width+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<721,hasTouch:width<721,reducedMotion:'reduce',serviceWorkers:'block',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage();
   try{
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await filled(p,'#mainMiniTableBody');
    await dismiss(p);
    if(width<1200)await checkCompactHome(p);
    const card=p.locator('#mainMiniRankWrap .mini-rank-card');
    const strip=card.locator('#promoRaceStrip');
    await strip.waitFor({state:'visible'});
    await card.locator('#promoRaceStrip[aria-busy="false"]').waitFor({state:'visible',timeout:30000});
    const odds=strip.locator('[data-key="odds"].is-active');
    const dot=strip.getByRole('button',{name:lang==='ko'?'우승 확률':'Title odds',exact:true});
    const dots=strip.locator('.prs-dot');
    const manualControls=await strip.locator('.prs-ctrl').isVisible();
    assert.equal(manualControls,false,'the race row has no visible arrow/dot controls');
    assert.equal(await strip.locator('.prs-title').isVisible(),false,'the duplicate flag and rank must stay hidden');
    assert.ok(await strip.locator('.prs-progress').isVisible(),'progress bar must remain visible');
    const details=card.locator('.cu-race-row .mini-rank-more-btn');
    assert.equal(await details.count(),1);
    assert.ok(await details.isVisible(),'standings details must be visible');
    assert.match((await details.innerText()).trim(),lang==='ko'?/^자세히$/:/^Details$/i);
    const swipe=()=>strip.evaluate(el=>{
     const touch=x=>new Touch({identifier:1,target:el,clientX:x,clientY:24});
     el.dispatchEvent(new TouchEvent('touchstart',{touches:[touch(106)],bubbles:true}));
     el.dispatchEvent(new TouchEvent('touchend',{changedTouches:[touch(32)],bubbles:true}));
    });
    const selectOdds=async()=>{
     if(manualControls)await actPastNewsNotice(p,()=>dot.click({timeout:5000}));
     else{
      const count=await dots.count();
      for(let i=0;i<count&&!await odds.isVisible();i++)await swipe();
     }
     await odds.waitFor({state:'visible'});
    };
    await selectOdds();
    const placement=async()=>card.evaluate(e=>{
     const box=s=>e.querySelector(s).getBoundingClientRect();
     const row=box('.cu-race-row'),strip=box('#promoRaceStrip'),button=box('.cu-race-row .mini-rank-more-btn');
     // The table section itself scrolls under the sticky row; its visible TH cells
     // stay fixed. Measure every rendered header cell, including on auto-centered standings.
     const cells=[...e.querySelectorAll('thead th')].map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
     const left=Math.min(...cells.map(r=>r.left)),right=Math.max(...cells.map(r=>r.right));
     const odds=box('.prs-slide[data-key="odds"] .prs-slide-in');
     return {centerOffset:(odds.left+odds.right-strip.left-strip.right)/2,edgeOffset:row.left-left,
       sizeOffset:row.width-(right-left),verticalGap:Math.max(...cells.map(r=>Math.abs(r.top-row.bottom))),stripStart:strip.left-row.left,buttonEnd:button.right-row.right,
       rowHeight:row.height,headHeight:cells[0]?.height,cellCount:cells.length,
       eachHeaderAligned:cells.every((r,i)=>Math.abs(r.height-29)<=1&&(!i||Math.abs(r.left-cells[i-1].right)<=1)),
       oddsFits:odds.width>0&&odds.left>=strip.left-1&&odds.right<=strip.right+1&&strip.right<=button.left+1};
    });
    const assertPlacement=geometry=>{
     for(const field of ['centerOffset','edgeOffset','sizeOffset','verticalGap','stripStart','buttonEnd'])assert.ok(Math.abs(geometry[field])<=1,JSON.stringify(geometry));
     assert.ok(Math.abs(geometry.rowHeight-40)<=1&&Math.abs(geometry.headHeight-29)<=1&&geometry.cellCount===(width>=1200?8:6)&&geometry.eachHeaderAligned&&geometry.oddsFits,JSON.stringify(geometry));
    };
    const geometry=await placement();
    assertPlacement(geometry);
    const priorScroll=await card.evaluate(e=>e.scrollTop);
    await card.evaluate(e=>{e.scrollTop=0});
    assertPlacement(await placement());
    await card.evaluate(e=>{e.scrollTop=100});
    assert.ok(await card.evaluate(e=>e.scrollTop>0),'standings must scroll under fixed header');
    assertPlacement(await placement());
    await card.evaluate((e,value)=>{e.scrollTop=value},priorScroll);
    if(await dots.count()>1){
     if(!manualControls)await swipe();
     else await actPastNewsNotice(p,()=>dots.nth(1).click({timeout:5000}));
     await p.waitForFunction(()=>document.querySelector('#promoRaceStrip .prs-slide.is-active')?.dataset.key!=='odds');
     await selectOdds();
    }
    await card.screenshot({path:join(out,'standings-promotion-'+width+'-'+lang+'.png'),animations:'disabled'});
    console.log('Standings promotion geometry '+width+' '+lang+' '+JSON.stringify(geometry));
    // Regression: even with OS reduced motion, desktop hover/click must not freeze information.
    if(width===1440 && await dots.count()>1){
     const key=()=>strip.locator('.prs-slide.is-active').getAttribute('data-key');
     const advance=async(previous)=>p.waitForFunction(k=>document.querySelector('#promoRaceStrip .prs-slide.is-active')?.dataset.key!==k && !!document.querySelector('#promoRaceStrip .prs-slide.is-active'),previous,{timeout:12000});
     await actPastNewsNotice(p,()=>strip.hover({timeout:5000}));
     await advance(await key());
     if(manualControls)await actPastNewsNotice(p,()=>dot.click({timeout:5000}));else await swipe();
     await advance(await key());
     console.log('Desktop promotion ticker auto-advances with reduced motion, hover and manual click');
    }
    await actPastNewsNotice(p,()=>details.click({timeout:5000}));
    await filled(p,'#leagueTableBody');
    await visible(p,'#leagueRankView');
   }finally{await ctx.close();}
  });
 }

 // Mobile header geometry and responsive navigation.
 for(const width of [320,360,390,412,430,768,880])for(const lang of ['ko','en','ny']){
  await run('Editorial header '+width+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage();
   try{
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await filled(p,'#mainMiniTableBody');await dismiss(p);await visible(p,'.utd-editorial-header');
    const geometry=await p.locator('.utd-editorial-header').evaluate(h=>{
     const b=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
     const strip=h.querySelector('.ue-strip'),cells=[...strip.children].filter(e=>e.getClientRects().length>0),parts=[...h.querySelector('.ue-top').children];
     const inside=(a,c)=>a.left>=c.left-1&&a.right<=c.right+1&&a.top>=c.top-1&&a.bottom<=c.bottom+1;
     const overlaps=(a,c)=>Math.min(a.right,c.right)-Math.max(a.left,c.left)>1&&Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top)>1;
     function measure(){
      const violations=[];
      for(const e of [...cells,...parts])if(!inside(b(e),b(h)))violations.push('element outside header: '+e.className);
      for(const e of [...cells,...h.querySelectorAll('.ue-actions button')]){for(const child of e.children)if(child.getClientRects().length&&!inside(b(child),b(e)))violations.push('child overflow: '+e.textContent);const range=document.createRange();range.selectNodeContents(e);for(const rect of range.getClientRects())if(rect.width&&rect.height&&!inside(rect,b(e)))violations.push('text overflow: '+e.textContent);}
      for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++)if(overlaps(b(parts[i]),b(parts[j])))violations.push('top overlap');
      return {height:b(h).height,width:b(h).width,ratio:cells.map(e=>b(e).width/b(strip).width),violations,scroll:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth};
     }
     const normal=measure(),last=parts.at(-1),before=b(last),title=b(parts[1]),old=last.style.transform;
     last.style.transform='translateX('+((title.left+title.right-before.left-before.right)/2)+'px)';
     const negative=measure();last.style.transform=old;
     return {normal,negative:negative.violations,restored:measure(),duplicateLive:!!h.querySelector('.ue-live')};
    });
    assert.deepEqual(geometry.normal.violations,[],JSON.stringify(geometry));
    assert.ok(geometry.negative.includes('top overlap'),'negative control failed');
    assert.deepEqual(geometry.restored,geometry.normal);
    const g=geometry.normal;
    assert.equal(g.height,94,'default mobile header height '+JSON.stringify(g));
    assert.equal(geometry.duplicateLive,false,'duplicate LIVE row');
    await p.evaluate(()=>{const b=document.getElementById('sideLiveBadge');window.__headerSmokeLiveClass=b.className;b.classList.add('is-visible');});
    assert.equal(await p.locator('.utd-editorial-header .ue-live').count(),0);
    assert.equal(await p.locator('.utd-editorial-header').evaluate(h=>h.getBoundingClientRect().height),94);
    await p.evaluate(()=>{document.getElementById('sideLiveBadge').className=window.__headerSmokeLiveClass;delete window.__headerSmokeLiveClass;});
    const shell=await p.evaluate(()=>{
     const style=document.getElementById('utdEditorialFullBleedStyles'),side=document.getElementById('appSidebar'),header=side.querySelector('.utd-editorial-header'),main=document.getElementById('mainContent');
     const box=e=>{const b=e.getBoundingClientRect();return {top:b.top,left:b.left,right:b.right,bottom:b.bottom,height:b.height,width:b.width};};
     const read=()=>({side:box(side),header:box(header),main:box(main),background:getComputedStyle(side).backgroundImage,radius:getComputedStyle(side).borderRadius,padding:getComputedStyle(side).padding,shadow:getComputedStyle(side).boxShadow,viewport:document.documentElement.clientWidth});
     const after=read();if(!style)return {after,baseline:null};style.disabled=true;const baseline=read();style.disabled=false;return {after,baseline,restored:read()};
    });
    assert.ok(shell.baseline,'full bleed styles missing');
    assert.ok(Math.abs(shell.after.side.left)<=1&&Math.abs(shell.after.side.right-shell.after.viewport)<=1,JSON.stringify(shell));
    assert.ok(Math.abs(shell.after.side.top)<=1,'unexpected top gutter '+JSON.stringify(shell));
    assert.equal(shell.after.background,'none');assert.equal(shell.after.radius,'0px');assert.equal(shell.after.padding,'0px');assert.equal(shell.after.shadow,'none');
    assert.ok(shell.after.side.bottom<shell.baseline.side.bottom-8,'outer header did not shrink '+JSON.stringify(shell));
    assert.ok(Math.abs(shell.after.main.left-shell.baseline.main.left)<=1&&Math.abs(shell.after.main.right-shell.baseline.main.right)<=1,'main content gutters changed');
    assert.deepEqual(shell.restored,shell.after);
    assert.ok(Math.abs(shell.after.side.height-shell.after.header.height)<=1,'unexpected space outside header');
    assert.equal(await p.locator('#viewToggleFade').isVisible(),false,'duplicate menu above main content');
    await visible(p,'#mTabbar');
    writeFileSync(join(out,'editorial-fullbleed-'+width+'-'+lang+'.json'),JSON.stringify(shell,null,2));
    console.log('Editorial full bleed '+width+' '+lang+' '+JSON.stringify(shell));

    assert.ok(g.scroll<=g.viewport+8,'horizontal overflow');
    assert.equal(await p.locator('.ue-season-ended').isVisible(),false,'archive-only status must stay hidden in current season');
    assert.equal(g.ratio.length,4,'current season must have exactly four visible strip cells');
    g.ratio.forEach((v,i)=>assert.ok(Math.abs(v-(i===0?1.2:2)/7.2)<.005,'grid ratio'));
    assert.equal(await p.locator('.ue-week strong').textContent(),await p.locator('#weekBadgeNum').textContent());
    const weekGap=await p.locator('.ue-week').evaluate(e=>{
     const number=e.querySelector('strong').getBoundingClientRect();
     const unit=e.querySelector('small').getBoundingClientRect();
     return unit.left-number.right;
    });
    assert.ok(Math.abs(weekGap-3)<0.25,'week label gap: '+weekGap);
    const cup=p.locator('[data-ue-cup="mmbelwaCup"]');
    // Read the current published fixtures rather than freezing the original opening day.
    const calendar=await p.evaluate(()=>{
     const c=getCups().find(x=>x.id==='mmbelwaCup');
     if(!c)throw Error('Mmbelwa cup missing');
     const matches=c.rounds.flatMap(r=>r.matches||[]).filter(m=>m&&!m.postponed&&!m.cancelled&&!m.canceled);
     const pending=matches.filter(m=>!cupWinnerSide(m)&&!(Number.isFinite(m.homeScore)&&Number.isFinite(m.awayScore)));
     return {status:c.status,live:matches.some(m=>!cupWinnerSide(m)&&['live','in_play','in_progress','half_time'].includes(m.status)),
      dates:pending.map(m=>Date.parse(m.date+'T00:00:00+02:00')).filter(Number.isFinite).sort((a,b)=>a-b)};
    });
    const dot=cup.locator('.ue-dot');
    const dayMs=86400000;
    const setTime=async ms=>{await p.clock.setFixedTime(new Date(ms));await p.evaluate(()=>window.dispatchEvent(new Event('focus')));};
    const expectState=async expected=>{assert.equal(await dot.getAttribute('data-state'),expected);assert.equal(await dot.isVisible(),Boolean(expected));};
    if(calendar.status==='finished')await expectState('');
    else if(calendar.live)await expectState('live');
    else if(calendar.status==='live')await expectState('opening');
    else if(calendar.dates.length){
     const first=calendar.dates[0];
     await setTime(first-dayMs);await expectState('soon');
     await setTime(first-1);await expectState('soon');
     await setTime(first);await expectState('opening');
     console.log('Editorial actual schedule boundary '+new Date(first).toISOString()+' '+width+' '+lang);
    }else await expectState('');
    await setTime((calendar.dates[0]??Date.now())-dayMs);
    assert.equal(await cup.locator('.ue-dot').evaluate(e=>getComputedStyle(e,'::after').animationName),'none');
    await p.locator('.utd-editorial-header').screenshot({path:join(out,'editorial-header-'+width+'-'+lang+'.png'),animations:'disabled'});
    writeFileSync(join(out,'editorial-header-'+width+'-'+lang+'.json'),JSON.stringify(geometry,null,2));
    console.log('Editorial geometry '+width+' '+lang+' '+JSON.stringify(g));
    // Both header dialogs must fill the visual viewport horizontally, not just their CSS width.
    const checkSheet=async(selector,kind)=>{
     const sheet=p.locator(selector);await visible(p,selector);
     const g=await sheet.evaluate(el=>{const r=el.getBoundingClientRect(),list=el.querySelector('.ue-dialog-list'),cs=getComputedStyle(el);return {left:r.left,right:r.right,bottom:r.bottom,top:r.top,width:r.width,height:r.height,viewport:document.documentElement.clientWidth,viewportHeight:window.innerHeight,background:cs.backgroundColor,maxWidth:cs.maxWidth,listOverflow:getComputedStyle(list).overflowY,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};});
     assert.ok(Math.abs(g.left)<=1&&Math.abs(g.right-g.viewport)<=1&&Math.abs(g.width-g.viewport)<=1,'sheet does not span viewport '+JSON.stringify(g));
     assert.ok(Math.abs(g.bottom-g.viewportHeight)<=1&&g.top>=0&&g.height<=g.viewportHeight*.8+2,'sheet not bottom anchored '+JSON.stringify(g));
     assert.ok(Math.abs(parseFloat(g.maxWidth)-g.viewport)<=1,'sheet max width does not match layout viewport '+JSON.stringify(g));assert.equal(g.listOverflow,'auto');assert.ok(g.scrollWidth<=g.clientWidth+1,'sheet horizontal overflow');
     await sheet.screenshot({path:join(out,'editorial-'+kind+'-sheet-'+width+'-'+lang+'.png'),animations:'disabled'});
     console.log('Editorial bottom sheet '+kind+' '+width+' '+lang+' '+JSON.stringify(g));
     return sheet;
    };
    await clickPastNewsNotice(p,'.ue-language');
    const languageSheet=await checkSheet('dialog[data-ue-sheet="language"][open]','language');
    assert.equal(await languageSheet.locator('.ue-dialog-list button').count(),3);
    assert.equal(await languageSheet.locator('.ue-dialog-list button[aria-current=true]').count(),1);
    assert.equal(await languageSheet.locator('.ue-dialog-list button[aria-current=true]').innerText(),({ko:'한국어',en:'English',ny:'Chichewa'})[lang]);
    await p.keyboard.press('Escape');await languageSheet.waitFor({state:'hidden'});
    await p.waitForFunction(()=>document.activeElement?.classList.contains('ue-language'));
    await clickPastNewsNotice(p,'.ue-inbox');const inboxSheet=await checkSheet('#utdEditorialInbox[open]','inbox');
    await p.mouse.click(10,10);await inboxSheet.waitFor({state:'hidden'});
    await p.waitForFunction(()=>document.activeElement?.classList.contains('ue-inbox'));
    if(width===390&&lang==='ko'){
     await clickPastNewsNotice(p,'.ue-inbox');await visible(p,'#utdEditorialInbox[open]');assert.match(await p.locator('#utdEditorialInbox .ue-dialog-list').innerText(),/새로운 소식이 없어요/);
     await p.locator('#utdEditorialInbox .ue-dialog-top button').click();
     await clickPastNewsNotice(p,'.ue-search');await visible(p,'#moreSheetModal');await p.evaluate(()=>closeMoreSheet());
     await clickPastNewsNotice(p,'.ue-language');await visible(p,'dialog[aria-labelledby="ueChooserTitle"][open]');await p.getByRole('button',{name:'English',exact:true}).click();await p.waitForFunction(()=>document.documentElement.dataset.lang==='en');
     await clickPastNewsNotice(p,'[data-ue-cup="faCup2627"]');await filled(p,'#cupViewContent');await analyticsScreen(p,'cup',{competition_id:'faCup2627'});
     await clickPastNewsNotice(p,'[data-ue-cup="mmbelwaCup"]');await analyticsScreen(p,'cup',{competition_id:'mmbelwaCup'});
    }
   }finally{await ctx.close();}
  });
 }

 // Lifecycle changes must not pollute the real-navigation inbox baseline.
 await run('Editorial cup lifecycle isolated fixtures',async()=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage();
  try{
   await p.goto(new URL('?lang=ko',base).href,{waitUntil:'domcontentloaded',timeout:45000});
   await filled(p,'#mainMiniTableBody');await dismiss(p);await visible(p,'.utd-editorial-header');
   const calendar=await p.evaluate(()=>({dates:getCups().find(c=>c.id==='mmbelwaCup').rounds.flatMap(r=>r.matches||[]).filter(m=>m?.date&&!m.postponed&&!m.cancelled&&!m.canceled&&!cupWinnerSide(m)).map(m=>Date.parse(m.date+'T00:00:00+02:00')).filter(Number.isFinite).sort((a,b)=>a-b)}));
   const dot=p.locator('[data-ue-cup="mmbelwaCup"] .ue-dot'),dayMs=86400000;
   const setTime=async ms=>{await p.clock.setFixedTime(new Date(ms));await p.evaluate(()=>window.dispatchEvent(new Event('focus')));};
   const expectState=async expected=>{assert.equal(await dot.getAttribute('data-state'),expected);assert.equal(await dot.isVisible(),Boolean(expected));};
    // Exercise the unchanged production renderer with isolated fixture scenarios.
    // Override only the browser test's data reader; restore it before navigation.
    const anchor=calendar.dates[0]??Date.UTC(2030,0,2,22);
    const scenarioDate=new Date(anchor+7200000).toISOString().slice(0,10);
    const movedDate=new Date(anchor+2*dayMs+7200000).toISOString().slice(0,10);
    await p.evaluate(()=>{window.__smokeOriginalGetCups=getCups;});
    try{
     const scenario=async (matches,status='upcoming')=>{
      await p.evaluate(({matches,status})=>{
       const original=window.__smokeOriginalGetCups;
       getCups=()=>original().map(c=>c.id==='mmbelwaCup'?{...c,status,rounds:[{matches}]}:c);
       window.dispatchEvent(new Event('focus'));
      },{matches,status});
     };
     const pending={id:'smoke-fixture',home:'Smoke Home',away:'Smoke Away',date:scenarioDate,time:'14:30'};
     await setTime(anchor-dayMs);await scenario([pending]);await expectState('soon');
     await setTime(anchor);await expectState('opening');
     await scenario([{...pending,postponed:true}]);await expectState('');
     await scenario([{...pending,date:movedDate}]);await expectState('soon');
     await setTime(anchor+2*dayMs);await expectState('opening');
     await scenario([{...pending,date:movedDate,status:'live'}]);await expectState('live');
     await scenario([{...pending,date:movedDate,homeScore:2,awayScore:1}]);await expectState('');
     await scenario([{...pending,date:movedDate,cancelled:true}]);await expectState('');
     await scenario([pending],'finished');await expectState('');
    }finally{
     await p.evaluate(()=>{getCups=window.__smokeOriginalGetCups;delete window.__smokeOriginalGetCups;window.dispatchEvent(new Event('focus'));});
    }

  }finally{await ctx.close();}
 });

 // More sheet: fixed controls and tabs, stable search geometry and focus, viewport changes and background scroll restoration.
 for(const width of [320,390,430,768])for(const lang of ['ko','en','ny']){
  await run('Personal Experience More '+width+' '+lang,async()=>{
   const alertState=({ '320-ny':'blocked','390-ko':'on','390-en':'paused','430-en':'error','768-ny':'unsupported' })[width+'-'+lang]||'off';
   const ctx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce',colorScheme:'light',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   await ctx.addInitScript(state=>{
    if(state==='unsupported'){
     delete window.PushManager;
     return;
    }
    Object.defineProperty(Notification,'permission',{value:state==='blocked'?'denied':'default'});
    const getRegistration=navigator.serviceWorker.getRegistration.bind(navigator.serviceWorker);
    const registered=state==='on'||state==='paused';
    navigator.serviceWorker.getRegistration=scope=>scope==='/UTD/'&&registered
     ?Promise.resolve({pushManager:{getSubscription:async()=>({
      options:{applicationServerKey:new Uint8Array([1,2,3])},
      toJSON:()=>({endpoint:'https://example.invalid/utd-smoke'})
     })}})
     :getRegistration(scope);
    const fetchPage=window.fetch.bind(window);
    window.fetch=(url,options)=>{
     const path=typeof url==='string'?new URL(url,location.href).pathname:'';
     if(path==='/api/push/config')return Promise.resolve(state==='error'&&!window.__utdPushRecovered
      ?Response.json({error:'Test service unavailable'},{status:503})
      :Response.json({publicKey:'AQID'}));
     if(path==='/api/push/subscriptions/status')return Promise.resolve(Response.json({
      registered,notificationTypes:state==='paused'?[]:['live']
     }));
     return fetchPage(url,options);
    };
   },alertState);
   const p=await ctx.newPage();
   try{
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});await filled(p,'#mainMiniTableBody');await dismiss(p);
    // Scroll up slightly to reveal the real mobile tab bar while keeping a nonzero scroll position.
    await p.evaluate(async()=>{
     const frame=()=>new Promise(requestAnimationFrame);
     window.scrollTo(0,180);
     await frame();await frame();
     if(document.querySelector('#mTabbar').classList.contains('is-hidden'))window.scrollBy(0,-20);
    });
    await p.waitForFunction(()=>!document.querySelector('#mTabbar').classList.contains('is-hidden'));
    const before=await p.evaluate(()=>window.scrollY);
    // Follow the user path rather than opening a second modal behind a late news notice.
    await clickPastNewsNotice(p,'#mTabbar button[data-view="more"]');await visible(p,'#moreSheetModal.pe-ready');
    const input=p.locator('#moreSearchInput'),sheet=p.locator('#moreSheetModal .more-sheet-content');
    const settings=sheet.locator('#moreSheetSettings'),tabs=sheet.locator('.pe-tabs'),scroll=sheet.locator('.pe-scroll');
    const language=settings.locator('#moreLanguageBtn'),theme=settings.locator('#themeBtn'),alerts=settings.locator('#pushAlertBtn'),install=settings.locator('#installAppBtn');
    assert.equal(await input.evaluate(e=>document.activeElement===e),false,'unexpected auto focus');
    const metrics=()=>p.evaluate(()=>{const b=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};return {sheet:b('#moreSheetModal .more-sheet-content'),field:b('#moreSearchInput'),scroll:b('#moreSheetModal .pe-scroll'),inputSize:parseFloat(getComputedStyle(document.querySelector('#moreSearchInput')).fontSize),width:document.documentElement.clientWidth,overflow:document.documentElement.scrollWidth};});
    const normal=await metrics();assert.ok(Math.abs(normal.sheet.h-450)<=1,JSON.stringify(normal));assert.ok(normal.inputSize>=16);assert.ok(normal.overflow<=normal.width+8);
    assert.ok(await p.locator('#moreSearchResults button').count()<=3);assert.equal(await p.locator('#moreSheetModal .more-sheet-list').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),4);
    assert.equal(await sheet.locator('.pe-settings-toggle').count(),0);
    for(const button of [language,theme,alerts])await button.waitFor({state:'visible'});
    const labelByState={
     off:{ko:'경기 알림 받기',en:'Match alerts',ny:'Zidziwitso za masewera'},
     on:{ko:'경기 알림 켜짐'},
     paused:{en:'Match alerts paused'},
     blocked:{ny:'Zaletsedwa mu zokonda za msakatuli'},
     error:{en:'Retry alerts'},
     unsupported:{ny:'Zidziwitso za masewera sizikupezeka'}
    };
    const alertLabel=labelByState[alertState][lang];
    await p.waitForFunction(label=>document.getElementById('pushAlertLbl').textContent===label,alertLabel);
    const subscribed=alertState==='on'||alertState==='paused';
    assert.equal(await alerts.getAttribute('aria-pressed'),String(subscribed));
    assert.equal(await alerts.isDisabled(),['blocked','unsupported'].includes(alertState));
    assert.equal(await language.innerText(),({ko:'언어 설정',en:'Language settings',ny:'Zokonda za chinenero'})[lang]);
    const fixedBoxes=async()=>Promise.all([tabs,settings,language,theme,alerts].map(locator=>locator.boundingBox()));
    const [tabBox,footerBox,...buttons]=await fixedBoxes();
    assert.ok(buttons.every(b=>b&&b.height>=44&&Math.abs(b.y-buttons[0].y)<=1),'settings are not on one row');
    assert.ok(buttons[0].x<buttons[1].x&&buttons[1].x<buttons[2].x,'settings order');
    assert.ok(tabBox.y+tabBox.height<=normal.scroll.y&&normal.scroll.y+normal.scroll.h<=footerBox.y,'tabs or settings overlap scrolling content');
    assert.ok(footerBox.y+footerBox.height<=normal.sheet.y+normal.sheet.h,'footer clipped');
    await p.setViewportSize({width,height:310});
    await p.waitForFunction(()=>document.querySelector('#moreSheetModal .more-sheet-content').getBoundingClientRect().height<=310);
    const compactBoxes=await fixedBoxes();
    await scroll.evaluate(e=>{e.scrollTop=e.scrollHeight;});
    assert.ok(await scroll.evaluate(e=>e.scrollTop>0),'menu cannot be scrolled in the reduced viewport');
    assert.deepEqual(await fixedBoxes(),compactBoxes,'tabs or settings moved during scroll');
    await p.setViewportSize({width,height:844});
    await p.waitForFunction(()=>document.querySelector('#moreSheetModal .more-sheet-content').getBoundingClientRect().height===450);
    assert.deepEqual(await fixedBoxes(),[tabBox,footerBox,...buttons],'tabs or settings moved during scroll');
    await scroll.evaluate(e=>{e.scrollTop=0;});

    await language.click();
    const chooser=p.locator('dialog[data-ue-sheet="language"][open]');
    await chooser.waitFor({state:'visible'});
    assert.deepEqual(await chooser.locator('.ue-dialog-list button').allTextContents(),['한국어','English','Chichewa']);
    assert.equal(await chooser.locator('[aria-current=true]').innerText(),({ko:'한국어',en:'English',ny:'Chichewa'})[lang]);
    await p.keyboard.press('Escape');await chooser.waitFor({state:'hidden'});
    await p.waitForFunction(()=>document.activeElement?.id==='moreLanguageBtn');
    if(width===390&&lang==='ko'){
     await language.click();await chooser.getByRole('button',{name:'English',exact:true}).click();await chooser.waitFor({state:'hidden'});
     await p.waitForFunction(()=>document.documentElement.dataset.lang==='en');
     await language.click();await chooser.getByRole('button',{name:'한국어',exact:true}).click();await chooser.waitFor({state:'hidden'});
     await p.waitForFunction(()=>document.documentElement.dataset.lang==='ko');
    }
    await theme.click();
    assert.equal(await theme.getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
    await sheet.screenshot({path:join(out,'pe-more-dark-'+width+'-'+lang+'.png'),animations:'disabled'});
    await theme.click();
    assert.equal(await theme.getAttribute('aria-pressed'),'false');
    assert.equal(await p.locator('html').getAttribute('data-theme'),null);
    if(!await alerts.isDisabled()){
     if(alertState==='error'){
      assert.equal(await alerts.getAttribute('title'),'Test service unavailable');
      await p.evaluate(()=>{window.__utdPushRecovered=true;});
     }
     await alerts.click();
     const alertDialog=p.locator(subscribed?'#disableMatchAlertsDialog':'#enableMatchAlertsDialog');
     await alertDialog.waitFor({state:'visible'});
     if(alertState==='error'){
      assert.equal(await alerts.getAttribute('title'),'');
      assert.equal(await alerts.locator('#pushAlertLbl').textContent(),'Match alerts');
     }
     await p.keyboard.press('Escape');await alertDialog.waitFor({state:'hidden'});
    }
    assert.equal(await install.isVisible(),false);
    if(width===390&&lang==='en'){
     await p.evaluate(()=>window.dispatchEvent(new Event('beforeinstallprompt',{cancelable:true})));
     await install.waitFor({state:'visible'});
     assert.equal(await install.evaluate(e=>getComputedStyle(e).gridColumn),'1 / -1');
     await p.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
     await install.waitFor({state:'hidden'});
    }
    await sheet.screenshot({path:join(out,'pe-more-'+width+'-'+lang+'.png'),animations:'disabled'});
    await tabs.getByRole('tab').nth(1).click();assert.equal(await tabs.getByRole('tab').nth(1).getAttribute('aria-selected'),'true');await tabs.getByRole('tab').first().click();
    await input.focus();await input.evaluate(e=>window.__peInput=e);
    const samples=[];for(const query of ['a','Chizumulu','zzzzzzzzzzzz','치주','']){
     await input.fill(query);const m=await metrics();samples.push({query,...m});
     assert.ok(Math.abs(m.sheet.y-normal.sheet.y)<=1&&Math.abs(m.sheet.h-normal.sheet.h)<=1,'sheet shifted '+JSON.stringify(m));
     assert.ok(Math.abs(m.field.y-normal.field.y)<=1&&Math.abs(m.field.w-normal.field.w)<=1,'search moved '+JSON.stringify(m));
     assert.equal(await input.evaluate(e=>document.activeElement===e&&window.__peInput===e),true,'input node/focus lost');
     assert.equal(await settings.isVisible(),true);
     assert.equal(await tabs.isVisible(),!query);
    }
    await input.fill('Chizumulu');await p.setViewportSize({width,height:380});await p.waitForFunction(()=>document.querySelector('#moreSheetModal .more-sheet-content').getBoundingClientRect().bottom<=window.innerHeight+1);
    const keyboard=await metrics();assert.ok(keyboard.field.y>=0&&keyboard.field.y+keyboard.field.h<=380);await input.fill('zzzzzzzzzzzz');const empty=await metrics();assert.ok(Math.abs(empty.field.y-keyboard.field.y)<=1&&Math.abs(empty.sheet.h-keyboard.sheet.h)<=1);
    const keyboardFooter=await settings.boundingBox();
    assert.ok(keyboardFooter&&keyboard.scroll.h>0&&keyboard.scroll.y+keyboard.scroll.h<=keyboardFooter.y&&keyboardFooter.y+keyboardFooter.height<=380,'search results or settings clipped by the keyboard');
    await p.setViewportSize({width,height:844});await p.waitForFunction(()=>document.querySelector('#moreSheetModal .more-sheet-content').getBoundingClientRect().height>=400);
    await input.fill('Chizumulu');await sheet.screenshot({path:join(out,'pe-search-'+width+'-'+lang+'.png'),animations:'disabled'});
    await p.evaluate(()=>closeMoreSheet());await p.locator('#moreSheetModal').waitFor({state:'hidden'});assert.ok(Math.abs(await p.evaluate(()=>window.scrollY)-before)<=2,'background position lost');
    assert.equal(await p.locator('#moreSheetSettings #themeBtn').count(),1,'compact settings left More');
    await clickPastNewsNotice(p,'.ue-search');await sheet.waitFor({state:'visible'});
    assert.equal(await settings.isVisible(),false,'settings leaked into header search');
    assert.equal(await input.evaluate(e=>document.activeElement===e),true);
    if(width===390 && (lang==='ko'||lang==='en')){
     for(const [en,ko,...aliases] of [
      ['Mussa Phiri','무사 피리','Musa Phiri'],
      ['Taimon Gomeka','타이몬 고메카','Tygo Gomeka','Taymon Gomeka','타이고 고메카'],
      ['Lema Makamo','레마 마카모','Rhema Makamo','Lema Makato','레마 마카토']
     ]){
      for(const query of [en,ko,...aliases]){
       await input.fill(query);
       assert.deepEqual(await p.locator('#moreSearchResults .more-search-result-text > span').allTextContents(),
        [lang==='ko'?ko:en],query);
      }
     }
    }
    await sheet.locator('.close-btn').click();await sheet.waitFor({state:'hidden'});
    assert.equal(await p.evaluate(()=>document.activeElement.classList.contains('ue-search')),true);
    if(width===768&&lang==='ko'){
     await p.setViewportSize({width:881,height:844});
     await visible(p,'#viewToggleFade');
     await p.locator('#mTabbar').waitFor({state:'hidden'});
     await p.locator('#appSidebar #themeBtn').waitFor({state:'visible'});
     await p.setViewportSize({width:880,height:844});
     await p.locator('#viewToggleFade').waitFor({state:'hidden'});
     await navigate(p,'rounds',true);
     await p.locator('#mTabbar [data-view="more"]').click();
     await visible(p,'#moreSheetSettings #themeBtn');
     await visible(p,'#moreSheetSettings #pushAlertBtn');
     await sheet.locator('.close-btn').click();
    }
    writeFileSync(join(out,'pe-geometry-'+width+'-'+lang+'.json'),JSON.stringify({normal,samples,keyboard,empty},null,2));console.log('PE geometry '+width+' '+lang+' '+JSON.stringify({normal,keyboard}));
   }finally{await ctx.close();}
  });
 }
 // Verify usage-driven history and changed standings without modifying the checked-in data.
 await run('Personal Experience local recommendation and inbox change',async()=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
  await blockAnalytics(ctx);const p=await ctx.newPage();
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});await filled(p,'#mainMiniTableBody');await dismiss(p);
   await p.evaluate(()=>showView('leagueRank'));await p.waitForFunction(()=>JSON.parse(localStorage.getItem('utd:personal-experience:v1')||'{}')['feature:standings']?.count>0);
   // Reproduce the late-news-notice race on the local Pages artifact.
   if(base.hostname==='127.0.0.1')await showLateNewsNoticeFixture(p);
   await p.evaluate(()=>openMoreSheet());await visible(p,'#moreSheetModal');await actPastNewsNotice(p,()=>p.locator('.pe-tabs [role=tab]').nth(1).click({timeout:5000}));assert.match(await p.locator('#moreSearchResults').innerText(),/리그 순위|League Standings/);await p.evaluate(()=>closeMoreSheet());
   await p.evaluate(()=>{const t=leagueData.find(t=>isMyTeamName(t.nameEn,t.nameKo));t.won+=1;window.dispatchEvent(new Event('focus'));});
   await p.waitForFunction(()=>JSON.parse(localStorage.getItem('utd:editorial-updates:v1')||'{}').pending?.['standings:our-club']?.read===false);
   await clickPastNewsNotice(p,'.ue-inbox');await visible(p,'#utdEditorialInbox[open]');assert.match(await p.locator('#utdEditorialInbox .ue-dialog-list').innerText(),/순위·승점|Standings/);await clickPastNewsNotice(p,'.ue-read-all');
   assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('utd:editorial-updates:v1')).pending['standings:our-club'].read),true);
   await p.evaluate(()=>window.dispatchEvent(new Event('focus')));assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('utd:editorial-updates:v1')).pending['standings:our-club'].read),true);
  }finally{await ctx.close();}
 });
 // Only Chizumulu's Overview opts into the combined header and responsive columns.
 if(base.hostname==='127.0.0.1')for(const [width,lang,theme] of [
  [320,'en','dark'],[390,'ko','light'],[820,'ko','dark'],[1280,'en','light']
 ])await run('Club overview layout '+width+' '+lang+' '+theme,async()=>{
  const ctx=await browser.newContext({viewport:{width,height:940},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme});
  try{
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];
   p.on('pageerror',e=>faults.push(e.message));
   if(width===820)await p.route(/\/app\.js(\?|$)/,async r=>{await new Promise(resolve=>setTimeout(resolve,300));await r.continue();});
   const url=new URL('?lang='+lang+'#/club/chizumulu-united-fc',base);
   await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:45000});
   await visible(p,'#squadView.cu-overview [data-stat="gf"]');
   await dismiss(p);
   const header=p.locator('#teamInfoQuickStats');
   const totals=await header.locator('.ti-stat-value').allInnerTexts();
   assert.equal(totals.length,6);
   assert.equal(await p.locator('#teamInfoRecordTab>.ti-record-card .ti-record-rank').isVisible(),false);
   assert.equal(await p.locator('#myTeamInfoView .cu-profile').evaluate(el=>getComputedStyle(el).display),'block');
   const check=async mode=>{
    await visible(p,'#teamInfoRecordTab[data-scope="'+mode+'"] [data-stat="gf"]');
    assert.equal(await p.locator('#teamInfoRecordTab [data-stat="wdl"]').isVisible(),mode!=='league');
    assert.deepEqual(await header.locator('.ti-stat-value').allInnerTexts(),totals);
    const info=await p.evaluate(()=>{
     const get=s=>document.querySelector(s),rect=s=>get(s).getBoundingClientRect();
     const a=rect('#teamInfoRecordTab>.ti-record-card'),b=rect('#teamInfoOverviewTab .ti-form-card');
     const clipped=[...document.querySelectorAll('.cu-profile,.cu-tools,.cu-record-head,.cu-columns,.cu-columns .ti-card,.cu-columns .ti-record-card,.cu-columns .ti-record-grid,.cu-columns .ti-record-item')].filter(el=>el.clientWidth>0&&el.scrollWidth>el.clientWidth+2).map(el=>el.className);
     return {clipped,wide:rect('#tiSection-overview').width>=660,beside:a.right<=b.left+1,below:b.top>=a.bottom-1};
    });
    assert.deepEqual(info.clipped,[],mode+' overflow '+info.clipped.join(', '));
    assert.ok(info.wide?info.beside:info.below,mode+' grid '+JSON.stringify(info));
   };
   await check('league');
   await p.locator('#myTeamInfoView .cu-profile').screenshot({path:join(out,'club-profile-'+width+'.png'),animations:'disabled'});
   for(const mode of ['cup','total','league']){
    await clickPastNewsNotice(p,'#teamOverviewCompFilter [data-comp="'+mode+'"]');
    await check(mode);
   }
   await p.locator('.cu-columns').screenshot({path:join(out,'club-grid-'+width+'.png'),animations:'disabled'});
   await clickPastNewsNotice(p,'#tiAboutBtn');
   await visible(p,'#tiSection-about.active');
   assert.equal(await p.locator('#squadView.cu-overview').count(),0);
   await clickPastNewsNotice(p,'#tiOverviewBtn');
   await visible(p,'#squadView.cu-overview #tiSection-overview.active');
   await clickPastNewsNotice(p,'#tiNextTeamBtn');
   await visible(p,'#otherTeamFullView');
   assert.equal(await p.locator('#squadView.cu-overview').count(),0);
   await clickPastNewsNotice(p,'#tiPrevTeamBtn');
   await visible(p,'#squadView.cu-overview [data-stat="gf"]');
   await check('league');
   assert.deepEqual(faults,[]);
  }finally{await ctx.close();}
 });
 // Owner-approved readability cards. Exercise the built assets, including lazy panels.
 if(base.hostname==='127.0.0.1')for(const width of [390,1280])await run('Club fan interactions '+width,async()=>{
  const {checkClubFan}=await import('./club-fan-browser.mjs');
  await checkClubFan({browser,base,out,width});
 });
 if(base.hostname==='127.0.0.1')for(const width of [390,1280])await run('Club and league readability '+width,async()=>{
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
  try{
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];
   p.on('pageerror',e=>faults.push(e.message));
   const visit=async (route,selector)=>{
    await p.goto(new URL('?lang=ko#/'+route,base).href,{waitUntil:'domcontentloaded'});
    await visible(p,selector);
    await dismiss(p);
    assert.equal(await p.locator(selector).first().evaluate(n=>n.scrollWidth<=n.clientWidth+3),true,'overflow '+route);
   };
   const club='club/chizumulu-united-fc';
   await visit('news/report','#reportView .ux-week');
   assert.doesNotMatch(await p.locator('#reportView').innerText(),/이\(가\)|은\(는\)|현재 0점인 승점 차/);
   await p.locator('#reportView .report-card-result details').first().evaluate(d=>d.open=true);
   await visible(p,'#reportView .report-paragraph');
   await visit(club,'#teamInfoHalfReviewTab .ux-half');
   await visible(p,'.ti-ha-split-card .ux-venue');
   await visit(club+'/analysis','#teamInfoAnalysisTab .ux-overview');
   assert.equal(await p.locator('#teamInfoAnalysisTab details.ux-panel').count(),6);
   await p.locator('.ta-nav-chip[data-target="taSecPlayers"]').evaluate(b=>b.click());
   await visible(p,'#taSecPlayers[open] #taPlayerCompare .ux-fold summary');
   await p.locator('#taPlayerCompare .ux-fold').evaluate(el=>el.open=true);
   await visible(p,'#taPlayerCompare .ta-caution');
   await p.locator('.ta-nav-chip[data-target="taSecLineup"]').evaluate(b=>b.click());
   await visible(p,'#taSecLineup[open] .ux-pair');
   const chips=p.locator('#teamInfoImpactCard button.ti-impact-chip');
   assert.ok(await chips.count()>1);
   const selected=await chips.nth(1).getAttribute('data-player-number');
   await chips.nth(1).evaluate(el=>el.click());
   assert.equal(await p.locator('#teamInfoImpactCard [aria-pressed="true"]').getAttribute('data-player-number'),selected);
   assert.equal(await p.locator('#teamInfoImpactCard .ux-split .ux-meter').count(),2);
   await visit('player/22','#dpp-tab-season');
   await p.locator('#dpp-tab-season').evaluate(el=>el.click());
   await visible(p,'#dpp-panel-season .ux-mate');
   await visible(p,'#dpp-panel-season .ux-split');
   for(const card of await p.locator('#dpp-panel-season .ux-player').all()){
    assert.equal(await card.evaluate(n=>n.scrollWidth<=n.clientWidth+2),true);
   }
   await visit('venues','#venueModeBtnTravel');
   await p.locator('#venueModeBtnTravel').evaluate(el=>el.click());
   await visible(p,'#travelImpactWrap .ux-miles .ux-mine');
   assert.equal(await p.locator('#travelImpactWrap .ux-distance b').count(),3);
   assert.doesNotMatch(await p.locator('#travelImpactWrap').innerText(),/은\(는\)|일정이 확정된 미개최|venue-matrix\.js/);
   await p.locator('.ux-all-trips').evaluate(el=>el.open=true);
   await visible(p,'#tiClubTable .ti-sort-btn');
   assert.equal(await p.locator('#tiClubTable tbody tr').count(),await p.locator('.ux-miles li').count());
   await p.locator('#tiClubTable .ti-sort-btn').first().evaluate(el=>el.click());
   assert.equal(await p.locator('#tiClubTable thead th').first().getAttribute('aria-sort'),'ascending');
   await visit('predict/model','#aiTrackSummary .ai-track-chip-val');
   assert.equal(await p.locator('#aiTrackSummary .ux-meter').count(),2);
   const details=p.locator('#aiTrackDetails');
   await details.evaluate(el=>el.open=true);
   await visible(p,'#aiTrackSurprise .ux-upset');
   assert.equal(await p.locator('#aiTrackSurprise .ux-chances .is-actual').count(),await p.locator('#aiTrackSurprise .ux-upset').count());
   await p.locator('.ai-surp-details').evaluate(el=>el.open=true);
   await visible(p,'.ai-surp-details .ai-surp-us');
   await p.locator('#uxCorrect').evaluate(el=>el.open=true);
   await visible(p,'#aiTrackCorrectionSummary');
   assert.equal(await p.locator('.ai-track-section').evaluate(n=>n.scrollWidth<=n.clientWidth+2),true);
   await visit(club+'/predict','.team-magic-number-card .magic-number-item');
   await visible(p,'#teamInfoPathFinder .path-finder-card');
   const labels=await p.evaluate(()=>[pathFinderFixtureScheduleLabel({round:25}),wkKo(25)]);
   assert.equal(labels[0],labels[1]);
   await visit('predict/race','#uxRankSummary .ux-ranks');
   assert.equal(await p.locator('#uxRankSummary .ux-rate').count(),4);
   await p.locator('#uxRankFull').evaluate(d=>d.open=true);
   await visible(p,'#rankProbMatrix tbody tr');
   await visit('stats/analysis','.forf-card .ux-team');
   const matches=p.locator('.forf-match:not([hidden])');
   const count=await p.locator('.forf-match').count();
   assert.equal(await matches.count(),Math.min(3,count));
   if(count>3){await p.locator('.forf-card .ux-more').evaluate(b=>b.click());assert.equal(await matches.count(),count);}
   await p.locator('.ux-team').selectOption('Chizumulu United FC');
   for(const row of await matches.allInnerTexts())assert.match(row,/치주물루/);
   await visit('coach/mcfallen-mafuta','.ux-coach');
   assert.ok(await p.locator('.ux-donut strong').evaluate(n=>{
    const ring=n.closest('.ux-donut').getBoundingClientRect(), value=n.getBoundingClientRect();
    return value.height<parseFloat(getComputedStyle(n).lineHeight)*1.5 && value.width<ring.width-12;
   }),'win rate fits on one line inside the ring');
   await visit('match/id/utd-2026.ekwendeni-fc.chizumulu-united-fc','.ux-goals');
   assert.match(await p.locator('.ux-goals').first().innerText(),/35.*디자이어[\s\S]*티모시/);
   assert.deepEqual(faults,[]);
  }finally{await ctx.close();}
 });
 if(base.hostname==='127.0.0.1')for(const width of [390,1280])await run('Chiteko records and annual image '+width,async()=>{
  const ctx=await browser.newContext({viewport:{width,height:880},isMobile:width<800,hasTouch:width<800,
   serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR',acceptDownloads:true});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  p.on('pageerror',e=>faults.push(e.message));
  const root='#chitekoNewsView .ur-desk';
  try{
   await p.goto(base.href+'?lang=ko',{waitUntil:'domcontentloaded',timeout:45000});
   await filled(p,'#mainMiniTableBody');await dismiss(p);
   await checkHomeReports(p);
   const news=async()=>{
    await p.evaluate(()=>{location.hash='#/news';});await visible(p,root);await dismiss(p);
   };
   await news();
   const box=p.locator(root);
   assert.equal(await box.count(),1);
   assert.equal(await p.locator('dialog .ur-desk').count(),0);
   assert.ok(await box.evaluate(e=>e.closest('.ctn-editorial-front')&&e.previousElementSibling));
   await p.evaluate(()=>{
    const input=document.getElementById('chitekoArticleSearch');input.value='UTD no match 77952';input.dispatchEvent(new Event('input'));
   });
   assert.equal(await box.count(),0);
   await p.evaluate(()=>{
    const input=document.getElementById('chitekoArticleSearch');input.value='';input.dispatchEvent(new Event('input'));
   });
   await visible(p,root);
   await box.screenshot({path:join(out,'chiteko-records-'+width+'.png'),animations:'disabled'});
   const groups=box.locator('.ur-group');
   assert.equal(await groups.count(),2);
   assert.equal(await groups.evaluateAll(els=>Math.abs(els[0].getBoundingClientRect().top-els[1].getBoundingClientRect().top)<2),width>800);
   assert.equal(await box.locator('.ur-story .ur-icon[aria-hidden="true"]').count(),await box.locator('.ur-story').count());
   assert.equal(await box.locator('.ur-column > summary .ur-icon').count(),5);
   for(const part of ['.ur-more','.ur-week','.ur-preview']){
    if(await box.locator(part).count())await clickPastNewsNotice(p,root+' '+part+' > summary');
   }
   assert.equal(await box.locator('.ur-week a[href="#/news/report"]').count(),1);
   assert.equal(await box.evaluate(e=>[e,...e.querySelectorAll('.ur-row,.ur-story')].every(n=>n.scrollWidth<=n.clientWidth+2)),true);
   if(await box.locator('.ur-year').count()){
    await clickPastNewsNotice(p,root+' .ur-year > summary');
    const save=root+' .ur-actions [data-ur-save]';await visible(p,save);
    assert.deepEqual(await box.locator('canvas').evaluate(e=>[e.width,e.height]),[1080,1350]);
    const ready=p.waitForEvent('download',{timeout:15000});
    await clickPastNewsNotice(p,save);const png=await ready;
    assert.match(png.suggestedFilename(),/^chizumulu-\d{4}\.png$/);
    await png.saveAs(join(out,'chiteko-year-'+width+'.png'));
    await box.locator('.ur-year-content').screenshot({path:join(out,'year-page-'+width+'.png'),animations:'disabled'});
   }
   assert.equal(await box.locator('details.ur-column').count(),5);
   for(const id of ['rivals','numbers','local','moments','timeline']){
    const panel=root+' .ur-'+id;
    await clickPastNewsNotice(p,panel+' > summary');
    await visible(p,panel+' .ur-list .ur-row');
    assert.equal(await p.locator(panel).evaluate(el=>el.scrollWidth<=el.clientWidth+2),true);
   }
   assert.ok(await box.locator('.ur-local a[href^="https://www.facebook.com/"][rel~="noopener"]').count()>=2);
   await visible(p,root+' .ur-local a[href^="#/match/"]');
   await visible(p,root+' .ur-moments a[href^="#/player/"]');
   await visible(p,root+' .ur-timeline a[href="#/club/chizumulu-united-fc/about"]');
   await box.locator('.ur-local').screenshot({path:join(out,'chiteko-local-'+width+'.png'),animations:'disabled'});
   await actPastNewsNotice(p,()=>box.locator('.ur-moments .ur-sources a[href^="#/player/"]').first().click({timeout:5000}));
   await visible(p,'#playerProfileView .ur-form > summary');
   assert.equal(await p.locator('#playerProfileView .dpp-season-card + .ur-form + .dpp-tabs').count(),1,'Season stats must precede player form and profile tabs');
   await clickPastNewsNotice(p,'.ur-form > summary');
   assert.equal(await p.locator('.ur-form .ur-totals b').count(),4);
   assert.equal(await p.locator('.ur-form a.ur-row').count(),5);
   assert.equal(await p.locator('.ur-form .ur-score').count(),5);
   assert.equal(await p.locator('.ur-form').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   assert.equal(await p.locator('.ur-form .ur-totals b').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=20),true);
   await p.locator('.ur-form').screenshot({path:join(out,'player-form-'+width+'.png'),animations:'disabled'});
   await p.evaluate(()=>{location.hash='#/club/chizumulu-united-fc';});
   await visible(p,'#utdClubBook summary');
   await clickPastNewsNotice(p,'#utdClubBook summary');
   await visible(p,'#utdClubBook a[href^="#/player/"]');
   await visible(p,'#utdClubBook a[href="#/archive/clubs"]');
   await visible(p,'#utdClubBook .ur-bar[aria-hidden="true"]');
   await visible(p,'#utdClubBook .ur-big .ur-score');
   assert.equal(await p.locator('#utdClubBook .ur-tile').count(),3);
   assert.equal(await p.locator('#utdClubBook .ur-records').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   await p.locator('#utdClubBook').screenshot({path:join(out,'club-book-'+width+'.png'),animations:'disabled'});
   await news();
   for(const [kind,view] of [['race','leagueRank'],['near','player'],['fixture','match']]){
    const target=root+' [data-record="'+kind+'"]';
    if(kind!=='race'&&!await p.locator(target).count())continue;
    const href=await p.locator(target).getAttribute('href');
    await clickPastNewsNotice(p,target);
    await p.waitForFunction(([view,href])=>document.body.dataset.view===view&&location.hash===href,[view,href],{timeout:15000});
    await news();
   }
   await layout(p,width<800);assert.deepEqual(faults,[]);
  }finally{await ctx.close();}
 });
 if(base.hostname==='127.0.0.1')await run('Device-local fixture saves and recap',async()=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage();
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await filled(p,'#mainMiniTableBody');await dismiss(p);
   await checkHomeReports(p);
   const path=await p.evaluate(()=>{
    for(const k of allRoundKeysIncludingScheduled()){
     const m=buildRoundMatches(k).find(m=>m.fixtureId&&!m.movedToWeek&&!m.postponed);
     if(m)return leagueFixturePath(m.homeEn,m.awayEn,m.fixtureId);
    }
   });
   assert.ok(path);
   await p.evaluate(path=>{location.hash='#/'+path;},path);
   const save='#utdFanMatch [data-uf-save]';
   await visible(p,save);await clickPastNewsNotice(p,save);
   assert.equal(await p.locator(save).getAttribute('aria-pressed'),'true');
   assert.equal((await analyticsEvents(p,'utd_fixture_save')).length,1);
   await p.evaluate(path=>{
    const storage='utd:editorial-updates:v1',state=JSON.parse(localStorage.getItem(storage));
    const fixtureId=decodeURIComponent(path.split('/').at(-1));
    if(!UTDFan.isSaved('news:test',fixtureId))throw Error('Missing linked article');
    const key='league:'+fixtureId;
    if(!state.snap.fixtures[key])throw Error('Missing fixture snapshot');
    state.snap.fixtures[key]=JSON.stringify(['2026-01-01','12:00',false,false,null,null,null,null,null]);
    localStorage.setItem(storage,JSON.stringify(state));
   },path);
   await p.reload({waitUntil:'domcontentloaded',timeout:45000});await dismiss(p);
   await visible(p,save);assert.equal(await p.locator(save).getAttribute('aria-pressed'),'true');
   await p.evaluate(()=>showView('rank'));await visible(p,'#utdFanHome .uf-saved .uf-link');
   assert.equal(await p.locator('#utdFanHome .uf-saved .uf-link').getAttribute('href'),'#/'+path);
   await clickPastNewsNotice(p,'.ue-inbox');await visible(p,'#utdEditorialInbox[open]');
   await clickPastNewsNotice(p,'#utdEditorialInbox [data-filter="saved"]');
   const update='#utdEditorialInbox .ue-update-row:not(.ue-update-related)';
   await visible(p,update);assert.equal(await p.locator(update).count(),1);
   assert.match(await p.locator(update+' .ue-update-meta').innerText(),/저장 경기|Saved/);
   await clickPastNewsNotice(p,update);await visible(p,save);
   assert.equal(await p.locator(save).getAttribute('data-uf-save'),path);
   await p.evaluate(()=>showView('rank'));await visible(p,'#utdFanHome .uf-saved .uf-link');
   await clickPastNewsNotice(p,'#utdFanHome .uf-saved .uf-star');
   assert.equal(await p.locator('#utdFanHome .uf-saved').count(),0);
   await checkHomeReports(p);
   assert.equal((await analyticsEvents(p,'utd_fixture_unsave')).length,1);
   await layout(p,true);
  }finally{await ctx.close();}
 });
 // Verify the approved mobile controls using independent sessions, including Pages.
 for(const [width,lang,theme] of [[320,'ko','dark'],[390,'ko','light'],[430,'en','dark']]){
  await run('Mobile home tools '+width+' '+lang+' '+theme,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:800},isMobile:true,hasTouch:true,timezoneId:'Asia/Seoul',serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme});
   try{
    await blockAnalytics(ctx);
    const p=await ctx.newPage();
    await p.addInitScript(theme=>localStorage.setItem('nrfa-theme',theme),theme);
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await filled(p,'#mainMiniTableBody');await dismiss(p);
    await p.evaluate(()=>document.fonts.ready);
    assert.equal(await p.locator('#viewToggleWrap .nav-pc-art:visible').count(),0,'desktop icons on mobile');
    const tools=p.locator('#nextMatchStrip .nmh-bottom .nms-action-group');
    if(await tools.isVisible()){
     const dims=await tools.locator('button').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return [r.left,r.right,r.width,r.height]}));
     assert.equal(dims.length,3);
     assert.ok(dims.every(([x,right,w,h],i)=>w>=39&&h>=43&&(!i||x>=dims[i-1][1]-.5)),JSON.stringify(dims));
    }
    await p.screenshot({path:join(out,'tools-home-'+width+'.png'),animations:'disabled'});
    const trigger='#nextMatchStrip button[onclick="openLeagueCalendarSubscription()"]';
    if(await p.locator(trigger).isVisible())await clickPastNewsNotice(p,trigger);
    else await p.evaluate(()=>openLeagueCalendarSubscription());
    const dialog=p.locator('#calendarSubscriptionDialog[open]');
    await dialog.waitFor({state:'visible'});
    assert.ok(await dialog.evaluate(e=>Math.abs(e.getBoundingClientRect().bottom-innerHeight)<2&&e.scrollWidth<=e.clientWidth+1));
    assert.equal(await dialog.locator('details').evaluate(e=>e.open),false);
    await dialog.locator('summary').click();
    assert.ok(await dialog.locator('input[readonly]').isVisible());
    assert.equal(await dialog.locator('button').count(),4);
    await dialog.screenshot({path:join(out,'tools-calendar-'+width+'.png'),animations:'disabled'});
    await dialog.locator('form button').click();
    await clickPastNewsNotice(p,'#mTabbar button[data-view="more"]');
    await visible(p,'#moreSheetModal.pe-ready');
    const list=p.locator('#moreSearchResults');
    await list.locator('button').first().waitFor({state:'visible'});
    assert.equal(await list.locator('.more-search-avatar:not(:has(img,svg))').count(),0);
    await p.locator('#moreSheetModal .more-sheet-content').screenshot({path:join(out,'tools-more-'+width+'.png'),animations:'disabled'});
    const field=p.locator('#moreSearchInput');
    await field.fill(lang==='ko'?'치주물루':'Chizumulu');
    assert.equal(await p.locator('#moreSearchHints button').count(),0);
    await field.fill(lang==='ko'?'카롱가':'Karonga');
    const match=list.locator('button').filter({hasText:lang==='ko'?'치주물루':'Chizumulu'}).filter({hasText:lang==='ko'?'카롱가':'Karonga'});
    assert.equal(await match.count(),1);
    assert.ok(await list.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await match.click();
    await p.waitForFunction(()=>location.hash.includes('/cup/faCup2627/match/north-r2-4'));
    assert.equal(await p.locator('#moreSheetModal').isVisible(),false);
   }finally{await ctx.close();}
  });
 }

 // A fresh context owns these temporary follows on both the PR build and Pages.
 async function showFavorites(p,width){
  if(width<=880){
   assert.equal(await p.locator('#utdFanHome .uf-favorites').count(),0);
   await clickPastNewsNotice(p,'.m-tab[data-view="more"]');
   await visible(p,'#utdFanMore .uf-favorites summary');
  }else await visible(p,'#utdFanHome .uf-favorites summary');
 }
 for(const [width,lang,theme] of [[320,'en','dark'],[390,'ko','light'],[820,'ny','dark'],[1280,'ko','light']]){
  await run('Favorite card '+width+' '+lang+' '+theme,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:860},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme});
   try{
    await blockAnalytics(ctx);
    const p=await ctx.newPage();
    await p.goto(new URL('?lang='+lang+'#/club/chizumulu-united-fc',base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await visible(p,'#utdFanTeam button');await dismiss(p);
    await clickPastNewsNotice(p,'#utdFanTeam button');
    await p.evaluate(()=>showView('rank'));
    await showFavorites(p,width);
    await clickPastNewsNotice(p,'.uf-favorites summary');
    const card=p.locator('.uf-favorites');
    await visible(p,'.uf-favorites .uf-name');
    await p.evaluate(()=>document.fonts.ready);
    assert.equal(await card.locator('.uf-stat').count(),2);
    assert.equal(await card.locator('.uf-remove').isVisible(),false);
    const metrics=await card.evaluate(el=>{
     const rect=s=>el.querySelector(s).getBoundingClientRect();
     const clipped=[el,...el.querySelectorAll('.uf-body,.uf-line,.uf-name,.uf-stats,.uf-fixture,.uf-game-meta')].filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>n.className);
     const kickoff=el.querySelector('.uf-kickoff');
     return {clipped,editClear:rect('.uf-count').right<=rect('.uf-edit').left,
      height:Math.round(el.getBoundingClientRect().height),singleTime:!kickoff||kickoff.offsetHeight<=parseFloat(getComputedStyle(kickoff).lineHeight)+1};
    });
    assert.deepEqual(metrics.clipped,[]);assert.ok(metrics.editClear&&metrics.singleTime,JSON.stringify(metrics));
    await card.screenshot({path:join(out,'favorite-card-'+width+'.png'),animations:'disabled'});
    await clickPastNewsNotice(p,'.uf-favorites .uf-open');
    await visible(p,'#squadView.cu-overview #utdFanTeam button[aria-pressed="true"]');
   }finally{await ctx.close();}
  });
 }
 if(base.hostname==='127.0.0.1')for(const width of [390,1280])await run('Favorites and local score prediction '+width,async()=>{
  const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<800,hasTouch:width<800,serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  p.on('pageerror',e=>faults.push(e.message));
  try{
   await p.goto(base.href+'?lang=ko',{waitUntil:'domcontentloaded',timeout:45000});
   await filled(p,'#mainMiniTableBody');await dismiss(p);
   await p.evaluate(()=>showView('squad'));
   const team='#utdFanTeam button',player='#utdFanPlayer button';
   await visible(p,team);await clickPastNewsNotice(p,team);
   assert.equal(await p.locator(team).getAttribute('aria-pressed'),'true');
   await p.evaluate(()=>openSquadPlayerProfile(21));
   await visible(p,player);
   const placement=await p.locator(player).evaluate(button=>{
    const profile=button.closest('#playerProfileView');
    const rect=selector=>profile.querySelector(selector).getBoundingClientRect();
    const star=button.getBoundingClientRect(),share=rect('[data-dpp-share]'),hero=rect('.dpp-hero');
    return {
     above:star.bottom<=hero.top,
     shareVisible:share.width>0,
     aligned:share.width?star.right<=share.left&&Math.abs(star.top-share.top)<1:Math.abs(star.right-hero.right)<1,
     target:star.width>=44&&star.height>=44,
     joined:Math.abs(hero.bottom-rect('.dpp-season-card').top)<1
    };
   });
   assert.deepEqual(placement,{above:true,shareVisible:width<1024,aligned:true,target:true,joined:true});
   assert.equal(await p.locator(player).getAttribute('aria-label'),'관심 선수 등록');
   assert.equal(await p.locator(player+' svg').count(),1);
   await clickPastNewsNotice(p,player);
   assert.equal(await p.locator(player).getAttribute('aria-pressed'),'true');
   assert.equal(await p.locator(player).getAttribute('aria-label'),'관심 선수 해제');
   assert.equal(await p.locator('.uf-favorites .uf-line').count(),2);
   const updated=await p.evaluate(()=>{
    const read=()=>Object.values(JSON.parse(localStorage.getItem('utd:editorial-updates:v1')).pending).filter(e=>e.kind==='following');
    const before=read().length;
    squadPlayerStats[21].goals++;window.dispatchEvent(new Event('focus'));
    return [before,read().length,read()[0]?.read];
   });
   assert.deepEqual(updated,[0,1,false]);
   const path=await p.evaluate(()=>{
    const fixture=allRoundKeysIncludingScheduled().flatMap(k=>buildRoundMatches(k))
     .find(x=>x.fixtureId&&x.isScheduled&&!x.postponed&&!x.movedToWeek&&!x.pendingResult&&x.kickoffDate&&x.kickoffTime&&!pendingLeagueResultForFixture(x));
    if(!fixture)return null;
    const kickoff=kickoffUTCMillis(fixture.kickoffDate,fixture.kickoffTime);
    Date.now=()=>kickoff-86400000;
    const path=leagueFixturePath(fixture.homeEn,fixture.awayEn,fixture.fixtureId);
    location.hash='#/'+path;return path;
   });
   if(path){
    const root='#utdFanMatch .uf-pick';
    await visible(p,root);await clickPastNewsNotice(p,root+' summary');
    const inputs=p.locator(root+' input');
    await inputs.nth(0).fill('2');await inputs.nth(1).fill('1');
    await clickPastNewsNotice(p,root+' button[type="submit"]');
    await p.waitForFunction(()=>document.querySelector('#utdFanMatch .uf-pick summary')?.textContent.includes('2 : 1'));
    assert.equal((await analyticsEvents(p,'utd_prediction_save')).length,1);
    assert.equal(await p.locator('#utdFanHome .uf-predictions a').getAttribute('href'),'#/'+path);
    await p.evaluate(()=>{Date.now=()=>Date.parse('2030-01-01T00:00Z');renderMatchCenterIdentity();});
    await visible(p,'#utdFanMatch .uf-verdict');assert.equal(await p.locator(root+' input').count(),0);
   }
   await p.evaluate(()=>showView('rank'));await showFavorites(p,width);await clickPastNewsNotice(p,'.uf-favorites summary');
   assert.equal(await p.locator('.uf-favorites .uf-line').count(),2);
   const favorites=p.locator('.uf-favorites');
   assert.equal(await favorites.locator('.uf-count').innerText(),'2');
   assert.equal(await favorites.locator('.uf-open .uf-avatar').count(),2);
   const clubRow=favorites.locator('.uf-line').first();
   assert.match(await clubRow.locator('.uf-name').innerText(),/치주물루/);
   assert.match(await clubRow.locator('.uf-stats').innerText(),/승점/);
   const game=clubRow.locator('a.uf-fixture');
   assert.match(await game.getAttribute('href'),/^#\/(cup\/|match\/)/);
   assert.doesNotMatch(await game.innerText(),/치주물루/);
   assert.equal(await favorites.locator('.uf-remove:visible').count(),0);
   await favorites.scrollIntoViewIfNeeded();
   assert.ok(await favorites.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await p.screenshot({path:join(out,'fan-home-'+width+'.png'),animations:'disabled'});
   await clickPastNewsNotice(p,'.uf-favorites .uf-edit');
   assert.equal(await favorites.locator('.uf-remove:visible').count(),2);
   await p.keyboard.press('Escape');
   assert.equal(await favorites.locator('.uf-remove:visible').count(),0);
   await clickPastNewsNotice(p,'.uf-favorites .uf-edit');
   await actPastNewsNotice(p,()=>clubRow.locator('button.uf-btn').click({timeout:5000}));
   assert.equal(await favorites.locator('.uf-count').innerText(),'1');
   assert.equal(await favorites.locator('.uf-remove:visible').count(),1);
   await clickPastNewsNotice(p,'.uf-favorites .uf-edit');
   assert.equal(await favorites.locator('.uf-remove:visible').count(),0);
   assert.equal(await p.locator('.uf-favorites .uf-line').count(),1);
   assert.equal((await analyticsEvents(p,'utd_follow')).length,2);
   assert.equal((await analyticsEvents(p,'utd_unfollow')).length,1);
   await layout(p,width<800);assert.deepEqual(faults,[]);
  }finally{await ctx.close();}
 });
 // Cross-check the league summaries against all results, including rescheduled matches.
 if(base.hostname==='127.0.0.1')for(const [width,lang] of [[390,'ko'],[1440,'en']]){
  await run('League records and bye weeks '+width+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
   try{
    await blockAnalytics(ctx);
    const p=await ctx.newPage();
    await p.goto(new URL('?lang='+lang+'#/club/chizumulu-united-fc',base).href,{waitUntil:'domcontentloaded'});
    await dismiss(p);
    const card=p.locator('#myTeamInfoView .ti-bye-flow-card');
    await actPastNewsNotice(p,()=>card.locator('summary').click({timeout:10000}));
    await visible(p,'#myTeamInfoView .ti-bye-flow-svg');
    const issues=await p.evaluate(() => {
     const issues=[];
     const check=(ok,msg)=>{if(!ok)issues.push(msg)};
     const results=collectPlayedMatches().sort(compareMatchKickoff);
     const logs=buildTeamMatchLog();
     for(const team of leagueData){
      const name=team.nameEn,flow=computeByeWeekFlow(name,team.nameKo);
      const played=results.filter(m=>m.homeEn===name||m.awayEn===name);
      const outcomes=played.map(m=>Math.sign((m.homeScore-m.awayScore)*(m.homeEn===name?1:-1)))
       .map(n=>n>0?'W':n<0?'L':'D').join('');
      check(team.form.join('')===outcomes&&logs[name].map(m=>m.result).join('')===outcomes,name+' kickoff order');
      if(flow.hasBye){
       check(flow.before.played+flow.after.played===team.played,name+' missing games');
       check(flow.before.points+flow.after.points===3*team.won+team.drawn,name+' bye points');
       check([...flow.before.games,...flow.after.games].map(g=>g.result).join('')===outcomes,name+' bye form');
      }
     }
     for(const key of allRoundKeysIncludingScheduled()){
      const rows=buildRoundMatches(key);
      for(const bye of rows.filter(m=>m.isBye)){
       check(!rows.some(m=>!m.isBye&&!m.postponed&&!m.movedToWeek&&[m.homeEn,m.awayEn].includes(bye.teamEn)),key+' bye '+bye.teamEn);
      }
     }
     // Regular week 18 stores the scorer names directly on the seven results.
     const week=topScorersData.reduce((s,t)=>s+(t.goalsByRound[19]||0),0);
     check(week===17,'week 18 individual goals: '+week);
     check(computeMultiGoalGames().filter(m=>m.roundNum===19).length===3,'week 18 braces');
     const timelines=computePlayerGoalTimelines();
     const phiri=topScorersData.filter(t=>t.key==='MUSA PHIRI'||t.key==='MUSSA PHIRI');
     check(phiri.length===1 && phiri[0].key==='MUSSA PHIRI' && phiri[0].teamEn==='Euthini Veterans FC','one Mussa Phiri record');
     check(!timelines['MUSA PHIRI'] && ['Lube Masters FC','Chibavi Real Stars FC'].every(opp=>
      timelines['MUSSA PHIRI']?.some(g=>g.oppEn===opp && g.homeAway==='H' && g.goals===1)),'Mussa Phiri goals against Lube and Chibavi');
     for(const [key,aliases,side,opponents] of [
      ['TAIMON GOMEKA',['TYGO GOMEKA','TAYMON GOMEKA'],'H',['Vision S Academy','Luviri FC']],
      ['LEMA MAKAMO',['RHEMA MAKAMO','LEMA MAKATO'],'A',['Euthini Veterans FC',"M'mbelwa Warriors FC"]]
     ]){
      const rows=topScorersData.filter(t=>t.key===key || aliases.includes(t.key));
      check(rows.length===1 && rows[0].key===key && rows[0].teamEn==='Lube Masters FC','one Lube record for '+key);
      check(aliases.every(alias=>!timelines[alias]) && opponents.every(opp=>
       timelines[key]?.some(g=>g.oppEn===opp && g.homeAway===side && g.goals===1)),'Lube goals for '+key);
     }
     for(const t of topScorersData){
      const timeline=timelines[t.key]||[];
      check(timeline.reduce((s,g)=>s+g.goals,0)===t.goals,'timeline '+t.key);
      check(timeline.reduce((s,g)=>s+(g.isPk?g.goals:0),0)===t.pkGoals,'penalties '+t.key);
     }
     return issues;
    });
    assert.deepEqual(issues,[]);
    const labels=await card.locator('.ti-bye-flow-col-label').allTextContents();
    const played=await p.evaluate(()=>leagueData.find(t=>t.nameEn==='Chizumulu United FC').played);
    assert.equal(labels.length,2);
    assert.equal(labels.reduce((n,s)=>n+Number(s.match(/\d+/)?.[0]),0),played);
    const axis=await card.locator('svg text').allTextContents();
    assert.ok(axis.includes(lang==='ko'?'연기':'MU'),JSON.stringify(axis));
    await p.goto(new URL('?lang='+lang+'#/scorers',base).href);
    await clickPastNewsNotice(p,'#scorersView [data-mode="multi"]');
    const rounds=await p.locator('#multiGoalGroupsWrap .multigoal-card-round').allTextContents();
    assert.equal(rounds.filter(s=>s===(lang==='ko'?'18라운드':'Round 18')).length,3,JSON.stringify(rounds));
    // Team comparison loads in its own bundle. Check the same completed game through its actual route.
    await p.goto(new URL('?lang='+lang+'#/compare/chilumba-barracks-fc/m-mbelwa-warriors-fc',base).href);
    const comparison=p.locator('#teamCompareBody .tc-h2h-card');
    await visible(p,'#teamCompareBody .tc-h2h-card .tc-h2h-score');
    assert.match(await comparison.locator('.tc-h2h-score').first().innerText(),/1\s*:\s*0/);
    assert.equal(await comparison.locator('.is-upcoming').count(),0);
   }finally{await ctx.close();}
  });
 }
 // Keep league crests and team labels aligned regardless of action count or status.
 if(base.hostname==='127.0.0.1')for(const [width,lang] of [[390,'ko'],[820,'en'],[1440,'ko'],[1440,'en']]){
  await run('League fixture alignment '+width+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
   try{
    await blockAnalytics(ctx);
    const p=await ctx.newPage();
    for(const mode of ['21','month/2026-12']){
     await p.goto(new URL('?lang='+lang+'#/rounds/'+mode,base).href,{waitUntil:'domcontentloaded'});
     await dismiss(p);
     const list=p.locator('#roundMatchList');
     await visible(p,'#roundMatchList .rmd-row .rmd-logo');
     await p.evaluate(()=>document.fonts.ready);
     const rows=await list.locator('.rmd-row').evaluateAll(items=>items.map(row=>{
      const rect=s=>row.querySelector(s).getBoundingClientRect();
      const mid=rect('.rmd-mid');
      return {ref:!!row.querySelector('a[href$="ekwendeni-fc.chizumulu-united-fc"]'),
       single:!!row.querySelector('.rmd-mid.is-single'),
       points:[rect('.rmd-home .rmd-logo').left,rect('.rmd-away .rmd-logo').left,
        rect('.rmd-home .rmd-team-name').right,rect('.rmd-away .rmd-team-name').left,mid.left,mid.right],
       end:rect('.rmd-end').width};
     }));
     const ref=rows.find(r=>r.ref);
     assert.ok(ref && rows.some(r=>r.single),JSON.stringify(rows));
     if(width===1440)assert.equal(ref.end,248);
     for(const row of rows)row.points.forEach((x,i)=>assert.ok(Math.abs(x-ref.points[i])<1,JSON.stringify({ref,row})));
     await list.screenshot({path:join(out,'league-alignment-'+width+'-'+lang+'-'+mode.replace('/','-')+'.png'),animations:'disabled'});
     if(mode.startsWith('month/')){
      // Even on a shared matchday each move must identify its own original week.
      const moves=await p.evaluate(month=>collectSeasonScheduleMatches()
       .filter(m=>m.changed&&m.movedFromWeek&&m.kickoffDate?.startsWith(month)&&
        !isMakeupPos(m.movedFromWeek)&&!isMakeupPos(roundKeyPos(m.__rk)))
       .map(m=>({id:m.fixtureId,from:m.movedFromWeek,to:roundKeyPos(m.__rk),
        oldWeek:regularWeekNumber(m.movedFromWeek),newWeek:regularWeekNumber(roundKeyPos(m.__rk))})),mode.slice(6));
      for(const m of moves){
       const link='a[href="#/match/id/'+m.id+'"]';
       const row=list.locator('.rmd-row').filter({has:p.locator(link)});
       assert.equal(await row.count(),1,m.id);
       const badge=row.locator('.rmd-moved .rmc-moved-badge');
       assert.ok(await badge.isVisible(),m.id);
       assert.equal(await badge.getAttribute('data-ko'),m.oldWeek+'주차 → '+m.newWeek+'주차');
       assert.equal(await badge.getAttribute('data-en'),'W'+m.oldWeek+' → W'+m.newWeek);
      }
      for(const m of moves){
       await p.evaluate(from=>goToRoundWeek(from),m.from);
       const button=list.locator('button[onclick="goToRoundWeek('+m.to+')"][data-ko*="변경"]').first();
       assert.equal(await button.getAttribute('data-ko'),m.newWeek+'주차로\n변경');
       assert.equal(await button.getAttribute('data-en'),'Moved to\nWeek '+m.newWeek);
       await button.click({timeout:5000});
       await visible(p,'#roundMatchList a[href="#/match/id/'+m.id+'"]');
       assert.equal(await p.evaluate(()=>currentRoundKey),'round'+m.to);
      }
     }
    }
   }finally{await ctx.close();}
  });
 }
 // Reuse the same document: a reload would hide the match-to-match routing bug.
 if(base.hostname==='127.0.0.1')for(const width of [390,1440]){
  await run('Match centre direct navigation and history '+width,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<881,hasTouch:width<881,serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];
   p.on('pageerror',e=>faults.push(e.message));
   const league='#/match/id/utd-2026.ekwendeni-fc.chizumulu-united-fc';
   const steps=[
    [league+'?tab=compare','에크웬데니','compare'],
    ['#/match/id/utd-2026.chizumulu-united-fc.chipolopolo-boys-fc','치폴로폴로','details'],
    ['#/cup/faCup2627/match/north-r2-4?tab=compare','카롱가','compare'],
    ['#/cup/mmbelwaCup/match/mmbelwa-r1-14?tab=h2h','친테체','h2h'],
    ['#/friendly/match/friendly-2026-12-13-masamba','마삼바','details'],
    [league,'에크웬데니','details'],
    [league+'?tab=h2h','에크웬데니','h2h']
   ];
   async function check([hash,opponent,tab]){
    await p.waitForFunction(({hash,opponent,tab})=>{
     const view=document.getElementById('matchCenterView');
     const panel=document.getElementById(tab==='details'?'matchDetailBody':'matchCompareBody');
     return location.hash===hash && view?.offsetHeight>0 &&
      view.querySelector('[data-match-center-tab][aria-selected="true"]')?.dataset.matchCenterTab===tab &&
      view.querySelector('#matchCenterIdentity .fixture-info-hero')?.textContent.includes(opponent) &&
      panel?.offsetHeight>0 && panel.textContent.trim().length>0 &&
      panel.getAttribute('aria-busy')!=='true' && panel.dataset.matchCompareLoad!=='error';
    },{hash,opponent,tab},{timeout:15000});
    if(opponent==='마삼바'){
     const crest=p.locator('#matchCenterIdentity .fixture-info-home .fixture-info-crest');
     assert.equal(await crest.count(),1);
     if(await crest.evaluate(el=>el.tagName!=='IMG')){
      assert.equal(await crest.textContent(),'');
      assert.equal(await crest.evaluate(el=>getComputedStyle(el).visibility),'hidden');
     }
     assert.equal(await p.locator('#matchCenterIdentity .fixture-info-away img.fixture-info-crest').isVisible(),true);
    }
   }
   try{
    await p.goto(new URL('?lang=ko'+steps[0][0],base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    await check(steps[0]);
    for(const step of steps.slice(1)){
     await p.evaluate(hash=>{location.hash=hash},step[0]);
     await check(step);
    }
    for(const step of steps.slice(0,-1).reverse()){
     await p.goBack();
     await check(step);
    }
    for(const step of steps.slice(1)){
     await p.goForward();
     await check(step);
    }
    assert.deepEqual(faults,[]);
   }finally{await ctx.close()}
  });
 }
 // A cold push-link entry opens the registered cup fixture in the existing detail dialog.
 if(base.hostname==='127.0.0.1')for(const [width,cup,id] of [
  [390,'mmbelwaCup','mmbelwa-r1-14'],[1440,'faCup2627','north-r1-4']
 ]){
  await run('Cup notification deep link '+cup+' '+width,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<881,hasTouch:width<881,serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage();
   try{
    const hash='#/cup/'+cup+'/match/'+id;
    await p.goto(new URL(hash,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await visible(p,'#matchDetailModal');
    assert.equal(new URL(p.url()).hash,hash);
    const detail=await p.evaluate(()=>({cup:activeLinkedFixture?.cupId,id:activeLinkedFixture?.cupFixture?.id}));
    assert.deepEqual(detail,{cup,id});
    await p.evaluate(()=>closeMatchDetail());
    await p.locator('#matchDetailModal').waitFor({state:'hidden'});
    await p.waitForFunction(()=>location.hash==='#/cup');
   }finally{await ctx.close();}
  });
 }
 // Next-fixture notch and venue: real renderer with league, cup and new cup fixtures.
 if(base.hostname==='127.0.0.1')for(const width of [320,390,1440])for(const lang of ['ko','en']){
  await run('Next fixture competition notch '+width+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<881,hasTouch:width<881,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage();
   try{
    await p.clock.setFixedTime(new Date('2026-11-29T12:00:00+09:00'));
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    await visible(p,'#nextMatchStrip .nmh-eyebrow');
    await p.evaluate(()=>{
     const me=leagueData.find(t=>isMyTeamName(t.nameEn,t.nameKo));
     const opp=leagueData.find(t=>!isMyTeamName(t.nameEn,t.nameKo));
     const fa=cupTournaments.find(c=>c.id==='faCup2627');
     const mmb=cupTournaments.find(c=>c.id==='mmbelwaCup');
     if(!me||!opp||!fa||!mmb)throw Error('Fixture test source missing');
     window.__notchFixtures={me,opp,fa,mmb};
     me.nextMatch={isBye:false,homeAway:'H',oppEn:opp.nameEn,oppKo:opp.nameKo,oppLogo:opp.logoSrc,kickoffDate:'2026-12-02',kickoffTime:'15:00'};
    });
    const cases=[
     {id:'league'},
     {id:'fa-r1',cup:'fa',ko:'지역 1라운드',en:'First Round – Regional',expectedKo:'FA컵 · 지역 1R',expectedEn:'FA Cup · First Round – Regional',
      venueEn:'Chibavi Ground',expectedVenueKo:'치바비 그라운드'},
     {id:'fa-r2',cup:'fa',ko:'지역 2라운드',en:'Second Round – Regional',expectedKo:'FA컵 · 지역 2R',expectedEn:'FA Cup · Second Round – Regional'},
     {id:'fa-r32',cup:'fa',ko:'32강',en:'Round of 32',expectedKo:'FA컵 · 32강',expectedEn:'FA Cup · Round of 32'},
     {id:'mmbelwa-r1',cup:'mmb',ko:'1라운드',en:'Round 1',expectedKo:'음벨와컵 · 1라운드',expectedEn:"M'mbelwa Cup · Round 1",
      venueEn:'Mkondezi Ground',expectedVenueKo:'므콘데지 구장'},
     {id:'new-cup',cup:'new',ko:'준결승',en:'Semifinal',expectedKo:'신규컵 · 준결승',expectedEn:'New Cup · Semifinal'}
    ];
    for(const theme of ['light','dark']){
     await p.evaluate(theme=>applyTheme(theme),theme);
     for(const scenario of cases){
      await p.evaluate(scenario=>{
       const {me,opp,fa,mmb}=window.__notchFixtures;
       cupTournaments.splice(0,cupTournaments.length);
       if(scenario.cup){
        const source=scenario.cup==='fa'?fa:scenario.cup==='mmb'?mmb:{id:'notch-test-new',nameKo:'신규컵',nameEn:'New Cup'};
        cupTournaments.push({...source,rounds:[{labelKo:scenario.ko,labelEn:scenario.en,matches:[{
         id:'notch-test-match',home:me.nameEn,homeKo:me.nameKo,away:opp.nameEn,awayKo:opp.nameKo,
         date:'2026-12-01',time:'15:00',venueEn:scenario.venueEn
        }]}]});
       }
       renderNextMatchStripInner();
      },scenario);
      const notch=p.locator('#nextMatchStrip .nmh-eyebrow > .lbl');
      await notch.waitFor({state:'visible'});
      const actual=await notch.evaluate(el=>({ko:el.getAttribute('data-ko'),en:el.getAttribute('data-en'),text:el.textContent,within:el.getBoundingClientRect().right<=document.documentElement.clientWidth+1&&el.getBoundingClientRect().left>=-1,clipped:el.scrollWidth>el.clientWidth+1}));
      if(scenario.id==='league'){
       assert.match(actual.ko,/^리그 · .+$/);assert.match(actual.en,/^League · .+$/);
      }else{
       assert.equal(actual.ko,scenario.expectedKo);assert.equal(actual.en,scenario.expectedEn);
      }
      assert.equal(actual.text,actual[lang]);
      assert.ok(actual.within&&!actual.clipped,'notch label clipped: '+JSON.stringify(actual));
      const venue=p.locator('#nextMatchStrip .nmh-venue');
      if(scenario.venueEn){
       const expected=lang==='ko'?scenario.expectedVenueKo:scenario.venueEn;
       assert.equal((await venue.innerText()).trim(),expected);
       assert.ok(await venue.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'venue label clipped: '+expected);
      }else if(scenario.cup){
       assert.equal(await venue.count(),0);
      }
      await p.locator('#nextMatchStrip').screenshot({path:join(out,'next-notch-'+width+'-'+lang+'-'+theme+'-'+scenario.id+'.png'),animations:'disabled'});
     }
    }
   }finally{await ctx.close();}
  });
 }
 // Linked fixture summary: actual saved fixtures, real crest assets, theme and locale.
 if(base.hostname==='127.0.0.1')for(const width of [320,390,1440])for(const lang of ['ko','en']){
  await run('Linked fixture summary '+width+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<881,hasTouch:width<881,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage();
   const faults=[];
   p.on('pageerror',e=>faults.push(e.message));
   try{
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    await filled(p,'#mainMiniTableBody');
    const cases=[
     {id:'forfeit',key:'utd-2026.chizumulu-united-fc.mafu-stars-fc',score:'3 : 0',status:lang==='ko'?'몰수 경기':'Forfeit',goals:0},
     {id:'league',key:'utd-2026.m-mbelwa-warriors-fc.luviri-fc',score:'6 : 1',status:lang==='ko'?'종료':'FT',goals:2},
     {id:'scorers',key:'utd-2026.chihame-all-stars-fc.raiply-fc',score:'1 : 5',status:lang==='ko'?'종료':'FT',goals:2}
    ];
    for(const theme of ['light','dark']){
     await p.evaluate(theme=>applyTheme(theme),theme);
     for(const item of cases){
      await p.evaluate(key=>{
       const f=[...(roundsData.round20||[]),...(scheduledRounds.round20||[])]
        .find(x=>!x.movedToWeek&&x.fixtureId===key);
       if(!f)throw Error('Missing saved fixture '+key);
       openLinkedFixture({...f,roundKey:'round20'},true);
      },item.key);
      const root=p.locator('#matchCenterIdentity .linked-fixture-info');
      await root.waitFor({state:'visible'});
      assert.equal((await p.locator('#matchDetailTitle').textContent()).trim(),lang==='ko'?'리그 · 19주차':'League · WK 19');
      assert.equal((await root.locator('.fixture-info-score strong').textContent()).trim(),item.score);
      assert.equal((await root.locator('.fixture-info-status').textContent()).trim(),item.status);
      assert.equal(await root.locator('.fixture-info-hero .fixture-info-side').count(),2);
      assert.equal(await root.locator('.fixture-info-hero img.fixture-info-crest').count(),2);
      await p.waitForFunction(()=>[...document.querySelectorAll('.linked-fixture-info .fixture-info-hero img')].every(img=>img.complete&&img.naturalWidth>0));
      assert.equal(await p.locator('#matchDetailBody .fixture-info-goal-row').count(),item.goals);
      assert.equal(await p.locator('#matchDetailBody [data-fixture-team]').count(),2);
      if(item.id==='league'){
       const names=await p.locator('#matchDetailBody .fixture-info-goals').textContent();
       assert.ok(names.includes(lang==='ko'?'루크 제레':'Luke Jere'));
       assert.ok(names.includes(lang==='ko'?'켈턴 모네':'Kelton Mhone'));
      }
      const geometry=await root.evaluate(el=>{
       const hero=el.querySelector('.fixture-info-hero');
       const nodes=[...hero.querySelectorAll('.fixture-info-side,.fixture-info-score')];
       const rects=nodes.map(n=>n.getBoundingClientRect());
       const h=hero.getBoundingClientRect();
       return {overflow:el.scrollWidth>el.clientWidth+1,within:rects.every(r=>r.left>=h.left-1&&r.right<=h.right+1),overlap:rects[0].right>rects[1].left+1||rects[1].right>rects[2].left+1};
      });
      assert.ok(!geometry.overflow&&geometry.within&&!geometry.overlap,JSON.stringify(geometry));
      await p.locator('#matchCenterView').screenshot({path:join(out,'linked-fixture-'+width+'-'+lang+'-'+theme+'-'+item.id+'.png'),animations:'disabled'});
      if(theme==='light'&&item.id==='forfeit'){
       await clickPastNewsNotice(p,'#matchCenterH2hTab');
       await visible(p,'#matchCompareModal');
       await p.evaluate(()=>closeMatchCompareModal());
      }
      await p.evaluate(()=>closeMatchDetail());
      await p.waitForFunction(()=>!isMatchCenterPath(location.hash.replace(/^#\/?/,'')));
     }
    }
    assert.deepEqual(faults,[]);
   }finally{await ctx.close();}
  });
 }
 // Cup summaries: real published fixtures plus isolated, explicitly synthetic FA main-draw cases.
 if(base.hostname==='127.0.0.1')for(const width of [320,390,1440])for(const lang of ['ko','en']){
  await run('Cup fixture summary '+width+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<881,hasTouch:width<881,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];
   p.on('pageerror',e=>faults.push(e.message));
   try{
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    await filled(p,'#mainMiniTableBody');
    await p.evaluate(()=>{location.hash='#/cup'});
    await visible(p,'#cupTabsWrap');
    const root=p.locator('#matchCenterIdentity .linked-fixture-info');
    const verify=async(expected,theme,id,knownLogos,synthetic=false)=>{
     await root.waitFor({state:'visible'});
     assert.equal((await p.locator('#matchDetailTitle').textContent()).trim(),expected);
     assert.equal(await root.locator('.fixture-info-hero .fixture-info-side').count(),2);
     assert.equal(await root.locator('.fixture-info-hero .fixture-info-crest').count(),2);
     if(knownLogos!==null)assert.equal(await root.locator('.fixture-info-hero img.fixture-info-crest').count(),knownLogos);
     await p.waitForFunction(()=>[...document.querySelectorAll('.linked-fixture-info .fixture-info-hero img')].every(img=>img.complete&&img.naturalWidth>0));
     assert.ok(await p.locator('#matchDetailShareBtn').isVisible(),'cup fixture must have a shareable competition-native route');
     assert.match(new URL(p.url()).hash,/^#\/cup\/[^/]+\/match\//);
     const geometry=await root.evaluate(el=>{
      const hero=el.querySelector('.fixture-info-hero'),h=hero.getBoundingClientRect();
      const rects=[...hero.querySelectorAll('.fixture-info-side,.fixture-info-score')].map(n=>n.getBoundingClientRect());
      const title=document.querySelector('#matchCenterIdentity .match-center-competition');
      const tr=title.getBoundingClientRect(),panel=document.getElementById('matchCenterView').getBoundingClientRect();
      return {overflow:el.scrollWidth>el.clientWidth+1,within:rects.every(r=>r.left>=h.left-1&&r.right<=h.right+1),overlap:rects[0].right>rects[1].left+1||rects[1].right>rects[2].left+1,titleClipped:title.scrollWidth>title.clientWidth+1||tr.right>panel.right+1};
     });
     assert.ok(!geometry.overflow&&geometry.within&&!geometry.overlap&&!geometry.titleClipped,JSON.stringify(geometry));
     const name='linked-fixture-cup-'+width+'-'+lang+'-'+theme+'-'+id+(synthetic?'-synthetic':'');
     await p.locator('#matchCenterView').screenshot({path:join(out,name+'.png'),animations:'disabled'});
     writeFileSync(join(out,name+'.json'),JSON.stringify({expected,geometry,synthetic,knownLogos},null,2));
     await p.evaluate(()=>closeMatchDetail());
     await p.locator('#matchDetailModal').waitFor({state:'hidden'});
    };
    const real=[
     {cup:'faCup2627',id:'fa-regional',ko:'FA컵 · 지역 예선 1라운드',en:'FA Cup · First Round – Regional Qualifier'},
     {cup:'mmbelwaCup',id:'mmbelwa-r1',ko:'음벨와컵 · 지역 1라운드',en:"M'mbelwa Cup · Round 1"}
    ];
    for(const theme of ['light','dark']){
     await p.evaluate(theme=>applyTheme(theme),theme);
     for(const item of real){
      await clickPastNewsNotice(p,'#cupViewContent .cup-chip[onclick*="'+item.cup+'"]');
      await clickPastNewsNotice(p,'#cupTabsWrap [data-cup-tab="about"]');
      // Select the registered round explicitly: the first card can advance
      // to the next round after a result is published.
      await p.evaluate(({cup,id})=>{
       const c=getCups().find(x=>x.id===cup);
       const r=c.rounds.find(x=>id==='mmbelwa-r1'?x.labelEn==='Round 1':/First Round.*Regional/i.test(x.labelEn));
       const m=r?.matches.find(x=>isMyTeamName(x.home,x.homeKo)||isMyTeamName(x.away,x.awayKo));
       if(!m)throw Error('Missing registered club fixture for '+id);
       openCupLinkedFixture(c,r,m);
      },item);
      await verify(item[lang],theme,item.id,2);
     }
     // Real FA play-off verified 0:3 score and unchanged advancing team.
     await clickPastNewsNotice(p,'#cupViewContent .cup-chip[onclick*="faCup2627"]');
     await clickPastNewsNotice(p,'#cupTabsWrap [data-cup-tab="bracket"]');
     const cupRoot=p.locator('#cupViewContent');
     const guide=cupRoot.locator('details.cup-seeds');
     const main=cupRoot.locator('details.cup-fa-main'),history=cupRoot.locator('details.cup-fa-history');
     const isOpen=el=>el.evaluate(n=>n.open);
     assert.equal(await isOpen(guide),width>=881,'FA seed guide default');
     assert.equal(await isOpen(main),true,'FA main draw starts open');
     assert.equal(await isOpen(history),false,'FA qualifying history starts closed');
     const entrants=main.locator('.cup-fa-clubs .cup-br-name');
     const qualified=cupRoot.locator('[data-cup-panel="teams"] .cup-fa-teams .cup-rq-team');
     const undrawn=await main.locator('.cup-fa-field').count();
     if(undrawn){
      const names=await entrants.allTextContents();
      assert.ok(names.length>=27&&names.length<=32);
      assert.equal(new Set(names).size,names.length);
      assert.equal(await main.locator('.cup-br-match:not(.fa-preview-tie),.fa-match-no').count(),0,'no official ties before the draw');
      const preview=main.locator('.fa-preview');
      assert.equal(await preview.locator('.cup-br-col:not(.is-last) .fa-preview-tie').count(),16);
      assert.equal(await preview.locator('.is-last .fa-preview-tie').count(),8);
      assert.equal(await preview.locator('.fa-preview-seed').count(),8);
      assert.equal(await preview.locator('.fa-preview-pot').count(),24);
      assert.equal(await preview.locator('.fa-preview-winner').count(),16);
      assert.equal(await preview.locator('.is-mine,.cup-br-score').count(),0);
      assert.equal(await main.locator('.cup-br-head').count(),5);
      assert.equal(await main.locator('.cup-br-team.is-mine').count(),1);
      const odds=await main.locator('.cup-fa-odds dd').allTextContents();
      if(names.length===27)assert.deepEqual(odds,['56.52%','20.29%','8.70%','14.49%']);
      assert.ok(Math.abs(odds.reduce((sum,s)=>sum+parseFloat(s),0)-100)<0.04);
      assert.ok(await main.evaluate(el=>[el,...el.querySelectorAll('.cup-br-name,.cup-fa-odds dd,.cup-br-head')].every(n=>n.scrollWidth<=n.clientWidth+2)),'main draw overflow');
      await main.screenshot({path:join(out,'fa-main-'+width+'-'+lang+'-'+theme+'.png'),animations:'disabled'});
      await clickPastNewsNotice(p,'#cupTabsWrap [data-cup-tab="teams"]');
      await qualified.first().waitFor({state:'visible'});
      const teamNames=await qualified.locator('.cup-rq-tname').evaluateAll(nodes=>nodes.map(n=>n.firstChild.textContent));
      assert.deepEqual(teamNames,names);
      assert.doesNotMatch(await cupRoot.locator('[data-cup-panel="teams"]').innerText(),/Karonga Pirates|카롱가 파이리츠|Namitete Zitha|나미테테 지타/);
      await clickPastNewsNotice(p,'#cupTabsWrap [data-cup-tab="bracket"]');
     }else{
      assert.equal(await main.locator('.cup-fa-odds,.fa-preview').count(),0);
      assert.equal(await main.locator('.cup-br-col').count(),5);
     }
     assert.match(await guide.locator('summary').innerText(),lang==='ko'?/32강 시드와 추첨 방식/:/Round of 32 seeds and draw/);
     const toggleGuide=()=>clickPastNewsNotice(p,'#cupViewContent .cup-seeds > summary');
     if(width<881)await toggleGuide();
     const seedItems=guide.locator('li');
     assert.equal(await seedItems.count(),8);
     assert.deepEqual(await seedItems.locator('small').allTextContents(),[1,2,3,4,5,6,7,8].map(n=>lang==='ko'?'시드 '+n:'Seed '+n));
    assert.match(await seedItems.first().innerText(),lang==='ko'?/냐샤/:/FCB Nyasa Big Bullets/);
    assert.match(await seedItems.nth(4).innerText(),lang==='ko'?/에카야/:/Ekhaya/);
    assert.match(await seedItems.last().innerText(),lang==='ko'?/마스터스/:/Masters United/);
    assert.deepEqual(await guide.locator('.fa-pairs span').allTextContents(),
     ['#1 · 9 vs 8','#2 · 10 vs 7','#3 · 11 vs 6','#4 · 12 vs 5','#5 · 13 vs 4','#6 · 14 vs 3','#7 · 15 vs 2','#8 · 16 vs 1']);
    if(undrawn)assert.match(await guide.innerText(),/56\.52%[\s\S]*43\.48%/);
    assert.match(await guide.innerText(),lang==='ko'?/12월 27일/:/27 December/);
    assert.equal(await guide.locator('img').count(),8);
     await guide.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
     assert.ok(await guide.evaluate(el=>[el,...el.querySelectorAll('summary,li,.cup-rq-tname,p')].every(n=>n.scrollWidth<=n.clientWidth+2)),'seed guide overflow');
     await guide.screenshot({path:join(out,'fa-seeds-'+width+'-'+lang+'-'+theme+'.png'),animations:'disabled'});
     await toggleGuide();
     assert.equal(await isOpen(guide),false);
     assert.equal(await isOpen(main),true,'independent disclosures');
     await clickPastNewsNotice(p,'#cupViewContent .cup-fa-main > summary');
     assert.equal(await isOpen(main),false,'can collapse FA main bracket');
     await clickPastNewsNotice(p,'#cupViewContent .cup-fa-main > summary');
     assert.equal(await isOpen(main),true);
     assert.equal(await isOpen(history),false);
     await clickPastNewsNotice(p,'#cupViewContent .cup-fa-history > summary');
     assert.equal(await isOpen(history),true);
     if(width>=881)await toggleGuide();
     for(const view of ['bracket','table']){
      await clickPastNewsNotice(p,'#cupViewContent .cup-view-toggle [data-v="'+view+'"]');
      const active=cupRoot.locator('[data-rview="'+view+'"]');
      await active.waitFor({state:'visible'});
      const boxes=active.locator(view==='bracket'?'.cup-rd-box':'.cup-match');
      const first=boxes.filter({hasText:lang==='ko'?'에마즈위니':'Emazwini'}).filter({hasText:lang==='ko'?'찬다말레':'Chandamale'}).first();
      await first.waitFor({state:'visible'});
      const labels=await first.locator(view==='bracket'?'.cup-br-score':'.cup-score').allTextContents();
      assert.match(labels.join(' '),/\b0\b/);
      assert.match(labels.join(' '),/\b3\b/);
      if(view==='bracket')assert.equal(await first.locator('.cup-br-team.is-win').count(),1);
      const next=boxes.filter({hasText:lang==='ko'?'카롱가 파이리츠':'Karonga Pirates'}).filter({hasText:lang==='ko'?'찬다말레':'Chandamale'}).first();
      await next.waitFor({state:'visible'});
      assert.ok((await next.textContent()).includes(lang==='ko'?'치숨부':'Chisumbu'));
      await active.screenshot({path:join(out,'fa-scored-'+width+'-'+lang+'-'+theme+'-'+view+'.png'),animations:'disabled'});
     }
     await p.evaluate(()=>{
      const c=getCups().find(x=>x.id==='faCup2627'), r=c.rounds.find(x=>x.matches.some(m=>m.id==='north-playoff-1'));
      openCupLinkedFixture(c,r,r.matches.find(m=>m.id==='north-playoff-1'));
     });
     await root.waitFor({state:'visible'});
     assert.equal((await root.locator('.fixture-info-score strong').textContent()).trim(),'0 : 3');
     assert.equal((await root.locator('.fixture-info-status').textContent()).trim(),lang==='ko'?'종료':'FT');
     assert.equal(await p.locator('#matchDetailBody .fixture-info-goal-row').count(),0);
     await p.locator('#matchCenterView').screenshot({path:join(out,'fa-scored-'+width+'-'+lang+'-'+theme+'-modal.png'),animations:'disabled'});
     await p.evaluate(()=>closeMatchDetail());
     await p.locator('#matchDetailModal').waitFor({state:'hidden'});
     // Isolated synthetic Mmbelwa result; never change repository fixture data.
     const synthetic=await p.evaluate(()=>{
      const c=getCups().find(x=>x.id==='mmbelwaCup'),r=c.rounds.find(x=>x.labelEn==='Round 1'),m={...r.matches.find(x=>x.id==='mmbelwa-r1-14'),winnerSide:'away'};
      delete m.homeScore;delete m.awayScore;delete m.pso;
      const before=JSON.stringify(c);
      const card=cupMatchCardHtml({r,m});
      openCupLinkedFixture(c,r,m);
      return {card,unchanged:before===JSON.stringify(c)};
     });
     assert.ok(synthetic.unchanged);
     assert.ok(!synthetic.card.includes('is-scheduled'));
     assert.ok(synthetic.card.includes(lang==='ko'?'패':'L')&&synthetic.card.includes(lang==='ko'?'승':'W'));
     await root.waitFor({state:'visible'});
     assert.equal((await root.locator('.fixture-info-score strong').textContent()).trim(),lang==='ko'?'패 : 승':'L : W');
     assert.equal((await root.locator('.fixture-info-status').textContent()).trim(),lang==='ko'?'종료':'FT');
     await p.locator('#matchCenterView').screenshot({path:join(out,'mmbelwa-winner-only-'+width+'-'+lang+'-'+theme+'-synthetic.png'),animations:'disabled'});
     await p.evaluate(()=>closeMatchDetail());
     await p.locator('#matchDetailModal').waitFor({state:'hidden'});
     // Render actual saved Mmbelwa rounds, including unresolved winner slots.
     for(const item of [
      {id:'mmbelwa-playoff-1',match:'mmbelwa-playoff-r1',ko:'음벨와컵 · 플레이오프 1R',en:"M'mbelwa Cup · Play-off Round 1"},
      {id:'mmbelwa-playoff-2',match:'mmbelwa-playoff-1',ko:'음벨와컵 · 플레이오프 2R',en:"M'mbelwa Cup · Play-off Round 2"},
      {id:'mmbelwa-r2',match:'mmbelwa-r2-6',ko:'음벨와컵 · 지역 2라운드',en:"M'mbelwa Cup · Round 2"}
     ]){
      await p.evaluate(id=>{
       const c=getCups().find(x=>x.id==='mmbelwaCup');
       const r=c.rounds.find(x=>x.matches.some(m=>m.id===id));
       const m=r.matches.find(x=>x.id===id);
       openCupLinkedFixture(c,r,m);
      },item.match);
      await verify(item[lang],theme,item.id,null);
     }
     // The national draw is not yet confirmed. Use published bracket labels and
     // two known entrants solely inside this isolated browser, never in data.js.
     for(const item of [
      {stage:'32강',id:'fa-r32',ko:'FA컵 · 본선 32강',en:'FA Cup · Main Draw · Round of 32'},
      {stage:'16강',id:'fa-r16',ko:'FA컵 · 본선 16강',en:'FA Cup · Main Draw · Round of 16'},
      {stage:'8강',id:'fa-qf',ko:'FA컵 · 본선 8강',en:'FA Cup · Main Draw · Quarter-finals'},
      {stage:'4강',id:'fa-sf',ko:'FA컵 · 본선 4강',en:'FA Cup · Main Draw · Semi-finals'},
      {stage:'결승',id:'fa-final',ko:'FA컵 · 본선 결승',en:'FA Cup · Main Draw · Final'}
     ]){
      await p.evaluate(stage=>{
       const c=getCups().find(x=>x.id==='faCup2627');
       const r=c.bracket.find(x=>x.labelKo===stage);
       const [h,a]=c.bracket.find(x=>x.labelKo==='32강').entrants;
       if(!r||!h||!a)throw Error('Missing declared FA Cup bracket data');
       openCupLinkedFixture(c,r,{home:h.en,homeKo:h.ko,away:a.en,awayKo:a.ko});
      },item.stage);
      await verify(item[lang],theme,item.id,null,true);
     }
    }
    assert.deepEqual(faults,[]);
   }finally{await ctx.close();}
  });
 }
 // Both locales and widths: real rank text, refresh, and isolation from FA Cup.
 if(base.hostname==='127.0.0.1')for(const width of [390,1440])for(const lang of ['ko','en']){
  await run('Mmbelwa rank labels '+width+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];p.on('pageerror',e=>faults.push(e.message));
   const report={width,lang,views:{},pageErrors:faults}, label='mmbelwa-ranks-'+width+'-'+lang;
   try{
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    await p.evaluate(()=>{location.hash='#/cup'});
    await visible(p,'#cupTabsWrap');
    // An ordinary raw locator click must handle a late news notice too.
    await showLateNewsNoticeFixture(p);
    await p.locator('#cupViewContent .cup-chip[onclick*="mmbelwaCup"]').click();
    await p.locator('#cupTabsWrap [data-cup-tab="bracket"]').click();
    const root=p.locator('#cupViewContent');
    for(const view of ['bracket','table']){
     await root.locator('.cup-view-toggle [data-v="'+view+'"]').click();
     const active=root.locator('[data-rview="'+view+'"]');
     await active.waitFor({state:'visible'});
     const info=await active.locator('.cup-mmbelwa-rank').evaluateAll(nodes=>nodes.map(n=>({text:n.textContent.trim(),team:n.dataset.mmbelwaLiveRank||null,clipped:n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+2})));
     assert.ok(info.length>=39);
     assert.ok(info.every(n=>!n.clipped));
     assert.ok(info.some(n=>n.text.includes(lang==='ko'?'클러스터 A · 1위':'Cluster A · #1')));
     assert.ok(info.some(n=>n.text.includes(lang==='ko'?'클러스터 A · 6위':'Cluster A · #6')));
     assert.ok(info.some(n=>n.text.includes(lang==='ko'?'클러스터 C · 1위':'Cluster C · #1')));
     const expected=await p.evaluate(()=>{const live=getMiniLiveMatches();return Object.fromEntries((live.length?getLiveProjectedRanking(live).teams:getRankedTeams('all')).map((t,i)=>[t.nameEn,i+1]));});
     for(const item of info.filter(n=>n.team))assert.ok(item.text.endsWith(lang==='ko'?expected[item.team]+'위':'#'+expected[item.team]));
     if(view==='bracket'){
      const top=active.locator('.cup-mmbelwa-top-scroll'),bottom=active.locator('.cup-br-scroll').first();
      await top.waitFor({state:'visible'});
      const max=await bottom.evaluate(el=>el.scrollWidth-el.clientWidth);
      assert.ok(max>0,'expected horizontal overflow');
      await top.evaluate(el=>{el.scrollLeft=el.scrollWidth;});
      await p.waitForFunction(()=>{const s=document.querySelector('.cup-mmbelwa-bracket');const a=s.querySelector('.cup-mmbelwa-top-scroll'),b=s.querySelector('.cup-br-scroll');return Math.abs(a.scrollLeft-b.scrollLeft)<=1&&b.scrollLeft>0;});
      await bottom.evaluate(el=>{el.scrollLeft=0;});
      await p.waitForFunction(()=>document.querySelector('.cup-mmbelwa-top-scroll').scrollLeft===0);
      await top.evaluate(el=>{el.scrollLeft=0;});
     }
     report.views[view]=info;
     await active.screenshot({path:join(out,label+'-'+view+'.png'),animations:'disabled',timeout:30000});
    }
    await root.locator('.cup-chip[onclick*="faCup2627"]').click();
    assert.equal(await root.locator('.cup-mmbelwa-rank').count(),0);
    if(width===390 && lang==='ko'){
     const guide=root.locator('details.cup-seeds');
     for(const size of [820,881,880]){
      await p.setViewportSize({width:size,height:900});
      await p.waitForFunction(open=>document.querySelector('#cupViewContent .cup-seeds')?.open===open,size>=881,{timeout:5000});
     }
     await root.locator('.cup-chip[onclick*="mmbelwaCup"]').click();
     assert.equal(await guide.count(),0,'no FA seeds in Mmbelwa Cup');
    }
    assert.deepEqual(faults,[]);
   }finally{
    writeFileSync(join(out,label+'.json'),JSON.stringify(report,null,2)+'\n');
    await ctx.close();
   }
  });
 }

 // Dedicated draw verification on the real PR Pages build. No production data or network writes.

 // Desktop editorial sidebar uses the original navigation and settings controls.
 if(base.hostname==='127.0.0.1')for(const [width,height,lang] of [[1280,720,'ko'],[1366,768,'ko'],[1440,900,'en'],[1920,1080,'ko']]){
  await run('Desktop editorial sidebar '+width+'x'+height+' '+lang,async()=>{
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US',colorScheme:'light'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];p.on('pageerror',e=>faults.push(e.message));
   try{
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await filled(p,'#mainMiniTableBody');await dismiss(p);await visible(p,'#appSidebar .utd-pc-brand');
    await p.evaluate(()=>document.fonts.ready);
    const sidebar=p.locator('#appSidebar');
    const layout=await sidebar.evaluate(side=>{
     const r=e=>{const b=e.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height}};
     const brand=side.querySelector('.utd-pc-brand strong'),nav=side.querySelector('#viewToggleWrap');
     const buttons=[...nav.querySelectorAll(':scope > .view-toggle-btn')].filter(e=>e.getBoundingClientRect().height>0);
     return {side:r(side),header:r(side.querySelector('.side-crest-row')),foot:r(side.querySelector('.side-foot')),crest:r(side.querySelector('.side-crest-row .club-logo')),brand:r(brand),brandFits:brand.scrollWidth<=brand.clientWidth+1,brandWrap:getComputedStyle(brand).whiteSpace,nav:r(nav),buttons:buttons.map(e=>({id:e.id,...r(e)})),inbox:r(side.querySelector('.utd-editorial-pc-inbox')),settings:r(side.querySelector('.side-controls')),footer:r(side.querySelector('.site-footer')),scrollWidth:side.scrollWidth,clientWidth:side.clientWidth};
    });
    assert.ok(layout.brandFits&&layout.brandWrap==='nowrap','desktop brand clipped '+JSON.stringify(layout));
    assert.ok(layout.header.top>=layout.side.top-1&&layout.header.bottom<=layout.side.bottom+1&&layout.crest.top>=layout.header.top&&layout.brand.bottom<=layout.header.bottom,'header clipped by sidebar '+JSON.stringify(layout));
    assert.ok(Math.abs(layout.nav.width-layout.foot.width)<=2&&Math.abs(layout.nav.left-layout.foot.left)<=2,'menu must fill entire sidebar content width '+JSON.stringify(layout));
    assert.equal(layout.buttons.length,12);
    const leagueInfo=layout.buttons.find(b=>b.id==='viewLeagueInfoBtn');
    assert.ok(leagueInfo&&Math.abs(leagueInfo.width-layout.nav.width)<=2,'league info tile must span both columns');
    const originalButtons=layout.buttons.filter(b=>b.id!=='viewLeagueInfoBtn');
    assert.equal(originalButtons.length,11);
    assert.ok(layout.scrollWidth<=layout.clientWidth+1,'sidebar horizontal overflow');
    assert.ok(Math.abs(layout.buttons[0].width-layout.nav.width)<=2,'main tile must span both columns');
    for(let i=1;i<originalButtons.length;i+=2){
     const a=originalButtons[i],b=originalButtons[i+1];
     assert.ok(Math.abs(a.top-b.top)<=1&&Math.abs(a.height-b.height)<=1&&Math.abs(a.width-b.width)<=1&&a.right<=b.left+1,'menu tile alignment '+JSON.stringify({a,b}));
     assert.ok(Math.abs(a.left-layout.nav.left)<=2&&Math.abs(b.right-layout.nav.right)<=2,'menu tiles must span full row '+JSON.stringify({a,b,nav:layout.nav}));
    }
    assert.ok(layout.inbox.top>=layout.nav.bottom-1&&layout.settings.top>=layout.inbox.bottom-1,'inbox/settings order');
    assert.ok(!await sidebar.locator('#langBtn').isVisible()&&!await sidebar.locator('#langBtnNy').isVisible(),'legacy flag controls still visible');
    await p.screenshot({path:join(out,'desktop-sidebar-initial-'+width+'x'+height+'-'+lang+'.png'),animations:'disabled'});
    const dot=()=>sidebar.locator('#cupSoonBadge').evaluate(e=>{const hidden=e.hidden;e.hidden=false;const c=getComputedStyle(e,'::after'),result={width:c.width,height:c.height,background:c.backgroundColor,animation:c.animationName};e.hidden=hidden;return result});
    assert.deepEqual(await dot(),{width:'6px',height:'6px',background:'rgb(227, 52, 70)',animation:'none'});
    await p.emulateMedia({reducedMotion:'no-preference'});assert.equal((await dot()).animation,'utdDesktopCupDot');
    await p.emulateMedia({reducedMotion:'reduce'});
    // A late news popup can cover the sidebar. Dismiss it with its real control before clicking.
    await clickPastNewsNotice(p,'#appSidebar #moreLanguageBtn');
    await visible(p,'dialog[data-ue-sheet="language"][open]');
    assert.equal(await p.locator('dialog[data-ue-sheet="language"] .ue-dialog-list button').count(),3);
    await p.locator('dialog[data-ue-sheet="language"] .ue-dialog-top button').click();
    await clickPastNewsNotice(p,'#appSidebar #themeBtn');
    await p.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
    await clickPastNewsNotice(p,'#appSidebar #themeBtn');
    await p.waitForFunction(()=>document.documentElement.dataset.theme!=='dark');
    await clickPastNewsNotice(p,'#appSidebar .utd-editorial-pc-inbox');await visible(p,'#utdEditorialInbox[open]');
    await p.locator('#utdEditorialInbox .ue-dialog-top button').click();
    await clickPastNewsNotice(p,'#appSidebar #viewLeagueRankBtn');await p.waitForFunction(()=>document.body.dataset.view==='leagueRank');
    await checkDesktopMenu(p,'viewLeagueRankBtn');
    assert.equal(await sidebar.locator('.nav-standard:visible').count(),0,'legacy icons on desktop');
    if(width===1280||width===1440){
     await clickPastNewsNotice(p,'#appSidebar #themeBtn');
     await p.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
     for(const [button,view] of [['viewStatsBtn','stats'],['viewTeamCompareBtn','teamCompare'],['viewVenuesBtn','venues']]){
      await clickPastNewsNotice(p,'#'+button);
      await visible(p,'#'+view+'View');
      await checkDesktopMenu(p,button);
     }
     await clickPastNewsNotice(p,'#appSidebar #themeBtn');
     await p.waitForFunction(()=>document.documentElement.dataset.theme!=='dark');
    }
    await clickPastNewsNotice(p,'#appSidebar #viewRankBtn');await p.waitForFunction(()=>document.body.dataset.view==='rank');
    await visible(p,'#viewLeagueRankBtn .nav-pc-art');
    await checkDesktopMenu(p,'viewRankBtn');
    await clickPastNewsNotice(p,'#appSidebar .side-season-prev');await p.waitForFunction(()=>document.body.classList.contains('season-archive'));
    await clickPastNewsNotice(p,'#appSidebar .side-season-back');await p.waitForFunction(()=>!document.body.classList.contains('season-archive'));
    const finalHeader=await sidebar.evaluate(e=>{const h=e.querySelector('.side-crest-row').getBoundingClientRect(),s=e.getBoundingClientRect();return h.top>=s.top-1&&h.bottom<=s.bottom+1});
    assert.ok(finalHeader,'sidebar header clipped after navigation');
    await p.screenshot({path:join(out,'desktop-sidebar-'+width+'x'+height+'-'+lang+'.png'),animations:'disabled'});
    assert.deepEqual(faults,[]);
   }finally{await ctx.close();}
  });
 }

 // Desktop home: use the real build and a clearly isolated synthetic feed
 // only for deterministic news rotation/eligibility testing. Never publish it.
 if(base.hostname==='127.0.0.1')for(const [width,height] of [[1280,720],[1440,900],[1920,1080]]){
  await run('Desktop viewport home '+width+'x'+height,async()=>{
   const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];p.on('pageerror',e=>faults.push(e.message));
   try{
    await p.goto(new URL('?lang=ko',base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await filled(p,'#mainMiniTableBody');await dismiss(p);await visible(p,'#desktopHomeCups .nmc-pc-item');
    await visible(p,'#cuHomePoster canvas');
    await visible(p,'#cuHomeLeaders .cuw-winner');
    await visible(p,'#cuHomeSchedule .cuw-head');
    // The dedicated live feed occupies the same track. Test its alternate fixtures tab, too.
    if(await p.locator('#cuHomeSchedule.cuw-has-live').count()){
     await visible(p,'#cuHomeSchedule .cuw-feed');
     await clickPastNewsNotice(p,'#cuHomeSchedule [data-cuw="schedule"]');
    }
    await p.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);});
    const geom=()=>p.evaluate(()=>{
     const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height,width:r.width}};
     const sc=document.querySelector('#mainMiniRankWrap .mini-rank-card');
     const rank=rect('#mainMiniRankWrap');
     const extraPanels=['#leagueLiveTicker','#pendingLeagueResults','#nextMatchLiveBar'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.height>0&&r.bottom<=rank.top?r.height+(parseFloat(c.marginTop)||0)+(parseFloat(c.marginBottom)||0):0;}).reduce((a,b)=>a+b,0);
     return {rank,cups:rect('#desktopHomeCups'),news:rect('.utd-desktop-news'),header:rect('#mainMiniTable thead th'),promo:rect('.cu-race-row'),details:rect('.cu-race-row .mini-rank-more-btn'),
      scroll:sc.scrollTop,scrollHeight:sc.scrollHeight,client:sc.clientHeight,pageY:window.scrollY,extraPanels,ticker:rect('#leagueLiveTicker'),home:rect('#rankView'),
      hero:rect('#nmHero'),poster:rect('#cuHomePoster'),scoreboard:rect(document.querySelector('#cuHomeResult').hidden?'#nextMatchStrip':'#cuHomeResult'),
      schedule:rect('#cuHomeSchedule'),actions:rect('#cuHomeActions'),recent:rect('#cuHomeRecent'),leaders:rect('#cuHomeLeaders'),live:!!document.querySelector('#cuHomeSchedule.cuw-has-live')};
    });
    // Inspect actual sticky-header viewport geometry, including both bounds.
    // The temporary marker changes below are isolated to this browser page;
    // no rankings, results or source files are changed.
    const centered=()=>p.evaluate(()=>{
     const sc=document.querySelector('#mainMiniRankWrap .mini-rank-card'),body=document.querySelector('#mainMiniTableBody'),row=body.querySelector('tr.my-team');
     const promo=document.querySelector('.cu-race-row'),head=document.querySelector('#mainMiniTable thead');
     if(!row)return null;
     const reserve=(promo.hidden?0:promo.getBoundingClientRect().height)+head.getBoundingClientRect().height;
     const middle=sc.getBoundingClientRect().top+sc.clientTop+(reserve+sc.clientHeight)/2;
     const rect=row.getBoundingClientRect(),delta=rect.top+rect.height/2-middle;
     const max=Math.max(0,sc.scrollHeight-sc.clientHeight);
     return {actual:sc.scrollTop,expected:Math.max(0,Math.min(max,sc.scrollTop+delta)),max,delta,pageY:window.scrollY};
    });
    const settleRank=()=>p.waitForFunction(()=>{
     const sc=document.querySelector('#mainMiniRankWrap .mini-rank-card'),row=document.querySelector('#mainMiniTableBody tr.my-team');
     if(!row||!sc.clientHeight)return false;
     const promo=document.querySelector('.cu-race-row'),head=document.querySelector('#mainMiniTable thead');
     const reserve=(promo.hidden?0:promo.getBoundingClientRect().height)+head.getBoundingClientRect().height;
     const r=row.getBoundingClientRect(),mid=sc.getBoundingClientRect().top+sc.clientTop+(reserve+sc.clientHeight)/2;
     const target=Math.max(0,Math.min(sc.scrollHeight-sc.clientHeight,sc.scrollTop+r.top+r.height/2-mid));
     return Math.abs(target-sc.scrollTop)<=2;
    },null,{timeout:10000});
    await settleRank();
    const initialCenter=await centered();
    assert.ok(initialCenter&&Math.abs(initialCenter.actual-initialCenter.expected)<=2,'initial club centering '+JSON.stringify(initialCenter));
    if(width===1440&&initialCenter.max>0){
     const originalIndex=await p.evaluate(()=>[...document.querySelectorAll('#mainMiniTableBody tr')].findIndex(r=>r.classList.contains('my-team')));
     const markRow=async index=>{
      await p.evaluate(i=>{
       const rows=[...document.querySelectorAll('#mainMiniTableBody tr')];
       const target=rows[i<0?rows.length-1:i];
       rows.forEach(r=>r.classList.toggle('my-team',r===target));
       window.dispatchEvent(new Event('resize'));
      },index);
      await settleRank();
      return centered();
     };
     const top=await markRow(0);assert.ok(top.actual<=2,'rank top clamp '+JSON.stringify(top));
     const middleIndex=await p.locator('#mainMiniTableBody tr').count().then(n=>Math.floor(n/2));
     const mid=await markRow(middleIndex);
     assert.ok(Math.abs(mid.actual-mid.expected)<=2,'middle rank centering '+JSON.stringify(mid));
     if(mid.actual>2&&mid.actual<mid.max-2)assert.ok(Math.abs(mid.delta)<=2,'club row not centered');
     const bottom=await markRow(-1);assert.ok(Math.abs(bottom.actual-bottom.max)<=2,'rank bottom clamp '+JSON.stringify(bottom));
     await markRow(originalIndex);
    }
    const before=await geom();
    const matchRows=await p.evaluate(()=>{
     const r=e=>{const x=e.getBoundingClientRect();return {top:x.top,bottom:x.bottom,left:x.left,right:x.right,height:x.height,width:x.width,center:x.top+x.height/2}};
     const schedule=document.querySelector('#cuHomeSchedule'),recent=document.querySelector('#cuHomeRecent');
     const fixtures=[...schedule.querySelectorAll('.cuw-match')].map(item=>{
      const [date,team,badge,score]=item.children,img=team.querySelector('img');
      return {date:r(date),team:r(team),logo:img?r(img):null,badge:r(badge),score:r(score),label:score.innerText,
       scoreFits:score.scrollWidth<=score.clientWidth+1,row:r(item),href:item.getAttribute('href')};
     });
     const actions=[...document.querySelectorAll('#cuHomeActions a')].map(a=>({href:a.getAttribute('href'),box:r(a)}));
     const results=[...recent.querySelectorAll('a.cuw-tag')].map(a=>({href:a.getAttribute('href'),box:r(a),label:a.innerText}));
     const button=schedule.querySelector('.cuw-head a'),title=schedule.querySelector('.cuw-head h2,.cuw-head [aria-pressed="true"]');
     const footer=document.querySelector('#nextMatchStrip.nms-merged > .nmh-bottom'),toggle=document.querySelector('#nextMatchStrip.nms-merged > .nmp-card.nmp-merged > .nmp-toggle');
     const expected=getMyRecentMatches(5).map(m=>({W:'승',D:'무',L:'패'})[m.result]);
     return {fixtures,actions,results,expected,more:button.getAttribute('href'),button:r(button),title:r(title),
       footer:footer?.clientHeight?r(footer):null,toggle:toggle?.clientHeight?r(toggle):null,panel:footer?r(document.querySelector('#nextMatchStrip > .nmh-top')):null,
       controls:footer?[...footer.querySelectorAll(':scope > :is(.nms-ha,.match-weather,.nms-action-group)')].filter(e=>e.getBoundingClientRect().height>0).map(r):[]};
    });
    const near=(a,b,message)=>assert.ok(Math.abs(a-b)<=1,message+': '+a+' vs '+b);
    const gap=(a,b,message)=>near(a-b,8,message);
    const {poster,scoreboard,schedule,recent,actions,rank,news,leaders,cups,hero}=before;
    assert.ok(poster.height>0&&scoreboard.height>0&&schedule.height>0,'missing match poster, scoreboard, or fixtures');
    near(poster.width,(hero.width-8)*.7,'poster width');
    near(schedule.width,(hero.width-8)*.3,'schedule width');
    near(poster.top,schedule.top,'top of match panels');
    near(poster.bottom,scoreboard.top,'poster and scoreboard must touch');
    near(poster.width,scoreboard.width,'scoreboard spans poster');
    near(schedule.bottom,scoreboard.bottom,'bottom of match panels');
    gap(schedule.left,poster.right,'horizontal match gap');
    gap(actions.top,scoreboard.bottom,'actions gap');
    gap(recent.top,schedule.bottom,'form gap');
    near(actions.width,poster.width,'actions track');
    near(actions.top,recent.top,'shortcut and form panel alignment');
    near(actions.bottom,recent.bottom,'shortcut and form panel height');
    near(recent.left,schedule.left,'form track');
    near(recent.right,schedule.right,'form track end');
    near(rank.width,news.width,'standings and news split equally');
    near(rank.left,poster.left,'standings track start');
    near(news.right,poster.right,'news track end');
    near(leaders.left,schedule.left,'leaderboard track start');
    near(leaders.right,schedule.right,'leaderboard track end');
    gap(news.left,rank.right,'standings to news');
    gap(leaders.left,news.right,'news to leaderboard');
    for(const other of [news,leaders]){
     near(rank.top,other.top,'bottom grid top alignment');
     near(rank.bottom,other.bottom,'bottom grid bottom alignment');
    }
    if(!before.extraPanels)gap(rank.top,actions.bottom,'standings below actions');
    gap(cups.top,rank.bottom,'cups below standings');
    near(cups.left,rank.left,'cups row left edge');
    near(cups.right,leaders.right,'cups row right edge');
    near(before.header.height,29,'fixed table header height');
    near(before.promo.height,40,'fixed promotion strip height');
    near(before.promo.bottom,before.header.top,'promotion strip abuts column header');
    assert.equal(matchRows.more,'#/rounds','schedule destination');
    assert.deepEqual(matchRows.actions.slice(1).map(a=>a.href),['#/predict/outlook','#/club/chizumulu-united-fc']);
    assert.equal(matchRows.actions.length,3);
    for(const link of matchRows.actions)near(link.box.width,actions.width/3,'shortcut widths');
    assert.deepEqual(matchRows.results.map(a=>a.label),matchRows.expected,'recent match order');
    for(const badge of matchRows.results){
     near(badge.box.center,(recent.top+recent.bottom)/2,'form result alignment');
     assert.ok(badge.box.left>=recent.left-1&&badge.box.right<=recent.right+1,'form result clipped');
    }
    const entries=matchRows.fixtures,first=entries[0];
    assert.ok(entries.length>0,'empty fixture panel');
    assert.equal(first.href,matchRows.actions[0].href,'the previous match must open the same match centre');
    assert.equal(first.href,matchRows.results.at(-1).href);
    assert.ok(first.label.endsWith(matchRows.expected.at(-1)),'score and outcome must share the same cell');
    if(!before.live)assert.ok(entries.length<=6,'collapsed schedule should show at most six rows');
    for(const [i,e] of entries.entries()){
     for(const cell of ['date','team','badge','score']){
      near(e[cell].left,first[cell].left,cell+' column alignment');
      near(e[cell].center,e.row.center,cell+' vertical alignment');
     }
     if(e.logo){
      near(e.logo.center,e.row.center,'crest alignment');
      near(e.logo.left,e.team.left,'crest column');
      near(e.logo.width,e.logo.height,'square crest');
     }
     assert.ok(e.date.right<=e.team.left+1&&e.team.right<=e.badge.left+1&&e.badge.right<=e.score.left+1&&e.scoreFits,'schedule overlap '+JSON.stringify(e));
     if(!before.live)assert.ok(e.row.bottom<=schedule.bottom+1,'schedule row clipped');
     if(i)near(e.row.top,entries[i-1].row.bottom,'consecutive fixture rows');
    }
    near(matchRows.button.center,matchRows.title.center,'schedule header and link alignment');
    if(matchRows.footer){
     assert.ok(matchRows.toggle,'missing match preview control');
     assert.ok(Math.abs(matchRows.footer.height-26)<=1,'preview toolbar height');
     assert.ok(Math.abs(matchRows.footer.center-matchRows.toggle.center)<=2,'preview toolbar vertical alignment '+JSON.stringify({footer:matchRows.footer,toggle:matchRows.toggle,controls:matchRows.controls}));
     assert.ok(matchRows.footer.top>=matchRows.panel.bottom-1,'broadcast panel overlaps toolbar');
     for(const c of matchRows.controls){
      assert.ok(c.top>=matchRows.footer.top-1&&c.bottom<=matchRows.footer.bottom+1,'preview side control clipped '+JSON.stringify(matchRows));
      assert.ok(Math.abs(c.center-matchRows.toggle.center)<=2,'preview control not vertically centered '+JSON.stringify(matchRows));
     }
     const band=await p.evaluate(()=>{
      const strip=document.querySelector('#nextMatchStrip'),footer=strip.querySelector(':scope > .nmh-bottom'),card=strip.querySelector(':scope > .nmp-card.nmp-merged');
      return {extra:strip.getBoundingClientRect().bottom-footer.getBoundingClientRect().bottom,open:card.classList.contains('is-open')};
     });
     if(!band.open)assert.ok(band.extra<=2,'collapsed preview reserves additional bottom space '+JSON.stringify(band));
    }
    const home=await p.evaluate(()=>{
     const hero=document.querySelector('#nmHero').getBoundingClientRect();
     const list=document.querySelector('#desktopHomeNewsItems');
     const items=[...list.querySelectorAll('a')];
     return {heroTop:hero.top,heroHeight:hero.height,newsCount:items.length,newsHeight:list.clientHeight,newsWidth:list.clientWidth,newsScrollWidth:list.scrollWidth,newsFits:items.every(a=>a.getBoundingClientRect().bottom<=list.getBoundingClientRect().bottom+1)};
    });
    assert.ok(home.heroTop<=12,'desktop top margin excessive '+JSON.stringify(home));
    assert.ok(home.newsScrollWidth<=home.newsWidth+1,'horizontal news overflow '+JSON.stringify(home));
    assert.ok(home.newsCount<=4&&home.newsFits,'news rows clipped '+JSON.stringify(home));
    if(before.ticker.height>0)assert.ok(before.ticker.bottom<=before.home.top+1,'ticker below desktop home content '+JSON.stringify(before));
    // An active broadcast may push the cups below the fold. The normal layout must fit.
    if(!before.live&&!before.ticker.height)assert.ok(before.cups.bottom<=height+2+before.extraPanels,JSON.stringify(before));
    const leadersFor=async metric=>{
     const button='#cuHomeLeaders button[data-cuw="'+metric+'"]';
     await clickPastNewsNotice(p,button);
     assert.equal(await p.locator(button).getAttribute('aria-pressed'),'true');
     return p.locator('#cuHomeLeaders').evaluate((root,field)=>{
      const expected=[...squadData,...formerSquadData].map(player=>{
       const id=(formerSquadData.includes(player)?'F':'')+player.number;
       return {n:player.number,id,count:squadPlayerStats[id]?.[field]||0};
      }).filter(p=>p.count>0).sort((a,b)=>b.count-a.count||a.n-b.n).slice(0,5);
      const rendered=[...root.querySelectorAll('.cuw-ranks a')].map((a,i)=>({
       rank:i?Number(a.firstElementChild.innerText):1,
       count:parseInt(a.querySelector('strong').innerText,10),href:a.getAttribute('href'),
       visible:a.clientHeight>0&&a.getBoundingClientRect().bottom<=root.getBoundingClientRect().bottom+1
      }));
      return {rendered,expected:expected.map(p=>({rank:expected.findIndex(q=>q.count===p.count)+1,count:p.count,href:'#/player/'+p.id,visible:true}))};
     },metric);
    };
    for(const metric of ['assists','goals']){
     const scores=await leadersFor(metric);
     assert.deepEqual(scores.rendered,scores.expected,'club league top five '+metric);
    }
    if(before.scrollHeight>before.client+2){
     await p.locator('#mainMiniRankWrap .mini-rank-card').evaluate(e=>{e.dispatchEvent(new WheelEvent('wheel',{deltaY:100}));e.scrollTop=e.scrollHeight;window.dispatchEvent(new Event('resize'));});
     await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     const after=await geom();
     assert.ok(Math.abs(after.scroll-(after.scrollHeight-after.client))<=2,'manual scroll was reset');
     assert.ok(after.scroll>0&&after.pageY===before.pageY,'scroll escaped standings');
     assert.ok(Math.abs(after.header.top-before.header.top)<=2,'header did not stay fixed');
     assert.ok(Math.abs(after.promo.top-before.promo.top)<=2,'promo did not stay fixed');
     assert.ok(Math.abs(after.details.top-before.details.top)<=2,'standings details did not stay fixed');
    }
    await p.locator('#mainMiniRankWrap .mini-rank-card').evaluate((e,y)=>{e.scrollTop=y;},initialCenter.actual);
    await p.screenshot({path:join(out,'desktop-home-'+width+'x'+height+'.png'),animations:'disabled'});
    if(width===1440){
     await p.evaluate(()=>{
      const now=Date.now(),make=(i,club)=>({id:'preview-test:'+i,club,competition:'league',type:'result',teams:club?['Chizumulu United FC']:['Other club'],firstPublishedAt:new Date(now-i*1000).toISOString(),ko:{title:'테스트 기사 '+i},en:{title:'Test article '+i}});
      window.UTD_CHITEKO_NEWS_FEED={revision:'desktop-preview-test',articles:[...Array.from({length:5},(_,i)=>make(i,true)),...Array.from({length:6},(_,i)=>make(i+5,false))],archive:[]};
      syncChitekoNavigation();
     });
     await visible(p,'#desktopHomeHeadline');
     const first=await p.locator('#desktopHomeHeadline').getAttribute('href');
     assert.match(first,/preview-test%3A[0-4]$/);
     const newsLayout=await p.locator('#desktopHomeNewsItems').evaluate(e=>({height:e.clientHeight,count:e.querySelectorAll('a').length,width:e.clientWidth,scrollWidth:e.scrollWidth}));
     assert.equal(newsLayout.count,4,'the featured headline must have four distinct supporting links');
     assert.ok(newsLayout.scrollWidth<=newsLayout.width+1,'news must not scroll horizontally');
     assert.equal(await p.locator('#desktopHomeNewsItems a[href="'+first+'"]').count(),0);
     const listLinks=()=>p.locator('#desktopHomeNewsItems a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));
     const stable=await listLinks();
     assert.equal(new Set(stable).size,4);
     await p.waitForFunction(first=>document.querySelector('#desktopHomeHeadline').getAttribute('href')!==first,first,{timeout:10000});
     assert.deepEqual(await listLinks(),stable,'headline rotation moved list targets');
     const headlineStyle=await p.locator('#desktopHomeHeadlineText').evaluate(e=>({whiteSpace:getComputedStyle(e).whiteSpace,fontSize:parseFloat(getComputedStyle(e).fontSize),height:e.clientHeight,lineHeight:parseFloat(getComputedStyle(e).lineHeight)}));
     assert.equal(headlineStyle.whiteSpace,'nowrap');
     assert.ok(headlineStyle.fontSize>=12&&headlineStyle.fontSize<=15&&headlineStyle.height<=headlineStyle.lineHeight+2,'headline must stay one line');
     const second=await p.locator('#desktopHomeHeadline').getAttribute('href');
     assert.match(second,/preview-test%3A[0-4]$/);
     assert.equal(await p.locator('#desktopHomeNewsItems a[href="'+second+'"]').count(),0);
     await p.locator('#desktopHomeHeadline').focus();
     await p.waitForTimeout(6500);
     assert.equal(await p.locator('#desktopHomeHeadline').getAttribute('href'),second,'focused headline changed');
    }
    assert.deepEqual(faults,[]);
   }finally{await ctx.close();}
  });
 }

 // Desktop home. Observe the public data without creating favorites, predictions or calendar entries.
 for(const [width,height,lang,theme] of [[1100,900,'en','light'],[1120,760,'ko','dark'],[1199,800,'ko','light'],[1200,800,'ko','light'],[1280,800,'ko','dark'],[1366,768,'en','light'],[1440,900,'ko','light']]){
  await run('PC home cards '+width+' '+lang+' '+theme,async()=>{
   const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme,timezoneId:'Asia/Seoul'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];
   p.on('pageerror',e=>faults.push(e.message));
   try{
    await p.addInitScript(theme=>localStorage.setItem('nrfa-theme',theme),theme);
    await p.goto(new URL('?lang='+lang,base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await filled(p,'#mainMiniTableBody');await dismiss(p);
    if(width<1200)await checkCompactHome(p);
    else await visible(p,'#desktopHomeCups .utd-cup-meta');
    await visible(p,'#coffeeFabWrap.show');
    await p.evaluate(()=>document.fonts.ready);
    await checkDesktopMenu(p,'viewRankBtn',theme);
    if(width>=1200){
    const geometry=await p.evaluate(()=>{
     const select=s=>[...document.querySelectorAll(s)];
     const cards=select('#desktopHomeCups .nmc-pc-item');
     const support=document.getElementById('coffeeFabWrap');
     const panel=document.getElementById('desktopHomeCups').getBoundingClientRect();
     const goals=select('#cuHomeLeaders .cuw-player strong').map(n=>n.getBoundingClientRect().right);
     const headers=select('#mainMiniTable th');
     const title=select('#mainMiniTable tbody tr.my-team td');
     const kickoff=document.querySelector('#nextMatchStrip:not(.nms-live) .nmh-center');
     const gaps=cards.map(c=>{
      const row=c.querySelector('.nmc-pc-next'),team=row?.querySelector('.cu-cup-team');
      if(!team)return null;
      const r=row.getBoundingClientRect(),t=team.getBoundingClientRect();
      return Math.abs((r.top+r.bottom-t.top-t.bottom)/2);
     });
     return {
      floating:getComputedStyle(support).position==='fixed'&&support.getBoundingClientRect().width>0,
      edge:Math.abs(panel.right-Math.max(...cards.map(n=>n.getBoundingClientRect().right))),
      aligned:goals.length<2||Math.max(...goals)-Math.min(...goals)<=1,
      headers:headers.map(n=>n.innerText),columns:headers.length===8&&title.length===8&&[...headers,...title].every(e=>e.clientWidth>0),
      kickoffGap:kickoff?parseFloat(getComputedStyle(kickoff).rowGap):null,
      gaps,
      timeFits:cards.every(card=>{
       const date=card.querySelector('.utd-cup-meta-text');
       const details=card.querySelector('.utd-cup-details').getBoundingClientRect();
       const bounds=card.getBoundingClientRect(),match=card.querySelector('.nmc-pc-next').getBoundingClientRect();
       if(card.hasAttribute('data-fa-qualified')){
        const main=card.querySelector('.nmc-main'),next=card.querySelector('.nmc-pc-next');
        return card.dataset.cup==='faCup2627'&&!date&&!card.querySelector('.nmc-dday')&&
         main.scrollWidth<=main.clientWidth+1&&next.getBoundingClientRect().bottom<=bounds.bottom+1&&match.top>=details.bottom-1;
       }
       const meta=card.querySelector('.utd-cup-meta').getBoundingClientRect();
       return date.scrollWidth<=date.clientWidth+1&&meta.top>=details.bottom-1&&meta.bottom<=bounds.bottom+1&&match.right<=meta.left+1;
      }),
      fits:cards.map(c=>c.scrollHeight<=c.clientHeight+2 && c.scrollWidth<=c.clientWidth+2),
      boxes:cards.map(c=>[c.clientWidth,c.clientHeight,c.scrollHeight]),
      width:document.documentElement.scrollWidth,
      captions:select('#cuHomeSchedule .cuw-match > span:first-child').map(e=>e.innerText),
      badges:select('#cuHomeSchedule .cuw-away').map(e=>getComputedStyle(e).color)
     };
    });
    assert.ok(geometry.fits.length&&geometry.fits.every(Boolean),JSON.stringify(geometry));
    // The support action floats above the complete grid. Neither the cups nor the last scorer reserve its width.
    assert.ok(geometry.floating&&geometry.edge<=1&&geometry.aligned,'floating support or right alignment '+JSON.stringify(geometry));
    assert.ok(geometry.timeFits&&geometry.gaps.every(v=>v===null||v<=1.5),'cup kickoff clipped or fixture off centre '+JSON.stringify(geometry));
    assert.ok(geometry.columns,'hidden home standings column '+JSON.stringify(geometry));
    if(lang==='ko')assert.deepEqual(geometry.headers,['순위','팀','경기','승','무','패','득실','승점']);
    if(geometry.kickoffGap!==null)assert.ok(geometry.kickoffGap>=4,'compressed kickoff '+JSON.stringify(geometry));
    assert.ok(geometry.width<=width+1,JSON.stringify(geometry));
    assert.ok(geometry.captions.every(s=>/^(?:\d{2}\.\d{2}|미정|TBD)$/.test(s)),JSON.stringify(geometry.captions));
    if(theme==='dark')assert.ok(geometry.badges.every(c=>c==='rgb(185, 192, 212)'),JSON.stringify(geometry.badges));
    }
    await p.screenshot({path:join(out,'pc-home-'+width+'-'+theme+'.png'),animations:'disabled'});
    await clickPastNewsNotice(p,'#appSidebar .side-week-search');
    const modal=p.locator('#moreSheetModal');
    await visible(p,'#moreSearchInput');
    assert.equal(await modal.locator('.search-shortcut-caption:visible').count(),0);
    await modal.locator('#moreSearchInput').fill(lang==='ko'?'카타파':'Katapa');
    await visible(p,'#moreSearchResults button');
    assert.ok((await modal.locator('.more-sheet-content').boundingBox()).height<490,'short results should fit content');
    await p.keyboard.press('Escape');
    await clickPastNewsNotice(p,'#utdFanHome .uf-recap > summary');
    await visible(p,'#utdFanHome .uf-score strong');
    await clickPastNewsNotice(p,'#utdFanHome .ur-home > summary');
    await visible(p,'#utdFanHome .ur-story .ur-icon');
    for(const part of ['.ur-more','.ur-week','.ur-preview']){
     const selector='#utdFanHome '+part+' > summary';
     if(await p.locator(selector).count())await clickPastNewsNotice(p,selector);
    }
    const report=p.locator('#utdFanHome .ur-home');
    assert.ok(await report.evaluate(e=>[...e.querySelectorAll('progress')].every(n=>n.value>0&&n.value<n.max)));
    assert.ok(await report.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    assert.ok(await report.locator('.ur-week-part').count()>=1);
    await report.screenshot({path:join(out,'pc-records-'+width+'.png'),animations:'disabled'});
    assert.deepEqual(faults,[]);
   }finally{await ctx.close();}
  });
 }

 // Scope the home cup-summary regression to the built PR artifact.
 if(base.hostname==='127.0.0.1')for(const width of [320,390,1280,1440])for(const lang of ['ko','en']){
  const mobile=width<=720,label='cup-summary-'+width+'-'+lang;
  await run(label+' compact names, unchanged crests and aligned cards',async()=>{
   const ctx=await browser.newContext({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];p.on('pageerror',e=>faults.push(e.message));
   const root=p.locator(mobile?'#nmCupPanel':'#desktopHomeCups');
   const report={viewport:width,language:lang,actual:null,checks:{},screenshots:[],pageErrors:faults};
   const capture=async(name,locator)=>{
    const file=label+name+'.png';
    try{
     if(locator)await locator.screenshot({path:join(out,file),animations:'disabled',timeout:8000});
     else await p.screenshot({path:join(out,file),animations:'disabled',timeout:8000});
     report.screenshots.push(file);
    }catch(e){(report.captureErrors??=[]).push(String(e.message));}
   };
   const measure=()=>p.evaluate(mobile=>{
     const originalPanel=document.querySelector('#nmCupPanel'),el=mobile?originalPanel:document.querySelector('#desktopHomeCups'),rect=x=>{const r=x.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
     return {viewport:document.documentElement.clientWidth,document:document.documentElement.scrollWidth,panel:rect(el),
      pc:[...el.querySelectorAll('.nmc-pc-item')].map(n=>({cup:n.dataset.cup,box:rect(n),crest:n.querySelector('img.nmc-logo')?.getAttribute('src'),logo:rect(n.querySelector('.nmc-logo')),logoLoaded:!!n.querySelector('img.nmc-logo')?.naturalWidth,head:rect(n.querySelector('.nmc-pc-head b')),stage:rect(n.querySelector('.nmc-pc-stage')),next:rect(n.querySelector('.nmc-pc-next')),opp:n.querySelector('.nmc-opp')?.textContent.trim(),divider:parseFloat(getComputedStyle(n,'::after').left),overflow:n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+2})),
      mobile:[...originalPanel.querySelectorAll(':scope > .nmc-sec')].map(n=>({cup:n.dataset.cup,box:rect(n),logo:rect(n.querySelector('.nmc-logo')),logoLoaded:!!n.querySelector('img.nmc-logo')?.naturalWidth,body:rect(n.querySelector('.nmc-body')),head:rect(n.querySelector('.nmc-head')),stage:rect(n.querySelector('.nmc-stage')),state:rect(n.querySelector('.nmc-state-mobile')),next:rect(n.querySelector('.nmc-next')),button:rect(n.querySelector('.nmc-btn')),opp:(n.querySelector('.nmc-opp-full')||n.querySelector('.nmc-opp'))?.textContent.trim(),visibleOpp:n.querySelector('.nmc-opp-short')&&getComputedStyle(n.querySelector('.nmc-opp-short')).display!=='none'?n.querySelector('.nmc-opp-short').textContent.trim():(n.querySelector('.nmc-opp-full')?.textContent||n.querySelector('.nmc-opp')?.textContent||'').trim().replace(/\s+FC$/i,''),registeredOpp:n.querySelector('.nmc-opp')?.getAttribute('title'),nextFits:n.querySelector('.nmc-next b').scrollWidth<=n.querySelector('.nmc-next b').clientWidth+2,alignSelf:getComputedStyle(n).alignSelf,transform:getComputedStyle(n).transform,overflow:n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+2})),
      original:cupTournaments.find(c=>c.id==='mmbelwaCup').rounds.flatMap(r=>r.matches).find(m=>m.id==='mmbelwa-r1-14').home,
      source:[...originalPanel.querySelectorAll('.nmc-pc-item')].map(n=>({cup:n.dataset.cup,crest:n.querySelector('img.nmc-logo')?.getAttribute('src'),text:[...n.children].map(x=>x.textContent).join(' ').replace(/\s+/g,' ').trim()})),
      rendered:[...el.querySelectorAll('.nmc-pc-item')].map(n=>{
       // Compare every source field separately from desktop-only metadata and the new team prefix.
       const original=n.cloneNode(true);
       original.querySelectorAll('.cu-cup-team,.utd-cup-details,.utd-cup-meta').forEach(child=>child.remove());
       return {cup:n.dataset.cup,crest:n.querySelector('img.nmc-logo')?.getAttribute('src'),text:[...original.children].map(x=>x.textContent).join(' ').replace(/\s+/g,' ').trim()};
      }),
      news:rect(document.querySelector('.utd-desktop-news'))};
   },mobile);
   const fullNameFits=async cup=>p.locator('#nmCupPanel > .nmc-sec[data-cup="'+cup+'"] .nmc-next b').evaluate(box=>{
    const probe=box.cloneNode(true);
    probe.classList.remove('nmc-use-short');
    probe.style.cssText='position:absolute;visibility:hidden;width:max-content;max-width:none';
    box.after(probe);
    const fits=probe.offsetWidth<=box.clientWidth;
    probe.remove();
    return fits;
   });
   const activate=async cup=>{
    await p.evaluate(id=>{const el=document.querySelector('#nmCupPanel');el.querySelectorAll(':scope > .nmc-sec').forEach(n=>{n.classList.toggle('is-active',n.dataset.cup===id);n.classList.remove('is-leaving');});},cup);
    await visible(p,'#nmCupPanel .nmc-sec.is-active .nmc-opp');
    await p.waitForTimeout(250);
   };
   try{
    // Freeze a scheduled cup-summary state independently of current live updates.
    await p.clock.setFixedTime(new Date('2026-12-20T12:00:00+09:00'));
    const url=new URL(base.href);url.searchParams.set('lang',lang);
    await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    await visible(p,mobile?'#nmCupPanel.nmc-dual:not(.nmc-live-feed)':'#desktopHomeCups .nmc-pc-item[data-cup="mmbelwaCup"]');
    await p.waitForFunction(()=>{const panel=document.querySelector('#nmCupPanel');return panel?.classList.contains('nmc-dual')&&!panel.classList.contains('nmc-live-feed')&&panel.querySelectorAll(':scope > .nmc-sec').length===2;},{},{timeout:10000});
    // Check the registered result before replaying the earlier opponent layout.
    const faSummary=await p.evaluate(()=>{
     const cup=getDisplayCups().find(c=>c.id==='faCup2627'),mine=nmcMyMatches(cup);
     const final=mine.find(({m})=>m.id==='north-r2-4')?.m;
     if(!final||cupWinnerSide(final)!=='home'||mine.some(({r})=>nmcStageIdx(r.labelKo+' '+r.labelEn)>0))return null;
     const mobile=document.querySelector('#nmCupPanel > .nmc-sec[data-cup="faCup2627"]');
     const pc=document.querySelector('#nmCupPanel .nmc-pc-item[data-cup="faCup2627"]');
     const pick=(node,s)=>node.querySelector(s).textContent.trim();
     return {mobile:['.nmc-stage','.nmc-state-mobile','.nmc-next b'].map(s=>pick(mobile,s)),
       pc:['.nmc-pc-stage','.nmc-main'].map(s=>pick(pc,s)),pill:!!pc.querySelector('.nmc-dday'),
       fits:['.nmc-stage','.nmc-state-mobile','.nmc-next b'].every(s=>{const n=mobile.querySelector(s);return n.scrollWidth<=n.clientWidth+2;})};
    });
    if(faSummary){
     assert.deepEqual(faSummary.mobile,lang==='ko'?['본선 32강','진출','대진 발표 대기']:['R32','Through','Awaiting draw']);
     assert.deepEqual(faSummary.pc,lang==='ko'?['대진 발표 대기','본선 32강 진출']:['Awaiting draw','Qualified for the Round of 32']);
     assert.equal(faSummary.pill,false);
     if(mobile)assert.ok(faSummary.fits,'qualification label clipped');
    }
    // Match the fixed Dec 20 clock in this isolated browser context. Published
    // results otherwise remove Karonga from the upcoming-opponent layout test.
    if(mobile){
     await p.evaluate(()=>{
      const fa=cupTournaments.find(c=>c.id==='faCup2627');
      const game=fa.rounds.flatMap(r=>r.matches||[]).find(m=>m.id==='north-r2-4');
      if(game.away!=='Karonga Pirates FC'||game.date<='2026-12-20')throw Error('Unexpected Karonga fixture');
      for(const key of ['homeScore','awayScore','winnerSide','winnerSource','chizumuluScorers'])delete game[key];
      renderCupHeroPanel();
     });
     await p.waitForFunction(()=>/카롱가|Karonga/.test(document.querySelector('#nmCupPanel .nmc-sec[data-cup="faCup2627"] .nmc-opp')?.textContent||''),null,{timeout:10000});
    }
    await p.evaluate(async()=>{await document.fonts.ready;});
    const cupLabels=await p.evaluate(()=>[...document.querySelectorAll('#nmCupPanel > .nmc-sec')].map(el=>({
     name:el.querySelector('.nmc-tag').textContent,
     state:el.querySelector('.nmc-state-mobile').textContent,
     live:el.querySelector('.nmc-state-mobile').classList.contains('nmc-state-live')
    })));
    assert.deepEqual(cupLabels.map(c=>c.name),lang==='ko'?['FA컵','음벨와컵']:['FA Cup',"M'mbelwa Cup"]);
    assert.ok(cupLabels.every(c=>!c.live && c.state.trim()),'between fixtures the tournament alone is active');
    assert.equal(await p.evaluate(()=>nmcFixtureLabel({status:'live'},'date-pending',false)),lang==='ko'?'대진 대기':'Draw TBD');
    assert.equal(await p.locator('#cupSoonBadge').textContent(),lang==='ko'?'진행 중':'In progress');
    assert.equal(await p.locator('#cupOpenMobileBadge').textContent(),lang==='ko'?'진행 중':'In progress');
    // Check the abbreviation independently of the currently selected round.
    const abbreviations=await p.evaluate(()=>[nmcCompactOpponent('친테체 유나이티드'),nmcCompactOpponent('Chintheche United')]);
    assert.deepEqual(abbreviations,['친테체 UTD','Chintheche UTD']);
    const phoneLabels=await p.evaluate(()=>['카롱가 파이리츠 FC','Karonga Pirates FC','친테체 유나이티드 FC','상대 미정','Opponent TBD','팀 A / 팀 B 승자'].map(nmcMobileOpponentShort));
    assert.deepEqual(phoneLabels,['카롱가','Karonga','친테체 UTD','상대 미정','TBD','팀 A / 팀 B 승자']);
    const expected=await p.evaluate(lang=>{
     const c=getCups().find(x=>x.id==='mmbelwaCup');
     const next=listMyCupFixtures(c)[0];
     let name;
     if(next)name=lang==='ko'?next.oppKo:next.oppEn;
     else {
      const m=nmcMyMatches(c).find(({m})=>m.home&&m.away&&m.homeScore==null&&m.awayScore==null&&!cupWinnerSide(m)&&!m.date)?.m;
      if(!m)throw Error('No registered next cup opponent');
      if(m.drawPending)return lang==='ko'?'상대 미정':'Opponent TBD';
      const home=isMyTeamName(m.home,m.homeKo);
      name=lang==='ko'?(home?m.awayKo:m.homeKo):(home?m.away:m.home);
     }
     name=String(name||'').replace(/\s+FC$/i,'').replace(/유나이티드/g,'UTD').replace(/\bUnited\b/gi,'UTD');
     return lang==='en'&&!/\bUTD\b/.test(name)?name.split(/\s+/)[0]:name;
    },lang);
    await p.waitForFunction(mobile=>Array.from(document.querySelectorAll((mobile?'#nmCupPanel':'#desktopHomeCups')+' img.nmc-logo')).every(i=>i.complete),mobile,{timeout:20000});
    const actual=await measure();report.actual=actual;
    if(mobile){
     // Capture both resting states before assertions, even if the layout is defective.
     await activate('faCup2627');
     report.faActive=await measure();
     await capture('-fa',root);
     // Rebind the current label nodes after the synthetic fixture render and
     // manual panel activation. Both width changes below rely on ResizeObserver.
     await p.evaluate(()=>nmcFitOpponents());
     const fa=report.faActive.mobile.find(row=>row.cup==='faCup2627');
     if(/카롱가 파이리츠|Karonga Pirates/i.test(fa.registeredOpp||'')){
      const box=p.locator('#nmCupPanel > .nmc-sec[data-cup="faCup2627"] .nmc-next b');
      const resize=async(width,expectedLabel)=>{
       await box.evaluate((el,w)=>{el.style.width=w;},width);
       // The test clock controls animation frames independently of ResizeObserver.
       await p.waitForFunction(label=>document.querySelector('#nmCupPanel > .nmc-sec[data-cup="faCup2627"] .nmc-next b')?.innerText.trim()===label,expectedLabel,{polling:50,timeout:3000});
       assert.equal((await box.innerText()).trim(),expectedLabel,'opponent after resizing');
      };
      await resize('64px',lang==='ko'?'카롱가':'Karonga');
      await resize('',fa.visibleOpp);
     }
     await activate('mmbelwaCup');
     report.mmbelwaActive=await measure();
    }
    await capture('',root);
    assert.equal(actual.original,'Chintheche United FC','formal name was modified');
    assert.ok(actual.document<=actual.viewport+8,'document overflow');
    assert.equal(actual.pc.find(n=>n.cup==='mmbelwaCup')?.opp,expected,'PC summary abbreviation');
    assert.equal(actual.mobile.find(n=>n.cup==='mmbelwaCup').opp,expected,'mobile summary abbreviation');
    if(!mobile){
     assert.equal(actual.pc.length,2);
     assert.ok(Math.abs(actual.pc[0].box.height-actual.pc[1].box.height)<=1,'summary cards unequal height');
     assert.deepEqual(actual.pc.map(n=>n.cup),['faCup2627','mmbelwaCup'],'desktop cup order');
     assert.deepEqual(actual.rendered.slice().sort((a,b)=>a.cup.localeCompare(b.cup)),actual.source.slice().sort((a,b)=>a.cup.localeCompare(b.cup)),'cup text or original crest changed');
     assert.ok(actual.news.height>0&&actual.news.bottom<=actual.panel.y+1,'news should appear above both cups');
     assert.ok(Math.abs(actual.pc[0].box.y-actual.pc[1].box.y)<=1,'cards must share a row');
     assert.ok(Math.abs(actual.pc[0].box.width-actual.pc[1].box.width)<=1,'card widths differ');
     assert.ok(actual.pc[0].box.right<=actual.pc[1].box.x+1,'cup cards overlap');
     for(const row of actual.pc){
      assert.ok(row.logoLoaded,'cup crest missing');
      const crestSize=Math.max(24,Math.min(34,p.viewportSize().height*.032));
      assert.ok(Math.abs(row.logo.width-crestSize)<=1&&Math.abs(row.logo.height-crestSize)<=1,'cup crest geometry '+JSON.stringify(row));
      assert.ok(row.logo.right<=row.head.x+1,'crest overlaps heading');
      assert.ok(row.head.right<=row.stage.x+1&&Math.abs(row.head.y+row.head.height/2-row.stage.y-row.stage.height/2)<=2,'cup stage must follow heading on the same line');
      assert.ok(row.stage.bottom<=row.next.y+1&&row.logo.bottom<=row.next.y+1,'cup heading overlaps fixture');
      assert.ok(row.head.x>=row.box.x&&row.head.right<=row.box.right+1,'heading outside card');
      assert.ok(row.next.right<=row.box.right+1&&!row.overflow,'summary card overflow');
     }
     const prefixes=await p.locator('#desktopHomeCups .nmc-pc-item:not([data-fa-qualified])').evaluateAll(cards=>cards.map(card=>{
      const team=card.querySelector('.nmc-pc-next .cu-cup-team');
      const crest=team.querySelector('img');
      return {name:team.textContent.trim(),logo:crest.getAttribute('src'),width:crest.clientWidth,height:crest.clientHeight};
     }));
     assert.ok(prefixes.length>0);
     for(const prefix of prefixes){
      assert.equal(prefix.name,lang==='ko'?'치주물루VS':'ChizumuluVS');
      assert.match(prefix.logo,/(^|\/)dd\.svg$/);
      assert.ok(prefix.width>=21&&prefix.width===prefix.height,'club crest size '+JSON.stringify(prefix));
     }
     const metadata=await p.evaluate(()=>[...document.querySelectorAll('#desktopHomeCups .nmc-pc-item')].map(card=>{
      const cup=getDisplayCups().find(c=>c.id===card.dataset.cup),next=listMyCupFixtures(cup)[0];
      const fallback=!next?nmcMyMatches(cup).find(({m})=>m.home&&m.away&&m.homeScore==null&&m.awayScore==null&&!cupWinnerSide(m)&&!m.date&&!m.cancelled&&!m.canceled)?.m:null;
      const venue=next?.venueKo||fallback?.venueKo||next?.venueEn||fallback?.venueEn||'';
      if(card.hasAttribute('data-fa-qualified'))return {cup:cup.id,qualified:true,summary:card.innerText,
       hasFixtureFields:!!card.querySelector('.utd-cup-meta,.nmc-dday'),next:!!next};
      const meta=card.querySelector('.utd-cup-meta'),rows=[...meta.querySelectorAll('.utd-cup-meta-text')];
      const rect=e=>e.getBoundingClientRect();
      const match=rect(card.querySelector('.nmc-pc-next')),details=rect(card.querySelector('.utd-cup-details')),stage=rect(card.querySelector('.nmc-pc-stage')),bounds=rect(card);
      const fits=stage.right<=details.left+1&&details.bottom<=rect(meta).top+1&&match.right<=rect(meta).left+1&&
       Math.abs((match.top+match.bottom-rect(meta).top-rect(meta).bottom)/2)<=1&&rect(meta).bottom<=bounds.bottom+1&&rect(meta).right<=bounds.right+1&&
       rows.every(row=>rect(row).top>=rect(meta).top-1&&rect(row).bottom<=rect(meta).bottom+1);
      return {cup:cup.id,date:rows[0].textContent,venue:rows[1]?.textContent,compact:fallback?.drawPending&&!fallback?.postponed&&!next&&(!venue||/^(TBD|TBC|미정)$/i.test(venue.trim())),fields:rows.length,pills:card.querySelectorAll('.nmc-dday.is-tbd').length,expectedVenue:venue,expectedDate:next?.kickoffDate||'',type:card.querySelector('.utd-cup-venue-type')?.textContent||'',expectedType:next?.venueType||'',fits};
     }));
     for(const m of metadata){
      if(m.qualified){
       assert.equal(m.cup,'faCup2627');
       assert.ok(faSummary);
       assert.equal(m.hasFixtureFields||m.next,false);
       assert.ok(faSummary.pc.every(label=>m.summary.includes(label)));
       continue;
      }
      if(m.compact){
       assert.equal(m.fields,1);
       assert.equal(m.date,lang==='ko'?'경기 일정과 장소는 아직 미정이에요':'Date and venue to follow');
       assert.equal(m.pills,0);
       assert.ok(m.fits,'clipped combined date and venue');
       continue;
      }
      assert.ok(m.date&&m.venue&&m.fits,'missing or clipped metadata '+JSON.stringify(m));
      if(!m.expectedDate)assert.equal(m.date,lang==='ko'?'경기 일정 미정':'Date TBD');
      else assert.match(m.date,/\d+\.\d+\(/);
      if(m.expectedType==='neutral')assert.equal(m.type,lang==='ko'?'중립':'Neutral');
      if(!m.expectedVenue)assert.equal(m.venue,lang==='ko'?'구장 미정':'Venue TBD');
     }
     report.metadata=metadata;
     report.checks.pcLayout=true;
    }else{
     assert.equal(actual.mobile.length,2);
     for(const state of [report.faActive,report.mmbelwaActive]){
      const [first,second]=state.mobile;
      assert.ok(Math.abs(first.box.height-second.box.height)<=1,'mobile slide heights differ: '+JSON.stringify(state.mobile));
      assert.ok(Math.abs(first.box.y-second.box.y)<=1,'mobile slide positions differ: '+JSON.stringify(state.mobile));
      for(const row of state.mobile){
       assert.ok(row.alignSelf==='stretch','mobile slide is not stretched');
       assert.ok(row.logoLoaded&&Math.abs(row.logo.width-22)<=1&&Math.abs(row.logo.height-22)<=1,'mobile crest missing or resized');
       const center=row.box.y+row.box.height/2;
       assert.ok(Math.abs(row.logo.y+row.logo.height/2-center)<=1.5,'mobile logo not centered');
       assert.ok(Math.abs(row.button.y+row.button.height/2-center)<=1.5,'mobile details button not centered');
       assert.ok(row.box.x>=state.panel.x-1&&row.box.right<=state.panel.right+1&&!row.overflow,'mobile slide overflows');
       assert.ok(row.box.height<=34,'cup bar must be a single compact row: '+JSON.stringify(row));
       const cells=[row.head,row.stage,row.state,row.next,row.button];
       for(const cell of cells)assert.ok(cell.width>0&&Math.abs(cell.y+cell.height/2-center)<=2,'cup bar cell not on same line: '+JSON.stringify(row));
       for(let i=1;i<cells.length;i++)assert.ok(cells[i-1].right<=cells[i].x+1,'cup bar items overlap: '+JSON.stringify(row));
       if(width>=390)assert.ok(row.nextFits,'compact opponent must fit on a normal phone: '+JSON.stringify(row));
       if(row.registeredOpp){
        const before=row.state.x-row.stage.right,after=row.next.x-row.state.right;
        assert.ok(Math.abs(before-after)<=1&&before>=(width<360?3:4)-0.1&&after<=16.1,'unbalanced mobile cup gaps: '+JSON.stringify(row));
        if(width===390&&lang==='ko'&&/카롱가 파이리츠/.test(row.registeredOpp)){
         assert.ok(before>=12&&after>=12,'mobile cup gaps should expand when space permits');
         assert.equal(row.visibleOpp,'카롱가 파이리츠','wider gaps must preserve the full opponent');
        }
       }
       if(/카롱가 파이리츠|Karonga Pirates/i.test(row.registeredOpp||'')){
        const fits=await fullNameFits(row.cup);
        assert.equal(row.visibleOpp,lang==='ko'?(fits?'카롱가 파이리츠':'카롱가'):(fits?'Karonga Pirates':'Karonga'),'Karonga display by available width');
       }
      }
     }
     assert.ok(Math.abs(report.faActive.panel.height-report.mmbelwaActive.panel.height)<=1,'cup bar height changed during switching');
     assert.ok(Math.abs(report.faActive.panel.y-report.mmbelwaActive.panel.y)<=1,'cup bar position changed during switching');
     const compactExpected=await fullNameFits('mmbelwaCup')?expected:await p.evaluate(n=>nmcMobileOpponentShort(n),expected);
     assert.equal((await p.locator('#nmCupPanel .nmc-sec.is-active .nmc-opp').innerText()).trim(),compactExpected,'mobile shown opponent name');
     report.checks.mobileAligned=true;
    }
    // Real detailed draw must still display the registered name.
    // A late automatic news notice is unrelated to this layout/navigation test.
    // Use the existing real snooze-and-retry helper, not a forced click.
    await clickPastNewsNotice(p,mobile?'#nmCupPanel .nmc-sec.is-active .nmc-btn':'#desktopHomeCups .nmc-pc-item[data-cup="mmbelwaCup"]');
    await visible(p,'#cupViewContent');
    await clickPastNewsNotice(p,'#cupTabsWrap [data-cup-tab="bracket"]');
    await visible(p,'#cupViewContent [data-cup-panel="bracket"].is-on');
    const formal=lang==='ko'?'친테체 유나이티드 FC':'Chintheche United FC';
    assert.ok(await p.locator('#cupViewContent [data-cup-panel="bracket"] .cup-round .cup-team > span').filter({hasText:formal}).count(),'formal name missing from detailed draw');
    assert.deepEqual(faults,[]);
    report.checks.formalNameAndRuntime=true;
    assert.ok(report.screenshots.includes(label+'.png'),'summary screenshot missing');
    if(mobile)assert.ok(report.screenshots.includes(label+'-fa.png'),'FA slide screenshot missing');
    report.ok=true;
   }catch(e){
    report.ok=false;report.error=String(e.stack||e.message||e);
    await capture('-failure',null);
    if(!report.screenshots.includes(label+'.png')){
     if(await root.isVisible().catch(()=>false))await capture('',root);
     if(!report.screenshots.includes(label+'.png'))await capture('',null);
    }
    throw e;
   }finally{
    writeFileSync(join(out,label+'-report.json'),JSON.stringify(report,null,2)+'\n');
    await ctx.close();
   }
  });
 }
 if(base.hostname==='127.0.0.1'){
  await run('Open published cup detail on desktop and mobile in Korean and English',()=>import('./cup-detail-browser.mjs'));
 }
 if(base.hostname==='127.0.0.1')for(const mobile of [false,true]){
  const label=mobile?'mobile-390':'desktop-1440';
  await run(label+' Mmbelwa Cup confirmed draw, winner slots and FA Cup regression',async()=>{
   const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[],report={viewport:label,checks:{},screenshots:[]};
   p.on('pageerror',e=>faults.push(e.message));
   const root='#cupViewContent',panel=root+' [data-cup-panel="bracket"]';
   const rows=()=>p.locator(panel+' .cup-round .cup-match');
   const select=async id=>{
    await p.locator(root+' .cup-chip[onclick*="'+id+'"]').click();
    await p.locator(root+' .cup-chip[onclick*="'+id+'"].is-on').waitFor({state:'visible'});
    await p.locator('#cupTabsWrap [data-cup-tab="bracket"]').click();
    await visible(p,panel+'.is-on');
    if(id==='faCup2627')await p.locator(root+' .cup-fa-history > summary').click();
    const table=p.locator(root+' .cup-view-toggle [data-v="table"]');
    if(await table.count()){await table.click();await visible(p,root+' [data-rview="table"]');}
    await filled(p,panel);
   };
   const settle=async()=>{
    await p.evaluate(async()=>{await document.fonts.ready;document.querySelectorAll('#cupViewContent [data-cup-panel="bracket"] .cup-match img').forEach(i=>i.loading='eager');});
    await p.waitForFunction(sel=>Array.from(document.querySelectorAll(sel+' .cup-match img')).every(i=>i.complete),panel,{timeout:20000});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   };
   const shot=async(name,locator)=>{
    const file='mmbelwa-'+label+'-'+name+'.png';
    const bytes=await locator.screenshot({path:join(out,file),animations:'disabled',timeout:30000});
    report.screenshots.push(file);return bytes;
   };
   const inspect=()=>p.locator(panel).evaluate(el=>{
    const rounds=[...el.querySelectorAll('.cup-round')],width=document.documentElement.clientWidth;
    const bbox=e=>{const r=e.getBoundingClientRect();return {x:r.x,right:r.right,width:r.width,height:r.height}};
    const textInfo=e=>{const range=document.createRange();range.selectNodeContents(e);const css=getComputedStyle(e),slot=e.querySelector('.cup-mmbelwa-slot-label');return {name:(slot||e.querySelector('.cup-mmbelwa-team-name')||e).textContent.trim(),candidates:[...e.querySelectorAll('.cup-mmbelwa-candidate')].map(n=>n.textContent.trim()),width:e.clientWidth,scrollWidth:e.scrollWidth,clipped:[e,...e.querySelectorAll('.cup-mmbelwa-candidate,.cup-mmbelwa-slot-label')].some(n=>n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+2),lines:range.getClientRects().length,whiteSpace:css.whiteSpace,overflow:css.textOverflow}};
    return {viewportWidth:width,documentWidth:document.documentElement.scrollWidth,
     rounds:rounds.map(r=>({label:r.querySelector('.cup-round-title')?.textContent.trim(),matches:[...r.querySelectorAll('.cup-match')].map(m=>({
      box:bbox(m),names:[...m.querySelectorAll('.cup-team > span')].map(textInfo),
      logo:[...m.querySelectorAll('.cup-team')].map(t=>{const i=t.querySelector('img');return i?{src:i.getAttribute('src'),loaded:i.complete&&i.naturalWidth>0,width:bbox(i).width,height:bbox(i).height}:null}),
      mid:m.querySelector('.cup-match-mid')?.textContent.trim(),hasScore:!!m.querySelector('.cup-match-mid .cup-score'),style:['display','gridTemplateColumns','gap','padding','borderRadius','backgroundColor','boxShadow'].map(k=>getComputedStyle(m)[k])
     }))}))};
   });
   const signature=x=>JSON.stringify(x.rounds.map(r=>({label:r.label,matches:r.matches.map(m=>({names:m.names.map(n=>({name:n.name,candidates:n.candidates})),mid:m.mid,style:m.style,width:m.box.width,height:m.box.height,logo:m.logo}))})));
   let restored=null;
   try{
    await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    await filled(p,'#mainMiniTableBody');
    await p.locator(mobile?'[data-ue-cup="faCup2627"]':'#cupToggleSide').click({timeout:10000});
    await filled(p,root);
    await select('faCup2627');
    await settle();
    const before=await inspect();
    assert.ok(before.rounds.flatMap(r=>r.matches).length>0,'FA Cup baseline missing');
    const faBefore=await shot('fa-before',p.locator(panel));
    await select('mmbelwaCup');
    await settle();
    const expected=await p.evaluate(()=>{
     const cup=getCups().find(c=>c.id==='mmbelwaCup'),ko=document.documentElement.dataset.lang==='ko';
     const name=(m,s)=>ko?(m[s+'Ko']||m[s]):m[s];
     const first=cup.rounds.find(r=>r.labelEn==='Round 1').matches,playoff=cup.rounds.flatMap(r=>r.matches).find(m=>m.id==='mmbelwa-playoff-r1');
     const slots=(m,s)=>{if(m[s+'WinnerOf']&&!String(m[s]).includes(' / '))return {name:name(m,s),candidates:[]};if(m[s+'WinnerOf']===playoff.id)return {name:ko?'플레이오프 1R 승자':'Play-off R1 winner',candidates:['home','away'].map(side=>name(playoff,side))};const i=first.findIndex(f=>f.id===m[s+'WinnerOf']);return i<0?{name:name(m,s),candidates:[]}:{name:'Game '+(i+1)+(ko?' 승자':' winner'),candidates:['home','away'].map(side=>name(first[i],side))};};
     return {rounds:cup.rounds.map(r=>({label:ko?r.labelKo:r.labelEn,labelEn:r.labelEn,matches:r.matches.map(m=>({id:m.id,date:m.date??null,time:m.time??null,postponed:!!m.postponed,cancelled:!!(m.cancelled||m.canceled),forfeit:!!m.forfeit,score:m.homeScore!=null&&m.awayScore!=null?[m.homeScore,m.awayScore]:null,winner:cupWinnerSide(m),names:['home','away'].map(s=>slots(m,s).name),slots:['home','away'].map(s=>slots(m,s)),leagueLogo:[m.home,m.away].map(n=>Boolean(leagueData.find(t=>t.nameEn===n)?.logoSrc))}))})),refs:cup.rounds.find(r=>r.labelEn==='Round 2').matches.map(m=>[m.homeWinnerOf,m.awayWinnerOf])};
    });
    const expectedRound=label=>{const r=expected.rounds.find(r=>r.labelEn===label);assert.ok(r,'missing round '+label);return r;};
    const expectedMatch=id=>{const m=expected.rounds.flatMap(r=>r.matches).find(m=>m.id===id);assert.ok(m,'missing fixture '+id);return m;};
    const actualRound=(snapshot,label)=>{const r=snapshot.rounds.find(r=>r.label===expectedRound(label).label);assert.ok(r,'missing rendered round '+label);return r;};
    const actualMatch=(snapshot,id)=>{const r=expected.rounds.find(r=>r.matches.some(m=>m.id===id));assert.ok(r,'missing round for '+id);return actualRound(snapshot,r.labelEn).matches[r.matches.findIndex(m=>m.id===id)];};
    const tableRound=label=>p.locator(panel+' [data-rview="table"] .cup-round').filter({has:p.getByRole('heading',{name:expectedRound(label).label,exact:true})});
    const tableMatch=id=>{const r=expected.rounds.find(r=>r.matches.some(m=>m.id===id));return tableRound(r.labelEn).locator('.cup-match').nth(r.matches.findIndex(m=>m.id===id));};
    const actual=await inspect();
    report.draw=actual;
    await shot('all-29',p.locator(panel));
    await shot('round2-pending',tableRound('Round 2'));
    assert.deepEqual(actual.rounds.map(r=>r.matches.length),[1,1,19,8]);
    assert.equal(await rows().count(),29);
    assert.deepEqual(actual.rounds.map(r=>({label:r.label,matches:r.matches.map(m=>m.names.map(n=>n.name))})),expected.rounds.map(r=>({label:r.label,matches:r.matches.map(m=>m.names)})));
    assert.deepEqual(expected.refs,[[1,3],[4,2],[8,5],[6,7],[9,13],[10,12],[16,17],[undefined,14]].map(pair=>pair.map(n=>n===undefined?undefined:'mmbelwa-r1-'+n)));
    assert.deepEqual(actualMatch(actual,'mmbelwa-r2-pending-chizumulu').names.map(n=>n.name),['상대 미정','치주물루 유나이티드 FC']);
    assert.deepEqual(actual.rounds.map(r=>r.matches.map(m=>m.names.map(n=>({name:n.name,candidates:n.candidates})))),expected.rounds.map(r=>r.matches.map(m=>m.slots)),'winner labels and candidates');
    assert.ok(actual.rounds.every(r=>r.matches.every(m=>Math.abs(m.box.height-r.matches[0].box.height)<=1)),'card heights vary within a round');
    assert.ok(actualRound(actual,'Round 1').matches.every(m=>m.box.height>=72),'two-line card height missing');
    assert.ok(actual.rounds.flatMap(r=>r.matches).every(m=>m.names.every(n=>n.whiteSpace==='normal')),'name wrapping disabled');
    report.checks.uniformCardHeights=true;
    report.checks.separateWinnerCandidates=true;
    report.checks.all29=true;
    const bracket=p.locator(panel+' .cup-mmbelwa-bracket');
    await p.locator(root+' .cup-view-toggle [data-v="bracket"]').click();
    await bracket.waitFor({state:'visible'});
    assert.equal(await p.locator(panel+' [data-rview="table"]').isVisible(),false);
    const graph=await bracket.evaluate(el=>{
     const cards=[...el.querySelectorAll('[data-mmbelwa-match]')],scroller=el.querySelector('.cup-br-scroll');
     return {ids:cards.map(n=>n.dataset.mmbelwaMatch),edges:[...el.querySelectorAll('[data-mmbelwa-feeder]')].map(n=>[n.dataset.mmbelwaFeeder,n.dataset.mmbelwaTarget]),names:cards.map(n=>({id:n.dataset.mmbelwaMatch,names:[...n.querySelectorAll('.cup-br-name')].map(t=>t.textContent.trim()),tiers:[...n.querySelectorAll('.cup-br-tier')].map(t=>t.textContent.trim())})),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,scrollWidth:scroller.scrollWidth,clientWidth:scroller.clientWidth,clipped:[...el.querySelectorAll('.cup-br-name')].filter(n=>n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+2).map(n=>n.textContent.trim())};
    });
    report.graph=graph;
    await shot('bracket',bracket);
    assert.equal(new Set(graph.ids).size,29);
    assert.equal(graph.ids.length,29);
    assert.ok(!graph.ids.includes('mmbelwa-r2-7'));
    assert.ok(!graph.ids.includes('mmbelwa-r2-9'));
    assert.deepEqual(graph.edges,[['mmbelwa-playoff-r1','mmbelwa-playoff-1'],...expected.refs.flatMap((refs,i)=>refs.filter(Boolean).map(ref=>[ref,'mmbelwa-r2-'+[1,2,3,4,5,6,8,'pending-chizumulu'][i]]))]);
    assert.equal(graph.names.find(n=>n.id==='mmbelwa-r1-7').names[1],expectedMatch('mmbelwa-r1-7').names[1]);
    assert.deepEqual(graph.names.find(n=>n.id==='mmbelwa-r1-7').tiers,['4부','3부']);
    assert.ok(graph.overflow<=8,'bracket overflows document');
    assert.deepEqual(graph.clipped,[]);
    if(mobile)assert.ok(graph.scrollWidth>graph.clientWidth,'bracket horizontal scrolling unavailable');
    await p.locator(root+' .cup-view-toggle [data-v="table"]').click();
    assert.equal(await bracket.isVisible(),false);
    await visible(p,root+' [data-rview="table"]');
    report.checks.bracket29And16Edges=true;
    const expectedRanks=await p.evaluate(()=>{
     const c=getCups().find(c=>c.id==='mmbelwaCup'), live=getMiniLiveMatches();
     const league=(live.length?getLiveProjectedRanking(live).teams:getRankedTeams('all')).map(t=>t.nameEn);
     const result={};
     for(const r of c.regionalQualifiers)for(const g of r.groups)for(const t of g.teams){
      const tier=Number(g.labelKo[0]),rank=tier===3?league.indexOf(t.en)+1:t.clusterRank;
      result[t.en]={tier,rank,cluster:t.cluster};
     }
     return result;
    });
    const assertRanks=async(view)=>{
     const scope=p.locator(panel+' [data-rview="'+view+'"]');
     const labels=await scope.locator('.cup-mmbelwa-rank').evaluateAll(ns=>ns.map(n=>({text:n.textContent.trim(),canonical:n.dataset.mmbelwaLiveRank||null,clipped:n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+2})));
     assert.ok(labels.length>=39,'missing confirmed team rank labels');
     assert.ok(labels.every(n=>!n.clipped),'rank text clipped');
     for(const l of labels.filter(n=>n.canonical))assert.ok(l.text.endsWith(expectedRanks[l.canonical].rank+'위'),'wrong live rank '+l.canonical+': '+l.text);
     assert.ok(labels.some(n=>n.text.includes('클러스터 A · 1위')));
     assert.ok(labels.some(n=>n.text.includes('클러스터 A · 6위')));
     assert.ok(labels.some(n=>n.text.includes('클러스터 C · 1위')));
     assert.equal(await scope.locator('.cup-mmbelwa-slot .cup-mmbelwa-rank,.is-tbd .cup-mmbelwa-rank').count(),0);
     return labels;
    };
    report.ranksTable=await assertRanks('table');
    await p.locator(root+' .cup-view-toggle [data-v="bracket"]').click();
    report.ranksBracket=await assertRanks('bracket');
    await p.locator(root+' .cup-view-toggle [data-v="table"]').click();
    const liveUpdate=await p.evaluate(()=>{
     const team=leagueData.find(t=>t.nameEn==='Chizumulu United FC'), old=team.won;
     try{
      team.won=old+100; refreshMmbelwaLiveRanks();
      const list=[...document.querySelectorAll('[data-mmbelwa-live-rank="Chizumulu United FC"]')];
      return list.length>0&&list.every(n=>n.textContent.endsWith('1위'));
     }finally{team.won=old;refreshMmbelwaLiveRanks();}
    });
    assert.equal(liveUpdate,true,'rank label did not update from league source');
    report.checks.rankLabelsAndRefresh=true;
    const playoffTable=tableRound('Play-off Round 1');
    assert.deepEqual(await playoffTable.locator('.cup-mmbelwa-rank').allTextContents(),['4부 · 클러스터 C · 7위','4부 · 클러스터 C · 2위']);
    const playoffSaved=await p.evaluate(()=>{const c=cupTournaments.find(c=>c.id==='mmbelwaCup'),m=c.rounds.flatMap(r=>r.matches).find(m=>m.id==='mmbelwa-playoff-r1'),saved=structuredClone(m);Object.assign(m,{homeScore:0,awayScore:1});return saved;});
    try{
     await select('mmbelwaCup');
     const playoff2=tableRound('Play-off Round 2');
     assert.ok((await playoff2.innerText()).includes('모얄레 리저브 FC'));
     assert.ok((await playoff2.innerText()).includes('4부 · 클러스터 C · 2위'));
     await shot('playoff-advanced-table',playoff2);
     await p.locator(root+' .cup-view-toggle [data-v="bracket"]').click();
     const next=bracket.locator('[data-mmbelwa-match="mmbelwa-playoff-1"]');
     assert.ok((await next.innerText()).includes('모얄레 리저브 FC'));
     assert.ok((await next.innerText()).includes('클러스터 C · 2위'));
     await shot('playoff-advanced-bracket',bracket);
     report.checks.playoffWinnerAndRank=true;
    }finally{
     await p.evaluate(saved=>{const c=cupTournaments.find(c=>c.id==='mmbelwaCup');const r=c.rounds.find(r=>r.matches.some(m=>m.id===saved.id));r.matches[r.matches.findIndex(m=>m.id===saved.id)]=saved;},playoffSaved);
     await select('mmbelwaCup');
     await settle();
    }
    const all=actual.rounds.flatMap(r=>r.matches);
    const exp=expected.rounds.flatMap(r=>r.matches);
    for(let i=0;i<all.length;i++){
     const source=exp[i],shown=all[i];
     assert.equal(shown.hasScore,Boolean(source.score||source.winner),'score visibility '+source.id);
     if(source.score)assert.ok(shown.mid.startsWith(source.score.join(' : ')),'registered score '+source.id);
     else if(!source.winner){
      const when=(source.date||'TBD')+(source.time||'');
      if(source.time)assert.ok(shown.mid.startsWith(when),'registered kickoff '+source.id);
      else if(source.date&&!source.postponed&&!source.cancelled&&!source.forfeit) assert.equal(shown.mid,source.date+'15:00 | 22:00 KST','default CAT and KST kickoff '+source.id);
      else assert.equal(shown.mid,when,'registered date or TBD '+source.id);
     }
    }
    report.checks.noInventedResults=true;
    assert.ok(actual.documentWidth<=actual.viewportWidth+8,'document overflows horizontally');
    assert.ok(all.every(m=>m.box.x>=-4&&m.box.right<=actual.viewportWidth+4),'match cards exceed viewport');
    report.checks.noHorizontalOverflow=true;
    let expectedLogos=0;
    for(let i=0;i<all.length;i++)for(let j=0;j<2;j++){
     if(exp[i].leagueLogo[j]){expectedLogos++;assert.ok(all[i].logo[j],'known league crest missing: '+all[i].names[j].name);}
     const logo=all[i].logo[j];
     if(logo)assert.ok(logo.loaded&&logo.width>0&&logo.height>0&&Math.abs(logo.width-logo.height)<=1,'broken or distorted logo: '+JSON.stringify(logo));
    }
    assert.ok(expectedLogos>=14,'too few known league crests');
    report.checks.logos={expectedLogos,rendered:all.flatMap(m=>m.logo).filter(Boolean).length};
    report.longNames={clipped:all.flatMap(m=>m.names).filter(n=>n.clipped),wrapped:all.flatMap(m=>m.names).filter(n=>n.lines>1)};
    // Snapshot original data and simulate both winner slots only in this isolated browser.
    restored=await p.evaluate(()=>{
     const c=cupTournaments.find(c=>c.id==='mmbelwaCup'),fixtures=c.rounds.flatMap(r=>r.matches);
     const match=n=>fixtures.find(m=>m.id==='mmbelwa-r1-'+n);
     const sources=[10,12,16,17].map(match);
     const targets=[6,8].map(n=>fixtures.find(m=>m.id==='mmbelwa-r2-'+n));
     const saved=[...sources,...targets].map(m=>structuredClone(m));
     // Published advancement is intentionally immutable in the renderer. Reset
     // only the isolated synthetic targets to unresolved feeder slots so the
     // simulated winners do not conflict with previously published winners.
     for(const target of targets)for(const side of ['home','away']){
      const feeder=fixtures.find(m=>m.id===target[side+'WinnerOf']);
      if(!feeder)throw new Error('Missing simulation feeder '+target.id+' '+side);
      target[side]=feeder.home+' / '+feeder.away+' winner';
      target[side+'Ko']=(feeder.homeKo||feeder.home)+' / '+(feeder.awayKo||feeder.away)+' 승자';
     }
     for(const source of sources){
      for(const key of ['homeScore','awayScore','pso','winnerSide','postponed','cancelled','canceled','forfeit'])delete source[key];
     }
     Object.assign(match(10),{homeScore:1,awayScore:1,pso:'4:3'});
     for(const [n,h,a] of [[12,0,1],[16,0,1],[17,1,0]])Object.assign(match(n),{homeScore:h,awayScore:a});
     return saved;
    });
    await select('mmbelwaCup');
    await settle();
    const advanced=await inspect(),last=actualMatch(advanced,'mmbelwa-r2-6');
    report.simulatedRound2=last;
    await shot('round2-simulated',tableRound('Round 2'));
    assert.deepEqual(last.names.map(n=>n.name),expectedMatch('mmbelwa-r1-10').names.slice(0,1).concat(expectedMatch('mmbelwa-r1-12').names.slice(1)));
    assert.ok(last.logo[1]?.loaded,'advancing Lube Masters crest missing');
    assert.ok(last.names.every(n=>n.candidates.length===0&&!n.clipped),'resolved slots still display candidates or clipping');
    const added=[actualMatch(advanced,'mmbelwa-r2-8')];
    assert.deepEqual(added.map(m=>m.names.map(n=>n.name)),[[expectedMatch('mmbelwa-r1-16').names[1],expectedMatch('mmbelwa-r1-17').names[0]]]);
    assert.ok(added.every(m=>m.names.every(n=>n.candidates.length===0&&!n.clipped)));
    await p.locator(root+' .cup-view-toggle [data-v="bracket"]').click();
    await bracket.waitFor({state:'visible'});
    const winners=await bracket.locator('[data-mmbelwa-match="mmbelwa-r2-6"] .cup-br-name').allTextContents();
    assert.deepEqual(winners,last.names.map(n=>n.name));
    const advancingRank=bracket.locator('[data-mmbelwa-match="mmbelwa-r2-6"] [data-mmbelwa-live-rank="Lube Masters FC"]');
    assert.equal(await advancingRank.count(),1,'bracket advancing Lube Masters rank element count');
    await advancingRank.waitFor({state:'visible'});
    const bracketRankText=(await advancingRank.innerText()).trim();
    assert.ok(bracketRankText.endsWith(expectedRanks['Lube Masters FC'].rank+'위'),'bracket advancing rank value');
    // Role locators exclude hidden headings by default. Validate the table after switching to it.
    const tableView=p.locator(panel+' [data-rview="table"]');
    assert.equal(await tableView.isVisible(),false,'table must be hidden during bracket view');
    await p.locator(root+' .cup-view-toggle [data-v="table"]').click();
    await tableView.waitFor({state:'visible'});
    assert.equal(await bracket.isVisible(),false,'bracket must be hidden during table view');
    const round2=tableRound('Round 2');
    await round2.waitFor({state:'visible'});
    assert.equal(await round2.count(),1,'unique visible Round 2 heading');
    const advancingMatch=tableMatch('mmbelwa-r2-6');
    await advancingMatch.waitFor({state:'visible'});
    assert.equal(await advancingMatch.count(),1,'unique advancing fixture');
    const tableRank=advancingMatch.locator('[data-mmbelwa-live-rank="Lube Masters FC"]');
    assert.equal(await tableRank.count(),1,'table advancing Lube Masters rank element count');
    await tableRank.waitFor({state:'visible'});
    const tableRankText=(await tableRank.innerText()).trim();
    assert.ok(tableRankText.endsWith(expectedRanks['Lube Masters FC'].rank+'위'),'table advancing rank value');
    report.advancingRankViews={bracket:bracketRankText,table:tableRankText};
    report.checks.visibleTableWinnerRank=true;
    report.checks.bracketWinnerResolved=true;
    report.checks.addedWinnerSlots=true;
    report.checks.bothWinnerSlots=true;
    await p.evaluate(saved=>{const c=cupTournaments.find(c=>c.id==='mmbelwaCup');for(const m of saved){const r=c.rounds.find(r=>r.matches.some(f=>f.id===m.id));r.matches[r.matches.findIndex(f=>f.id===m.id)]=m;}},restored);
    restored=null;
    await select('mmbelwaCup');
    await settle();
    assert.equal(signature(await inspect()),signature(actual),'simulation was not restored');
    report.checks.simulationRestored=true;
    await select('faCup2627');
    await settle();
    const after=await inspect();
    const faAfter=await shot('fa-after',p.locator(panel));
    assert.equal(signature(after),signature(before),'FA Cup list content or computed layout changed after switching cups');
    report.checks.faListLayoutUnchanged=true;
    report.checks.faScreenshotByteIdentical=faBefore.equals(faAfter);
    assert.deepEqual(faults,[]);
    report.checks.noPageErrors=true;
    // Scope wrapping to the Mmbelwa draw; any remaining truncation is a failure.
    assert.equal(report.longNames.clipped.length,0,'Mmbelwa team names visually clipped: '+report.longNames.clipped.map(n=>n.name).join(' | '));
    report.checks.fullNamesVisible=true;
   }finally{
    if(restored)await p.evaluate(saved=>{const c=cupTournaments.find(c=>c.id==='mmbelwaCup');for(const m of saved){const r=c.rounds.find(r=>r.matches.some(f=>f.id===m.id));r.matches[r.matches.findIndex(f=>f.id===m.id)]=m;}},restored).catch(()=>{});
    report.pageErrors=faults;
    writeFileSync(join(out,'mmbelwa-'+label+'-report.json'),JSON.stringify(report,null,2)+'\n');
    await ctx.close();
   }
  });
 }
 if(base.hostname==='127.0.0.1')await run('prediction view loads on demand, retries and preserves model and outlook tabs',async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  let requests=0;
  p.on('pageerror',e=>faults.push(e.message));
  await p.route(/\/prediction-view\.js\?v=[a-f0-9]{16}$/,route=>++requests===1?route.abort():route.continue());
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await dismiss(p);
   await filled(p,'#mainMiniTableBody');
   assert.equal(requests,0);
   await p.evaluate(()=>{location.hash='#/predict/outlook'});
   await visible(p,'#predictTableBody button.analysis-share');
   assert.equal(requests,1);
   await p.locator('#predictTableBody button.analysis-share').click();
   await p.waitForSelector('#predictTableBody .pt-c-rank',{timeout:90000});
   assert.equal(requests,2);
   await p.locator('#predictTabs [data-predict-tab="model"]').click();
   await visible(p,'#predictView [data-predict-panel="model"].active');
   assert.equal(await p.locator('#predictTabs [data-predict-tab="model"]').getAttribute('aria-selected'),'true');
   await visible(p,'#aiTrackSummary .ai-track-chip-val');
   await visible(p,'#aiTrackDetails > summary');
   if(!(await p.locator('#aiTrackDetails').evaluate(el=>el.open)))await p.locator('#aiTrackDetails > summary').click();
   await visible(p,'#aiTrackDetails[open] #uxTrackErrors .ai-track-chip-val');
   await visible(p,'#aiTrackSummary');
   await filled(p,'#aiTrackSummary');
   await visible(p,'#aiTrackSummary .ai-track-chip-val, #aiTrackSummary .ai-track-empty');
   await p.locator('#predictTabs [data-predict-tab="outlook"]').click();
   await visible(p,'#predictTableBody');
   await p.evaluate(()=>showView('rank'));
   await visible(p,'#rankView');
   assert.equal(requests,2);
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });
 if(base.hostname==='127.0.0.1')await run('club extras load only for sponsors or postponed modal and retry',async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  let requests=0;
  p.on('pageerror',e=>faults.push(e.message));
  await p.route(/\/club-extras\.js\?v=[a-f0-9]{16}$/,route=>++requests===1?route.abort():route.continue());
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await dismiss(p);
   await filled(p,'#mainMiniTableBody');
   assert.equal(requests,0);
   await p.evaluate(()=>{showView('squad');applyTeamInfoTab('overview')});
   await visible(p,'#squadView');
   assert.equal(requests,0);
   await p.evaluate(()=>applyTeamInfoTab('story'));
   await visible(p,'#teamInfoStoryTab button');
   await p.locator('#teamInfoStoryTab button').click();
   await p.waitForSelector('#teamInfoStoryTab .ti-sponsor-card');
   assert.equal(requests,2);
   await p.evaluate(()=>{showView('rounds');openPostponedMatchesModal()});
   await visible(p,'#postponedMatchesModal');
   await p.waitForSelector('#postponedMatchesBody .postponed-match-row, #postponedMatchesBody .postponed-empty');
   await p.evaluate(()=>closePostponedMatchesModal());
   assert.equal(requests,2);
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });
 if(base.hostname==='127.0.0.1')await run('archive view module loads separately from comparison data and retries deep links',async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  let requests=0;
  p.on('pageerror',e=>faults.push(e.message));
  await p.route(/\/archive-view\.js\?v=[a-f0-9]{16}$/,route=>++requests===1?route.abort():route.continue());
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await dismiss(p);
   await filled(p,'#mainMiniTableBody');
   assert.equal(requests,0);
   await p.evaluate(()=>loadArchiveData());
   assert.equal(requests,0);
   await p.evaluate(()=>{location.hash='#/archive/weekly'});
   await p.waitForFunction(()=>document.body.style.cursor!=='progress'&&document.querySelector('#shareToast.is-error.show .share-toast-action'));
   assert.equal(requests,1);
   assert.ok(!(await p.locator('body').evaluate(e=>e.classList.contains('season-archive'))));
   assert.ok(await p.evaluate(()=>location.hash.includes('archive/weekly')));
   await clickPastNewsNotice(p,'#shareToast .share-toast-action');
   await visible(p,'#archiveWeeklyPane');
   await filled(p,'#archiveTableBody');
   assert.equal(requests,2);
   await p.locator('#archiveNavClubs').click();
   await visible(p,'#archiveClubsPane');
   await p.evaluate(()=>openArchiveTeamModal());
   await visible(p,'#archiveTeamModal');
   await filled(p,'#archiveTeamGrid');
   await p.evaluate(()=>closeArchiveTeamModal());
   await p.evaluate(()=>window.exitSeasonArchive());
   await visible(p,'#rankView');
   assert.equal(requests,2);
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });
 if(base.hostname==='127.0.0.1')await run('venue map module is optional and retries without affecting travel tab',async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  let requests=0;
  p.on('pageerror',e=>faults.push(e.message));
  await p.route(/\/venue-map\.js\?v=[a-f0-9]{16}$/,route=>++requests===1?route.abort():route.continue());
  await p.route('https://cdnjs.cloudflare.com/**/leaflet.min.*',route=>route.abort());
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await dismiss(p);
   await filled(p,'#mainMiniTableBody');
   assert.equal(requests,0);
   await p.evaluate(()=>{setVenueMode('travel');showView('venues')});
   await visible(p,'#venueModeTravel');
   assert.equal(requests,0);
   await p.evaluate(()=>setVenueMode('map'));
   await visible(p,'#venueLeafletMap button');
   await clickPastNewsNotice(p,'#venueLeafletMap button');
   await filled(p,'#venuesList');
   assert.equal(requests,2);
   await p.evaluate(()=>setVenueSort('straight'));
   assert.ok(await p.locator('#venuesList .venue-list-item').count());
   await p.evaluate(()=>openVenueMapModal());
   await visible(p,'#venueMapModal');
   await p.evaluate(()=>closeVenueMapModal());
   assert.equal(requests,2);
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });
 if(base.hostname==='127.0.0.1')await run('league prior records, chronology and worker parity',async()=>{
  execFileSync(process.execPath,['--test','scripts/league-prior.test.mjs'],{stdio:'inherit',timeout:60000});
 });
 if(base.hostname==='127.0.0.1')await run('push repair and next league fixture selection',async()=>{
  execFileSync(process.execPath,['--test','scripts/priority-fixes.test.mjs'],{stdio:'inherit',timeout:30000});
 });
 if(base.hostname==='127.0.0.1')await run('match detail loads on demand, retries and preserves player return',async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  let requests=0;
  p.on('pageerror',e=>faults.push(e.message));
  await p.route(/\/match-detail\.js\?v=[a-f0-9]{16}$/,route=>++requests===1?route.abort():route.continue());
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await dismiss(p);
   await filled(p,'#mainMiniTableBody');
   assert.equal(requests,0);
   const key=await p.evaluate(()=>Object.keys(matchLineups).find(k=>matchLineups[k]?.starters?.length));
   assert.ok(key);
   await p.evaluate(k=>openMatchDetail(k,roundKeyPos(k)),key);
   await visible(p,'#matchDetailBody .match-detail-load-status');
   await visible(p,'#matchDetailBody button');
   await actPastNewsNotice(p,()=>p.locator('#matchDetailBody button').first().click({timeout:5000}));
   await visible(p,'#matchDetailBody .match-detail-layout');
   await visible(p,'#matchDetailBody .mcenter');
   assert.equal(requests,2);
   const list=p.locator('#matchDetailBody [data-lineup-mode="list"]');
   if(await list.count()){
    await actPastNewsNotice(p,()=>list.click({timeout:5000}));
    await clickPastNewsNotice(p,'#matchDetailBody [data-lineup-mode="pitch"]');
   }
   await p.evaluate(()=>closeMatchDetail());
   await p.evaluate(k=>openMatchDetail(k,roundKeyPos(k)),key);
   await visible(p,'#matchDetailBody .match-detail-layout');
   assert.equal(requests,2);
   await p.evaluate(()=>closeMatchDetail());
   await p.evaluate(()=>openMatchDetail('round21',roundKeyPos('round21')));
   await visible(p,'#matchDetailBody .mcenter-ev-opp');
   assert.deepEqual(await p.locator('#matchDetailBody .mcenter-half-score').allTextContents(),['1 : 2','0 : 0','1 : 2']);
   assert.deepEqual(await p.locator('#matchDetailBody .mcenter-ev-opp .mcenter-min').allTextContents(),["0'","13'"]);
   const opponentGoals=await p.locator('#matchDetailBody .mcenter-ev-opp .mcenter-ev-body').allTextContents();
   assert.equal(opponentGoals.length,2);
   for(const goal of opponentGoals) assert.match(goal,/와티파 니렌다|Watipa Nyirenda/);
   assert.equal(await p.locator('#matchDetailBody .mcenter-pin').count(),3);
   await p.evaluate(()=>closeMatchDetail());
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });
 if(base.hostname==='127.0.0.1')await run('standalone desktop player profile navigation, records and mobile compatibility',async()=>{
  execFileSync(process.execPath,['scripts/player-profile-browser.mjs'],{env:{...process.env,SITE_URL:base.href,PLAYER_PROFILE_OUTPUT:join(out,'player-profile')},stdio:'inherit',timeout:180000});
 });
 if(base.hostname==='127.0.0.1')await run('player modals load on demand, retry, preserve competition and cancel stale loads',async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  let requests=0;
  p.on('pageerror',e=>faults.push(e.message));
  await p.route(/\/player-modals\.js\?v=[a-f0-9]{16}$/,route=>++requests===1?route.abort():route.continue());
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await dismiss(p);
   await filled(p,'#mainMiniTableBody');
   assert.equal(requests,0);
   await p.evaluate(()=>openPlayerModal(topScorersData[0].key));
   await visible(p,'#playerModal .player-modal-load-status button');
   await p.locator('#playerModal .player-modal-load-status button').click();
   await filled(p,'#playerTimeline');
   assert.equal(requests,2);
   await p.evaluate(()=>closePlayerModal());
   await p.evaluate(()=>{openSquadPlayerModal(squadData.find(x=>x.number!=null).number);setSquadPlayerComp('cup')});
   await visible(p,'#squadPlayerModalName');
   await p.waitForFunction(()=>document.querySelector('#squadPlayerModalName').textContent.trim().length>0);
   assert.equal(await p.locator('#squadPlayerCompToggle [data-comp="cup"]').getAttribute('aria-pressed'),'true');
   await p.locator('#squadPlayerCompToggle [data-comp="total"]').click();
   assert.equal(await p.locator('#squadPlayerCompToggle [data-comp="total"]').getAttribute('aria-pressed'),'true');
   await p.evaluate(()=>closeSquadPlayerModal());
   await p.evaluate(()=>openSquadPlayerModal(squadData.find(x=>x.number!=null).number));
   await visible(p,'#squadPlayerModalName');
   assert.equal(await p.locator('#squadPlayerCompToggle [data-comp="total"]').getAttribute('aria-pressed'),'true');
   await p.locator('#squadPlayerCompToggle [data-comp="league"]').click();
   assert.equal(await p.locator('#squadPlayerCompToggle [data-comp="league"]').getAttribute('aria-pressed'),'true');
   await p.evaluate(()=>openSquadPlayerModal(currentSquadPlayerModalNumber));
   assert.equal(await p.locator('#squadPlayerCompToggle [data-comp="league"]').getAttribute('aria-pressed'),'true');
   await p.evaluate(()=>closeSquadPlayerModal());
   await p.evaluate(()=>openSquadPlayerModal(squadData.find(x=>x.number!=null).number));
   assert.equal(await p.locator('#squadPlayerCompToggle [data-comp="total"]').getAttribute('aria-pressed'),'true');
   await p.evaluate(()=>closeSquadPlayerModal());
   assert.equal(requests,2);
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });
 if(base.hostname==='127.0.0.1')await run('team and match comparison assets load independently and retry',async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  let teams=0,matches=0;
  p.on('pageerror',e=>faults.push(e.message));
  await p.route(/\/team-compare\.js\?v=[a-f0-9]{16}$/,route=>++teams===1?route.abort():route.continue());
  await p.route(/\/match-compare\.js\?v=[a-f0-9]{16}$/,route=>++matches===1?route.abort():route.continue());
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await dismiss(p);
   await filled(p,'#mainMiniTableBody');
   assert.equal(teams,0);assert.equal(matches,0);
   await p.locator('#viewTeamCompareBtn').click();
   await visible(p,'#teamCompareBody button');
   await p.locator('#teamCompareBody button').first().click();
   await visible(p,'#teamCompareBody .tc-card');
   await visible(p,'#teamCompareBody .ux-duel');
   assert.ok(await p.locator('#teamCompareBody .ux-duel').first().evaluate(el=>el.offsetHeight>25 && el.scrollWidth<=el.clientWidth+2));
   assert.equal(teams,2);assert.equal(matches,0);
   const a=await p.locator('#tcSelectA').inputValue(),b=await p.locator('#tcSelectB').inputValue();
   await p.locator('#tcSwapBtn').click();
   assert.equal(await p.locator('#tcSelectA').inputValue(),b);
   assert.equal(await p.locator('#tcSelectB').inputValue(),a);
   await p.evaluate(()=>{const k=allRoundKeysIncludingScheduled().find(k=>buildRoundMatches(k).some(m=>m.homeEn&&m.awayEn&&!m.movedToWeek&&!m.isBye));const m=buildRoundMatches(k).find(m=>m.homeEn&&m.awayEn&&!m.movedToWeek&&!m.isBye);openMatchCompareModal(m.homeEn,m.homeKo,m.awayEn,m.awayKo,k);setMatchCenterTab('compare')});
   await visible(p,'#matchCompareBody button');
   await p.locator('#matchCompareBody button').first().click();
   await visible(p,'#matchCompareBody .mc-broadcast-board');
   assert.equal(matches,2);
   await p.evaluate(()=>closeMatchCompareModal());
   await p.evaluate(()=>{const k=allRoundKeysIncludingScheduled().find(k=>buildRoundMatches(k).some(m=>m.homeEn&&m.awayEn&&!m.movedToWeek&&!m.isBye));const m=buildRoundMatches(k).find(m=>m.homeEn&&m.awayEn&&!m.movedToWeek&&!m.isBye);openMatchCompareModal(m.homeEn,m.homeKo,m.awayEn,m.awayKo,k);setMatchCenterTab('compare')});
   await visible(p,'#matchCompareBody .mc-broadcast-board');
   assert.equal(matches,2);
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });
 for(const [width,lang,theme] of [[320,'ko','dark'],[390,'ko','light'],[820,'ny','dark'],[1120,'en','dark'],[1440,'ko','light']]){
  await run('Team compare records '+width+' '+lang+' '+theme,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block',colorScheme:theme});
   try{
    await blockAnalytics(ctx);
    const p=await ctx.newPage();
    await p.addInitScript(t=>{
     localStorage.setItem('nrfa-theme',t);
     localStorage.setItem('nrfa-disclaimer-hide-until',String(Date.now()+86400000));
    },theme);
    await p.goto(new URL('?lang='+lang+'#/compare/chizumulu-united-fc/euthini-veterans-fc',base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    await visible(p,'#teamCompareBody .tc-recent .ux-duel');
    await p.evaluate(()=>document.fonts.ready);
    const body=p.locator('#teamCompareBody');
    const names=await body.locator('.tc-head-card .mc-team-name').allTextContents();
    assert.equal(names.length,2);
    assert.equal(await body.locator('.tc-season .ux-duel').count(),10);
    assert.equal(await body.locator('.tc-recent .ux-duel').count(),3);
    assert.equal(await body.locator('.tc-ha-grid .ux-duel').count(),12);
    assert.equal(await body.locator('.ux-side i,.ux-duel i,.mc-record-wdl-bar').count(),0);
    const layout=await body.evaluate(el=>{
     const all=(root,s)=>[...root.querySelectorAll(s)];
     const center=n=>{const r=n.getBoundingClientRect();return r.left+r.width/2};
     const errors=[];
     for(const box of all(el,'.tc-block')){
      const heads=all(box,'.tc-columns [role=columnheader]');
      if(heads.length!==3||all(box,'.tc-club img').length!==2)errors.push('headers');
      for(const row of all(box,'.ux-duel')){
       if(row.children.length!==3||row.offsetHeight<=25||[...row.children].some((n,i)=>Math.abs(center(n)-center(heads[i]))>1))errors.push(row.innerText);
      }
     }
     for(const n of all(el,'.tc-block,.tc-columns,.ux-duel,.ux-duel>span,.tc-form-head,.mc-form-side,.mc-form-item,.tc-card-title')){
      if(n.scrollWidth>n.clientWidth+2)errors.push(n.className+' overflow '+n.innerText);
     }
     const ga=all(el,'.tc-season .ux-duel')[4];
     const [a,b]=all(ga,'.tc-value').map(n=>Number(n.textContent));
     if(ga.firstElementChild.classList.contains('ux-best')!==(a<b)||ga.lastElementChild.classList.contains('ux-best')!==(b<a))errors.push('conceded');
     const groups=all(el,'.tc-form-col');
     if(groups.length!==2||groups[0].getBoundingClientRect().bottom>groups[1].getBoundingClientRect().top+1)errors.push('team rows');
     for(const [i,g] of groups.entries()){
      const dots=all(g,'.mc-form-dot');
      if(dots.length!==5||dots.some(n=>n.offsetWidth<28||Math.abs(n.getBoundingClientRect().top-dots[0].getBoundingClientRect().top)>1))errors.push('form layout');
      const wdl=['w','d','l'].map(k=>all(g,'.mc-form-'+k).length);
      const counts=g.querySelector('.tc-form-head b').textContent.match(/\d+/g).map(Number);
      const points=Number(all(el,'.tc-recent .ux-duel')[0].querySelectorAll('.tc-value')[i].textContent);
      if(wdl.some((n,j)=>n!==counts[j])||3*wdl[0]+wdl[1]!==points)errors.push('form totals');
      for(const n of all(g,'.mc-form-item')){
       if(!n.querySelector('.tc-form-competition').innerText.trim()||Boolean(n.querySelector('.tc-form-status').textContent)!==n.classList.contains('is-forfeit'))errors.push('competition / forfeit');
      }
     }
     return errors;
    });
    assert.deepEqual(layout,[]);
    for(const part of ['season','recent'])await body.locator('.tc-'+part).screenshot({path:join(out,'compare-'+width+'-'+lang+'-'+part+'.png'),animations:'disabled'});
    await p.locator('#tcSwapBtn').click();
    const swapped=await body.locator('.tc-season .tc-club').evaluateAll(els=>els.map(e=>e.title));
    assert.deepEqual(swapped,names.reverse());
   }finally{await ctx.close()}
  });
 }
 if(base.hostname==='127.0.0.1')await run('head-to-head actual UI: Mafu, all opponents, and 105 league pairs',async()=>{
  const summary=[];
  const mine='Chizumulu United FC',mafu='Mafu Stars FC';
  for(const mobile of [false,true])for(const lang of ['ko','en']){
   const label=(mobile?'mobile-390':'desktop-1440')+'-'+lang;
   const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',locale:lang==='ko'?'ko-KR':'en-US'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];
   p.on('pageerror',e=>faults.push(e.message));
   try{
    // Exercise an already-acknowledged visitor; disclaimer interactions are tested separately.
    await p.addInitScript(()=>localStorage.setItem('nrfa-disclaimer-hide-until',String(Date.now()+86400000)));
    await p.goto(new URL('?lang='+lang+'#/compare/chizumulu-united-fc/mafu-stars-fc',base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    await visible(p,'#teamCompareBody .tc-h2h-card');
    await p.waitForFunction(()=>document.querySelector('#tcSelectA')?.value==='Chizumulu United FC'&&document.querySelector('#tcSelectB')?.value==='Mafu Stars FC');
    const audit=await p.evaluate(()=>{
     const histories=computeH2HHistory().map(r=>({key:r.key,played:r.played,won:r.won,drawn:r.drawn,lost:r.lost,gf:r.goalsFor,ga:r.goalsAgainst,season:r.matches.filter(m=>m.source==='season').map(m=>({id:m.fixtureId,week:m.weekNum,gf:m.myGoals,ga:m.oppGoals})),memoDuplicates:r.matches.filter(m=>m.source!=='season'&&m.source!=='cup'&&isCurrentH2HLeagueMemo(m.comp)).length}));
     let pairs=0,legs=0;
     for(let i=0;i<leagueData.length;i++)for(let j=i+1;j<leagueData.length;j++){
      const a=leagueData[i],b=leagueData[j],rows=computeTeamSeasonMeetings(a.nameEn,a.nameKo,b.nameEn,b.nameKo);
      if(rows.length>2||new Set(rows.map(m=>JSON.stringify([m.homeEn,m.awayEn]))).size!==rows.length)throw Error('Duplicate league legs '+a.nameEn+' / '+b.nameEn);
      pairs++;legs+=rows.length;
     }
     return {histories,pairs,legs};
    });
    assert.equal(audit.pairs,105);
    assert.equal(audit.legs,210);
    assert.ok(audit.histories.every(r=>r.memoDuplicates===0));
    const card=p.locator('#teamCompareBody .tc-h2h-card');
    async function verifyRecord(expected){
     const list=card.locator('.mc-prior-list .mc-prior-row');
     await list.first().waitFor({state:'visible',timeout:15000});
     assert.equal(await list.count(),expected.played,'wrong rendered history row count '+expected.key);
     for(const [cls,n] of [['w',expected.won],['d',expected.drawn],['l',expected.lost]]){
      assert.equal(Number(await card.locator('.mc-prior-wdl-'+cls+' b').innerText()),n,'wrong rendered WDL '+expected.key);
      assert.equal(await list.filter({has:p.locator('.mc-prior-badge-'+cls)}).count(),n,'wrong result badges '+expected.key);
     }
     const note=await card.locator('.tc-note').last().innerText();
     assert.ok(lang==='ko'?note.includes(expected.gf+'득점 '+expected.ga+'실점'):note.includes(expected.gf+' for, '+expected.ga+' against'),'wrong rendered goals '+expected.key);
     assert.equal((await card.locator('.mc-prior-title').innerText()).trim(),lang==='ko'?'역대 상대전적':'All-time Head-to-Head');
     return await list.allTextContents();
    }
    const expected=audit.histories.find(r=>r.key===mafu);
    assert.ok(expected,'Mafu history missing');
    assert.equal(expected.season.length,2,'Mafu season legs missing or duplicated');
    assert.deepEqual(expected.season.map(m=>[m.gf,m.ga]).sort(),[[0,1],[3,0]],'Mafu official results incorrect');
    const rows=await verifyRecord(expected);
    const currentRows=rows.filter(r=>r.includes('26/27')&&!/cup|컵/i.test(r));
    assert.equal(currentRows.length,2,'duplicate current season Mafu row');
    const latest=await card.locator('.tc-h2h-match:not(.is-upcoming)').first().innerText();
    assert.match(latest,/3\s*:\s*0/);
    assert.match(latest,lang==='ko'?/19주차/:/Week 19/i);
    await card.screenshot({path:join(out,'h2h-mafu-'+label+'.png'),animations:'disabled'});
    await p.locator('#tcSwapBtn').click();
    assert.equal(await p.locator('#tcSelectA').inputValue(),mafu);
    assert.equal(await p.locator('#tcSelectB').inputValue(),mine);
    await verifyRecord(expected);
    await p.locator('#tcSwapBtn').click();
    // Team Compare renders the same record markup outside #matchCompareBody.
    // Check geometry as well as totals: an unstyled crest can fill the card.
    const chipolopolo=audit.histories.find(r=>r.key==='Chipolopolo Boys FC');
    assert.ok(chipolopolo,'Chipolopolo history missing');
    await p.locator('#tcSelectB').selectOption(chipolopolo.key);
    await verifyRecord(chipolopolo);
    const recordLines=card.locator('.mc-prior-list .mc-record-line');
    await recordLines.first().scrollIntoViewIfNeeded();
    await p.evaluate(()=>document.fonts.ready);
    const records=await recordLines.evaluateAll(lines=>lines.map(line=>{
     const box=line.getBoundingClientRect();
     const score=line.querySelector('.mc-record-score').getBoundingClientRect();
     const teams=[...line.querySelectorAll('.mc-record-team')].map(t=>t.getBoundingClientRect());
     return {
      centered:Math.abs(score.left+score.width/2-box.left-box.width/2)<1.5,
      aligned:teams.length===2&&teams.every(t=>Math.abs(t.top+t.height/2-score.top-score.height/2)<1.5),
      fits:line.scrollWidth<=line.clientWidth+1&&teams[0].right<=score.left+1&&teams[1].left>=score.right-1,
      crests:[...line.querySelectorAll('.mc-record-crest')].map(img=>{
       const {width,height}=img.getBoundingClientRect();
       return {width,height,fit:getComputedStyle(img).objectFit};
      })
     };
    }));
    assert.equal(records[0].crests.length,2,'both league crests should be present');
    const crestSize=mobile?16:20;
    for(const row of records){
     assert.ok(row.centered&&row.aligned&&row.fits,label+' result row alignment '+JSON.stringify(row));
     for(const img of row.crests)assert.deepEqual(img,{width:crestSize,height:crestSize,fit:'contain'},label+' history crest');
    }
    assert.equal(await card.locator('.mc-record-wdl-bar').count(),0,'team comparison uses numeric W/D/L totals');
    assert.ok(await card.locator('.mc-record-basis').isVisible(),'missing W/D/L perspective');
    for(const result of ['w','d','l'])assert.ok(await card.locator('.mc-prior-wdl-'+result+' b').isVisible(),'missing '+result+' total');
    await card.screenshot({path:join(out,'h2h-chipolopolo-'+label+'.png'),animations:'disabled'});
    await p.locator('#tcSelectB').selectOption(mafu);
    // Exercise the actual rendered list and totals for every tracked opponent
    // in addition to all 105 pairs being checked inside the browser.
    let rendered=1;
    if(!mobile&&lang==='ko'){
     for(const r of audit.histories.filter(r=>r.key!==mafu)){
      if(!await p.locator('#tcSelectB option').evaluateAll((opts,key)=>opts.some(o=>o.value===key),r.key))continue;
      await p.locator('#tcSelectB').selectOption(r.key);
      await verifyRecord(r);
      rendered++;
     }
    }
    assert.deepEqual(faults,[]);
    summary.push({label,pairs:audit.pairs,legs:audit.legs,rendered,mafu:expected,rows,latest});
   }finally{await ctx.close()}
  }
  writeFileSync(join(out,'h2h-browser-audit.json'),JSON.stringify(summary,null,2)+'\n');
  console.log('H2H browser audit: '+JSON.stringify(summary.map(({label,pairs,legs,rendered,mafu})=>({label,pairs,legs,rendered,played:mafu.played,won:mafu.won,drawn:mafu.drawn,lost:mafu.lost,gf:mafu.gf,ga:mafu.ga}))));
 });
 if(base.hostname==='127.0.0.1')await run('season comparison loads only on compare tab, retries, and supports direct route',async()=>{
  for(const direct of [false,true]){
   const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];
   let requests=0;
   p.on('pageerror',e=>faults.push(e.message));
   await p.route(/\/season-compare\.js\?v=[a-f0-9]{16}$/,route=>{
    requests++;
    return !direct&&requests===1?route.abort():route.continue();
   });
   try{
    await p.goto(direct?new URL('?lang=en#/stats/compare',base).href:base.href,{waitUntil:'domcontentloaded',timeout:45000});
    await dismiss(p);
    const tab=p.locator('#statsTabs [data-stats-tab="compare"]');
    if(!direct){
     assert.equal(requests,0);
     await navigate(p,'stats',false);
     assert.equal(requests,0);
     await p.locator('#statsTabs [data-stats-tab="analysis"]').click();
     assert.equal(requests,0);
     await tab.click();
     await visible(p,'#seasonCompareLoadStatus button');
     assert.equal(requests,1);
     await p.locator('#seasonCompareLoadStatus button').click();
    }
    await filled(p,'#seasonCompareCard');
    await filled(p,'#prevCompareBoards');
    await filled(p,'#luckChangeCard');
    assert.equal(await tab.getAttribute('aria-selected'),'true');
    assert.equal(await p.locator('#seasonCompareLoadStatus').count(),0);
    assert.equal(requests,direct?1:2);
    const title=await p.locator('#seasonCompareCard .stats-title').textContent();
    assert.match(title,direct?/Season Comparison/:/두 시즌 리그 비교/);
    assert.equal(await p.locator('#seasonCompareCard .ux-metric').count(),2);
    await p.locator('#seasonCompareCard .ux-fold').evaluate(el=>el.open=true);
    await visible(p,'#seasonCompareCard .sc-row');
    assert.doesNotMatch(await p.locator('#luckChangeCard').innerText(),/운 \/경기|LUCK \/G/);
    const more=p.locator('#prevCompareBoards .more-link');
    if(await more.count()){
     await more.click();
     assert.ok(await more.evaluate(el=>el.classList.contains('expanded')));
     await more.click();
    }
    await p.locator('#statsTabs [data-stats-tab="rank"]').click();
    await tab.click();
    await filled(p,'#seasonCompareCard');
    assert.equal(requests,direct?1:2,'comparison asset requested again');
    assert.deepEqual(faults,[]);
   }finally{await ctx.close()}
  }
 });
 if(base.hostname==='127.0.0.1')await run('standings export loads only on demand, retries failed asset and downloads PNG',async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block',reducedMotion:'reduce'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  let requests=0,fail=true;
  p.on('pageerror',e=>faults.push(e.message));
  await p.route(/\/standings-export\.js\?v=[a-f0-9]{16}$/,route=>{
   requests++;
   return fail?route.abort():route.continue();
  });
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await filled(p,'#mainMiniTableBody');
   await dismiss(p);
   await navigate(p,'leagueRank',false);
   assert.equal(requests,0,'export asset loaded before click');
   const btn=p.locator('#exportImgBtn');
   const label=await btn.locator('.lbl').textContent();
   await btn.click();
   await p.waitForFunction(()=>!document.getElementById('exportImgBtn').disabled);
   assert.equal(requests,1);
   assert.equal(await btn.locator('.lbl').textContent(),label);
   fail=false;
   for(let i=0;i<2;i++){
    const downloading=p.waitForEvent('download',{timeout:30000});
    await btn.click();
    const download=await downloading;
    assert.match(download.suggestedFilename(),/^NRFA_.*\.png$/);
    assert.equal(await download.failure(),null);
    const stream=await download.createReadStream();
    const chunks=[];for await(const chunk of stream)chunks.push(chunk);
    const bytes=Buffer.concat(chunks);
    assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16),2000);
    await p.waitForFunction(()=>!document.getElementById('exportImgBtn').disabled);
    assert.equal(await btn.locator('.lbl').textContent(),label);
   }
   assert.equal(requests,2,'loaded exporter was not reused');
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });
 if(base.hostname==='127.0.0.1')await run('match alert onboarding only in standalone mode and waits for existing modal',async()=>{
  for(const standalone of [false,true]){
   const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
   await blockAnalytics(ctx);
   const p=await ctx.newPage(),faults=[];
   p.on('pageerror',e=>faults.push(e.message));
   await p.addInitScript(mode=>{
    const orig=window.matchMedia.bind(window);
    window.matchMedia=q=>q==='(display-mode: standalone)'?{matches:mode,media:q,addEventListener(){},removeEventListener(){}}:orig(q);
    Object.defineProperty(window,'PushManager',{value:window.PushManager||function(){},configurable:true});
    // Chromium may deny notifications by default in headless CI; mock eligibility, not real permission.
    Object.defineProperty(window.Notification,'permission',{get:()=> 'default',configurable:true});
    window.__onboardingChecks=0;
   },standalone);
   // Isolate the onboarding check from actual push subscriptions and server calls.
   await p.route(/\/push-client\.js(?:\?|$)/,route=>route.fulfill({contentType:'application/javascript',body:"window.hasRegisteredMatchAlerts=async()=>{window.__onboardingChecks++;return false};window.enableMatchAlerts=()=>{window.__onboardingEnabled=true};"}));
   try{
    await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
    await visible(p,'#disclaimerModal');
    if(standalone)await p.waitForFunction(()=>window.__onboardingChecks===1,null,{timeout:10000});
    else await p.waitForTimeout(2200);
    const eligibility=await p.evaluate(()=>({mode:matchMedia('(display-mode: standalone)').matches,permission:Notification.permission,serviceWorker:'serviceWorker' in navigator,push:'PushManager' in window,config:!!window.UTD_PUSH_API_URL,checks:window.__onboardingChecks}));
    console.log('onboarding eligibility fixture: '+JSON.stringify(eligibility));
    assert.equal(eligibility.checks,standalone?1:0);
    assert.equal(await p.locator('#pwaMatchAlertsPrompt[open]').count(),0,'onboarding overlaps disclaimer');
    await dismiss(p);
    if(standalone){
     await visible(p,'#pwaMatchAlertsPrompt');
     await p.locator('#pwaMatchAlertsPrompt [data-action="snooze"]').click();
     assert.ok(await p.evaluate(()=>Number(localStorage.getItem('utd-match-alerts-prompt-snoozed-until'))>Date.now()));
     await p.reload({waitUntil:'domcontentloaded',timeout:45000});
     await dismiss(p);
     await p.waitForTimeout(2200);
     assert.equal(await p.evaluate(()=>window.__onboardingChecks),0);
     assert.equal(await p.locator('#pwaMatchAlertsPrompt[open]').count(),0);
    }else assert.equal(await p.locator('#pwaMatchAlertsPrompt').count(),0);
    assert.deepEqual(faults,[]);
   }finally{await ctx.close()}
  }
 });
 if(base.hostname==='127.0.0.1')await run('accessibility overlay batching preserves inert and focus',async()=>{
  const ctx=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage(),faults=[];
  p.on('pageerror',e=>faults.push(e.message));
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await dismiss(p);
   await p.evaluate(()=>{
    const fixture=document.createElement('section');fixture.id='a11yFixture';
    fixture.innerHTML='<button id="a11yTrigger">Open</button><div id="a11yBackground"><button>Background</button></div><div class="modal-overlay" id="a11yTestOne" style="display:none"><div class="modal-content"><h2>First</h2><button autofocus>First action</button></div></div><div class="modal-overlay" id="a11yTestTwo" style="display:none"><div class="modal-content"><h2>Second</h2><button autofocus>Second action</button></div></div>';
    document.body.appendChild(fixture);window.A11y.refresh();
    document.getElementById('a11yTrigger').focus();
    document.getElementById('a11yTestOne').style.display='flex';
   });
   await p.waitForFunction(()=>document.querySelector('#a11yTestOne').contains(document.activeElement)&&document.getElementById('a11yBackground').inert);
   await p.evaluate(()=>{
    const bg=document.getElementById('a11yBackground');
    window.__inertWrites=0;
    new MutationObserver(r=>window.__inertWrites+=r.length).observe(bg,{attributes:true,attributeFilter:['inert','data-a11y-inert']});
    document.getElementById('a11yTestTwo').style.display='flex';
   });
   await p.waitForFunction(()=>document.querySelector('#a11yTestTwo').contains(document.activeElement));
   assert.equal(await p.evaluate(()=>window.__inertWrites),0,'unchanged background inert was rewritten');
   await p.evaluate(()=>document.getElementById('a11yTestTwo').style.display='none');
   await p.waitForFunction(()=>document.getElementById('a11yTestTwo').inert&&document.getElementById('a11yBackground').inert&&!document.getElementById('a11yTestOne').inert);
   await p.evaluate(()=>document.getElementById('a11yTestOne').style.display='none');
   await p.waitForFunction(()=>document.activeElement.id==='a11yTrigger'&&!document.getElementById('a11yBackground').inert);
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });
 await run('automatic notices wait, preserve order and acknowledge once',async()=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
  await blockAnalytics(ctx);
  const p=await ctx.newPage();
  const faults=[];
  p.on('pageerror',e=>faults.push(e.message));
  await p.addInitScript(()=>localStorage.setItem('nrfa-pwa-visit-count','2'));
  await withoutPublicNews(p);
  // Isolate the classic notices, with one registered match for any test date.
  await p.route(/\/app\.js(?:\?|$)/,async route=>{
   const res=await route.fetch(),src=await res.text();
    const expiry=/\bconst\s+NEWS_POPUP_EXPIRES_AT\s*=\s*[^;]+;/;
    const matches=/\bfunction\s+collectTodayMatches\s*\(\s*\)\s*\{/;
    assert.match(src,expiry,'news expiry fixture target missing');
    assert.match(src,matches,'matchday fixture target missing');
    const edited=src.replace(expiry,'const NEWS_POPUP_EXPIRES_AT = Date.now()+86400000;')
     .replace(matches, "function collectTodayMatches() { return [{m:{homeEn:'Chizumulu United FC',homeKo:'치주물루',awayEn:'Mafu Stars FC',awayKo:'마푸',kickoffTime:'15:00'},ms:Date.now(),pos:19}];");
    assert.notEqual(edited,src);
   await route.fulfill({response:res,body:edited});
  });
  try{
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await visible(p,'#disclaimerModal');
   // The install delay is allowed to expire without dismissing the first modal.
   await p.waitForTimeout(15500);
   for(const id of ['newsPopupModal','matchdayPopupModal','pwaInstallBanner'])assert.ok(!await p.locator('#'+id).isVisible(),id+' overlapped disclaimer');
   await p.locator('#disclaimerModal .dc-confirm').click();
   await visible(p,'#newsPopupModal');
   assert.ok(!await p.locator('#disclaimerModal').isVisible());
   assert.ok(!await p.locator('#matchdayPopupModal').isVisible());
   await p.locator('#newsPopupModal .news-popup-close-x').click();
   await visible(p,'#matchdayPopupModal');
   assert.ok(!await p.locator('#newsPopupModal').isVisible());
   assert.ok(!await p.locator('#pwaInstallBanner').isVisible());
   // Open a visitor-requested dialog before the next automatic notice.
   await p.evaluate(()=>{closeMatchdayPopup();openIosGuideModal()});
   await visible(p,'#iosGuideModal');
   await p.waitForTimeout(700);
   assert.ok(!await p.locator('#pwaInstallBanner').isVisible());
   await p.evaluate(()=>closeIosGuideModal());
   await visible(p,'#pwaInstallBanner');
   await p.locator('#pwaInstallBanner .pwa-install-banner-close').click();
   await p.reload({waitUntil:'domcontentloaded',timeout:45000});
   await visible(p,'#disclaimerModal');
   await p.locator('#disclaimerModal .dc-confirm').click();
   await p.waitForTimeout(800);
   assert.ok(!await p.locator('#newsPopupModal').isVisible());
   assert.ok(!await p.locator('#matchdayPopupModal').isVisible());
   assert.ok(!await p.locator('#pwaInstallBanner').isVisible());
   assert.deepEqual(faults,[]);
  }finally{await ctx.close()}
 });
 // Exercise the disabled desktop path in an isolated browser, including when the real Pages artifact is active.
 await run('desktop report standalone with public news disabled',async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
  await blockAnalytics(ctx);
  try{
   const p=await ctx.newPage();
   await withoutPublicNews(p);
   await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
   await filled(p,'#mainMiniTableBody');await dismiss(p);
   assert.notEqual(await p.evaluate(()=>window.UTD_CHITEKO_PUBLIC_FEED_ENABLED),true);
   await navigate(p,'report',false);
   await filled(p,'#reportViewContent');await visible(p,'#reportView .report-grid');
   await filled(p,'#reportView .report-card-result');await filled(p,'#reportView .report-card-prediction');
   await analyticsScreen(p,'report');
  }finally{await ctx.close();}
 });
 for(const width of [390,1440]){
  await run('Friendly detail actual click '+width,async()=>{
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<720,hasTouch:width<720,serviceWorkers:'block',reducedMotion:'reduce',locale:'ko-KR'});
   await blockAnalytics(ctx);
   try{
    const p=await ctx.newPage();
    p.on('console',msg=>{if(/Friendly full match detail|Friendly previous meetings|Friendly lineup rendering/.test(msg.text()))console.log('Friendly renderer diagnostic: '+msg.text());});
    p.on('pageerror',err=>console.log('Friendly browser exception: '+err.message));
    await p.goto(base.href,{waitUntil:'domcontentloaded',timeout:45000});
    await filled(p,'#mainMiniTableBody');await dismiss(p);
    await p.evaluate(()=>{goToTeamInfo('Chizumulu United FC');switchTeamInfoTab('results');});
    await visible(p,'#teamInfoResultsTab [data-comp="friendly"]');
    await clickPastNewsNotice(p,'#teamInfoResultsTab [data-comp="friendly"]');
    const button='#teamInfoResultsTab [data-cup-league-action="friendly-info"]';
    await visible(p,button);
    await clickPastNewsNotice(p,button);
    try { await visible(p,'#matchDetailModal .match-detail-left'); } catch(error) { console.log('Friendly modal DOM: '+await p.locator('#matchDetailBody').innerHTML().then(s=>s.slice(0,1400))); throw error; }
    const modal=p.locator('#matchDetailModal');
    const pitch=modal.locator('[data-lineup-mode="pitch"]');
    // Exercise the real late modal after the match details have rendered.
    if(base.hostname==='127.0.0.1')await showLateNewsNoticeFixture(p);
    await actPastNewsNotice(p,()=>pitch.click({timeout:5000}));
    assert.equal(await modal.locator('.pp-slot').count(),11);
    assert.match(await modal.locator('#matchDetailTitle').textContent(),/6\s*:\s*1/);
    assert.equal(await modal.locator('.match-goals-panel .mgp-row').count(),6);
    assert.match(await modal.locator('.match-goals-panel').textContent(),/PK/);
    assert.equal(await modal.locator('.linked-fixture-info').count(),0);
    await actPastNewsNotice(p,()=>modal.locator('[data-lineup-mode="list"]').click({timeout:5000}));
    await visible(p,'#matchDetailModal .lineup-cell');
    await actPastNewsNotice(p,()=>pitch.click({timeout:5000}));
    assert.equal(await modal.locator('.pp-slot').count(),11);
   }finally{await ctx.close();}
  });
 }
 const seoContext=await browser.newContext({serviceWorkers:'block'});
 await blockAnalytics(seoContext);
 try{
  await run('SEO analytics real landing page',async()=>{
   const page=await seoContext.newPage();
   await page.goto(new URL('matches/',base).href,{waitUntil:'domcontentloaded',timeout:45000});
   await analyticsScreen(page,'seo',{screen_tab:'matches',entry_type:'entry'});
   assert.equal((await analyticsEvents(page)).length,1);
   assert.equal(await page.evaluate(()=>(window.dataLayer||[]).filter(x=>x?.[0]==='config'&&x[1]==='G-N6GC687TZD').length),1);
  });
 }finally{await seoContext.close()}
 for(const path of ['matches/','league/','teams/','players/','cup/']){
  await run('SEO '+path,async()=>{
   const res=await fetch(new URL(path,base),{signal:AbortSignal.timeout(15000)});
   assert.ok(res.ok,'HTTP '+res.status);
   const html=await res.text();
   assert.match(html,/<h1>[^<]+<\/h1>/);
   assert.match(html,/<link rel="canonical"/);
  });
 }
 // Mixed PRs still run the full suite. Also check identifiable fixture edits
 // against the PR base, even when a test file changed alongside data.js.
 let fixturePlan=plan;
 if(requestedPlan&&plan.mode==='full'&&process.env.GITHUB_EVENT_NAME==='pull_request'){
  const sha=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')).pull_request.base.sha;
  assert.match(sha,/^[0-9a-f]{40}$/);
  const previous=execFileSync('git',['show',sha+':data.js'],{encoding:'utf8',maxBuffer:20*1024*1024});
  const current=readFileSync('data.js','utf8');
  if(previous!==current)fixturePlan=await classify(previous,current);
 }
 if(validScopedPlan(fixturePlan)&&fixturePlan.fixtures.length){
  await run('Smart Smoke changed fixtures actual PC/mobile summaries',()=>checkChangedFixtures({browser,base,plan:fixturePlan,blockAnalytics,dismiss,filled,visible}));
 }
 if(base.hostname==='127.0.0.1'&&(plan.mode==='full'||plan.scopes.includes('squad'))){
  await run('Player availability actual cards, table, profile and predicted XI',()=>checkPlayerAvailability({browser,base,plan,blockAnalytics,dismiss,filled,visible}));
 }
}finally{await browser.close();writeFileSync(join(out,'results.json'),JSON.stringify(results,null,2)+'\n');}
if(results.some(r=>!r.skipped&&!r.delegated&&!r.ok)||!results.some(r=>r.ok===true))process.exitCode=1;
console.log('Smart Smoke worker summary: '+JSON.stringify({worker:shardIndex+1,passed:results.filter(r=>r.ok===true).length,failed:results.filter(r=>r.ok===false).length,skipped:results.filter(r=>r.skipped).length,delegated:results.filter(r=>r.delegated).length}));

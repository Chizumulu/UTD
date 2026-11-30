import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFileSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
import {readSiteFile} from '../automation/chiteko-news/site-source.mjs';
import {snapshot} from '../automation/chiteko-news/engine.mjs';
import {emptyLedger,reconcile} from '../automation/chiteko-news/ledger.mjs';
import {projectNews} from '../automation/chiteko-news/popup-projection.mjs';
const root=process.cwd(),out=process.env.NEWS_OUTPUT||'news-popup-results';mkdirSync(out,{recursive:true});
const actual=readSiteFile(),A='2026-11-30T08:00:00.000Z',B='2026-11-30T09:00:00.000Z';
const old=structuredClone(actual);let removed=0;
for(const matches of Object.values(old.roundsData))for(const f of matches){if(removed<6&&f.homeScore!=null&&f.awayScore!=null&&!f.postponed){delete f.homeScore;delete f.awayScore;removed++;}}
for(const matches of Object.values(old.roundsData))for(const f of matches){if(f.fixtureId==='utd-2026.chizumulu-united-fc.chihame-all-stars-fc'){delete f.homeScore;delete f.awayScore;}}
delete old.matchHighlights.round1;
const s1=snapshot(old,{observedAt:A}),s2=snapshot(actual,{previous:s1,observedAt:B});
const p=reconcile(emptyLedger(),s1,{acceptedAt:A,teams:actual.leagueData,sourceComplete:true});
const ledger=reconcile(p,s2,{acceptedAt:B,teams:actual.leagueData,sourceComplete:true});
const projection=projectNews(ledger,{now:B,teams:actual.leagueData,limit:8});
assert.ok(projection.articles.length>=4);assert.ok(projection.articles.some(a=>a.competition==='video'));assert.ok(projection.articles.some(a=>a.club));assert.ok(projection.articles.some(a=>!a.club));
const fixture=JSON.stringify(projection).replace(/</g,'\\u003c');
const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>News preview test</title></head><body><button id="open">Open news</button><div class="modal-overlay" id="existing" style="display:none">Existing notice</div><script type="module">import {createChitekoNewsPopup} from "./chiteko-news-popup.js";window.props='+fixture+';window.news=createChitekoNewsPopup({...window.props,preview:true});document.querySelector("#open").onclick=()=>window.news.open();</script></body></html>';
const mime={'.html':'text/html; charset=utf-8','.json':'application/json','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const server=createServer((req,res)=>{try{const u=new URL(req.url,'http://localhost');if(u.pathname==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}const p=resolve(root,'.'+decodeURIComponent(u.pathname));if(!p.startsWith(root+sep)||!existsSync(p)){res.writeHead(404).end();return;}res.setHeader('Content-Type',mime[extname(p)]||'application/octet-stream');res.end(readFileSync(p));}catch{res.writeHead(500).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
const browser=await chromium.launch({headless:true});const results=[];
try{
 for(const width of [320,768,1024,1440,1920])for(const theme of ['light','dark'])for(const lang of ['ko','en']){
  const page=await browser.newPage({viewport:{width,height:width===320?720:900}});const faults=[];page.on('pageerror',e=>faults.push(e.message));
  // Deterministic thumbnail failure; do not depend on external YouTube availability.
  await page.route('https://i.ytimg.com/**',r=>r.abort());
  await page.goto(url);await page.waitForFunction(()=>!!window.news);await page.evaluate(({theme,lang})=>{document.documentElement.dataset.theme=theme;window.news.setLanguage(lang);},{theme,lang});
  await page.locator('#open').click();const d=page.locator('.ctn-dialog');await d.waitFor({state:'visible'});
  const b=await d.boundingBox();assert.ok(b.width<=width*.9+1);assert.ok(b.height<=page.viewportSize().height*.9+1);
  assert.equal(await d.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  assert.equal(await d.locator('.ctn-content').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  assert.equal(await d.getAttribute('lang'),lang);assert.equal(await d.locator('.ctn-priority').count(),projection.articles.length);assert.equal(await d.locator('.ctn-story').count(),projection.articles.length);
  assert.ok(await d.locator('.ctn-crest').count()>0);
  await page.waitForFunction(()=>[...document.querySelectorAll('.ctn-crest')].some(i=>i.complete&&i.naturalWidth>0));
  assert.equal(await d.locator('time').first().evaluate(e=>getComputedStyle(e.parentElement).fontSize),'11px');
  assert.match(await d.locator('time').first().innerText(),lang==='ko'?/KST/:/CAT/);
  const colors=await d.evaluate(e=>({bg:getComputedStyle(e).backgroundColor,text:getComputedStyle(e).color}));assert.equal(colors.bg,theme==='dark'?'rgb(20, 24, 33)':'rgb(243, 245, 248)');
  if([320,1440,1920].includes(width))await page.screenshot({path:out+'/'+width+'-'+theme+'-'+lang+'.png'});
  await d.locator('.ctn-read').first().click();assert.ok(await d.locator('.ctn-detail').isVisible());assert.ok(await d.locator('.ctn-paragraph').count()>0);
  await d.locator('.ctn-back').click();await d.locator('.ctn-all').click();assert.equal(await d.locator('.ctn-story').count(),projection.archive.length);
  await page.keyboard.press('Escape');assert.equal(await d.isVisible(),false);assert.equal(await page.evaluate(()=>document.activeElement.id),'open');
  await page.evaluate(()=>document.querySelector('#existing').style.display='block');assert.equal(await page.evaluate(()=>window.news.open()),false);
  await page.evaluate(()=>{document.querySelector('#existing').style.display='none';window.news.setArticles([]);});await page.locator('#open').click();assert.ok(await d.locator('.ctn-empty').isVisible());await d.locator('.ctn-close').click();
  assert.deepEqual(faults,[]);results.push({width,theme,lang,ok:true});await page.close();
 }
 // Injection, metadata edit, thumbnail success and external callback (no invented hub route).
 const page=await browser.newPage({viewport:{width:1440,height:900}});await page.route('https://i.ytimg.com/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="blue"/></svg>'}));await page.goto(url);await page.waitForFunction(()=>!!window.news);
 await page.evaluate(()=>{const a=structuredClone(window.props.articles.find(a=>a.competition==='video'));a.ko.title='<img src=x onerror=alert(1)>';a.updatedAt='2026-11-30T09:15:00.000Z';window.news.setArticles([a]);});await page.locator('#open').click();assert.match(await page.locator('.ctn-story-title').innerText(),/<img/);assert.equal(await page.locator('.ctn-story-title img').count(),0);assert.equal(await page.locator('time').count(),2);await page.waitForFunction(()=>!!document.querySelector('.ctn-thumb-ready'));await page.locator('.ctn-read').click();assert.match(await page.locator('.ctn-watch').getAttribute('href'),/^https:\/\/www.youtube.com\/watch\?v=/);await page.close();
 results.push({injection:true,thumbnail:true,videoLink:true});
 for(const lang of ['ko','en']){
  const p=await browser.newPage({viewport:{width:1440,height:900}});await p.goto(url);await p.waitForFunction(()=>!!window.news);
  await p.evaluate(async lang=>{window.news.destroy();const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');const matches=[{homeEn:'Chizumulu United FC',homeKo:'치주물루',awayEn:'Mafu Stars FC',awayKo:'마푸',labelKo:'리그 · 17주차',labelEn:'League · Week 17',homeCrest:window.props.crestByTeam['Chizumulu United FC'],awayCrest:window.props.crestByTeam['Mafu Stars FC'],club:true,timeKo:'22:00 KST (15:00 CAT)',timeEn:'15:00 CAT',score:[3,0],forfeit:true},{homeEn:'A FC',awayEn:'B FC',labelKo:'FA컵',labelEn:'FA Cup',timeKo:'시간 미정',timeEn:'Time TBD',winnerSide:'away'}];window.news=createChitekoNewsPopup({...window.props,language:lang,matchday:{date:'2026-11-30',matches},onClose:e=>window.ctnCloseResult=e});},lang);
  await p.locator('#open').click();const d=p.locator('.ctn-dialog');await d.waitFor({state:'visible'});assert.equal(await d.locator('.ctn-matchday-card').count(),2);assert.ok(await d.locator('.ctn-story').count()>0);assert.match(await d.locator('.ctn-matchday').innerText(),lang==='ko'?/몰수/:/Forfeit/);assert.match(await d.locator('.ctn-matchday').innerText(),lang==='ko'?/원정 승리/:/Away win/);assert.equal(await d.locator('.ctn-matchday-score').last().innerText(),lang==='ko'?'승패 확인':'Winner confirmed');await d.locator('.ctn-read').first().click();assert.equal(await d.locator('.ctn-matchday').count(),0);await d.locator('.ctn-back').click();assert.equal(await d.locator('.ctn-matchday-card').count(),2);await p.keyboard.press('Escape');await p.waitForFunction(()=>!!window.ctnCloseResult);assert.deepEqual(await p.evaluate(()=>window.ctnCloseResult),{news:true,matchday:true});await p.close();results.push({combined:true,lang});
 }
 const g=await browser.newPage();await g.goto(url);await g.waitForFunction(()=>!!window.news);
 await g.evaluate(async()=>{window.news.destroy();const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');window.news=createChitekoNewsPopup({...window.props,canOpen:()=>false});});assert.equal(await g.evaluate(()=>window.news.open()),false);
 await g.evaluate(async()=>{window.news.destroy();const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');window.news=createChitekoNewsPopup({articles:[],archive:[],matchday:{date:'2026-11-30',matches:[]}});});assert.equal(await g.evaluate(()=>window.news.open()),false);await g.close();results.push({gate:true,empty:true});
 const cb=await browser.newPage();await cb.goto(url);await cb.waitForFunction(()=>!!window.news);await cb.evaluate(async()=>{window.news.destroy();const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');window.news=createChitekoNewsPopup({...window.props,onNavigate:e=>{window.nav=e;return true;}});});await cb.locator('#open').click();await cb.locator('.ctn-all').click();assert.deepEqual(await cb.evaluate(()=>window.nav),{type:'all',id:undefined});assert.equal(await cb.locator('.ctn-dialog').isVisible(),false);await cb.close();results.push({navigation:true});

 // Exercise the real app and its router, using only an explicitly injected preview feed.
 const appURL=process.env.CHITEKO_APP_URL||url+'index.html';
 const appOrigin=new URL(appURL).origin;
 const date='2026-12-01';
 const newsKey='nrfa-chiteko-news-seen-v1';
 const appPreview={...projection,revision:'browser-preview-3j',preview:true};
 const hubSelector='#chitekoNewsView';
 async function appPage(options={}){
  const {feed=appPreview,notice=false,width=1440,language='ko',theme='light',setup}=options;
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',
   reducedMotion:'reduce',isMobile:width<600,hasTouch:width<600});
  await context.route('**/*',route=>new URL(route.request().url()).origin===appOrigin?route.continue():route.abort());
  await context.addInitScript(({feed,notice,newsKey,date,theme})=>{
   if(feed)window.UTD_CHITEKO_NEWS_FEED=feed;
   localStorage.setItem('nrfa-disclaimer-hide-until',String(Number.MAX_SAFE_INTEGER));
   localStorage.setItem('nrfa-news-popup-chizumulu-mafu-1127-hide-until',String(Number.MAX_SAFE_INTEGER));
   localStorage.setItem('nrfa-matchday-popup-hide-date',date);
   localStorage.setItem('nyPromptDismissedAt',String(Date.now()));
   localStorage.setItem('nrfa-theme',theme);
   if(feed&&!notice)localStorage.setItem(newsKey,feed.revision);
  },{feed,notice,newsKey,date,theme});
  const page=await context.newPage(),faults=[],requests=[];
  page.on('pageerror',error=>faults.push(error.message));
  page.on('request',request=>{if(/chiteko-news-/.test(request.url()))requests.push(request.url());});
  await page.clock.setFixedTime(new Date(date+'T10:00:00.000Z'));
  if(setup)await setup(page);
  const current=new URL(appURL);
  if(language!=='ko')current.searchParams.set('lang',language);
  await page.goto(current.href+(options.hash||''));
  await page.waitForFunction(()=>typeof window.openReportOrChitekoNews==='function');
  return {page,context,faults,requests,hub:page.locator(hubSelector)};
 }
 async function reportVisible(page){
  await page.locator('#reportView .report-grid').first().waitFor();
  assert.equal(new URL(page.url()).hash,'#/report');
 }
 async function reportLabel(page){return page.locator('#viewReportBtn').getAttribute('data-en');}
 async function focusClass(page,name){await page.waitForFunction(n=>document.activeElement?.classList.contains(n),name);}
 async function finish(s,name){
  assert.deepEqual(s.faults,[],name);
  results.push({app:name});
  await s.context.close();
 }
 {
  const s=await appPage({feed:null});
  assert.equal(await reportLabel(s.page),'Weekly Report');
  assert.equal(await s.hub.isVisible(),false);
  await s.page.locator('#viewReportBtn').click();
  await reportVisible(s.page);
  await s.page.goBack();
  await s.page.locator('#rankView').waitFor();
  await s.page.goForward();
  await reportVisible(s.page);
  assert.deepEqual(s.requests,[]);
  await finish(s,'desktop legacy report and history without a provider');
 }
 for(const [width,theme,language] of [[1024,'light','ko'],[1440,'dark','en'],[1920,'light','en']]){
  const s=await appPage({width,theme,language});
  const {page,hub}=s;
  assert.equal(await reportLabel(page),'Chiteko News');
  assert.deepEqual(s.requests,[]);
  await page.locator('#viewReportBtn').click();
  await hub.waitFor();
  assert.equal(new URL(page.url()).hash,'#/news');
  await focusClass(page,'ctn-content-title');
  assert.equal(await hub.getAttribute('lang'),language);
  assert.equal(await hub.locator('.ctn-hero').count(),1);
  assert.equal(await hub.locator('.ctn-matchday').count(),1);
  assert.equal(await hub.locator('.ctn-story').count(),projection.articles.length);
  assert.ok(await hub.locator('.ctn-crest').count()>0);
  await page.waitForFunction(()=>[...document.querySelectorAll('#chitekoNewsView .ctn-crest')].some(i=>i.complete&&i.naturalWidth>0));
  assert.equal(await hub.evaluate(e=>getComputedStyle(e).getPropertyValue('--ctn-bg').trim()),theme==='dark'?'#141821':'#f3f5f8');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true);
  assert.match(await hub.locator('time').first().innerText(),language==='ko'?/입력 .*KST/:/Accepted .*CAT/);
  await page.screenshot({path:out+'/hub-'+width+'-'+theme+'-'+language+'.png'});
  const video=hub.locator('[data-category="video"]');
  await video.click();
  assert.equal(await video.getAttribute('aria-pressed'),'true');
  assert.equal(await hub.locator('.ctn-story').count(),projection.articles.filter(a=>a.competition==='video').length);
  const opener=hub.locator('.ctn-read').first();
  await opener.click();
  await focusClass(page,'ctn-detail-title');
  assert.match(await hub.locator('.ctn-watch').getAttribute('href'),/^https:\/\/www.youtube.com\/watch\?v=/);
  await hub.locator('.ctn-back').click();
  await focusClass(page,'ctn-read');
  assert.equal(await video.getAttribute('aria-pressed'),'true');
  await hub.locator('[data-category="mmbelwaCup"]').click();
  await hub.locator('.ctn-empty[role="status"]').waitFor();
  assert.equal(await hub.locator('.ctn-story').count(),0);
  if(width===1440){
   await page.locator('#langBtn').click();
   assert.equal(await hub.getAttribute('lang'),'ko');
   assert.equal(await hub.locator('h1').innerText(),'치테코 뉴스');
  }
  await hub.locator('.ctn-hub-report').click();
  await reportVisible(page);
  assert.equal(await hub.isVisible(),false);
  await page.goBack();
  await hub.waitFor();
  await page.goForward();
  await reportVisible(page);
  await finish(s,'desktop hub, filters, detail focus and report '+width+' '+language);
 }
 for(const operation of ['article','list','unavailable']){
  const s=await appPage({notice:true,setup:operation==='unavailable'
   ?page=>page.route('**/chiteko-news-hub.js*',route=>route.abort()):undefined});
  const popup=s.page.locator('.ctn-dialog');
  await popup.waitFor({state:'visible'});
  const title=await popup.locator('.ctn-story-title').first().innerText();
  await popup.locator(operation==='article'?'.ctn-read':'.ctn-all').first().click();
  if(operation==='unavailable'){
   await popup.locator('.ctn-content-title').filter({hasText:'전체 뉴스'}).waitFor();
   assert.equal(await s.hub.isVisible(),false);
  }else{
   await s.hub.waitFor();
   await popup.waitFor({state:'hidden'});
   assert.equal(new URL(s.page.url()).hash,'#/news');
   if(operation==='article'){
    assert.equal(await s.hub.locator('.ctn-detail-title').innerText(),title);
    await focusClass(s.page,'ctn-detail-title');
    await s.hub.locator('.ctn-back').click();
    await focusClass(s.page,'ctn-read');
   }else{
    assert.equal(await s.hub.locator('.ctn-detail').count(),0);
    await focusClass(s.page,'ctn-content-title');
   }
  }
  assert.equal(await s.page.evaluate(key=>localStorage.getItem(key),newsKey),null);
  await finish(s,'popup handoff '+operation);
 }
 {
  let release,intercept;
  const waiting=new Promise(resolve=>{intercept=resolve;});
  const delay=new Promise(resolve=>{release=resolve;});
  const s=await appPage({setup:page=>page.route('**/chiteko-news-popup.css?v=*',async route=>{
   intercept();await delay;await route.continue();
  })});
  await s.page.locator('#viewReportBtn').click();
  await waiting;
  assert.equal(await s.hub.isVisible(),false);
  await s.page.locator('#viewLeagueRankBtn').click();
  await s.page.locator('#leagueRankView').waitFor();
  release();
  assert.equal(await s.hub.isVisible(),false);
  await s.page.locator('#viewReportBtn').click();
  await s.hub.waitFor();
  await s.page.locator('#viewLeagueRankBtn').click();
  await s.page.locator('#leagueRankView').waitFor();
  assert.equal(await s.hub.isVisible(),false);
  await finish(s,'slow stylesheet, competing navigation and revisit');
 }
 {
  const s=await appPage({hash:'#/news',setup:page=>page.route('**/chiteko-news-popup.css?v=*',route=>route.abort())});
  await reportVisible(s.page);
  assert.equal(await s.hub.isVisible(),false);
  await s.page.unroute('**/chiteko-news-popup.css?v=*');
  await s.page.locator('#viewReportBtn').click();
  await s.hub.waitFor();
  await finish(s,'failed stylesheet falls back to existing report and can be retried');
 }
 {
  const s=await appPage({width:390,hash:'#/news'});
  await reportVisible(s.page);
  assert.equal(await s.hub.isVisible(),false);
  await s.page.locator('#mTabbar [data-view="more"]').click();
  await s.page.locator('#moreSheetModal [data-view="report"]').click();
  await reportVisible(s.page);
  assert.deepEqual(s.requests,[]);
  await finish(s,'mobile report route and More menu');
 }
 {
  const unsafe='<img src=x onerror=alert(1)>';
  const [first,second]=projection.articles;
  const firstPublishedAt='2026-11-30T10:30:00.000Z';
  const publicStory={...first,acceptedAt:first.publishedAt,firstPublishedAt,ko:{...first.ko,title:unsafe}};
  delete publicStory.publishedAt;
  const acceptedStory={...second,acceptedAt:second.publishedAt,firstPublishedAt:null};
  delete acceptedStory.publishedAt;
  const feed={...appPreview,preview:false,articles:[publicStory,acceptedStory],archive:[]};
  const s=await appPage({feed,hash:'#/news'});
  await s.hub.waitFor();
  assert.equal(await s.hub.locator('.ctn-story-title').first().innerText(),unsafe);
  assert.equal(await s.hub.locator('.ctn-story-title img').count(),0);
  assert.equal(await s.hub.locator('time').first().getAttribute('datetime'),firstPublishedAt);
  assert.match(await s.hub.locator('time').first().innerText(),/공개 확인/);
  assert.match(await s.hub.locator('time').last().innerText(),/입력/);
  await s.page.setViewportSize({width:768,height:900});
  await reportVisible(s.page);
  await finish(s,'approved timestamp shape, plain text and desktop breakpoint');
 }
 {
  const s=await appPage({feed:{...appPreview,articles:[]},hash:'#/news'});
  await s.hub.locator('.ctn-empty[role="status"]').waitFor();
  assert.equal(await s.hub.locator('.ctn-story').count(),0);
  await s.hub.locator('.ctn-hub-report').click();
  await reportVisible(s.page);
  await finish(s,'empty feed with working report');
 }
 {
  const s=await appPage({language:'ny',hash:'#/news'});
  await s.hub.waitFor();
  assert.equal(await s.hub.getAttribute('lang'),'en');
  await s.hub.locator('.ctn-hub-report').click();
  await reportVisible(s.page);
  assert.equal(new URL(s.page.url()).searchParams.get('lang'),'ny');
  await finish(s,'Chichewa route keeps the existing report and uses English news copy');
 }
}finally{writeFileSync(out+'/report.json',JSON.stringify({results,actualPreviewCount:projection.articles.length},null,2));await browser.close();await new Promise(r=>server.close(r));}
console.log('Chiteko popup and hub browser checks: '+results.length);

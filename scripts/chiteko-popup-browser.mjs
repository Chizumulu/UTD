import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFileSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
import {readSiteFile} from '../automation/chiteko-news/site-source.mjs';
import {snapshot} from '../automation/chiteko-news/engine.mjs';
import {emptyLedger,reconcile} from '../automation/chiteko-news/ledger.mjs';
import {projectNews} from '../automation/chiteko-news/popup-projection.mjs';
const root=resolve(process.env.CHITEKO_ASSET_ROOT||process.cwd()),out=process.env.NEWS_OUTPUT||'news-popup-results';mkdirSync(out,{recursive:true});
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
 for(const width of [320,360,390,412,430,768,1024,1440,1920])for(const theme of ['light','dark'])for(const lang of ['ko','en']){
  const page=await browser.newPage({viewport:{width,height:width===320?720:900}});const faults=[];page.on('pageerror',e=>faults.push(e.message));
  // Deterministic thumbnail failure; do not depend on external YouTube availability.
  await page.route('https://i.ytimg.com/**',r=>r.abort());
  await page.goto(url);await page.waitForFunction(()=>!!window.news);await page.evaluate(({theme,lang})=>{document.documentElement.dataset.theme=theme;window.news.setLanguage(lang);},{theme,lang});
  await page.locator('#open').click();const d=page.locator('.ctn-dialog');await d.waitFor({state:'visible'});
  const b=await d.boundingBox(),sheet=width<=600;
  assert.ok(b.height<=page.viewportSize().height*.9+1);
  if(sheet){
   assert.ok(Math.abs(b.width-width)<=1);
   await page.waitForFunction(()=>Math.abs(document.querySelector('.ctn-dialog').getBoundingClientRect().bottom-innerHeight)<=1);
   assert.equal(await d.locator('.ctn-sheet-handle').isVisible(),true);
   assert.equal(await d.locator('.ctn-popup-mobile-meta:visible').count(),await d.locator('.ctn-popup-story:not(.ctn-video-story)').count());
   const titles=await d.locator('.ctn-popup-story:not(.ctn-video-story) .ctn-popup-title-text').evaluateAll(rows=>rows.map(row=>getComputedStyle(row).webkitLineClamp));
   assert.ok(titles.every(lines=>lines==='2'));
   assert.equal(await d.locator('.ctn-popup-crests:visible,.ctn-popup-story:not(.ctn-video-story) .ctn-tags:visible').count(),0);
  }else{
   assert.ok(b.width<=width*.9+1);
   assert.equal(await d.locator('.ctn-sheet-handle').isVisible(),false);
   assert.equal(await d.locator('.ctn-popup-mobile-meta:visible').count(),0);
  }
  assert.equal(await d.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  assert.equal(await d.locator('.ctn-content').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  assert.equal(await d.getAttribute('lang'),lang);assert.equal(await d.locator('.ctn-priority').count(),projection.articles.length);assert.equal(await d.locator('.ctn-story').count(),projection.articles.length);
  assert.ok(await d.locator('.ctn-crest').count()>0);
  if(!sheet)await page.waitForFunction(()=>[...document.querySelectorAll('.ctn-crest')].some(i=>i.complete&&i.naturalWidth>0));
  assert.equal(await d.locator('.ctn-popup-story:not(.ctn-video-story) :is(.ctn-visual,.ctn-subtitle,.ctn-meta,.ctn-excerpt)').count(),0);
   assert.equal(await d.locator('.ctn-popup-story.ctn-video-story .ctn-video-visual').count(),await d.locator('.ctn-popup-story.ctn-video-story').count());
   assert.equal(await d.locator('iframe').count(),0);
  assert.ok(await d.locator('.ctn-popup-crests .ctn-crest').first().evaluate(e=>e.getBoundingClientRect().width<=28));
  assert.equal(await d.locator('.ctn-popup-leads .ctn-story').count(),3);
   assert.equal(await d.locator('.ctn-popup-desktop-time:visible').count(),width>=961?await d.locator('.ctn-popup-leads .ctn-story:not(.ctn-video-story)').count():0);
   if(width>=961){
    const geometry=await d.locator('.ctn-popup-leads').evaluate(el=>{
     const [lead,second,third]=[...el.children].map(e=>e.getBoundingClientRect());
     const media=el.firstElementChild.querySelector('.ctn-video-visual')?.getBoundingClientRect();
     return {stacked:second.left>lead.left&&Math.abs(second.left-third.left)<1&&third.top>=second.bottom-1,
      aligned:Math.abs(lead.top-second.top)<1&&Math.abs(lead.bottom-third.bottom)<1,
      media:!media||media.height<=211};
    });
    assert.deepEqual(geometry,{stacked:true,aligned:true,media:true});
   }
  assert.equal(await d.getByRole('button',{name:lang==='ko'?'자세히 보기':'Read more',exact:true}).count(),0);
  assert.equal(await d.locator('.ctn-story-title button').count(),projection.articles.length);
  const colors=await d.evaluate(e=>({bg:getComputedStyle(e).backgroundColor,text:getComputedStyle(e).color}));assert.equal(colors.bg,theme==='dark'?'rgb(20, 24, 33)':'rgb(243, 245, 248)');
  if([320,1440,1920].includes(width))await page.screenshot({path:out+'/'+width+'-'+theme+'-'+lang+'.png'});
  const headline=d.locator('.ctn-story-title button').first();
  await headline.focus();await page.keyboard.press('Enter');assert.ok(await d.locator('.ctn-detail').isVisible());assert.ok(await d.locator('.ctn-paragraph').count()>0);
  assert.equal(await d.locator('time').first().evaluate(e=>getComputedStyle(e.parentElement).fontSize),'11px');
  assert.match(await d.locator('time').first().innerText(),lang==='ko'?/KST/:/CAT/);
  await d.locator('.ctn-back').click();await d.locator('.ctn-all').click();assert.equal(await d.locator('.ctn-story').count(),Math.min(20,new Set([...projection.articles,...projection.archive].map(a=>a.id)).size));
  await page.keyboard.press('Escape');assert.equal(await d.isVisible(),false);assert.equal(await page.evaluate(()=>document.activeElement.id),'open');
  await page.evaluate(()=>document.querySelector('#existing').style.display='block');assert.equal(await page.evaluate(()=>window.news.open()),false);
  await page.evaluate(()=>{document.querySelector('#existing').style.display='none';window.news.setArticles([]);});await page.locator('#open').click();assert.ok(await d.locator('.ctn-empty').isVisible());await d.locator('.ctn-close').click();
  assert.deepEqual(faults,[]);results.push({width,theme,lang,ok:true});await page.close();
 }
 // Instagram article and canonical source links: no request before explicit click.
 for(const width of [390,1440])for(const lang of ['ko','en']){
  const page=await browser.newPage({viewport:{width,height:900}});let requests=0;
  await page.route('https://www.instagram.com/**',route=>{requests++;return route.fulfill({contentType:'text/html',body:'<p>Mock Instagram embed</p>'});});
  await page.goto(url);await page.waitForFunction(()=>!!window.news);
  await page.evaluate(lang=>{
   const base=window.props.articles[0];
   const post={...base,id:'instagram:123456',type:'instagram-brief',competition:'instagram',club:true,teams:[],figures:[],videoUploadedAt:null,
    ko:{title:'구단 SNS 훈련 소식',subtitle:'인스타그램',paragraphs:['공식 게시물 확인.']},
    en:{title:'Club training post',subtitle:'Instagram',paragraphs:['Official source post.']},
    links:[{kind:'instagram',url:'https://www.instagram.com/p/Abc123/'}]};
   window.news.setLanguage(lang);window.news.setArticles([post]);window.news.open();
  },lang);
  const d=page.locator('.ctn-dialog');
  await d.locator('.ctn-story-title button').click();
  assert.equal(await d.locator('.ctn-instagram-external').getAttribute('href'),'https://www.instagram.com/p/Abc123/');
  assert.equal(await d.locator('iframe').count(),0);assert.equal(requests,0);
  await d.locator('.ctn-instagram-toggle').click();
  const embed=d.locator('.ctn-instagram-embed');
  assert.equal(await embed.getAttribute('src'),'https://www.instagram.com/p/Abc123/embed/');
  assert.ok(await embed.evaluate(e=>e.getBoundingClientRect().width<=e.parentElement.clientWidth+1));
  assert.equal(await d.locator('.ctn-instagram-external').isVisible(),true);
  await d.locator('.ctn-instagram-toggle').click();assert.equal(await embed.count(),0);
  await page.close();
 }
 // Desktop approved layout: video lead, administrative result, postponed match.
 {
  const page=await browser.newPage({viewport:{width:1440,height:720}});
  await page.route('https://i.ytimg.com/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="blue"/></svg>'}));
  await page.goto(url);await page.waitForFunction(()=>!!window.news);
  const expected=await page.evaluate(()=>{
   const video=structuredClone(window.props.articles.find(a=>a.competition==='video'));
   const base=window.props.articles.find(a=>a.competition==='league');
   const result={...base,id:'popup-forfeit-demo',type:'result',competition:'league',teams:['Chizumulu United FC','Mafu Stars FC'],
    ko:{title:'치주물루, 마푸전 3-0 몰수승',subtitle:'NRFA 리그 원 · 2026-11-27 | 몰수 경기',paragraphs:['공식 결과는 3-0 몰수승이다.']},
    en:{title:'Chizumulu United awarded 3-0 forfeit win against Mafu Stars',subtitle:'NRFA League One · 2026-11-27 | Administrative result',paragraphs:['Administrative result.']}};
   const delayed={...base,id:'popup-delay-demo',type:'schedule',competition:'league',teams:['Mafu Stars FC','Chizumulu United FC'],
    ko:{title:'마푸·치주물루전 연기… 새 일정 미정',subtitle:'NRFA 리그 원 · 2026-12-06',paragraphs:['경기가 연기됐다.']},
    en:{title:'Mafu Stars vs Chizumulu United postponed',subtitle:'NRFA League One · 2026-12-06',paragraphs:['The fixture is marked as postponed.']}};
   window.news.setArticles([video,result,delayed]);window.desktopPopupFixture=[video,result,delayed];return [video,result,delayed].map(a=>a.ko.title);
  });
  await page.locator('#open').click();const d=page.locator('.ctn-dialog');
  await d.locator('.ctn-thumb-ready').waitFor();
  const leads=d.locator('.ctn-popup-leads');
  assert.deepEqual(await leads.locator('.ctn-popup-title-text').allTextContents(),expected);
  assert.equal(await leads.locator('[data-kind="forfeit"] strong').textContent(),'3 : 0');
  assert.equal(await leads.locator('[data-kind="postponed"] strong').textContent(),'연기');
  const placement=await leads.evaluate(el=>{
   const lead=el.firstElementChild,title=lead.querySelector('.ctn-story-title').getBoundingClientRect(),content=el.closest('.ctn-content').getBoundingClientRect();
   return {headlineVisible:title.bottom<=content.bottom+1,posterHeight:lead.querySelector('.ctn-video-visual').getBoundingClientRect().height};
  });
  assert.equal(placement.headlineVisible,true);assert.ok(placement.posterHeight<=211);
  await d.screenshot({path:out+'/desktop-popup-balanced-1440.png',animations:'disabled'});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await leads.locator('.ctn-popup-match-summary:visible,.ctn-popup-desktop-time:visible').count(),0);
  assert.equal(await d.locator('.ctn-popup-story').count(),3);
  await page.setViewportSize({width:1440,height:720});
  await page.evaluate(()=>window.news.setArticles(window.desktopPopupFixture.slice(0,2)));
  assert.equal(await leads.locator('.ctn-story').count(),2);
  assert.equal(await leads.locator('.ctn-story').last().evaluate(el=>getComputedStyle(el).alignSelf),'start');
  await page.evaluate(()=>window.news.setArticles(window.desktopPopupFixture.slice(0,1)));
  assert.equal(await leads.locator('.ctn-story').count(),1);
  assert.equal(await leads.locator('.ctn-story').first().evaluate(el=>getComputedStyle(el).gridColumnEnd),'-1');
  results.push({desktopPopupBalanced:true});await page.close();
 }
 // Injection, metadata edit, thumbnail success and external callback (no invented hub route).
 const page=await browser.newPage({viewport:{width:1440,height:900}});await page.route('https://i.ytimg.com/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="blue"/></svg>'}));await page.goto(url);await page.waitForFunction(()=>!!window.news);
 await page.evaluate(()=>{const a=structuredClone(window.props.articles.find(a=>a.competition==='video'));a.ko.title='<img src=x onerror=alert(1)>';a.updatedAt='2026-11-30T09:15:00.000Z';window.news.setArticles([a]);});await page.locator('#open').click();assert.match(await page.locator('.ctn-story-title').innerText(),/<img/);assert.equal(await page.locator('.ctn-story-title img').count(),0);assert.equal(await page.locator('.ctn-popup-story time').count(),2);await page.locator('.ctn-read').click();assert.equal(await page.locator('.ctn-detail time').count(),2);await page.waitForFunction(()=>!!document.querySelector('.ctn-thumb-ready'));assert.match(await page.locator('.ctn-watch').getAttribute('href'),/^https:\/\/www.youtube.com\/watch\?v=/);await page.close();
 results.push({injection:true,thumbnail:true,videoLink:true});
 for(const lang of ['ko','en']){
  const p=await browser.newPage({viewport:{width:1440,height:900}});await p.goto(url);await p.waitForFunction(()=>!!window.news);
  await p.evaluate(async lang=>{window.news.destroy();const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');const matches=[{homeEn:'Chizumulu United FC',homeKo:'치주물루',awayEn:'Mafu Stars FC',awayKo:'마푸',labelKo:'리그 · 17주차',labelEn:'League · Week 17',homeCrest:window.props.crestByTeam['Chizumulu United FC'],awayCrest:window.props.crestByTeam['Mafu Stars FC'],club:true,timeKo:'22:00 KST (15:00 CAT)',timeEn:'15:00 CAT',score:[3,0],forfeit:true},{homeEn:'A FC',awayEn:'B FC',labelKo:'FA컵',labelEn:'FA Cup',timeKo:'시간 미정',timeEn:'Time TBD',winnerSide:'away'}];window.news=createChitekoNewsPopup({...window.props,language:lang,matchday:{date:'2026-11-30',matches},onClose:e=>window.ctnCloseResult=e});},lang);
  await p.locator('#open').click();const d=p.locator('.ctn-dialog');await d.waitFor({state:'visible'});assert.equal(await d.locator('.ctn-matchday-card').count(),2);assert.ok(await d.locator('.ctn-story').count()>0);assert.match(await d.locator('.ctn-matchday').innerText(),lang==='ko'?/몰수/:/Forfeit/);assert.match(await d.locator('.ctn-matchday').innerText(),lang==='ko'?/원정 승리/:/Away win/);assert.equal(await d.locator('.ctn-matchday-score').last().innerText(),lang==='ko'?'승패 확인':'Winner confirmed');await d.locator('.ctn-read').first().click();assert.equal(await d.locator('.ctn-matchday').count(),0);await d.locator('.ctn-back').click();assert.equal(await d.locator('.ctn-matchday-card').count(),2);await p.keyboard.press('Escape');await p.waitForFunction(()=>!!window.ctnCloseResult);assert.deepEqual(await p.evaluate(()=>window.ctnCloseResult),{news:true,matchday:true});await p.close();results.push({combined:true,lang});
 }
 {
  const mobile=await browser.newPage({viewport:{width:320,height:720}});
  await mobile.goto(url);await mobile.waitForFunction(()=>!!window.news);
  await mobile.evaluate(async()=>{
   window.news.destroy();
   const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');
   document.documentElement.dataset.theme='dark';
   const result={homeEn:'Raiply FC',homeKo:'라이플리',awayEn:'Jenda United FC',awayKo:'젠다',labelKo:'19주차',labelEn:'Week 19',score:[2,1]};
   const club={...result,homeEn:'Chizumulu United FC',homeKo:'치주물루',awayEn:'Lube Masters FC',awayKo:'루베',score:[3,0],club:true,forfeit:true};
   const scheduled={...result,score:null,timeKo:'22:00 KST (15:00 CAT)',timeEn:'15:00 CAT'};
   const otherResult={...result,homeEn:'Third FC',homeKo:'서드',awayEn:'Fourth FC',awayKo:'포스'};
   window.news=createChitekoNewsPopup({...window.props,matchday:{date:'2026-12-02',yesterday:'2026-12-01',results:[result,club,otherResult,result],matches:[scheduled]}});
  });
  await mobile.locator('#open').click();
  const board=mobile.locator('.ctn-scoreboard');
  await board.waitFor();
  assert.match(await board.locator('.ctn-matchday-title').innerText(),/오늘의 주요 경기/);
  const first=board.locator('.ctn-score-row').first();
  assert.match(await first.innerText(),/치주물루[\s\S]*3 : 0[\s\S]*몰수/);
  assert.equal(await board.locator('.ctn-score-row').count(),4,'duplicate result must not create a row');
  assert.equal(await board.locator('.ctn-score-extra').evaluate(e=>e.open),false);
  await board.locator('summary').click();
  assert.equal(await board.locator('.ctn-score-extra').evaluate(e=>e.open),true);
  assert.match(await board.locator('.ctn-score-group').last().innerText(),/오늘 일정[\s\S]*22:00 KST[\s\S]*예정/);
  assert.equal(await board.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  await mobile.screenshot({path:out+'/320-dark-scoreboard.png'});
  await mobile.close();results.push({scoreboard:true});
 }
 // Both viewport modes group each date once, keeping the club first within each group.
 for(const [width,language] of [[320,'ko'],[1440,'en']]){
  const page=await browser.newPage({viewport:{width,height:720}});
  await page.goto(url);await page.waitForFunction(()=>!!window.news);
  await page.evaluate(async language=>{
   window.news.destroy();
   const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');
   const row={homeEn:'Other A FC',awayEn:'Other B FC',labelKo:'음벨와컵',labelEn:'Mmbelwa Cup',timeKo:'22:00 KST',timeEn:'15:00 CAT'};
   const club={...row,homeEn:'Chizumulu United FC',homeKo:'치주물루',awayEn:'Club Opponent FC',club:true,cupPriority:0};
   const matchday={date:'2026-12-06',yesterday:'2026-12-05',
    matches:[row,club,club],results:[{...row,score:[2,1]},{...club,score:[1,1],pso:'5:4',winnerSide:'home'},{...row,score:[2,1]},
     {...row,homeEn:'Winner Only A',awayEn:'Winner Only B',winnerSide:'away',cupPriority:1},
     {...row,homeEn:'Winner Only C',awayEn:'Winner Only D',winnerSide:'home',cupPriority:2}]};
   window.news=createChitekoNewsPopup({...window.props,language,matchday});
  },language);
  await page.locator('#open').click();
  const board=page.locator('.ctn-scoreboard');await board.waitFor();
  const groups=board.locator('.ctn-score-group');
  assert.equal(await groups.count(),2);
  assert.deepEqual(await groups.locator('time').evaluateAll(els=>els.map(e=>e.dateTime)),['2026-12-06','2026-12-05']);
  assert.equal(await board.locator('.ctn-score-row').count(),6);
  assert.deepEqual(await board.locator('.ctn-score-row').evaluateAll(els=>els.map(e=>[e.dataset.club==='true',e.querySelector('.ctn-score-status').textContent])),
   language==='ko'?[[true,'예정'],[false,'예정'],[true,'종료'],[false,'종료'],[false,'종료'],[false,'종료']]:[[true,'Scheduled'],[false,'Scheduled'],[true,'FT'],[false,'FT'],[false,'FT'],[false,'FT']]);
  assert.equal(await groups.first().locator('.ctn-score-row').count(),2);
  assert.equal(await groups.last().locator('.ctn-score-row').count(),4);
  const winnerOnly=board.locator('[data-winner-only]');
  assert.equal(await winnerOnly.count(),2);
  assert.equal(await winnerOnly.locator('.ctn-score-value').count(),0);
  assert.deepEqual(await winnerOnly.locator('.ctn-score-team-result').allTextContents(),language==='ko'?['패','승','승','패']:['L','W','W','L']);
  assert.deepEqual(await winnerOnly.locator('.ctn-score-team-result').evaluateAll(els=>els.map(e=>e.dataset.outcome)),['loss','win','win','loss']);
  assert.equal(await board.locator('.ctn-score-team-result').count(),4);
  assert.equal(await board.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  const pk=board.locator('.ctn-pk-score');
  assert.equal(await pk.count(),1,'only final tied match has a penalty row');
  assert.equal((await pk.innerText()).replace(/\s+/g,''),'PK5:4');
  assert.equal(await pk.locator('.ctn-pk-winner').innerText(),'5');
  assert.equal(await pk.evaluate(e=>e.getBoundingClientRect().height<=20&&e.scrollWidth<=e.clientWidth+1),true,'compact penalty line must not wrap');
  assert.equal(await groups.nth(1).locator('.ctn-score-value').first().innerText(),'1 : 1');
  await page.screenshot({path:out+'/compact-pk-'+width+'-'+language+'.png'});
  await page.close();results.push({popupClubFirst:true,width,language});
 }
 const g=await browser.newPage();await g.goto(url);await g.waitForFunction(()=>!!window.news);
 await g.evaluate(async()=>{window.news.destroy();const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');window.news=createChitekoNewsPopup({...window.props,canOpen:()=>false});});assert.equal(await g.evaluate(()=>window.news.open()),false);
 await g.evaluate(async()=>{window.news.destroy();const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');window.news=createChitekoNewsPopup({articles:[],archive:[],matchday:{date:'2026-11-30',matches:[]}});});assert.equal(await g.evaluate(()=>window.news.open()),false);await g.close();results.push({gate:true,empty:true});
 const cb=await browser.newPage();await cb.goto(url);await cb.waitForFunction(()=>!!window.news);await cb.evaluate(async()=>{window.news.destroy();const {createChitekoNewsPopup}=await import('./chiteko-news-popup.js');window.news=createChitekoNewsPopup({...window.props,onNavigate:e=>{window.nav=e;return true;}});});await cb.locator('#open').click();await cb.locator('.ctn-all').click();assert.deepEqual(await cb.evaluate(()=>window.nav),{type:'all',id:undefined});assert.equal(await cb.locator('.ctn-dialog').isVisible(),false);await cb.close();results.push({navigation:true});

 // Exercise the real app and its router, using only an explicitly injected preview feed.
 const appURL=process.env.CHITEKO_APP_URL||url+'index.html';
 const appOrigin=new URL(appURL).origin;
 const date='2026-12-01';
 const newsKey='nrfa-chiteko-news-hidden-until-v1';
 const appPreview={...projection,revision:'browser-preview-3j',preview:true};
 const hubSelector='#chitekoNewsView';
 async function appPage(options={}){
  const {feed=appPreview,notice=false,width=1440,height=900,language='ko',theme='light',setup,baseline,clockDate=date,freshPosts=notice}=options;
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',
   reducedMotion:'reduce',acceptDownloads:true,isMobile:width<600,hasTouch:width<600});
  await context.route('**/*',async route=>{
   const request=route.request(),target=new URL(request.url());
   if(target.origin!==appOrigin)return route.abort();
   const name=target.pathname.split('/').pop();
   if(baseline&&['chiteko-news-hub.js','chiteko-news-popup.js','chiteko-news-popup.css'].includes(name)){
    return route.fulfill({path:resolve(baseline,name),contentType:name.endsWith('.css')?'text/css':'text/javascript'});
   }
   // Deterministic preview/disabled and opt-in tests must not inherit the deployed HTML flag.
   // Only the document's activation literal is removed; real JS/CSS assets are unchanged.
   if(request.resourceType()==='document'&&target.pathname===new URL(appURL).pathname){
    const response=await route.fetch();
    const body=(await response.text()).replace('<script>window.UTD_CHITEKO_PUBLIC_FEED_ENABLED=true;</script>','');
    return route.fulfill({response,body});
   }
   return route.continue();
  });
  await context.addInitScript(({feed,notice,newsKey,date,theme,freshPosts})=>{
   if(feed){
    const firstPublishedAt=sessionStorage.getItem('test-popup-publication-at')||date+'T10:00:00.000Z';
    const fresh=rows=>rows.map(row=>({...row,firstPublishedAt}));
    window.UTD_CHITEKO_NEWS_FEED=freshPosts?{...feed,preview:false,articles:fresh(feed.articles),archive:fresh(feed.archive)}:feed;
   }
   localStorage.setItem('nrfa-disclaimer-hide-until',String(Number.MAX_SAFE_INTEGER));
   localStorage.setItem('nrfa-news-popup-chizumulu-mafu-1127-hide-until',String(Number.MAX_SAFE_INTEGER));
   localStorage.setItem('nrfa-matchday-popup-hide-date',date);
   localStorage.setItem('nyPromptDismissedAt',String(Date.now()));
   localStorage.setItem('nrfa-theme',theme);
   if(feed&&!notice)localStorage.setItem(newsKey,String(Date.parse(date+'T10:00:00Z')+7*86400000));
  },{feed,notice,newsKey,date:clockDate,theme,freshPosts});
  const page=await context.newPage(),faults=[],requests=[],reportRequests=[];
  page.on('pageerror',error=>faults.push(error.message));
  page.on('request',request=>{
   const pathname=new URL(request.url()).pathname;
   if(/chiteko-news-/.test(pathname))requests.push(request.url());
   if(/\/report\.js$/.test(pathname))reportRequests.push(request.url());
  });
  await page.clock.setFixedTime(new Date(clockDate+'T10:00:00.000Z'));
  if(setup)await setup(page);
  const current=new URL(appURL);
  if(language!=='ko')current.searchParams.set('lang',language);
  await page.goto(current.href+(options.hash||''));
  await page.waitForFunction(()=>typeof window.openReportOrChitekoNews==='function');
  return {page,context,faults,requests,reportRequests,hub:page.locator(hubSelector)};
 }
 async function reportVisible(page,embedded=false){
  await page.locator('#reportView .report-grid').first().waitFor();
  assert.equal(new URL(page.url()).hash,embedded?'#/news/report':'#/report');
  assert.equal(await page.locator('#reportView').count(),1);
  assert.equal(await page.locator('#reportView').evaluate(e=>e.parentElement.id),embedded?'chitekoReportPanel':'mainContent');
  if(embedded)assert.equal(await page.locator('#chitekoReportTab').getAttribute('aria-selected'),'true');
 }

 // The next result can already have archived the edition. Only the main lead
 // should bring it back for the rest of its first week.
 {
  const {yearReview}=await import('../automation/chiteko-news/year-review-2026.mjs');
  const review={...projection.articles[0],...yearReview(),status:'archived',firstPublishedAt:'2026-12-29T19:50:30.000Z'};
  const newer={...projection.articles.find(a=>a.club),status:'active',firstPublishedAt:'2027-01-05T09:00:00.000Z'};
  const feed={...appPreview,preview:false,articles:[newer],archive:[newer,review]};
  for(const [clockDate,width,lead] of [['2027-01-05',360,review],['2027-01-06',1440,newer]]){
   const s=await appPage({width,feed,hash:'#/news',clockDate});
   const link=s.hub.locator('.ctn-editorial-lead .ctn-read');
   assert.equal(await link.getAttribute('href'),'#/news/article/'+encodeURIComponent(lead.id));
   assert.equal(await s.hub.locator('.ctn-editorial-story .ctn-read').count(),lead===review?2:1);
   await finish(s,'year-review-lead-'+clockDate);
  }
 }

 // Direct entry must include the complete edition in source and built Pages assets.
 for(const [width,theme,language] of [[360,'dark','ko'],[768,'light','ko'],[1440,'light','en']]){
  const {yearReview}=await import('../automation/chiteko-news/year-review-2026.mjs');
  const story={...projection.articles[0],...yearReview(),status:'active'};
  const s=await appPage({width,theme,language,feed:{...appPreview,articles:[story],archive:[story]},
   hash:'#/news/article/'+encodeURIComponent(story.id)});
  const cards=s.hub.locator('.ctn-detail .ctn-year-card img');
  await cards.first().waitFor();
  assert.equal(await cards.count(),40);
  assert.equal(await s.hub.locator('.ctn-detail .ctn-column-heading').count(),11);
  assert.equal(await s.hub.locator('.ctn-detail-title').innerText(),story[language].title);
  assert.equal(await s.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  // Scroll the real lazy-loaded images into view one by one. A second set of
  // detached Image objects would exercise a different request and decode path.
  for(let i=0;i<40;i++){
   const card=cards.nth(i);
   const name=String(i+1).padStart(2,'0')+'.webp';
   await card.scrollIntoViewIfNeeded();
   const state=await card.evaluate(async img=>{
    const link=img.closest('a');
    const path=new URL(link.href).pathname;
    if(link.href!==img.src||!img.alt||img.clientWidth>img.closest('.ctn-detail').clientWidth+1)
     throw Error('Invalid year review card '+path);
    try{await img.decode();}
    catch(error){throw Error('Failed to decode '+path+' (currentSrc '+img.currentSrc+', connected '+img.isConnected+'): '+error);}
    return [path.split('/').pop(),img.naturalWidth,img.naturalHeight];
   });
   assert.deepEqual(state,[name,1920,1080]);
  }
  assert.equal(await cards.count(),40);
  await finish(s,'year-end feature with 40 cards at '+width+'px ('+language+')');
 }

 // The news publisher can run after the cup page goes live. An absent
 // edition has no dead link. Once published it survives archival and revisits.
 {
  const {faR32Column}=await import('../automation/chiteko-news/fa-r32-column.mjs');
  const cup='#/cup/faCup2627/r32',selector='#cupViewContent [data-r32-column]';
  const missing=await appPage({hash:cup,feed:appPreview,width:390});
  await missing.page.locator('#cupViewContent .r32-title [data-title-value]').waitFor();
  assert.equal(await missing.page.locator(selector).isVisible(),false);
  assert.equal(await missing.page.locator(selector).getAttribute('href'),null);
  await finish(missing,'no R32 link before publication');
  for(const [width,theme,language,status] of [[320,'light','ko','active'],[390,'dark','ko','archived'],[768,'dark','ny','active'],[1440,'light','en','archived']]){
   const story={...projection.articles[0],...faR32Column(),status};
   const path='#/news/article/'+encodeURIComponent(story.id);
   const feed={...appPreview,articles:status==='active'?[story]:[],archive:[story]};
   const s=await appPage({width,theme,language,clockDate:'2026-12-31',feed,hash:cup});
   const link=s.page.locator(selector);
   await link.waitFor();
   assert.equal(await link.getAttribute('href'),path);
   assert.ok(await link.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1));
   await s.page.locator('#cupViewContent .r32-title [data-title-value]').waitFor();
   await s.page.locator('#cupViewContent .r32-focus').screenshot({path:out+'/column-path-'+width+'.png'});
   await link.click();
   const detail=s.hub.locator('.ctn-detail');
   await detail.locator('.ctn-detail-title').waitFor();
   assert.equal(new URL(s.page.url()).hash,path);
   assert.equal(await detail.getAttribute('data-article-id'),story.id);
   assert.equal(await detail.locator('.ctn-detail-title').innerText(),story[language==='ko'?'ko':'en'].title);
   assert.equal(await detail.locator('.ctn-column-heading').count(),7);
   assert.equal(await detail.locator('.ctn-chart-grid').count(),2);
   assert.match(await detail.locator('.ctn-chart-grid').last().innerText(),/25\.31%[\s\S]*49\.69%/);
   assert.equal(await detail.locator('.ctn-chart-note').count(),1);
   assert.equal(await detail.locator('details a[target="_blank"]').count(),17);
   assert.ok(await detail.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await s.page.screenshot({path:out+'/column-article-'+width+'.png'});
   await detail.locator('a[href="#/cup/faCup2627/r32"]').click();
   await link.waitFor();
   assert.equal(new URL(s.page.url()).hash,cup);
   assert.equal(await s.page.locator('#cupViewContent .r32-game').count(),16);
   await finish(s,'R32 feature and return at '+width+'px in '+language);
  }
 }

 // The optional standings figure must fit real article detail at narrow widths.
 for(const [width,theme,language,caption] of [
  [320,'dark','ko','치주물루 순위표 변화'],[1440,'light','en','Chizumulu in the league table']
 ]){
  const article={...projection.articles[0],figures:[{kind:'rank',before:6,after:2},{kind:'points',before:28,after:34}]};
  const s=await appPage({width,theme,language,feed:{...appPreview,articles:[article],archive:[article]},
   hash:'#/news/article/'+encodeURIComponent(article.id)});
  const table=s.hub.locator('.ctn-stat-context');
  await table.waitFor();
  assert.equal(await table.locator('caption').textContent(),caption);
  assert.deepEqual(await table.locator('td').allTextContents(),['6','2','28','34']);
  assert.equal(await table.evaluate(e=>e.getBoundingClientRect().width<=e.closest('.ctn-detail').clientWidth+1),true);
  assert.equal(await s.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await finish(s,'standings figures in '+theme+' at '+width+'px ('+language+')');
 }

 // Snapshot the original public feed timestamps so new publications cannot reset the test dates.
 const actualNewsTimes={
  video:'2026-12-03T17:25:36.887Z',
  roundup:'2026-12-03T21:37:00.545Z'
 };
 const badgeArticle=(id,title,acceptedAt,firstPublishedAt)=>({
  ...projection.articles[0],id,status:'active',acceptedAt,firstPublishedAt,updatedAt:acceptedAt,
  competition:id==='video-case'?'video':'league',type:id==='video-case'?'video':'schedule-roundup',
  ko:{...projection.articles[0].ko,title}
 });
 const badgeVideo=badgeArticle('video-case','치주물루 구단 채널, 새로운 영상 공개','2026-12-03T17:22:49.579Z',actualNewsTimes.video);
 const badgeRoundup=badgeArticle('roundup-case','리그 일정 종합',actualNewsTimes.roundup,null);
 const badgeFeed={...appPreview,preview:false,articles:[badgeVideo,badgeRoundup],archive:[badgeVideo,badgeRoundup]};
 const badgeDeadline=iso=>Date.parse(iso)+86400000;
 for(const [width,shown,other,iso,label] of [
  [390,badgeVideo,badgeRoundup,actualNewsTimes.video,'확인 시각 2026.12.04 02:25 KST'],
  [1440,badgeRoundup,badgeVideo,actualNewsTimes.roundup,'입력 2026.12.04 06:37 KST']
 ]){
  const end=badgeDeadline(iso);
  const s=await appPage({width,feed:badgeFeed,hash:'#/news',clockDate:'2026-12-04',
   setup:page=>page.clock.setFixedTime(new Date(end-2000))});
  const {page,hub}=s;
  const card=article=>hub.locator('.ctn-story').filter({hasText:article.ko.title});
  const nav=page.locator('#viewReportBtn .ctn-nav-new');
  const mobileNav=page.locator('#moreSheetModal [data-view="report"] .ctn-nav-new');
  await card(shown).locator('.ctn-new-badge').waitFor({state:'attached'});
  await nav.waitFor({state:'attached'});
  assert.equal(await mobileNav.count(),1);
  assert.equal(await card(shown).locator('time').first().getAttribute('datetime'),iso);
  assert.equal(await card(shown).locator('time').first().textContent(),label);
  assert.equal(await card(shown).locator('.ctn-new-badge').getAttribute('data-new-until'),String(end));
  assert.equal(await card(shown).locator('.ctn-new-badge').evaluate(e=>getComputedStyle(e).animationName),'none');
  assert.equal(await card(other).locator('.ctn-new-badge').count(),width===390?1:0);
  // Opening the story re-renders the badge without replacing the original deadline.
  await card(shown).locator('.ctn-read').click();
  assert.equal(await hub.locator('.ctn-detail .ctn-new-badge').getAttribute('data-new-until'),String(end));
  await hub.locator('.ctn-back').click();
  await page.clock.setFixedTime(new Date(end));
  await card(shown).locator('.ctn-new-badge').waitFor({state:'detached',timeout:10000});
  if(width===390){
   assert.equal(await card(other).locator('.ctn-new-badge').count(),1);
   assert.equal(await nav.count(),1);
   assert.equal(await mobileNav.count(),1);
  }else{
   await nav.waitFor({state:'detached',timeout:10000});
   assert.equal(await mobileNav.count(),0);
  }
  await finish(s,'actual displayed timestamp and automatic expiry at '+width+'px');
 }
 {
  const roundupOnly={...badgeFeed,articles:[badgeRoundup],archive:[badgeRoundup]};
  const s=await appPage({feed:roundupOnly,width:390,notice:true,freshPosts:false,clockDate:'2026-12-04'});
  const popup=s.page.locator('.ctn-dialog');
  const row=popup.locator('.ctn-popup-story').filter({hasText:badgeRoundup.ko.title});
  await row.locator('.ctn-popup-mobile-meta .ctn-new-badge').waitFor();
  assert.equal(await row.locator('.ctn-popup-mobile-meta time').getAttribute('datetime'),actualNewsTimes.roundup);
  assert.equal(await row.locator('.ctn-popup-mobile-meta time').getAttribute('aria-label'),'입력 2026.12.04 06:37 KST');
  await finish(s,'input-only article qualifies for the automatic mobile popup');
 }
 // Weekly-report story links use the existing independent report route.
 {
  const preview=projectNews(reconcile(p,s2,{acceptedAt:B,teams:actual.leagueData,sourceComplete:true,editorialReports:true}),{now:B,teams:actual.leagueData});
  const article=preview.archive.find(a=>a.type==='weekly-report');
  assert.ok(article,'weekly report article from real registered results');
  for(const width of [390,1440]){
   const s=await appPage({width,feed:{...appPreview,articles:[article],archive:[article]},hash:'#/news/article/'+encodeURIComponent(article.id)});
   await s.hub.locator('.ctn-detail-title').waitFor();
   const link=s.hub.locator('a[href="#/report"]');
   assert.equal(await link.count(),1);
   await link.click();
   await reportVisible(s.page);
   assert.deepEqual(s.faults,[]);
   await s.context.close();
   results.push({weeklyReportLink:width});
  }
 }

 async function posterDownload(page,selector,kind){
  const pending=page.waitForEvent('download');
  await page.locator(selector).click();
  const download=await pending;
  assert.match(download.suggestedFilename(),new RegExp('^chizumulu_'+kind+'_wk\\d+\\.png$'));
  const bytes=readFileSync(await download.path());
  assert.ok(bytes.length>1024);
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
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
 // Most-read analytics is non-preview only. Verify responsive placement, ranking and filtering.
 for(const [width,theme,language] of [[390,'light','ko'],[1440,'dark','en']]){
  const ids=[...new Set([...projection.articles,...projection.archive].map(a=>a.id))].slice(0,5);
  const ranked=ids.map((id,i)=>({id,total:100-i,week:90-i}));
  const s=await appPage({width,theme,language,hash:'#/news',feed:{...appPreview,preview:false},
   setup:page=>page.route('https://utd.likey00700.workers.dev/news/analytics',route=>route.fulfill({
    contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({articles:[...ranked].reverse()})
   }))});
  const {page,hub}=s,popular=hub.locator('.ctn-popular');
  await popular.waitFor();
  assert.equal(await popular.count(),1);
  assert.deepEqual(await popular.locator('.ctn-popular-rank').allTextContents(),ids.map((_,i)=>String(i+1)));
  assert.deepEqual(await popular.locator('.ctn-popular-views').allTextContents(),ranked.map(r=>String(r.week)));
  assert.deepEqual(await popular.locator('.ctn-read').evaluateAll(links=>links.map(a=>decodeURIComponent(a.hash.split('/').pop()))),ids);
  const placement=await hub.evaluate(el=>{
   const front=el.querySelector('.ctn-editorial-front').getBoundingClientRect();
   const popular=el.querySelector('.ctn-popular').getBoundingClientRect();
   const latest=el.querySelector('.ctn-editorial-list').getBoundingClientRect();
   return {belowFront:popular.top>=front.bottom-1,sideBySide:popular.left>=latest.right&&Math.abs(popular.top-latest.top)<=1,
    beforeLatest:popular.bottom<=latest.top+1,inside:popular.right<=el.getBoundingClientRect().right+1};
  });
  assert.equal(placement.belowFront,true);
  assert.equal(placement.inside,true);
  assert.equal(width<600?placement.beforeLatest:placement.sideBySide,true);
  await hub.screenshot({path:out+'/popular-news-'+width+'.png',animations:'disabled'});
  const input=hub.locator('#chitekoArticleSearch');
  await input.fill('no matching story xyz');
  assert.equal(await popular.count(),0);
  await input.fill('');
  await popular.waitFor();
  assert.equal(await popular.count(),1);
  await hub.locator('[data-category="video"]').click();
  assert.equal(await popular.count(),0);
  await hub.locator('[data-category="all"]').click();
  await popular.waitFor();
  assert.equal(await popular.count(),1);
  await finish(s,'most-read responsive placement, ranking and filters '+width);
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
  assert.equal(await hub.locator('.ctn-search-results .ctn-grid > .ctn-matchday').count(),1);
  assert.equal(await hub.locator('.ctn-story').count(),new Set([...projection.articles,...projection.archive.filter(a=>a.status==='active')].map(a=>a.id)).size);
  assert.ok(await hub.locator('.ctn-crest').count()>0);
  await page.waitForFunction(()=>[...document.querySelectorAll('#chitekoNewsView .ctn-crest')].some(i=>i.complete&&i.naturalWidth>0));
  assert.equal(await hub.evaluate(e=>getComputedStyle(e).getPropertyValue('--ctn-bg').trim()),theme==='dark'?'#141821':'#f3f5f8');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true);
  assert.match(await hub.locator('.ctn-meta time').first().innerText(),language==='ko'?/입력 .*KST/:/Accepted .*CAT/);
  await page.screenshot({path:out+'/hub-'+width+'-'+theme+'-'+language+'.png'});
  const video=hub.locator('[data-category="video"]');
  await video.click();
  assert.equal(await video.getAttribute('aria-selected'),'true');
  assert.equal(await hub.locator('.ctn-story').count(),projection.articles.filter(a=>a.competition==='video').length);
  const opener=hub.locator('.ctn-read').first();
  await opener.click();
  await focusClass(page,'ctn-detail-title');
  const articlePath='#/news/article/'+encodeURIComponent(projection.articles.find(a=>a.competition==='video').id);
  assert.equal(new URL(page.url()).hash,articlePath);
  await page.goBack();
  await hub.locator('.ctn-read').first().waitFor();
  assert.equal(await video.getAttribute('aria-selected'),'true');
  await page.goForward();
  await hub.locator('.ctn-detail-title').waitFor();
  assert.equal(new URL(page.url()).hash,articlePath);
  assert.match(await hub.locator('.ctn-watch').getAttribute('href'),/^https:\/\/www.youtube.com\/watch\?v=/);
  await hub.locator('.ctn-back').click();
  await focusClass(page,'ctn-read');
  assert.equal(await video.getAttribute('aria-selected'),'true');
  await hub.locator('[data-category="mmbelwaCup"]').click();
  await hub.locator('.ctn-empty[role="status"]').waitFor();
  assert.equal(await hub.locator('.ctn-story').count(),0);
  if(width===1440){
   await page.locator('#moreLanguageBtn').click();
    await page.locator('dialog[data-ue-sheet="language"][open]').getByRole('button',{name:'한국어',exact:true}).click();
   assert.equal(await hub.getAttribute('lang'),'ko');
   assert.equal(await hub.locator('h1').innerText(),'CHITEKO NEWS');
   assert.equal(await hub.locator('.ctn-edition-name').innerText(),'치테코 뉴스');
  }
  assert.deepEqual(s.reportRequests,[]);
  await hub.locator('#chitekoReportTab').click();
  await reportVisible(page,true);
  assert.equal(await hub.isVisible(),true);
  assert.equal(await hub.locator('#chitekoNewsPanel').isVisible(),false);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'chitekoReportTab');
  await page.goBack();
  await hub.locator('#chitekoNewsPanel').waitFor();
  assert.equal(await hub.locator('[data-category="mmbelwaCup"]').getAttribute('aria-selected'),'true');
  await page.goForward();
  await reportVisible(page,true);
  await finish(s,'desktop hub, filters, detail focus and report '+width+' '+language);
 }
 for(const operation of ['article','list','unavailable']){
  const s=await appPage({notice:true,clockDate:'2026-12-02',setup:operation==='unavailable'
   ?page=>page.route('**/chiteko-news-hub.js*',route=>route.abort()):undefined});
  const popup=s.page.locator('.ctn-dialog');
  await popup.waitFor({state:'visible'});
  assert.ok(await popup.locator('.ctn-score-row').count()>0,'legacy dismissal must not suppress the results in news');
  assert.match(await popup.locator('.ctn-score-row').first().innerText(),/치주물루[\s\S]*3 : 0[\s\S]*몰수/);
  assert.equal(await popup.locator('.ctn-content').evaluate(el=>el.firstElementChild.classList.contains('ctn-matchday')),true);
  const title=projection.articles[0].ko.title;
  await popup.locator(operation==='article'?'.ctn-read':'.ctn-all').first().click();
  if(operation==='unavailable'){
   await popup.locator('.ctn-content-title').filter({hasText:'전체 뉴스'}).waitFor();
   assert.equal(await s.hub.isVisible(),false);
  }else{
   await s.hub.waitFor();
   await popup.waitFor({state:'hidden'});
   assert.equal(new URL(s.page.url()).hash,operation==='article'?'#/news/article/'+encodeURIComponent(projection.articles[0].id):'#/news');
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
  const article=(id,title,{published,accepted=published,updated=accepted,club=false,points=70,video=false})=>({
   ...projection.articles[0],id,status:'active',club,points,
   type:video?'video':'result',competition:video?'video':'league',
   importance:video?'medium':'high',teams:[],links:video?[{kind:'video',url:'https://www.youtube.com/watch?v=h2xBSNZxSSw'}]:[],
   acceptedAt:accepted,firstPublishedAt:published,updatedAt:updated,
   ko:{title,subtitle:'정렬 확인',paragraphs:['기사 본문']},
   en:{title,subtitle:'Sorting fixture',paragraphs:['Article body']}
  });
  const indirect=article('indirect','타 구단 경기',{published:'2026-11-30T15:00:00.000Z',points:100});
  const expired=article('expired','24시간 지난 구단 소식',{published:'2026-12-01T10:00:00.000Z',club:true,points:100});
  const earlier=article('earlier','먼저 공개된 구단 소식',{published:'2026-12-01T12:00:00.000Z',club:true,points:95});
  const video=article('new-video','새 구단 영상',{published:'2026-12-02T09:00:00.000Z',club:true,points:53,video:true});
  const edited=article('edited','최근 수정한 기사',{published:'2026-11-27T10:00:00.000Z',updated:'2026-12-02T09:55:00.000Z',points:99});
  const tieLow=article('tie-a','같은 시각 낮은 점수',{published:'2026-12-02T09:40:00.000Z',points:70});
  const tieHigh=article('tie-z','같은 시각 높은 점수',{published:'2026-12-02T09:40:00.000Z',points:90});
  const unconfirmed=article('unconfirmed','공개 시각 미확인 신규 영상',{published:null,accepted:'2026-12-02T09:58:00.000Z',club:true,points:53,video:true});
  const feed={...appPreview,preview:false,articles:[indirect,expired,earlier,edited,tieLow,tieHigh,unconfirmed],archive:[video]};
  const s=await appPage({feed,notice:true,freshPosts:false,clockDate:'2026-12-02'});
  const {page,hub}=s;
  const popup=page.locator('.ctn-dialog');
  await popup.waitFor();
  const titles=articles=>articles.map(a=>a.ko.title);
  assert.deepEqual(await popup.locator('.ctn-popup-leads .ctn-popup-title-text').evaluateAll(rows=>rows.slice(0,2).map(row=>row.textContent)),titles([unconfirmed,video]));
  assert.equal(await popup.locator('.ctn-popup-leads .ctn-story').first().locator('.ctn-priority').textContent(),'일반 뉴스');
  await popup.locator('.ctn-popup-leads .ctn-read').nth(1).click();
  await hub.locator('.ctn-detail-title').waitFor();
  assert.equal(await hub.locator('.ctn-detail-title').textContent(),video.ko.title);
  const embedded='https://www.youtube-nocookie.com/embed/h2xBSNZxSSw?autoplay=1&playsinline=1';
  await page.route(url=>url.href===embedded,route=>route.fulfill({contentType:'text/html',body:'<title>Video embed fixture</title>'}));
  assert.equal(await hub.locator('.ctn-video-player').count(),0);
  await hub.getByRole('button',{name:'영상 시청: '+video.ko.title}).click();
  assert.equal(await hub.locator('.ctn-video-player').getAttribute('src'),embedded);
  assert.equal(await hub.locator('.ctn-watch').getAttribute('href'),video.links[0].url);
  await hub.locator('.ctn-back').click();
  assert.equal(await hub.locator('.ctn-video-player').count(),0);
  assert.deepEqual(await hub.locator('.ctn-lead-layout .ctn-story-title').allTextContents(),titles([unconfirmed,video,earlier,indirect]));
  assert.deepEqual(await hub.locator('.ctn-editorial-rows .ctn-story-title').allTextContents(),titles([tieHigh,tieLow,expired,edited]));
  await hub.locator('.ctn-search-toggle').click();
  await hub.locator('#chitekoIncludeArchive').check();
  assert.deepEqual(await hub.locator('.ctn-editorial-rows .ctn-story-title').allTextContents(),
   titles([unconfirmed,tieHigh,tieLow,video,earlier,expired,indirect,edited]));
  await finish(s,'recent club lead, publication order, importance ties and inline YouTube player');
 }
 for(const width of [390,1440]){
  const make=(id,title,competition,links)=>({
   ...projection.articles[0],id,status:'active',competition,type:competition==='video'?'video':'result',
   club:true,teams:['Chizumulu United FC'],links,
   firstPublishedAt:'2026-12-02T08:00:00.000Z',updatedAt:'2026-12-02T08:00:00.000Z',
   ko:{title,subtitle:'영상 뉴스 미리보기',paragraphs:['본문']},
   en:{title,subtitle:'Video story preview',paragraphs:['Story text']}
  });
  const featured=make('fixture-video','구단 영상 미리보기','video',[{kind:'video',url:'https://www.youtube.com/shorts/h2xBSNZxSSw'}]);
  const related=make('fixture-related','관련 구단 영상','video',[{kind:'video',url:'https://youtu.be/PL1cSweH95Y?t=1'}]);
  const broken=make('fixture-broken','썸네일 없는 구단 영상','video',[{kind:'video',url:'https://m.youtube.com/watch?v=zA_9akefq5M'}]);
  const ordinary=make('fixture-normal','일반 리그 기사','league',[]);
  const feed={...appPreview,preview:false,articles:[featured,ordinary,related,broken],archive:[]};
  const s=await appPage({width,theme:width===390?'dark':'light',feed,clockDate:'2026-12-02'});
  const {page,hub}=s;
  const requested=[];
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  let hold=true;
  const svg=(w,h)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%"/></svg>';
  await page.route('https://i.ytimg.com/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   requested.push(path);
   if(path.includes('zA_9akefq5M')||path.includes('hqdefault'))return route.fulfill({status:404,body:''});
   const low=path.includes('h2xBSNZxSSw/maxresdefault');
   if(low&&hold)await pending;
   return route.fulfill({contentType:'image/svg+xml',body:low?svg(120,90):path.includes('mqdefault')?svg(320,180):svg(1280,720)});
  });
  const videoUrl='https://www.youtube-nocookie.com/embed/h2xBSNZxSSw?autoplay=1&playsinline=1';
  await page.route(url=>url.href===videoUrl,route=>route.fulfill({contentType:'text/html',body:'<title>Video embed fixture</title>'}));
  await page.evaluate(()=>{location.hash='#/news';});
  const card=hub.locator('.ctn-editorial-lead.ctn-video-story');
  const poster=card.locator('.ctn-video-visual');
  const geometry=locator=>locator.evaluate(e=>{const b=e.getBoundingClientRect();return [b.width,b.height];});
  const ratio=([w,h])=>Math.abs(w/h-16/9)<0.02;
  await poster.waitFor();
  assert.equal(await poster.locator('.ctn-crests').getAttribute('hidden'),'');
  assert.equal(await poster.locator('.ctn-thumb-ready').count(),0);
  const before=await geometry(poster);
  assert.ok(ratio(before));
  assert.equal(await hub.locator('iframe').count(),0);
  // Force the app-wide image scan to run while the first video request is in flight.
  await page.evaluate(()=>window.attachImageFallback());
  hold=false;
  release();
  await poster.locator('.ctn-thumb-ready').waitFor();
  assert.deepEqual(await geometry(poster),before);
  assert.match(await poster.locator('.ctn-thumb-ready').getAttribute('src'),/mqdefault\.jpg$/);
  assert.deepEqual(requested.filter(path=>path.includes('h2xBSNZxSSw')).slice(0,3),[
   '/vi/h2xBSNZxSSw/maxresdefault.jpg','/vi/h2xBSNZxSSw/hqdefault.jpg','/vi/h2xBSNZxSSw/mqdefault.jpg'
  ]);
  assert.equal(await card.locator('.ctn-new-badge').count(),1);
  assert.ok(await card.locator('time').first().isVisible());
  assert.match(await card.locator('time').first().innerText(),/확인 시각/);
  assert.equal(await hub.locator('.ctn-editorial-story').filter({hasText:ordinary.ko.title}).locator('.ctn-thumb').count(),0);
  await card.locator('.ctn-read').click();
  const detailPoster=hub.locator('.ctn-detail .ctn-video-visual');
  await detailPoster.locator('.ctn-thumb-ready').waitFor();
  const detailBefore=await geometry(detailPoster);
  assert.ok(ratio(detailBefore));
  assert.equal(await detailPoster.locator('iframe').count(),0);
  const relatedPoster=hub.locator('.ctn-related .ctn-video-story').filter({hasText:related.ko.title});
  await relatedPoster.scrollIntoViewIfNeeded();
  await relatedPoster.locator('.ctn-thumb-ready').waitFor();
  assert.match(await relatedPoster.locator('.ctn-thumb-ready').getAttribute('src'),/maxresdefault\.jpg$/);
  assert.equal(await hub.locator('.ctn-related iframe').count(),0);
  await detailPoster.locator('.ctn-video-trigger').click();
  assert.equal(await detailPoster.locator('iframe').getAttribute('src'),videoUrl);
  assert.deepEqual(await geometry(detailPoster),detailBefore);
  assert.equal(await hub.locator('.ctn-watch').innerText(),'유튜브에서 보기 ↗');
  await hub.locator('.ctn-back').click();
  await hub.locator('[data-category="video"]').click();
  const noThumbnail=hub.locator('.ctn-story').filter({hasText:broken.ko.title});
  await noThumbnail.scrollIntoViewIfNeeded();
  await noThumbnail.locator('.ctn-crests').waitFor({state:'visible'});
  assert.equal(await noThumbnail.locator('.ctn-thumb').count(),0);
  assert.equal(await hub.locator('iframe').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await finish(s,'video poster quality fallback, related stories and stable 16:9 playback at '+width+'px');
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
  const s=await appPage({hash:'#/news/report',setup:page=>page.route('**/chiteko-news-popup.css?v=*',route=>route.abort())});
  await reportVisible(s.page);
  assert.equal(await s.hub.isVisible(),false);
  await s.page.unroute('**/chiteko-news-popup.css?v=*');
  await s.page.locator('#viewReportBtn').click();
  await s.hub.waitFor();
  await finish(s,'failed stylesheet falls back to existing report and can be retried');
 }
 {
  const s=await appPage({width:390,hash:'#/news/report'});
  await reportVisible(s.page,true);
  await s.page.locator('#mTabbar [data-view="more"]').click();
  await s.page.locator('#moreSheetModal [data-view="report"]').click();
  await s.hub.locator('.ctn-story').first().waitFor();
  await finish(s,'mobile report route and More menu open the news hub');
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
  assert.equal(await s.hub.locator('.ctn-meta time').first().getAttribute('datetime'),firstPublishedAt);
  assert.match(await s.hub.locator('.ctn-meta time').first().innerText(),/확인 시각/);
  assert.match(await s.hub.locator('.ctn-meta time').last().innerText(),/입력/);
  await s.page.setViewportSize({width:768,height:900});
  await s.hub.locator('.ctn-story').first().waitFor();
  await finish(s,'approved timestamp shape, plain text and responsive resize');
 }
 {
  const s=await appPage({feed:{...appPreview,articles:[],archive:[]},hash:'#/news'});
  await s.hub.locator('.ctn-matchday').waitFor();
  assert.equal(await s.hub.locator('.ctn-story').count(),0);
  await s.hub.locator('#chitekoReportTab').click();
  await reportVisible(s.page,true);
  await finish(s,'empty feed with working report');
 }
 {
  const s=await appPage({language:'ny',hash:'#/news'});
  await s.hub.waitFor();
  assert.equal(await s.hub.getAttribute('lang'),'en');
  await s.hub.locator('#chitekoReportTab').click();
  await reportVisible(s.page,true);
  assert.equal(await s.hub.locator('#chitekoReportPanel').getAttribute('lang'),'ny');
  assert.equal(new URL(s.page.url()).searchParams.get('lang'),'ny');
  await finish(s,'Chichewa route keeps the existing report and uses English news copy');
 }
 {
  const s=await appPage({hash:'#/news'});
  const {page,hub}=s;
  await hub.waitFor();
  const news=hub.locator('#chitekoNewsTab'),report=hub.locator('#chitekoReportTab');
  await news.focus();
  await news.press('End');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'chitekoReportTab');
  assert.equal(await news.getAttribute('aria-selected'),'true');
  assert.deepEqual(s.reportRequests,[]);
  await report.press('Home');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'chitekoNewsTab');
  assert.equal(await hub.locator('[role=tab][tabindex="0"]').count(),1);
  await news.press('ArrowRight');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.category),'club');
  await page.keyboard.press('End');
  await report.press('Enter');
  await reportVisible(page,true);
  assert.equal(await report.getAttribute('aria-controls'),'chitekoReportPanel');
  assert.equal(await hub.locator('#chitekoReportPanel').getAttribute('aria-labelledby'),'chitekoReportTab');
  await report.press('ArrowLeft');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.category),'video');
  await page.keyboard.press('Home');
  await news.press('Space');
  await hub.locator('#chitekoNewsPanel').waitFor();
  assert.equal(await report.getAttribute('aria-selected'),'false');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'chitekoNewsTab');
  assert.equal(new URL(page.url()).hash,'#/news');
  await finish(s,'keyboard tab navigation without loading the report on focus');
 }
 {
  const s=await appPage({hash:'#/report',language:'en',theme:'dark'});
  const {page,hub}=s;
  await reportVisible(page);
  assert.equal(await hub.isVisible(),false);
  assert.deepEqual(s.requests,[]);
  async function snapshotReport(){
   await page.locator('#resultPosterBtn svg[aria-hidden="true"]').waitFor({state:'attached'});
   await page.locator('#previewPosterBtn svg[aria-hidden="true"]').waitFor({state:'attached'});
   return page.locator('#reportView').evaluate(report=>{
   const result=report.querySelector('.report-card-result');
   const prediction=report.querySelector('.report-card-prediction');
   const poster=document.getElementById('resultPosterBtn');
   const button=getComputedStyle(poster);
   return {
    result:result.innerHTML,prediction:prediction.innerHTML,
    reportWidth:Math.round(report.querySelector('.report-grid').getBoundingClientRect().width),
    colors:[button.color,button.backgroundColor,button.borderColor],
    padding:button.padding,borderRadius:button.borderRadius,fontSize:button.fontSize
   };
   });
  }
  const standalone=await snapshotReport();
  await page.evaluate(()=>{window.originalWeeklyReport=document.getElementById('reportView');});
  await page.locator('#viewReportBtn').click();
  await hub.waitFor();
  const storyTitle=await hub.locator('.ctn-story-title').first().innerText();
  await hub.locator('.ctn-read').first().click();
  await hub.locator('#chitekoReportTab').click();
  await reportVisible(page,true);
  assert.deepEqual(await snapshotReport(),standalone);
  assert.equal(await page.locator('#reportView').evaluate(e=>e===window.originalWeeklyReport),true);
  const half=page.locator('#reportHalfToggle');
  await half.locator('summary').first().click();
  await page.waitForFunction(()=>document.getElementById('reportHalfToggle').open);
  await half.locator('.hr-item summary').first().click();
  assert.equal(await half.locator('.hr-item[open]').count(),1);
  await posterDownload(page,'#resultPosterBtn','result');
  await posterDownload(page,'#previewPosterBtn','preview');
  await page.screenshot({path:out+'/hub-report-dark-en.png'});
  await page.locator('#moreLanguageBtn').click();
  await page.locator('dialog[data-ue-sheet="language"][open]').getByRole('button',{name:'한국어',exact:true}).click();
  await reportVisible(page,true);
  assert.equal(await hub.locator('#chitekoReportPanel').getAttribute('lang'),'ko');
  assert.equal(await hub.locator('.report-card-result .report-kicker').innerText(),'주차별 결과 리포트');
  assert.equal(await half.evaluate(e=>e.open),true);
  await page.locator('#moreLanguageBtn').click();
  await page.locator('dialog[data-ue-sheet="language"][open]').getByRole('button',{name:'English',exact:true}).click();
  assert.equal(await hub.locator('#chitekoReportPanel').getAttribute('lang'),'en');
  await hub.locator('#chitekoNewsTab').click();
  assert.equal(await hub.locator('.ctn-detail-title').innerText(),storyTitle);
  await hub.locator('#chitekoReportTab').click();
  await reportVisible(page,true);
  assert.equal(await half.evaluate(e=>e.open),true);
  await page.evaluate(()=>{location.hash='#/report';});
  await reportVisible(page);
  assert.equal(await page.locator('#reportView').evaluate(e=>e===window.originalWeeklyReport),true);
  assert.equal(await hub.isVisible(),false);
  await finish(s,'same renderer, report styling, half review and real PNG downloads');
 }
 {
  const s=await appPage({hash:'#/news/report'});
  await reportVisible(s.page,true);
  assert.equal(await s.hub.locator('.ctn-story').count(),0);
  assert.equal(await s.page.evaluate(()=>document.activeElement.id),'chitekoReportTab');
  await s.page.setViewportSize({width:768,height:900});
  await reportVisible(s.page,true);
  assert.equal(await s.hub.isVisible(),true);
  await finish(s,'direct embedded report URL, lazy news and responsive resize');
 }
 {
  const s=await appPage({feed:null,hash:'#/news/report'});
  await reportVisible(s.page);
  assert.deepEqual(s.requests,[]);
  assert.equal(await s.hub.isVisible(),false);
  await finish(s,'nested report URL falls back to the old route without a feed');
 }
 {
  const s=await appPage({hash:'#/news',setup:page=>page.route('**/report.js*',route=>route.abort())});
  await s.hub.locator('#chitekoReportTab').click();
  const retry=s.hub.locator('#chitekoReportPanel').getByRole('button',{name:'다시 시도'});
  await retry.waitFor();
  assert.equal(await s.hub.locator('#chitekoReportTab').getAttribute('aria-selected'),'true');
  await s.hub.locator('#chitekoNewsTab').click();
  await s.hub.locator('.ctn-story').first().waitFor();
  await s.page.unroute('**/report.js*');
  await s.hub.locator('#chitekoReportTab').click();
  await reportVisible(s.page,true);
  await finish(s,'report load failure preserves the news tab and can be retried');
 }
 {
   const first={...projection.articles[0],id:'story:encoded id.1'};
   const feed={...appPreview,articles:[first],archive:[]};
   const hash='#/news/article/'+encodeURIComponent(first.id);
   for(const width of [320,390,1440]){
    const s=await appPage({feed,width,hash});
    await s.hub.locator('.ctn-detail-title').waitFor();
    assert.equal(await s.hub.locator('.ctn-detail-title').innerText(),first.ko.title);
    assert.equal(new URL(s.page.url()).hash,hash);
    assert.equal(await s.hub.locator('.ctn-hub-tabs').isVisible(),true);
    assert.equal(await s.hub.locator('.ctn-story').count(),0);
    assert.equal(await reportLabel(s.page),'Chiteko News');
    await s.page.reload();
    await s.hub.locator('.ctn-detail-title').waitFor();
    assert.equal(await s.hub.locator('.ctn-detail-title').innerText(),first.ko.title);
    assert.equal(await s.page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true);
    if(width===1440){
     await s.page.setViewportSize({width:390,height:900});
     await s.hub.locator('.ctn-hub-tabs').waitFor();
     assert.equal(new URL(s.page.url()).hash,hash);
     assert.equal(await s.hub.locator('.ctn-detail-title').innerText(),first.ko.title);
     await s.page.setViewportSize({width:1440,height:900});
     await s.hub.locator('.ctn-hub-tabs').waitFor();
     assert.equal(new URL(s.page.url()).hash,hash);
    }
    await finish(s,'encoded article direct link and reload '+width);
   }
   for(const [name,source,path] of [
    ['missing',feed,'#/news/article/missing'],
    ['malformed',feed,'#/news/article/%ZZ'],
    ['held',{...feed,articles:[{...first,status:'held'}]},hash],
    ['withdrawn',{...feed,archive:[{...first,status:'withdrawn'}]},hash],
    ['no feed',null,hash]
   ]){
    const s=await appPage({feed:source,width:390,hash:path});
    await s.hub.locator('.ctn-detail-title[role="status"]').waitFor();
    assert.equal(await s.hub.locator('.ctn-paragraph').count(),0);
    assert.equal(await s.hub.locator('.ctn-hub-tabs').isVisible(),source!==null);
    await finish(s,'unavailable article '+name);
   }
   const s=await appPage({feed:{...feed,articles:[],archive:[{...first,status:'archived'}]},hash});
   await s.hub.locator('.ctn-detail-title').waitFor();
   assert.equal(await s.hub.locator('.ctn-detail-title').innerText(),first.ko.title);
   await finish(s,'archived article permalink');
 }
 {
  const base=projection.articles[0];
  const make=(id,ko,en,date,status='active',competition='league',teams=[])=>({...base,id,status,competition,club:false,teams,publishedAt:date,acceptedAt:date,firstPublishedAt:null,updatedAt:date,ko:{title:ko,subtitle:'검증 소식',paragraphs:['기사 본문']},en:{title:en,subtitle:'Verified report',paragraphs:['Article body']}});
  const current=make('search-current','칠룸바 경기','Chilumba match','2026-11-30T18:00:00.000Z','active','league',['Chilumba Barracks FC']);
  const older=make('search-old','과거 치주물루','Historic Chizumulu','2026-10-01T10:00:00.000Z','archived','faCup2627',['Chizumulu United FC']);
  const revoked=make('search-revoked','비공개 비밀','Secret withdrawn','2026-11-01T10:00:00.000Z','withdrawn');
  const held=make('search-held','보류 비밀','Secret held','2026-11-01T10:00:00.000Z','held');
  const archive=[current,older,revoked,held,{...revoked,status:'active'}];
  const feed={...appPreview,articles:[current,{...held,status:'active'}],archive};
  const s=await appPage({feed,hash:'#/news',theme:'dark'});
  const {page,hub}=s,search=hub.locator('#chitekoArticleSearch'),dates=hub.locator('#chitekoArticleMonth'),toggle=hub.locator('#chitekoIncludeArchive');
  await search.waitFor();
  assert.equal(await hub.locator('.ctn-story').count(),1);
  await search.fill('CHILUMBA barracks');
  assert.equal(await hub.locator('.ctn-story').count(),1);
  await search.fill('과거');
  assert.equal(await hub.locator('.ctn-story-title').innerText(),older.ko.title);
  await hub.locator('.ctn-read').click();
  await hub.locator('.ctn-detail-title').waitFor();
  assert.equal(new URL(page.url()).hash,'#/news/article/search-old');
  await page.goBack();
  await search.waitFor();assert.equal(await search.inputValue(),'과거');
  await hub.locator('#chitekoReportTab').click();await reportVisible(page,true);
  await hub.locator('#chitekoNewsTab').click();assert.equal(await search.inputValue(),'과거');
  await search.fill('Secret');
  await hub.locator('.ctn-empty').waitFor();
  assert.equal(await hub.locator('.ctn-story').count(),0);
  await search.fill('');
  await hub.locator('.ctn-search-toggle').click();
  await dates.selectOption('2026-10');
  assert.equal(await hub.locator('.ctn-story-title').innerText(),older.ko.title);
  await dates.selectOption('2026-12');
  assert.equal(await hub.locator('.ctn-story-title').innerText(),current.ko.title);
  await dates.selectOption('');
  await toggle.check();assert.equal(await hub.locator('.ctn-story').count(),2);
  await hub.locator('[data-category="faCup2627"]').click();
  assert.equal(await hub.locator('.ctn-story-title').innerText(),older.ko.title);
  await page.locator('#moreLanguageBtn').click();
  await page.locator('dialog[data-ue-sheet="language"][open]').getByRole('button',{name:'English',exact:true}).click();
  assert.equal(await hub.locator('.ctn-story-title').innerText(),older.en.title);
  assert.equal(await toggle.isChecked(),true);
  await hub.locator('.ctn-search-reset').click();
  assert.equal(await hub.locator('.ctn-story').count(),1);
  assert.equal(await search.inputValue(),'');
  await page.screenshot({path:out+'/hub-search-dark.png'});
  await finish(s,'bilingual search, public archive, revoked exclusion, date zone, categories and history');
  const many=Array.from({length:45},(_,i)=>make('archive-'+i,'과거 기사 '+i,'Past story '+i,'2026-10-01T10:00:00.000Z','archived'));
  const p=await appPage({feed:{...appPreview,articles:[],archive:[...many,many[0]]},hash:'#/news',width:1024,language:'en'});
  await p.hub.locator('.ctn-search-toggle').click();
  await p.hub.locator('#chitekoIncludeArchive').check();
  assert.equal(await p.hub.locator('.ctn-story').count(),20);
  assert.equal(await p.hub.locator('.ctn-search-count').innerText(),'45 articles');
  await p.hub.locator('.ctn-search-more').evaluate(button=>button.click());assert.equal(await p.hub.locator('.ctn-story').count(),40);
  await p.hub.locator('.ctn-search-more').evaluate(button=>button.click());assert.equal(await p.hub.locator('.ctn-story').count(),45);
  assert.equal(await p.hub.locator('.ctn-search-more').isVisible(),false);
  await p.hub.locator('#chitekoArticleSearch').fill('past story 44');
  assert.equal(await p.hub.locator('.ctn-story').count(),1);
  assert.equal(await p.page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true);
  await finish(p,'bounded archive rendering, deduplication and search beyond first page');
  const mobile=await appPage({feed,width:390,hash:'#/news/article/search-old'});
  await mobile.hub.locator('.ctn-detail-title').waitFor();
  assert.equal(await mobile.hub.locator('.ctn-hub-search').count(),0);
  assert.equal(await mobile.hub.locator('.ctn-hub-tabs').isVisible(),true);
  await finish(mobile,'mobile permalink does not add search or archive menu');
 }
 {
  // Instrument only DateTimeFormat creation and search normalization, not wall time.
  // The real 72-sample workflow records timing separately.
  const base=projection.articles[0];
  const many=Array.from({length:80},(_,i)=>({...base,id:'perf-news-'+i,status:'archived',ko:{...base.ko,title:'검색전용 '+i},en:{...base.en,title:'Unique archive '+i}}));
  const feed={...appPreview,articles:[base],archive:many};
  const s=await appPage({feed,hash:'#/news',setup:page=>page.addInitScript(()=>{
   window.ctnProbe={formatters:0,normalize:0};
   const Original=Intl.DateTimeFormat;
   Intl.DateTimeFormat=new Proxy(Original,{construct(target,args,newTarget){
    if(args[1]?.timeZone==='Asia/Seoul'||args[1]?.timeZone==='Africa/Blantyre')window.ctnProbe.formatters++;
    return Reflect.construct(target,args,newTarget);
   }});
   const norm=String.prototype.normalize;
   String.prototype.normalize=function(...args){
    if(args[0]==='NFKC'&&String(this).includes('Unique archive'))window.ctnProbe.normalize++;
    return norm.apply(this,args);
   };
  })});
  const {page,hub}=s;
  await hub.locator('#chitekoArticleSearch').waitFor();
  assert.equal(await page.evaluate(()=>window.ctnProbe.normalize),0);
  const before=await page.evaluate(()=>window.ctnProbe.formatters);
  await hub.locator('.ctn-search-toggle').click();
  await hub.locator('#chitekoIncludeArchive').check();
  assert.equal(await hub.locator('.ctn-story').count(),20);
  assert.equal(await page.evaluate(()=>window.ctnProbe.normalize),0);
  await hub.locator('#chitekoArticleSearch').fill('unique archive');
  assert.equal(await hub.locator('.ctn-search-count').innerText(),'80건');
  assert.equal(await page.evaluate(()=>window.ctnProbe.normalize),80);
  await hub.locator('#chitekoArticleSearch').fill('unique archive 79');
  assert.equal(await hub.locator('.ctn-story').count(),1);
  assert.equal(await page.evaluate(()=>window.ctnProbe.normalize),80);
  assert.ok(await page.evaluate(n=>window.ctnProbe.formatters-n<=2,before));
  await finish(s,'lazy archive index and reusable date formatters');
 }
 {
  // Network-only public feed fixture; no global preview feed or real network.
  const asPublic=({publishedAt,...a})=>({id:a.id,status:a.status,type:a.type,competition:a.competition,club:!!a.club,importance:a.importance,points:a.points,acceptedAt:publishedAt,firstPublishedAt:null,updatedAt:a.updatedAt,visibleSince:a.visibleSince,ko:a.ko,en:a.en,links:a.links||[],teams:a.teams||[],eventDate:a.eventDate||null,videoUploadedAt:a.videoUploadedAt||null});
  const article=asPublic(projection.articles[0]);
  const body=JSON.stringify({version:1,preview:false,revision:'a'.repeat(64),sourceCommit:'b'.repeat(40),generatedAt:B,publicationId:1,articles:[article],archive:[article],crestByTeam:projection.crestByTeam});
  const hash=createHash('sha256').update(body).digest('hex');
  const setup=(bad=false)=>async page=>{
   await page.addInitScript(()=>{window.UTD_CHITEKO_PUBLIC_FEED_ENABLED=true;});
   await page.route('**/publication.json',r=>r.fulfill({json:{version:1,commit:'c'.repeat(40),chitekoNewsSha256:bad?'d'.repeat(64):hash}}));
   await page.route('**/chiteko-news-feed.json',r=>r.fulfill({contentType:'application/json',body}));
  };
  const desktop=await appPage({feed:null,hash:'#/news',setup:setup()});
  await desktop.hub.locator('.ctn-story-title').waitFor();
  assert.equal(await desktop.hub.locator('.ctn-story-title').first().innerText(),article.ko.title);
  await desktop.hub.locator('.ctn-read').first().click();
   assert.equal(await desktop.page.locator('.ctn-dialog').isVisible(),false);
  await desktop.hub.locator('.ctn-detail-title').waitFor();
  assert.equal(desktop.requests.filter(u=>u.includes('chiteko-news-feed.json')).length,1);
  await finish(desktop,'verified public feed desktop and memory cache');
  const mobile=await appPage({feed:null,width:390,hash:'#/news/article/'+encodeURIComponent(article.id),setup:setup()});
  await mobile.hub.locator('.ctn-detail-title').waitFor();
  assert.equal(await mobile.hub.locator('.ctn-detail-title').innerText(),article.ko.title);
  assert.equal(await mobile.hub.locator('.ctn-hub-tabs').isVisible(),true);
  await finish(mobile,'verified public feed mobile permalink');
  const invalid=await appPage({feed:null,width:390,hash:'#/news/article/'+encodeURIComponent(article.id),setup:setup(true)});
  await invalid.hub.locator('.ctn-detail-title[role="status"]').waitFor();
  assert.equal(await invalid.hub.locator('.ctn-paragraph').count(),0);
  await finish(invalid,'public feed checksum failure hides body');
  const disabled=await appPage({feed:null,width:390,hash:'#/news/article/'+encodeURIComponent(article.id)});
  await disabled.hub.locator('.ctn-detail-title[role="status"]').waitFor();
  assert.equal(disabled.requests.filter(u=>u.includes('chiteko-news-feed.json')).length,0);
  await finish(disabled,'production flag absent no feed request');

  // A failed publication must never send news-labelled controls to the weekly report.
  for(const width of [390,1440]){
   let bad=true;
   const s=await appPage({feed:null,width,setup:async page=>{
    await page.addInitScript(({newsKey})=>{
     window.UTD_CHITEKO_PUBLIC_FEED_ENABLED=true;
     localStorage.setItem(newsKey,String(Number.MAX_SAFE_INTEGER));
    },{newsKey});
    await page.route('**/publication.json',r=>r.fulfill({json:{version:1,commit:'c'.repeat(40),chitekoNewsSha256:bad?'d'.repeat(64):hash}}));
    await page.route('**/chiteko-news-feed.json',r=>r.fulfill({contentType:'application/json',body}));
   }});
   await s.page.locator(width===390?'.ue-news':'#viewReportBtn').click();
   await s.hub.locator('#chitekoNewsLoadError').waitFor();
   assert.equal(new URL(s.page.url()).hash,'#/news');
   assert.equal(await s.page.locator('#reportView').isVisible(),false);
   assert.equal(await reportLabel(s.page),'Chiteko News');
   bad=false;
   await s.hub.locator('#chitekoNewsLoadError button').click();
   await s.hub.locator('.ctn-story-title').first().waitFor();
   assert.equal(await s.hub.locator('#chitekoNewsLoadError').count(),0);
   assert.equal(await s.hub.locator('.ctn-story-title').first().innerText(),article.ko.title);
   assert.equal(new URL(s.page.url()).hash,'#/news');
   await s.hub.locator('#chitekoReportTab').click();
   await reportVisible(s.page,true);
   await finish(s,'public news checksum failure, retry and explicit report tab at '+width+'px');
  }
  {
   const s=await appPage({hash:'#/news',setup:page=>page.route('**/chiteko-news-popup.css?v=*',r=>r.abort())});
   await s.hub.locator('#chitekoNewsLoadError').waitFor();
   assert.equal(new URL(s.page.url()).hash,'#/news');
   assert.equal(await s.page.locator('#reportView').isVisible(),false);
   await s.page.unroute('**/chiteko-news-popup.css?v=*');
   await s.hub.locator('#chitekoNewsLoadError button').click();
   await s.hub.locator('.ctn-story-title').first().waitFor();
   assert.equal(new URL(s.page.url()).hash,'#/news');
   await finish(s,'news permalink stylesheet failure remains on news and retries');
  }
 }
 if(process.env.CHITEKO_ASSET_ROOT&&existsSync(resolve(root,'chiteko-news-feed.json'))){
  const {compileHeadlineProjection}=await import('../automation/chiteko-news/headline-engine.mjs');
  const {articleLines}=await import('../chiteko-news-popup.js');
  // A headline may change, but the original body and the site's existing display formatting must both survive the build.
  const original='같은 대회에서 두 팀이 앞서 맞붙은 날은 2026-08-16이다. 당시 스코어는 마푸 스타즈 기준 1-2였다.';
  const result={type:'result',ko:{paragraphs:['앞 문장. '+original]}};
  assert.deepEqual(articleLines(result,'ko'),['앞 문장. 2026년 8월 16일 맞대결에서는 마푸 스타즈가 1–2로 졌다.']);
  assert.deepEqual(result.ko.paragraphs,['앞 문장. '+original]);
  const bytes=readFileSync(resolve(root,'chiteko-news-feed.json'));
  const publicFeed=JSON.parse(bytes);
  const hash=createHash('sha256').update(bytes).digest('hex');
  const {projection:{edits}}=compileHeadlineProjection(publicFeed,actual,hash);
  const changes=new Map(edits.map(a=>[a.id,a]));
  const article=publicFeed.articles.find(a=>changes.has(a.id)&&a.type==='video')||
   publicFeed.articles.find(a=>changes.has(a.id));
  if(article){
   const revised=changes.get(article.id);
   const articlePath='#/news/article/'+encodeURIComponent(article.id);
   const clockDate=publicFeed.generatedAt.slice(0,10);
   const setup=page=>page.addInitScript(()=>{window.UTD_CHITEKO_PUBLIC_FEED_ENABLED=true;});
   for(const width of [390,1440]){
    const s=await appPage({feed:null,width,hash:'#/news',clockDate,setup});
    const {page,hub}=s;
    const search=hub.locator('#chitekoArticleSearch');
    await search.waitFor();
    await search.fill(article.ko.title);
    const link=hub.locator('.ctn-editorial-rows .ctn-read[href="'+articlePath+'"]');
    assert.equal(await link.innerText(),revised.title);
    await link.click();
    assert.equal(await hub.locator('.ctn-detail-title').innerText(),revised.title);
    assert.equal(await hub.locator('.ctn-detail time').first().getAttribute('datetime'),article.firstPublishedAt??article.acceptedAt);
    if(article.type==='video'&&article.videoUploadedAt){
     const detail=hub.locator('.ctn-detail');
     const upload=detail.locator('.ux-news-row time');
     assert.equal(await upload.getAttribute('datetime'),article.videoUploadedAt);
     const when=new Date(article.videoUploadedAt);
     for(const [zone,label] of [['Asia/Seoul','한국'],['Africa/Blantyre','말라위']]){
      const clock=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(when);
      assert.ok((await upload.innerText()).includes(label+' '+clock));
     }
     const body=await detail.innerText();
     assert.ok(body.includes(article.ko.subtitle),'the original video title is retained');
     assert.ok(!body.includes(article.videoUploadedAt),'no raw ISO timestamp in article');
     assert.doesNotMatch(body,/영상 제목:|새 공개 영상이 확인됐다/);
     assert.equal(await detail.locator('.ctn-video-external').count(),1);
    }else{
     const expected=articleLines(structuredClone(article),'ko').map(line=>
      typeof line==='string'?line:(line.group||'')+line.teams+line.time);
     assert.deepEqual(await hub.locator('.ctn-detail .ctn-paragraph').allTextContents(),expected);
    }
    const feed=await page.request.get(new URL('chiteko-news-feed.json',page.url()).href);
    assert.deepEqual((await feed.json()).articles.find(v=>v.id===article.id).ko.paragraphs,article.ko.paragraphs);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    await finish(s,'built headline presentation, original search, paragraph and date parity at '+width+'px');
   }
  }
 }

 {
  const base=projection.articles[0],headline='검증된 하이브리드 주간 리포트';
  const archive=Array.from({length:30},(_,i)=>({
   id:'league:weekly-report-round'+(i+1),status:'archived',type:'weekly-report',competition:'league',
   club:true,importance:'high',points:80,acceptedAt:base.publishedAt,firstPublishedAt:null,
   updatedAt:base.updatedAt,visibleSince:base.visibleSince,
   ko:{title:headline,subtitle:'',paragraphs:['확인된 주차별 결과만 사용한 기사입니다.']},
   en:base.en,links:[],teams:[],eventDate:null,videoUploadedAt:null,hybridCopy:true
  }));
  const body=JSON.stringify({version:1,preview:false,revision:'a'.repeat(64),sourceCommit:'b'.repeat(40),
   generatedAt:B,publicationId:1,articles:[],archive,crestByTeam:{}});
  const digest=createHash('sha256').update(body).digest('hex');
  const setup=async page=>{
   await page.addInitScript(()=>{window.UTD_CHITEKO_PUBLIC_FEED_ENABLED=true;});
   await page.route('**/publication.json',r=>r.fulfill({json:{version:1,commit:'c'.repeat(40),chitekoNewsSha256:digest}}));
   await page.route('**/chiteko-news-feed.json',r=>r.fulfill({contentType:'application/json',body}));
  };
  for (const [language,width,theme] of [['ko',390,'dark'],['en',1440,'light']]) {
   const s=await appPage({feed:null,hash:'#/report',language,width,theme,setup});
   await s.page.locator('#reportView .report-headline').first().waitFor();
   const result=s.page.locator('#reportView .report-card-result');
   if(language==='ko'){
    await s.page.waitForFunction(text=>document.querySelector('.report-card-result .report-headline')?.textContent===text,headline);
    assert.equal(await result.locator('.report-paragraph').first().textContent(),'확인된 주차별 결과만 사용한 기사입니다.');
   }else assert.notEqual(await result.locator('.report-headline').textContent(),headline);
   await finish(s,'verified hybrid weekly report in '+language+' at '+width+'px');
  }
 }
 // Exercise actual automatic eligibility, then all content permutations at the dialog boundary.
 {
  const staleDate='2026-12-03';
  const setup=page=>page.route('**/chiteko-news-popup.js*',async route=>{
   const response=await route.fetch();
   await route.fulfill({response,body:(await response.text())+'\nwindow.popupModuleReadyForEligibility=true;\n'});
  });
  const s=await appPage({notice:true,freshPosts:false,clockDate:staleDate,feed:{...appPreview,preview:false},setup});
  await s.page.waitForFunction(()=>window.popupModuleReadyForEligibility===true);
  assert.equal(await s.page.locator('.ctn-dialog[open]').count(),0);
  await s.page.evaluate(()=>{location.hash='#/news';});
  await s.hub.locator('.ctn-story').first().waitFor();
  await finish(s,'stale publication keeps the full news route available without auto-opening');
 }
 {
  const page=await browser.newPage();await page.goto(url);await page.waitForFunction(()=>!!window.news);
  const matrix=await page.evaluate(async()=>{
   window.news.destroy();
   const {createChitekoNewsPopup,freshPopupStories,newsHideUntil,newBadgeUntil}=await import('./chiteko-news-popup.js');
   const now=Date.parse('2026-12-03T15:00:00.000Z');
   Date.now=()=>now;
   const times=ms=>new Date(ms).toISOString();
   const fresh={...window.props.articles[0],firstPublishedAt:times(now-3600000)};
   const edge={...fresh,firstPublishedAt:times(now-86400000+1)};
   const stale={...fresh,id:'older-story',firstPublishedAt:times(now-86400000),updatedAt:times(now)};
   const input={...fresh,id:'input-story',firstPublishedAt:null,acceptedAt:times(now-86400000+1),updatedAt:times(now)};
   const legacy={...fresh,id:'legacy-story',publishedAt:times(now),updatedAt:times(now)};
   delete legacy.firstPublishedAt;
   const future={...fresh,id:'future-story',firstPublishedAt:times(now+1)};
   const row={homeEn:'Raiply FC',awayEn:'Jenda United FC',labelKo:'리그',labelEn:'League',timeKo:'22:00 KST',timeEn:'15:00 CAT'};
   const result={...row,homeEn:'Result A FC',awayEn:'Result B FC',score:[2,1]};
   const live={...row,homeEn:'Live A FC',awayEn:'Live B FC',score:[1,0],live:true};
   const ranked=[stale,...Array.from({length:8},(_,index)=>({...stale,id:'ranked:'+index}))];
   const data=[];
   for(let bits=0;bits<8;bits++){
    const popup=createChitekoNewsPopup({automatic:true,articles:ranked,archive:bits&4?[fresh]:[],
     matchday:{date:'2026-12-04',yesterday:'2026-12-03',matches:bits&1?[row,live,result]:[],results:bits&2?[result]:[]}});
    const open=await popup.open(),d=popup.dialog;
    data.push({open,groups:d.querySelectorAll('.ctn-score-group').length,stories:d.querySelectorAll('.ctn-popup-story').length,
     older:d.querySelectorAll('.ctn-popup-story:not(:has(.ctn-new-badge))').length,
     heading:!!d.querySelector('.ctn-content-title'),states:[...d.querySelectorAll('.ctn-score-status')].map(el=>el.textContent)});
    popup.destroy();
   }
   return {data,beforeExpiry:freshPopupStories([edge],[],false,now).length,
    expire:freshPopupStories([edge],[],false,now+1).length,
    preview:freshPopupStories([fresh],[],true,now).length,
    input:freshPopupStories([input,legacy,future],[],false,now).length,
    inputExpiry:newBadgeUntil(input,false,now+1),
    invalid:[null,'invalid','2026-02-30T12:00:00.000Z',times(now+1)].map(acceptedAt=>
     newBadgeUntil({...input,acceptedAt,publishedAt:null},false,now)),
    edited:newBadgeUntil(stale,false,now),
    todayBefore:newsHideUntil('today',now-1),todayAt:newsHideUntil('today',now),now};
  });
  for(const [bits,row] of matrix.data.entries()){
   assert.equal(row.open,bits!==0);
   assert.equal(row.groups,Number(!!(bits&1))+Number(!!(bits&2)));
   assert.equal(row.stories,bits?8:0);
   assert.equal(row.older,bits?(bits&4?7:8):0);
   assert.equal(row.heading,bits!==0);
   if(bits&1)assert.deepEqual(row.states.slice(-3),['예정','진행 중','종료']);
  }
  assert.equal(matrix.beforeExpiry,1);assert.equal(matrix.expire,0);assert.equal(matrix.preview,0);assert.equal(matrix.input,2);
  assert.equal(matrix.inputExpiry,0);assert.deepEqual(matrix.invalid,[0,0,0,0]);assert.equal(matrix.edited,0);
  assert.equal(matrix.todayBefore,matrix.now);assert.equal(matrix.todayAt,matrix.now+86400000);
  await page.close();results.push({automaticCombinations:8,publicationBoundary:true,kstMidnight:true});
 }
 for(const width of [320,360,390,412,430]){
  const options={width,height:680,notice:true,clockDate:'2026-12-02',theme:width===390?'dark':'light'};
  const s=await appPage(options);
  const {page}=s,d=page.locator('.ctn-dialog'),content=d.locator('.ctn-content');
  await d.waitFor();
  assert.equal(await page.locator('.ctn-dialog[open]').count(),1);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY),'hidden');
  const header=d.locator('.ctn-header .ctn-close');
  const pinned=(await header.boundingBox()).y;
  assert.ok(await content.evaluate(el=>el.scrollHeight>el.clientHeight));
  await content.evaluate(el=>el.scrollTop=el.scrollHeight);
  assert.ok(await content.evaluate(el=>el.scrollTop>0));
  assert.equal((await header.boundingBox()).y,pinned);
  await content.evaluate(el=>el.scrollTop=0);
  await d.screenshot({path:out+'/popup-after-'+width+'.png',animations:'disabled'});
  if(process.env.CHITEKO_NEWS_BASELINE){
   const base=await appPage({...options,baseline:process.env.CHITEKO_NEWS_BASELINE});
   await base.page.locator('.ctn-dialog').screenshot({path:out+'/popup-before-'+width+'.png',animations:'disabled'});
   await base.context.close();
  }
  const cdp=await s.context.newCDPSession(page);
  const swipe=async(x,y,dy)=>{
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   for(let step=1;step<=5;step++){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+dy*step/5}]});
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  const box=await content.boundingBox();
  await swipe(box.x+box.width/2,box.y+box.height*.72,-140);
  await page.waitForFunction(()=>document.querySelector('.ctn-content')?.scrollTop>0);
  assert.equal(await d.isVisible(),true);
  const handle=await d.locator('.ctn-sheet-handle').boundingBox();
  await swipe(handle.x+handle.width/2,handle.y+handle.height/2,125);
  await d.waitFor({state:'hidden'});
  assert.notEqual(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY),'hidden');
  await page.reload();await d.waitFor();
  const row=d.locator('.ctn-popup-story').first();
  await row.scrollIntoViewIfNeeded();
  const item=await row.boundingBox();
  await page.touchscreen.tap(item.x+item.width-7,item.y+item.height/2);
  await s.hub.locator('.ctn-detail-title').waitFor();
  await finish(s,'mobile bottom sheet, scrolling, swipe and row tap '+width);
 }
 for(const [width,language,theme,mode] of [[320,'ko','dark','today'],[1440,'en','light','week']]){
  const feed={...appPreview,preview:false};
  const clockDate='2026-12-02';
  const s=await appPage({feed,notice:true,width,language,theme,clockDate});
  const {page,hub}=s,dialog=page.locator('.ctn-dialog');
  await dialog.waitFor();
  assert.equal(await dialog.locator('.ctn-content').evaluate(el=>el.firstElementChild.classList.contains('ctn-matchday')),true);
  const teamNames=await dialog.locator('.ctn-matchday-team span').allTextContents();
  assert.ok(teamNames.includes(language==='ko'?'루베':'Lube'));
  assert.ok(teamNames.includes(language==='ko'?'치주물루':'Chizumulu'));
  assert.equal(await dialog.locator('.ctn-story:not(.ctn-video-story) .ctn-visual').count(),0);
  assert.equal(await dialog.locator('.ctn-story iframe').count(),0);
  const actions=dialog.locator('.ctn-header .ctn-header-actions');
  assert.equal(await actions.locator('.ctn-snooze').count(),2);
  assert.equal(await dialog.locator('.ctn-footer .ctn-snooze').count(),0);
  assert.equal(await dialog.locator('.ctn-footer .ctn-all').count(),1);
  assert.deepEqual(await actions.locator('button').evaluateAll(buttons=>buttons.map(b=>b.className)),['ctn-snooze','ctn-snooze','ctn-close']);
  const layout=await actions.evaluate(el=>{const parent=el.closest('.ctn-header').getBoundingClientRect();return [...el.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return r.left>=parent.left-1&&r.right<=parent.right+1&&r.top>=parent.top-1&&r.bottom<=parent.bottom+1;});});
  assert.deepEqual(layout,[true,true,true]);
  for(const dismiss of [()=>dialog.locator('.ctn-header .ctn-close').click(),()=>page.keyboard.press('Escape'),()=>page.mouse.click(1,1)]){
   await dismiss();
   await dialog.waitFor({state:'hidden'});
   assert.equal(await page.evaluate(key=>localStorage.getItem(key),newsKey),null);
   await page.reload();
   await dialog.waitFor();
  }
  const snooze=dialog.locator('.ctn-dismiss-options button').nth(mode==='today'?1:0);
  await snooze.click();
  await dialog.waitFor({state:'hidden'});
  const now=Date.parse(clockDate+'T10:00:00.000Z');
  const until=mode==='today'?Date.parse(clockDate+'T15:00:00.000Z'):now+168*3600000;
  assert.equal(await page.evaluate(key=>Number(localStorage.getItem(key)),newsKey),until);
  await page.evaluate(ms=>sessionStorage.setItem('test-popup-publication-at',new Date(ms).toISOString()),until-1);
  await page.clock.setFixedTime(new Date(until-1));
  await page.reload();
  assert.equal(await dialog.isVisible(),false);
  await page.evaluate(()=>{location.hash='#/news';});
  await hub.locator('.ctn-story').first().waitFor();
  await page.clock.setFixedTime(new Date(until));
  await page.goto(page.url().split('#')[0]);
  await page.reload();
  await dialog.waitFor();
  await finish(s,'ordinary dismissals, reload, KST/7-day boundary and manual navigation '+width);
 }
 for(const language of ['ko','en']){
  const team=['Chizumulu United FC','Lube Masters FC'];
  const article={...projection.articles[0],teams:team,
   ko:{...projection.articles[0].ko,title:'치주물루 유나이티드, 루베 마스터즈전 3-0'},
   en:{...projection.articles[0].en,title:'Chizumulu United FC beat Lube Masters 3-0'}};
  const s=await appPage({feed:{...appPreview,articles:[article],archive:[]},notice:true,width:320,language});
  const popup=s.page.locator('.ctn-dialog');
  await popup.waitFor();
  assert.equal(await popup.locator('.ctn-story-title').innerText(),
   language==='ko'?'치주물루, 루베전 3-0':'Chizumulu beat Lube 3-0');
  await popup.locator('.ctn-read').click();
  await s.hub.locator('.ctn-detail-title').waitFor();
  assert.equal(await s.hub.locator('.ctn-detail-title').innerText(),article[language].title);
  await finish(s,'popup-only club names '+language);
 }
 // Exact fixture links work in both popup and full article; no guessed IDs.
 {
  const fixture=Object.values(actual.roundsData).flat().find(m=>m.fixtureId&&!m.postponed&&!m.forfeit&&Number.isInteger(m.homeScore)&&Number.isInteger(m.awayScore));
  assert.ok(fixture);
  const article={...projection.articles[0],id:'league:'+fixture.fixtureId,competition:'league',teams:[fixture.homeEn,fixture.awayEn],eventDate:fixture.kickoffDate,
    ko:{title:'확정 경기 결과',subtitle:'경기 소식',paragraphs:['맥감독은 경기 결과를 확인했다.']},
    en:{title:'Confirmed match result',subtitle:'Match news',paragraphs:['Mcfallen Mafuta reviewed the result.']}};
  const feed={...appPreview,preview:false,articles:[article],archive:[]};
  const s=await appPage({feed,hash:'#/news/article/'+encodeURIComponent(article.id),width:390});
  const {page,hub}=s;
  const match=hub.locator('.ctn-detail-title a.ctn-inline-link');
  await match.waitFor();
  const href='#/match/id/'+encodeURIComponent(fixture.fixtureId);
  assert.equal(await match.getAttribute('href'),href);
  assert.equal(await page.evaluate(a=>window.UTDResolveNewsMatch({...a,id:'invalid',eventDate:'1900-01-01'}),article),null);
  await match.click();
  await page.locator('#matchCenterView').waitFor();
  assert.equal(new URL(page.url()).hash,href);
  await page.locator('#matchCenterView .match-center-back').click();
  await hub.locator('.ctn-coach-link').waitFor();
  await hub.locator('.ctn-coach-link').click();
  await page.locator('#playerProfileView.is-coach-profile').waitFor();
  assert.equal(new URL(page.url()).hash,'#/coach/mcfallen-mafuta');
  await page.locator('[data-coach-back]').click();
  await hub.locator('.ctn-detail-title').waitFor();
  assert.equal(new URL(page.url()).hash,'#/news/article/'+encodeURIComponent(article.id));
  await finish(s,'news fixture and coach deep links with return to article');
 }
 {
  const s=await appPage({feed:{...appPreview,preview:false},notice:true,width:390,clockDate:'2026-12-02'});
  const {page}=s,dialog=page.locator('.ctn-dialog');
  await dialog.waitFor();
  const match=dialog.locator('a.ctn-score-row.ctn-match-link').first();
  await match.waitFor();
  const href=await match.getAttribute('href');
  await match.click();
  await page.locator('#matchCenterView').waitFor();
  assert.equal(new URL(page.url()).hash,href);
  await dialog.waitFor({state:'hidden'});
  await finish(s,'popup match row opens real fixture and dismisses dialog');
 }
 // Cup-only crests must resolve in the real scoreboard, with comfortable desktop sizing.
 {
  const s=await appPage({notice:true,width:1440,clockDate:'2026-12-21'});
  const {page}=s,dialog=page.locator('.ctn-dialog');
  await dialog.waitFor();
  const row=dialog.locator('.ctn-score-row').filter({hasText:'송웨 보더 유나이티드 FC'});
  await row.waitFor();
  const crest=row.locator('img.ctn-matchday-crest').first();
  await crest.waitFor();
  assert.match(decodeURIComponent(await crest.getAttribute('src')),/송궤보더\.webp$/);
  await crest.evaluate(el=>el.decode());
  assert.ok(await crest.evaluate(el=>el.getBoundingClientRect().width>=32&&el.naturalWidth>0));
  assert.ok(await row.locator('.ctn-score-value').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=20));
  assert.ok(await row.locator('.ctn-matchday-team').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=16));
  await page.setViewportSize({width:390,height:844});
  assert.equal(await crest.evaluate(el=>el.getBoundingClientRect().width),16);
  assert.equal(await row.locator('.ctn-score-value').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)),14);
  await finish(s,'cup-only crest and responsive news scoreboard');
 }
 for(const length of [8,23,100,1000]){
  const sample=projection.articles[0];
  const articles=Array.from({length},(_,i)=>({...sample,id:'scale:'+i,teams:[],links:[],ko:{...sample.ko,title:'기사 '+i},en:{...sample.en,title:'Story '+i+' · archiveitem'+i}}));
  const s=await appPage({feed:{...appPreview,articles,archive:[]},notice:true,width:length===1000?320:1440});
  const {page,hub}=s,dialog=page.locator('.ctn-dialog');
  await dialog.waitFor();
  assert.equal(await dialog.locator('.ctn-story').count(),8);
  assert.equal(await dialog.locator('.ctn-hero').count(),1);
  await dialog.locator('.ctn-all').click();
  const cards=hub.locator('.ctn-story');
  await cards.first().waitFor();
  const firstPage=24;
  assert.equal(await cards.count(),Math.min(length,firstPage));
  const more=hub.locator('.ctn-search-more');
  if(length>firstPage){
   await more.scrollIntoViewIfNeeded();
   await page.waitForFunction(n=>document.querySelectorAll('#chitekoNewsView .ctn-story').length>n,firstPage);
  }
  for(let pageIndex=0;pageIndex<Math.ceil(length/20)&&await more.isVisible();pageIndex++){
   await more.evaluate(button=>button.click());
  }
  assert.equal(await cards.count(),length);
  await hub.locator('#chitekoArticleSearch').fill('archiveitem'+(length-1));
  assert.equal(await cards.count(),1);
  await finish(s,'popup cap and uncapped incremental reading '+length);
 }
 for(const width of [320,360,390,430,768,1024,1440,1920]){
  for(const theme of ['light','dark'])for(const language of ['ko','en']){
   const options={width,theme,language,hash:'#/news'};
   const s=await appPage(options);
   const {page,hub}=s;
   await hub.locator('.ctn-editorial-lead .ctn-read').waitFor();
   const bounds=await hub.evaluate(view=>{
    const root=view.getBoundingClientRect();
    const within=selector=>[...view.querySelectorAll(selector)].every(el=>{
     const r=el.getBoundingClientRect();
     return r.width>0&&r.left>=root.left-1&&r.right<=root.right+1;
    });
    function luminance(color){
     const rgb=color.match(/\d+(?:\.\d+)?/g).slice(0,3).map(n=>Number(n)/255)
      .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
     return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
    }
    const contrast=(fg,bg)=>{
     const a=luminance(fg),b=luminance(bg);
     return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    };
    const masthead=getComputedStyle(view.querySelector('.ctn-hub-brand'));
    const edition=getComputedStyle(view.querySelector('.ctn-edition-date'));
    const input=getComputedStyle(view.querySelector('#chitekoArticleSearch'));
    return {
     document:document.documentElement.scrollWidth<=document.documentElement.clientWidth+1,
     inside:within('.ctn-hub-brand,.ctn-editorial-story,.ctn-matchday-card,.ctn-search-toggle'),
     filters:view.querySelector('.ctn-search-toggle').getBoundingClientRect().height>=44,
     contrast:contrast(edition.color,masthead.backgroundColor)>=4.5&&contrast(input.color,input.backgroundColor)>=4.5
    };
   });
   assert.deepEqual(bounds,{document:true,inside:true,filters:true,contrast:true},JSON.stringify(options));
   const edges=await hub.evaluate(view=>{
    const brand=view.querySelector('.ctn-hub-brand').getBoundingClientRect();
    const root=view.getBoundingClientRect();
    const container=document.getElementById('mainContent');
    const main=container.getBoundingClientRect(),style=getComputedStyle(container);
    const left=main.left+parseFloat(style.paddingLeft)+parseFloat(style.borderLeftWidth);
    const right=main.right-parseFloat(style.paddingRight)-parseFloat(style.borderRightWidth);
    const sidebarNode=document.querySelector('.app-sidebar'),sidebar=sidebarNode.getBoundingClientRect();
    const equal=(a,b)=>Math.abs(a-b)<=1;
    const fullBleed=innerWidth<=880&&!document.body.classList.contains('season-archive')&&sidebarNode.classList.contains('ue-ready')&&!!document.getElementById('utdEditorialFullBleedStyles');
    return {hub:equal(brand.left,root.left)&&equal(brand.right,root.right),
     main:equal(brand.left,left)&&equal(brand.right,right),
     toolbar:[...view.querySelectorAll('.ctn-hub-toolbar,.ctn-hub-content')].every(el=>{
      const rect=el.getBoundingClientRect();return equal(rect.left,brand.left)&&equal(rect.right,brand.right);
     }),
     sidebar:fullBleed
      ? equal(sidebar.left,0)&&equal(sidebar.right,document.documentElement.clientWidth)&&brand.left>=sidebar.left&&brand.right<=sidebar.right&&equal(brand.left,left)&&equal(brand.right,right)
      : innerWidth>880||sidebar.width===0||equal(brand.left,sidebar.left)&&equal(brand.right,sidebar.right)};
   });
   assert.deepEqual(edges,{hub:true,main:true,toolbar:true,sidebar:true});
   const version=await page.evaluate(()=>window.ASSET_VERSIONS.chitekoNews);
   assert.ok(version);
   assert.ok(s.requests.some(url=>new URL(url).pathname.endsWith('/chiteko-news-hub.js')&&new URL(url).searchParams.get('v')===version));
   const mastheadGap=await hub.evaluate(view=>view.querySelector('.ctn-hub-brand').getBoundingClientRect().top-view.getBoundingClientRect().top);
   assert.ok(mastheadGap>=4&&mastheadGap<=8,'masthead inner top gap: '+mastheadGap);
   const toggle=hub.locator('.ctn-search-toggle'),optionsPanel=hub.locator('#chitekoSearchOptions');
   const toolbarBounds=await hub.locator('.ctn-hub-toolbar').evaluate(el=>{
    const nav=el.querySelector('.ctn-hub-filters').getBoundingClientRect();
    const search=el.querySelector('.ctn-hub-search').getBoundingClientRect();
    const container=el.closest('.ctn-hub');
    return {sameRow:Math.abs(nav.top-search.top)<=5,wide:parseFloat(getComputedStyle(container).width)>=800,inside:search.right<=el.getBoundingClientRect().right+1};
   });
   assert.equal(toolbarBounds.inside,true);
   assert.deepEqual(await hub.locator('.ctn-hub-tabs [role=tab]').evaluateAll(tabs=>tabs.map(tab=>tab.dataset.category??'report')),['all','club','league','faCup2627','mmbelwaCup','video','report']);
   assert.equal(await hub.locator('.ctn-hub-tabs').count(),1);
   if(toolbarBounds.wide)assert.equal(toolbarBounds.sameRow,true);
   assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   assert.equal(await optionsPanel.isVisible(),false);
   const heading=hub.locator('.ctn-content-title');
   const initialTop=await heading.evaluate(el=>el.getBoundingClientRect().top);
   await toggle.focus();
   await page.keyboard.press('Enter');
   assert.equal(await toggle.getAttribute('aria-expanded'),'true');
   assert.equal(await optionsPanel.isVisible(),true);
   assert.ok(Math.abs(await heading.evaluate(el=>el.getBoundingClientRect().top)-initialTop)<=1);
   await page.keyboard.press('Escape');
   assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   assert.equal(await optionsPanel.isVisible(),false);
   const compare=language==='ko'&&[390,1440].includes(width);
   if(compare){
    const name=width+'-'+theme;
    await hub.screenshot({path:out+'/editorial-after-'+name+'.png',animations:'disabled'});
    if(process.env.CHITEKO_NEWS_BASELINE){
     const base=await appPage({...options,baseline:process.env.CHITEKO_NEWS_BASELINE});
     await base.hub.locator('.ctn-hero .ctn-read').waitFor();
     await base.hub.screenshot({path:out+'/editorial-before-'+name+'.png',animations:'disabled'});
     await base.context.close();
    }
   }
   const article=hub.locator('.ctn-editorial-lead .ctn-read');
   await article.focus();
   await page.keyboard.press('Enter');
   await focusClass(page,'ctn-detail-title');
   assert.ok(await hub.locator('.ctn-detail time').count());
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true);
   if(compare)await hub.screenshot({path:out+'/editorial-detail-'+width+'-'+theme+'.png',animations:'disabled'});
   await hub.locator('.ctn-back').click();
   await focusClass(page,'ctn-read');
   await hub.locator('#chitekoReportTab').click();
   await reportVisible(page,true);
   const reportAligned=await hub.evaluate(view=>{
    const brand=view.querySelector('.ctn-hub-brand').getBoundingClientRect();
    const report=view.querySelector('#chitekoReportPanel').getBoundingClientRect();
    return Math.abs(brand.left-report.left)<=1&&Math.abs(brand.right-report.right)<=1;
   });
   assert.equal(reportAligned,true,'embedded report wrapper and news masthead share edges');
   await finish(s,'editorial matrix '+width+' '+theme+' '+language);
  }
 }
 {
  const sample=projection.articles[0];
  const articles=Array.from({length:100},(_,i)=>({...sample,id:'reading-'+i,teams:[],links:[],
   ko:{...sample.ko,title:'치주물루 기사 '+i},en:{...sample.en,title:'Chizumulu article '+i}}));
  const s=await appPage({feed:{...appPreview,articles,archive:[]},width:390,hash:'#/news'});
  const {page,hub}=s;
  const search=hub.locator('#chitekoArticleSearch');
  await search.fill('치주물루 기사');
  const toggle=hub.locator('.ctn-search-toggle');
  await toggle.click();
  await hub.locator('#chitekoIncludeArchive').check();
  const more=hub.locator('.ctn-search-more');
  await more.evaluate(button=>button.click());
  const link=hub.locator('.ctn-editorial-rows .ctn-read').nth(33);
  await link.evaluate(element=>element.scrollIntoView({block:'center'}));
  const original=await link.evaluate(element=>({href:element.hash,top:element.getBoundingClientRect().top}));
  await link.click();
  assert.equal(new URL(page.url()).hash,original.href);
  await hub.locator('.ctn-back').click();
  assert.equal(await search.inputValue(),'치주물루 기사');
  assert.ok(await hub.locator('#chitekoIncludeArchive').isChecked());
  await focusClass(page,'ctn-read');
  assert.ok(Math.abs(await link.evaluate(element=>element.getBoundingClientRect().top)-original.top)<=2);
  await finish(s,'scroll, focus, expanded filters and page depth restored from article');
 }
}finally{writeFileSync(out+'/report.json',JSON.stringify({results,actualPreviewCount:projection.articles.length},null,2));await browser.close();await new Promise(r=>server.close(r));}
console.log('Chiteko popup and hub browser checks: '+results.length);


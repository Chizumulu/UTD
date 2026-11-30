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
const mime={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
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
}finally{writeFileSync(out+'/report.json',JSON.stringify({results,actualPreviewCount:projection.articles.length},null,2));await browser.close();await new Promise(r=>server.close(r));}
console.log('Chiteko popup browser checks: '+results.length);

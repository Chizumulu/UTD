import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';

const base=new URL(process.env.SITE_URL||'http://127.0.0.1:8080/UTD/');
const output=process.env.PLAYER_PROFILE_OUTPUT||'/tmp/utd-player-profile-results';
mkdirSync(output,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
const feed=JSON.parse(readFileSync(new URL('../chiteko-news-feed.json',import.meta.url),'utf8'));
// Independent visual inspection of each current source: bottom of the visible arms/hands.
// Cropping must preserve at least these fractions of the original vertical image.
// Hermes is the only approved exception: preserve the raised forearm, crop the hanging arm.
const armBottom = {1:.90,2:.97,3:.92,4:.62,5:.84,6:.92,7:.82,8:.85,9:.73,10:1,11:.85,13:.78,15:.80,20:.77,21:1,22:.82,25:.88,49:.77,66:.78,77:.78,80:.79,88:.77,90:.74,98:.81,99:.77};

async function setup(width,height,colorScheme='light'){
 const ctx=await browser.newContext({viewport:{width,height},colorScheme,reducedMotion:'reduce',serviceWorkers:'block'});
 // This test runs against local site data and never sends visitor analytics.
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
 await ctx.addInitScript(f=>{localStorage.setItem('nrfa-disclaimer-hide-until',String(Date.now()+86400000));window.UTD_CHITEKO_NEWS_FEED=f;},feed);
 const p=await ctx.newPage();const faults=[];p.on('pageerror',e=>faults.push(e.message));
 return {ctx,p,faults};
}
async function dismiss(p){
 // Notices are intentionally queued and may arrive after a lazy import or
 // a document reload. Exercise their real close buttons and wait for the
 // queue to settle before clicking unrelated profile controls.
 const notices=[['dialog.ctn-dialog[open]','.ctn-close'],['#disclaimerModal','.dc-confirm'],['#newsPopupModal','.news-popup-close-x'],['#matchdayPopupModal','.matchday-popup-btn-close']];
 const deadline=Date.now()+15000;
 while(Date.now()<deadline){
  for(const [modal,btn] of notices){
   const overlay=p.locator(modal);
   if(await overlay.isVisible()){
    await overlay.locator(btn).first().click({timeout:4000});
    await overlay.waitFor({state:'hidden',timeout:4000});
   }
  }
  const queueSettled=await p.evaluate(()=>typeof automaticNoticeReady!=='undefined'&&automaticNoticeReady&&!automaticNoticePending&&automaticNotices.size===0&&automaticNoticeTimer===null);
  if(queueSettled && !(await Promise.all(notices.map(([modal])=>p.locator(modal).isVisible()))).some(Boolean))return;
  await p.waitForTimeout(150);
 }
 throw new Error('Automatic notices did not settle before the profile navigation test');
}
async function visible(p,sel){await p.locator(sel).first().waitFor({state:'visible',timeout:15000});}
async function checkPlayerSeasons(p,width){
 const open=async id=>{await p.goto(new URL('#/player/'+id,base).href,{waitUntil:'domcontentloaded'});await visible(p,'#playerProfileView');await p.waitForFunction(n=>String(desktopPlayerIdentifier)===String(n),id);};
 await open(22);
 const notes=p.locator('#dpp-panel-overview .dpp-moves');
 const facts=p.locator('#dpp-panel-overview .dpp-facts');
 const lang=await p.locator('#dpp-tab-overview').textContent();
 const ko=lang==='개요';
 assert.match(await notes.innerText(),/2024-06-30/);
 assert.match(await notes.innerText(),ko?/니웅웨전 4골/:/four goals/);
 const card=p.locator('.dpp-season-card');
 const buttons=card.locator('[data-dpp-season]');
 const currentButton=card.locator('[data-dpp-season="26/27"]');
 const pastButton=card.locator('[data-dpp-season="25/26"]');
 const career=p.locator('#dpp-panel-overview [data-dpp-career]');
 const clubCells=club=>career.locator('[data-dpp-club="'+club+'"] td').allTextContents();
 const early=card.locator('[data-dpp-season="2024"]');
 assert.equal(await buttons.count(),3);
 assert.equal(await currentButton.getAttribute('aria-pressed'),'true');
 assert.equal(await pastButton.getAttribute('aria-pressed'),'false');
 const placement=await card.evaluate(el=>{const h=el.querySelector('.dpp-season-header').getBoundingClientRect(),s=el.querySelector('.dpp-stat-strip').getBoundingClientRect(),g=el.getBoundingClientRect();return {ordered:h.bottom<=s.top+1,inside:s.bottom<=g.bottom+1,noOverflow:el.scrollWidth<=el.clientWidth+1};});
 assert.deepEqual(placement,{ordered:true,inside:true,noOverflow:true});
 const current=await p.locator('.dpp-stat-strip strong').allTextContents();
 await pastButton.click();
 assert.equal(await card.locator('[data-profile-friendly],#dppScope').count(),0,'archived season has no friendly toggle');
 assert.equal(await pastButton.getAttribute('aria-pressed'),'true');
 assert.equal(await currentButton.getAttribute('aria-pressed'),'false');
 await p.waitForFunction(()=>archiveDataReady()&&document.querySelector('#dpp-panel-overview .dpp-card-meta')?.textContent.includes('2025/26')&&document.querySelector('.dpp-stat-strip strong:nth-of-type(1)'));
 const expected=await p.evaluate(()=>ARCHIVE_2526.chizumuluMatches.filter(m=>!m.forfeit).flatMap(m=>m.scorers).filter(s=>s.n==='티모시 카타파').length);
 await p.waitForFunction(n=>document.querySelectorAll('.dpp-stat-strip strong')[2]?.textContent===String(n),expected);
 assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),['–','–',String(expected),'–']);
 await p.locator('#dpp-tab-history').click();
 const goals=await p.locator('#dpp-panel-history tbody tr td:last-child').allTextContents();
 assert.equal(goals.reduce((n,g)=>n+Number(g),0),expected);
 const g=await p.locator('#playerProfileView').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth}));
 assert.ok(g.scroll<=g.width+2,'historical player profile overflow '+width);
 await card.screenshot({path:join(output,'player-season-past-'+width+'.png'),animations:'disabled'});
 assert.equal(expected,13);
 await early.click();
 assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),['–','–','4','–']);
 assert.equal(await p.locator('#dpp-panel-history tbody tr').count(),1);
 assert.equal((await clubCells('Chizumulu United FC'))[3],String(Number(current[2])+expected+4));
 await currentButton.click();
 assert.equal(await currentButton.getAttribute('aria-pressed'),'true');
 assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),current);
 await open(1);
 assert.equal(await currentButton.getAttribute('aria-pressed'),'true');
 await pastButton.focus();await pastButton.press('Enter');
 await p.waitForFunction(()=>document.querySelectorAll('.dpp-stat-strip strong')[2]?.textContent==='0');
 assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),['–','–','0','–']);
 await open(10);
 for(const date of ['2024-05-17','2024-08-08']) assert.ok((await notes.innerText()).includes(date));
 const deyaGoals=Number((await p.locator('.dpp-stat-strip strong').allTextContents())[2]);
 await early.click();
 assert.equal((await clubCells('Chizumulu United FC'))[3],String(deyaGoals+9));
 assert.equal(await p.locator('#dpp-panel-history tbody tr').count(),2);
 assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),['–','–','3','–']);
 await open(49);
 const banyaFacts=await facts.innerText();
 assert.match(banyaFacts,/Kumbukani Chibaka/);
 assert.match(banyaFacts,/2026-05-17/);
 assert.doesNotMatch(banyaFacts,/2022/);
 assert.match(await notes.innerText(),/2022/);
 assert.equal(await career.locator('tbody tr').count(),3);
 await card.locator('[data-dpp-season="sporting-2022"]').click();
 assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),['–','–','–','–']);
 await open(98);
 const steveGoals=(await p.locator('.dpp-stat-strip strong').allTextContents())[2];
 assert.equal((await clubCells('Chizumulu United FC'))[3],steveGoals);
 assert.match(await career.innerText(),/2026년 1월 4일|4 Jan 2026/);
 await open('F9');
 assert.doesNotMatch(await facts.innerText(),/Chilobwe|칠롭웨|2026-09-27/);
 assert.equal(await buttons.count(),0);
 assert.equal(await card.locator('.dpp-season-fixed').textContent(),'2026/27');
 assert.equal(await career.locator('tbody tr').count(),1);
 for(const id of [21,4,9]){
  await open(id);
  const date=id===21?'2026-12-05':'2026-09-27';
  assert.ok((await facts.innerText()).includes(date));
  assert.match(await facts.innerText(),/2026\/27/);
  assert.equal(await notes.locator('a[href*="facebook.com"]').count()>=1,true);
  const lines=await notes.locator('li').allInnerTexts();
  assert.equal(lines.filter(s=>s.includes(date)&&/발표|announced/i.test(s)).length,1);
  assert.doesNotMatch(lines.join(' '),/영입일 미확인|Date unconfirmed/);
  const geometry=await p.locator('#playerProfileView').evaluate(el=>[el.scrollWidth,el.clientWidth]);
  assert.ok(geometry[0]<=geometry[1]+2,'history overflow #'+id+' at '+width);
  assert.equal(await pastButton.count(),0,'new arrival must not show a previous Chizumulu season');
  assert.equal(await buttons.count(),2);
  const other=card.locator('[data-dpp-season="'+(id===21?'chihame-2526':'parent-2627')+'"]');
  const live=await p.locator('.dpp-stat-strip strong').allTextContents();
  const club=id===21?'Chihame All Stars FC':'Chilobwe United FC';
  assert.deepEqual(await clubCells(club),id===21?['–','8','1','9','–']:['–','–','–','–','–']);
  const totals=await clubCells('Chizumulu United FC');
  assert.equal(totals[3],live[2]);
  assert.ok(await career.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.querySelector('.dpp-table-wrap').scrollWidth<=el.querySelector('.dpp-table-wrap').clientWidth+1),'career table overflow '+width);
  await other.click();
  assert.equal(await other.getAttribute('aria-pressed'),'true');
  assert.equal(await p.locator('#playerProfileView #dppScope,#playerProfileView .ur-form').count(),0);
  assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),['–','–',id===21?'9':'–','–']);
  assert.deepEqual(await clubCells('Chizumulu United FC'),totals);
  if(id===21){
   const rows=p.locator('#dpp-panel-history tbody tr');
   assert.equal(await rows.count(),9);
   assert.equal(await rows.filter({hasText:'2026-01-04'}).count(),1);
   assert.equal(await rows.filter({hasText:/브와브와|Bwabwa/}).count(),1);
   await career.screenshot({path:join(output,'career-'+width+'.png'),animations:'disabled'});
  }else{
   assert.match(await p.locator('#dpp-panel-overview .dpp-card-meta').first().innerText(),/원소속팀|Parent club/);
   assert.equal(await p.locator('#dpp-panel-history tbody tr').count(),0);
  }
  await currentButton.click();
  assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),live);
 }
}
async function checkStaffCards(p,width){
 await visible(p,'#teamInfoStaffTab .ti-staff-grid-core');
 const staff=p.locator('#teamInfoStaffTab');
 assert.equal(await staff.locator('.ti-staff-member.is-core').count(),4);
 assert.equal(await staff.locator('.ti-staff-member.is-support').count(),7);
 assert.equal(await staff.locator('.ti-staff-member .ti-staff-avatar svg').count(),11);
 const geometry=await staff.evaluate(e=>{
  const core=e.querySelector('.ti-staff-grid-core'),support=e.querySelector('.ti-staff-grid-support');
  return {core:getComputedStyle(core).gridTemplateColumns.split(' ').length,support:getComputedStyle(support).gridTemplateColumns.split(' ').length,client:e.clientWidth,scroll:e.scrollWidth};
 });
 assert.equal(geometry.core,width>=1024?4:2);
 assert.equal(geometry.support,width>=1400?4:width>=1024?3:2);
 assert.ok(geometry.scroll<=geometry.client+2,JSON.stringify(geometry));
 // A single photo entry covers both of Robert Phiri's roles; preserve the real portrait.
 const originalRobertPortrait=await p.evaluate(()=>staffPortraits['Robert Phiri']);
 assert.ok(originalRobertPortrait,'Robert Phiri has a registered staff portrait');
 await p.waitForFunction(src=>{
  const images=[...document.querySelectorAll('#teamInfoStaffTab img')];
  return images.filter(i=>i.getAttribute('src')===src&&!i.hidden&&i.naturalWidth>0).length===2;
 },originalRobertPortrait);
 try{
  await p.evaluate(()=>{staffPortraits['Robert Phiri']='dd.svg';renderTeamStaffTab();});
  await p.waitForFunction(()=>{
   const images=[...document.querySelectorAll('#teamInfoStaffTab img')];
   return images.filter(i=>i.getAttribute('src')==='dd.svg').length===2&&images.some(i=>i.getAttribute('src')==='./감독.png')&&images.every(i=>!i.hidden&&i.naturalWidth>0);
  });
 }finally{
  await p.evaluate(src=>{staffPortraits['Robert Phiri']=src;renderTeamStaffTab();},originalRobertPortrait);
 }
 const coachImage=staff.locator('.has-coach-profile .ti-staff-avatar img');
 await coachImage.waitFor({state:'visible',timeout:15000});
 await coachImage.evaluate(img=>img.decode());
 const portrait=await coachImage.evaluate(img=>{
   const card=img.parentElement.getBoundingClientRect(),photo=img.getBoundingClientRect();
   return {cardWidth:card.width,cardHeight:card.height,photoWidth:photo.width,photoHeight:photo.height,
     left:photo.left-card.left,right:card.right-photo.right,top:photo.top-card.top,
     ratio:img.naturalHeight/img.naturalWidth,objectFit:getComputedStyle(img).objectFit};
 });
 // The pre-clipped source must overscan both card sides on desktop as well as mobile.
 assert.ok(portrait.photoWidth>=portrait.cardWidth*1.02 && portrait.left<=0 && portrait.right<=0,JSON.stringify({width,portrait}));
 assert.ok(Math.abs(portrait.photoHeight/portrait.photoWidth-portrait.ratio)<0.02,JSON.stringify(portrait));
 assert.ok(portrait.photoHeight>portrait.cardHeight && portrait.top<=1 && portrait.top>=-portrait.cardHeight*.03,JSON.stringify(portrait));
 assert.equal(portrait.objectFit,'contain');
 await p.locator('#teamInfoStaffTab').screenshot({path:join(output,'staff-'+width+'.png'),animations:'disabled'});
}
async function checkCoachProfile(p,width){
 // The coach uses the archive data, not the optional archive-view renderer.
 assert.equal(await p.evaluate(()=>!!window.__utdArchiveView),false,'cold coach entry without archive UI');
 const coachErrors=[];const onCoachError=e=>coachErrors.push(e.message);
 p.on('pageerror',onCoachError);
 try{
   await p.locator('#teamInfoStaffTab .coach-profile-link').click();
   await visible(p,'#playerProfileView.is-coach-profile');
 }catch(error){
   throw new Error('Coach profile cold entry failed; browser errors: '+JSON.stringify(coachErrors),{cause:error});
 }finally{p.off('pageerror',onCoachError);}
 assert.equal(await p.evaluate(()=>!!window.__utdArchiveView),false,'coach does not load archive UI');
 await p.waitForFunction(()=>location.hash==='#/coach/mcfallen-mafuta');
 assert.equal(await p.locator('[data-coach-tab]').count(),6);
 assert.match(await p.locator('#coach-panel-overview .dpp-facts').innerText(),/말라위|Malawi/);
 assert.match(await p.locator('#coach-panel-overview .dpp-facts').innerText(),/C등급 라이센스 지도자|C licence/);
 assert.match(await p.locator('.is-coach-profile .dpp-tags').innerText(),/C등급 라이센스 지도자|C licence/);
 await p.waitForFunction(()=>document.querySelector('.is-coach-profile .dpp-portrait img')?.naturalWidth>0);
 const framing=await p.locator('.is-coach-profile .dpp-portrait img').evaluate(img=>{
   const slot=img.parentElement.getBoundingClientRect(),photo=img.getBoundingClientRect(),style=getComputedStyle(img);
   const scale=Math.min(photo.width/img.naturalWidth,photo.height/img.naturalHeight);
   return {slotWidth:slot.width,slotHeight:slot.height,photoHeight:photo.height,photoWidth:photo.width,
     renderedWidth:img.naturalWidth*scale,renderedHeight:img.naturalHeight*scale,top:photo.top-slot.top,mask:style.maskImage,fit:style.objectFit};
 });
 assert.ok(framing.photoHeight>=framing.slotHeight*1.30 && framing.photoWidth<=framing.slotWidth+1,JSON.stringify({width,framing}));
 assert.ok(framing.renderedHeight>=framing.slotHeight*.96 && framing.top>=0 && framing.top<=framing.slotHeight*.03,JSON.stringify({width,framing}));
 assert.equal(framing.fit,'contain');
 assert.match(framing.mask,/linear-gradient/);
 await p.locator('.is-coach-profile .dpp-hero').screenshot({path:join(output,'coach-hero-'+width+'.png'),animations:'disabled'});
 const data=await p.evaluate(()=>{
   const rows=coachProfileMatches(), official=rows.filter(m=>m.season==='26/27'&&m.comp!=='friendly'),played=official.filter(m=>!m.forfeit);
   return {actual:summarizeCoachMatches(played),official:summarizeCoachMatches(official),friendly:rows.filter(m=>m.comp==='friendly').length,neutral:rows.some(m=>m.oppEn==='Mafu Stars FC'&&m.venue==='neutral')};
 });
 assert.equal(data.actual.n,data.actual.w+data.actual.d+data.actual.l);
 assert.equal(data.official.n-data.actual.n,data.official.forfeits);
 assert.ok(data.neutral);
 assert.ok(data.friendly);
 assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),[data.actual.n,data.actual.w,data.actual.d,data.actual.win].map(String));
 for(const tab of ['results','tactics','career','staff','news','overview']){
   await p.locator('[data-coach-tab="'+tab+'"]').click();
   await visible(p,'[data-coach-panel="'+tab+'"]');
   assert.equal(await p.locator('[data-coach-panel]:visible').count(),1);
   assert.equal(await p.locator('[data-coach-tab="'+tab+'"]').getAttribute('aria-selected'),'true');
   assert.equal(new URL(p.url()).hash,'#/coach/mcfallen-mafuta'+(tab==='overview'?'':'/'+tab));
   const g=await p.locator('#playerProfileView').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth}));
   assert.ok(g.scroll<=g.width+2,JSON.stringify({width,tab,g}));
 }
 // Club-level news includes match coverage even when the coach's name is absent.
 await p.locator('[data-coach-tab="news"]').click();
 await p.waitForFunction(()=>document.querySelector('#coach-panel-news [data-coach-news] .dpp-news-link'));
 const newsIds=await p.locator('#coach-panel-news .dpp-news-link').evaluateAll(links=>links.map(link=>decodeURIComponent(link.getAttribute('href').split('/').pop())));
 assert.equal(new Set(newsIds).size,newsIds.length,'coach news deduplicated');
 const clubCup=[...feed.articles,...feed.archive].find(a=>a.id==='mmbelwaCup:mmbelwa-r1-14'&&a.club===true);
 assert.ok(clubCup,'Chintheche cup result in feed');
 assert.ok(newsIds.includes(clubCup.id),'Chintheche cup win linked to head coach without name mention');
 const hasLeague=newsIds.some(id=>[...feed.articles,...feed.archive].some(a=>a.id===id&&a.club===true&&a.competition==='league'));
 const hasFa=newsIds.some(id=>[...feed.articles,...feed.archive].some(a=>a.id===id&&a.club===true&&a.competition==='faCup2627'));
 assert.ok(hasLeague&&hasFa,'league and FA Cup news linked');
 const notClub=[...feed.articles,...feed.archive].find(a=>a.competition==='mmbelwaCup'&&a.club===false);
 assert.ok(notClub&&!newsIds.includes(notClub.id),'other club cup news excluded');
 const policy=await p.evaluate(()=>{
   const match={club:true,competition:'mmbelwaCup',ko:{title:'경기 결과'}};
   return [coachRelatedNewsArticle(match),coachRelatedNewsArticle({...match,club:false}),
     coachRelatedNewsArticle({club:true,competition:'video',ko:{subtitle:'음벨와컵 1라운드 골모음'}}),
     coachRelatedNewsArticle({club:true,competition:'video',ko:{subtitle:'구단 채널 새 영상'}}),
     coachRelatedNewsArticle({club:true,competition:'transfer',ko:{title:'선수 영입'}})];
 });
 assert.deepEqual(policy,[true,false,true,false,false]);
 const overviewIds=await p.locator('#coach-panel-overview .dpp-news-link').evaluateAll(links=>links.map(link=>decodeURIComponent(link.getAttribute('href').split('/').pop())));
 assert.deepEqual(overviewIds,newsIds.slice(0,3),'overview and news tab share the same relevance rules');
 await p.locator('[data-coach-tab="results"]').click();
 // The archive is loaded lazily; wait for it before checking season aliases.
 await p.waitForFunction(()=>typeof ARCHIVE_2526!=='undefined'&&coachProfileMatches().some(m=>m.season==='25/26'));
 const opponentTable=p.locator('#coach-panel-results .dpp-card').filter({has:p.locator('h3',{hasText:/^상대 구단별 실제 경기$|^Head-to-head played matches$/})}).locator('tbody tr');
 const expected=await p.evaluate(()=>{
   const rows=coachProfileMatches().filter(m=>!m.forfeit&&m.comp!=='friendly');
   const past='Chihame All Stars',current='Chihame All Stars FC';
   const koPast=archiveKoName(past),koCurrent=leagueData.find(t=>t.nameEn===current).nameKo;
   const names={all:isKorean?koCurrent:current,old:isKorean?koPast:past,new:isKorean?koCurrent:current,
     pastLabel:isKorean?koPast:past,currentLabel:isKorean?koCurrent:current};
   const matchPast=rows.filter(m=>m.season==='25/26'&&m.oppEn===past),matchCurrent=rows.filter(m=>m.season==='26/27'&&m.oppEn===current);
   const line=(name,ms)=>{const s=summarizeCoachMatches(ms);return [name,s.n,s.w,s.d,s.l,s.win].map(String);};
   const groups=coachOpponentGroups(rows,'all');
   // Check every confirmed historical alias, not merely the Chihame example;
   // current entries must never be remapped using the old season's names.
   const aliasChecks=Object.entries(ARCHIVE_ALIAS_MAP).map(([oldName,newName])=>{
     const a={season:'25/26',oppEn:oldName,oppKo:archiveKoName(oldName)}, b={season:'26/27',oppEn:newName};
     return {oldName,newName,combined:coachOpponentGroups([a,b],'all').map(g=>[g.nameEn,g.matches.length]),
       oldOnly:coachOpponentGroups([a],'25/26').map(g=>g.nameEn),
       currentIdentity:coachOpponentGroups([{...a,season:'26/27'}],'all').map(g=>g.nameEn)};
   });
   return {names,all:line(names.all,[...matchPast,...matchCurrent]),old:line(names.old,matchPast),new:line(names.new,matchCurrent),
     oldCount:matchPast.length,newCount:matchCurrent.length,grouped:groups.reduce((n,g)=>n+g.matches.length,0),total:rows.length,
     separate:groups.some(g=>g.nameEn==='Ekwendeni Hardnockers FC'),aliasChecks};
 });
 assert.ok(expected.oldCount&&expected.newCount,'both Chihame seasons have actual games');
 assert.equal(expected.grouped,expected.total,'no games lost or counted twice');
 assert.ok(expected.separate,'distinct Ekwendeni Hardnockers preserved');
 for(const a of expected.aliasChecks){
   assert.deepEqual(a.combined,[[a.newName,2]],a.oldName+' canonical identity');
   assert.deepEqual(a.oldOnly,[a.oldName],a.oldName+' historical display');
   assert.deepEqual(a.currentIdentity,[a.oldName],a.oldName+' current name not remapped');
 }
 const rowsFor=async name=>{
   const rows=await opponentTable.evaluateAll(rs=>rs.map(r=>Array.from(r.cells,c=>c.textContent.trim())));
   return rows.filter(c=>c[0]===name);
 };
 assert.deepEqual(await rowsFor(expected.names.all),[expected.all]);
 assert.deepEqual(await rowsFor(expected.names.pastLabel),[]);
 await p.locator('#coachSeason').selectOption('25/26');
 assert.deepEqual(await rowsFor(expected.names.old),[expected.old]);
 assert.deepEqual(await rowsFor(expected.names.currentLabel),[]);
 await p.locator('#coachSeason').selectOption('26/27');
 assert.deepEqual(await rowsFor(expected.names.new),[expected.new]);
 assert.deepEqual(await rowsFor(expected.names.pastLabel),[]);
 const friendlySwitch=p.locator('[data-profile-friendly]');
 assert.equal(await friendlySwitch.getAttribute('aria-checked'),'false');
 assert.equal(await p.locator('#coachCompetition option[value="friendly"]').count(),0);
 await friendlySwitch.click();
 assert.equal(await friendlySwitch.getAttribute('aria-checked'),'true');
 const withFriendly=await p.evaluate(()=>summarizeCoachMatches(coachProfileMatches().filter(m=>m.season==='26/27'&&!m.forfeit)));
 assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),[withFriendly.n,withFriendly.w,withFriendly.d,withFriendly.win].map(String));
 await p.locator('#coachCompetition').selectOption('friendly');
 assert.equal(await p.locator('#coachCompetition').inputValue(),'friendly');
 await friendlySwitch.press('Space');
 assert.equal(await friendlySwitch.getAttribute('aria-checked'),'false');
 assert.equal(await p.locator('#coachCompetition').inputValue(),'all');
 assert.equal(await p.locator('#coachCompetition option[value="friendly"]').count(),0);
 assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),[data.actual.n,data.actual.w,data.actual.d,data.actual.win].map(String));
 await p.screenshot({path:join(output,'coach-results-'+width+'.png'),animations:'disabled',fullPage:true});
 await p.reload({waitUntil:'domcontentloaded'});await dismiss(p);
 await visible(p,'#coach-panel-results');
 await p.locator('[data-coach-back]').click();
 await visible(p,'#squadView');
 await dismiss(p);
 assert.equal(await p.locator('#playerProfileView').isVisible(),false);
}
async function checkCareerRetry(){
 const {ctx,p,faults}=await setup(768,1024,'dark');
 try{
  let requests=0;
  await p.route(/\/archive-2526\.js(?:\?|$)/,async route=>{
   requests++;
   if(requests===1)return route.abort();
   await new Promise(resolve=>setTimeout(resolve,250));
   await route.continue();
  });
  const url=new URL(base);url.searchParams.set('lang','ko');url.hash='/player/21';
  await p.goto(url.href,{waitUntil:'domcontentloaded'});await dismiss(p);
  const table=p.locator('#dpp-panel-overview [data-dpp-career]');
  const retry=table.locator('[data-dpp-season-retry]');
  await retry.waitFor({state:'visible',timeout:15000});
  assert.deepEqual(await table.locator('tbody tr:last-child td').allTextContents(),['–','–','–','–','–']);
  await retry.click();
  await p.locator('[data-dpp-season="chihame-2526"]').click();
  await p.waitForFunction(()=>document.querySelectorAll('.dpp-stat-strip strong')[2]?.textContent==='9');
  assert.equal(requests,2);
  assert.equal(await retry.count(),0);
  assert.equal(await p.locator('[data-dpp-season="chihame-2526"]').getAttribute('aria-pressed'),'true');
  assert.deepEqual(faults,[]);
  console.log('PASS player career archive failure and retry 768 dark');
 }finally{await ctx.close()}
}
try{
 await checkCareerRetry();
 for(const [width,height,scheme] of [[1440,900,'light'],[1280,900,'dark']]){
  const {ctx,p,faults}=await setup(width,height,scheme);
  try{
   await p.goto(new URL('#/club/chizumulu-united-fc/squad',base).href,{waitUntil:'domcontentloaded'});await dismiss(p);
   await visible(p,'#squadView');
   await checkStaffCards(p,width);
   if(width===1440||width===390) await checkCoachProfile(p,width);
   const first=await p.evaluate(()=>squadData.find(x=>x.number===21)||squadData.find(x=>x.number!=null));
   const selector='#squadView .squad-card[data-player-number="'+first.number+'"],#squadView .squad-pcard[data-player-number="'+first.number+'"],#squadView .sqt-row[data-player-key="'+first.number+'"]';
   await p.locator(selector.split(',').map(s=>s+':visible').join(',')).first().click({timeout:15000});
   await visible(p,'#playerProfileView');
   await p.waitForFunction(id=>location.hash==='#/player/'+id,String(first.number));
   assert.equal(await p.locator('#squadPlayerModal').isVisible(),false);
   assert.equal(await p.locator('#squadView').isVisible(),false);
   assert.match(await p.locator('#dpp-panel-overview .dpp-facts').innerText(),/국적\s*말라위/);
   await p.waitForFunction(()=>{const img=document.querySelector('#dpp-player-photo');return img&&!img.hidden&&img.naturalWidth>0});
   const fixtureStats=await p.evaluate(()=>{const c=findProfilePlayer(desktopPlayerIdentifier),s=getDesktopPlayerStats(c);return {total:s.total,official:s.official,fa:s.fa,mmbelwa:s.mmbelwa,cup:s.cup,other:s.otherCup};});
   for(const key of ['appearances','starts','goals','assists'])assert.equal(fixtureStats[ 'cup'][key]||0,(fixtureStats.fa[key]||0)+(fixtureStats.mmbelwa[key]||0)+(fixtureStats.other[key]||0),key);
   const numbers=await p.locator('.dpp-stat-strip strong').allTextContents();
   assert.deepEqual(numbers,['appearances','starts','goals','assists'].map(k=>String(fixtureStats.official[k]||0)));
   const friendlySwitch=p.locator('#dppScope [data-comp="total"]');
  const officialButton=p.locator('#dppScope [data-comp="official"]');
  assert.equal(await officialButton.getAttribute('aria-pressed'),'true');
  assert.equal(await p.locator('#dppScope [data-comp]').count(),5);
   const friendlyRow=p.locator('#dpp-panel-overview th[scope="row"]').filter({hasText:/^친선경기$|^Friendly$/});
   assert.equal(await friendlySwitch.getAttribute('aria-pressed'),'false');
   assert.equal(await friendlyRow.count(),0);
   assert.equal(await p.evaluate(()=>getDesktopPlayerStats(findProfilePlayer(desktopPlayerIdentifier)).histories.some(h=>h.cupId==='friendly')),false);
   await friendlySwitch.click();
   assert.equal(await friendlySwitch.getAttribute('aria-pressed'),'true');
   assert.equal(await friendlyRow.count(),1);
   assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),['appearances','starts','goals','assists'].map(k=>String(fixtureStats.total[k]||0)));
   await p.locator('#dpp-tab-history').click();
   assert.equal(await friendlySwitch.getAttribute('aria-pressed'),'true');
   const expectedFriendlies=await p.evaluate(()=>getDesktopPlayerStats(findProfilePlayer(desktopPlayerIdentifier),true).histories.filter(h=>h.cupId==='friendly').length);
   assert.equal(await p.locator('#dpp-panel-history .dpp-match-date + small').filter({hasText:/^친선경기$|^Friendly$/}).count(),expectedFriendlies);
   await officialButton.press('Space');
  assert.equal(await officialButton.getAttribute('aria-pressed'),'true');
   assert.equal(await friendlySwitch.getAttribute('aria-pressed'),'false');
   assert.equal(await p.locator('#dpp-panel-history .dpp-match-date + small').filter({hasText:/^친선경기$|^Friendly$/}).count(),0);
   assert.deepEqual(await p.locator('.dpp-stat-strip strong').allTextContents(),numbers);
   for(const tab of ['season','history','news','overview']){
    await p.locator('#dpp-tab-'+tab).click();
    await visible(p,'#dpp-panel-'+tab);
    assert.equal(await p.locator('#dpp-tab-'+tab).getAttribute('aria-selected'),'true');
   }
   assert.ok(await p.locator('#dpp-panel-overview [data-dpp-news] a').count(),'real related news');
   const geometry=await p.locator('#playerProfileView').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth,main:document.getElementById('mainContent').clientWidth}));
   assert.ok(geometry.scroll<=geometry.width+2,'player view does not overflow '+JSON.stringify(geometry));
   await p.screenshot({path:join(output,'desktop-'+width+'-'+scheme+'.png'),animations:'disabled',fullPage:true});
   await p.evaluate(()=>toggleLang());
   assert.equal(await p.locator('#dpp-tab-overview').textContent(),'Overview');
   assert.match(await p.locator('#dpp-panel-overview .dpp-facts').innerText(),/Nationality\s*Malawi/);
   await p.reload({waitUntil:'domcontentloaded'});await visible(p,'#playerProfileView');await dismiss(p);
   assert.equal(await p.locator('#squadPlayerModal').isVisible(),false);
   await p.goBack();await visible(p,'#squadView');
   assert.equal(await p.locator('#playerProfileView').isVisible(),false);
   await p.goto(new URL('#/player/F9',base).href,{waitUntil:'domcontentloaded'});await visible(p,'#playerProfileView');
   assert.match(await p.locator('#dpp-player-name').textContent(),/Emmanuel/i);
   assert.match(await p.locator('#dpp-panel-overview .dpp-facts').innerText(),/Nationality\s*Malawi/);
   await p.waitForFunction(()=>{const img=document.querySelector('#dpp-player-photo');return img&&!img.hidden&&img.naturalWidth>0});
   assert.equal(await p.locator('.dpp-portrait').evaluate(e=>e.classList.contains('has-cutout')),false,'former rectangular fallback has no glow');
   await p.goto(new URL('#/player/not-a-player',base).href,{waitUntil:'domcontentloaded'});await visible(p,'#squadView');
   assert.equal(await p.locator('#playerProfileView').isVisible(),false);
   // All current cutout photos: maintain the Kelvin-style framing where possible,
   // but protect the whole forearm region when the original pose sits lower.
   for(const [id,minimum] of Object.entries(armBottom)){
    const number=Number(id);
    await p.goto(new URL('#/player/'+number,base).href,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(n=>{const img=document.querySelector('#dpp-player-photo');return img&&!img.hidden&&img.naturalWidth>0&&new URL(img.src).pathname.endsWith('/'+n+'L.png')},number);
    const crop=await p.locator('#dpp-player-photo').evaluate(img=>{
     const a=img.getBoundingClientRect(),parent=img.parentElement,b=parent.getBoundingClientRect(),hero=img.closest('.dpp-hero').getBoundingClientRect(),style=getComputedStyle(img);
     const ratio=img.naturalWidth/img.naturalHeight,renderedHeight=Math.min(a.height,a.width/ratio),renderedWidth=renderedHeight*ratio;
     return {top:a.top-b.top,bottom:a.top+renderedHeight-hero.bottom,width:renderedWidth,parentWidth:b.width,parentHeight:b.height,height:renderedHeight,ratio,fit:style.objectFit,position:style.objectPosition,visibleFraction:Math.min(1,(hero.bottom-a.top)/renderedHeight),cutout:parent.classList.contains('has-cutout'),filter:style.filter,halo:getComputedStyle(parent,'::before').backgroundImage};
    });
    assert.ok(crop.top>=0&&crop.top<=crop.parentHeight*.05,'head anchored safely '+number+' '+JSON.stringify(crop));
    assert.ok(crop.visibleFraction>=minimum-.006,'all visible forearms/hands preserved '+number+' '+JSON.stringify(crop));
    assert.ok(crop.width<=crop.parentWidth+1,'no horizontal clipping '+number);
    assert.ok(crop.height>=Math.min(crop.parentHeight*.98,crop.parentWidth/crop.ratio)-1,'at least original fit scale '+number);
    assert.equal(crop.fit,'contain');
    assert.match(crop.position,/top|0%/);
    assert.equal(crop.cutout,true,'reviewed cutout '+number);
    assert.equal((crop.filter.match(/drop-shadow\(/g)||[]).length,3,'subtle rim/halo filter '+number);
    assert.match(crop.halo,/radial-gradient/);
    if(number===4||number===9){
     assert.ok(crop.bottom>10,'Kelvin/Hermes lower crop '+number);
     assert.ok(crop.width>=Math.min(crop.parentWidth,crop.parentHeight*.76)-1,'Kelvin/Hermes upper body scale '+number);
    }
    if(width===1440&&[2,4,9,22,88,90].includes(number))await p.locator('.dpp-hero').screenshot({path:join(output,'portrait-'+number+'.png'),animations:'disabled'});
   }
   await p.evaluate(()=>openSquadPlayerProfile(squadData[0].number));await visible(p,'#playerProfileView');
   await p.evaluate(()=>showCupView());await visible(p,'#cupView');assert.equal(await p.locator('#playerProfileView').isVisible(),false);
   if(width===1440) await checkPlayerSeasons(p,width);
   assert.deepEqual(faults,[]);
   console.log('PASS desktop profile '+width+' '+scheme);
  }finally{await ctx.close()}
 }
 for(const [width,scheme] of [[320,'light'],[390,'dark'],[430,'light']]){
 const {ctx,p,faults}=await setup(width,844,scheme);
 try{
  await p.goto(new URL('#/club/chizumulu-united-fc/squad',base).href,{waitUntil:'domcontentloaded'});await dismiss(p);await visible(p,'#squadView');
  await checkStaffCards(p,width);
   if(width===1440||width===390) await checkCoachProfile(p,width);
  await p.evaluate(()=>openSquadPlayerProfile(21));
  await visible(p,'#playerProfileView');
  assert.match(new URL(p.url()).hash,/player\/21$/);
  assert.equal(await p.locator('#squadPlayerModal').isVisible(),false);
  await p.waitForFunction(()=>{const img=document.querySelector('#dpp-player-photo');return img&&!img.hidden&&img.naturalWidth>0});
  assert.match(await p.locator('#dpp-player-photo').evaluate(img=>getComputedStyle(img).objectPosition),/top|0%/);
  assert.equal(await p.locator('#dpp-player-photo').evaluate(img=>(getComputedStyle(img).filter.match(/drop-shadow\(/g)||[]).length),3,'mobile portrait rim light');
  await visible(p,'[data-dpp-share]');
  for(const tab of ['overview','season','history','news']){
   await p.locator('[data-dpp-tab="'+tab+'"]').click();await visible(p,'[data-dpp-panel="'+tab+'"]');
   const layout=await p.locator('#playerProfileView').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth}));
   assert.ok(layout.scroll<=layout.width+2,JSON.stringify({width,tab,layout}));
  }
  await p.locator('[data-dpp-tab="history"]').click();
  const match=p.locator('#dpp-panel-history .dpp-history-table tbody tr').first();
  if(await match.count())assert.equal(await match.evaluate(e=>getComputedStyle(e).display),'grid');
  await p.locator('[data-dpp-tab="overview"]').click();
  await p.screenshot({path:join(output,'mobile-'+width+'-'+scheme+'.png'),animations:'disabled',fullPage:true});
  await p.reload({waitUntil:'domcontentloaded'});await visible(p,'#playerProfileView');await dismiss(p);
  await p.locator('[data-dpp-back]').click();await visible(p,'#squadView');
  assert.equal(await p.locator('#playerProfileView').isVisible(),false);
  assert.deepEqual(faults,[]);
  // Both very short and long source portraits must reach the hero baseline.
  for(const number of [21,9]){
   await p.goto(new URL('#/player/'+number,base).href,{waitUntil:'domcontentloaded'});await visible(p,'#playerProfileView');
   await p.waitForFunction(()=>{const img=document.querySelector('#dpp-player-photo');return img&&!img.hidden&&img.naturalWidth>0});
   const g=await p.locator('#dpp-player-photo').evaluate(img=>{
    const box=img.getBoundingClientRect(),slot=img.parentElement.getBoundingClientRect(),hero=img.closest('.dpp-hero').getBoundingClientRect();
    return {top:box.top,slotTop:slot.top,bottom:box.bottom,heroBottom:hero.bottom,width:box.width,slotWidth:slot.width,visibleFraction:(hero.bottom-box.top)/box.height};
   });
   assert.ok(Math.abs(g.top-g.slotTop)<=2&&g.bottom>=g.heroBottom-2&&g.width<=g.slotWidth+2,JSON.stringify({width,number,g}));
   assert.ok(g.visibleFraction>=armBottom[number]-.01,JSON.stringify({width,number,g}));
   await p.locator('.dpp-hero').screenshot({path:join(output,'mobile-portrait-'+width+'-'+number+'.png'),animations:'disabled'});
  }
  if(width===390||width===320) await checkPlayerSeasons(p,width);
  assert.deepEqual(faults,[]);
  console.log('PASS mobile standalone profile '+width+' '+scheme);
 }finally{await ctx.close()}
 }
}finally{await browser.close()}

import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';

// Exercise the existing app, routes and data in an isolated visitor context.
export async function checkClubFan({browser,base,out,width}){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
 const p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.setDefaultTimeout(15000);
 const find=s=>p.locator(s);
 const visible=async s=>{const el=find(s);await el.waitFor({state:'visible'});return el;};
 const shot=async(name,s)=>{
  const el=await visible(s);
  await p.evaluate(()=>document.fonts.ready);
  assert.ok(await el.evaluate(n=>n.scrollWidth<=n.clientWidth+2),name+' exceeds container');
  await el.screenshot({path:join(out,'club-'+width+'-'+name+'.png'),animations:'disabled'});
 };
 try{
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
  await ctx.addInitScript(()=>localStorage.setItem('nrfa-disclaimer-hide-until',String(Date.now()+86400000)));
  for(const [modal,close] of [['dialog.ctn-dialog[open]','.ctn-close'],['#disclaimerModal','.dc-confirm'],['#newsPopupModal','.news-popup-close-x'],['#matchdayPopupModal','.matchday-popup-btn-close']]){
   const notice=find(modal);
   await p.addLocatorHandler(notice,()=>notice.locator(close).first().click({timeout:5000}));
  }
  // Start with a clean document. Hold back the lazy CSS to exercise the production
  // ordering where navigation runs before the comparison panel exists.
  let delayed=0;
  const delayAnalysis=async route=>{
   delayed++;
   await new Promise(resolve=>setTimeout(resolve,650));
   await route.continue();
  };
  await p.route('**/club-analysis.css*',delayAnalysis);
  await p.goto(new URL('?lang=ko&entry=direct#/club/chizumulu-united-fc/analysis/player-comparison',base).href,{waitUntil:'domcontentloaded',timeout:45000});
  await visible('#taSecPlayers[open] #taPlayerA');
  await p.waitForFunction(()=>{
   const r=document.querySelector('#taSecPlayers[open] > summary')?.getBoundingClientRect();
   return r && r.top>=0 && r.top<innerHeight;
  });
  assert.ok(delayed>0,'Test must exercise delayed analysis styles');
  await p.unroute('**/club-analysis.css*',delayAnalysis);

  // Compare the actual shared surfaces on a cold deep link and across all eight tabs.
  const headerStyles=()=>p.evaluate(async()=>{
   const root=document.querySelector('#squadView');
   // The club picker inherits its button's animated theme color on a club change.
   // Sample the same settled state as the overview, keeping exact color checks.
   const picker=root.querySelector('#tiSwitchCurrentBtn');
   await Promise.allSettled(picker.getAnimations().map(animation=>animation.finished));
   return ['.cu-tools','.cu-pick','.cu-profile','.team-info-header','#teamInfoQuickStats','.team-motto-banner','#teamInfoTabBar'].map(s=>{
    const n=root.querySelector(s),c=getComputedStyle(n);
    return [s,c.display,c.backgroundColor,c.backgroundImage,c.borderRadius,c.padding,c.boxShadow,c.color];
   });
  });
  const direct=await headerStyles();
  await find('#tiOverviewBtn').click();
  await visible('#tiSection-overview.active');
  const reference=await headerStyles();
  assert.equal(await find('#myTeamInfoView .cu-profile').evaluate(n=>getComputedStyle(n).display),'block');
  assert.deepEqual(direct,reference,'direct analysis header');
  const totals=await find('#teamInfoQuickStats .ti-stat-value').allInnerTexts();
  assert.equal(totals.length,6);
  for(const tab of ['About','Story','Squad','Honors','Results','Predict','Analysis']){
   await find('#ti'+tab+'Btn').click();
   await visible('#tiSection-'+tab.toLowerCase()+'.active');
   assert.deepEqual(await headerStyles(),reference,tab+' header');
   assert.deepEqual(await find('#teamInfoQuickStats .ti-stat-value').allInnerTexts(),totals);
  }
  await shot('analysis-header','#myTeamInfoView .cu-profile');
  await find('#tiNextTeamBtn').click();
  await visible('#otherTeamFullView');
  assert.equal(await find('.cu-pick').isVisible(),false);
  await visible('#tiSwitchName');
  await find('#tiPrevTeamBtn').click();
  await visible('#myTeamInfoView .cu-profile');
  assert.deepEqual(await headerStyles(),reference,'return to Chizumulu');

  await p.goto(new URL('?lang=ko#/cup/faCup2627/r32',base).href,{waitUntil:'domcontentloaded',timeout:45000});
  const draw='[data-cup-panel="r32"] .cup-club-route',bracket='[data-cup-panel="bracket"]';
  for(const id of [10,7])await visible(draw+' [data-r32-game="'+id+'"]');
  await visible(draw+' .cup-route-next');
  await shot('draw',draw);
  await find('[data-cup-tab="bracket"]').click();
  await find(bracket+' [data-cup-route="club"]').click();
  for(const id of [10,7])await visible(bracket+' [data-path-match="fa-r32-'+id+'"]');
  assert.equal(await find(bracket+' [data-route-view="all"]').isVisible(),false);
  await find(bracket+' [data-cup-route="all"]').click();
  await visible(bracket+' [data-route-view="all"]');
  assert.equal(await find(bracket+' [data-route-view="club"]').isVisible(),false);

  await p.evaluate(()=>{location.hash='#/club/chizumulu-united-fc/honors';});
  const scope='#teamRecordCompFilter [data-comp="official"]';
  await find(scope).click();
  assert.equal(await find(scope).getAttribute('aria-pressed'),'true');
  const leaders='#teamInfoScorersTab .cu-leaders';
  // Check every row (including ties and inactive metric panels) against the existing roster.
  const portraits=find(leaders+' .cu-rank-row');
  assert.ok(await find(leaders+' .cu-rank-row:not([data-rank="1"])').count()>0);
  assert.deepEqual(await portraits.evaluateAll(rows=>rows.filter(row=>{
   const id=row.dataset.recordPlayer, player=squadData.find(p=>String(p.number)===id);
   const slot=row.querySelector('.cu-rank-photo');
   return !player||slot?.dataset.number!=='#'+id||
    (slot.querySelector('img')?.getAttribute('src')||'')!==(player.photoSrc||'');
  }).map(row=>row.dataset.recordPlayer)),[]);
  await shot('leaders',leaders);
  const second=find(leaders+' [data-leader="goals"] .cu-rank-row:not([data-rank="1"]) .cu-rank-photo').first();
  await second.scrollIntoViewIfNeeded();
  await second.locator('img').evaluate(img=>img.decode());
  const size=()=>second.evaluate(n=>[n.offsetWidth,n.offsetHeight]);
  assert.deepEqual(await size(),[38,38]);
  await second.locator('img').evaluate(img=>{img.src='data:image/png;base64,AAAA';});
  await second.locator('img').waitFor({state:'detached'});
  assert.deepEqual(await size(),[38,38]);
  assert.ok(await second.evaluate(n=>getComputedStyle(n,'::before').content.includes(n.dataset.number)));
  const goals=await p.evaluate(()=>{
   const league=squadPlayerStats[22]?.goals||0,cup=squadPlayerStatsCup[22]?.goals||0;
   const friendly=getSquadPlayerFriendlyStats(squadData.find(p=>p.number===22),false,true).goals||0;
   return {league,cup,friendly,official:league+cup,total:league+cup+friendly};
  });
  const scorer=find(leaders+' [data-leader="goals"] [data-record-player="22"]');
  assert.equal(await scorer.locator('strong').innerText(),String(goals.official));
  await scorer.click();
  await p.waitForFunction(()=>location.hash==='#/player/22');
  const card='.dpp-season-card',milestones=card+' .ur-milestones';
  await visible(milestones);
  const chip=mode=>find('#dppScope [data-comp="'+mode+'"]');
  assert.equal(await chip('official').getAttribute('aria-pressed'),'true');
  for(const mode of ['league','cup','friendly','total','official']){
   const button=chip(mode);
   await button.click();
   assert.equal(await button.getAttribute('aria-pressed'),'true');
   assert.equal(await find(card+' .dpp-stat-strip strong').nth(2).innerText(),String(goals[mode]),'goals: '+mode);
   if(mode==='friendly')assert.equal(await find(card+' .dpp-stat-strip strong').nth(3).innerText(),'–');
   if(goals[mode])assert.equal(await find(milestones).getAttribute('data-scope'),mode);
  }
  const details=find(milestones+' details').first();
  if(!await details.evaluate(el=>el.open))await details.locator('summary').first().click();
  assert.ok(await details.evaluate(el=>el.open));
  await shot('profile',card);

  // Follow through the actual profile buttons. The third player activates the
  // chooser. Removing that player in edit mode must restore direct comparison.
  for(const number of [22,98,21]){
   await p.evaluate(n=>{location.hash='#/player/'+n;},number);
   await p.waitForFunction(n=>document.querySelector('#dpp-player-name')?.textContent===squadData.find(p=>p.number===n).nameEn,number);
   const star=find('#utdFanPlayer button');
   await star.click();
   assert.equal(await star.getAttribute('aria-pressed'),'true');
  }
  await p.evaluate(()=>showView('rank'));
  if(width<=880)await find('.m-tab[data-view="more"]').click();
  const fav=(width<=880?'#utdFanMore':'#utdFanHome')+' .uf-favorites';
  await find(fav+' > summary').click();
  await find(fav+' .uf-compare').click();
  const go=find(fav+' .uf-pair-go');
  assert.ok(await go.isDisabled());
  await find(fav+' .uf-pair [data-side="A"]').selectOption('22');
  assert.ok(await go.isDisabled());
  await find(fav+' .uf-pair [data-side="B"]').selectOption('98');
  assert.ok(await go.isEnabled());
  await shot('favorites',fav);
  await find(fav+' .uf-edit').click();
  assert.equal(await find(fav+' .uf-compare').isVisible(),false);
  await find(fav+' .uf-remove').last().click();
  await find(fav+' .uf-edit').click();
  await find(fav+' .uf-compare').click();
  await visible('#taSecPlayers[open] #taPlayerA');
  assert.equal(await find('#taPlayerA').inputValue(),'22');
  assert.equal(await find('#taPlayerB').inputValue(),'98');
  assert.equal(await find('#teamAnalysisCompFilter [data-comp="official"]').getAttribute('aria-pressed'),'true');
  assert.equal(new URL(p.url()).hash,'#/club/chizumulu-united-fc/analysis/player-comparison');
  await shot('comparison','#taPlayerCompare');
  for(const mode of ['official','cup','total','league']){
   await find('#teamAnalysisCompFilter [data-comp="'+mode+'"]').click();
   assert.equal(await find('#taPlayerA').inputValue(),'22');
   assert.equal(await find('#taPlayerB').inputValue(),'98');
   const goalRow=find('#taPlayerCompare .ta-compare tbody tr').filter({has:find('th').filter({hasText:/^골$/})});
   const values=await goalRow.locator('td').evaluateAll(cells=>cells.map(cell=>Number(cell.firstChild.textContent.trim())));
   const phiri=await p.evaluate(k=>playerScopeStats(findProfilePlayer('98'),k).goals,mode);
   assert.deepEqual(values,[goals[mode],phiri],'comparison matches both player profiles '+mode);
  }

  // Use real published copies including public archive stories, with a limited
  // front page so later matches cannot replace this regression case.
  const feed=JSON.parse(readFileSync(new URL('../chiteko-news-feed.json',import.meta.url),'utf8'));
  const anchor='faCup2627:north-r2-4',feature='analysis:league:player-01-steve-phiri-2026-12-29';
  const items=new Map([...feed.archive,...feed.articles].map(a=>[a.id,a]));
  assert.ok(items.has(anchor)&&items.has(feature),'public Karonga coverage missing');
  const stories=[...items.values()].filter(a=>a.id===anchor||a.id==='faCup2627:fa-r32-10'||a.type==='column'&&a.competition==='faCup2627');
  await p.evaluate(({revision,crestByTeam,stories})=>{
   window.UTD_CHITEKO_NEWS_FEED={revision,crestByTeam,articles:stories.filter(a=>a.status==='active'),archive:stories};
   location.hash='#/news';
  },{revision:feed.revision,crestByTeam:feed.crestByTeam,stories});
  const bundle='.ctn-match-bundle[data-fixture="'+anchor+'"]';
  const related=bundle+' .ctn-bundle-links .ctn-read';
  await visible(bundle);
  assert.equal(await find(related+':visible').count(),width<=720?2:3);
  if(width<=720){
   await find(bundle+' .ctn-bundle-toggle').click();
   assert.equal(await find(related+':visible').count(),3);
  }
  await shot('news',bundle);
  const featureUrl='#/news/article/'+encodeURIComponent(feature);
  await find(bundle+' a[href="'+featureUrl+'"]').click();
  await visible('.ctn-detail[data-article-id="'+feature+'"]');
  await visible(bundle);
  assert.equal(await find(bundle+' a[href="'+featureUrl+'"]').count(),0);
  assert.equal(await find(bundle+' .ctn-bundle-player').getAttribute('href'),'#/player/98');
  await find(bundle+' .ctn-bundle-record').click();
  await p.waitForFunction(()=>location.hash.startsWith('#/cup/faCup2627/match/north-r2-4'));
  assert.deepEqual(errors,[]);
 }catch(e){
  await p.screenshot({path:join(out,'club-'+width+'-failed.png')}).catch(()=>{});
  throw e;
 }finally{await ctx.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const base=new URL(process.env.SITE_URL||'http://127.0.0.1:8080/UTD/');
 const out=process.env.SMOKE_OUTPUT||'smoke-results';
 mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({headless:true});
 try{for(const width of [390,1280])await checkClubFan({browser,base,out,width});}
 finally{await browser.close();}
}

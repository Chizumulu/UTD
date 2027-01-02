import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readSeoData} from './seo-pages.mjs';
import {tickerSchedule} from './initial-live.mjs';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
const [baseline,changed,out='startup-shell-results']=process.argv.slice(2);
if(!baseline||!changed)throw Error('Usage: startup-shell-browser.mjs <baseline-url> <changed-url> [output]');
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const records=[];
const profiles=[
 ['mobile-ko',390,844,'ko','light'],
 ['mobile-en-dark',360,780,'en','dark'],
 ['mobile-narrow-en',320,740,'en','light'],
 ['tablet-ny',768,1024,'ny','light'],
 ['compact-pc',1024,820,'ny','dark'],
 ['wide-pc-ko',1440,900,'ko','light'],
 ['wide-pc-en-dark',1280,768,'en','dark']
];
const clock=new Date('2026-12-18T09:00:00Z');
const safe=async(base,profile)=>{
 const [,width,height,lang,theme]=profile;
 const ctx=await browser.newContext({viewport:{width,height},isMobile:width<=880,hasTouch:width<=880,deviceScaleFactor:1,colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block',timezoneId:'Asia/Seoul'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 const p=await ctx.newPage(),faults=[];
 p.on('pageerror',e=>faults.push(e.message));
 await p.clock.setFixedTime(clock);
 await p.addInitScript(theme=>{
  localStorage.setItem('nrfa-theme',theme);
  localStorage.setItem('nrfa-disclaimer-hide-until',String(Number.MAX_SAFE_INTEGER));
  localStorage.setItem('nrfa-news-popup-chizumulu-mafu-1127-hide-until',String(Number.MAX_SAFE_INTEGER));
  localStorage.setItem('nrfa-chiteko-news-hidden-until-v1',String(Date.now()+86400000));
  localStorage.setItem('nrfa-matchday-popup-hide-date','2026-12-18');
  localStorage.setItem('nyPromptDismissedAt',String(Date.now()));
 },theme);
 return {ctx,p,faults,url:new URL('?lang='+lang,base).href};
};
async function checkPromotionStrip(profile,before,page){
 const strip=page.locator('#promoRaceStrip');
 const ref=before.locator('#promoRaceStrip');
 if(await ref.isHidden()&&await strip.isHidden())return; // Off-season
 await page.locator('#promoRaceStrip[aria-busy="false"]').waitFor({state:'visible',timeout:45000});
 assert.equal(await strip.locator('.prs-title').isVisible(),false);
 const more=page.locator('.cu-race-row .mini-rank-more-btn');
 assert.ok(await more.isVisible());
 const button=await more.boundingBox(),race=await strip.boundingBox();
 assert.ok(Math.abs(button.y+button.height/2-race.y-race.height/2)<=1 && button.x>=race.x+race.width-1);
 const height=40;
 const rows=await strip.evaluate(el=>{
  const link=el.querySelector('a.prs-viewport');
  const count=el.querySelectorAll('.prs-dot').length;
  const touch=clientX=>new Touch({identifier:1,target:link,clientX,clientY:22});
  return Array.from({length:count},()=>{
   const slide=link.querySelector('.prs-slide.is-active');
   const content=slide.querySelector('.prs-slide-in');
   const box=el.getBoundingClientRect();
   const controls=el.querySelector('.prs-ctrl').getBoundingClientRect();
   const visible=[...content.querySelectorAll('span,i,b,em')].map(n=>n.getBoundingClientRect()).filter(r=>r.width);
   const overflow=visible.some(r=>r.top<box.top-1||r.bottom>box.bottom+1||r.left<box.left-1||r.right>(controls.width?controls.left:box.right)+1);
   const row={key:slide.dataset.key,height:box.height,overflow,href:link.getAttribute('href'),text:content.innerText};
   link.dispatchEvent(new TouchEvent('touchstart',{touches:[touch(108)],bubbles:true}));
   link.dispatchEvent(new TouchEvent('touchend',{changedTouches:[touch(35)],bubbles:true}));
   const click=new MouseEvent('click',{detail:1,bubbles:true,cancelable:true});
   if(link.dispatchEvent(click))throw Error('Swipe followed a detail link');
   return row;
  });
 });
 console.log('Promotion strip',profile[0],JSON.stringify(rows));
 assert.ok(rows.length>0 && rows.length<=6);
 assert.equal(new Set(rows.map(r=>r.key)).size,rows.length);
 for(const row of rows){
  assert.ok(!row.overflow && Math.abs(row.height-height)<=1,profile[0]+JSON.stringify(row));
  assert.match(row.href,/^#\/predict\/(?:outlook|trend|race)$/);
  if(row.key==='winout'||row.key==='line')assert.equal(row.href,'#/predict/race');
 }
}
async function checkHomeResize(page) {
 // Keep the sidebar fixed. The old 1440px breakpoint made the centre
 // column narrower on larger monitors and could leave FC on its own line.
 let previous=0;
 for(const [width,height] of [[1440,900],[1441,900],[1536,696],[1600,870],[1920,870]]){
  await page.setViewportSize({width,height});
  await page.evaluate(async()=>{
   await document.fonts.ready;
   for(let i=0;i<4;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
  });
  const home=await page.evaluate(()=>{
   const q=s=>document.querySelector(s), rect=s=>q(s).getBoundingClientRect();
   const poster=rect('#cuHomePoster'),canvas=q('#cuHomePoster canvas:not([hidden])');
   const names=[...document.querySelectorAll('#nextMatchStrip .nmh-team .nm-full')].map(n=>n.parentElement);
   return {
    width:rect('#mainContent').width,poster:poster.width/poster.height,art:canvas.width/canvas.height,
    row:rect('#mainMiniTable tbody tr').height, winner:rect('#cuHomeLeaders .cuw-winner').height,
    cups:rect('#desktopHomeCups').bottom,sidebar:getComputedStyle(q('#appSidebar')).position,
    teams:names.map(n=>[n.scrollWidth-n.clientWidth,n.getBoundingClientRect().height/parseFloat(getComputedStyle(n).fontSize)]),
    extra:['#leagueLiveTicker','#pendingLeagueResults','#nextMatchLiveBar'].some(s=>q(s)?.getBoundingClientRect().height>0)
   };
  });
  const msg=width+'px '+JSON.stringify(home);
  assert.equal(home.sidebar,'fixed',msg);
  assert.ok(home.width>=previous-1,msg);
  previous=home.width;
  assert.ok(Math.abs(home.art-home.poster)<.01,'distorted poster '+msg);
  assert.ok(home.row<=42.5&&home.row>=30&&home.winner>=71.5,msg);
  assert.equal(home.teams.length,2,msg);
  assert.ok(home.teams.every(([overflow,lines])=>overflow<=1&&lines>0&&lines<1.65),msg);
  if(!home.extra)assert.ok(home.cups<=height+1,'cups below fold '+msg);
 }
 await page.setViewportSize({width:1440,height:900});
}
async function checkRankScope(profile){
 const [name]=profile;
 const {ctx,p,url,faults}=await safe(changed,profile);
 try{
  await p.goto(url+'#/league',{waitUntil:'domcontentloaded'});
  const note=p.locator('#rankFormNote'),table=p.locator('#leagueTableBody');
  const rows=()=>table.evaluate(body=>Array.from(body.rows,tr=>({
   team:tr.dataset.teamKey,form:[...tr.querySelectorAll('.form-badge')].map(b=>b.className).join(' '),
   stats:[...tr.cells].slice(4,13).map(c=>c.textContent.trim())
  })));
  const filter=id=>p.locator('#leagueRankView [data-filter="'+id+'"]');
  const scope=id=>note.locator('[data-form-scope="'+id+'"]');
  await filter('form').waitFor();
  assert.equal(await note.isVisible(),false);
  await filter('form').click();
  assert.equal(await scope('league').getAttribute('aria-pressed'),'true');
  const league=await rows();
  await scope('official').click();
  await p.waitForURL('**#/league/form/official');
  assert.equal(await scope('official').getAttribute('aria-pressed'),'true');
  assert.equal(await note.locator('[data-form-label="official"]').isVisible(),true);
  assert.equal(await note.locator('[data-form-label="league"]').isVisible(),false);
  assert.ok(await note.evaluate(el=>[...el.querySelectorAll('button')].every(b=>{
   const rect=b.getBoundingClientRect();
   return rect.left>=-1&&rect.right<=innerWidth+1&&b.scrollWidth<=b.clientWidth+1;
  })),name+' clipped competition controls');
  const official=await rows();
  const reference=await p.evaluate(()=>leagueData.map(t=>{
   const recent=computeOfficialFormGuide(t.nameEn,t.nameKo).recentForm;
   const count=r=>recent.filter(m=>m.result===r).length;
   const n=recent.filter(m=>m.competition==='league').length;
   const sum=key=>recent.reduce((a,m)=>a+m[key],0);
   const gf=sum('myGoals'),ga=sum('oppGoals');
   return {team:t.nameEn,form:recent.map(m=>'form-badge form-'+m.result.toLowerCase()).join(' '),
    stats:[recent.length,n+'/'+(recent.length-n),count('W'),count('D'),count('L'),gf,ga,gf-ga,count('W')*3+count('D')].map(String)};
  }));
  assert.equal(official.length,reference.length);
  for(const row of reference)assert.deepEqual(official.find(t=>t.team===row.team),row,name+' '+row.team);
  await p.screenshot({path:join(out,name+'-official-form.png'),animations:'disabled'});
  if(name==='mobile-ko'||name==='wide-pc-ko'){
   await p.reload({waitUntil:'domcontentloaded'});
   await note.locator('[data-form-scope="official"][aria-pressed="true"]').waitFor();
   assert.deepEqual(await rows(),official,'restore official form');
  }
  await scope('league').click();
  assert.deepEqual(await rows(),league,'restore league form');
  await filter('all').click();
  assert.equal(await note.isVisible(),false);
  assert.deepEqual(faults,[]);
  console.log('Rank form PASS',name,official.length,official[0].team,official[0].stats.join(' '));
 }finally{await ctx.close();}
}
async function checkFaCards(profile){
 const [name,width]=profile;
 const {ctx,p,url,faults}=await safe(changed,profile);
 try {
  await p.goto(url+'#/cup',{waitUntil:'domcontentloaded',timeout:45000});
  await p.locator('[data-cup-tab="teams"]').click({timeout:15000});
  const grid=p.locator('.cup-fa-teams .cup-rq-grid').first();
  const first=grid.locator('.fa-club').first();
  await first.waitFor({state:'visible'});
  await p.evaluate(()=>document.fonts.ready);
  const columns=await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  assert.equal(columns,width<=760?1:width<1200?2:3);
  assert.ok(await first.locator('summary .fa-record').isVisible());
  assert.ok(await first.locator('summary .fa-chance').isVisible());
  const checkWidth=async()=>assert.deepEqual(await p.locator('.cup-fa-teams').evaluate(root=>
   [...root.querySelectorAll('.fa-club,.fa-identity,.fa-line,.fa-comparison,table')].filter(el=>
    el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.innerText.slice(0,80))),[],name+' FA cup overflow');
  await checkWidth();
  await p.screenshot({path:join(out,name+'-fa-teams.png')});
  const summary=first.locator('summary');
  await summary.click();
  await first.locator('table').waitFor({state:'visible',timeout:5000});
  await checkWidth();
  await summary.press('Enter');
  assert.equal(await first.locator('table').isVisible(),false);
  const panel=p.locator('.cup-fa-teams');
  const countPot=async n=>{
    await panel.locator('[data-fa-filter="'+n+'"]').click();
    const visible=panel.locator('.cup-rq:not(.fa-east) .fa-club:visible');
    const slots=await panel.locator('.fa-east:visible').count();
    if(n) assert.equal(await panel.locator('.fa-club[data-fa-pot="'+(3-n)+'"]:visible').count(),0);
    assert.equal(await visible.count()+slots,n===1?8:n===2?24:32);
    assert.equal(await panel.locator('.fa-pot-badge:visible').count(),n===1?0:1);
    await checkWidth();
  };
  await countPot(1);
  await countPot(2);
  await countPot(0);
  await p.locator('[data-cup-tab="bracket"]').click();
  const path=p.locator('.fa-path');
  await path.waitFor({state:'visible'});
  assert.ok(await path.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.equal(await p.locator('.cup-seeds .fa-pairs span').count(),8);
  await p.screenshot({path:join(out,name+'-fa-path.png')});
  if(await p.locator('.cup-fa-field').count()){
   const preview=p.locator('.cup-fa-field .fa-preview');
   await preview.waitFor({state:'visible'});
   const seeds=preview.locator('.fa-preview-seed');
   assert.equal(await seeds.count(),8);
   assert.equal(new Set(await seeds.allTextContents()).size,8);
   assert.equal(await preview.locator('.fa-preview-pot').count(),24);
   const images=seeds.locator('img');
   assert.equal(await images.count(),8);
   await images.evaluateAll(nodes=>Promise.all(nodes.map(im=>im.decode())));
   assert.deepEqual(await preview.evaluate(root=>{
    const problems=[];
    for(const el of [root,...root.querySelectorAll('.cup-br-grid,.cup-br-match,.cup-br-team,.cup-br-name')]){
     if(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)problems.push(el.className+' overflow');
    }
    for(const half of root.querySelectorAll('.cup-br-grid')){
     const first=half.querySelectorAll('.cup-br-col:not(.is-last) .cup-br-cell');
     const next=half.querySelectorAll('.is-last .cup-br-cell');
     if(first.length!==8||next.length!==4){problems.push('round size');continue;}
     const mid=el=>{const b=el.getBoundingClientRect();return b.top+b.height/2;};
     next.forEach((el,i)=>{
      const a=first[i*2],b=first[i*2+1];
      if(a.querySelectorAll('.fa-preview-seed').length!==1||b.querySelectorAll('.fa-preview-pot').length!==2)problems.push('seed placement');
      if(Math.abs((mid(a)+mid(b))/2-mid(el))>2)problems.push('misaligned pair '+i);
      if([getComputedStyle(a,'::after').borderTopWidth,getComputedStyle(b,'::after').borderBottomWidth,
       getComputedStyle(el,'::before').borderTopWidth].some(w=>!parseFloat(w)))problems.push('connector '+i);
     });
    }
    return problems;
   }),[],name+' FA preview');
   await preview.screenshot({path:join(out,name+'-fa-preview.png'),animations:'disabled'});
   console.log('FA preview PASS',name);
  }
  assert.deepEqual(faults,[]);
  console.log('FA cards PASS',name,columns,await p.locator('.fa-club').count());
 }finally{await ctx.close();}
}
async function ready(p,profile){
 await p.waitForLoadState('domcontentloaded',{timeout:45000});
 await p.waitForFunction(()=>document.getElementById('mainMiniTableBody')?.querySelector('tr:not(.skeleton-row)')&&document.querySelector('.utd-editorial-header .ue-brand-name')?.textContent&&document.getElementById('weekBadgeNum')?.textContent!=='—',null,{timeout:45000});
 if(profile[1]>=1200)await p.waitForFunction(()=>document.body.classList.contains('utd-wide-home')&&document.querySelector('#rankView>.content-row').style.getPropertyValue('--utd-home-lower-height')&&document.querySelector('#desktopHomeCups .nmc-pc-item'),null,{timeout:45000});
 await p.evaluate(()=>document.fonts.ready);
 await p.waitForTimeout(300);
}
async function pickSeason(p,current,next){
 await p.locator('.ue-season').click();
 const sheet=p.locator('dialog.ue-mobile-sheet[data-ue-sheet="season"][open]');
 await sheet.waitFor({state:'visible'});
 const rows=sheet.locator('.ue-dialog-list button');
 assert.deepEqual(await rows.allTextContents(),['26/27','25/26']);
 assert.equal(await sheet.locator('.ue-dialog-list button[aria-current=true]').innerText(),current);
 assert.equal(await sheet.getByRole('button',{name:next,exact:true}).getAttribute('aria-current'),'false');
 const geometry=await sheet.evaluate(el=>{
  const r=el.getBoundingClientRect(),v=window.visualViewport;
  return {left:r.left,right:r.right,bottom:r.bottom,vw:v?.width||innerWidth,vh:v?.height||innerHeight,locked:getComputedStyle(document.documentElement).overflow==='hidden',width:r.width};
 });
 assert.ok(Math.abs(geometry.left)<=1&&Math.abs(geometry.right-geometry.vw)<=1&&Math.abs(geometry.bottom-geometry.vh)<=2&&Math.abs(geometry.width-geometry.vw)<=1,'season sheet must fill the viewport width and align with its bottom '+JSON.stringify(geometry));
 assert.equal(geometry.locked,true);
 await sheet.getByRole('button',{name:next,exact:true}).click();
 await sheet.waitFor({state:'hidden'});
}
// Compare intended settled shell, not changing news, countdown or live-match content.
async function snapshot(p,profile){
 const selectors=profile[1]<=880?['#appSidebar','.utd-editorial-header','.ue-top','.ue-logo','.ue-brand-name','.ue-season','.ue-strip','.ue-week','.ue-news','#mainContent']:
  ['#appSidebar','.side-crest-row','#sideSeasonRow','.utd-editorial-pc-inbox','#mainContent'];
 if(profile[1]<1200)for(const child of ['.nmh-team:first-child','.nmh-center','.nmh-team:last-child']){
  const sel='#nextMatchStrip > .nmh-top > '+child;
  if(await p.locator(sel).count())selectors.push(sel);
 }
 return p.evaluate(selectors=>{
  const props=['display','position','color','background-color','font-family','font-size','font-weight','line-height','padding','margin','gap','border-radius','box-shadow','grid-template-columns','align-items'];
  return selectors.map(sel=>{
   const e=document.querySelector(sel),s=getComputedStyle(e),b=e.getBoundingClientRect();
   // Heights of main/body content can vary with runtime article and match data.
   const geometry=[b.x,b.width,...(sel==='#mainContent'?[]:[b.height])].map(v=>Math.round(v*100)/100);
   return {sel,geometry,style:props.map(k=>s.getPropertyValue(k).replaceAll(location.origin,'<origin>'))};
  });
 },selectors);
}
async function preApp(p,profile){
 return p.evaluate(({width,lang})=>{
  const h=document.getElementById('utdEditorialHeader'),pc=document.getElementById('utdEditorialPcInbox'),side=document.getElementById('appSidebar');
  const visible=e=>!!e&&getComputedStyle(e).display!=='none'&&e.getClientRects().length>0;
  window.__staticMobileHeader=h;window.__staticPcInbox=pc;
  return {state:document.readyState,appReady:typeof window.openChitekoNews==='function',mobile:visible(h),old:visible(side.querySelector(':scope > .side-crest-row')),oldSeason:visible(side.querySelector('#sideSeasonRow')),pc:visible(pc),mobileInert:h.inert,pcInert:pc.inert,week:h.querySelector('.ue-week strong').textContent,brand:h.querySelector('.ue-brand-name').textContent,news:h.querySelector('.ue-news span').textContent,wide:visible(document.querySelector('#desktopHomeEditorial > .utd-desktop-news')) &&
    visible(document.getElementById('desktopHomeCups')) && visible(document.getElementById('cuHomeSchedule')) &&
    visible(document.getElementById('cuHomePoster')),width,lang};
 },{width:profile[1],lang:profile[3]});
}
async function comparePreview(a,b,profile){
 const name=profile[0],toggle='#nextMatchPreviewCard .nmp-toggle';
 const count=async p=>p.locator('#nmpBody .nmp-grid').count();
 const available=await a.p.locator(toggle).count();
 assert.equal(await b.p.locator(toggle).count(),available);
 if(!available)return;
 if(profile[1]<=720)assert.equal(await count(b.p),0,'collapsed mobile body should not create hidden player controls');
 const show=async(p,side)=>{
  await p.locator(toggle).press('Enter');
  await p.waitForSelector('#nmpBody .nmp-grid',{state:'visible'});
  await p.evaluate(async()=>{
   await Promise.all([...document.querySelectorAll('#nmpBody img')].map(img=>img.decode().catch(()=>{})));
   await document.fonts.ready;
  });
  await p.waitForTimeout(150);
  await p.screenshot({path:join(out,name+'-expanded-'+side+'.png'),animations:'disabled'});
  return p.evaluate(()=>[...document.querySelectorAll('#nmpBody, #nmpBody .nmp-grid, #nmpBody .nmp-sec, #nmpBody button, #nmpBody img')].map(e=>{
   const s=getComputedStyle(e),r=e.getBoundingClientRect();
   return [e.tagName,e.innerText?.trim(),e.getAttribute('src'),s.display,s.font,s.color,s.backgroundColor,s.padding,s.borderRadius,Math.round(r.width),Math.round(r.height)];
  }));
 };
 // Compare all preview controls and their layout at the new column width.
 if(profile[1]>=1200){
  const width=await b.p.locator('#nextMatchStrip').evaluate(el=>el.getBoundingClientRect().width);
  await a.p.locator('#nextMatchStrip').evaluate((el,w)=>el.style.setProperty('width',w+'px','important'),width);
 }
 const expected=await show(a.p,'before');
 assert.deepEqual(await show(b.p,'after'),expected,'opened preview changed');
 for(const p of [a.p,b.p]){
  await p.locator(toggle).press('Space');
  assert.equal(await p.locator(toggle).getAttribute('aria-expanded'),'false');
  await p.locator(toggle).press('Enter');
  assert.equal(await count(p),1,'reopening must retain one body');
  await p.locator(toggle).press('Space');
  await p.evaluate(()=>window.scrollTo(0,0));
 }
}
// Record first-visit shifts separately from the snoozed, settled shell checks.
// Keep both JS gates deterministic so even a fast local server paints each phase.
function checkHomeGrid(boxes){
 const main=boxes['#mainContent'],poster=boxes['#cuHomePoster'],schedule=boxes['#cuHomeSchedule'],strip=boxes['#cuHomeResult']||boxes['#nextMatchStrip'];
 const rank=boxes['#mainMiniRankWrap'],news=boxes['.utd-desktop-news'],leaders=boxes['#cuHomeLeaders'];
 const near=(a,b)=>assert.ok(Math.abs(a-b)<=1,a+' vs '+b+'px');
 for(const box of [poster,schedule,strip,rank,news,leaders])assert.ok(box?.[2]>0 && box[3]>0,JSON.stringify(boxes));
 near(poster[0],main[0]);near(poster[1],schedule[1]);
 near(poster[2],.7*(main[2]-8));near(schedule[2],.3*(main[2]-8));
 near(schedule[0]-poster[0]-poster[2],8);
 near(strip[0],poster[0]);near(strip[2],poster[2]);near(strip[1],poster[1]+poster[3]);
 near(rank[0],poster[0]);near(rank[1],news[1]);near(rank[2],news[2]);
 near(news[0]-rank[0]-rank[2],8);near(news[0]+news[2],poster[0]+poster[2]);
 near(leaders[0],schedule[0]);near(leaders[2],schedule[2]);near(leaders[1],news[1]);
}
async function entryTrace(base,side,width,height){
 const ctx=await browser.newContext({viewport:{width,height},isMobile:width<=880,hasTouch:width<=880,locale:'ko-KR',timezoneId:'Asia/Seoul',serviceWorkers:'block'});
 try{
  const p=await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-12-28T13:30:00Z'));
  await p.addInitScript(()=>{
   window.entryShifts=[];
   window.entryPaints=[];
   new PerformanceObserver(list=>{
    for(const e of list.getEntries())window.entryPaints.push([Math.round(e.startTime),e.size,e.element?.className?.toString().slice(0,80)]);
   }).observe({type:'largest-contentful-paint',buffered:true});
   new PerformanceObserver(list=>{
    for(const e of list.getEntries())if(!e.hadRecentInput)window.entryShifts.push([Math.round(e.startTime),+e.value.toFixed(4),e.sources.map(s=>[s.node?.id||s.node?.className?.toString().slice(0,32),s.previousRect.y,s.currentRect.y,s.previousRect.x,s.currentRect.x])]);
   }).observe({type:'layout-shift',buffered:true});
  });
  const origin=new URL(base).origin;
  let allowApp,allowLang,liveRequests=0;
  const appGate=new Promise(r=>allowApp=r),langGate=new Promise(r=>allowLang=r);
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.hostname==='api.chizumulu.net'&&u.pathname==='/v1/live')liveRequests++;
   if(u.origin!==origin)return r.abort();
   if(u.pathname.endsWith('/app.js'))await appGate;
   if(u.pathname.endsWith('/lang-ny.js'))await langGate;
   return r.continue();
  });
  const cdp=await ctx.newCDPSession(p);
  await cdp.send('Performance.enable');
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.filter(m=>/^(LayoutCount|RecalcStyleCount|LayoutDuration|RecalcStyleDuration|ScriptDuration|TaskDuration|Nodes)$/.test(m.name)).map(m=>[m.name,Math.round(m.value*(m.name.endsWith('Duration')?1000:1))]));
  const stages=[];
  const frame=async phase=>{
   await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
   const data=await p.evaluate(()=>{
    const boxes={};
    for(const sel of ['.app-shell','#mainContent','#nmHero','#nextMatchStrip','#cuHomeResult','#nmCupPanel','#nextMatchPreviewCard','#leagueLiveTicker','#pendingLeagueResults','#rankView','#cuHomePoster','#cuHomeSchedule','#cuHomeLeaders','#mainMiniRankWrap','.utd-desktop-news','#rankView>.content-row','#mainMiniTable','.my-team','#desktopHomeCups']){
     const el=document.querySelector(sel);if(!el)continue;
     const b=el.getBoundingClientRect();
     if(b.width)boxes[sel]=[b.x,b.y,b.width,b.height].map(Math.round);
    }
    return {time:Math.round(performance.now()),boxes,paints:window.entryPaints.splice(0),shifts:window.entryShifts.splice(0),body:document.body.className,hero:document.querySelector('#nextMatchStrip').className};
   });
   stages.push(data.boxes);
   console.log('ENTRY',side,width,phase,JSON.stringify({...data,metrics:await metrics()}));
  };
  await p.goto(base,{waitUntil:'commit'});
  await p.waitForSelector('#rankView');
  await p.evaluate(()=>document.fonts.ready);
  const earlyFailure=await p.locator('#initialLeagueSpace').count()>0;
  if(earlyFailure)assert.equal(liveRequests,1,'live request should precede blocked app');
  await frame('shell');allowApp();
  await p.waitForFunction(()=>document.getElementById('nextMatchStrip')?.getAttribute('aria-busy')!=='true');
  await frame('hero');allowLang();
  await p.waitForLoadState('load');
  await p.evaluate(()=>document.fonts.ready);
  await p.waitForTimeout(800);
  await frame('settled');
  if(earlyFailure){
   assert.equal(liveRequests,1,'first live request repeated on network failure');
   assert.equal(await p.locator('#initialLeagueSpace').count(),0);
   assert.ok(Math.abs(stages[2]['#rankView'][1]-stages[0]['#rankView'][1])<32,'known offline state shifted standings');
  }
  await p.screenshot({path:join(out,'first-visit-'+side+'-'+width+'.png'),animations:'disabled'});
  if(side==='after'&&width>=1200){
   const [shell,hero,settled]=stages;
   for(const boxes of stages)checkHomeGrid(boxes);
   for(const id of ['#cuHomePoster','#cuHomeSchedule'])for(const boxes of [hero,settled]){
    assert.deepEqual(boxes[id],shell[id],id+' shifted during startup');
   }
   assert.ok(Math.abs(shell['#rankView'][1]-hero['#rankView'][1])<=4,'desktop standings moved when the match card loaded');
   assert.ok(Math.abs(shell['#rankView>.content-row'][3]-settled['#rankView>.content-row'][3])<=2,'lower tracks changed on load');
  }
 }finally{await ctx.close();}
}
// Keep the ticker above the dashboard for the entire four-hour window,
// including recorded finals. Only unrecorded results need a later summary.
async function checkRibbon(p,profile,rows){
 const ticker=p.locator('#leagueLiveTicker');
 const {width,height,x}=await ticker.boundingBox(),main=await p.locator('#mainContent').boundingBox();
 assert.ok(Math.abs(width-main.width)<=1 && Math.abs(x-main.x)<=1,'ribbon spans home grid');
 const expected=profile[1]<=880?44:Math.max(42,Math.min(50,profile[2]*.0535));
 assert.ok(Math.abs(height-expected)<=1,'compact ticker height '+height);
 const buttons=ticker.locator('.ur-match');
 assert.equal(await buttons.count(),rows.length);
 assert.equal(await ticker.locator('.ur-detail').isVisible(),false);
 // Updating the last game should promote it, with one accessible copy of each score.
 const last=await buttons.last().locator('.llt-team-name').evaluateAll(teams=>teams.map(n=>n.title));
 await p.evaluate(last=>{
  const matches=leagueLiveRenderedCache.slice();
  const i=matches.findIndex(m=>getLeagueTeamDisplay(m.homeTeam).name===last[0] && getLeagueTeamDisplay(m.awayTeam).name===last[1]);
  if(i<0)throw Error('Displayed score has no matching fixture');
  matches[i]={...matches[i],minute:11,score:{home:1,away:0},goals:[{minuteText:"11'",scorer:'Test Scorer',isHome:true}]};
  // Use the same ingest path as a poll. A reconnect redraw must see the goal too.
  updateLeagueResultViews(matches,[]);
 },last);
 const first=buttons.first();
 assert.deepEqual(await first.locator('.llt-team-name').evaluateAll(teams=>teams.map(n=>n.title)),last);
 assert.deepEqual(await first.locator('.llt-score-num').allTextContents(),['1','0']);
 assert.equal(await first.locator('.ur-time').innerText(),'11′');
 assert.ok(await first.evaluate(el=>el.classList.contains('ur-updated')&&Math.abs(el.getBoundingClientRect().x-el.closest('#leagueLiveTickerScroller').getBoundingClientRect().x)<1));
 const moving=await ticker.locator('.ur-pause').isVisible();
 if(rows.length>1 && profile[1]<=880)assert.ok(moving);
 if(moving){
  await p.waitForFunction(()=>new DOMMatrix(getComputedStyle(document.querySelector('.ur-rail')).transform).m41 < -5,null,{timeout:8000});
  await ticker.locator('.ur-pause').press('Enter');
  const offset=()=>ticker.locator('.ur-rail').evaluate(n=>getComputedStyle(n).transform);
  const paused=await offset();await p.waitForTimeout(120);assert.equal(await offset(),paused);
 }
 await first.press('Enter');
 assert.equal(await first.getAttribute('aria-expanded'),'true');
 assert.match(await ticker.locator('.ur-detail').innerText(),/Test Scorer/i);
 await first.press('Escape');
 assert.equal(await first.getAttribute('aria-expanded'),'false');
 assert.equal(await ticker.locator('.ur-detail').isVisible(),false);
 await p.evaluate(()=>showView('leagueRank'));
 assert.equal(await ticker.isVisible(),false);
 await p.evaluate(()=>showView('rank'));
 assert.equal(await ticker.isVisible(),true);
 assert.equal(await buttons.count(),rows.length);
}
async function checkFinishedTicker(p,profile,now,rows){
 const [name]=profile;
 const [first,...others]=[...rows].sort((a,b)=>a.kickoff-b.kickoff);
 const positions=await p.evaluate(({first,others,now})=>{
  const row=m=>({homeTeam:{name:m.home},awayTeam:{name:m.away},score:{home:0,away:0},
   ended:true,status:'full_time',lastSeenAt:new Date(now).toISOString()});
  const record=m=>Object.assign(getLatestStartedLeagueFixture(m.home,m.away),{homeScore:0,awayScore:0});
  const position=()=>{
   const box=id=>document.getElementById(id).getBoundingClientRect();
   const ticker=box('leagueLiveTicker'),rank=box('rankView');
   return !ticker.height?'hidden':ticker.bottom<=rank.top+1?'above':ticker.top>=rank.bottom-1?'below':'overlap';
  };
  const match=row(first);
  renderLeagueLiveTicker([match]);
  const ended=position();
  syncPendingLeagueResults([pendingLeagueObservation(match)]);
  renderLeagueLiveTicker([match]);
  const pending=position();
  const separate=!document.getElementById('pendingLeagueResults').hidden;
  others.forEach(record);
  renderLeagueLiveTicker([match,...others.map(row)]);
  const mixed=position();
  const cached=leagueLiveRenderedCache;
  const originalNow=Date.now;
  let late;
  try{
   Date.now=()=>first.kickoff+4*3600000+1;
   renderLeagueLiveTicker([match]);
   const summary=document.getElementById('pendingLeagueResults').getBoundingClientRect();
   late=position()==='hidden'&&summary.height>0&&summary.bottom<=document.getElementById('rankView').getBoundingClientRect().top+1;
  }finally{Date.now=originalNow;}
  record(first);
  syncPendingLeagueResults([]);
  renderLeagueLiveTicker(cached);
  const recorded=position();
  let atLimit,expired;
  try{
   const limit=first.kickoff+4*3600000;
   Date.now=()=>limit;
   renderLeagueLiveTicker([match]);
   atLimit=position();
   Date.now=()=>limit+1;
   renderLeagueLiveTicker([match]);
   expired=position()==='hidden'&&document.getElementById('pendingLeagueResults').hidden;
  }finally{Date.now=originalNow;}
  return {ended,pending,separate,mixed,late,recorded,atLimit,expired};
 },{first,others,now});
 assert.deepEqual(positions,{ended:'above',pending:'above',separate:false,mixed:'above',late:true,recorded:'above',atLimit:'above',expired:true},name+' full-time ticker order');
}
// Feed both independent builds the same delayed, scoreless league response.
// Use current fixtures so the regression remains valid after a result sync.
async function checkTicker(base,side,profile,now,rows,empty=false){
 const [name,width,height]=profile;
 const {ctx,p,url,faults}=await safe(base,profile);
 let release,requests=0;
 const gate=new Promise(r=>release=r);
 try{
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.clock.setFixedTime(new Date(now));
  // The replay changes the calendar after safe() registered its December clock.
  // Snooze both the matchday fallback and the news dialog for the replay date.
  await p.addInitScript(ms=>{
   localStorage.setItem('nrfa-matchday-popup-hide-date',new Date(ms+9*3600000).toISOString().slice(0,10));
   localStorage.setItem('nrfa-chiteko-news-hidden-until-v1',String(ms+86400000));
  },now);
  await p.route('https://api.chizumulu.net/v1/live',async r=>{
   requests++;
   await gate;
   await r.fulfill({headers:{'access-control-allow-origin':'*'},json:{matches:empty?[]:rows.map(m=>({
    homeTeam:{name:m.home},awayTeam:{name:m.away},score:{home:0,away:0},minute:10
   }))}});
  });
  await p.goto(url,{waitUntil:'domcontentloaded'});
  await ready(p,profile);
  const rankTop=()=>p.locator('#rankView').evaluate(n=>Math.round(n.getBoundingClientRect().top));
  const start=await rankTop();
  assert.equal(requests,1,'expected one live check');
  const pending=p.locator('#initialLeagueSpace');
  if(side==='after'){
   assert.equal(await pending.locator('.llt-card').count(),rows.length,name+' pending rows');
   assert.equal(await pending.getAttribute('aria-hidden'),'true');
   assert.equal(await p.locator('#leagueLiveTicker').isVisible(),false);
   await p.screenshot({path:join(out,'ticker-'+name+'-pending.png'),animations:'disabled'});
  }
  // A supplemental request follows the initial GET even if it reported no games.
  // A redraw between the two must not collapse the reserved rows.
  if(empty){
   const supplemental= p.waitForRequest(r=>new URL(r.url()).pathname==='/v1/structured',{timeout:8000});
   let finish;
   const hold=new Promise(resolve=>finish=resolve);
   await p.route('https://api.chizumulu.net/v1/structured**',async route=>{
    await hold;
    await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{items:[]}});
   });
   release();
   try{
    await supplemental;
    await p.evaluate(()=>renderLeagueLiveTicker([]));
    assert.equal(await rankTop(),start,'empty interim redraw collapsed the ticker');
    assert.equal(await pending.count(),1);
   }finally{finish();}
  }else release();
  await p.waitForFunction(()=>!document.getElementById('initialLeagueSpace')&&document.getElementById('leagueLiveRefreshStatus')?.textContent);
  assert.equal(requests,1,'duplicate live check');
  assert.equal(await pending.count(),0);
  assert.equal(await p.locator('#leagueLiveTicker .llt-card').count(),empty?0:rows.length);
  assert.equal(await p.locator('#leagueLiveTicker').isVisible(),!empty);
  assert.deepEqual(faults,[]);
  if(empty)return;
  await p.evaluate(()=>document.fonts.ready);
  const end=await rankTop();
  const settled=await p.locator('#leagueLiveTicker').evaluate(n=>{
   return [...n.querySelectorAll('.llt-card')].map(card=>({
    teams:[...card.querySelectorAll('.llt-team-name')].map(e=>[e.title,e.textContent]),
    logos:[...card.querySelectorAll('.llt-team-logo')].map(e=>e.getAttribute('src')),
    score:[...card.querySelectorAll('.llt-score-num')].map(e=>e.textContent),
    minute:card.querySelector('.llt-minute').textContent.match(/\d+/)?.[0]
   }));
  });
  await p.screenshot({path:join(out,'ticker-'+name+'-'+side+'.png'),animations:'disabled'});
  console.log('LIVE-ENTRY',name,side,rows.length,start,end,'shift',end-start);
  if(side==='after'){
   await checkRibbon(p,profile,rows);
   await checkFinishedTicker(p,profile,now,rows);
   assert.deepEqual(faults,[]);
  }
  return {delta:Math.abs(end-start),settled};
 }finally{release();await ctx.close();}
}
async function checkMatchday(){
 const data=readSeoData(readFileSync(new URL('../data.js',import.meta.url),'utf8'));
 const schedule=tickerSchedule(data,'Chizumulu United FC');
 if(!schedule.length){console.log('No unplayed league fixtures for matchday replay');return;}
 const windows=schedule.map(({kickoff})=>kickoff+135*60000).map(now=>({
  now,rows:schedule.filter(m=>m.kickoff<=now&&now<=m.kickoff+4*3600000)
 }));
 const {now,rows}=windows.find(w=>w.rows.length===3)||windows.sort((a,b)=>b.rows.length-a.rows.length)[0];
 for(const profile of [profiles[0],profiles[5]]){
  const before=await checkTicker(baseline,'before',profile,now,rows);
  const after=await checkTicker(changed,'after',profile,now,rows);
  assert.deepEqual(after.settled,before.settled,'live teams, crests, scores or minutes changed');
  // The pinned baseline already reserves these rows. Zero movement must stay zero.
  assert.equal(after.delta,0,profile[0]+' late live rows displaced the standings');
 }
 await checkTicker(changed,'after',profiles[0],now,rows,true);
}
try{
 await checkMatchday();
 for(const [width,height] of [[1350,940],[1365,768],[390,844]])for(const [base,side] of [[baseline,'before'],[changed,'after']])await entryTrace(base,side,width,height);
 for(const profile of profiles){
  const [name,width,,lang]=profile;
  const a=await safe(baseline,profile),b=await safe(changed,profile);
  let release,requested=false;
  const gate=new Promise(r=>release=r);
  try{
   await a.p.goto(a.url,{waitUntil:'domcontentloaded',timeout:45000});
   await ready(a.p,profile);
   const before=await snapshot(a.p,profile);
   await a.p.screenshot({path:join(out,name+'-baseline.png'),animations:'disabled'});
   await b.p.route(/\/app\.js(?:\?|$)/,async route=>{requested=true;await gate;await route.continue()});
   await b.p.goto(b.url,{waitUntil:'commit',timeout:45000});
   await b.p.waitForFunction(()=>document.querySelector('#rankView')&&document.getElementById('utdEditorialHeader')&&document.getElementById('utdEditorialPcInbox'),null,{timeout:45000});
   // The app bundle is intentionally pending. CSS and static markup have loaded.
   const initial=await preApp(b.p,profile);
   assert.equal(requested,true,'did not exercise delayed app bundle');
   assert.equal(initial.state,'loading');
   assert.equal(initial.appReady,false);
   assert.equal(initial.mobile,width<=880);
   assert.equal(initial.old,width>880);
   assert.equal(initial.oldSeason,width>880);
   assert.equal(initial.pc,width>880);
   assert.ok(initial.mobileInert&&initial.pcInert);
   assert.equal(initial.week,'—','stale initial week number');
   assert.equal(initial.brand,lang==='ko'?'치주물루 UTD':'Chizumulu UTD');
   assert.equal(initial.news,lang==='ko'?'치테코 뉴스':'Chiteko News');
   assert.equal(initial.wide,width>=1200,'desktop poster, schedule, news and cups must use the same breakpoint before app load');
   const teamInfo=page=>page.evaluate(()=>[...document.querySelectorAll('#nextMatchStrip > .nmh-top > .nmh-team')].map(t=>[
    t.className,t.getAttribute('style'),t.querySelector('img')?.getAttribute('src'),t.querySelector('.nms-opp-rank')?.textContent,
    t.querySelector('.nm-full')?.textContent
   ]));
   const previewed=await b.p.evaluate(()=>{
    if(!performance.getEntriesByName('utd-match-preview').length)return false;
    window.__previewTeams=[...document.querySelectorAll('#nextMatchStrip > .nmh-top > .nmh-team')];
    return true;
   });
   if(previewed){
    assert.equal(await b.p.locator('#nextMatchStrip').getAttribute('aria-busy'),'true');
    assert.equal(await b.p.locator('#nextMatchStrip .nms-action-btn').count(),0);
    assert.deepEqual(await teamInfo(b.p),await teamInfo(a.p),'early team or rank differs from the reference');
    const kickoff=page=>page.locator('#nextMatchStrip .nmh-meta').first().textContent();
    assert.equal(await kickoff(b.p),await kickoff(a.p),'early fixture time differs');
    await b.p.waitForFunction(()=>[...document.querySelectorAll('#nextMatchStrip .nmh-team img')].every(i=>i.naturalWidth>0));
   }
   // Do not wait for the gated page load while capturing the initial viewport.
   await b.p.screenshot({path:join(out,name+'-before-app.png'),timeout:30000});
   release();
   await ready(b.p,profile);
   const hydrated=await b.p.evaluate(()=>({
    header:window.__staticMobileHeader===document.getElementById('utdEditorialHeader'),
    pc:window.__staticPcInbox===document.getElementById('utdEditorialPcInbox'),
    enabled:![window.__staticMobileHeader,window.__staticPcInbox].some(n=>n.inert||n.hasAttribute('aria-busy')),
    headers:document.querySelectorAll('.utd-editorial-header').length,
    pcButtons:document.querySelectorAll('.utd-editorial-pc-inbox').length
   }));
   assert.deepEqual(hydrated,{header:true,pc:true,enabled:true,headers:1,pcButtons:1},'replaced or duplicated shell');
   if(previewed){
    assert.deepEqual(await b.p.evaluate(()=>window.__previewTeams.map(t=>t.isConnected)),[true,true],'matching team panels should stay mounted');
    assert.deepEqual(await b.p.locator('#nextMatchStrip .nms-action-btn').evaluateAll(btns=>btns.map(b=>typeof b.onclick)),['function','function','function']);
   }
   const after=await snapshot(b.p,profile);
   await b.p.screenshot({path:join(out,name+'-settled.png'),animations:'disabled'});
   assert.deepEqual(after,before,'header, sidebar or original match panel changed');
   const homeInfo=page=>page.evaluate(()=>({
    standings:[...document.querySelectorAll('#mainMiniTable tr')].map(r=>[...r.cells].map(c=>c.textContent.trim())),
    articles:[...document.querySelectorAll('#desktopHomeNewsItems a')].map(a=>a.getAttribute('href')),
    match:[...document.querySelectorAll('#nextMatchStrip > .nmh-top > .nmh-team')].map(t=>[t.textContent.trim(),t.querySelector('img')?.getAttribute('src')])
   }));
   const reference=await homeInfo(a.p),current=await homeInfo(b.p);
   assert.deepEqual(current.standings,reference.standings,'standings changed');
   assert.deepEqual(current.match,reference.match,'fixture changed');
   // The home-only editorial change reserves links for the latest club story,
   // player or match, league and cup. Pin all four at the fixed replay clock.
   // The former selection placed several unrelated league schedules in a row.
   const links=current.articles;
   const curated=[
    'video:mlIWGMvFIWg',
    'faCup2627:north-r2-4',
    'league:schedule-roundup-855c31246a6739e49c22',
    'mmbelwaCup:schedule-roundup-3b415ce682c64891f62f'
   ].map(id=>'#/news/article/'+encodeURIComponent(id));
   assert.equal(new Set(links).size,links.length);
   const allowed=await b.p.evaluate(()=>{
    const f=readChitekoFeed();
    return !f||f.preview?[]:[...f.articles,...f.archive].filter(a=>Date.parse(a.firstPublishedAt)<=Date.now()).map(a=>'#/news/article/'+encodeURIComponent(a.id));
   });
   if(curated.every(href=>allowed.includes(href)))assert.deepEqual(links,curated,'club/player/league/cup home destinations');
   else assert.deepEqual(links,reference.articles,'unexpected change outside reviewed feed');
   assert.ok(links.every(href=>allowed.includes(href)),'unpublished article link');
   if(allowed.length>=10)assert.equal(links.length,4,'expected four supporting stories');
   if(width<1200)assert.equal(await b.p.locator('#cuHomeSchedule').isVisible(),false);
   await checkPromotionStrip(profile,a.p,b.p);
   if(name==='wide-pc-ko')await checkHomeResize(b.p);
   if(name==='mobile-ko'){
    // Compare the actual classic scripts in the two independent Pages builds.
    const matchData=page=>page.evaluate(()=>({
     standings:leagueData, matches:collectPlayedMatches(), cups:getCups(),
     forecast:runMonteCarloSimulation(50,null,1229)
    }));
    const expected=await matchData(a.p);
    const fa=expected.cups.find(c=>c.id==='faCup2627');
    // FAM moved the cut-off from halfway to 27 December. Only the first
    // comparison across that schema change uses the reviewed draw metadata.
    // Keep all matches, entrants, schedules, league and forecast assertions.
    if(fa?.firstHalfSeeds && !fa.nationalSeeds){
     const draw=JSON.parse(readFileSync(new URL('../automation/cup-sync/cup-snapshot.json',import.meta.url),'utf8'));
     assert.equal(draw.updatedAt,'2026-12-30');
     assert.equal(draw.nationalSeeds.length,8);
     assert.deepEqual(draw.easternPlayoff.map(t=>t.en),['Ntaja Rangers','Namikango Mission']);
     delete fa.firstHalfSeeds;
     for(const key of ['nationalSeeds','drawAliases','easternPlayoff','updatedAt'])fa[key]=draw[key];
     for(const lang of ['Ko','En']){
      fa['details'+lang][2][1]=draw['details'+lang][2][1];
      const rule=draw['info'+lang][3][1][4];
      assert.equal(rule.tag,lang==='Ko'?'시드':'Seeded');
      fa['info'+lang][3][1][4]=rule;
     }
    }
    // Only recognized model migrations may change the seeded forecast. Keep
    // standings, results, cups and the complete shipped forecast under test.
    const runs=page=>page.evaluate(()=>LEAGUE_SIMULATION_ITERATIONS);
    const priorSize=page=>page.evaluate(()=>typeof LEAGUE_PRIOR_2526==='undefined'?null:LEAGUE_PRIOR_2526.matches);
    const priorMigration=await runs(a.p)===30000 && await runs(b.p)===30000 &&
     await priorSize(a.p)===null && await priorSize(b.p)===229;
    const cupPriorSize=page=>page.evaluate(()=>typeof LEAGUE_CUP_PRIOR_2526==='undefined'?null:Object.keys(LEAGUE_CUP_PRIOR_2526).length);
    const cupMigration=await runs(a.p)===30000 && await runs(b.p)===30000 &&
     await priorSize(a.p)===229 && await priorSize(b.p)===229 &&
     await cupPriorSize(a.p)===null && await cupPriorSize(b.p)===15;
    if((await runs(a.p)===10000 && await runs(b.p)===30000) || priorMigration || cupMigration){
     const reference=await browser.newPage();
     try{
      await reference.addScriptTag({content:readFileSync(new URL('../data.js',import.meta.url),'utf8')});
      assert.equal(await runs(reference),30000);
      const forecast=await reference.evaluate(()=>runMonteCarloSimulation(50,null,1229));
      for(const key of ['iterations','myRemainingGames','remainingFixtureCount','whatIfFixedCount',
       'correctionApplied','correctionMode','correctionSampleSize','dcApplied','dcRho','dcSampleSize']){
       assert.deepEqual(forecast[key],expected.forecast[key],'unexpected change to '+key);
      }
      assert.deepEqual(forecast.results.map(t=>t.nameEn).sort(),expected.forecast.results.map(t=>t.nameEn).sort());
      // Production rewrites crest filenames. Preserve the exact team-to-asset
      // mapping from the baseline build independently of the new rank order.
      const crests=new Map(expected.forecast.results.map(t=>[t.nameEn,t.logoSrc]));
      for(const team of forecast.results){
       assert.ok(crests.has(team.nameEn));
       team.logoSrc=crests.get(team.nameEn);
      }
      if(priorMigration){
       // In the isolated source page only, rerun with the prior disabled.
       // Every field of the old projection must then match the baseline.
       assert.equal(await priorSize(reference),229);
       const control=await reference.evaluate(()=>{
        const original=leagueStrengthsForFixtures;
        try{
         leagueStrengthsForFixtures=current=>()=>current;
         return runMonteCarloSimulation(50,null,1229);
        }finally{leagueStrengthsForFixtures=original;}
       });
       for(const team of control.results)team.logoSrc=crests.get(team.nameEn);
       assert.deepEqual(control,expected.forecast,'non-prior change to the original forecast');
       assert.notDeepEqual(forecast,control,'25/26 prior had no effect');
       console.log('25/26 migration PASS: all baseline forecast fields reproduced without the prior');
      }
      if(cupMigration){
       // Only on first activation. Replay the original league model in an
       // isolated page, then compare the built forecast to the active source.
       assert.equal(await cupPriorSize(reference),15);
       const control=await reference.evaluate(()=>{
        const original=leagueForecastStrengthsForFixtures;
        try{
         leagueForecastStrengthsForFixtures=leagueStrengthsForFixtures;
         return runMonteCarloSimulation(50,null,1229);
        }finally{leagueForecastStrengthsForFixtures=original;}
       });
       for(const team of control.results)team.logoSrc=crests.get(team.nameEn);
       assert.deepEqual(control,expected.forecast,'non-cup change to the original league forecast');
       assert.notDeepEqual(forecast.results,control.results,'25/26 cup prior had no effect');
       console.log('25/26 cup migration PASS: complete original forecast reproduced with cup adjustment off');
      }
      assert.ok(Math.abs(forecast.results.reduce((s,t)=>s+t.promotePct,0)-100)<1e-8);
      expected.forecast=forecast;
     }finally{await reference.close();}
    }
    assert.deepEqual(await matchData(b.p),expected,'shipped match data changed');
   }
   await comparePreview(a,b,profile);
   // A warm reload also starts with the single current shell and reaches the correct view.
   await b.p.reload({waitUntil:'domcontentloaded',timeout:45000});
   await ready(b.p,profile);
   assert.equal(await b.p.locator('.utd-editorial-header').count(),1);
   assert.equal(await b.p.locator('#utdEditorialHeader').getAttribute('inert'),null);
   if(width<=880)assert.equal(await b.p.locator('#appSidebar>.side-crest-row').isVisible(),false);
   // Test the actual mobile season selector; desktop retains its own navigation.
   if(width<=880)await pickSeason(b.p,'26/27','25/26');
   else await b.p.evaluate(()=>openSeasonArchive());
   await b.p.waitForFunction(()=>document.body.classList.contains('season-archive'),null,{timeout:30000});
   if(width<=880){
    assert.equal(await b.p.locator('#utdEditorialHeader').isVisible(),true);
    assert.equal(await b.p.locator('#appSidebar>.side-crest-row').isVisible(),false);
    assert.equal(await b.p.locator('.ue-strip').isVisible(),true);
    assert.equal(await b.p.locator('.ue-season-ended').isVisible(),true);
    assert.equal(await b.p.locator('.ue-news').isVisible(),true);
    assert.equal(await b.p.locator('.ue-season-ended').innerText(),(lang==='ko'?'시즌 종료':lang==='ny'?'Nyengo yatha':'Season ended'));
    const archiveHeader=await b.p.evaluate(()=>{
     const label=document.querySelector('.ue-season span:first-child'),status=document.querySelector('.ue-season-ended'),news=document.querySelector('.ue-news');
     const l=label.getBoundingClientRect(),s=status.getBoundingClientRect(),n=news.getBoundingClientRect();
     return {name:label.textContent,overflow:label.scrollWidth>label.clientWidth+1||label.scrollHeight>label.clientHeight+1,headerBounds:l.left>=0&&l.right<=innerWidth+1,leftOfNews:s.right<=n.left+1};
    });
    assert.equal(archiveHeader.name,(lang==='ko'?'음벨와 노던 리전 풋볼 리그':"M'mbelwa Northern Region Football League")+' · 25/26');
    assert.equal(archiveHeader.overflow,false,'historical league label must not truncate');
    assert.equal(archiveHeader.headerBounds,true);
    assert.equal(archiveHeader.leftOfNews,true);
    assert.equal(await b.p.locator('.ue-week').isVisible(),false);
    for(const cup of await b.p.locator('[data-ue-cup]').all())assert.equal(await cup.isVisible(),false);
    assert.match(await b.p.locator('.ue-season').innerText(),/25\/26/);
    assert.equal(await b.p.locator('#viewToggleFade').isVisible(),false);
    assert.equal(await b.p.locator('#mTabbar').isVisible(),true);
    assert.equal(await b.p.locator('#mTabbar [data-view="rank"]').isVisible(),false);
    assert.equal(await b.p.locator('#mTabbar [data-archive-tab="main"]').getAttribute('aria-current'),'page');
    for(const tab of ['weekly','clubs','main']){
     await b.p.locator('#mTabbar [data-archive-tab="'+tab+'"]').click();
     await b.p.waitForFunction(tab=>document.querySelector('#mTabbar [data-archive-tab="'+tab+'"]')?.getAttribute('aria-current')==='page',tab);
     assert.equal(await b.p.locator('#mTabbar [data-archive-tab="'+tab+'"]').getAttribute('aria-current'),'page');
     assert.equal(await b.p.locator('#archive'+({weekly:'Weekly',clubs:'Clubs',main:'Main'})[tab]+'Pane').isVisible(),true);
    }
    await b.p.screenshot({path:join(out,name+'-archive.png'),animations:'disabled'});
    await b.p.locator('#mTabbar [data-view="more"]').click();
    assert.equal(await b.p.locator('#moreSheetSettings .side-controls').isVisible(),true);
    assert.equal(await b.p.locator('#moreSheetModal .more-sheet-item[data-view="predict"]').isVisible(),false);
    assert.equal(await b.p.locator('#moreSheetModal .more-sheet-item[href*="dcinside"]').isVisible(),true);
    await b.p.locator('#moreSheetModal .close-btn').click();
    if(name==='mobile-ko'){
     await b.p.locator('#moreSheetModal').waitFor({state:'hidden'});
     await b.p.locator('.ue-news').click();
     await b.p.waitForFunction(()=>document.body.dataset.view==='news'&&!document.body.classList.contains('season-archive'),null,{timeout:30000});
     assert.equal(await b.p.locator('#chitekoNewsView').isVisible(),true);
     assert.equal(await b.p.locator('#reportView').isVisible(),false);
     await b.p.evaluate(()=>openSeasonArchive());
     await b.p.waitForFunction(()=>document.body.classList.contains('season-archive'),null,{timeout:30000});
    }
   }else{
    assert.equal(await b.p.locator('#utdEditorialHeader').isVisible(),false);
    assert.equal(await b.p.locator('#appSidebar>.side-crest-row').isVisible(),true);
    assert.equal(await b.p.locator('#viewToggleFade').isVisible(),true);
    assert.equal(await b.p.locator('#mTabbar').isVisible(),false);
   }
   if(width<=880){
    await b.p.locator('#moreSheetModal').waitFor({state:'hidden'});
    await pickSeason(b.p,'25/26','26/27');
   }else await b.p.evaluate(()=>exitSeasonArchive());
   await b.p.waitForFunction(()=>!document.body.classList.contains('season-archive'),null,{timeout:30000});
   if(width<=880){
    assert.equal(await b.p.locator('#utdEditorialHeader').isVisible(),true);
    assert.equal(await b.p.locator('#appSidebar>.side-crest-row').isVisible(),false);
    assert.equal(await b.p.locator('.ue-strip').isVisible(),true);
    assert.equal(await b.p.locator('.ue-season-ended').isVisible(),false);
    assert.match(await b.p.locator('.ue-season').innerText(),/26\/27/);
    assert.equal(await b.p.locator('#mTabbar [data-view="rank"]').isVisible(),true);
    assert.equal(await b.p.locator('#mTabbar [data-archive-tab="main"]').isVisible(),false);
   }
   assert.deepEqual(a.faults,[],'baseline runtime faults');
   assert.deepEqual(b.faults,[],'changed runtime faults');
   await checkRankScope(profile);
   await checkFaCards(profile);
   records.push({name,result:'pass',initial,hydrated,baseline:before,settled:after});
  }catch(e){records.push({name,result:'fail',error:String(e.stack||e)});console.error(name,e);}
  finally{release();await a.ctx.close();await b.ctx.close();writeFileSync(join(out,'results.json'),JSON.stringify(records,null,2));}
 }
 // A broken app download must never reveal the old current-season mobile header.
 const f=await safe(changed,profiles[0]);
 try{
  await f.p.route(/\/app\.js(?:\?|$)/,route=>route.abort());
  await f.p.goto(f.url,{waitUntil:'domcontentloaded',timeout:45000});
  assert.equal(await f.p.locator('#utdEditorialHeader').isVisible(),true);
  assert.equal(await f.p.locator('#appSidebar>.side-crest-row').isVisible(),false);
  assert.equal(await f.p.locator('#utdEditorialHeader').getAttribute('inert'),'');
  await f.p.screenshot({path:join(out,'mobile-app-failure.png')});
  await f.p.unroute(/\/app\.js(?:\?|$)/);
  await f.p.reload({waitUntil:'domcontentloaded',timeout:45000});
  await ready(f.p,profiles[0]);
  assert.equal(await f.p.locator('#nextMatchStrip').getAttribute('aria-busy'),null);
  assert.equal(await f.p.locator('#utdEditorialHeader').getAttribute('inert'),null);
  records.push({name:'app-download-failure',result:'pass'});
 }catch(e){records.push({name:'app-download-failure',result:'fail',error:String(e.stack||e)});console.error(e);}
 finally{await f.ctx.close()}
}finally{await browser.close();writeFileSync(join(out,'results.json'),JSON.stringify(records,null,2));}
if(records.some(r=>r.result!=='pass')||records.length!==profiles.length+1)process.exitCode=1;

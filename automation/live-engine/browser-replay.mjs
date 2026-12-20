// Real Chromium on the built Pages artifact; all match messages below are
// synthetic and all public API traffic is intercepted (zero live API requests).
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const origin=process.env.SITE_URL||'http://127.0.0.1:8080/UTD/';
const now='2026-12-06T13:00:00.000Z',start='2026-12-06T12:30:00.000Z';
const club={id:'chizumulu_united',name:'Chizumulu United FC'},opponent={id:'chintheche_united',name:'Chintheche United FC'};
const faOpponent={id:'chilumba_barracks',name:'Chilumba Barracks FC'};
const make=(id,code,home,away,score,events=[])=>({matchId:id,competition:{code},homeTeam:home,awayTeam:away,status:'live',score,minute:30,minuteText:"30'",date:'2026-12-06',round:null,firstSeenAt:start,lastSeenAt:now,completedAt:null,quality:'ok',liveness:'live',events});
const goal={type:'goal',side:'away',team:club.name,minuteText:"30'",minute:30,score:{home:0,away:1},players:[{name:'Desire Enosi',role:'scorer',count:1}],observationId:1,sourceTimestamp:now};
const cup=make('11111111-1111-4111-8111-111111111111','nrfa_mmbelwa_cup',opponent,club,{home:0,away:1},[goal,{...goal,observationId:2,minuteText:'30th minute'}]);
const fa=make('22222222-2222-4222-8222-222222222222','presidential_fa_cup',club,faOpponent,{home:2,away:0});
const other=make('33333333-3333-4333-8333-333333333333','nrfa_mmbelwa_cup',faOpponent,opponent,{home:7,away:0});
const snapshot=(matches)=>({type:'snapshot',matches,finishedWithinHours:6,asOf:now});
const board=matches=>({matches,finishedWithinHours:6,asOf:now});
// Replay the historical pre-kickoff state in the browser only, before app init.
// Recorded production results must remain authoritative outside this test.
async function installReplayFixture(page,{includeFa=false}={}){
 await page.route(/\/data\.js(?:\?|$)/,async route=>{
  const response=await route.fetch();
  const body=await response.text();
  await route.fulfill({response,body:body+`\n;{
   const c=cupTournaments.find(c=>c.id==='mmbelwaCup');
   const m=c.rounds.flatMap(r=>r.matches||[]).find(m=>m.id==='mmbelwa-r1-14');
   if(!m)throw Error('Missing replay fixture');
   const resetResult=m=>{
    for(const key of ['homeScore','awayScore','winnerSide','winnerSource','pso','chizumuluScorers','forfeit','postponed','cancelled','canceled'])delete m[key];
   };
   resetResult(m);
   if(${includeFa}){
    const faCup=cupTournaments.find(c=>c.id==='faCup2627');
    const fixture=faCup?.rounds.flatMap(r=>r.matches||[]).find(m=>m.id==='north-r1-4');
    if(!fixture)throw Error('Missing FA replay fixture');
    resetResult(fixture);
    Object.assign(fixture,{id:'pilot-fa-1',date:'2026-12-06',time:'14:30'});
   }
  }\n`});
 });
}
const browser=await chromium.launch({args:['--no-sandbox']});
mkdirSync('smoke-results/live-engine',{recursive:true});
try{
 // First connection is deliberately tested while the old HTTP request is
 // unresolved. The two viewports cover empty and already buffered snapshots.
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
   await installReplayFixture(page);
  const before=new Date(Date.parse(start)-1000).toISOString();
  let peer=null,connections=0,liveCalls=0,structuredCalls=0,recoveryCalls=0,release;
  const gate=new Promise(resolve=>{release=resolve;});
  const first={...cup,firstSeenAt:start,lastSeenAt:start,minute:0,minuteText:"0'",score:{home:0,away:0},events:[]};
  await page.clock.setFixedTime(new Date(before));
  await page.route('https://api.chizumulu.net/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/v1/live'){liveCalls++;await gate;return route.fulfill({json:{matches:[],asOf:start}}).catch(()=>{});}
   if(path==='/v1/structured'){structuredCalls++;return route.fulfill({json:{items:[]}});}
   if(path==='/v1/scoreboard'||path==='/v1/changes')recoveryCalls++;
   return route.fulfill({json:{}});
  });
  await page.route('https://api.open-meteo.com/**',route=>route.abort());
  await page.routeWebSocket('wss://api.chizumulu.net/v1/stream',ws=>{
   connections++;peer=ws;ws.onMessage(msg=>{if(msg==='ping')ws.send('pong');});
   ws.send(JSON.stringify({type:'snapshot',matches:width===1440?[first]:[],finishedWithinHours:6,asOf:before}));
  });
  try{
   await page.goto(origin,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>liveEngine2Transport?.connected&&!!document.querySelector('#nextMatchStrip .nmh-center'),{},{timeout:8000});
   assert.equal(liveCalls,1);assert.equal(structuredCalls,0,'socket waited for legacy HTTP');assert.equal(connections,1);
   await page.evaluate(()=>{
    const f=listMyCupFixtures(getDisplayCups().find(c=>c.id==='mmbelwaCup'))[0];
    const original=pickNextMatchesForStrip;
    try{pickNextMatchesForStrip=()=>({primary:f,secondary:null});renderNextMatchStrip();}
    finally{pickNextMatchesForStrip=original;}
   });
   assert.equal(await page.locator('#nextMatchStrip .nmh-live-score').count(),0,'premature score');
   await page.clock.setFixedTime(new Date(start));
   if(width===390){
    await page.waitForFunction(()=>/중계 연결 중|Connecting to live coverage/.test(document.querySelector('#nextMatchStrip .nmh-dday-clock')?.textContent||''),{},{timeout:2500});
    assert.equal(await page.locator('#nextMatchStrip .nmh-live-score').count(),0,'fabricated score');
    peer.send(JSON.stringify({type:'update',asOf:start,matches:[first],removed:[],events:[]}));
   }
   await page.waitForFunction(()=>[...document.querySelectorAll('#nextMatchStrip .nmh-live-num')].map(e=>e.textContent).join(':')==='0:0',{},{timeout:2500});
   assert.equal(liveCalls,1);assert.equal(structuredCalls,0);assert.equal(recoveryCalls,0);assert.equal(connections,1);
   console.log('PASS kickoff transition width='+width+' cached='+(width===1440)+' without extra API requests');
  }finally{release();await page.close();}
 }
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
  await installReplayFixture(page,{includeFa:true});
  let connections=0,peer=null,mode='normal',items=[],counts={live:0,structured:0,scoreboard:0,changes:0};
  await page.clock.setFixedTime(new Date(now));
  await page.route('https://api.chizumulu.net/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/v1/live'){counts.live++;return route.fulfill({json:{matches:[],asOf:now}});}
   if(path==='/v1/structured'){counts.structured++;return route.fulfill({json:{items}});}
   if(path==='/v1/scoreboard'){counts.scoreboard++;return route.fulfill({json:board([cup,fa,other])});}
   if(path==='/v1/changes'){counts.changes++;return route.fulfill({json:{cursor:55,more:false,changes:[]}});}
   return route.fulfill({json:{}});
  });
  await page.route('https://api.open-meteo.com/**',r=>r.abort());
  await page.routeWebSocket('wss://api.chizumulu.net/v1/stream',ws=>{
   connections++;peer=ws;
   ws.onMessage(msg=>{assert.equal(msg,'ping');ws.send('pong');});
   if(mode==='reject'){ws.close({code:1011,reason:'simulated outage'});return;}
   ws.send(JSON.stringify(snapshot([cup,fa,other])));
  });
  await page.goto(origin+'?liveEngine=1',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof liveEngine2Enabled==='function'&&typeof getCups==='function');
  assert.equal(await page.evaluate(()=>liveEngine2Enabled()),false);
  assert.equal(connections,0);assert.equal(counts.scoreboard,0);
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof liveEngine2Enabled==='function'&&typeof getCups==='function');
  assert.equal(await page.evaluate(()=>liveEngine2Enabled()),true);
  await page.evaluate(async()=>{await syncLiveEngine2();liveEngine2Redraw();});
  await page.waitForFunction(()=>liveEngine2Transport?.connected&&liveEngine2Board?.matches.length===3);
  await page.waitForFunction(()=>liveEngine2CupRows.some(m=>m.cupId==='faCup2627'));
  const check=()=>page.evaluate(()=>liveEngine2CupRows.map(r=>({cup:r.cupId,score:r.score,goals:r.goals.length,stale:r.stale})));
  assert.deepEqual((await check()).sort((a,b)=>a.cup.localeCompare(b.cup)),[
   {cup:'faCup2627',score:{home:2,away:0},goals:0,stale:false},
   {cup:'mmbelwaCup',score:{home:0,away:1},goals:1,stale:false}]);
  // The two cup bars must be driven by the same exact live fixtures, not
  // the tournament-wide status. Both are present even if the bar is rotating.
  await page.evaluate(()=>{renderNextMatchStrip();nmcSyncCupLiveStates(document.getElementById('nmCupPanel'));});
  const labels=await page.evaluate(()=>getDisplayCups().filter(c=>['mmbelwaCup','faCup2627'].includes(c.id)).map(c=>{
   const f=listMyCupFixtures(c)[0];
   return {id:c.id,label:cupLiveRoundLabel(f)};
  }));
  assert.ok(labels.find(x=>x.id==='mmbelwaCup').label.includes('1R')||labels.find(x=>x.id==='mmbelwaCup').label.includes('R1'));
  assert.ok(/음벨와컵|M.mbelwa Cup/.test(labels.find(x=>x.id==='mmbelwaCup').label));
  assert.ok(/FA컵|FA Cup/.test(labels.find(x=>x.id==='faCup2627').label));
  assert.equal(await page.locator('.utd-editorial-header .ue-live').count(),0);
  // When the desktop commentary takes over, temporarily render the summary
  // at a narrow viewport to assert both bars without changing match data.
  await page.setViewportSize({width:390,height:900});
  await page.evaluate(()=>renderCupHeroPanel());
  for(const id of ['mmbelwaCup','faCup2627']){
   assert.equal(await page.locator('.nmc-sec[data-cup="'+id+'"] .nmc-state-desktop').getAttribute('data-match-status'),'live');
   assert.match(await page.locator('.nmc-sec[data-cup="'+id+'"] .nmc-state-mobile').textContent(),/진행 중|Live/);
   assert.equal(await page.locator('.nmc-pc-item[data-cup="'+id+'"] [data-cup-live-pill]').getAttribute('data-match-status'),'live');
  }
  await page.setViewportSize({width,height:900});
  // Exercise the real main card renderer for each cup, using only the
  // registered fixture in this browser session, then restore normal selection.
  for(const id of ['mmbelwaCup','faCup2627']){
   const rendered=await page.evaluate(id=>{
    const original=pickNextMatchesForStrip;
    try{
     const fixture=listMyCupFixtures(getDisplayCups().find(c=>c.id===id))[0];
     pickNextMatchesForStrip=()=>({primary:fixture,secondary:null});
     renderNextMatchStrip();
     const el=document.getElementById('nextMatchStrip');
     return {live:el.classList.contains('nms-live'),label:el.querySelector('.nmh-live-week')?.textContent,expected:cupLiveRoundLabel(fixture)};
    }finally{pickNextMatchesForStrip=original;}
   },id);
   assert.equal(rendered.live,true,JSON.stringify(rendered));
   assert.equal(rendered.label,rendered.expected);
   if(width===1440){
    const geometry=await page.evaluate(()=>{
     const teams=[...document.querySelectorAll('#nextMatchStrip .nmh-top > .nmh-team')];
     const box=e=>{const r=e?.getBoundingClientRect();return r?{top:r.top,bottom:r.bottom,center:(r.top+r.bottom)/2}:null;};
     return teams.map(team=>({crest:box(team.querySelector('.nmh-crest')),name:box(team.querySelector('.nm-short')),rank:box(team.querySelector('.nms-opp-rank')),goals:box(team.querySelector('.nmh-live-goals'))}));
    });
    assert.equal(geometry.length,2);
    const [home,away]=geometry;
    assert.ok(Math.abs(home.crest.center-away.crest.center)<=1,'Live crests must align: '+JSON.stringify(geometry));
    assert.ok(Math.abs(home.name.bottom-away.name.bottom)<=1,'Live club names must align: '+JSON.stringify(geometry));
    if(home.rank&&away.rank)assert.ok(Math.abs(home.rank.top-away.rank.top)<=1,'Live ranks must align: '+JSON.stringify(geometry));
    if(id==='mmbelwaCup')assert.ok(Boolean(home.goals)!==Boolean(away.goals),'Asymmetric goal rows must be exercised');
   }
   assert.ok(!/주차|\\bWK\\b/.test(rendered.label));
  }
  await page.evaluate(()=>renderNextMatchStrip());
  async function openCup(id){
   await page.evaluate(id=>{
    const c=getDisplayCups().find(c=>c.id===id);
    const key=id==='faCup2627'?'pilot-fa-1':'mmbelwa-r1-14';
    const r=c.rounds.find(r=>r.matches?.some(m=>m.id===key));
    openCupLinkedFixture(c,r,r.matches.find(m=>m.id===key));
   },id);
   await page.locator('#matchDetailModal').waitFor({state:'visible'});
  }
  for(const [id,score] of [['mmbelwaCup','0 : 1'],['faCup2627','2 : 0']]){
   await openCup(id);
   assert.equal((await page.locator('#matchCenterIdentity .fixture-info-score strong').innerText()).trim(),score);
   await page.locator('#matchCenterView').screenshot({path:'smoke-results/live-engine/'+id+'-'+width+'.png'});
   await page.locator('#matchCenterView .match-center-back').evaluate(el=>el.click());
   await page.waitForFunction(()=>!isMatchCenterPath(location.hash.replace(/^#\/?/,'')));
  }
  // Push a stale full replacement; score stays but minute is withheld.
  peer.send(JSON.stringify({type:'update',asOf:now,matches:[{...cup,liveness:'stale'}],removed:[],events:[]}));
  await page.waitForFunction(()=>liveEngine2CupRows.some(r=>r.cupId==='mmbelwaCup'&&r.stale&&r.minute===null));
  // Lost connection: HTTP board and cursor restore state. Reconnect later gets
  // a fresh snapshot; there is no need to replay event alerts.
  mode='reject';peer.close({code:1011});
  await page.waitForFunction(()=>!liveEngine2Transport?.connected);
  await page.waitForFunction(()=>liveEngine2Board?.matches.length===3&&liveEngine2CupRows.some(r=>!r.stale));
  assert.equal(counts.scoreboard,1);assert.equal(counts.changes,1);
  await page.evaluate(async()=>{for(let i=0;i<8;i++)await liveEngine2Transport.poll();});
  assert.equal(counts.scoreboard,1);assert.equal(counts.changes,1);
  mode='normal';
  await page.waitForFunction(()=>liveEngine2Transport?.connected,{},{timeout:15000});
  // Structured PSO evidence must veto the numeric board, even after reconnect.
  items=[{sourceTimestamp:now,latestObservation:{text:'Penalty shootout'},structured:{competition:{code:'nrfa_mmbelwa_cup'},matches:[{competitionCode:'nrfa_mmbelwa_cup',homeTeam:opponent.name,awayTeam:club.name,dateText:'2026-12-06',status:'full_time',pso:'4:3',homeScore:1,awayScore:1}]}}];
  await page.evaluate(async()=>{await fetchLeagueStructuredRecentMatches();liveEngine2Redraw();});
  assert.equal(await page.evaluate(()=>cupLiveForFixture('mmbelwaCup','Chintheche United FC','Chizumulu United FC',kickoffUTCMillis('2026-12-06','14:30'))),null);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForFunction(()=>!liveEngine2Transport?.connected&&liveEngine2Board===null);
  console.log('PASS browser live-engine width='+width+' sockets='+connections+' intercepted='+JSON.stringify(counts)+'; actual external requests=0');
  await page.close();
 }
}finally{await browser.close();}

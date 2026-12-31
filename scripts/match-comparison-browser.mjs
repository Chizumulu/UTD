import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

// Dismiss unrelated automatic notices through their real controls, not by
// hiding DOM. Captures must show the comparison rather than an overlay.
const notices=[['dialog.ctn-dialog[open]','.ctn-close'],['#disclaimerModal','.dc-confirm'],['#newsPopupModal','.news-popup-close-x'],['#matchdayPopupModal','.matchday-popup-btn-close']];
async function watchNotices(page) {
  for (const [selector, button] of notices) {
    const notice = page.locator(selector);
    await page.addLocatorHandler(notice, () => page.evaluate(({selector,button}) => document.querySelector(selector)?.querySelector(button)?.click(), {selector,button}));
  }
}
async function dismiss(page){
  for(let i=0;i<4;i++){
    for(const [modal,button] of notices){
      const root=page.locator(modal);
      if(await root.isVisible()) await page.evaluate(({modal,button}) => document.querySelector(modal)?.querySelector(button)?.click(), {modal,button});
    }
    await page.waitForTimeout(250);
  }
}
async function unobscured(page){
  for(const [selector] of notices) assert.equal(await page.locator(selector).isVisible(),false,'Notice covers comparison: '+selector);
  const content=page.locator('#matchCompareModal .match-compare-modal-content');
  if(await page.locator('#matchCenterView').count()){
    // Completed fixtures have no weather card; the H2H tab also hides the
    // stats board. Scroll the actual visible content of the active tab.
    const tab=await page.locator('#matchCenterView').getAttribute('data-tab');
    const target=tab==='h2h'
      ? page.locator('#matchCompareBody .mc-compare-meet:visible').first()
      : page.locator('#matchCompareBody :is(.mc-info,.mc-broadcast-board,.match-center-limited-compare):visible').first();
    await target.scrollIntoViewIfNeeded();
  }
  assert.ok(await content.evaluate(el=>{
    const r=el.getBoundingClientRect();
    const x=Math.min(innerWidth-2,Math.max(2,r.left+r.width/2));
    const top=Math.max(100,r.top+20), bottom=Math.min(innerHeight-80,r.bottom-2);
    const y=document.getElementById('matchCenterView')?(top+bottom)/2:Math.min(innerHeight-2,Math.max(2,r.top+20));
    return el.contains(document.elementFromPoint(x,y));
  }),'Comparison modal is not topmost');
}

// Resolve real stored fixtures dynamically. Upcoming and completed fixtures
// are separate cases, so an official postponement never removes our test input.
async function chooseFixture(page, kind, preferred=null) {
  return page.evaluate(({kind,preferred})=>{
    const club='Chizumulu United FC';
    const known=new Set(leagueData.map(t=>t.nameEn));
    const isScored=m=>Number.isInteger(m.homeScore)&&Number.isInteger(m.awayScore);
    let candidates=[];
    if(kind==='league'){
      candidates=[...new Set([...Object.keys(scheduledRounds),...Object.keys(roundsData)])].flatMap(roundKey=>
        buildRoundMatches(roundKey).filter(m=>known.has(m.homeEn)&&known.has(m.awayEn)).map(m=>({...m,roundKey,key:roundKey+':'+m.homeEn+':'+m.awayEn})));
    }else{
      const cup=getDisplayCups().find(c=>c.id===(kind==='fa'?'faCup2627':'mmbelwaCup'));
      candidates=(cup?.rounds||[]).flatMap((r,ri)=>(r.matches||[]).flatMap((m,mi)=>{
        if(!m||!known.has(m.home)||!known.has(m.away)||m.cancelled||m.canceled)return [];
        const f=matchCompareCupFixture(cup.id,ri,mi);
        return f?[{...f,homeEn:m.home,awayEn:m.away,homeKo:m.homeKo||leagueData.find(t=>t.nameEn===m.home)?.nameKo,awayKo:m.awayKo||leagueData.find(t=>t.nameEn===m.away)?.nameKo,ri,mi,key:cup.id+':'+(m.id||ri+':'+mi),displayTime:mmbelwaDisplayKickoff(cup.id,f)}]:[];
      }));
    }
    const rank=m=>{
      const mine=m.homeEn===club||m.awayEn===club;
      const upcoming=!m.postponed&&!m.movedToWeek&&!m.forfeit&&!isScored(m)&&!m.pendingResult&&!(kind!=='league'&&cupWinnerSide(m))&&!!m.kickoffDate;
      if(kind==='league')return (upcoming?0:100)+(m.homeEn===club?0:mine?5:10)+(m.kickoffTime?0:20);
      return (kind==='fa'?(upcoming?0:20):(isScored(m)&&!m.forfeit?0:20))+(mine?0:50)+(m.postponed?100:0);
    };
    candidates.sort((a,b)=>rank(a)-rank(b)||String(a.kickoffDate||'9999').localeCompare(String(b.kickoffDate||'9999'))||a.key.localeCompare(b.key));
    const m=candidates.find(m=>m.key===preferred)||candidates[0];
    if(!m)throw Error('No comparable '+kind+' fixture in season data');
    const status=m.forfeit?'forfeit':m.postponed||m.movedToWeek?'postponed':isScored(m)||(kind!=='league'&&cupWinnerSide(m))?'finished':m.pendingResult?'result-pending':m.kickoffDate?'upcoming':'date-pending';
    const time=kind==='league'?m.kickoffTime:m.displayTime;
    const date=status==='postponed'?'':m.kickoffDate;
    const kickoff=date&&time?kickoffUTCMillis(date,time):null;
    const kst=kickoff?new Date(kickoff+9*3600000).toISOString().slice(0,16):null;
    // The match-center header uses the registered compact competition label,
    // not the legacy comparison card's full competition title.
    const registeredCup=kind==='league'?null:getDisplayCups().find(c=>c.id===m.cupId);
    const compKo=registeredCup?(registeredCup.notchNameKo||registeredCup.chipKo||registeredCup.nameKo):'NRFA 리그 원';
    const compEn=registeredCup?(registeredCup.notchNameEn||registeredCup.chipEn||registeredCup.nameEn):'NRFA League One';
    return {...m,status,date,time,kst,played:isScored(m),side:matchCompareVenueSide(m),venue:matchCompareVenue(m,m.roundKey),
      roundKo:kind==='league'?wkKo(roundKeyPos(m.roundKey)):m.roundLabelKo,
      roundEn:kind==='league'?wkEn(roundKeyPos(m.roundKey),'WK',' '):m.roundLabelEn,
      compKo,compEn,
      now:date?new Date(date+'T00:00:00Z').getTime()-86400000:Date.parse('2026-12-03T08:00:00Z')};
  },{kind,preferred});
}
async function openFixture(page, competition, preferred=null) {
  const fixture=await chooseFixture(page,competition,preferred);
  await page.clock.setFixedTime(new Date(fixture.now));
  await page.evaluate(({kind,m})=>{
    if(kind==='league')openLinkedFixture(m,true);
    else{
      const cup=getDisplayCups().find(c=>c.id===m.cupId);
      openCupLinkedFixture(cup,cup.rounds[m.ri],cup.rounds[m.ri].matches[m.mi]);
    }
  },{kind:competition,m:fixture});
  // The pinned before version still uses the legacy popup; do not wait
  // for a tab that only exists in the new match center.
  if(await page.locator('#matchCenterView').count()) await page.locator('#matchCenterCompareTab').click();
  else await page.locator('#matchDetailBody [data-fixture-action="compare"]').click();
  return fixture;
}

async function checkPanel(modal, fixture, width, language='ko') {
  const panel=modal.page().locator('#matchCenterIdentity');
  const weather=modal.locator('.mc-info');
  const text=await panel.innerText();
  const ko=language==='ko';
  const home=ko?'홈':'HOME',away=ko?'원정':'AWAY';
  assert.deepEqual(await modal.locator('.mc-info-side').allTextContents(),fixture.side==='home'?[home,away]:fixture.side==='away'?[away,home]:[]);
  assert.equal(await panel.locator('[data-match-status]').getAttribute('data-match-status'),fixture.status);
  const times=fixture.date&&fixture.time&&fixture.kst?[fixture.time.padStart(5,'0')+' CAT',fixture.kst.slice(11)+' KST']:[];
  const shownTimes=await panel.locator('.mc-info-times time').allTextContents();
  assert.equal(shownTimes.length,times.length);
  if(times.length){
    assert.equal(await panel.locator('time[datetime="'+fixture.date+'T'+fixture.time.padStart(5,'0')+'+02:00"]').count(),1);
    assert.equal(await panel.locator('time[datetime="'+fixture.kst+'+09:00"]').count(),1);
  }
  const heading=await panel.locator('.match-center-competition').innerText();
  assert.equal(heading.split(' · ')[0],ko?fixture.compKo:fixture.compEn,'Registered competition name');
  let round=ko?fixture.roundKo:fixture.roundEn;
  if(fixture.cupId==='faCup2627'&&round){
    if(ko && /^지역\s*\d+\s*(?:라운드|R)$/.test(round))round=round.replace(/^지역/,'지역 예선');
    else if(ko && /^(?:\d+강|준결승|결승)$/.test(round))round='본선 '+round;
    else if(!ko && /Regional/i.test(round)&&!/qualif/i.test(round))round=round.replace(/Regional/i,'Regional Qualifier');
    else if(!ko && /^(?:Round of \d+|Quarter[- ]finals|Semi[- ]finals|Final)$/i.test(round))round='Main Draw · '+round;
  }
  if(round)assert.ok(heading.includes(round),heading);
  const venue=fixture.venue?.[ko?'nameKo':'nameEn'];
  const venueName=panel.locator('.match-center-meta > div:nth-child(2) .mc-info-value');
  if(venue)assert.equal(await venueName.innerText(),venue);
  const sideLabel=panel.locator('.match-center-venue-type');
  if(fixture.side==='neutral')assert.equal(await sideLabel.innerText(),ko?'중립':'NEUTRAL');
  if(await sideLabel.count()){
    assert.ok((ko?['홈','원정','중립']:['HOME','AWAY','NEUTRAL']).includes(await sideLabel.innerText()));
    const nameBox=await venueName.boundingBox(), sideBox=await sideLabel.boundingBox();
    assert.ok(sideBox.y>=nameBox.y+nameBox.height-1,'Venue type must be below the venue name');
  }
  const weatherExpected=!['finished','forfeit','result-pending'].includes(fixture.status);
  assert.equal(await weather.count(),weatherExpected?1:0,'Weather card presence matches fixture state');
  assert.equal(await weather.locator('[data-match-forecast]').count(),weatherExpected?1:0);
  assert.equal(await weather.locator('time').count(),0,'Date must not repeat in comparison');
  if(weatherExpected){
    const height=await weather.evaluate(el=>el.getBoundingClientRect().height);
    assert.ok(height>0&&height<=48,'Weather row must be compact: '+height);
  }
  const dots=await modal.locator('.mc-form-dot:visible').evaluateAll(nodes=>nodes.map(node=>{
    const rect=node.getBoundingClientRect(),item=node.parentElement.getBoundingClientRect();
    return {width:rect.width,height:rect.height,inside:rect.left>=item.left-1&&rect.right<=item.right+1};
  }));
  assert.ok(dots.every(d=>d.width>=18&&Math.abs(d.width-d.height)<=1&&d.inside),'Form circles must be readable and not overlap: '+JSON.stringify(dots));
  const geometry=await panel.evaluate(el=>{
    const grid=el.querySelector('.match-center-meta'), hero=el.querySelector('.fixture-info-hero');
    const rect=hero.getBoundingClientRect(),children=[...hero.children].map(x=>x.getBoundingClientRect());
    return {height:el.offsetHeight,columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,
      overlap:children[0].right>children[1].left+1||children[1].right>children[2].left+1,
      overflow:[el,grid,hero,...grid.children].some(n=>n.scrollWidth>n.clientWidth+1),heroHeight:rect.height};
  });
  assert.equal(geometry.columns,2);
  assert.ok(!geometry.overlap&&!geometry.overflow&&geometry.heroHeight<240,JSON.stringify(geometry));
  return geometry;
}

async function checkCrestTheme(modal, dark = false) {
  const checks = await modal.evaluate((root, dark) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    function rgb(color) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    }
    function luminance(color) {
      const [r,g,b] = rgb(color).map(v => {
        v /= 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126*r + 0.7152*g + 0.0722*b;
    }
    function contrast(fg, bg) {
      const a = luminance(fg), b = luminance(bg);
      return (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
    }
    const panels = [...root.querySelectorAll('.mc-broadcast-board .mc-team-col')].map(panel => {
      const crest = panel.querySelector('.mc-team-logo');
      const p = panel.getBoundingClientRect();
      const image = crest?.getBoundingClientRect();
      const bg = getComputedStyle(panel).backgroundColor;
      return {
        offset: image ? Math.abs(image.left + image.width/2 - p.left - p.width/2) : null,
        margin: crest ? [getComputedStyle(crest).marginLeft, getComputedStyle(crest).marginRight] : null,
        bg: rgb(bg),
        contrast: [...panel.querySelectorAll('.mc-team-name,.mc-team-rank')].map(el => contrast(getComputedStyle(el).color,bg))
      };
    });
    const predictions = [...root.querySelectorAll('.cup-prediction-scenario')].map(panel => {
      const bg = getComputedStyle(panel).backgroundColor;
      return {
        bg: rgb(bg),
        contrast: [...panel.querySelectorAll('.cup-prediction-label,.mc-ai-prob-label,.mc-ai-prob-label b')].map(el => contrast(getComputedStyle(el).color,bg))
      };
    });
    return {panels,predictions};
  }, dark);
  assert.equal(checks.panels.length, 2);
  for (const panel of checks.panels) {
    if (panel.offset !== null) {
      assert.ok(panel.offset <= 1, 'Crest horizontal offset: ' + panel.offset);
      assert.deepEqual(panel.margin, ['0px','0px']);
    }
    if (dark) {
      assert.ok(Math.max(...panel.bg) < 100, JSON.stringify(panel));
      assert.ok(panel.contrast.every(v => v >= 4.5), JSON.stringify(panel));
    }
  }
  if (dark) for (const panel of checks.predictions) {
    assert.deepEqual(panel.bg, [30,34,48]);
    assert.ok(panel.contrast.every(v => v >= 4.5), JSON.stringify(panel));
  }
}

mkdirSync('compare-results', {recursive:true});
const browser = await chromium.launch({args:['--no-sandbox']});
const afterUrl = `http://127.0.0.1:${process.env.COMPARE_AFTER_PORT || 8092}/index.html`;
try {
  for (const width of [320,360,375,390,412,768,1440]) {
    for (const competition of ['league','fa','mbelwa']) {
      let baseline,baselineFixture;
      for (const [version,port] of [['before',process.env.COMPARE_BEFORE_PORT || 8091],['after',process.env.COMPARE_AFTER_PORT || 8092]]) {
        const page = await browser.newPage({viewport:{width,height:900}, timezoneId:'Asia/Seoul', serviceWorkers:'block', reducedMotion:'reduce'});
        await watchNotices(page);
        await page.clock.setFixedTime(new Date('2026-12-03T08:00:00Z'));
        await page.route('https://api.open-meteo.com/**', route=>route.abort());
        await page.goto('http://127.0.0.1:'+port+'/index.html',{waitUntil:'domcontentloaded'});
        await page.waitForFunction(() => typeof openMatchCompareModal === 'function' && typeof leagueData !== 'undefined');
        await dismiss(page);
        const fixture=await openFixture(page,competition,baselineFixture?.key);
        const modal = page.locator('#matchCompareModal');
        await modal.waitFor();
        await modal.locator('.mc-broadcast-board').waitFor({state:'visible'});
        await page.evaluate(()=>document.fonts.ready);
        await dismiss(page);
        await unobscured(page);
        const values = await modal.locator('.mc-team-name,.mc-team-rank,.mc-stat-row,.mc-form-dot,.mc-ai-score,.mc-ai-xg,.mc-ai-prob-label,.cup-match-prediction,.mc-h2h-row,.mc-played-note,.mc-prior-score,.mc-prior-wdl-item,.mc-prior-comp').evaluateAll(nodes=>nodes.map(n=>[n.className,n.textContent.trim()]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
        const comparable=values;
        if(version==='before'){baseline=comparable;baselineFixture=fixture;}
        else {
          const stable=list=>list.filter(([cls])=>!/^(?:mc-form-dot|mc-ai-|mc-played-note|neutral-prediction|cup-match-prediction)/.test(cls));
          if(fixture.key===baselineFixture.key&&fixture.status===baselineFixture.status&&!process.env.COMPARE_DATA_CHANGED)
            assert.deepEqual(stable(comparable),stable(baseline));
          else console.log('Fixture/data changed; check current data rather than comparing unrelated fixtures');
          const engine=await page.evaluate(m=>{
            const root=document.querySelector('#matchCompareModal');
            const actual=[...root.querySelectorAll('.mc-form-side')].map(side=>[...side.querySelectorAll('.mc-form-dot')].map(n=>n.className.match(/mc-form-([wdl])\b/)?.[1].toUpperCase()));
            const expected=[m.homeEn,m.awayEn].map(n=>computeOfficialFormGuide(n,leagueData.find(t=>t.nameEn===n)?.nameKo).recentForm.map(m=>m.result));
            const pred=!m.played&&!m.cupId?predictSingleMatch(m.homeEn,m.homeKo,m.awayEn,m.awayKo):null;
            const labels=[...root.querySelectorAll('.mc-ai-prob-label b')].map(n=>n.textContent);
            const probs=pred?[pred.homeWinPct,pred.drawPct,pred.awayWinPct]:[];
            return {actual,expected,labels,formatted:probs.map(v=>(v<10?v.toFixed(1):Math.round(v))+'%'),probs};
          },fixture);
          assert.deepEqual(engine.actual,engine.expected,'Displayed form must match official form');
          if(fixture.cupId&&!fixture.played&&fixture.side==='neutral'&&[fixture.homeEn,fixture.awayEn].includes('Chizumulu United FC')){
            const neutral=modal.locator('.cup-match-prediction [data-cup-prediction-side="neutral"]');
            assert.equal(await neutral.count(),1);
            assert.equal(await neutral.locator('.mc-ai-prob-label').count(),5);
            const groups=await neutral.locator('.mc-ai-prob-labels').evaluateAll(nodes=>nodes.map(n=>[...n.querySelectorAll('b')].reduce((sum,x)=>sum+Math.round(parseFloat(x.textContent)*10),0)));
            assert.deepEqual(groups,[1000,1000]);
          }
          const awarded = await page.evaluate(names => {
            const displayed = names.flatMap(n=>computeOfficialFormGuide(n).recentForm);
            const eligible = collectOfficialFormMatches();
            const official = collectOfficialFormMatches({includeForfeits:true});
            const formIds = displayed.filter(m=>m.forfeit).map(m=>m.fixtureId);
            const board = document.querySelector('#matchCompareModal .mc-form-row');
            const labelsOverlap = [...board.querySelectorAll('.mc-form-side')].some(side=>{
              const boxes=[...side.querySelectorAll('.mc-form-comp')].map(n=>n.getBoundingClientRect());
              return boxes.some((b,i)=>i>0&&b.left<boxes[i-1].right-0.5&&b.top<boxes[i-1].bottom-0.5);
            });
            return {formIds, excluded: eligible.every(m=>!m.forfeit),
              officialHasAwarded:official.some(m=>m.forfeit),
              marked:board.querySelectorAll('.mc-form-item.is-forfeit').length,labelsOverlap};
          },[fixture.homeEn,fixture.awayEn]);
          assert.ok(awarded.excluded,'Forfeits must be excluded from prediction data');
          assert.ok(awarded.marked>=awarded.formIds.length,'Forfeit markers must be rendered');
          assert.equal(awarded.labelsOverlap,false,'Competition labels must not overlap');

          if(engine.probs.length){
            assert.ok(engine.probs.every(p=>Number.isFinite(p)&&p>=0&&p<=100));
            assert.ok(Math.abs(engine.probs.reduce((s,p)=>s+p,0)-100)<1e-8);
            assert.deepEqual(engine.labels,engine.formatted,'Displayed odds must match prediction engine');
          }
          console.log('Panel geometry', competition, width, await checkPanel(modal, fixture, width));
          const board=modal.locator('.mc-broadcast-board');
          assert.equal(await board.locator('.mc-team-col').count(),2);
          await checkCrestTheme(modal);
          assert.ok(await board.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Board overflow at '+width);
          const records=modal.locator('.mc-broadcast-records');
          assert.ok(await records.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Lower panels overflow at '+width);
          const details=records.locator('.mc-forecast-details');
          if(competition==='league'&&!fixture.played) assert.equal(await details.count(),1,'League prediction must be exercised');
          if(await details.count()){
            assert.equal(await details.evaluate(n=>n.open),false);
            const summary=details.locator('summary');
            await summary.focus();
            await summary.press('Enter');
            assert.equal(await details.evaluate(n=>n.open),true);
            await summary.press('Enter');
            assert.equal(await details.evaluate(n=>n.open),false);
            assert.equal(await records.locator('.mc-forecast-score .mc-record-team').count(),2);
          }
          const prior=records.locator('.mc-prior-block');
          if(await prior.count()){
            assert.equal(await prior.locator('.mc-record-wdl-bar > span').count(),3);
            const counts=await prior.locator('.mc-prior-wdl-item b').allTextContents();
            assert.equal(counts.reduce((sum,x)=>sum+Number(x),0),await prior.locator('.mc-prior-row').count());
          }
          for(const row of await records.locator('.mc-h2h-row .mc-record-line').all()){
            assert.equal(await row.locator('.mc-record-team').count(),2);
            assert.equal(await row.locator('.mc-record-score').count(),1);
          }
        }
        const name='compare-results/'+competition+'-'+width+'-'+version;
        const body=modal.locator('#matchCompareBody');
        await body.evaluate(el=>{el.scrollTop=0;});
        await unobscured(page);
        await modal.screenshot({path:name+'.png',animations:'disabled'});
        // Mobile lower content is below the fold. Capture it at its real
        // scroll position, and capture the end of records as a second view.
        const records=modal.locator('.mc-broadcast-records');
        if(await records.isVisible()) await records.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
        await unobscured(page);
        await modal.screenshot({path:name+'-lower.png',animations:'disabled'});
        if(version==='after'&&await page.locator('#matchCenterH2hTab').count()) {
          await page.locator('#matchCenterH2hTab').click();
          await modal.locator('.mc-compare-meet').waitFor({state:'visible'});
        }
        if(await records.isVisible()) await records.evaluate(el=>el.scrollIntoView({block:'end',behavior:'instant'}));
        await unobscured(page);
        await modal.screenshot({path:name+'-history.png',animations:'disabled'});
        console.log('Unobscured comparison capture '+competition+' '+width+' '+version);
        await page.close();
      }
    }
  }
  // Replay the scheduled and postponed versions in isolated pages. The production
  // fixture may change status again without removing either regression case.
  for(const width of [320,390,1440])for(const postponed of [true,false]){
    const page=await browser.newPage({viewport:{width,height:900},timezoneId:'Asia/Seoul',serviceWorkers:'block',reducedMotion:'reduce'});
    // Match other fixed-clock browser cases: close real notices without animation timers.
    await watchNotices(page);
    await page.clock.setFixedTime(new Date('2026-12-15T06:00:00Z'));
    await page.route('https://api.open-meteo.com/**',route=>route.abort());
    await page.goto(afterUrl,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>typeof openMatchCompareModal==='function');
    await dismiss(page);
    await page.evaluate(postponed=>{
      const cup=cupTournaments.find(c=>c.id==='faCup2627');
      const ri=cup.rounds.findIndex(r=>r.matches?.some(m=>m.id==='north-r2-4'));
      const mi=cup.rounds[ri].matches.findIndex(m=>m.id==='north-r2-4');
      const matches=cup.rounds[ri].matches;
      const {id,home,homeKo,away,awayKo,venueType}=matches[mi];
      matches[mi]={id,home,homeKo,away,awayKo,venueType,date:'2026-12-27',time:'15:00',postponed};
      const f=matchCompareCupFixture(cup.id,ri,mi);
      openMatchCompareModal(f.home,f.homeKo,f.away,f.awayKo,null,null,{cupVenue:'neutral',cupFixture:f});
    },postponed);
    await page.locator('#matchCenterCompareTab').click();
    const panel=page.locator('#matchCompareModal .cup-match-prediction');
    if(postponed){
      await page.locator('#matchCompareBody .mc-broadcast-board').waitFor({state:'attached'});
      assert.equal(await page.locator('#matchCenterIdentity [data-match-status]').getAttribute('data-match-status'),'postponed');
      assert.equal(await page.locator('#matchCenterIdentity .mc-info-times time').count(),0);
      assert.equal(await panel.count(),0,'No advance forecast while the cup game is postponed');
      await page.close();
      continue;
    }
    await panel.waitFor({state:'visible'});
    assert.equal(await panel.locator('.mc-ai-prob-label').count(),5);
    assert.deepEqual(await panel.locator('.mc-ai-prob-labels').evaluateAll(nodes=>nodes.map(n=>[...n.querySelectorAll('b')].reduce((s,x)=>s+Math.round(parseFloat(x.textContent)*10),0))),[1000,1000]);
    assert.ok(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Cup prediction overflow '+width);
    await dismiss(page);
    await panel.screenshot({path:'compare-results/karonga-'+width+'.png'});
    await page.close();
  }
  // The R32 draw named Chizumulu as hosts but left the physical ground open.
  // Replay that state even if the schedule or score is subsequently published.
  for (const [width,language,theme] of [[320,'ko','light'],[390,'en','dark'],[768,'ny','light'],[1440,'ko','dark']]) {
    const page=await browser.newPage({viewport:{width,height:920},timezoneId:'Asia/Seoul',serviceWorkers:'block',reducedMotion:'reduce'});
    await watchNotices(page);
    await page.clock.setFixedTime(new Date('2026-12-31T08:00:00Z'));
    await page.route('https://api.open-meteo.com/**',route=>route.abort());
    await page.goto(afterUrl+'?lang='+language,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>typeof openCupLinkedFixture==='function');
    await dismiss(page);
    await page.evaluate(theme=>{
      applyTheme(theme);
      const raw=cupTournaments.find(c=>c.id==='faCup2627');
      const matches=raw.rounds.find(r=>r.matches?.some(m=>m.id==='fa-r32-10')).matches;
      const i=matches.findIndex(m=>m.id==='fa-r32-10');
      const {id,matchNo,home,homeKo,away,awayKo}=matches[i];
      matches[i]={id,matchNo,home,homeKo,away,awayKo,haConfirmed:true};
      const cup=getCups().find(c=>c.id===raw.id);
      const round=cup.rounds.find(r=>r.matches?.some(m=>m.id===id));
      openCupLinkedFixture(cup,round,round.matches.find(m=>m.id===id));
    },theme);
    await dismiss(page);
    for(const tab of ['details','compare']) {
      if(tab==='compare') await page.locator('#matchCenterCompareTab').click();
      const panel=page.locator((tab==='details'?'#matchDetailBody':'#matchCompareBody')+' .dedza-venue-forecast');
      await panel.waitFor({state:'visible'});
      await page.evaluate(()=>document.fonts.ready);
      assert.deepEqual(await panel.locator('.mc-ai-prob-label b').allTextContents(),
        ['35.4%','28.6%','36.0%','49.7%','50.3%','14.2%','22.3%','63.5%','25.3%','74.7%']);
      const boxes=await panel.locator('.dedza-venue-case').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
      if(width===1440) assert.ok(boxes[0].right<=boxes[1].left && boxes[0].top===boxes[1].top);
      if(width<500) assert.ok(boxes[0].bottom<=boxes[1].top);
      await panel.locator('summary').click();
      assert.ok(await panel.locator('.dedza-venue-basis').isVisible());
      assert.ok(await panel.evaluate(n=>[n,...n.querySelectorAll('.dedza-venue-case,.mc-ai-prob-label,.dedza-venue-basis')].every(el=>el.scrollWidth<=el.clientWidth+1)), 'Dedza forecast overflow '+width+' '+tab);
      await panel.screenshot({path:'compare-results/dedza-'+tab+'-'+width+'.png',animations:'disabled'});
    }
    await page.close();
  }
  // Round of 32 special. Keep the match links usable if only the calculator
  // fails. Cover direct entry, actual controls, revisits and the other cup.
  for (const [width,language,theme] of [[320,'ko','light'],[390,'en','dark'],[768,'ny','light'],[1440,'ko','dark']]) {
    const page=await browser.newPage({viewport:{width,height:960},timezoneId:'Asia/Seoul',serviceWorkers:'block',reducedMotion:'reduce'});
    await watchNotices(page);
    let requests=0;
    await page.route('**/fa-title-20261231.js*',async route=>{
      requests++;
      if(width===390 && requests===1) return route.abort();
      if(width===768) await new Promise(resolve=>setTimeout(resolve,500));
      await route.continue();
    });
    const route=afterUrl+'?lang='+language+'#/cup';
    await page.goto(width===320?route:route+'/faCup2627/r32',{waitUntil:'domcontentloaded'});
    await page.locator('[data-cup-tab="r32"]').waitFor({state:'visible'});
    await dismiss(page);
    await page.evaluate(theme=>applyTheme(theme),theme);
    if(width===320){
      assert.equal(requests,0);
      await page.locator('[data-cup-tab="r32"]').click();
    }
    const card=page.locator('#cupViewContent .r32-title');
    if(width===390){
      await card.locator('button.rmd-act-btn').waitFor({state:'visible'});
      assert.equal(await page.locator('.r32-game').count(),16);
      await card.locator('button.rmd-act-btn').click();
    }
    const value=card.locator('[data-title-value]');
    await value.waitFor({state:'visible'});
    await page.evaluate(()=>document.fonts.ready);
    await dismiss(page);
    const pending=await card.locator('[data-east]').count();
    assert.equal(await card.locator('[data-ground]').count(),27);
    assert.equal(await card.locator('tbody tr').count(),5);
    if(pending) assert.match(await value.textContent(),/0\.169%/);
    const headerContrast=await card.locator('thead tr').evaluate(row=>{
      function luminance(rgb){
        const [r,g,b]=rgb.match(/[\d.]+/g).map(v=>v/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
        return .2126*r+.7152*g+.0722*b;
      }
      const bg=luminance(getComputedStyle(row).backgroundColor);
      return [...row.cells].map(cell=>{
        const fg=luminance(getComputedStyle(cell).color);
        return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);
      });
    });
    assert.ok(headerContrast.length===3 && headerContrast.every(r=>r>=4.5),'Title table contrast '+width+' '+headerContrast);
    await card.screenshot({path:'compare-results/fa-title-'+width+'.png',animations:'disabled'});
    await card.locator('[data-preset="neutral"]').click();
    if(pending) assert.match(await value.textContent(),/0\.019%/);
    await card.locator('.ft-more').click();
    assert.equal(await card.locator('tbody tr').count(),32+pending);
    await card.locator('[data-preset="home"]').click();
    await card.locator('.ft-settings > summary').click();
    await card.locator('.ft-round > summary').first().click();
    await card.locator('[data-ground="9"]').selectOption('neutral');
    if(pending) {
      assert.match(await value.textContent(),/0\.086%/);
      await card.locator('[data-east]').selectOption('Namikango Mission');
      assert.equal(await card.locator('tbody tr').count(),32);
    }
    assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1 &&
      [...el.querySelectorAll('table,td,.ft-focus,.ft-fields')].every(t=>t.scrollWidth<=t.clientWidth+1)),'Title calculator overflow '+width);
    await card.locator('[data-reset]').click();
    await card.locator('[data-preset="early"]').click();
    if(pending) assert.match(await value.textContent(),/0\.099%/);
    await page.locator('[data-cup-tab="teams"]').click();
    await page.locator('[data-cup-tab="r32"]').click();
    assert.equal(await card.locator('[data-preset="early"]').getAttribute('aria-pressed'),'true');
    assert.equal(requests,width===390?2:1);
    await page.locator('.cup-chip[onclick*="mmbelwaCup"]').click();
    assert.equal(await card.count(),0);
    await page.close();
  }
  // Current next fixture and historical lineups, independent of a specific date.
  {
    const page=await browser.newPage({viewport:{width:390,height:900},timezoneId:'Asia/Seoul',serviceWorkers:'block',reducedMotion:'reduce'});
    await page.addInitScript(()=>localStorage.setItem('nrfa-disclaimer-hide-until',String(Number.MAX_SAFE_INTEGER)));
    await watchNotices(page);
    await page.route('https://api.open-meteo.com/**',route=>route.abort());
    await page.goto(afterUrl+'?lang=ko',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>typeof nmpPredictLineup==='function'&&typeof leagueData!=='undefined');
    const result=await page.evaluate(()=>{
      const team=getMyRankedTeam()?.team;
      const primary=team&&pickNextMatchesForStrip(team).primary;
      const nm=primary?.comp==='cup'?primary:team&&computeNextMatchPreview(team.nameEn,team.nameKo);
      if(!nm||nm.isBye)return null;
      const history=nmpLineupHistory(nm),prediction=nmpPredictLineup(history,squadData);
      const removed=prediction?.starters[0]?.number;
      const reduced=nmpPredictLineup(history,squadData.filter(p=>p.number!==removed));
      return {oppKo:nm.oppKo,dates:history.map(r=>r.date),kickoff:nm.kickoffDate,
        starters:prediction?.starters.map(p=>p.number)||[],reduced:reduced?.starters.map(p=>p.number)||[],removed,
        official:!!nmpOfficialLineup(nm),html:nmpLineupHtml(nm),noData:nmpPredictLineup([],squadData)};
    });
    if(result){
      assert.equal(result.noData,null);
      assert.deepEqual(result.dates,[...result.dates].sort().reverse());
      if(result.kickoff)assert.ok(result.dates.every(d=>d<result.kickoff));
      if(result.starters.length){
        assert.equal(new Set(result.starters).size,11);
        assert.ok(!result.reduced.includes(result.removed));
        if(!result.official){
          assert.match(result.html,/예상 라인업/);
          assert.ok(result.html.includes('최근 '+result.dates.length+'경기 기준'),'must show the actual number of recent matches used');
        }
      }
      for(const width of [390,1440]){
        await page.setViewportSize({width,height:900});
        await page.evaluate(()=>renderNextMatchPreviewCard());
        const preview=page.locator('#nextMatchPreviewCard');
        // The merged preview intentionally hides its duplicate opponent title.
        // Check the actual full name in the DOM, even at mobile widths.
        await preview.locator('.nmp-opp-full').waitFor({state:'attached'});
        assert.equal((await preview.locator('.nmp-opp-full').textContent()).trim(),result.oppKo);
        if(!(await preview.locator('.nmp-opp-full').isVisible())&&!(await preview.locator('.nmp-opp-short').isVisible())){
          assert.ok(await preview.evaluate(n=>n.classList.contains('nmp-merged')),'Only a merged header may hide both opponent labels');
          const strip=page.locator('#nextMatchStrip');
          assert.ok(await strip.isVisible(),'Merged preview must have its visible parent strip');
          assert.ok((await strip.innerText()).includes(result.oppKo.split(' ')[0]),'Merged strip must display opponent');
        }
      }
    }else console.log('No current upcoming club fixture for lineup prediction');
    await page.close();
  }
  // Team compare: combined official results, shootout winner and fixed badge alignment.
  for (const width of [390, 1440]) {
    const page = await browser.newPage({viewport:{width,height:900},timezoneId:'Asia/Seoul',serviceWorkers:'block',reducedMotion:'reduce'});
    await page.addInitScript(()=>localStorage.setItem('nrfa-disclaimer-hide-until',String(Number.MAX_SAFE_INTEGER)));
    await watchNotices(page);
    await page.route('https://api.open-meteo.com/**',route=>route.abort());
    await page.goto(afterUrl+'?lang=ko',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>typeof showView==='function'&&typeof leagueData!=='undefined');
    await dismiss(page);
    await page.evaluate(()=>showView('teamCompare'));
    const compare=page.locator('#teamCompareBody');
    const teams=await page.evaluate(()=>({
      mine:leagueData.find(t=>/Chizumulu United/i.test(t.nameEn)).nameEn,
      lube:leagueData.find(t=>/Lube Masters/i.test(t.nameEn)).nameEn
    }));
    await page.locator('#tcSelectA').selectOption(teams.mine);
    await page.locator('#tcSelectB').selectOption(teams.lube);
    const cols=compare.locator('.tc-form-col');
    assert.equal(await cols.count(),2);
    // Team compare counts a shootout win/loss as W/L for form points,
    // whereas the regulation-time prediction form can record it as D.
    // Derive the displayed results independently from official score and PK data.
    const expected=await page.evaluate(names=>{
      const rows=collectOfficialFormMatches({includeForfeits:true}).filter(m=>['league','faCup2627','mmbelwaCup'].includes(m.competition)&&!m.cancelled);
      return names.map(n=>{
        const ko=leagueData.find(t=>t.nameEn===n)?.nameKo;
        return rows.flatMap(m=>{
          const home=m.homeEn===n||!!(ko&&m.homeKo===ko);
          const away=m.awayEn===n||!!(ko&&m.awayKo===ko);
          if(home===away)return [];
          const score=home?m.homeScore-m.awayScore:m.awayScore-m.homeScore;
          let margin=score;
          if(!margin&&m.competition!=='league'&&/^\d+\s*:\s*\d+$/.test(m.pso||'')){
            const [h,a]=m.pso.split(':').map(Number);
            margin=home?h-a:a-h;
          }
          return [margin>0?'W':margin<0?'L':'D'];
        }).slice(-5);
      });
    },[teams.mine,teams.lube]);
    for (const [i,col] of (await cols.all()).entries()) {
      const actual=await col.locator('.mc-form-dot').evaluateAll(nodes=>nodes.map(n=>n.className.match(/mc-form-([wdl])\b/)?.[1].toUpperCase()));
      assert.deepEqual(actual,expected[i]);
      assert.equal(await col.locator('.tc-form-competition').count(),actual.length);
      assert.equal(await col.locator('.tc-form-status').count(),actual.length);
      const tops=await col.locator('.mc-form-dot').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top));
      assert.ok(Math.max(...tops)-Math.min(...tops)<1,'Form circles must share a baseline');
    }
    assert.match(await compare.innerText(),/최근 5경기 환산점수/);
    await page.close();
  }
  // Verify desktop recent results and mobile cup navigation against stored data, not a mock.
  for (const width of [390, 1440]) {
    const page = await browser.newPage({viewport:{width,height:900}, timezoneId:'Asia/Seoul', serviceWorkers:'block', reducedMotion:'reduce'});
    await watchNotices(page);
    await page.route('https://api.open-meteo.com/**', route=>route.abort());
    await page.route('https://api.chizumulu.net/**', route=>route.abort());
    await page.goto(`${afterUrl}?lang=ko`, {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => typeof showView === 'function' && typeof leagueData !== 'undefined');
    await dismiss(page);
    // Enter the real main view; startup may restore a different saved route.
    const mainTab = width <= 600 ? page.locator('.m-tab[data-view="rank"]') : page.locator('#viewRankBtn');
    if (!(await page.locator('#rankView').isVisible())) await mainTab.click();
    await page.locator('#rankView').waitFor({state:'visible'});
    const strip = page.locator('#homeRecentStrip');
    const recent=await page.evaluate(()=>getMyRecentMatches(5).map(m=>({comp:m.comp,score:m.myGoals==null?'–':m.myGoals+'-'+m.oppGoals})));
    assert.equal(await strip.locator('.home-match-item').count(),recent.length);
    for(const [i,m] of recent.entries())assert.equal(await strip.locator('.home-match-item').nth(i).locator('.home-match-score').textContent(),m.score);
    const target=await page.evaluate(()=>{
      for(const cup of getDisplayCups())for(const [ri,r] of cup.rounds.entries())for(const [mi,m] of (r.matches||[]).entries()){
        if(!m||m.forfeit||!Number.isInteger(m.homeScore)||!Number.isInteger(m.awayScore)||!([m.home,m.away].includes('Chizumulu United FC')))continue;
        const lineup=cupAnnouncedLineup(m,cup.id,true);
        if(lineup?.starters?.length===11)return {cupId:cup.id,ri,mi,score:m.homeScore+' : '+m.awayScore,formation:lineup.formation};
      }
      return null;
    });
    if(!target){console.log('No recorded cup XI for detail regression');await page.close();continue;}
    if(width<=720)assert.equal(await strip.isVisible(),false);
    await page.evaluate(id=>{nmcOpenCup(id);setCupTab('about');},target.cupId);
    const cupDetail=page.locator('.cup-mymatch [data-cup-league-action="info"][data-cup-round="'+target.ri+'"][data-cup-match="'+target.mi+'"]');
    await cupDetail.waitFor({state:'visible'});
    await cupDetail.click();
    const detail = page.locator('#matchDetailModal');
    await detail.waitFor({state:'visible'});
    assert.equal((await page.locator('#matchCenterIdentity .fixture-info-score strong').innerText()).replace(/\s+/g,''),target.score.replace(/\s+/g,''));
    const lineup = detail.locator('.match-detail-layout');
    await lineup.waitFor({state:'visible'});
    assert.ok((await detail.locator('.lineup-formation-tag').innerText()).includes(target.formation));
    await lineup.locator('.lineup-view-btn[data-lineup-mode="pitch"]').click();
    assert.equal(await lineup.locator('.lineup-field .pp-card:not(.pp-card-in)').count(), 11);
    await lineup.locator('.lineup-view-btn[data-lineup-mode="list"]').click();
    await lineup.locator('.lineup-pitch').waitFor({state:'visible'});
    await lineup.locator('.lineup-view-btn[data-lineup-mode="pitch"]').click();
    assert.ok(await detail.locator('.fixture-info-goal-row').count() > 0, 'Stored cup scorers should be visible');
    await page.screenshot({path:`compare-results/home-recent-cup-${width}.png`,animations:'disabled'});
    // A failed optional renderer must not block the fixture modal.
    await page.evaluate(()=>closeMatchDetail());
    await detail.waitFor({state:'hidden'});
    await page.waitForFunction(()=>!isMatchCenterPath(location.hash.replace(/^#\/?/,'')));
    await page.evaluate(()=>{ window.__savedCupDetailRenderer = cupFinishedDetailHtml; cupFinishedDetailHtml = () => { throw new Error('Synthetic optional lineup rendering failure'); }; });
    try {
      await cupDetail.click();
      await detail.waitFor({state:'visible'});
      assert.equal((await page.locator('#matchCenterIdentity .fixture-info-score strong').innerText()).replace(/\s+/g,''),target.score.replace(/\s+/g,''));
      assert.ok(await detail.locator('.fixture-info-goal-row').count() > 0);
      await detail.locator('.is-official-lineup').waitFor({state:'visible'});
    } finally {
      await page.evaluate(()=>{cupFinishedDetailHtml=window.__savedCupDetailRenderer;delete window.__savedCupDetailRenderer;});
    }
    await page.close();
  }
  for (const [width, language] of [[390, 'en'], [1440, 'en'], [390, 'ny']]) {
    const page = await browser.newPage({viewport:{width,height:900},timezoneId:'America/Los_Angeles',serviceWorkers:'block',reducedMotion:'reduce'});
    await watchNotices(page);
    await page.clock.setFixedTime(new Date('2026-12-03T08:00:00Z'));
    await page.route('https://api.open-meteo.com/**', route=>route.abort());
    await page.goto(`${afterUrl}?lang=${language}`, {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => typeof openMatchCompareModal === 'function');
    await page.evaluate(() => applyTheme('dark'));
    for (const competition of language === 'ny' ? ['league'] : ['league','fa','mbelwa']) {
      const fixture=await openFixture(page,competition);
      const modal = page.locator('#matchCompareModal');
      const information=modal.locator('.mc-info');
      const weatherExpected=!['finished','forfeit','result-pending'].includes(fixture.status);
      await information.waitFor({state:weatherExpected?'visible':'detached'});
      if (language === 'ny') {
        await page.waitForFunction(() => document.querySelector('.mc-info-weather dt')?.textContent.includes('Nyengo ya masewera'));
        assert.match(await page.locator('#matchCenterIdentity').innerText(), /Nthawi yoyambira/);
        assert.match(await information.innerText(), /Nyengo ya masewera/);
      } else {
        await checkPanel(modal, fixture, width, language);
      }
      assert.equal(await information.locator('header').count(),0,'Competition heading is shown once above tabs');
      await checkCrestTheme(modal, true);
      await dismiss(page);
      await unobscured(page);
      await modal.screenshot({path:`compare-results/${competition}-${width}-${language}-dark.png`, animations:'disabled'});
      await page.locator('#matchCenterView .match-center-back').click();
      await page.waitForFunction(()=>!isMatchCenterPath(location.hash.replace(/^#\/?/,'')));
    }
    await page.close();
  }

  const page = await browser.newPage({timezoneId:'America/Los_Angeles',serviceWorkers:'block',reducedMotion:'reduce'});
  await watchNotices(page);
  await page.clock.setFixedTime(new Date('2026-12-03T08:00:00Z'));
  // Prevent a real startup forecast from populating the cache before the mock.
  await page.route('https://api.open-meteo.com/**', route => route.abort());
  await page.goto(`${afterUrl}?lang=en`, {waitUntil:'domcontentloaded'});
  const rollover = await page.evaluate(() => matchCompareDateHtml('2026-12-31', '19:45'));
  assert.match(rollover, /2026-12-31T19:45\+02:00.*2027-01-01T02:45\+09:00.*02:45 KST/s);
  const dateOnly = await page.evaluate(() => matchCompareDateHtml('2026-12-31', ''));
  assert.match(dateOnly, /Time TBD/);
  assert.doesNotMatch(dateOnly, /CAT|KST/);

  // Select real fixtures for state checks and weather/live. Simulate the live
  // clock only inside this isolated test page; never change the season file.
  const scenario=await chooseFixture(page,'league');
  const homeVenue=await page.evaluate(m=>getTeamVenue(m.homeEn,roundKeyPos(m.roundKey)),scenario);
  const testDate=scenario.date||'2026-12-15',testTime=scenario.time||'15:00';
  const now=Date.parse(testDate+'T00:00:00Z')-86400000;
  await page.clock.setFixedTime(new Date(now));
  await page.evaluate(({m,date,time})=>{
    const original=matchCompareLeagueFixture;
    window.__restoreComparisonLookup=()=>{matchCompareLeagueFixture=original;};
    const replay={...m,kickoffDate:date,kickoffTime:time,postponed:false,movedToWeek:undefined,pendingResult:false,forfeit:false,homeScore:undefined,awayScore:undefined};
    matchCompareLeagueFixture=(h,a,r)=>h===m.homeEn&&a===m.awayEn&&r===m.roundKey?replay:original(h,a,r);
  },{m:scenario,date:testDate,time:testTime});
  let forecasts=0;
  if(Number.isFinite(homeVenue?.lat)&&Number.isFinite(homeVenue?.lng)){
    await page.route('https://api.open-meteo.com/**',route=>{
      const url=new URL(route.request().url());
      if(url.searchParams.get('start_date')!==testDate||Number(url.searchParams.get('latitude'))!==homeVenue.lat||Number(url.searchParams.get('longitude'))!==homeVenue.lng)return route.abort();
      forecasts++;
      return route.fulfill({json:{hourly:{time:[testDate+'T'+testTime],temperature_2m:[24],precipitation_probability:[0],weathercode:[0]}}});
    });
    const primed=await page.evaluate(async ({lat,lng,date,time})=>{
      delete weatherFetchCache[[lat,lng,date,time].join(',')];
      return fetchKickoffWeather(lat,lng,date,time);
    },{...homeVenue,date:testDate,time:testTime});
    assert.deepEqual(primed,{temp:24,precip:0,code:0});
    const beforeCompare=forecasts;
    await page.evaluate(m=>openMatchCompareModal(m.homeEn,m.homeKo,m.awayEn,m.awayKo,m.roundKey),scenario);
    await page.waitForFunction(()=>document.querySelector('[data-match-forecast]')?.textContent==='24°C · Clear');
    assert.equal(forecasts,beforeCompare,'Comparison should reuse existing forecast cache');
    await page.locator('#matchCenterView .match-center-back').click();
    await page.waitForFunction(()=>!isMatchCenterPath(location.hash.replace(/^#\/?/,'')));
  }else console.log('Selected venue has no coordinates; forecast cache not applicable');
  const kickoff=await page.evaluate(({date,time})=>kickoffUTCMillis(date,time),{date:testDate,time:testTime});
  await page.clock.setFixedTime(new Date(kickoff+20*60000));
  const live=await page.evaluate(m=>{
    leagueLiveRenderedCache=[{homeTeam:{name:m.homeEn},awayTeam:{name:m.awayEn},status:'live',score:{home:0,away:0}}];
    leagueLiveRefreshFailed=false;
    openMatchCompareModal(m.homeEn,m.homeKo,m.awayEn,m.awayKo,m.roundKey);
    const badge=()=>document.querySelector('#matchCenterIdentity [data-match-status]').dataset.matchStatus;
    const status=badge();
    leagueLiveRefreshFailed=true;updateMatchCompareInfoStatus();
    return [status,badge()];
  },scenario);
  assert.deepEqual(live,['live','last-known']);
  await page.evaluate(()=>window.__restoreComparisonLookup());
  const statuses=await page.evaluate(()=>{
    const rows=[...new Set([...Object.keys(scheduledRounds),...Object.keys(roundsData)])].flatMap(roundKey=>buildRoundMatches(roundKey).filter(m=>m.homeEn&&m.awayEn).map(m=>({...m,roundKey})));
    return [['forfeit',m=>m.forfeit],['finished',m=>!m.forfeit&&!m.postponed&&Number.isInteger(m.homeScore)&&Number.isInteger(m.awayScore)],['postponed',m=>!m.forfeit&&!!m.postponed]].map(([status,pick])=>({status,match:rows.find(pick)}));
  });
  for(const {status,match} of statuses){
    if(!match){console.log('No stored '+status+' fixture in current season');continue;}
    await page.evaluate(m=>openMatchCompareModal(m.homeEn,m.homeKo,m.awayEn,m.awayKo,m.roundKey,Number.isInteger(m.homeScore)?{homeScore:m.homeScore,awayScore:m.awayScore}:undefined),match);
    assert.equal(await page.locator('#matchCenterIdentity [data-match-status]').getAttribute('data-match-status'),status);
    if(status==='postponed')assert.equal(await page.locator('#matchCenterIdentity .mc-info-times time').count(),0);
    if(status==='finished'||status==='forfeit')assert.equal(await page.locator('#matchCompareBody .match-center-weather').count(),0);
  }
  await page.close();
} finally { await browser.close(); }

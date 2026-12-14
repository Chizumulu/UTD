import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

// Dismiss unrelated automatic notices through their real controls, not by
// hiding DOM. Captures must show the comparison rather than an overlay.
const notices=[['dialog.ctn-dialog[open]','.ctn-close'],['#disclaimerModal','.dc-confirm'],['#newsPopupModal','.news-popup-close-x'],['#matchdayPopupModal','.matchday-popup-btn-close']];
async function watchNotices(page) {
  for (const [selector, button] of notices) {
    const notice = page.locator(selector);
    await page.addLocatorHandler(notice, () => notice.locator(button).evaluate(element => element.click()));
  }
}
async function dismiss(page){
  for(let i=0;i<4;i++){
    for(const [modal,button] of notices){
      const root=page.locator(modal);
      if(await root.isVisible()) await root.locator(button).evaluate(element => element.click());
    }
    await page.waitForTimeout(250);
  }
}
async function unobscured(page){
  for(const [selector] of notices) assert.equal(await page.locator(selector).isVisible(),false,'Notice covers comparison: '+selector);
  assert.ok(await page.locator('#matchCompareModal .match-compare-modal-content').evaluate(el=>{
    const r=el.getBoundingClientRect();
    const x=Math.min(innerWidth-2,Math.max(2,r.left+r.width/2));
    const y=Math.min(innerHeight-2,Math.max(2,r.top+20));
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
    return {...m,status,date,time,kst,played:isScored(m),side:matchCompareVenueSide(m),venue:matchCompareVenue(m,m.roundKey),
      roundKo:kind==='league'?wkKo(roundKeyPos(m.roundKey)):m.roundLabelKo,
      roundEn:kind==='league'?wkEn(roundKeyPos(m.roundKey)):m.roundLabelEn,
      compKo:kind==='league'?'NRFA 리그 원':m.compKo,compEn:kind==='league'?'NRFA League One':m.compEn,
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
  await page.locator('#matchDetailBody [data-fixture-action="compare"]').click();
  return fixture;
}

async function checkPanel(modal, fixture, width, language='ko') {
  const panel=modal.locator('.mc-info');
  const text=await panel.innerText();
  const ko=language==='ko';
  const home=ko?'홈':'HOME',away=ko?'원정':'AWAY';
  assert.deepEqual(await modal.locator('.mc-info-side').allTextContents(),fixture.side==='home'?[home,away]:fixture.side==='away'?[away,home]:[]);
  assert.equal(await panel.locator('[data-match-status]').getAttribute('data-match-status'),fixture.status);
  const times=fixture.date&&fixture.time&&fixture.kst?[fixture.time.padStart(5,'0')+' CAT',fixture.kst.slice(11)+' KST']:[];
  assert.deepEqual(await panel.locator('.mc-info-times time').allTextContents(),times);
  assert.equal(await panel.locator('time[datetime$="+02:00"]').count(),times.length?1:0);
  if(times.length){
    assert.equal(await panel.locator('time[datetime="'+fixture.date+'T'+fixture.time.padStart(5,'0')+'+02:00"]').count(),1);
    assert.equal(await panel.locator('time[datetime="'+fixture.kst+'+09:00"]').count(),1);
  }
  assert.ok(text.includes(ko?fixture.compKo:fixture.compEn),text);
  const round=ko?fixture.roundKo:fixture.roundEn;
  if(round)assert.ok(text.includes(round),text);
  if(fixture.side==='neutral')assert.match(text,ko?/중립구장/:/Neutral venue/);
  const venue=fixture.venue?.[ko?'nameKo':'nameEn'];
  if(venue)assert.ok(text.includes(venue),text);
  const geometry = await panel.evaluate(el => {
    const grid = el.querySelector('dl');
    const header = el.querySelector('header');
    return {
      height: el.offsetHeight, header: header.offsetHeight, columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
      shadow: getComputedStyle(el).boxShadow, radius: parseFloat(getComputedStyle(el).borderRadius),
      overflow: [el, header, ...grid.children, el.closest('.modal-body')].some(n => n.scrollWidth > n.clientWidth + 1)
    };
  });
  assert.equal(geometry.columns, width <= 600 ? 2 : 3);
  assert.equal(geometry.shadow, 'none');
  assert.ok(geometry.radius >= 6 && geometry.radius <= 8);
  assert.ok(geometry.header >= 28 && geometry.header <= (width <= 412 ? 48 : 32), JSON.stringify(geometry));
  assert.ok(geometry.height >= 60 && geometry.height <= (width <= 412 ? 160 : width <= 600 ? 140 : 120), JSON.stringify(geometry));
  assert.ok(!geometry.overflow, JSON.stringify(geometry));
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
        await modal.locator('.mc-broadcast-records').waitFor({state:'visible'});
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
          if(fixture.cupId&&!fixture.played&&fixture.side==='neutral'){
            const neutral=modal.locator('.cup-match-prediction [data-cup-prediction-side="neutral"]');
            assert.equal(await neutral.count(),1);
            assert.equal(await neutral.locator('.mc-ai-prob-label').count(),3);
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
        await records.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
        await unobscured(page);
        await modal.screenshot({path:name+'-lower.png',animations:'disabled'});
        await records.evaluate(el=>el.scrollIntoView({block:'end',behavior:'instant'}));
        await unobscured(page);
        await modal.screenshot({path:name+'-history.png',animations:'disabled'});
        console.log('Unobscured comparison capture '+competition+' '+width+' '+version);
        await page.close();
      }
    }
  }
  // Real season data: the latest played cup XI must supersede stale league-only history.
  {
    const page = await browser.newPage({viewport:{width:390,height:900},timezoneId:'Asia/Seoul',serviceWorkers:'block',reducedMotion:'reduce'});
    // Use the supported saved dismissal preference; the unrelated welcome sheet
    // must not interrupt this forecast-only test.
    await page.addInitScript(()=>localStorage.setItem('nrfa-disclaimer-hide-until',String(Number.MAX_SAFE_INTEGER)));
    await watchNotices(page);
    await page.clock.setFixedTime(new Date('2026-12-08T00:00:00Z'));
    await page.route('https://api.open-meteo.com/**',route=>route.abort());
    await page.goto(afterUrl+'?lang=ko',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>typeof nmpPredictLineup==='function'&&typeof leagueData!=='undefined');
    const result=await page.evaluate(()=>{
      const nm=listMyCupFixtures().find(m=>m.cupId==='faCup2627'&&m.oppEn==='Chilumba Barracks FC');
      if(!nm) throw new Error('FA fixture missing');
      const history=nmpLineupHistory(nm);
      const prediction=nmpPredictLineup(history,squadData);
      const reduced=nmpPredictLineup(history,squadData.filter(p=>p.number!==21));
      return {
        latest:history[0]?.id, dates:history.map(r=>r.date), formation:prediction?.formation,
        starters:prediction?.starters.map(p=>p.number), reduced:reduced?.starters.map(p=>p.number)||[],
        official:!!nmpOfficialLineup(nm), html:nmpLineupHtml(nm),
        noData:nmpPredictLineup([],squadData)
      };
    });
    assert.equal(result.latest,'mmbelwaCup:mmbelwa-r1-14');
    assert.equal(result.formation,'4-4-2');
    assert.equal(new Set(result.starters).size,11);
    assert.ok(result.starters.includes(21),'Recent signing should be included on observed evidence');
    assert.ok(!result.reduced.includes(21),'Removed player must not be predicted');
    assert.equal(result.official,false,'Other cup announcement must not leak to FA fixture');
    assert.equal(result.noData,null);
    assert.deepEqual(result.dates,[...result.dates].sort().reverse());
    assert.match(result.html,/최근 경기 가중 예측/);
    await dismiss(page);
    await page.evaluate(()=>renderNextMatchPreviewCard());
    const preview=page.locator('#nextMatchPreviewCard');
    assert.match(await preview.locator('.nmp-sec-sub').first().textContent(),/4-4-2/);
    assert.match(await preview.locator('.nmp-opp-text').textContent(),/칠룸바/);
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(()=>renderNextMatchPreviewCard());
    assert.match(await preview.locator('.nmp-sec-sub').first().textContent(),/4-4-2/);
    assert.match(await preview.locator('.nmp-opp-text').textContent(),/칠룸바/);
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
    for (const col of await cols.all()) {
      assert.equal(await col.locator('.mc-form-dot').count(),5);
      assert.equal(await col.locator('.tc-form-competition').count(),5);
      assert.equal(await col.locator('.tc-form-status').count(),5);
      const tops=await col.locator('.mc-form-dot').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top));
      assert.ok(Math.max(...tops)-Math.min(...tops)<1,'Form circles must share a baseline');
    }
    assert.equal(await cols.first().locator('.mc-form-item').last().locator('.tc-form-competition').innerText(),'음벨');
    assert.equal(await cols.first().locator('.mc-form-item').last().locator('.mc-form-dot').innerText(),'승');
    const lubeCup=cols.last().locator('.mc-form-item').filter({has:page.locator('.tc-form-competition',{hasText:'음벨'})}).last();
    assert.equal(await lubeCup.locator('.mc-form-dot').innerText(),'승','Lube won its cup tie on penalties');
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
    const latest = strip.locator('.home-match-item').last();
    await latest.waitFor({state:'attached'});
    assert.equal(await strip.locator('.home-match-item').count(), 5);
    assert.match(await latest.textContent(), /친테체\s*4-1\s*승\s*음벨와컵\s*·\s*1R/s);
    assert.equal(await latest.getAttribute('role'), 'button');
    if (width <= 720) {
      assert.equal(await strip.isVisible(), false, 'Mobile home must hide previous matches');
      await page.evaluate(() => { nmcOpenCup('mmbelwaCup'); setCupTab('about'); });
      const cupCard = page.locator('.cup-mymatch .rmd-cup-card').filter({hasText:'친테체'});
      const cupDetail = cupCard.locator('[data-cup-league-action="info"]');
      await cupDetail.waitFor({state:'visible'});
      assert.equal(await cupDetail.innerText(), '상세보기');
      await cupDetail.click();
    } else {
      await latest.waitFor({state:'visible'});
      await latest.click();
    }
    const detail = page.locator('#matchDetailModal');
    await detail.waitFor({state:'visible'});
    assert.match(await detail.locator('.fixture-info-score strong').innerText(), /1\s*:\s*4/);
    const lineup = detail.locator('.match-detail-layout');
    await lineup.waitFor({state:'visible'});
    assert.match(await detail.locator('.lineup-formation-tag').innerText(), /4-4-2/);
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
    await page.evaluate(()=>{ window.__savedCupDetailRenderer = cupFinishedDetailHtml; cupFinishedDetailHtml = () => { throw new Error('Synthetic optional lineup rendering failure'); }; });
    try {
      if(width <= 720) await page.locator('.cup-mymatch .rmd-cup-card').filter({hasText:'친테체'}).locator('[data-cup-league-action="info"]').click();
      else await latest.click();
      await detail.waitFor({state:'visible'});
      assert.match(await detail.locator('.fixture-info-score strong').innerText(), /1\s*:\s*4/);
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
      const information = modal.getByRole('region', {name:/NRFA|Presidential/});
      await information.waitFor({state:'visible'});
      if (language === 'ny') {
        await page.waitForFunction(() => document.querySelector('.mc-info-weather dt')?.textContent.includes('Nyengo ya masewera'));
        assert.match(await information.innerText(), /Nthawi yoyambira.*Nyengo ya masewera/s);
      } else {
        await checkPanel(modal, fixture, width, language);
      }
      assert.equal(await information.locator('header').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(23, 46, 78)');
      await checkCrestTheme(modal, true);
      await dismiss(page);
      await unobscured(page);
      await modal.screenshot({path:`compare-results/${competition}-${width}-${language}-dark.png`, animations:'disabled'});
      await modal.locator('.close-btn').click();
      await page.locator('#matchDetailModal .close-btn').click();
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

  const homeVenue = await page.evaluate(() => getTeamVenue('Chizumulu United FC'));
  let forecasts = 0;
  await page.route('https://api.open-meteo.com/**', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('start_date') !== '2026-12-15' || Number(url.searchParams.get('latitude')) !== homeVenue.lat ||
        Number(url.searchParams.get('longitude')) !== homeVenue.lng) return route.abort();
    forecasts++;
    return route.fulfill({json:{hourly:{time:['2026-12-15T15:00'],temperature_2m:[24],precipitation_probability:[0],weathercode:[0]}}});
  });
  const primed = await page.evaluate(async ({lat,lng}) => {
    delete weatherFetchCache[`${lat},${lng},2026-12-15,15:00`];
    return fetchKickoffWeather(lat,lng,'2026-12-15','15:00');
  }, homeVenue);
  assert.deepEqual(primed, {temp:24,precip:0,code:0}, 'Mock forecast must populate the cache');
  const beforeCompare = forecasts;
  assert.ok(beforeCompare >= 1);
  await openFixture(page, 'league');
  await page.waitForFunction(() => document.querySelector('[data-match-forecast]')?.textContent === '24°C · Clear');
  assert.equal(forecasts, beforeCompare, 'Comparison should reuse the existing forecast cache');
  await page.locator('#matchCompareModal .close-btn').click();
  await page.locator('#matchDetailModal .close-btn').click();

  for (const [fragment, expected] of [
    ['chizumulu-united-fc.mafu-stars-fc', 'forfeit'],
    ['m-mbelwa-warriors-fc.luviri-fc', 'finished'],
    ['ekwendeni-fc.chizumulu-united-fc', 'postponed']
  ]) {
    await page.evaluate(id => {
      const [round, rows] = Object.entries(scheduledRounds).find(([, fixtures]) => fixtures.some(m => m.fixtureId?.endsWith(id)));
      const match = rows.find(m => m.fixtureId?.endsWith(id));
      openMatchCompareModal(match.homeEn, match.homeKo, match.awayEn, match.awayKo, round,
        Number.isInteger(match.homeScore) ? {homeScore:match.homeScore,awayScore:match.awayScore} : undefined);
    }, fragment);
    assert.equal(await page.locator('.mc-info [data-match-status]').getAttribute('data-match-status'), expected);
  }

  await page.clock.setFixedTime(new Date('2026-12-15T13:20:00Z'));
  const live = await page.evaluate(() => {
    const [round, rows] = Object.entries(scheduledRounds).find(([, fixtures]) => fixtures.some(m => m.fixtureId?.endsWith('chizumulu-united-fc.euthini-veterans-fc')));
    const m = rows.find(m => m.fixtureId?.endsWith('chizumulu-united-fc.euthini-veterans-fc'));
    leagueLiveRenderedCache = [{homeTeam:{name:m.homeEn},awayTeam:{name:m.awayEn},status:'live',score:{home:0,away:0}}];
    leagueLiveRefreshFailed = false;
    openMatchCompareModal(m.homeEn, m.homeKo, m.awayEn, m.awayKo, round);
    const badge = () => document.querySelector('.mc-info [data-match-status]').dataset.matchStatus;
    const status = badge();
    leagueLiveRefreshFailed = true;
    updateMatchCompareInfoStatus();
    return [status, badge()];
  });
  assert.deepEqual(live, ['live', 'last-known']);
  await page.close();
} finally { await browser.close(); }

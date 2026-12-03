import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

// Dismiss unrelated automatic notices through their real controls, not by
// hiding DOM. Captures must show the comparison rather than an overlay.
const notices=[['dialog.ctn-dialog[open]','.ctn-close'],['#disclaimerModal','.dc-confirm'],['#newsPopupModal','.news-popup-close-x'],['#matchdayPopupModal','.matchday-popup-btn-close']];
async function dismiss(page){
  for(let i=0;i<4;i++){
    for(const [modal,button] of notices){
      const root=page.locator(modal);
      if(await root.isVisible()) await root.locator(button).click({timeout:5000});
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
mkdirSync('compare-results', {recursive:true});
const browser = await chromium.launch({args:['--no-sandbox']});
try {
  for (const width of [320,360,375,390,412,768,1440]) {
    for (const competition of ['league','fa','mbelwa']) {
      let baseline;
      for (const [version,port] of [['before',8091],['after',8092]]) {
        const page = await browser.newPage({viewport:{width,height:900}});
        await page.goto('http://127.0.0.1:'+port+'/index.html',{waitUntil:'domcontentloaded'});
        await page.waitForFunction(() => typeof openMatchCompareModal === 'function' && typeof leagueData !== 'undefined');
        await dismiss(page);
        await page.evaluate(kind => {
          const mine = 'Chizumulu United FC';
          const myLeague = m=>m.homeEn===mine||m.awayEn===mine;
          const myCup = m=>m.home===mine||m.away===mine;
          if (kind === 'league') {
            const eligible = Object.entries(scheduledRounds).flatMap(([round,ms])=>ms.filter(m=>m.homeEn&&m.awayEn&&myLeague(m)&&!Number.isFinite(m.homeScore)&&!Number.isFinite(m.awayScore)).map(m=>({round,m})));
            const chosen=eligible.find(({m})=>[m.homeEn,m.awayEn].includes('Euthini Veterans FC')) || eligible[0];
            if(!chosen) throw Error('No upcoming Chizumulu league fixture');
            const {round,m}=chosen;
            openMatchCompareModal(m.homeEn,m.homeKo,m.awayEn,m.awayKo,round,null);
          } else {
            const cup = getDisplayCups().find(c => kind === 'fa' ? c.id === 'faCup2627' : /mbelwa/i.test(c.id));
            const round = cup.rounds.find(r=>r.matches?.some(m=>m.home&&m.away&&myCup(m)));
            if(!round)throw Error('No confirmed Chizumulu cup pairing: '+kind);
            const m = round.matches.find(m=>m.home&&m.away&&myCup(m));
            const fixture = {compKo:cup.nameKo,compEn:cup.nameEn,roundLabelKo:round.labelKo,roundLabelEn:round.labelEn,kickoffDate:m.date,kickoffTime:m.time,venueKo:m.venueKo,venueEn:m.venueEn};
            openMatchCompareModal(m.home,m.homeKo||m.home,m.away,m.awayKo||m.away,null,null,{cupVenue:m.venueType||'unknown',cupFixture:fixture});
          }
        },competition);
        const modal = page.locator('#matchCompareModal');
        await modal.waitFor();
        await modal.locator('.mc-broadcast-records').waitFor({state:'visible'});
        await page.evaluate(()=>document.fonts.ready);
        await dismiss(page);
        await unobscured(page);
        const values = await modal.locator('.mc-team-name,.mc-team-rank,.mc-stat-row,.mc-form-dot,.mc-ai-score,.mc-ai-xg,.mc-ai-prob-label,.mc-h2h-row,.mc-played-note,.mc-prior-score,.mc-prior-wdl-item,.mc-prior-comp').evaluateAll(nodes=>nodes.map(n=>[n.className,n.textContent.trim()]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
        if (version === 'before') baseline = values;
        else {
          assert.deepEqual(values,baseline);
          const board=modal.locator('.mc-broadcast-board');
          assert.equal(await board.locator('.mc-team-col').count(),2);
          assert.ok(await board.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Board overflow at '+width);
          const records=modal.locator('.mc-broadcast-records');
          assert.ok(await records.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Lower panels overflow at '+width);
          const details=records.locator('.mc-forecast-details');
          if(competition==='league') assert.equal(await details.count(),1,'League prediction must be exercised');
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
} finally { await browser.close(); }

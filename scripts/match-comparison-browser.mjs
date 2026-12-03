import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';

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
        await page.evaluate(kind => {
          const news = document.querySelector('#chitekoNewsPopup');
          if (news) news.hidden = true;
          if (kind === 'league') {
            const [round,matches] = Object.entries(scheduledRounds).find(([,ms]) => ms.some(m=>m.homeEn && m.awayEn));
            const m = matches.find(m=>m.homeEn && m.awayEn);
            openMatchCompareModal(m.homeEn,m.homeKo,m.awayEn,m.awayKo,round,null);
          } else {
            const cup = getDisplayCups().find(c => kind === 'fa' ? c.id === 'faCup2627' : /mbelwa/i.test(c.id));
            const round = cup.rounds.find(r=>r.matches?.some(m=>m.home && m.away && m.date));
            const m = round.matches.find(m=>m.home && m.away && m.date);
            const fixture = {compKo:cup.nameKo,compEn:cup.nameEn,roundLabelKo:round.labelKo,roundLabelEn:round.labelEn,kickoffDate:m.date,kickoffTime:m.time,venueKo:m.venueKo,venueEn:m.venueEn};
            openMatchCompareModal(m.home,m.homeKo||m.home,m.away,m.awayKo||m.away,null,null,{cupVenue:'neutral',cupFixture:fixture});
          }
        },competition);
        const modal = page.locator('#matchCompareModal');
        await modal.waitFor();
        await page.evaluate(()=>document.fonts.ready);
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
        await modal.screenshot({path:'compare-results/'+competition+'-'+width+'-'+version+'.png',animations:'disabled'});
        await page.close();
      }
    }
  }
} finally { await browser.close(); }

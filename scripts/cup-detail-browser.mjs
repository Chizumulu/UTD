import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
const output = process.env.SMOKE_OUTPUT || 'smoke-results';
mkdirSync(output,{recursive:true});

const base = new URL(process.env.SITE_URL || 'http://127.0.0.1:8080/UTD/');
const browser = await chromium.launch();

function lineupDimensions(modal) {
  return modal.locator('.lineup-board').evaluate(board => {
    const width = selector => Math.round(board.querySelector(selector).getBoundingClientRect().width);
    return {
      modal: Math.round(board.closest('.match-detail-modal-content').getBoundingClientRect().width),
      field: width('.lineup-field'),
      side: width('.lineup-side'),
      portrait: width('.lineup-side-coach-photo'),
      card: width('.pp-card:not(.pp-card-in)')
    };
  });
}

async function openCupDetail(page, lang) {
  for (const [selector, close] of [
    ['dialog.ctn-dialog[open]', '.ctn-close'],
    ['#disclaimerModal', '.dc-confirm'],
    ['#newsPopupModal', '.news-popup-close-x'],
    ['#matchdayPopupModal', '.matchday-popup-btn-close']
  ]) {
    const notice = page.locator(selector);
    await page.addLocatorHandler(notice, () => notice.locator(close).evaluate(button => button.click()));
  }
  const url = new URL(base);
  url.searchParams.set('lang', lang);
  url.hash = '/cup';
  await page.goto(url.href, {waitUntil:'domcontentloaded'});
  const chip = page.locator('#cupViewContent .cup-chip[onclick*="mmbelwaCup"]');
  await chip.click();
  const card = page.locator('.cup-mymatch .rmd-cup-card').filter({hasText:/친테체|Chintheche/});
  const button = card.getByRole('button',{name:lang === 'ko' ? '상세보기' : 'Match details',exact:true});
  await button.click();
  const modal = page.locator('#matchDetailModal');
  await modal.waitFor({state:'visible',timeout:10000});
  assert.match(await page.locator('#matchCenterIdentity .fixture-info-score strong').innerText(), /1\s*:\s*4/);
  return modal;
}

try {
  for (const width of [390, 721, 1052, 1440]) {
    for (const lang of ['ko', 'en']) {
      const mobile = width === 390;
      const context = await browser.newContext({
        viewport:{width,height:900},isMobile:mobile,hasTouch:mobile,locale:lang === 'ko' ? 'ko-KR' : 'en-US',
        timezoneId:'Asia/Seoul',reducedMotion:'reduce'
      });
      const faults = [];
      try {
        await context.route(/^https:\/\/[^/]*(?:googletagmanager\.com|google-analytics\.com|clarity\.ms)\//, route => route.abort());
        const page = await context.newPage();
        page.on('pageerror', error => faults.push(error.message));
        page.on('console', message => {
          if (message.type() === 'warning' && message.text().startsWith('Cup match centre rendering failed')) faults.push(message.text());
        });
        const modal = await openCupDetail(page, lang);
        await modal.locator('.match-detail-layout').waitFor({state:'visible',timeout:10000});
        assert.match(await modal.locator('.lineup-formation-tag').textContent(), /4-4-2/);
        const pitch = modal.locator('[data-lineup-mode="pitch"]');
        const list = modal.locator('[data-lineup-mode="list"]');
        assert.equal(await pitch.innerText(), lang === 'ko' ? '경기장' : 'Pitch');
        assert.equal(await list.innerText(), lang === 'ko' ? '목록' : 'List');
        await pitch.click();
        assert.equal(await modal.locator('.lineup-field .pp-card:not(.pp-card-in)').count(),11);
        const geometry = await modal.locator('#matchDetailBody').evaluate(body => {
          const summary = document.querySelector('#matchCenterIdentity .linked-fixture-info');
          const hero = summary.querySelector('.fixture-info-hero').getBoundingClientRect();
          const lineup = body.querySelector('.cup-match-lineup');
          const pitch = lineup.querySelector('.lineup-field').getBoundingClientRect();
          const root = lineup.getBoundingClientRect();
          const board = lineup.querySelector('.lineup-board').getBoundingClientRect();
          return {
            overflow: body.scrollWidth > body.clientWidth + 1 || summary.scrollWidth > summary.clientWidth + 1,
            overlap: hero.bottom > root.top + 1,
            lineupFirst: board.top < body.getBoundingClientRect().top + 120,
            clipped: pitch.left < root.left - 1 || pitch.right > root.right + 1 ||
              [...lineup.querySelectorAll('.lineup-field .pp-card:not(.pp-card-in)')].some(card => {
                const rect = card.getBoundingClientRect();
                return rect.left < pitch.left - 1 || rect.right > pitch.right + 1;
              })
          };
        });
        assert.deepEqual(geometry, {overflow:false,overlap:false,lineupFirst:true,clipped:false});
        assert.match(await modal.locator(mobile ? '.lineup-board-form' : '.lineup-side-form').innerText(), /4\s*·\s*4\s*·\s*2/);
        const coach = modal.locator(mobile ? '.lineup-board-coach' : '.lineup-side-coach');
        assert.match(await coach.innerText(), lang === 'ko' ? /구단 감독\s+맥팔른 마푸타/ : /Club head coach\s+Mcfallen Mafuta/);
        if (!mobile) {
          await page.waitForFunction(() => document.querySelector('#matchDetailModal .lineup-side-coach-photo img')?.naturalWidth > 0);
          assert.equal(await modal.locator('.lineup-side-coach-photo').isVisible(), true);
          assert.equal(await modal.locator('.cup-announced-bench').isVisible(), false);
        }
        const cupDimensions = width >= 1000 ? await lineupDimensions(modal) : null;
        const panel = modal.locator('.cup-match-lineup .match-detail-right');
        assert.equal(await page.locator('#matchCenterIdentity .fixture-info-score strong').innerText(),await page.evaluate(()=>matchCenterFixture.homeScore+' : '+matchCenterFixture.awayScore));
        // The match centre lists both teams in the flow. Count our goals separately from the opponent and subs.
        const goals = panel.locator('.match-goals-panel .mcenter-ev-goal');
        assert.equal(await goals.count(),4);
        assert.deepEqual(await goals.evaluateAll(rows => rows.map(row => [
          Number.parseInt(row.querySelector('.mcenter-min').textContent,10),
          Number(row.querySelector('.mcenter-ev-body > [data-player-number]').dataset.playerNumber)
        ])), [[5,21],[7,99],[35,22],[85,21]]);
        const preserved = await panel.locator('.match-goals-panel').evaluate(element => {
          renderLinkedFixtureSummary(true);
          return element.isConnected && element === document.querySelector('#matchDetailModal .cup-match-lineup .match-detail-right .match-goals-panel');
        });
        assert.equal(preserved,true,'Live refresh must preserve completed cup detail DOM');
        await page.waitForFunction(() => {
          const element = document.querySelector('#matchDetailModal .cup-match-lineup .match-detail-right .match-goals-panel');
          return element?.isConnected && getComputedStyle(element).display === 'block';
        }, null, {timeout:10000});
        assert.equal(await panel.locator('.match-goals-panel').evaluate(e=>getComputedStyle(e).display),'block');
        assert.equal(await panel.locator('.cup-lineup-result-card').count(),0);
        assert.equal(await page.locator('#matchCenterIdentity .fixture-info-hero').count(),1);
        if(!mobile){
          const metrics=await modal.locator('.lineup-field').evaluate(field=>{
            const pitch=field.getBoundingClientRect();
            const cards=[...field.querySelectorAll('.pp-card:not(.pp-card-in)')].map(e=>e.getBoundingClientRect());
            return {ratio:cards[0].width/pitch.width,overlap:cards.some((a,i)=>cards.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)),clipped:cards.some(r=>r.top<pitch.top-1||r.bottom>pitch.bottom+1)};
          });
          assert.ok(metrics.ratio>=.144&&metrics.ratio<=.146,JSON.stringify(metrics));
          assert.equal(metrics.overlap,false,JSON.stringify(metrics));
          assert.equal(metrics.clipped,false,JSON.stringify(metrics));
        }
        await page.screenshot({path:join(output,'cup-lineup-'+width+'-'+lang+'-light.png'),animations:'disabled'});
        await page.evaluate(()=>applyTheme('dark'));
        await page.waitForFunction(() => {
          const element = document.querySelector('#matchDetailModal .cup-match-lineup .match-detail-right .match-goals-panel');
          return element?.isConnected && getComputedStyle(element).display === 'block';
        }, null, {timeout:10000});
        assert.equal(await panel.locator('.match-goals-panel').evaluate(e=>getComputedStyle(e).display),'block');
        await page.screenshot({path:join(output,'cup-lineup-'+width+'-'+lang+'-dark.png'),animations:'disabled'});
        await page.evaluate(()=>applyTheme('light'));
        await page.waitForFunction(() => [...document.querySelectorAll('#matchDetailModal .pp-card-photo')].some(image => image.complete && image.naturalWidth > 0));
        await list.click();
        assert.equal(await modal.locator('.lineup-pitch .lineup-cell').count(),11);
        assert.equal(await modal.locator('.linked-fixture-info').evaluate(summary => summary.scrollWidth > summary.clientWidth + 1),false);
        const minutes = await modal.locator('.mcenter-ev-goal .mcenter-min').allTextContents();
        assert.deepEqual(minutes.map(value => Number.parseInt(value,10)), [5,7,35,85]);
        const opponentGoals = modal.locator('.mcenter-ev-opp .mcenter-min');
        assert.equal(await opponentGoals.count(),1);
        assert.match(await opponentGoals.innerText(), /90\s*\+\s*5/);
        assert.deepEqual(await modal.locator('.mcenter-halves .mcenter-half-score').allTextContents(), ['3 : 0','1 : 1','4 : 1']);
        const assists = modal.locator('.mcenter-ev-goal .mcenter-assist [data-player-number]');
        assert.deepEqual(await assists.evaluateAll(nodes => nodes.map(n => Number(n.dataset.playerNumber))), [21,7,22]);
        assert.equal(await modal.locator('.mcenter-ev-goal').first().locator('.mcenter-assist').count(),0,'The fifth-minute assist is unconfirmed');
        const substitution = modal.locator('.mcenter-ev-sub');
        assert.equal(await substitution.count(),1);
        // The half is the group label. The source confirms the half but has no exact substitution minute.
        const subGroup = modal.locator('.mcenter-group').filter({has:page.locator('.mcenter-ev-sub')});
        assert.equal(await subGroup.locator('.mcenter-group-lbl').textContent(),lang === 'ko' ? '후반 교체' : '2nd half substitutions');
        assert.equal(await substitution.locator('.mcenter-min-sub').textContent(),lang === 'ko' ? '시간 미확인' : 'Time unknown');
        assert.match(await substitution.locator('.mcenter-in .mcenter-name').innerText(),lang === 'ko' ? /해리/ : /Harry/i);
        assert.match(await substitution.locator('.mcenter-out .mcenter-name').innerText(),lang === 'ko' ? /다니엘/ : /Daniel/i);
        if (cupDimensions) {
          await page.locator('#matchCenterView .match-center-back').click();
          await page.waitForFunction(()=>!isMatchCenterPath(location.hash.replace(/^#\/?/,'')));
          await modal.waitFor({state:'hidden'});
          await page.evaluate(() => openMatchDetail('round19', 18));
          await modal.locator('[data-lineup-mode="pitch"]').click();
          assert.match(await modal.locator('#matchDetailTitle').innerText(), /라이플리|Raiply/);
          // Four-row cup cards are now deliberately larger than the five-row
          // league formation, but the pitch and surrounding panel dimensions remain equal.
          const {card:leagueCard,...leagueLayout}=await lineupDimensions(modal);
          const {card:cupCard,...cupLayout}=cupDimensions;
          assert.deepEqual(leagueLayout,cupLayout);
          assert.ok(cupCard>leagueCard,'Four-row formation uses the larger approved cards');
          await page.screenshot({path:join(output,'league-lineup-'+width+'-'+lang+'-light.png'),animations:'disabled'});
        }
        assert.deepEqual(faults, []);
        const cache = await page.evaluate(() => ({
          app: document.querySelector('script[src*="app.js?v="]')?.getAttribute('src'),
          controller: navigator.serviceWorker?.controller?.scriptURL ?? null
        }));
        console.log(`PASS ${width}px ${lang} ${JSON.stringify(cache)}`);
      } catch (error) {
        console.error(`FAIL ${width}px ${lang}`, faults);
        throw error;
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}

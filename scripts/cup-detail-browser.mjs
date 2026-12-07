import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.env.SITE_URL || 'http://127.0.0.1:8080/UTD/');
const browser = await chromium.launch();

function lineupDimensions(modal) {
  return modal.locator('.lineup-board').evaluate(board => {
    const width = selector => Math.round(board.querySelector(selector).getBoundingClientRect().width);
    return {
      modal: Math.round(board.closest('.match-detail-modal-content').getBoundingClientRect().width),
      field: width('.lineup-field'),
      side: width('.lineup-side'),
      portrait: width('.lineup-side-coach-photo')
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
  assert.match(await modal.locator('.fixture-info-score strong').innerText(), /1\s*:\s*4/);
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
          const summary = body.querySelector('.linked-fixture-info');
          const hero = summary.querySelector('.fixture-info-hero').getBoundingClientRect();
          const lineup = body.querySelector('.cup-match-lineup');
          const pitch = lineup.querySelector('.lineup-field').getBoundingClientRect();
          const root = lineup.getBoundingClientRect();
          const board = lineup.querySelector('.lineup-board').getBoundingClientRect();
          return {
            overflow: body.scrollWidth > body.clientWidth + 1 || summary.scrollWidth > summary.clientWidth + 1,
            overlap: hero.top < root.bottom - 1,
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
        await page.waitForFunction(() => [...document.querySelectorAll('#matchDetailModal .pp-card-photo')].some(image => image.complete && image.naturalWidth > 0));
        await list.click();
        assert.equal(await modal.locator('.lineup-pitch .lineup-cell').count(),11);
        assert.equal(await modal.locator('.linked-fixture-info').evaluate(summary => summary.scrollWidth > summary.clientWidth + 1),false);
        const minutes = await modal.locator('.mcenter-ev-goal .mcenter-min').allTextContents();
        assert.deepEqual(minutes.map(value => Number.parseInt(value,10)), [5,7,35,85]);
        assert.equal(await modal.locator('.mcenter-ev-sub, .mcenter-assist').count(),0);
        if (cupDimensions) {
          await modal.locator('.close-btn').click();
          await modal.waitFor({state:'hidden'});
          await page.evaluate(() => openMatchDetail('round19', 18));
          await modal.locator('[data-lineup-mode="pitch"]').click();
          assert.match(await modal.locator('#matchDetailTitle').innerText(), /라이플리|Raiply/);
          assert.deepEqual(await lineupDimensions(modal),cupDimensions);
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

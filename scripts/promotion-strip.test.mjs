import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const ticker = app.slice(app.indexOf('  const PRS_CACHE_KEY'), app.indexOf('  function shortDateLabel('));
const helpers = ['wiEsc', 'homeMatchTeamName'].map(name => {
  const start = app.indexOf('  function ' + name + '(');
  return app.slice(start, app.indexOf('\n  }', start) + 4);
}).join('\n');
function setup({ rank = 3, played = 19, status = 'alive', remainingGames = 9, ko = true, cup = false, fixture = true } = {}) {
  const my = { nameEn: 'United', pts: 34, played };
  const rival = { nameEn: 'Stars', nameKo: '선두팀', pts: rank === 1 ? 32 : 42, played: 18 };
  const ranked = rank === 1 ? [my, rival] : [rival, {nameEn:'City'}, my];
  const fx = { id: 'game', oppEn: 'Rovers', oppKo: '로버스' };
  const root = { setAttribute(k,v) { this[k] = v; }, querySelector: () => ({style:{}, setAttribute(){}}) };
  const row = { nameEn: my.nameEn, promotePct: 2, avgFinalRank: 3.54, avgFinalPts: 50.24, top3Pct: 54.73 };
  const cache = new Map();
  const box = vm.createContext({
    performance, clearTimeout, setTimeout,
    ASSET_VERSIONS: { data: 'new' }, LEAGUE_SIMULATION_ITERATIONS: 30000, isKorean: ko,
    document: { getElementById: id => id === 'promoRaceStrip' ? root : null },
    console: { warn: (msg,err) => { if (/renderPromoRaceStrip/.test(msg)) throw err; } },
    localStorage: { setItem: (k,v) => cache.set(k,v), getItem: k => cache.get(k) },
    getMyRankedTeam: () => ({team:my, rank}), getRankedTeams: () => ranked,
    getMagicNumberContext: () => ({}), getTeamMagicNumbers: () => ({remainingGames,title:{status}}),
    pickNextMatchesForStrip: () => ({primary: {comp:cup?'cup':'league'}}),
    sixPointerInfo: () => null, leagueProbabilityText: v => v.toFixed(1)+'%',
    probabilityDeltaText: v => String(v), predictionCache: { results: [row], rankLines: [{rank:1, p50:59}] },
    promotionWinOut: () => ({row:{pct:77.65}}),
    ensureTitleProbabilityHistory: async () => [{ championPct: { United: 2.5 } }, {}],
    wiTitleScenarioState: () => ({}), wiLoadTitleScenarios: async () => ({W:2.1,D:0.6,L:0.3})
  });
  vm.runInContext(helpers + ticker + '\nthis.T=prsTicker;this.state=prsState;', box);
  box.prsBindTickerOnce = () => {};
  box.prsApplySlides = (_,slides) => { box.slides = slides; };
  box.prsNextLeagueFixture = () => fixture ? fx : null;
  const run = async () => {
    const next = box.prsNextLeagueFixture();
    await box.prsCompute(box.prsSignature(ranked, next), my.nameEn, next);
  };
  const content = key => box.slides.find(s => s.key === key)?.html?.replace(/<[^>]+>/g,' ')?.replace(/\s+/g,' ').trim();
  return {box, fx, root, cache, run, content};
}

test('home uses the next league fixture, shares projections and keeps six slots per lap', async () => {
  const {box, root, cache, run, content} = setup({cup:true});
  await run();
  assert.equal(root['aria-busy'],'false');
  assert.equal(box.slides.map(s=>s.key).join(','),'odds,scen,winout,line,race,forecast');
  assert.match(content('scen'),/리그 승격 확률 승 2.1%.*무 0.6%.*패 0.3%/);
  assert.match(content('winout'),/9경기 전승 시 승격 확률 77.7%/);
  assert.equal(content('line'),'예상 우승선 59점 현재 34점');
  assert.match(content('race'),/선두와 8점 차 1경기 더 치름/);
  assert.match(content('forecast'),/예상 3.5위 최종 승점 50.2/);
  assert.equal(box.state.model.delta,-0.5);
  assert.equal(cache.size,1);
  box.state.model = null;
  box.predictionCache = null;
  box.T.page++;
  box.renderPromoRaceStrip();
  assert.equal(box.slides.length,6);
  assert.match(content('top3'),/54.7%/);
  assert.match(content('winout'),/77.7%/);
  assert.equal(box.prsDetailHref('odds'),'#/predict/trend');
  assert.equal(box.prsDetailHref('scen'),'#/predict/outlook');
  for (const key of ['winout','line','race']) assert.equal(box.prsDetailHref(key),'#/predict/race');
});

test('games in hand follow actual games played and key fixtures require a league opponent', async () => {
  const {fx, run, content}=setup({rank:1, played:17});
  fx.oppEn='Stars'; fx.oppKo='스타즈';
  await run();
  assert.match(content('race'),/2위와 2점 차 1경기 덜 치름/);
  assert.match(content('note'),/스타즈전 · 승격 분수령/);
  const b=setup({played:18,fixture:false,ko:false});
  await b.run();
  assert.equal(b.content('scen'),undefined);
  assert.match(b.content('race'),/Same games/);
  assert.equal(b.content('note'),undefined);
});

test('failed optional scenarios leave valid figures visible without caching partial results', async () => {
  const {box,cache,root,run,content}=setup();
  box.promotionWinOut=()=>({failed:true});
  box.wiLoadTitleScenarios=async()=>{throw Error('worker timed out');};
  await run();
  assert.equal(root['aria-busy'],'false');
  assert.equal(cache.size,0);
  assert.equal(content('winout'),undefined);
  assert.equal(content('scen'),undefined);
  assert.match(content('odds'),/2.0%/);
  assert.match(content('line'),/59점/);
});

test('clinched, eliminated and finished seasons never show live scenarios', () => {
  for (const status of ['clinched','eliminated']) {
    const {box,content}=setup({status});
    box.renderPromoRaceStrip();
    assert.equal(content('scen'),undefined);
    assert.equal(content('winout'),undefined);
    assert.equal(content('line'),undefined);
    assert.match(content('odds'),status==='clinched'?/우승 확정/:/탈락/);
  }
  const done=setup({remainingGames:0});
  done.box.renderPromoRaceStrip();
  assert.equal(done.root.hidden,true);
  assert.equal(done.box.T.timer,null);
  assert.equal(done.box.T.animation,null);
});

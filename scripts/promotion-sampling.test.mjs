import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({});
vm.runInContext(readFileSync('data.js','utf8'), ctx);
const run = script => vm.runInContext(script, ctx);
const close = (a,b,tol=1e-8) => assert.ok(Math.abs(a-b) < tol, a+' vs '+b);

test('score grid, island mixture, and forced conditional scores', () => {
  const { homeWinPct } = ctx.computePoissonGrid(1.4, 1, undefined, -0.06);
  const p = homeWinPct/100;
  const n = 30000;
  for (const forced of [null,'H','H1','H2','D','A','A1','A2']) {
    const draw = ctx.buildLeagueScoreSampler(1.4, 1, -0.06, 0, 0.25, forced);
    const rng = ctx.mcMulberry32(9931), award = ctx.mcMulberry32(11);
    let wins=0, awarded=0;
    for (let i=0;i<n;i++) {
      const cell=draw(rng,award);
      const diff=cell.h-cell.a;
      wins+=Number(diff>0);
      if (cell.p === undefined) awarded++;
      if (forced) {
        assert.equal(diff>0?'H':diff<0?'A':'D',forced[0]);
        if (forced[1]==='1') assert.equal(Math.abs(diff),1);
        if (forced[1]==='2') assert.ok(Math.abs(diff)>=2);
      }
    }
    if (!forced) close(wins/n,0.25+0.75*p,0.012);
    if (forced==='H') close(awarded/n,0.25/(0.25+0.75*p),0.012);
    if (forced && !['H','H2'].includes(forced)) assert.equal(awarded,0);
  }
});

test('an unresolved title tie shares probability regardless of name order', () => {
  const s = run(`runMonteCarloSimulation(60,null,42,{
    official:[], fixtures:[], training:[], cups:[], correctionTrack:computeAiPredictionTrackRecord()
  })`);
  for (const t of s.results) {
    close(t.promotePct,100/s.results.length);
    close(t.rankPcts.reduce((s,n)=>s+n,0),100);
    close(t.promotePct,t.championPct);
  }
  close(s.results.reduce((n,t)=>n+t.promotePct,0),100);
  close(s.myRecordCurve[0].promoted,60/s.results.length);
});

test('winning out uses separate simulated seasons and forces every remaining home and away result', () => {
  const {picks, result, base, points, mine} = run(`(() => {
    const mine = ISLAND_HOME_TEAM;
    const picks=leagueWinOutPicks(mine);
    const team=leagueData.find(t=>t.nameEn===mine);
    const points=3*team.won+team.drawn;
    const base=runMonteCarloSimulation(200,null,101);
    const result=runMonteCarloSimulation(200,picks,101);
    return {picks,result,base,points,mine};
  })()`);
  const remaining=base.myRemainingGames;
  assert.equal(Object.keys(picks).length,remaining);
  assert.equal(result.whatIfFixedCount,remaining);
  assert.equal(base.whatIfFixedCount,0);
  assert.equal(base.myRecordCurve.reduce((s,r)=>s+r.n,0),200);
  assert.equal(result.myRecordCurve.length,1);
  const record=result.myRecordCurve[0], team=result.results.find(t=>t.nameEn===mine);
  assert.equal(record.n,200);
  assert.equal(record.w,remaining);
  close(record.promoted/200*100,team.promotePct);
  close(team.avgFinalPts,points+3*remaining);
});

function winOutSource() {
  const app=readFileSync('app.js','utf8');
  const block=(start,end)=>{
    const a=app.indexOf(start), b=app.indexOf(end);
    assert.ok(a>=0 && b>a, 'missing or misplaced '+start);
    return app.slice(a,b);
  };
  return {
    shared:block('  const winOutByForecast','  function seasonRaceLimits('),
    panel:block('  function renderPromoOdds(','  // ===== 만약에 시뮬레이터')
  };
}

test('home can finish a shared win-out calculation without loading the prediction panel', async () => {
  const {shared}=winOutSource();
  const me='Chizumulu United FC';
  const forecast={myRemainingGames:2};
  let calls=0;
  const box=vm.createContext({
    LEAGUE_SIMULATION_ITERATIONS:30000,
    leagueWinOutPicks:()=>({one:'H',two:'A'}),
    requestPredictWorker:async ({iterations})=>{
      calls++;
      return {iterations,whatIfFixedCount:2,results:[{nameEn:me,promotePct:73.8}]};
    }
  });
  vm.runInContext(shared,box);
  const state=box.promotionWinOut(forecast,me);
  assert.equal(typeof state.promise?.then,'function');
  assert.equal(box.promotionWinOut(forecast,me),state);
  await state.promise;
  assert.equal(state.row.pct,73.8);
  assert.equal(state.row.n,30000);
  assert.equal(box.promotionWinOut(forecast,me),state);
  assert.equal(calls,1);
  box.requestPredictWorker=async () => {
    calls++;
    return {iterations:30000,whatIfFixedCount:1,results:[{nameEn:me,promotePct:100}]};
  };
  const updated=box.promotionWinOut({...forecast},me);
  assert.notEqual(updated,state);
  await updated.promise;
  assert.equal(calls,2);
  assert.equal(updated.failed,true);
  assert.equal(updated.row,undefined);
  assert.equal(state.row.pct,73.8);
});

test('the displayed win-out estimate replaces the sparse natural sample only in the results card', async () => {
  const {shared,panel}=winOutSource();
  const host={};
  let calls=0;
  let renders=0;
  const me='Chizumulu United FC';
  const forecast={
    results:[{nameEn:me,promotePct:2}],myRemainingGames:2,iterations:30000,
    myRecordCurve:[{w:2,d:0,l:0,n:1,promoted:1},{w:1,d:0,l:1,n:29999,promoted:599}]
  };
  const box=vm.createContext({
    predictionCache:forecast,document:{getElementById:id=>{
      if (id==='promoOddsBody') renders++;
      return host;
    }},
    getMyRankedTeam:()=>({team:{pts:34}}),isKorean:true, LEAGUE_SIMULATION_ITERATIONS:30000,
    seasonProbabilityLabel:p=>p.toFixed(1)+'%',leagueWinOutPicks:()=>({one:'H',two:'A'}),
    requestPredictWorker:async ({iterations,overrides})=>{
      calls++;
      assert.equal(iterations,30000);
      assert.equal(Object.keys(overrides).length,2);
      return {iterations,whatIfFixedCount:2,results:[{nameEn:me,promotePct:73.8}]};
    }
  });
  vm.runInContext(shared,box);
  const ticker=box.promotionWinOut(forecast,me);
  vm.runInContext(panel,box);
  box.renderPromoOdds(); box.renderPromoOdds();
  assert.equal(renders,2);
  await ticker.promise;
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(renders,3,'only one refresh after the shared calculation');
  assert.equal(box.promotionWinOut(forecast,me),ticker);
  assert.equal(calls,1);
  assert.match(host.innerHTML,/73\.8%/);
  assert.match(host.innerHTML,/40점/);
  assert.match(host.innerHTML,/2\.0%/);
  assert.equal(forecast.myRecordCurve[0].n,1);
  box.isKorean=false;
  box.renderPromoOdds();
  assert.match(host.innerHTML,/Winning out/);
  assert.equal(calls,1);
});

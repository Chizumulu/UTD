import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({console});
vm.runInContext(fs.readFileSync('data.js','utf8'),ctx);
const evidence = vm.runInContext(`(() => {
  const official = collectPlayedMatches();
  const all = collectOfficialFormMatches({includeForfeits:true});
  const real = all.filter(m=>!m.forfeit);
  const training = collectPredictionMatches(official);
  const strengths = computeSingleMatchStrengths(training,real);
  const legacy = computeTeamHomeAwayStrengths(training);
  const beforeDate = '2026-12-01';
  const old = collectOfficialFormMatches({official:official.filter(m=>m.kickoffDate && m.kickoffDate<beforeDate),beforeDate,includeForfeits:true});
  const trend = computeLeagueAwardedTrend(all);
  const changedMargin = computeLeagueAwardedTrend(all.map(m=>m.forfeit?{...m,homeScore:m.homeScore*10,awayScore:m.awayScore*10}:m));
  const zero = computeLeagueAwardedTrend(all,0);
  const seed=20261208, n=4000;
  const baseline=runMonteCarloSimulation(n,null,seed,undefined,{model:'legacy'});
  const integrated=runMonteCarloSimulation(n,null,seed,undefined,{forfeitWeight:0});
  const full=runMonteCarloSimulation(n,null,seed);
  const repeat=runMonteCarloSimulation(n,null,seed);
  const map = x=>Object.fromEntries(x.results.map(t=>[t.nameEn,t]));
  const b=map(baseline), i=map(integrated), f=map(full);
  return { cupCount:real.filter(m=>m.competition!=='league').length,
    forfeits:all.filter(m=>m.forfeit).length,
    historicalClean:old.filter(m=>m.competition!=='league').every(m=>m.kickoffDate?m.kickoffDate<beforeDate:m.recordYear<2026),
    baselineUnchanged:Object.keys(legacy.teamHomeAway).every(k=>['homeAttack','homeDefense','awayAttack','awayDefense'].every(p=>legacy.teamHomeAway[k][p]===strengths.teamHomeAway[k][p])),
    marginInvariant:JSON.stringify(trend)===JSON.stringify(changedMargin),
    zeroWeight:Object.values(zero).every(x=>x===0), trendBound:Object.values(trend).every(x=>Math.abs(x)<=.01200001),
    deterministic:JSON.stringify(full)===JSON.stringify(repeat),
    fixtureCounts:[baseline.remainingFixtureCount,integrated.remainingFixtureCount,full.remainingFixtureCount],
    promotionSum:full.results.reduce((s,t)=>s+t.promotePct,0),
    relegationSum:full.results.reduce((s,t)=>s+t.relegatePct,0),
    valid:full.results.every(t=>Math.abs(t.rankPcts.reduce((s,x)=>s+x,0)-100)<1e-7),
    rows:Object.keys(b).map(k=>({team:k,oldPromotion:b[k].promotePct,newNoForfeit:i[k].promotePct,newPromotion:f[k].promotePct,oldRelegation:b[k].relegatePct,newRelegation:f[k].relegatePct,oldPts:b[k].avgFinalPts,newPts:f[k].avgFinalPts}))};
})()`,ctx);
assert.ok(evidence.cupCount>0 && evidence.forfeits>0);
for(const k of ['historicalClean','baselineUnchanged','marginInvariant','zeroWeight','trendBound','deterministic','valid']) assert.equal(evidence[k],true,k);
assert.equal(new Set(evidence.fixtureCounts).size,1);
assert.ok(Math.abs(evidence.promotionSum-100)<1e-7);
assert.ok(Math.abs(evidence.relegationSum-300)<1e-7);
console.log('LEAGUE_PREDICTION_COMPARISON '+JSON.stringify(evidence));

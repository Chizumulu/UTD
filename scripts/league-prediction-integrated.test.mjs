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

// Schedule-only changes must preserve the random streams; actual form decay may still change.
const scheduleEvidence = vm.runInContext(`(() => {
  const official=collectPlayedMatches(), fixtures=generateRemainingFixtures(official);
  const id=fx=>whatIfFixtureId(fx.home.nameEn,fx.away.nameEn);
  const scheduled=fixtures.filter(f=>f.leg!==2), pending=fixtures.filter(f=>f.leg===2);
  const reordered=scheduled.concat(pending.slice().reverse());
  const stats={B:{pts:3,gf:1,ga:0},A:{pts:0,gf:0,ga:1}};
  const a=mcFixtureBaseSeed(stats,fixtures.map(id)), b=mcFixtureBaseSeed({A:stats.A,B:stats.B},reordered.map(id));
  const streams=fixtures.every(f=>[0,1,999].every(sim=>mcMulberry32(mcMixSeed(a,sim,mcHashString(id(f))))()===mcMulberry32(mcMixSeed(b,sim,mcHashString(id(f))))()));
  const training=collectPredictionMatches(official), correctionTrack=computeAiPredictionTrackRecord();
  const snapshot={official,training,correctionTrack};
  const first=runMonteCarloSimulation(256,null,undefined,{...snapshot,fixtures});
  const second=runMonteCarloSimulation(256,null,undefined,{...snapshot,fixtures:reordered});
  const target=scheduled.find(f=>f.home.nameEn==='Chizumulu United FC'||f.away.nameEn==='Chizumulu United FC')||scheduled[0];
  const delayed=target?fixtures.filter(f=>f!==target).concat({...target,leg:2,kickoffDate:undefined,kickoffTime:undefined}):fixtures;
  return {pending:pending.length, sameSeed:a===b, streams, sameResults:JSON.stringify(first.results)===JSON.stringify(second.results), delayedSameSeed:a===mcFixtureBaseSeed(stats,delayed.map(id)), uniqueKeys:new Set(fixtures.map(f=>mcHashString(id(f)))).size===fixtures.length, delayedCount:delayed.length===fixtures.length};
})()`,ctx);
for(const k of ['sameSeed','streams','sameResults','delayedSameSeed','uniqueKeys','delayedCount']) assert.equal(scheduleEvidence[k],true,k);
console.log('LEAGUE_PREDICTION_SCHEDULE_STABILITY '+JSON.stringify(scheduleEvidence));

const cupEvidence = vm.runInContext(`(() => {
  const own='Chizumulu United FC', opponent='Karonga Pirates FC', cutoff='2026-12-15';
  const karongaRows=getCups().find(c=>c.id==='faCup2627').rounds.flatMap(r=>r.matches);
  const fixtureDate=karongaRows.find(m=>m.id==='north-r2-4').date;
  const get=(team=opponent)=>predictCupMatchWithFriendlyEvidence(own,team,true,fixtureDate,cutoff);
  const snapshot=()=>JSON.stringify(runMonteCarloSimulation(128,null,20261215).results);
  const baseline=snapshot(), actual=get();
  const otherDate=predictCupMatchWithFriendlyEvidence(own,opponent,true,'2026-12-29',cutoff);
  const historical=predictCupMatchWithFriendlyEvidence(own,opponent,true,fixtureDate,'2025-01-01');
  const scoped=actual.districtFinalEvidence.length===2 && actual.districtFinalSignal>0 &&
    actual.districtFinalSignal<=0.20 && otherDate.districtFinalEvidence.length===0 &&
    otherDate.districtFinalSignal===0 && actual.awayWinPct>otherDate.awayWinPct &&
    (!historical || historical.districtFinalEvidence.every(e=>e.date<'2025-01-01'));
  const playoff=karongaRows.find(m=>m.id==='north-playoff-2-karonga');
  const firstRound=karongaRows.find(m=>m.id==='north-r1-5');
  const source=firstRound.winnerSource;
  let obsolete;
  try {
    firstRound.winnerSource='User-confirmed winner (score unknown)';
    obsolete=get();
  } finally {
    firstRound.winnerSource=source;
  }
  const faEvidence=playoff.away==='Chandamale FC' && playoff.homeScore===0 &&
    playoff.awayScore===0 && playoff.pso==='5:3' && firstRound.winnerSide==='away' &&
    firstRound.homeScore===0 && firstRound.awayScore===3 && /NRFA Round 1 full-time result/.test(source) &&
    actual.officialSample===obsolete.officialSample &&
    actual.scoredSample===obsolete.scoredSample+1 &&
    actual.outcomeOnlySample===obsolete.outcomeOnlySample-1;
  const league=get('Mafu Stars FC');
  const reverse=predictCupMatchWithFriendlyEvidence(opponent,own,true,fixtureDate,cutoff);
  const fixture={id:'audit-cup-result',home:own,away:opponent,date:'2026-12-14',homeScore:2,awayScore:2,pso:'5:4'};
  const duplicate={...fixture};
  const cup={id:'audit-cup-engine',rounds:[{matches:[fixture,duplicate,
    {...fixture,id:'forfeit',date:'2026-12-13',homeScore:99,awayScore:0,forfeit:true},
    {...fixture,id:'future',date:'2026-12-16',homeScore:99,awayScore:0},
    {...fixture,id:'cancelled',date:'2026-12-12',homeScore:99,awayScore:0,cancelled:true},
    {...fixture,id:'unknown-score',date:'2026-12-11',homeScore:99,awayScore:0,winnerSide:'home',winnerSource:'score unknown'}]}]};
  cupTournaments.push(cup);
  const changed=get();
  fixture.pso='4:5'; duplicate.pso='4:5';
  const otherPK=get();
  cupTournaments.pop();
  const sum=p=>Math.abs(p.homeWinPct+p.drawPct+p.awayWinPct-100)<1e-8 && Math.abs(p.firstAdvancePct+p.secondAdvancePct-100)<1e-8;
  const missing=get('Unregistered audit opponent');
  return {actual:{win:actual.homeWinPct,draw:actual.drawPct,loss:actual.awayWinPct,advance:actual.firstAdvancePct,
    confidence:actual.confidence,firstSample:actual.firstSample,secondSample:actual.secondSample,scoreOnly:actual.outcomeOnlySample},
    scoped,faEvidence,totals:sum(actual)&&sum(league)&&sum(changed), unknown:actual.secondTier===null,
    lowConfidence:['low','insufficient'].includes(actual.confidence), reverse:Math.abs(reverse.awayWinPct-actual.homeWinPct)<1e-8,
    prior:actual.penaltyAssumption&&Math.abs(actual.firstAdvancePct-actual.homeWinPct-actual.drawPct/2)<1e-8,
    filter:changed.officialSample===actual.officialSample+2 && changed.scoredSample===actual.scoredSample+1 && changed.outcomeOnlySample===actual.outcomeOnlySample+1,
    pkSeparate:Math.abs(changed.homeWinPct-otherPK.homeWinPct)<1e-8,
    withheld:missing===null && get('A / B winner')===null, isolated:snapshot()===baseline};
})()`,ctx);
for(const k of ['scoped','faEvidence','totals','unknown','lowConfidence','reverse','prior','filter','pkSeparate','withheld','isolated']) assert.equal(cupEvidence[k],true,k);
console.log('CUP_PREDICTION_ENGINE '+JSON.stringify(cupEvidence));

// Several partially played rounds can coexist in scheduledRounds. Include each result once.
{
  const box=vm.createContext({});
  vm.runInContext(fs.readFileSync('data.js','utf8'),box);
  const timeline=vm.runInContext(`(()=>{
    const club='Chizumulu United FC';
    const rows=collectPlayedMatches();
    const scorers=['chibavi-real-stars-fc.lube-masters-fc','vision-s-academy.ekwendeni-fc',
      'chintheche-united-fc.lube-masters-fc','luviri-fc.chibavi-real-stars-fc'].map(key=>{
      const m=rows.find(x=>x.fixtureId==='utd-2026.'+key);
      const results=roundsData[m.roundKey].filter(x=>Number.isInteger(x.homeScore)&&Number.isInteger(x.awayScore));
      const detail=matchDetails[m.roundKey][results.findIndex(x=>x.fixtureId===m.fixtureId)];
      const side=m.homeScore===3?'scorersHome':'scorersAway';
      return !m.forfeit && !!detail[side] && !/^(없음|-|none)$/i.test(detail[side]);
    });
    const latest=computeStandingsHistory().at(-1);
    const games=rows.filter(m=>m.homeEn===club||m.awayEn===club);
    const picks=games.slice(0,3).map((m,i)=>({...m,kickoffDate:'2026-07-0'+(i+1),homeScore:1,awayScore:1}));
    for(const source of [roundsData,scheduledRounds])for(const key of Object.keys(source))delete source[key];
    roundsData.round1=[picks[0]];
    scheduledRounds.round1=[{...picks[0],homeScore:9}];
    scheduledRounds.round3=[picks[1],{...games[3],postponed:true}];
    scheduledRounds.round4=[picks[2],{...games[4],movedToWeek:5}];
    scheduledRounds.round5=[{...games[5],cancelled:true}];
    const calls=[];
    runMonteCarloSimulation=(n,_,seed,s)=>{
      calls.push([n||LEAGUE_SIMULATION_ITERATIONS,(s?.official||collectPlayedMatches()).length]);
      return {results:[]};
    };
    return {scorers,played:latest.played[club],actual:games.length,
      rank:computeStandingsHistory().map(h=>[h.week,h.played[club],h.points[club]]),
      title:computeTitleProbabilityHistory(25).map(h=>h.round),calls};
  })()`,box);
  assert.ok(timeline.scorers.every(Boolean),'three-goal wins have scorer evidence in matchDetails');
  assert.equal(timeline.played,timeline.actual);
  assert.deepEqual(Array.from(timeline.title),[1,3,4]);
  assert.deepEqual(JSON.parse(JSON.stringify(timeline.rank)),[[1,1,1],[3,2,2],[4,3,3]]);
  assert.deepEqual(JSON.parse(JSON.stringify(timeline.calls)),[[25,1],[30000,2],[30000,3]]);
}

// Exercise the actual returning-visitor forecast and alert code without browser storage.
{
  const html=fs.readFileSync('index.html','utf8');
  const source=html.slice(html.indexOf(' function fixtureEntry('),html.indexOf(' function setDot('));
  const box=vm.createContext({document: Object.assign(new EventTarget(), {body:{classList:{contains:()=>false}}})});
  vm.runInContext(fs.readFileSync('data.js','utf8'),box);
  const alert=vm.runInContext(`
    const club='Chizumulu United FC',isMyTeamName=en=>en===club;
    const state={snap:{},pending:{}},save=()=>{},getMyRankedTeam=()=>({rank:2,team:{pts:34}});
    const $=()=>null;
    let stored,predictionCache;
    const localStorage={getItem:()=>null,setItem:(_,value)=>{stored=JSON.parse(value)}};
    ${source}
    (()=>{
      const id='prediction:our-club';
      const update=promotePct=>{predictionCache={results:[{nameEn:club,promotePct}]};refreshData();};
      update(3.1);
      const m={id:'cup-only',home:club,away:'Example FC',date:'2026-12-22'};
      cupTournaments.push({id:'test',year:2026,rounds:[{matches:[m]}]});
      update(3.1);
      const scheduled=stored.change;
      m.homeScore=2;m.awayScore=0;
      update(1.1);
      const first=stored;
      state.pending[id].read=true;
      m.homeScore=3;
      update(1.3);
      const corrected=stored;
      const item={...state.pending[id]};
      m.cancelled=true;
      update(1.2);
      return {scheduled,first:first.change,corrected:corrected.change,latest:corrected.forecast.pct,
        item,removed:stored.change.removed};
    })()`,box);
  assert.equal(alert.scheduled,null);
  assert.equal(alert.first.count,1);
  assert.equal(alert.first.before,3.1);
  assert.equal(alert.corrected.before,1.1);
  assert.equal(alert.corrected.after,1.3);
  assert.equal(alert.latest,1.3);
  assert.equal(alert.item.sig,'1.3');
  assert.equal(alert.item.read,true);
  assert.equal(alert.removed,1);
}

// A scoreline alone is never an award, and future matches cannot enter past estimates.
const projection = vm.runInContext(`(()=>{
  const club='Chizumulu United FC', opponent='Raiply FC';
  const game={homeEn:club,awayEn:opponent,homeScore:3,awayScore:0};
  const other={...game,homeEn:'Ekwendeni FC'};
  const official=[game,{...game,forfeit:true},other,{...other,forfeit:true},{...other,homeScore:0,awayScore:3,forfeit:true}];
  const ignored=['neutral','unknown','away'].map(venueType=>({...game,forfeit:true,venueType}));
  ignored.push({...game,venueEn:'Masamba Asiyana Ground'}, {...game,haConfirmed:false}, {...game,competition:'faCup2627'},
    {...game,cancelled:true});
  // A postponed home fixture stays in the season but is not a completed observation.
  const postponed={...game,postponed:true,forfeit:true};
  const played=()=>({h:0,a:2});
  const sample=(forced,u)=>islandScoreSampler(played,.23,forced,()=>u)();
  const cup={...game,competition:'faCup2627',recordYear:2026,kickoffDate:'2026-12-10'};
  const training=collectPredictionMatches();
  const form=m=>computeSingleMatchStrengths(training,[m],true).teamHomeAway[club].recentFormSample;
  const award=competition=>computeLeagueAwardedTrend([{...game,competition,forfeit:true}])[club];
  const fixtures=generateRemainingFixtures([],[{round1:[game,{...other,venueType:'neutral'}]}]);
  const h2h=competition=>computeHeadToHeadAdjustment(computeTeamHomeAwayStrengths(training),club,opponent,
    {historyRows:[],rows:[{...cup,competition}],leagueProjection:true}).firstFactor;
  return {rate:estimateIslandForfeitRate(official.concat(ignored,postponed)),pending:isIslandHomeMatch(postponed),empty:estimateIslandForfeitRate([]),
    noAward:estimateIslandForfeitRate([game]),island:isIslandHomeMatch(game),elsewhere:ignored.some(isIslandHomeMatch),
    away:isIslandHomeMatch({...game,homeEn:opponent,awayEn:club}),
    registered:fixtures.find(f=>f.home.nameEn===club&&f.away.nameEn===opponent)?.islandHome,
    draws:[null,'H','H2','H1','D','A','A1','A2'].map(p=>sample(p,.1).h),played:sample(null,.25).h,
    cupKnown:form(cup),cupOutside:form({...cup,awayEn:'Example FC'}),awardRatio:award('mmbelwaCup')/award('league'),
    h2hReduced:Math.abs(h2h('faCup2627')-1)<Math.abs(h2h('league')-1),
    labels:[0,.01,.025,.099,.1,1.35].map(p=>leagueProbabilityText(recordedLeaguePercent(p),true)),
    english:leagueProbabilityText(.025,false),iterations:LEAGUE_SIMULATION_ITERATIONS};
})()`,ctx);
assert.ok(Math.abs(projection.rate-(1+5/3)/7)<1e-10);
assert.equal(projection.empty,0);
assert.equal(projection.pending,true);
assert.equal(projection.noAward,0);
assert.ok(projection.island&&projection.registered&&!projection.elsewhere&&!projection.away);
assert.deepEqual([...projection.draws],[3,3,3,0,0,0,0,0]);
assert.equal(projection.played,0);
for(const key of ['cupKnown','cupOutside','awardRatio'])assert.equal(projection[key],.25,key);
assert.ok(projection.h2hReduced);
assert.deepEqual([...projection.labels],['0.0%','0.1% 미만','0.1% 미만','0.1% 미만','0.1%','1.4%']);
assert.equal(projection.english,'<0.1%');
assert.equal(projection.iterations,30000);

// Recreate the pre-match draw even after the result is recorded.
const dedzaTie = {cupId:'faCup2627',id:'fa-r32-10',faHostKnown:true,haConfirmed:true,
  homeEn:'Chizumulu United FC',awayEn:'Dedza Dynamos FC'};
const scenarios = changes => ctx.predictDedzaVenueScenarios({...dedzaTie,...changes});
const [atHome,neutral] = scenarios({venueType:'home'});
assert.equal(atHome.side,'home');
assert.equal(neutral.side,'neutral');
for (const [forecast,expected,advance,score] of [
  [atHome,[35.39798,28.59119,36.01083],49.69357,'1-1'],
  [neutral,[14.17959,22.26542,63.55499],25.31230,'0-1']
]) {
  forecast.regulation.forEach((value,i)=>assert.ok(Math.abs(value-expected[i])<0.0001));
  assert.ok(Math.abs(forecast.advance[0]-advance)<0.0001);
  assert.equal(forecast.advance[0],forecast.regulation[0]+forecast.regulation[1]/2);
  assert.equal(forecast.advance[0]+forecast.advance[1],100);
  assert.equal(forecast.scores.length,3);
  assert.equal(forecast.scores[0].h+'-'+forecast.scores[0].a,score);
}
assert.equal(scenarios().length,2);
assert.equal(scenarios({venueEn:'TBC'}).length,2);
for (const known of [{venueKo:'치테코 커뮤니티 그라운드'},{venueEn:'Chiteko Community Ground'},{venueType:'neutral'}]) {
  const selected = scenarios(known);
  assert.equal(selected.length,1);
  assert.deepEqual(selected[0],known.venueType ? neutral : atHome);
}
for (const change of [{id:'north-r2-4'},{cupId:'mmbelwaCup'},{awayEn:'Karonga Pirates FC'},{homeEn:'Raiply FC'}]) {
  assert.equal(scenarios(change),null);
}

// The league validation workflow invokes this file directly.
await import('./league-tiebreakers.test.mjs');
await import('./promotion-clinch.test.mjs');
await import('./promotion-display.test.mjs');
await import('./promotion-calibration.test.mjs');
await import('./promotion-sampling.test.mjs');
await import('./promotion-strip.test.mjs');

// News-only adapter: reuse the site's exact simulation and path finder with
// accepted facts. No browser work, network, credentials, or production writes.
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {fingerprint,CLUB} from './engine.mjs';
import {analyzeLeague} from './analysis.mjs';
const VERSION=4,MAX_SCENARIOS=4;
export function promotionImpactPoints(impact){
 if(!impact)return 25;
 return Math.abs(impact.deltaExact??impact.delta)>=1||(impact.safeBefore===null)!==(impact.safeAfter===null)?90:impact.safeBefore!==impact.safeAfter||impact.easyBefore!==impact.easyAfter?60:25;
}
const league=f=>f.kind==='match'&&f.competition==='league'&&f.resolved;
const official=f=>league(f)&&!f.postponed&&['score','forfeit'].includes(f.result?.kind);
const row=f=>({fixtureId:f.id.slice(7),homeEn:f.home,awayEn:f.away,homeKo:f.homeKo,awayKo:f.awayKo,roundKey:f.round,kickoffDate:f.date||undefined,kickoffTime:f.time||undefined,postponed:!!f.postponed,...(official(f)?{homeScore:f.result.score[0],awayScore:f.result.score[1],forfeit:f.result.kind==='forfeit'}:{})});
const matchState=f=>[f.id,f.home,f.away,f.round,f.date,f.time,f.postponed,f.result];
const scoredCup=f=>f.kind==='match'&&f.competition!=='league'&&f.resolved&&!f.postponed&&['score','forfeit'].includes(f.result?.kind);
function sourceKey(s,teams,engineVersion){return fingerprint([VERSION,engineVersion,teams.map(t=>t.nameEn),s.facts.filter(f=>league(f)||scoredCup(f)).map(matchState)]);}

// Project only accepted scores, including for a control with its last league result removed.
// Source order breaks equal kick-off times in the same way as the public forecast.
function acceptedCups(facts,catalog){
 return catalog.map(({id,year})=>({id,year,rounds:[{matches:facts.filter(f=>f.competition===id&&scoredCup(f)).map(f=>({
  id:f.id,home:f.home,away:f.away,homeKo:f.homeKo,awayKo:f.awayKo,date:f.date,time:f.time,
  homeScore:f.result.score[0],awayScore:f.result.score[1],forfeit:f.result.kind==='forfeit',pso:f.result.pso?.join(':')
 }))}]}));
}
function table(s,teams){const a=analyzeLeague(s,teams);return a.complete?a.table:null;}
function relevance(s,teams,paths=null){
 const ranked=table(s,teams),me=ranked?.find(t=>t.id===CLUB);
 if(!me)return {};
 const games=(teams.length-1)*2;
 const max=t=>t.pts+3*Math.max(0,games-t.played);
 const leader=ranked[0],floor=Math.max(me.pts,leader.pts);
 const deps=new Set([...(paths?.rivalDependencyFixtures||[]).map(f=>[paths.rival?.nameEn,f.opponentEn]),...(paths?.easiest?.rivalDependencyFixtures||[]).map(f=>[paths.easiest.rival?.nameEn,f.opponentEn])].map(pair=>pair.sort().join('|')));
 const out={};
 for(const f of s.facts.filter(league)){
  const rivals=ranked.filter(t=>t.id!==CLUB&&[f.home,f.away].includes(t.id));
  let score=25;
  for(const t of rivals){
   const d=t.pts-me.pts,hand=3*(me.played-t.played),lo=Math.min(d,d+hand),hi=Math.max(d,d+hand);
   const gap=Math.abs(d),adjusted=lo<=0&&hi>=0?0:Math.min(Math.abs(lo),Math.abs(hi));
   const reachable=max(t)>=floor&&max(me)>=leader.pts;
   if(gap<=3||adjusted<=3)score=Math.max(score,76);
   else if(gap<=6||adjusted<=6)score=Math.max(score,55);
   if(reachable&&t.rank<=3)score=Math.max(score,85);
   else if(reachable&&(t.id===paths?.rival?.nameEn||t.id===paths?.easiest?.rival?.nameEn))score=Math.max(score,85);
   else if(reachable&&deps.has([f.home,f.away].sort().join('|')))score=Math.max(score,55);
  }
  out[f.id]=f.club?100:score;
 }
 return out;
}
export function loadPromotionEngines(dataText,pathText){
 const sandbox=vm.createContext(Object.create(null),{codeGeneration:{strings:false,wasm:false}});
 new vm.Script(dataText,{filename:'data.js'}).runInContext(sandbox,{timeout:5000});
 const pf=vm.createContext({module:{exports:{}}},{codeGeneration:{strings:false,wasm:false}});
 new vm.Script(pathText,{filename:'pathfinder-engine.js'}).runInContext(pf,{timeout:1000});
 const fn=pf.module.exports.computePathFinder;
 if(typeof fn!=='function')throw Error('Path finder missing');
 const rules=vm.runInContext(`({
  promote:LEAGUE_RULES.promote,teams:leagueData.map(t=>t.nameEn),
  fixtureIds:collectPlayedMatches().map(m=>m.fixtureId),
  // Preserve neutral and relocated league venues without copying scores into the comparison.
  venues:Object.fromEntries(Object.values({...scheduledRounds,...roundsData}).flat()
   .filter(m=>m.fixtureId&&!m.movedToWeek)
   .map(({fixtureId,venueEn,venueKo,venueType,haConfirmed})=>[fixtureId,{venueEn,venueKo,venueType,haConfirmed}])),
  cups:getCups().map(({id,year})=>({id,year}))
 })`,sandbox,{timeout:1000});
 const order=new Map(rules.fixtureIds.map((id,i)=>[id,i]));
 if(!Number.isSafeInteger(rules.promote)||rules.promote<1)throw Error('Invalid promotion rules');
 const simulate=(s,teams,overrides=null)=>{
  if(JSON.stringify([...rules.teams].sort())!==JSON.stringify(teams.map(t=>t.nameEn).sort()))throw Error('Engine roster mismatch');
  const ranked=table(s,teams);if(!ranked)throw Error('Invalid ranking');
  const withVenue=f=>({...row(f),...rules.venues[f.id.slice(7)]});
  const matches=s.facts.filter(league),played=matches.filter(official).map(withVenue);
  played.sort((a,b)=>(order.get(a.fixtureId)??Infinity)-(order.get(b.fixtureId)??Infinity));
  const rounds={};for(const f of matches)(rounds[f.round]??=[]).push(withVenue(f));
  const games=(teams.length-1)*2;
  if(matches.length!==teams.length*games/2||ranked.some(t=>matches.filter(f=>f.home===t.id||f.away===t.id).length!==games))throw Error('Incomplete schedule');
  sandbox.newsInput=JSON.stringify({official:played,rounds,cups:acceptedCups(s.facts,rules.cups),overrides});
  const result=vm.runInContext(`(()=>{
   const {official,rounds,cups,overrides}=JSON.parse(newsInput);
   const fixtures=generateRemainingFixtures(official,[rounds]);
   return runMonteCarloSimulation(undefined,overrides,undefined,{current:true,official,fixtures,cups});
  })()`,sandbox,{timeout:20000});
  const pct=result.results.find(t=>t.nameEn===CLUB)?.promotePct;
  if(!Number.isFinite(pct)||pct<0||pct>100)throw Error('Invalid simulation result');
  pf.newsArgs=JSON.stringify([CLUB,'title',ranked.map(t=>({...t,nameEn:t.id})),rounds,games,rules.promote,{}]);
  const path=vm.runInContext('module.exports.computePathFinder(...JSON.parse(newsArgs))',pf,{timeout:3000});
  if(!path)throw Error('Path finder unavailable');
  return {pct:Number(pct.toFixed(pct>0&&pct<0.1?3:1)),rawPct:pct,iterations:result.iterations,path:JSON.parse(JSON.stringify(path))};
 };
 return {version:fingerprint([dataText,pathText]),simulate};
}
export function localPromotionEngines(){return loadPromotionEngines(readFileSync('data.js','utf8'),readFileSync('pathfinder-engine.js','utf8'));}
export function promotionEvidence(next,previous,teams,engines){
 const fallback={scores:relevance(next,teams),mode:'table',impacts:{}};
 // Keep only historical model comparisons whose exact score evidence still matches.
 const prevFacts=new Map((previous?.facts||[]).filter(league).map(f=>[f.id,f]));
 for(const f of next.facts.filter(league)){
  const old=prevFacts.get(f.id),impact=previous?.promotion?.impacts?.[f.id];
  if(impact&&old&&fingerprint(old.result)===fingerprint(f.result)&&old.home===f.home&&old.away===f.away)fallback.impacts[f.id]=impact;
 }
 if(!engines)return fallback;
 const key=sourceKey(next,teams,engines.version);
 if(previous?.promotion?.key===key&&previous.promotion.mode==='engines')return previous.promotion;
 try{
  const after=engines.simulate(next,teams),scores=relevance(next,teams,after.path),impacts={};
  const beforeFacts=new Map((previous?.facts||[]).filter(league).map(f=>[f.id,f]));
  const changed=next.facts.filter(f=>league(f)&&official(f)&&beforeFacts.has(f.id)&&fingerprint(f.result)!==fingerprint(beforeFacts.get(f.id).result));
  const safe=p=>p.path.safest?.pointsNeeded??null;
  const easy=p=>p.path.easiest?.pointsNeeded??null;
  // Isolate each changed result against the same other accepted results.
  // Not a chronological prediction: clearly labelled counterfactual model comparison.
  for(const f of changed.sort((a,b)=>(scores[b.id]||0)-(scores[a.id]||0)||a.id.localeCompare(b.id)).slice(0,MAX_SCENARIOS)){
   try{
    const control={...next,facts:next.facts.map(x=>x.id===f.id?beforeFacts.get(f.id):x)};
    const before=engines.simulate(control,teams);
    const controlScores=relevance(control,teams,before.path);
    scores[f.id]=Math.max(scores[f.id]||25,controlScores[f.id]||25);
    const delta=Math.round((after.pct-before.pct)*10)/10;
    const deltaExact=Math.round(((after.rawPct??after.pct)-(before.rawPct??before.pct))*1000)/1000;
    impacts[f.id]={before:before.pct,after:after.pct,delta,deltaExact,safeBefore:safe(before),safeAfter:safe(after),easyBefore:easy(before),easyAfter:easy(after),iterations:after.iterations,observedAt:next.observedAt};
    scores[f.id]=f.club?100:Math.min(96,Math.max(scores[f.id]||25,promotionImpactPoints(impacts[f.id])));
   }catch{/* A failed counterfactual cannot block news or fabricate percentages. */}
  }
  // Preserve the result-time comparison only while the official result is unchanged.
  for(const f of next.facts.filter(league)){
   const old=beforeFacts.get(f.id),impact=previous?.promotion?.impacts?.[f.id];
   if(!impacts[f.id]&&impact&&old&&fingerprint(old.result)===fingerprint(f.result)&&old.home===f.home&&old.away===f.away){
    impacts[f.id]=impact;
    scores[f.id]=f.club?100:Math.min(96,Math.max(scores[f.id]||25,promotionImpactPoints(impact)));
   }
  }
  return {key,mode:'engines',scores,impacts};
 }catch{return fallback;}
}
export function promotionCopy(impact,ko){
 if(!impact||![impact.before,impact.after].every(n=>Number.isFinite(n)&&n>=0&&n<=100))return [];
 const rare=n=>n>0&&n<0.1;
 const fmt=n=>rare(n)?(ko?'0.1% 미만':'less than 0.1%'):n.toFixed(1)+'%';
 const past=n=>fmt(n)+(rare(n)?'이었다.':'였다.');
 const point=n=>n+(ko?'점':n===1?' point':' points');
 const meaningful=Math.abs(impact.after-impact.before)>=1;
 const after=ko?'같은 경기 조건으로 시즌을 다시 계산한 결과, 치주물루의 승격 확률은 '+past(impact.after):
  'With the other registered results held fixed, the model puts Chizumulu’s promotion chances at '+fmt(impact.after)+'.';
 const comparison=meaningful?(ko?'이 경기 결과를 반영하기 전 같은 조건의 추정치는 '+past(impact.before):
  'Under the same assumptions, the estimate without the updated result was '+fmt(impact.before)+'.'):'';
 const precision=ko?'남은 일정에 대한 모형 추정으로, 확정된 승격 여부와는 구분된다.':
  'That estimate is conditional on the remaining schedule.';
 const out=[ [after,comparison,precision].filter(Boolean).join(' ') ];
 if(Number.isSafeInteger(impact.safeAfter)&&impact.safeAfter>=0){
  const current=ko?'모델에서 찾은 승격 보장 경로에는 추가 승점 '+point(impact.safeAfter)+'이 필요하다.':
   'The model identified a route requiring '+point(impact.safeAfter)+' more to guarantee promotion in its scenarios.';
  const previous=Number.isSafeInteger(impact.safeBefore)&&impact.safeBefore!==impact.safeAfter?
   (ko?' 이 경기 결과를 반영하기 전에는 추가 승점 '+point(impact.safeBefore)+'이 필요했다.':
    ' That route previously required '+point(impact.safeBefore)+' more.'):'';
  out.push(current+previous);
 }else if(impact.safeBefore!==null&&impact.safeAfter===null){
  out.push(ko?'이번 계산에서는 승격을 보장하는 승점 조합을 확인하지 못했다. 다른 팀 결과에 따라 가능한 경우는 남아 있을 수 있다.':
   'The model did not identify a route that guarantees promotion. Other results could still leave a route open.');
 }
 if(impact.safeAfter===null&&Number.isSafeInteger(impact.easyAfter)&&impact.easyAfter>=0){
  out.push(ko?'다른 팀의 결과가 유리하게 맞물린 경우에는 추가 승점 '+point(impact.easyAfter)+'으로 승격하는 조합이 나왔다.':
   'In a favourable combination of other results, the model finds a path to promotion with '+point(impact.easyAfter)+' more.');
 }
 return out;
}

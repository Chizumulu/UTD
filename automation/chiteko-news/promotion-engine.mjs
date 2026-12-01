// News-only adapter: reuse the site's exact simulation and path finder with
// accepted facts. No browser work, network, credentials, or production writes.
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {fingerprint,CLUB} from './engine.mjs';
import {analyzeLeague} from './analysis.mjs';
const VERSION=2,ITERATIONS=4000,SEED=172903,MAX_SCENARIOS=4;
export function promotionImpactPoints(impact){
 if(!impact)return 25;
 return Math.abs(impact.deltaExact??impact.delta)>=1||(impact.safeBefore===null)!==(impact.safeAfter===null)?90:impact.safeBefore!==impact.safeAfter||impact.easyBefore!==impact.easyAfter?60:25;
}
const league=f=>f.kind==='match'&&f.competition==='league'&&f.resolved;
const official=f=>league(f)&&!f.postponed&&['score','forfeit'].includes(f.result?.kind);
const row=f=>({fixtureId:f.id.slice(7),homeEn:f.home,awayEn:f.away,homeKo:f.homeKo,awayKo:f.awayKo,roundKey:f.round,kickoffDate:f.date||undefined,kickoffTime:f.time||undefined,postponed:!!f.postponed,...(official(f)?{homeScore:f.result.score[0],awayScore:f.result.score[1],forfeit:f.result.kind==='forfeit'}:{})});
const matchState=f=>[f.id,f.home,f.away,f.round,f.date,f.time,f.postponed,f.result];
function sourceKey(s,teams,engineVersion){return fingerprint([VERSION,engineVersion,teams.map(t=>t.nameEn),s.facts.filter(league).map(matchState)]);}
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
 const rules=vm.runInContext('({promote:LEAGUE_RULES.promote,teams:leagueData.map(t=>t.nameEn)})',sandbox,{timeout:1000});
 if(!Number.isSafeInteger(rules.promote)||rules.promote<1)throw Error('Invalid promotion rules');
 const simulate=(s,teams,overrides=null)=>{
  if(JSON.stringify([...rules.teams].sort())!==JSON.stringify(teams.map(t=>t.nameEn).sort()))throw Error('Engine roster mismatch');
  const ranked=table(s,teams);if(!ranked)throw Error('Invalid ranking');
  const matches=s.facts.filter(league),played=matches.filter(official).map(row),remaining=matches.filter(f=>!official(f));
  const roster=new Map(teams.map(t=>[t.nameEn,t]));
  const fixtures=remaining.map(f=>({home:roster.get(f.home),away:roster.get(f.away),leg:f.postponed||!f.date?2:1,kickoffDate:f.postponed?undefined:f.date||undefined,kickoffTime:f.postponed?undefined:f.time||undefined})).sort((a,b)=>(a.kickoffDate||'9999').localeCompare(b.kickoffDate||'9999')||(a.kickoffTime||'99:99').localeCompare(b.kickoffTime||'99:99')||a.home.nameEn.localeCompare(b.home.nameEn)||a.away.nameEn.localeCompare(b.away.nameEn));
  const games=(teams.length-1)*2;
  if(matches.length!==teams.length*games/2||ranked.some(t=>matches.filter(f=>f.home===t.id||f.away===t.id).length!==games))throw Error('Incomplete schedule');
  sandbox.newsInput=JSON.stringify({official:played,fixtures,overrides});
  const result=vm.runInContext('(()=>{const x=JSON.parse(newsInput);return runMonteCarloSimulation('+ITERATIONS+',x.overrides,'+SEED+',{official:x.official,fixtures:x.fixtures,training:collectPredictionMatches(x.official)})})()',sandbox,{timeout:20000});
  const pct=result.results.find(t=>t.nameEn===CLUB)?.promotePct;
  if(!Number.isFinite(pct)||pct<0||pct>100)throw Error('Invalid simulation result');
  const rounds={};for(const f of matches)(rounds[f.round]??=[]).push(row(f));
  pf.newsArgs=JSON.stringify([CLUB,'title',ranked.map(t=>({...t,nameEn:t.id})),rounds,games,rules.promote,{}]);
  const path=vm.runInContext('module.exports.computePathFinder(...JSON.parse(newsArgs))',pf,{timeout:3000});
  if(!path)throw Error('Path finder unavailable');
  return {pct:Math.round(pct*10)/10,rawPct:pct,path:JSON.parse(JSON.stringify(path))};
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
    impacts[f.id]={before:before.pct,after:after.pct,delta,deltaExact,safeBefore:safe(before),safeAfter:safe(after),easyBefore:easy(before),easyAfter:easy(after),iterations:ITERATIONS,observedAt:next.observedAt};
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
 if(!impact)return [];
 const fmt=n=>n.toFixed(1)+'%';
 const asOf=impact.observedAt?impact.observedAt.slice(0,10):null;
 const path=n=>n===null?(ko?'검증된 경로 없음':'no verified path'):n+(ko?'점':' pts');
 return [ko?'동일한 다른 경기 결과를 유지한 모델 비교('+impact.iterations+'회 시뮬레이션'+(asOf?', '+asOf+' UTC 기준':'')+'): 치주물루 승격 확률 '+fmt(impact.before)+' → '+fmt(impact.after)+' ('+(impact.delta>=0?'+':'')+impact.delta.toFixed(1)+'%p). 발행 당시 모델 추정치이며 표본 오차가 있어 작은 차이를 확정적인 변화로 볼 수 없다.':
 'Model comparison holding other registered results fixed ('+impact.iterations+' simulations'+(asOf?', as of '+asOf+' UTC':'')+'): Chizumulu promotion probability '+fmt(impact.before)+' → '+fmt(impact.after)+' ('+(impact.delta>=0?'+':'')+impact.delta.toFixed(1)+' percentage points). This is a model estimate at publication; small differences may reflect sampling error.',
 ...(impact.safeBefore!==impact.safeAfter||impact.easyBefore!==impact.easyAfter?[ko?'패스 파인더 필요 추가 승점: 안전 경로 '+path(impact.safeBefore)+' → '+path(impact.safeAfter)+', 쉬운 경로 '+path(impact.easyBefore)+' → '+path(impact.easyAfter)+'.':'Path Finder additional points: safe route '+path(impact.safeBefore)+' → '+path(impact.safeAfter)+', easier route '+path(impact.easyBefore)+' → '+path(impact.easyAfter)+'.']:[])];
}

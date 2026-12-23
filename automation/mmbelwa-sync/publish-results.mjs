import {reconcileMatchdaySchedules} from './matchday-schedule.mjs';
import {explicitRescheduleEvidence} from '../cup-sync/delayed-fixture-recovery.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {planResults as planFaResults} from '../cup-sync/plan-results.mjs';
import {resolveCupParticipants,faResultDiagnostics} from '../cup-sync/match-fixtures.mjs';
import {planSchedule as planFaSchedule} from '../cup-sync/plan-schedule.mjs';
import {isNrfaResultsNotice,reconcileNrfaNoticeRows} from './nrfa-results-notice.mjs';
import {collectPagination} from './pagination-audit.mjs';
import {competitionGate} from './competition-gate.mjs';
import {matchMmbelwaFromSource,indexFixtures,roundKey} from './strict-match.mjs';
import {buildTeamRegistry} from './team-registry.mjs';
import {parseMmbelwaDate} from './plan-changes.mjs';
import {planProtectedSync,validateQueueCandidate} from './protected-sync.mjs';

const normalize=value=>String(value??'').normalize('NFKC').toLowerCase()
 .replace(/(\d)\uFE0F?\u20E3/g,'$1').replace(/[’']/g,'').replace(/[–—➖]/g,'-')
 .replace(/[^\p{L}\p{N}():-]+/gu,' ').replace(/\s+/g,' ').trim();
const finals=new Set(['full_time','finished','ended']);
const sourceMatchId=value=>typeof value==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)?value.toLowerCase():null;
const fullTimeHeading=/^(?:full[ -]?time|ft|final score|final result)(?:$|[\s:-])/;
function corroborationReason(item,match){
 if(!match||!finals.has(match.status))return 'not_final';
 return scoreEvidenceReason(item,match);
}
// Check a live score against its own raw post without treating it as a result.
function scoreEvidenceReason(item,match){
 const gate=competitionGate(item,match);if(gate)return gate;
 const rawText=String(item.latestObservation?.text??'');
 const raw=rawText.split(/\r?\n/).map(normalize);
 const heading=raw.findIndex(line=>/^(?:nrfa )?mmbelwa cup(?: 20\d\d)?(?: (?:final |full time )?results?)?$/.test(line));
 // Observed single-match posts use a standalone competition hashtag footer.
 // Require the explicit tag AND structured cup code; never infer from a team name.
 const explicitCode=[item.structured?.competition?.code,match.competitionCode].some(v=>/^(?:nrfa )?mmbelwa cup$/.test(normalize(v)));
 // The live source also emits the normalized compound footer
 // "nrfa-mmbelwacup ...", with punctuation/formatting varying by post.
 const footer=raw.findIndex(line=>/^(?:nrfa-)?mmbelwacup(?:\s|$)/.test(line));
 const tagged=heading<0&&explicitCode&&item.structured?.matches?.filter(Boolean).length===1&&footer>0;
 if(heading<0&&!tagged)return 'missing_exact_cup_heading';
 const home=normalize(match.homeTeam),away=normalize(match.awayTeam);
 const hs=match.homeScore,as=match.awayScore;
 if(!home||!away||![hs,as].every(n=>Number.isSafeInteger(n)&&n>=0))return 'invalid_final_score_or_team';
 const lines=[];
 for(const line of (tagged?raw.slice(0,footer):raw.slice(heading+1))){
  if(/\b(?:fa cup|league (?:one|two|1|2))\b/.test(line))break;
  lines.push(line.replace(/(\d)\s*[-:]\s*(?=\d)/g,'$1-'));
 }
 const expected=home+' '+hs+'-'+as+' '+away;
 if(match.pso==null||match.pso===''){
  if(lines.includes(expected))return null;
  // Some numbered/keycap posts omit the space between a score and a team.
  // Only an entire line matching two registered teams in this exact orientation
  // and the exact structured score is admissible; no substring/guessing.
  const registry=buildTeamRegistry();
  const h=registry.resolve(match.homeTeam)?.id,a=registry.resolve(match.awayTeam)?.id;
  const plain=lines.map(line=>line.match(/^(.+?)\s*(\d{1,2})\s*-\s*(\d{1,2})\s*(.+)$/)).filter(Boolean)
   .filter(row=>h&&a&&h!==a&&registry.resolve(row[1])?.id===h&&registry.resolve(row[4])?.id===a);
  if(plain.length&&plain.every(row=>Number(row[2])===hs&&Number(row[3])===as))return null;
  // Observed elimination report: losing club first, winning score first.
  // Do not accept arbitrary narrative or a score whose orientation disagrees.
  if(tagged&&hs!==as){
   const loser=hs<as?home:away,winner=hs<as?away:home;
   const phrase=loser+' bow out of the nrfa mmbelwa cup following a '+Math.max(hs,as)+'-'+Math.min(hs,as)+' defeat to '+winner;
   const matching=lines.filter(line=>line===phrase||line.startsWith(phrase+' ')&&!/\b\d+\s*[-:]\s*\d+\b/.test(line.slice(phrase.length)));
   if(matching.length===1)return null;
  }
  return 'raw_score_not_corroborated';
 }
 const pens=String(match.pso).match(/^(\d+)\s*[-:]\s*(\d+)$/);
 if(hs!==as||!pens)return 'invalid_shootout';
 return (lines.includes(expected+' ('+pens[1]+'-'+pens[2]+' pens)')||
  lines.includes(expected+' (pens '+pens[1]+'-'+pens[2]+')'))?null:'raw_shootout_not_corroborated';
}
function corroboratedFinal(item,match){return corroborationReason(item,match)===null;}

// Diagnostic only. Preserve the exact publication gates and never log raw posts or player data.
export function publicationDiagnostics(source,items){
 const counts={},rows=[],eligible=[];
 const reconciled=reconcileFinalIdentity(source,items).items;
 const record=(sourceId,index,reason,fixtureId)=>{
  counts[reason]=(counts[reason]??0)+1;
  if(rows.length<200)rows.push({source:sourceId,index,reason,...(fixtureId?{fixtureId}:{})});
 };
 for(const item of reconciled){
  const matches=item?.structured?.matches;
  const sourceId=String(item?.rawUpdateId??'');
  const cupHint=m=>[item?.structured?.competition?.code,item?.structured?.competition?.name,item?.latestObservation?.text,m?.competitionCode,m?.competition].some(v=>/mmbelwa cup/.test(normalize(v)));
  if(!Array.isArray(matches)||!matches.length){if(cupHint(null))record(sourceId,null,'announcement_or_no_structured_matches');continue;}
  const selected=matches.map((m,index)=>{
   if(!m||!cupHint(m))return null;
   const reason=corroborationReason(item,m);
   record(sourceId,index,reason??'raw_corroborated_final');
   return reason===null?m:null;
  });
  if(selected.some(Boolean))eligible.push({...item,structured:{...item.structured,matches:selected}});
 }
 if(eligible.length){
  const matching=matchMmbelwaFromSource(source,eligible);
  for(const h of matching.held){if(h.reason!=='invalid_match')record(h.source??null,h.index??null,h.reason,h.fixtureId);}
  for(const m of matching.matched)for(const ref of m.sources)record(ref.source,ref.index,'strict_fixture_matched',m.fixtureId);
 }
 return {counts,rows,truncated:Object.values(counts).reduce((a,b)=>a+b,0)>rows.length};
}
// Recover only missing metadata, not a conflicting value. A unique registered
// pair and earlier API evidence are required. A kickoff or verified goal
// update can anchor a full-time report sharing the same API match ID.
export function reconcileFinalIdentity(source,items){
 const cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup');
 const registry=buildTeamRegistry(),fixtures=indexFixtures(cup,registry);
 const validTime=v=>typeof v==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/.test(v)?Date.parse(v):NaN;
 const localDay=ms=>new Date(ms+7200000).toISOString().slice(0,10);
 const present=v=>v!==null&&v!==undefined&&v!=='';
 const pair=m=>{const h=registry.resolve(m?.homeTeam)?.id,a=registry.resolve(m?.awayTeam)?.id;return h&&a&&h!==a?[h,a].sort().join('|'):null;};
 const key=f=>f.homeId&&f.awayId?[f.homeId,f.awayId].sort().join('|'):null;
 const schedules=new Map(),kickoffs=new Map(),goals=new Map(),recovered=[];
 for(const item of items)for(const m of item?.structured?.matches??[]){
  if(!m||competitionGate(item,m))continue;
  const p=pair(m),date=parseMmbelwaDate(m.dateText,cup.year),at=validTime(item.sourceTimestamp);
  if(!p||!Number.isFinite(at)||!item.rawUpdateId)continue;
  const matchId=sourceMatchId(m.matchId);
  const evidence={date,at,source:String(item.rawUpdateId),round:m.roundText,matchId};
  if(m.status==='scheduled'&&date){
   const list=schedules.get(p)??[];
   list.push(evidence);
   schedules.set(p,list);
  }
  if(m.status==='live'&&matchId&&Array.isArray(m.events)&&m.events.some(event=>event?.type==='kickoff')&&m.homeScore==null&&m.awayScore==null){
   const list=kickoffs.get(matchId)??[];
   list.push({...evidence,pair:p,rawDate:m.dateText});
   kickoffs.set(matchId,list);
  }
  if(m.status==='live'&&matchId&&Array.isArray(m.events)&&m.events.some(event=>event?.type==='goal')){
   const list=goals.get(matchId)??[];
   list.push({...evidence,pair:p,rawDate:m.dateText,match:m,item});
   goals.set(matchId,list);
  }
 }
 const output=items.map(item=>{
  if(!Array.isArray(item?.structured?.matches))return item;
  return {...item,structured:{...item.structured,matches:item.structured.matches.map((m,index)=>{
   if(!m||!finals.has(m.status)||competitionGate(item,m))return m;
   const p=pair(m),hits=p?fixtures.filter(f=>key(f)===p):[];
   if(hits.length!==1)return m;
   const f=hits[0],date=f.fixture.date,at=validTime(item.sourceTimestamp);
   if(f.provisional||f.fixture.drawPending||f.fixture.postponed||f.fixture.cancelled||f.fixture.canceled||f.fixture.forfeit||/^(?:postponed|cancelled|canceled|abandoned|forfeit|awarded|walk[ _-]?over)$/i.test(f.fixture.status??f.fixture.resultType??'')||!date||!Number.isFinite(at)||!item.rawUpdateId)return m;
   // "Play off" does not specify a number. Only the registered playoff
   // with this unique pair and matching API ID may supply that number.
   const matchId=sourceMatchId(m.matchId);
   const genericPlayoff=label=>f.round==='p2'&&!!matchId&&/^play[ -]?off$/.test(normalize(label));
   if(present(m.roundText)&&!genericPlayoff(m.roundText)&&roundKey(m.roundText)!==f.round)return m;
   if(present(m.dateText)&&parseMmbelwaDate(m.dateText,cup.year)!==date)return m;
   const missingRound=!present(m.roundText)||genericPlayoff(m.roundText),missingDate=!present(m.dateText);
   if(!missingRound&&!missingDate)return m;
   if(m.internalFixtureId&&m.internalFixtureId!==f.id)return m;
   if(missingDate&&localDay(at)!==date)return m;
   const isEarlier=s=>s.at<at&&s.source!==String(item.rawUpdateId);
   const conflictingRound=s=>present(s.round)&&!genericPlayoff(s.round)&&roundKey(s.round)!==f.round;
   const prior=(schedules.get(p)??[]).filter(isEarlier);
   if(prior.some(s=>s.date!==date||conflictingRound(s)||
      f.round==='p2'&&(!matchId||s.matchId!==matchId)))return m;
   const kickoff=(kickoffs.get(matchId)??[]).filter(isEarlier);
   const goal=(goals.get(matchId)??[]).filter(isEarlier);
   const sameTie=s=>s.pair===p&&localDay(s.at)===date&&(!present(s.rawDate)||s.date===date)&&!conflictingRound(s);
   const lines=String(item.latestObservation?.text??'').split(/\r?\n/).map(normalize).filter(Boolean);
   const heading=/^(?:nrfa )?mmbelwa cup(?: 20\d\d)?$/.test(lines[0])?lines[1]:lines[0];
   const verifiedFinal=localDay(at)===date&&fullTimeHeading.test(heading??'')&&corroboratedFinal(item,m);
   const kickoffProof=verifiedFinal&&kickoff.length>0&&kickoff.every(sameTie);
   // A goal can establish identity, never the final score. Require a separately
   // corroborated FT post, a known kickoff and compatible scores in team order.
   const start=Date.parse(date+'T'+f.fixture.time+':00+02:00');
   const goalProof=verifiedFinal&&goal.length>0&&item.structured.matches.length===1&&
    kickoff.every(sameTie)&&goal.every(s=>{
     const g=s.match;
     if(!sameTie(s)||!(s.at>=start)||s.item.structured.matches.length!==1||
        (present(g.internalFixtureId)&&g.internalFixtureId!==f.id)||present(g.pso)||
        scoreEvidenceReason(s.item,g)!==null)return false;
     const reversed=registry.resolve(g.homeTeam).id!==registry.resolve(m.homeTeam).id;
     return g.homeScore<=(reversed?m.awayScore:m.homeScore)&&g.awayScore<=(reversed?m.homeScore:m.awayScore);
    });
   // Regional and playoff R2 use the registered pair/date plus independent
   // earlier schedule evidence. A raw, corroborated full-time result is
   // required and neither the stated date nor round may conflict.
   const secondRoundProof=prior.length>0&&(f.round==='r2'&&localDay(at)>=date&&corroboratedFinal(item,m)||
    f.round==='p2'&&verifiedFinal&&kickoff.every(sameTie)&&(!goal.length||goalProof));
   if(!(f.round==='r1'&&prior.length)&&!secondRoundProof&&!kickoffProof&&!goalProof)return m;
   const round={r1:'Round 1',r2:'Round 2',p1:'Playoff 1',p2:'Playoff 2'}[f.round];
   recovered.push({source:String(item.rawUpdateId),index,fixtureId:f.id,date,round,missingRound,missingDate,scheduleSources:[...new Set(prior.map(s=>s.source))],...(kickoffProof?{kickoffSources:[...new Set(kickoff.map(s=>s.source))]}:{}),
    ...(goalProof?{goalSources:[...new Set(goal.map(s=>s.source))]}:{})});
   return {...m,...(missingRound?{roundText:round}:{}),...(missingDate?{dateText:date}:{})};
  })}};
 });
 return {items:output,recovered};
}

// A fixture-level audit includes only registered team IDs, structured scores,
// source IDs and reason codes; no raw posts or player payloads are logged.
export function auditRegisteredMatchday(source,items,now=Date.now()){
 const cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup'),registry=buildTeamRegistry();
 const fixtures=indexFixtures(cup,registry),{items:reconciled,recovered}=reconcileFinalIdentity(source,items);
 const today=new Date(now+7200000).toISOString().slice(0,10);
 const oldest=new Date(now+7200000-7*86400000).toISOString().slice(0,10);
 const rows=fixtures.filter(f=>/^\d{4}-\d{2}-\d{2}$/.test(f.fixture.date??'')&&f.fixture.date>=oldest&&f.fixture.date<=today).map(f=>{
  const matches=[];
  for(const [i,item] of items.entries())for(const [index,m] of (item?.structured?.matches??[]).entries()){
   if(!m||competitionGate(item,m))continue;
   const h=registry.resolve(m.homeTeam)?.id,a=registry.resolve(m.awayTeam)?.id;
   if(!(h===f.homeId&&a===f.awayId||h===f.awayId&&a===f.homeId))continue;
   const mapped=reconciled[i].structured.matches[index],final=finals.has(m.status),reverse=h!==f.homeId;
   const score=final&&[m.homeScore,m.awayScore].every(n=>Number.isSafeInteger(n)&&n>=0)?(reverse?[m.awayScore,m.homeScore]:[m.homeScore,m.awayScore]):null;
   const info={source:String(item.rawUpdateId),index,status:typeof m.status==='string'?m.status:null,score,reportedScore:[m.homeScore,m.awayScore].every(n=>Number.isSafeInteger(n)&&n>=0)?(reverse?[m.awayScore,m.homeScore]:[m.homeScore,m.awayScore]):null,pso:typeof m.pso==='string'&&/^\d+\s*[-:]\s*\d+$/.test(m.pso)?m.pso:null,reason:corroborationReason(item,mapped),date:parseMmbelwaDate(mapped.dateText,cup.year),round:roundKey(mapped.roundText),sourceTimestamp:typeof item.sourceTimestamp==='string'?item.sourceTimestamp:null};
   if(final){
    // Preserve only structural tokens; replace team strings and all other
    // words with placeholders. This reveals result formatting without raw posts.
    const hName=normalize(m.homeTeam),aName=normalize(m.awayTeam);
    // Emit only the bounded phrase between the two known teams on a line
    // containing the cup name and score (no surrounding player/post text).
    info.resultConnectors=String(item.latestObservation?.text??'').split(/\r?\n/).map(normalize).flatMap(l=>{
     const a=l.indexOf(hName),b=l.indexOf(aName);
     if(a<0||b<0||!hName||!aName||!/\bnrfa mmbelwa cup\b/.test(l))return [];
     const between=a<b?l.slice(a+hName.length,b).trim():l.slice(b+aName.length,a).trim();
     return between.length<=100&&/^\p{L}[\p{L}\s:0-9-]*$/u.test(between)?[between]:[];
    }).slice(0,2);
    info.rawLineShapes=String(item.latestObservation?.text??'').split(/\r?\n/).map(normalize)
     .filter(l=>/mmbelwa\s*cup/.test(l)||hName&&aName&&l.includes(hName)&&l.includes(aName))
     .slice(0,6).map(l=>l.split(hName).join(' home_team ').split(aName).join(' away_team ')
      .replace(/[a-z_]+/g,w=>/^(?:home_team|away_team|nrfa|mmbelwa|cup|nrfammbelwacup|mmbelwacup|full|time|ft|final|result|results|score|scores|round|first|second|pens|penalties|vs|today|match|day|ended|finished)$/.test(w)?w:'x').slice(0,160));
   }
   matches.push(info);
  }
  const finalsFound=matches.filter(m=>m.score!==null);
  return {fixtureId:f.id,homeId:f.homeId,awayId:f.awayId,date:f.fixture.date,storedScore:[f.fixture.homeScore??null,f.fixture.awayScore??null],finalsFound,nonFinalScores:matches.filter(m=>m.score===null&&m.reportedScore!==null),snapshots:matches.length,sourceIds:[...new Set(matches.map(m=>m.source))]};
 });
 return {observedAt:new Date(now).toISOString(),rows,recovered};
}
function patchFixtures(source,transaction){
 let updated=source;
 for(const patch of transaction.patches){
  const pattern=new RegExp('^([\\t ]*)(\\{"id":"'+patch.fixtureId+'"[^\\r\\n]*\\})(,?)(\\r?)$','gm');
  const hits=[...updated.matchAll(pattern)];
  if(hits.length!==1)throw Error('fixture could not be located uniquely: '+patch.fixtureId);
  const [line,indent,json,comma,eol]=hits[0],fixture=JSON.parse(json);
  for(const [field,expected] of Object.entries(patch.before)){
   if(!isDeepStrictEqual(fixture[field]??null,expected))throw Error('published fixture changed: '+patch.fixtureId);
  }
  const replacement=indent+JSON.stringify({...fixture,...patch.changes})+comma+eol;
  updated=updated.slice(0,hits[0].index)+replacement+updated.slice(hits[0].index+line.length);
 }
 return updated;
}
// Only exact, independently parsed official notices may supersede an older
// identical regulation result. A competing score or penalty result stays in
// the existing conflict checks. Raw observation and source indexes are intact.
export function reconcileOfficialNotices(source,items,{now=Date.now()}={}){
 const registry=buildTeamRegistry(),official=new Map(),audit=[],verified=new Map();
 const cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup');
 const fixtures=indexFixtures(cup,registry);
 const pair=m=>[registry.resolve(m?.homeTeam)?.id,registry.resolve(m?.awayTeam)?.id];
 const validAt=item=>Date.parse(item.sourceTimestamp??'');
 const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const verifiedIds=new Set(),counts=new Map();
 for(const item of items){const id=String(item?.rawUpdateId??'');counts.set(id,(counts.get(id)??0)+1);}
 for(const item of items){
  if(!isNrfaResultsNotice(item?.latestObservation?.text))continue;
  const id=String(item.rawUpdateId??'');
  if(!id||counts.get(id)!==1)continue;
  const result=reconcileNrfaNoticeRows(source,item,{now});
  audit.push({source:id,decision:result.decision,reason:result.reason??null,rows:result.rows.map(r=>({fixtureId:r.fixtureId,regulation:r.regulation,penalties:r.penalties,...(r.dateRecovery?{dateRecovery:r.dateRecovery}:{})}))});
  if(result.decision!=='verified')continue;
  verified.set(id,new Map(result.rows.map(r=>[r.index,r.match])));
  for(const r of result.rows){
   verifiedIds.add(id+':'+r.index);
   const list=official.get(r.fixtureId)??[];list.push({...r,at:validAt(item)});official.set(r.fixtureId,list);
  }
 }
 const superseded=[];
 const output=items.map(item=>{
  const matches=item?.structured?.matches;
  if(!Array.isArray(matches))return item;
  const id=String(item.rawUpdateId??''),normalized=verified.get(id);
  return {...item,structured:{...item.structured,matches:matches.map((m,index)=>{
   if(normalized?.has(index))return normalized.get(index);
   // Never let an unverified row from an official batch bypass its result gate.
   if(normalized||isNrfaResultsNotice(item?.latestObservation?.text)&&String(item.latestObservation.text).split(/\r?\n/).some(l=>/^\s*#?(?:MON|TUE|WED|THU|FRI|SAT|SUN)\s+\d{1,2}-\d{1,2}-\d{4}\b/i.test(l)))return null;
   if(!m||!corroboratedFinal(item,m))return m;
   const [h,a]=pair(m);
   const candidates=fixtures.filter(f=>f.homeId&&f.awayId&&f.round===roundKey(m.roundText)&&((f.homeId===h&&f.awayId===a)||(f.homeId===a&&f.awayId===h)));
   if(candidates.length!==1)return m;
   const f=candidates[0],rows=official.get(f.id);
   if(!rows?.length||m.dateText!==f.fixture.date||m.internalFixtureId&&m.internalFixtureId!==f.id)return m;
   const regulation=f.homeId===h?[m.homeScore,m.awayScore]:[m.awayScore,m.homeScore];
   const pso=m.pso?String(m.pso).split(':').map(Number):null;
   const oriented=pso&&f.homeId!==h?[pso[1],pso[0]]:pso;
   if(rows.every(r=>validAt(item)<r.at&&exact(regulation,r.regulation)&&(!oriented||exact(oriented,r.penalties)))){
    superseded.push({source:id,index,fixtureId:f.id});return null;
   }
   return m;
  })}};
 });
 const dateRecoveries=new Map();
 for(const [fixtureId,rows] of official){
  const proofs=rows.filter(r=>r.dateRecovery).map(r=>r.dateRecovery);
  if(proofs.length&&proofs.length===rows.length&&proofs.every(p=>exact(p,proofs[0])))dateRecoveries.set(fixtureId,proofs[0]);
 }
 return {items:output,verifiedIds,audit,superseded,dateRecoveries};
}
// Schedule-only recovery: use the same bounded API batch and only exact
// rescheduling evidence, never a generic schedule snapshot or publication day.
function collectVerifiedReschedules(source,items,{now}){
 const cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup');
 const registry=buildTeamRegistry(),fixtures=indexFixtures(cup,registry);
 const pair=m=>[registry.resolve(m?.homeTeam)?.id,registry.resolve(m?.awayTeam)?.id].filter(Boolean).sort().join('|');
 const key=f=>[f.homeId,f.awayId].filter(Boolean).sort().join('|');
 const finalPairs=new Set(items.flatMap(i=>(i?.structured?.matches??[]).filter(m=>m&&finals.has(m.status)&&!competitionGate(i,m)).map(pair)));
 const candidates=new Map(), counts=new Map();
 for(const item of items){const id=String(item.rawUpdateId??'');counts.set(id,(counts.get(id)??0)+1);}
 for(const item of items){
  const id=String(item.rawUpdateId??'');
  if(!id||counts.get(id)!==1)continue;
  for(const [index,m] of (item?.structured?.matches??[]).entries()){
   if(!m||m.status!=='scheduled'||competitionGate(item,m)||finalPairs.has(pair(m))||m.homeScore!=null||m.awayScore!=null||m.pso||m.winnerSide)continue;
   const hits=fixtures.filter(f=>!f.provisional&&f.homeId&&f.awayId&&key(f)===pair(m)&&f.round===roundKey(m.roundText));
   if(hits.length!==1)continue;
   const f=hits[0],date=parseMmbelwaDate(m.dateText,cup.year);
   if(m.internalFixtureId&&m.internalFixtureId!==f.id||!date||date<=new Date(now+7200000).toISOString().slice(0,10))continue;
   if(!explicitRescheduleEvidence(item,f.fixture,date,{parseDate:v=>parseMmbelwaDate(v,cup.year),normalizeTeam:v=>registry.resolve(v)?.id??'',now}))continue;
   const list=candidates.get(f.id)??[];list.push({id,index,date,oldDate:f.fixture.date});candidates.set(f.id,list);
  }
 }
 const trusted=new Set(),recoveries=new Map();
 for(const [fixtureId,rows] of candidates){
  if(!rows.every(r=>r.date===rows[0].date&&r.oldDate===rows[0].oldDate))continue;
  recoveries.set(fixtureId,{oldDate:rows[0].oldDate,newDate:rows[0].date});
  for(const r of rows)trusted.add(r.id+':'+r.index);
 }
 return {trusted,recoveries};
}
function prepareResultsPublication(source,items,{history=new Set(),now=Date.now()}={}){
 const trusted=new Set();
 const reconciled=reconcileFinalIdentity(source,items);
 const official=reconcileOfficialNotices(source,reconciled.items,{now});
 const schedules=collectVerifiedReschedules(source,items,{now});
 const recoveries=new Map([...official.dateRecoveries,...schedules.recoveries]);
 const filtered=official.items.flatMap(item=>{
  const matches=item?.structured?.matches;
  if(!Array.isArray(matches))return [];
  const rows=matches.map((m,index)=>{
   if(!m||competitionGate(item,m))return null;
   if(m.status==='scheduled'&&schedules.trusted.has(String(item.rawUpdateId)+':'+index)){
    trusted.add(String(item.rawUpdateId)+':'+index);
    // Only date/state recovery; never implicitly change time, venue or players.
    return {...m,timeText:undefined,venue:undefined};
   }
   if(!finals.has(m.status))return null;
   if(official.verifiedIds.has(String(item.rawUpdateId)+':'+index)||corroboratedFinal(item,m))trusted.add(String(item.rawUpdateId)+':'+index);
   return m;
  });
  return rows.some(Boolean)?[{...item,structured:{...item.structured,matches:rows}}]:[];
 });
 if(!trusted.size)return {decision:'no_corroborated_final',source,fields:[]};
 const plan=planProtectedSync(source,filtered,{now,dateRecoveries:recoveries});
 if(plan.decision!=='candidate')return {decision:plan.decision,reason:plan.reason,source,fields:[]};
 const refs=plan.transaction.evidence;
 if(!refs.length||refs.some(e=>{
  const item=filtered.find(i=>String(i.rawUpdateId)===e.source);
  return !item||!Number.isSafeInteger(e.index)||!item.structured.matches[e.index]||!trusted.has(e.source+':'+e.index);
 }))return {decision:'held',reason:'result_source_not_corroborated',source,fields:[]};
 const check=validateQueueCandidate(source,plan.nextLedger,plan.transactionId,{now});
 if(check.decision!=='validated_preview')return {decision:'held',reason:check.reason,source,fields:[]};
 const fields=plan.transaction.patches.flatMap(p=>Object.keys(p.changes).map(k=>p.fixtureId+'/'+k));
 if(fields.some(field=>history.has(field)))return {decision:'held',reason:'previously_published_field_changed',source,fields:[]};
 const updated=patchFixtures(source,plan.transaction);
 const expected=readSeoData(source),cupIndex=expected.cupTournaments.findIndex(c=>c.id==='mmbelwaCup');
 expected.cupTournaments[cupIndex]=check.preview;
 if(!isDeepStrictEqual(JSON.parse(JSON.stringify(readSeoData(updated))),JSON.parse(JSON.stringify(expected))))throw Error('Publication differs from validated Mmbelwa preview');
 return {decision:'publishable',source:updated,fields};
}

// Reuse the existing bounded collection and serialized data.js publication.
export function preparePublication(source,items,options={}){
 const schedules=reconcileMatchdaySchedules(source,items,options);
 const results=prepareResultsPublication(schedules.source,items,options);
 if(!schedules.fields.length)return {...results,matchdayAudit:schedules.audits,matchdayHeld:schedules.held};
 return {decision:'publishable',source:results.source,fields:[...schedules.fields,...results.fields],matchdayAudit:schedules.audits,matchdayHeld:schedules.held,resultDecision:results.decision};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const apply=process.argv.includes('--apply');
 if(apply&&!process.env.RUNNER_TEMP)throw Error('Publication requires the workflow runner');
 const dataPath='data.js',source=readFileSync(dataPath,'utf8');
 const collection=await collectPagination();
 if(!['cursor_end','page_limit'].includes(collection.stop)||collection.conflictingIds.length){
  console.log(JSON.stringify({decision:'held',reason:collection.stop,conflictingSources:collection.conflictingIds.length}));
  if(!['cursor_end','page_limit'].includes(collection.stop))throw Error('Cup feed collection failed: '+collection.stop);
 }else{
  const trailer='Mmbelwa-Published-Fields: ';
  const log=execFileSync('git',['log','--format=%B','--grep=^'+trailer,'HEAD'],{encoding:'utf8'});
  const history=new Set(log.split(/\r?\n/).filter(l=>l.startsWith(trailer)).flatMap(l=>l.slice(trailer.length).split(',')));
  const items=[...new Map(collection.pages.flatMap(p=>p.items).map(i=>[String(i.rawUpdateId),i])).values()];
  // PR-only read-only diagnostics reuse the existing bounded collection.
  if(!apply){
   const fa=readSeoData(source).cupTournaments.find(c=>c.id==='faCup2627');
   const faItems=items.filter(i=>faResultDiagnostics([i]).length>0||i.structured?.competition?.code&&/^(?:presidential_fa_cup|fam_presidential_fa_cup|fa_cup_presidential)$/i.test(i.structured.competition.code)||/\bpresidential[\s_-]*fa[\s_-]*cup\b/i.test(i.latestObservation?.text??''));
   const resolvedFa=resolveCupParticipants(fa);
   const faResults=planFaResults(faItems,resolvedFa),faSchedule=planFaSchedule(faItems,resolvedFa);
   console.log(JSON.stringify({event:'fa_cup_live_api_preview',mode:'dry_run',writeAllowed:false,items:faItems.length,diagnostics:faResultDiagnostics(faItems),results:faResults.proposals,schedules:faSchedule.proposals,resultHeld:faResults.held,scheduleHeld:faSchedule.held}));
   const noticeAudit=reconcileOfficialNotices(source,reconcileFinalIdentity(source,items).items);
   console.log(JSON.stringify({event:'nrfa_results_notice_audit',notices:noticeAudit.audit,superseded:noticeAudit.superseded}));
  }
  const result=preparePublication(source,items,{history});
  console.log(JSON.stringify({decision:result.decision,reason:result.reason,pages:collection.pages.length,items:items.length,fields:result.fields,matchdayAudit:result.matchdayAudit,matchdayHeld:result.matchdayHeld,resultDecision:result.resultDecision}));
  try{console.log(JSON.stringify({event:'mmbelwa_publication_diagnostics',...publicationDiagnostics(source,items)}));
   console.log(JSON.stringify({event:'mmbelwa_registered_matchday_audit',...auditRegisteredMatchday(source,items)}));
   if(result.decision==='publishable'){
    const before=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup'),after=readSeoData(result.source).cupTournaments.find(c=>c.id==='mmbelwaCup');
    const original=new Map(before.rounds.flatMap(r=>r.matches).map(f=>[f.id,f]));
    const changes=after.rounds.flatMap(r=>r.matches).filter(f=>!isDeepStrictEqual(f,original.get(f.id))).map(f=>({fixtureId:f.id,date:f.date??null,postponed:f.postponed??null,score:[f.homeScore??null,f.awayScore??null],pso:f.pso??null,home:f.home,away:f.away}));
    console.log(JSON.stringify({event:'mmbelwa_validated_publication_preview',changes}));
   }}
  catch{console.log(JSON.stringify({event:'mmbelwa_publication_diagnostics',error:'diagnostic_failed'}));}
  if(apply&&result.decision==='publishable'){
   if(readFileSync(dataPath,'utf8')!==source)throw Error('Local data changed during publication planning');
   writeFileSync(dataPath,result.source);
   writeFileSync(process.env.RUNNER_TEMP+'/mmbelwa-published-fields',result.fields.join(','));
  }
 }
}

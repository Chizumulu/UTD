import {createHash} from 'node:crypto';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {classifyCompetition} from './discover.mjs';
import {competitionGate,matchMmbelwa,roundKey,indexFixtures} from './strict-match.mjs';
import {buildTeamRegistry} from './team-registry.mjs';
import {parseMmbelwaDate,parseMmbelwaTime,parseMmbelwaVenue,planMmbelwaChanges} from './plan-changes.mjs';
import {planMmbelwaWithAdvancement} from './plan-advancement.mjs';
import {planProtectedSync} from './protected-sync.mjs';
import {buildPlayerRegistry,planClubPlayers} from './club-players-alerts.mjs';
import {runIntegratedPreview} from './integrated-preview.mjs';

const CHI='nrfa-chizumulu-united';
const safe={mode:'dry_run',writeAllowed:false,dispatchAllowed:false,requiresSchemaVerification:true,verificationComplete:false};
const type=v=>v===null?'null':Array.isArray(v)?'array':typeof v==='number'?(Number.isInteger(v)?'integer':'number'):typeof v;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const present=v=>v!==null&&v!==undefined&&v!=='';
const integer=v=>Number.isSafeInteger(v)&&v>=0;
const timestamp=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const final=v=>['finished','full_time','ended'].includes(v);
const normalized=v=>typeof v==='string'?v.normalize('NFKC').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim():'';
const cupNamed=v=>/\bmmbelwa cup\b/.test(normalized(v));
const sha=v=>createHash('sha256').update(v).digest('hex');
const label=v=>typeof v==='string'&&v.length<=120&&!/[\u0000-\u001f\u007f<>]/.test(v)?v:null;
const inc=(m,k)=>m.set(k,(m.get(k)??0)+1);
const counts=m=>Object.fromEntries([...m].sort(([a],[b])=>a.localeCompare(b)));
const own=(v,k)=>object(v)&&Object.hasOwn(v,k);
const safeKey=k=>/^[a-zA-Z_][a-zA-Z0-9_-]{0,79}$/.test(k)?k:'[other-key]';
// Type/path inventory, not a raw API archive. No values, raw text, URLs,
// player names or arbitrary nested keys are exported as part of this inventory.
function inventory(values){
 const paths=new Map();let visited=0,truncated=false;
 function walk(v,path,depth){
  if(++visited>150000||depth>14||paths.size>=1500&&!paths.has(path)){truncated=true;return;}
  const types=paths.get(path)??new Map();inc(types,type(v));paths.set(path,types);
  if(Array.isArray(v)){for(const x of v){if(visited>150000)break;walk(x,path+'[]',depth+1);}}
  else if(object(v)){for(const [k,x] of Object.entries(v)){if(visited>150000)break;walk(x,path+'.'+safeKey(k),depth+1);}}
 }
 for(const v of values)walk(v,'$',0);
 return {paths:[...paths].sort(([a],[b])=>a.localeCompare(b)).map(([path,types])=>({path,types:counts(types)})),truncated};
}
function fieldStats(rows,spec){
 return Object.entries(spec).map(([field,{expected,check}])=>{
  const types=new Map();let missing=0,empty=0,compatible=0,incompatible=0;
  for(const row of rows){
   if(!own(row,field)){missing++;continue;}
   const v=row[field];inc(types,type(v));
   if(!present(v)){empty++;continue;}
   if(check(v,row))compatible++;else incompatible++;
  }
  return {field,expected,samples:rows.length,types:counts(types),missing,empty,compatible,incompatible,
   status:!rows.length?'no_relevant_sample':!compatible&&!incompatible?'not_observed':incompatible?'incompatible_observed':'compatible_samples_observed'};
 });
}
const rule=(expected,check)=>({expected,check});
const strings=rule('nonempty string',v=>typeof v==='string'&&!!v.trim());
const optionalNumber=rule('nonnegative safe integer',integer);
const array=rule('array',Array.isArray);
const obj=rule('object',object);
function reasonSummary(rows=[]){
 const m=new Map();
 for(const r of rows)inc(m,typeof r?.reason==='string'&&/^[a-z0-9_]+$/.test(r.reason)?r.reason:'unclassified_reason');
 return counts(m);
}
function heldRows(rows=[]){
 // Only stable internal IDs, source coordinates and engine-defined reasons.
 return rows.map(r=>({reason:/^[a-z0-9_]+$/.test(r?.reason??'')?r.reason:'unclassified_reason',
  ...( /^mmbelwa-[a-z0-9-]+$/.test(r?.fixtureId??r?.to??'')?{fixtureId:r.fixtureId??r.to}:{}),
  ...(Number.isSafeInteger(r?.index)?{index:r.index}:{}),
  ...(typeof r?.source==='string'&&/^\d{1,20}$/.test(r.source)?{source:r.source}:{}),
  ...(Array.isArray(r?.sources)?{sources:r.sources.map(s=>({source:/^\d{1,20}$/.test(s?.source??'')?s.source:null,index:Number.isSafeInteger(s?.index)?s.index:null}))}:{})}));
}
function stage(fn,project){
 try{return {execution:'executed',...project(fn())};}
 catch{return {execution:'error',reason:'engine_rejected_input'};}
}
const assessment=(n,compatible)=>n===0?'unobserved':compatible===0?'observed_not_compatible':compatible<n?'mixed_compatibility_observed':'compatible_sample_observed';
export function auditApiSchema(source,payload,{now=Date.now(),origin='captured',responseSha256=null}={}){
 if(!Number.isFinite(now))throw Error('invalid_audit_time');
 const data=readSeoData(source),cup=data.cupTournaments.find(c=>c.id==='mmbelwaCup');
 const teams=buildTeamRegistry(),players=buildPlayerRegistry(data.squadData),fixtures=indexFixtures(cup,teams);
 const report={...safe,origin,observedAt:new Date(now).toISOString(),responseSha256,sourceSha256:sha(source),
  registered:{teams:teams.byId.size,fixtures:fixtures.length,players:players.byId.size},
  limitations:['one_latest_40_snapshot_not_complete_history','compatible_samples_are_not_verified_api_contract','no_operating_state_or_publication_or_delivery_verified']};
 if(!object(payload)||!Array.isArray(payload.items)||payload.items.length>40)return {...report,status:'invalid_api_envelope',rootTypes:inventory([payload]),coverage:[],unverified:['api_envelope','all_cup_fields'],stages:{}};
 const items=payload.items,allMatches=[],candidateRows=[],candidateItems=new Set(),classifications=new Map(),gateReasons=new Map(),codes=new Map(),statuses=new Map(),rounds=new Map(),teamNames=new Map(),allCompetitionCodes=new Map(),announcementRows=[];
 const ownEvents=[],ownScorers=[],ownLineups=[],ownLineupPlayers=[],notices=[],sourceIds=new Map();
 let announcements=0,malformedItems=0,malformedMatchLists=0,clubMatches=0,clubFinals=0,clubScorerMatches=0,clubLineupMatches=0,nonClubPlayerPayloads=0;
 for(const [itemIndex,item] of items.entries()){
  if(!object(item)){malformedItems++;continue;}
  if(present(item.rawUpdateId))inc(sourceIds,String(item.rawUpdateId));
  const list=item.structured?.matches;
  if(present(item.structured?.competition?.code))inc(allCompetitionCodes,label(item.structured.competition.code)??'[invalid_code]');
  if(list!=null&&!Array.isArray(list)){malformedMatchLists++;}
  if(Array.isArray(list)&&list.length>200)return {...report,status:'invalid_api_envelope',rootTypes:inventory([payload]),coverage:[],unverified:['oversized_match_list','all_cup_fields'],stages:{}};
  if(!Array.isArray(list)||!list.length){
   const classification=classifyCompetition(item,{});inc(classifications,classification);
   if(['candidate','code_requires_review'].includes(classification)||cupNamed(item.structured?.competition?.code)||cupNamed(item.structured?.competition?.name)||cupNamed(item.latestObservation?.text)){announcements++;candidateItems.add(item);announcementRows.push({itemIndex,source:/^\d{1,20}$/.test(String(item.rawUpdateId??''))?String(item.rawUpdateId):null,classification,competitionCode:label(item.structured?.competition?.code),reason:'announcement_requires_review'});}
   continue;
  }
  for(const [index,m] of list.entries()){
   if(!object(m)){inc(classifications,'invalid_match');continue;}
   allMatches.push(m);
   if(present(m.competitionCode))inc(allCompetitionCodes,label(m.competitionCode)??'[invalid_code]');
   const classification=classifyCompetition(item,m);inc(classifications,classification);
   const gate=competitionGate(item,m);
   // Broad observation is NOT permission to write: include unknown code and
   // conflicting rows bearing explicit cup evidence so drift is visible.
   const relevant=!gate||['candidate','code_requires_review'].includes(classification)||[item.structured?.competition?.code,item.structured?.competition?.name,item.latestObservation?.text,m.competitionCode,m.competition].some(cupNamed);
   if(!relevant)continue;
   candidateItems.add(item);
   const h=teams.resolve(m.homeTeam),a=teams.resolve(m.awayTeam),club=[h?.id,a?.id].includes(CHI);
   inc(gateReasons,gate??'provisional_gate_accepted');
   for(const v of [item.structured?.competition?.code,m.competitionCode])if(present(v))inc(codes,label(v)??'[invalid_code]');
   if(present(m.status))inc(statuses,label(m.status)??'[invalid_status]');
   if(present(m.roundText))inc(rounds,label(m.roundText)??'[invalid_round]');
   for(const [name,t] of [[m.homeTeam,h],[m.awayTeam,a]]){
    if(!present(name))continue;
    const k=label(name)??'[invalid_team_name]',key=JSON.stringify([k,t?.id??null]);inc(teamNames,key);
   }
   const date=parseMmbelwaDate(m.dateText,cup.year),time=parseMmbelwaTime(m.timeText),venue=parseMmbelwaVenue(m.venue),round=roundKey(m.roundText);
   const hits=round&&h&&a&&h.id!==a.id?fixtures.filter(f=>f.round===round&&((f.homeId===h.id&&f.awayId===a.id)||(f.homeId===a.id&&f.awayId===h.id))):[];
   const row={itemIndex,index,source:/^\d{1,20}$/.test(String(item.rawUpdateId??''))?String(item.rawUpdateId):null,
    classification,gate:gate??'provisional_gate_accepted',homeId:h?.id??null,awayId:a?.id??null,round,
    fixtureIds:hits.map(f=>f.id),provisionalFixture:hits.some(f=>f.provisional),club,dateCompatible:!!date,timeCompatible:!!time,venueCompatible:!!venue,
    finalStatus:final(m.status),scoreCompatible:integer(m.homeScore)&&integer(m.awayScore),
    penaltiesCompatible:typeof m.pso==='string'&&/^\d+\s*:\s*\d+$/.test(m.pso)&&m.pso.split(':').map(Number).every(integer)&&Number(m.pso.split(':')[0])!==Number(m.pso.split(':')[1])&&integer(m.homeScore)&&m.homeScore===m.awayScore,
    sourceTimestampCompatible:timestamp(item.sourceTimestamp),sourceFresh:timestamp(item.sourceTimestamp)&&Date.parse(item.sourceTimestamp)<=now&&now-Date.parse(item.sourceTimestamp)<=7*86400000};
   candidateRows.push({m,item,row});
   if(club){
    clubMatches++;if(row.finalStatus)clubFinals++;
    const events=Array.isArray(m.events)?m.events.filter(e=>object(e)&&teams.resolve(e.team)?.id===CHI):[];
    ownEvents.push(...events);
    let hasScorer=false;
    for(const e of events){
     if(!/^(goal|penalty|own.goal)$/i.test(e.type??'')||/shoot.?out|pso/i.test(String(e.phase??'')))continue;
     for(const p of Array.isArray(e.players)?e.players:[])if(object(p)&&/^(scorer|goalscorer)$/i.test(p.role??'')){ownScorers.push(p);hasScorer=true;}
    }
    if(hasScorer)clubScorerMatches++;
    const lineups=Array.isArray(m.lineups)?m.lineups.filter(l=>object(l)&&teams.resolve(l.team)?.id===CHI):[];
    if(lineups.length)clubLineupMatches++;
    ownLineups.push(...lineups);
    for(const l of lineups)for(const p of [...(Array.isArray(l.starters)?l.starters:[]),...(Array.isArray(l.bench)?l.bench:[])])if(object(p))ownLineupPlayers.push(p);
   }else if(Array.isArray(m.events)&&m.events.length||Array.isArray(m.lineups)&&m.lineups.length)nonClubPlayerPayloads++;
  }
 }
 for(const i of candidateItems)for(const f of Array.isArray(i.structured?.facts)?i.structured.facts:[])if(f?.type==='notice'&&f.data?.notice_type==='schedule_change')notices.push(f.data);
 const rows=candidateRows.map(x=>x.row),matches=candidateRows.map(x=>x.m),posts=[...candidateItems],finals=candidateRows.filter(x=>x.row.finalStatus);
 const codeRows=candidateRows.filter(({item,m})=>present(item.structured?.competition?.code)||present(m.competitionCode));
 const coverage=[
  ['cup_match',rows.length,rows.filter(r=>r.gate==='provisional_gate_accepted').length],
  ['competition_code',codeRows.length,codeRows.filter(x=>x.row.gate==='provisional_gate_accepted').length],
  ['source_timestamp',candidateRows.filter(x=>present(x.item.sourceTimestamp)).length,rows.filter(r=>r.sourceFresh).length],
  ['team_pair',matches.filter(m=>present(m.homeTeam)||present(m.awayTeam)).length,rows.filter(r=>r.homeId&&r.awayId&&r.homeId!==r.awayId).length],
  ['round_fixture',rows.filter((r,i)=>present(matches[i].roundText)).length,rows.filter(r=>r.fixtureIds.length===1&&!r.provisionalFixture).length],
  ['date',matches.filter(m=>present(m.dateText)).length,rows.filter(r=>r.dateCompatible).length],
  ['time',matches.filter(m=>present(m.timeText)).length,rows.filter(r=>r.timeCompatible).length],
  ['venue',matches.filter(m=>present(m.venue)).length,rows.filter(r=>r.venueCompatible).length],
  ['final_score',finals.length,finals.filter(x=>x.row.scoreCompatible).length],
  ['shootout',matches.filter(m=>present(m.pso)).length,rows.filter(r=>r.penaltiesCompatible).length],
  ['club_scorer',ownScorers.length,ownScorers.filter(p=>players.resolve(p)).length],
  ['club_lineup',ownLineups.length,ownLineups.filter(l=>Array.isArray(l.starters)&&l.starters.length===11&&Array.isArray(l.bench)&&l.bench.length<=12&&[...l.starters,...l.bench].every(p=>players.resolve(p))&&new Set([...l.starters,...l.bench].map(p=>players.resolve(p)?.id)).size===l.starters.length+l.bench.length).length],
  ['schedule_notice',notices.length,notices.filter(n=>typeof n.subject==='string'&&present(n.old_value)&&present(n.new_value)).length]
 ].map(([field,samples,compatible])=>({field,samples,compatible,status:assessment(samples,compatible)}));
 const normalizedItems=items.map(i=>!Array.isArray(i?.structured?.matches)?i:{...i,structured:{...i.structured,matches:i.structured.matches.map(m=>!object(m)?m:{...m,dateText:parseMmbelwaDate(m.dateText,cup.year)??m.dateText,timeText:parseMmbelwaTime(m.timeText)??m.timeText,venue:parseMmbelwaVenue(m.venue)??m.venue})}});
 const stages={
  strict:stage(()=>matchMmbelwa(normalizedItems,cup),p=>({matched:p.matched.length,duplicates:p.duplicates,held:heldRows(p.held),reasons:reasonSummary(p.held)})),
  changes:stage(()=>planMmbelwaChanges(items,cup,{now}),p=>({proposals:p.proposals.length,unchanged:p.unchanged.length,held:heldRows(p.held),reasons:reasonSummary(p.held)})),
  advancement:stage(()=>planMmbelwaWithAdvancement(items,cup,{now}),p=>({blocked:p.blocked,proposals:p.advancement.proposals.length,held:heldRows(p.advancement.held),reasons:reasonSummary(p.advancement.held)})),
  protected:stage(()=>planProtectedSync(source,items,{now}),p=>({decision:p.decision,reason:p.reason??null,patches:p.transaction?.patches.length??0,held:heldRows(p.held),reasons:reasonSummary(p.held)})),
  players:stage(()=>planClubPlayers(source,items,{now}),p=>({proposals:p.proposals.length,scorerProposals:p.proposals.filter(x=>x.kind==='scorers').length,lineupProposals:p.proposals.filter(x=>x.kind==='lineup').length,excludedNonClubFixtures:p.excludedNonClubFixtures,held:heldRows(p.held),reasons:reasonSummary(p.held)})),
  integrated:stage(()=>{
   const first=runIntegratedPreview(source,items,{bootstrap:true,publishedVerified:false,now});
   const second=runIntegratedPreview(source,items,{state:JSON.parse(JSON.stringify(first.nextState)),publishedVerified:false,now:now+1});
   return {first,second};
  },({first,second})=>({decision:first.report.resultDecision,queueDecision:first.report.queueDecision,playerCandidates:first.report.playerCandidates.length,alertCandidates:first.report.alertCandidates.length,alertDecision:first.report.alertDecision,held:heldRows(first.report.playerHeld),reasons:reasonSummary(first.report.playerHeld),
   replay:{scope:'same_snapshot_in_memory_serialized_not_real_artifact',firstSequence:first.nextState.sequence,secondSequence:second.nextState.sequence,secondDecision:second.report.resultDecision,secondPlayerCandidates:second.report.playerCandidates.length,secondAlertCandidates:second.report.alertCandidates.length,ledgerRecordsBefore:first.nextState.ledger.records.length,ledgerRecordsAfter:second.nextState.ledger.records.length}}))
 };
 const executed=Object.values(stages).every(s=>s.execution==='executed');
 const status=!rows.length?'no_cup_match_data':!executed?'engine_comparison_error':!rows.some(r=>r.gate==='provisional_gate_accepted')?'cup_evidence_requires_review':'partial_observation';
 return {...report,status,summary:{items:items.length,allMatches:allMatches.length,cupEvidenceRows:rows.length,cupAnnouncements:announcements,malformedItems,malformedMatchLists,clubMatches,clubFinals,clubScorerMatches,clubLineupMatches,nonClubPlayerPayloadsExcluded:nonClubPlayerPayloads,duplicateSourceIds:[...sourceIds.values()].filter(n=>n>1).length},
  classifications:counts(classifications),gateReasons:counts(gateReasons),competitionCodes:counts(codes),allCompetitionCodes:counts(allCompetitionCodes),announcements:announcementRows,statuses:counts(statuses),roundLabels:counts(rounds),
  teamNames:[...teamNames].map(([k,count])=>{const [name,internalId]=JSON.parse(k);return {name,internalId,count};}),rows,
  inventory:{global:inventory([payload]),cupMatches:inventory(matches),clubEvents:inventory(ownEvents),clubScorers:inventory(ownScorers),clubLineups:inventory(ownLineups),clubLineupPlayers:inventory(ownLineupPlayers)},
  fields:{posts:fieldStats(posts,{rawUpdateId:rule('nonempty string or safe integer',v=>typeof v==='string'&&!!v.trim()||integer(v)),sourceTimestamp:rule('ISO timestamp with zone',timestamp),structured:obj,latestObservation:obj}),
   competition:fieldStats(posts.map(i=>i.structured?.competition),{code:strings,name:strings,conflict:rule('boolean',v=>typeof v==='boolean')}),
   structured:fieldStats(posts.map(i=>i.structured),{matches:array,facts:array,competition:obj}),
   matches:fieldStats(matches,{competitionCode:strings,competition:strings,homeTeam:rule('registered team name',v=>!!teams.resolve(v)),awayTeam:rule('registered team name',v=>!!teams.resolve(v)),roundText:rule('registered round',v=>!!roundKey(v)),dateText:rule('December 5–31 season date',v=>!!parseMmbelwaDate(v,cup.year)),timeText:rule('parseable CAT clock time',v=>!!parseMmbelwaTime(v)),venue:rule('valid venue text',v=>!!parseMmbelwaVenue(v)),status:rule('scheduled or accepted final status',v=>v==='scheduled'||final(v)),homeScore:optionalNumber,awayScore:optionalNumber,pso:rule('non-tied penalty score string with tied regulation score',(v,m)=>typeof v==='string'&&/^\d+\s*:\s*\d+$/.test(v)&&v.split(':').map(Number).every(integer)&&Number(v.split(':')[0])!==Number(v.split(':')[1])&&integer(m.homeScore)&&m.homeScore===m.awayScore),events:array,lineups:array}),
   clubEvents:fieldStats(ownEvents,{type:strings,team:rule('Chizumulu team identity',v=>teams.resolve(v)?.id===CHI),minuteText:rule('string or integer minute',v=>typeof v==='string'||integer(v)),phase:strings,players:array}),
   clubScorers:fieldStats(ownScorers,{name:rule('registered player name with corroborating fields',(v,p)=>!!players.resolve(p)),role:strings,number:optionalNumber,count:rule('positive safe integer',v=>integer(v)&&v>0),internalPlayerId:strings}),
   clubLineups:fieldStats(ownLineups,{team:strings,starters:rule('11 players',v=>Array.isArray(v)&&v.length===11),bench:rule('0–12 players',v=>Array.isArray(v)&&v.length<=12),formation:strings,captain:obj}),
   clubLineupPlayers:fieldStats(ownLineupPlayers,{name:rule('registered player with corroborating fields',(v,p)=>!!players.resolve(p)),number:optionalNumber,internalPlayerId:strings}),
   notices:fieldStats(notices,{subject:strings,field:strings,old_value:strings,new_value:strings})},
  coverage,unverified:coverage.map(x=>x.field),missingEvidence:coverage.filter(x=>!x.samples||!x.compatible).map(x=>x.field),incompatibleEvidence:coverage.filter(x=>x.samples>x.compatible).map(x=>x.field),stages};
}

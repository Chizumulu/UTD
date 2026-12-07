import {createHash} from 'node:crypto';
import {competitionGate} from './competition-gate.mjs';
import {classifyCompetition} from './discover.mjs';
import {runIntegratedPreview} from './integrated-preview.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';

const safe={mode:'dry_run',writeAllowed:false,dispatchAllowed:false,verificationComplete:false,requiresSchemaVerification:true,productionRecoveryVerified:false};
const sha=v=>createHash('sha256').update(v).digest('hex');
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const validId=v=>Number.isSafeInteger(v)&&v>=0||typeof v==='string'&&/^[0-9]{1,20}$/.test(v);
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const HEAD=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const MAX_AGE=7*86400000;
const MAX_HISTORY=400;
const STOP_OK=new Set(['page_limit','cursor_end']);
const cupNamed=v=>typeof v==='string'&&/\bmmbelwa cup\b/.test(v.normalize('NFKC').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim());
const cupEvidence=(i,m={})=>['candidate','code_requires_review'].includes(classifyCompetition(i,m))||[i?.structured?.competition?.code,i?.structured?.competition?.name,i?.latestObservation?.text,m?.competitionCode,m?.competition].some(cupNamed);
function canonical(v){
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 if(obj(v))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
 return JSON.stringify(v);
}
const digest=v=>sha(canonical(v));
function fail(reason){throw Error(reason);}
function context(c){
 if(!obj(c)||!HEAD(c.headSha)||!HEAD(c.checkoutSha)||!/^\d+$/.test(String(c.runId??''))||c.attempt!==1||!Number.isSafeInteger(c.pr)||c.pr<1)fail('invalid_pilot_context');
 return {headSha:c.headSha,checkoutSha:c.checkoutSha,runId:String(c.runId),attempt:c.attempt,pr:c.pr};
}
function envelope(body){return {...body,checksum:digest(body)};}
export function validateArtifactMetadata(metadata,expected,{now=Date.now()}={}){
 if(!obj(metadata))fail('artifact_missing');
 if(!Number.isFinite(now)||!obj(expected)||!validId(expected.id)||typeof expected.name!=='string'||!validId(expected.runId))fail('invalid_artifact_expectation');
 if(String(metadata.id)!==String(expected.id)||metadata.name!==expected.name||String(metadata.workflow_run?.id??'')!==String(expected.runId))fail('artifact_identity_mismatch');
 if(metadata.expired===true||!stamp(metadata.expires_at)||Date.parse(metadata.expires_at)<=now)fail('artifact_expired');
 if(metadata.expired!==false||!Number.isSafeInteger(metadata.size_in_bytes)||metadata.size_in_bytes<1||metadata.size_in_bytes>8*1024*1024)fail('artifact_metadata_invalid');
 // The producer's artifact ID and current-run listing are required. Head SHA
 // is independently bound in the checksummed state to the exact PR checkout.
 if(metadata.workflow_run?.head_sha!==expected.headSha)fail('artifact_head_mismatch');
 if(expected.digest&&metadata.digest!==expected.digest)fail('artifact_digest_mismatch');
 return true;
}
export function selectArtifact(list,expected,options){
 if(!Array.isArray(list))fail('artifact_list_invalid');
 const matches=list.filter(a=>String(a?.id)===String(expected.id));
 if(matches.length!==1)fail(matches.length?'artifact_ambiguous':'artifact_missing');
 if(list.filter(a=>a?.name===expected.name).length!==1)fail('artifact_name_ambiguous');
 validateArtifactMetadata(matches[0],expected,options);return matches[0];
}
// Preserve original source/match indexes. The existing integrated engine
// accepts at most 40 posts, so filter strictly before calling it. Never
// truncate relevant posts or split a conflicting fixture across batches.
export function preparePilotInput(collection){
 if(!obj(collection)||!Array.isArray(collection.pages)||collection.pages.length<1||collection.pages.length>5||!STOP_OK.has(collection.stop))fail('incomplete_or_unsafe_pagination');
 if(!Array.isArray(collection.conflictingIds)||collection.conflictingIds.length)fail('cross_page_source_conflict');
 const seen=new Map(),items=[];let duplicates=0,allMatches=0,acceptedRows=0,excludedRows=0,postCount=0,announcements=0,unverifiedCupRows=0;
 for(const [index,p] of collection.pages.entries()){
  if(p.number!==index+1||p.repeated||!Array.isArray(p.items)||p.items.length>40||!hex(p.responseSha256)||p.missingIds!==0)fail('invalid_page_identity');
  for(const i of p.items){
   postCount++;
   if(!obj(i)||!validId(i.rawUpdateId))fail('invalid_source_id');
   const id=String(i.rawUpdateId),hash=digest(i);
   const prior=seen.get(id);
   if(prior){
    if(prior.hash!==hash)fail('cross_page_source_conflict');
    duplicates++;continue;
   }
   const matches=i.structured?.matches;
   if(matches!=null&&(!Array.isArray(matches)||matches.length>200))fail('invalid_match_list');
   let eligible=false,relevant=false;
   if(!(matches??[]).length&&cupEvidence(i)){relevant=true;announcements++;}
   for(const m of matches??[]){
    allMatches++;
    if(obj(m)&&!competitionGate(i,m)){eligible=true;relevant=true;acceptedRows++;}
    else{excludedRows++;if(obj(m)&&cupEvidence(i,m)){relevant=true;unverifiedCupRows++;}}
   }
   seen.set(id,{id,hash,relevant});
   if(eligible)items.push(i);
  }
 }
 if(items.length>40)fail('relevant_post_limit_exceeded');
 return {items,observed:[...seen.values()].sort((a,b)=>a.id.localeCompare(b.id)),stats:{pages:collection.pages.length,postCount,uniqueSourceIds:seen.size,duplicates,allMatches,acceptedRows,excludedRows,announcements,unverifiedCupRows,relevantPosts:items.length,stop:collection.stop,responseHashes:collection.pages.map(p=>p.responseSha256)}};
}
function validateHistory(rows){
 if(!Array.isArray(rows)||rows.length>MAX_HISTORY||rows.some(r=>!obj(r)||!validId(r.id)||typeof r.id!=='string'||!hex(r.hash)||typeof r.relevant!=='boolean')||new Set(rows.map(r=>r.id)).size!==rows.length)fail('invalid_pilot_history');
}
export function restorePilotState(raw,source,c,{lane='live',now=Date.now()}={}){
 if(!obj(raw))fail('state_missing');
 const {checksum,...body}=raw;
 if(!hex(checksum)||digest(body)!==checksum)fail('state_checksum_invalid');
 const ctx=context(c);
 if(raw.version!==1||raw.lane!==lane||digest(raw.context)!==digest(ctx)||raw.sourceSha256!==sha(source))fail('state_context_mismatch');
 if(!Number.isFinite(now)||!Number.isFinite(raw.createdAt)||now<=raw.createdAt||now-raw.createdAt>MAX_AGE)fail('state_expired_or_stale');
 const cup=readSeoData(source).cupTournaments.find(x=>x.id==='mmbelwaCup');
 if(!cup||raw.year!==cup.year||raw.state?.sequence!==1||raw.state?.observedAt!==raw.createdAt||raw.state?.alertState!==null)fail('state_season_or_sequence_invalid');
 validateHistory(raw.history);
 return structuredClone(raw);
}
export function executePilot(source,collection,c,{prior=null,bootstrap=false,lane='live',now=Date.now()}={}){
 const ctx=context(c);
 if(!['live','synthetic'].includes(lane)||!Number.isFinite(now))fail('invalid_pilot_input');
 if(bootstrap&&prior!==null)fail('bootstrap_with_existing_history');
 if(!bootstrap&&prior===null)fail('state_missing');
 const old=bootstrap?null:restorePilotState(prior,source,ctx,{lane,now});
 const prepared=preparePilotInput(collection);
 const history=new Map((old?.history??[]).map(r=>[r.id,r]));
 let repeated=0,revisions=0;
 for(const row of prepared.observed){
  const previous=history.get(row.id);
  if(previous){
   if(previous.hash!==row.hash){if(previous.relevant||row.relevant)fail('cross_round_cup_source_revision');revisions++;}
   else repeated++;
  }
  history.set(row.id,{...row,relevant:row.relevant||previous?.relevant===true});
 }
 if(history.size>MAX_HISTORY)fail('history_limit');
 const engine=runIntegratedPreview(source,prepared.items,{bootstrap:!old,...(old?{state:old.state}:{}),publishedVerified:false,now});
 if(engine.writeAllowed!==false||engine.dispatchAllowed!==false||engine.report.alertCandidates.length||engine.nextState.alertState!==null)fail('unsafe_engine_result');
 const state=envelope({version:1,lane,context:ctx,year:engine.nextState.year,sourceSha256:sha(source),createdAt:now,state:engine.nextState,history:[...history.values()].sort((a,b)=>a.id.localeCompare(b.id))});
 const reasons={};
 for(const h of engine.report.playerHeld??[]){const key=/^[a-z0-9_]+$/.test(h.reason??'')?h.reason:'unknown';reasons[key]=(reasons[key]??0)+1;}
 const report={...safe,lane,sequence:engine.nextState.sequence,restored:!!old,previousSequence:old?.state.sequence??null,previousChecksum:old?.checksum??null,stateChecksum:state.checksum,
  ...prepared.stats,requests:collection.attempts,totalBytes:collection.totalBytes,identicalSourcesAcrossRounds:repeated,nonCupSourceRevisions:revisions,historyCount:history.size,
  resultDecision:engine.report.resultDecision,resultReason:engine.report.resultReason,queueDecision:engine.report.queueDecision,queueReason:engine.report.queueReason,
  transactionId:engine.report.transaction?.id??null,ledgerRecords:engine.nextState.ledger.records.length,ledgerStates:engine.nextState.ledger.records.map(x=>({id:x.id,state:x.state})),
  playerCandidates:engine.report.playerCandidates.length,playerHoldReasons:reasons,alertCandidates:engine.report.alertCandidates.length,alertDecision:engine.report.alertDecision};
 return {state,report};
}
// A deterministic non-empty control independent of live data. All edits
// are to a local string; never write data.js or use synthetic data as live.
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
export function syntheticPilotFixture(source){
 source=unplayedMmbelwaSource(source);
 const id='mmbelwa-r1-14',start=source.indexOf('"id":"'+id+'"')-1,end=source.indexOf('}',start)+1;
 if(start<0||source[start]!=='{')fail('synthetic_fixture_missing');
 const fixture=JSON.parse(source.slice(start,end));
 const edited=source.slice(0,start)+JSON.stringify({...fixture,date:'2026-12-05',time:'15:00'})+source.slice(end);
 const item={rawUpdateId:900000001,sourceTimestamp:'2026-12-05T15:00:00Z',latestObservation:{text:"NRFA M'mbelwa Cup"},structured:{competition:{code:'mmbelwa_cup'},matches:[{homeTeam:'Chizumulu United FC',awayTeam:'Chintheche United FC',roundText:'Round 1',dateText:'2026-12-05',status:'finished',homeScore:2,awayScore:0}]}};
 const collection={pages:[{number:1,items:[item],responseSha256:digest([item]),missingIds:0,repeated:false}],stop:'cursor_end',conflictingIds:[],attempts:0,totalBytes:0};
 return {source:edited,collection,now:Date.parse('2026-12-05T16:00:00Z')};
}

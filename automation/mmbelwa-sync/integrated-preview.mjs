import {createHash} from 'node:crypto';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {planProtectedSync,emptyLedger,validateQueueCandidate} from './protected-sync.mjs';
import {planClubPlayers,planClubAlerts} from './club-players-alerts.mjs';
import {competitionGate} from './competition-gate.mjs';

const CUP='mmbelwaCup';
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const safe={mode:'dry_run',writeAllowed:false,dispatchAllowed:false,requiresSchemaVerification:true};
function seal(s){const {checksum,...value}=s;return {...value,checksum:digest(value)};}
export function initialPreviewState(year){return seal({version:1,cupId:CUP,year,sequence:0,ledger:emptyLedger(year),alertState:null,playerCandidates:[],observedAt:null});}
function readState(state,year,bootstrap){
 if(!state){if(!bootstrap)throw Error('preview_state_required');return initialPreviewState(year);}
 if(bootstrap)throw Error('bootstrap_with_existing_state');
 const s=structuredClone(state);
 if(s.version!==1||s.cupId!==CUP||s.year!==year||!Number.isSafeInteger(s.sequence)||s.sequence<0||
  !s.ledger||!Array.isArray(s.playerCandidates)||s.playerCandidates.some(p=>!/^mmbelwa-[a-z0-9-]+$/.test(p.fixtureId)||!['scorers','lineup'].includes(p.kind)||!/^[a-f0-9]{64}$/.test(p.id))||
  new Set(s.playerCandidates.map(p=>p.fixtureId+':'+p.kind)).size!==s.playerCandidates.length||
  s.checksum!==seal(s).checksum)throw Error('preview_state_invalid');
 return s;
}
export function filterCupItems(items){
 if(!Array.isArray(items)||items.length>40)throw Error('invalid_api_items');
 // Keep original per-post match indexes and duplicate raw source identities.
 // Strict downstream matching rejects foreign rows independently.
 let excluded=0,accepted=0;
 const candidateIds=new Set();
 for(const item of items){
  const rows=item?.structured?.matches;
  if(rows==null)continue;
  if(!Array.isArray(rows)||rows.length>200)throw Error('invalid_api_matches');
  const matches=rows.map(m=>{
   if(!m||typeof m!=='object'||competitionGate(item,m)){excluded++;return null;}
   accepted++;return m;
  });
  if(matches.some(Boolean)){
   // Keep original source IDs and all original rows, allowing the downstream
   // strict matcher to independently reject non-cup rows; no reindexing.
   candidateIds.add(String(item?.rawUpdateId??''));
  }
 }
 return {filtered:items.filter(item=>candidateIds.has(String(item?.rawUpdateId??''))),accepted,excluded};
}
export function runIntegratedPreview(source,items,{state,bootstrap=false,publishedVerified=false,now=Date.now()}={}){
 if(!Number.isFinite(now))throw Error('invalid_observation_time');
 const data=readSeoData(source),cup=data.cupTournaments.find(c=>c.id===CUP);
 if(!cup)throw Error('missing_cup');
 const prior=readState(state,cup.year,bootstrap);
 if(prior.observedAt!=null&&(!Number.isFinite(prior.observedAt)||now<=prior.observedAt))throw Error('stale_observation');
 const scope=filterCupItems(items);
 const protectedPlan=planProtectedSync(source,scope.filtered,{ledger:prior.ledger,now});
 const nextLedger=protectedPlan.nextLedger;
 let queuePreview=null;
 const pending=nextLedger.records.find(t=>['pending','retry_wait'].includes(t.state));
 if(pending)queuePreview=validateQueueCandidate(source,nextLedger,pending.id,{now});
 const playerPlan=planClubPlayers(source,scope.filtered,{now});
 const held=[],playerCandidates=[],newKeys=[...prior.playerCandidates];
 const unresolved=nextLedger.records.some(t=>['pending','retry_wait','conflict','exhausted'].includes(t.state));
 for(const p of playerPlan.proposals){
  if(protectedPlan.decision==='held'||unresolved){held.push({fixtureId:p.fixtureId,kind:p.kind,reason:'unresolved_result_transaction'});continue;}
  const old=newKeys.find(x=>x.fixtureId===p.fixtureId&&x.kind===p.kind);
  if(old){held.push({fixtureId:p.fixtureId,kind:p.kind,reason:old.id===p.id?'duplicate_player_candidate':'changed_player_candidate_requires_review'});continue;}
  newKeys.push({fixtureId:p.fixtureId,kind:p.kind,id:p.id});
  playerCandidates.push(p);
 }
 // Never use speculative preview as the published snapshot. CI must first
 // verify the exact checked-out commit against Pages deployment metadata.
 const alerts=publishedVerified?planClubAlerts(source,{state:prior.alertState??undefined,observedAt:now,now}):null;
 const nextState=seal({version:1,cupId:CUP,year:cup.year,sequence:prior.sequence+1,
  ledger:queuePreview?.nextLedger??nextLedger,alertState:alerts?.nextState??prior.alertState,
  playerCandidates:newKeys,observedAt:now});
 return {...safe,nextState,report:{...safe,sequence:nextState.sequence,accepted:scope.accepted,excluded:scope.excluded,
  resultDecision:protectedPlan.decision,resultReason:protectedPlan.reason??null,transaction:protectedPlan.transaction??null,
  queueDecision:queuePreview?.decision??null,queueReason:queuePreview?.reason??null,
  playerCandidates,playerHeld:[...playerPlan.held,...held],alertCandidates:alerts?.candidates??[],
  alertDecision:alerts?.decision??'published_commit_not_verified'}};
}

import {permitsRecoveryField} from '../cup-sync/delayed-fixture-recovery.mjs';
import {createHash} from 'node:crypto';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {planMmbelwaWithAdvancement} from './plan-advancement.mjs';

// Serializable, year-specific ledger. Persistence is the caller's future
// responsibility: no KV, filesystem, network writer or publication adapter.
export const QUEUE_POLICY=Object.freeze({group:'approved-scorer-proposals-main',queue:'max',checkoutAfterLock:true,forcePush:false,autoMergeRecovery:false,writeEnabled:false});
const VERSION=1, MAX_ATTEMPTS=3, MAX_AGE=7*86400000;
const hash=s=>createHash('sha256').update(s).digest('hex');
function canonical(v){
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 if(v!==null&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
 return JSON.stringify(v??null);
}
const digest=v=>hash(canonical(v));
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const present=v=>v!==null&&v!==undefined&&v!=='';
const fixtureMap=c=>new Map(c.rounds.flatMap(r=>r.matches).map(f=>[f.id,f]));
const cupOf=s=>readSeoData(s).cupTournaments.find(c=>c.id==='mmbelwaCup');
const RESULT_FIELDS=new Set(['date','time','venueEn','homeScore','awayScore','pso','postponed','status','resultType']);
const ADV_FIELDS=new Set(['home','away','homeKo','awayKo']);
const timestamp=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s)?Date.parse(s):NaN;
const envelope=(ledger,extra={})=>({mode:'dry_run',writeAllowed:false,requiresSchemaVerification:true,queuePolicy:QUEUE_POLICY,nextLedger:ledger,...extra});
const validId=s=>typeof s==='string'&&/^mmbelwa-[a-z0-9-]+$/.test(s);
export function emptyLedger(year=2026){return {version:VERSION,cupId:'mmbelwaCup',year,records:[]};}
function txIdentity(t){return digest({baseSource:t.baseSource,baseCup:t.baseCup,targetCup:t.targetCup,patches:t.patches});}
function payloadSeal(t){return digest({id:t.id,baseSource:t.baseSource,baseCup:t.baseCup,targetCup:t.targetCup,patches:t.patches,evidence:t.evidence,createdAt:t.createdAt});}
function checkedLedger(input,year){
 const l=structuredClone(input??emptyLedger(year));
 if(l.version!==VERSION||l.cupId!=='mmbelwaCup'||l.year!==year||!Array.isArray(l.records))throw Error('Invalid ledger schema or season');
 const ids=new Set();
 for(const t of l.records){
  if(!hex(t.id)||ids.has(t.id)||!hex(t.baseSource)||!hex(t.baseCup)||!hex(t.targetCup)||!Array.isArray(t.patches)||!t.patches.length||!Array.isArray(t.evidence)||
   !['pending','retry_wait','observed_target','conflict','exhausted'].includes(t.state)||!Number.isSafeInteger(t.attempts)||t.attempts<0||t.attempts>MAX_ATTEMPTS||
   !Number.isFinite(t.createdAt)||!Number.isFinite(t.retryAt)||!Number.isFinite(t.updatedAt))throw Error('Invalid ledger record');
  if(t.id!==txIdentity(t)||t.seal!==payloadSeal(t))throw Error('Ledger transaction integrity mismatch');
  for(const p of t.patches)if(!validId(p.fixtureId)||!p.before||!p.changes||!Object.keys(p.changes).length||
   Object.keys(p.changes).some(k=>!RESULT_FIELDS.has(k)&&!ADV_FIELDS.has(k)||!Object.hasOwn(p.before,k)))throw Error('Invalid ledger patch');
  for(const e of t.evidence)if(!validId(e.fixtureId)||typeof e.source!=='string'||!e.source||(e.index!==undefined&&(!Number.isSafeInteger(e.index)||e.index<0))||!Number.isFinite(e.published)||!hex(e.digest))throw Error('Invalid ledger evidence');
  ids.add(t.id);
 }
 return l;
}
function reconcile(l,source,cup,now){
 const base=hash(source),current=digest(cup);
 for(const t of l.records){
  if(!['pending','retry_wait'].includes(t.state))continue;
  if(current===t.targetCup){t.state='observed_target';t.updatedAt=now;}
  else if(base!==t.baseSource||current!==t.baseCup){t.state='conflict';t.updatedAt=now;t.reason='base_changed_or_partial_target';}
 }
}
function collectPatches(plan,cup){
 const patches=new Map(),map=fixtureMap(cup);
 function add(id,changes,allowed){
  const f=map.get(id);if(!f)throw Error('Unknown fixture patch');
  const p=patches.get(id)??{fixtureId:id,before:{},changes:{}};
  for(const [k,v] of Object.entries(changes)){
   if(!allowed.has(k)||Object.hasOwn(p.changes,k)&&p.changes[k]!==v)throw Error('Conflicting or forbidden patch field');
   p.before[k]=f[k]??null;p.changes[k]=v;
  }
  patches.set(id,p);
 }
 for(const p of plan.resultPlan?.proposals??[])add(p.fixtureId,p.changes,RESULT_FIELDS);
 for(const p of plan.advancement?.proposals??[])add(p.to,p.changes,ADV_FIELDS);
 return [...patches.values()].sort((a,b)=>a.fixtureId.localeCompare(b.fixtureId));
}
function evidence(plan,items,now){
 const out=[],held=[];
 for(const p of plan.resultPlan?.proposals??[]){
  for(const ref of p.sources){
   const hits=items.filter(i=>String(i?.rawUpdateId??'')===ref.source);
   const i=hits[0],m=i?.structured?.matches?.[ref.index],published=timestamp(i?.sourceTimestamp);
   if(hits.length!==1||!m||!Number.isFinite(published)||published>now||now-published>MAX_AGE){
    held.push({fixtureId:p.fixtureId,source:ref.source,reason:'stale_or_unverified_publication'});continue;
   }
   // Per-source/per-fixture evidence, independent of array order. Corrections
   // to a previously observed source are held rather than trusted by timestamp.
   out.push({fixtureId:p.fixtureId,source:ref.source,index:ref.index,published,digest:digest({match:m,competition:i.structured.competition,facts:i.structured.facts??[]})});
  }
 }
 return {evidence:out.sort((a,b)=>canonical(a).localeCompare(canonical(b))),held};
}
function verifyPatches(cup,patches,targetCup){
 const copy=structuredClone(cup),map=fixtureMap(copy);
 for(const p of patches){
  const f=map.get(p.fixtureId);if(!f)throw Error('Fixture disappeared');
  for(const [k,v] of Object.entries(p.changes)){
   if((f[k]??null)!==p.before[k])throw Error('Before-value mismatch');
   f[k]=v;
  }
 }
 if(digest(copy)!==targetCup)throw Error('Preview contains unapproved mutations');
 return copy;
}
export function planProtectedSync(source,items,{ledger,now=Date.now(),dateRecoveries}={}){
 if(typeof source!=='string'||!Array.isArray(items)||!Number.isFinite(now))throw Error('Invalid sync input');
 const cup=cupOf(source);if(!cup)throw Error('Missing Mmbelwa Cup');
 const l=checkedLedger(ledger,cup.year);
 reconcile(l,source,cup,now);
 const plan=planMmbelwaWithAdvancement(items,cup,{now,dateRecoveries});
 if(plan.blocked)return envelope(l,{decision:'held',reason:plan.reason,plan:null});
 const patches=collectPatches(plan,cup),held=[];
 if(!patches.length){
  const reasons=[...(plan.resultPlan?.held??[]),...(plan.advancement?.held??[])];
  const conflicts=reasons.some(h=>/conflict|protected|special|ambiguous_or_missing_source/.test(h.reason));
  return envelope(l,{decision:conflicts?'held':'no_change',held:reasons});
 }
 const ev=evidence(plan,items,now);held.push(...ev.held);
 for(const p of patches)for(const [field,value] of Object.entries(p.changes)){
  // With no verified provenance, every populated schedule value is manual.
  // Even a valid reschedule notice needs review; never claim ownership merely
  // because a previous candidate was observed in main.
  if(RESULT_FIELDS.has(field)&&present(p.before[field])&&p.before[field]!==value&&!permitsRecoveryField(dateRecoveries,fixtureMap(cup).get(p.fixtureId),field,value))held.push({fixtureId:p.fixtureId,field,reason:'manual_existing_value_protected'});
 }
 // A previously observed target is not proof of automated ownership. If
 // a human later clears or changes one of its fields, do not restore it.
 const current=fixtureMap(cup);
 for(const p of patches)for(const t of l.records.filter(x=>x.state==='observed_target'))for(const old of t.patches){
  if(old.fixtureId!==p.fixtureId)continue;
  for(const field of Object.keys(p.changes)){
   if(Object.hasOwn(old.changes,field)&&(current.get(p.fixtureId)[field]??null)!==old.changes[field])
    held.push({fixtureId:p.fixtureId,field,reason:'previous_target_manually_changed'});
  }
 }
 for(const e of ev.evidence)for(const t of l.records)for(const old of t.evidence){
  if(old.fixtureId!==e.fixtureId)continue;
  if(e.source===old.source&&e.digest!==old.digest)held.push({fixtureId:e.fixtureId,reason:'source_revision_requires_review'});
  if(e.published<old.published)held.push({fixtureId:e.fixtureId,reason:'older_than_observed_evidence'});
  if(e.published===old.published&&e.digest!==old.digest)held.push({fixtureId:e.fixtureId,reason:'same_time_conflicting_evidence'});
 }
 if(held.length)return envelope(l,{decision:'held',reason:'evidence_or_manual_conflict',held});
 const targetCup=digest(plan.advancement.preview),baseCup=digest(cup);
 verifyPatches(cup,patches,targetCup);
 const tx={baseSource:hash(source),baseCup,targetCup,patches,evidence:ev.evidence,createdAt:now,updatedAt:now,attempts:0,retryAt:now,state:'pending'};
 tx.id=txIdentity(tx);tx.seal=payloadSeal(tx);
 const existing=l.records.find(t=>t.id===tx.id);
 if(existing)return envelope(l,{decision:'duplicate',transactionId:existing.id,state:existing.state});
 if(l.records.some(t=>['pending','retry_wait','conflict','exhausted'].includes(t.state)))return envelope(l,{decision:'held',reason:'unresolved_prior_transaction'});
 l.records.push(tx);
 return envelope(l,{decision:'candidate',transactionId:tx.id,transaction:structuredClone(tx),preview:plan.advancement.preview});
}
// A future queue consumer must call this after lock acquisition and fresh
// checkout; full source fingerprint covers concurrent unrelated/manual edits.
export function validateQueueCandidate(source,ledger,id,{now=Date.now()}={}){
 const cup=cupOf(source),l=checkedLedger(ledger,cup.year),t=l.records.find(x=>x.id===id);
 if(!t)return envelope(l,{decision:'held',reason:'unknown_transaction'});
 reconcile(l,source,cup,now);
 if(!['pending','retry_wait'].includes(t.state))return envelope(l,{decision:'held',reason:t.state});
 if(hash(source)!==t.baseSource||digest(cup)!==t.baseCup)return envelope(l,{decision:'held',reason:'base_changed'});
 if(!Number.isFinite(now)||now<t.createdAt)return envelope(l,{decision:'held',reason:'invalid_validation_time'});
 if(now<t.retryAt)return envelope(l,{decision:'held',reason:'retry_not_due'});
 if(t.attempts>=MAX_ATTEMPTS)return envelope(l,{decision:'held',reason:'retry_exhausted'});
 if(now-t.createdAt>MAX_AGE||t.evidence.some(e=>e.published>now||now-e.published>MAX_AGE))return envelope(l,{decision:'held',reason:'candidate_expired'});
 const preview=verifyPatches(cup,t.patches,t.targetCup);
 return envelope(l,{decision:'validated_preview',transactionId:id,preview});
}
export function recordSimulatedFailure(source,ledger,id,{now=Date.now(),reason='transient_failure'}={}){
 const check=validateQueueCandidate(source,ledger,id,{now});
 if(check.decision!=='validated_preview')return check;
 const t=check.nextLedger.records.find(x=>x.id===id);
 t.attempts++;t.updatedAt=now;
 const transient=['transient_failure','network_timeout','queue_cancelled'].includes(reason);
 t.state=!transient?'conflict':t.attempts>=MAX_ATTEMPTS?'exhausted':'retry_wait';
 t.retryAt=now+Math.min(3600000,600000*2**(t.attempts-1));t.reason=reason;
 return envelope(check.nextLedger,{decision:t.state,transactionId:id,attempts:t.attempts,retryAt:t.retryAt});
}

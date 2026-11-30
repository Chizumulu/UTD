// Transition-only simulator, never imported by production Worker.
import {LeagueApprovalCoordinator} from './coordinator.mjs';
import {identity,isLeague,analyzeInventory,resolveHistory,parseRecord,marker} from '../league-kv-safety.mjs';
import {approvalAllowed,scorerFingerprint,buildLeagueProposal,recordedLeagueCorrection,recordedLeagueResults,historicalScorerIndex,fixtureIdentity,groupLeagueSnapshots,sourceRows,sameRecordedResult} from '../league-scorer-evidence.mjs';
const safe={mode:'transition_local_only',productionWrites:false,productionNotifications:false,productionDispatch:false,deploymentAllowed:false};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const enc=x=>new TextEncoder().encode(x);
const json=JSON.stringify,now=()=>new Date().toISOString();
const state=p=>p?.state??'pending';
const need=(v,r)=>{if(!v)throw Error(r)};
const digest=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',enc(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function verify(s,sig,secret){
 if(!hex(sig)||typeof secret!=='string'||secret.length<32)return false;
 const key=await crypto.subtle.importKey('raw',enc(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 return crypto.subtle.verify('HMAC',key,Uint8Array.from(sig.match(/../g),x=>parseInt(x,16)),enc(s));
}
const kinds=['whatsapp','github','resend','confirmation'];
export class TransitionCoordinator extends LeagueApprovalCoordinator {
 constructor(ctx,env){
  super(ctx,env);
  ctx.storage.transactionSync(()=>{
   this.sql.exec('CREATE TABLE IF NOT EXISTS transition_meta (key TEXT PRIMARY KEY,value TEXT NOT NULL)');
   this.sql.exec('CREATE TABLE IF NOT EXISTS legacy_leases (id TEXT PRIMARY KEY,epoch INTEGER NOT NULL,phase TEXT NOT NULL)');
   this.sql.exec('CREATE TABLE IF NOT EXISTS imported_raw (key TEXT PRIMARY KEY,value TEXT NOT NULL,expiration INTEGER)');
   this.sql.exec('CREATE TABLE IF NOT EXISTS evidence (id TEXT PRIMARY KEY,effect TEXT NOT NULL,body TEXT NOT NULL)');
   this.sql.exec('CREATE TABLE IF NOT EXISTS archived_proposals (id TEXT PRIMARY KEY,fixture TEXT NOT NULL,fingerprint TEXT NOT NULL,body TEXT NOT NULL,expires INTEGER NOT NULL)');
   this.sql.exec("INSERT OR IGNORE INTO transition_meta VALUES ('schema','1'),('owner','legacy'),('epoch','1'),('snapshot',''),('quota','8388608')");
  });
 }
 tm(k){return this.one('SELECT value FROM transition_meta WHERE key=?',k)?.value}
 set(k,v){this.q('UPDATE transition_meta SET value=? WHERE key=?',String(v),k)}
 epoch(){return Number(this.tm('epoch'))}
 owner(){return this.tm('owner')}
 fence(b,owner){need(this.tm('schema')==='1'&&b.protocol===1&&b.epoch===this.epoch()&&this.owner()===owner,'fence_closed')}
 outstanding(){return this.one("SELECT count(*) AS n FROM legacy_leases WHERE phase IN ('active','uncertain')").n}
 transition(owner){this.set('owner',owner);this.set('epoch',this.epoch()+1);return {status:owner,epoch:this.epoch()}}
 usage(){
  const tables=['meta','transition_meta','fixtures','proposals','legacy_keys','rejected','outbox','audit','legacy_leases','imported_raw','evidence','archived_proposals'];
  const counts=Object.fromEntries(tables.map(t=>[t,this.one('SELECT count(*) AS n FROM '+t).n]));
  const databaseBytes=Number(this.sql.databaseSize??0);
  // Logical payload budget is independent of SQLite page overhead.
  let logicalBytes=0;
  for(const [t,cols] of [['proposals',['body']],['outbox',['body','receipt','token']],['imported_raw',['key','value']],['evidence',['body']],['archived_proposals',['body','fingerprint']],['rejected',['fingerprint']]]){
   logicalBytes+=this.one('SELECT COALESCE(SUM('+cols.map(c=>'COALESCE(length(CAST('+c+' AS BLOB)),0)').join('+')+'),0) AS n FROM '+t).n;
  }
  return {counts,logicalBytes,pageBytes:databaseBytes,limit:Number(this.tm('quota')),retention:'retain_identity_and_effects_no_automatic_delete',physicalQuotaVerified:false};
 }
 checkQuota(extra=0){need(this.usage().logicalBytes+extra<=Number(this.tm('quota')),'storage_budget_held')}
 importMixed(snapshot,seal){
  need(this.meta('mode')==='uninitialized'&&this.tm('snapshot')==='','already_initialized');
  need(snapshot?.schema===1&&Array.isArray(snapshot.entries)&&snapshot.entries.length<=1500&&enc(json(snapshot)).length<=4*1024*1024,'snapshot_limit');
  const v=new Map(),meta=new Map();
  for(const e of snapshot.entries){
   need(typeof e?.key==='string'&&typeof e.value==='string'&&/^(match:|proposal:|league-(?:history|delivery|decision|dispatch|dispatch-result):)/.test(e.key)&&!v.has(e.key)&&(!Object.hasOwn(e,'expiration')||Number.isSafeInteger(e.expiration)&&e.expiration>0),'snapshot_entry_invalid');
   v.set(e.key,e.value);meta.set(e.key,e);
  }
  const inv={values:v,meta},report=analyzeInventory(inv);
  // Uncertain transport outcomes are retained and held; structural
  // corruption, missing records and contradictory decisions stop import.
  const allowed=new Set(['delivery_not_confirmed','dispatch_not_confirmed']);
  need(Object.keys(report.issues).every(k=>allowed.has(k)),'snapshot_conflict');
  const rows=new Map(),fixtures=new Map();
  for(const [k,raw] of v){
   if(!k.startsWith('proposal:'))continue;
   const p=parseRecord(raw);need(p,'bad_proposal');
   if(!isLeague(p))continue;
   const f=identity(p),exp=meta.get(k).expiration;
   need(f&&uuid(p.id)&&k==='proposal:'+p.id&&Array.isArray(p.goals)&&enc(raw).length<=24000&&Number.isSafeInteger(exp)&&exp>0&&Number.isFinite(Date.parse(p.createdAt))&&['pending','held','awaiting_confirmation','approved','rejected','dispatching','superseded','staging','delivery_unknown'].includes(state(p)),'bad_league_record');
   const r=resolveHistory(inv,{...p,matchKey:f});need(!r.held&&r.currentId,'snapshot_identity_conflict');
   fixtures.set(f,r.currentId);rows.set(p.id,{p,exp:exp*1000});
  }
  for(const [k,raw] of v)if(k.startsWith('league-history:')){
   const h=parseRecord(raw);
   need(h&&fixtures.get(h.fixture)===h.currentId,'history_without_fixture');
   for(const fp of h.rejectedFingerprints??[])this.q('INSERT OR IGNORE INTO rejected VALUES (?,?)',h.fixture,fp);
  }
  for(const [id,{p,exp}] of rows){
   const f=identity(p),s=state(p);this.write(p,exp);
   if(s==='rejected')this.rejectFingerprint(p);
   for(const fp of p.rejectedFingerprints??[]){need(typeof fp==='string'&&fp.length<=24000,'bad_rejected_fingerprint');this.q('INSERT OR IGNORE INTO rejected VALUES (?,?)',f,fp)}
   const delivery=v.get('league-delivery:'+id),dispatch=v.get('league-dispatch:'+id),result=v.get('league-dispatch-result:'+id);
   const insert=(kind,status,receipt=null)=>this.q('INSERT INTO outbox VALUES (?,?,?,?,NULL,?,?)',kind+':'+id,id,kind,status,receipt,json(p));
   if(p.scorerEvidenceVersion===2){
    need(p.deliveryRequired===true,'v2_delivery_flag_missing');
    insert('whatsapp',marker(delivery,id,f,'sent')?'accepted':'uncertain',delivery?'imported:kv-marker':null);
   }
   // Imported accepted marker is only transport receipt, not proof of data.js.
   if(dispatch||result||s==='approved'||s==='dispatching'){
    insert('github',marker(result,id,f,'accepted')?'dispatched':'uncertain',result?'imported:kv-marker':null);
   }
  }
  for(const [f,id] of fixtures)this.setCurrent(f,id);
  for(const [k,raw] of v){
   const e=meta.get(k);this.q('INSERT INTO imported_raw VALUES (?,?,?)',k,raw,e.expiration??null);
   if(k.startsWith('match:')&&rows.has(raw)){
    need(Number.isSafeInteger(e.expiration)&&e.expiration>0,'missing_pointer_expiry');
    this.q('INSERT INTO legacy_keys VALUES (?,?,?)',k,raw,e.expiration*1000);
   }
  }
  this.checkQuota();this.set('snapshot',seal);this.putMeta('import_digest',seal);this.putMeta('mode','shadow');this.audit('mixed_import');
  return {status:'imported',legacy:report.legacy,v2:report.v2,rawRecords:v.size,transportUncertain:report.interrupted,seal};
 }
 // Legacy lease is a local protocol contract, not a lock on an unmodified
 // deployed v1 Worker. A real cutover must stop/drain every old writer.
 control(b,seal){
  switch(b.op){
   case 'legacy_begin':this.fence(b,'legacy');{const id=crypto.randomUUID();this.q('INSERT INTO legacy_leases VALUES (?, ?, ?)',id,this.epoch(),'active');return {status:'leased',id,epoch:this.epoch()}}
   case 'legacy_finish':{
    need(b.protocol===1&&['legacy','draining'].includes(this.owner()),'fence_closed');
    const lease=this.one('SELECT * FROM legacy_leases WHERE id=?',b.id);
    need(lease&&lease.phase==='active'&&lease.epoch===b.epoch,'lease_invalid');
    need(['complete','uncertain'].includes(b.outcome),'lease_outcome_invalid');
    this.q('UPDATE legacy_leases SET phase=? WHERE id=?',b.outcome,b.id);return {status:b.outcome};
   }
   case 'freeze':this.fence(b,'legacy');return this.transition('draining');
   case 'import_mixed':
    this.fence(b,'draining');need(this.outstanding()===0,'legacy_not_drained');return this.importMixed(b.snapshot,seal);
   case 'activate_local':
    this.fence(b,'draining');need(this.outstanding()===0&&this.tm('snapshot')&&b.seal===this.tm('snapshot'),'cutover_unverified');
    this.checkQuota();return this.transition('coordinator');
   case 'pause_transition':this.fence(b,'coordinator');return this.transition('paused');
   case 'compatible_rollback':
    this.fence(b,'paused');need(b.target==='transition-safe-v1'&&b.schema===1,'unsafe_downgrade');
    this.audit('compatible_safe_stop');return this.transition('safe_stop');
   default:return null;
  }
 }
 blocked(id){return !!this.one("SELECT id FROM outbox WHERE proposal_id=? AND status IN ('queued','claimed','uncertain','dispatched','failed_review') LIMIT 1",id)}
 action(id,action,proof=null){
  // Legacy accepted/uncertain effects cannot be converted to another dispatch.
  if(this.blocked(id))return {status:'effect_in_flight'};
  const x=this.get(id),p=x?.p;
  if(!p?.recordedResult||!['approve','confirm'].includes(action))return super.action(id,action);
  if(this.current(identity(p))!==id||!['pending','held','awaiting_confirmation'].includes(state(p))||x.expires<=Date.now())return {status:'stale_or_terminal'};
  if(this.out('whatsapp:'+id)?.status!=='accepted'||!approvalAllowed(p))return {status:'approval_blocked'};
  if(action==='approve'){
   if(!['pending','held'].includes(state(p))||this.out('confirmation:'+id))return {status:'confirmation_already_requested'};
   const next={...p,state:'awaiting_confirmation',confirmationRequestedAt:now(),confirmationNonce:crypto.randomUUID()};
   delete next.confirmedCorrectionAt;
   this.write(next,x.expires);
   const effect=this.queue(next,'confirmation');this.audit('confirmation_reserved',id);
   return {status:'confirmation_reserved',effect,id};
  }
  if(state(p)!=='awaiting_confirmation'||this.out('confirmation:'+id)?.status!=='accepted')return {status:'confirmation_not_delivered'};
  if(!proof)return {status:'correction_revalidation_required'};
  const checked=Date.parse(proof.checkedAt),requestTime=Date.parse(p.confirmationRequestedAt);
  if(proof.proposalId!==id||proof.epoch!==this.epoch()||proof.nonce!==p.confirmationNonce||!Number.isFinite(checked)||!Number.isFinite(requestTime)||checked<requestTime||checked>Date.now()||Date.now()-checked>60000)return {status:'revalidation_stale'};
  if(proof.complete!==true||!['cursor_end','page_limit'].includes(proof.stop)||!Array.isArray(proof.items)||proof.items.length>200||typeof proof.recordedSource!=='string')return {status:'revalidation_unavailable'};
  let fresh;
  try{
   const fixtures=recordedLeagueResults(proof.recordedSource),history=historicalScorerIndex(proof.recordedSource,fixtures);
   const matching=fixtures.filter(f=>fixtureIdentity({home:f.home,away:f.away,matchDate:f.date})===fixtureIdentity(p));
   if(matching.length!==1)return {status:'revalidation_fixture_ambiguous'};
   const rows=groupLeagueSnapshots(sourceRows(proof.items)).get(fixtureIdentity(p))??[];
   fresh=recordedLeagueCorrection(buildLeagueProposal(rows,history),matching[0],history);
  }catch{return {status:'revalidation_unavailable'}}
  if(!approvalAllowed(fresh)||!sameRecordedResult(p.recordedResult,fresh.recordedResult)||scorerFingerprint(p)!==scorerFingerprint(fresh))return {status:'revalidation_changed'};
  const next={...p,state:'dispatching',confirmedCorrectionAt:now(),lastActionAt:now()};
  this.write(next,x.expires);
  const effect=this.queue({...next,state:'approved',approvedAt:now()},'github');this.audit('correction_approval_reserved',id);
  return {status:'reserved',effect,id};
 }
 settle(b){
  // All new settlement uses authenticated mock observations rather than
  // caller-supplied success. The original pilot settle is not routed here.
  throw Error('reconciliation_required');
 }
 reconcile(e){
  need(e&&uuid(e.observationId)&&typeof e.effect==='string'&&kinds.includes(e.kind)&&['accepted','uncertain','not_delivered','applied','failed_review'].includes(e.outcome)&&typeof e.receipt==='string'&&/^mock:[a-z0-9-]{1,100}$/i.test(e.receipt)&&enc(json(e)).length<=16000,'invalid_observation');
  const old=this.one('SELECT body FROM evidence WHERE id=?',e.observationId);
  if(old){need(old.body===json(e),'observation_collision');return {status:'observation_duplicate'}}
  const row=this.out(e.effect);need(row&&row.kind===e.kind&&row.proposal_id===e.proposalId&&row.id===e.kind+':'+e.proposalId,'observation_identity_mismatch');
  // The signed local provider supplies a hash of the exact effect payload;
  // evidence for another UUID or payload cannot settle this effect.
  need(hex(e.payloadDigest)&&e.payloadDigest===e.expectedPayloadDigest,'observation_digest_mismatch');
  const x=this.get(row.proposal_id);need(x,'missing_proposal');
  if(e.outcome==='applied'){
   need(row.kind==='github'&&['dispatched','uncertain','failed_review'].includes(row.status)&&e.repository==='local/UTD-fixture'&&sha(e.commit)&&sha(e.baseCommit)&&e.commit!==e.baseCommit&&hex(e.dataDigest)&&e.writerVerified===true&&e.ancestryVerified===true&&e.writerReplayIdentical===true,'application_proof_invalid');
   need(['dispatching','approved'].includes(state(x.p)),'invalid_dispatch_state');
   this.q("UPDATE outbox SET status='applied',receipt=? WHERE id=?",e.receipt,row.id);
   this.write({...x.p,state:'approved',lastActionAt:now()},x.expires);
  }else if(e.outcome==='accepted'){
   need(['claimed','uncertain'].includes(row.status),'settlement_blocked');
   if(row.status==='claimed')need(row.token===e.claimToken,'claim_token_invalid');
   this.q('UPDATE outbox SET status=?,receipt=? WHERE id=?',row.kind==='github'?'dispatched':'accepted',e.receipt,row.id);
  }else if(e.outcome==='uncertain'||e.outcome==='failed_review'){
   need(['claimed','dispatched','uncertain'].includes(row.status),'settlement_blocked');
   if(row.status==='claimed')need(row.token===e.claimToken,'claim_token_invalid');
   this.q('UPDATE outbox SET status=? WHERE id=?',e.outcome,row.id);
  }else{
   // A negative result never silently requeues an ambiguous external effect.
   need(['claimed','uncertain','failed_review'].includes(row.status)&&e.operatorReview===true,'negative_proof_requires_review');
   if(row.status==='claimed')need(row.token===e.claimToken,'claim_token_invalid');
   this.q("UPDATE outbox SET status='failed_review' WHERE id=?",row.id);
  }
  this.q('INSERT INTO evidence VALUES (?,?,?)',e.observationId,row.id,json(e));this.audit('reconcile_'+e.outcome,row.proposal_id);
  this.checkQuota();return {status:e.outcome==='accepted'&&row.kind==='github'?'dispatched':e.outcome};
 }
 archive(b){
  need(uuid(b.id),'invalid_archive_id');const x=this.get(b.id);need(x,'missing_proposal');
  need(this.current(identity(x.p))!==b.id&&['rejected','superseded'].includes(state(x.p))&&x.expires<=Date.now()&&!this.blocked(b.id),'archive_not_eligible');
  // Retain the exact record and fingerprint; no delete of identity or effects.
  // Archival marks an eligible item, does not promise physical reclamation.
  this.q('INSERT OR IGNORE INTO archived_proposals VALUES (?,?,?,?,?)',b.id,identity(x.p),scorerFingerprint(x.p),json(x.p),x.expires);
  this.checkQuota();return {status:'archived_reference',deleted:0};
 }
 async fetch(req){
  if(this.env.LOCAL_DO_PILOT!=='transition-local-only'||req.headers.get('x-pilot-token')!==this.env.PILOT_TOKEN)return new Response('disabled',{status:403});
  if(req.method!=='POST'||new URL(req.url).pathname!=='/command')return new Response('not found',{status:404});
  try{
   const raw=await req.text();need(enc(raw).length<=5*1024*1024,'request_limit');const b=JSON.parse(raw);
   need(b&&typeof b.op==='string'&&b.protocol===1,'unsupported_protocol');
   let seal=null,button=null,evidence=null,proof=null;
   if(b.op==='import_mixed'){seal=await digest(json(b.snapshot));need(seal===b.seal,'snapshot_digest_mismatch')}
   if(b.op==='action'){
    const m=String(b.payload??'').match(/^(approve|confirm|hold|reject):([0-9a-f-]{36}):([a-f0-9]{64})$/);
    need(m&&uuid(m[2])&&await verify(m[2]+':'+m[1],m[3],this.env.PILOT_SIGNING_SECRET),'invalid_button');button={id:m[2],action:m[1]};
    if(b.revalidation!==undefined){need(button.action==='confirm'&&enc(json(b.revalidation)).length<=4*1024*1024&&await verify(json(b.revalidation),b.revalidationSignature,this.env.PILOT_EVIDENCE_SECRET),'invalid_revalidation_signature');proof=b.revalidation;}
   }
   if(b.op==='reconcile'){
    evidence=b.evidence;need(await verify(json(evidence),b.signature,this.env.PILOT_EVIDENCE_SECRET),'invalid_observation_signature');
    // Hash the persisted payload outside the transaction, then recheck exact
    // immutable bytes inside. A stale observation cannot affect new content.
    const row=this.out(evidence.effect);need(row,'unknown_effect');
    need(await digest(row.body)===evidence.payloadDigest,'observation_payload_mismatch');
    evidence={...evidence,expectedPayloadDigest:evidence.payloadDigest};
    const original=row.body;
    const result=this.ctx.storage.transactionSync(()=>{
     need(['coordinator','paused','safe_stop'].includes(this.owner())&&b.epoch===this.epoch(),'fence_closed');
     need(this.out(evidence.effect)?.body===original,'observation_payload_changed');
     return this.reconcile(evidence);
    });
    return Response.json({...result,...safe,owner:this.owner(),epoch:this.epoch()});
   }
   const result=this.ctx.storage.transactionSync(()=>{
    if(b.op==='inspect_transition')return {status:'inspection',owner:this.owner(),epoch:this.epoch(),leases:this.outstanding(),snapshot:this.tm('snapshot'),usage:this.usage(),ledger:super.inspect(b.id),effects:b.id?this.q('SELECT id,kind,status,receipt,body FROM outbox WHERE proposal_id=?',b.id):[],rawRecords:this.one('SELECT count(*) AS n FROM imported_raw').n};
    const c=this.control(b,seal);if(c)return c;
    if(b.op==='inspect_effect'){const row=this.out(b.id);return {status:'inspection',effect:row??null}}
    this.fence(b,'coordinator');
    // Quota checked both before and after each mutating transaction.
    this.checkQuota();
    let out;
    switch(b.op){
     case 'preview':{const r=this.evaluate(b.proposal);return {status:r.status,readOnly:true}}
     case 'submit':out=super.submit(b.proposal);break;
     case 'action':out=this.action(button.id,button.action,proof);break;
     case 'resend':out=super.resend(b.id);break;
     case 'claim':out=super.claim(b.id);break;
     case 'archive':out=this.archive(b);break;
     case 'set_test_budget':need(Number.isSafeInteger(b.bytes)&&b.bytes>=1024&&b.bytes<=8388608,'invalid_budget');this.set('quota',b.bytes);return {status:'budget_set'};
     default:throw Error('invalid_command');
    }
    if(b.injectRollback)throw Error('injected_rollback');
    this.checkQuota();return out;
   });
   return Response.json({...result,...safe,owner:this.owner(),epoch:this.epoch()});
  }catch(e){if(!/^[a-z0-9_]+$/.test(e?.message??''))console.error('LOCAL transition diagnostic:',String(e?.message??'unknown').slice(0,240));return Response.json({...safe,status:'held',reason:/^[a-z0-9_]+$/.test(e?.message??'')?e.message:'transition_error'},{status:409})}
 }
}
export default {async fetch(req,env){
 if(env.LOCAL_DO_PILOT!=='transition-local-only'||req.headers.get('x-pilot-token')!==env.PILOT_TOKEN)return new Response('disabled',{status:403});
 return env.COORDINATOR.get(env.COORDINATOR.idFromName('league-transition-local-v1')).fetch(req);
}};

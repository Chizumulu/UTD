// Local/CI pilot only. Never import this into the production Worker.
import {approvalAllowed,revisionDecision,scorerFingerprint} from '../league-scorer-evidence.mjs';
import {identity,isLeague,analyzeInventory,resolveHistory,parseRecord} from '../league-kv-safety.mjs';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const stamp=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const json=JSON.stringify,parse=JSON.parse,now=()=>new Date().toISOString();
const MAX=14*86400000;
const safe={mode:'local_shadow',productionWrites:false,productionNotifications:false,productionDispatch:false,deploymentAllowed:false};
const state=p=>p?.state??'pending';
const liveState=new Set(['pending','held','awaiting_confirmation']);
const currentVersion=1;
const bytes=x=>new TextEncoder().encode(x).length;
function need(ok,reason){if(!ok)throw Error(reason)}
function validProposal(p){return isLeague(p)&&!!identity(p)&&Array.isArray(p.goals)&&p.goals.length<=100&&p.goals.every(g=>g&&typeof g.name==='string'&&g.name.length<=200&&['home','away'].includes(g.side)&&Number.isSafeInteger(g.count??1)&&(g.count??1)>0&&(g.count??1)<=20)&&bytes(json(p))<=24000}
async function validButton(payload,secret){
 const m=String(payload??'').match(/^(approve|confirm|reject|hold):([0-9a-f-]{36}):([0-9a-f]{64})$/i);
 if(!m||!uuid(m[2])||typeof secret!=='string'||secret.length<32)return null;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const signature=Uint8Array.from(m[3].match(/../g),x=>parseInt(x,16));
 return await crypto.subtle.verify('HMAC',key,signature,new TextEncoder().encode(m[2]+':'+m[1].toLowerCase()))?{id:m[2],action:m[1].toLowerCase()}:null;
}
async function digest(x){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x)))].map(b=>b.toString(16).padStart(2,'0')).join('')}
export class LeagueApprovalCoordinator {
 constructor(ctx,env){
  this.ctx=ctx;this.env=env;this.sql=ctx.storage.sql;
  this.metrics=null;
  ctx.storage.transactionSync(()=>{
   this.sql.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY,value TEXT NOT NULL)');
   this.sql.exec('CREATE TABLE IF NOT EXISTS fixtures (fixture TEXT PRIMARY KEY,current_id TEXT NOT NULL)');
   this.sql.exec('CREATE TABLE IF NOT EXISTS proposals (id TEXT PRIMARY KEY,fixture TEXT NOT NULL,body TEXT NOT NULL,expires INTEGER NOT NULL)');
   this.sql.exec('CREATE TABLE IF NOT EXISTS legacy_keys (key TEXT PRIMARY KEY,id TEXT NOT NULL,expires INTEGER)');
   this.sql.exec('CREATE TABLE IF NOT EXISTS rejected (fixture TEXT NOT NULL,fingerprint TEXT NOT NULL,PRIMARY KEY(fixture,fingerprint))');
   this.sql.exec('CREATE TABLE IF NOT EXISTS outbox (id TEXT PRIMARY KEY,proposal_id TEXT NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL,token TEXT,receipt TEXT,body TEXT NOT NULL)');
   this.sql.exec('CREATE TABLE IF NOT EXISTS audit (seq INTEGER PRIMARY KEY,kind TEXT NOT NULL,proposal_id TEXT,at TEXT NOT NULL)');
   this.sql.exec("INSERT OR IGNORE INTO meta VALUES ('version','1'),('mode','uninitialized')");
  });
 }
 q(sql,...args){const c=this.sql.exec(sql,...args),rows=c.toArray();if(this.metrics){this.metrics.read+=c.rowsRead;this.metrics.written+=c.rowsWritten;}return rows}
 one(sql,...args){return this.q(sql,...args)[0]??null}
 meta(k){return this.one('SELECT value FROM meta WHERE key=?',k)?.value}
 putMeta(k,v){this.q('INSERT INTO meta VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',k,String(v))}
 audit(kind,id=null){this.q('INSERT INTO audit(kind,proposal_id,at) VALUES (?,?,?)',kind,id,now())}
 get(id){const r=this.one('SELECT body,expires FROM proposals WHERE id=?',id);return r?{p:parse(r.body),expires:r.expires}:null}
 write(p,expires){this.q('INSERT INTO proposals VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',p.id,identity(p),json(p),expires)}
 current(f){return this.one('SELECT current_id FROM fixtures WHERE fixture=?',f)?.current_id??null}
 setCurrent(f,id){this.q('INSERT INTO fixtures VALUES (?,?) ON CONFLICT(fixture) DO UPDATE SET current_id=excluded.current_id',f,id)}
 rejectFingerprint(p){this.q('INSERT OR IGNORE INTO rejected VALUES (?,?)',identity(p),scorerFingerprint(p))}
 rejected(p){return !!this.one('SELECT fingerprint FROM rejected WHERE fixture=? AND fingerprint=?',identity(p),scorerFingerprint(p))}
 active(){return this.meta('mode')==='shadow'&&this.meta('version')===String(currentVersion)}
 out(id){return this.one('SELECT * FROM outbox WHERE id=?',id)}
 queue(p,kind){const id=kind+':'+p.id;this.q('INSERT INTO outbox VALUES (?,?,?, ?,NULL,NULL,?)',id,p.id,kind,'queued',json(p));return id}
 cancelQueued(id){this.q("UPDATE outbox SET status='cancelled' WHERE proposal_id=? AND status='queued'",id)}
 blocked(id){return !!this.one("SELECT id FROM outbox WHERE proposal_id=? AND status IN ('queued','claimed','uncertain') LIMIT 1",id)}
 // Import an explicitly sealed, offline v1 snapshot once. No production KV
 // binding. A mixed v2/partial snapshot must be reconciled, not guessed.
 importLegacy(b,seal){
  need(this.meta('mode')==='uninitialized','already_initialized');
  need(b?.schema===1&&Array.isArray(b.entries)&&b.entries.length<=400&&bytes(json(b))<=1024*1024,'invalid_snapshot');
  const inv={values:new Map(),meta:new Map()};
  for(const e of b.entries){
   need(typeof e?.key==='string'&&typeof e.value==='string'&&/^(match:|proposal:)/.test(e.key)&&!inv.values.has(e.key)&&(!Object.hasOwn(e,'expiration')||Number.isSafeInteger(e.expiration)&&e.expiration>0),'invalid_snapshot_entry');
   inv.values.set(e.key,e.value);inv.meta.set(e.key,e);
  }
  const report=analyzeInventory(inv);
  need(!Object.keys(report.issues).length&&report.v2===0,'legacy_inventory_conflict');
  const proposals=[];
  for(const [k,v] of inv.values){
   if(!k.startsWith('proposal:'))continue;
   const p=parseRecord(v);need(p,'invalid_proposal');
   if(!isLeague(p))continue;
   need(validProposal(p)&&uuid(p.id)&&p.id===k.slice(9)&&stamp(p.createdAt),'invalid_legacy_record');
   need(['pending','held','awaiting_confirmation','approved','rejected','dispatching'].includes(state(p)),'unsupported_legacy_state');
   const r=resolveHistory(inv,{...p,matchKey:identity(p)});
   need(!r.held&&r.currentId===p.id,'legacy_identity_conflict');
   const expiry=inv.meta.get(k).expiration;
   need(Number.isSafeInteger(expiry)&&expiry>0,'missing_legacy_expiry');
   proposals.push({p,expires:expiry*1000});
  }
  for(const {p,expires} of proposals){
   this.write(p,expires);this.setCurrent(identity(p),p.id);
   if(state(p)==='rejected')this.rejectFingerprint(p);
  }
  for(const [k,id] of inv.values)if(k.startsWith('match:')&&proposals.some(x=>x.p.id===id)){
   const exp=inv.meta.get(k).expiration;need(Number.isSafeInteger(exp)&&exp>0,'missing_legacy_key_expiry');
   this.q('INSERT INTO legacy_keys VALUES (?,?,?)',k,id,exp*1000);
  }
  this.putMeta('import_digest',seal);this.putMeta('mode','shadow');this.audit('legacy_import');
  return {status:'imported',count:proposals.length,legacyKeys:this.one('SELECT count(*) AS n FROM legacy_keys').n,seal};
 }
 evaluate(p){
  need(validProposal(p)&&p.scorerEvidenceVersion===2&&p.matchKey===identity(p)&&stamp(p.sourceTimestamp),'invalid_candidate');
  const f=identity(p),id=this.current(f),old=id?this.get(id):null;
  need(!id||old,'missing_current');
  if(old&&old.expires<=Date.now())return {status:'expired_history_held'};
  if(old&&this.blocked(id))return {status:'effect_in_flight'};
  if(this.rejected(p))return {status:'rejected_repeat'};
  const prior=old?.p??null,decision=revisionDecision(prior,p);
  return {status:decision,id,old,prior,fixture:f};
 }
 submit(p){
  const assessment=this.evaluate(p),{status:decision,id,old,prior,fixture:f}=assessment;
  if(!['new','replace'].includes(decision))return {status:decision,id};
  const fresh={...p,id:crypto.randomUUID(),createdAt:now(),state:state(prior)==='held'?'held':'pending',previousProposalId:id};
  // Never trust caller lifecycle fields.
  delete fresh.approvedAt;delete fresh.lastActionAt;delete fresh.ancestorIds;delete fresh.rejectedFingerprints;
  if(prior&&state(prior)!=='rejected'){this.write({...prior,state:'superseded',supersededFromState:state(prior),supersededBy:fresh.id},old.expires);this.cancelQueued(id)}
  this.write(fresh,Date.now()+MAX);this.setCurrent(f,fresh.id);
  const effect=this.queue(fresh,'whatsapp');this.audit('proposal_reserved',fresh.id);
  return {status:'reserved',id:fresh.id,effect};
 }
 action(id,action){
  const x=this.get(id);if(!x)return {status:'unknown_id'};
  const p=x.p,f=identity(p);
  if(this.current(f)!==id||!liveState.has(state(p)))return {status:'stale_or_terminal'};
  if(x.expires<=Date.now())return {status:'expired_history_held'};
  // Imported v1 approvals are never grandfathered; reject/hold still valid.
  if(p.scorerEvidenceVersion===2&&this.out('whatsapp:'+id)?.status!=='accepted')return {status:'delivery_unconfirmed'};
  if(action==='hold'||action==='reject'){
   if(state(p)==='held'&&action==='hold')return {status:'unchanged'};
   const next={...p,state:action==='hold'?'held':'rejected',lastActionAt:now()};
   if(action==='reject'){next.rejectionReason='admin_rejected';this.rejectFingerprint(p);this.cancelQueued(id)}
   this.write(next,x.expires);this.audit(action,id);return {status:next.state,id};
  }
  // A recorded correction requires signed second confirmation and a fresh,
  // independently verified baseline. This isolated coordinator has neither yet.
  // Fail closed instead of treating it as an ordinary one-click approval.
  if(p.recordedResult&&['approve','confirm'].includes(action))return {status:'correction_revalidation_not_supported'};
  if(action!=='approve'||!approvalAllowed(p)||!['pending','held'].includes(state(p)))return {status:'approval_blocked'};
  if(this.blocked(id))return {status:'effect_in_flight'};
  const next={...p,state:'dispatching',lastActionAt:now()};
  this.write(next,x.expires);
  const effect=this.queue({...next,state:'approved',approvedAt:now()},'github');this.audit('approval_reserved',id);
  return {status:'reserved',effect,id};
 }
 resend(id){
  const x=this.get(id);if(!x||this.current(identity(x.p))!==id||!['pending','held'].includes(state(x.p))||x.expires<=Date.now()||this.out('whatsapp:'+id)?.status!=='accepted'||this.blocked(id))return {status:'resend_blocked'};
  const prior=this.out('resend:'+id);if(prior)return {status:'resend_already_reserved',effect:prior.id};
  const effect=this.queue(x.p,'resend');this.audit('resend_reserved',id);return {status:'reserved',effect};
 }
 claim(id){
  const e=this.out(id);if(!e||e.status!=='queued')return {status:'claim_blocked'};
  const x=this.get(e.proposal_id);need(x,'missing_proposal');
  if(this.current(identity(x.p))!==x.p.id||x.expires<=Date.now()||!(e.kind==='github'?state(x.p)==='dispatching':liveState.has(state(x.p)))){this.q("UPDATE outbox SET status='cancelled' WHERE id=?",id);return {status:'claim_blocked'}}
  const token=crypto.randomUUID();
  this.q("UPDATE outbox SET status='claimed',token=? WHERE id=?",token,id);this.audit('effect_claimed',x.p.id);
  return {status:'claimed',id,token,kind:e.kind,simulatedPayload:parse(e.body)};
 }
 settle(b){
  const e=this.out(b.id);
  if(!e||e.status!=='claimed'||e.token!==b.token)return {status:'settlement_blocked'};
  need(['accepted','uncertain'].includes(b.outcome),'invalid_outcome');
  if(b.outcome==='accepted')need(typeof b.receipt==='string'&&/^mock:[a-z0-9-]{1,100}$/i.test(b.receipt),'mock_receipt_required');
  this.q('UPDATE outbox SET status=?,receipt=? WHERE id=?',b.outcome,b.outcome==='accepted'?b.receipt:null,b.id);
  if(e.kind==='github'&&b.outcome==='accepted'){
   const x=this.get(e.proposal_id);need(x&&state(x.p)==='dispatching','invalid_dispatch_state');
   this.write({...x.p,state:'approved',lastActionAt:now()},x.expires);
  }
  this.audit('effect_'+b.outcome,e.proposal_id);return {status:b.outcome,id:b.id};
 }
 inspect(id){
  const x=id?this.get(id):null;
  return {status:'inspection',schema:this.meta('version'),ledgerMode:this.meta('mode'),importDigest:this.meta('import_digest')??null,proposal:x?.p??null,expires:x?.expires??null,current:x?this.current(identity(x.p)):null,effects:id?this.q('SELECT id,kind,status,receipt FROM outbox WHERE proposal_id=? ORDER BY kind',id):[],counts:Object.fromEntries(['fixtures','proposals','legacy_keys','rejected','outbox','audit'].map(t=>[t,this.one('SELECT count(*) AS n FROM '+t).n])),unsafeDowngradeToV1:true,distributedCloudVerified:false};
 }
 async fetch(req){
  if(this.env.LOCAL_DO_PILOT!=='local-only' || req.headers.get('x-pilot-token')!==this.env.PILOT_TOKEN)return new Response('disabled',{status:403});
  if(req.method!=='POST'||new URL(req.url).pathname!=='/command')return new Response('not found',{status:404});
  let b,button=null,seal=null;
  try{
   const raw=await req.text();need(bytes(raw)<=1024*1024,'request_limit');b=parse(raw);need(b&&typeof b.op==='string','invalid_command');
   if(b.op==='action'){button=await validButton(b.payload,this.env.PILOT_SIGNING_SECRET);if(!button)return Response.json({...safe,status:'invalid_button'},{status:403})}
   if(b.op==='import'){seal=await digest(json(b.snapshot));need(seal===b.seal,'snapshot_digest_mismatch')}
   // All state decisions and reservations are synchronous SQLite transactions.
   // No external effects occur inside or outside them in this pilot.
   this.metrics={read:0,written:0};
   try{
    const result=this.ctx.storage.transactionSync(()=>{
     if(b.op==='inspect')return this.inspect(b.id);
     if(b.op==='import')return this.importLegacy(b.snapshot,seal);
     if(b.op==='pause'){need(this.meta('mode')==='shadow','not_active');this.putMeta('mode','paused');this.audit('paused');return {status:'paused'}}
     if(b.op==='settle'){need(['shadow','paused'].includes(this.meta('mode')),'not_initialized');return this.settle(b)}
     if(!this.active())return {status:'safe_stopped'};
     let out;
     switch(b.op){
      case 'preview':{const r=this.evaluate(b.proposal);out={status:r.status,id:r.id??null,readOnly:true};break;}
      case 'submit':out=this.submit(b.proposal);break;
      case 'action':out=this.action(button.id,button.action);break;
      case 'resend':out=this.resend(b.id);break;
      case 'claim':out=this.claim(b.id);break;
      default:throw Error('invalid_command');
     }
     if(b.injectRollback===true)throw Error('injected_transaction_rollback');
     return out;
    });
    return Response.json({...result,...safe,pilotMode:this.meta('mode'),sqlRows:{...this.metrics}});
   }finally{this.metrics=null}
  }catch(e){return Response.json({...safe,status:'held',reason:/^[a-z0-9_]+$/.test(e?.message??'')?e.message:'pilot_error'},{status:409})}
 }
}
export default {async fetch(req,env){
 if(env.LOCAL_DO_PILOT!=='local-only'||req.headers.get('x-pilot-token')!==env.PILOT_TOKEN)return new Response('disabled',{status:403});
 if(req.method!=='POST'||new URL(req.url).pathname!=='/command')return new Response('not found',{status:404});
 // One coordinator for the league, not per region or per request.
 return env.COORDINATOR.get(env.COORDINATOR.idFromName('nrfa-league-one-shadow-v1')).fetch(req);
}};

// League-only KV migration and safety helpers. No implicit network or writes.
import {teamKey,dateKey,scorerFingerprint} from './league-scorer-evidence.mjs';
export const prefixes=['match:','proposal:','league-history:','league-delivery:','league-decision:','league-dispatch:','league-dispatch-result:'];
export const HISTORY_PREFIX='league-history:';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export const isLeague=p=>object(p)&&!p.kind&&(!p.competition||p.competition==='nrfa_league_one');
export const parseRecord=raw=>{try{const p=JSON.parse(raw);return object(p)?p:null}catch{return null}};
export function identity(p){
 if(!object(p))return null;
 const h=teamKey(p.home),a=teamKey(p.away),d=dateKey(p.matchDate);
 return h&&a&&h!==a&&d?(p.recordedResult?'correction:':'league:')+([h,a].sort().join('|'))+'|'+d:null;
}
const pair=p=>[teamKey(p?.home),teamKey(p?.away)].sort().join('|');
const state=p=>p?.state??'pending';
const terminal=new Set(['approved','rejected','dispatching','superseded','staging','delivery_unknown']);
const states=new Set(['pending','held','awaiting_confirmation',...terminal]);
const summary=p=>({id:p.id,state:state(p),fingerprint:scorerFingerprint(p),sourceTimestamp:p.sourceTimestamp??null,createdAt:p.createdAt??null,lastActionAt:p.lastActionAt??null});
export function historyKey(p){return HISTORY_PREFIX+identity(p)}
export function checkpoint(p,previous,oldHistory,ancestors,rejected){
 const prior=[...(oldHistory?.prior??[]),...(previous?[summary(previous)]:[])];
 const unique=[...new Map(prior.map(x=>[x.id,x])).values()];
 if(unique.length>12||ancestors.length>12||rejected.length>12)throw Error('league_history_limit');
 return {schema:1,fixture:identity(p),currentId:p.id,phase:'reserved',prior:unique,ancestorIds:ancestors,rejectedFingerprints:rejected,createdAt:new Date().toISOString()};
}
export function legacyCheckpoint(p,previousHistory=null){
 if(previousHistory)throw Error('league_history_already_exists');
 return {schema:1,fixture:identity(p),currentId:p.id,phase:'legacy',prior:[summary(p)],ancestorIds:[],rejectedFingerprints:state(p)==='rejected'?[scorerFingerprint(p)]:[],createdAt:new Date().toISOString()};
}
export async function loadInventory(kv,{maxKeys=1500,maxBytes=12*1024*1024,all=false}={}){
 const keys=new Set(),values=new Map(),meta=new Map();
 for(const prefix of all?prefixes:prefixes.slice(0,3)){
  let cursor;const seen=new Set();
  do{
   const page=await kv.list({prefix,limit:1000,...(cursor?{cursor}:{})});
   if(!page||!Array.isArray(page.keys)||typeof page.list_complete!=='boolean')throw Error('kv_list_incomplete');
   for(const row of page.keys){
    if(!row||typeof row.name!=='string'||!row.name.startsWith(prefix)||keys.has(row.name))throw Error('kv_list_inconsistent');
    keys.add(row.name);meta.set(row.name,row);
    if(keys.size>maxKeys)throw Error('kv_inventory_limit');
   }
   if(page.list_complete)break;
   cursor=page.cursor;
   if(typeof cursor!=='string'||!cursor||seen.has(cursor))throw Error('kv_cursor_invalid');
   seen.add(cursor);
  }while(true);
 }
 let bytes=0;const list=[...keys];
 for(let i=0;i<list.length;i+=25){
  const batch=list.slice(i,i+25),map=await kv.get(batch);
  if(!(map instanceof Map))throw Error('kv_bulk_read_invalid');
  for(const k of batch){
   const v=map.get(k);
   if(typeof v!=='string')throw Error('kv_inventory_changed');
   bytes+=new TextEncoder().encode(v).byteLength;
   if(bytes>maxBytes)throw Error('kv_inventory_byte_limit');
   values.set(k,v);
  }
 }
 return {values,meta};
}
function validHistory(h,k){
 return h?.schema===1&&h.fixture===k&&uuid(h.currentId)&&['legacy','reserved'].includes(h.phase)&&Array.isArray(h.prior)&&h.prior.length<=12&&Array.isArray(h.ancestorIds)&&h.ancestorIds.length<=12&&h.ancestorIds.every(uuid)&&Array.isArray(h.rejectedFingerprints)&&h.rejectedFingerprints.length<=12&&h.rejectedFingerprints.every(x=>typeof x==='string');
}
export function resolveHistory(inventory,p){
 const target=identity(p),v=inventory.values;
 if(!target||p.matchKey!==target)return {held:'invalid_fixture_identity'};
 const canonical='match:'+target,hkey=HISTORY_PREFIX+target;
 const hraw=v.get(hkey)??null,h=hraw?parseRecord(hraw):null;
 if(hraw&&!validHistory(h,target))return {held:'invalid_history_marker'};
 const explicit=new Set([canonical,...(p.recordedResult?[]:(p.legacyMatchKeys??[])).map(k=>'match:'+k)]);
 const related=new Map(),byPointer=new Map();
 for(const [key,raw] of v){
  if(!key.startsWith('proposal:'))continue;
  const candidate=parseRecord(raw),id=key.slice(9);
  if(!candidate)return {held:'malformed_proposal_inventory'};
  if(!isLeague(candidate))continue;
  const k=identity(candidate);
  if(!k&&pair(candidate)===pair(p))return {held:'legacy_fixture_date_ambiguous'};
  if(k!==target)continue;
  if(candidate.id!==id||!uuid(id)||!states.has(state(candidate))||!Array.isArray(candidate.goals))return {held:'invalid_legacy_proposal'};
  related.set(id,{raw,proposal:candidate});
 }
 for(const [key,id] of v){
  if(!key.startsWith('match:'))continue;
  if(explicit.has(key)&&!related.has(id))return {held:'legacy_pointer_conflict_or_missing'};
  if(!v.has('proposal:'+id)&&!/^match:(?:cup:|forfeit:|lineup:)/.test(key))return {held:'unknown_dangling_league_pointer'};
  if(related.has(id))byPointer.set(key,id);
 }
 if(h&&!related.has(h.currentId))return {held:'retained_history_proposal_missing'};
 const canon=v.get(canonical)??null;
 const ids=[...new Set(byPointer.values())];
 const currentId=h?.currentId??canon??(ids.length===1?ids[0]:null);
 if(h?.phase==='reserved'&&canon!==h.currentId)return {held:'interrupted_pointer_migration'};
 if(h?.phase==='legacy'&&canon&&canon!==h.currentId)return {held:'history_pointer_conflict'};
 if(!currentId&&related.size)return {held:ids.length?'legacy_pointer_conflict':'orphan_proposal'};
 if(currentId&&!ids.includes(currentId))return {held:'orphan_proposal'};
 const current=currentId?related.get(currentId):null;
 if(currentId&&!current)return {held:'missing_prior_proposal'};
 const ancestors=new Set([...(current?.proposal.ancestorIds??[]),...(h?.ancestorIds??[])]);
 if([...related].some(([id,x])=>id!==currentId&&(!ancestors.has(id)||!['rejected','superseded'].includes(state(x.proposal)))))return {held:'legacy_history_conflict'};
 const checked=new Map([[canonical,canon],[hkey,hraw]]);
 for(const key of explicit)checked.set(key,v.get(key)??null);
 for(const [key,id] of byPointer)checked.set(key,id);
 for(const [id,x] of related)checked.set('proposal:'+id,x.raw);
 return {currentId,current:current?.proposal??null,raw:current?.raw??null,history:h,historyRaw:hraw,checked,canonical,hkey,ancestors:[...ancestors]};
}
export async function unchanged(kv,checked){
 const keys=[...checked.keys()];
 for(let i=0;i<keys.length;i+=25){
  const batch=keys.slice(i,i+25),now=await kv.get(batch);
  if(!(now instanceof Map)||batch.some(k=>(now.get(k)??null)!==checked.get(k)))return false;
 }
 return true;
}
export function marker(raw,id,fixture,status){
 const p=parseRecord(raw);
 return p?.schema===1&&p.id===id&&p.fixture===fixture&&p.status===status;
}
export const makeMarker=(id,fixture,status)=>JSON.stringify({schema:1,id,fixture,status,at:new Date().toISOString()});
export async function deliveryReady(kv,p){
 if(p.scorerEvidenceVersion!==2||p.deliveryRequired!==true)return false;
 const fixture=identity(p),h=parseRecord(await kv.get(HISTORY_PREFIX+fixture));
 return validHistory(h,fixture)&&h.phase==='reserved'&&h.currentId===p.id&&await kv.get('match:'+fixture)===p.id&&marker(await kv.get('league-delivery:'+p.id),p.id,fixture,'sent');
}
export async function terminalMarker(kv,p){
 const [decision,dispatch,result]=await Promise.all([kv.get('league-decision:'+p.id),kv.get('league-dispatch:'+p.id),kv.get('league-dispatch-result:'+p.id)]);
 if(decision)return marker(decision,p.id,identity(p),'rejected')?'rejected':'marker_conflict';
 if(result)return marker(result,p.id,identity(p),'accepted')?'approved':'marker_conflict';
 if(dispatch)return 'dispatch_uncertain';
 return null;
}
// Aggregate-only preflight. No raw proposal content or account identifiers leave the process.
export function analyzeInventory(inv,{now=Date.now()}={}){
 const v=inv.values,report={readOnly:true,keys:v.size,leagueProposals:0,legacy:0,v2:0,states:{},issues:{},nearExpiry:0,legacyUnarchived:0,interrupted:0,rollbackToV1Safe:false,distributedAtomicityVerified:false,productionMigrationVerified:false};
 const issue=k=>{report.issues[k]=(report.issues[k]??0)+1};
 const targets=new Map(),referenced=new Set(),archived=new Set();
 for(const [k,raw] of v)if(k.startsWith(HISTORY_PREFIX)){const h=parseRecord(raw);if(validHistory(h,k.slice(HISTORY_PREFIX.length)))for(const id of h.ancestorIds)archived.add(id)}
 for(const [k,raw] of v)if(k.startsWith('match:')){
  referenced.add(raw);
  if(!v.has('proposal:'+raw))issue('dangling_match_pointer');
 }
 for(const [k,raw] of v){
  if(!k.startsWith('proposal:'))continue;
  const p=parseRecord(raw);if(!p){issue('malformed_proposal');continue}
  if(!isLeague(p))continue;
  report.leagueProposals++;const legacy=p.scorerEvidenceVersion!==2;
  if(legacy)report.legacy++;else report.v2++;
  const s=state(p);report.states[s]=(report.states[s]??0)+1;
  const id=identity(p);if(!id){issue('invalid_fixture_identity');continue}
  if(!referenced.has(p.id)&&!archived.has(p.id))issue('orphan_proposal');
  if(legacy&&!v.has(HISTORY_PREFIX+id))report.legacyUnarchived++;
  if(!targets.has(id))targets.set(id,{...p,matchKey:id});
  const exp=inv.meta.get(k)?.expiration;
  if(typeof exp==='number'&&exp*1000-now<=86400000)report.nearExpiry++;
  if(!legacy&&(!marker(v.get('league-delivery:'+p.id),p.id,id,'sent')&&!['rejected','superseded','approved'].includes(s))){report.interrupted++;issue('delivery_not_confirmed')}
  if(v.has('league-dispatch:'+p.id)&&!v.has('league-dispatch-result:'+p.id)){report.interrupted++;issue('dispatch_not_confirmed')}
  if(v.has('league-decision:'+p.id)&&(!marker(v.get('league-decision:'+p.id),p.id,id,'rejected')||s!=='rejected'))issue('rejection_record_mismatch');
  if(v.has('league-dispatch-result:'+p.id)&&(!marker(v.get('league-dispatch-result:'+p.id),p.id,id,'accepted')||!v.has('league-dispatch:'+p.id)||s!=='approved'))issue('dispatch_record_mismatch');
 }
 for(const p of targets.values()){const r=resolveHistory(inv,p);if(r.held)issue(r.held)}
 for(const [k,raw] of v)if(k.startsWith(HISTORY_PREFIX)){
  const fixture=k.slice(HISTORY_PREFIX.length),h=parseRecord(raw);
  if(!validHistory(h,fixture)){issue('invalid_history_marker');continue}
  if(!v.has('proposal:'+h.currentId))issue('retained_history_proposal_missing');
  if(h.phase==='reserved'&&v.get('match:'+fixture)!==h.currentId){report.interrupted++;issue('interrupted_pointer_migration')}
 }
 for(const [k,raw] of v){
  if(!/^league-(?:delivery|decision|dispatch|dispatch-result):/.test(k))continue;
  const p=parseRecord(raw),id=k.slice(k.indexOf(':')+1),h=p?.fixture?parseRecord(v.get(HISTORY_PREFIX+p.fixture)):null;
  const status=k.startsWith('league-delivery:')?'sent':k.startsWith('league-decision:')?'rejected':k.startsWith('league-dispatch-result:')?'accepted':'reserved';
  if(!uuid(id)||!p||!marker(raw,id,p.fixture,status)||!validHistory(h,p.fixture)||h.currentId!==id&&!h.ancestorIds.includes(id))issue('orphan_or_invalid_effect_marker');
 }
 const hasMarkers=[...v.keys()].some(k=>k.startsWith('league-')||k.startsWith('match:league:'));
 report.rollbackToV1Safe=!hasMarkers&&report.v2===0&&!Object.keys(report.issues).length;
 report.readyForMigrationReview=!Object.keys(report.issues).length&&report.nearExpiry===0;
 report.archiveRequired=report.legacyUnarchived>0;
 report.rollbackAssessment='structural_only';
 // Never represent a read-only scan as deployment approval or atomic recovery.
 report.deploymentAllowed=false;
 return report;
}

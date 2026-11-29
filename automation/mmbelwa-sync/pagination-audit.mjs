import {createHash} from 'node:crypto';
import {API_URL} from './schema-audit-fetch.mjs';
import {auditApiSchema} from './schema-audit.mjs';

export const LIMITS=Object.freeze({pageSize:40,maxPages:5,maxRequests:6,maxPageBytes:4*1024*1024,maxTotalBytes:12*1024*1024,timeoutMs:45000,maxCursorLength:2048});
const safe={mode:'dry_run',writeAllowed:false,dispatchAllowed:false,requiresSchemaVerification:true,verificationComplete:false};
const digest=x=>createHash('sha256').update(x).digest('hex');
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const validId=x=>Number.isSafeInteger(x)&&x>=0||typeof x==='string'&&/^[0-9]{1,20}$/.test(x);
const validCursor=x=>typeof x==='string'&&x.length>0&&x.length<=LIMITS.maxCursorLength&&!/[\u0000-\u001f\u007f]/.test(x);
function canonical(v){
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 if(obj(v))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
 return JSON.stringify(v);
}
function timeRange(items){
 const values=items.map(i=>typeof i?.sourceTimestamp==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/.test(i.sourceTimestamp)?Date.parse(i.sourceTimestamp):NaN).filter(Number.isFinite);
 return {valid:values.length,oldest:values.length?new Date(Math.min(...values)).toISOString():null,newest:values.length?new Date(Math.max(...values)).toISOString():null};
}
// Test one explicit hypothesis: pass the opaque nextCursor as the cursor
// query parameter. Never decode it, follow supplied URLs or send credentials.
export async function collectPagination({fetcher=fetch,signal=AbortSignal.timeout(LIMITS.timeoutMs)}={}){
 const pages=[],requests=[],seenCursor=new Set(),seenPage=new Set(),seenIds=new Map(),conflicts=new Set(),duplicates=new Set();
 let totalBytes=0,attempts=0,cursor=null,retryUsed=false,stop='page_limit';
 async function request(){
  const url=new URL(API_URL);
  if(cursor!==null)url.searchParams.set('cursor',cursor);
  for(;;){
   if(attempts>=LIMITS.maxRequests)return {error:'request_limit'};
   if(signal.aborted)return {error:'timeout'};
   attempts++;
   const entry={page:pages.length+1,attempt:attempts,cursorProvided:cursor!==null,httpStatus:null,bytes:0};requests.push(entry);
   let r;
   try{r=await fetcher(url.toString(),{method:'GET',redirect:'error',signal,headers:{accept:'application/json'}});}
   catch{if(!retryUsed&&!signal.aborted){retryUsed=true;continue;}return {error:signal.aborted?'timeout':'transport_failed'};}
   entry.httpStatus=r.status;
   if(!r.ok){try{await r.body?.cancel();}catch{}if(!retryUsed&&r.status>=500&&!signal.aborted){retryUsed=true;continue;}return {error:'http_failed'};}
   const reader=r.body?.getReader();
   if(!reader)return {error:'empty_body'};
   const chunks=[];
   try{
    for(;;){
     const {value,done}=await reader.read();
     if(done)break;
     entry.bytes+=value.byteLength;totalBytes+=value.byteLength;
     if(entry.bytes>LIMITS.maxPageBytes||totalBytes>LIMITS.maxTotalBytes){await reader.cancel();return {error:'byte_limit'};}
     chunks.push(value);
    }
   }catch{return {error:signal.aborted?'timeout':'body_read_failed'};}
   finally{reader.releaseLock();}
   const raw=Buffer.concat(chunks);
   let payload;
   try{payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{return {error:'invalid_json'};}
   return {payload,responseSha256:digest(raw),bytes:raw.length};
  }
 }
 for(let i=0;i<LIMITS.maxPages;i++){
  const got=await request();
  if(got.error){stop=got.error;break;}
  const {payload,responseSha256,bytes}=got;
  if(!obj(payload)||!Array.isArray(payload.items)||payload.items.length>LIMITS.pageSize){stop='invalid_envelope';break;}
  const items=payload.items,ids=items.map(x=>validId(x?.rawUpdateId)?String(x.rawUpdateId):null);
  // Distinguish identical response, repeated ID set with changed content,
  // and normal overlap. An ID-set loop stops even if metadata changed.
  const identity=ids.every(Boolean)?digest(JSON.stringify([...ids].sort())):null;
  const repeated=seenPage.has(responseSha256)||(identity!==null&&seenPage.has('ids:'+identity));
  const newIds=[],duplicateIds=[],conflictingIds=[];let missingIds=0;
  for(const [k,item] of items.entries()){
   const id=ids[k];
   if(id===null){missingIds++;continue;}
   const contentHash=digest(canonical(item));
   if(seenIds.has(id)){
    duplicates.add(id);duplicateIds.push(id);
    if(seenIds.get(id)!==contentHash){conflicts.add(id);conflictingIds.push(id);}
   }else{seenIds.set(id,contentHash);newIds.push(id);}
  }
  const next=payload.nextCursor;
  const cursorState=!Object.hasOwn(payload,'nextCursor')?'missing':next===null||next===''?'end':validCursor(next)?'present':'invalid';
  pages.push({number:i+1,items,payload,responseSha256,bytes,newIds,duplicateIds,conflictingIds,missingIds,timeRange:timeRange(items),cursorState,repeated});
  seenPage.add(responseSha256);if(identity!==null)seenPage.add('ids:'+identity);
  if(repeated){stop='repeated_page';break;}
  if(missingIds){stop='unverified_source_ids';break;}
  if(cursorState==='invalid'){stop='invalid_cursor';break;}
  if(cursorState==='missing'){stop='missing_cursor_field';break;}
  if(cursorState==='end'){stop='cursor_end';break;}
  if(!items.length){stop='empty_page_with_cursor';break;}
  if(!newIds.length){stop='no_new_source_ids';break;}
  if(seenCursor.has(next)){stop='repeated_cursor';break;}
  seenCursor.add(next);cursor=next;
 }
 return {pages,requests,stop,totalBytes,attempts,retryUsed,uniqueIds:seenIds.size,duplicateIds:[...duplicates].sort(),conflictingIds:[...conflicts].sort()};
}

export function diagnosePagination(source,collection,{now=Date.now(),origin='live_get'}={}){
 const {pages,requests,stop,totalBytes,attempts,retryUsed,uniqueIds,duplicateIds,conflictingIds}=collection;
 const conflicts=new Set(conflictingIds);
 let recoveredAnnouncements=0,recoveredMatchRows=0;
 const observed=new Set(),reports=[];
 for(const p of pages){
  // Keep full original page to expose existing engine holds. Cross-page
  // duplicates/conflicts are reported separately; do not merge into writer.
  const audit=auditApiSchema(source,p.payload,{now,origin,responseSha256:p.responseSha256});
  const newIds=new Set(p.newIds),announce=audit.announcements??[],rows=audit.rows??[];
  const newlyRecoveredAnnouncements=p.number===1?[]:announce.filter(x=>newIds.has(x.source)&&!conflicts.has(x.source));
  const newlyRecoveredRows=p.number===1?[]:rows.filter(x=>newIds.has(x.source)&&!conflicts.has(x.source)&&x.gate==='provisional_gate_accepted');
  for(const x of newlyRecoveredAnnouncements){if(!observed.has('a:'+x.source)){observed.add('a:'+x.source);recoveredAnnouncements++;}}
  for(const x of newlyRecoveredRows){const key='m:'+x.source+':'+x.index;if(!observed.has(key)){observed.add(key);recoveredMatchRows++;}}
  reports.push({number:p.number,bytes:p.bytes,responseSha256:p.responseSha256,itemCount:p.items.length,newSourceIds:p.newIds.length,duplicateSourceIds:p.duplicateIds.length,conflictingSourceIds:p.conflictingIds.length,missingSourceIds:p.missingIds,timeRange:p.timeRange,cursorState:p.cursorState,repeated:p.repeated,
   auditStatus:audit.status,summary:audit.summary??null,competitionCodes:audit.competitionCodes??{},allCompetitionCodes:audit.allCompetitionCodes??{},announcements:announce,coverage:audit.coverage??[],rows,stages:audit.stages??{},recoveredAnnouncementSources:[...new Set(newlyRecoveredAnnouncements.map(x=>x.source))],recoveredMatchRows:newlyRecoveredRows.length});
 }
 const first=pages[0],second=pages[1];
 const nextPageObserved=!!second&&first?.cursorState==='present'&&!second.repeated&&second.newIds.some(id=>!conflicts.has(id));
 const chronologicalEvidence=!!first?.timeRange.oldest&&!!second?.timeRange.newest&&Date.parse(second.timeRange.newest)<=Date.parse(first.timeRange.oldest)&&first.timeRange.valid===first.items.length&&second.timeRange.valid===second.items.length;
 const requestFailed=['request_limit','timeout','transport_failed','http_failed','empty_body','byte_limit','body_read_failed','invalid_json','invalid_envelope'].includes(stop);
 const engineError=reports.some(p=>['invalid_api_envelope','engine_comparison_error'].includes(p.auditStatus));
 return {...safe,origin,observedAt:new Date(now).toISOString(),limits:LIMITS,requestParameter:'cursor',requestParameterStatus:nextPageObserved?'distinct_next_page_observed':'not_confirmed',nextPageObserved,chronologicalEvidence,
  status:requestFailed||engineError?'diagnostic_error':!nextPageObserved?'pagination_not_confirmed':conflictingIds.length?'pagination_observed_conflicts_held':'pagination_observed',
  stop,requests,attempts,retryUsed,totalBytes,pages:reports,uniqueSourceIds:uniqueIds,duplicateSourceIds:duplicateIds,conflictingSourceIds:conflictingIds,
  recoveredAnnouncements,recoveredMatchRows,historyComplete:false,productionRecoveryVerified:false,
  limitations:['bounded_scan_not_full_history','cursor_behavior_is_observation_not_documented_contract','later_pages_audited_independently_no_combined_production_transaction','no_raw_cursor_or_payload_archived','no_publication_or_alert_delivery']};
}

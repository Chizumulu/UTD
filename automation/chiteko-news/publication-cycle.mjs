// 4-D orchestration. Disabled by default; only an explicit isolated rehearsal is supported.
// No scheduler, production credentials, remote creation or deployment in this module.
import {prepare,reservePublication,pendingPublication,validateCheckpoint,stageFeed,publicationRevision} from './publication.mjs';
import {fingerprint} from './engine.mjs';
import {publicationHealth} from './recovery-health.mjs';
import {publicationFailureDiagnostic,receiptDiagnostic} from './recovery-diagnostics.mjs';
import {CheckpointConflict} from './git-checkpoint.mjs';
const owned=(s,mode)=>s.stage?.automation?.mode===mode+'-v1'&&s.stage.automation.digest===s.stage.digest;
const expected=old=>({expectedHead:old.head,expectedSequence:old.state.sequence});
const outcome=(status,state,pending)=>({status,sequence:state.sequence,digest:pending?.digest??null});
function reportConfirmed(state,pending,report){
 const feed=JSON.parse(pending.body);
 const available=new Map([...feed.articles,...feed.archive].map(article=>[article.id,article]));
 const first=[...available.values()].filter(article=>article.firstPublishedAt===null);
 const native=state.ledger.articles.filter(entry=>entry.hybrid?.edition?.startsWith('chiteko-native-')&&
  available.has(entry.id)&&entry.hybrid.output===fingerprint(available.get(entry.id).ko));
 const nativeNew=native.filter(entry=>available.get(entry.id).firstPublishedAt===null);
 const activeIds=new Set(feed.articles.map(article=>article.id));
 const nativeActive=native.filter(entry=>activeIds.has(entry.id)).length;
 const confirmedAt=Date.parse(state.publicationReceipt.availableAt);
 for(const entry of native.filter(entry=>entry.updatedAt===pending.generatedAt)){
  const task=state.hybridEditorial?.native?.jobs?.[entry.id];
  const first=Date.parse(state.firstPublished?.[entry.id]);
  report({event:'chiteko-public-copy',id:entry.id,origin:'llm',placement:activeIds.has(entry.id)?'active':'archive',copyHash:entry.hybrid.output,
   writer:entry.hybrid.provider,auditor:task?.verifier??null,firstPublishedAt:state.firstPublished?.[entry.id]??null,
   publicationId:feed.publicationId,receiptAt:state.publicationReceipt.availableAt,
   sinceBaselineMs:Number.isFinite(first)&&Number.isFinite(confirmedAt)?Math.max(0,confirmedAt-first):null});
 }
 report({event:'chiteko-publication-confirmed',publicationId:feed.publicationId,
  digest:pending.digest,pagesCommit:state.publicationReceipt.pagesCommit,runId:state.publicationReceipt.runId,
  active:feed.articles.length,archive:feed.archive.length,firstPublished:first.length,
  nativeAvailable:native.length,nativeFirstPublished:nativeNew.length,nativeActive,nativeArchive:native.length-nativeActive});
 return outcome('confirmed',state,pending);
}
async function recover(store,verify,pending,report,phase){
 try{
  const observed=await verify(store);
  validateCheckpoint(observed.state);
  if(observed.state.publicationReceipt?.digest===pending.digest)return observed;
 }catch(error){report(receiptDiagnostic(error,phase));}
 return null;
}
export async function runPublicationCycle({mode='disabled',store,collect,publish,verify,report=()=>{},receiptOnly=false,editorial=null,instagram=null,rollbackHybrid=false,baselineFirst=false}={}){
 if(mode==='disabled')return {status:'disabled'};
 if(!['rehearsal','production'].includes(mode)||typeof store?.read!=='function'||typeof store?.commit!=='function'||
  typeof collect!=='function'||typeof publish!=='function'||typeof verify!=='function')throw Error('Explicit rehearsal or production adapters required');
 for(let attempt=0;attempt<3;attempt++){
  let phase='checkpoint-read';
  try{
   let old=await store.read();
   validateCheckpoint(old.state);
   let pending=pendingPublication(old.state);
   if(receiptOnly){
    if(!pending)return outcome('unchanged',old.state);
    if(!owned(old.state,mode))throw Error('Unowned publication reservation; explicit operator review required');
    report({event:'chiteko-pending-health',...publicationHealth(pending)});
    const observed=await recover(store,verify,pending,report,'before-publish');
    return observed?reportConfirmed(observed.state,pending,report):outcome('waiting-receipt',old.state,pending);
   }
   if(!pending){
    // A crash between prepare and reserve is resumable only for this engine's own stage.
    if(!old.state.stage?.publication&&old.state.stage&&old.state.receipt?.digest!==old.state.stage.digest){
     if(!owned(old.state,mode))throw Error('Unowned offline stage; explicit operator review required');
    }else{
     phase='source-collection';
     const input=await collect({checkpoint:old.state});
     if(input.verifiedPreviousCommit!==(old.state.sourceCommit??null))throw Error('Collected predecessor mismatch');
     phase='prepare';
     const next=prepare(old.state,{...input,rollbackHybrid,verifyAncestry:(a,b)=>a===input.verifiedPreviousCommit&&b===input.sourceCommit});
     const known=new Set(old.state.ledger.articles.map(a=>a.id));
     const videos=next.ledger.articles.filter(a=>a.status==='active'&&!known.has(a.id)&&a.article.competition==='video').map(a=>a.id);
     const videoDue=videos.length>0;
     if(videoDue)report({event:'chiteko-video-first',ids:videos});
     const baselineDue=videoDue || (baselineFirst && publicationRevision(next)!==old.state.publicationReceipt?.revision);
     if(baselineDue && editorial)report({event:'chiteko-baseline-first',reason:'changed-public-feed'});
     if(editorial && old.state.sourceCommit && !baselineDue){
      phase='editorial';
      old=await editorial({old,next,store,report});
     }
     if(instagram && !videoDue){
      phase='instagram-editorial';
      old=await instagram({old,next,store,report});
     }
     if((editorial && old.state.sourceCommit && !baselineDue)||(instagram && !videoDue)){
      next.sequence=old.state.sequence+1;
      phase='stage-feed';
      stageFeed(next,{acceptedAt:next.stage.generatedAt,teams:input.source.leagueData});
     }
     next.stage.automation={mode:mode+'-v1',digest:next.stage.digest};
     phase='stage-write';
     old=await store.commit(next,expected(old));
    }
    if(!owned(old.state,mode))throw Error('Unowned stage');
    phase='reserve';
    const reserved=reservePublication(old.state);
    phase='reserve-write';
    old=await store.commit(reserved,expected(old));
    pending=pendingPublication(old.state);
    if(!pending)return outcome('unchanged',old.state);
   }
   if(!owned(old.state,mode))throw Error('Unowned publication reservation; explicit operator review required');
   report({event:'chiteko-pending-health',...publicationHealth(pending)});
   // Try authoritative observation before any repeat write.
   const recovered=await recover(store,verify,pending,report,'before-publish');
   if(recovered)return reportConfirmed(recovered.state,pending,report);
   phase='pending-write-check';
   const latest=await store.read();
   if(pendingPublication(latest.state)?.digest!==pending.digest){
    if(latest.state.publicationReceipt?.digest===pending.digest)return reportConfirmed(latest.state,pending,report);
    return outcome('superseded',latest.state,pending);
   }
   // Publisher MUST implement exact-byte idempotency and reject old publication IDs.
   // Never use a transport that cannot guarantee these properties.
   try{await publish(Object.freeze({...pending}));}catch(error){
    report(receiptDiagnostic(error,'publish'));
    const observed=await recover(store,verify,pending,report,'after-publish-error');
    return observed?reportConfirmed(observed.state,pending,report):outcome('waiting-receipt',latest.state,pending);
   }
   const observed=await recover(store,verify,pending,report,'after-publish');
   return observed?reportConfirmed(observed.state,pending,report):outcome('waiting-receipt',latest.state,pending);
  }catch(error){
   if(!(error instanceof CheckpointConflict)||attempt===2){
    report(publicationFailureDiagnostic(error,phase));
    throw error;
   }
   // Re-read the authoritative state; do not replay stale writes.
  }
 }
}

// At most two cycle invocations per workflow, distinct from bounded CAS retries within a cycle.
export async function runBoundedPublication(options,{cycle=runPublicationCycle}={}){
 if(options.mode==='disabled')return cycle(options);
 const hadPending=!options.receiptOnly&&!!pendingPublication((await options.store.read()).state);
 const first=await cycle(options);
 if(!hadPending||first.status!=='confirmed')return first;
 options.report?.({event:'chiteko-recovered-before-scan',sequence:first.sequence});
 return cycle(options);
}

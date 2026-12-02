import {fingerprint} from './engine.mjs';
import {fitsFreeLimit,generateDraft,editorialModels as models,providerFamily,reserveUnits} from './hybrid-providers.mjs';
import {appendRevision,benchmarkCases,commitEditorialState,comparisonChoices,pruneEditorialState,
  reservedEditorialCall,stateOf} from './hybrid-runner.mjs';
import {articleUnits,auditPrompt,applyNativeEdits,compareNativeCopies,NATIVE_POLICY,NATIVE_VERSION,localNativeIssues,nativeDraftPrompt,
  nativePlan,nativeQuality,repairPrompt,verifyNativeAudit} from './native-copy.mjs';
import {measureCopy} from './hybrid-copy.mjs';

const DAY=86400000;
export const RELIABILITY_VERSION='3.4.1';
const AUDIT_PROTOCOL='keyed-verdicts-1';
const MAX_CALLS_PER_RUN=4;
const MAX_PUBLICATION_CALLS=8, MAX_ARTICLES_PER_RUN=3, MAX_SCAN=12;
const repairBatch=task=>task.issues.slice(task.repairPatch?.length??0,(task.repairPatch?.length??0)+3);
const usesCurrentModels=task=>['writer','continuation','editor','verifier'].every(role=>!task[role] || task.models?.[role]===models[task[role]]);
const makeTask=plan=>({key:plan.key,phase:'draft',calls:[],policy:NATIVE_POLICY,reliability:RELIABILITY_VERSION});
const terminal=new Set(['published','fallback','accepted']);
const retryable=new Set(['unavailable','quota','reserved','deferred','invalid-response']);
const maxAttempts=3;
const retryDelay=attempt=>120000*2**Math.min(attempt-1,3);
const tooSoon=(rows,now)=>rows.length>0&&now<(rows.at(-1).retryAt??rows.at(-1).at+retryDelay(rows.length));
const canRetry=rows=>!rows.length||(rows.length<maxAttempts&&retryable.has(rows.at(-1).status));
const independent=(id,...roles)=>roles.every(role=>!role||providerFamily(id)!==providerFamily(role));
const outageFailure=task=>/-failed$/u.test(task.reason??'')&&task.calls.some(call=>
  ['unavailable','quota','reserved','deferred','invalid-response'].includes(call.status));
function editorialState(state){
  state.native??={version:NATIVE_VERSION,jobs:{},benchmarks:{}};
  return state.native;
}
function evaluationState(state){
  const native=editorialState(state);
  if(native.evaluation===RELIABILITY_VERSION)return native;
  if(Object.keys(native.benchmarks).length||native.suite){
    const previous={version:native.evaluation??native.suite?.version??'3.2.1',
      benchmarks:native.benchmarks,comparisons:native.comparisons??{},suite:native.suite??null};
    if(native.previousEvaluation){
      native.evaluationHistory??={};
      native.evaluationHistory[native.previousEvaluation.version]=native.previousEvaluation;
    }
    native.previousEvaluation=previous;
    native.benchmarks={};
    delete native.comparisons;
    delete native.suite;
  }
  native.evaluation=RELIABILITY_VERSION;
  return native;
}
const routeDelay=(rows,id)=>{
  const recent=rows.filter(row=>row.provider===id&&row.outcome).slice(-6).reverse();
  const stopped=recent.findIndex(row=>!['unavailable','invalid-response'].includes(row.outcome));
  const streak=stopped<0?recent.length:stopped;
  return streak<2?0:recent[0].at+Math.min(30*60000,4*60000*2**(streak-2));
};
const splitReport=plan=>plan.type.endsWith('-report')&&plan.minimum>=2000;
export function providersFor(task,{production=false}={}){
  const writers=production?['groq','gemini-lite','cloudflare','gemini']:['groq','cloudflare','gemini'];
  if(task.phase==='expand')return [...new Set([task.writer,...writers])];
  if(task.phase==='draft')return writers;
  if(task.phase==='repair')return [...new Set(['groq',task.writer,'cloudflare','gemini','gemini-lite'])]
    .filter(provider=>independent(provider,task.verifier));
  return ['gemini-lite','gemini','cloudflare','groq'].filter(provider=>independent(provider,task.writer,...(task.writers??[]),task.editor,...(task.editors??[])));
}
// Preserve role preference unless a provider is close to its internal daily cap.
// Reservation remains the authoritative per-minute, per-day and shared-family guard.
export function rankNativeRoutes(route,config,usage,now){
  const pressure=id=>{
    const p=config[id],family=providerFamily(id),window=family==='gemini'?DAY+3600000:DAY;
    const rows=usage.filter(r=>r.provider===id&&r.at>now-window);
    const fraction=(used,limit)=>limit?used/Math.floor(limit*0.8):0;
    const sum=key=>rows.reduce((n,row)=>n+row.units[key],0);
    return Math.max(fraction(rows.length,p.limits.rpd),fraction(sum('tokens'),p.limits.tpd),fraction(sum('neurons'),p.limits.neurons));
  };
  return route.map((id,index)=>({id,index,pressure:pressure(id)})).sort((a,b)=>
    Number(a.pressure>=0.85)-Number(b.pressure>=0.85)||a.index-b.index).map(row=>row.id);
}
function promptFor(task,plan,id){
  if(task.phase==='draft'||task.phase==='expand')return nativeDraftPrompt(plan,{
    compact:id==='groq'||id==='gemini-lite'||plan.maximum<=400,partial:task.phase==='draft'&&splitReport(plan),opening:task.phase==='expand'?task.opening:undefined,
    feedback:task.lengthFeedback?.phase===task.phase?task.lengthFeedback:undefined});
  if(task.phase==='repair')return repairPrompt(task.repairBase??task.original,plan,repairBatch(task));
  return auditPrompt(task.revised||task.original,plan,{keyed:id!=='groq'});
}
function outputLimit(task,plan,id){
  if(task.phase==='draft'||task.phase==='expand'){
    const target=splitReport(plan)?Math.ceil(plan.maximum/2):plan.maximum;
    return Math.min(id==='groq'?3500:6100,Math.max(850,Math.ceil(target*1.15)+300));
  }
  if(task.phase==='repair')return Math.min(2200,Math.max(550,repairBatch(task).length*300));
  return Math.min(4500,Math.max(providerFamily(id)==='gemini'?1300:850,articleUnits(task.revised||task.original).length*48+350));
}
function acceptResponse(task,phase,id,response,plan){
  if(response.status!=='ok')return response.status;
  delete task.responseIssue;
  if(phase==='draft'||phase==='expand'){
    const partial=phase==='draft'&&splitReport(plan);
    const draft=phase==='expand'&&response.draft&&Object.keys(response.draft).length===1&&Array.isArray(response.draft.paragraphs)
      ?{...task.opening,paragraphs:[...task.opening.paragraphs,...response.draft.paragraphs]}:
      phase==='expand'?null:response.draft;
    const checked=nativeQuality(draft,partial?{...plan,minimum:Math.ceil(plan.minimum/2),maximum:Math.ceil(plan.maximum/2)}:plan);
    if(checked.reason){
      task.responseIssue=checked.reason;
      task.lengthFeedback={phase,reason:checked.reason,characters:checked.characters??null};
      return 'invalid-response';
    }
    delete task.lengthFeedback;
    if(partial){
      task.opening=checked.copy;
      task.writer=id;
      task.models={writer:models[id]};
      task.phase='expand';
      return 'accepted';
    }
    task.original=checked.copy;
    if(phase==='expand'){
      task.writers=[...new Set([task.writer,id])];
      task.continuation=id;
      task.models.continuation=models[id];
    }else{
      task.writer=id;
      task.models={writer:models[id]};
    }
    task.phase='audit';
    return 'accepted';
  }
  if(phase==='repair'){
    const baseCopy=task.repairBase??task.original, batch=repairBatch(task);
    const partial=applyNativeEdits(baseCopy,batch,response.draft);
    if(!partial){
      task.responseIssue='invalid-targeted-edit';return 'invalid-response';
    }
    const priorUnits=new Map(articleUnits(baseCopy).map(u=>[u.id,u.text]));
    const untouchedIssues=new Set(localNativeIssues(baseCopy,plan).filter(i=>!batch.some(b=>b.id===i.id)).map(i=>priorUnits.get(i.id)));
    const partialUnits=new Map(articleUnits(partial).map(u=>[u.id,u.text]));
    if(localNativeIssues(partial,plan).some(i=>!untouchedIssues.has(partialUnits.get(i.id)))){
      task.responseIssue='edit-factual-conflict';return 'invalid-response';
    }
    const accumulated=[...(task.repairPatch??[]),...response.draft.edits];
    if(accumulated.length<task.issues.length){
      task.repairPatch=accumulated;
      task.editors=[...new Set([...(task.editors??[]),id])];
      return 'accepted';
    }
    const revised=applyNativeEdits(baseCopy,task.issues,{edits:accumulated});
    const quality=revised&&nativeQuality(revised,plan);
    if(!revised||quality.reason){
      task.responseIssue=quality?.reason??'invalid-targeted-edit';
      return 'invalid-response';
    }
    const amendedIds=new Set(task.issues.map(issue=>issue.id));
    const base=task.repairBase??task.original;
    const before=new Map(articleUnits(base).map(unit=>[unit.id,unit.text]));
    const remaining=new Set(localNativeIssues(base,plan)
      .filter(issue=>!amendedIds.has(issue.id)).map(issue=>before.get(issue.id)));
    const after=new Map(articleUnits(revised).map(unit=>[unit.id,unit.text]));
    if(localNativeIssues(revised,plan).some(issue=>!remaining.has(after.get(issue.id)))){
      task.responseIssue='edit-factual-conflict';
      return 'invalid-response';
    }
    delete task.repairPatch;
    task.revised=revised;
    task.editor=id;
    task.editors=[...new Set([...(task.editors??[]),id])];
    task.models.editor=models[id];
    task.editsAccepted=(task.editsAccepted??0)+1;
    task.phase='reaudit';
    return 'accepted';
  }
  const copy=task.revised||task.original;
  const checked=verifyNativeAudit(copy,plan,response.draft);
  task.auditProtocol=AUDIT_PROTOCOL;
  const verification={provider:id,status:checked.status,...(checked.reason?{reason:checked.reason}:{}),...(checked.issues?{issues:checked.issues}:{}),
    ...(checked.covered!==undefined?{covered:checked.covered}:{}),
    ...(checked.status!=='invalid-audit'?{review:response.draft}:{})};
  task[phase==='reaudit'?'reverification':'verification']=verification;
  if(checked.status==='invalid-audit'){task.responseIssue=checked.reason??'invalid-audit';return 'invalid-response';}
  task.verifier=id;
  task.models.verifier=models[id];
  if(checked.status==='accepted'){
    task.phase='accepted';
    task.quality={...nativeQuality(copy,plan).quality,supported:checked.covered,
      baselineCharacters:measureCopy(plan.base).characters,draftCharacters:measureCopy(task.original).characters,
      revisedCharacters:task.revised?measureCopy(task.revised).characters:null};
    task.retention=compareNativeCopies(task.original,copy,task.originalIssues??task.issues);
    if(task.retention.preserved!==task.retention.unchallenged){
      finishTask(task,'unaffected-copy-changed');
      return 'rejected';
    }
    task.audit=response.draft;
    return 'accepted';
  }
  if(task.phase==='reaudit'){
    if((task.editsAccepted??0)>=2 || !checked.issues.every(issue=>task.originalIssues?.some(first=>first.id===issue.id))){
      finishTask(task,'reverification-failed');
      return 'rejected';
    }
    task.repairBase=task.revised;
    task.issues=checked.issues;
  }else{
    task.issues=checked.issues;
    task.originalIssues=checked.issues;
  }
  delete task.repairPatch;
  task.repairRound=task.editsAccepted??0;
  task.phase='repair';
  return 'rejected';
}
function finishTask(task,reason){
  task.phase='fallback';
  task.reason=reason;
  delete task.wait;
}

async function execute({old,store,config,plan,scope,id,clock,generate,report,maxCalls=MAX_CALLS_PER_RUN,preparedArticles=[]}){
  let state=stateOf(old), used=0;
  let jobs=editorialState(state)[scope];
  jobs[id]??=makeTask(plan);
  let task=jobs[id];
  task.startedAt??=clock();
  if(scope==='benchmarks'){
    task.plan??=plan;
    task.edition=NATIVE_VERSION;
  }
  while(!terminal.has(task.phase)&&used<maxCalls){
    const phase=task.phase;
    let route=providersFor(task,{production:scope==='jobs'}).filter(provider=>config[provider] &&
      (!['draft','expand'].includes(phase) || Object.keys(config).some(other=>independent(other,provider,task.writer))) &&
      (phase!=='repair'||Object.keys(config).some(other=>independent(other,provider,task.writer,...(task.writers??[]),...(task.editors??[])))));
    if(scope==='jobs')route=rankNativeRoutes(route,config,state.usage,clock());
    if(task.calls.length>=12){finishTask(task,phase+'-retry-budget-exhausted');break;}
    if(!route.length){
      if(clock()-(task.startedAt??clock())>=2*DAY)finishTask(task,phase+'-no-independent-route');
      break;
    }
    let called=false, fitsAccount=false, eligible=false;
    let retryAt=null;
    for(const provider of route){
      const now=clock();
      const prompt=promptFor(task,plan,provider);
      let output=outputLimit(task,plan,provider);
      if(provider==='groq'&&['draft','expand'].includes(phase)){
        const headroom=Math.floor(config[provider].limits.tpm*0.8)-reserveUnits(config[provider],prompt,0).input;
        const floor=splitReport(plan)?Math.ceil(plan.minimum*0.61):550;
        output=Math.max(floor,Math.min(output,headroom));
      }
      if(provider==='groq'&&phase==='repair'){
        const headroom=Math.floor(config[provider].limits.tpm*0.8)-reserveUnits(config[provider],prompt,0).input;
        output=Math.max(350,Math.min(output,headroom));
      }
      const units=reserveUnits(config[provider],prompt,output);
      if(!fitsFreeLimit(config[provider],[],units,now))continue;
      fitsAccount=true;
      const batch=phase==='repair'?(task.repairPatch?.length??0):0;
      const attempts=task.calls.filter(c=>c.phase===phase&&c.provider===provider&&(c.round??0)===(task.repairRound??0)&&(c.batch??0)===batch);
      if(!canRetry(attempts))continue;
      eligible=true;
      const circuit=routeDelay(state.usage,provider);
      if(circuit>now){
        retryAt=Math.min(retryAt??circuit,circuit);
        continue;
      }
      if(tooSoon(attempts,now)){
        const next=attempts.at(-1).retryAt??attempts.at(-1).at+retryDelay(attempts.length);
        retryAt=Math.min(retryAt??next,next);
        continue;
      }
      // Preserve jobs for new articles in the prepared, not yet published ledger.
      pruneEditorialState(state,now,{articles:[...old.state.ledger.articles,...preparedArticles]});
      // A new article exists first in the prepared ledger, not the committed predecessor.
      jobs[id]=task;
      // Re-evaluate remaining shared and individual free quota before reservation.
      if(!fitsFreeLimit(config[provider],state.usage,units,now)){
        const relevant=state.usage.filter(row=>providerFamily(row.provider)===providerFamily(provider));
        const next=Math.min(...relevant.flatMap(row=>[row.at+60000,row.at+DAY,row.at+DAY+3600000,row.pauseUntil,row.sharedPauseUntil??0]).filter(at=>at>now));
        if(Number.isFinite(next))retryAt=Math.min(retryAt??next,next);
        continue;
      }
      const result=await reservedEditorialCall({old,store,state,provider:config[provider],
        key:fingerprint([NATIVE_VERSION,scope,plan.key,phase,batch]),prompt,output,clock,generate:async(...args)=>{
          const answer=await generate(...args);
          if(!retryable.has(answer.status))return answer;
          const pauseMs=Math.max(retryDelay(attempts.length+1),answer.retryAfterMs??0,answer.pauseMs??0);
          return {...answer,pauseMs};
        },
        onReserve:at=>task.calls.push({provider,phase,at,round:task.repairRound??0,batch,status:'reserved'})});
      if(!result)continue;
      used++;
      called=true;
      ({old,state}=result);
      jobs=state.native[scope];
      task=jobs[id];
      const status=acceptResponse(task,phase,provider,result.response,plan);
      task.calls.at(-1).status=status;
      const call=task.calls.at(-1);
      call.tokens=result.response.tokens??null;
      call.model=models[provider];
      if(retryable.has(status))call.retryAt=clock()+Math.max(retryDelay(attempts.length+1),result.response.pauseMs??0);
      if(result.response.diagnostic)call.diagnostic=result.response.diagnostic;
      if(result.response.status==='ok'&&task.responseIssue)call.validation=task.responseIssue;
      if(task.lengthFeedback?.phase===phase)call.qualityFeedback={...task.lengthFeedback};
      if(retryable.has(status))task.wait={phase,reason:status,retryAt:call.retryAt};
      else delete task.wait;
      const verification=result.response.status==='ok'?(phase==='audit'?task.verification:phase==='reaudit'?task.reverification:null):null;
      report({event:'chiteko-native-attempt',scope,id,phase,provider,status,retryAt:call.retryAt??null,tokens:result.response.tokens??null,
        diagnostic:call.diagnostic??null,validation:call.validation??null,qualityFeedback:call.qualityFeedback??null,
        verification:verification?{status:verification.status,reason:verification.reason??null,issues:verification.issues??[]}:null});
      break;
    }
    if(!called){
      if(!fitsAccount)finishTask(task,phase+'-exceeds-free-request-budget');
      else if(!eligible)finishTask(task,phase+'-failed');
      else if(clock()-(task.startedAt??clock())>=2*DAY)finishTask(task,phase+'-wait-expired');
      else task.wait={phase,reason:'provider-or-quota-deferred',retryAt};
      break;
    }
  }
  return {old,state,task,used};
}

export function nativeRewritePlan(ledger,{firstPublished={}}={}){
  const list=ledger.articles.filter(e=>['active','archived'].includes(e.status));
  return list.map(entry=>{
    const plan=nativePlan(entry,ledger.snapshot,{historical:true});
    const old=measureCopy(entry.hybrid?.baseline||entry.article.ko);
    const current=measureCopy(entry.article.ko);
    const accepted=entry.hybrid?.edition===NATIVE_VERSION&&entry.hybrid.key===plan?.key;
    return {id:entry.id,status:accepted?'native-published':plan?'eligible':'source-review',firstAcceptedAt:entry.publishedAt,
      firstPublishedAt:firstPublished[entry.id]??null,latestUpdate:entry.updatedAt,important:!!entry.article.club&&!['schedule','video','video-update','lineup'].includes(entry.article.type),
      desired:plan?.desired??null,exception:plan?.sparse?'limited-evidence':plan?null:'unavailable-or-changed-evidence',
      before:old.characters,current:current.characters,retention:accepted?entry.hybrid.retention:null};
  });
}
export function rewriteSummary(rows){
  const major=rows.filter(row=>row.important&&row.desired?.[0]>=1200);
  const qualified=major.filter(row=>row.exception!=='limited-evidence');
  const rate=(sample,field)=>sample.length?Math.round(sample.filter(row=>row[field]<1200).length*1000/sample.length)/10:null;
  return {all:rows.length,eligible:rows.filter(r=>r.status==='eligible').length,sourceReview:rows.filter(r=>r.status==='source-review').length,
    nativePublished:rows.filter(r=>r.status==='native-published').length,major:major.length,
    shortBefore:rate(major,'before'),shortCurrent:rate(major,'current'),qualifiedShortBefore:rate(qualified,'before'),
    qualifiedShortCurrent:rate(qualified,'current'),majorEvidenceExceptions:major.length-qualified.length};
}

// Reuse only an exactly bound source plan and a structurally valid original.
 // Old policy audits and edits are never grandfathered into publication.
export function recoverNativeTask(existing,plan,now){
  if(!existing)return {...makeTask(plan),startedAt:now};
  if(existing.key===plan.key&&existing.policy===NATIVE_POLICY&&usesCurrentModels(existing)&&
     !['published','fallback'].includes(existing.phase)){
    return {...existing,reliability:RELIABILITY_VERSION};
  }
  const prior={policy:existing.policy,reliability:existing.reliability,key:existing.key,phase:existing.phase,
    original:existing.original??null,revised:existing.revised??null,opening:existing.opening??null,calls:existing.calls};
  const task={...makeTask(plan),startedAt:now,previousAttempt:prior};
  if(existing.policy==='factual-precision-3.3.2'&&existing.key===plan.previousPolicyKey&&
     existing.original&&existing.writer&&usesCurrentModels(existing)&&!nativeQuality(existing.original,plan).reason){
    task.original=existing.original;
    task.writer=existing.writer;
    task.writers=existing.writers??[existing.writer];
    task.models={writer:models[existing.writer]};
    if(existing.continuation){task.continuation=existing.continuation;task.models.continuation=models[existing.continuation];}
    task.phase='audit';
    task.recoveredFrom=existing.reliability??existing.policy;
  }
  return task;
}
export function nativeQueueOrder(work,jobs,at){
  const last=id=>Math.max(jobs[id]?.lastScannedAt??0,jobs[id]?.calls?.at(-1)?.at??0);
  const order=(a,b)=>last(a.entry.id)-last(b.entry.id)||Number(b.entry.updatedAt===at)-Number(a.entry.updatedAt===at)||
    Number(b.entry.article.club)-Number(a.entry.article.club)||b.entry.article.points-a.entry.article.points||a.entry.id.localeCompare(b.entry.id);
  const accepted=[],recovery=[],fresh=[];
  for(const item of work){
    const job=jobs[item.entry.id],phase=job?.phase;
    (phase==='accepted'?accepted:['repair','reaudit','audit','expand'].includes(phase)?recovery:fresh).push(item);
  }
  accepted.sort(order);recovery.sort(order);fresh.sort(order);
  const result=[...accepted];
  // Alternate resume and draft lanes; oldest-first inside each lane.
  while(recovery.length||fresh.length){
    if(recovery.length)result.push(recovery.shift());
    if(fresh.length)result.push(fresh.shift());
  }
  return result;
}
export async function improveNativeArticles({old,next,store,config,clock=Date.now,generate=generateDraft,report=()=>{}}){
  const at=next.stage.generatedAt;
  let state=stateOf(old), jobs=editorialState(state).jobs;
  const work=nativeQueueOrder(next.ledger.articles.map(entry=>({entry,plan:nativePlan(entry,next.ledger.snapshot,{historical:entry.publishedAt!==at})}))
    .filter(({entry,plan})=>plan&&entry.hybrid?.edition!==NATIVE_VERSION&&
      !(jobs[entry.id]?.key===plan.key&&jobs[entry.id]?.policy===NATIVE_POLICY&&
        jobs[entry.id]?.reliability===RELIABILITY_VERSION&&['published','fallback'].includes(jobs[entry.id].phase))),jobs,at);
  let used=0, served=0, scanned=0;
  const staged=[];
  for(const {entry,plan} of work){
    if(used>=MAX_PUBLICATION_CALLS||served>=MAX_ARTICLES_PER_RUN||scanned>=MAX_SCAN)break;
    scanned++;
    const existing=jobs[entry.id];
    if(existing?.key!==plan.key||existing?.policy!==NATIVE_POLICY||existing?.reliability!==RELIABILITY_VERSION||!usesCurrentModels(existing)){
      jobs[entry.id]=recoverNativeTask(existing,plan,clock());
    }
    jobs[entry.id].lastScannedAt=clock();
    const output=await execute({old:{...old,state:{...old.state,hybridEditorial:state}},store,config,plan,scope:'jobs',
      id:entry.id,clock,generate,report,maxCalls:Math.min(MAX_CALLS_PER_RUN,MAX_PUBLICATION_CALLS-used),preparedArticles:next.ledger.articles});
    old=output.old;state=output.state;jobs=editorialState(state).jobs;
    used+=output.used;
    if(output.used||['fallback','accepted'].includes(output.task.phase)){
      served++;
      if(output.task.phase==='accepted'){
        const task=output.task, copy=task.revised||task.original;
        // Fail closed at the public revision boundary; do not trust a task's
        // accepted label alone, especially when resuming stored work.
        if(task.key!==plan.key||task.policy!==NATIVE_POLICY||task.reliability!==RELIABILITY_VERSION||
          !task.verifier||!task.writer||!independent(task.verifier,task.writer,...(task.writers??[]),task.editor,...(task.editors??[]),task.continuation)||
          !usesCurrentModels(task)||nativeQuality(copy,plan).reason||
          verifyNativeAudit(copy,plan,task.audit).status!=='accepted'){
          finishTask(task,'publication-verification-failed');
        }else if(!task.retention||task.retention.preserved!==task.retention.unchallenged||task.retention.paragraphsBefore!==task.retention.paragraphsAfter||
          task.retention.final!==fingerprint(copy)){
          finishTask(task,'unaffected-copy-changed');
        }else{
          appendRevision(entry,copy,at);
          entry.hybrid={edition:NATIVE_VERSION,key:plan.key,output:fingerprint(copy),baseline:plan.base,
            provider:task.writer,models:task.models,quality:task.quality,retention:task.retention};
          // Persist accepted until the ledger revision is committed atomically.
          staged.push(entry.id);
        }
      }
      // A crash before final publication can resume accepted work without another API call.
      old=await commitEditorialState(store,old,state);
    }
  }
  if(scanned){
    for(const id of staged)jobs[id].phase='published';
    next.hybridEditorial=state;
    report({event:'chiteko-native-queue',scanned,served,calls:used,staged:staged.length,remaining:Math.max(0,work.length-scanned)});
  }
  return old;
}

function category(entry,plan){
  if(plan.sparse)return 'sparse';
  if(plan.type.endsWith('-report'))return 'report';
  if(entry.id.startsWith('analysis:league:'))return 'race';
  if(entry.article.competition!=='league'&&entry.article.competition!=='video')return 'cup';
  return entry.sourceFact?.result?'result':'preview';
}
export function nativeBenchmarkDigest(state){
  const cases=state?.native?.benchmarks||{};
  const rows=benchmarkCases.map(kind=>cases[kind]);
  if(rows.some(task=>task?.edition!==NATIVE_VERSION||task.policy!==NATIVE_POLICY||task.phase!=='accepted'||task.reliability!==RELIABILITY_VERSION||!task.verifier||!independent(task.verifier,task.writer,...(task.writers??[]),task.editor,...(task.editors??[]))||!usesCurrentModels(task)||!task.retention||task.retention.preserved!==task.retention.unchallenged))return null;
  return fingerprint([RELIABILITY_VERSION,models,rows.map(task=>[task.key,task.models,task.retention.final,task.audit])]);
}
// Explicitly selected release policy: every eligible article enters the existing
// independent-audit pipeline, not an unconditional approval of any generated copy.
// The reviewed-suite mode remains the default for other callers.
export function nativeApproved(env,state,config){
  if(env.CHITEKO_EDITORIAL_NATIVE_ENABLED!=='true'||env.CHITEKO_EDITORIAL_ROLLBACK==='true'||
    new Set(Object.keys(config).map(providerFamily)).size<2)return false;
  if(env.CHITEKO_EDITORIAL_NATIVE_RELEASE_MODE==='per-article')return true;
  if(env.CHITEKO_EDITORIAL_NATIVE_RELEASE_MODE&&env.CHITEKO_EDITORIAL_NATIVE_RELEASE_MODE!=='reviewed-suite')return false;
  const digest=nativeBenchmarkDigest(state);
  return !!digest&&env.CHITEKO_EDITORIAL_NATIVE_REVIEW===digest;
}
export async function runNativeBenchmark({old,store,kind,config,report=()=>{},clock=Date.now,generate=generateDraft}){
  if(!benchmarkCases.includes(kind))throw Error('Unknown editorial comparison case');
  if(new Set(Object.keys(config).map(providerFamily)).size<2)return {status:'benchmark-needs-independent-providers',kind};
  const state=stateOf(old), evaluation=evaluationState(state), jobs=evaluation.benchmarks, ledger=old.state.ledger;
  if(!ledger.snapshot)return {status:'benchmark-awaiting-source',kind};
  const current=jobs[kind];
  const sameEdition=current?.edition===NATIVE_VERSION;
  const sameModels=sameEdition&&current.policy===NATIVE_POLICY&&usesCurrentModels(current);
  if(sameModels&&current.phase==='accepted'&&current.reliability===RELIABILITY_VERSION)return {status:'benchmark-accepted',kind,digest:nativeBenchmarkDigest(state)};
  const chooseCase=entries=>entries.map(entry=>({entry,plan:nativePlan(entry,ledger.snapshot,{historical:true})}))
    .filter(row=>row.plan&&category(row.entry,row.plan)===kind).sort((a,b)=>b.plan.available-a.plan.available)[0]?.plan;
  const previousId=evaluation.previousEvaluation?.benchmarks?.[kind]?.plan?.id;
  const pinnedId=current?.plan?.id??previousId;
  const availableEntries=[...ledger.articles,...comparisonChoices(ledger).map(item=>item.entry)];
  const pinnedEntry=pinnedId?availableEntries.find(entry=>entry.id===pinnedId):null;
  const plan=sameModels?current.plan:pinnedId
    ?pinnedEntry&&nativePlan(pinnedEntry,ledger.snapshot,{historical:true})
    :chooseCase(ledger.articles)||chooseCase(availableEntries);
  if(!plan)return {status:pinnedId?'benchmark-pinned-source-unavailable':'benchmark-no-case',kind};
  if(sameModels&&current.original&&current.reliability!==RELIABILITY_VERSION){
    const resume=current.revised?'reaudit':'audit';
    if(current.phase==='fallback'&&!outageFailure(current)&&current.reason!=='reverification-failed')
      return {status:'benchmark-fallback',kind};
    const calls=current.calls.filter(call=>call.phase===resume);
    jobs[kind]={...current,phase:resume,reason:null,wait:null,failedAt:null,startedAt:clock(),reliability:RELIABILITY_VERSION,
      calls:current.calls.filter(call=>call.phase!==resume),previousFailures:[...(current.previousFailures||[]),
        {at:current.failedAt??null,reason:'reliability-audit-resume',calls,draft:fingerprint(current.original)}].slice(-3)};
  }else if(!sameModels){
    
    jobs[kind]={...makeTask(plan),plan,edition:NATIVE_VERSION,previousFailures:current?[
      ...(current.previousFailures||[]),{at:current.failedAt??null,reason:current.reason??'policy-replay',calls:current.calls,
        draft:current.original?fingerprint(current.original):null,issues:current.issues??[],
        reverification:current.reverification?{status:current.reverification.status,issues:current.reverification.issues??[]}:null}
    ].slice(-3):[]};
  }
  if(jobs[kind].phase==='fallback')return {status:'benchmark-fallback',kind};
  const output=await execute({old:{...old,state:{...old.state,hybridEditorial:state}},store,config,plan,scope:'benchmarks',
    id:kind,clock,generate,report});
  const task=output.task;
  if(task.phase==='fallback')task.failedAt=clock();
  if(output.used || task.phase==='fallback' || task.wait || task.reliability!==current?.reliability)await commitEditorialState(store,output.old,output.state);
  return {status:'benchmark-'+task.phase,kind,digest:nativeBenchmarkDigest(output.state),
    ...(task.wait?{wait:task.wait}:{}),
    ...(task.quality?{quality:task.quality,retention:task.retention}: {})};
}

export const NATIVE_SUITE_INTERVAL_MS=10*60*1000;
export async function runNativeSuite({old,store,config,report=()=>{},clock=Date.now,start=false,generate=generateDraft,eventKey=null}){
  const state=stateOf(old);
  const native=start?evaluationState(state):editorialState(state);
  if(native.evaluation!==RELIABILITY_VERSION)return null;
  if(start&&!native.suite?.active){
    if(native.suite?.version===RELIABILITY_VERSION)return {status:'benchmark-suite-finished',outcomes:native.suite.outcomes};
    native.suite={version:RELIABILITY_VERSION,active:true,startedAt:clock(),round:0,outcomes:{}};
    old=await commitEditorialState(store,old,state);
  }else if(!native.suite?.active)return null;
  const suite=structuredClone(old.state.hybridEditorial.native.suite);
  if(suite.round>=18||clock()-suite.startedAt>=2*DAY){
    suite.active=false;
  }else{
    const now=clock();
    const last=suite.lastRoundStartedAt??(suite.round>0?suite.startedAt:null);
    const seen=suite.resumeKeys??[];
    const duplicate=eventKey!==null&&seen.includes(eventKey);
    if(duplicate||(last!==null&&now-last<NATIVE_SUITE_INTERVAL_MS)){
      const result={status:duplicate?'benchmark-suite-duplicate':'benchmark-suite-cooldown',round:suite.round,
        retryAt:last===null?null:last+NATIVE_SUITE_INTERVAL_MS,outcomes:suite.outcomes};
      report({event:'chiteko-native-suite',...result});
      return result;
    }
    // Claim the round before any provider call. CAS prevents concurrent claims.
    // Existing 3.2 suites need no reset; the optional fields are additive.
    const round=suite.round;
    suite.round++;
    suite.lastRoundStartedAt=now;
    if(eventKey!==null)suite.resumeKeys=[...seen,eventKey].slice(-18);
    const claimed=stateOf(old);
    editorialState(claimed).suite=structuredClone(suite);
    old=await commitEditorialState(store,old,claimed);
    const ordered=benchmarkCases.map((_,index)=>benchmarkCases[(index+round*2)%benchmarkCases.length]);
    for(const kind of ordered.filter(kind=>!['benchmark-accepted','benchmark-fallback','benchmark-no-case',
      'benchmark-pinned-source-unavailable'].includes(suite.outcomes[kind]?.status)).slice(0,2)){
      const result=await runNativeBenchmark({old,store,kind,config,report,clock,generate});
      suite.outcomes[kind]=result;
      old=await store.read();
    }
    suite.active=benchmarkCases.some(kind=>!['benchmark-accepted','benchmark-fallback','benchmark-no-case',
      'benchmark-pinned-source-unavailable'].includes(suite.outcomes[kind]?.status));
  }
  const updated=stateOf(old);
  editorialState(updated).suite=suite;
  await commitEditorialState(store,old,updated);
  const result={status:suite.active?'benchmark-suite-pending':'benchmark-suite-finished',
    outcomes:suite.outcomes,digest:nativeBenchmarkDigest(updated)};
  report({event:'chiteko-native-suite',...result});
  return result;
}
export async function compareGeminiAudits({old,store,config,report=()=>{},clock=Date.now,generate=generateDraft}){
  let state=stateOf(old);
  const native=editorialState(state), task=native.benchmarks.result;
  if(!task?.original||!independent('gemini',task.writer,...(task.writers??[]),task.editor,...(task.editors??[])))return {status:'benchmark-no-independent-comparison-draft'};
  const copy=task.revised||task.original, key=fingerprint(copy), outcomes=native.comparisons?.[key]??{};
  for(const id of ['gemini','gemini-lite']){
    if(!config[id]||outcomes[id])continue;
    const result=await reservedEditorialCall({old,store,state,provider:config[id],key:fingerprint([RELIABILITY_VERSION,'compare',key]),
      prompt:auditPrompt(copy,task.plan,{keyed:true}),output:outputLimit(task,task.plan,id),clock,generate,
      onReserve:()=>{state.native.comparisons={[key]:{...outcomes,[id]:{status:'reserved'}}};}});
    if(!result)continue;
    ({old,state}=result);
    const response=result.response;
    const verdict=response.status==='ok'?verifyNativeAudit(copy,task.plan,response.draft):null;
    outcomes[id]={status:response.status,diagnostic:response.diagnostic??null,tokens:response.tokens??null,
      verdict:verdict?.status??null,issues:verdict?.issues??[]};
    state.native.comparisons={[key]:outcomes};
    old=await commitEditorialState(store,old,state);
    report({event:'chiteko-gemini-comparison',provider:id,...outcomes[id]});
  }
  return {status:Object.keys(outcomes).length===2?'benchmark-comparison-complete':'benchmark-comparison-pending',outcomes};
}

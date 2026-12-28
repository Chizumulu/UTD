import {newsPriority,publicationOrder} from './editorial-priority.mjs';
import {fingerprint} from './engine.mjs';
import {fitsFreeLimit,nextFreeLimitAt,generateDraft,editorialModels as models,providerFamily,reserveUnits} from './hybrid-providers.mjs';
import {appendRevision,benchmarkCases,commitEditorialState,comparisonChoices,pruneEditorialState,
  reservedEditorialCall,stateOf} from './hybrid-runner.mjs';
import {articleUnits,repeatedUnits,auditPrompt,compactGroqAudit,applyNativeEdits,compareNativeCopies,NATIVE_POLICY,NATIVE_VERSION,localNativeIssues,nativeDraftPrompt,
  nativePlan,nativeQuality,repairPrompt,verifyNativeAudit} from './native-copy.mjs';
import {measureCopy} from './hybrid-copy.mjs';

const DAY=86400000;
export const RELIABILITY_VERSION='3.4.1';
const AUDIT_PROTOCOL='keyed-verdicts-1';
const MAX_CALLS_PER_RUN=4;
const MAX_PUBLICATION_CALLS=8, MAX_ARTICLES_PER_RUN=3, MAX_SCAN=12;
const draftRepairReasons=new Set(['under-length','over-length','repeated-copy']);
function draftQualityIssues(copy,reason,plan){
  const body=articleUnits(copy).filter(unit=>unit.paragraph!==undefined);
  const repetitions=repeatedUnits(body,plan);
  const select=reason==='under-length'
    ? body.filter((unit,i)=>body[i+1]?.paragraph!==unit.paragraph)
    : [...body].sort((a,b)=>b.text.length-a.text.length);
  return (reason==='repeated-copy'&&repetitions.length?repetitions:select.slice(0,3)).map(({id})=>({id,reason}));
}
const lastBadRepair=task=>task.calls.findLast(call=>call.phase==='repair'&&
  call.status==='invalid-response'&&(call.round??0)===(task.repairRound??0)&&
  (call.batch??0)===(task.repairPatch?.length??0));
function repairBatch(task){
  const offset=task.repairPatch?.length??0;
  const reason=lastBadRepair(task)?.validation;
  const split=reason==='invalid-targeted-edit'||reason==='edit-factual-conflict';
  return task.issues.slice(offset,offset+(split?1:3));
}
function retryAdvice(task){
  const failure=lastBadRepair(task);
  if(!failure)return;
  switch(failure.validation){
    case 'edit-factual-conflict':return '직전 교정에 사실 오류가 있었다. 해당 경기의 근거로만 다시 쓴다.';
    case 'under-length':return '직전 본문이 '+(task.repairLength?.shortBy??0)+'자 부족했다. minimumAdded를 채운다.';
    case 'over-length':return '직전 교정이 너무 길었다. 문장을 더 짧게 쓴다.';
    case 'repeated-copy':return '직전 교정이 다른 문장과 중복됐다. 별개의 근거를 쓴다.';
    default:return 'units의 ID마다 원문과 다른 교정문을 하나씩 쓴다. ID와 text 외 필드는 넣지 않는다.';
  }
}

// Only optional background may be omitted from a writer request. Never trim
// cited or missing evidence, the requested units, or the independent review.
export function fitRepairPrompt(provider,prompt,output){
  const budget=Math.floor(provider.limits.tpm*0.8);
  if(reserveUnits(provider,prompt,output).tokens<=budget)return prompt;
  const data=JSON.parse(prompt.data);
  const pinned=new Set(data.issues.flatMap(i=>[...(i.cited??[]),...(i.refs??[])]));
  for(const kind of ['calculated-and-reported-context','recorded-context']){
    data.facts=data.facts.filter(f=>f.required||pinned.has(f.id)||f.kind!==kind);
    prompt={...prompt,data:JSON.stringify(data)};
    if(reserveUnits(provider,prompt,output).tokens<=budget)break;
  }
  return prompt;
}
const usesCurrentModels=task=>['writer','continuation','editor','verifier'].every(role=>!task[role] || task.models?.[role]===models[task[role]]);
const makeTask=plan=>({key:plan.key,phase:'draft',calls:[],policy:NATIVE_POLICY,reliability:RELIABILITY_VERSION});
const terminal=new Set(['published','fallback','accepted']);
const auditBinding=(task,plan,copy)=>fingerprint([
  plan.key,NATIVE_POLICY,AUDIT_PROTOCOL,copy,plan.facts,task.models?.verifier,task.audit
]);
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
function providersFor(task){
  if(task.phase==='expand')return [...new Set([task.writer,'groq','gemini-lite','cloudflare','gemini'])];
  if(task.phase==='draft')return ['groq','gemini-lite','cloudflare','gemini'];
  if(task.phase==='repair')return [...new Set(['groq',task.writer,'cloudflare','gemini','gemini-lite'])]
    .filter(provider=>independent(provider,task.verifier));
  return ['gemini-lite','gemini','cloudflare','groq'].filter(provider=>independent(provider,task.writer,...(task.writers??[]),task.editor,...(task.editors??[])));
}
// Preserve role preference unless a provider is close to its internal daily cap.
// Reservation remains the authoritative per-minute, per-day and shared-family guard.
export function rankNativeRoutes(route,config,usage,now){
  const pressure=id=>{
    const provider=config[id], family=providerFamily(id);
    const window=family==='gemini'?DAY+3600000:DAY;
    const recent=usage.filter(row=>row.at>now-window);
    const ratio=(rows,limits)=>{
      const fraction=(used,limit)=>limit?used/Math.floor(limit*0.8):0;
      const sum=key=>rows.reduce((n,row)=>n+row.units[key],0);
      return Math.max(fraction(rows.length,limits.rpd),fraction(sum('tokens'),limits.tpd),fraction(sum('neurons'),limits.neurons));
    };
    const own=ratio(recent.filter(row=>row.provider===id),provider.limits);
    const shared=provider.sharedLimits&&ratio(recent.filter(row=>providerFamily(row.provider)===family),provider.sharedLimits);
    return Math.max(own,shared??0);
  };
  return route.map((id,index)=>({id,index,pressure:pressure(id)})).sort((a,b)=>
    Number(a.pressure>=0.85)-Number(b.pressure>=0.85)||a.index-b.index).map(row=>row.id);
}
function promptFor(task,plan,id,publication=false){
  if(task.phase==='draft'||task.phase==='expand')return nativeDraftPrompt(plan,{
    compact:true,partial:task.phase==='draft'&&splitReport(plan),opening:task.phase==='expand'?task.opening:undefined,
    feedback:task.lengthFeedback?.phase===task.phase?task.lengthFeedback:undefined});
  if(task.phase==='repair')return repairPrompt(task.repairBase??task.original,plan,repairBatch(task),
    {minimumAdded:publication?minimumRepairExpansion(task,plan):0,
      structured:publication&&id!=='groq',retry:publication?retryAdvice(task):undefined});
  const compactSchema=publication&&providerFamily(id)==='gemini';
  return auditPrompt(task.revised||task.original,plan,{keyed:id!=='groq'&&!compactSchema,compactSchema});
}
function minimumRepairExpansion(task,plan){
  const batch=repairBatch(task);
  const patch=task.repairPatch??[];
  const finalBatch=patch.length+batch.length===task.issues.length;
  if(!finalBatch&&!batch.some(issue=>[issue.reason,...(issue.reasons??[])].includes('under-length')))return 0;
  const base=task.repairBase??task.original;
  // Size this batch against the retained body after earlier edits and the
  // removal of the sentences it replaces. A valid original can become short.
  const remove=batch.filter(issue=>issue.id.startsWith('p')).map(({id})=>({id,text:null}));
  const retained=applyNativeEdits(base,[...task.issues.slice(0,patch.length),...remove],{edits:[...patch,...remove]});
  return Math.max(0,plan.minimum-measureCopy(retained??base).characters);
}
function outputLimit(task,plan,id,publication=false){
  if(task.phase==='draft'||task.phase==='expand'){
    const target=splitReport(plan)?Math.ceil(plan.maximum/2):
      plan.type==='weekly-report'?Math.min(plan.maximum,plan.minimum+800):plan.maximum;
    return Math.min(id==='groq'?3500:6100,Math.max(850,Math.ceil(target*1.15)+300));
  }
  if(task.phase==='repair')return Math.min(2200,Math.max(550,repairBatch(task).length*300)+(publication?Math.ceil(minimumRepairExpansion(task,plan)*1.3):0));
  return Math.min(4500,Math.max(providerFamily(id)==='gemini'?1300:850,articleUnits(task.revised||task.original).length*48+350));
}
function acceptResponse(task,phase,id,response,plan,{salvage=false}={}){
  if(response.status!=='ok')return response.status;
  delete task.responseIssue;
  delete task.repairLength;
  if(phase==='draft'||phase==='expand'){
    const partial=phase==='draft'&&splitReport(plan);
    const draft=phase==='expand'&&response.draft&&Object.keys(response.draft).length===1&&Array.isArray(response.draft.paragraphs)
      ?{...task.opening,paragraphs:[...task.opening.paragraphs,...response.draft.paragraphs]}:
      phase==='expand'?null:response.draft;
    const checked=nativeQuality(draft,partial?{...plan,minimum:Math.ceil(plan.minimum/2),maximum:Math.ceil(plan.maximum/2)}:plan);
    if(checked.reason&&!(salvage&&!partial&&draftRepairReasons.has(checked.reason))){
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
    task.original=checked.copy??draft;
    if(checked.reason)task.draftQuality=checked.reason;
    else delete task.draftQuality;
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
    const accumulated=[...(task.repairPatch??[]),...(Array.isArray(response.draft?.edits)?response.draft.edits:[])];
    const applied=task.issues.slice(0,accumulated.length);
    const partial=applyNativeEdits(baseCopy,batch,response.draft)&&applyNativeEdits(baseCopy,applied,{edits:accumulated});
    if(!partial||partial.paragraphs.length!==baseCopy.paragraphs.length){
      task.responseIssue='invalid-targeted-edit';return 'invalid-response';
    }
    const priorUnits=new Map(articleUnits(baseCopy).map(u=>[u.id,u.text]));
    const untouchedIssues=new Set(localNativeIssues(baseCopy,plan).filter(i=>!applied.some(b=>b.id===i.id)).map(i=>priorUnits.get(i.id)));
    const partialUnits=new Map(articleUnits(partial).map(u=>[u.id,u.text]));
    if(localNativeIssues(partial,plan).some(i=>!untouchedIssues.has(partialUnits.get(i.id)))){
      task.responseIssue='edit-factual-conflict';return 'invalid-response';
    }
    if(accumulated.length<task.issues.length){
      task.repairPatch=accumulated;
      task.editors=[...new Set([...(task.editors??[]),id])];
      return 'accepted';
    }
    const revised=partial;
    const quality=revised&&nativeQuality(revised,plan);
    if(!revised||quality.reason){
      task.responseIssue=quality?.reason??'invalid-targeted-edit';
      if(quality?.reason==='under-length'||quality?.reason==='over-length'){
        task.repairLength={minimum:plan.minimum,maximum:plan.maximum,actual:quality.characters,
          shortBy:Math.max(0,plan.minimum-quality.characters)};
      }
      return 'invalid-response';
    }
    delete task.repairPatch;
    task.revised=revised;
    task.editor=id;
    task.editors=[...new Set([...(task.editors??[]),id])];
    task.models.editor=models[id];
    task.editsAccepted=(task.editsAccepted??0)+1;
    task.phase=task.preAuditCorrection?'audit':'reaudit';
    return 'accepted';
  }
  const copy=task.revised||task.original;
  const checked=verifyNativeAudit(copy,plan,response.draft);
  if(checked.status==='invalid-audit')task.responseIssue=checked.reason;
  task.auditProtocol=AUDIT_PROTOCOL;
  const verification={provider:id,status:checked.status,...(checked.reason?{reason:checked.reason}:{}),...(checked.issues?{issues:checked.issues}:{}),
    ...(checked.covered!==undefined?{covered:checked.covered}:{}),
    ...(checked.status!=='invalid-audit'?{review:response.draft}:{})};
  task[phase==='reaudit'?'reverification':'verification']=verification;
  if(checked.status==='invalid-audit')return 'invalid-response';
  task.verifier=id;
  task.models.verifier=models[id];
  if(checked.status==='accepted'&&!task.draftQuality){
    task.phase='accepted';
    task.quality={...nativeQuality(copy,plan).quality,supported:checked.covered,
      baselineCharacters:measureCopy(plan.base).characters,draftCharacters:measureCopy(task.original).characters,
      revisedCharacters:task.revised?measureCopy(task.revised).characters:null};
    task.retention=compareNativeCopies(task.original,copy,task.originalIssues??task.issues);
    if(task.retention.preserved!==task.retention.unchallenged){
      finishTask(task,'unaffected-copy-changed');
      return 'rejected';
    }
    delete task.preAuditCorrection;
    task.audit=response.draft;
    task.auditBinding=auditBinding(task,plan,copy);
    return 'accepted';
  }
  if(task.preAuditCorrection){
    const challenged=new Map(task.originalIssues.map(issue=>[issue.id,issue]));
    const originals=new Map(articleUnits(task.original).map(unit=>[unit.text,unit.id]));
    const current=new Map(articleUnits(copy).map(unit=>[unit.id,unit.text]));
    for(const issue of checked.issues??[]){
      const originalId=originals.get(current.get(issue.id));
      if(originalId)challenged.set(originalId,{...issue,id:originalId});
    }
    task.originalIssues=[...challenged.values()];
    task.repairBase=copy;
    task.issues=checked.issues;
    delete task.preAuditCorrection;
  }else if(task.phase==='reaudit'){
    if((task.editsAccepted??0)>=2 || !checked.issues.every(issue=>task.originalIssues?.some(first=>first.id===issue.id))){
      finishTask(task,'reverification-failed');
      return 'rejected';
    }
    task.repairBase=task.revised;
    task.issues=checked.issues;
  }else{
    const pending=new Map((checked.issues??[]).map(issue=>[issue.id,issue]));
    if(task.draftQuality){
      for(const issue of draftQualityIssues(copy,task.draftQuality,plan)){
        const prior=pending.get(issue.id);
        pending.set(issue.id,prior?{...prior,reasons:[...(prior.reasons??[prior.reason]),issue.reason]}:issue);
      }
      delete task.draftQuality;
    }
    task.issues=[...pending.values()];
    task.originalIssues=task.issues;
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

function prepareFirstAudit(task,plan){
  if(task.phase!=='audit'||!task.original||task.revised)return null;
  const local=localNativeIssues(task.original,plan);
  const defects=new Map(local.map(issue=>[issue.id,issue]));
  if(task.draftQuality){
    for(const issue of draftQualityIssues(task.original,task.draftQuality,plan)){
      const prior=defects.get(issue.id);
      defects.set(issue.id,prior?{...prior,reasons:[prior.reason,issue.reason]}:issue);
    }
  }
  if(!defects.size)return null;
  task.issues=[...defects.values()];
  task.originalIssues=task.issues;
  task.preAuditCorrection=true;
  task.repairRound=task.editsAccepted??0;
  delete task.wait;
  delete task.draftQuality;
  // A local deletion can only remove an explicit editorial instruction.
  const edits=task.issues.every(issue=>issue.id!=='title'&&issue.reason==='editorial-instruction-leak'&&!issue.reasons)
    ?task.issues.map(({id})=>({id,text:null})):null;
  const clean=edits&&applyNativeEdits(task.original,task.issues,{edits});
  if(clean&&clean.paragraphs.length===task.original.paragraphs.length&&!nativeQuality(clean,plan).reason){
    task.revised=clean;
    return 'local-deletion';
  }
  task.phase='repair';
  return 'targeted-repair';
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
  while(!terminal.has(task.phase)&&(used<maxCalls||task.phase==='deterministic')){
    if(task.phase==='deterministic'){
      const {phase,provider,draft}=task.pendingAudit;
      delete task.pendingAudit;
      task.phase=phase;
      const status=acceptResponse(task,phase,provider,{status:'ok',draft},plan);
      const call=task.calls.at(-1);
      call.status=status;
      if(task.responseIssue)call.validation=task.responseIssue;
      if(retryable.has(status)){
        const attempts=task.calls.filter(row=>row.provider===provider&&row.phase===phase&&row.round===call.round);
        call.retryAt=clock()+retryDelay(attempts.length);
        task.wait={phase,reason:status,retryAt:call.retryAt};
      }else delete task.wait;
      const verification=task[phase==='audit'?'verification':'reverification'];
      report({event:'chiteko-native-verification',scope,id,phase:'deterministic',provider,status,
        validation:call.validation??null,verification:{status:verification.status,reason:verification.reason??null,issues:verification.issues??[]}});
      old=await commitEditorialState(store,old,state);
      continue;
    }
    const publication=scope==='jobs';
    const preflight=publication&&prepareFirstAudit(task,plan);
    if(preflight){
      old=await commitEditorialState(store,old,state);
      report({event:'chiteko-preaudit-correction',id,action:preflight,reasons:task.issues.map(issue=>issue.reason)});
    }
    const phase=task.phase;
    let route=providersFor(task).filter(provider=>config[provider] &&
      (!['draft','expand'].includes(phase) || Object.keys(config).some(other=>independent(other,provider,task.writer))) &&
      (phase!=='repair'||Object.keys(config).some(other=>independent(other,provider,task.writer,...(task.writers??[]),...(task.editors??[])))));
    route=rankNativeRoutes(route,config,state.usage,clock());
    if(publication){
      const strikes=id=>task.calls.filter(c=>c.phase===phase&&c.provider===id&&
        c.status==='invalid-response'&&(c.round??0)===(task.repairRound??0)&&
        (c.batch??0)===(phase==='repair'?(task.repairPatch?.length??0):0)).length;
      route.sort((a,b)=>strikes(a)-strikes(b));
    }
    if(task.calls.length>=12){finishTask(task,phase+'-retry-budget-exhausted');break;}
    if(!route.length){
      if(clock()-(task.startedAt??clock())>=2*DAY)finishTask(task,phase+'-no-independent-route');
      else task.wait={phase,reason:'no-independent-route',retryAt:null};
      break;
    }
    let called=false, fitsAccount=false, eligible=false;
    let retryAt=null;
    for(const provider of route){
      const now=clock();
      let prompt=promptFor(task,plan,provider,publication);
      let output=outputLimit(task,plan,provider,publication);
      if(provider==='groq'&&['draft','expand'].includes(phase)){
        const headroom=Math.floor(config[provider].limits.tpm*0.8)-reserveUnits(config[provider],prompt,0).input;
        const floor=splitReport(plan)?Math.ceil(plan.minimum*0.61):550;
        output=Math.max(floor,Math.min(output,headroom));
      }
      if(provider==='groq'&&phase==='repair'){
        const floor=publication?Math.min(output,Math.max(350,Math.ceil(minimumRepairExpansion(task,plan)*1.3)+100)):350;
        if(publication)prompt=fitRepairPrompt(config[provider],prompt,floor);
        const headroom=Math.floor(config[provider].limits.tpm*0.8)-reserveUnits(config[provider],prompt,0).input;
        output=Math.max(floor,Math.min(output,headroom));
      }
      let units=reserveUnits(config[provider],prompt,output);
      if(publication&&provider==='groq'&&['audit','reaudit'].includes(phase)&&
         !fitsFreeLimit(config[provider],state.usage,units,now)){
        const compact=compactGroqAudit(prompt);
        const smaller=reserveUnits(config[provider],compact,output);
        if(smaller.tokens<units.tokens){
          prompt=compact;
          units=smaller;
        }
      }
      if(!fitsFreeLimit(config[provider],[],units,now)){
        report({event:'chiteko-route-skipped',id,provider,phase,reason:'request-exceeds-free-budget',reserved:units});
        continue;
      }
      fitsAccount=true;
      const batch=phase==='repair'?(task.repairPatch?.length??0):0;
      const attempts=task.calls.filter(c=>c.phase===phase&&c.provider===provider&&(c.round??0)===(task.repairRound??0)&&(c.batch??0)===batch);
      if(!canRetry(attempts))continue;
      eligible=true;
      const circuit=routeDelay(state.usage,provider);
      if(circuit>now){
        report({event:'chiteko-route-skipped',provider,phase,reason:'circuit-open',retryAt:circuit});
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
        const next=nextFreeLimitAt(config[provider],state.usage,units,now);
        if(next!==null)retryAt=Math.min(retryAt??next,next);
        report({event:'chiteko-route-skipped',id,provider,phase,reason:'free-budget-deferred',reserved:units,retryAt:next});
        continue;
      }
      const result=await reservedEditorialCall({old,store,state,provider:config[provider],
        key:fingerprint([NATIVE_VERSION,scope,plan.key,phase,batch]),prompt,output,clock,
        settleMeasured:publication||config[provider].measuredUsage,generate:async(...args)=>{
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
      const isAudit=['audit','reaudit'].includes(phase)&&result.response.status==='ok';
      if(isAudit){
        task.pendingAudit={phase,provider,draft:result.response.draft};
        task.phase='deterministic';
      }
      const status=isAudit?'accepted':acceptResponse(task,phase,provider,result.response,plan,{salvage:scope==='jobs'});
      task.calls.at(-1).status=status;
      const call=task.calls.at(-1);
      call.tokens=result.response.tokens??null;
      call.model=models[provider];
      if(retryable.has(status))call.retryAt=clock()+Math.max(retryDelay(attempts.length+1),result.response.pauseMs??0);
      if(result.response.diagnostic)call.diagnostic=result.response.diagnostic;
      if(result.response.status==='ok'&&task.responseIssue)call.validation=task.responseIssue;
      if(retryable.has(status))task.wait={phase,reason:status,retryAt:call.retryAt};
      else delete task.wait;
      old=await commitEditorialState(store,old,state);
      report({event:'chiteko-native-attempt',scope,id,phase,provider,status:isAudit?'awaiting-deterministic':status,
        retryAt:call.retryAt??null,tokens:result.response.tokens??null,inputTokens:result.response.input??null,
        outputTokens:result.response.output??null,reserved:units,charged:result.charged,repairLength:task.repairLength??null,
        promptBytes:Buffer.byteLength(prompt.system)+Buffer.byteLength(prompt.data)+
          (prompt.schema?Buffer.byteLength(JSON.stringify(prompt.schema)):0),
        diagnostic:call.diagnostic??null,validation:call.validation??task.draftQuality??null});
      break;
    }
    if(!called){
      if(!fitsAccount)finishTask(task,phase+'-exceeds-free-request-budget');
      else if(!eligible)finishTask(task,phase+'-failed');
      else if(clock()-(task.startedAt??clock())>=2*DAY)finishTask(task,phase+'-wait-expired');
      else task.wait={phase,reason:'provider-or-quota-deferred',retryAt:retryAt??clock()+30*60000};
      break;
    }
  }
  return {old,state,task,used};
}

export function nativeRewritePlan(ledger,{firstPublished={}}={}){
  const list=ledger.articles.filter(e=>e.article.type!=='column'&&['active','archived'].includes(e.status));
  return list.map(entry=>{
    const plan=nativePlan(entry,ledger.snapshot,{historical:true});
    const old=measureCopy(entry.hybrid?.baseline||entry.article.ko);
    const current=measureCopy(entry.article.ko);
    const accepted=entry.hybrid?.edition===NATIVE_VERSION&&[plan?.key,plan?.previousPolicyKey].includes(entry.hybrid.key);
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

// Repair only a missing boundary immediately before an unchanged, protected unit.
export function restoreMissingRepairBoundary(task,plan){
  if(task.phase!=='fallback'||task.reason!=='unaffected-copy-changed'||task.boundaryRestored||
    !task.original||!task.revised||!task.originalIssues?.length)return null;
  const disputed=new Set(task.originalIssues.map(issue=>issue.id));
  const original=articleUnits(task.original);
  const revised=structuredClone(task.revised);
  const present=new Set(articleUnits(revised).map(unit=>unit.text));
  let changed=false;
  for(let i=1;i<original.length;i++){
    const unit=original[i],prior=original[i-1];
    if(unit.paragraph===undefined||unit.paragraph!==prior.paragraph||disputed.has(unit.id)||
      !disputed.has(prior.id)||present.has(unit.text))continue;
    const paragraph=revised.paragraphs[unit.paragraph];
    const index=paragraph?.indexOf(unit.text)??-1;
    if(index<2||paragraph.indexOf(unit.text,index+1)!==-1||!/\s/u.test(paragraph[index-1]))continue;
    const left=paragraph.slice(0,index).trimEnd();
    if(/[.!?。！？]$/u.test(left))continue;
    revised.paragraphs[unit.paragraph]=left+'.'+paragraph.slice(left.length);
    changed=true;
  }
  if(!changed||nativeQuality(revised,plan).reason||localNativeIssues(revised,plan).length)return null;
  const retention=compareNativeCopies(task.original,revised,task.originalIssues);
  if(retention.preserved!==retention.unchallenged||retention.paragraphsBefore!==retention.paragraphsAfter)return null;
  return {...task,phase:'reaudit',reason:null,wait:undefined,revised,boundaryRestored:true,
    boundaryPrevious:{revised:task.revised,reverification:task.reverification??null},auditBinding:undefined};
}

function recheckSavedRepairs(task,plan){
  if(task.phase!=='repair'||!task.repairPatch?.length||task.supersededRepairPatch)return task;
  const invalid=new Set();
  for(const edit of task.repairPatch){
    if(edit.text!==null&&localNativeIssues({title:edit.text,subtitle:'',paragraphs:[]},plan).length)invalid.add(edit.id);
  }
  if(!invalid.size)return task;
  const kept=task.repairPatch.filter(edit=>!invalid.has(edit.id));
  const completed=new Set(kept.map(edit=>edit.id));
  return {...task,issues:[...task.issues.filter(issue=>completed.has(issue.id)),...task.issues.filter(issue=>!completed.has(issue.id))],
    supersededRepairPatch:task.repairPatch,repairPatch:kept,wait:undefined};
}

export function restorePublicationTask(existing,plan,now){
  if(!existing)return makeTask(plan);
  const sameEvidence=existing.key===plan.key&&existing.policy===NATIVE_POLICY;
  if(sameEvidence&&existing.reliability===RELIABILITY_VERSION&&existing.phase!=='fallback')return recheckSavedRepairs(existing,plan);
  const task={...existing,key:plan.key,policy:NATIVE_POLICY,reliability:RELIABILITY_VERSION};
  if(sameEvidence&&usesCurrentModels(task)&&task.phase!=='fallback')return task;
  // The previous copy remains the repair base even when evidence or the model route changes.
  // The current evidence and a fresh independent audit are required before release.
  task.previousAttempt={policy:existing.policy,phase:existing.phase,reason:existing.reason??null,calls:existing.calls,
    original:existing.original??null,revised:existing.revised??null,opening:existing.opening??null};
  task.calls=[];
  task.startedAt=now;
  for(const key of ['reason','wait','reopenAt','pendingAudit','repairPatch','audit','verification','reverification','responseIssue',
    'repairBase','repairRound','preAuditCorrection','auditBinding','originalIssues','issues','retention','quality','editsAccepted'])delete task[key];
  // A revised copy carries the original edit history. Resume its review on a
  // reliability-only upgrade; an evidence refresh must recheck the preserved original.
  const evidenceMatch=sameEvidence||
    existing.policy==='factual-precision-3.3.2'&&existing.key===plan.previousPolicyKey;
  if(evidenceMatch&&existing.revised&&existing.originalIssues){
    Object.assign(task,{phase:'reaudit',originalIssues:existing.originalIssues,editsAccepted:0});
  }else{
    delete task.revised;
    const quality=task.original&&nativeQuality(task.original,plan).reason;
    if(draftRepairReasons.has(quality))task.draftQuality=quality;
    else delete task.draftQuality;
    task.phase=task.original?'audit':task.opening?'expand':'draft';
  }
  return task;
}

const queueStage=phase=>({
  accepted:'publication',deterministic:'deterministic',repair:'correction',
  audit:'independent-audit',reaudit:'independent-audit',draft:'writing',expand:'writing'
})[phase];

export async function improveNativeArticles({old,next,store,config,clock=Date.now,generate=generateDraft,report=()=>{},clubResultsOnly=false,recoveryScheduling=false}){
  const at=next.stage.generatedAt;
  const now=clock();
  let state=stateOf(old), jobs=editorialState(state).jobs;
  const work=next.ledger.articles.filter(entry=>entry.article.type!=='column').filter(entry=>!clubResultsOnly || (entry.article.club && ['result','transfer'].includes(entry.article.type))).map(entry=>{
      const plan=nativePlan(entry,next.ledger.snapshot,{historical:entry.publishedAt!==at});
      // Keep the original evidence, identity and the existing acceptance checks.
      // Derive the same brief after a restart from the identical evidence.
      if(recoveryScheduling && plan &&
         ['result','schedule'].includes(plan.type) && !plan.club && !plan.facts.some(f=>
           !['fixture','story','recorded-context','calculated-and-reported-context'].includes(f.kind))){
        plan.sparse=true;
        plan.minimum=Math.min(plan.minimum,200);
        if(!jobs[entry.id]?.original || jobs[entry.id].original.paragraphs.join(' ').length<=400)plan.maximum=Math.min(plan.maximum,400);
      }
      return {entry,plan};
    })
    .map(row=>{
      const previous=jobs[row.entry.id];
      // One fresh attempt for a current story stranded on a pre-upgrade
      // repair. Preserve the old job until the new task is actually selected.
      const restart=row.plan&&newsPriority(row.entry,now)>=4&&previous&&
        !previous.freshDraftV4&&previous.key===row.plan.key&&
        ['repair','fallback'].includes(previous.phase)&&
        previous.calls.filter(c=>c.phase==='repair'&&c.status==='invalid-response').length>=2;
      return {...row,restart};
    })
    .map(row=>({...row,boundaryRecovery:row.plan&&jobs[row.entry.id]?.key===row.plan.key&&
      jobs[row.entry.id]?.policy===NATIVE_POLICY?restoreMissingRepairBoundary(jobs[row.entry.id],row.plan):null}))
    .filter(({entry,plan,boundaryRecovery,restart})=>plan&&entry.hybrid?.edition!==NATIVE_VERSION&&
      (restart||!(jobs[entry.id]?.key===plan.key&&jobs[entry.id]?.policy===NATIVE_POLICY&&
        jobs[entry.id]?.reliability===RELIABILITY_VERSION&&
        (jobs[entry.id].phase==='published'||!boundaryRecovery&&jobs[entry.id].phase==='fallback'&&
          (!jobs[entry.id].reopenAt||jobs[entry.id].reopenAt>now)))));
  const queues={publication:[],deterministic:[],correction:[],'independent-audit':[],writing:[]};
  const readyQueues=Object.fromEntries(Object.keys(queues).map(stage=>[stage,[]]));
  for(const row of work){
    const existing=jobs[row.entry.id];
    row.task=row.boundaryRecovery??(row.restart?{...makeTask(row.plan),freshDraftV4:true,
      previousAttempt:{phase:existing.phase,reason:existing.reason??null,calls:existing.calls,original:existing.original??null}}:
      restorePublicationTask(existing,row.plan,now));
    if(!existing)row.task.freshDraftV4=true;
    const stage=queueStage(row.task.phase)??'writing';
    queues[stage].push(row);
    // After all routes have been inspected, respect the saved retry time.
    // A task restored against new evidence still gets a fresh evaluation.
    const wait=row.task.wait;
    if(row.task===existing&&wait?.reason==='provider-or-quota-deferred'&&
      Math.min(wait.retryAt,(row.task.lastScannedAt??0)+30*60000)>now)continue;
    readyQueues[stage].push(row);
  }
  const last=task=>Math.max(task.lastScannedAt??0,task.calls.at(-1)?.at??0);
  for(const queue of Object.values(readyQueues))queue.sort((a,b)=>{
    const overdue=row=>now-(row.task.queuedAt??Date.parse(row.entry.publishedAt))>=DAY;
    return Number(overdue(b))-Number(overdue(a))||
      (overdue(a)?last(a.task)-last(b.task):0)||
      Number(b.entry.article.club)-Number(a.entry.article.club)||last(a.task)-last(b.task)||
      b.entry.article.points-a.entry.article.points||a.entry.id.localeCompare(b.entry.id);
  });
  const queueDepth=Object.fromEntries(Object.entries(queues).map(([stage,rows])=>[stage,rows.length]));
  const ages=work.map(({task})=>task.queuedAt).filter(Number.isFinite).map(at=>Math.max(0,now-at)).sort((a,b)=>a-b);
  const age=q=>ages.length?ages[Math.ceil(ages.length*q)-1]:null;
  const queueAgeMs={sampled:ages.length,unknown:work.length-ages.length,p50:age(.5),p95:age(.95)};
  const {publication,deterministic,correction,writing}=readyQueues;
  const audits=readyQueues['independent-audit'];
  const readyDepth=publication.length+deterministic.length+correction.length+audits.length+writing.length;
  const cleanAudit=row=>{
    const copy=row.task.revised||row.task.original;
    return copy&&!row.task.draftQuality&&!localNativeIssues(copy,row.plan).length;
  };
  const prepared=audits.filter(cleanAudit);
  const preparedSet=new Set(prepared);
  const priority=row=>row.entry.article.club?
    (row.entry.article.type==='result'?2:1):0;
  const existing=[...prepared,...correction,...audits.filter(row=>!preparedSet.has(row))]
    .sort((a,b)=>priority(b)-priority(a));
  // Keep a single slow club repair from exhausting the pass before ready audits.
  const prioritizeCompletions=existing.length>=3;
  // A stalled existing job consumes only its own bounded attempt. If no existing
  // work can be served, the scan can still reach an eligible writer.
  const competingClubResult=existing.some(row=>priority(row)===2&&newsPriority(row.entry,now)>0)||
    writing.some(row=>priority(row)===2&&newsPriority(row.entry,now)>0);
  const isVideo=row=>row.entry.article.type==='video-update';
  const ready=publicationOrder([...publication,...deterministic],existing,writing,now,preparedSet)
    .filter(row=>!competingClubResult||!isVideo(row)||['accepted','deterministic','reaudit'].includes(row.task.phase));
  if(ready.length<readyDepth)report({event:'chiteko-low-priority-deferred',videoJobs:readyDepth-ready.length});
  const currentPending=work.filter(row=>newsPriority(row.entry,now)>0).length;
  let used=0, served=0, scanned=0, failed=0;
  const staged=[],scannedIds=new Set();
  for(const {entry,plan,task:plannedTask} of ready){
    if(scanned>=MAX_SCAN)break;
    if(!['accepted','deterministic'].includes(plannedTask.phase)&&(used>=MAX_PUBLICATION_CALLS||served>=MAX_ARTICLES_PER_RUN))continue;
    // Do not burn a day's remaining allowance on archive work when live
    // stories are waiting on a provider. Local verification still runs.
    const archiveBlocked=!newsPriority(entry,now)&&currentPending>0;
    if(archiveBlocked&&!['accepted','deterministic'].includes(plannedTask.phase))continue;
    scanned++;
    const task=jobs[entry.id]=plannedTask;
    scannedIds.add(entry.id);
    task.queuedAt??=now;
    task.lastScannedAt=clock();
    const output=await execute({old:{...old,state:{...old.state,hybridEditorial:state}},store,config,plan,scope:'jobs',
      id:entry.id,clock,generate,report,maxCalls:archiveBlocked||served>=MAX_ARTICLES_PER_RUN?0:
        Math.min(prioritizeCompletions?2:MAX_CALLS_PER_RUN,MAX_PUBLICATION_CALLS-used),
      preparedArticles:next.ledger.articles});
    old=output.old;state=output.state;jobs=editorialState(state).jobs;
    used+=output.used;
    if(output.used)served++;
    const finished=output.task;
    if(finished.phase==='accepted'){
      const copy=finished.revised||finished.original;
      // The deterministic check is replayed at the publication boundary.
      if(finished.key!==plan.key||finished.policy!==NATIVE_POLICY||finished.reliability!==RELIABILITY_VERSION||
        (finished.auditBinding&&finished.auditBinding!==auditBinding(finished,plan,copy))||
        !finished.verifier||!finished.writer||!independent(finished.verifier,finished.writer,...(finished.writers??[]),finished.editor,
          ...(finished.editors??[]),finished.continuation)||
        finished.models?.verifier!==models[finished.verifier]||!finished.models?.writer||nativeQuality(copy,plan).reason||
        verifyNativeAudit(copy,plan,finished.audit).status!=='accepted'){
        finishTask(finished,'publication-verification-failed');
      }else if(!finished.retention||finished.retention.preserved!==finished.retention.unchallenged||
        finished.retention.paragraphsBefore!==finished.retention.paragraphsAfter||finished.retention.final!==fingerprint(copy)){
        finishTask(finished,'unaffected-copy-changed');
      }else{
        appendRevision(entry,copy,at);
        entry.hybrid={edition:NATIVE_VERSION,key:plan.key,output:fingerprint(copy),baseline:plan.base,
          provider:finished.writer,models:finished.models,quality:finished.quality,retention:finished.retention};
        staged.push(entry.id);
      }
    }
    report({event:'chiteko-native-article',id:entry.id,stage:queueStage(finished.phase)??finished.phase,
      reason:finished.reason??finished.wait?.reason??null,retryAt:finished.wait?.retryAt??null});
    // Persist local transitions independently from the public ledger commit.
    if(finished.phase==='fallback'&&(finished.reason.endsWith('-no-independent-route')||
      /-(?:failed|wait-expired|retry-budget-exhausted)$/u.test(finished.reason)&&
      finished.calls.some(call=>['quota','unavailable','reserved','deferred'].includes(call.status)))){
      finished.reopenAt=Math.max(now+DAY,...finished.calls.map(call=>call.retryAt??0));
    }
    if(finished.phase==='fallback'){
      failed++;
      old=await commitEditorialState(store,old,state);
    }
  }
  if(scanned){
    if(!recoveryScheduling)for(const id of staged)jobs[id].phase='published';
    next.hybridEditorial=state;
  }
  const remainingByStage=Object.fromEntries(Object.keys(queues).map(key=>[key,0]));
  const retryTimes=[];
  for(const {entry,task} of work){
    // Unscanned rows may have a planned restart with a stale terminal record.
    const current=scannedIds.has(entry.id)?jobs[entry.id]:task;
    if(scannedIds.has(entry.id)&&terminal.has(current.phase))continue;
    remainingByStage[queueStage(current.phase)??'writing']++;
    if(current.wait?.retryAt>now)retryTimes.push(current.wait.retryAt);
  }
  const deferred=retryTimes.length;
  report({event:'chiteko-native-queue',retryAt:retryTimes.length?Math.min(...retryTimes):null,scanned,served,calls:used,staged:staged.length,failed,
    remaining:work.length-staged.length-failed,remainingByStage,deferred,ready:readyDepth,queueDepth,queueAgeMs,currentPending,archiveBacklog:work.length-currentPending});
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

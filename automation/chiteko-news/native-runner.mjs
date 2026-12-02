import {fingerprint} from './engine.mjs';
import {fitsFreeLimit,generateDraft,models,reserveUnits} from './hybrid-providers.mjs';
import {appendRevision,benchmarkCases,commitEditorialState,comparisonChoices,pruneEditorialState,
  reservedEditorialCall,stateOf} from './hybrid-runner.mjs';
import {articleUnits,auditPrompt,applyNativeEdits,compareNativeCopies,NATIVE_VERSION,nativeDraftPrompt,
  nativePlan,nativeQuality,repairPrompt,verifyNativeAudit} from './native-copy.mjs';
import {measureCopy} from './hybrid-copy.mjs';

const DAY=86400000;
const MAX_CALLS_PER_RUN=4;
const usesCurrentModels=task=>['writer','editor','verifier'].every(role=>!task[role] || task.models?.[role]===models[task[role]]);
const makeTask=plan=>({key:plan.key,phase:'draft',calls:[]});
const terminal=new Set(['published','fallback','accepted']);
const nowEligible=(calls,phase,provider,now)=>{
  const tried=calls.filter(c=>c.phase===phase&&c.provider===provider);
  return !tried.length || (tried.length===1 && ['quota','unavailable'].includes(tried[0].status) && now-tried[0].at>=DAY);
};
function editorialState(state){
  state.native??={version:NATIVE_VERSION,jobs:{},benchmarks:{}};
  return state.native;
}
function providersFor(task){
  if(task.phase==='draft')return ['groq','cloudflare','gemini'];
  if(task.phase==='repair')return [...new Set(['cloudflare',task.writer,'groq','gemini'])]
    .filter(provider=>provider!==task.verifier);
  return ['gemini','groq','cloudflare'].filter(provider=>provider!==task.writer&&provider!==task.editor);
}
function promptFor(task,plan,id){
  if(task.phase==='draft')return nativeDraftPrompt(plan,{compact:id==='groq'});
  if(task.phase==='repair')return repairPrompt(task.original,plan,task.issues);
  return auditPrompt(task.revised||task.original,plan);
}
function outputLimit(task,plan,id){
  if(task.phase==='draft')return Math.min(id==='groq'?3200:4900,Math.max(650,Math.ceil(plan.maximum*1.05)+300));
  if(task.phase==='repair')return Math.min(2200,Math.max(400,task.issues.length*220));
  return Math.min(4500,Math.max(id==='gemini'?1300:650,articleUnits(task.revised||task.original).length*48+350));
}
function acceptResponse(task,phase,id,response,plan){
  if(response.status!=='ok')return response.status;
  if(phase==='draft'){
    const checked=nativeQuality(response.draft,plan);
    if(checked.reason)return 'invalid-response';
    task.original=checked.copy;
    task.writer=id;
    task.models={writer:models[id]};
    task.phase='audit';
    return 'accepted';
  }
  if(phase==='repair'){
    const revised=applyNativeEdits(task.original,task.issues,response.draft);
    if(!revised||nativeQuality(revised,plan).reason)return 'invalid-response';
    task.revised=revised;
    task.editor=id;
    task.models.editor=models[id];
    task.phase='reaudit';
    return 'accepted';
  }
  const copy=task.revised||task.original;
  const checked=verifyNativeAudit(copy,plan,response.draft);
  if(checked.status==='invalid-audit')return 'invalid-response';
  task.verifier=id;
  task.models.verifier=models[id];
  if(checked.status==='accepted'){
    task.phase='accepted';
    task.quality={...nativeQuality(copy,plan).quality,supported:checked.covered};
    task.retention=compareNativeCopies(task.original,copy,task.issues);
    task.audit=response.draft;
    return 'accepted';
  }
  if(task.phase==='reaudit'){
    task.phase='fallback';
    task.reason='reverification-failed';
  }else{
    task.issues=checked.issues;
    task.phase='repair';
  }
  return 'rejected';
}
function finishTask(task,reason){
  task.phase='fallback';
  task.reason=reason;
}

async function execute({old,store,config,plan,scope,id,clock,generate,report}){
  let state=stateOf(old), used=0;
  let jobs=editorialState(state)[scope];
  jobs[id]??=makeTask(plan);
  let task=jobs[id];
  if(scope==='benchmarks'){
    task.plan??=plan;
    task.edition=NATIVE_VERSION;
  }
  while(!terminal.has(task.phase)&&used<MAX_CALLS_PER_RUN){
    const phase=task.phase;
    const route=providersFor(task).filter(provider=>config[provider] &&
      (phase!=='draft' || Object.keys(config).some(other=>other!==provider)));
    if(!route.length || task.calls.length>=12){finishTask(task,'no-independent-route');break;}
    let called=false, fitsAccount=false;
    for(const provider of route){
      const now=clock();
      const prompt=promptFor(task,plan,provider);
      const output=outputLimit(task,plan,provider);
      if(!fitsFreeLimit(config[provider],[],reserveUnits(config[provider],prompt,output),now))continue;
      fitsAccount=true;
      if(!nowEligible(task.calls,phase,provider,now))continue;
      pruneEditorialState(state,now,{articles:old.state.ledger.articles});
      // A new article exists first in the prepared ledger, not the committed predecessor.
      jobs[id]=task;
      const result=await reservedEditorialCall({old,store,state,provider:config[provider],
        key:fingerprint([NATIVE_VERSION,scope,plan.key,phase]),prompt,output,clock,generate,
        onReserve:at=>task.calls.push({provider,phase,at,status:'reserved'})});
      if(!result)continue;
      used++;
      called=true;
      ({old,state}=result);
      jobs=state.native[scope];
      task=jobs[id];
      const status=acceptResponse(task,phase,provider,result.response,plan);
      task.calls.at(-1).status=status;
      report({event:'chiteko-native-attempt',scope,id,phase,provider,status,tokens:result.response.tokens??null});
      break;
    }
    if(!called){
      const last=task.calls.filter(c=>c.phase===phase);
      const hard=new Set(last.filter(c=>!['quota','unavailable'].includes(c.status)||
        last.filter(a=>a.provider===c.provider).length>=2).map(c=>c.provider));
      if(!fitsAccount)finishTask(task,phase+'-exceeds-free-request-budget');
      else if(route.every(provider=>hard.has(provider)))finishTask(task,phase+'-failed');
      else if(scope==='jobs' && clock()-task.startedAt>=2*DAY)finishTask(task,'quota-wait-expired');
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

export async function improveNativeArticles({old,next,store,config,clock=Date.now,generate=generateDraft,report=()=>{}}){
  const at=next.stage.generatedAt, state=stateOf(old), jobs=editorialState(state).jobs;
  const work=next.ledger.articles.map(entry=>({entry,plan:nativePlan(entry,next.ledger.snapshot,{historical:entry.publishedAt!==at})}))
    .filter(({entry,plan})=>plan&&entry.hybrid?.edition!==NATIVE_VERSION&&!(jobs[entry.id]?.key===plan.key&&terminal.has(jobs[entry.id].phase)))
    .sort((a,b)=>Number(b.entry.updatedAt===at)-Number(a.entry.updatedAt===at)||Number(b.entry.article.club)-Number(a.entry.article.club)||
      b.entry.article.points-a.entry.article.points||a.entry.id.localeCompare(b.entry.id));
  if(!work.length)return old;
  // Try each eligible item until one network chain is started; a quota-blocked long report cannot starve shorter work.
  for(const {entry,plan} of work){
    if(jobs[entry.id]?.key!==plan.key || !usesCurrentModels(jobs[entry.id]))jobs[entry.id]={...makeTask(plan),startedAt:clock()};
    const output=await execute({old:{...old,state:{...old.state,hybridEditorial:state}},store,config,plan,scope:'jobs',
      id:entry.id,clock,generate,report});
    if(output.used || output.task.phase==='fallback'){
      next.hybridEditorial=output.state;
      if(output.task.phase==='accepted'){
        const task=output.task, copy=task.revised||task.original;
        if(task.retention.preserved!==task.retention.unchallenged||task.retention.paragraphsBefore!==task.retention.paragraphsAfter){
          finishTask(task,'unaffected-copy-changed');
        }else{
          appendRevision(entry,copy,at);
          entry.hybrid={edition:NATIVE_VERSION,key:plan.key,output:fingerprint(copy),baseline:plan.base,
            provider:task.writer,models:task.models,quality:task.quality,retention:task.retention};
          task.phase='published';
        }
      }
      return output.old;
    }
    jobs[entry.id]=output.task;
  }
  return old;
}

function category(entry,plan){
  if(plan.sparse&&plan.desired[1]===500)return 'sparse';
  if(plan.type.endsWith('-report'))return 'report';
  if(entry.id.startsWith('analysis:league:'))return 'race';
  if(entry.article.competition!=='league'&&entry.article.competition!=='video')return 'cup';
  return entry.sourceFact?.result?'result':'preview';
}
export function nativeBenchmarkDigest(state){
  const cases=state?.native?.benchmarks||{};
  const rows=benchmarkCases.map(kind=>cases[kind]);
  if(rows.some(task=>task?.edition!==NATIVE_VERSION||task.phase!=='accepted'||task.writer===task.verifier||
    task.editor===task.verifier||!usesCurrentModels(task)||!task.retention||task.retention.preserved!==task.retention.unchallenged))return null;
  return fingerprint([models,rows.map(task=>[task.key,task.models,task.retention.final,task.audit])]);
}
export function nativeApproved(env,state,config){
  const digest=nativeBenchmarkDigest(state);
  return env.CHITEKO_EDITORIAL_NATIVE_ENABLED==='true'&&Object.keys(config).length>=2&&!!digest&&
    env.CHITEKO_EDITORIAL_NATIVE_REVIEW===digest;
}
export async function runNativeBenchmark({old,store,kind,config,report=()=>{},clock=Date.now,generate=generateDraft}){
  if(!benchmarkCases.includes(kind))throw Error('Unknown editorial comparison case');
  if(Object.keys(config).length<2)return {status:'benchmark-needs-independent-providers',kind};
  const state=stateOf(old), jobs=editorialState(state).benchmarks, ledger=old.state.ledger;
  if(!ledger.snapshot)return {status:'benchmark-awaiting-source',kind};
  const current=jobs[kind];
  const sameEdition=current?.edition===NATIVE_VERSION;
  const sameModels=sameEdition&&usesCurrentModels(current);
  if(sameModels&&current.phase==='accepted')return {status:'benchmark-accepted',kind,digest:nativeBenchmarkDigest(state)};
  if(sameModels&&current.phase==='fallback'&&clock()-(current.failedAt??0)<60000){
    return {status:'benchmark-retry-cooldown',kind};
  }
  const chooseCase=entries=>entries.map(entry=>({entry,plan:nativePlan(entry,ledger.snapshot,{historical:true})}))
    .filter(row=>row.plan&&category(row.entry,row.plan)===kind).sort((a,b)=>b.plan.available-a.plan.available)[0]?.plan;
  const plan=sameEdition?current.plan:
    chooseCase(ledger.articles) || chooseCase(comparisonChoices(ledger).map(item=>item.entry));
  if(!plan)return {status:'benchmark-no-case',kind};
  if(!sameModels)delete jobs[kind];
  else if(current.phase==='fallback'){
    jobs[kind]={...makeTask(plan),plan,edition:NATIVE_VERSION,previousFailures:[
      ...(current.previousFailures||[]),{at:current.failedAt,reason:current.reason,calls:current.calls,
        draft:current.original?fingerprint(current.original):null}
    ].slice(-3)};
  }
  const output=await execute({old:{...old,state:{...old.state,hybridEditorial:state}},store,config,plan,scope:'benchmarks',
    id:kind,clock,generate,report});
  const task=output.task;
  if(task.phase==='fallback')task.failedAt=clock();
  if(output.used || task.phase==='fallback')await commitEditorialState(store,output.old,output.state);
  return {status:'benchmark-'+task.phase,kind,digest:nativeBenchmarkDigest(output.state),
    ...(task.quality?{quality:task.quality,retention:task.retention}: {})};
}

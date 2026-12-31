import {fingerprint,fixtureKickoff} from './engine.mjs';
import {HYBRID_VERSION,draftPrompt,measureCopy,planArticle,verifyDraft} from './hybrid-copy.mjs';
import {NATIVE_VERSION,nativePlan,localNativeIssues} from './native-copy.mjs';
import {renderArticle} from './article.mjs';
import {cloudflareNeurons,fitsFreeLimit,generateDraft,editorialModels,models,providerFamily,reserveUnits} from './hybrid-providers.mjs';

const DAY = 86400000;
const hash = value => typeof value==='string' && /^[\da-f]{64}$/.test(value);
const modes = ['reserved','accepted','rejected','unavailable','quota','invalid-response','invalid-request','disabled-model','deferred'];
const providers = Object.keys(models);
export const benchmarkCases = ['result','preview','race','cup','report','sparse'];
export function validateHybridState(state) {
  if (state === undefined) return;
  if (state?.version!==1 || !Array.isArray(state.usage) || state.usage.length>3500 ||
      !state.jobs || Array.isArray(state.jobs) || typeof state.jobs!=='object' ||
      !state.benchmark || Array.isArray(state.benchmark) || typeof state.benchmark!=='object') throw Error('Invalid hybrid checkpoint');
  const ids = new Set();
  for (const row of state.usage) {
    if (!hash(row.id) || ids.has(row.id) || !Object.hasOwn(editorialModels,row.provider) ||
        !Number.isSafeInteger(row.at) || row.at<0 || !Number.isSafeInteger(row.pauseUntil) || row.pauseUntil<0 ||
        !['input','output','tokens','neurons'].every(k=>Number.isSafeInteger(row.units?.[k])&&row.units[k]>0)) throw Error('Invalid quota reservation');
    ids.add(row.id);
  }
  if (state.native!==undefined) {
    const {jobs,benchmarks}=state.native || {};
    if (!jobs || !benchmarks || Array.isArray(jobs) || Array.isArray(benchmarks) ||
        typeof jobs!=='object' || typeof benchmarks!=='object' ||
        Object.keys(benchmarks).some(k=>!benchmarkCases.includes(k))) throw Error('Invalid native editorial state');
    for (const task of [...Object.values(jobs),...Object.values(benchmarks)]) {
      if (!hash(task?.key) || !Array.isArray(task.calls) || task.calls.length>12 ||
          !['draft','expand','audit','repair','reaudit','deterministic','published','accepted','fallback'].includes(task.phase) ||
          task.calls.some(c=>!Object.hasOwn(editorialModels,c.provider)||!modes.includes(c.status)||!Number.isSafeInteger(c.at))) {
        throw Error('Invalid native editorial job');
      }
      if(task.phase==='deterministic'){
        const verdict=task.pendingAudit, call=task.calls.at(-1);
        if(!verdict||!['audit','reaudit'].includes(verdict.phase)||verdict.phase!==call?.phase||
          verdict.provider!==call.provider||call.status!=='accepted'||!verdict.draft||
          typeof verdict.draft!=='object'||Array.isArray(verdict.draft))throw Error('Invalid pending independent audit');
      }
    }
  }
  if (state.briefs!==undefined) {
    if (!state.briefs || Array.isArray(state.briefs) || typeof state.briefs!=='object' ||
        Object.keys(state.briefs).some(key=>!benchmarkCases.includes(key)) ||
        Object.values(state.briefs).some(brief=>!brief || typeof brief.version!=='string' || !hash(brief.plan?.key) ||
          !Array.isArray(brief.plan.facts) || !Array.isArray(brief.plan.base?.paragraphs))) throw Error('Invalid hybrid benchmark brief');
  }
  for (const job of Object.values(state.jobs)) {
    if (!hash(job?.key) || !Array.isArray(job.attempts) || job.attempts.length>6 ||
        job.attempts.some(a=>!Object.hasOwn(editorialModels,a.provider)||!modes.includes(a.status)||!Number.isSafeInteger(a.at)) ||
        typeof job.done!=='boolean') throw Error('Invalid hybrid job');
  }
}
const create = () => ({version:1,usage:[],jobs:{},benchmark:{},briefs:{}});
export const stateOf = old => structuredClone(old.state.hybridEditorial || create());
export async function commitEditorialState(store,old,state) {
  return store.commit({...old.state,hybridEditorial:state,sequence:old.state.sequence+1},
    {expectedHead:old.head,expectedSequence:old.state.sequence});
}
export function appendRevision(entry,copy,at) {
  entry.history.push({at,action:'revision',article:entry.article,sourceFact:entry.sourceFact,status:entry.status});
  entry.article = {...entry.article,ko:copy};
  entry.updatedAt = at;
}
function activeRevision(entry) {
  return entry.hybrid && entry.hybrid.output===fingerprint(entry.article.ko);
}
function restore(entry,at) {
  if (activeRevision(entry)) appendRevision(entry,entry.hybrid.baseline,at);
  delete entry.hybrid;
}
export function maintainHybridRevisions(ledger,at,{rollback=false}={}) {
  for (const entry of ledger.articles) {
    if (!entry.hybrid) continue;
    if (!activeRevision(entry)) {
      delete entry.hybrid;
      continue;
    }
    const build=entry.hybrid.edition===NATIVE_VERSION?nativePlan:planArticle;
    const plan=build(entry,ledger.snapshot,{historical:entry.publishedAt!==at});
    // Only the active native overlay is reverted, not the verified source
    // record, English copy, article ID or exposure dates. The deterministic
    // baseline is already kept for this purpose; leave unrelated articles alone.
    const regressionReasons=new Set(['result-preview-headline','unsupported-fa-edition','unconfirmed-fixture-schedule']);
    const nativeRegression=entry.hybrid.edition===NATIVE_VERSION&&plan&&
      localNativeIssues(entry.article.ko,plan).some(issue=>regressionReasons.has(issue.reason))&&
      !localNativeIssues(entry.hybrid.baseline,plan).some(issue=>regressionReasons.has(issue.reason));
    if (rollback || nativeRegression || (plan?.key!==entry.hybrid.key && plan?.previousPolicyKey!==entry.hybrid.key)) restore(entry,at);
  }
}

function route(plan,entry,approval) {
  const category = benchmarkCategory(entry,plan);
  const preferred = approval.preferred[category];
  const deep = ['weekly-report','monthly-report','club-chase','rank-change'].includes(plan.type);
  return [...new Set([preferred,...(deep?['gemini','groq']:['groq','cloudflare']),'gemini','cloudflare'])];
}
function benchmarkCategory(entry,plan) {
  if (plan.type.endsWith('-report')) return 'report';
  if (entry.article.id.startsWith('analysis:league:')) return 'race';
  if (['correction','schedule','lineup'].includes(plan.type) && plan.available<350) return 'sparse';
  if (entry.article.competition!=='league') return 'cup';
  if (entry.sourceFact?.result) return 'result';
  return 'preview';
}
function choose(ledger, jobs, at) {
  return ledger.articles.filter(e=>['active','archived'].includes(e.status)).sort((a,b)=>
    Number(b.updatedAt===at)-Number(a.updatedAt===at) || Number(b.article.club)-Number(a.article.club) ||
    b.article.points-a.article.points || b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id))
    .flatMap(entry=>{
      const plan = planArticle(entry,ledger.snapshot,{historical:entry.publishedAt!==at});
      if (!plan || entry.hybrid?.key===plan.key || entry.hybrid?.edition===NATIVE_VERSION) return [];
      const job = Object.hasOwn(jobs,entry.id) && jobs[entry.id].key===plan.key ? jobs[entry.id] : null;
      return job?.done || job?.attempts.length>=6 ? [] : [{entry,plan,job}];
    });
}
function canTry(job,id,now) {
  const earlier = job?.attempts.filter(a=>a.provider===id) || [];
  return earlier.length===0 || (earlier.length===1 && ['quota','unavailable'].includes(earlier[0].status) && now-earlier[0].at>=DAY);
}
function attemptState(state,provider,key,prompt,output,now) {
  const units = reserveUnits(provider,prompt,output);
  if (state.usage.length>=3500 || !fitsFreeLimit(provider,state.usage,units,now)) return null;
  const reservation = {id:fingerprint([key,provider.id,now]),provider:provider.id,at:now,pauseUntil:0,units};
  if (state.usage.some(row=>row.id===reservation.id)) return null;
  state.usage.push(reservation);
  return reservation;
}
export async function reservedEditorialCall({old,store,state,provider,key,prompt,output,clock,generate,onReserve,settleMeasured=provider.measuredUsage}) {
  const reservation=attemptState(state,provider,key,prompt,output,clock());
  if(!reservation)return null;
  onReserve(reservation.at);
  const saved=await commitEditorialState(store,old,state);
  const response=await generate(provider,prompt,output);
  const updated=stateOf(saved);
  finishReservation(updated,reservation,response,clock(),provider.limits,settleMeasured);
  return {old:saved,state:updated,response,charged:updated.usage.find(row=>row.id===reservation.id).units};
}

function finishReservation(state,reservation,response,now,limits,measuredUsage=false) {
  const row = state.usage.find(item=>item.id===reservation.id);
  row.pauseUntil = response.pauseMs ? Math.min(Number.MAX_SAFE_INTEGER,now+response.pauseMs) : 0;
  if(providerFamily(row.provider)==='gemini'&&response.status==='quota')row.sharedPauseUntil=row.pauseUntil;
  row.actualTokens = response.tokens ?? null;
  row.outcome=response.status;
  const {input,output,tokens} = row.units;
  const usageExceeded = response.input>input || response.output>output || response.tokens>tokens;
  row.units.input = Math.max(input,response.input ?? 0);
  row.units.output = Math.max(output,response.output ?? 0);
  row.units.tokens = Math.max(row.units.input+row.units.output,response.tokens ?? 0);
  if (row.provider==='cloudflare') {
    // If only an over-budget total is available, charge its excess at the output rate.
    const excess = row.units.tokens-row.units.input-row.units.output;
    row.units.neurons = Math.max(row.units.neurons,cloudflareNeurons(row.units.input,row.units.output+excess));
  }
  // A partial or uncertain response keeps its entire reservation. Charging an
  // overrun also keeps the existing provider pause, even with complete usage.
  if (measuredUsage && !usageExceeded && response.status==='ok' &&
      [response.input,response.output,response.tokens].every(n=>Number.isSafeInteger(n)&&n>0) &&
      response.tokens>0 && response.input+response.output===response.tokens) {
    row.units={input:response.input,output:response.output,tokens:response.tokens,
      neurons:row.provider==='cloudflare'?cloudflareNeurons(response.input,response.output):1};
  }
  const reported = response.reported;
  if (reported?.requests!=null && reported.requestsLeft!=null &&
      (reported.requests<limits.rpd || reported.requestsLeft<=Math.ceil(reported.requests*0.2))) {
    row.pauseUntil = Math.max(row.pauseUntil,now+DAY);
  }
  if (reported?.tokens!=null && reported.tokensLeft!=null &&
      (reported.tokens<limits.tpm || reported.tokensLeft<=Math.ceil(reported.tokens*0.2))) {
    row.pauseUntil = Math.max(row.pauseUntil,now+60000);
  }
  if (usageExceeded) {
    row.pauseUntil = Math.max(row.pauseUntil,now+DAY);
  }
}
export function pruneEditorialState(state,now,ledger) {
  state.usage = state.usage.filter(u=>now-u.at<DAY+3600000 || u.pauseUntil>now);
  const ids = new Set(ledger.articles.map(e=>e.id));
  for (const jobs of [state.jobs,state.native?.jobs||{}]) for (const id of Object.keys(jobs)) if (!ids.has(id)) delete jobs[id];
  return state;
}
export function benchmarkDigest(benchmark) {
  const rows = benchmarkCases.flatMap(kind=>providers.map(provider=>benchmark[kind]?.[provider]));
  if (rows.some((row,i)=>!row || row.kind!==benchmarkCases[Math.floor(i/providers.length)] ||
      row.provider!==providers[i%providers.length] || row.model!==models[row.provider] || row.edition!==HYBRID_VERSION || row.status!=='ok')) return null;
  if (benchmarkCases.some(kind=>new Set(providers.map(provider=>benchmark[kind][provider].key)).size!==1)) return null;
  return fingerprint(rows);
}
export function reviewedRouting(env,state) {
  if (env.CHITEKO_EDITORIAL_HYBRID_ENABLED!=='true') return null;
  const digest = benchmarkDigest(state?.benchmark || {});
  let review;
  try { review = JSON.parse(env.CHITEKO_EDITORIAL_REVIEW || 'null'); } catch { return null; }
  if (!digest || review?.digest!==digest || !review.preferred || !benchmarkCases.every(kind=>
    providers.includes(review.preferred[kind]) && (kind==='sparse' ||
      state.benchmark[kind][review.preferred[kind]].verification==='accepted'))) return null;
  return review;
}
export async function improveArticles({old,next,store,config,approval,report=()=>{},clock=Date.now,generate=generateDraft}) {
  const at = next.stage.generatedAt;
  const work = choose(next.ledger,old.state.hybridEditorial?.jobs || {},at);
  let calls = 0;
  for (const {entry,plan,job} of work) {
    let correction = null;
    for (const id of route(plan,entry,approval)) {
      const now = clock(), provider = config[id];
      if (!provider || !canTry(job,id,now) || calls>=2) continue;
      if (correction && entry.article.importance!=='high') break;
      const state = pruneEditorialState(stateOf(old),now,next.ledger);
      const task = state.jobs[entry.id]?.key===plan.key ? state.jobs[entry.id] : {key:plan.key,done:false,attempts:[]};
      if (task.attempts.length>=6) break;
      const prompt = draftPrompt(plan,correction);
      const output = provider.id==='gemini' ? Math.min(2500,900+plan.facts.length*45) : Math.min(950,190+plan.facts.length*34);
      if (plan.facts.every(f=>f.required) && measureCopy(plan.base).maxParagraph<=420) continue;
      const reservation = attemptState(state,provider,plan.key,prompt,output,now);
      if (!reservation) continue;
      calls++;
      task.attempts.push({provider:id,at:now,status:'reserved'});
      state.jobs[entry.id] = task;
      // Commit before sending. Lost replies and crashes spend the reservation and never repeat it.
      old = await commitEditorialState(store,old,state);
      const response = await generate(provider,prompt,output);
      const recent = next.ledger.articles.filter(e=>e.id!==entry.id && e.status==='active')
        .sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,16).map(e=>e.article.ko);
      const checked = response.status==='ok' ? verifyDraft(response.draft,plan,{recent}) : null;
      const updated = stateOf(old);
      finishReservation(updated,reservation,response,clock(),provider.limits);
      const saved = updated.jobs[entry.id];
      saved.attempts.at(-1).status = checked?.status || response.status;
      correction = checked?.status==='rejected' ? checked.reason : null;
      report({event:'chiteko-hybrid-attempt',provider:id,article:entry.id,status:saved.attempts.at(-1).status,
        reason:checked?.reason || null,quality:checked?.quality || null,tokens:response.tokens ?? null});
      if (checked?.status==='accepted') {
        appendRevision(entry,checked.copy,at);
        entry.hybrid = {key:plan.key,output:fingerprint(checked.copy),baseline:plan.base,provider:id,quality:checked.quality,reason:checked.reason};
        saved.done = true;
        // Acceptance and the draft are committed atomically with the normal publication stage.
        next.hybridEditorial = updated;
        return old;
      }
      old = await commitEditorialState(store,old,updated);
      if (calls>=2) break;
    }
    if (calls) break;
  }
  if (old.state.hybridEditorial) next.hybridEditorial = old.state.hybridEditorial;
  return old;
}

export function comparisonChoices(ledger) {
  const snapshot = ledger.snapshot;
  const choices = choose(ledger,{},snapshot.observedAt);
  const existing = new Set(choices.map(x=>x.entry.id));
  const current = Date.parse(snapshot.observedAt);
  const dryRuns = snapshot.facts.filter(f=>f.kind==='match' && f.resolved && !existing.has(f.id) &&
    (f.club && fixtureKickoff(f)>current && !f.postponed && !f.result ||
    f.club && f.result?.kind==='score' || f.competition!=='league' && f.result || f.postponed));
  for (const fact of dryRuns) {
    const type = fact.result ? (fact.competition==='league'?'result':'qualifier') : (fact.postponed?'schedule':'fixture');
    const rendered = renderArticle({id:fact.id,type,fact,level:'high',points:90},{context:snapshot});
    if (rendered.status!=='ready') continue;
    const entry = {id:fact.id,sourceFactId:fact.id,sourceFact:fact,status:'active',article:rendered.article};
    const plan = planArticle(entry,snapshot);
    if (plan) choices.push({entry,plan});
  }
  return choices;
}

export async function runHybridBenchmark({old,store,kind,config,report=()=>{},clock=Date.now,generate=generateDraft}) {
  if (!benchmarkCases.includes(kind)) throw Error('Unknown editorial comparison case');
  const ledger = old.state.ledger;
  if (!ledger.snapshot) return {status:'benchmark-awaiting-source'};
  const pinned = old.state.hybridEditorial?.briefs?.[kind];
  const saved = pinned?.version===HYBRID_VERSION ? old.state.hybridEditorial.benchmark[kind] || {} : {};
  const outputFor = plan => Math.min(3000,Math.max(550,Math.ceil(plan.available*0.9)+450));
  const sharedBudget = plan => reserveUnits({id:'groq'},draftPrompt(plan,null,{comparison:true}),outputFor(plan)).tokens<=6400;
  const plan = pinned?.version===HYBRID_VERSION ? pinned.plan : comparisonChoices(ledger)
    .filter(({entry,plan})=>benchmarkCategory(entry,plan)===kind && sharedBudget(plan)).sort((a,b)=>
      Number(b.plan.facts.some(f=>!f.required))-Number(a.plan.facts.some(f=>!f.required)) ||
      b.plan.available-a.plan.available)[0]?.plan;
  if (!plan) return {status:'benchmark-no-case',kind};
  for (const id of providers) {
    if (!config[id] || (saved[id]?.model===models[id] && ['ok','reserved'].includes(saved[id]?.status))) continue;
    if (stateOf(old).usage.some(row=>row.provider===id && clock()-row.at<60000)) continue;
    const now = clock(), state = pruneEditorialState(stateOf(old),now,ledger);
    const key = fingerprint(['benchmark',kind,plan.key]);
    const prompt = draftPrompt(plan,null,{comparison:true});
    const output = outputFor(plan);
    const reservation = attemptState(state,config[id],key,prompt,output,now);
    if (!reservation) continue;
    if (state.briefs?.[kind]?.version!==HYBRID_VERSION) {
      state.briefs = {...state.briefs,[kind]:{version:HYBRID_VERSION,plan}};
      state.benchmark[kind] = {};
    }
    state.benchmark[kind][id] = {kind,provider:id,model:models[id],edition:HYBRID_VERSION,key:plan.key,source:plan.id,status:'reserved'};
    old = await commitEditorialState(store,old,state);
    const response = await generate(config[id],prompt,output);
    const result = stateOf(old);
    finishReservation(result,reservation,response,clock(),config[id].limits);
    const checked = response.status==='ok' ? verifyDraft(response.draft,plan,{comparison:true}) : null;
    const sample = response.draft?.sample;
    const safeSample = typeof sample==='string' && Array.from(sample).length<=5500 && !/[<>\p{Cf}]/u.test(sample) ? sample : null;
    const metrics = {status:response.status==='ok'&&!safeSample?'invalid-response':response.status,
      verification:checked?.status || null,reason:checked?.reason || null,quality:checked?.quality || null,
      baseline:measureCopy(plan.base,plan.facts.filter(f=>f.required).length),tokens:response.tokens ?? null,
      sampleCharacters:safeSample?Array.from(safeSample).length:null};
    Object.assign(result.benchmark[kind][id],metrics,{sample:safeSample,evidence:plan.facts,baselineCopy:plan.base,verifiedCopy:checked?.copy || null});
    old = await commitEditorialState(store,old,result);
    report({event:'chiteko-hybrid-benchmark',kind,provider:id,...metrics});
  }
  return {status:'benchmark',kind,providers:Object.keys(old.state.hybridEditorial?.benchmark[kind] || {}),
    digest:benchmarkDigest(old.state.hybridEditorial?.benchmark || {})};
}

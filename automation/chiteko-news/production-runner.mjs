// Trusted main only. No operation unless separately enabled in GitHub configuration.
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {loadPromotionEngines} from './promotion-engine.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {openPrivateCheckpoint} from './private-checkpoint.mjs';
import {collectNewsInputs} from './collect-inputs.mjs';
import {createProductionPublisher} from './production-publisher.mjs';
import {publicationTrigger,nativeSuiteResumeKey} from './publication-trigger.mjs';
import {runBoundedPublication} from './publication-cycle.mjs';
import {prepareInstagramPublication} from './instagram-production.mjs';
import {pendingPublication} from './publication.mjs';
import {snapshot} from './engine.mjs';
import {reviewedRecoveryRequests,missingClubEvents} from './match-backfill.mjs';
import {inspectPublicationSchedule} from './schedule-monitor.mjs';
import {reconcilePagesPublication} from './pages-receipt.mjs';
import {providerConfig,freeLimitHealth} from './hybrid-providers.mjs';
import {compareGeminiAudits,improveNativeArticles,nativeApproved,runNativeBenchmark,runNativeSuite} from './native-runner.mjs';
import {improveArticles,reviewedRouting,runHybridBenchmark} from './hybrid-runner.mjs';
// Verified on the channel's public Atom feed on 2026-12-17; no membership-only uploads.
// This single reviewed recovery does not count as an RSS health success or replace its window.
const reviewedUploads=[{id:'mlIWGMvFIWg',channel:'UC5JtIP2gExbPDMbNMFr3aHA',title:'맨유가 이긴 날, 영국 최악의 축구팀이 된 잉글랜드 7부리그 팀 직관',published:'2026-12-17T05:00:48Z'}];
export function productionConfig(env){
 if(env.CHITEKO_NEWS_ENABLED!=='true')return null;
 if(env.GITHUB_ACTIONS!=='true'||env.GITHUB_REPOSITORY!=='Chizumulu/UTD'||env.GITHUB_REF!=='refs/heads/main')throw Error('Trusted main runner required');
 const repository=env.CHITEKO_STATE_REPO,repositoryId=Number(env.CHITEKO_STATE_REPO_ID);
 const stateToken=env.CHITEKO_STATE_TOKEN,publishToken=env.CHITEKO_PUBLISH_TOKEN,readToken=env.GITHUB_TOKEN;
 if(typeof repository!=='string'||!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(repository)||repository.toLowerCase()==='chizumulu/utd'||!Number.isSafeInteger(repositoryId)||repositoryId<=0||
 [stateToken,publishToken,readToken].some(t=>typeof t!=='string'||!t||/\s/.test(t))||new Set([stateToken,publishToken,readToken]).size!==3)throw Error('Separate scoped credentials and private repository ID required');
 return {repository,repositoryId,stateToken,publishToken,readToken};
}
export async function runProduction(env=process.env){
 const cfg=productionConfig(env);if(!cfg)return {status:'disabled'};
 const startedAt=Date.now();
 const trigger=await publicationTrigger(env);
 console.log(JSON.stringify({event:'chiteko-publication-trigger',...trigger}));
 if(trigger.mode==='skip')return {status:'skipped'};
 // No global credential helper; scratch Git config uses only the exact private HTTPS remote.
 const dir=mkdtempSync(join(tmpdir(),'ctn-production-'));
 const keys=['GIT_CONFIG_COUNT','GIT_CONFIG_KEY_0','GIT_CONFIG_VALUE_0'];
 const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try{
  if(keys.some(k=>process.env[k]!==undefined))throw Error('Unexpected inherited Git configuration');
  process.env.GIT_CONFIG_COUNT='1';
  process.env.GIT_CONFIG_KEY_0='http.https://github.com/'+cfg.repository+'.git.extraheader';
  process.env.GIT_CONFIG_VALUE_0='AUTHORIZATION: basic '+Buffer.from('x-access-token:'+cfg.stateToken).toString('base64');
  execFileSync('git',['init','-q','--bare',dir],{stdio:'ignore'});
  const store=await openPrivateCheckpoint(dir,{repository:cfg.repository,repositoryId:cfg.repositoryId,token:cfg.stateToken});
  let queue=null,pendingHealth=null;
  const usage={};
  const writeLog=event=>{
   if(event.event==='chiteko-native-queue')queue=event;
   if(event.event==='chiteko-pending-health')pendingHealth=event.status;
   if(event.event==='chiteko-native-attempt'&&event.scope==='jobs'){
    const counts=usage[event.provider]??={calls:0,reportedTokens:0,unreportedCalls:0};
    counts.calls++;
    if(Number.isFinite(event.tokens))counts.reportedTokens+=event.tokens;
    else counts.unreportedCalls++;
   }
   console.log(JSON.stringify(event));
  };
  const providers=providerConfig(env);
  const limits=freeLimitHealth(env,providers);
  writeLog({event:'chiteko-free-limit-health',...limits});
  if(limits.status!=='configured'||Object.values(limits.routes).some(status=>['expired','expires-within-seven-days','unavailable'].includes(status))){
   console.log('::warning::Check chiteko-free-limit-health for unavailable or expiring free routes');
  }
  if(trigger.mode==='full' && env.GITHUB_EVENT_NAME==='workflow_dispatch' && env.CHITEKO_EDITORIAL_BENCHMARK){
   const kind=env.CHITEKO_EDITORIAL_BENCHMARK;
   if(env.CHITEKO_EDITORIAL_BENCHMARK_EDITION!=='legacy'){
    if(kind==='suite')return await runNativeSuite({old:await store.read(),store,config:providers,report:writeLog,start:true,eventKey:/^\d+$/u.test(env.GITHUB_RUN_ID||'')?'manual:'+env.GITHUB_RUN_ID:null});
    if(kind==='compare')return await compareGeminiAudits({old:await store.read(),store,config:providers,report:writeLog});
   }
   const benchmark=env.CHITEKO_EDITORIAL_BENCHMARK_EDITION==='legacy'?runHybridBenchmark:runNativeBenchmark;
   return await benchmark({old:await store.read(),store,kind:env.CHITEKO_EDITORIAL_BENCHMARK,config:providers,report:writeLog});
  }
  const rollbackHybrid=env.CHITEKO_EDITORIAL_ROLLBACK==='true';
  const native=env.CHITEKO_EDITORIAL_NATIVE_ENABLED==='true';
  const releaseState=await store.read();
  const scanAge=Date.now()-Date.parse(releaseState.state.ledger.snapshot?.observedAt);
  const stage=releaseState.state.stage;
  if(['schedule-recovery','worker-recovery'].includes(trigger.reason)&&scanAge>=0&&scanAge<9*60000&&
   (!stage||stage.publication)&&!pendingPublication(releaseState.state)){
   writeLog({event:'chiteko-recovery-suppressed',reason:'recent-full-scan',sourceRunId:trigger.sourceRunId});
   return {status:'skipped'};
  }
  writeLog({event:'chiteko-native-release',enabled:native,mode:env.CHITEKO_EDITORIAL_NATIVE_RELEASE_MODE||'reviewed-suite',
    rollback:rollbackHybrid,providers:Object.keys(providers),freeLimitPercent:80,
    eligible:!rollbackHybrid&&nativeApproved(env,releaseState.state.hybridEditorial,providers)});
  const editorial=!rollbackHybrid && (native?Object.keys(providers).length>=2:
   env.CHITEKO_EDITORIAL_HYBRID_ENABLED==='true'&&Object.keys(providers).length>0)
   ? args=>{
    const state=args.old.state.hybridEditorial;
    if(native)return nativeApproved(env,state,providers)?improveNativeArticles({...args,config:providers,recoveryScheduling:env.CHITEKO_EDITORIAL_RECOVERY_SCHEDULING==='true',clubResultsOnly:env.CHITEKO_EDITORIAL_CLUB_RESULT_CANARY==='true'}):args.old;
    const approval=reviewedRouting(env,state);
    return approval?improveArticles({...args,config:providers,approval}):args.old;
   }:null;
  const schedule=await inspectPublicationSchedule({token:cfg.readToken,workerEnabled:true});
  console.log(JSON.stringify({event:'chiteko-schedule-health',...schedule}));
  if(['delayed','no-evidence','unavailable','failed'].includes(schedule.status))console.log('::warning::Chiteko scheduled execution evidence '+schedule.status);
  const instagram=!rollbackHybrid&&['shadow','publish'].includes(env.CHITEKO_INSTAGRAM_MODE)
   ? args=>prepareInstagramPublication({...args,env}) : null;
  let collected=false;
  const options={mode:'production',store,receiptOnly:trigger.mode==='receipt-only',editorial,instagram,rollbackHybrid,
   baselineFirst:env.CHITEKO_EDITORIAL_BASELINE_FIRST==='true',
   collect:async({checkpoint})=>{
    const input=await collectNewsInputs({checkpoint,token:cfg.readToken,includePredictionSource:true});
    let promotionEngines=null;
    try{promotionEngines=loadPromotionEngines(input.predictionSource,readFileSync(new URL('../../pathfinder-engine.js',import.meta.url),'utf8'));}
    catch{console.log('::warning::Promotion engines unavailable; using table-based priority');}
    delete input.predictionSource;
    const facts=snapshot(input.source,{observedAt:input.observedAt,previous:checkpoint.ledger.snapshot});
    const missing=missingClubEvents(facts,checkpoint.ledger,input.observedAt);
    console.log(JSON.stringify({event:'chiteko-source-coverage',registered:input.evidence.fixtureCount,
     historical:checkpoint.ledger.articles.length,missingClub:missing.map(event=>event.id)}));
    const known=new Set(checkpoint.ledger.articles.map(a=>a.sourceFactId));
    const recovery=reviewedUploads.filter(v=>!known.has('video:'+v.id));
    writeLog({event:'chiteko-rss-intake',ok:input.evidence.rssOk,count:input.evidence.rssCount,
     attempts:input.evidence.rssAttempts,failures:input.evidence.rssFailures,
     newIds:(input.rss.videos||[]).filter(v=>!known.has('video:'+v.id)&&v.published>checkpoint.rssCutoff).map(v=>v.id),
     reviewedIds:recovery.map(v=>v.id),lastSuccess:checkpoint.rssLastSuccess});
    if(!input.rss.ok)console.log('::warning::Chiteko RSS unavailable; see chiteko-rss-intake');
    collected=true;
    return {...input,reviewedUploads:recovery,recoverMissingClub:true,editorialReports:true,promotionEnabled:true,promotionEngines,reviewedMatches:reviewedRecoveryRequests(facts,checkpoint.ledger,input.observedAt)};
   },
   publish:createProductionPublisher({enabled:true,token:cfg.publishToken}),
   verify:s=>reconcilePagesPublication(s,{token:cfg.readToken}),
   report:writeLog};
  let outcome=await runBoundedPublication(options);
  const delay=queue?.retryAt-Date.now();
  if(env.CHITEKO_EDITORIAL_RECOVERY_SCHEDULING==='true' && options.baselineFirst && outcome.status==='unchanged' &&
     queue?.calls===0 && delay>0 && delay<=15000 && Date.now()-startedAt<4*60000){
   writeLog({event:'chiteko-editorial-rescan',delayMs:delay});
   await new Promise(resolve=>setTimeout(resolve,delay+100));
   outcome=await runBoundedPublication(options);
  }
  const stalled=outcome.status==='waiting-receipt'&&pendingHealth==='stalled';
  const editorialStatus=trigger.mode==='receipt-only'?'receipt-only':queue
   ?queue.failed?'failed-items':queue.remaining?'queued':queue.staged?'staged':'no-eligible-work'
   :editorial?'not-scanned':native&&!rollbackHybrid?'routes-unavailable':'inactive';
  console.log(JSON.stringify({event:'chiteko-publication-outcome',...outcome,schedule:schedule.status,
   editorialStatus,usage,receiptHealth:outcome.status==='waiting-receipt'?pendingHealth:null}));
  if(queue?.currentPending&&queue.staged===0&&(!queue.calls||queue.failed))
   console.log('::warning::Current news is waiting for verified copy. Check chiteko-native-queue and provider diagnostics.');
  if(stalled)throw Error('Reserved publication has no verified public receipt after 30 minutes');
  if(outcome.status==='waiting-receipt')console.log('::warning::Chiteko publication reserved without a verified public receipt');
  const suiteKey=nativeSuiteResumeKey(trigger,env);
  // Reserve the initial run time and provider capacity for actual publication.
  // A slow production cycle leaves the durable evaluation cursor untouched.
  if(suiteKey&&Date.now()-startedAt<6*60000){
   const old=await store.read();
   if(old.state.hybridEditorial?.native?.suite?.active)await runNativeSuite({old,store,config:providers,report:writeLog,eventKey:suiteKey});
  }
  return {...outcome,fullScan:collected && trigger.mode==='full'};
 }finally{
  for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}
  rmSync(dir,{recursive:true,force:true});
 }
}

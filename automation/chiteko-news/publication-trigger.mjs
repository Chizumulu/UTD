// Validate GitHub-generated completion evidence before opening the private store.
// A feed-only push can reconcile a receipt but can never create another public commit.
import {readFileSync} from 'node:fs';
import {checkNewsRecovery} from './worker-tick.mjs';
import {inspectPublicationSchedule} from './schedule-monitor.mjs';
const repo='Chizumulu/UTD',workflow='.github/workflows/deploy-pages.yml';
const monitor='.github/workflows/chiteko-news-schedule-monitor.yml';
const recoveryEventWindowMs=45*60000;
const cupSchedule='.github/workflows/mmbelwa-discovery.yml';
const automationHealth='.github/workflows/automation-health.yml';
const fixtureSchedule='.github/workflows/fixture-date-sync.yml';
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const skip=reason=>({mode:'skip',reason});
export async function publicationTrigger(env,{fetcher=fetch,readEvent=path=>JSON.parse(readFileSync(path,'utf8')),now=Date.now()}={}){
 const event=env.GITHUB_EVENT_NAME;
 if(event==='workflow_dispatch' && env.GITHUB_ACTOR==='github-actions[bot]' && env.GITHUB_EVENT_PATH){
  const payload=readEvent(env.GITHUB_EVENT_PATH);
  if(payload?.inputs?.source==='external')return {mode:'full',reason:'external-schedule'};
 }
 if(['schedule','workflow_dispatch'].includes(event))return {mode:'full',reason:event};
 if(event==='repository_dispatch'){
  let tick;
  try{tick=readEvent(env.GITHUB_EVENT_PATH);}catch{return skip('invalid-event');}
  if(tick?.action!=='chiteko-news-tick'||tick.repository?.full_name!==repo||
     env.GITHUB_REPOSITORY!==repo||env.GITHUB_REF!=='refs/heads/main')return skip('untrusted-tick');
  const decision=await checkNewsRecovery({token:env.GITHUB_TOKEN,runId:env.GITHUB_RUN_ID,fetcher,now});
  if(decision!=='due')return skip('worker-recovery-'+decision);
  return {mode:'full',reason:'worker-recovery'};
 }
 if(event!=='workflow_run')return skip('unsupported-event');
 let payload;
 try{payload=readEvent(env.GITHUB_EVENT_PATH);}catch{return skip('invalid-event');}
 const run=payload?.workflow_run;
 if(payload?.action!=='completed'||payload.repository?.full_name!==repo||
  run?.head_repository?.full_name!==repo||run.head_branch!=='main'||run.status!=='completed'||!sha(run.head_sha)||
  !Number.isSafeInteger(run.id)||run.id<=0)return skip('untrusted-deployment');
 const recoveryConclusions={[monitor]:['failure'],[cupSchedule]:['success','failure'],[fixtureSchedule]:['success'],[automationHealth]:['success']};
 if(Object.hasOwn(recoveryConclusions,run.path)){
  const completed=Date.parse(run.updated_at);
  const validConclusion=recoveryConclusions[run.path].includes(run.conclusion);
  // Recovery jobs can wait behind other publication jobs. Check current primary
  // health below so a delayed completion cannot displace a recovered schedule.
  if(run.event!=='schedule'||!validConclusion||!(now-completed>=0&&now-completed<recoveryEventWindowMs))return skip('untrusted-schedule-monitor');
  const health=await inspectPublicationSchedule({token:env.GITHUB_TOKEN,fetcher,now,workerEnabled:true});
  // Do not recover from unavailable/unverified API evidence or an active primary schedule.
  return ['delayed','failed'].includes(health.status)
   ?{mode:'full',reason:'schedule-recovery',sourceRunId:run.id}:skip('scheduled-run-recovered-or-unverified');
 }
 if(run.path!==workflow||run.conclusion!=='success'||!['push','workflow_dispatch'].includes(run.event))return skip('untrusted-deployment');
 const api=async path=>{
  const response=await fetcher('https://api.github.com/repos/'+repo+'/'+path,{headers:{accept:'application/vnd.github+json',authorization:'Bearer '+env.GITHUB_TOKEN},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Trigger evidence unavailable');
  return {data:await response.json(),link:response.headers.get('link')??''};
 };
 try{
  const {data:head}=await api('git/ref/heads/main');
  if(head.ref!=='refs/heads/main'||head.object?.type!=='commit'||head.object.sha!==run.head_sha)return skip('stale-deployment');
  const {data:commit,link}=await api('commits/'+run.head_sha+'?per_page=100');
  if(commit.sha!==run.head_sha||!Array.isArray(commit.files)||!commit.files.length||
   commit.files.some(f=>typeof f.filename!=='string'||!f.filename)||/rel="next"/.test(link))return skip('incomplete-commit-evidence');
  const feed='chiteko-news-feed.json';
  // Any commit touching the public feed is receipt-only (including mixed commits).
  // Conservative classification avoids self-trigger loops even for unexpected commit authors.
  return commit.files.some(f=>f.filename===feed||f.previous_filename===feed)?
   {mode:'receipt-only',reason:'feed-deployment'}:{mode:'full',reason:'site-deployment',sourceRunId:run.id};
 }catch{return skip('trigger-evidence-unavailable');}
}

// Only verified full runs may advance an already-active private suite.
export function nativeSuiteResumeKey(trigger,env){
 if(trigger?.mode!=='full')return null;
 if(env.GITHUB_EVENT_NAME==='schedule'&&trigger.reason==='schedule'&&/^\d+$/u.test(env.GITHUB_RUN_ID||''))return 'schedule:'+env.GITHUB_RUN_ID;
 if(env.GITHUB_EVENT_NAME==='workflow_run'&&['schedule-recovery','site-deployment'].includes(trigger.reason)&&Number.isSafeInteger(trigger.sourceRunId)&&trigger.sourceRunId>0)return trigger.reason+':'+trigger.sourceRunId;
 return null;
}

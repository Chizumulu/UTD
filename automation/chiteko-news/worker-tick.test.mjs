import assert from 'node:assert/strict';
import test from 'node:test';
import {requestNewsRecovery,checkNewsRecovery} from './worker-tick.mjs';
import {publicationTrigger} from './publication-trigger.mjs';
import {inspectPublicationSchedule} from './schedule-monitor.mjs';

const now=Date.parse('2026-12-22T02:00:00Z');
const slot=now+10*60000;
const env={GITHUB_RUN_ID:'97',GITHUB_TOKEN:'test-only',GITHUB_REPOSITORY:'Chizumulu/UTD',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'repository_dispatch'};
const run=(minutes,event='schedule',conclusion='success')=>({id:1,head_branch:'main',status:'completed',event,conclusion,
 created_at:new Date(now-minutes*60000).toISOString(),updated_at:new Date(now-minutes*60000).toISOString()});

test('GitHub refuses a scan on unavailable data, a busy run, a recent tick or a failure streak',async()=>{
 for(const [rows,reason] of [[[],'unverified'],[[{}],'unverified'],[[run(5)],'recent'],[[run(8,'repository_dispatch')],'recent'],
  [[{...run(35,'workflow_run'),status:'queued'}],'busy'],[[run(20,'repository_dispatch','skipped')],'paused'],
  [[20,40,60].map(m=>run(m,'repository_dispatch','failure')),'backoff']]){
  let calls=0;
  assert.equal(await checkNewsRecovery({token:'test',runId:97,now,fetcher:async()=>{calls++;return Response.json({workflow_runs:rows});}}),reason);
  assert.equal(calls,1);
 }
 assert.equal(await requestNewsRecovery({...env,CHITEKO_WORKER_RECOVERY_ENABLED:'false'}),'disabled');
 assert.equal(await requestNewsRecovery({...env,GITHUB_REPOSITORY:'other/repo'}),'disabled');
});

test('the Worker signals both ten-minute slots and never retries a lost dispatch',async()=>{
 assert.equal(await requestNewsRecovery(env,{now:now+60000,fetcher:async()=>assert.fail('off slot')}),'off-slot');
 for(const slot of [now,now+10*60000])for(const lost of [true,false]){
  const requests=[];
  const result=await requestNewsRecovery(env,{now:slot,fetcher:async(url,options)=>{
   requests.push([url,options]);
   if(lost)throw Error('lost reply');
   return new Response(null,{status:204});
  }});
  assert.equal(result,lost?'unavailable':'requested');
  assert.equal(requests.length,1);
  const [[url,options]]=requests;
  assert.equal(url,'https://api.github.com/repos/Chizumulu/UTD/dispatches');
  assert.equal(options.method,'POST');
  assert.equal(options.redirect,'manual');
  assert.equal(options.headers.authorization,'Bearer test-only');
  assert.deepEqual(JSON.parse(options.body),{event_type:'chiteko-news-tick'});
 }
});

test('redirected evidence and dispatches never forward credentials',async()=>{
 const requests=[];
 const fetcher=async(url,options)=>{
  requests.push({url,redirect:options.redirect});
  return Response.redirect('https://example.invalid/never-follow',307);
 };
 assert.equal(await checkNewsRecovery({now,fetcher,token:'test',runId:97}),'unavailable');
 assert.equal(await requestNewsRecovery(env,{now:slot,fetcher}),'dispatch-failed');
 assert.equal(requests.length,2);
 assert.ok(requests.every(r=>r.redirect==='manual'&&r.url.startsWith('https://api.github.com/repos/Chizumulu/UTD/')));
});

test('only the trusted production tick enters a full scan and payload fields cannot select content',async()=>{
 const tick={action:'chiteko-news-tick',repository:{full_name:env.GITHUB_REPOSITORY},client_payload:{mode:'other'}};
 const self={...run(0,'repository_dispatch'),id:97,status:'in_progress',conclusion:null};
 const trigger=(patch={},event=tick,other=run(55))=>publicationTrigger({...env,...patch},{
  readEvent:()=>event,now,fetcher:async(url,options)=>{
   assert.equal(options.headers.authorization,'Bearer test-only');
   return Response.json({workflow_runs:[self,other]});
  }
 });
 assert.deepEqual(await trigger(),{mode:'full',reason:'worker-recovery'});
 assert.equal((await trigger({},tick,run(5))).reason,'worker-recovery-recent');
 assert.equal((await trigger({},tick,{...self,id:98})).reason,'worker-recovery-busy');
 assert.equal((await trigger({GITHUB_RUN_ID:''})).mode,'skip');
 assert.equal((await trigger({GITHUB_REF:'refs/heads/test'})).mode,'skip');
 assert.equal((await trigger({},{...tick,action:'other'})).mode,'skip');
 assert.equal((await trigger({},{...tick,repository:{full_name:'other/repo'}})).mode,'skip');
});

test('monitor requires a completed Worker cycle, not just a green dispatch',async()=>{
 for(const [age,conclusion,status] of [[5,'skipped','delayed'],[35,'success','delayed'],[5,'success','recent']]){
  const actual=await inspectPublicationSchedule({now,workerEnabled:true,externalEnabled:false,fetcher:async url=>{
   if(url.endsWith('schedule'))return Response.json({workflow_runs:[run(60)]});
   if(url.endsWith('repository_dispatch'))return Response.json({workflow_runs:[run(age,'repository_dispatch')]});
   return Response.json({jobs:[{name:'publish',conclusion:'success',steps:[{name:'Confirm Worker publication cycle completed',conclusion}]}]});
  }});
  assert.equal(actual.status,status);
 }
});

test('next ten-minute slot can recover but a burst of failures still backs off',async()=>{
 for(const [rows,expected] of [[[run(10,'repository_dispatch')],'due'],[[run(4,'schedule','failure')],'due'],
  [[4,14,24].map(age=>run(age,'repository_dispatch','failure')),'backoff']]){
  assert.equal(await checkNewsRecovery({token:'test',runId:97,now,fetcher:async()=>Response.json({workflow_runs:rows})}),expected);
 }
});

test('a skipped duplicate retains verified recent evidence without masking failures or stale runs',async()=>{
 for(const [latest,age,status] of [['success',18,'recent'],['success',30,'delayed'],['failure',18,'delayed']]){
  const actual=await inspectPublicationSchedule({now,workerEnabled:true,externalEnabled:false,fetcher:async url=>{
   if(url.endsWith('schedule'))return Response.json({workflow_runs:[run(90)]});
   if(url.endsWith('repository_dispatch'))return Response.json({workflow_runs:[
    {...run(6,'repository_dispatch',latest),id:2},run(age,'repository_dispatch')]});
   return Response.json({jobs:[{name:'publish',conclusion:'success',steps:[{name:'Confirm Worker publication cycle completed',
    conclusion:url.endsWith('/2/jobs')?'skipped':'success'}]}]});
  }});
  assert.equal(actual.status,status);
 }
});

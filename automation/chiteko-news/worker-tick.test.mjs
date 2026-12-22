import assert from 'node:assert/strict';
import test from 'node:test';
import {requestNewsRecovery} from './worker-tick.mjs';
import {publicationTrigger} from './publication-trigger.mjs';
import {inspectPublicationSchedule} from './schedule-monitor.mjs';

const now=Date.parse('2026-12-22T02:00:00Z');
const env={GITHUB_TOKEN:'test-only',GITHUB_REPOSITORY:'Chizumulu/UTD',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'repository_dispatch'};
const run=(minutes,event='schedule',conclusion='success')=>({id:1,head_branch:'main',status:'completed',event,conclusion,
 created_at:new Date(now-minutes*60000).toISOString(),updated_at:new Date(now-minutes*60000).toISOString()});

test('Cron never dispatches on unavailable data, a busy run, a recent tick or a failure streak',async()=>{
 for(const [rows,reason] of [[[],'unverified'],[[{}],'unverified'],[[run(5)],'recent'],[[run(10,'repository_dispatch')],'recent'],
  [[{...run(35,'workflow_run'),status:'queued'}],'busy'],[[run(20,'repository_dispatch','skipped')],'paused'],
  [[20,40,60].map(m=>run(m,'repository_dispatch','failure')),'backoff']]){
  let calls=0;
  assert.equal(await requestNewsRecovery(env,{now,fetcher:async()=>{calls++;return Response.json({workflow_runs:rows});}}),reason);
  assert.equal(calls,1);
 }
 assert.equal(await requestNewsRecovery({...env,CHITEKO_WORKER_RECOVERY_ENABLED:'false'}),'disabled');
 assert.equal(await requestNewsRecovery({...env,GITHUB_REPOSITORY:'other/repo'}),'disabled');
});

test('late schedule requests the fixed event once even when the reply is lost and never sends a token to reads',async()=>{
 for(const lost of [true,false]){
  let posts=0,reads=0;
  const result=await requestNewsRecovery(env,{now,fetcher:async(url,options)=>{
   assert.equal(options.redirect,'manual');
   if(options.method==='POST'){
    posts++;
    assert.equal(url,'https://api.github.com/repos/Chizumulu/UTD/dispatches');
    assert.equal(options.headers.authorization,'Bearer test-only');
    assert.deepEqual(JSON.parse(options.body),{event_type:'chiteko-news-tick'});
    if(lost)throw Error('lost reply');
    return new Response(null,{status:204});
   }
   reads++;
   assert.equal(options.headers.authorization,undefined);
   return Response.json({workflow_runs:[run(1,'workflow_run'),run(45)]});
  }});
  assert.deepEqual([result,reads,posts],[lost?'unavailable':'requested',1,1]);
 }
});

test('the deployed runtime rejects redirected evidence and never forwards a dispatch',async()=>{
 for(const stage of ['read','write']){
  const requests=[];
  const status=await requestNewsRecovery(env,{now,fetcher:async(url,options)=>{
   requests.push({url,redirect:options.redirect});
   if(stage==='write'&&options.method!=='POST')return Response.json({workflow_runs:[run(45)]});
   return Response.redirect('https://example.invalid/never-follow',307);
  }});
  assert.equal(status,stage==='read'?'unavailable':'dispatch-failed');
  assert.equal(requests.length,stage==='read'?1:2);
  assert.ok(requests.every(r=>r.redirect==='manual'&&r.url.startsWith('https://api.github.com/repos/Chizumulu/UTD/')));
 }
});

test('only the trusted production tick enters a full scan and payload fields cannot select content',async()=>{
 const tick={action:'chiteko-news-tick',repository:{full_name:env.GITHUB_REPOSITORY},client_payload:{mode:'other'}};
 const trigger=(patch={},event=tick)=>publicationTrigger({...env,...patch},{readEvent:()=>event});
 assert.deepEqual(await trigger(),{mode:'full',reason:'worker-recovery'});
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

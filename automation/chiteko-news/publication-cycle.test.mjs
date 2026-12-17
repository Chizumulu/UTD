import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {GitCheckpoint,CheckpointConflict} from './git-checkpoint.mjs';
import {prepare,reservePublication,pendingPublication,bytesHash} from './publication.mjs';
import {readSiteFile} from './site-source.mjs';
import {runPublicationCycle} from './publication-cycle.mjs';
import {createRehearsalPublisher,REHEARSAL_REF} from './rehearsal-publisher.mjs';
import {reconcilePagesPublication} from './pages-receipt.mjs';
const source=readSiteFile(),A='2026-11-30T08:00:00.000Z',B='2026-11-30T09:00:00.000Z';
async function fixture(fn){
 const root=mkdtempSync(join(tmpdir(),'ctn-cycle-'));
 try{
  const make=name=>{const p=join(root,name);execFileSync('git',['init','-q','--bare',p]);return new GitCheckpoint(p);};
  const state=make('state'),site=make('site');
  const blob=site.git(['hash-object','-w','--stdin'],readFileSync('data.js','utf8'));
  const tree=site.git(['mktree'],'100644 blob '+blob+'\tdata.js\n');
  const sourceCommit=site.git(['commit-tree',tree,'-m','source']);
  site.git(['update-ref',REHEARSAL_REF,sourceCommit]);site.git(['update-ref','refs/heads/main',sourceCommit]);
  const pub=createRehearsalPublisher(site.repo);
  let collected=0,publications=0,observe=true;
  const collect=async({checkpoint})=>{collected++;return {source,sourceCommit,observedAt:collected===1?A:B,sourceComplete:true,rss:{ok:false},verifiedPreviousCommit:checkpoint.sourceCommit};};
  const publish=async pending=>{publications++;return pub(pending);};
  // Test-only receipt adapter: actual Git bytes and head, deterministic simulated Pages evidence.
  const verify=async store=>{
   if(!observe)throw Error('Mock deployment unavailable');
   const old=await store.read(),pending=pendingPublication(old.state);
   if(!pending)return old;
   const head=site.git(['rev-parse',REHEARSAL_REF]);
   const body=site.git(['show',head+':chiteko-news-feed.json'])+'\n';
   if(body!==pending.body)throw Error('Not deployed');
   const next=structuredClone(old.state);next.sequence++;
   next.publicationReceipt={digest:pending.digest,revision:pending.revision,sourceCommit:pending.sourceCommit,pagesCommit:head,availableAt:B,deployedAt:B,runId:1,jobId:1,deploymentId:1,statusId:1};
   return await store.commit(next,{expectedHead:old.head,expectedSequence:old.state.sequence});
  };
  const options={mode:'rehearsal',store:state,collect,publish,verify};
  await fn({options,state,site,sourceCommit,pub,counts:()=>({collected,publications}),setObserve:v=>{observe=v;}});
 }finally{rmSync(root,{recursive:true,force:true});}
}
test('default disabled does not read or write, production mode not supported',async()=>{
 const fail=()=>{throw Error('unexpected');};
 assert.deepEqual(await runPublicationCycle({store:{read:fail,commit:fail},collect:fail,publish:fail,verify:fail}),{status:'disabled'});
 await assert.rejects(runPublicationCycle({mode:'production'}),/rehearsal/);
});
test('real isolated Git publication and repeated scan suppress duplicate commits',async()=>fixture(async({options,state,site,sourceCommit,counts})=>{
 const events=[];
 const first=await runPublicationCycle({...options,report:e=>events.push(e)});assert.equal(first.status,'confirmed');
 const receipt=events.find(e=>e.event==='chiteko-publication-confirmed');
 assert.equal(receipt.digest,first.digest);
 assert.equal(receipt.publicationId,first.sequence-1);
 assert.equal(receipt.nativeFirstPublished,0);
 const published=site.git(['rev-parse',REHEARSAL_REF]);
 assert.notEqual(published,sourceCommit);assert.equal(site.git(['rev-parse','refs/heads/main']),sourceCommit);
 assert.equal(site.git(['show',published+':data.js']),site.git(['show',sourceCommit+':data.js']));
 assert.equal((await runPublicationCycle(options)).status,'unchanged');
 assert.equal(site.git(['rev-parse',REHEARSAL_REF]),published);assert.equal(counts().publications,1);
 assert.equal(pendingPublication(state.read().state),null);
}));
test('pending publication survives deployment outage, restart and lost reply',async()=>fixture(async({options,state,site,counts,setObserve})=>{
 setObserve(false);const first=await runPublicationCycle({...options,publish:async p=>{await options.publish(p);throw Error('lost reply');}});
 assert.equal(first.status,'waiting-receipt');
 const pending=pendingPublication(state.read().state),head=site.git(['rev-parse',REHEARSAL_REF]);assert.equal(first.digest,pending.digest);
 const restarted=new GitCheckpoint(state.repo);
 setObserve(true);const second=await runPublicationCycle({...options,store:restarted});assert.equal(second.status,'confirmed');
 assert.equal(first.digest,second.digest);assert.equal(counts().collected,1);assert.equal(counts().publications,1);assert.equal(site.git(['rev-parse',REHEARSAL_REF]),head);
}));
test('crash after staging before reserve resumes only owned stage',async()=>fixture(async({options,state,counts})=>{
 let writes=0;const interrupted={read:()=>state.read(),commit:(s,e)=>{if(++writes===2)throw Error('crash');return state.commit(s,e);}};
 await assert.rejects(runPublicationCycle({...options,store:interrupted}),/crash/);
 assert.equal(state.read().state.sequence,1);
 assert.equal((await runPublicationCycle(options)).status,'confirmed');assert.equal(counts().collected,1);
}));
test('unowned offline preview cannot be promoted automatically',async()=>fixture(async({options,state})=>{
 const old=state.read(),input=await options.collect({checkpoint:old.state});
 state.commit(prepare(old.state,input),{expectedHead:null,expectedSequence:0});
 await assert.rejects(runPublicationCycle(options),/Unowned/);assert.equal(state.read().state.sequence,1);
}));
test('concurrent CAS collision re-reads and does not duplicate publication',async()=>fixture(async({options,state,site})=>{
 const results=await Promise.all([runPublicationCycle(options),runPublicationCycle(options)]);
 assert.ok(results.every(x=>['confirmed','unchanged','superseded','waiting-receipt'].includes(x.status)));
 assert.equal(Number(site.git(['rev-list','--count',REHEARSAL_REF])),2);
 assert.equal(pendingPublication(state.read().state),null);
}));
test('exact bytes idempotent and stale or conflicting publication IDs rejected',async()=>fixture(async({options,state,site,pub,setObserve})=>{
 setObserve(false);await runPublicationCycle(options);
 const pending=pendingPublication(state.read().state),head=site.git(['rev-parse',REHEARSAL_REF]);
 assert.equal((await pub(pending)).reused,true);
 const altered=JSON.parse(pending.body);altered.articles=[{id:'fake'}];const body=JSON.stringify(altered)+'\n';
 await assert.rejects(pub({...pending,body,digest:bytesHash(body)}),/conflicting/);
 await assert.rejects(pub({...pending,body}),/checksum/);
 assert.equal(site.git(['rev-parse',REHEARSAL_REF]),head);
}));
test('async Pages receipt store accepts empty pending without synchronous assumptions',async()=>fixture(async({state})=>{
 const store={read:async()=>state.read(),commit:async()=>{throw Error('unexpected write');}};
 assert.equal((await reconcilePagesPublication(store)).state.sequence,0);
}));

 test('receipt diagnostics preserve pending bytes and redact arbitrary errors',async()=>fixture(async({options,state,counts})=>{
 const events=[];
 const result=await runPublicationCycle({...options,verify:async()=>{throw Error('secret-token-private-url');},report:e=>events.push(e)});
 assert.equal(result.status,'waiting-receipt');
 assert.equal(pendingPublication(state.read().state).digest,result.digest);
 assert.equal(counts().collected,1);
 assert.ok(events.length>=2);
 assert.ok(events.filter(e=>e.event==='chiteko-publication-diagnostic').every(e=>e.code==='unclassified'));
 assert.ok(!JSON.stringify(events).includes('secret-token'));
 }));

import {publicationTrigger,nativeSuiteResumeKey} from './publication-trigger.mjs';
const deploySha='a'.repeat(40),deployRepo='Chizumulu/UTD';
function triggerFixture({files=[{filename:'data.js'}],head=deploySha,patch={},link='',http=200}={}){
 const payload={action:'completed',repository:{full_name:deployRepo},workflow_run:{id:123,path:'.github/workflows/deploy-pages.yml',head_repository:{full_name:deployRepo},head_branch:'main',status:'completed',conclusion:'success',event:'push',head_sha:deploySha,...patch}};
 let calls=0;
 const run=()=>publicationTrigger({GITHUB_EVENT_NAME:'workflow_run',GITHUB_TOKEN:'test-token',GITHUB_EVENT_PATH:'fixture'},{readEvent:()=>payload,fetcher:async(url,opts)=>{
  calls++;assert.equal(opts.redirect,'error');assert.equal(opts.method,undefined);
  if(http!==200)return new Response('',{status:http});
  if(url.endsWith('git/ref/heads/main'))return Response.json({ref:'refs/heads/main',object:{type:'commit',sha:head}});
  assert.ok(url.endsWith('commits/'+deploySha+'?per_page=100'));
  return Response.json({sha:deploySha,files},{headers:{link}});
 }});
 return {run,calls:()=>calls};
}
test('trusted deployment trigger preserves cron/manual and classifies feed changes as receipt-only',async()=>{
 for(const event of ['schedule','workflow_dispatch'])assert.equal((await publicationTrigger({GITHUB_EVENT_NAME:event},{fetcher:()=>assert.fail('unexpected')})).mode,'full');
 assert.equal((await triggerFixture().run()).mode,'full');
 for(const files of [[{filename:'chiteko-news-feed.json'}],[{filename:'data.js'},{filename:'chiteko-news-feed.json'}],[{filename:'renamed.json',previous_filename:'chiteko-news-feed.json'}]])assert.equal((await triggerFixture({files}).run()).mode,'receipt-only');
});
test('untrusted failed fork stale incomplete or unavailable deployment evidence cannot trigger production',async()=>{
 for(const patch of [{head_repository:{full_name:'fork/UTD'}},{head_branch:'feature'},{conclusion:'failure'},{path:'.github/workflows/other.yml'},{event:'pull_request'}]){
  const t=triggerFixture({patch});assert.equal((await t.run()).mode,'skip');assert.equal(t.calls(),0);
 }
 for(const options of [{head:'b'.repeat(40)},{files:[]},{link:'<next>; rel="next"'},{http:403}])assert.equal((await triggerFixture(options).run()).mode,'skip');
});
test('receipt-only deployment cannot collect or publish even after restart or failed verification',async()=>fixture(async({options,state,site,counts,setObserve})=>{
 setObserve(false);await runPublicationCycle(options);
 const pending=pendingPublication(state.read().state),head=site.git(['rev-parse',REHEARSAL_REF]);
 const guarded={...options,receiptOnly:true,collect:()=>assert.fail('no collection'),publish:()=>assert.fail('no publication')};
 assert.equal((await runPublicationCycle(guarded)).status,'waiting-receipt');
 assert.equal(pendingPublication(state.read().state).digest,pending.digest);
 setObserve(true);assert.equal((await runPublicationCycle(guarded)).status,'confirmed');
 assert.equal((await runPublicationCycle(guarded)).status,'unchanged');
 assert.equal(site.git(['rev-parse',REHEARSAL_REF]),head);
 assert.equal(counts().publications,1);
}));

import {runBoundedPublication} from './publication-cycle.mjs';
test('bounded production orchestration performs exactly two cycles only after recovering an existing reservation',async()=>fixture(async({options,state,setObserve,counts})=>{
 setObserve(false);await runPublicationCycle(options);
 const events=[];let calls=0;
 setObserve(true);
 const result=await runBoundedPublication({...options,report:e=>events.push(e)},{cycle:async opts=>{calls++;return runPublicationCycle(opts);}});
 assert.equal(calls,2);assert.equal(result.status,'unchanged');assert.equal(counts().publications,1);
 assert.equal(events.filter(e=>e.event==='chiteko-recovered-before-scan').length,1);
 assert.equal(pendingPublication(state.read().state),null);
}));
test('bounded orchestration stops after one cycle for pending outage, idle and receipt-only modes',async()=>fixture(async({options,state,setObserve})=>{
 let calls=0;const cycle=async opts=>{calls++;return runPublicationCycle(opts);};
 setObserve(false);assert.equal((await runBoundedPublication(options,{cycle})).status,'waiting-receipt');assert.equal(calls,1);
 calls=0;assert.equal((await runBoundedPublication(options,{cycle})).status,'waiting-receipt');assert.equal(calls,1);
 setObserve(true);calls=0;
 assert.equal((await runBoundedPublication({...options,receiptOnly:true,collect:()=>assert.fail('collect'),publish:()=>assert.fail('publish')},{cycle})).status,'confirmed');assert.equal(calls,1);
 calls=0;assert.equal((await runBoundedPublication(options,{cycle})).status,'unchanged');assert.equal(calls,1);
}));
test('malformed null completion payload fails closed without API requests',async()=>{
 assert.equal((await publicationTrigger({GITHUB_EVENT_NAME:'workflow_run'},{readEvent:()=>null,fetcher:()=>assert.fail('unexpected')})).mode,'skip');
});


test('suite automatic resume only accepts verified full schedule, deployment and recovery triggers',async()=>{
 const cron={GITHUB_EVENT_NAME:'schedule',GITHUB_RUN_ID:'100'};
 assert.equal(nativeSuiteResumeKey(await publicationTrigger(cron),cron),'schedule:100');
 const event={GITHUB_EVENT_NAME:'workflow_run'};
 assert.equal(nativeSuiteResumeKey(await triggerFixture().run(),event),'site-deployment:123');
 assert.equal(nativeSuiteResumeKey(await triggerFixture({files:[{filename:'chiteko-news-feed.json'}]}).run(),event),null);
 assert.equal(nativeSuiteResumeKey(await triggerFixture({head:'b'.repeat(40)}).run(),event),null);
 assert.equal(nativeSuiteResumeKey({mode:'full',reason:'schedule-recovery',sourceRunId:456},event),'schedule-recovery:456');
 for(const bad of [{mode:'receipt-only',reason:'site-deployment',sourceRunId:123},{mode:'skip',reason:'schedule-recovery',sourceRunId:123},{mode:'full',reason:'site-deployment'},{mode:'full',reason:'other',sourceRunId:123}]){
  assert.equal(nativeSuiteResumeKey(bad,event),null);
 }
 assert.equal(nativeSuiteResumeKey({mode:'full',reason:'workflow_dispatch'},{GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ID:'100'}),null);
 assert.equal(nativeSuiteResumeKey({mode:'full',reason:'schedule'},{GITHUB_EVENT_NAME:'schedule'}),null);
});

test('3.4 trusted independent cup schedule provides recovery, but cannot self-trigger or accept untrusted events',async()=>{
 const now=Date.parse('2026-12-03T01:00:00Z');
 const run={id:456,path:'.github/workflows/mmbelwa-discovery.yml',head_repository:{full_name:deployRepo},head_branch:'main',status:'completed',conclusion:'success',event:'schedule',head_sha:deploySha,updated_at:new Date(now-60000).toISOString()};
 const delayed=[{event:'schedule',head_branch:'main',created_at:new Date(now-3600000).toISOString(),status:'completed',conclusion:'success'}];
 const invoke=(patch={},workflow_runs=delayed)=>publicationTrigger({GITHUB_EVENT_NAME:'workflow_run',GITHUB_TOKEN:'test-token'},{now,readEvent:()=>({action:'completed',repository:{full_name:deployRepo},workflow_run:{...run,...patch}}),fetcher:async()=>Response.json({workflow_runs})});
 assert.equal((await invoke()).reason,'schedule-recovery');
 const lateMonitor={path:'.github/workflows/chiteko-news-schedule-monitor.yml',conclusion:'failure',
  updated_at:new Date(now-20*60000).toISOString()};
 assert.equal((await invoke(lateMonitor)).reason,'schedule-recovery');
 const fixtureSync={path:'.github/workflows/fixture-date-sync.yml'};
 assert.equal((await invoke(fixtureSync)).reason,'schedule-recovery');
 assert.equal((await invoke({...fixtureSync,conclusion:'failure'})).mode,'skip');
 assert.equal((await invoke({...fixtureSync,event:'workflow_dispatch'})).mode,'skip');
 assert.equal((await invoke(lateMonitor,[{event:'schedule',head_branch:'main',
  created_at:new Date(now-60000).toISOString(),status:'completed',conclusion:'success'}])).mode,'skip');
 assert.equal((await invoke({},[])).mode,'skip');
 assert.equal((await invoke({event:'pull_request'})).mode,'skip');
 assert.equal((await invoke({path:'.github/workflows/chiteko-news-production.yml'})).mode,'skip');
 assert.equal((await invoke({updated_at:new Date(now-3600000).toISOString()})).mode,'skip');
 assert.equal((await invoke({head_repository:{full_name:'fork/UTD'}})).mode,'skip');
 assert.equal((await invoke({},[{event:'schedule',head_branch:'main',created_at:new Date(now-60000).toISOString(),status:'in_progress'}])).mode,'skip');
});

test('failed editorial checkpoint emits only a fixed phase and reason, and still fails closed',async()=>fixture(async({options,state,counts})=>{
 await runPublicationCycle(options);
 const before=state.read();
 const reports=[];
 const fault=Error('Invalid native editorial job');
 fault.stack='private draft and scoped credential';
 await assert.rejects(runPublicationCycle({...options,mode:'production',
  report:row=>reports.push(row),editorial:async()=>{throw fault;}}),error=>error===fault);
 assert.deepEqual(reports,[{event:'chiteko-publication-failure',phase:'editorial',code:'editorial-job-invalid'}]);
 assert.doesNotMatch(JSON.stringify(reports),/private draft|credential/);
 assert.equal(state.read().head,before.head);
 assert.equal(counts().publications,1);
}));

test('unrecognized write failures never expose their message, stack, or Git arguments',async()=>fixture(async({options,state,counts})=>{
 const reports=[];
 const fault=Object.assign(Error('private credential'),{cmd:'git push https://sensitive.example/state',stderr:'private draft'});
 const store={read:()=>state.read(),commit:()=>{throw fault;}};
 await assert.rejects(runPublicationCycle({...options,mode:'production',store,
  report:row=>reports.push(row)}),error=>error===fault);
 assert.deepEqual(reports,[{event:'chiteko-publication-failure',phase:'stage-write',code:'git-command-failed'}]);
 assert.equal(state.read().head,null);
 assert.equal(counts().publications,0);
}));

test('baseline-first publishes changed feed before editorial and resumes editorial on the stable feed',async()=>fixture(async({options,counts})=>{
 let calls=0;
 const run=()=>runPublicationCycle({...options,baselineFirst:true,editorial:async({old})=>{calls++;return old;}});
 assert.equal((await run()).status,'confirmed');
 assert.equal(calls,0);
 assert.equal((await run()).status,'unchanged');
 assert.equal(calls,1);
 assert.equal(counts().publications,1);
}));

test('new video publishes before either editorial queue even when baseline-first flag is off',async()=>fixture(async({options,counts,state})=>{
 let scans=0,ai=0,instagram=0;
 const video={id:'mlIWGMvFIWg',channel:'UC5JtIP2gExbPDMbNMFr3aHA',title:'New public video',published:'2026-11-30T08:30:00Z'};
 const collect=async args=>({...await options.collect(args),rss:{ok:true,videos:++scans===1?[]:[video]}});
 const events=[];
 assert.equal((await runPublicationCycle({...options,collect})).status,'confirmed');
 const second=await runPublicationCycle({...options,collect,baselineFirst:false,editorial:async()=>{ai++;throw Error('AI unavailable');},instagram:async()=>{instagram++;throw Error('Instagram unavailable');},report:e=>events.push(e)});
 assert.equal(second.status,'confirmed');assert.equal(ai,0);assert.equal(instagram,0);
 assert.equal(counts().publications,2);
 assert.ok(events.some(e=>e.event==='chiteko-video-first'&&e.ids.includes('video:'+video.id)));
 assert.ok(state.read().state.ledger.articles.some(a=>a.id==='video:'+video.id));
}));

import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectPublicationSchedule} from './schedule-monitor.mjs';

const now=Date.parse('2026-12-03T09:00:00Z');
const runs=[3,2,1].map((id,index)=>({id,event:'workflow_dispatch',head_branch:'main',display_title:'Chiteko external schedule',
 actor:{login:'github-actions[bot]'},status:'completed',conclusion:'success',
 updated_at:new Date(now-(index+1)*60000).toISOString()}));
const jobs={jobs:[{name:'publish',conclusion:'success',steps:[{name:'Confirm external publication cycle completed',conclusion:'success'}]}]};
test('manual dispatch and successful skipped jobs cannot make the monitor healthy',async()=>{
 const fetcher=async url=>{
  if(url.endsWith('schedule'))return Response.json({workflow_runs:[]});
  if(url.endsWith('workflow_dispatch'))return Response.json({workflow_runs:[{...runs[0],actor:{login:'owner'}},...runs.slice(1)]});
  assert.ok(!url.endsWith('/3/jobs'));
  return Response.json(url.endsWith('/2/jobs')?{jobs:[]}:jobs);
 };
 const actual=await inspectPublicationSchedule({now,fetcher,externalEnabled:true});
 assert.equal(actual.status,'no-evidence');
 assert.equal(actual.consecutiveExternalFailures,1);
 assert.equal(actual.lastVerifiedExternalCompletion,runs[2].updated_at);
});
test('a verified external completion can supply evidence even if the primary query fails',async()=>{
 const fetcher=async url=>url.endsWith('schedule')?new Response(null,{status:503}):
  Response.json(url.endsWith('workflow_dispatch')?{workflow_runs:runs}:jobs);
 const actual=await inspectPublicationSchedule({now,fetcher,externalEnabled:true});
 assert.equal(actual.status,'recent');
 assert.equal(actual.primary,'unavailable');
 assert.equal(actual.lastVerifiedExternalCompletion,runs[0].updated_at);
});

test('only a recent verified main full scan can cover a delayed schedule after a skipped Worker',async()=>{
 for(const [age,step,branch,expected] of [[21,'success','main','recent'],[30,'success','main','delayed'],
  [5,'skipped','main','delayed'],[5,'success','test','delayed'],[-1,'success','main','delayed']]){
  const row=(id,event,minutes,head_branch='main')=>({...runs[0],id,event,head_branch,
   updated_at:new Date(now-minutes*60000).toISOString(),created_at:new Date(now-minutes*60000).toISOString()});
  const fetcher=async url=>{
   if(url.endsWith('=schedule'))return Response.json({workflow_runs:[row(1,'schedule',367)]});
   if(url.endsWith('=repository_dispatch'))return Response.json({workflow_runs:[row(2,'repository_dispatch',15)]});
   if(url.endsWith('=workflow_run'))return Response.json({workflow_runs:[row(3,'workflow_run',4),row(4,'workflow_run',age,branch)]});
   return Response.json({jobs:[{name:'publish',conclusion:'success',steps:[
    {name:'Confirm automatic full scan completed',conclusion:url.endsWith('/4/jobs')?step:'skipped'}]}]});
  };
  const result=await inspectPublicationSchedule({now,fetcher,workerEnabled:true,externalEnabled:false,includeAutomaticScans:true});
  assert.equal(result.status,expected);
  assert.equal(result.ageMinutes,367);
  assert.equal(result.worker,'no-recent-completion');
  if(expected==='recent')assert.equal(result.primary,'delayed');
  // Other recovery triggers must not be throttled by the monitor's fallback.
  assert.equal((await inspectPublicationSchedule({now,fetcher,workerEnabled:true,externalEnabled:false})).status,'delayed');
 }
});

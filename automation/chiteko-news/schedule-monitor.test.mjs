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

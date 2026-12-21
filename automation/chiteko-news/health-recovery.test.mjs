import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationTrigger} from './publication-trigger.mjs';

const now=Date.parse('2026-12-21T08:45:00Z');
const ago=minutes=>new Date(now-minutes*60000).toISOString();
const repo={full_name:'Chizumulu/UTD'};
const source={event:'schedule',head_branch:'main',head_repository:repo,path:'.github/workflows/automation-health.yml',
 status:'completed',conclusion:'success',head_sha:'a'.repeat(40),id:731,updated_at:ago(1)};
const env={GITHUB_EVENT_NAME:'workflow_run',GITHUB_EVENT_PATH:'event.json',GITHUB_TOKEN:'test'};
function probe(change={},age=166){
 return publicationTrigger(env,{now,
  readEvent:()=>({action:'completed',repository:repo,workflow_run:{...source,...change}}),
  fetcher:async url=>age===null?new Response(null,{status:503}):Response.json({workflow_runs:
   url.endsWith('schedule')?[{event:'schedule',head_branch:'main',status:'completed',conclusion:'success',created_at:ago(age)}]:[]})});
}
test('successful automation health can recover an overdue main schedule',async()=>{
 assert.deepEqual(await probe(),{mode:'full',reason:'schedule-recovery',sourceRunId:731});
 for(const age of [0,10,29,null])assert.equal((await probe({},age)).mode,'skip');
});
test('untrusted, outdated and manual health runs cannot publish',async()=>{
 for(const change of [{event:'workflow_dispatch'},{head_branch:'other'},{head_repository:{full_name:'other/repo'}},
   {updated_at:ago(45)},{updated_at:ago(-1)},{conclusion:'failure'},{path:'.github/workflows/unknown.yml'}]){
  assert.equal((await probe(change)).mode,'skip');
 }
});

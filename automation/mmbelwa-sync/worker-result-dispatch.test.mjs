import test from 'node:test';
import assert from 'node:assert/strict';
import {recentFinalEvidence,dispatchMmbelwaResultsIfDue} from './worker-result-dispatch.mjs';

const now=Date.parse('2026-12-08T15:00:00Z');
const row={homeTeam:'Sonda United FC',awayTeam:'Mafu Stars FC',status:'full_time',homeScore:2,awayScore:1};
const item=(match=row,ts=now,code='NRFA Mmbelwa Cup')=>({rawUpdateId:'test',sourceTimestamp:new Date(ts).toISOString(),structured:{competition:{name:code},matches:[match]}});
test('fresh cup final only; ignore other cups, live, stale and invalid scores',()=>{
 assert.equal(recentFinalEvidence([item(),item(),item({...row,status:'live'}),item(row,now-13*3600000),item(row,now,'Presidential FA Cup'),item({...row,homeScore:null})],now).length,1);
});
test('draw evidence triggers verification rather than inventing winner',()=>{
 assert.equal(recentFinalEvidence([item({...row,homeScore:1})],now).length,1);
});
function harness(items,status=204){
 const kv=new Map(),calls=[];
 const env={GITHUB_TOKEN:'test-token',GITHUB_REPOSITORY:'Chizumulu/UTD',APPROVALS:{get:async k=>kv.get(k),put:async(k,v)=>kv.set(k,v)}};
 const fetcher=async(url,options)=>{calls.push({url,options});return url.includes('api.chizumulu.net')?Response.json({items}):new Response(null,{status});};
 const run=(at=now)=>dispatchMmbelwaResultsIfDue(env,{now:at,fetcher,log:()=>{}});
 return {env,calls,run,kv};
}
test('dispatches only signal, deduplicates, and bounds same-evidence retry',async()=>{
 const h=harness([item()]);
 assert.equal((await h.run()).reason,'dispatch_accepted');
 assert.equal((await h.run(now+10*60000)).reason,'duplicate_or_retry_cooldown');
 assert.equal((await h.run(now+40*60000)).reason,'dispatch_accepted');
 assert.equal((await h.run(now+80*60000)).reason,'duplicate_or_retry_cooldown');
 const posts=h.calls.filter(c=>c.options.method==='POST');
 assert.equal(posts.length,2);
 const body=JSON.parse(posts[0].options.body);
 assert.equal(body.event_type,'mmbelwa-results-observed');
 assert.deepEqual(Object.keys(body.client_payload),['evidenceHash']);
});
test('no finals and kill switch never dispatch',async()=>{
 const h=harness([item({...row,status:'live'})]);
 assert.equal((await h.run()).reason,'no_recent_final_evidence');
 h.env.MMBELWA_RESULT_DISPATCH_ENABLED='false';
 assert.equal((await h.run()).reason,'disabled');
 assert.equal(h.calls.length,1);assert.equal(h.kv.size,0);
});
test('failed dispatch does not claim publication and remains bounded',async()=>{
 const h=harness([item()],403);
 assert.equal((await h.run()).ok,false);
 assert.equal((await h.run(now+10*60000)).reason,'duplicate_or_retry_cooldown');
 assert.equal((await h.run(now+40*60000)).ok,false);
 assert.equal((await h.run(now+80*60000)).reason,'duplicate_or_retry_cooldown');
});

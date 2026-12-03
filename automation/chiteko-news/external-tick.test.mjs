import test from 'node:test';
import assert from 'node:assert/strict';
import {externalTick} from './external-tick.mjs';
const reply=data=>Response.json(data);
test('preflight refuses busy or unverified state, submits only once and never retries an uncertain dispatch',async()=>{
 for(const [status,expected] of [[401,'authentication'],[403,'permission-or-rate-limit'],[404,'workflow-or-access'],[429,'rate-limit']]){
  assert.equal((await externalTick('mock',{fetcher:async()=>new Response(null,{status})})).status,expected);
 }
 assert.equal((await externalTick('mock',{fetcher:async url=>reply(url.includes('external-tick')?{workflow_runs:[]}:{total_count:1})})).status,'busy');
 assert.equal((await externalTick('mock',{fetcher:async()=>reply({})})).status,'incomplete-evidence');
 for(const lost of [false,true]){
  let posts=0;
  const fetcher=async(url,init)=>{
   if(init.method==='POST'){
    posts++;assert.deepEqual(JSON.parse(init.body),{ref:'main',inputs:{source:'external'}});
    if(lost)throw Error('lost reply');
    return new Response(null,{status:204});
   }
   return reply(url.includes('event=')?{workflow_runs:[]}:{total_count:0});
  };
  assert.equal((await externalTick('mock',{fetcher})).status,lost?'network-or-invalid-response':'requested');
  assert.equal(posts,1);
 }
});

test('three recent preflight failures open the circuit before any production requests',async()=>{
 const now=Date.parse('2026-12-03T01:45:00Z');
 let calls=0;
 const result=await externalTick('mock',{now,fetcher:async()=>{calls++;return reply({workflow_runs:[40,30,20].map(minute=>({conclusion:'failure',updated_at:'2026-12-03T01:'+minute+':00Z'}))});}});
 assert.equal(result.status,'circuit-open');assert.equal(calls,1);
});

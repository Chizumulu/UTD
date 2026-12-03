import test from 'node:test';
import assert from 'node:assert/strict';
import {externalTick} from './external-tick.mjs';
const reply=data=>Response.json(data);
test('preflight refuses busy or unverified state, submits only once and never retries an uncertain dispatch',async()=>{
 for(const [status,expected] of [[401,'authentication'],[403,'permission-or-rate-limit'],[404,'workflow-or-access'],[429,'rate-limit']]){
  assert.equal((await externalTick('mock',{fetcher:async()=>new Response(null,{status})})).status,expected);
 }
 assert.equal((await externalTick('mock',{fetcher:async()=>reply({total_count:1})})).status,'busy');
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

import test from 'node:test';
import assert from 'node:assert/strict';
import {shardFor,mergeShardResults} from './smoke-shards.mjs';
const names=['desktop-1440 homepage and layout','desktop-1440 rounds','desktop-1440 JavaScript runtime','mobile-390 homepage and layout','mobile-390 squad','mobile-390 JavaScript runtime','Cup fixture summary 320 ko','new unknown test'];
const sample=()=>[0,1].map(worker=>names.map((name,i)=>{
 const owner=shardFor(name,2);
 return owner===worker?(i===6?{name,skipped:true,reason:'representative case retained'}:{name,ok:true,durationMs:1}):{name,delegated:true,to:owner};
}));
test('dependent desktop and mobile chains stay intact; each independent test assigned exactly once',()=>{
 assert.ok(names.slice(0,3).every(name=>shardFor(name,2)===0));
 assert.ok(names.slice(3,6).every(name=>shardFor(name,2)===1));
 assert.ok(names.every(name=>shardFor(name,1)===0));
 assert.equal(mergeShardResults(sample()).length,names.length);
 assert.equal(mergeShardResults(sample()).filter(r=>r.skipped).length,1);
});
test('missing, duplicate, order mismatch and wrong delegation block aggregate',()=>{
 for(const mutate of [
  l=>l[0].pop(),
  l=>l[1][0]={name:names[0],ok:true},
  l=>l[0][0]={name:names[0],delegated:true,to:1},
  l=>l[1][0].name='different',
  l=>l[1][0].to=1
 ]){
  const l=sample();mutate(l);assert.throws(()=>mergeShardResults(l));
 }
});
test('real test failures are preserved rather than hidden',()=>{
 const l=sample();l[0][0]={name:names[0],ok:false,error:'failure'};
 assert.equal(mergeShardResults(l)[0].ok,false);
});

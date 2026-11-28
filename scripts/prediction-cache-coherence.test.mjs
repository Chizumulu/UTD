import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {stampPredictionData,protectPredictionCache,protectPredictionWorker} from './prediction-cache-coherence.mjs';
const rawWorker=readFileSync('predict-worker.js','utf8');
const rawApp=readFileSync('app.js','utf8');
const app=protectPredictionCache(rawApp);
function extract(name,source=app){
 const i=source.indexOf('function '+name+'('),j=source.indexOf('\n  }',i);
 assert.ok(i>=0&&j>i,name);return source.slice(i,j+4);
}
test('deterministic data stamp, different revision for an updated result',()=>{
 const a=stampPredictionData('const score=0;'),b=stampPredictionData('const score=1;');
 assert.equal(a.revision,stampPredictionData('const score=0;').revision);
 assert.notEqual(a.revision,b.revision);
 assert.match(a.revision,/^[a-f0-9]{64}$/);
 assert.throws(()=>stampPredictionData(a.data));
});
test('worker loads matching data and returns loaded revision, rejects stale cached data',()=>{
 const a=stampPredictionData('function runMonteCarloSimulation(){return 42}'),b=stampPredictionData('function runMonteCarloSimulation(){return 43}');
 const worker=protectPredictionWorker(rawWorker);
 function boot(stamped,expected){
  const messages=[];
  const ctx={URLSearchParams,self:{location:{search:'?dataV=abcdef&dataRev='+expected},postMessage:m=>messages.push(m)}};
  ctx.importScripts=url=>{assert.equal(url,'data.js?v=abcdef');runInNewContext(stamped.data,ctx)};
  // Use a single context so classic-script lexical bindings are shared.
  const vm=awaitContext(ctx);
  vm.importScripts=url=>{assert.equal(url,'data.js?v=abcdef');runInNewContext(stamped.data,vm)};
  runInNewContext(worker,vm);
  vm.self.onmessage({data:{requestId:1,iterations:1}});
  return messages[0];
 }
 // runInNewContext(contextObject) contextifies the same object on first use.
 function awaitContext(c){return c}
 assert.equal(boot(a,a.revision).result,42);
 assert.equal(boot(a,a.revision).dataRevision,a.revision);
 assert.throws(()=>boot(a,b.revision),/revision mismatch/);
 assert.equal(boot(b,b.revision).result,43);
});
test('cached prediction key changes with loaded data and worker version',()=>{
 const source=extract('prsSignature');
 const data='a'.repeat(64),team=[{nameEn:'A',pts:3,played:1,goalsFor:1,goalsAgainst:0}];
 const sig=(rev,worker)=>runInNewContext('const UTD_DATA_CACHE_REVISION='+JSON.stringify(rev)+';'+source+';prsSignature(team,null)',{team,ASSET_VERSIONS:{data:'requested',predictWorker:worker}});
 assert.equal(sig(data,'one'),sig(data,'one'));
 assert.notEqual(sig(data,'one'),sig(data,'two'));
 assert.notEqual(sig(data,'one'),sig('b'.repeat(64),'one'));
});
test('stale response falls back instead of polluting prediction result',async()=>{
 const revision='a'.repeat(64);
 const listeners={};
 let terminated=0,fallbacks=0;
 const worker={addEventListener:(k,fn)=>listeners[k]=fn,removeEventListener:()=>{},terminate:()=>terminated++,postMessage:msg=>queueMicrotask(()=>listeners.message({data:{requestId:msg.requestId,result:'stale',dataRevision:'wrong'}}))};
 const ctx={getPredictWorker:()=>worker,predictWorker:worker,predictWorkerFailed:false,predictWorkerRequestSeq:0,pendingPredictRequests:new Map(),PREDICT_WORKER_TIMEOUT_MS:1000,UTD_DATA_CACHE_REVISION:revision,setTimeout,clearTimeout};
 runInNewContext(extract('requestPredictWorker'),ctx);
 assert.equal(await ctx.requestPredictWorker({},()=>{fallbacks++;return 'fresh'}),'fresh');
 assert.equal(fallbacks,1);assert.equal(terminated,1);assert.equal(ctx.predictWorkerFailed,true);
});
test('matching revision keeps worker result and never falls back',async()=>{
 const revision='b'.repeat(64),listeners={};
 const worker={addEventListener:(k,fn)=>listeners[k]=fn,removeEventListener:()=>{},terminate:()=>assert.fail('unexpected terminate'),postMessage:msg=>queueMicrotask(()=>listeners.message({data:{requestId:msg.requestId,result:123,dataRevision:revision}}))};
 const ctx={getPredictWorker:()=>worker,predictWorker:worker,predictWorkerFailed:false,predictWorkerRequestSeq:0,pendingPredictRequests:new Map(),PREDICT_WORKER_TIMEOUT_MS:1000,UTD_DATA_CACHE_REVISION:revision,setTimeout,clearTimeout};
 runInNewContext(extract('requestPredictWorker'),ctx);
 assert.equal(await ctx.requestPredictWorker({},()=>assert.fail('unexpected fallback')),123);
});

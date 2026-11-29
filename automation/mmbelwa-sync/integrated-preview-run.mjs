import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {runIntegratedPreview} from './integrated-preview.mjs';
const {RUNNER_TEMP,MMBELWA_PREVIEW_ENABLED,MMBELWA_WRITE_ENABLED,MMBELWA_DISPATCH_ENABLED,MMBELWA_BOOTSTRAP,MMBELWA_PUBLISHED_VERIFIED}=process.env;
if(MMBELWA_PREVIEW_ENABLED!=='true'||MMBELWA_WRITE_ENABLED==='true'||MMBELWA_DISPATCH_ENABLED==='true'||!RUNNER_TEMP)throw Error('preview_disabled_or_unsafe');
const root=join(RUNNER_TEMP,'mmbelwa-preview');
const bootstrap=MMBELWA_BOOTSTRAP==='true';
const state=bootstrap?undefined:JSON.parse(readFileSync(join(root,'prior','state.json'),'utf8'));
async function fetchItems(){
 for(let attempt=0;attempt<2;attempt++){
  let response;
  try{response=await fetch('https://api.chizumulu.net/v1/structured?limit=40',{method:'GET',redirect:'error',signal:AbortSignal.timeout(20000),headers:{accept:'application/json'}});}
  catch{if(!attempt)continue;throw Error('api_transport_failed');}
  if(response.status>=500&&!attempt)continue;
  if(!response.ok)throw Error('api_http_failed');
  const text=await response.text();
  if(text.length>4*1024*1024)throw Error('api_response_too_large');
  return JSON.parse(text).items;
 }
 throw Error('api_retry_exhausted');
}
try{
 const result=runIntegratedPreview(readFileSync('data.js','utf8'),await fetchItems(),{state,bootstrap,publishedVerified:MMBELWA_PUBLISHED_VERIFIED==='true',now:Date.now()});
 // Only isolated CI temporary files are written. No repository, KV or push.
 writeFileSync(join(root,'state.json'),JSON.stringify(result.nextState)+'\n',{flag:'wx'});
 writeFileSync(join(root,'report.json'),JSON.stringify(result.report,null,2)+'\n',{flag:'wx'});
 const r=result.report;
 console.log(JSON.stringify({event:'mmbelwa_integrated_preview_completed',mode:r.mode,sequence:r.sequence,accepted:r.accepted,excluded:r.excluded,resultDecision:r.resultDecision,queueDecision:r.queueDecision,playerCandidates:r.playerCandidates.length,alertCandidates:r.alertCandidates.length,writeAllowed:false,dispatchAllowed:false}));
}catch{console.error(JSON.stringify({event:'mmbelwa_integrated_preview_failed',mode:'dry_run'}));process.exitCode=1;}

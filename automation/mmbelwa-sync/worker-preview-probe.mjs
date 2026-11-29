import {competitionGate} from './competition-gate.mjs';

// This module must remain Worker-compatible: no Node imports, storage writes,
// dispatch, credentials, or push calls. The full Node planner runs separately.
const API='https://api.chizumulu.net/v1/structured?limit=40';
const RUNS='https://api.github.com/repos/Chizumulu/UTD/actions/workflows/mmbelwa-preview.yml/runs?branch=main&status=success&per_page=10';
const ARTIFACTS='https://api.github.com/repos/Chizumulu/UTD/actions/runs/';
const MAX_BYTES=4*1024*1024, MAX_AGE=40*60000;
const result=(ok,reason,extra={})=>({ok,reason,mode:'dry_run',writeAllowed:false,dispatchAllowed:false,...extra});
async function readJson(url,{fetcher,signal}){
 for(let attempt=0;attempt<2;attempt++){
  try{
   const r=await fetcher(url,{method:'GET',signal,redirect:'error',headers:{accept:'application/json','User-Agent':'UTD-Mmbelwa-preview-monitor'}});
   if(!r.ok){
    if(attempt===0&&r.status>=500)continue;
    throw Error('http_status');
   }
   const body=await r.text();
   if(body.length>MAX_BYTES)throw Error('oversized_response');
   return JSON.parse(body);
  }catch(e){if(attempt||signal.aborted||e.message==='http_status'||e.message==='oversized_response'||e instanceof SyntaxError)throw e;}
 }
 throw Error('retry_exhausted');
}
export function summarizeCupEvidence(items){
 if(!Array.isArray(items)||items.length>40)throw Error('invalid_api_shape');
 let matches=0,candidates=0,excluded=0;
 for(const item of items){
  const rows=item?.structured?.matches;
  if(rows==null)continue;
  if(!Array.isArray(rows)||rows.length>200)throw Error('invalid_match_shape');
  for(const m of rows){
   matches++;
   if(!m||typeof m!=='object'||competitionGate(item,m))excluded++;
   else candidates++;
  }
 }
 return {items:items.length,matches,candidates,excluded};
}
export async function probeMmbelwaPreview(env,{fetcher=fetch,now=Date.now(),log=console.log,signal=AbortSignal.timeout(15000)}={}){
 if(env.MMBELWA_PREVIEW_ENABLED!=='true')return result(true,'disabled');
 const started=()=>log(JSON.stringify({event:'mmbelwa_preview_probe_started',mode:'dry_run'}));
 const finish=r=>{log(JSON.stringify({event:'mmbelwa_preview_probe_completed',...r}));return r;};
 started();
 if(env.MMBELWA_WRITE_ENABLED==='true'||env.MMBELWA_DISPATCH_ENABLED==='true')return finish(result(false,'unsafe_flag_blocked'));
 try{
  const [api,runList]=await Promise.all([readJson(API,{fetcher,signal}),readJson(RUNS,{fetcher,signal})]);
  const evidence=summarizeCupEvidence(api.items);
  if(!Array.isArray(runList.workflow_runs))return finish(result(false,'invalid_preview_run_shape',evidence));
  const runs=runList.workflow_runs.filter(r=>r.head_branch==='main'&&r.conclusion==='success'&&Number.isSafeInteger(r.id)&&['schedule','workflow_dispatch'].includes(r.event));
  for(const r of runs){
   const time=Date.parse(r.updated_at);
   if(!Number.isFinite(time)||time>now+60000||now-time>MAX_AGE)continue;
   const a=await readJson(ARTIFACTS+r.id+'/artifacts?per_page=20',{fetcher,signal});
   if(!Array.isArray(a.artifacts))return finish(result(false,'invalid_artifact_shape',evidence));
   const hit=a.artifacts.filter(x=>x.name==='mmbelwa-preview-state'&&!x.expired&&x.workflow_run?.head_sha===r.head_sha);
   if(hit.length===1)return finish(result(true,'preview_state_observed',{...evidence,runId:r.id}));
  }
  return finish(result(false,'preview_state_missing_or_stale',evidence));
 }catch{return finish(result(false,'read_probe_failed'));}
}

// The Worker only signals GitHub. It does not need Actions read access.
// Gate the actual scan with the workflow's scoped token before opening state.
const repo='Chizumulu/UTD';
const api='https://api.github.com/repos/'+repo;
const minute=60000;
const headers={accept:'application/vnd.github+json','user-agent':'UTD-news-recovery','x-github-api-version':'2022-11-28'};
let busy=false;

export async function checkNewsRecovery({token,runId,fetcher=fetch,now=Date.now()}={}){
 if(!token||!/^\d+$/.test(String(runId)))return 'unverified';
 try{
  const response=await fetcher(api+'/actions/workflows/chiteko-news-production.yml/runs?branch=main&per_page=30',
   {headers:{...headers,authorization:'Bearer '+token},redirect:'manual',signal:AbortSignal.timeout(8000),cache:'no-store'});
  if(!response.ok)return 'unavailable';
  const listed=(await response.json())?.workflow_runs;
  if(!Array.isArray(listed))return 'unverified';
  const runs=listed.filter(r=>String(r?.id)!==String(runId));
  if(!runs.length||runs.some(r=>!r||r.head_branch!=='main'||!r.status||
     !r.event||!(Date.parse(r.created_at)<=now)))return 'unverified';
  if(runs.some(r=>r.status!=='completed'))return 'busy';
  // workflow_run may only be reconciling a receipt. It cannot prove a scan.
  const ticks=runs.filter(r=>['schedule','repository_dispatch'].includes(r.event))
   .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
  const age=r=>now-Date.parse(r.created_at);
  if(ticks.some(r=>age(r)<(r.event==='schedule'?12:16)*minute))return 'recent';
  if(ticks[0]?.conclusion==='skipped'&&age(ticks[0])<60*minute)return 'paused';
  if(ticks.length>=3&&ticks.slice(0,3).every(r=>r.conclusion!=='success'&&age(r)<90*minute))return 'backoff';
  return 'due';
 }catch{return 'unavailable';}
}

export async function requestNewsRecovery(env,{fetcher=fetch,now=Date.now()}={}){
 if(env.CHITEKO_WORKER_RECOVERY_ENABLED==='false'||!env.GITHUB_TOKEN||
    String(env.GITHUB_REPOSITORY).toLowerCase()!==repo.toLowerCase())return 'disabled';
 // The shared Worker runs every ten minutes. Use alternating scheduled
 // slots, including during a slow primary schedule, to bound signal volume.
 if(!Number.isFinite(now)||Math.floor(now/(10*minute))%2!==1)return 'off-slot';
 if(busy)return 'busy';
 busy=true;
 try{
  // Never follow a redirect or retry an uncertain POST.
  const sent=await fetcher(api+'/dispatches',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),
   headers:{...headers,'content-type':'application/json',authorization:'Bearer '+env.GITHUB_TOKEN},
   body:JSON.stringify({event_type:'chiteko-news-tick'})});
  return sent.status===204?'requested':'dispatch-failed';
 }catch{return 'unavailable';}
 finally{busy=false;}
}

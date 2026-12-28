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
  // Failed attempts do not establish freshness. Keep the outage breaker below.
  if(ticks.some(r=>r.conclusion==='success'&&age(r)<9*minute))return 'recent';
  if(ticks[0]?.conclusion==='skipped'&&age(ticks[0])<60*minute)return 'paused';
  if(ticks.length>=3&&ticks.slice(0,3).every(r=>r.conclusion!=='success'&&age(r)<90*minute))return 'backoff';
  return 'due';
 }catch{return 'unavailable';}
}

export async function requestNewsRecovery(env,{fetcher=fetch,now=Date.now()}={}){
 if(env.CHITEKO_WORKER_RECOVERY_ENABLED==='false'||!env.GITHUB_TOKEN||
    String(env.GITHUB_REPOSITORY).toLowerCase()!==repo.toLowerCase())return 'disabled';
 // One signal per ten-minute cron slot. GitHub checks for concurrent work,
 // then the ledger suppresses duplicate scans across trigger types.
 if(!Number.isFinite(now)||new Date(now).getUTCMinutes()%10!==0)return 'off-slot';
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

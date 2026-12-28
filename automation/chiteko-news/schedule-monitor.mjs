// Read-only schedule observation.
import {scheduleHealth} from './recovery-health.mjs';
const api='https://api.github.com/repos/Chizumulu/UTD/actions/';
const runs='workflows/chiteko-news-production.yml/runs?branch=main&per_page=20&event=';
const recentMs=30*60000;

export async function inspectPublicationSchedule({
 token,fetcher=fetch,now=Date.now(),workerEnabled=false,includeAutomaticScans=false,externalEnabled=process.env.CHITEKO_EXTERNAL_TICK_ENABLED==='true'
}={}){
 const read=async(path)=>{
  const response=await fetcher(api+path,{headers:{accept:'application/vnd.github+json',authorization:'Bearer '+token},
   redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
  return response.ok?await response.json():null;
 };
 let primary;
 try{
  const rows=(await read(runs+'schedule'))?.workflow_runs;
  primary=Array.isArray(rows)?scheduleHealth(rows,now):{status:'unavailable'};
 }catch{primary={status:'unavailable'};}
 if(workerEnabled&&primary.status!=='recent'){
  // A successful dispatch can still be a skip or a pending reservation.
  // Require the explicit completion step, independent of the dispatch actor.
  const before=primary.status;
  try{
   const rows=(await read(runs+'repository_dispatch'))?.workflow_runs;
   if(!Array.isArray(rows))throw Error('Missing Worker runs');
   const completed=rows.filter(r=>r.event==='repository_dispatch'&&r.head_branch==='main'&&
     r.status==='completed'&&Number.isSafeInteger(r.id)&&r.id>0&&Date.parse(r.updated_at)<=now)
    .sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
   // A no-op dispatch must not erase a verified scan within the same window.
   // Never fall back past a failed run.
   for(const latest of completed.slice(0,3)){
    if(latest.conclusion!=='success'||now-Date.parse(latest.updated_at)>=recentMs)break;
    const jobs=(await read('runs/'+latest.id+'/jobs'))?.jobs;
    const marker=jobs?.find(job=>job.name==='publish'&&job.conclusion==='success')
      ?.steps?.find(step=>step.name==='Confirm Worker publication cycle completed');
    if(marker?.conclusion==='skipped')continue;
    if(marker?.conclusion!=='success')break;
    return {...primary,primary:before,status:'recent',worker:'recent',lastVerifiedWorkerCompletion:latest.updated_at};
   }
   primary={...primary,worker:'no-recent-completion'};
  }catch{primary={...primary,worker:'unavailable'};}
 }
 // Only the independent monitor uses this evidence. Receipt reconciliation,
 // skipped jobs and manual dispatches do not establish a fresh scan.
 if(includeAutomaticScans && primary.status==='delayed'){
  try{
   const rows=(await read(runs+'workflow_run'))?.workflow_runs;
   if(!Array.isArray(rows))throw Error('Missing automatic runs');
   const candidates=rows.filter(r=>r.event==='workflow_run'&&r.head_branch==='main'&&
    r.status==='completed'&&r.conclusion==='success'&&Number.isSafeInteger(r.id)&&r.id>0&&
    Date.parse(r.created_at)<=Date.parse(r.updated_at)&&Date.parse(r.updated_at)<=now&&
    now-Date.parse(r.created_at)<recentMs).sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
   for(const run of candidates.slice(0,4)){
    const jobs=(await read('runs/'+run.id+'/jobs'))?.jobs;
    if(jobs?.some(job=>job.name==='publish'&&job.conclusion==='success'&&
      job.steps?.some(s=>s.name==='Confirm automatic full scan completed'&&s.conclusion==='success'))){
     return {...primary,primary:primary.status,status:'recent',automatic:'recent',lastVerifiedAutomaticCompletion:run.updated_at};
    }
   }
  }catch{primary={...primary,automatic:'unavailable'};}
 }
 if(!externalEnabled)return primary;
 const result={...primary,primary:primary.status};
 try{
  const rows=(await read(runs+'workflow_dispatch'))?.workflow_runs;
  if(!Array.isArray(rows))return {...result,external:'unavailable'};
  const external=rows.filter(run=>run.event==='workflow_dispatch'&&run.head_branch==='main'&&
   run.display_title==='Chiteko external schedule'&&run.actor?.login==='github-actions[bot]'&&run.status==='completed'&&
   Number.isSafeInteger(run.id)&&run.id>0&&Date.parse(run.updated_at)<=now)
   .sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
  if(!external.length)return {...result,external:'no-evidence',lastVerifiedExternalCompletion:null,consecutiveExternalFailures:0};
  let failures=0,checked=0;
  for(const row of external){
   if(row.conclusion!=='success'){failures++;continue;}
   if(checked++===3)break;
   const jobs=(await read('runs/'+row.id+'/jobs'))?.jobs;
   if(!Array.isArray(jobs))return {...result,external:'unavailable'};
   if(!jobs.some(job=>job.name==='publish'&&job.conclusion==='success'&&
     job.steps?.some(step=>step.name==='Confirm external publication cycle completed'&&step.conclusion==='success'))){
    failures++;continue;
   }
   const recent=failures===0&&now-Date.parse(row.updated_at)<recentMs;
   return {...result,status:recent?'recent':primary.status,external:recent?'recent':'stale-or-failed',
    lastVerifiedExternalCompletion:row.updated_at,consecutiveExternalFailures:failures};
  }
  return {...result,external:'stale-or-failed',lastVerifiedExternalCompletion:null,consecutiveExternalFailures:failures};
 }catch{return {...result,external:'unavailable'};}
}

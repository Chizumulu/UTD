// Read-only schedule observation.
import {scheduleHealth} from './recovery-health.mjs';
const api='https://api.github.com/repos/Chizumulu/UTD/actions/';
const runs='workflows/chiteko-news-production.yml/runs?branch=main&per_page=20&event=';
const recentMs=30*60000;

export async function inspectPublicationSchedule({
 token,fetcher=fetch,now=Date.now(),externalEnabled=process.env.CHITEKO_EXTERNAL_TICK_ENABLED==='true'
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

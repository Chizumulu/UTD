// Read-only schedule observation; never dispatches workflows or writes issues.
import {scheduleHealth} from './recovery-health.mjs';
export async function inspectPublicationSchedule({token,fetcher=fetch,now=Date.now()}={}){
 const url='https://api.github.com/repos/Chizumulu/UTD/actions/workflows/chiteko-news-production.yml/runs?branch=main&event=schedule&per_page=20';
 try{
  const response=await fetcher(url,{headers:{accept:'application/vnd.github+json',authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
  if(!response.ok)return {status:'unavailable',http:response.status};
  const result=await response.json();
  if(!Array.isArray(result.workflow_runs))return {status:'unavailable'};
  const primary=scheduleHealth(result.workflow_runs,now);
  if(process.env.CHITEKO_EXTERNAL_TICK_ENABLED!=='true')return primary;
  try{
  const externalResponse=await fetcher(url.replace('event=schedule','event=workflow_dispatch'),{headers:{accept:'application/vnd.github+json',authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
  if(!externalResponse.ok)return {...primary,external:'unavailable'};
  const externalRuns=(await externalResponse.json()).workflow_runs;
  if(!Array.isArray(externalRuns))return {...primary,external:'unavailable'};
  const external=externalRuns.filter(run=>run.event==='workflow_dispatch'&&run.head_branch==='main'&&
    run.display_title==='Chiteko external schedule'&&run.actor?.login==='github-actions[bot]'&&run.status==='completed')
   .sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
  const last=external.find(run=>run.conclusion==='success');
  const age=now-Date.parse(last?.updated_at);
  const failures=external.findIndex(run=>run.conclusion==='success');
  let recent=false;
  if(failures===0&&age>=0&&age<30*60000&&Number.isSafeInteger(last.id)){
   const jobsUrl='https://api.github.com/repos/Chizumulu/UTD/actions/runs/'+last.id+'/jobs';
   const jobsResponse=await fetcher(jobsUrl,{headers:{accept:'application/vnd.github+json',authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
   if(jobsResponse.ok){
    const jobs=(await jobsResponse.json()).jobs;
    recent=Array.isArray(jobs)&&jobs.some(job=>job.name==='publish'&&job.conclusion==='success'&&
     job.steps?.some(step=>step.name==='Run durable publication cycle'&&step.conclusion==='success'));
   }
  }
  return {...primary,status:recent?'recent':primary.status,primary:primary.status,
   external:recent?'recent':external.length?'stale-or-failed':'no-evidence',
   lastVerifiedExternalCompletion:recent?last.updated_at:null,consecutiveExternalFailures:failures<0?external.length:failures};
  }catch{return {...primary,external:'unavailable'};}
 }catch{return {status:'unavailable'};}
}

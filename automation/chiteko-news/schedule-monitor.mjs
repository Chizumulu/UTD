// Read-only schedule observation; never dispatches workflows or writes issues.
import {scheduleHealth} from './recovery-health.mjs';
export async function inspectPublicationSchedule({token,fetcher=fetch,now=Date.now()}={}){
 const url='https://api.github.com/repos/Chizumulu/UTD/actions/workflows/chiteko-news-production.yml/runs?branch=main&event=schedule&per_page=20';
 try{
  const response=await fetcher(url,{headers:{accept:'application/vnd.github+json',authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
  if(!response.ok)return {status:'unavailable',http:response.status};
  const result=await response.json();
  if(!Array.isArray(result.workflow_runs))return {status:'unavailable'};
  return scheduleHealth(result.workflow_runs,now);
 }catch{return {status:'unavailable'};}
}

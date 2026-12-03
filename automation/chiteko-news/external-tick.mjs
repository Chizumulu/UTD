import {pathToFileURL} from 'node:url';
const workflow='https://api.github.com/repos/Chizumulu/UTD/actions/workflows/chiteko-news-production.yml';
const classify=status=>({401:'authentication',403:'permission-or-rate-limit',404:'workflow-or-access',429:'rate-limit'}[status]??'service-error');

export async function externalTick(token,{fetcher=fetch,now=Date.now()}={}){
 if(!token)return {status:'authentication'};
 const init={headers:{accept:'application/vnd.github+json',authorization:'Bearer '+token},redirect:'error'};
 const request=(path,extra={})=>fetcher(workflow+path,{...init,...extra,signal:AbortSignal.timeout(10000)});
 try{
  const breakerUrl=workflow.replace('chiteko-news-production.yml','chiteko-external-tick.yml')+'/runs?branch=main&event=workflow_dispatch&status=completed&per_page=6';
  const historyResponse=await fetcher(breakerUrl,{...init,signal:AbortSignal.timeout(10000)});
  if(!historyResponse.ok)return {status:classify(historyResponse.status)};
  const recentTicks=(await historyResponse.json()).workflow_runs;
  if(!Array.isArray(recentTicks))return {status:'incomplete-evidence'};
  const failures=recentTicks.filter(run=>['success','failure'].includes(run.conclusion)).slice(0,3);
  if(failures.length===3&&failures.every(run=>run.conclusion==='failure')&&
     Math.floor(now/3600000)===Math.floor(Date.parse(failures[2].updated_at)/3600000) && new Date(now).getUTCMinutes()>=10)return {status:'circuit-open'};
  // Query active states individually so that long-running jobs cannot disappear behind a page of completions.
  for(const status of ['in_progress','queued','waiting','pending','requested']){
   const response=await request('/runs?branch=main&per_page=1&status='+status);
   if(!response.ok)return {status:classify(response.status)};
   const {total_count}=await response.json();
   if(!Number.isSafeInteger(total_count)||total_count<0)return {status:'incomplete-evidence'};
   if(total_count)return {status:'busy'};
  }
  const history=await request('/runs?branch=main&per_page=1&event=workflow_dispatch');
  if(!history.ok)return {status:classify(history.status)};
  const {workflow_runs:runs}=await history.json();
  if(!Array.isArray(runs))return {status:'incomplete-evidence'};
  if(runs.length){
   const at=Date.parse(runs[0].created_at);
   if(!Number.isFinite(at))return {status:'incomplete-evidence'};
   if(now-at<5*60000)return {status:'recent-dispatch'};
  }
  const sent=await request('/dispatches',{method:'POST',body:JSON.stringify({ref:'main',inputs:{source:'external'}})});
  return {status:sent.ok?'requested':classify(sent.status)};
 }catch{return {status:'network-or-invalid-response'};}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await externalTick(process.env.GITHUB_TOKEN);
 console.log(JSON.stringify(result));
 if(result.status==='circuit-open')console.warn('::warning::External scheduler is paused after repeated failures');
 if(!['busy','recent-dispatch','requested'].includes(result.status))process.exitCode=1;
}

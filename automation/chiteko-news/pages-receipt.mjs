import {MAX_FEED_BYTES} from '../../chiteko-public-feed.js';
import {fingerprint} from './engine.mjs';
import {randomUUID} from 'node:crypto';
import {CheckpointConflict} from './git-checkpoint.mjs';
import {pendingPublication,validateCheckpoint} from './publication.mjs';

export const PUBLICATION_PATH='chiteko-news-feed.json';
const repository='Chizumulu/UTD';
const repo='https://api.github.com/repos/'+repository+'/';
const pages='https://chizumulu.github.io/UTD/';
const workflowPath='.github/workflows/deploy-pages.yml';
const sha=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const validId=value=>Number.isSafeInteger(value)&&value>0;

async function evidenceStep(stage,fn){
 try{return await fn();}catch(error){
  const wrapped=Error(error instanceof Error?error.message:'Publication evidence unavailable',{cause:error});
  wrapped.evidenceStage=stage;
  if(error?.name==='TimeoutError')wrapped.name='TimeoutError';
  throw wrapped;
 }
}
async function readBytes(fetcher,url,headers,limit){
 const response=await fetcher(url,{
  headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15_000)
 });
 if(!response.ok)throw Error('Publication evidence HTTP '+response.status,{cause:url});
 if(Number(response.headers.get('content-length'))>limit)throw Error('Publication evidence too large');
 if(!response.body)throw Error('Missing publication evidence');
 const chunks=[];
 let length=0;
 for await(const chunk of response.body){
  length+=chunk.byteLength;
  if(length>limit)throw Error('Publication evidence too large');
  chunks.push(chunk);
 }
 return Buffer.concat(chunks,length);
}

async function deploymentEvidence(api,pagesCommit){
 const [deployments,runPage]=await Promise.all([
  api('deployments?environment=github-pages&sha='+pagesCommit+'&per_page=10'),
  api('actions/workflows/deploy-pages.yml/runs?branch=main&head_sha='+pagesCommit+'&per_page=10')
 ]);
 const runs=new Set(runPage.workflow_runs.filter(run=>
  validId(run.id)&&run.path===workflowPath&&run.head_repository?.full_name===repository&&
  run.head_branch==='main'&&run.head_sha===pagesCommit&&['push','workflow_dispatch'].includes(run.event)&&
  run.status==='completed'&&run.conclusion==='success'
 ).map(run=>run.id));
 const candidates=deployments.filter(deploy=>validId(deploy.id)&&deploy.sha===pagesCommit&&
  ['main','refs/heads/main'].includes(deploy.ref)&&deploy.environment==='github-pages'&&deploy.task==='deploy');
 if(!runs.size||!candidates.length)throw Error('Successful main Pages deployment could not be verified');

 const base='https://github.com/'+repository+'/actions/runs/';
 const statuses=await Promise.all(candidates.map(async deploy=>{
  const rows=await api('deployments/'+deploy.id+'/statuses?per_page=50');
  return rows.map(row=>({deploymentId:deploy.id,row}));
 }));
 const matching=[];
 for(const {deploymentId,row} of statuses.flat()){
  // GitHub Actions can leave this optional display URL blank. An explicit
  // different URL is still invalid; the run/job and fixed Pages origin below
  // remain authoritative and the receipt must match the exact reserved bytes.
  if(row.state!=='success'||row.environment!=='github-pages'||
   (row.environment_url!==pages&&row.environment_url!=='')||!validId(row.id)||
   !Number.isFinite(Date.parse(row.created_at))||typeof row.log_url!=='string'||!row.log_url.startsWith(base))continue;
  const link=row.log_url.slice(base.length).match(/^(\d+)\/job\/(\d+)$/);
  if(!link)continue;
  const runId=Number(link[1]),jobId=Number(link[2]);
  if(!runs.has(runId)||!validId(jobId))continue;
  matching.push({deploymentId,statusId:row.id,runId,jobId,deployedAt:new Date(row.created_at).toISOString()});
 }
 matching.sort((a,b)=>a.deployedAt.localeCompare(b.deployedAt)||a.statusId-b.statusId);
 for(const candidate of matching){
  const job=await api('actions/jobs/'+candidate.jobId);
  if(job.id===candidate.jobId&&job.run_id===candidate.runId&&job.head_sha===pagesCommit&&job.name==='deploy'&&
   job.status==='completed'&&job.conclusion==='success'&&
   job.steps?.some(step=>step.name==='Deploy validated site'&&step.conclusion==='success'))return candidate;
 }
 throw Error('Successful main Pages deployment could not be verified');
}

function pagesReader({token,fetcher=fetch}={}){
 const headers={accept:'application/vnd.github+json'};
 if(token)headers.authorization='Bearer '+token;
 const api=async path=>JSON.parse(await readBytes(fetcher,repo+path,headers,2*MAX_FEED_BYTES));
 const publicBytes=(path,limit)=>readBytes(fetcher,pages+path+'?chiteko-check='+randomUUID(),{},limit);
 const manifest=async()=>JSON.parse(await publicBytes('publication.json',16*1024));
 const committedBytes=(commit,limit)=>readBytes(fetcher,repo+'contents/'+PUBLICATION_PATH+'?ref='+commit,
  {...headers,accept:'application/vnd.github.raw+json'},limit);
 return {api,manifest,publicBytes,committedBytes};
}

async function readPagesDeployment({api,manifest}){
 const baseline=await evidenceStep('manifest',manifest);
 const pagesCommit=baseline?.commit;
 if(baseline?.version!==1||!sha(pagesCommit))throw Error('Invalid Pages manifest');
 const [main,deployment]=await Promise.all([evidenceStep('main-ref',()=>api('git/ref/heads/main')),evidenceStep('deployment',()=>deploymentEvidence(api,pagesCommit))]);
 if(main?.ref!=='refs/heads/main'||!sha(main.object?.sha))throw Error('Invalid main branch');
 return {pagesCommit,mainCommit:main.object.sha,...deployment};
}

// This read-only probe can verify the existing deployment even with news disabled.
export async function inspectPagesDeployment(options){
 const reader=pagesReader(options);
 const deployment=await readPagesDeployment(reader);
 await verifyAncestry(reader.api,deployment.pagesCommit,deployment.mainCommit);
 return deployment;
}

async function verifyAncestry(api,ancestor,descendant){
 if(ancestor===descendant)return;
 const match=await api('compare/'+ancestor+'...'+descendant+'?per_page=1');
 if(match.status!=='ahead'||match.merge_base_commit?.sha!==ancestor)throw Error('Pages commit ancestry mismatch');
}

async function verifyPages(pending,options={}){
 const {api,manifest,publicBytes,committedBytes}=pagesReader(options);
 const {pagesCommit,mainCommit,...deployment}=await readPagesDeployment({api,manifest});
 const expected=Buffer.from(pending.body);
 const [committed,published]=await Promise.all([
  evidenceStep('committed-feed',()=>committedBytes(pagesCommit,expected.length)),evidenceStep('public-feed',()=>publicBytes(PUBLICATION_PATH,expected.length)),
  evidenceStep('source-ancestry',()=>verifyAncestry(api,pending.sourceCommit,pagesCommit)),evidenceStep('main-ancestry',()=>verifyAncestry(api,pagesCommit,mainCommit))
 ]);
 if(!expected.equals(committed)||!expected.equals(published))throw Error('Published feed differs from reserved bytes');
 const latest=await evidenceStep('manifest-recheck',manifest);
 if(latest.version!==1||latest.commit!==pagesCommit)throw Error('Pages deployment changed during verification');
 const availableAt=(options.clock??(()=>new Date()))().toISOString();
 if(deployment.deployedAt<pending.generatedAt||availableAt<deployment.deployedAt)
  throw Error('Pages evidence timestamps are inconsistent with the reservation');
 return {...deployment,digest:pending.digest,revision:pending.revision,sourceCommit:pending.sourceCommit,pagesCommit,availableAt};
}

// Read-only with respect to GitHub and Pages. A failed read leaves the same
// reservation available for another attempt, including after process restart.
export async function reconcilePagesPublication(store,options){
 const old=await store.read();
 const pending=pendingPublication(old.state);
 if(!pending)return old;
 const receipt=await verifyPages(pending,options);
 const next=structuredClone(old.state);
 next.publicationReceipt=receipt;
 next.firstPublished??={};
 const {articles,archive}=JSON.parse(pending.body);
 const entries=new Map(next.ledger.articles.map(entry=>[entry.id,entry]));
 for(const {id,ko} of [...articles,...archive]){
  next.firstPublished[id]??=receipt.availableAt;
  const task=next.hybridEditorial?.native?.jobs?.[id];
  const revision=entries.get(id)?.hybrid;
  if(task?.phase==='accepted' && revision?.key===task.key && revision.output===fingerprint(ko) &&
     revision.output===fingerprint(task.revised||task.original))task.phase='published';
 }
 next.sequence++;
 validateCheckpoint(next);
 try{return await store.commit(next,{expectedHead:old.head,expectedSequence:old.state.sequence});}
 catch(error){
  if(!(error instanceof CheckpointConflict))throw error;
  const current=await store.read();
  if(current.state.publicationReceipt?.digest===pending.digest)return current;
  throw error;
 }
}

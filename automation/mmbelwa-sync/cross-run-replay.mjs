import {createHash} from 'node:crypto';
import {executePilot,restorePilotState,syntheticPilotFixture,selectArtifact} from './artifact-replay-pilot.mjs';

export const WORKFLOW_PATH='.github/workflows/mmbelwa-cross-run.yml';
export const ARTIFACT_NAME='mmbelwa-cross-run-state';
export const MAX_AGE=7*86400000;
export const MAX_BYTES=8*1024*1024;
const safe={mode:'dry_run',writeAllowed:false,dispatchAllowed:false,verificationComplete:false,productionRecoveryVerified:false,requiresSchemaVerification:true};
const fail=x=>{throw Error(x)};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const id=x=>Number.isSafeInteger(Number(x))&&Number(x)>0&&/^\d+$/.test(String(x));
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':obj(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
export const hash=x=>createHash('sha256').update(x).digest('hex');
const digest=x=>hash(canonical(x));
const stamp=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const equal=(a,b)=>String(a)===String(b);
export function validateScope(scope){
 if(!obj(scope)||scope.repository!=='Chizumulu/UTD'||!id(scope.repositoryId)||!id(scope.pr)||!sha(scope.headSha)||typeof scope.branch!=='string'||!scope.branch.startsWith('feature/mmbelwa-cross-run-')&&scope.branch!=='feature/mmbelwa-cross-run-replay'||!id(scope.workflowId))fail('invalid_cross_run_scope');
 return scope;
}
export function validateRun(run,scope,{success=false}={}){
 validateScope(scope);
 if(!obj(run)||!id(run.id)||!id(run.run_number)||run.run_attempt!==1||!equal(run.workflow_id,scope.workflowId)||String(run.path??'').split('@')[0]!==WORKFLOW_PATH||run.event!=='pull_request'||run.head_sha!==scope.headSha||run.head_branch!==scope.branch||run.repository?.full_name!==scope.repository||run.head_repository?.full_name!==scope.repository||!equal(run.repository?.id,scope.repositoryId)||!equal(run.head_repository?.id,scope.repositoryId)||!stamp(run.created_at)||!stamp(run.updated_at))fail('untrusted_workflow_run');
 // The Actions API sometimes returns an empty PR association array. Bind
 // PR identity again in the live PR query and the checksummed state envelope.
 if(!Array.isArray(run.pull_requests)||run.pull_requests.length&&!(run.pull_requests.length===1&&equal(run.pull_requests[0].number,scope.pr)))fail('wrong_pull_request');
 if(success&&(run.status!=='completed'||run.conclusion!=='success'))fail('prior_run_not_successful');
 return run;
}
export function selectPrior(list,current,scope,mode){
 validateRun(current,scope);
 if(!['bootstrap','restore'].includes(mode)||!obj(list)||!Array.isArray(list.workflow_runs)||list.total_count!==list.workflow_runs.length||list.total_count>100)fail('incomplete_run_listing');
 const rows=list.workflow_runs;
 if(new Set(rows.map(x=>String(x.id))).size!==rows.length||rows.filter(x=>equal(x.id,current.id)).length!==1)fail('ambiguous_run_listing');
 // Filter unrelated branches/heads; don't skip failed or expired newer
 // matching attempts in favor of older successful history.
 const same=rows.filter(x=>x.head_sha===scope.headSha&&x.head_branch===scope.branch);
 const prior=same.filter(x=>Number(x.run_number)<Number(current.run_number));
 if(same.some(x=>!equal(x.id,current.id)&&equal(x.run_number,current.run_number)))fail('ambiguous_run_number');
 if(mode==='bootstrap'){if(prior.length)fail('bootstrap_with_prior_run');return null;}
 if(prior.length!==1)fail(prior.length?'ambiguous_or_repeated_restore':'prior_run_missing');
 const selected=validateRun(prior[0],scope,{success:true});
 if(equal(selected.id,current.id)||Date.parse(selected.created_at)>Date.parse(current.created_at))fail('prior_run_order_invalid');
 return selected;
}
export function trustedArtifact(list,prior,scope,{now=Date.now()}={}){
 validateRun(prior,scope,{success:true});
 if(!obj(list)||!Array.isArray(list.artifacts)||list.total_count!==list.artifacts.length||list.total_count>100)fail('incomplete_artifact_listing');
 const matches=list.artifacts.filter(a=>a.name===ARTIFACT_NAME);
 if(matches.length!==1)fail(matches.length?'artifact_name_ambiguous':'artifact_missing');
 const a=matches[0],wr=a.workflow_run;
 if(!/^sha256:[a-f0-9]{64}$/.test(a.digest??'')||!equal(wr?.repository_id,scope.repositoryId)||!equal(wr?.head_repository_id,scope.repositoryId)||wr?.head_branch!==scope.branch||!stamp(a.created_at)||Date.parse(a.created_at)<Date.parse(prior.created_at)||Date.parse(a.created_at)>Date.parse(prior.updated_at)||Date.parse(a.created_at)>now)fail('artifact_provenance_invalid');
 return selectArtifact(list.artifacts,{id:a.id,name:ARTIFACT_NAME,runId:String(prior.id),headSha:scope.headSha,digest:a.digest},{now});
}
export function verifyArchive(bytes,artifact){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX_BYTES||bytes.length!==artifact.size_in_bytes||'sha256:'+hash(bytes)!==artifact.digest)fail('archive_digest_invalid');
 return true;
}
function anchor(scope,run){return {headSha:scope.headSha,checkoutSha:scope.headSha,runId:String(run.id),attempt:1,pr:Number(scope.pr)};}
function identity(scope,run){return {repository:scope.repository,repositoryId:String(scope.repositoryId),workflowId:String(scope.workflowId),pr:Number(scope.pr),headSha:scope.headSha,branch:scope.branch,runId:String(run.id),runNumber:Number(run.run_number),attempt:1};}
function seal(body){return {...body,checksum:digest(body)};}
export function restoreCrossState(raw,scope,prior,source,{now=Date.now()}={}){
 validateRun(prior,scope,{success:true});
 if(!obj(raw))fail('cross_state_missing');
 const {checksum,...body}=raw;
 if(!hex(checksum)||digest(body)!==checksum)fail('cross_state_checksum_invalid');
 if(raw.version!==1||raw.stage!=='bootstrap'||digest(raw.producer)!==digest(identity(scope,prior))||raw.parent!==null||raw.sourceSha256!==hash(source)||raw.safe?.writeAllowed!==false||raw.safe?.dispatchAllowed!==false||raw.safe?.verificationComplete!==false||raw.safe?.productionRecoveryVerified!==false)fail('cross_state_context_invalid');
 if(!Number.isFinite(raw.createdAt)||raw.createdAt<Date.parse(prior.created_at)||raw.createdAt>Date.parse(prior.updated_at)||now<=raw.createdAt||now-raw.createdAt>MAX_AGE)fail('cross_state_expired_or_stale');
 const fixture=syntheticPilotFixture(source),ctx=anchor(scope,prior);
 restorePilotState(raw.live,source,ctx,{lane:'live',now});
 restorePilotState(raw.synthetic,fixture.source,ctx,{lane:'synthetic',now:fixture.now+1000});
 if(raw.synthetic.state.ledger.records.length!==1)fail('synthetic_ledger_invalid');
 return structuredClone(raw);
}
export function runCross({source,collection,scope,current,mode,priorRun=null,priorState=null,now=Date.now()}){
 validateRun(current,scope);
 const bootstrap=mode==='bootstrap';
 if(!['bootstrap','restore'].includes(mode)||!Number.isFinite(now)||bootstrap&&(priorRun||priorState)||!bootstrap&&(!priorRun||!priorState||equal(priorRun.id,current.id)||Number(priorRun.run_number)>=Number(current.run_number)))fail('invalid_cross_run_transition');
 const old=bootstrap?null:restoreCrossState(priorState,scope,priorRun,source,{now});
 const ctx=anchor(scope,bootstrap?current:priorRun),fixture=syntheticPilotFixture(source);
 const live=executePilot(source,collection,ctx,{bootstrap,prior:old?.live??null,lane:'live',now});
 const synthetic=executePilot(fixture.source,fixture.collection,ctx,{bootstrap,prior:old?.synthetic??null,lane:'synthetic',now:fixture.now+(bootstrap?0:1000)});
 if(synthetic.report.resultDecision!==(bootstrap?'candidate':'duplicate')||synthetic.report.ledgerRecords!==1||synthetic.report.sequence!==(bootstrap?1:2)||synthetic.report.queueDecision!=='validated_preview'||!bootstrap&&synthetic.report.ledgerStates[0].id!==old.synthetic.state.ledger.records[0].id)fail('synthetic_cross_run_replay_failed');
 const state=seal({version:1,stage:mode,producer:identity(scope,current),parent:old?{runId:String(priorRun.id),checksum:old.checksum}:null,createdAt:now,sourceSha256:hash(source),safe,live:live.state,synthetic:synthetic.state});
 const report={...safe,status:'cross_run_completed',stage:mode,runId:String(current.id),priorRunId:old?String(priorRun.id):null,distinctWorkflowRuns:!!old,priorChecksum:old?.checksum??null,stateChecksum:state.checksum,live:live.report,synthetic:synthetic.report,limitations:['same_pr_and_head_only','two_run_finite_pilot','artifact_not_durable_store','synthetic_nonempty_transaction_not_live_result','no_production_publication_or_delivery']};
 return {state,report};
}

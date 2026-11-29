import {readFileSync,writeFileSync,mkdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {collectPagination} from './pagination-audit.mjs';
import {executePilot,selectArtifact,restorePilotState,syntheticPilotFixture} from './artifact-replay-pilot.mjs';

const mode=process.argv[2];
if(!['bootstrap','restore'].includes(mode)||process.argv.length!==3||!process.env.RUNNER_TEMP||process.env.GITHUB_EVENT_NAME!=='pull_request')throw Error('isolated_pr_only');
const root=join(process.env.RUNNER_TEMP,'mmbelwa-replay-pilot');
const source=readFileSync('data.js','utf8');
const context={headSha:process.env.PILOT_HEAD_SHA,checkoutSha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),runId:process.env.GITHUB_RUN_ID,attempt:Number(process.env.GITHUB_RUN_ATTEMPT),pr:Number(process.env.PILOT_PR_NUMBER)};
if(context.attempt!==1||context.checkoutSha!==process.env.GITHUB_SHA)throw Error('unexpected_checkout_or_attempt');
const readJson=file=>{
 const stat=statSync(file);
 if(!stat.isFile()||stat.size<1||stat.size>8*1024*1024)throw Error('invalid_artifact_file_size');
 return JSON.parse(readFileSync(file,'utf8'));
};
const write=(dir,name,value)=>writeFileSync(join(dir,name),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
let report;
try{
 const bootstrap=mode==='bootstrap';
 let priorLive=null,priorSynthetic=null;
 const fixture=syntheticPilotFixture(source),negativeChecks=[];
 const rejects=(name,fn,reason)=>{try{fn();}catch(e){if(e.message===reason){negativeChecks.push(name);return;}}throw Error('negative_control_failed');};
 if(!bootstrap){
  const metadata=readJson(join(root,'metadata.json'));
  const expected={id:process.env.PILOT_ARTIFACT_ID,name:'mmbelwa-replay-state-first',runId:context.runId,headSha:context.headSha,digest:'sha256:'+process.env.PILOT_ARTIFACT_DIGEST};
  const verified=selectArtifact(metadata.artifacts,expected);
  rejects('actual_metadata_expired_flag_injected',()=>selectArtifact([{...verified,expired:true}],expected),'artifact_expired');
  rejects('actual_metadata_missing_injected',()=>selectArtifact([],expected),'artifact_missing');
  priorLive=readJson(join(root,'prior','live.json'));
  priorSynthetic=readJson(join(root,'prior','synthetic.json'));
  restorePilotState(priorLive,source,context,{lane:'live'});
  restorePilotState(priorSynthetic,fixture.source,context,{lane:'synthetic',now:fixture.now+1000});
  rejects('actual_downloaded_state_checksum_tampered',()=>restorePilotState({...priorLive,createdAt:priorLive.createdAt-1},source,context),'state_checksum_invalid');
  rejects('actual_downloaded_state_age_expiry_simulated',()=>restorePilotState(priorLive,source,context,{now:priorLive.createdAt+8*86400000}),'state_expired_or_stale');
  rejects('actual_downloaded_state_wrong_checkout_injected',()=>restorePilotState(priorLive,source+'\n//changed',context),'state_context_mismatch');
 }
 const collection=await collectPagination();
 const live=executePilot(source,collection,context,{prior:priorLive,bootstrap,lane:'live'});
 const synthetic=executePilot(fixture.source,fixture.collection,context,{prior:priorSynthetic,bootstrap,lane:'synthetic',now:fixture.now+(bootstrap?0:1000)});
 if(synthetic.report.resultDecision!==(bootstrap?'candidate':'duplicate')||synthetic.report.ledgerRecords!==1||synthetic.report.sequence!==(bootstrap?1:2)||synthetic.report.queueDecision!=='validated_preview')throw Error('synthetic_replay_failed');
 const out=join(root,'state');mkdirSync(out,{recursive:true});
 write(out,'live.json',live.state);write(out,'synthetic.json',synthetic.state);
 report={status:'pilot_round_completed',mode:'dry_run',writeAllowed:false,dispatchAllowed:false,verificationComplete:false,productionRecoveryVerified:false,round:mode,
  artifactRestored:!bootstrap,artifactId:bootstrap?null:process.env.PILOT_ARTIFACT_ID,negativeChecks,live:live.report,synthetic:synthetic.report,
  limitations:['two_independent_jobs_same_workflow_run','no_production_artifact_history_restored','synthetic_nonempty_transaction_not_live_result','bounded_pagination_not_full_history','no_publication_or_delivery']};
}catch(e){
 // Only controlled reason identifiers, never source data, URLs or credentials.
 report={status:'pilot_held',mode:'dry_run',writeAllowed:false,dispatchAllowed:false,verificationComplete:false,round:mode,
  reason:/^[a-z0-9_]+$/.test(e?.message??'')?e.message:'diagnostic_error',productionRecoveryVerified:false};
 process.exitCode=1;
}
mkdirSync(root,{recursive:true});write(root,'report.json',report);
console.log(JSON.stringify({event:'mmbelwa_artifact_replay_pilot',...report}));

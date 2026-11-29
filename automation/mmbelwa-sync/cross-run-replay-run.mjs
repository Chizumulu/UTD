import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {collectPagination} from './pagination-audit.mjs';
import {WORKFLOW_PATH,ARTIFACT_NAME,MAX_BYTES,validateRun,selectPrior,trustedArtifact,verifyArchive,restoreCrossState,runCross} from './cross-run-replay.mjs';

const env=process.env,mode=process.argv[2];
if(!['bootstrap','restore'].includes(mode)||process.argv.length!==3||env.GITHUB_EVENT_NAME!=='pull_request'||env.GITHUB_RUN_ATTEMPT!=='1'||!env.RUNNER_TEMP||env.GITHUB_REPOSITORY!=='Chizumulu/UTD')throw Error('pr_only');
const root=join(env.RUNNER_TEMP,'mmbelwa-cross-run');
mkdirSync(root,{recursive:true});
const repo=env.GITHUB_REPOSITORY,prNumber=Number(env.CROSS_PR),headSha=env.CROSS_HEAD,branch=env.CROSS_BRANCH;
const gh=(path,binary=false)=>execFileSync('gh',['api',path],{encoding:binary?undefined:'utf8',maxBuffer:MAX_BYTES+1,timeout:30000,stdio:['ignore','pipe','pipe']});
const json=path=>JSON.parse(gh(path));
const api='repos/'+repo;
const out=(path,value)=>writeFileSync(join(root,path),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const safe={mode:'dry_run',writeAllowed:false,dispatchAllowed:false,verificationComplete:false,productionRecoveryVerified:false};
let report;
try{
 const event=JSON.parse(readFileSync(env.GITHUB_EVENT_PATH,'utf8'));
 const pr=json(api+'/pulls/'+prNumber);
 if(!Number.isSafeInteger(prNumber)||event.number!==prNumber||pr.number!==prNumber||pr.state!=='open'||pr.draft!==true||pr.base?.ref!=='main'||pr.head?.sha!==headSha||pr.head?.ref!==branch||pr.head?.repo?.full_name!==repo||pr.base?.repo?.full_name!==repo||event.pull_request?.head?.sha!==headSha||mode==='bootstrap'&&!['opened','synchronize'].includes(event.action)||mode==='restore'&&(event.action!=='labeled'||event.label?.name!=='mmbelwa-cross-run-restore'))throw Error('pr_context_invalid');
 const checkout=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 if(checkout!==headSha)throw Error('checkout_mismatch');
 const current=json(api+'/actions/runs/'+env.GITHUB_RUN_ID);
 if(String(current.id)!==env.GITHUB_RUN_ID||String(current.workflow_id??'')===''||String(pr.head.repo.id)!==env.GITHUB_REPOSITORY_ID)throw Error('current_run_invalid');
 const scope={repository:repo,repositoryId:env.GITHUB_REPOSITORY_ID,pr:prNumber,headSha,branch,workflowId:current.workflow_id};
 validateRun(current,scope);
 const listing=json(api+'/actions/workflows/'+current.workflow_id+'/runs?event=pull_request&head_sha='+headSha+'&per_page=100');
 const selected=selectPrior(listing,current,scope,mode);
 const source=readFileSync('data.js','utf8');
 let priorRun=null,priorState=null,artifact=null;
 const checks=[];
 const reject=(name,fn,reason)=>{try{fn()}catch(e){if(e.message===reason){checks.push(name);return}}throw Error('negative_control_failed')};
 if(selected){
  priorRun=validateRun(json(api+'/actions/runs/'+selected.id),scope,{success:true});
  if(String(priorRun.id)!==String(selected.id)||priorRun.run_number!==selected.run_number)throw Error('prior_run_changed');
  const metadata=json(api+'/actions/runs/'+priorRun.id+'/artifacts?per_page=100');
  artifact=trustedArtifact(metadata,priorRun,scope);
  const bytes=gh(api+'/actions/artifacts/'+artifact.id+'/zip',true);
  verifyArchive(bytes,artifact);
  // Only a single regular JSON member is accepted. Never extract paths.
  const payload=execFileSync('python3',['-c','import io,sys,zipfile,stat\nz=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))\na=z.infolist()\nassert len(a)==1 and a[0].filename=="state.json" and not a[0].is_dir() and not stat.S_ISLNK(a[0].external_attr >> 16) and 0<a[0].file_size<=8388608\nsys.stdout.buffer.write(z.read(a[0]))'],{input:bytes,maxBuffer:MAX_BYTES+1,timeout:15000});
  priorState=JSON.parse(payload.toString('utf8'));
  restoreCrossState(priorState,scope,priorRun,source);
  reject('failed_run_injected',()=>validateRun({...priorRun,conclusion:'failure'},scope,{success:true}),'prior_run_not_successful');
  reject('missing_artifact_injected',()=>trustedArtifact({total_count:0,artifacts:[]},priorRun,scope),'artifact_missing');
  reject('expired_artifact_injected',()=>trustedArtifact({total_count:1,artifacts:[{...artifact,expired:true}]},priorRun,scope),'artifact_expired');
  reject('archive_corruption_injected',()=>{const b=Buffer.from(bytes);b[0]^=1;verifyArchive(b,artifact)},'archive_digest_invalid');
  reject('state_corruption_injected',()=>restoreCrossState({...priorState,createdAt:priorState.createdAt-1},scope,priorRun,source),'cross_state_checksum_invalid');
  reject('wrong_checkout_injected',()=>restoreCrossState(priorState,scope,priorRun,source+'\n// changed'),'cross_state_context_invalid');
 }
 const collection=await collectPagination();
 const next=runCross({source,collection,scope,current,mode,priorRun,priorState});
 // Recheck exact PR and prior listing under the workflow concurrency lock
 // before writing a diagnostic artifact. No repository or production writes.
 const latest=json(api+'/pulls/'+prNumber);
 if(latest.state!=='open'||latest.draft!==true||latest.head?.sha!==headSha||latest.head?.ref!==branch)throw Error('pr_changed_during_run');
 const again=selectPrior(json(api+'/actions/workflows/'+current.workflow_id+'/runs?event=pull_request&head_sha='+headSha+'&per_page=100'),current,scope,mode);
 if(String(again?.id??'')!==String(selected?.id??''))throw Error('prior_changed_during_run');
 out('state.json',next.state);
 report={...next.report,artifactId:artifact?String(artifact.id):null,archiveDigestVerified:!!artifact,negativeChecks:checks};
}catch(e){report={...safe,status:'cross_run_held',stage:mode,reason:/^[a-z0-9_]+$/.test(e?.message??'')?e.message:'diagnostic_error'};process.exitCode=1}
out('report.json',report);
console.log(JSON.stringify({event:'mmbelwa_cross_run_replay',...report}));

// Manual credential probe. GET and Git --dry-run only; never creates remote refs or publishes.
import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verifyPrivateRepository} from './private-checkpoint.mjs';
const state='Chizumulu/chiteko-news-state',publicRepo='Chizumulu/UTD',id=1477880042;
const e=process.env;
const requireCheck=(condition,label)=>{if(!condition)throw Error(label);console.log('PASS '+label);};
async function metadata(repo,token){
 const r=await fetch('https://api.github.com/repos/'+repo,{headers:{accept:'application/vnd.github+json',authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 return {status:r.status,data:r.ok?await r.json():null};
}
function gitEnv(repo,token){
 return {...e,GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'http.https://github.com/'+repo+'.git.extraheader',
 GIT_CONFIG_VALUE_0:'AUTHORIZATION: basic '+Buffer.from('x-access-token:'+token).toString('base64'),
 GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_TRACE:'0',GIT_TRACE_PACKET:'0',GIT_TRACE_CURL:'0',GIT_CURL_VERBOSE:'0'};
}
function probe(dir,repo,token,args){
 const r=spawnSync('git',['-C',dir,...args],{env:gitEnv(repo,token),stdio:['ignore','ignore','ignore'],timeout:15000});
 if(r.error||r.signal||r.status===null)throw Error('Git transport unavailable');
 return r.status===0;
}
async function main(){
 requireCheck(e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY===publicRepo&&e.GITHUB_REF==='refs/heads/main'&&e.CHITEKO_NEWS_ENABLED==='false','trusted main, publishing disabled');
 requireCheck(e.CHITEKO_STATE_REPO===state&&e.CHITEKO_STATE_REPO_ID===String(id)&&!existsSync('chiteko-news-enabled.json')&&!existsSync('chiteko-news-feed.json'),'expected repository ID and absent activation/feed');
 const s=e.CHITEKO_STATE_TOKEN,p=e.CHITEKO_PUBLISH_TOKEN;
 requireCheck([s,p].every(t=>typeof t==='string'&&t.length>0&&!/\s/.test(t))&&s!==p,'separate nonempty credentials');
 try{await verifyPrivateRepository({repository:state,repositoryId:id,token:s});}
 catch{throw Error('state token private repository metadata/permission gate');}
 console.log('PASS state token private repository metadata/permission gate');
 const u=await metadata(publicRepo,p);
 requireCheck(u.status===200&&u.data?.full_name===publicRepo&&u.data?.private===false&&u.data?.permissions?.push===true&&u.data?.permissions?.pull===true,'publish token UTD metadata/permission gate');
 const denied=await metadata(state,p);
 requireCheck(denied.status===404,'publish token cannot read private state repository');
 const dir=mkdtempSync(join(tmpdir(),'chiteko-credential-check-'));
 try{
  const run=(args,input)=>execFileSync('git',['-C',dir,...args],{input,encoding:'utf8',stdio:['pipe','pipe','ignore']}).trim();
  run(['init','-q','--bare']);
  const tree=run(['mktree'],'');
  const commit=run(['-c','user.name=Chiteko diagnostic','-c','user.email=diagnostic@example.invalid','commit-tree',tree,'-m','Local-only credential probe']);
  const remote=repo=>'https://github.com/'+repo+'.git';
  requireCheck(probe(dir,state,s,['ls-remote','--refs',remote(state)]),'state Git read transport');
  requireCheck(probe(dir,publicRepo,p,['ls-remote','--exit-code','--refs',remote(publicRepo),'refs/heads/main']),'publish Git read transport');
  const ref='refs/heads/chiteko-credential-dry-run-'+e.GITHUB_RUN_ID;
  const args=repo=>['-c','push.followTags=false','push','--dry-run','--porcelain','--no-recurse-submodules','--',remote(repo),commit+':'+ref];
  requireCheck(probe(dir,state,s,args(state)),'state Git receive-pack dry-run');
  requireCheck(probe(dir,publicRepo,p,args(publicRepo)),'publish Git receive-pack dry-run');
  requireCheck(!probe(dir,publicRepo,s,args(publicRepo)),'state token UTD write dry-run denied');
  console.log('PASS no remote write requested; dry-run is not proof of final branch protection or actual write success');
 }finally{rmSync(dir,{recursive:true,force:true});}
}
try{await main();}catch(error){
// Fixed label only. Never print HTTP responses, Git stderr, command args, credentials or raw errors.
 const allowed=['trusted main, publishing disabled','expected repository ID and absent activation/feed','separate nonempty credentials','state token private repository metadata/permission gate','publish token UTD metadata/permission gate','publish token cannot read private state repository','state Git read transport','publish Git read transport','state Git receive-pack dry-run','publish Git receive-pack dry-run','state token UTD write dry-run denied','Git transport unavailable'];
 console.error('FAIL '+(allowed.includes(error?.message)?error.message:'credential probe unavailable'));process.exitCode=1;
}

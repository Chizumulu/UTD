// Explicit Node read-only adapter. Importing does not read or send anything.
// Requires preconfigured read-only GitHub CLI authentication when invoked.
// Never use a write-capable token merely to enable publication tracking.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,statSync,lstatSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const repo='Chizumulu/UTD',root='repos/'+repo,pages='https://chizumulu.github.io/UTD/';
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const pos=x=>/^\d+$/.test(String(x))&&Number.isSafeInteger(Number(x))&&Number(x)>0;
const digest=x=>createHash('sha256').update(x).digest('hex');
const artifacts=new Set(['publication-receipt','scorer-run-correlation']);
const check=(v,m)=>{if(!v)throw Error(m)};
const defaultGh=(args)=>execFileSync('gh',args,{timeout:45000,maxBuffer:12*1024*1024,stdio:['ignore','pipe','pipe'],env:{...process.env,GH_PROMPT_DISABLED:'1'}});
async function bounded(response,limit){
 check(response.ok&&response.body,'pages_http_error');
 const reader=response.body.getReader(),parts=[];let size=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('pages_body_limit')}parts.push(value)}}finally{reader.releaseLock()}
 return Buffer.concat(parts.map(p=>Buffer.from(p)),size);
}
export function createGithubPublicationProvider({runGh=defaultGh,fetcher=fetch}={}){
 const api=path=>JSON.parse(Buffer.from(runGh(['api','--method','GET',path])).toString('utf8'));
 const ancestor=(a,b)=>{
  check(sha(a)&&sha(b),'invalid_commit');
  if(a===b)return true;
  const r=api(root+'/compare/'+a+'...'+b);
  return ['ahead','identical'].includes(r.status)&&r.merge_base_commit?.sha===a;
 };
 return Object.freeze({
  async getRun(id){check(pos(id),'invalid_run');return api(root+'/actions/runs/'+id)},
  async getArtifact(id,attempt,name){
   check(pos(id)&&pos(attempt)&&artifacts.has(name),'invalid_artifact');
   const r=api(root+'/actions/runs/'+id+'/artifacts?per_page=100');
   check(Array.isArray(r.artifacts)&&r.total_count<=100,'artifact_list_incomplete');
   const found=r.artifacts.filter(a=>a.name===name&&!a.expired);
   check(found.length===1&&pos(found[0].id)&&Number.isFinite(found[0].size_in_bytes)&&found[0].size_in_bytes<=128*1024,'artifact_missing_or_ambiguous');
   const dir=mkdtempSync(join(tmpdir(),'utd-scorer-receipt-'));
   try{
    runGh(['run','download',String(id),'--repo',repo,'--name',name,'--dir',dir]);
    const file=join(dir,name+'.json'),info=lstatSync(file);
    check(info.isFile()&&!info.isSymbolicLink()&&statSync(file).size<=128*1024,'artifact_file_invalid');
    const value=JSON.parse(readFileSync(file,'utf8'));
    check(String(value.runId)===String(id)&&String(value.runAttempt)===String(attempt),'artifact_attempt_mismatch');
    return value;
   }finally{rmSync(dir,{recursive:true,force:true})}
  },
  async getDataBytes(commit){
   check(sha(commit),'invalid_commit');
   const bytes=Buffer.from(runGh(['api','--method','GET','-H','Accept: application/vnd.github.raw+json',root+'/contents/data.js?ref='+commit]));
   check(bytes.length>0&&bytes.length<=8*1024*1024,'source_bytes_limit');return bytes;
  },
  async isMainAncestor(commit){return ancestor(commit,api(root+'/commits/main').sha)},
  async getRecoveryPR(branch,commit){
   check(/^automation\/scorer-[a-zA-Z0-9-]+$/.test(branch)&&sha(commit),'invalid_recovery_ref');
   const rows=api(root+'/pulls?state=open&per_page=100&base=main&head='+encodeURIComponent('Chizumulu:'+branch));
   check(Array.isArray(rows)&&rows.length<100,'recovery_list_incomplete');
   const matches=rows.filter(p=>p.head?.sha===commit&&p.head?.repo?.full_name===repo&&p.base?.repo?.full_name===repo);
   return matches.length===1?matches[0]:null;
  },
  async verifyExactPages(receipt){
   check(sha(receipt?.commit)&&/^[a-f0-9]{64}$/.test(receipt?.dataSha256??''),'invalid_receipt');
   const suffix='?check='+Date.now(),opts={method:'GET',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)};
   const first=await bounded(await fetcher(pages+'publication.json'+suffix,opts),128*1024);
   const manifest=JSON.parse(first.toString('utf8'));
   // Conservative: a later deployment can overwrite the scorer. Only
   // the exact commit and exact source digest prove this notice.
   if(manifest.version!==1||manifest.commit!==receipt.commit||(manifest.sourceDataSha256??manifest.dataSha256)!==receipt.dataSha256)return false;
   const bytes=await bounded(await fetcher(pages+'data.js'+suffix,opts),8*1024*1024);
   const second=await bounded(await fetcher(pages+'publication.json'+suffix,opts),128*1024);
   return first.equals(second)&&digest(bytes)===manifest.dataSha256&&ancestor(receipt.commit,api(root+'/commits/main').sha);
  }
 });
}

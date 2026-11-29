// Node-only verifier for an isolated temporary Git fixture.
// Never uses a GitHub token, remote, production path, or network.
import {execFileSync} from 'node:child_process';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,relative,isAbsolute} from 'node:path';
export const hash=s=>createHash('sha256').update(s).digest('hex');
export const signObservation=(e,secret)=>createHmac('sha256',secret).update(JSON.stringify(e)).digest('hex');
export function mockObservation(row,overrides={}){
 return {observationId:randomUUID(),effect:row.id,kind:row.kind,proposalId:row.proposal_id,payloadDigest:hash(row.body),claimToken:row.token,receipt:'mock:'+randomUUID(),outcome:'accepted',...overrides};
}
export function verifyLocalApplication({directory,baseCommit,commit,row}){
 if(row?.kind!=='github'||!(/^[a-f0-9]{40}$/).test(baseCommit)||!(/^[a-f0-9]{40}$/).test(commit)||baseCommit===commit)throw Error('invalid_local_proof');
 const root=realpathSync(directory),temp=realpathSync(tmpdir()),rel=relative(temp,root);
 if(!rel||rel.startsWith('..')||isAbsolute(rel))throw Error('temporary_repository_required');
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_TERMINAL_PROMPT:'0'}});
 if(git('remote').trim()||git('rev-parse','--show-toplevel').trim()!==root)throw Error('isolated_repository_required');
 git('merge-base','--is-ancestor',baseCommit,commit);
 if(git('rev-parse',commit+'^{commit}').trim()!==commit||git('rev-parse',baseCommit+'^{commit}').trim()!==baseCommit)throw Error('commit_identity_invalid');
 const before=git('show',baseCommit+':data.js'),actual=git('show',commit+':data.js');
 if(before===actual)throw Error('no_application_change');
 const scratch=mkdtempSync(join(temp,'utd-writer-proof-'));
 try{
  const data=join(scratch,'data.js'),payload=join(scratch,'proposal.json');
  writeFileSync(data,before);writeFileSync(payload,row.body);
  const writer=resolve('automation/scorer-approval/apply-approved-proposal.mjs');
  const run=()=>execFileSync(process.execPath,[writer],{env:{...process.env,DATA_PATH:data,PROPOSAL_PATH:payload},stdio:['ignore','pipe','pipe']});
  run();
  const expected=readFileSync(data,'utf8');if(expected!==actual)throw Error('application_content_mismatch');
  run();if(readFileSync(data,'utf8')!==actual)throw Error('writer_replay_not_idempotent');
  return mockObservation(row,{outcome:'applied',repository:'local/UTD-fixture',baseCommit,commit,dataDigest:hash(actual),writerVerified:true,ancestryVerified:true,writerReplayIdentical:true});
 }finally{rmSync(scratch,{recursive:true,force:true})}
}

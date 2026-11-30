import {execFileSync} from 'node:child_process';
import {isAbsolute} from 'node:path';
import {validateCheckpoint,emptyCheckpoint} from './publication.mjs';
import {fingerprint} from './engine.mjs';
import {assertStorage} from './storage-limits.mjs';

export const STATE_REF='refs/heads/chiteko-news-state';
const sha=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const zero='0'.repeat(40);

export class CheckpointConflict extends Error{
 constructor(){super('Checkpoint CAS conflict; reload and recompute');this.name='CheckpointConflict';}
}

export class GitCheckpoint{
 constructor(repo){
  if(typeof repo!=='string'||!repo)throw Error('Explicit repository required');
  this.repo=repo;
  this.git(['rev-parse','--git-dir']);
 }

 git(args,input){
  return execFileSync('git',['-C',this.repo,...args],{
   input,encoding:'utf8',maxBuffer:32*1024*1024,timeout:60_000,stdio:['pipe','pipe','pipe'],
   env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_AUTHOR_NAME:'Chiteko checkpoint',
    GIT_AUTHOR_EMAIL:'chiteko-checkpoint@localhost',GIT_COMMITTER_NAME:'Chiteko checkpoint',
    GIT_COMMITTER_EMAIL:'chiteko-checkpoint@localhost'}
  }).trim();
 }

 head(){
  try{return this.git(['rev-parse','--verify','--quiet',STATE_REF]);}
  catch(error){if(error.status!==1)throw error;return null;}
 }

 read(){
  const head=this.head();
  return this.readAt(head);
 }

 readAt(head){
  if(!head)return {head:null,state:emptyCheckpoint()};
  const record=JSON.parse(this.git(['show',head+':checkpoint.json']));
  if(record.digest!==fingerprint(record.state))throw Error('Checkpoint checksum mismatch');
  return {head,state:validateCheckpoint(record.state)};
 }

 createCommit(state,{expectedHead,expectedSequence}){
  validateCheckpoint(state);
  if(expectedHead!==null&&!sha(expectedHead))throw Error('Explicit expected head required');
  const old=this.read();
  if(old.head!==expectedHead||old.state.sequence!==expectedSequence||state.sequence!==expectedSequence+1)throw new CheckpointConflict();
  const record=JSON.stringify({digest:fingerprint(state),state})+'\n';
  assertStorage({recordBytes:Buffer.byteLength(record)});
  const blob=this.git(['hash-object','-w','--stdin'],record);
  const tree=this.git(['mktree'],'100644 blob '+blob+'\tcheckpoint.json\n');
  return this.git(['commit-tree',tree,...(old.head?['-p',old.head]:[]),'-m','Chiteko checkpoint '+state.sequence]);
 }

 commit(state,expected={}){
  const head=this.createCommit(state,expected);
  try{this.git(['update-ref',STATE_REF,head,expected.expectedHead||zero]);}
  catch(error){if(this.head()!==expected.expectedHead)throw new CheckpointConflict();throw error;}
  return {head,state};
 }

 isAncestor(old,next){
  if(!sha(old)||!sha(next))return false;
  try{this.git(['merge-base','--is-ancestor',old,next]);return true;}
  catch(error){if(error.status!==1)throw error;return false;}
 }
}

// Use an explicit state remote and a scratch Git object store. No local or remote
// branch except STATE_REF is updated, and remote state is never cached as a local ref.
export class RemoteGitCheckpoint extends GitCheckpoint{
 constructor(repo,{remote}={}){
  if(typeof remote!=='string'||(!isAbsolute(remote)&&!/^https:\/\/[^/\s]+\/|^ssh:\/\/[^/\s]+\/|^git@[\w.-]+:[\w./-]+$/.test(remote))){
   throw Error('Explicit checkpoint remote URL or absolute repository path required');
  }
  super(repo);
  this.remote=remote;
 }

 head(){
  try{
   const [head,ref]=this.git(['ls-remote','--exit-code','--refs','--',this.remote,STATE_REF]).split('\t');
   if(ref!==STATE_REF||!sha(head))throw Error('Invalid remote checkpoint ref');
   return head;
  }catch(error){if(error.status!==2)throw error;return null;}
 }

 read(){
  // Fetch exactly the advertised object. A moving ref can require a fresh read.
  for(let attempt=0;attempt<3;attempt++){
   const head=this.head();
   if(!head)return {head:null,state:emptyCheckpoint()};
   try{this.git(['fetch','--no-tags','--no-write-fetch-head','--refmap=','--',this.remote,head]);}
   catch(error){if(this.head()===head)throw error;continue;}
   return this.readAt(head);
  }
  throw new CheckpointConflict();
 }

 commit(state,expected={}){
  const head=this.createCommit(state,expected);
  try{
   this.git(['-c','push.followTags=false','push','--porcelain','--no-recurse-submodules','--force-with-lease='+STATE_REF+':'+(expected.expectedHead||''),'--',this.remote,head+':'+STATE_REF]);
  }catch(error){
   // A lost reply can follow an accepted push. Check the remote history before retrying.
   const observed=this.read().head;
   if(observed===head||(observed&&this.isAncestor(head,observed)))return {head,state};
   if(observed!==expected.expectedHead)throw new CheckpointConflict();
   throw error;
  }
  return {head,state};
 }
}

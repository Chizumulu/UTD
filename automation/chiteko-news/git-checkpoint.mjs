// A separate local Git ref is a durable checkpoint transport, not a public deployment.
// No fetch, push, checkout, remote mutation, or production default. Explicit repo path required.
import {execFileSync} from 'node:child_process';
import {validateCheckpoint,emptyCheckpoint} from './publication.mjs';
import {fingerprint} from './engine.mjs';
export const STATE_REF='refs/heads/chiteko-news-state';
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
export class CheckpointConflict extends Error{constructor(){super('Checkpoint CAS conflict; reload and recompute');this.name='CheckpointConflict';}}
export class GitCheckpoint{
 constructor(repo){if(typeof repo!=='string'||!repo)throw Error('Explicit repository required');this.repo=repo;this.git(['rev-parse','--git-dir']);}
 git(args,input){return execFileSync('git',['-C',this.repo,...args],{input,encoding:'utf8',maxBuffer:32*1024*1024,stdio:['pipe','pipe','pipe'],env:{...process.env,GIT_AUTHOR_NAME:'Chiteko preview',GIT_AUTHOR_EMAIL:'chiteko-preview@localhost',GIT_COMMITTER_NAME:'Chiteko preview',GIT_COMMITTER_EMAIL:'chiteko-preview@localhost'}}).trim();}
 head(){try{return this.git(['rev-parse','--verify',STATE_REF]);}catch(e){if(e.status!==128)throw e;return null;}}
 read(){
  const head=this.head();if(!head)return {head:null,state:emptyCheckpoint()};
  const record=JSON.parse(this.git(['show',head+':checkpoint.json']));
  if(record.digest!==fingerprint(record.state))throw Error('Checkpoint checksum mismatch');
  return {head,state:validateCheckpoint(record.state)};
 }
 commit(state,{expectedHead,expectedSequence}={}){
  validateCheckpoint(state);if(expectedHead!==null&&!sha(expectedHead))throw Error('Explicit expected head required');
  const old=this.read();
  if(old.head!==expectedHead||old.state.sequence!==expectedSequence||state.sequence!==expectedSequence+1)throw new CheckpointConflict();
  const blob=this.git(['hash-object','-w','--stdin'],JSON.stringify({digest:fingerprint(state),state})+'\n');
  const tree=this.git(['mktree'],'100644 blob '+blob+'\tcheckpoint.json\n');
  const commit=this.git(['commit-tree',tree,...(old.head?['-p',old.head]:[]),'-m','Chiteko preview checkpoint '+state.sequence]);
  try{this.git(['update-ref',STATE_REF,commit,old.head||'0'.repeat(40)]);}catch(e){if(this.head()!==old.head)throw new CheckpointConflict();throw e;}
  return {head:commit,state};
 }
 // Caller may transfer this ref via a separately reviewed remote CAS protocol later.
 isAncestor(old,next){if(!sha(old)||!sha(next))return false;try{this.git(['merge-base','--is-ancestor',old,next]);return true;}catch{return false;}}
}

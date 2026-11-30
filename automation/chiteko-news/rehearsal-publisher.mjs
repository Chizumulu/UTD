// Real Git object/commit operations, restricted to a dedicated local bare rehearsal repo.
import {realpathSync} from 'node:fs';
import {GitCheckpoint,CheckpointConflict} from './git-checkpoint.mjs';
import {bytesHash} from './publication.mjs';
export const REHEARSAL_REF='refs/heads/chiteko-news-rehearsal';
const FEED='chiteko-news-feed.json';
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
function parseFeed(body){
 const f=JSON.parse(body);
 if(f.version!==1||f.preview!==false||!sha(f.sourceCommit)||!Number.isSafeInteger(f.publicationId)||f.publicationId<1||
  !Array.isArray(f.articles)||!Array.isArray(f.archive))throw Error('Invalid reserved feed');
 return f;
}
export function createRehearsalPublisher(repo){
 const git=new GitCheckpoint(realpathSync(repo));
 if(git.git(['rev-parse','--is-bare-repository'])!=='true'||git.git(['remote'])!=='')throw Error('Local bare rehearsal repository without remotes required');
 const ref=()=>git.git(['rev-parse','--verify',REHEARSAL_REF]);
 return async function publish(pending){
  if(!pending||typeof pending.body!=='string'||bytesHash(pending.body)!==pending.digest)throw Error('Reserved bytes checksum mismatch');
  const feed=parseFeed(pending.body);
  if(feed.sourceCommit!==pending.sourceCommit)throw Error('Reserved source mismatch');
  for(let attempt=0;attempt<3;attempt++){
   const old=ref();
   if(!git.isAncestor(feed.sourceCommit,old))throw Error('Source is not an ancestor of rehearsal head');
   const rows=git.git(['ls-tree',old,'--',FEED]);
   if(rows){
    // GitCheckpoint.git trims command output; feed serialization ends in a single LF.
    const prior=git.git(['show',old+':'+FEED])+'\n';
    const previous=parseFeed(prior);
    if(prior===pending.body)return {head:old,reused:true};
    if(previous.publicationId>=feed.publicationId)throw Error('Stale or conflicting publication ID');
   }
   const blob=git.git(['hash-object','-w','--stdin'],pending.body);
   // Replace only the exact root feed entry, preserve all other tree entries.
   const treeRows=git.git(['ls-tree',old]).split('\n').filter(x=>x&&x.split('\t')[1]!==FEED);
   treeRows.push('100644 blob '+blob+'\t'+FEED);
   const tree=git.git(['mktree'],treeRows.join('\n')+'\n');
   const commit=git.git(['commit-tree',tree,'-p',old,'-m','Rehearse news publication '+feed.publicationId]);
   try{git.git(['update-ref',REHEARSAL_REF,commit,old]);return {head:commit,reused:false};}
   catch(error){if(ref()===old)throw error;if(attempt===2)throw new CheckpointConflict();}
  }
 };
}

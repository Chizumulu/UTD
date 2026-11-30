import {execFileSync} from 'node:child_process';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const output=process.argv[2];
if(!output)throw Error('Receipt path required');
if(git('status','--porcelain','--','data.js'))throw Error('Uncommitted data.js');
const branch=git('branch','--show-current');
const commit=git('rev-parse','HEAD');
const dataSha256=createHash('sha256').update(readFileSync('data.js')).digest('hex');
const receipt={version:1,runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT,branch,commit,dataSha256};
// Opt-in only for the scorer workflow; all existing receipt consumers retain v1.
if(process.env.SCORER_RECEIPT_PROPOSAL_PATH){
 const proposal=JSON.parse(readFileSync(process.env.SCORER_RECEIPT_PROPOSAL_PATH,'utf8'));
 if(typeof proposal.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(proposal.id))throw Error('Invalid scorer receipt proposal ID');
 // Read-only remote verification. A recovery branch is not publication.
 let publicationStatus='recovery_pr_pending';
 if(branch==='main'){
  git('fetch','--no-tags','origin','+refs/heads/main:refs/remotes/origin/main');
  try{git('merge-base','--is-ancestor',commit,'refs/remotes/origin/main');}
  catch{throw Error('Scorer commit not confirmed on remote main');}
  publicationStatus='committed_to_main';
 }
 Object.assign(receipt,{proposalId:proposal.id,publicationStatus,receiptScope:'git_commit_not_pages_deployment'});
 console.log(JSON.stringify({event:'scorer_publication_receipt',proposalId:proposal.id,publicationStatus,commit}));
}
writeFileSync(output,JSON.stringify(receipt)+'\n');

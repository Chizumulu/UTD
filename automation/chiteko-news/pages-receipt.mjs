import {CheckpointConflict} from './git-checkpoint.mjs';
import {pendingPublication,validateCheckpoint} from './publication.mjs';

export const PUBLICATION_PATH='chiteko-news-feed.json';
const repo='https://api.github.com/repos/Chizumulu/UTD/';
const pages='https://chizumulu.github.io/UTD/';
const sha=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);

async function readBytes(fetcher,url,headers,limit){
 const response=await fetcher(url,{
  headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15_000)
 });
 if(!response.ok)throw Error('Publication evidence HTTP '+response.status,{cause:url});
 if(Number(response.headers.get('content-length'))>limit)throw Error('Publication evidence too large');
 if(!response.body)throw Error('Missing publication evidence');
 const chunks=[];
 let length=0;
 for await(const chunk of response.body){
  length+=chunk.byteLength;
  if(length>limit)throw Error('Publication evidence too large');
  chunks.push(chunk);
 }
 return Buffer.concat(chunks,length);
}

async function verifyPages(pending,{token,fetcher=fetch,clock=()=>new Date()}={}){
 const headers={accept:'application/vnd.github+json'};
 if(token)headers.authorization='Bearer '+token;
 const api=async path=>JSON.parse(await readBytes(fetcher,repo+path,headers,4*1024*1024));
 const publicBytes=(path,limit)=>readBytes(fetcher,pages+path+'?chiteko-check='+crypto.randomUUID(),{},limit);
 const manifest=async()=>JSON.parse(await publicBytes('publication.json',16*1024));
 const baseline=await manifest();
 const pagesCommit=baseline?.commit;
 if(baseline?.version!==1||!sha(pagesCommit))throw Error('Invalid Pages manifest');
 const [main,deployment]=await Promise.all([
  api('git/ref/heads/main'),api('pages/deployments/'+pagesCommit)
 ]);
 if(main?.ref!=='refs/heads/main'||!sha(main.object?.sha)||deployment?.status!=='succeed'){
  throw Error('Successful main Pages deployment could not be verified');
 }
 const ancestry=async(ancestor,descendant)=>{
  if(ancestor===descendant)return;
  const match=await api('compare/'+ancestor+'...'+descendant+'?per_page=1');
  if(match.status!=='ahead'||match.merge_base_commit?.sha!==ancestor)throw Error('Pages commit ancestry mismatch');
 };
 const expected=Buffer.from(pending.body);
 const [committed,published]=await Promise.all([
  readBytes(fetcher,repo+'contents/'+PUBLICATION_PATH+'?ref='+pagesCommit,
   {...headers,accept:'application/vnd.github.raw+json'},expected.length),
  publicBytes(PUBLICATION_PATH,expected.length),
  ancestry(pending.sourceCommit,pagesCommit),ancestry(pagesCommit,main.object.sha)
 ]);
 if(!expected.equals(committed)||!expected.equals(published))throw Error('Published feed differs from reserved bytes');
 const latest=await manifest();
 if(latest.version!==1||latest.commit!==pagesCommit)throw Error('Pages deployment changed during verification');
 const availableAt=clock().toISOString();
 if(availableAt<pending.generatedAt)throw Error('Public observation precedes reservation');
 return {digest:pending.digest,revision:pending.revision,sourceCommit:pending.sourceCommit,pagesCommit,availableAt};
}

// Read-only with respect to GitHub and Pages. A failed read leaves the same
// reservation available for another attempt, including after process restart.
export async function reconcilePagesPublication(store,options){
 const old=store.read();
 const pending=pendingPublication(old.state);
 if(!pending)return old;
 const receipt=await verifyPages(pending,options);
 const next=structuredClone(old.state);
 next.publicationReceipt=receipt;
 next.firstPublished??={};
 const {articles,archive}=JSON.parse(pending.body);
 for(const {id} of [...articles,...archive])next.firstPublished[id]??=receipt.availableAt;
 next.sequence++;
 validateCheckpoint(next);
 try{return store.commit(next,{expectedHead:old.head,expectedSequence:old.state.sequence});}
 catch(error){
  if(!(error instanceof CheckpointConflict))throw error;
  const current=store.read();
  if(current.state.publicationReceipt?.digest===pending.digest)return current;
  throw error;
 }
}

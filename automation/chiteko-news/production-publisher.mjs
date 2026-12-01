import {MAX_FEED_BYTES} from '../../chiteko-public-feed.js';
// 4-G: fixed UTD Git Data API publisher. Explicit approval gate; only the feed entry changes.
import {createHash} from 'node:crypto';
import {bytesHash} from './publication.mjs';
import {validatePublicFeed} from '../../chiteko-public-feed.js';
import {CheckpointConflict} from './git-checkpoint.mjs';
const API='https://api.github.com/repos/Chizumulu/UTD/';
const FEED='chiteko-news-feed.json',MARKER='chiteko-news-enabled.json';
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const blobHash=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
function parse(body){
 const f=validatePublicFeed(JSON.parse(body));
 for(const a of [...f.articles,...f.archive]){
  if(a.links.some(l=>Object.keys(l).some(k=>!['kind','url'].includes(k))||typeof l.kind!=='string')||
   [a.eventDate,a.videoUploadedAt].some(v=>v!==null&&typeof v!=='string'))throw Error('Invalid public fields');
 }
 return f;
}
export function createProductionPublisher({enabled=false,token,fetcher=fetch}={}){
 if(enabled!==true||typeof token!=='string'||!token||/\s/.test(token))throw Error('Explicit production publisher authorization required');
 async function api(path,{method='GET',body}={}){
  const r=await fetcher(API+path,{method,headers:{accept:'application/vnd.github+json',authorization:'Bearer '+token,...(body?{'content-type':'application/json'}:{})},
   ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!r.ok){const e=Error('Git publication HTTP '+r.status);e.status=r.status;throw e;}
  if(!r.body)throw Error('Missing Git publication response');
  const parts=[];let size=0;for await(const c of r.body){size+=c.byteLength;if(size>8*1024*1024)throw Error('Git publication response too large');parts.push(c);}
  return JSON.parse(Buffer.concat(parts,size));
 }
 async function getHead(){
  const r=await api('git/ref/heads/main');
  if(r.ref!=='refs/heads/main'||r.object?.type!=='commit'||!sha(r.object.sha))throw Error('Invalid main ref');
  return r.object.sha;
 }
 async function readBlob(entry,max){
  if(entry?.type!=='blob'||entry.mode!=='100644'||!sha(entry.sha)||!Number.isSafeInteger(entry.size)||entry.size<1||entry.size>max)throw Error('Invalid public blob entry');
  const r=await api('git/blobs/'+entry.sha);
  if(r.sha!==entry.sha||r.encoding!=='base64'||r.size!==entry.size||typeof r.content!=='string')throw Error('Invalid public blob metadata');
  const b=Buffer.from(r.content.replace(/[\r\n]/g,''),'base64');
  if(b.length!==entry.size||blobHash(b)!==entry.sha)throw Error('Public blob checksum mismatch');
  return new TextDecoder('utf-8',{fatal:true}).decode(b);
 }
 return async function publish(pending){
  if(!pending||typeof pending.body!=='string'||Buffer.byteLength(pending.body)>MAX_FEED_BYTES||bytesHash(pending.body)!==pending.digest)throw Error('Invalid reserved bytes');
  const f=parse(pending.body);
  if(f.sourceCommit!==pending.sourceCommit)throw Error('Reserved source mismatch');
  for(let attempt=0;attempt<3;attempt++){
   const old=await getHead();
   if(old!==f.sourceCommit){
    const c=await api('compare/'+f.sourceCommit+'...'+old+'?per_page=1');
    if(c.status!=='ahead'||c.merge_base_commit?.sha!==f.sourceCommit)throw Error('Source is not ancestor of main');
   }
   const commit=await api('git/commits/'+old);
   if(commit.sha!==old||!sha(commit.tree?.sha))throw Error('Invalid main commit');
   const tree=await api('git/trees/'+commit.tree.sha);
   if(tree.sha!==commit.tree.sha||tree.truncated!==false||!Array.isArray(tree.tree))throw Error('Invalid main tree');
   const find=path=>{const rows=tree.tree.filter(x=>x.path===path);if(rows.length>1)throw Error('Duplicate tree entry');return rows[0];};
   const marker=JSON.parse(await readBlob(find(MARKER),1024));
   if(marker.version!==1||marker.enabled!==true||Object.keys(marker).length!==2)throw Error('Tracked news activation marker required');
   const previous=find(FEED);
   if(previous){
    const prior=await readBlob(previous,MAX_FEED_BYTES),p=parse(prior);
    if(prior===pending.body)return {head:old,reused:true};
    if(p.publicationId>=f.publicationId)throw Error('Stale or conflicting publication ID');
   }
   const blob=await api('git/blobs',{method:'POST',body:{content:Buffer.from(pending.body).toString('base64'),encoding:'base64'}});
   if(blob.sha!==blobHash(Buffer.from(pending.body)))throw Error('Created blob mismatch');
   const nextTree=await api('git/trees',{method:'POST',body:{base_tree:commit.tree.sha,tree:[{path:FEED,mode:'100644',type:'blob',sha:blob.sha}]}});
   if(!sha(nextTree.sha))throw Error('Invalid created tree');
   const next=await api('git/commits',{method:'POST',body:{message:'Publish Chiteko news '+f.publicationId,tree:nextTree.sha,parents:[old]}});
   if(!sha(next.sha)||next.tree?.sha!==nextTree.sha||next.parents?.length!==1||next.parents[0].sha!==old)throw Error('Invalid created commit');
   // Non-force update is a fast-forward CAS: an unrelated concurrent main commit cannot be overwritten.
   try{
    const updated=await api('git/refs/heads/main',{method:'PATCH',body:{sha:next.sha,force:false}});
    if(updated.object?.sha!==next.sha)throw Error('Uncertain main update');
    return {head:next.sha,reused:false};
   }catch(error){
    const observed=await getHead();
    if(observed===next.sha)return {head:next.sha,reused:true};
    if(observed===old)throw error;
    if(attempt===2)throw new CheckpointConflict();
   }
  }
 };
}

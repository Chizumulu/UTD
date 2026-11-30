import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {bytesHash} from './publication.mjs';
import {createProductionPublisher} from './production-publisher.mjs';
import {productionConfig} from './production-runner.mjs';
const A='a'.repeat(40),B='b'.repeat(40),T='c'.repeat(40),N='d'.repeat(40),C='e'.repeat(40),M='f'.repeat(40);
const at='2026-11-30T08:00:00.000Z';
const pending=(id=1)=>{const body=JSON.stringify({version:1,preview:false,revision:'a'.repeat(64),sourceCommit:A,generatedAt:at,publicationId:id,articles:[],archive:[],crestByTeam:{}})+'\n';return {body,digest:bytesHash(body),sourceCommit:A};};
const blobHash=b=>createHash('sha1').update('blob '+Buffer.byteLength(b)+'\0').update(b).digest('hex');
function mock({prior,marker=true,conflict=false}={}){
 let head=A,previous=prior,updates=0;const writes=[];
 const markerBytes=JSON.stringify({version:1,enabled:marker}),markerSha=blobHash(markerBytes);
 const entry=(path,body)=>({path,type:'blob',mode:'100644',size:Buffer.byteLength(body),sha:blobHash(body)});
 const f=async(url,options)=>{
  assert.ok(url.startsWith('https://api.github.com/repos/Chizumulu/UTD/'));assert.equal(options.redirect,'error');
  const path=url.split('/UTD/')[1],method=options.method;
  let result;
  if(method==='GET'){
   if(path==='git/ref/heads/main')result={ref:'refs/heads/main',object:{type:'commit',sha:head}};
   else if(path.startsWith('compare/'))result={status:'ahead',merge_base_commit:{sha:A}};
   else if(path.startsWith('git/commits/'))result={sha:head,tree:{sha:T}};
   else if(path==='git/trees/'+T)result={sha:T,truncated:false,tree:[entry('chiteko-news-enabled.json',markerBytes),...(previous?[entry('chiteko-news-feed.json',previous.body)]:[])]};
   else if(path.startsWith('git/blobs/')){const body=path.endsWith(markerSha)?markerBytes:previous.body;result={sha:blobHash(body),encoding:'base64',size:Buffer.byteLength(body),content:Buffer.from(body).toString('base64')};}
  }else{
   const b=JSON.parse(options.body);writes.push({path,method,body:b});
   if(path==='git/blobs')result={sha:blobHash(Buffer.from(b.content,'base64'))};
   if(path==='git/trees'){assert.equal(b.base_tree,T);assert.equal(b.tree.length,1);assert.equal(b.tree[0].path,'chiteko-news-feed.json');result={sha:N};}
   if(path==='git/commits'){assert.deepEqual(b.parents,[head]);result={sha:C,tree:{sha:N},parents:[{sha:head}]};}
   if(path==='git/refs/heads/main'){
    assert.equal(b.force,false);
    if(conflict&&updates++===0){head=B;return new Response('',{status:422});}
    head=C;previous=pending();result={object:{sha:C}};
   }
  }
  if(!result)throw Error('Unexpected mock route '+path);
  return Response.json(result);
 };
 return {publish:createProductionPublisher({enabled:true,token:'mock-publish',fetcher:f}),writes};
}
test('production runner disabled by default and rejects untrusted or shared credentials',()=>{
 assert.equal(productionConfig({}),null);
 assert.throws(()=>productionConfig({CHITEKO_NEWS_ENABLED:'true'}));
 assert.throws(()=>createProductionPublisher({token:'x'}));
 const env={CHITEKO_NEWS_ENABLED:'true',GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'Chizumulu/UTD',GITHUB_REF:'refs/heads/main',CHITEKO_STATE_REPO:'Chizumulu/private-news',CHITEKO_STATE_REPO_ID:'42',CHITEKO_STATE_TOKEN:'state',CHITEKO_PUBLISH_TOKEN:'publish',GITHUB_TOKEN:'read'};
 assert.equal(productionConfig(env).repositoryId,42);assert.throws(()=>productionConfig({...env,CHITEKO_PUBLISH_TOKEN:'state'}));
 assert.throws(()=>productionConfig({...env,GITHUB_REF:'refs/heads/feature'}));
});
test('publisher writes only feed entry with non-force main update, repeat is read-only',async()=>{
 const m=mock();assert.equal((await m.publish(pending())).reused,false);
 assert.equal(m.writes.length,4);assert.equal((await m.publish(pending())).reused,true);assert.equal(m.writes.length,4);
});
test('marker disabled, stale reservation and digest mismatch fail without writes',async()=>{
 for(const [m,p] of [[mock({marker:false}),pending()],[mock({prior:pending(2)}),pending()],[mock(),{...pending(),digest:'0'.repeat(64)}]]){
  await assert.rejects(m.publish(p));assert.equal(m.writes.length,0);
 }
});
test('concurrent main update recomputes parent and never forces',async()=>{
 const m=mock({conflict:true});await m.publish(pending());
 const commits=m.writes.filter(x=>x.path==='git/commits');assert.equal(commits.length,2);assert.deepEqual(commits.map(x=>x.body.parents[0]),[A,B]);
 assert.ok(m.writes.filter(x=>x.method==='PATCH').every(x=>x.body.force===false));
});

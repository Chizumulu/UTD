import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateRequests,estimateStorage} from './operating-budget.mjs';
import {measureStorage} from './storage-rehearsal.mjs';
import {createPublicFeedLoader,validatePublicFeed} from '../../chiteko-public-feed.js';
import {createHash,webcrypto} from 'node:crypto';
const at='2026-11-30T08:00:00.000Z',A='a'.repeat(40),B='b'.repeat(40);
const make=(id=1)=>({version:1,preview:false,revision:'a'.repeat(64),sourceCommit:A,generatedAt:at,publicationId:id,articles:[],archive:[],crestByTeam:{}});
const article={id:'story-1',status:'active',type:'result',competition:'league',club:true,importance:'high',points:10,acceptedAt:at,firstPublishedAt:null,updatedAt:at,visibleSince:at,ko:{title:'뉴스',subtitle:'경기',paragraphs:['본문']},en:{title:'News',subtitle:'Match',paragraphs:['Body']},links:[],teams:[],eventDate:null,videoUploadedAt:null};
const hash=v=>createHash('sha256').update(v).digest('hex');
test('request budget distinguishes normal and failure limits',()=>{
 const y=estimateRequests();assert.equal(y.scans,52560);assert.deepEqual(y.normalGitReads,[262800,315360]);assert.equal(y.collectionReadsPerHour,144);assert.equal(y.checkpointCommits,105850);
 assert.throws(()=>estimateRequests({intervalMinutes:0}));assert.throws(()=>estimateRequests({days:2000}));
});
test('storage projection reports warning/stop without deleting history',()=>{
 const p=estimateStorage({baselinePackBytes:1024,incrementalPackBytes:1024,sampleScans:1,baselineRecordBytes:1024,incrementalRecordBytes:8192,sampleArticles:1});
 assert.deepEqual(p.map(x=>x.years),[1,3,5]);assert.ok(p[2].packedBytes>p[0].packedBytes);assert.ok(p[2].storageStop);
 assert.throws(()=>estimateStorage({sampleScans:0}));
});
test('real Git packed history benchmark with synthetic article growth',()=>{
 const r=measureStorage();assert.ok(r.measured.commits>=r.baseline.commits+72);assert.ok(r.measured.articles>r.baseline.articles);assert.ok(r.measured.packBytes>0);assert.equal(r.projections.length,3);
 console.log('CHITEKO_STORAGE_REHEARSAL '+JSON.stringify(r));
});
function harness(){
 let body=JSON.stringify(make()),current=A,now=0,requests=0,fail=false,change=false;
 const fetcher=async url=>{
  requests++;assert.ok(url.startsWith('https://example.test/UTD/'));
  if(fail)return new Response('',{status:503});
  if(url.endsWith('publication.json')){
   const c=change&&requests%3===0?B:current;
   return Response.json({version:1,commit:c,chitekoNewsSha256:hash(body)});
  }
  return new Response(body);
 };
 const loader=createPublicFeedLoader({base:'https://example.test/UTD/index.html',fetcher,crypto:webcrypto,now:()=>now});
 return {loader,requests:()=>requests,set:v=>{body=JSON.stringify(v);},advance:()=>{now+=61000;},fail:v=>{fail=v;},change:v=>{change=v;}};
}
test('100 concurrent feed reads use a single 3-request flight; expiry drops stale data',async()=>{
 const h=harness(),rows=await Promise.all(Array.from({length:100},()=>h.loader.get()));
 assert.ok(rows.every(x=>x?.publicationId===1));assert.equal(h.requests(),3);
 assert.equal((await h.loader.get()).publicationId,1);assert.equal(h.requests(),3);
 h.advance();h.fail(true);assert.equal(await h.loader.get(),null);
 h.fail(false);assert.equal((await h.loader.get()).publicationId,1);
});
test('rollback, equal publication ID conflict and interrupted deployment fail closed',async()=>{
 const h=harness();h.set(make(2));assert.equal((await h.loader.get()).publicationId,2);
 h.advance();h.set(make(1));assert.equal(await h.loader.get(),null);
 h.set({...make(2),revision:'b'.repeat(64)});assert.equal(await h.loader.get(),null);
 h.set(make(3));assert.equal((await h.loader.get()).publicationId,3);
 const g=harness();g.change(true);assert.equal(await g.loader.get(),null);
});
test('public feed rejects withdrawn, held, conflicting and duplicated articles',()=>{
 assert.equal(validatePublicFeed({...make(),articles:[article],archive:[article]}).articles.length,1);
 for(const status of ['held','withdrawn'])assert.throws(()=>validatePublicFeed({...make(),articles:[{...article,status}]}));
 assert.throws(()=>validatePublicFeed({...make(),articles:[article,article]}));
 assert.throws(()=>validatePublicFeed({...make(),articles:[article],archive:[{...article,status:'archived'}]}));
 assert.throws(()=>validatePublicFeed({...make(),history:[]}));
});
test('timeout and oversized network response do not leak cached body',async()=>{
 const opts={base:'https://example.test/UTD/',crypto:webcrypto,timeoutMs:5};
 assert.equal(await createPublicFeedLoader({...opts,fetcher:()=>new Promise(()=>{})}).get(),null);
 assert.equal(await createPublicFeedLoader({...opts,fetcher:async()=>new Response('x',{headers:{'content-length':'99999999'}})}).get(),null);
});

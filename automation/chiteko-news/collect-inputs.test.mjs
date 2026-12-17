import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {collectNewsInputs} from './collect-inputs.mjs';
import {emptyCheckpoint,prepare,acknowledge} from './publication.mjs';
import {readSiteFile} from './site-source.mjs';
import {CHANNEL} from '../youtube-highlights/rss.mjs';
const A='a'.repeat(40),B='b'.repeat(40),T='c'.repeat(40),P='d'.repeat(40);
const date='2026-11-30T12:00:00.000Z',clock=()=>new Date(date);
const original=readFileSync('data.js');
const rssXml=(published='2026-11-30T09:00:00Z')=>'<feed><yt:channelId>'+CHANNEL+'</yt:channelId><entry><yt:videoId>AbCdEf12345</yt:videoId><yt:channelId>'+CHANNEL+'</yt:channelId><title>Club highlight</title><published>'+published+'</published></entry></feed>';
function mock({bytes=original,heads=[A,A],transform=(path,v)=>v,override}={}){
 const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');let refs=0;const calls=[];
 const fetcher=async(url,opts)=>{
  assert.ok(url.startsWith('https://api.github.com/repos/Chizumulu/UTD/'));assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');
  const path=url.split('/UTD/')[1];calls.push(path);
  const custom=override?.(path,calls);if(custom)return custom;
  let v;
  if(path==='git/ref/heads/main')v={ref:'refs/heads/main',object:{type:'commit',sha:heads[Math.min(refs++,heads.length-1)]}};
  else if(path.startsWith('git/commits/'))v={sha:path.split('/').at(-1),tree:{sha:T}};
  else if(path==='git/trees/'+T)v={sha:T,truncated:false,tree:[{path:'data.js',mode:'100644',type:'blob',sha:blob,size:bytes.length}]};
  else if(path==='git/blobs/'+blob)v={sha:blob,encoding:'base64',size:bytes.length,content:bytes.toString('base64')};
  else if(path.startsWith('compare/'))v={status:'ahead',merge_base_commit:{sha:P}};
  else throw Error('Unexpected path '+path);
  return Response.json(transform(path,v));
 };
 return {fetcher,calls};
}
const run=(m,extra={})=>collectNewsInputs({fetcher:m.fetcher,rssFetcher:async()=>new Response(rssXml()),clock,...extra});
test('pinned main reads real repository source bytes, verified hash and RSS',async()=>{
 const m=mock();const result=await run(m);assert.equal(result.sourceCommit,A);assert.equal(result.sourceComplete,true);
 assert.equal(result.evidence.dataBytes,original.length);assert.equal(result.evidence.dataSha256,createHash('sha256').update(original).digest('hex'));
 assert.equal(result.rss.videos.length,1);assert.ok(result.evidence.fixtureCount>=210);
 assert.equal(result.source.leagueData.length,15);assert.equal(m.calls.filter(x=>x==='git/ref/heads/main').length,2);
 const s=prepare(emptyCheckpoint(),result);assert.equal(s.ledger.articles.length,0);
});
test('main movement retries complete collection; continuous movement fails closed',async()=>{
 const r=await run(mock({heads:[A,B,B,B]}));assert.equal(r.sourceCommit,B);assert.equal(r.evidence.attempts,2);
 await assert.rejects(run(mock({heads:[A,B,A,B]})),/Main changed/);
});
test('corrupt bytes, wrong identity, truncated tree and missing file rejected',async()=>{
 for(const transform of [
  (p,v)=>p.startsWith('git/blobs/')?{...v,content:Buffer.alloc(v.size,65).toString('base64')}:v,
  (p,v)=>p.startsWith('git/commits/')?{...v,sha:B}:v,
  (p,v)=>p.startsWith('git/trees/')?{...v,truncated:true}:v,
  (p,v)=>p.startsWith('git/trees/')?{...v,tree:[]}:v,
  (p,v)=>p.startsWith('git/trees/')?{...v,tree:[...v.tree,...v.tree]}:v,
  (p,v)=>p.startsWith('git/trees/')?{...v,tree:v.tree.map(x=>({...x,mode:'120000'}))}:v
 ])await assert.rejects(run(mock({transform})));
 await assert.rejects(run(mock({bytes:Buffer.from('const leagueData = [];')})),/Missing declaration/);
});
test('transient source failure retries, permanent or rate limited failures bounded',async()=>{
 let n=0;const r=await run(mock({override:p=>p==='git/ref/heads/main'&&n++===0?new Response('',{status:503}):null}));assert.equal(r.sourceCommit,A);
 const m=mock({override:()=>new Response('',{status:403})});await assert.rejects(run(m),/HTTP 403/);assert.equal(m.calls.length,1);
 const k=mock({override:()=>new Response('',{status:429})});await assert.rejects(run(k),/HTTP 429/);assert.equal(k.calls.length,2);
 await assert.rejects(run({fetcher:()=>new Promise(()=>{})},{timeoutMs:5}),/timeout/);
});
test('RSS outage does not invalidate verified matches; future upload fails closed',async()=>{
 const r=await run(mock(),{rssFetcher:async()=>new Response('',{status:503})});assert.equal(r.sourceComplete,true);assert.equal(r.rss.ok,false);assert.equal(r.evidence.rssCount,null);assert.equal(r.evidence.rssAttempts,3);assert.equal(r.evidence.rssFailures.length,3);assert.equal(r.evidence.rssFailures[0].code,'RSS HTTP 503');
 const future=await run(mock(),{rssFetcher:async()=>new Response(rssXml('2026-12-01T09:00:00Z'))});assert.equal(future.rss.ok,false);
 const s=prepare(emptyCheckpoint(),r);assert.equal(s.rssInitialized,false);assert.ok(s.rssHealth.outageSince);
});
test('predecessor ancestry verified and unrelated source rejected without altering checkpoint',async()=>{
 const first=prepare(emptyCheckpoint(),{source:readSiteFile(),sourceCommit:P,observedAt:'2026-11-30T08:00:00.000Z',sourceComplete:true,rss:{ok:false}});
 const checkpoint=acknowledge(first,{sourceCommit:P,pagesCommit:T,availableAt:first.stage.generatedAt,body:first.stage.body});
 const original=JSON.stringify(checkpoint);
 const result=await run(mock(),{checkpoint});assert.equal(result.verifiedPreviousCommit,P);assert.equal(JSON.stringify(checkpoint),original);
 await assert.rejects(run(mock({transform:(p,v)=>p.startsWith('compare/')?{status:'diverged',merge_base_commit:{sha:B}}:v}),{checkpoint}),/unrelated/);
 const next=prepare(checkpoint,{...result,verifyAncestry:(a,b)=>a===result.verifiedPreviousCommit&&b===result.sourceCommit});
 assert.equal(next.sourceCommit,A);
});

test('verified revised Mmbelwa draw can retire only its undated, resultless placeholder',async()=>{
 const current=original.toString();
 const replacement=current.split('\n').find(line=>line.includes('"id":"mmbelwa-r2-8"'));
 assert.match(replacement,/"home":"Jenda United FC".*"away":"Danger Boys FC".*"date":"2026-12-19"/);
 const retired={id:'mmbelwa-r2-9',home:'Danger Boys FC',away:'Luviri FC'};
 const withOld=row=>Buffer.from(current.replace(replacement,'        '+JSON.stringify(row)+',\n'+replacement));
 const at='2026-12-15T05:37:27.000Z';
 const base=async row=>{
  const input=await run(mock({bytes:withOld(row),heads:[P,P]}),{clock:()=>new Date(at)});
  const first=prepare(emptyCheckpoint(),input);
  return acknowledge(first,{sourceCommit:P,pagesCommit:T,availableAt:first.stage.generatedAt,body:first.stage.body});
 };
 const clock=()=>new Date('2026-12-15T06:04:11.000Z');
 const checkpoint=await base(retired);
 const next=await run(mock(),{checkpoint,clock});
 assert.equal(next.verifiedPreviousCommit,P);
 const verifyAncestry=(a,b)=>a===P&&b===A;
 const staged=prepare(checkpoint,{...next,verifyAncestry});
 assert.equal(staged.sourceCommit,A);
 assert.ok(!staged.ledger.snapshot.facts.some(f=>f.id==='mmbelwaCup:mmbelwa-r2-9'));
 const noReplacement=Buffer.from(current.replace(replacement,replacement.replace('2026-12-19','2026-12-20')));
 await assert.rejects(run(mock({bytes:noReplacement}),{checkpoint,clock}),/Previously accepted fixture missing/);
 for(const row of [{...retired,id:'other-retired'},{...retired,date:'2026-12-20'},{...retired,homeScore:1,awayScore:0}]){
  const blocked=await base(row);
  await assert.rejects(run(mock(),{checkpoint:blocked,clock}),/Previously accepted fixture missing/);
  assert.throws(()=>prepare(blocked,{...next,verifyAncestry}),/Missing previously accepted fixture/);
 }
});

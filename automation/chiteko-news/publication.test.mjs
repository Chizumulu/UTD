import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {readSiteFile} from './site-source.mjs';
import {CHANNEL} from '../youtube-highlights/rss.mjs';
import {readRss,collectRss} from './rss-intake.mjs';
import {emptyCheckpoint,prepare,acknowledge,abandonStage,validateCheckpoint,reservePublication,pendingPublication} from './publication.mjs';
import {GitCheckpoint,RemoteGitCheckpoint,CheckpointConflict} from './git-checkpoint.mjs';
import {PUBLICATION_PATH,reconcilePagesPublication} from './pages-receipt.mjs';
const A='2026-11-30T08:00:00.000Z',B='2026-11-30T09:00:00.000Z',C='2026-11-30T10:00:00.000Z',D='2026-11-30T11:00:00.000Z';
const commit='a'.repeat(40),other='b'.repeat(40),pages='c'.repeat(40);
const site=readSiteFile();
const v={id:'AbCdEf12345',channel:CHANNEL,title:'New club upload',published:'2026-11-30T09:30:00Z'};
const xml=v=>'<feed><yt:channelId>'+CHANNEL+'</yt:channelId><entry><yt:videoId>'+v.id+'</yt:videoId><yt:channelId>'+v.channel+'</yt:channelId><title>'+v.title+'</title><published>'+v.published+'</published></entry></feed>';
const p=(state=emptyCheckpoint(),at=A,rss={ok:false},extra={})=>prepare(state,{source:site,sourceCommit:commit,observedAt:at,rss,sourceComplete:true,...extra});
const ack=(s,at=s.stage.generatedAt)=>acknowledge(s,{sourceCommit:s.sourceCommit,pagesCommit:pages,availableAt:at,body:s.stage.body});
test('real baseline silent, preview flag and no private ledger fields',()=>{const s=p();const f=JSON.parse(s.stage.body);assert.equal(f.preview,true);assert.deepEqual(f.articles,[]);assert.equal(f.history,undefined);
 const facts=s.ledger.snapshot.facts.filter(f=>f.kind!=='transfer');
 // The national draw adds 16 fixtures to the 262 existing records, including the Eastern slot.
 const draw=facts.filter(f=>f.id.startsWith('faCup2627:fa-r32-'));
 assert.equal(facts.length-draw.length,262);
 assert.deepEqual(draw.map(f=>f.id).sort(),Array.from({length:16},(_,i)=>'faCup2627:fa-r32-'+(i+1)).sort());
});
test('RSS parser checks the YouTube header channel, each entry, malformed XML and DTDs',()=>{
 assert.equal(readRss(xml(v))[0].id,v.id);
 const actualHeader=xml(v).replace('<yt:channelId>'+CHANNEL,'<yt:channelId>'+CHANNEL.slice(2));
 assert.deepEqual(readRss(actualHeader),readRss(xml(v)));
 assert.throws(()=>readRss(actualHeader.replace(CHANNEL.slice(2),'different')),/Unexpected feed channel/);
 assert.throws(()=>readRss(xml({...v,channel:'bad'})));
 assert.throws(()=>readRss('<!DOCTYPE feed>'+xml(v)));
 assert.throws(()=>readRss(xml(v).replace('</feed>','')));
 assert.throws(()=>readRss(xml(v).replace('</entry>','')),/Partial or invalid feed entries/);
});
test('RSS retries HTTP failure and retains valid upload',async()=>{let i=0;const r=await collectRss({fetcher:async()=>++i===1?new Response('',{status:503}):new Response(xml(v))});assert.equal(r.ok,true);assert.equal(r.attempts,2);assert.equal(r.videos[0].id,v.id);});
test('RSS timeout and outage bounded; not an empty authoritative deletion',async()=>{const r=await collectRss({fetcher:()=>new Promise(()=>{}),timeoutMs:5});assert.equal(r.ok,false);assert.equal(r.videos,undefined);assert.equal(r.attempts,2);});
test('first RSS success after outage silently baselines history',()=>{const a=ack(p());const b=p(a,B,{ok:true,videos:[{...v,published:A}]});assert.equal(b.rssCutoff,B);assert.equal(JSON.parse(b.stage.body).articles.length,0);});
test('new upload, retry outage, no duplicate or timestamp reset',()=>{const a=ack(p(emptyCheckpoint(),A,{ok:true,videos:[]}));const b=ack(p(a,C,{ok:true,videos:[v]}));const c=p(b,D);assert.equal(c.ledger.articles.length,1);assert.equal(c.ledger.articles[0].publishedAt,b.ledger.articles[0].publishedAt);assert.equal(JSON.parse(c.stage.body).revision,JSON.parse(b.stage.body).revision);});
test('pending stage blocks next scan; exact receipt is idempotent',()=>{const a=p();assert.throws(()=>p(a,B));assert.deepEqual(ack(ack(a)),ack(a));assert.throws(()=>acknowledge(a,{sourceCommit:commit,pagesCommit:pages,availableAt:B,body:a.stage.body+' '}));});
test('stale source and stale time rejected',()=>{const a=ack(p());assert.throws(()=>p(a,B,{ok:false},{sourceCommit:other}));assert.throws(()=>p(a,'2026-11-29T08:00:00.000Z'));assert.equal(p(a,B,{ok:false},{sourceCommit:other,verifyAncestry:()=>true}).sourceCommit,other);});
test('partial source and missing official fixture blocked',()=>{
 const a=ack(p());
 assert.throws(()=>p(a,B,{ok:false},{sourceComplete:false}),/Verified complete source/);
 const source=structuredClone(site);
 const round=source.roundsData.round1;
 const fixture=round.findIndex(m=>m.fixtureId&&!m.movedToWeek);
 assert.notEqual(fixture,-1);
 round.splice(fixture,1);
 assert.throws(()=>p(a,B,{ok:false},{source}),/Incomplete season source/);
 const cupSource=structuredClone(site);
 const firstCup=cupSource.cups.find(cup=>cup.id==='faCup2627');
 const roundWithResult=firstCup.rounds.find(row=>row.matches.some(m=>m.home&&m.away));
 roundWithResult.matches.shift();
 assert.throws(()=>p(a,B,{ok:false},{source:cupSource}),/Missing previously accepted fixture/);
});
test('explicit abandonment preserves ledger and permits recovery',()=>{const a=p();assert.throws(()=>abandonStage(a,{expectedDigest:'bad',reason:'retry'}));const b=abandonStage(a,{expectedDigest:a.stage.digest,reason:'preview output lost'});assert.deepEqual(b.ledger,a.ledger);assert.ok(p(b,B).stage);});
test('checkpoint corruption detected',()=>{const a=p();a.stage.body+=' ';assert.throws(()=>validateCheckpoint(a));});
test('Git checkpoint survives separate process and clone; CAS conflict and main untouched',()=>{const dir=mkdtempSync(join(tmpdir(),'ctn-git-'));try{
 const repo=join(dir,'repo'),copy=join(dir,'copy');execFileSync('git',['init','-q','--bare',repo]);const store=new GitCheckpoint(repo),a=store.read();const s=p(a.state);const first=store.commit(s,{expectedHead:null,expectedSequence:0});
 assert.deepEqual(new GitCheckpoint(repo).read(),first);assert.throws(()=>store.commit(s,{expectedHead:null,expectedSequence:0}),CheckpointConflict);
 const second=store.commit(ack(s),{expectedHead:first.head,expectedSequence:1});
 execFileSync('git',['clone','-q','--bare',repo,copy]);assert.deepEqual(new GitCheckpoint(copy).read(),second);
 const refs=execFileSync('git',['-C',repo,'for-each-ref','--format=%(refname)'],{encoding:'utf8'}).trim();assert.equal(refs,'refs/heads/chiteko-news-state');
 }finally{rmSync(dir,{recursive:true,force:true});}});
test('failed output can recover exact staged body from durable checkpoint',()=>{const a=p();const dir=mkdtempSync(join(tmpdir(),'ctn-recover-'));try{execFileSync('git',['init','-q','--bare',dir]);const store=new GitCheckpoint(dir);store.commit(a,{expectedHead:null,expectedSequence:0});assert.equal(new GitCheckpoint(dir).read().state.stage.body,a.stage.body);}finally{rmSync(dir,{recursive:true,force:true});}});


const E='2026-12-03T10:00:00.000Z',F='2026-12-04T10:00:00.000Z';
const rss= (...videos)=>({ok:true,videos});
const baselineVideo={...v,id:'aBcDeF01234',published:'2026-11-29T08:00:00Z'};
const missedVideo={...v,id:'cDeFgH23456',published:'2026-12-01T11:00:00Z'};
const recoveredVideo={...v,id:'dEfGhI34567',published:'2026-12-03T09:30:00Z'};

test('long RSS outage survives restart, flags disjoint window, and deduplicates reviewed backfill',()=>{
 const baseline=ack(p(emptyCheckpoint(),A,rss(baselineVideo)));
 const lastSuccess=ack(p(baseline,C,rss(baselineVideo,v)));
 const failure=ack(p(lastSuccess,D));
 assert.equal(failure.rssHealth.outageSince,D);
 assert.equal(failure.rssLastSuccess,C);
 const recovered=p(JSON.parse(JSON.stringify(failure)),E,rss(recoveredVideo),{reviewedBackfill:[missedVideo,missedVideo]});
 assert.deepEqual(recovered.rssHealth.gap,{from:C,through:E});
 assert.equal(recovered.rssHealth.outageSince,null);
 assert.deepEqual(recovered.ledger.articles.map(a=>a.id).sort(),[v,missedVideo,recoveredVideo].map(row=>'video:'+row.id).sort());

 const replay=p(ack(recovered),F,rss(recoveredVideo,{...v,published:E}),{reviewedBackfill:[missedVideo]});
 assert.deepEqual(replay.rssHealth.gap,recovered.rssHealth.gap);
 assert.deepEqual(replay.ledger.articles,recovered.ledger.articles);
 assert.throws(()=>p(ack(recovered),F,rss(recoveredVideo),{reviewedBackfill:[baselineVideo]}),/outside recorded RSS gap/);
});

test('long RSS outage with a continuous window preserves the upload and leaves no gap',()=>{
 const baseline=ack(p(emptyCheckpoint(),A,rss(baselineVideo)));
 const failure=ack(p(baseline,D));
 const recovered=p(failure,E,rss(baselineVideo,recoveredVideo));
 assert.equal(recovered.rssHealth.gap,null);
 assert.equal(recovered.ledger.articles.length,1);
 assert.equal(recovered.ledger.articles[0].id,'video:'+recoveredVideo.id);
});

test('RSS baseline IDs and published time stay fixed when the feed repeats them with changed times',()=>{
 const initial=ack(p(emptyCheckpoint(),A,rss(baselineVideo)));
 const next=ack(p(initial,C,rss(v)));
 const repeat=p(next,D,rss({...baselineVideo,published:C},{...v,published:C}));
 assert.equal(repeat.ledger.articles.length,1);
 assert.equal(repeat.ledger.articles[0].article.videoUploadedAt,'2026-11-30T09:30:00.000Z');
});

const persist=(store,state)=>{
 const old=store.read();
 return store.commit(state,{expectedHead:old.head,expectedSequence:old.state.sequence});
};

function initBare(path){execFileSync('git',['init','-q','--bare',path]);return path;}

test('remote Git CAS rejects a race at push, recovers a lost reply, and leaves main untouched',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ctn-remote-'));
 try{
  const remote=initBare(join(dir,'server'));
  const one=initBare(join(dir,'one')),two=initBare(join(dir,'two'));
  const remoteRepo=new GitCheckpoint(remote);
  const tree=remoteRepo.git(['mktree'],'');
  const main=remoteRepo.git(['commit-tree',tree,'-m','unrelated main']);
  remoteRepo.git(['update-ref','refs/heads/main',main]);
  const reader=new RemoteGitCheckpoint(two,{remote});
  assert.equal(reader.read().head,null);
  assert.throws(()=>new RemoteGitCheckpoint(two,{remote:join(dir,'missing')}).read(),/ls-remote/);
  assert.throws(()=>new RemoteGitCheckpoint(two),/Explicit checkpoint remote/);

  let race;
  class RacingWriter extends RemoteGitCheckpoint{
   git(args,input){
    if(args.includes('push')&&race){const other= race;race=null;other();}
    return super.git(args,input);
   }
  }
  const writer=new RacingWriter(one,{remote});
  const candidate=p();
  const winning=p(emptyCheckpoint(),B);
  race=()=>reader.commit(winning,{expectedHead:null,expectedSequence:0});
  assert.throws(()=>writer.commit(candidate,{expectedHead:null,expectedSequence:0}),CheckpointConflict);
  const first=writer.read();
  assert.deepEqual(first.state,winning);

  class LostReply extends RemoteGitCheckpoint{
   git(args,input){
    const result=super.git(args,input);
    if(args.includes('push'))throw Error('connection closed after receiving the push');
    return result;
   }
  }
  const next=ack(first.state);
  const second=new LostReply(one,{remote}).commit(next,{expectedHead:first.head,expectedSequence:1});
  const reopened=new RemoteGitCheckpoint(initBare(join(dir,'restart')),{remote});
  assert.deepEqual(reopened.read(),second);
  assert.throws(()=>writer.commit(next,{expectedHead:first.head,expectedSequence:1}),CheckpointConflict);
  assert.equal(remoteRepo.git(['rev-parse','refs/heads/main']),main);
  assert.equal(remoteRepo.git(['for-each-ref','--format=%(refname)']), 'refs/heads/chiteko-news-state\nrefs/heads/main');
  assert.equal(new GitCheckpoint(one).head(),null);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

function pagesFixture(pending,overrides={}){
 const source=pending.sourceCommit,main=other;
 let manifests=0;
 return async (url,init)=>{
  const target=new URL(url);
  const isApi=target.hostname==='api.github.com';
  assert.equal(init.redirect,'error');
  assert.equal(init.cache,'no-store');
  assert.equal(init.headers.authorization,isApi?'Bearer read-token':undefined);
  if(!isApi){
   assert.equal(target.origin,'https://chizumulu.github.io');
   assert.ok(target.pathname.startsWith('/UTD/'));
   assert.ok(target.searchParams.has('chiteko-check'));
  }
  if(target.pathname.endsWith('/publication.json')){
   const observed=++manifests===1?pages:overrides.latest??pages;
   return Response.json({version:1,commit:observed});
  }
  if(target.pathname.endsWith('/git/ref/heads/main'))return Response.json({ref:'refs/heads/main',object:{sha:main}});
  if(target.pathname.endsWith('/deployments'))return Response.json([
   {id:101,sha:pages,ref:'main',environment:'github-pages',task:'deploy'}
  ]);
  if(target.pathname.endsWith('/actions/workflows/deploy-pages.yml/runs'))return Response.json({workflow_runs:[{
   id:102,path:'.github/workflows/deploy-pages.yml',head_repository:{full_name:'Chizumulu/UTD'},
   head_branch:overrides.branch??'main',head_sha:pages,event:'push',status:'completed',conclusion:'success'
  }]});
  if(target.pathname.endsWith('/deployments/101/statuses'))return Response.json([{
   id:103,environment:'github-pages',state:overrides.status??'success',
   environment_url:overrides.environmentUrl??'https://chizumulu.github.io/UTD/',
   log_url:'https://github.com/Chizumulu/UTD/actions/runs/'+(overrides.runId??102)+'/job/104',
   created_at:overrides.deployedAt??new Date(Date.parse(pending.generatedAt)+1000).toISOString()
  }]);
  if(target.pathname.endsWith('/actions/jobs/104'))return Response.json({
   id:104,run_id:102,head_sha:pages,name:'deploy',status:'completed',conclusion:'success',
   steps:[{name:'Deploy validated site',conclusion:overrides.step??'success'}]
  });
  if(target.pathname.endsWith('/compare/'+source+'...'+pages))return Response.json({status:'ahead',merge_base_commit:{sha:overrides.base??source}});
  if(target.pathname.endsWith('/compare/'+pages+'...'+main))return Response.json({status:'ahead',merge_base_commit:{sha:pages}});
  if(target.pathname.endsWith('/contents/'+PUBLICATION_PATH)){
   assert.equal(target.searchParams.get('ref'),pages);
   return new Response(overrides.committed??pending.body);
  }
  if(target.pathname.endsWith('/'+PUBLICATION_PATH))return new Response(overrides.published??pending.body,{status:overrides.http??200});
  throw Error('Unexpected verification URL '+url);
 };
}

test('Pages rejects failed and forged evidence and recovers the same bytes and first-publication time',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ctn-pages-'));
 try{
  const local=initBare(join(dir,'git'));
  const store=new GitCheckpoint(local);
  const initial=p(emptyCheckpoint(),A,rss());
  const baseline=ack(initial);
  const preview=p(baseline,C,rss(v));
  persist(store,initial);
  persist(store,baseline);
  persist(store,preview);
  const reserved=reservePublication(preview);
  persist(store,reserved);
  const restarted=new GitCheckpoint(local);
  const pending=pendingPublication(restarted.read().state);
  const article=JSON.parse(pending.body).articles[0];
  assert.equal(article.acceptedAt,C);
  assert.equal(article.firstPublishedAt,null);
  assert.equal(article.publishedAt,undefined);
  assert.deepEqual(reservePublication(reserved),reserved);
  assert.throws(()=>ack(reserved),/receipt mismatch/i);
  assert.throws(()=>abandonStage(reserved,{expectedDigest:reserved.stage.digest,reason:'failed deploy'}),/Invalid stage abandonment/);
  assert.throws(()=>p(reserved,D,rss(v)),/Unconfirmed stage/);

  for(const [overrides,error] of [
   [{status:'failure'},/deployment could not be verified/],
   [{branch:'feature/preview'},/deployment could not be verified/],
   [{environmentUrl:'https://another.github.io/UTD/'},/deployment could not be verified/],
   [{runId:105},/deployment could not be verified/],
   [{environmentUrl:'',runId:105},/deployment could not be verified/],
   [{environmentUrl:'',step:'skipped'},/deployment could not be verified/],
   [{environmentUrl:'',published:pending.body.replace('New','Old')},/differs from reserved bytes/],
   [{step:'skipped'},/deployment could not be verified/],
   [{deployedAt:A},/timestamps are inconsistent/],
   [{http:404},/HTTP 404/],
   [{base:other},/ancestry mismatch/],
   [{committed:pending.body.replace('New','Old')},/differs from reserved bytes/],
   [{published:pending.body.replace('New','Old')},/differs from reserved bytes/],
   [{latest:other},/changed during verification/]
  ]){
   await assert.rejects(reconcilePagesPublication(restarted,{token:'read-token',fetcher:pagesFixture(pending,overrides),clock:()=>new Date(D)}),error);
   assert.deepEqual(pendingPublication(restarted.read().state),pending);
  }

  // GitHub's successful production status can leave its optional URL field blank.
  const verify={token:'read-token',fetcher:pagesFixture(pending,{environmentUrl:''}),clock:()=>new Date(D)};
  const [first,retry]=await Promise.all([reconcilePagesPublication(store,verify),reconcilePagesPublication(restarted,{
   ...verify,fetcher:pagesFixture(pending)
  })]);
  assert.deepEqual(first,retry);
  assert.equal(retry.state.publicationReceipt.availableAt,D);
  assert.equal(retry.state.publicationReceipt.deployedAt,'2026-11-30T10:00:01.000Z');
  assert.equal(retry.state.publicationReceipt.statusId,103);
  assert.equal(retry.state.publicationReceipt.jobId,104);
  assert.equal(retry.state.firstPublished[article.id],D);
  assert.equal(pendingPublication(retry.state),null);
  assert.deepEqual(await reconcilePagesPublication(restarted,{fetcher:()=>assert.fail('already recorded')}),retry);

  // A receipt-only metadata change must publish once, even when all copy is unchanged.
  const syncPreview=p(retry.state,D,rss(v));
  const sync=reservePublication(syncPreview);
  const syncPending=pendingPublication(sync);
  assert.ok(syncPending);
  assert.notEqual(syncPending.revision,pending.revision);
  assert.equal(JSON.parse(syncPending.body).articles[0].firstPublishedAt,D);
  assert.equal(JSON.parse(syncPending.body).articles[0].acceptedAt,C);
  persist(store,syncPreview);
  persist(store,sync);
  const syncAt='2026-11-30T11:02:00.000Z';
  const synced=await reconcilePagesPublication(restarted,{token:'read-token',fetcher:pagesFixture(syncPending),clock:()=>new Date(syncAt)});
  assert.equal(synced.state.firstPublished[article.id],D);
  const unchangedPreview=p(synced.state,syncAt,rss(v));
  const unchanged=reservePublication(unchangedPreview);
  assert.equal(unchanged.stage,null);
  persist(store,unchangedPreview);
  persist(store,unchanged);
  const changed=p(unchanged,E,rss({...v,title:'Updated title'},recoveredVideo));
  const latest=reservePublication(changed);
  persist(store,changed);
  persist(store,latest);
  const later=pendingPublication(latest);
  assert.equal(JSON.parse(later.body).archive.find(a=>a.id===article.id).firstPublishedAt,D);
  const confirmed=await reconcilePagesPublication(restarted,{token:'read-token',fetcher:pagesFixture(later),clock:()=>new Date(F)});
  assert.equal(confirmed.state.firstPublished[article.id],D);
  assert.equal(confirmed.state.firstPublished['video:'+recoveredVideo.id],F);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

import {publicationHealth,scheduleHealth} from './recovery-health.mjs';
import {reviewedMatchEvents} from './match-backfill.mjs';
import {fingerprint} from './engine.mjs';
test('schedule and pending health distinguish delay from no evidence',()=>{
 const now=Date.parse(B);assert.equal(publicationHealth({generatedAt:A},now).status,'stalled');
 assert.equal(scheduleHealth([],now).status,'no-evidence');
 assert.equal(scheduleHealth([{event:'schedule',head_branch:'main',created_at:A}],now).status,'delayed');
 assert.equal(scheduleHealth([{event:'workflow_dispatch',head_branch:'main',created_at:B}],now).status,'no-evidence');
});
test('reviewed match backfill requires exact recent evidence and rejects duplicates',()=>{
 const fact={id:'faCup2627:example',kind:'match',competition:'faCup2627',resolved:true,postponed:false,date:'2026-11-30',result:{kind:'score',score:[0,3],winner:'away',pso:null},club:false};
 const request={id:fact.id,evidenceHash:fingerprint(fact),reason:'reviewed source'};
 const snap={facts:[fact]};assert.equal(reviewedMatchEvents(snap,[request],{now:B})[0].type,'qualifier');
 assert.throws(()=>reviewedMatchEvents(snap,[request,request],{now:B}));
 assert.throws(()=>reviewedMatchEvents(snap,[{...request,evidenceHash:'bad'}],{now:B}));
 assert.throws(()=>reviewedMatchEvents(snap,[request],{now:'2026-12-10T09:00:00Z'}));
});

import {inspectPublicationSchedule} from './schedule-monitor.mjs';
test('schedule monitor observes only scheduled main runs and handles access failure',async()=>{
 const result=await inspectPublicationSchedule({token:'read-token',now:Date.parse(B),fetcher:async(url,opts)=>{
  assert.equal(new URL(url).searchParams.get('event'),'schedule');assert.equal(opts.method,undefined);
  return Response.json({workflow_runs:[{event:'schedule',head_branch:'main',created_at:A}]});
 }});
 assert.equal(result.status,'delayed');
 assert.equal((await inspectPublicationSchedule({token:'read-token',fetcher:async()=>new Response('',{status:403})})).status,'unavailable');
});
test('real FA Cup winner-only baseline then score correction yields one article after receipt',()=>{
 const before=structuredClone(site);
 const find=s=>s.cups.find(c=>c.id==='faCup2627').rounds.flatMap(r=>r.matches).find(m=>m.id==='north-playoff-1');
 const row=find(before);assert.equal(row.home,'Emazwini FC');assert.equal(row.away,'Chandamale FC');
 delete row.homeScore;delete row.awayScore;row.winnerSide='away';
 const baseline=ack(p(emptyCheckpoint(),A,{ok:false},{source:before}));
 const after=structuredClone(before);Object.assign(find(after),{homeScore:0,awayScore:3,winnerSide:'away'});
 const corrected=p(baseline,B,{ok:false},{source:after});
 const id='faCup2627:north-playoff-1';
 const entry=corrected.ledger.articles.find(a=>a.id===id);
 assert.ok(entry);assert.equal(entry.article.type,'correction');assert.match(entry.article.en.subtitle,/0-3/);
 const repeated=p(ack(corrected),C,{ok:false},{source:after});
 assert.equal(repeated.ledger.articles.filter(a=>a.id===id).length,1);
});
test('reviewed baseline match backfill is integrated, idempotent and does not alter cutoff',()=>{
 const initial=ack(p());const id='faCup2627:north-playoff-1';
 const fact=initial.ledger.snapshot.facts.find(f=>f.id===id);assert.deepEqual(fact.result.score,[0,3]);
 const request={id,evidenceHash:fingerprint(fact),reason:'confirmed registered score'};
 const recovered=p(initial,B,{ok:false},{reviewedMatches:[request]});
 assert.equal(recovered.ledger.articles.filter(a=>a.id===id).length,1);
 assert.equal(recovered.ledger.snapshot.cutoff,initial.ledger.snapshot.cutoff);
 const again=p(ack(recovered),C,{ok:false},{reviewedMatches:[request]});
 assert.deepEqual(again.ledger.articles,recovered.ledger.articles);
});

import {reviewedRecoveryRequests} from './match-backfill.mjs';
import {receiptDiagnostic} from './recovery-diagnostics.mjs';
test('reviewed production recovery is limited to the exact real fixture, excludes expired and already stored results',()=>{
 const initial=ack(p());const snap=initial.ledger.snapshot;
 const requests=reviewedRecoveryRequests(snap,initial.ledger,B);assert.equal(requests.length,1);
 const recovered=p(initial,B,{ok:false},{reviewedMatches:requests});
 assert.equal(recovered.ledger.articles.filter(a=>a.id===requests[0].id).length,1);
 assert.deepEqual(reviewedRecoveryRequests(snap,recovered.ledger,B),[]);
 assert.deepEqual(reviewedRecoveryRequests(snap,initial.ledger,'2026-12-10T09:00:00Z'),[]);
 const changed=structuredClone(snap);changed.facts.find(f=>f.id===requests[0].id).result.score=[0,2];
 assert.deepEqual(reviewedRecoveryRequests(changed,initial.ledger,B),[]);
});
test('receipt diagnostics identify evidence stage without leaking causes',async()=>{
 const reserved=reservePublication(p());const pending=pendingPublication(reserved);
 const store={read:async()=>({state:reserved,head:null}),commit:async()=>assert.fail('unexpected write')};
 await assert.rejects(reconcilePagesPublication(store,{token:'read-token',fetcher:pagesFixture(pending,{http:404}),clock:()=>new Date(D)}),error=>{
  assert.deepEqual(receiptDiagnostic(error,'before-publish'),{event:'chiteko-publication-diagnostic',phase:'before-publish',code:'evidence-http',stage:'public-feed',status:404});return true;
 });
});
test('recent failed scheduled run is not healthy',()=>{
 assert.equal(scheduleHealth([{event:'schedule',head_branch:'main',created_at:B,status:'completed',conclusion:'failure'}],Date.parse(B)).status,'failed');
});

test('reviewed public upload recovers without claiming RSS success, retains timestamp and deduplicates',()=>{
 const initial=ack(p(emptyCheckpoint(),A,rss(baselineVideo)));
 const reviewed={...v,id:'mlIWGMvFIWg',title:'맨유가 이긴 날, 영국 최악의 축구팀이 된 잉글랜드 7부리그 팀 직관',published:'2026-12-17T05:00:48Z'};
 const at='2026-12-17T06:00:00.000Z';
 const recovered=p(initial,at,{ok:false},{reviewedUploads:[reviewed,baselineVideo]});
 const feed=JSON.parse(recovered.stage.body);
 assert.equal(feed.articles.filter(a=>a.id==='video:'+reviewed.id).length,1);
 assert.equal(feed.articles.find(a=>a.id==='video:'+reviewed.id).videoUploadedAt,'2026-12-17T05:00:48.000Z');
 assert.equal(recovered.rssLastSuccess,A);
 assert.equal(recovered.rssHealth.outageSince,at);
 const replay=p(ack(recovered),'2026-12-17T07:00:00.000Z',rss(reviewed),{reviewedUploads:[reviewed]});
 assert.equal(replay.ledger.articles.filter(a=>a.id==='video:'+reviewed.id).length,1);
 assert.equal(replay.ledger.articles.find(a=>a.id==='video:'+reviewed.id).publishedAt,at);
});
test('RSS error diagnostics survive retries without leaking arbitrary error text',async()=>{
 let i=0;
 const r=await collectRss({attempts:3,fetcher:async()=>{
  if(++i===1)return new Response('',{status:503});
  if(i===2)throw Error('private example URL');
  return new Response(xml(v));
 }});
 assert.equal(r.ok,true);assert.equal(r.attempts,3);
 assert.deepEqual(r.failures,[{attempt:1,code:'RSS HTTP 503'},{attempt:2,code:'RSS transport or decoding failure'}]);
});

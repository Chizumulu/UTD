import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createGithubPublicationProvider} from './publication-provider.node.mjs';
import {openLocalNoticeStore} from './publication-notice-store.node.mjs';
import {collectCorrectionProof,freshCorrectionTimestamp} from './correction-revalidation.mjs';
import {localCorrectionBridge,productionCorrectionBridge} from './draft-worker-bridge.mjs';
import {buildLeagueProposal,recordedLeagueCorrection,recordedLeagueResults,historicalScorerIndex} from './league-scorer-evidence.mjs';
import {deliverScorerPublicationNotice} from './publication-notice.mjs';
const id='bf0bffb3-95ec-4f19-abec-81a28ad1ad8c',commit='a'.repeat(40),hash=x=>createHash('sha256').update(x).digest('hex');
test('D-2-3 exact Pages manifest and public bytes verified; later commit, mismatch and race held',async()=>{
 const source=Buffer.from('source'),publicBytes=Buffer.from('public'),receipt={commit,dataSha256:hash(source)};
 const manifest={version:1,commit,sourceDataSha256:receipt.dataSha256,dataSha256:hash(publicBytes)};
 const gh=args=>{assert.deepEqual(args.slice(0,3),['api','--method','GET']);return Buffer.from(JSON.stringify({sha:commit}))};
 const create=(m,bytes=publicBytes)=>createGithubPublicationProvider({runGh:gh,fetcher:async(u,o)=>{assert.equal(o.method,'GET');return new Response(u.includes('publication.json')?JSON.stringify(m):bytes)}});
 assert.equal(await create(manifest).verifyExactPages(receipt),true);
 assert.equal(await create({...manifest,commit:'b'.repeat(40)}).verifyExactPages(receipt),false);
 assert.equal(await create(manifest,Buffer.from('wrong')).verifyExactPages(receipt),false);
 let n=0;const race=createGithubPublicationProvider({runGh:gh,fetcher:async u=>new Response(u.includes('publication.json')?JSON.stringify(++n===1?manifest:{...manifest,commit:'b'.repeat(40)}):publicBytes)});
 assert.equal(await race.verifyExactPages(receipt),false);
});
test('D-2-3 SQLite reservations persist across handles and restart, ambiguous delivery stays held',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'utd-notice-ledger-')),file=join(dir,'notice.sqlite');
 let a,b;
 try{
  a=openLocalNoticeStore(file);b=openLocalNoticeStore(file);
  const key='scorer-publication:'+id+':123:1:pages_verified';
  const claims=await Promise.all(Array.from({length:100},(_,i)=>(i%2?a:b).reserve(key)));
  assert.equal(claims.filter(Boolean).length,1);
  const token=claims.find(Boolean).token;await assert.rejects(()=>a.settle(key,'wrong','accepted'),/reservation_not_current/);
  await b.settle(key,token,'uncertain');a.close();a=null;b.close();b=null;
  a=openLocalNoticeStore(file);assert.equal(a.inspect(key),'uncertain');assert.equal(await a.reserve(key),null);
 }finally{a?.close();b?.close();await rm(dir,{recursive:true,force:true})}
});
test('D-3-3 freshness boundary and unavailable proof never fall back',async()=>{
 const now=Date.now(),iso=t=>new Date(t).toISOString(),requested=iso(now-120000);
 assert.equal(freshCorrectionTimestamp(iso(now-60000),requested,now),true);
 assert.equal(freshCorrectionTimestamp(iso(now-60001),requested,now),false);
 assert.equal(freshCorrectionTimestamp(iso(now+1),requested,now),false);
 assert.equal(freshCorrectionTimestamp(iso(now-1),iso(now),now),false);
 let effects=0;const bridge=localCorrectionBridge({mode:'isolated-test',collect:async()=>({status:'revalidation_unavailable'}),confirm:async()=>{effects++},track:async()=>{throw Error('outage')}});
 assert.equal((await bridge.confirm({},'x')).status,'revalidation_unavailable');
 assert.equal((await bridge.track({})).status,'tracking_unavailable');
 assert.equal((await productionCorrectionBridge.confirm({})).status,'integration_disabled');
 assert.equal((await productionCorrectionBridge.track({})).status,'integration_disabled');assert.equal(effects,0);
});
test('D-3-3 actual bounded GET collector rebuilds a signed correction, source change and outage held',async()=>{
 const now=Date.now(),h='Chilumba Barracks FC',a='Chipolopolo Boys FC',d='2026-11-28';
 const src='const roundsData = {\n};\nconst scheduledRounds = {\n round20:[{fixtureId:"local-chilumba",homeEn:"Chilumba Barracks FC",awayEn:"Chipolopolo Boys FC",kickoffDate:"2026-11-28",homeScore:3,awayScore:0,scorersHome:"TONNY MSUKWA, WALIKO MHANGO",scorersAway:"없음"}]\n};\nconst nameAliases = {\n};';
 const match={homeTeam:h,awayTeam:a,dateText:d,status:'full_time',homeScore:3,awayScore:0,events:[{type:'goal',team:h,players:[{name:'Tony Msukwa',role:'scorer',count:2}]},{type:'goal',team:h,players:[{name:'Waliko Mhango',role:'scorer',count:1}]}]};
 const item={rawUpdateId:670,postType:'result',sourceTimestamp:new Date(now-1000).toISOString(),latestObservation:{text:h+' 3-0 '+a+'\n(Tony Msukwa ×2, Waliko Mhango)'},structured:{competition:{code:'nrfa_league_one'},matches:[match]}};
 const fixtures=recordedLeagueResults(src),candidate=recordedLeagueCorrection(buildLeagueProposal([{item,match}]),fixtures[0],historicalScorerIndex(src,fixtures),now);
 assert.ok(candidate);
 const proposal={...candidate,id,state:'awaiting_confirmation',confirmationNonce:'nonce',confirmationRequestedAt:new Date(now-2000).toISOString()};
 const params={proposal,epoch:3,nonce:'nonce',secret:'local-only-test-secret-123456789012345',clock:()=>now};
 const read=async(u,o)=>{assert.equal(o.method,'GET');return u.includes('api.chizumulu.net')?Response.json({items:[item],nextCursor:null}):new Response(src)};
 const result=await collectCorrectionProof({...params,fetcher:read});
 assert.equal(result.status,'verified');assert.equal(result.proof.proposalId,id);assert.match(result.signature,/^[a-f0-9]{64}$/);
 assert.equal((await collectCorrectionProof({...params,fetcher:async()=>new Response(null,{status:503})})).status,'revalidation_unavailable');
 const changed=async(u,o)=>u.includes('raw.githubusercontent')?new Response(src.replace('TONNY MSUKWA, WALIKO MHANGO','OTHER PLAYER')):read(u,o);
 assert.equal((await collectCorrectionProof({...params,fetcher:changed})).status,'revalidation_changed');
 let used=0;const bridge=localCorrectionBridge({mode:'isolated-test',collect:x=>collectCorrectionProof({...x,fetcher:read}),confirm:async(payload,proof,sig)=>{used++;assert.equal(proof.proposalId,id);assert.match(sig,/^[a-f0-9]{64}$/);return {status:'reserved'}},track:async()=>({status:'pending'})});
 assert.equal((await bridge.confirm(params,'signed-button')).status,'reserved');assert.equal(used,1);
});
test('D-2-3 Pages notice uses persistent reservation and distinct verified status',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'utd-notice-integrated-'));const db=openLocalNoticeStore(join(dir,'ledger.sqlite'));
 try{
  const now=Date.now(),run={id:123,run_attempt:1,event:'repository_dispatch',path:'.github/workflows/scorer-approval.yml',repository:{full_name:'Chizumulu/UTD'},status:'completed',conclusion:'success'};
  const input={run,proposal:{id,state:'approved'},correlation:{version:1,proposalId:id,runId:123,runAttempt:1},receipt:{version:1,proposalId:id,runId:123,runAttempt:1,commit,dataSha256:'b'.repeat(64),branch:'main',publicationStatus:'committed_to_main',receiptScope:'git_commit_not_pages_deployment'},mainAncestryVerified:true,pagesVerified:true,now,lastInboundAt:new Date(now-1000).toISOString()};
  let sends=0;const tx={reserve:db.reserve,settle:db.settle,send:async body=>{sends++;assert.match(body,/공개 사이트 배포 데이터/);return {accepted:true}}};
  const all=await Promise.all(Array.from({length:100},()=>deliverScorerPublicationNotice(input,tx)));
  assert.equal(all.filter(x=>x.noticeStatus==='pages_verified').length,1);assert.equal(sends,1);
 }finally{db.close();await rm(dir,{recursive:true,force:true})}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {preparePilotInput,executePilot,restorePilotState,selectArtifact,syntheticPilotFixture} from './artifact-replay-pilot.mjs';
const source=readFileSync('data.js','utf8'),fixture=syntheticPilotFixture(source),now=fixture.now;
const ctx={headSha:'a'.repeat(40),checkoutSha:'b'.repeat(40),runId:'123',attempt:1,pr:179};
const sha='c'.repeat(64);
const page=(number,items,extra={})=>({number,items,missingIds:0,repeated:false,responseSha256:sha,...extra});
const collect=(pages,extra={})=>({pages,stop:'page_limit',conflictingIds:[],attempts:pages.length,totalBytes:100,...extra});
const foreign=(id)=>({rawUpdateId:id,structured:{competition:{code:'nrfa_league_one'},matches:[{homeTeam:'Chizumulu United FC',awayTeam:'Chintheche United FC'}]}});
const cup=id=>({...structuredClone(fixture.collection.pages[0].items[0]),rawUpdateId:id});
const boot=(c=fixture.collection,s=fixture.source)=>executePilot(s,c,ctx,{bootstrap:true,now,lane:'synthetic'});
const restore=(state,c=fixture.collection,s=fixture.source)=>executePilot(s,c,ctx,{prior:state,now:now+1000,lane:'synthetic'});
test('bootstrap and serialized state restore preserve nonempty transaction and suppress replay',()=>{
 const a=boot(),b=restore(JSON.parse(JSON.stringify(a.state)));
 assert.equal(a.report.resultDecision,'candidate');assert.equal(b.report.resultDecision,'duplicate');
 assert.equal(a.report.sequence,1);assert.equal(b.report.sequence,2);
 assert.equal(a.report.ledgerRecords,1);assert.equal(b.report.ledgerRecords,1);
 assert.equal(a.report.ledgerStates[0].id,b.report.ledgerStates[0].id);
 assert.equal(b.report.previousChecksum,a.state.checksum);assert.equal(b.report.identicalSourcesAcrossRounds,1);
 assert.equal(b.report.alertCandidates,0);assert.equal(b.report.writeAllowed,false);
 assert.equal(readFileSync('data.js','utf8'),source);
});
test('realistic five pages of 200 unrelated updates pass through strict scope without exceeding engine limit',()=>{
 const c=collect(Array.from({length:5},(_,i)=>page(i+1,Array.from({length:40},(_,k)=>foreign(i*40+k+1)))));
 const a=executePilot(fixture.source,c,ctx,{bootstrap:true,now});
 assert.equal(a.report.uniqueSourceIds,200);assert.equal(a.report.relevantPosts,0);assert.equal(a.report.excludedRows,200);
 assert.equal(a.report.ledgerRecords,0);assert.equal(a.report.verificationComplete,false);
});
test('later-page cup data enters original integrated engine, exact overlap is deduplicated',()=>{
 const c=collect([page(1,[foreign(1)]),page(2,[cup(2),foreign(1)]),page(3,[cup(2)])]);
 const p=preparePilotInput(c);assert.equal(p.stats.duplicates,2);assert.equal(p.stats.relevantPosts,1);
 const a=boot(c);assert.equal(a.report.resultDecision,'candidate');assert.equal(a.report.ledgerRecords,1);
});
test('cross-page conflicting source including foreign duplicate stops entire scan',()=>{
 const a=cup(2);const b=foreign(2);
 assert.throws(()=>preparePilotInput(collect([page(1,[a]),page(2,[b])])),/cross_page_source_conflict/);
 assert.throws(()=>preparePilotInput(collect([page(1,[a])],{conflictingIds:['2']})),/cross_page_source_conflict/);
});
test('cross-round relevant source revision held, including code changes to foreign',()=>{
 const a=boot(),id=fixture.collection.pages[0].items[0].rawUpdateId;
 const changed=cup(id);changed.structured.matches[0].homeScore=3;
 for(const x of [changed,foreign(id)])assert.throws(()=>restore(a.state,collect([page(1,[x])])),/cross_round_cup_source_revision/);
});
test('foreign revisions counted, source becoming cup relevant is held',()=>{
 const a=boot(collect([page(1,[foreign(1)])]));
 const b=restore(a.state,collect([page(1,[{...foreign(1),updated:true}])]));
 assert.equal(b.report.nonCupSourceRevisions,1);assert.equal(b.report.ledgerRecords,0);
 assert.throws(()=>restore(a.state,collect([page(1,[cup(1)])])),/cross_round_cup_source_revision/);
});
test('different source IDs with conflicting fixture scores reach existing strict conflict guard',()=>{
 const a=cup(2),b=cup(3);b.structured.matches[0].homeScore=3;
 const r=boot(collect([page(1,[a]),page(2,[b])]));
 assert.notEqual(r.report.resultDecision,'candidate');assert.equal(r.report.ledgerRecords,0);
 assert.ok(r.report.playerHoldReasons.conflicting_snapshots>=1);
});
test('never split or truncate >40 relevant posts',()=>{
 assert.throws(()=>preparePilotInput(collect([page(1,Array.from({length:40},(_,i)=>cup(i+1))),page(2,[cup(41)])])),/relevant_post_limit_exceeded/);
});
test('partial fetch, repeated page, missing ID or invalid match list fail closed',()=>{
 for(const stop of ['http_failed','repeated_cursor','repeated_page','missing_cursor_field','timeout','unverified_source_ids'])assert.throws(()=>preparePilotInput(collect([page(1,[foreign(1)])],{stop})),/incomplete_or_unsafe_pagination/);
 assert.throws(()=>preparePilotInput(collect([page(1,[{}])])),/invalid_source_id/);
 assert.throws(()=>preparePilotInput(collect([page(1,[{rawUpdateId:1,structured:{matches:{}}}])])),/invalid_match_list/);
});
test('state missing, corrupted, expired, wrong source, wrong context and duplicate bootstrap rejected',()=>{
 const a=boot();
 assert.throws(()=>restore(null),/state_missing/);
 assert.throws(()=>restore({...a.state,createdAt:now-1}),/state_checksum_invalid/);
 assert.throws(()=>restorePilotState(a.state,fixture.source,ctx,{lane:'synthetic',now:now+8*86400000}),/state_expired_or_stale/);
 assert.throws(()=>restorePilotState(a.state,fixture.source,ctx,{lane:'synthetic',now}),/state_expired_or_stale/);
 assert.throws(()=>restore(a.state,fixture.collection,fixture.source+'\n// changed'),/state_context_mismatch/);
 assert.throws(()=>restorePilotState(a.state,fixture.source,{...ctx,runId:'999'},{lane:'synthetic',now:now+1}),/state_context_mismatch/);
 assert.throws(()=>executePilot(fixture.source,fixture.collection,ctx,{bootstrap:true,prior:a.state,now}),/bootstrap_with_existing_history/);
});
test('outer seal cannot hide corrupt inner engine state',()=>{
 const a=boot(),b=structuredClone(a.state);b.state.checksum='d'.repeat(64);
 const {checksum,...body}=b;
 function canonical(v){if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';return JSON.stringify(v);}
 b.checksum=createHash('sha256').update(canonical(body)).digest('hex');
 assert.throws(()=>restore(b),/preview_state_invalid/);
});
const expected={id:'1',name:'mmbelwa-replay-state-first',runId:'123',headSha:ctx.headSha,digest:'sha256:'+sha};
const artifact={id:1,name:expected.name,workflow_run:{id:123,head_sha:ctx.headSha},expired:false,expires_at:new Date(now+86400000).toISOString(),size_in_bytes:100,digest:expected.digest};
test('artifact exact ID, run, head, digest, expiry and uniqueness enforced',()=>{
 assert.deepEqual(selectArtifact([artifact],expected,{now}),artifact);
 assert.throws(()=>selectArtifact([],expected,{now}),/artifact_missing/);
 assert.throws(()=>selectArtifact([artifact,artifact],expected,{now}),/artifact_ambiguous/);
 assert.throws(()=>selectArtifact([artifact,{...artifact,id:2}],expected,{now}),/artifact_name_ambiguous/);
 for(const [change,reason] of [[{expired:true},'artifact_expired'],[{expires_at:new Date(now).toISOString()},'artifact_expired'],[{workflow_run:{id:999,head_sha:ctx.headSha}},'artifact_identity_mismatch'],[{workflow_run:{id:123,head_sha:'d'.repeat(40)}},'artifact_head_mismatch'],[{digest:'sha256:'+'e'.repeat(64)},'artifact_digest_mismatch'],[{size_in_bytes:0},'artifact_metadata_invalid']]){
  assert.throws(()=>selectArtifact([{...artifact,...change}],expected,{now}),new RegExp(reason));
 }
});

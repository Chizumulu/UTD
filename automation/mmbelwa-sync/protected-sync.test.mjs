import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {planProtectedSync,emptyLedger,validateQueueCandidate,recordSimulatedFailure,QUEUE_POLICY} from './protected-sync.mjs';
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
const liveSource=readFileSync('data.js','utf8'),source=unplayedMmbelwaSource(liveSource,{historicalDraw:true});
const cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup');
const now=Date.parse('2026-12-06T18:00:00Z'),early=Date.parse('2026-12-04T10:00:00Z');
const chi='mmbelwa-r1-14',target='mmbelwa-r2-6';
const get=(c,id)=>c.rounds.flatMap(r=>r.matches).find(f=>f.id===id);
const item=(extra={},id='s1',published='2026-12-06T16:00:00Z')=>({rawUpdateId:id,sourceTimestamp:published,latestObservation:{text:"NRFA M'mbelwa Cup"},structured:{competition:{code:'mmbelwa_cup'},matches:[{homeTeam:'Chizumulu United FC',awayTeam:'Chintheche United FC',roundText:'Round 1',dateText:'2026-12-06',status:'finished',homeScore:2,awayScore:0,...extra}]}});
const plan=(items=[item()],ledger,src=source,t=now)=>planProtectedSync(src,items,{ledger,now:t});
function change(src,id,values){
 const marker='"id":"'+id+'"';
 const start=src.indexOf(marker)-1,end=src.indexOf('}',start)+1;
 assert.equal(src[start],'{');
 const old=JSON.parse(src.slice(start,end));return src.slice(0,start)+JSON.stringify({...old,...values})+src.slice(end);
}
function applied(p,src=source){for(const patch of p.transaction.patches)src=change(src,patch.fixtureId,patch.changes);return src;}
const candidate=()=>{const p=plan();assert.equal(p.decision,'candidate');return p;};
test('serialized ledger deduplicates across independent scans; no source, input or ledger mutation',()=>{
 const p=candidate(),l=JSON.parse(JSON.stringify(p.nextLedger)),before=JSON.stringify(l),items=[item()];
 assert.equal(p.transaction.patches.length,2);
 assert.equal(p.transaction.patches.find(x=>x.fixtureId===chi).changes.awayScore,2);
 assert.equal(p.transaction.patches.find(x=>x.fixtureId===target).changes.away,'Chizumulu United FC');
 const again=plan(items,l);
 assert.equal(again.decision,'duplicate');assert.equal(again.transactionId,p.transactionId);
 assert.equal(again.nextLedger.records.length,1);
 assert.equal(JSON.stringify(l),before);assert.equal(JSON.stringify(items),JSON.stringify([item()]));
 assert.equal(readFileSync('data.js','utf8'),liveSource);
});
test('same semantic candidate with another source is duplicate, new unrelated pending transaction is held',()=>{
 const p=candidate();assert.equal(plan([item({},'another')],p.nextLedger).decision,'duplicate');
 const a=item({homeTeam:'Mzuzu Town Rangers FC',awayTeam:'Masamba Asiyana FC'},'other');
 assert.equal(plan([a],p.nextLedger).reason,'unresolved_prior_transaction');
});
test('stale, missing, timezone-less and future publication dates are held',()=>{
 for(const ts of ['2026-11-28T16:00:00Z',null,'2026-12-06T16:00:00','2026-12-06T19:00:00Z']){
  const p=plan([item({},'s1',ts)]);assert.equal(p.decision,'held');
  assert.ok(p.held.some(h=>h.reason==='stale_or_unverified_publication'));assert.equal(p.nextLedger.records.length,0);
 }
});
test('result correction cannot overwrite stored score; observed target does not claim automated ownership',()=>{
 const p=candidate(),src=applied(p);
 const seen=plan([item()],p.nextLedger,src);
 assert.equal(seen.nextLedger.records[0].state,'observed_target');assert.equal(seen.decision,'no_change');
 const bad=plan([item({homeScore:3},'correction')],seen.nextLedger,src);
 assert.equal(bad.decision,'held');assert.ok(bad.held.some(h=>h.reason==='stored_score_conflict'));
 assert.equal(bad.nextLedger.records.length,1);
});
test('previously observed fields cleared manually are not restored',()=>{
 const p=candidate(),src=applied(p),seen=plan([],p.nextLedger,src);
 const cleared=change(src,chi,{homeScore:null,awayScore:null});
 const out=plan([item({},'new')],seen.nextLedger,cleared);
 assert.equal(out.decision,'held');assert.ok(out.held.some(h=>h.reason==='previous_target_manually_changed'));
});
test('prior evidence blocks older posts, equal-time conflicts, and source revisions across scans',()=>{
 const initial=change(source,chi,{time:null});
 const p=plan([item()],undefined,initial);assert.equal(p.decision,'candidate');
 const src=applied(p,initial),seen=plan([],p.nextLedger,src);
 // Missing optional kickoff can be supplied after the result, but not by
 // earlier evidence or a changed payload from the same raw source.
 for(const [id,ts,reason] of [['s1','2026-12-06T17:00:00Z','source_revision_requires_review'],['old','2026-12-06T15:00:00Z','older_than_observed_evidence'],['equal','2026-12-06T16:00:00Z','same_time_conflicting_evidence']]){
  const out=plan([item({timeText:'15:00'},id,ts)],seen.nextLedger,src);
  assert.equal(out.decision,'held');assert.ok(out.held.some(h=>h.reason===reason),JSON.stringify(out));
 }
 const fresh=plan([item({timeText:'15:00'},'fresh','2026-12-06T17:00:00Z')],seen.nextLedger,src);
 assert.equal(fresh.decision,'candidate');
});
test('even a valid schedule change notice cannot overwrite an unowned manual field',()=>{
 const src=change(source,chi,{date:'2026-12-05'});
 const x=item({status:'scheduled',dateText:'2026-12-06',homeScore:null,awayScore:null},'notice','2026-12-04T09:00:00Z');
 x.latestObservation.text="NRFA M'mbelwa Cup fixture rescheduled";
 x.structured.facts=[{type:'notice',data:{notice_type:'schedule_change',subject:'Chizumulu United FC vs Chintheche United FC',field:'date',old_value:'2026-12-05',new_value:'2026-12-06'}}];
 const out=plan([x],undefined,src,early);
 assert.equal(out.decision,'held');assert.ok(out.held.some(h=>h.reason==='manual_existing_value_protected'));
});
test('fresh checkout integrity guards detect unrelated source changes and partially observed target',()=>{
 const p=candidate();
 const check=validateQueueCandidate(source,p.nextLedger,p.transactionId,{now});
 assert.equal(check.decision,'validated_preview');assert.equal(check.writeAllowed,false);
 const changed=validateQueueCandidate(source+'\n// unrelated edit',p.nextLedger,p.transactionId,{now});
 assert.equal(changed.decision,'held');assert.equal(changed.reason,'conflict');
 const part=change(source,chi,p.transaction.patches.find(x=>x.fixtureId===chi).changes);
 const partial=validateQueueCandidate(part,p.nextLedger,p.transactionId,{now});
 assert.equal(partial.reason,'conflict');
 const complete=validateQueueCandidate(applied(p),p.nextLedger,p.transactionId,{now});
 assert.equal(complete.reason,'observed_target');
});
test('bounded retry simulation persists backoff; exhaustion and non-transient failure fail closed',()=>{
 const p=candidate(),id=p.transactionId;
 const a=recordSimulatedFailure(source,p.nextLedger,id,{now,reason:'network_timeout'});
 assert.equal(a.decision,'retry_wait');assert.equal(a.attempts,1);assert.equal(a.retryAt-now,600000);
 assert.equal(validateQueueCandidate(source,a.nextLedger,id,{now:now+1}).reason,'retry_not_due');
 const b=recordSimulatedFailure(source,JSON.parse(JSON.stringify(a.nextLedger)),id,{now:a.retryAt,reason:'queue_cancelled'});
 assert.equal(b.attempts,2);assert.equal(b.retryAt-a.retryAt,1200000);
 const c=recordSimulatedFailure(source,b.nextLedger,id,{now:b.retryAt});
 assert.equal(c.decision,'exhausted');assert.equal(c.attempts,3);
 assert.equal(validateQueueCandidate(source,c.nextLedger,id,{now:c.retryAt}).reason,'exhausted');
 const hard=recordSimulatedFailure(source,p.nextLedger,id,{now,reason:'merge_conflict'});
 assert.equal(hard.decision,'conflict');assert.equal(hard.attempts,1);
 assert.equal(p.nextLedger.records[0].attempts,0);
});
test('expired candidate, wrong season, duplicate record and tampered patch/evidence fail closed',()=>{
 const p=candidate(),id=p.transactionId;
 assert.equal(validateQueueCandidate(source,p.nextLedger,id,{now:now+8*86400000}).reason,'candidate_expired');
 assert.throws(()=>plan([],emptyLedger(2027)),/ledger schema/);
 for(const edit of [l=>l.records.push(structuredClone(l.records[0])),l=>l.records[0].patches[0].changes.awayScore=99,l=>l.records[0].evidence[0].published=0]){
  const l=structuredClone(p.nextLedger);edit(l);assert.throws(()=>plan([],l),/ledger record|integrity mismatch/);
 }
});
test('queue policy remains disabled and shares existing lock contract; no forbidden patch fields',()=>{
 assert.deepEqual(QUEUE_POLICY,{group:'approved-scorer-proposals-main',queue:'max',checkoutAfterLock:true,forcePush:false,autoMergeRecovery:false,writeEnabled:false});
 const p=candidate();assert.equal(p.writeAllowed,false);assert.equal(p.requiresSchemaVerification,true);
 assert.ok(p.transaction.patches.every(x=>Object.keys(x.changes).every(k=>['date','time','venueEn','homeScore','awayScore','pso','home','away','homeKo','awayKo'].includes(k))));
 assert.equal(get(cup,chi).awayScore,undefined);
 assert.equal(get(cup,target).away,'Chintheche United FC / Chizumulu United FC winner');
});

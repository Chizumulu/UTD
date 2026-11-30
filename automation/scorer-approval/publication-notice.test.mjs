import test from 'node:test';
import assert from 'node:assert/strict';
import {planScorerPublicationNotice as plan,deliverScorerPublicationNotice as deliver} from './publication-notice.mjs';
const id='bf0bffb3-95ec-4f19-abec-81a28ad1ad8c',now=Date.parse('2026-11-30T03:00:00Z');
const input=()=>({now,lastInboundAt:new Date(now-1000).toISOString(),proposal:{id,state:'approved'},run:{id:123,run_attempt:1,event:'repository_dispatch',path:'.github/workflows/scorer-approval.yml',repository:{full_name:'Chizumulu/UTD'},status:'completed',conclusion:'success'},correlation:{version:1,proposalId:id,runId:'123',runAttempt:'1'},receipt:{version:1,proposalId:id,runId:'123',runAttempt:'1',commit:'a'.repeat(40),dataSha256:'b'.repeat(64),branch:'main',publicationStatus:'committed_to_main',receiptScope:'git_commit_not_pages_deployment'},mainAncestryVerified:true});
test('D-2 distinguishes accepted request, main commit, and public deployment',()=>{
 const x=input();assert.equal(plan({...x,run:{...x.run,status:'in_progress'}}).status,'pending');
 assert.equal(plan({...x,mainAncestryVerified:false}).status,'receipt_unverified');
 const p=plan(x);assert.equal(p.status,'committed_to_main');assert.match(p.body,/공개 사이트 배포 여부는 별도/);
});
test('D-2 recovery PR, failed run and mismatched attempt have distinct outcomes',()=>{
 const x=input(),branch='automation/scorer-bf0bffb3-123',receipt={...x.receipt,branch,publicationStatus:'recovery_pr_pending'};
 const pr={number:99,base:{ref:'main'},head:{ref:branch,sha:receipt.commit},state:'open',merged_at:null};
 assert.equal(plan({...x,receipt,pr}).status,'recovery_pr_pending');
 assert.equal(plan({...x,receipt,pr:null}).status,'receipt_unverified');
 const f=plan({...x,receipt:null,run:{...x.run,conclusion:'failure'}});assert.equal(f.status,'run_failed');assert.match(f.body,/반영 여부를 확인/);
 assert.equal(plan({...x,correlation:{...x.correlation,runAttempt:2}}).status,'correlation_mismatch');
 assert.equal(plan({...x,receipt:{...x.receipt,proposalId:'11111111-1111-4111-8111-111111111111'}}).status,'receipt_unverified');
});
test('D-2 rejects unrelated workflow and closed or invalid conversation window',()=>{
 const x=input();assert.equal(plan({...x,run:{...x.run,path:'other.yml'}}).status,'untrusted_context');
 assert.equal(plan({...x,lastInboundAt:new Date(now-86400000).toISOString()}).status,'conversation_window_closed');
 assert.equal(plan({...x,lastInboundAt:new Date(now+1).toISOString()}).status,'conversation_window_closed');
});
test('D-2 disabled transport and atomic mock reservation suppress 100 duplicate callbacks',async()=>{
 const x=input(),claims=new Map();let sent=0;
 assert.equal((await deliver(x)).status,'transport_disabled');
 const transport={reserve:async key=>{if(claims.has(key))return null;const token='test-lease';claims.set(key,{token,state:'reserved'});return {token}},send:async()=>{sent++;return {accepted:true}},settle:async(key,token,state)=>{assert.equal(claims.get(key).token,token);claims.get(key).state=state}};
 const out=await Promise.all(Array.from({length:100},()=>deliver(x,transport)));
 assert.equal(sent,1);assert.equal(out.filter(r=>r.status==='notice_accepted').length,1);
 assert.equal(out.filter(r=>r.status==='duplicate_or_held').length,99);
});
test('D-2 ambiguous notification delivery is held, never automatically resent',async()=>{
 const x=input();let reserved=false,sent=0,final;
 const transport={reserve:async()=>{if(reserved)return null;reserved=true;return {token:'lease'}},send:async()=>{sent++;throw Error('response lost')},settle:async(k,t,s)=>{final=s}};
 assert.equal((await deliver(x,transport)).status,'delivery_uncertain');
 assert.equal(final,'uncertain');assert.equal((await deliver(x,transport)).status,'duplicate_or_held');assert.equal(sent,1);
});

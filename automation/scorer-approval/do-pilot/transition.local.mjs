import test from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {signedPayload,publishLeagueRevision,handleAction} from '../worker.js';
import {buildLeagueProposal,scorerFingerprint} from '../league-scorer-evidence.mjs';
import {identity,makeMarker,checkpoint} from '../league-kv-safety.mjs';
import {transitionAdapter,withLegacyLease} from './transition-adapter.mjs';
import {hash,signObservation,mockObservation,verifyLocalApplication} from './transition-proof.local.mjs';
const base='0c2d687a8f9d2e5a09b30216f9e3d416d4a11132';
const src=execFileSync('git',['show',base+':automation/scorer-approval/worker.js'],{encoding:'utf8'});
const old=vm.runInNewContext(src.slice(src.indexOf('const FINISHED_STATUS ='),src.indexOf('\nexport default'))+'\n'+src.slice(src.indexOf('function matchSnapshotKey('),src.indexOf('async function sendApprovalMessage('))+'\n({makeProposal})');
const secret='local-transition-signing-secret-only-0000000000',evidenceSecret='local-transition-evidence-secret-only-0000000',token='local-transition-only-token';
const root=await mkdtemp(join(tmpdir(),'utd-transition-'));
const script=(await build({entryPoints:[resolve('automation/scorer-approval/do-pilot/transition.mjs')],bundle:true,write:false,format:'esm',platform:'neutral',target:'es2022'})).outputFiles[0].text;
let ordinal=0;
const home='Chihame All Stars',away='Raiply FC',date='2026-11-29',stamp='2026-11-29T15:00:00Z',future=new Date(Date.now()+600000).toISOString(),expiry=Math.floor(Date.now()/1000)+86400;
const id1='11111111-1111-4111-8111-111111111111',id2='22222222-2222-4222-8222-222222222222',id3='33333333-3333-4333-8333-333333333333';
const ss=(name='Verified Person',d=date,ts=future)=>({item:{rawUpdateId:670,sourceTimestamp:ts,latestObservation:{text:''},structured:{competition:{code:'nrfa_league_one'}}},match:{homeTeam:home,awayTeam:away,homeScore:1,awayScore:0,dateText:d,status:'full_time',events:[{type:'goal',team:home,minuteText:'10',players:[{name,role:'scorer'}]}]}});
const candidate=(...args)=>buildLeagueProposal([ss(...args)]);
const legacy=(state='rejected',name='Wrong Person')=>{const s=ss(name,'SUN 29-11-2026',stamp),p=JSON.parse(JSON.stringify(old.makeProposal(s.item,s.match)));return {...p,id:id1,createdAt:stamp,state,lastActionAt:stamp}};
const entry=(key,value,expiration)=>({key,value:typeof value==='string'?value:JSON.stringify(value),...(expiration!==undefined?{expiration}:{})});
const pair=(p,exp=expiry)=>[entry('match:'+p.matchKey,p.id,exp),entry('proposal:'+p.id,p,exp)];
const snapshot=(entries=[])=>({schema:1,entries});
const mixed=({uncertain=false,approved=false,expiredAncestor=false}={})=>{
 const prev=legacy(),p={...candidate(),id:id2,createdAt:stamp,deliveryRequired:true,ancestorIds:[id1],previousProposalId:id1,rejectedFingerprints:[scorerFingerprint(prev)],state:approved?'approved':uncertain?'dispatching':'pending'};
 const f=identity(p),h=checkpoint(p,prev,null,[id1],[scorerFingerprint(prev)]);
 const other={...legacy('held'),id:id3,matchDate:'2026-11-22',matchKey:'id:old-other-fixture'};
 const e=[...pair(prev,expiredAncestor?Math.floor(Date.now()/1000)-1:expiry),...pair(p),...pair(other),entry('league-history:'+f,h),entry('league-delivery:'+id2,makeMarker(id2,f,'sent'))];
 if(uncertain||approved)e.push(entry('league-dispatch:'+id2,makeMarker(id2,f,'reserved')));
 if(approved)e.push(entry('league-dispatch-result:'+id2,makeMarker(id2,f,'accepted')));
 return {snapshot:snapshot(e),p,prev,other};
};
async function launch(persist){
 return new Miniflare({modules:true,script,compatibilityDate:'2026-07-01',durableObjects:{COORDINATOR:{className:'TransitionCoordinator',useSQLite:true}},durableObjectsPersist:persist,bindings:{LOCAL_DO_PILOT:'transition-local-only',PILOT_TOKEN:token,PILOT_SIGNING_SECRET:secret,PILOT_EVIDENCE_SECRET:evidenceSecret},host:'127.0.0.1',port:0});
}
function cmd(mf){return async(b,auth=token)=>{
 const r=await mf.dispatchFetch('http://local.test/command',{method:'POST',headers:{'content-type':'application/json','x-pilot-token':auth},body:JSON.stringify({protocol:1,...b})});
 if(!r.headers.get('content-type')?.includes('json'))return {http:r.status};
 const x=await r.json();for(const k of ['productionWrites','productionNotifications','productionDispatch','deploymentAllowed'])assert.equal(x[k],false);return x;
}}
async function use(fn){const path=join(root,String(++ordinal));const mf=await launch(path);try{return await fn(cmd(mf),path)}finally{await mf.dispose()}}
async function freeze(c){const r=await c({op:'freeze',epoch:1});assert.equal(r.status,'draining',JSON.stringify(r));return r.epoch}
async function importAt(c,s,epoch=2){return c({op:'import_mixed',epoch,snapshot:s,seal:hash(JSON.stringify(s))})}
async function activate(c,s=snapshot()){const e=await freeze(c);const i=await importAt(c,s,e);assert.equal(i.status,'imported',JSON.stringify(i));const a=await c({op:'activate_local',epoch:e,seal:i.seal});assert.equal(a.status,'coordinator',JSON.stringify(a));return transitionAdapter({command:c,epoch:a.epoch})}
const button=(id,a)=>signedPayload(id,a,{APPROVAL_SIGNING_SECRET:secret});
const effect=(c,id)=>c({op:'inspect_effect',id}).then(r=>r.effect);
async function reconcile(c,a,id,overrides={}){const row=await effect(c,id),e=mockObservation(row,overrides);return a.reconcile(e,signObservation(e,evidenceSecret))}
async function delivered(c,a,proposal){const claimed=await a.claim(proposal.effect);assert.equal(claimed.status,'claimed',JSON.stringify(claimed));const r=await reconcile(c,a,proposal.effect);assert.equal(r.status,'accepted',JSON.stringify(r))}
test('T-1 actual Worker evidence adapter: scan, existing signed button, recorded-fixture resend and no KV fallback',()=>use(async c=>{
 const a=await activate(c),p=await a.scan([ss()]);assert.equal(p.status,'reserved');await delivered(c,a,p);
 assert.equal((await a.preview([ss()])).status,'unchanged');
 assert.equal((await a.resend({home,away,date,id:p.id,recorded:true})).status,'already_in_data');
 assert.equal((await a.resend({home,away,date:'2026-11-22',id:p.id})).status,'not_found');
 assert.equal((await a.button(await button(p.id,'hold'))).status,'held');
 const stale=transitionAdapter({command:c,epoch:1});assert.equal((await stale.scan([ss()])).reason,'fence_closed');
 const failed=transitionAdapter({command:async()=>{throw Error('transport_down')},epoch:3});await assert.rejects(()=>failed.scan([ss()]),/transport_down/);
}));
test('T-2/T-8 legacy lease drains before sealed import, stale epoch and dual ownership blocked',()=>use(async c=>{
 let release;const wait=new Promise(r=>{release=r});let started;const began=new Promise(r=>{started=r});
 const task=withLegacyLease(c,1,async()=>{started();await wait;return 'done'});await began;
 const e=await freeze(c);assert.equal((await c({op:'legacy_begin',epoch:1})).reason,'fence_closed');
 assert.equal((await importAt(c,snapshot(),e)).reason,'legacy_not_drained');
 assert.equal((await c({op:'activate_local',epoch:e,seal:'x'})).reason,'cutover_unverified');
 release();assert.equal(await task,'done');
 const s=snapshot(),r=await importAt(c,s,e);assert.equal(r.status,'imported');assert.equal((await c({op:'activate_local',epoch:e,seal:'wrong'})).reason,'cutover_unverified');
 const a=await c({op:'activate_local',epoch:e,seal:r.seal});assert.equal(a.status,'coordinator');assert.equal((await c({op:'legacy_begin',epoch:1})).reason,'fence_closed');
 assert.equal((await c({op:'submit',epoch:e,proposal:candidate()})).reason,'fence_closed');
}));
test('T-2/T-8 uncertain legacy effect prevents cutover, no timeout release',()=>use(async c=>{
 await assert.rejects(()=>withLegacyLease(c,1,async()=>{throw Error('lost_response')}),/lost_response/);const e=await freeze(c);
 assert.equal((await importAt(c,snapshot(),e)).reason,'legacy_not_drained');assert.equal((await c({op:'inspect_transition'})).leases,1);
}));
test('T-3 mixed v1/v2 exact UUID, raw records, rejected ancestor, expiry, imported pending approval',()=>use(async c=>{
 const m=mixed(),a=await activate(c,m.snapshot),before=await c({op:'inspect_transition',id:id2});
 assert.deepEqual(before.ledger.proposal,m.p);assert.equal(before.rawRecords,m.snapshot.entries.length);assert.equal(before.ledger.expires,expiry*1000);
 const prior=await c({op:'inspect_transition',id:id1});assert.deepEqual(prior.ledger.proposal,m.prev);
 assert.equal((await a.button(await button(id1,'approve'))).status,'stale_or_terminal');
 assert.equal((await a.preview([ss('Wrong Person')])).status,'rejected_repeat');
 assert.equal((await a.button(await button(id2,'approve'))).status,'reserved');
 assert.equal((await c({op:'inspect_transition',id:id3})).ledger.proposal.state,'held');
}));
test('T-3 incomplete mixed snapshot and digest mismatch cannot partially import',()=>use(async c=>{
 const e=await freeze(c),m=mixed(),bad=snapshot(m.snapshot.entries.filter(x=>x.key!=='proposal:'+id1));
 assert.equal((await importAt(c,bad,e)).reason,'snapshot_conflict');
 assert.equal((await c({op:'inspect_transition'})).ledger.counts.proposals,0);
 assert.equal((await c({op:'import_mixed',epoch:e,snapshot:m.snapshot,seal:'tampered'})).reason,'snapshot_digest_mismatch');
 assert.equal((await importAt(c,m.snapshot,e)).status,'imported');
}));
test('T-3/T-5 existing accepted dispatch marker is not applied; uncertain imported dispatch held',async()=>{
 for(const opts of [{approved:true},{uncertain:true}])await use(async c=>{
  const m=mixed(opts),a=await activate(c,m.snapshot),r=await effect(c,'github:'+id2);assert.equal(r.status,opts.approved?'dispatched':'uncertain');
  assert.equal((await a.button(await button(id2,'approve'))).status,'effect_in_flight');
  assert.equal((await a.claim('github:'+id2)).status,'claim_blocked');
 });
});
test('T-4 signed evidence binds effect, payload and token; replay and invalid receipts blocked',()=>use(async c=>{
 const a=await activate(c),p=await a.scan([ss()]);await a.claim(p.effect);const row=await effect(c,p.effect);
 const e=mockObservation(row);
 assert.equal((await a.reconcile(e,'0'.repeat(64))).reason,'invalid_observation_signature');
 const wrong={...e,payloadDigest:'0'.repeat(64)};assert.equal((await a.reconcile(wrong,signObservation(wrong,evidenceSecret))).reason,'observation_payload_mismatch');
 const wrongToken={...e,claimToken:'wrong'};assert.equal((await a.reconcile(wrongToken,signObservation(wrongToken,evidenceSecret))).reason,'claim_token_invalid');
 assert.equal((await a.reconcile(e,signObservation(e,evidenceSecret))).status,'accepted');
 assert.equal((await a.reconcile(e,signObservation(e,evidenceSecret))).status,'observation_duplicate');
 const collision={...e,receipt:'mock:different'};assert.equal((await a.reconcile(collision,signObservation(collision,evidenceSecret))).reason,'observation_collision');
}));
test('T-5 actual scorer writer and local Git commit proof: dispatch accepted is not applied, bad content denied',()=>use(async c=>{
 const a=await activate(c),p=await a.scan([ss()]);await delivered(c,a,p);
 const b=await a.button(await button(p.id,'approve'));assert.equal(b.status,'reserved');await a.claim(b.effect);
 const accepted=await reconcile(c,a,b.effect);assert.equal(accepted.status,'dispatched');
 assert.equal((await c({op:'inspect_transition',id:p.id})).ledger.proposal.state,'dispatching');
 const row=await effect(c,b.effect),gitDir=await mkdtemp(join(root,'git-proof-'));
 const git=(...args)=>execFileSync('git',['-C',gitDir,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 git('init','-q');git('config','user.email','fixture@example.invalid');git('config','user.name','Local Fixture');
 const source='const roundsData = {};\nconst scheduledRounds = {round2:[{homeEn:"Chihame All Stars",awayEn:"Raiply FC",homeKo:"치하메",awayKo:"라이플리",kickoffDate:"2026-11-29",homeScore:null,awayScore:null}]};\nconst matchDetails = {};\nconst playerDirectory = {};\nconst nameAliases = {};\nfunction toTitleCase(s){return s}\n';
 const data=join(gitDir,'data.js'),payload=join(gitDir,'proposal.json');await writeFile(data,source);git('add','data.js');git('commit','-qm','baseline');const parent=git('rev-parse','HEAD');
 await writeFile(data,source+'\n// unrelated change\n');git('add','data.js');git('commit','-qm','wrong');const wrong=git('rev-parse','HEAD');
 assert.throws(()=>verifyLocalApplication({directory:gitDir,baseCommit:parent,commit:wrong,row}),/application_content_mismatch/);
 git('reset','--hard',parent);await writeFile(payload,row.body);
 execFileSync(process.execPath,[resolve('automation/scorer-approval/apply-approved-proposal.mjs')],{env:{...process.env,DATA_PATH:data,PROPOSAL_PATH:payload},stdio:['ignore','pipe','pipe']});
 assert.notEqual(await readFile(data,'utf8'),source);git('add','data.js');git('commit','-qm','apply scorer fixture');const commit=git('rev-parse','HEAD');
 const e=verifyLocalApplication({directory:gitDir,baseCommit:parent,commit,row});
 assert.equal((await a.reconcile(e,signObservation(e,evidenceSecret))).status,'applied');
 assert.equal((await c({op:'inspect_transition',id:p.id})).ledger.proposal.state,'approved');assert.equal((await effect(c,b.effect)).status,'applied');
 assert.equal((await a.button(await button(p.id,'approve'))).status,'stale_or_terminal');
}));
test('T-6 uncertain provider recovery uses signed observation only; negative proof never auto-requeues',()=>use(async c=>{
 const a=await activate(c),p=await a.scan([ss()]);await a.claim(p.effect);
 assert.equal((await reconcile(c,a,p.effect,{outcome:'uncertain'})).status,'uncertain');
 assert.equal((await a.claim(p.effect)).status,'claim_blocked');
 assert.equal((await reconcile(c,a,p.effect,{outcome:'not_delivered'})).reason,'negative_proof_requires_review');
 assert.equal((await reconcile(c,a,p.effect,{outcome:'not_delivered',operatorReview:true})).status,'not_delivered');
 assert.equal((await effect(c,p.effect)).status,'failed_review');
 assert.equal((await a.claim(p.effect)).status,'claim_blocked');
}));
test('T-6 late positive observation resolves lost receipt without duplicate send',()=>use(async c=>{
 const a=await activate(c),p=await a.scan([ss()]);await a.claim(p.effect);
 await reconcile(c,a,p.effect,{outcome:'uncertain'});
 assert.equal((await reconcile(c,a,p.effect)).status,'accepted');assert.equal((await a.claim(p.effect)).status,'claim_blocked');
 assert.equal((await a.button(await button(p.id,'approve'))).status,'reserved');
}));
test('T-7 manual resend one reservation, 100 concurrent calls; approved/rejected never resent',()=>use(async c=>{
 const a=await activate(c),p=await a.scan([ss()]);await delivered(c,a,p);
 const results=await Promise.all(Array.from({length:100},()=>a.resend({home,away,date,id:p.id})));assert.equal(results.filter(x=>x.status==='reserved').length,1);
 const r=results.find(x=>x.status==='reserved');await a.claim(r.effect);await reconcile(c,a,r.effect);
 assert.equal((await a.button(await button(p.id,'reject'))).status,'rejected');
 assert.notEqual((await a.resend({home,away,date,id:p.id})).status,'reserved');
}));
test('T-9 logical budget guard rolls back writes and expired ancestor archival retains identity and original body',()=>use(async c=>{
 const m=mixed({expiredAncestor:true}),a=await activate(c,m.snapshot);
 const before=await c({op:'inspect_transition'});assert.ok(before.usage.logicalBytes>0);
 assert.equal((await c({op:'archive',epoch:3,id:id1})).status,'archived_reference');
 assert.equal((await c({op:'inspect_transition',id:id1})).ledger.proposal.id,id1);
 assert.equal((await c({op:'archive',epoch:3,id:id2})).reason,'archive_not_eligible');
 const after=await c({op:'inspect_transition'});assert.equal(after.usage.counts.archived_proposals,1);
 await c({op:'set_test_budget',epoch:3,bytes:1024});
 assert.equal((await a.scan([ss('Different Person','2026-11-30')])).reason,'storage_budget_held');
 assert.equal((await c({op:'inspect_transition'})).ledger.counts.proposals,before.ledger.counts.proposals);
}));
test('T-10 compatible rollback safe stop persists across actual runtime restart; old protocol and stale epoch denied',async()=>{
 const path=join(root,'restart'),mf=await launch(path);let active=mf;
 try{
  let c=cmd(active);const a=await activate(c),p=await a.scan([ss()]);await a.claim(p.effect);
  const paused=await c({op:'pause_transition',epoch:3});assert.equal(paused.status,'paused');
  assert.equal((await c({op:'compatible_rollback',epoch:paused.epoch,target:'worker-v1',schema:1})).reason,'unsafe_downgrade');
  const safe=await c({op:'compatible_rollback',epoch:paused.epoch,target:'transition-safe-v1',schema:1});assert.equal(safe.status,'safe_stop');
  await active.dispose();active=null;active=await launch(path);c=cmd(active);
  assert.equal((await c({op:'inspect_transition',id:p.id})).owner,'safe_stop');
  assert.equal((await c({op:'submit',epoch:safe.epoch,proposal:candidate()})).reason,'fence_closed');
  assert.equal((await c({op:'legacy_begin',epoch:1})).reason,'fence_closed');
  assert.equal((await c({op:'inspect_transition',protocol:0})).reason,'unsupported_protocol');
  const observer=transitionAdapter({command:c,epoch:safe.epoch});
  assert.equal((await reconcile(c,observer,p.effect)).status,'accepted');
  assert.equal((await c({op:'inspect_transition'})).owner,'safe_stop');
 }finally{if(active)await active.dispose()}
});
test.after(async()=>{await rm(root,{recursive:true,force:true})});


test('D-3-2 transition correction: two signed stages, delivered confirmation, fresh signed independent evidence and 100 concurrent confirmations',()=>use(async c=>{
 const a=await activate(c),h='Chilumba Barracks FC',away='Chipolopolo Boys FC',d='2026-11-28';
 const source='const roundsData = {\n};\nconst scheduledRounds = {\n round20:[{fixtureId:"local-chilumba",homeEn:"Chilumba Barracks FC",awayEn:"Chipolopolo Boys FC",kickoffDate:"2026-11-28",homeScore:3,awayScore:0,scorersHome:"TONNY MSUKWA, WALIKO MHANGO",scorersAway:"없음"}]\n};\nconst nameAliases = {\n};';
 const {approvalAllowed,recordedLeagueCorrection,recordedLeagueResults,historicalScorerIndex}=await import('../league-scorer-evidence.mjs');
 const row={...ss('Tony Msukwa',d,new Date(Date.now()-1000).toISOString()),match:{homeTeam:h,awayTeam:away,dateText:d,status:'full_time',homeScore:3,awayScore:0,events:[{type:'goal',team:h,players:[{name:'Tony Msukwa',role:'scorer',count:2}]},{type:'goal',team:h,players:[{name:'Waliko Mhango',role:'scorer',count:1}]}]}};
 row.item={...row.item,postType:'result',latestObservation:{text:h+' 3-0 '+away+'\n(Tony Msukwa ×2, Waliko Mhango)'}};
 const fixtures=recordedLeagueResults(source),proposal=recordedLeagueCorrection(buildLeagueProposal([row]),fixtures[0],historicalScorerIndex(source,fixtures));assert.ok(proposal);assert.equal(approvalAllowed(proposal),true);
 const p=await a.submitRecordedCorrection(proposal);assert.equal(p.status,'reserved',JSON.stringify(p));await delivered(c,a,p);
 const first=await button(p.id,'approve'),second=await button(p.id,'confirm');
 assert.equal((await a.button(second)).status,'confirmation_not_delivered');
 const firsts=await Promise.all(Array.from({length:20},()=>a.button(first)));
 const confirmation=firsts.find(x=>x.status==='confirmation_reserved');assert.ok(confirmation);assert.equal(firsts.filter(x=>x.status==='confirmation_reserved').length,1);
 await delivered(c,a,confirmation);
 assert.equal((await a.button(second)).status,'correction_revalidation_required');
 const current=(await c({op:'inspect_transition',id:p.id})).ledger.proposal;
 const evidence={proposalId:p.id,epoch:3,nonce:current.confirmationNonce,checkedAt:new Date().toISOString(),complete:true,stop:'cursor_end',items:[{...row.item,structured:{competition:{code:'nrfa_league_one'},matches:[row.match]}}],recordedSource:source};
 const ask=e=>a.confirmCorrection(second,e,signObservation(e,evidenceSecret));
 assert.equal((await a.confirmCorrection(second,evidence,'0'.repeat(64))).reason,'invalid_revalidation_signature');
 assert.equal((await ask({...evidence,nonce:'old'})).status,'revalidation_stale');
 assert.equal((await ask({...evidence,complete:false})).status,'revalidation_unavailable');
 assert.equal((await ask({...evidence,recordedSource:source.replace('TONNY MSUKWA, WALIKO MHANGO','OTHER PLAYER')})).status,'revalidation_changed');
 const replies=await Promise.all(Array.from({length:100},()=>ask(evidence)));
 assert.equal(replies.filter(x=>x.status==='reserved').length,1);
 const dispatch=await effect(c,'github:'+p.id);assert.ok(dispatch);assert.ok(JSON.parse(dispatch.body).confirmedCorrectionAt);
 assert.equal((await c({op:'inspect_transition',id:p.id})).effects.filter(x=>x.kind==='github').length,1);
 const claim=await a.claim(dispatch.id);assert.equal(claim.status,'claimed');
 await reconcile(c,a,dispatch.id,{outcome:'uncertain'});
 assert.equal((await ask(evidence)).status,'effect_in_flight');
 assert.equal((await a.claim(dispatch.id)).status,'claim_blocked');
}));

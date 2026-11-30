import test from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {performance} from 'node:perf_hooks';
import {signedPayload} from '../worker.js';
import {buildLeagueProposal,revisionDecision,approvalAllowed} from '../league-scorer-evidence.mjs';
const BASE='0c2d687a8f9d2e5a09b30216f9e3d416d4a11132';
const src=execFileSync('git',['show',BASE+':automation/scorer-approval/worker.js'],{encoding:'utf8'});
const old=vm.runInNewContext(src.slice(src.indexOf('const FINISHED_STATUS ='),src.indexOf('\nexport default'))+'\n'+src.slice(src.indexOf('function matchSnapshotKey('),src.indexOf('async function sendApprovalMessage('))+'\n({makeProposal})');
const secret='local-pilot-test-key-not-a-production-secret-0000',token='local-only-test-token';
const flags={mode:'local_shadow',productionWrites:false,productionNotifications:false,productionDispatch:false,deploymentAllowed:false};
const id='11111111-1111-4111-8111-111111111111';
const home='Chihame All Stars',away='Raiply FC',date='2026-11-29';
const stamp='2026-11-29T15:00:00Z',future=new Date(Date.now()+600000).toISOString();
const expiry=Math.floor((Date.now()+86400000)/1000);
const event=(name,h=home)=>({type:'goal',team:h,minuteText:'10',players:[{name,role:'scorer'}]});
const snapshot=(name='Verified Person',h=home,a=away,d=date,ts=future)=>({item:{rawUpdateId:670,sourceTimestamp:ts,latestObservation:{text:''},structured:{competition:{code:'nrfa_league_one'}}},match:{homeTeam:h,awayTeam:a,dateText:d,homeScore:1,awayScore:0,status:'full_time',events:[event(name,h)]}});
const candidate=(name,h,a,d,ts)=>buildLeagueProposal([snapshot(name,h,a,d,ts)]);
function legacy(state='rejected',name='Wrong Person'){
 const s=snapshot(name,home,away,'SUN 29-11-2026',stamp);
 const p=JSON.parse(JSON.stringify(old.makeProposal(s.item,s.match)));
 return {...p,id,createdAt:stamp,...(state==='pending'?{}:{state,lastActionAt:'2026-11-29T15:01:00Z'})};
}
const entries=(p,exp=expiry)=>[{key:'match:'+p.matchKey,value:p.id,expiration:exp},{key:'proposal:'+p.id,value:JSON.stringify(p),expiration:exp}];
const seal=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const snap=e=>({schema:1,entries:e??[]});
const bundle=await build({entryPoints:[resolve('automation/scorer-approval/do-pilot/coordinator.mjs')],bundle:true,write:false,format:'esm',platform:'neutral',target:'es2022'});
const script=bundle.outputFiles[0].text;
const root=await mkdtemp(join(tmpdir(),'utd-do-pilot-'));
let ordinal=0;const measurements=[];
async function launch(persist){
 return new Miniflare({modules:true,script,compatibilityDate:'2026-07-01',durableObjects:{COORDINATOR:{className:'LeagueApprovalCoordinator',useSQLite:true}},durableObjectsPersist:persist,bindings:{LOCAL_DO_PILOT:'local-only',PILOT_TOKEN:token,PILOT_SIGNING_SECRET:secret},host:'127.0.0.1',port:0});
}
async function command(mf,b,auth=token){
 const r=await mf.dispatchFetch('http://local.test/command',{method:'POST',headers:{'content-type':'application/json','x-pilot-token':auth},body:JSON.stringify(b)});
 if(!r.headers.get('content-type')?.includes('json'))return {http:r.status};
 const data=await r.json();assert.equal(data.productionWrites,false);assert.equal(data.productionNotifications,false);assert.equal(data.productionDispatch,false);assert.equal(data.deploymentAllowed,false);return data;
}
const init=(mf,e=[])=>{const snapshot=snap(e);return command(mf,{op:'import',snapshot,seal:seal(snapshot)})};
const button=(mf,id,action)=>signedPayload(id,action,{APPROVAL_SIGNING_SECRET:secret}).then(payload=>command(mf,{op:'action',payload}));
async function settle(mf,effect,outcome='accepted'){
 const claim=await command(mf,{op:'claim',id:effect});assert.equal(claim.status,'claimed',JSON.stringify({effect,claim}));
 const res=await command(mf,{op:'settle',id:effect,token:claim.token,outcome,receipt:'mock:'+claim.token});assert.equal(res.status,outcome);return claim;
}
async function use(fn){const p=join(root,String(++ordinal));let mf=await launch(p);try{return await fn(mf,p)}finally{await mf.dispose()}}
test('DO-1 actual workerd SQLite schema, local auth, empty initialization and repeated import protection',()=>use(async mf=>{
 assert.equal((await command(mf,{op:'inspect'},'wrong')).http,403);
 assert.equal((await command(mf,{op:'submit',proposal:candidate()})).status,'safe_stopped');
 const s=snap([]);assert.equal((await command(mf,{op:'import',snapshot:s,seal:'wrong'})).reason,'snapshot_digest_mismatch');
 assert.equal((await init(mf)).status,'imported');assert.equal((await init(mf)).reason,'already_initialized');
 const r=await command(mf,{op:'inspect'});assert.equal(r.schema,'1');assert.equal(r.ledgerMode,'shadow');assert.equal(r.counts.proposals,0);
}));
test('DO-2 invalid evidence cannot approve, valid current signed UUID can hold, reject, or approve exactly once',()=>use(async mf=>{
 await init(mf);const p=candidate(),bad={...p,sourceTimestamp:stamp,goals:[],scorerVerified:false,needsReview:true,evidenceWarnings:['score_mismatch']};
 const a=await command(mf,{op:'submit',proposal:bad});await settle(mf,a.effect);
 assert.equal((await button(mf,a.id,'approve')).status,'approval_blocked');
 assert.equal((await button(mf,a.id,'hold')).status,'held');
 assert.equal((await button(mf,a.id,'reject')).status,'rejected');
 assert.equal((await command(mf,{op:'submit',proposal:bad})).status,'rejected_repeat');
 const b=await command(mf,{op:'submit',proposal:p});assert.equal(b.status,'reserved');await settle(mf,b.effect);
 assert.equal((await button(mf,a.id,'approve')).status,'stale_or_terminal');
 const approval=await button(mf,b.id,'approve');assert.equal(approval.status,'reserved');
 assert.equal((await button(mf,b.id,'approve')).status,'stale_or_terminal');
 const effect=await settle(mf,approval.effect);assert.equal(effect.simulatedPayload.state,'approved');assert.equal(effect.simulatedPayload.id,b.id);
 assert.equal((await command(mf,{op:'inspect',id:b.id})).proposal.state,'approved');
}));
test('DO-3 outbox one claim token, mock-only receipt and resend reservation',()=>use(async mf=>{
 await init(mf);const a=await command(mf,{op:'submit',proposal:candidate()});
 const claims=await Promise.all(Array.from({length:10},()=>command(mf,{op:'claim',id:a.effect})));
 const won=claims.filter(x=>x.status==='claimed');assert.equal(won.length,1);
 assert.equal((await command(mf,{op:'settle',id:a.effect,token:'wrong',outcome:'accepted',receipt:'mock:test'})).status,'settlement_blocked');
 assert.equal((await command(mf,{op:'settle',id:a.effect,token:won[0].token,outcome:'accepted',receipt:'real:invalid'})).reason,'mock_receipt_required');
 assert.equal((await command(mf,{op:'settle',id:a.effect,token:won[0].token,outcome:'accepted',receipt:'mock:test'})).status,'accepted');
 const rs=await Promise.all(Array.from({length:10},()=>command(mf,{op:'resend',id:a.id})));assert.equal(rs.filter(x=>x.status==='reserved').length,1);
 const e=rs.find(x=>x.status==='reserved').effect;await settle(mf,e);
 assert.equal((await command(mf,{op:'resend',id:a.id})).status,'resend_already_reserved');
}));
test('DO-4 actual old-format legacy UUID, aliases, expiry, original body and rejected history retained',()=>use(async mf=>{
 const p=legacy(),e=entries(p);e.push({key:'match:id:old-alias',value:id,expiration:expiry});const before=JSON.stringify(e);
 const r=await init(mf,e);assert.equal(r.status,'imported');assert.equal(r.count,1);assert.equal(r.legacyKeys,2);
 const row=await command(mf,{op:'inspect',id});assert.deepEqual(row.proposal,p);assert.equal(row.expires,expiry*1000);assert.equal(JSON.stringify(e),before);
 assert.equal((await button(mf,id,'approve')).status,'stale_or_terminal');
 const same=candidate('Wrong Person','Chihame All Stars FC','RAIPLY');assert.equal((await command(mf,{op:'submit',proposal:same})).status,'rejected_repeat');
 const b=await command(mf,{op:'submit',proposal:candidate()});assert.equal(b.status,'reserved');assert.notEqual(b.id,id);
 assert.equal((await command(mf,{op:'inspect',id})).proposal.state,'rejected');
}));
test('DO-4 pending, held, awaiting confirmation, approved and dispatching legacy states',async()=>{
 for(const status of ['pending','held','awaiting_confirmation','approved','dispatching'])await use(async mf=>{
  const p=legacy(status);assert.equal((await init(mf,entries(p))).status,'imported');
  assert.equal((await command(mf,{op:'inspect',id})).proposal.state??'pending',status);
  const click=await button(mf,id,'approve');assert.ok(['approval_blocked','stale_or_terminal'].includes(click.status));
  const n=await command(mf,{op:'submit',proposal:candidate()});
  if(['approved','dispatching'].includes(status)){assert.equal(n.status,'terminal');return}
  assert.equal(n.status,'reserved');const row=await command(mf,{op:'inspect',id:n.id});assert.equal(row.proposal.state,status==='held'?'held':'pending');
  assert.equal((await command(mf,{op:'inspect',id})).proposal.supersededFromState,status);
 });
});
test('DO-4 conflicting legacy pointers and missing expiry fail atomically; expired prior cannot be recreated',()=>use(async mf=>{
 const p=legacy(),bad=entries(p);bad.push({key:'match:id:missing',value:'22222222-2222-4222-8222-222222222222',expiration:expiry});
 assert.equal((await init(mf,bad)).status,'held');assert.equal((await command(mf,{op:'inspect'})).counts.proposals,0);
 const missing=entries(p);delete missing[0].expiration;assert.equal((await init(mf,missing)).reason,'missing_legacy_key_expiry');
 assert.equal((await command(mf,{op:'inspect'})).counts.proposals,0);
 assert.equal((await init(mf,entries(p,Math.floor(Date.now()/1000)-10))).status,'imported');
 assert.equal((await command(mf,{op:'submit',proposal:candidate()})).status,'expired_history_held');
}));
for(const n of [10,100,1000])test('DO-5 '+n+' concurrent candidate submissions and approval button replays',()=>use(async mf=>{
 await init(mf);const p=candidate(),t=performance.now(),a=await Promise.all(Array.from({length:n},()=>command(mf,{op:'submit',proposal:p})));
 const won=a.filter(x=>x.status==='reserved');assert.equal(won.length,1,JSON.stringify(a.slice(0,3)));assert.ok(a.every(x=>['reserved','effect_in_flight'].includes(x.status)));const submitMs=performance.now()-t;
 await settle(mf,won[0].effect);const payload=await signedPayload(won[0].id,'approve',{APPROVAL_SIGNING_SECRET:secret}),t2=performance.now();
 const b=await Promise.all(Array.from({length:n},()=>command(mf,{op:'action',payload})));
 assert.equal(b.filter(x=>x.status==='reserved').length,1);assert.ok(b.every(x=>['reserved','stale_or_terminal'].includes(x.status)));
 const approved=b.find(x=>x.status==='reserved');await settle(mf,approved.effect);
 const r=await command(mf,{op:'inspect',id:won[0].id});assert.equal(r.counts.proposals,1);assert.equal(r.counts.outbox,2);
 const all=[...a,...b];measurements.push({n,requests:all.length,submitMs:Math.round(submitMs),approveMs:Math.round(performance.now()-t2),rowsRead:all.reduce((s,x)=>s+x.sqlRows.read,0),rowsWritten:all.reduce((s,x)=>s+x.sqlRows.written,0),proposalReservations:won.length,dispatchReservations:1});
}));
test('DO-5 competing approve and reject never both commit',()=>use(async mf=>{
 await init(mf);const a=await command(mf,{op:'submit',proposal:candidate()});await settle(mf,a.effect);
 const rs=await Promise.all(Array.from({length:100},(_,i)=>button(mf,a.id,i%2?'reject':'approve')));
 assert.equal(rs.filter(x=>['rejected','reserved'].includes(x.status)).length,1);
 const row=await command(mf,{op:'inspect',id:a.id});assert.ok(['rejected','dispatching'].includes(row.proposal.state));
 assert.equal(row.effects.filter(e=>e.kind==='github').length,row.proposal.state==='dispatching'?1:0);
}));
test('DO-6 injected transaction rollback leaves no proposal or outbox, next attempt succeeds',()=>use(async mf=>{
 await init(mf);const p=candidate();assert.equal((await command(mf,{op:'submit',proposal:p,injectRollback:true})).reason,'injected_transaction_rollback');
 const x=await command(mf,{op:'inspect'});assert.equal(x.counts.proposals,0);assert.equal(x.counts.outbox,0);
 const a=await command(mf,{op:'submit',proposal:p});await settle(mf,a.effect);
 const payload=await signedPayload(a.id,'approve',{APPROVAL_SIGNING_SECRET:secret});assert.equal((await command(mf,{op:'action',payload,injectRollback:true})).status,'held');
 const r=await command(mf,{op:'inspect',id:a.id});assert.equal(r.proposal.state,'pending');assert.equal(r.counts.outbox,1);assert.equal((await button(mf,a.id,'approve')).status,'reserved');
}));
test('DO-6 real Miniflare disposal and reopen from persisted SQLite after lost external receipt',async()=>{
 const p=join(root,'restart');let mf=await launch(p);
 try{
  await init(mf);const a=await command(mf,{op:'submit',proposal:candidate()});const claim=await command(mf,{op:'claim',id:a.effect});assert.equal(claim.status,'claimed');await mf.dispose();mf=null;
  mf=await launch(p);const r=await command(mf,{op:'inspect',id:a.id});assert.equal(r.effects[0].status,'claimed');
  assert.equal((await command(mf,{op:'claim',id:a.effect})).status,'claim_blocked');
  assert.equal((await button(mf,a.id,'approve')).status,'delivery_unconfirmed');
  assert.equal((await command(mf,{op:'settle',id:a.effect,token:claim.token,outcome:'uncertain'})).status,'uncertain');
  assert.equal((await command(mf,{op:'submit',proposal:candidate()})).status,'effect_in_flight');
 }finally{if(mf)await mf.dispose()}
});
test('DO-6 GitHub unknown effect persists and refuses any repeat dispatch',()=>use(async mf=>{
 await init(mf);const a=await command(mf,{op:'submit',proposal:candidate()});await settle(mf,a.effect);
 const b=await button(mf,a.id,'approve');await settle(mf,b.effect,'uncertain');assert.equal((await button(mf,a.id,'approve')).status,'stale_or_terminal');assert.equal((await command(mf,{op:'claim',id:b.effect})).status,'claim_blocked');
}));
test('DO-7 shadow decision comparison against actual existing evidence policy, no outbound effect',async()=>{
 for(const state of ['rejected','approved','dispatching','held','pending'])await use(async mf=>{
  const p=legacy(state),n=candidate();await init(mf,entries(p));
  const expected=revisionDecision(p,n);const before=await command(mf,{op:'inspect'});const preview=await command(mf,{op:'preview',proposal:n});assert.equal(preview.status,expected);assert.equal(preview.readOnly,true);assert.equal(preview.sqlRows.written,0);assert.deepEqual((await command(mf,{op:'inspect'})).counts,before.counts);const got=await command(mf,{op:'submit',proposal:n});
  assert.equal(got.status,['new','replace'].includes(expected)?'reserved':expected);
  assert.equal(got.productionNotifications,false);assert.equal(got.productionDispatch,false);
 });
});
test('DO-8 persistent safe stop blocks submit, approval, resend, claim and reimport; in-flight acknowledgement still recorded',()=>use(async mf=>{
 await init(mf);const a=await command(mf,{op:'submit',proposal:candidate()});const c=await command(mf,{op:'claim',id:a.effect});
 assert.equal((await command(mf,{op:'pause'})).status,'paused');
 for(const b of [{op:'submit',proposal:candidate()},{op:'claim',id:a.effect},{op:'resend',id:a.id}])assert.equal((await command(mf,b)).status,'safe_stopped');
 assert.equal((await button(mf,a.id,'approve')).status,'safe_stopped');
 assert.equal((await command(mf,{op:'settle',id:a.effect,token:c.token,outcome:'accepted',receipt:'mock:reconcile'})).status,'accepted');
 assert.equal((await init(mf)).reason,'already_initialized');assert.equal((await command(mf,{op:'inspect'})).unsafeDowngradeToV1,true);
}));
test('DO-9 measured SQLite row counters and explicit free-tier scenario, not production billing',async()=>{
 assert.deepEqual(measurements.map(x=>x.n),[10,100,1000]);
 for(const m of measurements)assert.ok(Number.isFinite(m.rowsRead)&&m.rowsRead>0&&Number.isFinite(m.rowsWritten)&&m.rowsWritten>0);
 const dailyRequests=144*30+180,readPerRequest=Math.max(...measurements.map(m=>m.rowsRead/m.requests)),writePerRequest=10;
 const estimate={requests:dailyRequests,rowsRead:Math.ceil(dailyRequests*Math.max(50,readPerRequest)),rowsWritten:dailyRequests*writePerRequest,durationGBs:dailyRequests*2*0.128,storageBytes:5*1024*1024};
 const limits={requests:100000,rowsRead:5000000,rowsWritten:100000,durationGBs:13000,storageBytes:5*1000*1000*1000};
 assert.ok(Object.keys(limits).every(k=>estimate[k]<limits[k]));
 const report={event:'league_do_pilot_measurement',...flags,localRuntime:'Miniflare/workerd SQLite',measurements,estimate,limits,assumptions:{cronPerDay:144,requestsPerCron:30,otherRequests:180,secondsPerRequest:2,writeRowsBudgetPerRequest:10,storageBudgetBytes:estimate.storageBytes},actualCloudBillingMeasured:false,distributedCloudVerified:false};
 console.log(JSON.stringify(report));
 if(process.env.DO_PILOT_REPORT)await writeFile(process.env.DO_PILOT_REPORT,JSON.stringify(report,null,2)+'\n');
});
test.after(async()=>{await rm(root,{recursive:true,force:true})});


test('D-3 recorded correction never bypasses confirmation in isolated atomic coordinator under 100 concurrent callbacks',()=>use(async mf=>{
 await init(mf);
 const p={...candidate(),sourceId:'670',finalResultSourceId:'670',finalResultAuthority:true,finalResultSelfConsistent:true,recordedResult:{fixtureId:'local-fixture',homeScore:1,awayScore:0,forfeit:false,scorersHome:'OLD',scorersAway:'없음'}};
 p.matchKey=p.matchKey.replace(/^league:/,'correction:');
 assert.equal(approvalAllowed(p),true);
 const a=await command(mf,{op:'submit',proposal:p});assert.equal(a.status,'reserved');await settle(mf,a.effect);
 const replies=await Promise.all(Array.from({length:100},(_,i)=>button(mf,a.id,i%2?'approve':'confirm')));
 assert.ok(replies.every(r=>r.status==='correction_revalidation_not_supported'));
 const state=await command(mf,{op:'inspect',id:a.id});
 assert.equal(state.proposal.state,'pending');assert.equal(state.effects.filter(e=>e.kind==='github').length,0);
}));

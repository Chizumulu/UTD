import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {indexFixtures} from './strict-match.mjs';
import {runIntegratedPreview,filterCupItems,initialPreviewState} from './integrated-preview.mjs';
import {probeMmbelwaPreview,summarizeCupEvidence} from './worker-preview-probe.mjs';
import {monitorCron,KEY,assess} from '../health-monitor/health.mjs';
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
const liveSource=readFileSync('data.js','utf8'),source=unplayedMmbelwaSource(liveSource,{historicalDraw:true}),cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup');
const chi='mmbelwa-r1-14',early=Date.parse('2026-12-05T10:00:00Z'),late=Date.parse('2026-12-05T16:00:00Z');
const own='Chizumulu United FC',other='Chintheche United FC';
const edit=(src,id,values)=>{
 const start=src.indexOf('"id":"'+id+'"')-1,end=src.indexOf('}',start)+1;
 assert.equal(src[start],'{');return src.slice(0,start)+JSON.stringify({...JSON.parse(src.slice(start,end)),...values})+src.slice(end);
};
const scheduled=edit(source,chi,{date:'2026-12-05',time:'15:00'});
const item=(extra={},raw='cup-result')=>({rawUpdateId:raw,sourceTimestamp:'2026-12-05T15:00:00Z',latestObservation:{text:"NRFA M'mbelwa Cup"},structured:{competition:{code:'mmbelwa_cup'},matches:[{homeTeam:own,awayTeam:other,roundText:'Round 1',dateText:'2026-12-05',status:'finished',homeScore:2,awayScore:0,events:[{type:'goal',team:own,minuteText:'12',players:[{name:'TK',role:'scorer',number:22}]},{type:'goal',team:own,minuteText:'45',players:[{name:'TEEKAY',role:'scorer',number:22}]}],...extra}]}});
const apply=(src,t)=>t.patches.reduce((s,p)=>edit(s,p.fixtureId,p.changes),src);
const run=(src,items,options)=>runIntegratedPreview(src,items,options);
const flags={MMBELWA_PREVIEW_ENABLED:'true'};
const sha='a'.repeat(40);
const runRow={id:123,head_branch:'main',conclusion:'success',event:'schedule',head_sha:sha,updated_at:new Date(late-60000).toISOString()};
const artifact={name:'mmbelwa-preview-state',expired:false,workflow_run:{head_sha:sha}};
const json=x=>Response.json(x);
const makeFetch=({api={items:[item()]},runs=[runRow],artifacts=[artifact],failApi=false}={})=>{
 const calls=[];
 const fetcher=async(url,opts)=>{
  calls.push({url,method:opts.method});
  if(url.includes('api.chizumulu.net')){
   if(failApi===true||failApi==='once'&&calls.filter(c=>c.url.includes('api.chizumulu.net')).length===1)return new Response('',{status:503});
   return json(api);
  }
  if(url.includes('/workflows/'))return json({workflow_runs:runs});
  if(url.includes('/artifacts?'))return json({artifacts});
  throw Error('unexpected URL');
 };
 return {calls,fetcher};
};
test('disabled Worker probe is silent and performs zero I/O; unsafe flags block all requests',async()=>{
 const f=makeFetch(),logs=[];
 for(const env of [{},{MMBELWA_PREVIEW_ENABLED:'TRUE'}])assert.equal((await probeMmbelwaPreview(env,{...f,now:late,log:x=>logs.push(x)})).reason,'disabled');
 assert.equal(f.calls.length,0);assert.equal(logs.length,0);
 for(const k of ['MMBELWA_WRITE_ENABLED','MMBELWA_DISPATCH_ENABLED']){
  const r=await probeMmbelwaPreview({...flags,[k]:'true'},{...f,now:late,log:x=>logs.push(x)});
  assert.equal(r.ok,false);assert.equal(r.reason,'unsafe_flag_blocked');
 }
 assert.equal(f.calls.length,0);
});
test('shared strict competition gate excludes league, FA, unknown and mixed-post rows without reindexing source evidence',()=>{
 const foreign=item({competitionCode:'nrfa_league_one'},'league');
 const fa=item({competitionCode:'presidential_fa_cup'},'fa');
 const unknown=item({competitionCode:'unknown'},'unknown');
 const mixed=item();mixed.structured.matches.unshift(foreign.structured.matches[0]);
 const input=[mixed,foreign,fa,unknown];
 const scope=filterCupItems(input);
 assert.equal(scope.accepted,1);assert.equal(scope.excluded,4);
 assert.equal(scope.filtered.length,1);assert.equal(scope.filtered[0].structured.matches.length,2);
 assert.deepEqual(summarizeCupEvidence(input),{items:4,matches:5,candidates:1,excluded:4});
 const p=run(scheduled,input,{bootstrap:true,now:late});
 assert.equal(p.report.resultDecision,'candidate');
 assert.equal(p.report.accepted,1);assert.equal(p.report.excluded,4);
 assert.equal(p.report.transaction.patches.find(x=>x.fixtureId===chi).changes.awayScore,2);
});
test('Worker probes API and recent successful trusted preview artifact using GET only; sanitized logs',async()=>{
 const f=makeFetch(),logs=[];
 const r=await probeMmbelwaPreview(flags,{...f,now:late,log:x=>logs.push(JSON.parse(x))});
 assert.equal(r.ok,true);assert.equal(r.runId,123);assert.equal(r.candidates,1);assert.equal(r.writeAllowed,false);assert.equal(r.dispatchAllowed,false);
 assert.equal(f.calls.length,3);assert.ok(f.calls.every(x=>x.method==='GET'));
 assert.deepEqual(logs.map(x=>x.event),['mmbelwa_preview_probe_started','mmbelwa_preview_probe_completed']);
 assert.ok(!JSON.stringify(logs).includes(own));
});
test('Worker retries transient GET failure once, rejects bad API and stale or missing preview artifact',async()=>{
 for(const [opts,ok] of [[{failApi:'once'},true],[{failApi:true},false],[{api:{items:null}},false],[{runs:[{...runRow,updated_at:new Date(late-41*60000).toISOString()}]},false],[{artifacts:[{...artifact,expired:true}]},false],[{artifacts:[{...artifact,workflow_run:{head_sha:'b'.repeat(40)}}]},false]]){
  const f=makeFetch(opts),r=await probeMmbelwaPreview(flags,{...f,now:late,log:()=>{}});
  assert.equal(r.ok,ok);assert.ok(f.calls.filter(x=>x.url.includes('api.chizumulu.net')).length<=2);
 }
});
test('health monitor isolates probe errors from league and FA; existing health storage only, recovery clears failure count',async()=>{
 let saved=null,failed=true,league=0,fa=0;
 const env={APPROVALS:{get:async k=>{assert.equal(k,KEY);return saved;},put:async(k,v)=>{assert.equal(k,KEY);saved=JSON.parse(v);}}};
 const tasks=[{name:'league',enabled:true,run:async()=>{league++;}},{name:'cup',enabled:true,run:async()=>{fa++;}},{name:'mmbelwa_preview',enabled:true,run:()=>probeMmbelwaPreview(flags,{...makeFetch({failApi:failed}),now:late,log:()=>{}})}];
 for(let i=1;i<=3;i++){const r=await monitorCron(env,tasks,{now:()=>late+i});assert.equal(r.checks[2].consecutiveFailures,i);assert.equal(r.checks[0].status,'ok');assert.equal(r.checks[1].status,'ok');}
 assert.equal(assess(saved,late+3).status,'degraded');failed=false;
 const r=await monitorCron(env,tasks,{now:()=>late+4});assert.equal(r.checks[2].consecutiveFailures,0);assert.equal(assess(r,late+4).status,'ok');assert.equal(league,4);assert.equal(fa,4);
});
test('integrated pipeline initializes explicitly, produces result and advancement transaction, then suppresses replay across serialized scans',()=>{
 assert.throws(()=>run(scheduled,[item()],{now:late}),/state_required/);
 const a=run(scheduled,[item()],{bootstrap:true,now:late});
 assert.equal(a.report.resultDecision,'candidate');assert.equal(a.report.queueDecision,'validated_preview');assert.equal(a.report.transaction.patches.length,2);
 assert.equal(a.report.playerCandidates.length,0);assert.equal(a.report.alertCandidates.length,0);
 assert.equal(a.report.transaction.patches.find(p=>p.fixtureId==='mmbelwa-r2-6').changes.away,own);
 const state=JSON.parse(JSON.stringify(a.nextState)),before=JSON.stringify(state);
 const b=run(scheduled,[item()],{state,now:late+1000});
 assert.equal(b.report.resultDecision,'duplicate');assert.equal(b.nextState.ledger.records.length,1);assert.equal(b.nextState.sequence,2);assert.equal(JSON.stringify(state),before);
 assert.equal(b.report.queueDecision,'validated_preview');
 assert.equal(readFileSync('data.js','utf8'),liveSource);
});
test('stored target observation releases scorer preview only after score is confirmed; subsequent candidates deduplicated',()=>{
 const a=run(scheduled,[item()],{bootstrap:true,now:late});
 const committed=apply(scheduled,a.report.transaction);
 const b=run(committed,[item()],{state:a.nextState,now:late+1000});
 assert.equal(b.nextState.ledger.records[0].state,'observed_target');
 assert.equal(b.report.playerCandidates.length,1);
 assert.equal(b.report.playerCandidates[0].players[0].count,2);
 const c=run(committed,[item()],{state:b.nextState,now:late+2000});
 assert.equal(c.report.playerCandidates.length,0);
 assert.ok(c.report.playerHeld.some(h=>h.reason==='duplicate_player_candidate'));
 const altered=item({events:[{type:'goal',team:own,players:[{name:'Dickies Nyirenda',role:'scorer',count:2}]}]},'different');
 const d=run(committed,[altered],{state:c.nextState,now:late+3000});
 assert.equal(d.report.playerCandidates.length,0);assert.ok(d.report.playerHeld.some(h=>h.reason==='changed_player_candidate_requires_review'));
});
test('unverified deployment never advances alert baseline; verified snapshots generate one result candidate, never send',()=>{
 const a=run(scheduled,[],{bootstrap:true,now:early,publishedVerified:true});
 assert.equal(a.report.alertCandidates.length,0);
 const b=run(scheduled,[item()],{state:a.nextState,now:late});
 assert.equal(b.report.alertDecision,'published_commit_not_verified');
 assert.deepEqual(b.nextState.alertState,a.nextState.alertState);
 const committed=apply(scheduled,b.report.transaction);
 const c=run(committed,[item()],{state:b.nextState,now:late+1000,publishedVerified:true});
 assert.equal(c.report.alertCandidates.length,1);assert.equal(c.report.alertCandidates[0].kind,'result');assert.equal(c.report.alertCandidates[0].dispatchAllowed,false);
 const d=run(committed,[item()],{state:c.nextState,now:late+2000,publishedVerified:true});assert.equal(d.report.alertCandidates.length,0);
});
test('state checksum, season, repeated time, bootstrap with existing history and concurrent edits fail closed',()=>{
 const a=run(scheduled,[item()],{bootstrap:true,now:late});
 const corrupt=structuredClone(a.nextState);corrupt.sequence=99;
 assert.throws(()=>run(scheduled,[],{state:corrupt,now:late+1}),/state_invalid/);
 assert.throws(()=>run(scheduled,[],{state:initialPreviewState(2027),now:late+1}),/state_invalid/);
 assert.throws(()=>run(scheduled,[],{state:a.nextState,now:late}),/stale_observation/);
 assert.throws(()=>run(scheduled,[],{state:a.nextState,bootstrap:true,now:late+1}),/bootstrap_with_existing_state/);
 const b=run(scheduled+'\n// concurrent change',[],{state:a.nextState,now:late+1000});
 assert.equal(b.nextState.ledger.records[0].state,'conflict');
 assert.equal(b.report.playerCandidates.length,0);
});
test('stored live and administrative scores cannot resolve downstream teams',()=>{
 for(const extra of [{status:'live'},{resultType:'awarded'},{status:'cancelled',resultType:'regular'},{canceled:true}]){
  const c=structuredClone(cup),f=c.rounds.flatMap(r=>r.matches).find(f=>f.id===chi);
  Object.assign(f,{homeScore:0,awayScore:2,...extra});
  const rows=indexFixtures(c);assert.equal(rows.find(r=>r.id===chi).winner,null);assert.equal(rows.find(r=>r.id==='mmbelwa-r2-6').awayId,null);
 }
});
test('workflow and Worker wiring default off, isolated read-only state queue, no production writer or deployment command',()=>{
 const y=readFileSync('.github/workflows/mmbelwa-preview.yml','utf8'),w=readFileSync('automation/scorer-approval/worker.js','utf8'),p=readFileSync('automation/mmbelwa-sync/worker-preview-probe.mjs','utf8');
 assert.ok(y.includes("vars.MMBELWA_PREVIEW_ENABLED == 'true'"));
 assert.ok(y.includes('contents: read')&&y.includes('actions: read'));
 assert.ok(y.includes('group: mmbelwa-preview-state-main\n  queue: max'));
 assert.ok(y.includes('persist-credentials: false')&&y.includes('retention-days: 30'));
 assert.ok(y.includes('gh run download')&&y.includes('test "$MMBELWA_BOOTSTRAP" = true'));
 assert.ok(!/git push|wrangler deploy|repository_dispatch|contents: write/.test(y));
 assert.ok(w.includes('if (env.MMBELWA_PREVIEW_ENABLED === "true") tasks.push({name:"mmbelwa_preview"'));
 assert.ok(!/node:|\.put\(|method:'POST'/.test(p));
});

test('foreign-only duplicate raw source ID cannot authorize a cup result after prefiltering',()=>{
 const foreign=item({competitionCode:'nrfa_league_one'});
 const p=run(scheduled,[item(),foreign],{bootstrap:true,now:late});
 assert.notEqual(p.report.resultDecision,'candidate');
 assert.equal(p.report.transaction,null);
});

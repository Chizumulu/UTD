import test from 'node:test';
import assert from 'node:assert/strict';
import {readSiteFile} from './site-source.mjs';
import {fingerprint,snapshot} from './engine.mjs';
import {renderArticle} from './article.mjs';
import {articleUnits,repairPrompt,auditPrompt,applyNativeEdits,compareNativeCopies,localNativeIssues,NATIVE_POLICY,NATIVE_VERSION,nativeDraftPrompt,nativePlan,nativeQuality,verifyNativeAudit} from './native-copy.mjs';
import {fitRepairPrompt,improveNativeArticles,rankNativeRoutes,restoreMissingRepairBoundary,restorePublicationTask,nativeApproved,nativeBenchmarkDigest,nativeRewritePlan,RELIABILITY_VERSION,runNativeSuite,compareGeminiAudits,rewriteSummary,runNativeBenchmark} from './native-runner.mjs';
import {models,providerConfig,reserveUnits} from './hybrid-providers.mjs';
import {benchmarkCases,maintainHybridRevisions} from './hybrid-runner.mjs';
import {emptyCheckpoint,pendingPublication,reservePublication,stageFeed,validateCheckpoint} from './publication.mjs';
import {CheckpointConflict} from './git-checkpoint.mjs';
import {validatePublicFeed} from '../../chiteko-public-feed.js';

const at='2026-12-02T09:30:00.000Z', now=Date.parse(at), source=readSiteFile();
const snap=snapshot(source,{observedAt:at});
const fixture=snap.facts.find(f=>f.club&&f.competition==='league'&&f.result?.kind==='score'&&f.result.winner&&f.date>='2026-11-01');
assert.ok(fixture);
const base=renderArticle({id:fixture.id,type:'result',fact:fixture,level:'high',points:95}).article;
const registered={id:fixture.id,sourceFactId:fixture.id,status:'active',article:base,sourceFact:fixture,
  publishedAt:at,updatedAt:at,visibleSince:at,history:[],phases:['result']};
const plan=nativePlan(registered,snap);
const {teams,winner,scoreHomeAway}=plan.facts.find(f=>f.kind==='fixture').data;
const [home,away]=teams;
const native={
  title:winner+'의 리그 맞대결 승리',
  subtitle:home+'와 '+away+'의 등록 경기 결과',
  paragraphs:[
    home+'와 '+away+'의 맞대결에서 홈팀 기준 '+scoreHomeAway.join('-')+'이 기록됐다. 승자는 '+winner+'였다.',
    '이번 결과가 반영된 대회는 NRFA 리그 원이다. 이 기록은 두 팀의 대회 맞대결 결과로 남는다.'
  ]
};
assert.equal(nativeQuality(native,plan).reason,'under-length');
const longParagraphs=[
  '등록된 경기 결과에서 가장 먼저 살필 대목은 두 팀의 득점과 승패다. 같은 경기라도 어느 팀을 먼저 읽느냐에 따라 스코어 표기는 뒤집힌다. 이 기사에서는 대진표에 맞춰 홈팀과 원정팀의 순서를 따른다.',
  '승패는 이 경기에서 두 팀이 기록한 점수의 차이로 읽을 수 있다. 경기 결과표는 그 차이까지 보여 주지만, 네모 칸에 적힌 숫자로 경기의 세부 진행이나 경기장 안의 장면을 모두 설명할 수는 없다.',
  '팀 이름은 다른 대진에 붙은 기록과 혼동하지 않도록 여기서는 등록된 이름을 사용했다. 결과표의 홈과 원정 구분은 해당 팀이 얻거나 내준 골을 비교할 때 기준이 된다. 이 기준을 따른 결과가 첫 문단의 스코어다.',
  '경기 결과를 리그 성적으로 읽을 때에는 우선 이 경기가 속한 대회를 확인해야 한다. 두 팀은 리그 원에서 맞붙었다. 다음 일정이나 다른 대회 성적을 놓고 이 대결의 기록을 다르게 해석할 근거는 없다.',
  '공식 스코어는 결과 해석의 출발점이다. 이 기록에서 확인할 수 있는 것은 두 팀에 각각 등록된 골과 승패다. 그 차이는 이 경기의 결과에 대한 정보이고, 다른 대진의 결과까지 설명하는 자료는 아니다.',
  '이 대결의 기록을 볼 때는 상대가 누구인지도 중요하다. 대진표에는 홈과 원정의 팀 이름이 각각 붙어 있다. 어느 쪽에 어떤 수치가 붙었는지 구분해야 이 경기 결과를 그대로 읽을 수 있다.',
  '개별 경기 결과와 대회 전체의 순위는 서로 다른 기록이다. 이번 경기에서 누가 이겼는지는 경기 결과표에서 확인된다. 경기 하나의 점수에서 대회의 마지막 순위까지 단정할 수는 없다.',
  '같은 리그의 다른 대결과 함께 볼 때에도 이 경기의 공식 결과는 바뀌지 않는다. 홈팀과 원정팀의 순서를 기사 앞부분과 같은 기준으로 맞추면 대진별 스코어를 직접 비교할 수 있다.',
  '이번 대결은 리그 원에 남는 개별 경기 결과다. 등록된 팀과 스코어가 그 기록을 구별한다. 경기 중 세부 장면이나 다음 대진은 각각의 기록이 확인될 때 별도로 살펴볼 사안이다.'
];
native.paragraphs.push(...longParagraphs);
assert.ok(!nativeQuality(native,plan).reason);
const env={
  GROQ_API_KEY:'mock-groq',CLOUDFLARE_AI_TOKEN:'mock-cloudflare',CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),GEMINI_API_KEY:'mock-gemini',
  CHITEKO_EDITORIAL_FREE_LIMITS:JSON.stringify(Object.fromEntries(Object.entries(models).map(([id,model])=>[id,
    {model,free:true,exclusive:true,expiresAt:'2026-12-20T00:00:00Z',rpm:30,rpd:1000,tpm:id.startsWith('gemini')?250000:8000,tpd:200000,neurons:10000}])))
};
const config=providerConfig(env,now);
const ok=draft=>({status:'ok',draft,tokens:80});
function audit(copy=native,hold=[]){
  return {units:articleUnits(copy).map(u=>({id:u.id,status:hold.includes(u.id)?'reject':'supported',
    refs:/NRFA|대회/.test(u.text)?['E1','E2']:['E2','E1']})),missing:[]};
}
function setup(){
  const initial=emptyCheckpoint();
  initial.sourceCommit='a'.repeat(40);
  initial.sequence=1;
  initial.ledger={...initial.ledger,revision:1,updatedAt:at,snapshot:snap,articles:[structuredClone(registered)]};
  initial.firstPublished={[registered.id]:at};
  let current={head:'initial',state:initial};
  const store={
    read:async()=>structuredClone(current),
    commit:async(state,{expectedHead,expectedSequence})=>{
      if(expectedHead!==current.head||expectedSequence!==current.state.sequence)throw new CheckpointConflict();
      assert.equal(state.sequence,expectedSequence+1);
      validateCheckpoint(state);
      current={head:String(state.sequence),state:structuredClone(state)};
      return structuredClone(current);
    }
  };
  const next={...structuredClone(initial),stage:{generatedAt:at}};
  return {initial,store,next};
}
const modelPromptPhase=prompt=>{
  const data=JSON.parse(prompt.data);
  return data.issues?'repair':data.units?'audit':'draft';
};
test('publishes the exact native title, subtitle and paragraphs through the feed reservation',async()=>{
  const {store,next}=setup(), calls=[];
  const before=await store.read();
  const old=await improveNativeArticles({old:before,next,store,config,clock:()=>now,generate:async(provider,prompt)=>{
    const phase=modelPromptPhase(prompt);
    calls.push([provider.id,phase]);
    assert.equal((await store.read()).state.hybridEditorial.usage.length,calls.length);
    return phase==='draft'?ok(native):ok(audit());
  }});
  assert.deepEqual(calls,[['groq','draft'],['gemini-lite','audit']]);
  const entry=next.ledger.articles[0];
  assert.deepEqual(entry.article.ko,native);
  assert.notEqual(entry.article.ko.title,base.ko.title);
  assert.equal(entry.publishedAt,registered.publishedAt);
  assert.equal(entry.hybrid.edition,NATIVE_VERSION);
  assert.deepEqual(entry.history[0].article.ko,base.ko);
  assert.equal(entry.hybrid.retention.sentencePreservation,1);
  next.sequence=old.state.sequence+1;
  const prepared=stageFeed(next,{acceptedAt:at,teams:source.leagueData});
  const reserved=reservePublication(prepared);
  const feed=validatePublicFeed(JSON.parse(pendingPublication(reserved).body));
  assert.deepEqual(feed.archive[0].ko,native);
  assert.equal(feed.archive[0].id,registered.id);
  assert.equal(feed.archive[0].firstPublishedAt,at);
  assert.equal('audit' in feed.archive[0],false);
  assert.equal(fingerprint(feed.archive[0].ko),entry.hybrid.output);
  maintainHybridRevisions(next.ledger,at,{rollback:true});
  assert.deepEqual(entry.article.ko,base.ko);
});
test('cross-checks wrong numeric claims even when the independent verifier approves',()=>{
  const unsupported={...native,paragraphs:[native.paragraphs[0].replace(scoreHomeAway.join('-'),'99-98'),native.paragraphs[1]]};
  const result=verifyNativeAudit(unsupported,plan,audit(unsupported));
  assert.equal(result.status,'rejected');
  assert.equal(result.issues[0].reason,'deterministic-conflict');
  const switched={...native,paragraphs:[native.paragraphs[0].replace(scoreHomeAway.join('-'),[...scoreHomeAway].reverse().join('-')),native.paragraphs[1]]};
  assert.equal(verifyNativeAudit(switched,plan,audit(switched)).status,'rejected');
  const wrongWinner={...native,paragraphs:[native.paragraphs[0].replace('승자는 '+winner+'였다.','승자는 '+teams.find(t=>t!==winner)+'였다.'),native.paragraphs[1]]};
  assert.equal(verifyNativeAudit(wrongWinner,plan,audit(wrongWinner)).status,'rejected');
  const malformed=audit();malformed.units.pop();
  assert.equal(verifyNativeAudit(native,plan,malformed).status,'invalid-audit');
  assert.equal(nativeQuality({...native,title:'{{F1}}'},plan).reason,'invalid-article');
  assert.equal(nativeQuality({...native,subtitle:'<script>alert(1)</script>'},plan).reason,'invalid-article');
});
test('corrects only the rejected sentence and independently rechecks the complete revised article',async()=>{
  const {store,next}=setup(), calls=[];
  const wrong={...native,paragraphs:[native.paragraphs[0].replace(scoreHomeAway.join('-'),'99-98'),...native.paragraphs.slice(1)]};
  const disputed='p0s0';
  const correct=articleUnits(native).find(u=>u.id===disputed).text;
  let ms=now;
  await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>ms,generate:async(provider,prompt)=>{
    const phase=modelPromptPhase(prompt);
    calls.push([provider.id,phase]);
    ms+=61000;
    if(phase==='draft')return ok(wrong);
    if(phase==='repair')return ok({edits:[{id:disputed,text:correct}]});
    return ok(calls.length===2?audit(wrong,[disputed]):audit(native));
  }});
  assert.deepEqual(calls,[['groq','draft'],['gemini-lite','audit'],['groq','repair'],['gemini-lite','audit']]);
  assert.deepEqual(next.ledger.articles[0].article.ko,native);
  const {retention,models}=next.ledger.articles[0].hybrid;
  assert.equal(retention.sentencePreservation,1);
  assert.equal(retention.paragraphPreservation,(native.paragraphs.length-1)/native.paragraphs.length);
  assert.notEqual(retention.draft,retention.final);
  assert.notEqual(models.editor,models.verifier);
  assert.notEqual(models.writer,models.verifier);
  assert.equal(applyNativeEdits(wrong,[{id:disputed}],{edits:[{id:'title',text:'허위 대회 우승'}]}),null);
  assert.equal(compareNativeCopies(wrong,native,[{id:disputed}]).preserved,retention.preserved);
});
test('keeps baseline after final rejected audit and does not call a writer as its own auditor',async()=>{
  const {store,next}=setup(), calls=[];
  let ms=now;
  await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>ms,generate:async(provider,prompt)=>{
    const phase=modelPromptPhase(prompt);
    calls.push([provider.id,phase]);
    ms+=61000;
    if(phase==='draft')return ok(native);
    if(phase==='repair')return ok({edits:[{id:'p0s0',text:articleUnits(native).find(u=>u.id==='p0s0').text.replace('기록됐다','집계됐다')}]});
    return ok(audit(native,[calls.length===2?'p0s0':'p0s1']));
  }});
  assert.deepEqual(next.ledger.articles[0].article.ko,base.ko);
  assert.equal(next.hybridEditorial.native.jobs[fixture.id].phase,'fallback');
  assert.equal(calls.length,4);
  assert.ok(calls.filter(c=>c[1]==='audit').every(c=>c[0]!=='groq'));
});
test('free quota can defer a recheck, resume without a repeated draft, and preserve the archive',async()=>{
  const {store,next,initial}=setup(),calls=[];
  const only={groq:config.groq,gemini:config.gemini};
  only.gemini={...only.gemini,limits:{...only.gemini.limits,tpm:Math.ceil((reserveUnits(only.gemini,auditPrompt(native,plan,{compactSchema:true}),0).input+1000)/0.8)}};
  const fixtureReservation={id:fingerprint('external free reservation'),provider:'gemini',at:now-10,pauseUntil:0,
    units:{input:5300,output:300,tokens:5600,neurons:50}};
  initial.hybridEditorial={version:1,usage:[fixtureReservation],jobs:{},benchmark:{}};
  const first=await improveNativeArticles({old:await store.read(),next,store,config:only,clock:()=>now,generate:async(p)=>{
    calls.push(p.id);return ok(native);
  }});
  assert.deepEqual(calls,['groq']);
  assert.equal(next.hybridEditorial.native.jobs[fixture.id].phase,'audit');
  const staged={...first.state,sequence:first.state.sequence+1,hybridEditorial:next.hybridEditorial};
  await store.commit(staged,{expectedHead:first.head,expectedSequence:first.state.sequence});
  await improveNativeArticles({old:await store.read(),next,store,config:only,clock:()=>now+61000,generate:async(p)=>{
    calls.push(p.id);return ok(audit());
  }});
  assert.deepEqual(calls,['groq','gemini']);
  assert.deepEqual(next.ledger.articles[0].article.ko,native);
  const rows=nativeRewritePlan(next.ledger);
  assert.equal(rows[0].status,'native-published');
  assert.equal(rewriteSummary(rows).nativePublished,1);
});
test('requires a native reviewed digest, current free credentials and independent writers',()=>{
  const task={edition:NATIVE_VERSION,policy:NATIVE_POLICY,reliability:RELIABILITY_VERSION,key:fingerprint('native review'),phase:'accepted',writer:'groq',verifier:'gemini',
    retention:{preserved:1,unchallenged:1,final:fingerprint(native)},models:{writer:models.groq,verifier:models.gemini},audit:audit()};
  const state={native:{benchmarks:Object.fromEntries(benchmarkCases.map(kind=>[kind,structuredClone(task)]))}};
  const approved={CHITEKO_EDITORIAL_NATIVE_ENABLED:'true',CHITEKO_EDITORIAL_NATIVE_REVIEW:nativeBenchmarkDigest(state)};
  assert.equal(nativeApproved(approved,state,config),true);
  assert.equal(nativeApproved(approved,state,{groq:config.groq}),false);
  state.native.benchmarks.preview.models.writer='retired-model';
  assert.equal(nativeBenchmarkDigest(state),null);
  state.native.benchmarks.preview.models.writer=models.groq;
  state.native.benchmarks.preview.verifier='groq';
  assert.equal(nativeApproved(approved,state,config),false);
});
test('benchmark stores the native copy and audit in the private state only',async()=>{
  const {store}=setup();
  const before=await store.read();
  const missing=await runNativeBenchmark({old:before,store,kind:'result',config:{groq:config.groq}});
  assert.equal(missing.status,'benchmark-needs-independent-providers');
  const run=await runNativeBenchmark({old:before,store,kind:'result',config,clock:()=>now,
    generate:async(_provider,prompt)=>ok(modelPromptPhase(prompt)==='draft'?native:audit())});
  assert.equal(run.status,'benchmark-accepted');
  const updated=await store.read();
  assert.deepEqual(updated.state.ledger,before.state.ledger);
  const record=updated.state.hybridEditorial.native.benchmarks.result;
  assert.deepEqual(record.original,native);
  assert.equal(record.audit.units.length,articleUnits(native).length);
  assert.equal(record.retention.final,fingerprint(native));
});

test('an exhausted benchmark does not reopen on a timer with the same version and evidence',async()=>{
  const {store}=setup();
  const isolated={groq:config.groq,gemini:config.gemini};
  const failed=await runNativeBenchmark({old:await store.read(),store,kind:'result',config:isolated,clock:()=>now,
    generate:async()=>({status:'invalid-request'})});
  assert.equal(failed.status,'benchmark-fallback');
  const pinned=(await store.read()).state.hybridEditorial.native.benchmarks.result;
  for(const later of [now+500,now+70000]){
    const outcome=await runNativeBenchmark({old:await store.read(),store,kind:'result',config:isolated,clock:()=>later,
      generate:async()=>assert.fail('sent request for terminal case')});
    assert.equal(outcome.status,'benchmark-fallback');
  }
  assert.deepEqual((await store.read()).state.hybridEditorial.native.benchmarks.result,pinned);
});

test('requires the forfeited score and both clubs, recognizes named competition, and rejects made-up match details',()=>{
  const primary={kind:'forfeit',round:'round20',teams:['치주물루 유나이티드 FC','루베 마스터즈 FC'],scoreHomeAway:[3,0],winner:'치주물루 유나이티드 FC',date:'2026-12-01'};
  const facts=[
    {id:'E1',kind:'story',required:true,data:{competition:'NRFA 리그 원'}},
    {id:'E2',kind:'fixture',required:true,data:primary},
    {id:'E3',kind:'head-to-head',required:false,data:[{...primary,kind:'score',round:'round4',date:'2026-08-02',scoreHomeAway:[0,0]}]},
    {id:'E4',kind:'promotion-model',required:false,data:{club:'치주물루 유나이티드',probabilityPercent:2.9,favourableScenarioAdditionalPoints:10}}
  ];
  const clean={title:'NRFA 리그 원 치주물루, 루베전 몰수승',subtitle:'',
    paragraphs:['치주물루 유나이티드는 루베 마스터즈를 상대로 3-0 몰수승을 기록했다.',
    '두 팀은 2026년 8월 2일 열린 맞대결에서 0-0으로 비겼다. 당시 경기는 득점 없이 진행됐으나, 이번 20라운드에서는 몰수 승리로 결과가 갈렸다.',
    '남은 일정을 반영한 모형에서 치주물루의 승격 확률은 2.9%였다. 다른 팀 결과가 맞물린 경우 추가 승점 10점으로 승격하는 조합이 나왔다.']};
  const review=copy=>({missing:['E1'],units:articleUnits(copy).map(u=>({id:u.id,status:'supported',
    refs:u.id.startsWith('p1')?['E2','E3']:u.id.startsWith('p2')?['E4']:['E2']}))});
  assert.equal(verifyNativeAudit(clean,{facts},review(clean)).status,'accepted');
  for(const [phrase,expected] of [
    ['루베의 기권으로 3-0 몰수승을 거뒀다.','unsupported-forfeit-detail'],
    ['이번 경기는 실제 필드 플레이가 이루어지지 않았다.','unsupported-forfeit-detail'],
    ['경기가 예정 시각에 진행됐다.','unsupported-forfeit-detail'],
    ['15:00 CAT 기준 결과가 확정됐다.','untranslated-term']
  ]){
    const copy={...clean,paragraphs:[clean.paragraphs[0]+' '+phrase,...clean.paragraphs.slice(1)]};
    const result=verifyNativeAudit(copy,{facts},review(copy));
    assert.ok(result.issues?.some(i=>i.reason===expected||i.reasons?.includes(expected)),phrase);
  }
  const incorrectContrast={...clean,paragraphs:[clean.paragraphs[0],
    '당시 경기는 0-0으로 끝났으나, 이번 경기는 실제로 진행되지 않았다.',clean.paragraphs[2]]};
  assert.ok(verifyNativeAudit(incorrectContrast,{facts},review(incorrectContrast)).issues.some(i=>i.reason==='unsupported-forfeit-detail'));
  const mistakenMargin={...clean,paragraphs:[...clean.paragraphs.slice(0,2),'모형에서 10점의 유리한 점수 차이가 나오는 상황이다.']};
  assert.ok(verifyNativeAudit(mistakenMargin,{facts},review(mistakenMargin)).issues.some(i=>i.reason==='model-points-as-score-margin'));
  const incomplete={...clean,paragraphs:['치주물루 유나이티드는 루베 마스터즈에 몰수승을 거뒀다.',...clean.paragraphs.slice(1)]};
  assert.ok(verifyNativeAudit(incomplete,{facts},review(incomplete)).issues.some(i=>i.refs?.includes('E2')));
  const guaranteed={...clean,paragraphs:[...clean.paragraphs.slice(0,2),'모형에서 추가 승점 10점이면 승격이 보장된다.']};
  assert.ok(verifyNativeAudit(guaranteed,{facts},review(guaranteed)).issues.some(i=>i.reason==='unqualified-model-claim'));
});

test('resumes an unavailable verifier after its recorded cooldown without redrafting',async()=>{
  const {store}=setup(),calls=[];
  const providers={groq:config.groq,gemini:config.gemini};
  async function run(ms){
    return runNativeBenchmark({old:await store.read(),store,kind:'result',config:providers,
      clock:()=>ms,generate:async(provider,prompt)=>{
        calls.push([provider.id,modelPromptPhase(prompt)]);
        if(provider.id==='groq')return ok(native);
        if(ms===now)return {status:'unavailable',pauseMs:180000};
        return ok(audit());
      }});
  }
  assert.equal((await run(now)).status,'benchmark-audit');
  assert.equal((await run(now+120000)).status,'benchmark-audit');
  assert.equal((await run(now+180001)).status,'benchmark-accepted');
  assert.deepEqual(calls,[['groq','draft'],['gemini','audit'],['gemini','audit']]);
});

test('keyed audit format requires every original unit and the same evidence rules',()=>{
  const prompt=auditPrompt(native,plan,{keyed:true});
  const expected=articleUnits(native).map(u=>u.id);
  assert.deepEqual(prompt.schema.properties.units.required,expected);
  const {units,missing}=audit();
  const keyed={units:Object.fromEntries(units.map(({id,...row})=>[id,row])),missing};
  assert.equal(verifyNativeAudit(native,plan,keyed).status,'accepted');
  delete keyed.units[expected.at(-1)];
  assert.equal(verifyNativeAudit(native,plan,keyed).reason,'unit-coverage');
  keyed.units[expected.at(-1)]={status:'supported',refs:['E999']};
  assert.equal(verifyNativeAudit(native,plan,keyed).reason,'invalid-unit-evidence-ids');
});

test('outages defer without editing, then restart only the audit and honor the Gemini family boundary',async()=>{
  const {store}=setup();
  const providers={groq:config.groq,gemini:config.gemini,'gemini-lite':config['gemini-lite']};
  const first=await runNativeBenchmark({old:await store.read(),store,kind:'result',config:providers,clock:()=>now,
    generate:async(p,prompt)=>modelPromptPhase(prompt)==='draft'?ok(native):{status:'unavailable',retryAfterMs:600000}});
  assert.equal(first.status,'benchmark-audit');
  const record=(await store.read()).state.hybridEditorial.native.benchmarks.result;
  assert.deepEqual(record.original,native);
  assert.equal(record.revised,undefined);
  assert.equal(record.calls.find(c=>c.provider==='gemini').retryAt,now+600000);
  assert.equal((await runNativeBenchmark({old:await store.read(),store,kind:'result',config:{gemini:config.gemini,'gemini-lite':config['gemini-lite']}})).status,
    'benchmark-needs-independent-providers');
  const second=await runNativeBenchmark({old:await store.read(),store,kind:'result',config:providers,clock:()=>now+600001,
    generate:async(p,prompt)=>{assert.equal(modelPromptPhase(prompt),'audit');return ok(audit());}});
  assert.equal(second.status,'benchmark-accepted');
});

test('suite persists its cursor for Cron and model comparison cannot approve or rewrite a case',async()=>{
  const {store}=setup();
  const generate=async(_provider,prompt)=>ok(modelPromptPhase(prompt)==='draft'?native:audit());
  const first=await runNativeSuite({old:await store.read(),store,config,start:true,clock:()=>now,generate});
  assert.equal(first.status,'benchmark-suite-pending');
  assert.equal(first.outcomes.result.status,'benchmark-accepted');
  const pending=(await store.read()).state.hybridEditorial.native;
  assert.equal(pending.suite.round,1);
  const saved=structuredClone(pending.benchmarks.result);
  const shadow=await compareGeminiAudits({old:await store.read(),store,config,clock:()=>now+61000,generate});
  assert.equal(shadow.status,'benchmark-comparison-complete');
  assert.deepEqual(shadow.outcomes.gemini.verdict,shadow.outcomes['gemini-lite'].verdict);
  assert.deepEqual((await store.read()).state.hybridEditorial.native.benchmarks.result,saved);
  await runNativeSuite({old:await store.read(),store,config,clock:()=>now+600000,generate});
  assert.equal((await store.read()).state.hybridEditorial.native.suite.round,2);
});


test('suite automatic routes share durable cooldown, deduplication and checkpoint CAS',async()=>{
  const {store}=setup();
  let ms=now,calls=0;
  const generate=async(_provider,prompt)=>{
    calls++;
    const saved=(await store.read()).state.hybridEditorial.native.suite;
    assert.equal(saved.lastRoundStartedAt,ms);
    assert.ok(saved.round>=1);
    return ok(modelPromptPhase(prompt)==='draft'?native:audit());
  };
  const run=async(eventKey,start=false)=>runNativeSuite({old:await store.read(),store,config,start,eventKey,clock:()=>ms,generate});
  assert.equal(await run('site-deployment:1'),null);
  await run('manual:10',true);
  const first=await store.read(), count=calls;
  assert.equal(first.state.hybridEditorial.native.suite.round,1);
  ms+=599999;
  assert.equal((await run('schedule-recovery:2')).status,'benchmark-suite-cooldown');
  assert.equal(calls,count);
  assert.deepEqual(await store.read(),first);
  ms++;
  assert.equal((await run('manual:10',true)).status,'benchmark-suite-duplicate');
  const stale=await store.read();
  await run('site-deployment:3');
  const second=await store.read();
  assert.equal(second.state.hybridEditorial.native.suite.round,2);
  assert.deepEqual(second.state.hybridEditorial.native.benchmarks.result,first.state.hybridEditorial.native.benchmarks.result);
  await assert.rejects(runNativeSuite({old:stale,store,config,eventKey:'schedule:4',clock:()=>ms,generate}),CheckpointConflict);
  assert.deepEqual(await store.read(),second);
  ms+=600000;
  assert.equal((await run('site-deployment:3')).status,'benchmark-suite-duplicate');
  assert.deepEqual(await store.read(),second);
  await run('schedule:5');
  assert.equal((await store.read()).state.hybridEditorial.native.suite.round,3);
});

test('legacy active suite resumes without resetting drafts or round and survives interrupted claim',async()=>{
  const {store}=setup();
  const generate=async(_provider,prompt)=>ok(modelPromptPhase(prompt)==='draft'?native:audit());
  await runNativeSuite({old:await store.read(),store,config,start:true,clock:()=>now,generate});
  const saved=await store.read(), state=structuredClone(saved.state);
  const legacy=state.hybridEditorial.native.suite;
  delete legacy.lastRoundStartedAt;delete legacy.resumeKeys;
  state.sequence++;
  await store.commit(state,{expectedHead:saved.head,expectedSequence:saved.state.sequence});
  const old=await store.read();
  let writes=0;
  const interrupted={read:store.read,commit:async(...args)=>{
    if(++writes>1)throw Error('interrupted after claim');
    return store.commit(...args);
  }};
  await assert.rejects(runNativeSuite({old,store:interrupted,config,eventKey:'schedule-recovery:12',clock:()=>now+600000,generate}),/interrupted after claim/);
  const claimed=await store.read(), suite=claimed.state.hybridEditorial.native.suite;
  assert.equal(suite.round,2);
  assert.deepEqual(suite.resumeKeys,['schedule-recovery:12']);
  assert.deepEqual(claimed.state.hybridEditorial.native.benchmarks.result,saved.state.hybridEditorial.native.benchmarks.result);
  const blocked=await runNativeSuite({old:claimed,store,config,eventKey:'schedule-recovery:12',clock:()=>now+1200000,generate:()=>assert.fail('duplicate call')});
  assert.equal(blocked.status,'benchmark-suite-duplicate');
  assert.deepEqual(await store.read(),claimed);
});

// Verified fixture inputs and model verdicts transcribed from suite checkpoint 175.
const liveRepro={
  "result": {
    "plan": {
      "type": "result",
      "facts": [
        {
          "id": "E1",
          "kind": "story",
          "required": true,
          "data": {
            "competition": "NRFA 리그 원",
            "phase": "result"
          }
        },
        {
          "id": "E2",
          "kind": "fixture",
          "required": true,
          "data": {
            "teams": [
              "치주물루 유나이티드 FC",
              "루베 마스터즈 FC"
            ],
            "round": "round20",
            "date": "2026-12-01",
            "venue": null,
            "postponed": false,
            "kind": "forfeit",
            "winner": "치주물루 유나이티드 FC",
            "scoreHomeAway": [
              3,
              0
            ],
            "causeKnown": false,
            "playStatusKnown": false,
            "decisionTimeKnown": false
          }
        },
        {
          "id": "E3",
          "kind": "head-to-head",
          "required": false,
          "data": [
            {
              "teams": [
                "루베 마스터즈 FC",
                "치주물루 유나이티드 FC"
              ],
              "round": "round4",
              "date": "2026-08-02",
              "venue": null,
              "postponed": false,
              "kind": "score",
              "winner": null,
              "scoreHomeAway": [
                0,
                0
              ]
            }
          ]
        },
        {
          "id": "E4",
          "kind": "promotion-model",
          "required": false,
          "data": {
            "club": "치주물루 유나이티드",
            "probabilityPercent": 2.9,
            "favourableScenarioAdditionalPoints": 10
          }
        },
        {
          "id": "E5",
          "kind": "calculated-and-reported-context",
          "required": false,
          "data": [
            "이 스코어는 몰수 처리 결과이며 실제 득점 기록을 뜻하지 않는다."
          ]
        }
      ]
    },
    "copy": {
      "title": "치주물루, 루베 마스터즈전 몰수 승리로 20라운드 마감",
      "subtitle": "NRFA 리그 원 20라운드에서 치주물루 유나이티드가 루베 마스터즈를 상대로 3대 0 몰수 승리를 거뒀다.",
      "paragraphs": [
        "NRFA 리그 원 20라운드에서 치주물루 유나이티드 FC와 루베 마스터즈 FC의 경기가 치주물루의 3대 0 몰수 승리로 기록되었다. 이번 대결은 2026년 12월 1일 예정되어 있었으며, 경기 결과로 인해 치주물루 유나이티드가 승자로 확정되었다. 몰수 처리의 구체적인 원인은 공개되지 않았으며, 실제 경기 진행 여부나 판정 시점에 대한 정보도 제공되지 않았다.",
        "양 팀의 최근 상대 전적을 살펴보면, 2026년 8월 2일 열린 4라운드 경기에서 양 팀은 0대 0 무승부를 기록했다. 이번 20라운드에서는 몰수 승리로 결과가 확정되었다.",
        "치주물루 유나이티드의 승격 전망에 대한 모델 추정치에 따르면, 현재 승격 확률은 2.9%로 평가받고 있다. 유리한 시나리오가 실현될 경우 승격 확률에 긍정적 영향을 미칠 수 있는 조건부 상황으로 분석된다."
      ]
    },
    "review": {
      "units": {
        "title": {
          "status": "supported",
          "refs": [
            "E1",
            "E2"
          ]
        },
        "subtitle": {
          "status": "supported",
          "refs": [
            "E1",
            "E2"
          ]
        },
        "p0s0": {
          "status": "supported",
          "refs": [
            "E1",
            "E2"
          ]
        },
        "p0s1": {
          "status": "supported",
          "refs": [
            "E2"
          ]
        },
        "p0s2": {
          "status": "supported",
          "refs": [
            "E2"
          ]
        },
        "p1s0": {
          "status": "supported",
          "refs": [
            "E3"
          ]
        },
        "p1s1": {
          "status": "supported",
          "refs": [
            "E2"
          ]
        },
        "p2s0": {
          "status": "supported",
          "refs": [
            "E4"
          ]
        },
        "p2s1": {
          "status": "supported",
          "refs": [
            "E4"
          ]
        }
      },
      "missing": []
    }
  },
  "preview": {
    "plan": {
      "type": "schedule",
      "facts": [
        {
          "id": "E1",
          "kind": "story",
          "required": true,
          "data": {
            "competition": "NRFA 리그 원",
            "phase": "schedule"
          }
        },
        {
          "id": "E2",
          "kind": "fixture",
          "required": true,
          "data": {
            "teams": [
              "에크웬데니 FC",
              "치주물루 유나이티드 FC"
            ],
            "round": "round21",
            "date": "2026-12-06",
            "scheduledLocalTime": "15:00",
            "venue": null,
            "postponed": true
          }
        },
        {
          "id": "E3",
          "kind": "head-to-head",
          "required": false,
          "data": [
            {
              "teams": [
                "치주물루 유나이티드 FC",
                "에크웬데니 FC"
              ],
              "round": "round5",
              "date": "2026-08-11",
              "venue": null,
              "postponed": false,
              "kind": "score",
              "winner": "치주물루 유나이티드 FC",
              "scoreHomeAway": [
                2,
                0
              ]
            }
          ]
        }
      ]
    },
    "copy": {
      "title": "NRFA 리그 원 21라운드 에크웬데니 대 치주물루 경기 연기",
      "subtitle": "12월 6일 예정됐던 맞대결이 취소되며 일정 재조정이 필요한 상황이다.",
      "paragraphs": [
        "NRFA 리그 원 21라운드에서 에크웬데니 FC와 치주물루 유나이티드 FC의 경기가 2026년 12월 6일 말라위 현지 시간 15시에 열릴 예정이었으나 연기됐다. 해당 경기는 현재 진행 중인 리그 일정의 일부로 잡혀 있었으나, 실제 대결은 치러지지 않았다.",
        "두 팀은 이번 시즌 5라운드에서 이미 한 차례 맞붙은 바 있다. 2026년 8월 11일에 열린 그 경기에서 치주물루 유나이티드 FC가 에크웬데니 FC를 상대로 2대 0 승리를 거뒀다. 21라운드 경기가 몰수 처리됨에 따라, 양 팀의 향후 일정 및 리그 순위 변동에 대한 구체적인 정보는 확인되지 않았다."
      ]
    },
    "review": {
      "units": {
        "title": {
          "status": "supported",
          "refs": [
            "E1",
            "E2"
          ]
        },
        "subtitle": {
          "status": "supported",
          "refs": [
            "E2"
          ]
        },
        "p0s0": {
          "status": "supported",
          "refs": [
            "E1",
            "E2"
          ]
        },
        "p0s1": {
          "status": "supported",
          "refs": [
            "E1",
            "E2"
          ]
        },
        "p1s0": {
          "status": "supported",
          "refs": [
            "E3"
          ]
        },
        "p1s1": {
          "status": "supported",
          "refs": [
            "E3"
          ]
        },
        "p1s2": {
          "status": "style",
          "refs": []
        }
      },
      "missing": []
    }
  },
  "cup": {
    "plan": {
      "type": "correction",
      "facts": [
        {
          "id": "E1",
          "kind": "story",
          "required": true,
          "data": {
            "competition": "대통령배 FA컵",
            "phase": "correction"
          }
        },
        {
          "id": "E2",
          "kind": "fixture",
          "required": true,
          "data": {
            "teams": [
              "에마즈위니 FC",
              "찬다말레 FC"
            ],
            "round": "Play-off 1",
            "date": "2026-11-29",
            "venue": "Lupaso Ground",
            "postponed": false,
            "kind": "score",
            "winner": "찬다말레 FC",
            "scoreHomeAway": [
              0,
              3
            ]
          }
        },
        {
          "id": "E3",
          "kind": "confirmed-advancement",
          "required": false,
          "data": [
            {
              "teams": [
                "카롱가 파이리츠 FC",
                "찬다말레 FC"
              ],
              "round": "Play-off Second Round",
              "date": "2026-12-06",
              "scheduledLocalTime": "15:00",
              "venue": "Chisumbu",
              "postponed": false
            }
          ]
        },
        {
          "id": "E4",
          "kind": "calculated-and-reported-context",
          "required": false,
          "data": [
            "찬다말레가 에마즈위니를 상대로 3-0 승리를 거뒀다."
          ]
        },
        {
          "id": "E5",
          "kind": "recorded-context",
          "required": true,
          "data": [
            "기존 경기 결과가 정정됐다. 아래 내용은 현재 등록된 결과다.",
            "찬다말레가 에마즈위니를 상대로 3-0 승리를 거뒀다."
          ]
        }
      ]
    },
    "copy": {
      "title": "대통령배 FA컵 플레이오프 1라운드, 찬다말레 3-0 완승",
      "subtitle": "기존 결과 정정, 찬다말레가 에마즈위니를 꺾고 2라운드 진출",
      "paragraphs": [
        "대통령배 FA컵 플레이오프 1라운드에서 찬다말레 FC가 에마즈위니 FC를 상대로 3-0 완승을 거뒀다. (2026-11-29, Lupaso Ground) 기존에 등록된 경기 결과가 정정되어 현재 공식 기록으로 확정된 이 승리로 찬다말레는 다음 라운드 진출에 성공했다.",
        "이번 승리로 찬다말레는 2026년 12월 6일 치스문부에서 열리는 플레이오프 2라운드에서 카롱가 파이리츠 FC와 대결하게 된다. 해당 경기는 말라위 현지 시간 오후 3시에 예정되어 있다."
      ]
    },
    "review": {
      "units": {
        "title": {
          "status": "supported",
          "refs": [
            "E1",
            "E2",
            "E4"
          ]
        },
        "subtitle": {
          "status": "supported",
          "refs": [
            "E1",
            "E3",
            "E5"
          ]
        },
        "p0s0": {
          "status": "supported",
          "refs": [
            "E1",
            "E2",
            "E4"
          ]
        },
        "p0s1": {
          "status": "supported",
          "refs": [
            "E2",
            "E5"
          ]
        },
        "p1s0": {
          "status": "supported",
          "refs": [
            "E3"
          ]
        },
        "p1s1": {
          "status": "supported",
          "refs": [
            "E3"
          ]
        }
      },
      "missing": [
        "E1",
        "E2",
        "E5"
      ]
    }
  }
};
test('checkpoint 175: cup Korean time and round pass, while postponed copy cannot become a forfeit',()=>{
  const {cup,preview}=liveRepro;
  assert.equal(verifyNativeAudit(cup.copy,cup.plan,cup.review).status,'accepted');
  const found=localNativeIssues(preview.copy,preview.plan);
  assert.ok(found.some(i=>i.id==='subtitle'&&i.reason==='fixture-status-conflict'));
  assert.ok(found.some(i=>i.id==='p1s2'&&i.reason==='fixture-status-conflict'));
  const sent=articleUnits(preview.copy).find(u=>u.id==='p1s2');
  assert.equal(applyNativeEdits(preview.copy,[{id:sent.id}],{edits:[{id:sent.id,text:sent.text}]}),null);
});
test('checkpoint 175: a source uncertainty statement is distinct from a claimed non-disclosure',()=>{
  const {result}=liveRepro;
  const before=verifyNativeAudit(result.copy,result.plan,result.review);
  assert.ok(before.issues.some(i=>i.id==='p0s2'&&i.reason==='unsupported-forfeit-detail'));
  const copy={...result.copy,paragraphs:result.copy.paragraphs.map(p=>p.replace(
    '몰수 처리의 구체적인 원인은 공개되지 않았으며, 실제 경기 진행 여부나 판정 시점에 대한 정보도 제공되지 않았다.',
    '몰수 사유와 경기 진행 여부는 확인되지 않았다.'))};
  assert.ok(!localNativeIssues(copy,result.plan).some(i=>i.id==='p0s2'));
});

test('archives the previous evaluation without changing its article or provider history',async()=>{
  const {store,initial}=setup();
  const previous={result:{key:fingerprint('old suite'),phase:'fallback',plan:{id:registered.id},
    calls:[{provider:'groq',phase:'draft',status:'accepted',at:now-300000}],original:native}};
  initial.hybridEditorial={version:1,usage:[],jobs:{},benchmark:{},native:{
    version:NATIVE_VERSION,jobs:{},benchmarks:structuredClone(previous),suite:{version:'3.2',active:true,round:6}}};
  const next=await runNativeSuite({old:await store.read(),store,config,clock:()=>now,start:true,
    generate:async(_provider,prompt)=>ok(modelPromptPhase(prompt)==='draft'?native:audit())});
  const state=(await store.read()).state.hybridEditorial.native;
  assert.equal(state.evaluation,RELIABILITY_VERSION);
  assert.deepEqual(state.previousEvaluation.benchmarks,previous);
  assert.equal(state.previousEvaluation.suite.round,6);
  assert.equal(next.outcomes.result.status,'benchmark-accepted');
});
test('monthly report compressed writer evidence leaves output capacity under the Groq free ceiling',()=>{
  const primary=liveRepro.cup.plan.facts.find(f=>f.kind==='fixture').data;
  const samples=Array.from({length:22},(_,index)=>({...primary,teams:[primary.teams[0],'테스트 클럽 '+index]}));
  const source={type:'monthly-report',club:true,desired:[2500,4000],minimum:2500,maximum:4000,sparse:false,
    facts:[{id:'E1',kind:'story',required:true,data:{competition:'NRFA 리그 원'}},
      {id:'E2',kind:'report-matches',required:true,data:{month:'2026-11',matches:samples}}]};
  const prompt=nativeDraftPrompt(source,{compact:true});
  const compact=JSON.parse(prompt.data).facts.find(f=>f.kind==='report-matches');
  assert.equal(compact.data.matchCount,22);
  assert.equal(compact.data.games.length,6);
  assert.ok(reserveUnits({id:'groq'},prompt,2600).tokens<=6400);
});

test('real rank draft: accept a verified three-point increase and reject incorrect or uncited arithmetic',()=>{
  const facts=[{id:'E1',kind:'story',required:true,data:{competition:'NRFA 리그 원'}},
    {id:'E2',kind:'standings',required:true,data:{
      team:{club:'치주물루 유나이티드 FC',rank:2,points:34},previous:{club:'치주물루 유나이티드 FC',rank:6,points:31}
    }}];
  const copy={title:'NRFA 리그 원 순위 변동',subtitle:'',
    paragraphs:['치주물루 유나이티드 FC의 승점은 31점에서 34점으로 3점 증가했다. 순위는 6위에서 2위로 4계단 올랐다.']};
  const verify=(draft,refs=['E2'])=>verifyNativeAudit(draft,{facts},{units:articleUnits(draft).map(({id})=>
    ({id,status:'supported',refs:id==='title'?['E1']:refs})),missing:[]});
  assert.equal(verify(copy).status,'accepted');
  for(const bad of ['31점에서 34점으로 4점 증가','31점에서 34점으로 3점 감소','34점에서 31점으로 3점 증가']){
    const altered={...copy,paragraphs:[copy.paragraphs[0].replace('31점에서 34점으로 3점 증가',bad)]};
    assert.equal(verify(altered).status,'rejected');
  }
  assert.equal(verify(copy,['E1']).status,'rejected');
});
test('real result and FA Cup patterns: require a qualified forecast and permit removing an unsupported claim',()=>{
  const {result,cup}=liveRepro;
  const unqualified={...result.copy,subtitle:'승격 확률은 2.9%로 산출됐다.'};
  assert.ok(localNativeIssues(unqualified,result.plan).some(i=>i.id==='subtitle'&&i.reason==='unqualified-model-claim'));
  const corrected={...unqualified,subtitle:'승격 모형은 승격 가능성을 2.9%로 추정했다.'};
  assert.ok(!localNativeIssues(corrected,result.plan).some(i=>i.id==='subtitle'));
  const original={...cup.copy,paragraphs:[...cup.copy.paragraphs,'후속 라운드에서 승리를 확신한다.']};
  const id=articleUnits(original).at(-1).id;
  const repaired=applyNativeEdits(original,[{id}],{edits:[{id,text:null}]});
  assert.deepEqual(repaired,cup.copy);
  assert.equal(verifyNativeAudit(repaired,cup.plan,cup.review).status,'accepted');
  assert.equal(applyNativeEdits(original,[{id:'title'}],{edits:[{id:'title',text:null}]}),null);
});
test('monthly report writes in two bounded stages and only audits the complete original',async()=>{
  const {store,initial}=setup();
  const paragraphs=Array.from({length:12},(_,index)=>
    Array.from({length:265},(_,offset)=>String.fromCodePoint(0xac00+((index*379+offset*13)%11172))).join('')+'이다.');
  const first={title:'NRFA 리그 원 월간 결산',subtitle:'한 달간 등록된 결과를 돌아봤다',paragraphs:paragraphs.slice(0,6)};
  const full={...first,paragraphs};
  const monthly={...plan,type:'monthly-report',id:'league:monthly-report-2026-11',minimum:3000,maximum:5000,desired:[3000,5000],
    facts:[{id:'E1',kind:'story',required:true,data:{competition:'NRFA 리그 원'}},
      {id:'E2',kind:'report-matches',required:true,data:{month:'2026-11',matches:[]}}]};
  initial.hybridEditorial={version:1,usage:[],jobs:{},benchmark:{},native:{version:NATIVE_VERSION,jobs:{},
    evaluation:RELIABILITY_VERSION,benchmarks:{report:{edition:NATIVE_VERSION,policy:NATIVE_POLICY,reliability:RELIABILITY_VERSION,
      phase:'draft',key:monthly.key,plan:monthly,calls:[]}}}};
  assert.equal(nativeQuality(first,monthly).reason,'under-length');
  const calls=[];
  let ms=now;
  const result=await runNativeBenchmark({old:await store.read(),store,kind:'report',config,clock:()=>ms,
    generate:async(provider,prompt)=>{
      const data=JSON.parse(prompt.data);
      ms+=61000;
      const phase=data.units?'audit':data.alreadyCovered?'expand':'draft';
      calls.push([provider.id,phase]);
      if(phase==='draft')return ok(first);
      if(phase==='expand')return ok({paragraphs:full.paragraphs.slice(6)});
      assert.equal(data.units.length,articleUnits(full).length);
      return ok({units:articleUnits(full).map(({id})=>({id,status:'supported',refs:['E1','E2']})),missing:[]});
    }});
  assert.deepEqual(calls,[['groq','draft'],['groq','expand'],['gemini-lite','audit']]);
  assert.equal(result.status,'benchmark-accepted');
  assert.deepEqual((await store.read()).state.hybridEditorial.native.benchmarks.report.original,full);
});

test('checkpoint 264: user-confirmed cause is fixture-bound and false allegations cannot pass even a supporting audit',()=>{
  const f=snap.facts.find(f=>f.id==='league:utd-2026.chizumulu-united-fc.lube-masters-fc');
  assert.ok(f);
  const a=renderArticle({id:f.id,type:'result',fact:f,level:'high',points:100}).article;
  const p=nativePlan({...registered,id:f.id,sourceFactId:f.id,sourceFact:f,article:a},snap,{historical:true});
  assert.ok(p);
  const primary=p.facts.find(r=>r.kind==='fixture');
  assert.equal(primary.data.causeCode,'away-participation-withdrawal');
  assert.equal(primary.data.causeKnown,true);
  assert.equal(primary.data.causeSource,'user-confirmed');
  assert.equal(primary.data.playStatusKnown,false);
  assert.equal(primary.data.decisionTimeKnown,false);
  const known={title:'NRFA 리그 원 치주물루 유나이티드, 루베 마스터즈전 몰수승',subtitle:'',
    paragraphs:['치주물루 유나이티드와 루베 마스터즈의 경기 결과는 3-0 몰수승으로 기록됐다.',
      '루베 마스터즈의 원정 참가 포기가 몰수 사유다.']};
  const review=(c,refs=[primary.id])=>({missing:[],units:articleUnits(c).map(u=>({id:u.id,status:'supported',refs:u.id==='title'?['E1',primary.id]:refs}))});
  assert.equal(localNativeIssues(known,p).length,0);
  assert.equal(verifyNativeAudit(known,p,review(known)).status,'accepted');
  assert.equal(verifyNativeAudit(known,p,review(known,['E1'])).status,'rejected');
  for(const [claim,reason] of [
    ['NRFA 리그 원 20라운드, 상대 부적격 선수 출전으로 패배 선언','unsupported-sensitive-detail'],
    ['루베 마스터즈 측의 부적격 선수 출전으로 인해 경기 시작 전 몰수승으로 처리되었다.','unsupported-sensitive-detail'],
    ['실제 경기는 진행되지 않았다.','unsupported-forfeit-detail'],
    ['치주물루 유나이티드의 원정 참가 포기로 몰수 처리됐다.','unsupported-forfeit-detail'],
    ['루베 마스터즈의 원정 참가 포기와 부적격 선수 출전으로 몰수 처리됐다.','unsupported-sensitive-detail'],
    ['이번 경기는 두 팀의 첫 번째 맞대결이었다.','head-to-head-conflict']
  ]){
    const c={...known,subtitle:claim};
    assert.ok(localNativeIssues(c,p).some(i=>i.id==='subtitle'&&i.reason===reason),claim);
    assert.equal(verifyNativeAudit(c,p,review(c)).status,'rejected',claim);
  }
  const noCause={...p,facts:p.facts.map(r=>r.id===primary.id?{...r,data:{...r.data,causeKnown:false}}:r)};
  assert.ok(localNativeIssues(known,noCause).some(i=>i.reason==='unsupported-forfeit-detail'));
  const another=snap.facts.find(x=>x.id!==f.id&&x.result?.kind==='forfeit');
  assert.ok(another);
  const otherArticle=renderArticle({id:another.id,type:'result',fact:another,level:'high',points:100}).article;
  const otherPlan=nativePlan({...registered,id:another.id,sourceFactId:another.id,sourceFact:another,article:otherArticle},snap,{historical:true});
  assert.equal(otherPlan.facts.find(r=>r.kind==='fixture').data.causeKnown,false);
});

test('full rollout admits work without a suite digest, but remains opt-in and requires independent free-provider families',()=>{
  const rollout={CHITEKO_EDITORIAL_NATIVE_ENABLED:'true',CHITEKO_EDITORIAL_NATIVE_RELEASE_MODE:'per-article'};
  assert.equal(nativeApproved(rollout,undefined,config),true);
  assert.equal(nativeApproved(rollout,{native:{benchmarks:{}}},config),true);
  assert.equal(nativeApproved({...rollout,CHITEKO_EDITORIAL_NATIVE_ENABLED:'false'},undefined,config),false);
  assert.equal(nativeApproved({...rollout,CHITEKO_EDITORIAL_ROLLBACK:'true'},undefined,config),false);
  assert.equal(nativeApproved({...rollout,CHITEKO_EDITORIAL_NATIVE_RELEASE_MODE:'typo'},undefined,config),false);
  assert.equal(nativeApproved(rollout,undefined,{groq:config.groq}),false);
  assert.equal(nativeApproved(rollout,undefined,{gemini:config.gemini,'gemini-lite':config['gemini-lite']}),false);
  assert.equal(nativeApproved({CHITEKO_EDITORIAL_NATIVE_ENABLED:'true'},undefined,config),false);
});
test('full rollout still rejects a fabricated disciplinary allegation despite a supporting model audit',async()=>{
  const rollout={CHITEKO_EDITORIAL_NATIVE_ENABLED:'true',CHITEKO_EDITORIAL_NATIVE_RELEASE_MODE:'per-article'};
  assert.equal(nativeApproved(rollout,undefined,config),true);
  const {store,next}=setup();
  const falseDraft={...native,subtitle:'상대 부적격 선수 출전으로 징계'};
  let ms=now;
  const calls=[];
  await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>ms,generate:async(provider,prompt)=>{
    const phase=modelPromptPhase(prompt);calls.push(phase);ms+=61000;
    if(phase==='draft')return ok(falseDraft);
    if(phase==='audit')return ok(audit(falseDraft));
    return {status:'unavailable'};
  }});
  assert.ok(calls.includes('repair'));
  assert.ok(!calls.includes('audit'));
  assert.deepEqual(next.ledger.articles[0].article.ko,base.ko);
  assert.notEqual(next.hybridEditorial.native.jobs[fixture.id].phase,'published');
});

test('3.4 checks confirmed cause in headline but rejects unknown play status and internal instructions',()=>{
  const f=snap.facts.find(f=>f.id==='league:utd-2026.chizumulu-united-fc.lube-masters-fc');
  const a=renderArticle({id:f.id,type:'result',fact:f,level:'high',points:100}).article;
  const p=nativePlan({...registered,id:f.id,sourceFactId:f.id,sourceFact:f,article:a},snap,{historical:true});
  const copy={title:'치주물루, 루베 마스터즈 원정 참가 포기 속 3-0 몰수승',subtitle:'',paragraphs:['NRFA 리그 원에서 루베 마스터즈의 원정 참가 포기가 몰수 사유다.']};
  assert.equal(localNativeIssues(copy,p).length,0);
  for(const claim of ['루베 마스터즈의 원정 참가 포기로 실제 경기가 치러지지 않았다.','치주물루 유나이티드의 원정 참가 포기','해당 사유는 사용자 확인 정보로 제공되었다.','승격 확률 문장은 반드시 모형 추정치임을 명시해야 하며 실제 승격 여부는 달라진다.']){
    assert.ok(localNativeIssues({...copy,subtitle:claim},p).some(i=>i.id==='subtitle'),claim);
  }
});
test('3.4 queue advances another eligible article in a bounded pass without publishing unverified drafts',async()=>{
  const {store,next,initial}=setup();
  const other=snap.facts.find(f=>f.id!==fixture.id&&f.club&&f.competition==='league'&&f.result?.kind==='score'&&f.result.winner);
  assert.ok(other);
  const a=renderArticle({id:other.id,type:'result',fact:other,level:'high',points:94}).article;
  const entry={...structuredClone(registered),id:other.id,sourceFactId:other.id,sourceFact:other,article:a};
  initial.ledger.articles.push(entry);initial.firstPublished[entry.id]=at;
  next.ledger.articles.push(structuredClone(entry));next.firstPublished[entry.id]=at;
  let ms=now;const events=[];
  await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>ms,report:e=>events.push(e),generate:async(p,prompt)=>{ms+=61000;return modelPromptPhase(prompt)==='draft'?ok(native):{status:'unavailable'};}});
  const queue=events.find(e=>e.event==='chiteko-native-queue');
  assert.ok(queue.calls<=8);
  assert.ok(events.some(e=>e.id===fixture.id)&&events.some(e=>e.id===other.id));
  assert.deepEqual(next.ledger.articles.map(e=>e.article.ko),initial.ledger.articles.map(e=>e.article.ko));
});

test('3.4.2 leaves a checkpointed backoff in the queue without spending an attempt',async()=>{
  const {store,next}=setup();
  const routes={groq:config.groq,cloudflare:config.cloudflare};
  let ms=now;
  await improveNativeArticles({old:await store.read(),next,store,config:routes,clock:()=>ms,
    generate:async()=>({status:'unavailable',retryAfterMs:600000})});
  const old=await store.read();
  const checkpoint={...old.state,sequence:old.state.sequence+1,hybridEditorial:next.hybridEditorial};
  await store.commit(checkpoint,{expectedHead:old.head,expectedSequence:old.state.sequence});
  const saved=await store.read();
  const initial=saved.state.hybridEditorial.native.jobs[fixture.id];
  assert.ok(initial.wait.retryAt>ms+60000);
  ms+=60000;
  const second=[];
  await improveNativeArticles({old:saved,next:setup().next,store,config:routes,clock:()=>ms,
    report:e=>second.push(e),generate:()=>assert.fail('backoff must be respected')});
  const queue=second.find(e=>e.event==='chiteko-native-queue');
  assert.equal(queue.remaining,1);
  assert.equal(queue.deferred,1);
  assert.equal(queue.scanned,0);
});

test('3.4 persists a verified copy before the atomic ledger commit and resumes it without another model call',async()=>{
  const {store,next}=setup();let ms=now;
  await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>ms,generate:async(p,prompt)=>{
    ms+=61000;return ok(modelPromptPhase(prompt)==='draft'?native:audit());
  }});
  assert.equal((await store.read()).state.hybridEditorial.native.jobs[fixture.id].phase,'accepted');
  assert.equal(next.hybridEditorial.native.jobs[fixture.id].phase,'published');
  assert.deepEqual(next.ledger.articles[0].article.ko,native);
  const retry=setup().next;
  await improveNativeArticles({old:await store.read(),next:retry,store,config,clock:()=>ms,generate:()=>assert.fail('accepted copy must not call a model again')});
  assert.equal(retry.hybridEditorial.native.jobs[fixture.id].phase,'published');
  assert.deepEqual(retry.ledger.articles[0].article.ko,native);
});
test('3.4 split repairs retain unaffected units and require a complete independent audit',async()=>{
  const {store,next}=setup();let ms=now;
  const ids=['p2s0','p3s0','p4s0','p5s0'];
  const edits=ids.map(id=>({id,text:articleUnits(native).find(u=>u.id===id).text.replace('다.','다!')}));
  // Edits must change wording, not just punctuation.
  for(const e of edits)e.text=e.text.replace(/다!$/u,'다는 점을 확인할 수 있다.');
  const revised=applyNativeEdits(native,ids.map(id=>({id})),{edits});
  assert.ok(revised);
  const batches=[];
  await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>ms,generate:async(p,prompt)=>{
    ms+=61000;const data=JSON.parse(prompt.data),phase=modelPromptPhase(prompt);
    if(phase==='draft')return ok(native);
    if(phase==='audit')return ok(audit(native,ids));
    batches.push(data.issues.map(i=>i.id));
    return ok({edits:edits.filter(e=>data.issues.some(i=>i.id===e.id))});
  }});
  assert.deepEqual(batches,[ids.slice(0,3),ids.slice(3)]);
  assert.equal(next.hybridEditorial.native.jobs[fixture.id].phase,'reaudit');
  assert.deepEqual(next.ledger.articles[0].article.ko,base.ko);
  const old=await store.read();
  await improveNativeArticles({old,next,store,config,clock:()=>ms,generate:async(p,prompt)=>{
    assert.equal(modelPromptPhase(prompt),'audit');ms+=61000;
    return ok(audit(revised));
  }});
  assert.equal(next.hybridEditorial.native.jobs[fixture.id].phase,'published');
  assert.deepEqual(next.ledger.articles[0].article.ko,revised);
});

test('3.4 dynamic production routing deprioritizes a nearly exhausted provider without changing free caps',()=>{
 const usage=[{provider:'groq',at:now-60000,units:{tokens:140000,neurons:1}}];
 assert.deepEqual(rankNativeRoutes(['groq','cloudflare','gemini'],config,usage,now),['cloudflare','gemini','groq']);
 assert.deepEqual(rankNativeRoutes(['groq','cloudflare','gemini'],config,[],now),['groq','cloudflare','gemini']);
});

test('3.4.1 resumes a rejected 3.4 draft with targeted edits and an independent review',async()=>{
  const {store,next}=setup();
  let ms=now;
  const original=structuredClone(native);
  const editId='p2s0';
  const edit={id:editId,text:articleUnits(native).find(unit=>unit.id===editId).text.replace(/다\.$/u,'다는 점을 확인할 수 있다.')};
  const issues=[{id:editId,reason:'factual-content-labeled-style'}];
  const revised=applyNativeEdits(original,issues,{edits:[edit]});
  const old=await store.read();
  old.state.hybridEditorial={version:1,usage:[],jobs:{},benchmark:{},native:{benchmarks:{},jobs:{
    [registered.id]:{key:plan.key,policy:NATIVE_POLICY,reliability:'3.4',phase:'repair',original,
      writer:'groq',verifier:'gemini-lite',models:{writer:config.groq.model,verifier:config['gemini-lite'].model},
      issues,originalIssues:issues,calls:[],startedAt:now-600000}
  }}};
  await store.commit({...old.state,sequence:old.state.sequence+1},{expectedHead:old.head,expectedSequence:old.state.sequence});
  const calls=[];
  await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>ms,generate:async(provider,prompt)=>{
    ms+=61000;
    const phase=modelPromptPhase(prompt);
    calls.push([provider.id,phase]);
    return phase==='repair'?ok({edits:[edit]}):ok(audit(revised));
  }});
  assert.deepEqual(calls,[['groq','repair'],['gemini-lite','audit']]);
  assert.deepEqual(next.ledger.articles[0].article.ko,revised);
  assert.deepEqual(next.hybridEditorial.native.jobs[registered.id].original,original);
});

test('3.4.1 writes with Lite when Groq is limited and resumes the deterministic check after interruption',async()=>{
  const {store,next}=setup();
  let ms=now;
  const called=[];
  const interrupted={...store,commit:(value,cas)=>{
    if(value.hybridEditorial?.native?.jobs[registered.id]?.phase==='accepted')throw Error('interrupted at verification');
    return store.commit(value,cas);
  }};
  await assert.rejects(improveNativeArticles({old:await store.read(),next,store:interrupted,config,clock:()=>ms,
    generate:async(provider,prompt)=>{
      ms+=61000;
      const phase=modelPromptPhase(prompt);
      called.push([provider.id,phase]);
      if(provider.id==='groq'&&phase==='draft')return {status:'quota',pauseMs:120000};
      return phase==='draft'?ok(native):ok(audit());
    }}),/interrupted at verification/u);
  const saved=await store.read();
  assert.equal(saved.state.hybridEditorial.native.jobs[registered.id].phase,'deterministic');
  assert.equal(called[1][0],'gemini-lite');
  assert.ok(!called[2][0].startsWith('gemini'));
  const retry=setup().next;
  await improveNativeArticles({old:saved,next:retry,store,config,clock:()=>ms,
    generate:()=>assert.fail('stored independent verdict must not use another request')});
  assert.deepEqual(retry.ledger.articles[0].article.ko,native);
});

test('3.4.1 preserves a well-formed under-length draft and queues identified units for repair',async()=>{
  const {store,next}=setup();
  const candidate={...native,paragraphs:native.paragraphs.slice(0,4)};
  const route={groq:config.groq,'gemini-lite':config['gemini-lite']};
  const calls=[];
  await improveNativeArticles({old:await store.read(),next,store,config:route,clock:()=>now,generate:async(provider,prompt)=>{
    const phase=modelPromptPhase(prompt);
    calls.push(phase);
    return phase==='draft'?ok(candidate):ok(audit(candidate));
  }});
  assert.deepEqual(calls,['draft']);
  const task=next.hybridEditorial.native.jobs[registered.id];
  assert.equal(task.phase,'repair');
  assert.ok(task.issues.every(issue=>issue.reason==='under-length'));
  assert.deepEqual(task.original,candidate);
  assert.deepEqual(next.ledger.articles[0].article.ko,base.ko);
});

test('3.4.1 rechecks a previous-policy draft without replacing its prose and preserves published copies under the former key',()=>{
  const existing={key:plan.previousPolicyKey,policy:'factual-precision-3.3.2',reliability:'3.3.2',phase:'repair',
    original:native,writer:'groq',models:{writer:models.groq},calls:[]};
  for(const key of [existing.key,fingerprint('changed contextual evidence')]){
    const migrated=restorePublicationTask({...existing,key},plan,now);
    assert.equal(migrated.phase,'audit');
    assert.deepEqual(migrated.original,native);
    assert.equal(migrated.key,plan.key);
    assert.equal(migrated.audit,undefined);
  }
  const entry=structuredClone(registered);
  entry.hybrid={edition:NATIVE_VERSION,key:plan.previousPolicyKey,output:fingerprint(native),baseline:base.ko};
  entry.article.ko=native;
  maintainHybridRevisions({articles:[entry],snapshot:snap},at);
  assert.deepEqual(entry.article.ko,native);
});

test('3.4.1 short-news prompts omit optional historical analysis and retain every required source',()=>{
  const short={...plan,minimum:200,maximum:400};
  const prompt=nativeDraftPrompt(short,{compact:true,feedback:{reason:'over-length',characters:800}});
  const data=JSON.parse(prompt.data);
  assert.equal(data.qualityFailure,'over-length');
  assert.equal(data.maximum,400);
  assert.ok(data.facts.some(f=>f.kind==='fixture'));
  assert.ok(plan.facts.filter(f=>f.required).every(f=>data.facts.some(r=>r.id===f.id)));
  assert.ok(!data.facts.some(f=>f.kind==='recent-results'));
});

test('twenty registered matches retain canonical facts and plan keys across prompt generation',()=>{
 const games=snap.facts.filter(f=>f.kind===fixture.kind && f.result?.kind==='score' && f.result.winner).slice(0,20);
 assert.equal(games.length,20);
 for(const fact of games){
  const article=renderArticle({id:fact.id,type:'result',fact,level:'high',points:95}).article;
  const entry={...registered,id:fact.id,sourceFactId:fact.id,sourceFact:fact,article};
  const plan=nativePlan(entry,snap);
  const before=fingerprint(plan.facts);
  for(const compact of [true,false])nativeDraftPrompt(plan,{compact});
  assert.equal(fingerprint(plan.facts),before);
  assert.equal(plan.key,fingerprint([NATIVE_VERSION,NATIVE_POLICY,entry.id,article.evidenceHash,article.ko,plan.facts]));
 }
});

test('modified audit evidence invalidates a preserved accepted copy without spending another request',async()=>{
 const {store,next}=setup();
 let ms=now;
 await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>ms,generate:async(p,prompt)=>{
  ms+=61000;return ok(modelPromptPhase(prompt)==='draft'?native:audit());
 }});
 const saved=await store.read();
 const task=saved.state.hybridEditorial.native.jobs[fixture.id];
 assert.equal(task.phase,'accepted');
 assert.match(task.auditBinding,/^[a-f0-9]{64}$/u);
 task.audit.units[0].refs.reverse();
 const retry=setup().next;
 await improveNativeArticles({old:saved,next:retry,store,config,clock:()=>ms,generate:()=>assert.fail('accepted draft must not re-call')});
 assert.equal(retry.hybridEditorial.native.jobs[fixture.id].phase,'fallback');
 assert.deepEqual(retry.ledger.articles[0].article.ko,base.ko);
});

test('publication preflight removes a clear instruction locally and still requires independent audit',async()=>{
 const {store,next}=setup();
 const tainted=structuredClone(native);
 tainted.paragraphs[0]+=' 프롬프트 지시입니다.';
 const stages=[],reports=[];
 let ms=now;
 await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>ms,report:row=>reports.push(row),
  generate:async(provider,prompt)=>{
   ms+=61000;
   const phase=modelPromptPhase(prompt);
   stages.push([provider.id,phase]);
   if(phase==='draft')return ok(tainted);
   assert.ok(!prompt.data.includes('프롬프트 지시입니다.'));
   return ok(audit(native));
  }});
 assert.deepEqual(stages.map(([,phase])=>phase),['draft','audit']);
 assert.notEqual(stages[0][0],stages[1][0]);
 assert.ok(reports.some(row=>row.action==='local-deletion'));
 assert.deepEqual(next.hybridEditorial.native.jobs[fixture.id].original,tainted);
 assert.deepEqual(next.ledger.articles[0].article.ko,native);
});

test('compact audit schema books less prompt input and still requires complete unique unit coverage',()=>{
 const compact=auditPrompt(native,plan,{compactSchema:true});
 const keyed=auditPrompt(native,plan,{keyed:true});
 const provider=config.gemini;
 assert.ok(reserveUnits(provider,compact,0).input<reserveUnits(provider,keyed,0).input);
 assert.equal(compact.schema.properties.units.minItems,articleUnits(native).length);
 assert.equal(verifyNativeAudit(native,plan,audit(native)).status,'accepted');
 const invalid=audit(native);
 invalid.units[1].id=invalid.units[0].id;
 assert.equal(verifyNativeAudit(native,plan,invalid).reason,'duplicate-unit-id');
});

test('a resumed final repair accounts for cumulative shrinkage even when every issue is factual',async()=>{
 const {store,next,initial}=setup();
 const original=structuredClone(native);
 while(original.paragraphs.length>1&&!nativeQuality({...original,paragraphs:original.paragraphs.slice(0,-1)},plan).reason){
   original.paragraphs.pop();
 }
 const body=articleUnits(original).filter(unit=>unit.paragraph!==undefined).sort((a,b)=>b.text.length-a.text.length);
 const final=body.slice(0,2).map(({id})=>({id,reason:'editorial-instruction-leak'}));
 const accepted=[{id:'subtitle',reason:'deterministic-conflict'}];
 const savedPatch=[{id:'subtitle',text:null}];
 const partial=applyNativeEdits(original,accepted,{edits:savedPatch});
 assert.equal(nativeQuality(partial,plan).reason,undefined);
 const removed=applyNativeEdits(original,[...accepted,...final],{edits:[...savedPatch,...final.map(({id})=>({id,text:null}))]});
 const result=nativeQuality(removed,plan);
 assert.equal(result.reason,'under-length');
 initial.hybridEditorial={version:1,usage:[],jobs:{},benchmark:{},native:{version:NATIVE_VERSION,benchmarks:{},jobs:{
   [fixture.id]:{key:plan.key,policy:NATIVE_POLICY,reliability:RELIABILITY_VERSION,phase:'repair',
    original,writer:'groq',models:{writer:models.groq},calls:[],issues:[...accepted,...final],repairPatch:savedPatch}
 }}};
 const payloads=[];
 await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>now,generate:async(p,prompt)=>{
   payloads.push(JSON.parse(prompt.data));return {status:'unavailable'};
 }});
 assert.ok(payloads.length);
 assert.ok(payloads.every(data=>data.minimumAdded===plan.minimum-result.characters));
 assert.deepEqual(next.hybridEditorial.native.jobs[fixture.id].repairPatch,savedPatch);
 assert.deepEqual(next.ledger.articles[0].article.ko,base.ko);
});

test('forfeit correction distinguishes recorded withdrawal from play and scopes prior meetings',()=>{
 const current=plan.facts.find(f=>f.kind==='fixture');
 const f={...current,data:{...current.data,kind:'forfeit',status:'forfeit',causeKnown:false}};
 const context={...plan,facts:plan.facts.map(row=>row.id===f.id?f:row)};
 const inspect=title=>localNativeIssues({title,subtitle:'',paragraphs:[]},context).map(i=>i.reason);
 assert.deepEqual(inspect('이번 경기는 공식 몰수승으로 기록됐다.'),[]);
 assert.ok(inspect('이번 경기는 상대 구단의 원정 참가 포기로 인해 치러지지 않았다.').includes('unsupported-forfeit-detail'));
 assert.ok(inspect('상대 전적에서 실제 경기로 치러진 경기는 4라운드 1경기에 불과하다.').length);
 assert.ok(inspect('승점 10점을 확보하면 승격 확률은 모형 추정치 2.9%다.').includes('unqualified-model-claim'));
});
test('targeted sentence punctuation protects adjacent prose, numbers and paragraph boundaries',()=>{
 const original={title:'경기',subtitle:'',paragraphs:['첫 경기다. 모형 값은 2.9%였다.','F.C.의 결과는 확정됐다。 다음 문장이다.']};
 const issues=[{id:'p0s0'},{id:'p1s0'}];
 const revised=applyNativeEdits(original,issues,{edits:[{id:'p0s0',text:'경기 내용이다'},{id:'p1s0',text:null}]});
 assert.deepEqual(revised.paragraphs,['경기 내용이다. 모형 값은 2.9%였다.','다음 문장이다.']);
 assert.equal(compareNativeCopies(original,revised,issues).sentencePreservation,1);
 assert.ok(compareNativeCopies(original,{...revised,paragraphs:['경기 내용이다. 모형 값은 3.9%였다.','다음 문장이다.']},issues).sentencePreservation<1);
});
test('retention fallback resumes only when the old protected sentence can be recovered exactly',()=>{
 const original=structuredClone(native);
 const first=articleUnits(original).find(u=>u.id==='p0s0');
 const paragraph=original.paragraphs[0];
 const revised={...original,paragraphs:['등록된 맞대결 결과였다'+paragraph.slice(first.to),...original.paragraphs.slice(1)]};
 const task={phase:'fallback',reason:'unaffected-copy-changed',original,revised,originalIssues:[{id:first.id}]};
 const recovered=restoreMissingRepairBoundary(task,plan);
 assert.equal(recovered?.phase,'reaudit');
 assert.equal(recovered?.boundaryPrevious.revised,revised);
 assert.equal(restoreMissingRepairBoundary({...task,revised:{...revised,paragraphs:[revised.paragraphs[0].replace('승자는','패자는'),...revised.paragraphs.slice(1)]}},plan),null);
});

test('current failed repair gets one new draft and still needs an independent audit',async()=>{
  const {store,next,initial}=setup();
  const calls=[1,2,3].map(i=>({at:now-i*60000,provider:'groq',phase:'repair',status:'invalid-response'}));
  initial.hybridEditorial={version:1,usage:[],jobs:{},benchmark:{},native:{benchmarks:{},jobs:{
    [registered.id]:{key:plan.key,policy:NATIVE_POLICY,reliability:RELIABILITY_VERSION,phase:'fallback',reason:'repair-failed',calls,original:native}
  }}};
  const manual={...structuredClone(registered),id:'analysis:league:column',article:{...base,id:'analysis:league:column',type:'column'}};
  next.ledger.articles.push(manual);
  const phases=[];
  let ms=now;
  await improveNativeArticles({old:await store.read(),next,store,config,clock:()=>ms,generate:async(provider,prompt)=>{
    ms+=61000;
    phases.push([provider.id,modelPromptPhase(prompt)]);
    return modelPromptPhase(prompt)==='draft'?ok(native):ok(audit(native));
  }});
  const job=next.hybridEditorial.native.jobs[registered.id];
  assert.deepEqual(phases.map(row=>row[1]),['draft','audit']);
  assert.notEqual(phases[0][0],phases[1][0]);
  assert.equal(job.phase,'published');
  assert.equal(job.freshDraftV4,true);
  assert.deepEqual(job.previousAttempt.calls,calls);
  assert.ok(!next.hybridEditorial.native.jobs[manual.id]);
});

test('a 995-character cup preview fits the new range but an unsupported score still fails',()=>{
  const cup=snap.facts.find(f=>f.resolved&&f.kind==='match'&&['faCup2627','mmbelwaCup'].includes(f.competition)&&!f.result&&!f.postponed&&!f.cancelled);
  assert.ok(cup);
  const article=renderArticle({fact:cup,type:'fixture',id:cup.id,level:'high',points:80}).article;
  const preview=nativePlan({...registered,id:cup.id,sourceFactId:cup.id,sourceFact:cup,article},snap);
  assert.ok(preview.minimum<995);
  assert.equal(preview.desired[0],1000);
  assert.ok(verifyNativeAudit(native,preview,audit(native)).status!=='accepted');
});

test('oversize repair keeps required, referenced and fixture evidence intact',()=>{
 const extra=(id,kind,required=false)=>({id,kind,data:['경기 기록 '+id+'의 원문'],required});
 const kind='calculated-and-reported-context';
 const facts=[extra('A','fixture'),extra('B',kind,true),extra('C',kind),extra('D','recorded-context'),
   {...extra('E',kind),data:['추가 맥락'.repeat(800)]}];
 const issues=[{id:'p2s0',reason:'deterministic-conflict',cited:['C'],refs:['D']}];
 const prompt=repairPrompt(native,{...plan,facts},issues);
 const original=structuredClone(prompt);
 const fitted=fitRepairPrompt(config.groq,prompt,350);
 assert.ok(reserveUnits(config.groq,prompt,350).tokens>6400);
 assert.ok(reserveUnits(config.groq,fitted,350).tokens<=6400);
 assert.deepEqual(JSON.parse(fitted.data),{...JSON.parse(prompt.data),facts:facts.slice(0,4)});
 assert.deepEqual(prompt,original);
 assert.equal(fitRepairPrompt(config.groq,fitted,350),fitted);
});

test('a failed targeted repair retries one sentence and waits for an independent reviewer',async()=>{
 const {store,next,initial}=setup();
 const ids=['p2s0','p3s0'];
 const issues=ids.map(id=>({id,reason:'independent-rejection'}));
 const edits=ids.map(id=>({id,text:articleUnits(native).find(u=>u.id===id).text.replace(/다\.$/u,'다는 점을 확인할 수 있다.')}));
 const revised=applyNativeEdits(native,issues,{edits});
 const prior={phase:'repair',provider:'cloudflare',at:now-600000,status:'invalid-response',validation:'invalid-targeted-edit'};
 initial.hybridEditorial={version:1,usage:[],jobs:{},benchmark:{},native:{version:NATIVE_VERSION,benchmarks:{},jobs:{
   [fixture.id]:{key:plan.key,policy:NATIVE_POLICY,reliability:RELIABILITY_VERSION,phase:'repair',original:native,
    writer:'cloudflare',verifier:'gemini',models:{writer:models.cloudflare,verifier:models.gemini},
    calls:[prior],issues,originalIssues:issues}
 }}};
 const batches=[],events=[];
 let ms=now;
 const routes={cloudflare:config.cloudflare,gemini:config.gemini};
 await improveNativeArticles({old:await store.read(),next,store,config:routes,report:x=>events.push(x),clock:()=>ms,generate:async(provider,prompt)=>{
   ms+=61000;
   if(provider.id==='gemini')return {status:'unavailable'};
   const data=JSON.parse(prompt.data);
   const spec=prompt.schema.properties.edits;
   assert.equal(spec.minItems,1);
   assert.equal(spec.maxItems,1);
   assert.deepEqual(spec.items.properties.id.enum,[ids[batches.length]]);
   if(!batches.length)assert.ok(data.retry);
   batches.push(data.issues.map(i=>i.id));
   return ok({edits:[edits[batches.length-1]]});
 }});
 assert.deepEqual(batches,ids.map(id=>[id]));
 assert.deepEqual(next.ledger.articles[0].article.ko,base.ko);
 assert.deepEqual(next.hybridEditorial.native.jobs[fixture.id].revised,revised);
 const queue=events.find(e=>e.event==='chiteko-native-queue');
 assert.equal(queue.queueDepth.correction,1);
 assert.equal(queue.remainingByStage['independent-audit'],1);
 assert.equal(queue.remaining,Object.values(queue.remainingByStage).reduce((n,v)=>n+v,0));
 ms+=600000;
 await improveNativeArticles({old:await store.read(),next,store,config:routes,clock:()=>ms,generate:async(provider,prompt)=>{
   assert.equal(provider.id,'gemini');
   assert.equal(modelPromptPhase(prompt),'audit');
   return ok(audit(revised));
 }});
 assert.deepEqual(next.ledger.articles[0].article.ko,revised);
});

test('a title or a sole paragraph sentence must be rewritten instead of deleted',()=>{
 const copy={...native,paragraphs:['경기 결과다.']};
 const textRule=id=>repairPrompt(copy,plan,[{id,reason:'repeated-copy'}],{structured:true})
   .schema.properties.edits.items.properties.text;
 for(const id of ['title','p0s0'])assert.deepEqual(textRule(id),{type:'string'});
 assert.ok(textRule('subtitle').anyOf.some(option=>option.type==='null'));
});

test('published result headline cannot regress into a pre-match revenge preview',()=>{
  const id='league:utd-2026.m-mbelwa-warriors-fc.raiply-fc';
  const actualSnap=snapshot(source,{observedAt:'2026-12-29T22:01:17.994Z'});
  const fact=actualSnap.facts.find(f=>f.id===id);
  assert.deepEqual(fact.result.score,[3,0]);
  const article=renderArticle({id,type:'result',fact,level:'high',points:92}).article;
  const entry={id,sourceFactId:id,status:'active',article,sourceFact:fact,publishedAt:at,
    updatedAt:at,visibleSince:at,history:[],phases:['result']};
  const brief=nativePlan(entry,actualSnap);
  const baseline=structuredClone(article.ko),english=structuredClone(article.en);
  const bad={title:'음벨와 워리어스, 라이플리 상대로 리벤지 나선다',
    subtitle:'음벨와 워리어스 FC와 라이플리 FC의 NRFA 리그 원 경기 결과',paragraphs:[
    '음벨와 워리어스 FC와 라이플리 FC가 2026년 12월 28일에 NRFA 리그 원 경기를 치렀다. 이 경기에서 음벨와 워리어스 FC가 라이플리 FC를 상대로 3대 0 승리를 거두며 리그 승점 3점을 획득했다.',
    '양 팀은 앞서 2026년 10월 4일 같은 대회 13라운드에서 맞붙었다. 당시 경기는 음벨와 워리어스 기준 0대 2 스코어로 라이플리 FC가 승리했다.']};
  assert.deepEqual(localNativeIssues(bad,brief).find(i=>i.id==='title'),{id:'title',reason:'result-preview-headline'});
  const review={units:articleUnits(bad).map(u=>({id:u.id,status:'supported',refs:brief.facts.map(f=>f.id)})),missing:[]};
  assert.ok(verifyNativeAudit(bad,brief,review).issues.some(i=>i.id==='title'&&i.reason==='result-preview-headline'));
  assert.ok(!localNativeIssues({...bad,title:'음벨와 워리어스, 라이플리 3-0 완승으로 설욕'},brief).some(i=>i.id==='title'));
  assert.ok(!localNativeIssues({...bad,title:'음벨와 워리어스, 라이플리 3-0 승리… 다음 상대 설욕에 나선다'},brief).some(i=>i.id==='title'));
  assert.ok(!localNativeIssues(bad,{...brief,type:'schedule'}).some(i=>i.reason==='result-preview-headline'));
  entry.hybrid={edition:NATIVE_VERSION,key:brief.key,output:fingerprint(bad),baseline};
  entry.article.ko=bad;
  const acceptedAt='2026-12-30T00:00:00.000Z';
  maintainHybridRevisions({articles:[entry],snapshot:actualSnap},acceptedAt);
  assert.deepEqual(entry.article.ko,baseline);
  assert.deepEqual(entry.article.en,english);
  assert.equal(entry.publishedAt,at);
  assert.equal(entry.visibleSince,at);
  assert.equal(entry.updatedAt,acceptedAt);
  assert.equal(entry.hybrid,undefined);
  assert.deepEqual(entry.history.at(-1).article.ko,bad);
});

test('draw-only FA Cup fixture rejects unsupported edition and finalized schedule claims, restoring its verified baseline',()=>{
 const actualSnap=snapshot(source,{observedAt:'2026-12-31T00:32:41.000Z'});
 const cases=[
  [11,'unconfirmed-fixture-schedule','대통령배 FA컵 32강전에서 익스트림 FC와 마프코 FC가 맞붙어 치열한 승부를 펼칠 예정이다. 이번 경기는 정해진 대회 일정에 따라 진행되는 32강 대진으로 축구 팬들의 큰 관심을 모으고 있다.'],
  [12,'unconfirmed-fixture-schedule','대통령배 FA컵 32강에서 톨레자 팜 FC와 카롱가 유나이티드 FC가 맞붙는다. 이번 경기는 두 팀의 맞대결 일정으로 편성이 완벽하게 완료되어 본격적인 대회 토너먼트 진출을 향한 중요한 일전을 앞두고 철저한 준비 과정이 진행되고 있다.'],
  [13,'unsupported-fa-edition','제32회 대통령배 FA컵 32강에서 송웨 보더 유나이티드 FC가 데자 사커 세인츠 FC를 상대로 경기를 가진다. 이 경기는 두 팀이 맞붙는 대진으로, 현재 일시와 장소는 공개되지 않았다.']
 ];
 const entries=[];
 const originals=new Map();
 for(const [number,reason,body] of cases){
   const id='faCup2627:fa-r32-'+number;
   const fact=actualSnap.facts.find(f=>f.id===id);
   assert.ok(fact);
   assert.equal(fact.date,null);
   const article=renderArticle({id,type:'fixture',fact,level:'low',points:30}).article;
   const entry={id,sourceFactId:id,status:'archived',article,sourceFact:fact,publishedAt:at,
      updatedAt:at,visibleSince:at,history:[],phases:['fixture']};
   const brief=nativePlan(entry,actualSnap);
   const baseline=structuredClone(article.ko),english=structuredClone(article.en);
   const bad={...baseline,paragraphs:[body]};
   assert.ok(localNativeIssues(bad,brief).some(i=>i.reason===reason));
   const review={units:articleUnits(bad).map(u=>({id:u.id,status:'supported',refs:brief.facts.map(f=>f.id)})),missing:[]};
   assert.ok(verifyNativeAudit(bad,brief,review).issues.some(i=>i.reason===reason));
   const control={...baseline,paragraphs:['대통령배 FA컵 32강 대진이 확정됐다. 현재 일시와 장소는 공개되지 않았다.']};
   assert.ok(!localNativeIssues(control,brief).some(i=>['unsupported-fa-edition','unconfirmed-fixture-schedule'].includes(i.reason)));
   const dated={...brief,facts:brief.facts.map(f=>f.kind==='fixture'?{...f,data:{...f.data,date:'2027-01-15'}}:f)};
   assert.ok(!localNativeIssues(bad,dated).some(i=>i.reason==='unconfirmed-fixture-schedule'));
   entry.hybrid={edition:NATIVE_VERSION,key:brief.key,output:fingerprint(bad),baseline};
   entry.article.ko=bad;
   originals.set(id,{baseline,english,bad});
   entries.push(entry);
 }
 const acceptedAt='2026-12-31T01:00:00.000Z';
 maintainHybridRevisions({articles:entries,snapshot:actualSnap},acceptedAt);
 for(const entry of entries){
   const {baseline,english,bad}=originals.get(entry.id);
   assert.deepEqual(entry.article.ko,baseline);
   assert.deepEqual(entry.article.en,english);
   assert.equal(entry.publishedAt,at);
   assert.equal(entry.visibleSince,at);
   assert.equal(entry.status,'archived');
   assert.equal(entry.updatedAt,acceptedAt);
   assert.equal(entry.hybrid,undefined);
   assert.deepEqual(entry.history.at(-1).article.ko,bad);
 }
});

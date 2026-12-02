import assert from 'node:assert/strict';
import test from 'node:test';
import {correctionAffectsCompetition} from './engine.mjs';
import {leagueCorrectionChangesRank} from './analysis.mjs';
import {getArchive,getFeed} from './ledger.mjs';
import {missingClubEvents} from './match-backfill.mjs';
import {scheduleHealth} from './recovery-health.mjs';
import {scheduleRoundups} from './schedule-roundup.mjs';
import {publicationTrigger} from './publication-trigger.mjs';
import {isNewsHidden,newsHideUntil,NEWS_HIDDEN_KEY} from '../../chiteko-news-popup.js';
import {validatePublicFeed} from '../../chiteko-public-feed.js';

const fixtureId='mmbelwaCup:mmbelwa-r1-14';
const resultId='faCup2627:north-playoff-1';
const instant='2026-12-01T02:00:00.000Z';
// Pinned published fixture/result metadata from publication 16.
const articles=[{"id":"mmbelwaCup:mmbelwa-r1-14","status":"active","type":"schedule","competition":"mmbelwaCup","club":true,"importance":"medium","points":48,"updatedAt":"2026-11-30T16:04:20.611Z","visibleSince":"2026-11-30T16:04:20.611Z","ko":{"title":"친테체 유나이티드·치주물루 유나이티드 맞대결 일정 안내","subtitle":"","paragraphs":[]},"en":{"title":"Chintheche United vs Chizumulu United fixture update","subtitle":"","paragraphs":[]},"links":[],"teams":["Chintheche United FC","Chizumulu United FC"],"eventDate":"2026-12-06","videoUploadedAt":null,"acceptedAt":"2026-11-30T16:04:20.611Z","firstPublishedAt":"2026-11-30T16:07:58.356Z"},{"id":"faCup2627:north-playoff-1","status":"active","type":"correction","competition":"faCup2627","club":false,"importance":"high","points":76,"updatedAt":"2026-11-30T14:58:59.249Z","visibleSince":"2026-11-30T14:58:59.249Z","ko":{"title":"[정정] 찬다말레, 에마즈위니에 3-0 완승","subtitle":"","paragraphs":[]},"en":{"title":"[Correction] Chandamale beat Emazwini 3-0","subtitle":"","paragraphs":[]},"links":[],"teams":["Emazwini FC","Chandamale FC"],"eventDate":"2026-11-29","videoUploadedAt":null,"acceptedAt":"2026-11-30T14:58:59.249Z","firstPublishedAt":"2026-11-30T15:02:48.182Z"}];
const live={version:1,preview:false,revision:'a'.repeat(64),sourceCommit:'b'.repeat(40),generatedAt:instant,publicationId:16,crestByTeam:{}};
const entry=(a,id=a.id)=>({id,sourceFactId:id,status:a.status,publishedAt:a.acceptedAt,updatedAt:a.updatedAt,
 visibleSince:a.visibleSince,phases:[],history:[],article:{...a,id}});
const state=articles=>({version:1,revision:1,updatedAt:instant,articles,aliases:[],review:[]});

test('Chintheche leads Chandamale correction using already-published article data',()=>{
 assert.equal(articles.length,2);
 const ledger=state(articles.map(a=>entry(a)));
 const [first]=getFeed(ledger,{now:instant});
 assert.equal(first.id,fixtureId);
 assert.equal(first.importance,'high');
 const correction=getArchive(ledger).find(a=>a.id===resultId);
 assert.equal(correction.importance,'low');
 assert.equal(correction.publishedAt,articles.find(a=>a.id===resultId).acceptedAt);
 const sameWinner={result:{score:[1,3],winner:'away'}};
 const changed={result:{score:[0,3],winner:'away'}};
 assert.equal(correctionAffectsCompetition(sameWinner,{...changed,competition:'faCup2627'}),false);
 assert.equal(correctionAffectsCompetition(sameWinner,{...changed,competition:'league'}),false);
 assert.equal(correctionAffectsCompetition(sameWinner,{result:{score:[3,0],winner:'home'},competition:'league'}),true);
});

test('same-winner score corrections need an actual rank change for promotion',()=>{
 const match={id:'league:target',kind:'match',competition:'league',resolved:true,postponed:false,home:'A FC',away:'B FC',
  result:{kind:'score',score:[4,0],winner:'home',pso:null}};
 const other={...match,id:'league:other',home:'C FC',result:{...match.result,score:[3,0]}};
 const teams=['A FC','B FC','C FC'].map(nameEn=>({nameEn}));
 const prior=score=>({...match,result:{...match.result,score}});
 const current={facts:[match,other]};
 assert.equal(leagueCorrectionChangesRank(prior([1,0]),match,current,teams),true);
 assert.equal(leagueCorrectionChangesRank(prior([5,0]),match,current,teams),false);
});

test('seven days and KST midnight use exclusive expiry',()=>{
 const now=Date.parse('2026-12-01T14:59:59.999Z');
 const storage={getItem:key=>{assert.equal(key,NEWS_HIDDEN_KEY);return String(newsHideUntil('today',now));}};
 assert.equal(newsHideUntil('today',now),now+1);
 assert.equal(isNewsHidden(storage,now),true);
 assert.equal(isNewsHidden(storage,now+1),false);
 assert.equal(newsHideUntil('week',now)-now,168*3600000);
 assert.equal(newsHideUntil('today',now+1),now+1+86400000);
 assert.equal(isNewsHidden({getItem:()=>{throw Error('Blocked');}},now),false);
});

test('public catalog and ledger projection support 8, 23, 100 and 1000 articles',()=>{
 for(const length of [8,23,100,1000]){
  const archive=Array.from({length},(_,i)=>({...articles[0],id:'league:archive-'+i,status:'archived'}));
  const publicFeed={...live,articles:[],archive};
  assert.equal(validatePublicFeed(publicFeed).archive.length,length);
  assert.equal(getArchive(state(archive.map(a=>entry(a)))).length,length);
 }
});

test('verified missing club fixtures are selected once, including existing aliases',()=>{
 const fact={id:fixtureId,kind:'match',club:true,resolved:true,competition:'mmbelwaCup',date:'2026-12-05',time:'13:30'};
 const snapshot={facts:[fact,{...fact,id:'other',club:false},{...fact,id:'unknown-date',date:null}]};
 const ledger={snapshot:{},articles:[],aliases:[]};
 assert.deepEqual(missingClubEvents(snapshot,ledger,instant).map(e=>[e.id,e.type]),[[fixtureId,'fixture']]);
 assert.deepEqual(missingClubEvents(snapshot,{...ledger,aliases:[{source:fixtureId}]},instant),[]);
});

test('scheduler reports trigger gap separately from runner wait',()=>{
 const runs=['2026-12-01T03:49:33.000Z','2026-12-01T01:55:33.000Z'].map(created_at=>({
  event:'schedule',head_branch:'main',status:'completed',conclusion:'success',created_at,run_started_at:created_at
 }));
 const health=scheduleHealth(runs,Date.parse('2026-12-01T05:43:34.000Z'));
 assert.equal(health.status,'delayed');
 assert.equal(health.gapMinutes,114);
 assert.equal(health.queueMinutes,0);
});

test('only fresh scheduled monitor failure with verified delayed cron can recover',async()=>{
 const repo='Chizumulu/UTD';
 const run={path:'.github/workflows/chiteko-news-schedule-monitor.yml',head_repository:{full_name:repo},
  head_branch:'main',status:'completed',conclusion:'failure',event:'schedule',head_sha:'a'.repeat(40),
  id:123,updated_at:instant};
 const env={GITHUB_EVENT_NAME:'workflow_run',GITHUB_TOKEN:'test'};
 const now=Date.parse(instant);
 const payload=overrides=>({action:'completed',repository:{full_name:repo},workflow_run:{...run,...overrides}});
 const scheduled=created_at=>({event:'schedule',head_branch:'main',status:'completed',conclusion:'success',created_at});
 const check=(patch,runs)=>publicationTrigger(env,{now,readEvent:()=>payload(patch),fetcher:async url=>{
  assert.match(url,/actions\/workflows\/chiteko-news-production\.yml\/runs/);
  return Response.json({workflow_runs:runs});
 }});
 assert.deepEqual(await check({},[scheduled('2026-12-01T00:06:00.000Z')]),{mode:'full',reason:'schedule-recovery',sourceRunId:123});
 assert.equal((await check({},[scheduled('2026-12-01T01:58:00.000Z')])).mode,'skip');
 assert.equal((await check({},[])).mode,'skip');
 for(const patch of [{event:'workflow_dispatch'},{conclusion:'success'},{updated_at:'2026-12-01T01:44:59.000Z'},
  {head_repository:{full_name:'fork/UTD'}}]){
  const result=await publicationTrigger(env,{now,readEvent:()=>payload(patch),fetcher:()=>assert.fail('Unexpected schedule lookup')});
  assert.equal(result.mode,'skip');
 }
});

test('schedule roundup groups a verified same-competition batch and leaves club fixtures independent',()=>{
 const fact={kind:'match',resolved:true,competition:'mmbelwaCup',date:'2026-12-05',time:'13:30',round:'R1'};
 const facts=[
  {...fact,id:'mmbelwaCup:a',home:'Home FC',away:'Away FC',club:false},
  {...fact,id:'mmbelwaCup:b',home:'Other FC',away:'Third FC',club:false},
  {...fact,id:'mmbelwaCup:c',home:'Chizumulu United FC',away:'Fourth FC',club:true},
 ];
 const events=facts.map(fact=>({type:'schedule',fact}));
 const [group]=scheduleRoundups(events,[],{facts},instant);
 assert.deepEqual(group.article.evidence.members,[facts[0].id,facts[1].id]);
 assert.equal(group.article.en.paragraphs.length,2);
 const [remade]=scheduleRoundups([], [{id:group.id,article:group.article,status:'active'}],{facts},instant);
 assert.deepEqual(remade,group);
});

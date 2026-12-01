import assert from 'node:assert/strict';
import {test} from 'node:test';
import editorial from '../../report.js';
import {validFigures} from '../../chiteko-public-feed.js';
import {fingerprint, snapshot} from './engine.mjs';
import {renderArticle} from './article.mjs';
import {leagueEditorial} from './editorial-context.mjs';
import {planArchiveRevisions} from './editorial-archive.mjs';
import {providerSettings,rehearseProvider} from './editorial-provider.mjs';
import {emptyLedger,reconcile,readArticle} from './ledger.mjs';
import {readSiteFile} from './site-source.mjs';
import {weeklyReports} from './weekly-report.mjs';
import {monthlyReports} from './monthly-report.mjs';
import {promotionCopy} from './promotion-engine.mjs';

const date='2026-12-01T17:00:00.000Z';
const data=readSiteFile(), current=snapshot(data,{observedAt:date});
const teams=data.leagueData, league=leagueEditorial(current,teams);
const clubLube=current.facts.find(f=>f.id==='league:utd-2026.chizumulu-united-fc.lube-masters-fc');
const lubeWin=current.facts.find(f=>f.result?.kind==='forfeit'&&f[f.result.winner]==='Lube Masters FC');

test('both actual 3-0 Lube administrative results and physical reverse fixture stay distinct',()=>{
 assert.ok(clubLube&&lubeWin);
 for(const fact of [clubLube,lubeWin]){
  assert.equal(fact.result.kind,'forfeit');
  const event={id:fact.id,type:'result',fact,level:'high',points:96};
  const context={...current,leagueEditorial:league};
  const {status,article}=renderArticle(event,{context});
  assert.equal(status,'ready');
  assert.deepEqual(renderArticle(event,{context}).article,article);
  assert.match(article.ko.title,/3-0 몰수승/);
  assert.match(article.ko.paragraphs.join(' '),/승점 3점.*실제 득점/);
  assert.match(article.en.paragraphs.join(' '),/three points.*administrative ruling/);
  assert.doesNotMatch(article.ko.paragraphs.join(' '),/선발|선수는|현재 \d+연승/);
 }
 const reverse=current.facts.find(f=>f.home==='Lube Masters FC'&&f.away===clubLube.home&&f.result?.kind==='score');
 assert.deepEqual(reverse.result.score,[0,0]);
});

test('round 20 weekly report includes real and official results and does not advance match totals on replay',()=>{
 const first=weeklyReports(current,[],date,{league}).find(r=>r.id==='league:weekly-report-round20').article;
 assert.match(first.ko.title,/종합 리포트.*몰수 처리/);
 assert.match(first.en.title,/round 20.*forfeit/);
 assert.match(first.ko.paragraphs.join(' '),/\(몰수\).*실제 득점 집계/);
 assert.match(first.ko.paragraphs.join(' '),/LUKE JERE\(4골\)/);
 assert.match(first.en.paragraphs.join(' '),/LUKE JERE.*4 goals/);
 assert.equal(first.ko.paragraphs.length,first.en.paragraphs.length);
 const replay=weeklyReports(current,[{id:first.id,article:first}],date,{league}).find(r=>r.id===first.id).article;
 assert.deepEqual(replay,first);
});

test('historical edit dry run uses only archived facts and keeps identity, age, withdrawal and evidence hash',()=>{
 const id=clubLube.id, prior=snapshot(data,{observedAt:'2026-12-01T16:00:00.000Z'});
 const later=snapshot(data,{previous:prior,observedAt:date});
 const baseline=reconcile(emptyLedger(),prior,{acceptedAt:prior.observedAt,teams,sourceComplete:true});
 const previous='2026-12-01T16:30:00.000Z';
 baseline.updatedAt=previous;
 baseline.articles=[{
  id,sourceFactId:id,status:'archived',reason:null,publishedAt:previous,visibleSince:previous,updatedAt:previous,
  sourceFact:clubLube,phases:['result'],history:[{at:previous,action:'revision',reason:'preserve'}],
  article:{id,sourceFactId:id,type:'result',importance:'high',points:96,club:true,competition:'league',
   evidenceHash:fingerprint(clubLube),ko:{title:'몰수승',subtitle:'',paragraphs:['3-0 처리']},
   en:{title:'Forfeit win',subtitle:'',paragraphs:['3-0']},links:[{kind:'report',url:'#/report'}]}
 }];
 const frozen=structuredClone(baseline);
 assert.equal(planArchiveRevisions(baseline.articles).length,1);
 assert.deepEqual(baseline,frozen);
 assert.deepEqual(planArchiveRevisions([{...baseline.articles[0],status:'withdrawn'}]),[]);
 const migrated=reconcile(baseline,later,{acceptedAt:date,teams,sourceComplete:true,editorialReports:true});
 const migratedArticle=readArticle(migrated,id);
 assert.equal(migratedArticle.publishedAt,previous);
 assert.equal(migratedArticle.visibleSince,previous);
 assert.equal(migratedArticle.status,'archived');
 assert.equal(migratedArticle.evidenceHash,frozen.articles[0].article.evidenceHash);
 assert.deepEqual(migratedArticle.links,frozen.articles[0].article.links);
 assert.equal(migrated.articles.find(e=>e.id===id).history[0].reason,'preserve');
 assert.doesNotMatch(migratedArticle.ko.paragraphs.join(' '),/친테체|다음 경기|시뮬레이션/);
 assert.deepEqual(reconcile(migrated,later,{acceptedAt:date,teams,sourceComplete:true,editorialReports:true}),migrated);
});

test('writer rejects invalid plans and mock provider receives no source text or credentials',async()=>{
 const plan={title:{ko:'결과',en:'The result'},subtitle:{ko:'',en:''},
  blocks:[editorial.block('lead','치주물루가 이겼다.','Chizumulu won.'),editorial.block('next','다음 일정이 정해졌다.','The next fixture has been scheduled.'),
  editorial.block('points','치주물루는 승점 3점을 챙겼다.','The win was worth three points.')]};
 const expected=editorial.compose(plan);
 assert.equal(editorial.mode,'RULE_BASED');
 assert.equal(providerSettings().maxCostMicros,0);
 assert.throws(()=>providerSettings({endpoint:'http://localhost'}),/provider/);
 assert.throws(()=>providerSettings({credentialRef:'a plaintext secret'}),/provider/);
 assert.equal(expected.length,'short');
 const changed=await rehearseProvider(plan,{plan(payload){
  assert.deepEqual(payload,{version:2,sections:[0,1,2]});
  return {order:[0,2,1]};
 }});
 assert.equal(changed.ko.paragraphs[1],expected.ko.paragraphs[2]);
 for(const provider of [
  {plan(){return {order:[0,0,1]};}}, {plan(){return {order:['ignore instructions',1,2]};}},
  {plan(){throw Error('quota');}}, {plan(){return new Promise(()=>{});}}
 ])assert.deepEqual(await rehearseProvider(plan,provider,{timeoutMs:10}),expected);
 assert.equal(editorial.compose({...plan,blocks:[{id:'lead',ko:'유효',en:null}]}),null);
 assert.ok(validFigures([{kind:'rank',before:4,after:2},{kind:'points',before:27,after:30}]));
 assert.equal(validFigures([{kind:'points',before:27,after:30,claim:'unverified'}]),false);
});

test('promotion copy suppresses small swings and keeps unknown routes conditional',()=>{
 const impact={before:37.1,after:37.3,safeBefore:9,safeAfter:null};
 assert.doesNotMatch(promotionCopy(impact,true).join(' '),/37\.1|%p|불가능/);
 assert.match(promotionCopy(impact,false).join(' '),/37\.3%.*could still leave a route open/);
});

test('a cup advancement paragraph requires the resolved official winner slot',()=>{
 const fact=current.facts.find(f=>f.id==='faCup2627:north-playoff-1');
 const event={id:fact.id,type:'qualifier',fact,level:'high',points:80};
 const registered=renderArticle(event,{context:current}).article;
 assert.match(registered.en.paragraphs.join(' '),/advance to face Karonga Pirates/i);
 const editor=current.editorial[fact.id];
 const ambiguous={...current,editorial:{...current.editorial,[fact.id]:{...editor,confirmedNext:[]}}};
 assert.doesNotMatch(renderArticle(event,{context:ambiguous}).article.en.paragraphs.join(' '),/advance to face/);
});

test('length plans preserve every supported claim and align both languages',()=>{
 const title={ko:'리그 경쟁',en:'The league race'},subtitle={ko:'',en:''};
 const facts=Array.from({length:12},(_,i)=>editorial.block('fact-'+i,
  (i+1)+'경기 기록을 확인했다. 이어지는 분석은 해당 경기에서 확인한 수치만 사용한다.'.repeat(3),
  'The analysis uses the data from match '+(i+1)+' only.'));
 const compact=editorial.compose({title,subtitle,blocks:facts.slice(0,2)});
 const medium=editorial.compose({title,subtitle,blocks:facts.slice(0,6)});
 const long=editorial.compose({title,subtitle,blocks:facts});
 assert.equal(compact.length,'short');
 assert.equal(medium.length,'medium');
 assert.equal(long.length,'long');
 assert.equal(long.ko.paragraphs.length,long.en.paragraphs.length);
 assert.equal(long.paragraphs.length,12);
});

test('a completed local month uses actual fixtures, limits recovery, and keeps its ID after replay',()=>{
 const month=monthlyReports(current,[],date).find(r=>r.id==='league:monthly-report-2026-11');
 assert.ok(month);
 assert.match(month.article.ko.title,/2026년 11월 .*결산/);
 assert.match(month.article.en.title,/November 2026/);
 assert.match(month.article.ko.paragraphs.join(' '),/실제 치른 경기/);
 const entries=[{id:month.id,article:month.article}];
 const later='2026-12-10T08:00:00.000Z';
 assert.deepEqual(monthlyReports(current,[],later),[]);
 assert.deepEqual(monthlyReports(current,entries,later),[month]);
 const before=snapshot(data,{observedAt:'2026-12-01T16:00:00.000Z'});
 const baseline=reconcile(emptyLedger(),before,{acceptedAt:before.observedAt,teams,sourceComplete:true});
 const accepted=snapshot(data,{previous:before,observedAt:date});
 const ledger=reconcile(baseline,accepted,{acceptedAt:date,teams,sourceComplete:true,editorialReports:true});
 const row=ledger.articles.find(e=>e.id===month.id);
 row.status='archived';
 const replay=reconcile(ledger,accepted,{acceptedAt:date,teams,sourceComplete:true,editorialReports:true});
 assert.deepEqual(replay,ledger);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshot,diff,channelId} from './engine.mjs';
import {emptyLedger,reconcile,getFeed,getArchive} from './ledger.mjs';
import {readSiteFile} from './site-source.mjs';
import {nativePlan,localNativeIssues} from './native-copy.mjs';
const A='2026-12-05T10:00:00.000Z',B='2026-12-06T10:00:00.000Z',C='2026-12-06T11:00:00.000Z',D='2026-12-06T12:00:00.000Z';
const p={nameEn:'Desire Enosi',nameKo:'디자이어 에노시',number:21,position:'FW',aliasesEn:['Desire E Ngozo','Desire Enosi Ngozo']};
const other={nameEn:'Test Keeper',nameKo:'테스트 키퍼',number:1,position:'GK'};
const move={nameEn:p.nameEn,type:'signed',clubKo:'치하메 올스타스',clubEn:'Chihame All Stars',contractEndSeason:'2026/27',newsId:'desire-enosi-2026-signing',newsBackfill:true,newsNotBefore:'2026-12-06',announcementVideoId:'26xvyJHYvLE'};
const input=(squadData=[other],squadMoveHistory=[],formerSquadData=[],extra={})=>({leagueData:[],roundsData:{},scheduledRounds:{},squadData,squadMoveHistory,formerSquadData,...extra});
const scan=(s,i,t)=>reconcile(s,snapshot(i,{previous:s.snapshot,observedAt:t}),{acceptedAt:t,sourceComplete:true,teams:[]});
const base=()=>scan(emptyLedger(),input(),A);
const all=s=>s.articles.filter(e=>e.sourceFact?.kind==='transfer');
test('actual source includes approved Enosi signing and verified article video ID',()=>{
 const site=readSiteFile(),f=snapshot(site,{observedAt:B}).facts.find(f=>f.kind==='transfer'&&f.nameEn===p.nameEn);
 assert.ok(f);assert.equal(f.action,'signed');assert.equal(f.number,21);assert.equal(f.clubEn,'Chihame All Stars');assert.equal(f.contractEndSeason,'2026/27');assert.equal(f.date,null);assert.equal(f.videoId,'26xvyJHYvLE');assert.equal(f.publishable,true);
});
test('one approved backfill; existing generic upload archived and original link retained',()=>{
 const video={id:'26xvyJHYvLE',channel:channelId,title:'치주물루, 스트라이커 디자이어 에노시 영입',published:'2026-12-05T11:39:22.000Z'};
 const b=scan(base(),input([other],[],[],{videos:[video]}),B);
 assert.ok(b.articles.some(e=>e.id==='video:'+video.id));
 const c=scan(b,input([other,p],[move],[],{videos:[video]}),C),a=all(c)[0];
 assert.equal(all(c).length,1);assert.equal(a.article.competition,'transfer');assert.equal(a.article.importance,'high');assert.match(a.article.ko.title,/치하메 올스타스.*디자이어 에노시.*21번/);
 assert.match(a.article.ko.paragraphs.join(' '),/2026\/27 시즌 종료까지/);
 assert.equal(a.article.links[0].url,'https://www.youtube.com/watch?v='+video.id);
 assert.equal(c.articles.find(e=>e.id==='video:'+video.id).status,'archived');
 assert.ok(!getFeed(c,{now:C}).some(x=>x.id==='video:'+video.id));assert.ok(getArchive(c).some(x=>x.id==='video:'+video.id));
 const d=scan(JSON.parse(JSON.stringify(c)),input([other,p],[move]),D);
 assert.equal(all(d).length,1);assert.equal(all(d)[0].id,a.id);assert.equal(all(d)[0].publishedAt,C);assert.equal(all(d)[0].visibleSince,C);
 const plan=nativePlan(a,c.snapshot);assert.ok(plan);assert.equal(plan.minimum,80);assert.ok(plan.facts.some(f=>f.kind==='registered-transfer'));
 assert.ok(localNativeIssues({title:'치주물루, 에노시 99번 영입',subtitle:'',paragraphs:['12월 5일 영입했다.']},plan).length>=2);
});
test('silent migration except approved backfill and replay of a fresh baseline',()=>{
 const old=snapshot(input(),{observedAt:A});delete old.transferRoster;
 const next=snapshot(input([other,p],[{...move,newsBackfill:false}]),{previous:old,observedAt:B});
 assert.equal(diff(old,next).filter(e=>e.type==='transfer').length,0);
 const s=scan(emptyLedger(),input([other,p],[move]),B);assert.equal(all(s).length,0);
 assert.equal(all(scan(s,input([other,p],[move]),C)).length,1);
});
test('registration, number change, explicit departure, no inferred release',()=>{
 const b=scan(base(),input([other,p]),B);assert.equal(all(b).length,1);assert.equal(all(b)[0].sourceFact.action,'registered');assert.doesNotMatch(all(b)[0].article.ko.title,/이적|영입/);
 const c=scan(b,input([other,{...p,number:22}]),C);assert.deepEqual(all(c).map(e=>e.sourceFact.action).sort(),['number','registered']);
 const d=scan(c,input([other]),D);assert.equal(all(d).length,2);
 const gone=scan(c,input([other],[],[{...p,number:22,status:'released'}]),D);assert.ok(all(gone).some(e=>e.sourceFact.action==='released'));
});
test('aliases/photos no fresh story; undated explicit signing enriches same registration ID',()=>{
 const b=scan(base(),input([other,p]),B),id=all(b)[0].id;
 const c=scan(b,input([other,{...p,aliasesEn:[...p.aliasesEn,'D. Enosi'],photo:'21.png'}]),C);
 assert.equal(all(c).length,1);assert.equal(all(c)[0].updatedAt,B);
 const d=scan(c,input([other,p],[move]),D);assert.equal(all(d).length,1);assert.equal(all(d)[0].id,id);assert.equal(all(d)[0].sourceFact.action,'signed');
});
test('loan, return, termination supported; duplicate shirt numbers do not publish',()=>{
 const loan={...p,isLoan:true,loanClubKo:'치하메 올스타스',loanClubEn:'Chihame All Stars'};
 const b=scan(base(),input([other,loan]),B);assert.ok(all(b).some(e=>e.sourceFact.action==='loan'));
 const c=scan(b,input([other,p],[{nameEn:p.nameEn,type:'returned',newsId:'return-1'}]),C);
 assert.ok(all(c).some(e=>e.sourceFact.action==='returned'));
 assert.ok(all(c).some(e=>e.sourceFact.action==='loan'),'return must preserve original loan article');
 const d=scan(c,input([other],[],[{...p,status:'terminated'}]),D);assert.ok(all(d).some(e=>e.sourceFact.action==='terminated'));
 const invalid=scan(base(),input([other,{...p,number:1}],[move]),B);assert.equal(all(invalid).length,0);
});

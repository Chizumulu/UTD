import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedGoals,cupRelevance} from './editorial-evidence.mjs';
import {snapshot,importance,CLUB} from './engine.mjs';
import {emptyLedger,reconcile,readArticle,getFeed} from './ledger.mjs';
import {readSiteFile} from './site-source.mjs';
const A='2026-11-30T08:00:00.000Z',B='2026-11-30T09:00:00.000Z',C='2026-11-30T10:00:00.000Z',D='2026-11-30T11:00:00.000Z';
const teams=[CLUB,'Other FC','Third FC','Fourth FC'].map(nameEn=>({nameEn}));
const match={fixtureId:'other-third',homeEn:'Other FC',awayEn:'Third FC',kickoffDate:'2026-11-29',kickoffTime:'15:00'};
const result={...match,homeScore:6,awayScore:1,scorersHome:'LUKE JERE (4골), KELTON MHONE (2골)',scorersAway:'Player C'};
const mine={fixtureId:'club-fourth',homeEn:CLUB,awayEn:'Fourth FC',kickoffDate:'2026-11-29',kickoffTime:'15:00',homeScore:1,awayScore:0};
const source=(m,club=mine)=>({leagueData:teams,roundsData:{round16:[m,club]},scheduledRounds:{}});
const apply=(state,s,at)=>reconcile(state,snapshot(s,{previous:state.snapshot,observedAt:at}),{acceptedAt:at,teams,sourceComplete:true,editorialReports:true});
test('verified goals reconcile counts, reject unknown, duplicate, undercount and overcount',()=>{
 assert.deepEqual(verifiedGoals(result.scorersHome,6),[{name:'LUKE JERE',count:4},{name:'KELTON MHONE',count:2}]);
 for(const [text,total] of [['A (2골), A (2골)',4],['A (2골)',3],['A (4골)',3],['미상',1],['A (OG)',1]])assert.deepEqual(verifiedGoals(text,total),[]);
});
test('cup priority follows direct club, league aliases and explicit winner dependency only',()=>{
 const rows=[{id:'mine',home:CLUB,away:'A FC'},{id:'upstream',home:'B FC',away:'C FC'},{id:'next',homeWinnerOf:'mine',awayWinnerOf:'upstream'},{id:'league',home:'Other',away:'D FC'},{id:'unrelated',home:'Z FC',away:'X FC'}];
 const classify=cupRelevance({rounds:[{matches:rows}]},teams);
 assert.deepEqual(rows.map(classify),['club','related','related','related','other']);
 for(const competition of ['faCup2627','mmbelwaCup'])for(const type of ['result','qualifier','schedule','correction']){
  const score=(club,cupRelevance)=>importance(type,{club,competition},{impact:true,editorial:{cupRelevance}}).level;
  assert.equal(score(true,'club'),'high');assert.equal(score(false,'related'),'medium');assert.equal(score(false,'other'),'low');
 }
});
test('recent registered star article, same ID on corrections, report stable across restart',()=>{
 const a=apply(emptyLedger(),source(match),A);
 const b=apply(a,source(result),B);
 const id='league:'+match.fixtureId,reportId='league:weekly-report-round16';
 const article=readArticle(b,id),report=readArticle(b,reportId);
 assert.equal(article.importance,'high');assert.match(article.ko.title,/LUKE JERE 4골/);
 assert.match(article.en.paragraphs.join(' '),/KELTON MHONE scored 2 goals/);
 assert.equal(report.type,'weekly-report');assert.deepEqual(report.links,[{kind:'report',url:'#/report'}]);assert.match(report.ko.title,/16라운드/);
 const c=apply(JSON.parse(JSON.stringify(b)),source({...result,scorersHome:'LUKE JERE (2골), KELTON MHONE (4골)'}),C);
 assert.match(readArticle(c,id).ko.title,/KELTON MHONE 4골/);
 for(const k of [id,reportId]){assert.equal(readArticle(c,k).publishedAt,B);assert.equal(readArticle(c,k).visibleSince,B);}
 assert.equal(c.articles.filter(e=>e.id===reportId).length,1);
 const d=apply(c,source({...result,scorersHome:'LUKE JERE (4골), LUKE JERE (2골)'}),D);
 assert.doesNotMatch(readArticle(d,id).ko.title,/LUKE JERE/);
 assert.equal(readArticle(d,id).importance,'medium');
});
test('forfeits and future score never create player spotlight',()=>{
 const s=snapshot(source({...result,forfeit:true}),{observedAt:A});
 assert.equal(s.editorial['league:'+match.fixtureId],undefined);
 const future=snapshot(source({...result,kickoffDate:'2026-12-08'}),{observedAt:A});
 assert.equal(future.editorial['league:'+match.fixtureId],undefined);
});
test('actual registered Luke Jere and Raiply results, cup path and historical migration',()=>{
 const data=readSiteFile(),s=snapshot(data,{observedAt:A});
 const luke=s.facts.find(f=>f.home==="M'mbelwa Warriors FC"&&f.away==='Luviri FC'&&f.result?.score?.[0]===6);
 assert.ok(luke);assert.equal(s.editorial[luke.id].stars[0].name,'LUKE JERE');
 assert.equal(s.editorial[luke.id].stars[0].count,4);
 const raiply=s.facts.find(f=>f.home==='Chihame All Stars FC'&&f.away==='Raiply FC'&&f.result?.score?.[1]===5);
 assert.ok(raiply);assert.equal(s.editorial[raiply.id].stars[0].name,'DAVIE NGOMA');
 // The revised draw no longer sends the Masamba tie into Chizumulu's path.
 assert.equal(s.editorial['mmbelwaCup:mmbelwa-r1-10'].cupRelevance,'other');
 assert.equal(s.editorial['mmbelwaCup:mmbelwa-r1-14'].cupRelevance,'club');
 const pending=s.facts.find(f=>f.id==='mmbelwaCup:mmbelwa-r2-pending-chizumulu');
 assert.ok(pending&&!pending.resolved&&!pending.result);
 const old=structuredClone(s);delete old.editorial;
 const baseline=reconcile(emptyLedger(),old,{acceptedAt:A,sourceComplete:true,teams:data.leagueData});
 const next=reconcile(baseline,snapshot(data,{previous:old,observedAt:B}),{acceptedAt:B,sourceComplete:true,teams:data.leagueData,editorialReports:true});
 assert.ok(readArticle(next,luke.id));assert.ok(getFeed(next,{now:B,limit:Infinity}).some(a=>a.type==='weekly-report'));
});

test('a majority-confirmed round without club result is a partial report, not a fabricated result',()=>{
 const other={fixtureId:'third-fourth',homeEn:'Third FC',awayEn:'Fourth FC',kickoffDate:'2026-11-29',kickoffTime:'16:00',homeScore:1,awayScore:0};
 const pending={...mine};delete pending.homeScore;delete pending.awayScore;
 const input={leagueData:teams,roundsData:{round16:[result,other,pending]},scheduledRounds:{}};
 const initial=apply(emptyLedger(),input,A),next=apply(initial,input,B);
 const a=readArticle(next,'league:weekly-report-round16');
 assert.ok(a);assert.match(a.ko.title,/중간 리포트/);assert.match(a.ko.subtitle,/2\/3/);
 assert.equal(a.club,false);assert.equal(a.importance,'medium');
 assert.ok(a.ko.paragraphs.some(p=>p.includes('아직 확인되지 않은')));
 assert.ok(!a.ko.paragraphs.some(p=>p.includes(CLUB)));
});

test('early confirmed administrative result cannot suppress the recent weekly report',()=>{
 const future={...mine,kickoffDate:'2026-12-01',homeScore:3,awayScore:0,forfeit:true};
 const input=source(result,future);
 const initial=apply(emptyLedger(),input,A),next=apply(initial,input,B);
 const a=readArticle(next,'league:weekly-report-round16');
 assert.ok(a);assert.equal(a.eventDate,'2026-11-29');
 assert.match(a.ko.title,/종합 리포트/);
 assert.ok(a.ko.paragraphs.some(p=>p.includes('(몰수)')));
 assert.ok(getFeed(next,{now:B,limit:Infinity}).some(a=>a.type==='weekly-report'));
});

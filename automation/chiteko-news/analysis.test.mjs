import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {analyzeLeague,analysisCandidates,rankTable,renderAnalysis} from './analysis.mjs';
import {snapshot,CLUB} from './engine.mjs';
import {readSiteFile} from './site-source.mjs';
const teams=[{nameEn:CLUB,nameKo:'치주물루 유나이티드 FC'},{nameEn:'A FC',nameKo:'치바비 FC'},{nameEn:'B FC',nameKo:'비 팀 FC'},{nameEn:'C FC',nameKo:'시 팀 FC'}];
const A='A FC',B='B FC',C='C FC';
const at='2026-11-30T10:00:00.000Z',before='2026-11-29T10:00:00.000Z',cutoff='2026-11-01T00:00:00.000Z';
const match=(id,home,away,h,a,date='2026-11-20',kind='score',time='15:00')=>({id:'league:'+id,kind:'match',competition:'league',resolved:true,home,away,club:[home,away].includes(CLUB),date,time,postponed:false,result:{kind,score:[h,a],winner:h>a?'home':h<a?'away':null,pso:null}});
const snap=(facts,observedAt=at,issues=[])=>({version:1,cutoff,observedAt,facts,issues});
const row=(s,id)=>analyzeLeague(s,teams).table.find(r=>r.id===id);
const candidates=(a,b)=>analysisCandidates(snap(a,before),snap(b),teams);
test('official points, GD, played, administrative forfeits, no cup or live/unconfirmed results',()=>{
 const f=[match('1',CLUB,A,2,1),match('2',B,CLUB,0,0,'2026-11-21'),match('3',CLUB,C,3,0,'2026-11-22','forfeit'),{...match('4',CLUB,A,5,0),competition:'faCup2627'},{...match('5',CLUB,B,5,0),postponed:true},{...match('6',CLUB,B,5,0),result:null}];
 const x=row(snap(f),CLUB);assert.deepEqual([x.pts,x.played,x.gf,x.ga,x.gd,x.forfeits],[7,3,5,1,4,1]);assert.equal(x.form.sample,2);assert.equal(x.form.points,4);assert.equal(x.form.unbeaten,2);
});
test('three-way mini league and exact fallback, GD before head-to-head',()=>{
 const base=[A,B,C].map(id=>({id,pts:9,gf:5,ga:2}));
 const ms=[match('1',C,A,2,0),match('2',C,B,1,0),match('3',B,A,1,0)];
 assert.deepEqual(rankTable(base,ms).map(x=>x.id),[C,B,A]);
 assert.deepEqual(rankTable(base,[]).map(x=>x.id),[A,B,C]);
 assert.equal(rankTable([{...base[0],gf:6},base[1],base[2]],ms)[0].id,A);
});
test('same points and GD uses goals scored before head-to-head',()=>{
 const x=[{id:A,pts:5,gf:4,ga:2},{id:B,pts:5,gf:5,ga:3}];assert.equal(rankTable(x,[match('1',A,B,2,0)])[0].id,B);
});
test('rescheduled chronology based on kickoff rather than round or input order',()=>{
 const f=[{...match('late',CLUB,A,1,0,'2026-11-25'),round:'round3'},{...match('early',CLUB,B,0,1,'2026-11-10'),round:'round19'},match('mid',CLUB,C,2,0,'2026-11-20')];
 const x=row(snap(f),CLUB).form;assert.deepEqual(x.recent.map(m=>m.id),['league:early','league:mid','league:late']);assert.equal(x.wins,2);
});
test('unknown or ambiguous same-day chronology suppresses form claims',()=>{
 assert.equal(row(snap([match('1',CLUB,A,1,0,null)]),CLUB).form.available,false);
 assert.equal(row(snap([match('1',CLUB,A,1,0),match('2',CLUB,B,1,0)]),CLUB).form.available,false);
 assert.equal(row(snap([match('1',CLUB,A,1,0,'2026-11-20','score','12:00'),match('2',CLUB,B,1,0)]),CLUB).form.available,true);
});
test('duplicate or conflicting source fails closed for all analysis',()=>{
 const m=match('1',CLUB,A,1,0);assert.equal(analyzeLeague(snap([m,m]),teams).complete,false);assert.deepEqual(analysisCandidates(snap([],before),snap([m,m]),teams),[]);
 assert.deepEqual(analysisCandidates(snap([],before),snap([m],at,[{code:'conflicting-id',id:m.id}]),teams),[]);
});
test('invalid result winner and unknown team fail closed',()=>{
 assert.equal(analyzeLeague(snap([{...match('1',CLUB,A,1,0),result:{kind:'score',score:[1,0],winner:'away',pso:null}}]),teams).complete,false);
 assert.equal(analyzeLeague(snap([match('1',CLUB,'Unknown',1,0)]),teams).complete,false);
});
const wins=[match('1',CLUB,A,1,0,'2026-11-10'),match('2',CLUB,B,2,0,'2026-11-20'),match('3',CLUB,C,2,0,'2026-11-29')];
test('new third actual win generates one deterministic streak feature',()=>{
 const es=candidates(wins.slice(0,2),wins),e=es.find(x=>x.type==='winning-streak');assert.ok(e);assert.equal(e.evidence.form.wins,3);const a=renderAnalysis(e).article;assert.match(a.ko.title,/3경기 연승/);assert.match(a.ko.paragraphs.join(' '),/몰수/);assert.deepEqual(renderAnalysis(e),renderAnalysis(e));assert.equal(a.publishedAt,undefined);
});
test('forfeit does not extend actual run or create form story',()=>{
 const e=candidates(wins.slice(0,2),[...wins.slice(0,2),{...wins[2],result:{...wins[2].result,kind:'forfeit'}}]);assert.ok(!e.some(x=>x.type==='winning-streak'));
});
test('unbeaten after draw is not a winning streak',()=>{
 const a=[...wins.slice(0,2),match('d',CLUB,C,0,0,'2026-11-22')],b=[...a,match('4',CLUB,A,1,0,'2026-11-29')];
 const e=candidates(a,b).find(x=>x.type==='unbeaten-streak');assert.ok(e);assert.equal(e.evidence.form.unbeaten,4);assert.equal(e.evidence.form.wins,1);
});
test('recent five actual matches points improvement',()=>{
 const a=[match('a',A,CLUB,0,1,'2026-11-01'),match('b',CLUB,B,2,0,'2026-11-04'),match('c',CLUB,C,0,0,'2026-11-08'),match('d',CLUB,A,0,1,'2026-11-11'),match('e',CLUB,B,1,0,'2026-11-20')];
 // oldest loss removed, most recent win inserted; avoid 3-win streak
 const old=[{...a[0],result:{kind:'score',score:[1,0],winner:'home',pso:null}},...a.slice(1)];
 const e=candidates(old,[...old,match('f',CLUB,C,2,0,'2026-11-29')]).find(x=>x.type==='recent-form');assert.ok(e);assert.equal(e.evidence.form.points,10);assert.equal(e.evidence.previousPoints,7);
});
test('late older score does not create latest-match streak',()=>{
 const a=[wins[0],wins[2]],b=[...a,wins[1]];assert.ok(!candidates(a,b).some(x=>x.type==='winning-streak'));
});
test('correction, withdrawal, baseline, replay and cup-only are silent',()=>{
 assert.deepEqual(analysisCandidates(null,snap(wins),teams),[]);assert.deepEqual(candidates(wins,wins),[]);
 assert.deepEqual(candidates(wins,wins.slice(0,2)),[]);
 assert.deepEqual(candidates(wins,[...wins.slice(0,2),{...wins[2],result:{kind:'score',score:[1,0],winner:'home',pso:null}}]),[]);
 assert.deepEqual(candidates(wins,[...wins,{...match('x',A,B,1,0),competition:'mmbelwaCup'}]),[]);
});
test('leader tied points and games played caveat, no sole-leader language',()=>{
 const e={id:'analysis:league:leader-race',type:'leader-race',club:false,level:'high',points:72,evidence:{leader:{id:A,nameKo:'치바비',rank:1,pts:12,played:5},runnerUp:{id:B,nameKo:'비 팀',rank:2,pts:12,played:4},gap:0,previousGap:2,previousLeader:{id:B,nameKo:'비 팀'},changedLeader:true}};
 const a=renderAnalysis(e).article;assert.match(a.ko.title,/승점 동률/);assert.match(a.ko.paragraphs.join(' '),/소화 경기수/);assert.doesNotMatch(a.ko.title,/단독/);
});
test('new leader candidate from actual snapshot comparison',()=>{
 const old=[match('1',A,B,2,0,'2026-11-01'),match('2',A,C,1,0,'2026-11-02'),match('3',A,CLUB,1,0,'2026-11-03'),match('4',B,C,3,0,'2026-11-04'),match('5',B,CLUB,3,0,'2026-11-05')];
 const e=candidates(old,[...old,match('6',B,A,3,0,'2026-11-29')]).find(x=>x.type==='leader-race');assert.ok(e);assert.equal(e.evidence.leader.id,B);assert.equal(e.evidence.gap,0);
});
test('club conditional next-match chase with unequal counts and no promised rank',()=>{
 const old=[match('1',A,B,2,0,'2026-11-01'),match('2',A,C,1,0,'2026-11-02'),match('3',A,CLUB,1,0,'2026-11-03'),match('4',CLUB,B,1,0,'2026-11-04'),match('5',CLUB,C,1,0,'2026-11-05'),match('6',CLUB,B,0,1,'2026-11-06')];
 const next={...match('future',CLUB,C,0,0,'2026-12-01'),result:null};
 const e=candidates(old,[...old,match('7',CLUB,A,0,0,'2026-11-29'),next]).find(x=>x.type==='club-chase');assert.ok(e);const a=renderAnalysis(e).article;assert.match(a.ko.paragraphs.join(' '),/승리한다면/);assert.match(a.ko.paragraphs.join(' '),/예측한 것은 아니다/);assert.equal(e.evidence.conditionalPoints,10);
 assert.match(renderAnalysis({...e,evidence:{...e.evidence,gap:1}}).article.en.paragraphs[0],/1 point ahead/);
 assert.match(renderAnalysis({...e,evidence:{...e.evidence,gap:0}}).article.en.paragraphs[0],/level on points/);
 assert.ok(!candidates(old,[...old,match('7',CLUB,A,0,0,'2026-11-29'),{...next,date:'2026-11-01'}]).some(x=>x.type==='club-chase'));
});
test('rank movement is snapshot-specific and no false movement on replay',()=>{
 const old=[match('1',CLUB,A,0,1,'2026-11-01'),match('2',CLUB,B,0,1,'2026-11-02'),match('3',CLUB,C,1,0,'2026-11-03'),match('4',A,B,1,0,'2026-11-04')];
 const e=candidates(old,[...old,match('5',CLUB,A,4,0,'2026-11-29')]).find(x=>x.type==='rank-change'&&x.club);assert.ok(e);assert.match(renderAnalysis(e).article.ko.subtitle,/직전 반영 대비/);
});
test('actual 210 fixture snapshot parity with original site ranking and completed match collector',()=>{
 const src=readFileSync('data.js','utf8'),input=readSiteFile();
 const extract=name=>{const start=src.indexOf('function '+name+'('),end=src.indexOf('\n}',start);assert.ok(start>=0&&end>start);return src.slice(start,end+2);};
 const ctx={leagueData:input.leagueData,roundsData:input.roundsData,scheduledRounds:input.scheduledRounds};
 vm.runInNewContext(extract('collectPlayedMatches')+'\n'+extract('rankByTiebreakers')+'\nthis.matches=collectPlayedMatches();this.rank=rankByTiebreakers;',ctx,{timeout:2000});
 const official=ctx.matches;
 // The parity assertion compares the entire current result dataset, not a historical November snapshot.
 const observedAt=new Date(Math.max(Date.parse(at),...official.map(m=>Date.parse(m.kickoffDate||'')+86400000).filter(Number.isFinite))).toISOString();
 const s=snapshot(input,{observedAt});const a=analyzeLeague(s,input.leagueData);
 assert.equal(a.complete,true,JSON.stringify(a.issues));assert.equal(a.table.length,15);
 assert.equal(a.matchCount,official.length);
 const rows=input.leagueData.map(t=>({id:t.nameEn,pts:0,gf:0,ga:0,played:0}));
 for(const m of official){for(const [id,gf,ga] of [[m.homeEn,m.homeScore,m.awayScore],[m.awayEn,m.awayScore,m.homeScore]]){const r=rows.find(x=>x.id===id);r.played++;r.gf+=gf;r.ga+=ga;r.pts+=gf>ga?3:gf===ga?1:0;}}
 const rank=ctx.rank(rows,official,{id:r=>r.id,pts:r=>r.pts,gf:r=>r.gf,ga:r=>r.ga});
 assert.deepEqual(a.table.map(r=>[r.id,r.pts,r.gf,r.ga,r.played]),Array.from(rank,r=>[r.id,r.pts,r.gf,r.ga,r.played]));
 assert.deepEqual(analysisCandidates(s,s,input.leagueData),[]);
 console.log(JSON.stringify({analysisActual:{officialMatches:a.matchCount,playedMatches:a.playedCount,forfeits:a.forfeitCount,teams:a.table.map(r=>({id:r.id,rank:r.rank,pts:r.pts,played:r.played,form:r.form.available?{wins:r.form.wins,unbeaten:r.form.unbeaten,points:r.form.points,sample:r.form.sample}:r.form}))}}));
});

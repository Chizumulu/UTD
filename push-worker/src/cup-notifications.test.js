import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readCupFixtures,cupActive,cupApiSnapshot,cupPublishedFinal,cupTransition,cupNotification,cupUrl,cupDailyRequestCap} from './cup-notifications.js';
const source=readFileSync(new URL('../../data.js',import.meta.url),'utf8');
const fixtures=readCupFixtures(source);
const f=fixtures.find(x=>x.rawId==='mmbelwa-r1-14');
const HOUR=3600000;
const now=Date.parse('2026-12-06T13:00:00Z');
test('actual main fixture, date, CAT time and no unresolved opponents',()=>{
 assert.ok(f);assert.equal(f.cupId,'mmbelwaCup');assert.equal(f.kickoffAt,Date.parse('2026-12-06T12:30:00Z'));
 assert.equal(f.awayEn,'Chizumulu United FC');assert.ok(fixtures.every(x=>[x.homeEn,x.awayEn].includes('Chizumulu United FC')));
 assert.ok(!fixtures.some(x=>x.rawId==='mmbelwa-r2-6'));
 assert.ok(fixtures.some(x=>x.cupId==='faCup2627'));assert.ok(cupActive(f,now));
 assert.match(cupUrl(f),/#\/cup\/mmbelwaCup\/match\/mmbelwa-r1-14$/);
});
const row={matchId:'test',quality:'ok',competition:{code:'nrfa_mmbelwa_cup'},date:'2026-12-06',
 homeTeam:{id:'chintheche_united',name:'Chintheche United FC'},awayTeam:{id:'chizumulu_united',name:'Chizumulu United FC'},
 score:{home:0,away:1},status:'live',liveness:'live',lastSeenAt:new Date(now).toISOString(),events:[]};
const board=(rows,t=now)=>({asOf:new Date(t).toISOString(),matches:rows});
test('exact cup/date/club pairing, no conflict, stale, duplicate or shootout guess',()=>{
 const got=cupApiSnapshot(board([row]),fixtures,now).get(f.fixtureId);assert.equal(got.away,1);
 for(const bad of [{...row,quality:'conflict'},{...row,competition:{code:'presidential_fa_cup'}},{...row,date:'2026-12-05'},{...row,minuteText:'PSO'},{...row,liveness:'stale'},{...row,awayTeam:{id:'other',name:'Other FC'}}])assert.equal(cupApiSnapshot(board([bad]),fixtures,now).size,0);
 assert.equal(cupApiSnapshot(board([row,row]),fixtures,now).size,0);
 assert.equal(cupApiSnapshot(board([row],now-180000),fixtures,now).size,0);
});
test('score orientation and league isolation',()=>{
 const reverse={...row,homeTeam:row.awayTeam,awayTeam:row.homeTeam,score:{home:1,away:0}};
 assert.equal(cupApiSnapshot(board([reverse]),fixtures,now).get(f.fixtureId).away,1);
 assert.equal(cupApiSnapshot(board([{...row,competition:{code:'nrfa_league_one'}}]),fixtures,now).size,0);
});
test('no duplicate, old final replay, or fake penalty goals',()=>{
 const start={status:'scheduled',seen:now-1000},live=cupApiSnapshot(board([row]),fixtures,now).get(f.fixtureId);
 assert.equal(cupTransition(null,live),null);assert.equal(cupTransition(start,live),'start');assert.equal(cupTransition(live,live),null);
 assert.equal(cupTransition(live,{...live,away:2,seen:now+1}),'goal');
 assert.equal(cupTransition(live,{...live,away:0,seen:now+1}),'score_correction');
 assert.equal(cupTransition(live,{...live,status:'half_time',seen:now+1}),'half_time');
 const final=cupPublishedFinal({...f,status:'completed',homeScore:1,awayScore:1,winner:'away',pso:[3,4]},now+HOUR);
 assert.equal(cupTransition(live,final),'full_time');assert.equal(cupTransition(final,final),null);
 assert.equal(cupTransition(final,live),null);assert.equal(cupTransition(null,final),null);
 const note=cupNotification(f,final,'full_time');assert.match(note.title,/승부차기 치주물루 승리/);assert.match(note.body,/PK 3–4/);assert.equal(note.category,'result');
});
test('unknown date, postponement, ambiguous duplicate fixture fail closed',()=>{
 const replaced=source.replace('"date":"2026-12-06","time":"14:30","venueEn":"Mkondezi Ground"','"date":"2026-12-06","postponed":true,"venueEn":"Mkondezi Ground"');
 const postponed=readCupFixtures(replaced).find(x=>x.rawId===f.rawId);
 assert.equal(postponed.status,'postponed');assert.equal(cupActive(postponed,now),false);
 const line=source.split('\n').find(l=>l.includes('"id":"mmbelwa-r1-14"'));
 assert.ok(line);assert.ok(!readCupFixtures(source.replace(line,line+'\n'+line)).some(x=>x.rawId===f.rawId));
});

test('daily cap fails closed and leaves 20 percent reserve',()=>{
 assert.equal(cupDailyRequestCap(undefined,0),0);assert.equal(cupDailyRequestCap(100,''),0);
 assert.equal(cupDailyRequestCap(100,60),20);assert.equal(cupDailyRequestCap(100,80),0);
 assert.equal(cupDailyRequestCap(1000,720),80);assert.equal(cupDailyRequestCap(100000,0),120);
 assert.equal(cupDailyRequestCap(100,-1),0);
});
test('published winner link confirms progression; no invented opponent or premature elimination',()=>{
 const raw=source.replace('"id":"mmbelwa-r1-14","home":','"id":"mmbelwa-r1-14","homeScore":1,"awayScore":1,"pso":"3:4","home":');
 const won=readCupFixtures(raw).find(x=>x.rawId===f.rawId);
 assert.equal(won.progression,'advanced');assert.equal(won.nextRound,'2라운드');
 const result=cupPublishedFinal(won,now+2*HOUR);
 assert.match(cupNotification(won,result,'full_time').body,/2라운드 진출 확정/);
 const lost=readCupFixtures(raw.replace('"pso":"3:4","home":"Chintheche United FC"','"pso":"4:3","home":"Chintheche United FC"')).find(x=>x.rawId===f.rawId);
 assert.equal(lost.winner,'home');assert.equal(lost.progression,null);
 const noLink=readCupFixtures(raw.replace('"awayWinnerOf":"mmbelwa-r1-14"','"awayWinnerOf":"unknown-fixture"')).find(x=>x.rawId===f.rawId);
 assert.equal(noLink.progression,null);
});
test('published progression only sends once and stale API may not roll it back',()=>{
 const first={status:'full_time',home:1,away:2,winner:'away',pso:null,seen:now,source:'api'};
 const confirmed={...first,source:'published',seen:now+1,progression:'advanced',nextRound:'2라운드'};
 assert.equal(cupTransition(first,confirmed),'progression');assert.equal(cupTransition(confirmed,confirmed),null);
 assert.equal(cupTransition(confirmed,{...first,seen:now+2}),null);
 const scheduled={status:'scheduled',source:'schedule',seen:now+1};
 assert.equal(cupTransition(scheduled,{status:'live',home:0,away:0,seen:now,source:'api'}),'start');
});

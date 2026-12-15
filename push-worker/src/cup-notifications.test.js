import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {readCupFixtures,matchRegisteredCupFixture,cupActive,cupApiSnapshot,cupPublishedFinal,cupTransition,cupNotification,cupUrl,cupDailyRequestCap,reserveCupBudget} from './cup-notifications.js';
const published=readFileSync(new URL('../../data.js',import.meta.url),'utf8');
const friendly={
 id:'mmbelwa-r1-14',home:'Chintheche United FC',homeKo:'친테체',away:'Chizumulu United FC',awayKo:'치주물루',
 date:'2026-12-06',time:'14:30',venueEn:'Mkondezi Ground'
};
const registeredRow=published.split('\n').find(line=>line.includes('"id":"mmbelwa-r1-14"'));
assert.ok(registeredRow, 'Published Chintheche fixture missing');
const source=published.replace(registeredRow,'        '+JSON.stringify(friendly)+',');
const fixtures=readCupFixtures(source);
const f=fixtures.find(x=>x.rawId===friendly.id);
const HOUR=3600000;
const now=Date.parse('2026-12-06T13:00:00Z');
test('published Mmbelwa result and registered FA Cup fixture parse together', () => {
 const registered=readCupFixtures(published);
 const result=registered.find(x=>x.rawId===friendly.id);
 assert.equal(result.status,'completed');
 assert.deepEqual([result.homeScore,result.awayScore],[1,4]);
 assert.equal(result.progression,'advanced');
 assert.ok(registered.some(x=>x.cupId==='faCup2627'));
 assert.ok(registered.every(x=>[x.homeEn,x.awayEn].includes('Chizumulu United FC')));
});
test('active cup fixture, date, CAT time and no unresolved opponents',()=>{
 assert.ok(f);assert.equal(f.cupId,'mmbelwaCup');assert.equal(f.kickoffAt,Date.parse('2026-12-06T12:30:00Z'));
 assert.equal(f.awayEn,'Chizumulu United FC');assert.ok(fixtures.every(x=>[x.homeEn,x.awayEn].includes('Chizumulu United FC')));
 // The published second-round slot links the winner without naming an opponent.
 const pendingId='mmbelwa-r2-pending-chizumulu';
 const pendingRow=source.split('\n').find(line=>line.includes('"id":"'+pendingId+'"'));
 assert.ok(pendingRow);
 assert.match(pendingRow,/"home":"TBD".*"drawPending":true/);
 assert.ok(!fixtures.some(x=>x.rawId===pendingId));
 // Exercise the distinct known-opponent/no-kickoff state in isolation.
 const known=source.replace(pendingRow,pendingRow.replace('"home":"TBD","homeKo":"상대 미정"','"home":"Masamba Asiyana FC","homeKo":"마삼바 아시야나 FC"').replace(',"drawPending":true',''));
 const second=readCupFixtures(known).find(x=>x.rawId===pendingId);
 assert.ok(second);assert.equal(second.homeEn,'Masamba Asiyana FC');
 assert.equal(second.status,'undated');assert.equal(cupActive(second,now),false);
 const unresolved=known.replace('"home":"Masamba Asiyana FC","homeKo":"마삼바 아시야나 FC","away":"Chizumulu United FC"','"home":"Masamba Asiyana FC / TBD","homeKo":"마삼바 아시야나 FC","away":"Chizumulu United FC"');
 assert.notEqual(unresolved,known);
 assert.ok(!readCupFixtures(unresolved).some(x=>x.rawId===pendingId));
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
test('historical API identity matches independently of the live time window', () => {
 const registered=readCupFixtures(published);
 assert.equal(matchRegisteredCupFixture(registered,row)?.fixture.rawId,friendly.id);
 assert.equal(cupApiSnapshot(board([row]),registered,now).size,0);
 const swappedIds={...row,homeTeam:{...row.homeTeam,id:row.awayTeam.id},awayTeam:{...row.awayTeam,id:row.homeTeam.id}};
 assert.equal(matchRegisteredCupFixture(registered,swappedIds),null);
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
 assert.equal(won.progression,'advanced');assert.equal(won.nextRound,'지역 2라운드');
 const result=cupPublishedFinal(won,now+2*HOUR);
 assert.match(cupNotification(won,result,'full_time').body,/지역 2라운드 진출 확정/);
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

test('SQLite reservation SQL enforces UTC-day cap and fails closed on corruption',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const d1={prepare:sql=>({bind:(...args)=>({run:async()=>({meta:{changes:db.prepare(sql).run(...args).changes}})})})};
  const t=Date.parse('2026-12-06T23:59:59Z');
  assert.equal(await reserveCupBudget(d1,t,100,undefined),false);
  assert.equal(db.prepare('SELECT count(*) AS n FROM app_settings').get().n,0);
  const localDay=t-24*HOUR;
  assert.equal(await reserveCupBudget(d1,localDay,100,undefined,5),false);
  assert.equal(await reserveCupBudget(d1,localDay,undefined,undefined,'1.5'),false);
  assert.equal(await reserveCupBudget(d1,localDay,undefined,undefined,'2'),true);
  assert.equal(await reserveCupBudget(d1,localDay,undefined,undefined,'2'),true);
  assert.equal(await reserveCupBudget(d1,localDay,undefined,undefined,'2'),false);
  const combinedDay=t+48*HOUR;
  assert.equal(await reserveCupBudget(d1,combinedDay,100,78,'1'),true);
  assert.equal(await reserveCupBudget(d1,combinedDay,100,78,'1'),false);
  const attempts=await Promise.all(Array.from({length:30},()=>reserveCupBudget(d1,t,100,60)));
  assert.equal(attempts.filter(Boolean).length,20);
  assert.equal(db.prepare('SELECT value FROM app_settings WHERE key=?').get('cup_api_budget:2026-12-06').value,'20');
  assert.equal(await reserveCupBudget(d1,t,100,60),false);
  const next=t+1000;
  assert.equal(await reserveCupBudget(d1,next,100,60),true);
  for(const bad of ['garbage','-1','1.5','']){
   db.prepare('UPDATE app_settings SET value=? WHERE key=?').run(bad,'cup_api_budget:2026-12-07');
   assert.equal(await reserveCupBudget(d1,next,100,60),false);
   assert.equal(db.prepare('SELECT value FROM app_settings WHERE key=?').get('cup_api_budget:2026-12-07').value,bad);
  }
 }finally{db.close();}
});
test('FA knockout elimination requires a confirmed loser, while Mmbelwa loss alone is not elimination',()=>{
 const fixture={id:'fa-test',home:'Chizumulu United FC',homeKo:'치주물루',away:'Example FC',awayKo:'상대',date:'2026-12-06',time:'14:30',homeScore:0,awayScore:1};
 const bracket=(cup,label,m)=>'const cupTournaments = [\n  {\n    id: '+JSON.stringify(cup)+',\n    rounds: [\n      { labelKo: '+JSON.stringify(label)+', matches: [\n        '+JSON.stringify(m)+'\n      ] }\n    ]\n  }\n];';
 const read=(cup,label,m)=>readCupFixtures(bracket(cup,label,m))[0];
 for(const label of ['플레이오프 1라운드','지역 1라운드']){
  const lost=read('faCup2627',label,fixture);
  assert.equal(lost.progression,'eliminated');
  assert.match(cupNotification(lost,cupPublishedFinal(lost,now+2*HOUR),'full_time').body,/대회 탈락 확정/);
 }
 assert.equal(read('mmbelwaCup','1라운드',fixture).progression,null);
 assert.equal(read('faCup2627','지역 1라운드',{...fixture,winnerSide:'home'}).progression,null);
 const tied={...fixture,homeScore:1,awayScore:1};
 assert.equal(read('faCup2627','지역 1라운드',tied).winner,null);
 assert.equal(read('faCup2627','지역 1라운드',{...tied,pso:'4:4'}).winner,null);
 assert.equal(read('faCup2627','지역 1라운드',{...tied,pso:'3:4',forfeit:true}).winner,null);
 assert.equal(read('faCup2627','지역 1라운드',{...tied,pso:'3 : 4'}).progression,'eliminated');
});
test('scheduled null-score, missing date, and non-club API rows do not trigger alerts',()=>{
 const noScore={...row,status:'scheduled',score:{home:null,away:null}};
 assert.equal(cupApiSnapshot(board([noScore]),fixtures,now).size,0);
 assert.equal(cupApiSnapshot(board([{...row,date:null}]),fixtures,now).size,0);
 assert.equal(cupApiSnapshot(board([{...row,awayTeam:{id:'other',name:'Other FC'}}]),fixtures,now).size,0);
});

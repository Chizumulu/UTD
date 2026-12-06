import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readCupFixtures,cupActive,cupApiSnapshot,cupPublishedFinal,cupTransition,cupNotification,cupUrl} from './cup-notifications.js';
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

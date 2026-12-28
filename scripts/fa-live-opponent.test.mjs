import assert from 'node:assert/strict';
import {registeredFixtures,boardDisplayRows} from '../live-engine.mjs';
const date='2026-12-28',kickoff=Date.parse(date+'T10:00:00Z'),now=kickoff+50*60000;
const match={id:'north-r2-4',home:'Chizumulu United FC',away:'Karonga Pirates FC',date,time:'12:00'};
const cups=[{id:'faCup2627',rounds:[{labelEn:'Second Round – Regional',matches:[match]}]}];
const fixtures=registeredFixtures({cups,kickoff:()=>kickoff});
const m={matchId:'00000000-0000-4000-8000-000000000001',competition:{code:'presidential_fa_cup'},
 homeTeam:{id:'chizumulu_united',name:match.home},awayTeam:{id:null,name:'Karonga Pirates'},
 status:'live',score:{home:0,away:0},minuteText:"30'",date,round:'Round 2',quality:'ok',
 firstSeenAt:new Date(kickoff).toISOString(),lastSeenAt:new Date(now).toISOString(),liveness:'live',events:[]};
const rows=(patch={},fs=fixtures)=>boardDisplayRows({matches:[{...m,...patch}]},fs,now);
assert.equal(fixtures.length,1);
assert.deepEqual(rows()[0].score,m.score);
assert.equal(rows()[0].fixtureId,match.id);
assert.equal(rows()[0].minute,"30'");
assert.deepEqual(rows({homeTeam:m.awayTeam,awayTeam:m.homeTeam,score:{home:1,away:2}})[0].score,{home:2,away:1});
assert.equal(m.awayTeam.id,null);
for(const patch of [{date:null},{date:'2026-12-29'},{round:'Round 1'},{quality:'conflict'},
 {competition:{code:'nrfa_league_one'}},{competition:{code:'nrfa_mmbelwa_cup'}},
 {homeTeam:{...m.homeTeam,id:null}},{homeTeam:{...m.homeTeam,name:'Another FC'}},
 {awayTeam:{...m.awayTeam,id:'other'}},{awayTeam:{id:null,name:'Karonga Pirates Reserves'}}])
 assert.equal(rows(patch).length,0);
assert.equal(rows({},[...fixtures,{...fixtures[0],id:'duplicate'}]).length,0);
for(const flag of ['completed','cancelled','postponed','forfeit'])
 assert.equal(rows({},[{...fixtures[0],[flag]:true}]).length,0);

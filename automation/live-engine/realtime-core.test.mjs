import test from 'node:test';
import assert from 'node:assert/strict';
import {COMPETITIONS,readScoreboard,projectRegisteredMatch,readChanges} from './realtime-core.mjs';
const now=Date.parse('2026-12-06T13:30:00Z'),kickoff=now-30*60000;
const t=new Date(now).toISOString(),k=new Date(kickoff).toISOString();
const uuid='12345678-1234-1234-1234-123456789abc';
const a={id:'chizumulu_united',name:'Chizumulu United FC'},b={id:'chihame_all_stars',name:'Chihame All Stars FC'};
const f={id:'registered-1',competitionCode:COMPETITIONS.mmbelwaCup,date:'2026-12-06',homeTeamId:a.id,awayTeamId:b.id,kickoff,round:'Round 1'};
const m={matchId:uuid,competition:{code:f.competitionCode},homeTeam:b,awayTeam:a,status:'live',score:{home:0,away:2},date:f.date,round:f.round,firstSeenAt:k,lastSeenAt:t,quality:'ok',liveness:'live',minute:30,minuteText:"30'",events:[{type:'goal',side:'away',sourceTimestamp:t,observationId:1,minute:30,minuteText:"30'",score:{home:0,away:2},players:[{name:'Desire Enosi',role:'scorer',count:1}]}]};
const board=matches=>({matches,asOf:t,finishedWithinHours:6});
test('valid scoreboard including empty board; duplicates and stale response fail closed',()=>{
 assert.equal(readScoreboard(board([]),{now}).ok,true);
 assert.equal(readScoreboard(board([m]),{now}).ok,true);
 assert.equal(readScoreboard(board([m,m]),{now}).ok,false);
 assert.equal(readScoreboard(board([m]),{now:now+130000}).ok,false);
});
test('registered cup fixture only, home-away orientation and event score corrected',()=>{
 const r=projectRegisteredMatch(m,[f],{now});
 assert.deepEqual(r.score,{home:2,away:0});assert.equal(r.events[0].side,'home');
 assert.deepEqual(r.events[0].score,{home:2,away:0});assert.equal(r.events[0].players[0].name,'Desire Enosi');
 assert.equal(projectRegisteredMatch({...m,competition:{code:COMPETITIONS.faCup2627}},[f],{now}),null);
 assert.equal(projectRegisteredMatch(m,[f,{...f,id:'another'}],{now}),null);
 assert.equal(projectRegisteredMatch({...m,date:null},[f],{now}),null);
 assert.equal(projectRegisteredMatch({...m,quality:'conflict'},[f],{now}),null);
 assert.equal(projectRegisteredMatch(m,[{...f,completed:true}],{now}),null);
});
test('FA cup club fixture allowed, other clubs and old live observations excluded',()=>{
 const fa={...f,competitionCode:COMPETITIONS.faCup2627};
 assert.ok(projectRegisteredMatch({...m,competition:{code:fa.competitionCode}},[fa],{now}));
 const other={...m,homeTeam:{id:'nad',name:'NAD'},awayTeam:b};
 assert.equal(projectRegisteredMatch(other,[{...f,homeTeamId:'nad',awayTeamId:b.id}],{now}),null);
 assert.equal(projectRegisteredMatch(m,[f],{now:now+46*60000}),null);
});
test('stale score retained without clock; finished is display evidence',()=>{
 const stale=projectRegisteredMatch({...m,liveness:'stale'},[f],{now});
 assert.equal(stale.minute,null);assert.deepEqual(stale.score,{home:2,away:0});
 assert.ok(projectRegisteredMatch({...m,liveness:'finished',status:'full_time'},[f],{now}));
});
test('cursor order, duplicate and resync handling',()=>{
 const event={seq:11,type:'score_changed',matchId:uuid};
 assert.deepEqual(readChanges({cursor:11,more:false,changes:[event]},{since:10}),{ok:true,cursor:11,more:false,resync:false,dirty:[uuid],refresh:true});
 assert.equal(readChanges({cursor:11,more:false,changes:[event,event]},{since:10}).ok,false);
 assert.equal(readChanges({cursor:12,more:false,changes:[{seq:12,type:'resync',matchId:null}]},{since:11}).resync,true);
 assert.equal(readChanges({cursor:9,more:false,changes:[]},{since:10}).ok,false);
});

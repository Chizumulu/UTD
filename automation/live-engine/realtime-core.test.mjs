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
 assert.equal(projectRegisteredMatch({...m,liveness:'finished',status:'full_time'},[f],{now}),null);
 const later=now+90*60000;
 assert.ok(projectRegisteredMatch({...m,liveness:'finished',status:'full_time',lastSeenAt:new Date(later).toISOString()},[f],{now:later}));
});
test('cursor order, duplicate and resync handling',()=>{
 const event={seq:11,type:'score_changed',matchId:uuid};
 assert.deepEqual(readChanges({cursor:11,more:false,changes:[event]},{since:10}),{ok:true,cursor:11,more:false,resync:false,dirty:[uuid],refresh:true});
 assert.equal(readChanges({cursor:11,more:false,changes:[event,event]},{since:10}).ok,false);
 assert.equal(readChanges({cursor:12,more:false,changes:[{seq:12,type:'resync',matchId:null}]},{since:11}).resync,true);
 assert.equal(readChanges({cursor:9,more:false,changes:[]},{since:10}).ok,false);
});

import {applyStreamFrame,projectBoard,displayEvents,createRealtimeTransport} from './realtime-core.mjs';
test('snapshot, update, removal and older update rejection',()=>{
 const s=applyStreamFrame(null,{type:'snapshot',...board([m]),connections:17},now);
 assert.ok(s.ok);assert.equal('connections' in s.board,false);
 const u=applyStreamFrame(s.board,{type:'update',asOf:t,matches:[{...m,score:{home:1,away:2}}],removed:[],events:[]},now);
 assert.equal(u.board.matches.length,1);assert.equal(u.board.matches[0].score.home,1);
 assert.equal(applyStreamFrame(u.board,{type:'update',asOf:k,matches:[],removed:[],events:[]},now).ok,false);
 assert.deepEqual(applyStreamFrame(u.board,{type:'update',asOf:t,matches:[],removed:[uuid],events:[]},now).board.matches,[]);
});
test('ambiguous UUIDs and shootout data cannot project',()=>{
 assert.equal(projectBoard(board([m,{...m,matchId:'22345678-1234-1234-1234-123456789abc'}]),[f],now).length,0);
 assert.equal(projectRegisteredMatch({...m,pso:'4:3'},[f],{now}),null);
 assert.equal(projectRegisteredMatch({...m,events:[{type:'penalty_shootout'}]},[f],{now}),null);
});
test('timed goal deduplicates untimed summary and detail never raises score',()=>{
 const p=projectRegisteredMatch(m,[f],{now}),e=p.events[0];
 assert.equal(displayEvents({...p,events:[{...e,minuteText:null},e]}).goals.length,1);
 assert.equal(displayEvents({...p,score:{home:0,away:0}}).goals.length,0);
});
test('single socket and reconnect replaces old board',async()=>{
 const sockets=[],timers=new Map();let n=0;
 class FakeSocket{constructor(url){this.url=url;this.handlers={};this.sent=[];sockets.push(this);}
 addEventListener(k,fn){this.handlers[k]=fn;}emit(k,v={}){this.handlers[k]?.(v);}send(v){this.sent.push(v);}close(){}}
 const tr=createRealtimeTransport({Socket:FakeSocket,fetcher:async()=>({ok:false,status:503}),clock:()=>now,setTimer:fn=>{timers.set(++n,fn);return n;},clearTimer:i=>timers.delete(i)});
 tr.start();tr.start();assert.equal(sockets.length,1);
 const a=sockets[0];a.emit('open');a.emit('message',{data:JSON.stringify({type:'snapshot',...board([m])})});
 assert.ok(tr.connected);assert.equal((await tr.poll()).matches.length,1);
 [...timers.values()].at(-1)();assert.deepEqual(a.sent,['ping']);
 a.emit('message',{data:'pong'});a.emit('close');assert.equal(tr.connected,false);
 [...timers.values()].at(-1)();assert.equal(sockets.length,2);
 sockets[1].emit('message',{data:JSON.stringify({type:'snapshot',...board([])})});
 assert.deepEqual(tr.board.matches,[]);tr.stop();assert.equal(tr.board,null);
});
test('fallback cursor and scoreboard are bounded and share concurrent fetch',async()=>{
 const urls=[];const tr=createRealtimeTransport({Socket:null,clock:()=>now,fetcher:async url=>{urls.push(url);return {ok:true,json:async()=>url.includes('/changes')?{cursor:2,more:false,changes:[]}:board([m])};}});
 tr.start();const [a,b]=await Promise.all([tr.poll(),tr.poll()]);assert.deepEqual(a,b);assert.equal(urls.length,2);
 assert.equal(await tr.poll(),null);tr.stop();
});

import {registeredFixtures,boardDisplayRows,mergeDisplayRows} from './realtime-core.mjs';
test('site registration retains completed protection and keeps competitions separate',()=>{
 const teamNames={[a.id]:a.name,[b.id]:b.name},league={fixtureId:'l1',homeEn:a.name,awayEn:b.name,kickoffDate:f.date,kickoffTime:'15:00'};
 const cup={id:'faCup2627',rounds:[{labelEn:'First Round – Regional',matches:[{id:'c1',home:a.name,away:b.name,date:f.date,time:'15:00'}]}]};
 const fixtures=registeredFixtures({scheduled:{r:[league]},results:{r:[{...league,homeScore:2,awayScore:0}]},cups:[cup],teamNames,kickoff:()=>kickoff});
 assert.equal(fixtures.length,2);assert.ok(fixtures.find(x=>x.rawId==='l1').completed);
 const fa={...m,competition:{code:COMPETITIONS.faCup2627}};
 const rows=boardDisplayRows(board([fa]),fixtures,now);
 assert.equal(rows.length,1);assert.equal(rows[0].cupId,'faCup2627');assert.equal(rows[0].fixtureId,'c1');
 assert.equal(boardDisplayRows(board([{...fa,competition:{code:COMPETITIONS.league}}]),fixtures,now).length,0);
});
test('merge keeps commentary and rejects equally timed contradictory score',()=>{
 const legacy={key:'a',score:{home:1,away:0},sourceAt:now,commentary:['original'],goals:[],events:[]};
 const row={...legacy,score:{home:2,away:0},goals:[],events:[],sourceAt:now};
 assert.equal(mergeDisplayRows([legacy],[row],r=>r.key)[0],legacy);
 const newer={...row,sourceAt:now+1,commentary:undefined};
 assert.deepEqual(mergeDisplayRows([legacy],[newer],r=>r.key)[0].commentary,['original']);
});

test('reviewed cup-only team IDs work without extending the league roster',()=>{
 const cup={id:'faCup2627',rounds:[{labelEn:'Round 1',matches:[{id:'c1',home:a.name,away:'Blue Spot FC',date:f.date,time:'15:00'}]}]};
 const fixtures=registeredFixtures({cups:[cup],teamNames:{[a.id]:a.name},kickoff:()=>kickoff});
 assert.equal(fixtures[0].awayTeamId,'blue_spot');
 const row={...m,competition:{code:COMPETITIONS.faCup2627},homeTeam:{id:'blue_spot',name:'Blue Spot'},awayTeam:a};
 assert.equal(boardDisplayRows(board([row]),fixtures,now).length,1);
});

test('429 on changes stops scoreboard request; repeated polling obeys 120s backoff',async()=>{
 let ms=now;const urls=[];
 const tr=createRealtimeTransport({Socket:null,clock:()=>ms,fetcher:async url=>{urls.push(url);return {ok:false,status:429};}});
 tr.start();await tr.poll();
 assert.equal(urls.length,1);assert.match(urls[0],/\/changes/);
 ms+=60000;await tr.poll();assert.equal(urls.length,1);
 ms+=60000;await tr.poll();assert.equal(urls.length,2);assert.match(urls[1],/\/scoreboard/);
 tr.stop();
});
test('FA fixture without persisted ID uses deterministic local display identity only',()=>{
 const cup={id:'faCup2627',rounds:[{labelEn:'Round 1',matches:[{home:a.name,away:b.name,date:f.date,time:'15:00'}]}]};
 const rows=registeredFixtures({cups:[cup],teamNames:{[a.id]:a.name,[b.id]:b.name},kickoff:()=>kickoff});
 assert.equal(rows.length,1);assert.match(rows[0].rawId,/^fa-live:/);
 assert.equal(cup.rounds.find(r=>r.labelEn==='Round 1').matches.find(m=>m.home===a.name&&m.away===b.name).id,undefined);
});


test('untimed residual after a timed goal preserves the additional goal without counting repeated summaries',()=>{
 const p=projectRegisteredMatch(m,[f],{now}),e=p.events[0];
 const residual={...e,minute:null,minuteText:null,observationId:2};
 const row={...p,events:[e,residual,{...residual,observationId:3}]};
 assert.equal(displayEvents(row).goals.length,2);
 const refined={...e,minute:40,minuteText:"40'",observationId:4};
 assert.equal(displayEvents({...row,events:[...row.events,refined]}).goals.length,2);
});

test('HTTP outage or invalid snapshot marks last trustworthy score stale and recovers',async()=>{
 let ms=now,mode='ok';const faults=[];
 const tr=createRealtimeTransport({Socket:null,clock:()=>ms,onFault:b=>faults.push(b),fetcher:async url=>{
  if(url.includes('/changes'))return {ok:true,json:async()=>({cursor:2,more:false,changes:[]})};
  if(mode==='error')return {ok:false,status:503};
  return {ok:true,json:async()=>mode==='invalid'?{}:{...board([m]),asOf:new Date(ms).toISOString()}};
 }});
 tr.start();await tr.poll();assert.equal(tr.board.matches[0].liveness,'live');
 ms+=60000;mode='error';await tr.poll();
 assert.equal(faults.at(-1).matches[0].liveness,'stale');assert.deepEqual(tr.board.matches[0].score,m.score);
 assert.equal(projectRegisteredMatch(tr.board.matches[0],[f],{now:ms}).minute,null);
 ms+=60000;mode='ok';await tr.poll();assert.equal(tr.board.matches[0].liveness,'live');
 ms+=60000;mode='invalid';await tr.poll();assert.equal(tr.board.matches[0].liveness,'stale');
 tr.stop();
});
test('older HTTP scoreboard cannot roll back a newer trustworthy snapshot',async()=>{
 let ms=now;const tr=createRealtimeTransport({Socket:null,clock:()=>ms,fetcher:async url=>({ok:true,json:async()=>url.includes('/changes')?{cursor:2,more:false,changes:[]}:{...board([ms===now?m:{...m,score:{home:0,away:1},lastSeenAt:new Date(now-1000).toISOString()}]),asOf:new Date(ms).toISOString()}})});
 tr.start();await tr.poll();ms+=60000;await tr.poll();
 assert.deepEqual(tr.board.matches[0].score,m.score);assert.equal(tr.board.matches[0].liveness,'stale');tr.stop();
});
test('HTTP fault arriving after a socket recovers does not mark the fresh stream stale',async()=>{
 let peer,resolveHttp;const timers=new Map();let n=0,faults=0;
 class Socket{constructor(){peer=this;this.handlers={};}addEventListener(k,fn){this.handlers[k]=fn;}close(){}}
 const tr=createRealtimeTransport({Socket,clock:()=>now,onFault:()=>faults++,setTimer:fn=>{timers.set(++n,fn);return n;},clearTimer:i=>timers.delete(i),fetcher:url=>url.includes('/changes')?Promise.resolve({ok:true,json:async()=>({cursor:2,more:false,changes:[]})}):new Promise(r=>{resolveHttp=r;})});
 tr.start();peer.handlers.error();const pending=tr.poll();
 for(let i=0;i<8&&!resolveHttp;i++)await Promise.resolve();
 assert.ok(resolveHttp);[...timers.values()].at(-1)();peer.handlers.message({data:JSON.stringify({type:'snapshot',...board([m])})});
 resolveHttp({ok:false,status:503});await pending;
 assert.equal(faults,1);assert.equal(tr.board.matches[0].liveness,'live');assert.equal(tr.connected,true);tr.stop();
});


test('cached valid first score is projected at kickoff, not before, for every competition',()=>{
 for(const code of Object.values(COMPETITIONS)){
  const fixture={...f,competitionCode:code};
  const row={...m,competition:{code},firstSeenAt:k,lastSeenAt:k,minute:0,minuteText:"0'",score:{home:0,away:0},events:[]};
  const cached={matches:[row],asOf:k,finishedWithinHours:6};
  assert.equal(projectBoard(cached,[fixture],kickoff-1).length,0);
  assert.deepEqual(projectBoard(cached,[fixture],kickoff)[0]?.score,{home:0,away:0});
  assert.equal(projectBoard({...cached,matches:[]},[fixture],kickoff).length,0);
  for(const flag of ['completed','forfeit','postponed','cancelled'])assert.equal(projectBoard(cached,[{...fixture,[flag]:true}],kickoff).length,0);
 }
});

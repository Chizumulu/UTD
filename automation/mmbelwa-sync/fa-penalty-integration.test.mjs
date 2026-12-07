import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planResults} from '../cup-sync/plan-results.mjs';
import {planSchedule} from '../cup-sync/plan-schedule.mjs';
const cup=()=>({id:'faCup2627',year:2026,rounds:[{labelEn:'Play-off 1',matches:[{id:'north-test-1',home:'Alpha FC',away:'Beta FC',date:'2026-12-06'}]},{labelEn:'Play-off 2',matches:[{id:'north-test-2',home:'Gamma FC',away:'Alpha FC / Beta FC winner',awayWinnerOf:'north-test-1'}]}]});
const item=(id,m={},text='Presidential FA Cup Northern Region')=>({rawUpdateId:id,latestObservation:{text},structured:{competition:{code:'presidential_fa_cup'},matches:[{homeTeam:'Alpha FC',awayTeam:'Beta FC',roundText:'Play-off 1',dateText:'2026-12-06',status:'finished',homeScore:0,awayScore:0,...m}]}});
const preview=(rows,c=cup())=>planResults(rows,c);
const feeder=c=>c.rounds.flatMap(r=>r.matches).find(m=>m.id==='north-test-1');
test('FA cup official 3:0 is a result without scorer or forfeit classification',()=>{
 for(const extra of [{},{forfeit:true,resultType:'awarded'}]){
  const out=preview([item('a',{homeScore:0,awayScore:3,...extra})]);
  assert.equal(out.proposals.length,1);assert.deepEqual(out.proposals[0].changes,{homeScore:0,awayScore:3});
  assert.equal(out.proposals[0].winner,'Beta FC');
  assert.equal(out.proposals[0].advance[0].team,'Beta FC');
 }
});
test('FA regulation draw waits for independently corroborated penalties, then advances only winner',()=>{
 const draw=item('a');
 const first=preview([draw]);assert.deepEqual(first.proposals[0].changes,{homeScore:0,awayScore:0});assert.equal(first.proposals[0].winner,null);assert.deepEqual(first.proposals[0].advance,[]);
 const p=item('b',{pso:'4:2'},'Presidential FA Cup Northern Region\nAlpha FC 0-0 Beta FC (4-2 pens)');
 const verified=preview([draw,p]);assert.deepEqual(verified.proposals[0].changes,{homeScore:0,awayScore:0,pso:'4:2'});assert.equal(verified.proposals[0].winner,'Alpha FC');
 const stored=cup();Object.assign(feeder(stored),first.proposals[0].changes);
 assert.deepEqual(preview([draw,p],stored).proposals[0].changes,{pso:'4:2'});
 Object.assign(feeder(stored),verified.proposals[0].changes);
 assert.equal(preview([draw,p],stored).proposals.length,0);
 assert.equal(preview([item('x',{pso:'4:2'})]).proposals.length,0);
});
test('FA reversed penalty orientation and independently stated winner-only result are protected',()=>{
 const reversed=item('a',{homeTeam:'Beta FC',awayTeam:'Alpha FC',pso:'5:4'},'Presidential FA Cup\nBeta FC 0-0 Alpha FC (5-4 pens)');
 assert.deepEqual(preview([reversed]).proposals[0].changes,{homeScore:0,awayScore:0,pso:'4:5'});
 const winner=item('b',{winnerSide:'away'},'Presidential FA Cup\nBeta FC advances on penalties against Alpha FC');
 assert.deepEqual(preview([winner]).proposals[0].changes,{homeScore:0,awayScore:0,winnerSide:'away'});
 const unknown=item('c',{winnerSide:'away',homeScore:null,awayScore:null},'Presidential FA Cup\nBeta FC wins on penalties against Alpha FC');
 assert.deepEqual(preview([unknown]).proposals[0].changes,{winnerSide:'away'});
 const bad=item('d',{winnerSide:'away',homeScore:null,awayScore:null});
 assert.equal(preview([bad]).proposals.length,0);
});
test('FA holds conflicting scores, live scores, unverified bracket scores and cross-competition posts',()=>{
 for(const rows of [
  [item('a',{homeScore:1,awayScore:0}),item('b',{homeScore:0,awayScore:1})],
  [item('a',{homeScore:5,awayScore:2},'Presidential FA Cup\nAlpha FC (0) 4-2 (0) Beta FC')],
  [item('a',{status:'live',homeScore:1,awayScore:0})],
  [item('a',{homeScore:1,awayScore:0},'Presidential FA Cup\nNRFA Mmbelwa Cup')],
  [item('a',{pso:'4:4'},'Presidential FA Cup\nAlpha FC 0-0 Beta FC (4-4 pens)')]
 ])assert.equal(preview(rows).proposals.length,0);
});

test('FA late final requires explicit old/new date and same fixture evidence, not the post timestamp alone',()=>{
 const now=Date.parse('2026-12-07T18:00:00Z');
 const report=item('final',{dateText:'2026-12-07',homeScore:0,awayScore:2});
 report.sourceTimestamp='2026-12-07T16:00:00Z';
 const notice=item('notice',{dateText:'2026-12-07',status:'scheduled',homeScore:null,awayScore:null},'Presidential FA Cup Northern Region\nFixture rescheduled: Alpha FC vs Beta FC from 2026-12-06 to 2026-12-07');
 notice.sourceTimestamp='2026-12-06T16:00:00Z';
 notice.structured.facts=[{type:'notice',data:{notice_type:'schedule_change',field:'date',subject:'Alpha FC vs Beta FC',old_value:'2026-12-06',new_value:'2026-12-07'}}];
 assert.equal(planResults([report],cup(),{now}).proposals.length,0);
 const out=planResults([notice,report],cup(),{now});
 assert.equal(out.proposals.length,1,JSON.stringify(out));
 assert.deepEqual(out.proposals[0].changes,{date:'2026-12-07',homeScore:0,awayScore:2});
 assert.equal(out.proposals[0].previousDate,'2026-12-06');
 assert.equal(out.proposals[0].authorizedDateChange,true);
 assert.equal(out.proposals[0].winner,'Beta FC');
 const bad=structuredClone(notice);bad.structured.facts[0].data.old_value='2026-12-05';
 assert.equal(planResults([bad,report],cup(),{now}).proposals.length,0);
 const replay=cup();Object.assign(feeder(replay),out.proposals[0].changes);
 assert.equal(planResults([notice,report],replay,{now}).proposals.length,0);
});

test('FA postponed fixture: exact reschedule restores schedule or later result, without touching cancelled or completed fixtures',()=>{
 const now=Date.parse('2026-12-07T18:00:00Z');
 const c=cup();Object.assign(feeder(c),{postponed:true,status:'postponed'});
 const notice=item('notice',{dateText:'2026-12-08',status:'scheduled',homeScore:null,awayScore:null},'Presidential FA Cup Northern Region\nFixture rescheduled: Alpha FC vs Beta FC from 2026-12-06 to 2026-12-08');
 notice.sourceTimestamp='2026-12-07T16:00:00Z';
 notice.structured.facts=[{type:'notice',data:{notice_type:'schedule_change',field:'date',subject:'Alpha FC vs Beta FC',old_value:'2026-12-06',new_value:'2026-12-08'}}];
 const scheduled=planSchedule([notice],c,{},now);
 assert.equal(scheduled.proposals.length,1,JSON.stringify(scheduled));
 assert.deepEqual(scheduled.proposals[0].changes,{date:'2026-12-08',postponed:false,status:null});
 const report=item('final',{dateText:'2026-12-08',homeScore:1,awayScore:2});
 report.sourceTimestamp='2026-12-08T16:00:00Z';
 const later=Date.parse('2026-12-08T18:00:00Z');
 const out=planResults([notice,report],c,{now:later});
 assert.equal(out.proposals.length,1,JSON.stringify(out));
 assert.deepEqual(out.proposals[0].changes,{date:'2026-12-08',postponed:false,status:null,homeScore:1,awayScore:2});
 assert.equal(out.proposals[0].winner,'Beta FC');
 assert.equal(planResults([report],c,{now:later}).proposals.length,0);
 const wrong=structuredClone(notice);wrong.latestObservation.text=wrong.latestObservation.text.replace('Alpha FC','Wrong FC');
 assert.equal(planSchedule([wrong],c,{},now).proposals.length,0);
 const cancelled=structuredClone(c);feeder(cancelled).cancelled=true;
 assert.equal(planResults([notice,report],cancelled,{now:later}).proposals.length,0);
});

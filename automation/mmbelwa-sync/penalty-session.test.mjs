import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewPenaltySession} from './penalty-session.mjs';
import {auditPenaltySessions} from './penalty-session-audit.mjs';

const cup=(id='mmbelwaCup')=>({id,year:2026,rounds:[{matches:[
 {id:'a',home:'Alpha FC',away:'Beta FC',homeKo:'알파',awayKo:'베타',date:'2026-12-05',homeScore:2,awayScore:2},
 {id:'b',home:'Gamma FC',away:'Alpha FC / Beta FC winner',homeKo:'감마',awayKo:'알파 / 베타 승자',awayWinnerOf:'a'}
]}]});
const reg=(id='mmbelwaCup')=>({cupId:id,season:2026,fixtureId:'a',parentId:'match-1',date:'2026-12-05',home:'Alpha FC',away:'Beta FC',score:[2,2],phase:'regulation_final',sourceId:'reg-1',observedAt:'2026-12-05T14:00:00Z',verified:true});
const session=(r,extra={})=>({...r,sessionId:'pk-1',sourceId:'p-1',observedAt:'2026-12-05T14:05:00Z',score:[1,0],phase:'shootout_live',...extra});
const get=(c,id)=>c.rounds.flatMap(r=>r.matches).find(f=>f.id===id);
const now=Date.parse('2026-12-05T16:00:00Z');
const run=(c,r,rows)=>previewPenaltySession(c,r,rows,{now});
for(const cupId of ['mmbelwaCup','faCup2627'])test(cupId+' canonical shootout previews live and final separately, preserves regulation and advances existing slot',()=>{
 const c=cup(cupId),r=reg(cupId),before=JSON.stringify(c);
 const waiting=run(c,r,[]);
 assert.equal(waiting.decision,'waiting_for_shootout');
 const live=session(r);
 const progress=run(c,r,[live]);
 assert.equal(progress.decision,'live_preview');assert.deepEqual(progress.live.penaltyScore,[1,0]);assert.equal(progress.patch,null);
 assert.deepEqual(progress.advancement,[]);
 const final=session(r,{phase:'shootout_final',sourceId:'p-2',observedAt:'2026-12-05T14:15:00Z',score:[5,4]});
 const out=run(c,r,[final,live,live]);
 assert.equal(out.decision,'final_preview');assert.deepEqual(out.patch,{pso:'5:4',winnerSide:'home'});
 assert.deepEqual(out.advancement,[{fixtureId:'b',side:'away',team:'Alpha FC',teamKo:'알파'}]);
 assert.deepEqual(out.regulationScore,[2,2]);assert.equal(out.writeAllowed,false);assert.equal(out.apiAdapterVerified,false);
 assert.equal(JSON.stringify(c),before);
 Object.assign(get(c,'a'),out.patch);
 Object.assign(get(c,'b'),{away:'Alpha FC',awayKo:'알파'});
 assert.equal(run(c,r,[final]).decision,'no_change');
});
test('reversed participants and winner-only official evidence preserve orientation without inventing penalties',()=>{
 const c=cup(),r=reg(),final=session(r,{home:'Beta FC',away:'Alpha FC',phase:'shootout_final',score:null,winnerSide:'home'});
 const out=run(c,r,[final]);
 assert.equal(out.decision,'final_preview');assert.deepEqual(out.patch,{winnerSide:'away'});assert.equal(out.winnerOnly,true);
 assert.equal(out.advancement[0].team,'Beta FC');assert.equal(out.penaltyScore,null);
 const score=session(r,{home:'Beta FC',away:'Alpha FC',phase:'shootout_final',score:[5,4],winnerSide:'home'});
 assert.deepEqual(run(c,r,[score]).patch,{pso:'4:5',winnerSide:'away'});
});
test('unverified association, foreign cup, wrong parent/date, unknown teams and invalid status remain held',()=>{
 const r=reg();
 for(const extra of [{verified:false},{cupId:'faCup2627'},{parentId:'other'},{date:'2026-12-06'},{fixtureId:'b'},{home:'Wrong FC'},{phase:'full_time'},{observedAt:'2026-12-05T13:59:00Z'},{sourceId:r.sourceId}]){
  assert.equal(run(cup(),r,[session(r,extra)]).decision,'held');
 }
 assert.equal(run(cup(),{...r,score:[2,1]},[]).decision,'held');
});
test('live, conflicting final, repeated IDs, stale regressions and stored result protection fail closed',()=>{
 const c=cup(),r=reg(),live=session(r),final=session(r,{phase:'shootout_final',sourceId:'p-2',observedAt:'2026-12-05T14:15:00Z',score:[5,4]});
 for(const rows of [
  [live,{...live,score:[2,0]}],
  [live,{...final,sessionId:'pk-2'}],
  [live,{...final,score:[0,0]}],
  [{...live,winnerSide:'home'}],
  [final,{...final,sourceId:'p-3',score:[4,5]}],
  [{...final,winnerSide:'away'}],
  [{...live,score:[3,0]},{...final,score:[2,1]}],
  [final,{...live,observedAt:'2026-12-05T14:16:00Z'}],
 ])assert.equal(run(c,r,rows).decision,'held');
 get(c,'a').pso='4:5';
 assert.equal(run(c,r,[final]).decision,'held');
});
test('protected target and unregistered links never produce an invented fixture',()=>{
 const r=reg(),final=session(r,{phase:'shootout_final',score:[5,4]});
 const c=cup();get(c,'b').away='Other FC';
 assert.equal(run(c,r,[final]).reason,'downstream_participant_conflict');
 for(const round of c.rounds)round.matches=round.matches.filter(f=>f.id!=='b');
 assert.deepEqual(run(c,r,[final]).advancement,[]);
});
test('API schema inventory stays read-only and strips text and player payloads',()=>{
 const items=[{rawUpdateId:'706',latestObservation:{text:'NRFA Mmbelwa Cup penalties PrivatePlayerName'},structured:{competition:{code:'nrfa_mmbelwa_cup'},matches:[{homeTeam:'Alpha FC',awayTeam:'Beta FC',status:'full_time',homeScore:2,awayScore:2,session:{phase:'penalty',homeScore:4},events:[{player:'PrivatePlayerName'}]}]}},
 {rawUpdateId:'707',structured:{competition:{code:'presidential_fa_cup'},matches:[{homeTeam:'Alpha FC',awayTeam:'Beta FC',status:'shootout',homeScore:1,awayScore:1,pso:'4:3'}]}}];
 const report=auditPenaltySessions(items,[cup(),cup('faCup2627')]);
 assert.equal(report.items,2);assert.equal(report.rows.length,2);assert.equal(report.rows[1].cupId,'faCup2627');
 assert.equal(report.apiAdapterVerified,false);assert.equal(report.writeAllowed,false);
 assert.ok(!JSON.stringify(report).includes('PrivatePlayerName'));assert.ok(report.keys['item.structured.matches[].session:object']);
});

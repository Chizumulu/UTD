import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const app=readFileSync('app.js','utf8');
const from=app.indexOf('  function collectCupPenaltyLivePreviews('),to=app.indexOf('  let cupPenaltyLivePreviews',from);
assert.ok(from>=0&&to>from);
const collect=vm.runInNewContext(app.slice(from,to)+'\ncollectCupPenaltyLivePreviews');
const now=Date.parse('2026-12-06T15:05:00Z');
const cups=['mmbelwaCup','faCup2627'].map(id=>({id,rounds:[{matches:[{id:'one',date:'2026-12-06',home:'Alpha FC',away:'Beta FC',homeScore:1,awayScore:1}]}]}));
const item=(code='mmbelwa_cup',extra={},text='Penalty shootout in progress\nAlpha FC (1) 3-2 (1) Beta FC',ts='2026-12-06T15:00:00Z')=>({sourceTimestamp:ts,structured:{competition:{code},matches:[{homeTeam:'Alpha FC',awayTeam:'Beta FC',status:'live',homeScore:3,awayScore:2,...extra}]},latestObservation:{text}});
test('existing structured response projects explicit live PK only, separate from stored scores and winners',()=>{
 const before=JSON.stringify(cups);
 const result=collect(cups,[item(),item('presidential_fa_cup')],now);
 assert.equal(result.get('mmbelwaCup:one').score,'3:2');
 assert.equal(result.get('faCup2627:one').score,'3:2');
 assert.equal(JSON.stringify(cups),before);
});
test('live PK preview expires and fails closed without explicit proof, identity, or confirmed draw',()=>{
 for(const x of [
 item('mmbelwa_cup',{},'Alpha FC (1) 3-2 (1) Beta FC'),
 item('mmbelwa_cup',{status:'full_time'}),
 item('mmbelwa_cup',{homeScore:9}),
 item('mmbelwa_cup',{winnerSide:'home'}),
 item('mmbelwa_cup',{dateText:'2026-12-05'}),
 item('mmbelwa_cup',{},undefined,'2026-12-06T14:50:00Z'),
 item('mmbelwa_cup',{},'NRFA League One\nPenalty shootout in progress\nAlpha FC (1) 3-2 (1) Beta FC')
 ])assert.equal(collect(cups,[x],now).size,0);
 const unplayed=JSON.parse(JSON.stringify(cups));for(const c of unplayed)for(const r of c.rounds)for(const m of r.matches)delete m.homeScore;
 assert.equal(collect(unplayed,[item()],now).size,0);
});
test('reverse orientation, later final and conflicting live scores never cause false live display',()=>{
 const rev=item('mmbelwa_cup',{homeTeam:'Beta FC',awayTeam:'Alpha FC',homeScore:2,awayScore:3},'Penalty shootout in progress\nBeta FC (1) 2-3 (1) Alpha FC');
 assert.equal(collect(cups,[rev],now).get('mmbelwaCup:one').score,'3:2');
 const final=item('mmbelwa_cup',{status:'full_time'},'NRFA Mmbelwa Cup','2026-12-06T15:02:00Z');
 assert.equal(collect(cups,[item(),final],now).size,0);
 const regression=item('mmbelwa_cup',{homeScore:2,awayScore:2},'Penalty shootout in progress\nAlpha FC (1) 2-2 (1) Beta FC','2026-12-06T15:02:00Z');
 assert.equal(collect(cups,[item(),regression],now).size,0);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const data = readFileSync('data.js', 'utf8');
const start = data.indexOf('function cupWinnerSide(');
const end = data.indexOf('\n];', data.indexOf('const cupTournaments = [', start));
assert.ok(start >= 0 && end > start);
const ctx = vm.createContext({});
vm.runInContext(data.slice(start, end + 3) + '\nthis.api = {cupWinnerSide, resolveCupPlayoffWinners, getCups};', ctx);
const {cupWinnerSide: winner, resolveCupPlayoffWinners: resolve, getCups} = ctx.api;
const m = {home:'A', away:'B'};
const cases = [
 [{...m}, ''], [{...m,winnerSide:'home'},'home'], [{...m,winnerSide:'away'},'away'],
 [{...m,winnerSide:'invalid'},''], [{...m,winnerSide:'away',postponed:true},''],
 [{...m,winnerSide:'away',homeScore:1},''], [{...m,winnerSide:'away',away:'A / B winner'},''],
 [{...m,winnerSide:'away',homeScore:2,awayScore:1},'home'],
 [{...m,winnerSide:'home',homeScore:0,awayScore:3},'away'],
 [{...m,homeScore:1,awayScore:1,pso:'4:5'},'away'],
 [{...m,homeScore:0,awayScore:0},'']
];
for (const [match, expected] of cases) assert.equal(winner(match),expected,JSON.stringify(match));
const synthetic = {rounds:[{labelEn:'Feeder',matches:[{...m,id:'a',winnerSide:'away'}]},{labelEn:'Intermediate',matches:[{home:'C',away:'A / B winner',awayWinnerOf:'a',id:'b',winnerSide:'away'}]},{labelEn:'Final',matches:[{home:'D',away:'C / B winner',awayWinnerOf:'b'}]}]};
const out = resolve(synthetic);
assert.equal(out.rounds.find(r=>r.labelEn==='Intermediate').matches[0].away,'B');
assert.equal(out.rounds.find(r=>r.labelEn==='Final').matches[0].away,'B');
assert.equal(synthetic.rounds.find(r=>r.labelEn==='Intermediate').matches[0].away,'A / B winner');
assert.equal(out.rounds.find(r=>r.labelEn==='Feeder').matches[0].homeScore,undefined);
assert.equal(out.rounds.find(r=>r.labelEn==='Feeder').matches[0].awayScore,undefined);
const fa = getCups().find(c=>c.id==='faCup2627');
const po1 = fa.rounds.flatMap(r=>r.matches).find(m=>m.id==='north-playoff-1');
assert.equal(winner(po1),'away');
assert.equal(po1.away,'Chandamale FC');
assert.equal(po1.homeScore,0);
assert.equal(po1.awayScore,3);
assert.equal(po1.pso,undefined);
const po2 = fa.rounds.find(r=>r.labelEn==='Play-off Second Round').matches;
for (const [i,date,venue] of [[0,'2026-12-07','Rumphi'],[1,'2026-12-06','Masamba Asiyana'],[2,'2026-12-06','Chisumbu']]) {
 assert.equal(po2[i].date,date); assert.equal(po2[i].time,'15:00'); assert.equal(po2[i].venueEn,venue);
 assert.equal(winner(po2[i]),'');
}
assert.equal(po2[2].away,'Chandamale FC');
assert.equal(getCups().find(c=>c.id==='mmbelwaCup').id,'mmbelwaCup');
console.log('Cup winner-only and official playoff fixture tests passed');

const {planResults}=await import('../automation/cup-sync/plan-results.mjs');
const {planSchedule}=await import('../automation/cup-sync/plan-schedule.mjs');
const fixtureItem=(extra={})=>({rawUpdateId:'synthetic-fa',latestObservation:{text:'Presidential FA Cup Northern Region'},structured:{competition:{code:'presidential_fa_cup'},matches:[{homeTeam:po1.home,awayTeam:po1.away,roundText:'Play-off 1',dateText:po1.date,status:'finished',homeScore:0,awayScore:2,...extra}]}});
// Keep the original score-unknown regression using an isolated historical fixture.
const historical=structuredClone(fa);
const historicalPo1=historical.rounds.flatMap(r=>r.matches).find(m=>m.id==='north-playoff-1');
delete historicalPo1.homeScore;delete historicalPo1.awayScore;
assert.equal(winner(historicalPo1),'away');
assert.equal(winner(po1),'away');
const scoreEnrich=planResults([fixtureItem()],historical);
assert.equal(scoreEnrich.proposals.length,1);
assert.equal(scoreEnrich.proposals[0].changes.awayScore,2);
assert.equal(scoreEnrich.proposals[0].winner,po1.away);
const conflict=planResults([fixtureItem({homeScore:2,awayScore:0})],historical);
assert.equal(conflict.proposals.length,0);
assert.ok(conflict.held.some(x=>x.reason==='stored_winner_conflict'));
const missing=planResults([fixtureItem({homeScore:null,awayScore:null,winnerSide:'away'})],historical);
assert.equal(missing.proposals.length,0);
assert.ok(missing.held.some(x=>x.reason==='invalid_score'));
const reschedule=planSchedule([fixtureItem({status:'scheduled',dateText:'2026-12-07',homeScore:null,awayScore:null})],historical);
assert.equal(reschedule.proposals.length,0);
assert.ok(reschedule.held.some(x=>x.reason==='fixture_already_completed'));
console.log('FA Cup stored winner protection and later score enrichment tests passed');

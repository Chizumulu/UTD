import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {pendingClubFinals} from '../cup-sync/final-score-recovery.mjs';
const now=Date.parse('2026-12-06T15:40:00Z');
const match={id:'mmbelwa-r1-14',home:'Chintheche United FC',away:'Chizumulu United FC',date:'2026-12-06',time:'14:30'};
const data=(m,competition='mmbelwaCup')=>({cupTournaments:[{id:competition,rounds:[{labelEn:'Round 1',matches:[m]}]}]});
test('pending club cup final is eligible only after two hours, within 48 hours',()=>{
 assert.equal(pendingClubFinals(data(match),{now,competition:'mmbelwaCup'})[0]?.id,match.id);
 assert.equal(pendingClubFinals(data(match),{now:now-2*3600000}).length,0);
 assert.equal(pendingClubFinals(data(match),{now:now+49*3600000}).length,0);
 assert.equal(pendingClubFinals(data(match,'faCup2627'),{now,competition:'faCup2627'}).length,1);
 assert.equal(pendingClubFinals(data(match),{now,competition:'faCup2627'}).length,0);
});
test('never recover known results, cancelled fixtures, unknown dates or non-club matches',()=>{
 for(const patch of [{homeScore:0,awayScore:0},{pso:'4:3'},{winnerSide:'away'},{postponed:true},{forfeit:true},{status:'cancelled'},{date:'2026-02-30'},{time:null},{away:'TBD'},{away:'Other FC'},{home:'Other match winner'}]){
  assert.equal(pendingClubFinals(data({...match,...patch}),{now}).length,0,JSON.stringify(patch));
 }
});
test('league identity is deduplicated and a result overrides the schedule',()=>{
 const f={fixtureId:'league-club',homeEn:match.home,awayEn:match.away,kickoffDate:match.date,kickoffTime:match.time};
 const d={scheduledRounds:{1:[f]},roundsData:{1:[f]}};
 assert.equal(pendingClubFinals(d,{now,competition:'league'}).length,1);
 d.roundsData[1]=[{...f,homeScore:0,awayScore:1}];
 assert.equal(pendingClubFinals(d,{now,competition:'league'}).length,0);
});

test('scheduled recovery covers both confirmed Dec 20 regional ties without Chizumulu',()=>{
 const data=readSeoData(readFileSync('data.js','utf8'));
 const cup=data.cupTournaments.find(c=>c.id==='mmbelwaCup');
 for(const f of cup.rounds.flatMap(r=>r.matches).filter(f=>['mmbelwa-r2-5','mmbelwa-r2-6'].includes(f.id))){
  for(const k of ['homeScore','awayScore','pso','winnerSide','winnerSource','status','resultType'])delete f[k];
 }
 const opts={competition:'mmbelwaCup',now:Date.parse('2026-12-20T17:00:00Z')};
 const ids=()=>pendingClubFinals(data,opts).map(f=>f.id);
 assert.ok(ids().includes('mmbelwa-r2-5'));
 assert.ok(ids().includes('mmbelwa-r2-6'));
 assert.ok(!ids().includes('mmbelwa-r2-pending-chizumulu'));
 const both=cup.rounds.flatMap(r=>r.matches).filter(f=>['mmbelwa-r2-5','mmbelwa-r2-6'].includes(f.id));
 both[0].postponed=true;both[1].homeScore=1;both[1].awayScore=2;
 assert.ok(!ids().includes(both[0].id)&&!ids().includes(both[1].id));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {hasFaCupEvidence,matchCupItems} from './match-fixtures.mjs';
import {planResults} from './plan-results.mjs';
import {pendingClubFinals} from './final-score-recovery.mjs';
import {recentFinalEvidence} from '../mmbelwa-sync/worker-result-dispatch.mjs';

// Synthetic structured envelope for the owner-supplied 12 Dec NRFA result notice.
// The original live API payload was not available; this does not assert its schema values.
const now=Date.parse('2026-12-12T17:25:00Z');
const timestamp='2026-12-12T17:17:00Z';
const raw='Presidential Cup\nRound 1 Results (North)\n\nMzwawa Fc 0️⃣-2️⃣ Embangweni United FC\n(Mombo Banda, Isaac Ngulube)\n\nChipelembe FC 0️⃣-3️⃣ Karonga Pirates\n\nNRFA-TransformingTheGame';
const fixture=(id,home,away,extra={})=>({id,home,away,date:'2026-12-12',time:'15:00',...extra});
const cup={id:'faCup2627',rounds:[{labelEn:'First Round – Regional',matches:[
 fixture('north-r1-1','Mzwawa FC','Embangweni United FC',{homeScore:0,awayScore:2}),
 fixture('north-r1-5','Chipelembe FC','Karonga Pirates FC',{winnerSide:'away'})
]}]};
const withKarongaFixture=(changes)=>{
 const round=cup.rounds.find(({labelEn})=>labelEn==='First Round – Regional');
 const target=round.matches.find(({id})=>id==='north-r1-5');
 assert.ok(target,'Karonga verification fixture is required');
 return {...cup,rounds:[{...round,matches:[{...target,...changes}]}]};
};
const match=(homeTeam,awayTeam,homeScore,awayScore)=>({homeTeam,awayTeam,homeScore,awayScore,status:'full_time',roundText:'Round 1',dateText:null});
const item={rawUpdateId:'synthetic-nrfa-dec12',sourceTimestamp:timestamp,latestObservation:{text:raw},structured:{competition:{code:null,conflict:false},matches:[
 match('Mzwawa FC','Embangweni United FC',0,2),
 match('Chipelembe FC','Karonga Pirates',0,3)
]}};
test('short official title, north round and keycap score lines recover only missing result',()=>{
 assert.equal(matchCupItems([item],cup).matched.length,2);
 const result=planResults([item],cup,{now});
 assert.equal(result.proposals.length,1);
 assert.equal(result.proposals[0].fixtureId,'north-r1-5');
 assert.equal(result.proposals[0].changes.homeScore,0);
 assert.equal(result.proposals[0].changes.awayScore,3);
 assert.equal(result.proposals[0].winner,'Karonga Pirates FC');
 assert.equal(recentFinalEvidence([item],now).fa.size,2);
 assert.equal(recentFinalEvidence([item],now).mmbelwa.size,0);
});
test('foreign competitions and conflicting region or raw score fail closed',()=>{
 const foreign={...item,structured:{...item.structured,competition:{code:'nrfa_league_one'}}};
 assert.equal(hasFaCupEvidence(foreign,foreign.structured.matches[0]),false);
 const noFooter={...item,latestObservation:{text:raw.replace('NRFA-TransformingTheGame','')}};
 assert.equal(hasFaCupEvidence(noFooter,noFooter.structured.matches[0]),false);
 const conflict={...item,structured:{...item.structured,matches:[{...item.structured.matches[1],roundText:'Round 1 Results (South)'}]}};
 assert.equal(matchCupItems([conflict],cup).matched.length,0);
 const wrong={...item,structured:{...item.structured,matches:[{...item.structured.matches[1],awayScore:4}]}};
 assert.equal(planResults([wrong],cup,{now}).proposals.length,0);
 const wrongWinner=withKarongaFixture({winnerSide:'home'});
 assert.equal(planResults([item],wrongWinner,{now}).proposals.length,0);
});
test('FA recovery gate includes winner-only scores but not finished or forfeited matches',()=>{
 const data={cupTournaments:[cup]};
 assert.deepEqual(pendingClubFinals(data,{now,competition:'faCup2627'}).map(x=>x.id),['north-r1-5']);
 const blocked=withKarongaFixture({forfeit:true});
 assert.equal(pendingClubFinals({cupTournaments:[blocked]},{now,competition:'faCup2627'}).length,0);
});

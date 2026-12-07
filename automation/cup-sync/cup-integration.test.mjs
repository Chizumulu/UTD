import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

import {syncCup,locate,resolveCupParticipants} from './sync-cup.mjs';
import {planResults} from './plan-results.mjs';
import {planCupScorers} from './plan-scorers.mjs';
import {applyApprovedScorers} from './apply-approved-scorers.mjs';

const source = 'const cupTournaments = ' + JSON.stringify([{
    id:'faCup2627',
    rounds:[
        {labelEn:'Play-off 1',matches:[]},
        {labelEn:'Play-off Second Round',matches:[]},
        {
            labelEn:'First Round - Regional',
            matches:[
                {home:'Mzwazwa FC',away:'Embangweni United FC'},
                {home:'Bwabwa FC',away:'Mzuzu City Hammers FC'},
                {home:'Songwe Border United FC',away:'Raiply FC'},
                {
                    home:'Chizumulu United FC',
                    away:'Chilumba Barracks FC'
                }
            ]
        }
    ]
}]) + ';';

const match = {
    index:0,
    homeTeam:'Chizumulu United FC',
    awayTeam:'Chilumba Barracks FC',
    status:'scheduled',
    roundText:'NRFA First Round',
    dateText:'SUN 29-11-2026',
    timeText:'3:00pm',
    venue:'Majaliro Ground',
    competitionCode:null
};

function item(id,m,code=null){
    return {
        rawUpdateId:id,
        latestObservation:{text:'#PresidentialFACup'},
        structured:{
            competition:{code,conflict:false},
            matches:[m]
        }
    };
}

const fixture = cup => cup.rounds[2].matches[3];

const scheduled = syncCup(source,[item(9001,match)]);

assert.equal(fixture(scheduled.cup).date,'2026-11-29');
console.log('PASS 1: Schedule date');

assert.equal(fixture(scheduled.cup).time,'15:00');
console.log('PASS 2: Kickoff time');

assert.equal(fixture(scheduled.cup).venueEn,'Majaliro Ground');
assert.equal(fixture(scheduled.cup).venueType,'away');
console.log('PASS 3: Away venue classification');

const finalMatch = {
    ...match,
    status:'full_time',
    homeScore:2,
    awayScore:1,
    events:[
        {
            type:'goal',
            team:'Chizumulu United FC',
            minute:25,
            players:[{role:'scorer',name:'Gift Gilbert'}]
        },
        {
            type:'goal',
            team:'Chizumulu United FC',
            minute:67,
            players:[{role:'scorer',name:'Gift Gilbert'}]
        },
        {
            type:'goal',
            team:'Chilumba Barracks FC',
            minute:80,
            players:[{role:'scorer',name:'Opponent Player'}]
        }
    ]
};

const api = [item(9002,finalMatch)];

const completed = syncCup(scheduled.source,api);

assert.equal(fixture(completed.cup).homeScore,2);
assert.equal(fixture(completed.cup).awayScore,1);
console.log('PASS 4: Final score applied');

const snapshot = JSON.parse(JSON.stringify(completed.cup));

const planned = planCupScorers(api,snapshot);

assert.equal(planned.proposals.length,1);
const p = planned.proposals[0];

assert.equal(p.fixtureId,'round:2:match:3');
console.log('PASS 5: Scorer proposal generated');

assert.deepEqual(p.goals,[
    {name:'Gift Gilbert',count:2,side:'home'}
]);
console.log('PASS 6: Chizumulu scorers only');

assert.equal(p.dispatchType,'cup-scorer-proposal-approved');
console.log('PASS 7: Cup dispatch routing');

const worker = fs.readFileSync(
    'automation/scorer-approval/worker.js','utf8'
);

const lines = worker.split(/\r?\n/).filter(
    line => line.includes('const fixture=cup.rounds.flatMap')
);

assert.equal(lines.length,1);

const found = vm.runInNewContext(
    lines[0].trim()+'\nfixture;',
    {cup:snapshot,p}
);

assert.equal(found.home,'Chizumulu United FC');
assert.equal(found.away,'Chilumba Barracks FC');
console.log('PASS 8: Worker fixture lookup');

const approved = applyApprovedScorers(completed.source,p);

assert.deepEqual(
    fixture(locate(approved).cup).chizumuluScorers,
    [{name:'Gift Gilbert',count:2}]
);
console.log('PASS 9: Approved scorers saved');

assert.equal(applyApprovedScorers(approved,p),approved);
console.log('PASS 10: Duplicate approval prevented');

assert.equal(syncCup(approved,api).source,approved);
console.log('PASS 11: Repeated sync preserves scorers');

const league = syncCup(source,[
    item(9003,finalMatch,'nrfa_league_one')
]);

assert.equal(league.source,source);
console.log('PASS 12: League result cannot modify cup');

const incomplete = planCupScorers([
    item(9004,{
        ...finalMatch,
        events:[finalMatch.events[0]]
    })
],snapshot);

assert.equal(incomplete.proposals.length,0);
console.log('PASS 13: Incomplete scorer report blocked');

const forfeited = syncCup(scheduled.source,[
    item(9005,{
        ...finalMatch,
        homeScore:3,
        awayScore:0,
        forfeit:true
    })
]);

assert.equal(fixture(forfeited.cup).homeScore,3);
assert.equal(fixture(forfeited.cup).awayScore,0);
assert.equal(fixture(forfeited.cup).forfeit,undefined);
assert.equal(planCupScorers([item(9005,{...finalMatch,homeScore:3,awayScore:0,forfeit:true})],forfeited.cup).proposals.length,0);
console.log('PASS 14: Official cup score accepted without classification; administrative scorer evidence remains blocked');

console.log('ALL 14 INTEGRATION TESTS PASSED');


// Synthetic two-result batch, never a claim about the actual Dec 6 scores.
const recoverySource='const cupTournaments = '+JSON.stringify([{id:'faCup2627',rounds:[
 {labelEn:'Play-off 1',matches:[{id:'p1',home:'Emazwini FC',away:'Chandamale FC',homeScore:0,awayScore:3,date:'2026-11-29'}]},
 {labelEn:'Play-off Second Round',matches:[
  {id:'p2-a',home:'Brazil Vuwa FC',away:'Blue Spot FC',date:'2026-12-06',time:'15:00',venueEn:'Original Ground'},
  {id:'p2-b',home:'Karonga Pirates FC',away:'Emazwini / Chandamale winner',awayWinnerOf:'p1',date:'2026-12-06',time:'15:00'}]},
 {labelEn:'First Round - Regional',matches:[{id:'r1',home:'Chikaya Rangers FC',away:'Brazil Vuwa FC',awayWinnerOf:'p2-a'}]}
]}])+';';
const resultItem={rawUpdateId:'synthetic-batch',sourceTimestamp:'2026-12-06T17:00:00Z',
 latestObservation:{text:'#PresidentialFACup\n#SUN 06-12-2026\nResults\n1. Brazil Vuwa (1) 2-4 (1) Blue Spot @Different Ground\n2. Karonga Pirates 2-0 Chandamale'},
 structured:{competition:{code:'presidential_fa_cup'},matches:[
  {homeTeam:'Brazil Vuwa',awayTeam:'Blue Spot',homeScore:2,awayScore:4,status:'full_time',dateText:'2026-12-06',roundText:'Play-off Second Round'},
  {homeTeam:'Karonga Pirates',awayTeam:'Chandamale',homeScore:2,awayScore:0,status:'finished',dateText:'2026-12-06',roundText:'Play-off Second Round'}
 ]}};
const recovered=syncCup(recoverySource,[resultItem]);
const byId=(c,id)=>c.rounds.flatMap(r=>r.matches).find(f=>f.id===id);
assert.deepEqual([byId(recovered.cup,'p2-a').homeScore,byId(recovered.cup,'p2-a').awayScore,byId(recovered.cup,'p2-a').pso],[1,1,'2:4']);
assert.equal(byId(recovered.cup,'p2-a').venueEn,'Original Ground');
assert.equal(byId(recovered.cup,'p2-b').away,'Chandamale FC');
assert.equal(byId(recovered.cup,'p2-b').homeScore,2);
assert.equal(byId(recovered.cup,'r1').away,'Brazil Vuwa FC');
assert.equal(byId(recovered.cup,'r1').resultMatchBlocked,true);
assert.equal(syncCup(recovered.source,[resultItem]).source,recovered.source);
const bad=structuredClone(resultItem);bad.structured.matches[0].homeScore=7;
const partial=syncCup(recoverySource,[bad]);
assert.equal(byId(partial.cup,'p2-a').homeScore,undefined);
assert.equal(byId(partial.cup,'p2-b').homeScore,2);
console.log('PASS: independent verified FA results, raw PK normalization, venue preservation and protected target');

const missingDate=structuredClone(resultItem);
delete missingDate.structured.matches[0].dateText;
const datedPreview=planResults([missingDate],resolveCupParticipants(locate(recoverySource).cup),{now:Date.parse('2026-12-06T18:00:00Z')});
assert.equal(datedPreview.proposals.find(p=>p.fixtureId==='p2-a').changes.pso,'2:4');
missingDate.latestObservation.text=missingDate.latestObservation.text.replace('#SUN 06-12-2026','#MON 07-12-2026');
const wrongDate=planResults([missingDate],resolveCupParticipants(locate(recoverySource).cup),{now:Date.parse('2026-12-07T18:00:00Z')});
assert.equal(wrongDate.proposals.some(p=>p.fixtureId==='p2-a'),false);

// Observed structured feed shape; exact raw score line below is a synthetic control.
const blueSport={rawUpdateId:'synthetic-blue-sport',sourceTimestamp:'2026-12-06T16:00:00Z',latestObservation:{text:'Presidential FA Cup\nFull Time: Brazil Vuwa 3-3 Blue Sport'},structured:{competition:{code:'presidential_fa_cup'},matches:[{homeTeam:'Brazil Vuwa',awayTeam:'Blue Sport',roundText:null,dateText:null,status:'full_time',homeScore:3,awayScore:3}]}};
const bluePreview=planResults([blueSport],resolveCupParticipants(locate(recoverySource).cup),{now:Date.parse('2026-12-06T18:00:00Z')});
assert.deepEqual(bluePreview.proposals[0].changes,{homeScore:3,awayScore:3});
assert.equal(bluePreview.proposals[0].winner,null);
const blueWrong=structuredClone(blueSport);blueWrong.sourceTimestamp='2026-12-07T16:00:00Z';
assert.equal(planResults([blueWrong],resolveCupParticipants(locate(recoverySource).cup),{now:Date.parse('2026-12-07T18:00:00Z')}).proposals.length,0);

// The result lines, timestamps and exact competition hashtag were observed
// in API 726/732. No other parts of their raw posts are asserted.
const observedFT={rawUpdateId:726,sourceTimestamp:'2026-12-06T15:17:32.000Z',latestObservation:{text:'Brazil Vuwa 3-3 Blue Sport\n#PresidentialFACupPlayOffs'},structured:{competition:{code:null},matches:[{homeTeam:'Brazil Vuwa',awayTeam:'Blue Sport',roundText:null,dateText:null,status:'full_time',homeScore:3,awayScore:3,pso:null}]}};
const observedPK={...structuredClone(observedFT),rawUpdateId:732,sourceTimestamp:'2026-12-06T15:35:08.000Z',latestObservation:{text:'Blue Sport advance after a 4-2 penalty shootout victory following a 3-3 draw.\n#PresidentialFACupPlayOffs'}};
const observedCup=resolveCupParticipants(locate(recoverySource).cup),observedAt=Date.parse('2026-12-07T06:00:00Z');
const observedPlan=planResults([observedFT,observedPK],observedCup,{now:observedAt});
assert.deepEqual(observedPlan.proposals[0].changes,{homeScore:3,awayScore:3,pso:'2:4'});
assert.equal(observedPlan.proposals[0].winner,'Blue Spot FC');
assert.equal(planResults([observedPK],observedCup,{now:observedAt}).proposals.length,0);
const wrongCompetition=structuredClone(observedPK);wrongCompetition.structured.competition.code='nrfa_league_one';
assert.deepEqual(planResults([observedFT,wrongCompetition],observedCup,{now:observedAt}).proposals[0].changes,{homeScore:3,awayScore:3});

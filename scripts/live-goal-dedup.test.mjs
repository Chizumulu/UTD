import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME,AWAY,goal,post,evaluate,createHarness} from './live-goal-dedup-harness.mjs';
const minutes=r=>r.goals.filter(g=>!g.isHome).map(g=>g.minuteText);
test('screenshot reproduction: timed count=2 is not two goals in the same minute; score stays 1:5',async()=>{
 const result=await evaluate([post([goal('Pilirani Matupi','',1,HOME),goal("Davie Ng'oma","8'",2),goal('Test Scorer B','11th minute',2),goal('Gracious Yassin',"15'",2)])]);
 assert.deepEqual(result.score,{home:1,away:5});
 assert.deepEqual(minutes(result),["8'","11th minute","15'"]);
 assert.equal(result.goals.filter(g=>g.isHome).length,1);
});
test('repeated source updates, team aliases and minute spelling collapse',async()=>{
 const result=await evaluate([post([goal("Davie Ng'oma","8'",2)]),post([goal("Davie Ng'oma","8th minute",2,'Raiply')],{ts:'2026-11-29T13:20:00Z'})],{score:[1,5]});
 assert.equal(minutes(result).length,1);
});
test('distinct minutes and stoppage time remain separate goals',async()=>{
 const result=await evaluate([post([goal('Player A',"8'"),goal('Player A',"18'"),goal('Player B',"45+2'"),goal('Player B',"45+3'")],{score:[0,4]})],{score:[0,4]});
 assert.deepEqual(minutes(result),["8'","18'","45+2'","45+3'"]);
});
test('true brace from explicit text leaves one known minute and one unknown minute',async()=>{
 const result=await evaluate([post([goal('Gracious Yassin',"15'")],{score:[0,2],text:'Gracious Yassin scored twice and completed his brace'})],{score:[0,2]});
 assert.deepEqual(minutes(result),["15'",'']);
});
test('two timed goals satisfy explicit brace without adding any extra',async()=>{
 const result=await evaluate([post([goal('Gracious Yassin',"15'"),goal('Gracious Yassin',"25'")],{score:[0,2],text:'Gracious Yassin scored twice and completed his brace'})],{score:[0,2]});
 assert.deepEqual(minutes(result),["15'","25'"]);
});
test('untimed summaries use maximum explicit total, not sum or first observation',async()=>{
 const result=await evaluate([post([goal('Player A','',1)],{score:[0,3]}),post([goal('Player A','',3),goal('Player A',"8'")],{score:[0,3],ts:'2026-11-29T13:20:00Z'})],{score:[0,3]});
 assert.deepEqual(minutes(result),["8'",'','']);
});
test('a timed assist is not a scorer; alternate goal-like type does not duplicate a known minute',async()=>{
 const ev=goal('Player A',"8'",2);
 ev.players.push({name:'Assist Player',role:'assist'});
 const result=await evaluate([post([ev,goal('Player A',"8th minute",2,AWAY,{type:'free_kick'})],{score:[0,1]})],{score:[0,1]});
 assert.equal(result.goals.length,1);assert.equal(result.goals[0].scorer,'Player A');
});
test('home and away scorer identities are separate and final score unchanged',async()=>{
 const result=await evaluate([post([goal('Same Name',"8'",2,HOME),goal('Same Name',"8'",2,AWAY)],{score:[1,1],status:'full_time'})],{score:[1,1],status:'full_time'});
 assert.equal(result.goals.length,2);assert.deepEqual(result.score,{home:1,away:1});
});
test('raw parser count is not treated as explicit text multiplier on known minute',()=>{
 const api=createHarness();
 const ev=goal('Player A',"8'",2);
 const normalized=api.applyLeagueScorerCounts(ev,new Map());
 assert.equal(normalized.players[0].count,1);
 assert.equal(normalized.players[0]._leagueScorerTotalHint,undefined);
 assert.equal(ev.players[0].count,2);
});

test('actual Raiply alias observation plus final scorer summary yields exactly five away goals and correct brace',async()=>{
 const timed=team=>[goal("Davie Ng'oma",'8',1,team),goal('Zakalia Mphamba','11',1,team),goal('Gracious Yassin','15',1,team)];
 const result=await evaluate([
  post([],{status:'full_time',ts:'2026-11-29T15:36:10Z'}),
  post([goal('Pilirani Matupi','',1,HOME),goal('Zakalia Mphamba','11'),goal('Gracious Yassin','15'),goal("Davie Ng'oma",''),goal("Davie Ng'oma",''),goal('Jason Zimba','')],{status:'full_time',ts:'2026-11-29T15:25:33Z',text:"Davie Ng'oma x2"}),
  post(timed('Raiply FC'),{score:[0,3],status:'full_time',ts:'2026-11-29T14:55:41Z'}),
  post(timed('RAIPLY'),{score:[0,3],status:'full_time',ts:'2026-11-29T14:26:00Z'})
 ],{status:'full_time'});
 assert.deepEqual(result.score,{home:1,away:5});
 assert.equal(result.goals.filter(g=>g.isHome).length,1);
 assert.deepEqual(result.goals.filter(g=>!g.isHome).map(g=>[g.scorer,g.minuteText]),[["Davie Ng'oma",'8'],['Zakalia Mphamba','11'],['Gracious Yassin','15'],["Davie Ng'oma",''],['Jason Zimba','']]);
});

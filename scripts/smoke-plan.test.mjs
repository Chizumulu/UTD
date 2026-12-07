import test from 'node:test';
import assert from 'node:assert/strict';
import {classify,skipReason,planFromGit} from './smoke-plan.mjs';
const league={fixtureId:'fixture-1',homeEn:'Home',awayEn:'Away',homeScore:1,awayScore:0};
const cup={id:'cup-1',home:'A',away:'B',homeScore:1,awayScore:0};
const src=(l=league,c=cup,extra='')=>'const roundsData = {round1: ['+JSON.stringify(l)+']};\nconst scheduledRounds = {};\nconst cupTournaments = '+JSON.stringify([{id:'cup',rounds:[{matches:[c]}]}])+';\n'+extra;
test('league score update',async()=>{
 const p=await classify(src(),src({...league,homeScore:2}));
 assert.equal(p.mode,'fixtures',p.reason);
 assert.equal(p.fixtures[0].record.homeScore,2);
 assert.equal(p.fixtures[0].kind,'league');
});
test('cup result and penalty update',async()=>{
 const p=await classify(src(),src(league,{...cup,homeScore:1,awayScore:1,pso:{home:4,away:3},winnerSide:'home'}));
 assert.equal(p.mode,'fixtures',p.reason);
 assert.equal(p.fixtures[0].kind,'cup');
 assert.equal(p.fixtures[0].record.pso.home,4);
 assert.equal(skipReason('Editorial header 360 ko',p),'');
});
test('combined league and cup',async()=>{
 const p=await classify(src(),src({...league,postponed:true},{...cup,awayScore:2}));
 assert.equal(p.mode,'fixtures',p.reason);
 assert.equal(p.fixtures.length,2);
});
test('shared code, aliases, new team, changed ID and no-op all fail closed',async()=>{
 for(const after of [src(league,cup,'const nameAliases={x:"y"};'),src({...league,homeEn:'Other'}),src({...league,fixtureId:'new'}),src(),src(league,cup,'function x(){}')])assert.equal((await classify(src(),after)).mode,'full',after);
});
test('nonliteral / syntax / missing declaration fail closed',async()=>{
 for(const after of [src().replace('"homeScore":1','"homeScore":Math.random()'),src().replace('"homeScore":1','"homeScore":1,"homeScore":2'),src().replace('const roundsData','let roundsData'),src()+' const broken = ;'])assert.equal((await classify(src(),after)).mode,'full');
});
test('repeated default-off only; unrelated tests explicit; unknown and full always run',async()=>{
 const p=await classify(src(),src({...league,homeScore:4}));
 assert.equal(p.mode,'fixtures',p.reason);
 assert.ok(skipReason('Editorial header 360 ko',p));
 assert.ok(skipReason('Personal Experience More 430 ko',p));
 for(const name of ['Editorial header 390 ko','Personal Experience More 320 ny','Personal Experience More 390 en','Personal Experience More 430 en','Personal Experience More 768 ny','desktop-1440 homepage and layout','Cup fixture summary 390 ko','head-to-head actual UI: Mafu, all opponents, and 105 league pairs','new test'])assert.equal(skipReason(name,p),'',name);
 assert.equal(skipReason('Editorial header 360 ko',{version:1,mode:'full'}),'');
 assert.equal(skipReason('Editorial header 360 ko',{}),'');
});
test('invalid git references fall back',async()=>assert.equal((await planFromGit('bad','bad')).mode,'full'));

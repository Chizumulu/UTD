import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {classify,classifyApp,snapshotMatchesPlan,validScopedPlan,skipReason,planFromGit} from './smoke-plan.mjs';
const league={fixtureId:'fixture-1',homeEn:'Home',awayEn:'Away',homeScore:1,awayScore:0};
const cup={id:'cup-1',home:'A',away:'B',homeScore:1,awayScore:0};
const player={number:49,nameEn:'Test Player',nameKo:'테스트 선수',position:'FW'};
const src=(l=league,c=cup,extra='',p=player)=>'const roundsData = {round1: ['+JSON.stringify(l)+']};\nconst scheduledRounds = {};\nconst cupTournaments = '+JSON.stringify([{id:'cup',rounds:[{matches:[c]}]}])+';\n'+ 'const squadData = '+JSON.stringify([p])+';\n'+extra;
test('league score update',async()=>{
 const p=await classify(src(),src({...league,homeScore:2}));
 assert.equal(p.mode,'scoped',p.reason);
 assert.equal(p.fixtures[0].record.homeScore,2);
 assert.equal(p.fixtures[0].kind,'league');
});
test('cup result and penalty update',async()=>{
 const p=await classify(src(),src(league,{...cup,homeScore:1,awayScore:1,pso:{home:4,away:3},winnerSide:'home'}));
 assert.equal(p.mode,'scoped',p.reason);
 assert.equal(p.fixtures[0].kind,'cup');
 assert.equal(p.fixtures[0].record.pso.home,4);
 assert.equal(skipReason('Editorial header 360 ko',p),'');
});
test('combined league and cup',async()=>{
 const p=await classify(src(),src({...league,postponed:true},{...cup,awayScore:2}));
 assert.equal(p.mode,'scoped',p.reason);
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
 assert.equal(p.mode,'scoped',p.reason);
 assert.ok(skipReason('Editorial header 360 ko',p));
 assert.ok(skipReason('Personal Experience More 430 ko',p));
 for(const name of ['Editorial header 390 ko','Personal Experience More 320 ny','Personal Experience More 390 en','Personal Experience More 430 en','Personal Experience More 768 ny','desktop-1440 homepage and layout','Cup fixture summary 390 ko','head-to-head actual UI: Mafu, all opponents, and 105 league pairs','new test'])assert.equal(skipReason(name,p),'',name);
 assert.equal(skipReason('Editorial header 360 ko',{version:1,mode:'full'}),'');
 assert.equal(skipReason('Editorial header 360 ko',{}),'');
});
test('invalid git references fall back',async()=>assert.equal((await planFromGit('bad','bad')).mode,'full'));

test('injury and recovery are scoped, identity/transfer/unknown fields fail closed',async()=>{
 const injured={...player,isInjured:true};
 const a=await classify(src(),src(league,cup,'',injured));
 assert.equal(a.mode,'scoped',a.reason);assert.deepEqual(a.scopes,['squad']);
 assert.deepEqual(a.players,[{number:49,nameEn:'Test Player',injured:true}]);assert.ok(validScopedPlan(a));
 const recovery=await classify(src(league,cup,'',injured),src());
 assert.equal(recovery.players[0].injured,false);
 for(const p of [{...player,number:48},{...player,nameEn:'Different'},{...player,isLoan:true},{...player,isInjured:'true'}]){
  assert.equal((await classify(src(),src(league,cup,'',p))).mode,'full');
 }
 assert.ok(skipReason('head-to-head actual UI: Mafu, all opponents, and 105 league pairs',a));
 for(const name of ['desktop-1440 squad','mobile-390 JavaScript runtime','standalone desktop player profile navigation, records and mobile compatibility','player modals load on demand, retry, preserve competition and cancel stale loads','prediction view loads on demand, retries and preserves model and outlook tabs','new test'])assert.equal(skipReason(name,a),'',name);
});
test('player injury and cup corrections combine, cup header retained',async()=>{
 const p=await classify(src(),src(league,{...cup,awayScore:1,pso:'4:3'},'',{...player,isInjured:true}));
 assert.deepEqual(p.scopes,['cup','squad']);assert.equal(p.fixtures.length,1);assert.equal(p.players.length,1);
 assert.equal(skipReason('Editorial header 360 ko',p),'');
 assert.equal(skipReason('Cup fixture summary 320 ko',p),'');
 assert.equal(skipReason('standalone desktop player profile navigation, records and mobile compatibility',p),'');
});
test('only known top-level squad function bodies can be scoped',async()=>{
 const before='function renderSquadView(){ return 1; }\nfunction critical(){return 1;}';
 const after=before.replace('return 1;','return 2;');
 const a=await classifyApp(before,after);
 assert.equal(a.mode,'scoped',a.reason);assert.deepEqual(a.appFunctions,['renderSquadView']);assert.ok(validScopedPlan(a));
 assert.equal(skipReason('accessibility overlay batching preserves inert and focus',a),'');
 for(const changed of [before.replace('critical(){return 1','critical(){return 2'),before.replace('renderSquadView()','renderSquadView(p)'),after+'\nconst x=1;',after+'\n// changed marker']){
  assert.equal((await classifyApp(before,changed)).mode,'full');
 }
});
test('derived cup snapshot must agree field-for-field with changed source',async()=>{
 const newCup={...cup,awayScore:1,pso:'4:3'};
 const plan=await classify(src(),src(league,newCup));
 const snap=m=>JSON.stringify({id:'cup',rounds:[{matches:[m]}]});
 assert.ok(snapshotMatchesPlan(snap(cup),snap(newCup),plan.fixtures));
 assert.equal(snapshotMatchesPlan(snap(cup),snap({...newCup,pso:'1:4'}),plan.fixtures),false);
 assert.equal(snapshotMatchesPlan(snap(cup),snap({...newCup,away:'Other'}),plan.fixtures),false);
 assert.equal(snapshotMatchesPlan(snap(cup),snap(newCup),[]),false);
});
test('malformed and legacy scopes fail closed; keep all real core and new cases',()=>{
 for(const p of [{version:2,mode:'scoped',scopes:['squad'],fixtures:[],players:[],appFunctions:[]},{version:1,mode:'fixtures',fixtures:[league]},{version:2,mode:'scoped',scopes:['unknown'],fixtures:[],players:[],appFunctions:[]}]){
  assert.equal(validScopedPlan(p),false);
  assert.equal(skipReason('automatic notices wait, preserve order and acknowledge once',p),'');
 }
});

test('real git diff allows paired snapshot only with a matching source and falls back for unrelated files',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'utd-smoke-v2-'));
 const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const write=(path,data)=>writeFileSync(join(dir,path),data);
 const commit=()=>{git('add','.');git('-c','user.name=Smoke','-c','user.email=smoke@example.invalid','commit','-m','fixture');return git('rev-parse','HEAD');};
 try{
  git('init');mkdirSync(join(dir,'automation','cup-sync'),{recursive:true});
  const path='automation/cup-sync/cup-snapshot.json',snap=m=>JSON.stringify({id:'cup',rounds:[{matches:[m]}]});
  write('data.js',src());write(path,snap(cup));write('app.js','function renderSquadView(){return 1;}');
  const base=commit(),changed={...cup,awayScore:1,pso:'4:3'};
  write('data.js',src(league,changed,'',{...player,isInjured:true}));write(path,snap(changed));
  write('app.js','function renderSquadView(){return 2;}');
  const head=commit(),p=await planFromGit(base,head,dir);
  assert.ok(validScopedPlan(p),p.reason);assert.deepEqual(p.scopes,['cup','squad']);assert.deepEqual(p.appFunctions,['renderSquadView']);
  write(path,snap({...changed,pso:'1:4'}));
  const bad=commit();assert.equal((await planFromGit(base,bad,dir)).mode,'full');
  write(path,snap(changed));write('shared.css','body{color:red}');
  const unknown=commit();assert.equal((await planFromGit(base,unknown,dir)).mode,'full');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

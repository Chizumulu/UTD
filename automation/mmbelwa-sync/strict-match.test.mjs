import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {TEAMS,normalizeName,buildTeamRegistry} from './team-registry.mjs';
import {indexFixtures,matchMmbelwa,matchMmbelwaFromSource} from './strict-match.mjs';
const liveSource=readFileSync('data.js','utf8');
const source=unplayedMmbelwaSource(liveSource,{historicalDraw:true});
const cup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup');
const registry=buildTeamRegistry();
const fixtures=indexFixtures(cup);
const byId=id=>registry.byId.get(id).name;
const get=(c,id)=>c.rounds.flatMap(r=>r.matches).find(f=>f.id===id);
const row=(h,a,extra={})=>({homeTeam:h,awayTeam:a,roundText:'Round 1',status:'finished',homeScore:3,awayScore:0,...extra});
const item=(m,extra={})=>({rawUpdateId:'synthetic-only',latestObservation:{text:"NRFA M'mbelwa Cup"},structured:{competition:{code:'mmbelwa_cup'},matches:[m]},...extra});
const run=(m,c=cup)=>matchMmbelwa([item(m)],c);
const pair=(x,y)=>[x,y].sort().join('|');
test('47 stable IDs correspond exactly to source roster; all registered aliases resolve to their own ID',()=>{
 const roster=cup.regionalQualifiers.flatMap(r=>r.groups.flatMap(g=>g.teams));
 assert.equal(TEAMS.length,47);assert.equal(registry.byId.size,47);assert.deepEqual(registry.collisions,[]);
 assert.equal(TEAMS.reduce((n,t)=>n+t.aliases.length,0),42);
 for(const t of roster){
  const registered=registry.resolve(t.en);
  assert.ok(registered);assert.equal(registered.name,t.en);
  assert.deepEqual([...registered.aliases],[...(t.aliases??[])]);
 }
 for(const t of TEAMS)for(const n of [t.name,...t.aliases]){
  assert.equal(registry.resolve(n)?.id,t.id);
  assert.equal(registry.resolve(n.toUpperCase()+' ')?.id,t.id);
 }
 assert.equal(registry.resolve('Bwabwa Utd FC')?.name,'Bwabwa United');
 assert.equal(registry.resolve('Chitokoto FC'),null);
 assert.equal(registry.resolve('United FC'),null);
 assert.equal(registry.resolve('Euthini'),null);
 assert.equal(registry.resolve('Chipohlambo Utd')?.id,'nrfa-chipohlambo-mpherembe');
 assert.equal(registry.resolve('Chipohlambo City'),null);
 assert.equal(registry.resolve('Mzuzu T Rangers'),null);
 assert.equal(registry.resolve('Kazomba HK')?.id,'nrfa-kazomba-hardknockers');
 assert.equal(registry.resolve('AirSport FC')?.id,'nrfa-air-sport');
 assert.equal(registry.resolve('Mzuzu Tough Rangers')?.id,'nrfa-mzuzu-town-rangers');
 assert.equal(registry.resolve('Town Rangers')?.id,'nrfa-mzuzu-town-rangers');
 assert.equal(registry.resolve('Blue Sport FC')?.id,'nrfa-blue-spot');
 assert.notEqual(registry.resolve('Mzuzu Tough Rangers')?.id,registry.resolve('Tough Rangers FC')?.id);
 assert.equal(registry.resolve('Mafu'),null);
 assert.equal(registry.resolve('Chipelembe FC')?.id,registry.resolve('Chiprerembe FC')?.id);
});
test('all 1081 distinct team pairs and their aliases remain distinct; only real first-round fixtures match',()=>{
 let count=0, aliasComparisons=0, actual=0, rejected=0;
 const expected=new Map(fixtures.filter(f=>f.round==='r1').map(f=>[pair(f.homeId,f.awayId),f.id]));
 for(let i=0;i<TEAMS.length;i++)for(let j=i+1;j<TEAMS.length;j++){
  const a=TEAMS[i],b=TEAMS[j];count++;
  for(const x of [a.name,...a.aliases])for(const y of [b.name,...b.aliases]){
   aliasComparisons++;
   assert.notEqual(normalizeName(x),normalizeName(y));
   assert.notEqual(registry.resolve(x)?.id,registry.resolve(y)?.id);
  }
  const out=run(row(a.name,b.name)),id=expected.get(pair(a.id,b.id));
  if(id){assert.equal(out.matched.length,1);assert.equal(out.matched[0].fixtureId,id);actual++;}
  else{assert.equal(out.matched.length,0);assert.equal(out.held[0].reason,'no_resolved_fixture');rejected++;}
 }
 assert.equal(count,1081);assert.equal(actual,19);assert.equal(rejected,1062);
 console.log('Mmbelwa exhaustive pair audit: '+count+' team pairs, '+aliasComparisons+' name/alias comparisons, '+actual+' real R1 pairs, '+rejected+' rejected non-fixtures');
});
test('alias collision fails closed and duplicate internal IDs are rejected',()=>{
 const bad=buildTeamRegistry([{id:'a',name:'Alpha FC',aliases:['shared']},{id:'b',name:'Beta FC',aliases:['Shared FC']}]);
 assert.equal(bad.resolve('Shared'),null);assert.equal(bad.collisions.length,1);
 assert.throws(()=>indexFixtures(cup,bad),/Ambiguous team aliases/);
 assert.throws(()=>buildTeamRegistry([{id:'a',name:'Alpha',aliases:[]},{id:'a',name:'Beta',aliases:[]}]),/duplicate team ID/);
});
test('all 29 fixture IDs checked, 17 dependency links, 41 direct teams; malformed graphs fail closed',()=>{
 const ids=['mmbelwa-playoff-r1','mmbelwa-playoff-1',...Array.from({length:19},(_,i)=>'mmbelwa-r1-'+(i+1)),...[1,2,3,4,5,6,8,9].map(n=>'mmbelwa-r2-'+n)];
 assert.deepEqual(fixtures.map(f=>f.id).sort(),ids.sort());assert.equal(fixtures.length,29);
 assert.equal(fixtures.filter(f=>f.homeId&&f.awayId).length,20);
 assert.equal(fixtures.filter(f=>!f.homeId||!f.awayId).length,9);
 assert.equal(new Set(fixtures.flatMap(f=>[f.homeId,f.awayId]).filter(Boolean)).size,41);
 assert.equal(cup.rounds.flatMap(r=>r.matches).flatMap(f=>[f.homeWinnerOf,f.awayWinnerOf]).filter(Boolean).length,17);
 const dup=structuredClone(cup);get(dup,'mmbelwa-r1-2').id='mmbelwa-r1-1';assert.throws(()=>indexFixtures(dup),/duplicate fixture ID/);
 const missing=structuredClone(cup);get(missing,'mmbelwa-r2-1').homeWinnerOf='missing';assert.throws(()=>indexFixtures(missing),/winner reference/);
 const cyclic=structuredClone(cup);get(cyclic,'mmbelwa-r2-1').homeWinnerOf='mmbelwa-r2-1';assert.throws(()=>indexFixtures(cyclic),/winner reference/);
});
test('similar-name derby and slash canonical name stay distinct; reversed scores follow bracket',()=>{
 const a=run(row('Euthini Kuseri','Euthini Arrows FC')).matched[0];
 assert.equal(a.fixtureId,'mmbelwa-r1-7');assert.deepEqual(a.bracketScores,[0,3]);assert.equal(a.winner,'nrfa-euthini-veterans');
 const b=run(row('Chipohlambo FC','Chamaliwa FC')).matched[0];
 assert.equal(b.fixtureId,'mmbelwa-r1-8');assert.deepEqual(b.bracketScores,[0,3]);
 assert.equal(run(row('Chiprerembe FC','Lube Masters FC')).matched[0].fixtureId,'mmbelwa-r1-12');
});
test('competition, round, fixture ID and unconfirmed participant gates reject false matches',()=>{
 const m=row('Chintheche United FC','Chizumulu United FC');
 for(const code of ['nrfa_league_one','nrfa_league_two','presidential_fa_cup','unknown_code']){
  const x=item(m);x.structured.competition.code=code;assert.equal(matchMmbelwa([x],cup).matched.length,0);
 }
 for(const text of ['#NRFADivisionLeague2 Mmbelwa Cup','NRFA League 2 Results','Mmbelwa Warriors FC']){
  const x=item(m);x.latestObservation.text=text;x.structured.competition.code='';
  assert.equal(matchMmbelwa([x],cup).matched.length,0);
 }
 const conflict=item({...m,competitionCode:'nrfa_league_one'});assert.equal(matchMmbelwa([conflict],cup).matched.length,0);
 const flagged=item(m);flagged.structured.competition.conflict=true;assert.equal(matchMmbelwa([flagged],cup).matched.length,0);
 for(const extra of [{roundText:null},{roundText:'Round 2'},{roundText:'Round 11'},{internalFixtureId:'mmbelwa-r1-13'},{homeTeam:'Chintheche'}])assert.equal(run({...m,...extra}).matched.length,0);
 assert.equal(run(row('Likoma United FC','Moyale Reserve FC',{roundText:'Play-off Round 1'})).held[0].reason,'inferred_fixture_requires_confirmation');
 assert.equal(run(row('Likoma United FC','Chibavi Real Stars FC',{roundText:'Play-off Round 2'})).matched.length,0);
});
test('winner slots resolve only from stored confirmed scores and valid penalties, not from incoming batch',()=>{
 const first=row('Chizumulu United FC','Chintheche United FC');
 const next=row('Chizumulu United FC','Mzuzu Town Rangers FC',{roundText:'Round 2'});
 const result=matchMmbelwa([item(first),item(next)],cup);
 assert.equal(result.matched.length,1);assert.ok(result.held.some(h=>h.reason==='no_resolved_fixture'));
 const c=structuredClone(cup);
 Object.assign(get(c,'mmbelwa-r1-14'),{homeScore:0,awayScore:1});
 Object.assign(get(c,'mmbelwa-r1-10'),{homeScore:1,awayScore:1});
 assert.equal(run(next,c).matched.length,0);
 get(c,'mmbelwa-r1-10').pso='4:3';
 const hit=run(next,c).matched[0];assert.equal(hit.fixtureId,'mmbelwa-r2-6');assert.deepEqual(hit.bracketScores,[0,3]);
});
test('score-only results are valid diagnostic candidates; no inferred forfeits or player payloads',()=>{
 const regular=run(row('NAD FC','Chipolopolo Boys FC',{scorers:[{name:'ignored'}],lineup:{name:'ignored'}})).matched[0];
 assert.deepEqual(regular.bracketScores,[0,3]);assert.equal(regular.winner,'nrfa-nad');assert.equal(regular.playerDataScope,'none');
 assert.equal(Object.hasOwn(regular,'scorers'),false);assert.equal(Object.hasOwn(regular,'lineup'),false);assert.equal(Object.hasOwn(regular,'forfeit'),false);
 const club=run(row('Chizumulu United FC','Chintheche United FC')).matched[0];assert.equal(club.playerDataScope,'chizumulu_fixture_only');assert.equal(club.writeAllowed,false);
 const draw=run(row('Chizumulu United FC','Chintheche United FC',{homeScore:1,awayScore:1})).matched[0];assert.equal(draw.winner,null);
 const shoot=run(row('Chizumulu United FC','Chintheche United FC',{homeScore:1,awayScore:1,pso:'5:4'})).matched[0];assert.deepEqual(shoot.penalties,[4,5]);assert.equal(shoot.winner,'nrfa-chizumulu-united');
 for(const extra of [{homeScore:'3'},{homeScore:-1},{awayScore:null},{pso:'5:4'},{homeScore:1,awayScore:1,pso:'4:4'}])assert.equal(run(row('Chizumulu United FC','Chintheche United FC',extra)).matched.length,0);
 const live=run(row('Chizumulu United FC','Chintheche United FC',{status:'live'})).matched[0];assert.equal(live.final,false);assert.equal(live.winner,null);
});
test('duplicate snapshots collapse even when order reverses; contradictory reports and stored scores are held',()=>{
 const m=row('Chizumulu United FC','Chintheche United FC');
 const opposite=row('Chintheche United FC','Chizumulu United FC',{homeScore:0,awayScore:3});
 const out=matchMmbelwa([item(m),item(opposite,{rawUpdateId:'second'})],cup);
 assert.equal(out.matched.length,1);assert.equal(out.duplicates,1);assert.equal(out.matched[0].sources.length,2);
 const conflict=matchMmbelwa([item(m),item({...m,homeScore:2})],cup);
 assert.equal(conflict.matched.length,0);assert.equal(conflict.held[0].reason,'conflicting_snapshots');
 const c=structuredClone(cup);Object.assign(get(c,'mmbelwa-r1-14'),{homeScore:0,awayScore:2});
 assert.equal(run(m,c).held[0].reason,'stored_score_conflict');
});
test('multi-match API batch, schedule candidate and announcement stay read-only; source bytes unchanged',()=>{
 const a=item(row('Chizumulu United FC','Chintheche United FC'));
 a.structured.matches.push(row('NAD FC','Chipolopolo Boys FC',{status:'scheduled',homeScore:null,awayScore:null,dateText:'2026-12-05',timeText:'15:00',venue:'Test Ground'}));
 const noMatches=item(null);noMatches.structured.matches=[];
 const out=matchMmbelwaFromSource(source,[a,noMatches]);
 assert.equal(out.mode,'read_only');assert.equal(out.writeAllowed,false);assert.equal(out.matched.length,2);assert.equal(out.held.length,1);
 assert.ok(out.matched.every(r=>r.requiresSchemaVerification&&r.writeAllowed===false));
 assert.equal(readFileSync('data.js','utf8'),liveSource);
});

// The production draw has an explicitly unresolved opponent; it must not poison unrelated fixtures.
test('current draw pending Chizumulu opponent is isolated and never auto-matched',()=>{
 const current=readSeoData(liveSource).cupTournaments.find(c=>c.id==='mmbelwaCup');
 const pending=indexFixtures(current).find(f=>f.id==='mmbelwa-r2-pending-chizumulu');
 assert.ok(pending);assert.equal(pending.homeId,null);assert.equal(pending.winner,null);
 assert.equal(registry.resolve('TBD'),null);
 const fake=row('Chizumulu United FC','Mzuzu Town Rangers FC',{roundText:'Round 2'});
 assert.equal(run(fake,current).matched.length,0);
 const result=run(row('Chizumulu United FC','Chintheche United FC',{homeScore:4,awayScore:1}),current);
 assert.equal(result.matched[0]?.fixtureId,'mmbelwa-r1-14');
 const bad=structuredClone(current);get(bad,pending.id).drawPending=false;
 assert.throws(()=>indexFixtures(bad),/Unregistered fixture team: TBD/);
 const typo=structuredClone(current);get(typo,pending.id).home='Unknown FC';
 assert.throws(()=>indexFixtures(typo),/Unregistered fixture team: Unknown FC/);
});

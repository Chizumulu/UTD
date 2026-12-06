import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {buildPlayerRegistry,planClubPlayers,planClubAlerts} from './club-players-alerts.mjs';
const liveSource=readFileSync('data.js','utf8');
const source=unplayedMmbelwaSource(liveSource),data=readSeoData(source),cup=data.cupTournaments.find(c=>c.id==='mmbelwaCup');
const id='mmbelwa-r1-14',early=Date.parse('2026-12-05T10:00:00Z'),late=Date.parse('2026-12-05T16:00:00Z');
const own='Chizumulu United FC',other='Chintheche United FC';
const edit=(src,fixture,values)=>{
 const start=src.indexOf('"id":"'+fixture+'"')-1,end=src.indexOf('}',start)+1;
 assert.equal(src[start],'{');
 return src.slice(0,start)+JSON.stringify({...JSON.parse(src.slice(start,end)),...values})+src.slice(end);
};
const scheduled=edit(source,id,{date:'2026-12-05',time:'15:00'}),completed=edit(scheduled,id,{homeScore:0,awayScore:2});
const item=(extra={},raw='synthetic',ts='2026-12-05T15:00:00Z')=>({rawUpdateId:raw,sourceTimestamp:ts,latestObservation:{text:"NRFA M'mbelwa Cup"},structured:{competition:{code:'mmbelwa_cup'},matches:[{homeTeam:own,awayTeam:other,roundText:'Round 1',dateText:'2026-12-05',status:'finished',homeScore:2,awayScore:0,...extra}]}});
const goal=(name,minuteText,number,extra={})=>({type:'goal',team:own,minuteText,players:[{name,role:'scorer',...(number==null?{}:{number})}],...extra});
const standard=[goal('TK',"12'",22),goal('Timothy Katapa',"45+2'",22)];
const run=(items,src=completed,now=late)=>planClubPlayers(src,items,{now});
const players=data.squadData.slice(0,13).map(p=>({name:p.nameEn,number:p.number}));
const xi={team:own,formation:'4-2-3-1',starters:players.slice(0,11),bench:players.slice(11),captain:players[2]};
const schedItem=(lineup=xi)=>item({status:'scheduled',homeScore:null,awayScore:null,lineups:[lineup]},'lineup','2026-12-05T09:30:00Z');
const alert=(src,state,t)=>planClubAlerts(src,{state,observedAt:t,now:t});
test('25 active stable IDs and exact registered aliases; number disagreement and unknown identities fail closed',()=>{
 const r=buildPlayerRegistry(data.squadData);assert.equal(r.byId.size,25);
 assert.equal(r.resolve({name:'Desire Enosi',number:21}).id,'chi-desire-enosi');
 assert.equal(r.resolve({name:'디자이어 에노시',number:21}).id,'chi-desire-enosi');
 assert.equal(r.resolve({name:'Desire E Ngozo',number:21}).id,'chi-desire-enosi');
 assert.equal(r.resolve({name:'Desire Enosi Ngozo',number:21}).id,'chi-desire-enosi');
 assert.equal(r.resolve({name:'Desire E Ngozo',number:22}),null);
 assert.equal(r.resolve({name:'Desire Enosi',number:22}),null);
 for(const p of data.squadData){
  const id=r.resolve({name:p.nameEn,number:p.number}).id;
  assert.equal(r.resolve({name:p.nameKo}).id,id);
  for(const alias of [...(p.aliasesEn??[]),...(p.aliasesKo??[])])assert.equal(r.resolve({name:alias}).id,id);
 }
 assert.equal(r.resolve({name:'TK',number:22}).id,'chi-timothy-katapa');
 for(const p of [{name:'TK',number:9},{name:'Katapa'},{number:22},{name:'TK',internalPlayerId:'chi-movert-katapa'},{name:'Emmanuel Mkandawire'}])assert.equal(r.resolve(p),null);
 const changed=structuredClone(data.squadData);changed.find(p=>p.nameEn==='Timothy Katapa').number=23;
 assert.equal(buildPlayerRegistry(changed).resolve({name:'TK',number:23}).id,'chi-timothy-katapa');
 const collision=structuredClone(data.squadData);collision[0].aliasesEn=['TK'];assert.throws(()=>buildPlayerRegistry(collision),/identity conflict/);
});
test('all 18 other first-round matches exclude player payloads even when injected',()=>{
 const fixtures=cup.rounds.find(r=>r.labelEn==='Round 1').matches.filter(f=>f.id!==id);
 const x=item();x.structured.matches=fixtures.map(f=>({homeTeam:f.home,awayTeam:f.away,roundText:'Round 1',dateText:f.date??'2026-12-06',status:'finished',homeScore:3,awayScore:0,events:standard,lineups:[xi]}));
 const out=run([x],completed,Date.parse('2026-12-08T18:00:00Z'));assert.equal(out.excludedNonClubFixtures,18);assert.equal(out.proposals.length,0);
});
test('canonical scorer IDs, reversed match orientation, duplicate events and opponent/shootout exclusion',()=>{
 const x=item({events:[...standard,goal('TEEKAY',"12'",22),goal('opponent player',"7'",null,{team:other}),goal('TK',"120'",22,{phase:'shootout'})]});
 const y=item({homeTeam:other,awayTeam:own,homeScore:0,awayScore:2,events:standard},'other-post');
 const out=run([x,y]);assert.equal(out.proposals.length,1);
 const p=out.proposals[0];assert.equal(p.side,'away');assert.deepEqual(p.players,[{playerId:'chi-timothy-katapa',name:'Timothy Katapa',count:2}]);assert.equal(p.sources.length,2);
 assert.equal(p.writeAllowed,false);assert.equal(p.dispatchAllowed,false);assert.match(p.baseSourceHash,/^[a-f0-9]{64}$/);
 assert.equal(run([y]).proposals[0].id,p.id);
});
test('goal totals must match stored final score; unknown player, ambiguous aggregate and own goals held',()=>{
 for(const events of [[standard[0]],[goal('Unknown Player','1',22),standard[1]],[goal('TK','1',25),standard[1]],[goal('TK','1',22,{type:'own_goal'}),standard[1]],[goal('TK','',22),...standard],[goal('TK','1',22,{type:'penalty',outcome:'missed'}),standard[1]]]){
  const out=run([item({events})]);assert.equal(out.proposals.length,0);assert.ok(out.held.length);
 }
 assert.equal(run([item({events:standard})],scheduled).proposals.length,0);
 assert.equal(run([item({events:standard,homeScore:3})]).proposals.length,0);
 assert.equal(run([item({events:standard,forfeit:true})]).proposals.length,0);
});
test('normal 3:0 without scorers is not classified as a forfeit or player proposal',()=>{
 const src=edit(scheduled,id,{homeScore:0,awayScore:3});
 const out=run([item({homeScore:3})],src);
 assert.equal(out.proposals.length,0);assert.ok(!out.held.some(h=>/forfeit/.test(h.reason)));
});
test('conflicting scorer reports, missing timestamps and non-cup reports are held',()=>{
 const alt=[goal('Dickies Nyirenda','12',7),goal('Dickies Nyirenda','45+2',7)];
 assert.equal(run([item({events:standard}),item({events:alt},'alt')]).proposals.length,0);
 assert.equal(run([item({events:standard},'bad','2026-12-05T17:00:00Z')]).proposals.length,0);
 const foreign=item({events:standard});foreign.structured.competition.code='nrfa_league_one';
 assert.equal(run([foreign]).proposals.length,0);
});
test('valid exact starting XI and bench preview; opponent lineup discarded; no invented positions',()=>{
 const x=schedItem();x.structured.matches[0].lineups.push({team:other,starters:[]});
 const p=run([x],scheduled,early).proposals[0];assert.equal(p.kind,'lineup');assert.equal(p.players.starters.length,11);assert.equal(p.players.bench.length,2);
 assert.equal(p.players.captainPlayerId,'chi-allan-mlongola');assert.ok(p.players.starters.every(s=>!Object.hasOwn(s,'pos')));
 assert.equal(p.dispatchAllowed,false);
});
test('partial, duplicate, mismatched number, invalid captain, malformed formation and stale lineup rejected',()=>{
 for(const bad of [{...xi,starters:xi.starters.slice(0,10)},{...xi,bench:[xi.starters[0]]},{...xi,starters:[{...xi.starters[0],number:99},...xi.starters.slice(1)]},{...xi,captain:xi.bench[0]},{...xi,formation:'4-4-4'}]){
  assert.equal(run([schedItem(bad)],scheduled,early).proposals.length,0);
 }
 const old=schedItem();old.sourceTimestamp='2026-12-03T09:30:00Z';assert.equal(run([old],scheduled,early).proposals.length,0);
});
test('existing manual goals, lineup or legacy opponent record protected; no cross-cup record reuse',()=>{
 assert.equal(run([item({events:standard})],edit(completed,id,{chizumuluScorers:[{name:'Manual',count:2}]})).proposals.length,0);
 assert.equal(run([schedItem()],edit(scheduled,id,{chizumuluLineup:{starters:[]}}),early).proposals.length,0);
 const manual={cupId:'mmbelwaCup',fixtureId:id,starters:[]};
 const src=scheduled.replace('const cupMatchLineups = {};','const cupMatchLineups = {\n"manual":'+JSON.stringify(manual)+'\n};');
 assert.equal(run([schedItem()],src,early).proposals.length,0);
 const fa=src.replace('"cupId":"mmbelwaCup"','"cupId":"faCup2627"');assert.equal(run([schedItem()],fa,early).proposals.length,1);
});
test('alert first observation silent; changed kickoff and later final score produce unique namespaced candidates',()=>{
 const baseline=alert(source,undefined,early-3600000);assert.equal(baseline.candidates.length,0);
 const a=alert(scheduled,baseline.nextState,early);assert.equal(a.candidates.length,1);assert.equal(a.candidates[0].kind,'schedule');
 const again=alert(scheduled,JSON.parse(JSON.stringify(a.nextState)),early+1000);assert.equal(again.candidates.length,0);
 const b=alert(completed,again.nextState,late);assert.equal(b.candidates.length,1);assert.equal(b.candidates[0].kind,'result');
 assert.match(b.candidates[0].id,/^mmbelwa:2026:mmbelwa-r1-14:result:full-time$/);
 assert.equal(b.candidates[0].dispatchAllowed,false);
 const repeat=alert(completed,b.nextState,late+1000);assert.equal(repeat.candidates.length,0);
 const correction=alert(edit(completed,id,{awayScore:3}),repeat.nextState,late+2000);assert.equal(correction.candidates.length,0);
 const stale=alert(scheduled,correction.nextState,early);assert.equal(stale.decision,'stale_or_repeated_snapshot');assert.equal(stale.candidates.length,0);
});
test('published lineup preview requires 11 unique known players; changed membership alerts once, other teams excluded',()=>{
 const a=alert(scheduled,undefined,early);
 const x=xi.starters.map(p=>({number:p.number,nameKo:data.squadData.find(s=>s.nameEn===p.name).nameKo}));
 const bad=edit(scheduled,id,{chizumuluLineup:{starters:x.slice(0,10)}});
 assert.equal(alert(bad,a.nextState,early+1000).candidates.length,0);
 const published=edit(scheduled,id,{chizumuluLineup:{starters:x}});
 const b=alert(published,a.nextState,early+2000);assert.equal(b.candidates.length,1);assert.equal(b.candidates[0].kind,'lineup');assert.equal(b.candidates[0].preference,'live');
 const reordered=edit(scheduled,id,{chizumuluLineup:{starters:[...x].reverse()}});
 assert.equal(alert(reordered,b.nextState,early+3000).candidates.length,0);
 const other=edit(scheduled,'mmbelwa-r1-1',{date:'2026-12-05',time:'15:00',chizumuluLineup:{starters:x}});
 assert.equal(alert(other,a.nextState,early+4000).candidates.length,0);
});
test('stored final on initial observation silent, stale or future snapshot rejected, input and data unchanged',()=>{
 const a=alert(completed,undefined,late);assert.equal(a.candidates.length,0);
 assert.throws(()=>planClubAlerts(completed,{now:late,observedAt:late+1}),/snapshot time/);
 assert.throws(()=>planClubAlerts(completed,{now:late,observedAt:late-25*3600000}),/snapshot time/);
 const before=JSON.stringify(a.nextState),items=[item({events:standard})],raw=JSON.stringify(items);
 const b=run(items);assert.equal(b.mode,'dry_run');assert.equal(b.writeAllowed,false);assert.equal(b.requiresSchemaVerification,true);
 alert(completed,a.nextState,late+1000);assert.equal(JSON.stringify(a.nextState),before);assert.equal(JSON.stringify(items),raw);assert.equal(readFileSync('data.js','utf8'),liveSource);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {pendingClubFinals} from '../cup-sync/final-score-recovery.mjs';
import {preparePublication,reconcileFinalIdentity,auditRegisteredMatchday} from './publish-results.mjs';

const id='mmbelwa-playoff-1';
const opts={now:Date.parse('2026-12-23T15:30:00Z')};
const base=readFileSync('data.js','utf8').replace(/^([ \t]*)(\{"id":"mmbelwa-playoff-1"[^\r\n]*\})(,?)(\r?)$/m,(_,indent,json,comma,eol)=>{
 const f=JSON.parse(json);
 delete f.homeScore;delete f.awayScore;
 return indent+JSON.stringify(f)+comma+eol;
});
const code='nrfa_mmbelwa_cup',matchId='a0d30585-20c5-440d-8bd7-b103cafaaab5';
const post=(live=false,overrides={})=>({
 rawUpdateId:live?844:845,sourceTimestamp:live?'2026-12-23T14:37:02Z':'2026-12-23T15:21:38Z',
 latestObservation:{text:"NRFA M'mbelwa Cup\n\n"+(live?"Goal Update 69'\n\nChibavi Real Stars 2-1 Moyale Reserve":"Fulltime\n\nChibavi Real Stars 2️⃣-1️⃣  Moyale Reserve")+"\n\n#NRFA-M'mbelwaCup"},
 structured:{competition:{code},matches:[{matchId,competitionCode:code,homeTeam:'Chibavi Real Stars',awayTeam:'Moyale Reserve',
  homeScore:2,awayScore:1,roundText:null,dateText:null,status:live?'live':'full_time',events:[{type:live?'goal':'full_time'}],...overrides}]}
});
const final=post(),goal=post(true);
const pending=source=>pendingClubFinals(readSeoData(source),{...opts,competition:'mmbelwaCup'}).some(f=>f.id===id);
const recover=(rows,source=base)=>reconcileFinalIdentity(source,rows).recovered;
test('844 + 845 recover a confirmed playoff after a goal without a kickoff post and only write the two scores',()=>{
 const rows=[final,goal],before=structuredClone(rows);
 assert.equal(pending(base),true);
 const audit=auditRegisteredMatchday(base,rows,opts.now);
 const tie=audit.rows.find(f=>f.fixtureId===id);
 assert.equal(tie.awayId,'nrfa-moyale-reserve');
 assert.deepEqual(tie.finalsFound[0].score,[2,1]);
 assert.deepEqual(audit.recovered[0]?.goalSources,['844']);
 assert.equal(audit.recovered[0].round,'Playoff 2');
 assert.equal(audit.recovered[0].date,'2026-12-23');
 const result=preparePublication(base,rows,opts);
 assert.equal(result.decision,'publishable',result.reason);
 assert.deepEqual(result.fields.sort(),[id+'/awayScore',id+'/homeScore']);
 assert.ok(result.source===base.replace(/("id":"mmbelwa-playoff-1"[^}\r\n]*)\}/,'$1,"homeScore":2,"awayScore":1}'));
 assert.equal(pending(result.source),false);
 assert.ok(preparePublication(result.source,rows,opts).source===result.source);
 assert.ok(preparePublication(base,[goal,final],opts).source===result.source);
 assert.deepEqual(rows,before);
});
test('no single-source recovery, mixed competitions, contradictory times, teams, scores or IDs',()=>{
 for(const rows of [
  [final],[goal],[goal,post(false,{status:'live'})],
  [final,post(true,{matchId:null})],[final,post(true,{matchId:matchId.slice(0,-1)+'6'})],
  [final,post(true,{events:[]})],[final,post(true,{competitionCode:'nrfa_league_one'})],
  [final,post(true,{awayTeam:'Mafu Stars FC'})],[final,post(true,{roundText:'Round 2'})],
  [final,post(true,{dateText:'2026-12-22'})],[final,post(true,{internalFixtureId:'mmbelwa-r1-1'})],
  [final,{...goal,rawUpdateId:845}],[final,{...goal,sourceTimestamp:'2026-12-23T15:25:00Z'}],
  [final,{...goal,sourceTimestamp:'2026-12-23T12:55:00Z'}],
  [final,{...goal,sourceTimestamp:'2026-12-22T14:37:02Z'}],
  [final,{...goal,latestObservation:{text:goal.latestObservation.text.replace('2-1','3-1')}}],
  [final,{...post(true,{homeScore:3}),latestObservation:{text:goal.latestObservation.text.replace('2-1','3-1')}}],
  [goal,{...final,latestObservation:{text:final.latestObservation.text.replace('Fulltime','Half Time')}}],
  [goal,{...final,latestObservation:{text:final.latestObservation.text.replace('2️⃣-1️⃣','1-2')}}],
  [goal,{...final,sourceTimestamp:'2026-12-23T22:01:00Z'}],
  [goal,post(false,{roundText:'Round 2'})],[goal,post(false,{dateText:'2026-12-22'})],
  [goal,post(false,{internalFixtureId:'mmbelwa-r1-1'})],
 ])assert.deepEqual(recover(rows),[]);
});
test('765 + 780: generic playoff labels only supplement a unique, verified playoff with matching date and ID',()=>{
 const schedule=(rawUpdateId,sourceTimestamp,roundText,dateText)=>({
  ...post(false,{status:'scheduled',homeScore:null,awayScore:null,events:[],roundText,dateText}),
  rawUpdateId,sourceTimestamp,latestObservation:{text:"NRFA M'mbelwa Cup\n"+dateText+"\n"+roundText+"\nChibavi Real Stars vs Moyale Reserve"}
 });
 const one=schedule(765,'2026-12-15T03:47:31Z','Play off','WED 23-12-2026');
 const two=schedule(780,'2026-12-19T11:36:57Z','PLAY-OFF','WEDNESDAY, 23 DECEMBER 2026');
 const rows=[final,goal,two,one];
 const proof=recover(rows)[0];
 assert.deepEqual(proof?.scheduleSources,['780','765']);
 assert.deepEqual(proof.goalSources,['844']);
 assert.equal(preparePublication(base,rows,opts).decision,'publishable');
 assert.equal(preparePublication(base,[post(false,{roundText:'Play-off'}),two],opts).decision,'publishable');
 for(const patch of [{roundText:'Playoff 1'},{roundText:'Round 2'},{roundText:'Play-off 3'},
  {matchId:matchId.slice(0,-1)+'8'},{matchId:null},{dateText:'2026-12-22'}]){
  const conflict=structuredClone(one);
  Object.assign(conflict.structured.matches[0],patch);
  assert.deepEqual(recover([final,goal,two,conflict]),[]);
 }
});
test('the final controls the score, conflicting finals stay held and stored scores are protected',()=>{
 const later={...post(false,{homeScore:3}),rawUpdateId:846,
  latestObservation:{text:final.latestObservation.text.replace('2️⃣-1️⃣','3-1')}};
 const reversed={...post(true,{homeTeam:'Moyale Reserve',awayTeam:'Chibavi Real Stars',homeScore:1,awayScore:2}),
  latestObservation:{text:goal.latestObservation.text.replace('Chibavi Real Stars 2-1 Moyale Reserve','Moyale Reserve 1-2 Chibavi Real Stars')}};
 const result=preparePublication(base,[reversed,later],opts);
 assert.equal(result.decision,'publishable');
 assert.match(result.source,/"id":"mmbelwa-playoff-1"[^}]*"homeScore":3,"awayScore":1/);
 assert.ok(preparePublication(result.source,[goal,final],opts).source===result.source);
 assert.ok(preparePublication(base,[goal,final,later],opts).source===base);
});
test('a dated prior schedule also anchors a verified playoff final and a conflicting schedule blocks recovery',()=>{
 const schedule={...post(false,{status:'scheduled',homeScore:null,awayScore:null,events:[],dateText:'2026-12-23'}),
  rawUpdateId:800,sourceTimestamp:'2026-12-21T12:00:00Z',latestObservation:{text:"NRFA M'mbelwa Cup\nChibavi Real Stars vs Moyale Reserve"}};
 assert.equal(preparePublication(base,[schedule,final],opts).decision,'publishable');
 schedule.structured.matches[0].dateText='2026-12-24';
 assert.deepEqual(recover([schedule,goal,final]),[]);
});
test('unconfirmed feeder, wrong winner, duplicate tie and special states remain held',()=>{
 const tie=base.match(/\{"id":"mmbelwa-playoff-1"[^\r\n]*\}/)[0];
 for(const source of [
  base.replace('"drawConfirmed":true,',''),
  base.replace(/("id":"mmbelwa-playoff-r1"[^}]+)"homeScore":0,"awayScore":3/,'$1"homeScore":1,"awayScore":0'),
  base.replace(tie,tie+',\n'+tie.replace(id,id+'-duplicate').replace(',"awayWinnerOf":"mmbelwa-playoff-r1"','')),
  ...['drawPending','postponed','forfeit','cancelled'].map(field=>base.replace(tie,tie.slice(0,-1)+',"'+field+'":true}'))
 ]){
  assert.ok(source!==base);
  assert.deepEqual(recover([goal,final],source),[]);
  assert.ok(preparePublication(source,[goal,final],opts).source===source);
 }
});

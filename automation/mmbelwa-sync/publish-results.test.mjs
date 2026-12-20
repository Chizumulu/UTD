import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {preparePublication,publicationDiagnostics,reconcileFinalIdentity,auditRegisteredMatchday} from './publish-results.mjs';

// Historical Dec 5 baseline: the real match was later rescheduled to Dec 6.
// Freeze only this fixture's date in these replay tests, not in production.
const dec5Baseline=src=>{
 let count=0;
 const out=src.replace(/^([ \t]*)(\{"id":"mmbelwa-r1-16"[^\r\n]*\})(,?)(\r?)$/gm,(_,indent,json,comma,eol)=>{
  count++;const f=JSON.parse(json);f.date='2026-12-05';delete f.matchdayNoticeAt;delete f.matchdayNoticeSource;
  return indent+JSON.stringify(f)+comma+eol;
 });
 assert.equal(count,1);return out;
};
const source=unplayedMmbelwaSource(readFileSync('data.js','utf8'),{historicalDraw:true});
const now=Date.parse('2026-12-06T18:00:00Z');
const report=(overrides={},text="NRFA M'mbelwa Cup\nChizumulu United FC 2-0 Chintheche United FC",id='1001')=>({
 rawUpdateId:id,sourceTimestamp:'2026-12-06T16:00:00Z',latestObservation:{text},
 structured:{competition:{code:'mmbelwa_cup'},matches:[{homeTeam:'Chizumulu United FC',awayTeam:'Chintheche United FC',roundText:'Round 1',dateText:'2026-12-06',status:'finished',homeScore:2,awayScore:0,...overrides}]}
});
const fixture=(text,id)=>readSeoData(text).cupTournaments.find(c=>c.id==='mmbelwaCup').rounds.flatMap(r=>r.matches).find(f=>f.id===id);

test('corroborated final fills only the scored fixture and advances its winner',()=>{
 const result=preparePublication(source,[report()],{now});
 assert.equal(result.decision,'publishable');
 const match=fixture(result.source,'mmbelwa-r1-14');
 assert.deepEqual([match.homeScore,match.awayScore],[0,2]);
 assert.equal(fixture(result.source,'mmbelwa-r2-6').away,'Chizumulu United FC');
 assert.equal(preparePublication(result.source,[report()],{now}).source,result.source);
 assert.equal(preparePublication(source,[report()],{now,history:new Set(result.fields)}).reason,'previously_published_field_changed');
});

test('same raw result from a league, missing score evidence, and raw mismatches never write',()=>{
 const foreign=report({competitionCode:'nrfa_league_one'});
 const wrong=report({homeScore:3});
 const blank=report({},"NRFA M'mbelwa Cup");
 for(const row of [foreign,wrong,blank]){
  const result=preparePublication(source,[row],{now});
  assert.equal(result.decision,'no_corroborated_final');
  assert.equal(result.source,source);
 }
 assert.equal(preparePublication(source,[report(),report({homeScore:3},undefined,'1002')],{now}).source,source);
});

test('a drawn match advances only when the source corroborates the shootout',()=>{
 const score="NRFA M'mbelwa Cup\nChizumulu United FC 1-1 Chintheche United FC";
 const match={homeScore:1,awayScore:1,pso:'4:3'};
 const result=preparePublication(source,[report(match,score+' (4-3 pens)')],{now});
 assert.equal(result.decision,'publishable');
 assert.equal(fixture(result.source,'mmbelwa-r2-6').away,'Chizumulu United FC');
 assert.equal(preparePublication(source,[report(match,score)],{now}).source,source);
});

test('publication diagnostics identify raw and strict-matching holds without changing publication',()=>{
 const records=[
  report({},undefined,'1001'),
  report({},'NRFA Mmbelwa Cup Results Today\nChizumulu United FC 2-0 Chintheche United FC','1002'),
  report({homeScore:3},undefined,'1003'),
  report({roundText:null},undefined,'1004'),
  report({status:'scheduled'},undefined,'1005'),
  report({competitionCode:'nrfa_league_one'},undefined,'1006'),
  report({homeScore:1,awayScore:1,pso:'4:3'},'NRFA Mmbelwa Cup\nChizumulu United FC 1-1 Chintheche United FC','1007'),
  {rawUpdateId:'1008',latestObservation:{text:'NRFA Mmbelwa Cup draw'},structured:{matches:[]}}
 ];
 const before=JSON.stringify(records),diagnostics=publicationDiagnostics(source,records);
 for(const reason of ['missing_exact_cup_heading','raw_score_not_corroborated','missing_or_unverified_round','not_final','foreign_or_conflicting_competition','raw_shootout_not_corroborated','announcement_or_no_structured_matches','strict_fixture_matched'])assert.equal(diagnostics.counts[reason],1,reason);
 assert.ok(diagnostics.rows.some(r=>r.fixtureId==='mmbelwa-r1-14'&&r.reason==='strict_fixture_matched'));
 assert.equal(JSON.stringify(records),before);
 assert.equal(preparePublication(source,[records[1]],{now}).source,source);
 assert.equal(diagnostics.truncated,false);
});

test('missing final round and date are recovered only with unique registered pair and same-day prior schedule',()=>{
 const final=report({roundText:null,dateText:null});
 const schedule=report({status:'scheduled',homeScore:null,awayScore:null,roundText:null},'NRFA Mmbelwa Cup schedule','1002');
 schedule.sourceTimestamp='2026-12-05T10:00:00Z';
 const records=[final,schedule],before=JSON.stringify(records);
 const recovered=reconcileFinalIdentity(source,records);
 assert.equal(recovered.recovered.length,1);
 assert.equal(recovered.items[0].structured.matches[0].roundText,'Round 1');
 assert.equal(recovered.items[0].structured.matches[0].dateText,'2026-12-06');
 assert.equal(preparePublication(source,records,{now}).decision,'publishable');
 assert.equal(JSON.stringify(records),before);
 for(const candidate of [
  [final],
  [final,{...schedule,sourceTimestamp:'2026-12-06T17:00:00Z'}],
  [final,{...schedule,rawUpdateId:final.rawUpdateId}],
  [final,{...schedule,structured:{...schedule.structured,matches:[{...schedule.structured.matches[0],dateText:'2026-12-07'}]}}],
  [{...final,sourceTimestamp:'2026-12-07T16:00:00Z'},schedule],
  [report({roundText:'Round 2',dateText:null}),schedule],
  [report({roundText:null,dateText:'invalid'}),schedule],
  [report({roundText:null,dateText:null,internalFixtureId:'mmbelwa-r1-1'}),schedule],
 ])assert.equal(reconcileFinalIdentity(source,candidate).recovered.length,0);
 const badRaw={...final,latestObservation:{text:'NRFA Mmbelwa Cup'}};
 assert.equal(preparePublication(source,[badRaw,schedule],{now}).source,source);
});
test('Dec 5 matchday audit uses registered fixture orientation and hides raw post words',()=>{
 const row=report({homeTeam:'Chilumba Barracks FC',awayTeam:'Kapotolora FC',dateText:null,roundText:null,homeScore:2,awayScore:1},'FT NRFA Mmbelwa Cup\nChilumba Barracks FC 2-1 Kapotolora FC\nPrivateExample','1009');
 row.sourceTimestamp='2026-12-05T16:00:00Z';
 const audit=auditRegisteredMatchday(dec5Baseline(source),[row],now);
 assert.equal(audit.rows.filter(r=>r.date==='2026-12-05').length,8);
 const result=audit.rows.find(r=>r.fixtureId==='mmbelwa-r1-3');
 assert.deepEqual(result.finalsFound[0].score,[1,2]);
 assert.equal(result.finalsFound[0].reason,'missing_exact_cup_heading');
 assert.ok(!JSON.stringify(audit).includes('PrivateExample'));
 assert.equal(audit.rows.filter(r=>r.finalsFound.length).length,1);
});

test('explicit Mmbelwa hashtag footer corroborates a single exact score line and preserves conflict gates',()=>{
 const text='Chizumulu United FC 2-0 Chintheche United FC\n#NRFA-MMBELWACUP #Football';
 const input=report({},text);
 assert.equal(preparePublication(source,[input],{now}).decision,'publishable');
 const winner=fixture(preparePublication(source,[input],{now}).source,'mmbelwa-r2-6');
 assert.equal(winner.away,'Chizumulu United FC');
 for(const wrong of [
  report({},text.replace('#NRFA-MMBELWACUP','NRFA MMBELWA EVENT')),
  report({},text.replace('#NRFA-MMBELWACUP','#NRFA-MMBELWACUPother')),
  report({},text.replace('2-0','3-0')),
  report({competitionCode:'nrfa_league_one'},text),
  {...input,structured:{...input.structured,competition:{},matches:input.structured.matches}},
  {...input,structured:{...input.structured,matches:[...input.structured.matches,...input.structured.matches]}},
 ])assert.equal(preparePublication(source,[wrong],{now}).source,source);
});
test('tagged tied result publishes score but leaves advancement unresolved until corroborated penalties',()=>{
 const text='Chizumulu United FC 1-1 Chintheche United FC\n#NRFA-MMBELWACUP #Football';
 const row=report({homeScore:1,awayScore:1},text);
 const result=preparePublication(source,[row],{now});
 assert.equal(result.decision,'publishable');
 assert.deepEqual([fixture(result.source,'mmbelwa-r1-14').homeScore,fixture(result.source,'mmbelwa-r1-14').awayScore],[1,1]);
 assert.equal(fixture(result.source,'mmbelwa-r2-6').away,fixture(source,'mmbelwa-r2-6').away);
 const pso=report({homeScore:1,awayScore:1,pso:'4:3'},text.replace('1-1 Chintheche United FC','1-1 Chintheche United FC (4-3 pens)'),'1003');
 const later=preparePublication(result.source,[pso],{now,history:new Set(result.fields)});
 assert.equal(later.decision,'publishable');
 assert.equal(fixture(later.source,'mmbelwa-r2-6').away,'Chizumulu United FC');
});

test('observed December 5 result shapes preserve bracket orientation and only advance confirmed winner',()=>{
 const specs=[
  ['703','Chilumba Barracks FC','Kapotolora FC',1,3,'Chilumba Barracks FC bow out of the NRFA Mmbelwa Cup following a 3-1 defeat to Kapotolora FC at Rumphi Stadium','mmbelwa-r1-3'],
  ['704','Tough Rangers FC','Chihame All Stars FC',1,1,'Tough Rangers FC 1-1 Chihame All Stars FC','mmbelwa-r1-11'],
  ['706','Chipelembe FC','Lube Masters FC',2,2,'Chipelembe FC 2-2 Lube Masters FC','mmbelwa-r1-12']
 ];
 const records=[];
 for(const [id,h,a,hs,as,line] of specs){
  const final=report({homeTeam:h,awayTeam:a,homeScore:hs,awayScore:as,roundText:null,dateText:null},line+'\nNRFA-MMBELWACUP Football',id);
  final.sourceTimestamp='2026-12-05T15:16:00Z';
  records.push(final);
  const schedule=report({homeTeam:h,awayTeam:a,status:'scheduled',dateText:'2026-12-05',roundText:null,homeScore:null,awayScore:null},'NRFA Mmbelwa Cup schedule',String(Number(id)+1000));
  schedule.sourceTimestamp='2026-12-04T12:00:00Z';
  records.push(schedule);
 }
 const result=preparePublication(source,records,{now});
 assert.equal(result.decision,'publishable');
 for(const [id,score] of [['mmbelwa-r1-3',[3,1]],['mmbelwa-r1-11',[1,1]],['mmbelwa-r1-12',[2,2]]]){
  const f=fixture(result.source,id);assert.deepEqual([f.homeScore,f.awayScore],score);
 }
 assert.equal(fixture(result.source,'mmbelwa-r2-1').away,'Kapotolora FC');
 assert.equal(fixture(result.source,'mmbelwa-r2-5').away,fixture(source,'mmbelwa-r2-5').away);
 const incorrect=records[0];
 for(const line of [
  incorrect.latestObservation.text.replace('3-1 defeat','1-3 defeat'),
  incorrect.latestObservation.text.replace('defeat to','victory over'),
  incorrect.latestObservation.text.replace('3-1 defeat','4-1 defeat'),
  incorrect.latestObservation.text.replace('at Rumphi Stadium','at Rumphi Stadium 4-0'),
 ]){
  assert.equal(preparePublication(source,[{...incorrect,latestObservation:{text:line}},records[1]],{now}).source,source);
 }
});


test('recent matchday audit includes the Dec 6 club fixture and its verified score',()=>{
 const row=report();
 const audit=auditRegisteredMatchday(source,[row],now);
 const match=audit.rows.find(r=>r.fixtureId==='mmbelwa-r1-14');
 assert.ok(match);
 assert.deepEqual(match.finalsFound[0].score,[0,2]);
 assert.equal(match.finalsFound[0].source,'1001');
 assert.equal(auditRegisteredMatchday(source,[],now+9*86400000).rows.some(r=>r.fixtureId==='mmbelwa-r1-14'),false);
});

test('production API 738/740: a same-day kickoff ID anchors the registered Sonda–Mafu result', () => {
 const base=readFileSync('data.js','utf8').replace(/^([ \t]*)(\{"id":"mmbelwa-r1-9"[^\r\n]*\})(,?)(\r?)$/m,(_line,indent,json,comma,eol)=>{
  const match=JSON.parse(json);
  for(const key of ['homeScore','awayScore','pso','winnerSide','winnerSource','status','resultType'])delete match[key];
  return indent+JSON.stringify(match)+comma+eol;
 });
 const code='nrfa_mmbelwa_cup', matchId='153d6ab9-196e-45a1-ad54-4e42112d46b5';
 const pair={matchId,homeTeam:'Sonda United FC',awayTeam:'MAFU Stars FC',dateText:null,roundText:null,competitionCode:code};
 const item=(id,at,text,match)=>({rawUpdateId:id,sourceTimestamp:at,latestObservation:{text},
  structured:{competition:{code},matches:[{...pair,...match}]}});
 const kickoff=item(738,'2026-12-08T07:50:40Z',"MATCHDAY live\n\nSonda United FC vs MAFU Stars FC @Masamba Asiyana Ground\n\n#NRFA-M'mbelwaCup",
  {status:'live',homeScore:null,awayScore:null,events:[{type:'kickoff'}]});
 const final=item(740,'2026-12-08T15:10:06Z',"Fulltime\n\nSonda United FC 1️⃣-2️⃣ MAFU Stars FC\n\n#NRFA-M'mbelwaCup",
  {status:'full_time',homeScore:1,awayScore:2});
 const opts={now:Date.parse('2026-12-08T15:20:00Z')};
 const result=preparePublication(base,[final,kickoff],opts);
 assert.equal(result.decision,'publishable');
 const cup=readSeoData(result.source).cupTournaments.find(c=>c.id==='mmbelwaCup');
 const fixtures=cup.rounds.flatMap(r=>r.matches);
 const tie=fixtures.find(f=>f.id==='mmbelwa-r1-9');
 assert.deepEqual([tie.homeScore,tie.awayScore],[1,2]);
 assert.equal(fixtures.find(f=>f.id==='mmbelwa-r2-5').home,'Mafu Stars FC');
 for(const wrong of [
  {...kickoff,sourceTimestamp:'2026-12-07T07:50:40Z'},
  {...kickoff,structured:{...kickoff.structured,matches:[{...kickoff.structured.matches[0],matchId:'153d6ab9-196e-45a1-ad54-4e42112d46b6'}]}},
 ])assert.equal(reconcileFinalIdentity(base,[final,wrong]).recovered.length,0);
 assert.equal(reconcileFinalIdentity(base,[final]).recovered.length,0);
});

test('Dec 20 verified R2 results recover exact dates and scores even with compact score spacing',()=>{
 // Use the current regional draw, retaining its previously verified R1 winners.
 const base=readFileSync('data.js','utf8').replace(/^([ \t]*)(\{"id":"mmbelwa-r2-[56]"[^\r\n]*\})(,?)(\r?)$/gm,(_,indent,json,comma,eol)=>{
  const f=JSON.parse(json);for(const k of ['homeScore','awayScore','pso','winnerSide','winnerSource','status','resultType'])delete f[k];
  return indent+JSON.stringify(f)+comma+eol;
 });
 const pairs=[['Mafu Stars FC','Vision S Academy'],['Masamba Asiyana FC','Lube Masters FC']];
 const code='nrfa_mmbelwa_cup',date='2026-12-20';
 const item=(id,at,text,rows)=>({rawUpdateId:id,sourceTimestamp:at,latestObservation:{text},structured:{competition:{code},matches:rows}});
 const matches=pairs.map(([homeTeam,awayTeam])=>({homeTeam,awayTeam,status:'full_time',homeScore:1,awayScore:2,dateText:date,roundText:null}));
 const final=item('831','2026-12-20T16:38:30Z','NRFA Mmbelwa Cup\nMafu Stars FC 1-2Vision S Academy\nMasamba Asiyana FC 1-2 Lube Masters FC\n#NRFA-MMBELWACUP',matches);
 const prior=item('765','2026-12-18T10:00:00Z','NRFA Mmbelwa Cup schedule',matches.map(m=>({...m,status:'scheduled',homeScore:null,awayScore:null,roundText:'Round 2'})));
 const opts={now:Date.parse('2026-12-20T17:00:00Z')};
 const result=preparePublication(base,[final,prior],opts);
 assert.equal(result.decision,'publishable',JSON.stringify({decision:result.decision,reason:result.reason}));
 for(const id of ['mmbelwa-r2-5','mmbelwa-r2-6'])assert.deepEqual([fixture(result.source,id).homeScore,fixture(result.source,id).awayScore],[1,2]);
 const bad={...final,latestObservation:{text:final.latestObservation.text.replace('1-2Vision','2-1Vision')}};
 const partial=preparePublication(base,[bad,prior],opts);
 assert.equal(partial.decision,'publishable');
 assert.equal(fixture(partial.source,'mmbelwa-r2-5').homeScore,undefined);
 assert.equal(fixture(partial.source,'mmbelwa-r2-6').awayScore,2);
 for(const input of [[final],[final,{...prior,structured:{...prior.structured,matches:prior.structured.matches.map(m=>({...m,roundText:'Round 1'}))}}]]){
  assert.equal(preparePublication(base,input,opts).source,base);
 }
 const conflict={...final,rawUpdateId:'832',structured:{...final.structured,matches:[{...matches[0],homeScore:3,roundText:'Round 2'}]},latestObservation:{text:'NRFA Mmbelwa Cup\nMafu Stars FC 3-2 Vision S Academy'}};
 const conflicting=preparePublication(base,[final,prior,conflict],opts);
 assert.equal(fixture(conflicting.source,'mmbelwa-r2-5').homeScore,undefined);
});

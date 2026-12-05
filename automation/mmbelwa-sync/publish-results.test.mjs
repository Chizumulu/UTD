import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {preparePublication,publicationDiagnostics} from './publish-results.mjs';

const source=readFileSync('data.js','utf8');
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

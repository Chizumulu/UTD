import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {auditApiSchema} from './schema-audit.mjs';
import {fetchAuditSnapshot,API_URL} from './schema-audit-fetch.mjs';
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
const source=unplayedMmbelwaSource(readFileSync('data.js','utf8'));
const now=Date.parse('2026-12-06T16:00:00Z');
const own='Chizumulu United FC',other='Chintheche United FC';
function item(extra={},override={}){
 return {rawUpdateId:646,sourceTimestamp:'2026-12-06T15:00:00Z',latestObservation:{text:"NRFA M'mbelwa Cup: private source text sentinel"},structured:{competition:{code:'mmbelwa_cup'},matches:[{homeTeam:own,awayTeam:other,roundText:'Round 1',dateText:'2026-12-06',status:'finished',homeScore:2,awayScore:0,events:[{type:'goal',team:own,minuteText:'12',players:[{name:'TK',role:'scorer',number:22}]},{type:'goal',team:own,minuteText:'45',players:[{name:'TEEKAY',role:'scorer',number:22}]}],...extra}]},...override};
}
const audit=items=>auditApiSchema(source,{items},{now,origin:'synthetic_test'});
const coverage=(r,k)=>r.coverage.find(c=>c.field===k);
test('empty snapshot never validates actual cup schema, replay remains diagnostic',()=>{
 const r=audit([]);
 assert.equal(r.status,'no_cup_match_data');
 assert.equal(r.verificationComplete,false);
 assert.equal(r.coverage.every(c=>c.status==='unobserved'),true);
 assert.equal(r.stages.integrated.replay.scope,'same_snapshot_in_memory_serialized_not_real_artifact');
 assert.equal(r.stages.integrated.alertCandidates,0);
});
test('announcement-only snapshot preserves observation but not match verification',()=>{
 const r=audit([{rawUpdateId:646,latestObservation:{text:"M'mbelwa Cup announcement"},structured:{competition:{code:''},matches:[]}}]);
 assert.equal(r.status,'no_cup_match_data');
 assert.equal(r.summary.cupAnnouncements,1);
 assert.equal(r.announcements[0].source,'646');
 assert.equal(r.announcements[0].reason,'announcement_requires_review');
 assert.equal(coverage(r,'competition_code').samples,0);
 assert.equal(r.verificationComplete,false);
});
test('recognized match exercises exact existing planners and never publishes or alerts',()=>{
 const r=audit([item()]);
 assert.equal(r.status,'partial_observation');
 assert.equal(r.summary.cupEvidenceRows,1);
 assert.equal(r.summary.clubMatches,1);
 assert.equal(r.rows[0].homeId,'nrfa-chizumulu-united');
 assert.equal(r.rows[0].fixtureIds[0],'mmbelwa-r1-14');
 assert.equal(coverage(r,'final_score').compatible,1);
 assert.equal(coverage(r,'club_scorer').compatible,2);
 assert.equal(r.stages.strict.matched,1);
 assert.equal(r.stages.integrated.execution,'executed');
 assert.equal(r.stages.integrated.alertCandidates,0);
 assert.equal(r.stages.integrated.replay.secondAlertCandidates,0);
 assert.equal(r.verificationComplete,false);
 assert.equal(r.writeAllowed,false);
 assert.equal(r.dispatchAllowed,false);
 assert.ok(!JSON.stringify(r).includes('private source text sentinel'));
 assert.ok(!JSON.stringify(r).includes('TEEKAY'));
});
test('unknown cup code with cup evidence is reported but strict matcher rejects it',()=>{
 const x=item();
 x.structured.competition.code='future_new_cup_code';
 const r=audit([x]);
 assert.equal(r.status,'cup_evidence_requires_review');
 assert.equal(r.competitionCodes.future_new_cup_code,1);
 assert.equal(r.gateReasons.unverified_competition_code,1);
 assert.equal(r.stages.strict.matched,0);
 assert.equal(r.stages.integrated.playerCandidates,0);
 assert.equal(coverage(r,'competition_code').status,'observed_not_compatible');
});
test('foreign competition and contradictory cup label do not produce a valid match',()=>{
 const x=item({}, {latestObservation:{text:'NRFA League One'}});
 x.structured.competition.code='nrfa_league_one';
 const y=item({competitionCode:'nrfa_league_one'},{rawUpdateId:647});
 const r=audit([x,y]);
 assert.equal(r.summary.allMatches,2);
 assert.equal(r.summary.cupEvidenceRows,1);
 assert.equal(r.gateReasons.foreign_or_conflicting_competition,1);
 assert.equal(r.stages.strict.matched,0);
 assert.equal(r.allCompetitionCodes.nrfa_league_one,2);
});
test('unknown names and rounds remain visible and incompatible without fuzzy aliases',()=>{
 const r=audit([item({homeTeam:'Unknown Football Team',roundText:'Round 99'})]);
 assert.equal(r.teamNames.find(x=>x.name==='Unknown Football Team').internalId,null);
 assert.equal(coverage(r,'team_pair').status,'observed_not_compatible');
 assert.equal(coverage(r,'round_fixture').status,'observed_not_compatible');
 assert.equal(r.stages.strict.matched,0);
});
test('missing, null, wrong type and compatible fields are distinct',()=>{
 const a=item({dateText:null,homeScore:'2',pso:{home:5,away:4},timeText:12});
 const b=item({timeText:'15:00',venue:'Lupaso Ground'},{rawUpdateId:647});
 const r=audit([a,b]);
 const home=r.fields.matches.find(x=>x.field==='homeScore');
 assert.deepEqual(home.types,{integer:1,string:1});
 assert.equal(home.incompatible,1);
 assert.equal(coverage(r,'final_score').status,'mixed_compatibility_observed');
 assert.equal(r.fields.matches.find(x=>x.field==='dateText').empty,1);
 assert.equal(r.fields.matches.find(x=>x.field==='venue').missing,1);
 assert.equal(r.fields.matches.find(x=>x.field==='pso').incompatible,1);
});
test('valid penalty syntax and tied score are only sample compatibility, not verified contract',()=>{
 const r=audit([item({homeScore:1,awayScore:1,pso:'5:4'})]);
 assert.equal(coverage(r,'shootout').compatible,1);
 assert.equal(r.verificationComplete,false);
 assert.ok(r.unverified.includes('shootout'));
});
test('opponent player payload only contributes schema shape, never names or candidate identities',()=>{
 const x=item({homeTeam:'Lube Masters FC',awayTeam:'Chipelembe FC',events:[{type:'goal',team:'Lube Masters FC',players:[{name:'OPPONENT_PRIVATE_SENTINEL',role:'scorer'}]}]});
 const r=audit([x]);
 assert.equal(r.summary.clubMatches,0);
 assert.equal(r.summary.nonClubPlayerPayloadsExcluded,1);
 assert.equal(r.inventory.clubScorers.paths.length,0);
 assert.equal(r.stages.integrated.playerCandidates,0);
 assert.ok(!JSON.stringify(r).includes('OPPONENT_PRIVATE_SENTINEL'));
});
test('lineup structure and unknown identity are reported separately from proposals',()=>{
 const r=audit([item({lineups:[{team:own,starters:[{name:'unknown player',number:22}],bench:[]}],events:[]})]);
 assert.equal(r.summary.clubLineupMatches,1);
 assert.equal(coverage(r,'club_lineup').status,'observed_not_compatible');
 assert.equal(r.fields.clubLineups.find(x=>x.field==='starters').incompatible,1);
 assert.equal(r.fields.clubLineupPlayers.find(x=>x.field==='name').incompatible,1);
 assert.equal(r.stages.players.lineupProposals,0);
});
test('invalid envelope and oversized match list cannot be successful verification',()=>{
 for(const payload of [{items:null},{items:Array(41).fill(item())},{items:[item({}, {structured:{matches:Array(201).fill({})}})]}]){
  const r=auditApiSchema(source,payload,{now});
  assert.equal(r.status,'invalid_api_envelope');
  assert.equal(r.verificationComplete,false);
 }
});
test('fixed GET endpoint, response bytes/hash, no redirects, retry only transient HTTP',async()=>{
 const calls=[];
 const json=JSON.stringify({items:[]});
 const r=await fetchAuditSnapshot({fetcher:async(url,opts)=>{calls.push({url,opts});return calls.length===1?new Response('',{status:503}):new Response(json);}});
 assert.equal(r.ok,true);assert.equal(r.attempts,2);
 assert.equal(r.bytes,Buffer.byteLength(json));
 assert.equal(r.responseSha256,createHash('sha256').update(json).digest('hex'));
 assert.ok(calls.every(x=>x.url===API_URL&&x.opts.method==='GET'&&x.opts.redirect==='error'));
 assert.equal((await fetchAuditSnapshot({fetcher:async()=>new Response('',{status:403})})).reason,'api_http_failed');
 assert.equal((await fetchAuditSnapshot({fetcher:async()=>new Response('not-json')})).reason,'api_invalid_json');
});
test('oversized response and empty body fail closed',async()=>{
 assert.equal((await fetchAuditSnapshot({fetcher:async()=>new Response('x'.repeat(4*1024*1024+1))})).reason,'api_response_too_large');
 assert.equal((await fetchAuditSnapshot({fetcher:async()=>new Response('')})).reason,'api_empty_body');
});

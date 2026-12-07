import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {parseMmbelwaDate,parseMmbelwaTime,parseMmbelwaVenue,planMmbelwaChanges,planMmbelwaFromSource} from './plan-changes.mjs';
const liveSource=readFileSync('data.js','utf8');
const source=unplayedMmbelwaSource(liveSource);
const currentCup=readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup');
// Isolated pre-schedule scenario: never edit or erase the confirmed production fixture.
const cup=structuredClone(currentCup);
const get=(c,id='mmbelwa-r1-14')=>c.rounds.flatMap(r=>r.matches).find(f=>f.id===id);
for(const k of ['date','time','venueEn','venueKo','venueType','haConfirmed'])delete get(cup)[k];
const early=Date.parse('2026-12-04T10:00:00Z'),after=Date.parse('2026-12-08T18:00:00Z');
const base={homeTeam:'Chizumulu United FC',awayTeam:'Chintheche United FC',roundText:'Round 1',dateText:'2026-12-05'};
const row=(extra={})=>({...base,status:'finished',homeScore:3,awayScore:0,...extra});
const scheduled=(extra={})=>({...base,status:'scheduled',timeText:'3:00 PM',venue:'Test Ground',...extra});
const item=(m,rawUpdateId='synthetic-1')=>({rawUpdateId,sourceTimestamp:'2026-12-04T09:00:00Z',latestObservation:{text:"NRFA M'mbelwa Cup"},structured:{competition:{code:'mmbelwa_cup'},matches:[m]}});
const plan=(m,c=cup,now=after)=>planMmbelwaChanges([item(m)],c,{now});
const held=(out,reason)=>{assert.equal(out.proposals.length,0);assert.ok(out.held.some(x=>x.reason===reason),JSON.stringify(out.held));};
const changeNotice=(m,oldValue,newValue,field='date',subject='Chizumulu United FC vs Chintheche United FC')=>{
 const x=item(m);x.latestObservation.text="NRFA M'mbelwa Cup fixture rescheduled";
 x.structured.facts=[{type:'notice',data:{notice_type:'schedule_change',subject,field,old_value:oldValue,new_value:newValue}}];return x;
};
const withFixture=(values,id)=>{const c=structuredClone(cup);Object.assign(get(c,id),values);return c;};
test('date/time/venue normalization accepts only bounded valid representations',()=>{
 for(const v of ['2026-12-05','05/12/2026','5 Dec 2026','Sat 5 December 2026'])assert.equal(parseMmbelwaDate(v),'2026-12-05',v);
 for(const v of ['2026-12-04','2026-12-32','2026-02-30','2027-12-05','Sun 5 December 2026','5 Dectober 2026','tomorrow','12/5/26','2026-12-05T15:00:00Z'])assert.equal(parseMmbelwaDate(v),null,v);
 assert.equal(parseMmbelwaTime('12:00 am'),'00:00');assert.equal(parseMmbelwaTime('12:00 pm'),'12:00');assert.equal(parseMmbelwaTime('3:05 PM'),'15:05');
 for(const v of ['24:00','13:00 PM','15:60','3pm','15:00 CAT'])assert.equal(parseMmbelwaTime(v),null);
 assert.equal(parseMmbelwaVenue('  Test   Ground  '),'Test Ground');
 for(const v of ['TBD','N/A','<script>','foo\nbar','x'.repeat(161)])assert.equal(parseMmbelwaVenue(v),null);
});
test('initial schedule dry-run fills only date/time/English venue; no inferred physical home/away',()=>{
 const out=plan(scheduled(),cup,early),p=out.proposals[0];
 assert.deepEqual(p.changes,{date:'2026-12-05',time:'15:00',venueEn:'Test Ground'});
 assert.deepEqual(p.before,{date:null,time:null,venueEn:null});
 assert.equal(p.kind,'schedule');assert.equal(p.writeAllowed,false);
 assert.equal(get(out.preview).time,'15:00');assert.equal(get(cup).time,undefined);
 assert.equal(get(out.preview).venueType,undefined);assert.equal(get(out.preview).haConfirmed,undefined);
});
test('schedule validates optional metadata and local Malawi kickoff',()=>{
 for(const extra of [{dateText:null},{dateText:'2026-12-32'},{timeText:'24:00'},{venue:'TBD'}])held(plan(scheduled(extra),cup,early),'invalid_or_missing_schedule_evidence');
 held(plan(scheduled(),cup,after),'past_or_unverified_kickoff');
 held(plan(scheduled({timeText:null}),cup,Date.parse('2026-12-05T01:00:00Z')),'past_or_unverified_kickoff');
 assert.equal(plan(scheduled(),cup,Date.parse('2026-12-05T12:59:59Z')).proposals.length,1);
 held(plan(scheduled(),cup,Date.parse('2026-12-05T13:00:00Z')),'past_or_unverified_kickoff');
 held(plan(scheduled({homeScore:0,awayScore:0}),cup,early),'scheduled_snapshot_contains_score');
});
test('all 19 Round 1 results in a single post; ordinary 3:0 without scorers; no player payloads',()=>{
 const fixtures=currentCup.rounds.find(r=>r.labelEn==='Round 1').matches;
 const x=item(null);x.structured.matches=fixtures.map(f=>row({homeTeam:f.home,awayTeam:f.away,dateText:f.date??'2026-12-06',homeScore:3,awayScore:0,scorers:[{name:'discard'}],lineup:{name:'discard'}}));
 const out=planMmbelwaChanges([x],currentCup,{now:after});
 assert.equal(out.proposals.length,19);assert.equal(out.held.length,0);
 assert.equal(out.proposals.filter(p=>p.playerDataScope==='chizumulu_fixture_only').length,1);
 for(const p of out.proposals){
  const f=get(currentCup,p.fixtureId);
  assert.deepEqual(p.changes,{...(!f.date?{date:'2026-12-06'}:{}),homeScore:3,awayScore:0});
  assert.equal(Object.hasOwn(p.changes,'forfeit'),false);assert.equal(Object.hasOwn(p.changes,'scorers'),false);
  assert.equal(Object.hasOwn(p.changes,'lineup'),false);assert.equal(p.writeAllowed,false);
 }
});
test('reversed score and shootout orientation; draw without penalties is recordable but no winner',()=>{
 const out=plan(row());assert.deepEqual(out.proposals[0].changes,{date:'2026-12-05',homeScore:0,awayScore:3});
 const draw=plan(row({homeScore:1,awayScore:1}));assert.equal(draw.proposals[0].winnerCandidate,null);
 assert.deepEqual(draw.proposals[0].changes,{date:'2026-12-05',homeScore:1,awayScore:1});
 const pen=plan(row({homeScore:1,awayScore:1,pso:'5:4'}));assert.equal(pen.proposals[0].changes.pso,'4:5');
 assert.equal(pen.proposals[0].winnerCandidate,'nrfa-chizumulu-united');
 const loss=plan(row({homeScore:0,awayScore:3}));assert.equal(loss.proposals[0].changes.homeScore,3);assert.equal(loss.proposals[0].winnerCandidate,'nrfa-chintheche-united');
 for(const extra of [{homeScore:'3'},{homeScore:-1},{awayScore:null},{pso:'5:4'},{homeScore:1,awayScore:1,pso:'4:4'}])assert.equal(plan(row(extra)).proposals.length,0);
});
test('result must be final with date evidence, not future or live; explicit special state held only',()=>{
 held(plan(row({status:'live'})),'not_scheduled_or_final');
 held(plan(row({dateText:null})),'invalid_or_missing_schedule_evidence');
 held(plan(row(),cup,early),'future_final_result');
 held(plan(row(),withFixture({time:'15:00'}),Date.parse('2026-12-05T12:00:00Z')),'future_final_result');
 held(plan(row({forfeit:true})),'explicit_special_result_outside_scope');
 held(plan(row({resultType:'awarded'})),'explicit_special_result_outside_scope');
 held(plan(row(),withFixture({forfeit:true})),'existing_special_state_protected');
 held(plan(row(),withFixture({status:'postponed'})),'existing_special_state_protected');
});
test('stored final score, date, shootout and schedule are protected; missing penalties can be appended',()=>{
 const c=withFixture({date:'2026-12-05',homeScore:0,awayScore:3});
 const identical=plan(row({dateText:'Sat 5 December 2026'}),c);assert.deepEqual(identical.unchanged,['mmbelwa-r1-14']);
 held(plan(row({homeScore:2}),c),'stored_score_conflict');
 held(plan(row({dateText:'2026-12-06'}),c),'result_date_requires_review');
 held(plan(scheduled(),c,early),'completed_fixture_protected');
 const d=withFixture({date:'2026-12-05',homeScore:1,awayScore:1});
 assert.deepEqual(plan(row({homeScore:1,awayScore:1,pso:'5:4'}),d).proposals[0].changes,{pso:'4:5'});
 get(d).pso='3:5';held(plan(row({homeScore:1,awayScore:1,pso:'5:4'}),d),'stored_shootout_conflict');
 const venueMismatch=plan(row({venue:'New Ground'}),withFixture({venueEn:'Old Ground'}));
 assert.equal(venueMismatch.proposals.length,1);
 assert.equal(Object.hasOwn(venueMismatch.proposals[0].changes,'venueEn'),false);
});
test('date reschedule needs precise fresh notice with exact pair and old/new values',()=>{
 const c=withFixture({date:'2026-12-05',time:'15:00',venueEn:'Test Ground'});
 const m=scheduled({dateText:'6 Dec 2026'});
 held(plan(m,c,early),'schedule_change_requires_exact_fresh_notice');
 const n=changeNotice(m,'2026-12-05','2026-12-06');
 const out=planMmbelwaChanges([n],c,{now:early});assert.deepEqual(out.proposals[0].changes,{date:'2026-12-06'});assert.deepEqual(out.proposals[0].before,{date:'2026-12-05'});
 assert.equal(get(c).date,'2026-12-05');
 for(const mutate of [
  x=>x.sourceTimestamp='2026-12-01T09:00:00Z',
  x=>x.sourceTimestamp='2026-12-04T11:00:00Z',
  x=>x.structured.facts[0].data.old_value='2026-12-07',
  x=>x.structured.facts[0].data.new_value='2026-12-08',
  x=>x.structured.facts[0].data.subject='Chizumulu United FC vs Jenda United FC',
  x=>x.latestObservation.text="NRFA M'mbelwa Cup fixtures",
  x=>x.structured.facts.push({type:'notice',data:{...x.structured.facts[0].data,new_value:'2026-12-07'}})
 ]){
  const a=structuredClone(n);mutate(a);held(planMmbelwaChanges([a],c,{now:early}),'schedule_change_requires_exact_fresh_notice');
 }
});
test('time and venue rescheduling require field-specific evidence; manual venue metadata is protected',()=>{
 const c=withFixture({date:'2026-12-05',time:'15:00',venueEn:'Test Ground'});
 const t=scheduled({timeText:'16:30'});
 held(plan(t,c,early),'schedule_change_requires_exact_fresh_notice');
 const out=planMmbelwaChanges([changeNotice(t,'15:00','16:30','time')],c,{now:early});assert.deepEqual(out.proposals[0].changes,{time:'16:30'});
 const v=scheduled({venue:'New Ground'}),n=changeNotice(v,'Test Ground','New Ground','venueEn');
 assert.deepEqual(planMmbelwaChanges([n],c,{now:early}).proposals[0].changes,{venueEn:'New Ground'});
 get(c).venueKo='수동 구장';held(planMmbelwaChanges([n],c,{now:early}),'manual_venue_metadata_protected');
});
test('source IDs, duplicate snapshots and conflicting reports fail closed',()=>{
 const a=item(row(),'source-a'),b=item(row({dateText:'05/12/2026'}),'source-b');
 const d=planMmbelwaChanges([a,b],cup,{now:after});assert.equal(d.proposals.length,1);assert.equal(d.duplicates,1);
 held(planMmbelwaChanges([a,item(row({homeScore:2}),'source-c')],cup,{now:after}),'conflicting_snapshots');
 held(planMmbelwaChanges([a,item(row(),'source-a')],cup,{now:after}),'ambiguous_or_missing_source_identity');
 held(planMmbelwaChanges([item(row(),'')],cup,{now:after}),'ambiguous_or_missing_source_identity');
 held(planMmbelwaChanges([a,item(row({forfeit:true}),'special-source')],cup,{now:after}),'explicit_special_result_outside_scope');
});
test('foreign competition and unresolved winners cannot enter preview; no file or input mutation',()=>{
 const a=item(row());a.structured.competition.code='nrfa_league_one';
 const b=item(row({homeTeam:'Chizumulu United FC',awayTeam:'Mzuzu Town Rangers FC',roundText:'Round 2'}),'next');
 const c=item(row(),'first');
 const original=JSON.stringify([a,b,c]),before=JSON.stringify(cup);
 const out=planMmbelwaChanges([a,b,c],cup,{now:after});
 assert.equal(out.proposals.length,1);assert.equal(out.held.length,2);
 assert.equal(out.mode,'dry_run');assert.equal(out.writeAllowed,false);assert.equal(out.requiresSchemaVerification,true);
 assert.equal(get(out.preview,'mmbelwa-r2-6').away,get(cup,'mmbelwa-r2-6').away);
 assert.equal(JSON.stringify(cup),before);assert.equal(JSON.stringify([a,b,c]),original);
 const actual=item(row({dateText:get(currentCup).date}),'actual-first');
 assert.equal(planMmbelwaFromSource(source,[actual],{now:after}).proposals.length,1);
 held(planMmbelwaFromSource(source,[c],{now:after}),'result_date_requires_review');
 assert.equal(readFileSync('data.js','utf8'),liveSource);
});

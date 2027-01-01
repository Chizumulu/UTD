import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runInNewContext } from 'node:vm';
import { planFixtures } from './apply-notices.mjs';

const now = Date.parse('2027-01-01T18:00:00Z');
const raw = (change,id=954,stamp=now-1000) => ({
  source:'whatsapp', rawUpdateId:id, sourceTimestamp:new Date(stamp).toISOString(),
  latestObservation:{text:'Jenda United FC vs Vision S Academy '+change+' #CINRFALeagueOne'}
});
const feed953 = {"rawUpdateId":953,"sourceTimestamp":"2027-01-01T14:05:21.000Z","source":"whatsapp","processing":{"state":"failed"},"structured":null,"latestObservation":{"text":"MATCH FIXTURE RESCHEDULED\n\nDue to the unavailability of the venue on Sunday, 3 January 2027, the match between Jenda United FC and Vision S Academy has been rescheduled to Wednesday, 6 January 2027.\n\nThe venue and kick-off time remain unchanged.\n\nWe sincerely apologise for any inconvenience caused and appreciate your understanding and cooperation.\n\n#CINRFALeagueOne\n#NRFATransformingTheGame"}};
const m = {fixtureId:'utd-2026.jenda-united-fc.vision-s-academy', homeEn:'Jenda United FC',awayEn:'Vision S Academy',
  kickoffDate:'2027-01-03', kickoffTime:'14:30',movedFromWeek:21,changed:true};
const season = (override={},extra='') => [
  'const MAKEUP_ROUND_KEYS=["round16"];',
  'const leagueData=[{nameEn:"Jenda United FC",venue:{nameEn:"Jenda Community Ground"}},',
  '{nameEn:"Luviri FC",venue:{nameEn:"Luviri Ground",nameKo:"루비리 그라운드"}}];',
  'const roundsData={round21:[{fixtureId:"'+m.fixtureId+'",homeEn:"Jenda United FC",awayEn:"Vision S Academy",postponed:true,movedToWeek:22}]};',
  'const scheduledRounds={round22:['+print({...m,...override})+extra+'],round23:[],round24:[]};'
].join('\n');
const print = o => JSON.stringify(o).replace(/"(\w+)":/g,'$1:');
const read = s => runInNewContext(s+';scheduledRounds');
const apply = (source,items,history=[]) => planFixtures(source,items,history,now);
const base = season();

test('953 migrates exactly one active fixture and can never revert a subsequent manual fix',()=>{
  const {source,events} = apply(base,[feed953,feed953]);
  assert.deepEqual({...read(source).round22[0]},{...m,kickoffDate:'2027-01-06'});
  assert.equal(events.length,1);
  const seed = JSON.parse(fs.readFileSync(new URL('./history.json',import.meta.url),'utf8'))[0];
  assert.deepEqual({...events[0],bootstrap:true},seed);
  const corrected = source.replace('2027-01-06','2027-01-08');
  assert.deepEqual(apply(corrected,[feed953],events),{source:corrected,events:[]});
  assert.equal(apply(source,[feed953]).events[0].status,'unchanged');
  const edited = raw('rescheduled from 6 January 2027 to 7 January 2027',953);
  assert.equal(apply(source,[edited],events).events[0].reason,'edited_notice');
});

test('explicit CAT time and match-only venue overrides retain the fixture ID and home ground',()=>{
  const t = apply(base,[raw('kick-off time changed from 2:30 PM to 15:00 CAT')]);
  assert.equal(read(t.source).round22[0].kickoffTime,'15:00');
  const v = apply(t.source,[raw('venue changed from Jenda Community Ground to Luviri Ground.',955,now)],t.events);
  const row = read(v.source).round22[0];
  assert.equal(row.kickoffTime,'15:00');
  assert.equal(row.venueEn,'Luviri Ground');
  assert.equal(row.venueKo,'루비리 그라운드');
  assert.equal(row.fixtureId,m.fixtureId);
  assert.equal(runInNewContext(v.source+';leagueData[0].venue.nameEn'),'Jenda Community Ground');
});

test('postponements keep the old date for reference and rescheduling restores the match',()=>{
  const delayed = apply(base,[raw('scheduled for 3 January 2027 has been postponed until further notice.')]);
  assert.equal(read(delayed.source).round22[0].postponed,true);
  const resume = raw('rescheduled from 3 January 2027 to 8 January 2027',955,now);
  const restored = apply(delayed.source,[resume],delayed.events);
  assert.deepEqual({...read(restored.source).round22[0]},{...m,kickoffDate:'2027-01-08'});
});

test('only explicit weeks move fixtures across the makeup round, retaining a single active ID',()=>{
  const moved = apply(base,[raw('moved from Week 21 to Week 22.')]);
  const rows = read(moved.source);
  assert.equal(rows.round22[0].movedToWeek,23);
  assert.equal(rows.round22[0].postponed,true);
  assert.deepEqual({...rows.round23[0]},{...m,movedFromWeek:22});
  assert.equal(Object.values(rows).flat().filter(x=>!x.movedToWeek).length,1);
  assert.equal(moved.events[0].after.week,22);
});

test('old, inconsistent, conflicting, cancelled, ambiguous and protected games stay untouched',()=>{
  const alt = raw('rescheduled from 3 January 2027 to 7 January 2027',955,Date.parse(feed953.sourceTimestamp));
  for (const [source,feed] of [
    [season({homeScore:0,awayScore:0}),[feed953]], [season({pendingResult:true}),[feed953]],
    [season({kickoffDate:'2027-01-04'}),[feed953]], [season({},','+print(m)),[feed953]],
    [base,[feed953,alt]], [base,[feed953,raw('has been cancelled')]],
    [base,[raw('rescheduled from 3 January 2027 to 1 January 2027')]],
    [base,[raw('rescheduled from 3 January 2027 to 5 January 2028')]],
    [base,[raw('venue changed from Missing Ground to Luviri Ground.')]]
  ]) {
    const result=apply(source,feed);
    assert.ok(result.events.length);
    assert.ok(result.events.every(e=>e.status==='review'),JSON.stringify(result.events));
    assert.ok(result.source===source);
  }
  const delayed = raw('kick-off time changed from 2:30 PM to 15:00 CAT',956,now-48*3600000-1);
  assert.deepEqual(apply(base,[delayed]),{source:base,events:[]});
  assert.throws(()=>apply(base,null));
});

test('next fixture follows the real kickoff across weeks, restored games and moved placeholders',()=>{
  const data = fs.readFileSync(new URL('../../data.js',import.meta.url),'utf8');
  const fn = data.slice(data.indexOf('function findNextLeagueFixture('),data.indexOf('function applyComputedLeagueStats('));
  const next = (a,b=[]) => runInNewContext(fn+';findNextLeagueFixture("Jenda United FC")',{
    scheduledRounds:{round22:[m],round23:a}, roundsData:{round17:b}});
  const early = {...m,kickoffDate:'2027-01-02'};
  assert.equal(next([early]).roundKey,'round23');
  assert.equal(next([],[early]).roundKey,'round17');
  for (const flag of [{postponed:true},{movedToWeek:22},{homeScore:0,awayScore:0},{cancelled:true}]) {
    assert.equal(next([],[{...early,...flag}]).roundKey,'round22');
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { planFixtures } from './apply-notices.mjs';
import { parseNotices } from './parse-notices.mjs';
import { notify } from './notify.mjs';

const now = Date.parse('2027-01-02T05:00:00Z');
const kickoff = Date.parse('2027-01-02T12:30:00Z');
const league = 'nrfa_league_one';
const teams = [
  ['Ekwendeni FC','MAFU Stars','Ekwendeni Community Ground'],
  ['Luviri FC','Chilumba Barracks FC','Luviri Ground'],
  ['Lube Masters FC','Chihame All Stars FC','Chibavi Ground'],
  ['Jenda United FC','Vision S Academy','Jenda Community Ground']
];
const stamp = ms => new Date(ms).toISOString();
function bulletin(indices=[0,1], id=954, published=Date.parse('2027-01-02T04:13:26Z')) {
  const rows = indices.map(i=>teams[i]);
  return {source:'whatsapp',rawUpdateId:id,sourceTimestamp:stamp(published),processing:{state:'done'},
    latestObservation:{text:['MATCHDAY',...rows.map(([a,b,v])=>a+' 🆚 '+b+' @'+v),
      'Kick off 2:30PM','#CINRFALeagueOne\n#NRFATransformingTheGame'].join('\n\n')},
    structured:{postType:'fixtures',competition:{code:league,conflict:false},facts:[],
      matches:rows.map(([homeTeam,awayTeam,venue])=>({homeTeam,awayTeam,venue,competitionCode:league,
        dateText:null,timeText:'2:30PM',homeScore:null,awayScore:null,status:'scheduled',events:[]}))}};
}
const print = obj=>JSON.stringify(obj).replace(/"(\w+)":/g,'$1:');
function season(extra={},fourth={kickoffDate:'2027-01-03'}) {
  const games = teams.map(([homeEn,awayEn],i)=>({fixtureId:'utd-2026.'+i,homeEn,
    awayEn:i===0?'Mafu Stars FC':awayEn,kickoffDate:'2027-01-02',kickoffTime:'14:30'}));
  Object.assign(games[2],{movedFromWeek:21,changed:true},extra);
  Object.assign(games[3],fourth);
  return 'const MAKEUP_ROUND_KEYS=["round16"];const leagueData=[];const roundsData={round21:['+
    print({...games[2],kickoffDate:'2026-12-05',postponed:true,movedToWeek:22})+
    ']};const scheduledRounds={round22:'+print(games)+'};';
}
const base = season();
const read = source=>runInNewContext(source+';scheduledRounds.round22');
const initial = planFixtures(base,[bulletin()],[],now);
const resume = (items,when=now)=>planFixtures(initial.source,items,initial.events,when);

test('954 format changes only the missing game and records the inference without raw text',()=>{
  assert.deepEqual(parseNotices([bulletin()],now),[]);
  assert.equal(initial.events.length,1);
  const [e] = initial.events;
  assert.equal(e.status,'applied');
  assert.equal(e.kind,'matchday_omission');
  assert.equal(e.fixtureId,'utd-2026.2');
  assert.deepEqual(e.after,{...e.before,postponed:true});
  assert.equal(e.after.week,21);
  assert.deepEqual({...read(initial.source)[2]},{...read(base)[2],postponed:true});
  assert.equal(initial.source.split('const scheduledRounds')[0],base.split('const scheduledRounds')[0]);
  assert.deepEqual(resume([bulletin()]),{source:initial.source,events:[]});
  assert.deepEqual(planFixtures(base,[bulletin()],initial.events,now),{source:base,events:[]});
  const calls=[];
  notify(initial.events,'owner',(...args)=>{calls.push(args);return args[1]==='list'?'[]':'issues/1'},now);
  assert.match(calls[1].join(' '),/추정/);
  assert.doesNotMatch(JSON.stringify([calls,e]),/🆚|TransformingTheGame/);
});

test('CAT source day, kickoff boundary, split lists and conflicting extraction',()=>{
  const midnight = Date.parse('2027-01-01T22:00:00Z');
  assert.equal(planFixtures(base,[bulletin([0,1],954,midnight)],[],now).source,initial.source);
  const local = bulletin();
  local.latestObservation.text=local.latestObservation.text.replace('2:30PM','2 30PM').replaceAll('\n','\r\n');
  local.structured.matches.forEach(m=>m.timeText='2 30PM');
  assert.equal(planFixtures(base,[local],[],now).source,initial.source);
  for (const [items,when=now] of [
    [[],now],[[bulletin()],kickoff],[[bulletin()],kickoff+86400000],
    [[bulletin([0,1],954,midnight-1)]],[[bulletin([0,1],954,now+1)]],
    [[bulletin([0])]],[[bulletin([0,0])]],[[bulletin([0,3])]],
    [[bulletin(),bulletin([2],955,now)]],[[bulletin([2],955,now),bulletin()]]
  ]) assert.deepEqual(planFixtures(base,items,[],when),{source:base,events:[]});
  for (const mutate of [
    i=>i.source='other', i=>i.processing.state='failed', i=>i.structured=null,
    i=>i.structured.competition.conflict=true,i=>i.structured.matches.pop(),
    i=>i.structured.matches[0].competitionCode='cup',i=>i.structured.matches[0].homeScore=0,
    i=>i.structured.matches[0].dateText='3 January 2027',i=>i.structured.matches[0].timeText='15:00',
    i=>i.structured.matches[0].status='live',i=>i.structured.matches[0].awayTeam='Unknown FC',
    i=>i.latestObservation.text+='\n#Cup',i=>i.latestObservation.text+='\nMore games to follow',
    i=>i.latestObservation.text=i.latestObservation.text.replace('MAFU Stars','Unknown FC')
  ]) {
    const i=bulletin();mutate(i);
    assert.equal(planFixtures(base,[i],[],now).source,base,String(mutate));
  }
});

test('other times, protected fixtures and explicit changes win over inferred omissions',()=>{
  for (const extra of [{kickoffTime:'15:00'},{homeScore:0,awayScore:0},{postponed:true},{pendingResult:true},
      {forfeit:true},{cancelled:true},{live:true},{status:'scheduled'},{scorersHome:['x']}]) {
    const source=season(extra);
    assert.equal(planFixtures(source,[bulletin()],[],now).source,source);
  }
  const change = {rawUpdateId:955,source:'whatsapp',sourceTimestamp:stamp(now),
    latestObservation:{text:'Lube Masters FC vs Chihame All Stars FC rescheduled from 2 January 2027 to 8 January 2027 #CINRFALeagueOne'}};
  for (const result of [planFixtures(base,[bulletin(),change],[],now),resume([change,bulletin()])]) {
    assert.equal(result.events.length,1);
    assert.equal(read(result.source)[2].kickoffDate,'2027-01-08');
    assert.ok(!read(result.source)[2].postponed);
  }
  change.latestObservation.text='Lube Masters FC vs Chihame All Stars FC scheduled for 2 January 2027 has been postponed #CINRFALeagueOne';
  const confirmed=resume([change]);
  assert.equal(confirmed.events[0].status,'unchanged');
  assert.equal(planFixtures(confirmed.source,[bulletin([2],956,now+1)],[...initial.events,...confirmed.events],now+1).source,confirmed.source);
});

test('corrected same ID or supplemental list restores inferred delays only',()=>{
  for (const i of [bulletin([0,1,2]),bulletin([2],955,now)]) {
    const restored=resume([i]);
    assert.equal(restored.events[0].kind,'matchday_listed');
    assert.deepEqual({...read(restored.source)[2]},{...read(base)[2]});
    assert.equal(planFixtures(initial.source,[i],[],now).source,initial.source);
    assert.equal(planFixtures(restored.source,[bulletin()],[...initial.events,...restored.events],now).source,restored.source);
  }
  assert.equal(resume([bulletin([2],942,now-3600000)]).source,initial.source);
});

test('trusted live, half time and full time scores lift an inference without writing scores',()=>{
  for (const status of ['live','half_time','full_time']) {
    const i=bulletin([2],958,kickoff+5000);
    i.latestObservation.text='0 - 0 #CINRFALeagueOne';
    i.structured.postType=status==='full_time'?'result':'live_update';
    Object.assign(i.structured.matches[0],{status,homeScore:0,awayScore:0,dateText:'Sat 02-01-2027'});
    const restored=resume([i],kickoff+6000);
    assert.equal(restored.events[0].kind,'matchday_played');
    assert.deepEqual({...read(restored.source)[2]},{...read(base)[2]});
    assert.equal(planFixtures(initial.source,[i],[],kickoff+6000).source,initial.source);
    i.structured.matches[0].dateText='01-01-2027';
    assert.equal(resume([i],kickoff+6000).source,initial.source);
    i.structured.matches[0].dateText=null;
    i.structured.competition.conflict=true;
    assert.equal(resume([i],kickoff+6000).source,initial.source);
  }
});

test('an early start vetoes postponement and can undo an earlier inference',()=>{
  const score=bulletin([2],955,kickoff-180000);
  score.latestObservation.text='Live 0-0 #CINRFALeagueOne';
  score.structured.postType='live_update';
  Object.assign(score.structured.matches[0],{status:'live',homeScore:0,awayScore:0});
  assert.equal(planFixtures(base,[bulletin(),score],[],kickoff-60000).source,base);
  assert.equal(resume([score],kickoff-60000).events[0].kind,'matchday_played');
});

test('a rolling feed cannot rotate omissions when a correction outlives the original',()=>{
  const supplement=bulletin([1,2],955,now);
  const fixed=resume([supplement]);
  assert.equal(fixed.events.length,1);
  assert.equal(fixed.events[0].kind,'matchday_listed');
  assert.deepEqual(planFixtures(fixed.source,[supplement],[...initial.events,...fixed.events],now+1),
    {source:fixed.source,events:[]});
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { isFixtureNotice, normalizeTeam, parseNotices } from './parse-notices.mjs';

const id = '953', sourceTimestamp = '2027-01-01T14:05:21.000Z', published = Date.parse(sourceTimestamp);
const now = Date.parse('2027-01-01T18:00:00Z');
const home='Jenda United FC', away='Vision S Academy';
const before = {date:'2027-01-03'}, after = {date:'2027-01-06',postponed:false};
const announcement = "MATCH FIXTURE RESCHEDULED\n\nDue to the unavailability of the venue on Sunday, 3 January 2027, the match between Jenda United FC and Vision S Academy has been rescheduled to Wednesday, 6 January 2027.\n\nThe venue and kick-off time remain unchanged.\n\nWe sincerely apologise for any inconvenience caused and appreciate your understanding and cooperation.\n\n#CINRFALeagueOne\n#NRFATransformingTheGame";
const raw = text => ({source:'whatsapp',rawUpdateId:953,sourceTimestamp,latestObservation:{text},processing:{state:'failed'},structured:null});
const tagged = body => raw('FIXTURE CHANGE: '+body+'\n#CINRFALeagueOne');
const one = item => parseNotices([item],now)[0];
const held = item => {
  const proposal = one(item);
  assert.ok(proposal?.review,JSON.stringify(proposal));
  assert.deepEqual(proposal.after,{});
};
function structured() {
  return {
    rawUpdateId:id,sourceTimestamp,latestObservation:{text:'Fixture rescheduled'},
    structured:{
      competition:{code:'nrfa_league_one'},
      matches:[{homeTeam:home,awayTeam:away,status:'scheduled',dateText:'Wednesday, 6 January 2027'}],
      facts:[{type:'notice',data:{notice_type:'schedule_change',subject:'Jenda United vs. Vision Academy fixture',
        old_value:'Sunday, 3 January 2027',new_value:'6th January 2027'}}]
    }
  };
}

test('NRFA 953 raw fallback changes only the date and clears postponement, retaining venue and time',()=>{
  const item=raw(announcement);
  assert.ok(isFixtureNotice(item));
  assert.deepEqual(one(item),{id,published,home,away,before,after});
  assert.deepEqual(one(raw(announcement.replaceAll('\n','\r\n').replace('FIXTURE','*FIXTURE*'))),one(item));
  held(raw(announcement.replace('Wednesday','Sunday')));
  held(raw(announcement.replace('Wednesday, 6 January','30 February')));
  held(raw(announcement.replace('remain unchanged','have also changed')));
  held(raw(announcement.replace('The venue','Kick-off moved to 16:00. The venue')));
  held(raw(announcement.replace('The venue','Venue changed to Jenda Ground. The venue')));
  held(raw(announcement.replace('#CINRFALeagueOne','#CINRFALeagueOne #PresidentialFACup')));
});

test('legacy approved dates, pair aliases and old-value-optional facts',()=>{
  const item=structured();
  const p=one(item);
  assert.deepEqual(p.after,after);
  assert.deepEqual(p.before,before);
  assert.equal(normalizeTeam(p.home),normalizeTeam(home));
  assert.equal(normalizeTeam(p.away),normalizeTeam(away));
  assert.equal(normalizeTeam('Mafu FC'),'mafu stars');
  assert.equal(normalizeTeam('M’mbelwa Warriors FC'),normalizeTeam("M'mbelwa Warriors"));
  delete item.structured.facts[0].data.old_value;
  assert.deepEqual(one(item).before,{});
  assert.deepEqual(one(item).after,after);
});

test('structured contradictions, invalid dates and unparsed companion edits must not partially apply',()=>{
  for(const mutate of [
    s=>s.competition.conflict=true,
    s=>s.matches[0].competitionCode='fa_cup',
    s=>s.matches[0].dateText='7 January 2027',
    s=>s.matches[0].dateText='Monday 6 January 2027',
    s=>s.matches[0].homeTeam='Other',
    s=>s.matches[0].homeScore=0,
    s=>s.matches[0].status='finished',
    s=>s.matches.push(s.matches[0]),
    s=>s.facts.push(s.facts[0]),
    s=>s.facts.push({type:'notice',data:{notice_type:'cancellation'}}),
    s=>s.facts[0].data.field='opponent'
  ]) {
    const item=structured();
    mutate(item.structured);
    held(item);
  }
  for(const msg of ['Fixture change and a new venue','Fixture rescheduled, kick-off moved to 16:30',
    'Fixture change, postponed indefinitely','Fixture rescheduled: Jenda United vs Vision Academy from 3 January 2027 to 7 January 2027',
    'Fixture rescheduled to 9 January 2027', announcement.replace('Wednesday','Friday')]) {
    const item=structured();item.latestObservation.text=msg;
    held(item);
  }
});

test('structured postponement is distinct from explicit rescheduling or a proposed new date',()=>{
  const item=structured(),m=item.structured.matches[0],f=item.structured.facts[0].data;
  m.status='postponed';
  assert.deepEqual(one(item).after,after);
  item.latestObservation.text='Fixture postponed: Jenda United vs Vision Academy on 3 January 2027';
  held(item);
  f.field='status';f.old_value='scheduled';f.new_value='postponed';m.dateText='3 January 2027';
  assert.deepEqual(one(item).after,{postponed:true});
  assert.deepEqual(one(item).before,before);
});

test('strict status, date, Malawi time, venue and explicit week notices',()=>{
  const pair=home+' vs '+away;
  for(const [body,prev,next] of [
    [pair+' from 3 January 2027 to 6 January 2027',before,after],
    ['The match between '+home+' and '+away+', originally scheduled for 3 January 2027, has been rescheduled to 6 January 2027.',before,after],
    [pair+' scheduled for 3 January 2027 has been postponed until further notice.',before,{postponed:true}],
    [pair+' kick-off time changed from 2:30 PM to 15:00 CAT',{time:'14:30'},{time:'15:00'}],
    [pair+' venue changed from Jenda Community Ground to Luviri Ground.',{venue:'Jenda Community Ground'},{venue:'Luviri Ground'}],
    [pair+' moved from Week 21 to Week 22.',{week:21},{week:22}]
  ]) assert.deepEqual(one(tagged(body)),{id,published,home,away,before:prev,after:next},body);
  for (const suffix of ['scheduled for 3 January 2027', 'kick-off time changed from 15:00 to 25:00',
    'venue changed from Jenda Community Ground to TBA', 'moved from Week 21 to Week 31',
    'venue changed from Ground A to Ground B; kick-off also moved', 'moved from Week 21 to Week 22, plus team changes']) {
    held(tagged(pair+' '+suffix));
  }
});

test('multi-field structured changes require complete evidence',()=>{
  const item=structured(),s=item.structured;
  item.latestObservation.text='Fixture change. Kick-off time changed from 14:30 to 16:00. Venue changed from Jenda Ground to Luviri Ground. Moved from Week 21 to Week 22.';
  Object.assign(s.matches[0],{timeText:'16:00',venue:'Luviri Ground',week:22});
  for(const [field,old_value,new_value] of [['time','14:30','16:00'],['venueEn','Jenda Ground','Luviri Ground'],['week','21','22']]){
    s.facts.push({type:'notice',data:{...s.facts[0].data,field,old_value,new_value}});
  }
  assert.deepEqual(one(item).after,{...after,time:'16:00',venue:'Luviri Ground',week:22});
  s.facts.pop();held(item);
});

test('unsafe requests, unsupported substitutions and notices without trusted league marker never write',()=>{
  for(const suffix of ['was cancelled','forfeited','opponent replaced','has not been rescheduled from 3 January 2027 to 6 January 2027',
    'may be rescheduled from 3 January 2027 to 6 January 2027','will be rescheduled?','postponed']){
    held(tagged(home+' vs '+away+' '+suffix));
  }
  const canceled=one(raw('Fixture cancelled: '+home+' vs '+away+' #NRFALeagueOne'));
  assert.equal(canceled.home,home);assert.equal(canceled.away,away);
  assert.equal(isFixtureNotice(raw(announcement.replace('#CINRFALeagueOne','#MmbelwaCup'))),false);
  assert.equal(isFixtureNotice(raw('Week 21 Fixtures: Jenda United FC vs Vision S Academy #CINRFALeagueOne')),false);
  held({...raw(announcement),source:'untrusted'});
});

test('clock, malformed input and league gate are independent from the Worker age policy',()=>{
  const item=raw(announcement);
  assert.deepEqual(parseNotices([item],published-1),[]);
  assert.deepEqual(parseNotices([item],published+48*3600000+1),[]);
  assert.equal(parseNotices([item],published+48*3600000).length,1);
  assert.ok(isFixtureNotice({...item,sourceTimestamp:'old'}));
  assert.deepEqual(parseNotices([null,{},false,{...item,sourceTimestamp:'old'},{...item,rawUpdateId:null}],now),[]);
  assert.throws(()=>parseNotices(null));
  assert.throws(()=>parseNotices([],NaN));
});

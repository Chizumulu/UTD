import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const start=src.indexOf('function cupKickoffKey('), end=src.indexOf('  function listMyCupFixtures(',start);
const cmp=vm.runInNewContext(src.slice(start,end)+'\ncompareUpcomingKickoff');
const league={comp:'league',kickoffDate:'2026-12-06',kickoffTime:'15:00'};
const cup={comp:'cup',kickoffDate:'2026-12-06'};
test('same-day cup with unknown time is prioritized',()=>{assert.equal(cmp(cup,league),-1);assert.equal(cmp(league,cup),1);});
test('earlier league and confirmed kickoff ordering preserved',()=>{assert.ok(cmp({...league,kickoffDate:'2026-12-05'},cup)<0);assert.ok(cmp({...cup,kickoffTime:'16:00'},league)>0);assert.ok(cmp({...cup,kickoffTime:'14:00'},league)<0);});

const relevanceStart=src.indexOf('  function chitekoCupTeamKey(');
const relevanceEnd=src.indexOf('  function kstDateKey(',relevanceStart);
assert.ok(relevanceStart>=0&&relevanceEnd>relevanceStart);
const {classifyChitekoCupMatches,selectChitekoPopupRows}=vm.runInNewContext(
  src.slice(relevanceStart,relevanceEnd)+'\n({classifyChitekoCupMatches,selectChitekoPopupRows})',
  {cupWinnerSide:m=>m.winnerSide||''});
const clubName='Chizumulu United FC', teams=[clubName,'Mafu Stars FC','Vision S Academy','Euthini Veterans FC','Lube Masters FC'].map(nameEn=>({nameEn}));
const fixture=(id,home,away,extra={})=>({id,home,away,...extra});
test('cup popup recognizes exact league names and explicit aliases, not similarly named teams',()=>{
 const mine=fixture('c',clubName,'Other FC'), same=fixture('s','Mafu FC','Vision Academy'), unrelated=fixture('u','Euthini Arrows FC','Other FC');
 const rank=classifyChitekoCupMatches({rounds:[{matches:[mine,same,unrelated]}]},teams);
 assert.equal(rank.get(mine),0);assert.equal(rank.get(same),2);assert.equal(rank.get(unrelated),3);
});
test('only explicit connected opponent feeders outrank league-only games; a loss stops the path',()=>{
 const mine=fixture('c',clubName,'Other FC'), prior=fixture('p','A FC','B FC');
 const rival=fixture('r','Lube Masters FC','A / B winner',{awayWinnerOf:'p'});
 const target=fixture('t','Chizumulu / Other winner','Lube / A winner',{homeWinnerOf:'c',awayWinnerOf:'r'});
 const unrelated=fixture('u','X FC','Y FC');
 const cup={rounds:[{matches:[mine,prior,rival,target,unrelated]}]};
 const rank=classifyChitekoCupMatches(cup,teams);
 assert.deepEqual([mine,prior,rival,target,unrelated].map(m=>rank.get(m)),[0,1,1,1,3]);
 mine.winnerSide='away';
 const after=classifyChitekoCupMatches(cup,teams);
 assert.equal(after.get(rival),2);assert.equal(after.get(prior),3);
});
test('popup keeps unlimited relevant matches, at most three league-only cups, and all ordinary league rows',()=>{
 const rows=[{id:'l'},...Array.from({length:5},(_,i)=>({id:'r'+i,cupPriority:1})),...Array.from({length:5},(_,i)=>({id:'s'+i,cupPriority:2})),{id:'x',cupPriority:3},{id:'c',club:true,cupPriority:0},{id:'l2'}];
 assert.equal(Array.from(selectChitekoPopupRows(rows),m=>m.id).join(','),'c,r0,r1,r2,r3,r4,s0,s1,s2,l,l2');
});

const defaultStart=src.indexOf('  function mmbelwaDisplayKickoff(');
const defaultEnd=src.indexOf('  // Display-only cup defaults.',defaultStart);
assert.ok(defaultStart>=0&&defaultEnd>defaultStart);
const displayKickoff=vm.runInNewContext(src.slice(defaultStart,defaultEnd)+'\n mmbelwaDisplayKickoff',{cupWinnerSide:m=>m.winnerSide||''});
test('all dated scheduled Mmbelwa fixtures default to 22:00 KST without mutating source',()=>{
 const m={date:'2026-12-05',home:'Other FC',away:'Another FC'};
 assert.equal(displayKickoff('mmbelwaCup',m),'15:00');
 assert.equal(new Date(m.date+'T15:00:00+02:00').toISOString().slice(11,16),'13:00');
 assert.equal(new Date(Date.parse(m.date+'T15:00:00+02:00')+9*3600000).toISOString().slice(11,16),'22:00');
 assert.equal(m.time,undefined);
 assert.equal(displayKickoff('mmbelwaCup',{...m,time:'14:00'}),'14:00');
 assert.equal(displayKickoff('faCup2627',m),undefined);
});
test('missing date, postponed, cancelled and completed fixtures retain recorded times',()=>{
 const m={date:'2026-12-05'};
 for(const fixture of [{},{...m,postponed:true},{...m,canceled:true},{...m,cancelled:true},{...m,forfeit:true},{...m,homeScore:2,awayScore:0},{...m,winnerSide:'home'}]){
  assert.equal(displayKickoff('mmbelwaCup',fixture),undefined);
 }
});
test('scoreboard and cup fixture display use the same Mmbelwa time default',()=>{
 assert.ok(src.includes('const displayTime = mmbelwaDisplayKickoff(cup.id, cm);'));
 assert.ok(src.includes('kickoffDate: cm.date, kickoffTime: displayTime,'));
 assert.ok(src.includes("cup.id === 'mmbelwaCup' ? mmbelwaDisplayKickoff(cup.id, m)"));
});

// Final penalty result is compact and separate from the regulation score.
const pkStart=src.indexOf('  function cupPenaltyScoreHtml('),pkEnd=src.indexOf('  // ── 원화로 보기 토글',pkStart);
const pk=vm.runInNewContext(src.slice(pkStart,pkEnd)+'\n;cupPenaltyScoreHtml');
test('final shootout only: winner highlighted, no space for invalid or unfinished results',()=>{
 const m={homeScore:1,awayScore:1,pso:'5:4'};
 assert.match(pk(m,true,false),/is-detail/);
 assert.match(pk(m,true,false),/승부차기/);
 assert.match(pk(m,true),/is-winner">5</);
 assert.match(pk({...m,pso:'4:5'},false),/is-winner">5</);
 for(const extra of [{pso:''},{pso:'4:4'},{homeScore:2},{forfeit:true},{postponed:true},{cancelled:true},{winnerSide:'away'},{pso:'<script>'}]) assert.equal(pk({...m,...extra},true),'');
});

const liveStart=src.indexOf('  function mmbelwaLiveText('),liveEnd=src.indexOf('  // ===== 라이브 창 활성 시간 판정',liveStart);
const liveAdapter=vm.runInNewContext(src.slice(liveStart,liveEnd)+'\n;({mmbelwaClubLiveFixtures,selectMmbelwaClubLive,mmbelwaCompetitionEvidence,mmbelwaLiveFixtureIdentity})',{
 chitekoConfirmedCupSide:n=>typeof n==='string'&&!/winner|\//i.test(n),
 kickoffUTCMillis:(d,t)=>Date.parse(d+'T'+t+':00+02:00')
});
test('Mmbelwa live adapter uses exact club fixture, explicit cup, date, round and source time',()=>{
 const f={id:'mmbelwa-r1-14',home:'Chintheche United FC',away:'Chizumulu United FC',date:'2026-12-06',time:'15:00'};
 const cups=[{id:'mmbelwaCup',rounds:[{labelEn:'Round 1',matches:[f,{...f,id:'other',away:'Other FC'},{...f,id:'postponed',postponed:true},{...f,id:'unconfirmed',time:null}]}]}];
 const fixtures=liveAdapter.mmbelwaClubLiveFixtures(cups);
 assert.equal(fixtures.length,1);
 const now=Date.parse('2026-12-06T13:20:00Z');
 const raw={homeTeam:'Chizumulu United',awayTeam:'Chintheche United',roundText:'Round 1',dateText:f.date,status:'live',homeScore:1,awayScore:0,minute:20,events:[{type:'goal',team:'Chizumulu United',minuteText:'20',players:[{name:'Player A',role:'scorer'}]}]};
 const item=(m=raw,competition={code:'mmbelwa_cup'},sourceTimestamp='2026-12-06T13:19:00Z')=>({sourceTimestamp,structured:{competition,matches:[m]}});
 const select=items=>liveAdapter.selectMmbelwaClubLive(items,fixtures,now);
 const uniqueFixtures=liveAdapter.mmbelwaClubLiveFixtures([{id:'mmbelwaCup',rounds:[{labelEn:'Round 1',matches:[f]}]}]);
 for(const roundText of ['first round','1st round','R1',null,undefined]){
  assert.equal(liveAdapter.selectMmbelwaClubLive([item({...raw,roundText})],uniqueFixtures,now).length,1,'observed round alias or unique missing round: '+roundText);
 }
 assert.equal(select([item({...raw,roundText:null})]).length,0,'duplicate protected or unknown-time fixture makes a missing round ambiguous');
 for(const dateText of ['6 December 2026','Sun 06-12-2026','Sunday, 6 December 2026']){
  assert.equal(select([item({...raw,dateText})]).length,1);
 }
 assert.equal(select([item({...raw,roundText:null,dateText:null})]).length,0);
 assert.equal(select([item({...raw,roundText:'Knockout'})]).length,0);
 assert.equal(select([item({...raw,roundText:'Play-off Round 1'})]).length,0);
 assert.equal(select([item({...raw,timeText:'16:00'})]).length,0);
 assert.equal(select([item({...raw,timeText:'3:00 pm'})]).length,1);
 assert.equal(select([item({...raw,internalFixtureId:'wrong'})]).length,0);
 assert.equal(select([item({...raw,dateText:'Sat 06-12-2026'})]).length,0);
 const repeated=liveAdapter.mmbelwaClubLiveFixtures([{id:'mmbelwaCup',rounds:[
  {labelEn:'Round 1',matches:[f]},
  {labelEn:'Round 2',matches:[{...f,id:'repeat',homeScore:1,awayScore:0}]}
 ]}]);
 assert.equal(repeated.length,1);
 assert.equal(liveAdapter.selectMmbelwaClubLive([item({...raw,roundText:null})],repeated,now).length,0);
 assert.equal(liveAdapter.selectMmbelwaClubLive([item(raw)],repeated,now).length,1);
 const rows=select([item()]);
 assert.equal(rows.length,1);assert.equal(rows[0].score.home,0);assert.equal(rows[0].score.away,1);assert.equal(rows[0].goals[0].isHome,false);
 for(const extra of [{dateText:'2026-12-05'},{roundText:'Round 2'},{awayTeam:'Other FC'},{pso:'5:4'},{status:'full_time'},{homeScore:null}]) assert.equal(select([item({...raw,...extra})]).length,0);
 assert.equal(select([item(raw,{code:'nrfa_league_one'})]).length,0);
 assert.equal(select([item(raw,{code:'mmbelwa_cup',name:'NRFA League One'})]).length,0);
 assert.equal(select([item(raw,{})]).length,0);
 assert.equal(select([item(raw,undefined,'2026-12-06T12:59:00Z')]).length,0);
 assert.equal(select([item(),item({...raw,homeScore:2})]).length,0);
 assert.equal(select([item(),item({...raw,status:'full_time'},undefined,'2026-12-06T13:20:00Z')]).length,0);
});

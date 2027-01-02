import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const data = readFileSync('data.js', 'utf8');
const start = data.indexOf('function cupWinnerSide(');
const end = data.indexOf('\n];', data.indexOf('const cupTournaments = [', start));
assert.ok(start >= 0 && end > start);
const ctx = vm.createContext({});
vm.runInContext(data.slice(start, end + 3) + '\nthis.api = {cupWinnerSide, resolveCupPlayoffWinners, getCups};', ctx);
const {cupWinnerSide: winner, resolveCupPlayoffWinners: resolve, getCups} = ctx.api;
const m = {home:'A', away:'B'};
const cases = [
 [{...m}, ''], [{...m,winnerSide:'home'},'home'], [{...m,winnerSide:'away'},'away'],
 [{...m,winnerSide:'invalid'},''], [{...m,winnerSide:'away',postponed:true},''],
 [{...m,winnerSide:'away',homeScore:1},''], [{...m,winnerSide:'away',away:'A / B winner'},''],
 [{...m,winnerSide:'away',homeScore:2,awayScore:1},'home'],
 [{...m,winnerSide:'home',homeScore:0,awayScore:3},'away'],
 [{...m,homeScore:1,awayScore:1,pso:'4:5'},'away'],
 [{...m,homeScore:0,awayScore:0},''],
 [{...m,homeScore:1,awayScore:1,winnerSide:'away'},'away'],
 [{...m,homeScore:1,awayScore:1,winnerSide:'home',pso:'4:5'},'away']
];
for (const [match, expected] of cases) assert.equal(winner(match),expected,JSON.stringify(match));
const synthetic = {rounds:[{labelEn:'Feeder',matches:[{...m,id:'a',winnerSide:'away'}]},{labelEn:'Intermediate',matches:[{home:'C',away:'A / B winner',awayWinnerOf:'a',id:'b',winnerSide:'away'}]},{labelEn:'Final',matches:[{home:'D',away:'C / B winner',awayWinnerOf:'b'}]}]};
const out = resolve(synthetic);
assert.equal(out.rounds.find(r=>r.labelEn==='Intermediate').matches[0].away,'B');
assert.equal(out.rounds.find(r=>r.labelEn==='Final').matches[0].away,'B');
assert.equal(synthetic.rounds.find(r=>r.labelEn==='Intermediate').matches[0].away,'A / B winner');
assert.equal(out.rounds.find(r=>r.labelEn==='Feeder').matches[0].homeScore,undefined);
assert.equal(out.rounds.find(r=>r.labelEn==='Feeder').matches[0].awayScore,undefined);
const fa = getCups().find(c=>c.id==='faCup2627');
const po1 = fa.rounds.flatMap(r=>r.matches).find(m=>m.id==='north-playoff-1');
assert.equal(winner(po1),'away');
assert.equal(po1.away,'Chandamale FC');
assert.equal(po1.homeScore,0);
assert.equal(po1.awayScore,3);
assert.equal(po1.pso,undefined);
const po2 = fa.rounds.find(r=>r.labelEn==='Play-off Second Round').matches;
for (const [i,date,venue] of [[0,'2026-12-07','Rumphi'],[1,'2026-12-06','Masamba Asiyana'],[2,'2026-12-06','Chisumbu']]) {
 assert.equal(po2[i].date,date); assert.equal(po2[i].time,'15:00'); assert.equal(po2[i].venueEn,venue);
 assert.equal(winner(po2[i]),['home','away','home'][i]);
}
assert.equal(po2[2].away,'Chandamale FC');
assert.equal(po2[0].homeScore,2); assert.equal(po2[0].awayScore,1); assert.equal(po2[0].pso,undefined);
assert.equal(po2[1].homeScore,3); assert.equal(po2[1].awayScore,3); assert.equal(po2[1].pso,'2:4');
assert.equal(po2[2].homeScore,0); assert.equal(po2[2].awayScore,0); assert.equal(po2[2].pso,'5:3');
const regional = fa.rounds.find(r=>r.labelEn==='First Round – Regional').matches;
assert.equal(regional.find(m=>m.awayWinnerOf==='north-playoff-2-brazil').away,'Blue Spot FC');
assert.equal(regional.find(m=>m.awayWinnerOf==='north-playoff-2-karonga').away,'Karonga Pirates FC');
assert.equal(regional.find(m=>m.awayWinnerOf==='north-playoff-2-santos').away,'Santos FC');
assert.equal(regional.length,8);
assert.deepEqual(Array.from(regional,m=>m.date),['2026-12-12','2026-12-19','2026-12-20','2026-12-13','2026-12-12','2026-12-19','2026-12-13','2026-12-19']);
assert.ok(regional.every(m=>m.id&&m.time==='15:00'&&m.venueEn));
const quarters=fa.rounds.find(r=>r.labelEn==='Second Round – Regional').matches;
assert.equal(quarters.length,4);
assert.deepEqual(Array.from(quarters,m=>[m.homeWinnerOf,m.awayWinnerOf]),[[1,8],[2,7],[3,6],[4,5]].map(pair=>pair.map(i=>'north-r1-'+i)));
assert.deepEqual(Array.from(quarters,m=>m.date),['2026-12-26','2026-12-27','2026-12-26','2026-12-28']);
assert.deepEqual(Array.from(quarters,m=>[m.home,m.away]),[
 ['Embangweni United FC','Chikaya Rangers FC'],
 ['Mzuzu City Hammers FC','Jenda United FC'],
 ['Songwe Border United FC','Chibavi Real Stars FC'],
 ['Chizumulu United FC','Karonga Pirates FC']
]);
const snapshot=JSON.parse(readFileSync('automation/cup-sync/cup-snapshot.json','utf8'));
for(const [key,date,label] of [
 ['scheduleKo','12/30 17:30 KST','32강 대진 추첨'],
 ['scheduleEn','30 Dec 17:30 KST','Round of 32 draw']
]){
 const schedule=fa[key];
 assert.equal(schedule[2][2].end,quarters[3].date);
 assert.equal(schedule[3][0],date);
 assert.equal(schedule[3][1],label);
 assert.equal(schedule[3][2].end,'2026-12-30');
 assert.deepEqual(snapshot[key][3],structuredClone(schedule[3]));
}
assert.deepEqual(Array.from(quarters,m=>[m.venueEn,m.venueKo]),[0,0,1,1].map(i=>i?['Rumphi Stadium','룸피 스타디움']:['Mzuzu Stadium','음주주 스타디움']));
assert.equal(quarters[3].venueType,'neutral');
assert.deepEqual(Array.from(quarters,m=>m.time),['15:00','15:00','15:00','12:00']);
assert.ok(quarters.every(m=>!m.postponed));
assert.deepEqual([quarters[0],quarters[2]].map(m=>[m.homeScore,m.awayScore,winner(m)]),[[4,0,'home'],[4,1,'home']]);
for(const match of [quarters[1],quarters[3]]){
 if(match.homeScore==null&&match.awayScore==null) assert.equal(winner(match),match.winnerSide||'');
 else {
  assert.ok([match.homeScore,match.awayScore].every(n=>Number.isInteger(n)&&n>=0));
  assert.ok(winner(match),'A posted regional result must resolve a winner');
 }
}
const snapshotFixture=snapshot.rounds.flatMap(r=>r.matches).find(m=>m.id==='north-r2-4');
assert.equal(snapshotFixture.date,quarters[3].date);
assert.equal(snapshotFixture.time,quarters[3].time);
assert.equal(new Date(quarters[3].date+'T'+quarters[3].time+':00+02:00').toISOString(),'2026-12-28T10:00:00.000Z');
const withResult=structuredClone(fa);
Object.assign(withResult.rounds.find(r=>r.labelEn==='First Round – Regional').matches[3],{homeScore:1,awayScore:0});
assert.equal(resolve(withResult).rounds.find(r=>r.labelEn==='Second Round – Regional').matches[3].home,'Chizumulu United FC');
assert.equal(getCups().find(c=>c.id==='mmbelwaCup').id,'mmbelwaCup');
console.log('Cup winner-only and official playoff fixture tests passed');

const {planResults}=await import('../automation/cup-sync/plan-results.mjs');
const {planSchedule}=await import('../automation/cup-sync/plan-schedule.mjs');
const fixtureItem=(extra={})=>({rawUpdateId:'synthetic-fa',latestObservation:{text:'Presidential FA Cup Northern Region'},structured:{competition:{code:'presidential_fa_cup'},matches:[{homeTeam:po1.home,awayTeam:po1.away,roundText:'Play-off 1',dateText:po1.date,status:'finished',homeScore:0,awayScore:2,...extra}]}});
// Keep the original score-unknown regression using an isolated historical fixture.
const historical=structuredClone(fa);
const historicalPo1=historical.rounds.flatMap(r=>r.matches).find(m=>m.id==='north-playoff-1');
delete historicalPo1.homeScore;delete historicalPo1.awayScore;
assert.equal(winner(historicalPo1),'away');
assert.equal(winner(po1),'away');
const scoreEnrich=planResults([fixtureItem()],historical);
assert.equal(scoreEnrich.proposals.length,1);
assert.equal(scoreEnrich.proposals[0].changes.awayScore,2);
assert.equal(scoreEnrich.proposals[0].winner,po1.away);
const conflict=planResults([fixtureItem({homeScore:2,awayScore:0})],historical);
assert.equal(conflict.proposals.length,0);
assert.ok(conflict.held.some(x=>x.reason==='stored_winner_conflict'));
const missing=planResults([fixtureItem({homeScore:null,awayScore:null,winnerSide:'away'})],historical);
assert.equal(missing.proposals.length,0);
assert.ok(missing.held.some(x=>x.reason==='invalid_score'));
const reschedule=planSchedule([fixtureItem({status:'scheduled',dateText:'2026-12-07',homeScore:null,awayScore:null})],historical);
assert.equal(reschedule.proposals.length,0);
assert.ok(reschedule.held.some(x=>x.reason==='fixture_already_completed'));
console.log('FA Cup stored winner protection and later score enrichment tests passed');

const app=readFileSync('app.js','utf8');

// FA bracket uses the same compact, final-only penalty markup as Mmbelwa.
const appSlice=(from,to)=>{const a=app.indexOf(from),b=app.indexOf(to,a);assert.ok(a>=0&&b>a);return app.slice(a,b);};
// The main card and cup bar share the same completed-tie check with the bracket.
const awaitingFaDraw=vm.runInNewContext(
 appSlice('  function chitekoConfirmedCupSide(', '  function classifyChitekoCupMatches(')+
 appSlice('  function cupRegionalQualifierName(', '  function cupKstLabel(')+
 appSlice('  function isMyTeamName(', '  // roundKey가')+
 appSlice('  function nmcStageIdx(', '  function nmcKst(')+
 appSlice('  function nmcAwaitingFaDraw(', '  function nmcCupInfo(')+'\nnmcAwaitingFaDraw',
 {cupWinnerSide:winner}
);
const northFinal={id:'north-r2-4',home:'Chizumulu United FC',away:'Karonga Pirates FC'};
const waiting=(result,extra=[],cup=fa)=>awaitingFaDraw(cup,[{r:{labelKo:'지역 2라운드'},m:{...northFinal,...result}},...extra]);
assert.equal(waiting({homeScore:1,awayScore:0}),true);
assert.equal(waiting({winnerSide:'home'}),true);
for(const state of [{},{homeScore:0,awayScore:1},{homeScore:1,awayScore:1},{homeScore:1,awayScore:0,live:true},
 {winnerSide:'home',cancelled:true},{winnerSide:'home',postponed:true}])assert.equal(waiting(state),false);
for(const result of [{},{homeScore:2,awayScore:0}])assert.equal(waiting({winnerSide:'home'},[{r:{labelKo:'32강'},m:{home:northFinal.home,away:'Opponent',...result}}]),false);
assert.equal(waiting({winnerSide:'home'},[],{id:'mmbelwaCup'}),false);
for(const isKorean of [true,false]){
 const bracket=vm.runInNewContext(
  appSlice('  function cupEsc(s)', '  // ── 원화로 보기 토글')+
  appSlice('  function cupRegionalDrawHtml(', '  function setCupRegionalView(')+
  '\n({render:cupRegionalDrawHtml,penalty:cupPenaltyScoreHtml})',
  {isKorean,cupWinnerSide:winner,cupBracketScore:(m,s)=>m[s+'Score'],cupBracketTeamHtml:()=>'<div class="cup-br-team"></div>',cupKstLabel:()=> '22:00 KST'}
 );
 const renderNote=(rows,c=fa)=>vm.runInNewContext(
  appSlice('  function cupEsc(s)', '  // Final shootout only:')+
  appSlice('  function chitekoConfirmedCupSide(', '  function classifyChitekoCupMatches(')+
  appSlice('  function cupRegionalQualifierName(', '  function cupKstLabel(')+
  appSlice('    const regionalDates =', '    // 본선 대진표(32강~결승)')+'\nregionalBracketHtml',
  {ko:isKorean,c,schedRows:rows,cupWinnerSide:winner}
 );
 const schedule=isKorean?fa.scheduleKo:fa.scheduleEn;
 assert.ok(renderNote(schedule).includes(isKorean?'11/28 – 12/28':'28 Nov – 28 Dec'));
 const moved=structuredClone(schedule);
 moved[2][0]='<new dates>';
 assert.ok(renderNote(moved).includes('&lt;new dates&gt;'));
 assert.doesNotMatch(renderNote([]),/undefined|12\/28|28 Dec/);
 // Verify the real draw and replay other result states without changing the registered scores.
 const slots=c=>Array.from(renderNote(schedule,c).matchAll(/class="cup-rqb-slot"><span>([^<]+)<\/span><b>([^<]+)<\/b>/g),([,label,name],i)=>{
  assert.equal(label,(isKorean?'진출 ':'Slot ')+(i+1));
  return name;
 });
 const tbd=isKorean?'미정':'TBD';
 const team=(i,side)=>quarters[i][side+(isKorean?'Ko':'')];
 const actual=slots(fa);
 assert.equal(actual.length,4);
 assert.equal(actual[0],isKorean?'엠방웨니 유나이티드 FC':'Embangweni United FC');
 assert.equal(actual[2],isKorean?'송웨 보더 유나이티드 FC':'Songwe Border United FC');
 for(const i of [1,3]) assert.equal(actual[i],winner(quarters[i])?team(i,winner(quarters[i])):tbd);
 const play=(matches)=>slots({...fa,rounds:[{labelKo:'지역 2라운드',matches}]});
 const fixtures=Array.from(quarters,({id,home,homeKo,away,awayKo})=>({id,home,homeKo,away,awayKo}));
 assert.deepEqual(play(fixtures),[tbd,tbd,tbd,tbd]);
 const [one,two,three,four]=fixtures;
 assert.deepEqual(play([quarters[2],quarters[0]]),[actual[0],tbd,actual[2],tbd]);
 assert.deepEqual(play([{...four,winnerSide:'home'},{...two,homeScore:1,awayScore:1,pso:'3:4'},
  {...one,homeScore:0,awayScore:3,forfeit:true},quarters[2]]),[team(0,'away'),team(1,'away'),actual[2],team(3,'home')]);
 assert.deepEqual(play([{...quarters[0],postponed:true},{...two,homeScore:1,awayScore:1},
  {...quarters[2],status:'live'},{...four,cancelled:true,winnerSide:'home'}]),[tbd,tbd,tbd,tbd]);
 assert.deepEqual(play([{...one,home:'A / B winner',homeScore:2,awayScore:0},
  {...two,homeScore:1,winnerSide:'home'},{...three,away:'A & B',awayKo:undefined,winnerSide:'away'}]),[tbd,tbd,'A &amp; B',tbd]);
 assert.deepEqual(slots(getCups().find(c=>c.id==='mmbelwaCup')),[]);
 const html=bracket.render(fa,new Map());
 assert.equal((html.match(/class="cup-br-match cup-rd-box"/g)||[]).length,16);
 assert.equal((html.match(/class="cup-rd-l"/g)||[]).length,20);
 assert.ok(!html.includes('cup-rd-box is-empty'));
 assert.ok(html.includes(isKorean?'룸피 스타디움':'Rumphi Stadium'));
 assert.ok(html.includes(isKorean?'음주주 스타디움':'Mzuzu Stadium'));
 const unknownVenue=structuredClone(fa);
 const pending=unknownVenue.rounds.find(r=>r.labelEn==='Second Round – Regional').matches.at(-1);
 delete pending.venueKo;
 delete pending.venueEn;
 assert.ok(bracket.render(unknownVenue,new Map()).includes(isKorean?'장소 미정':'Venue TBD'));
 const postponed=structuredClone(fa);
 postponed.rounds.find(r=>r.labelEn==='Second Round – Regional').matches.at(-1).postponed=true;
 assert.ok(bracket.render(postponed,new Map()).includes(isKorean?'연기':'Postponed'));
 const compact=(h,a)=>bracket.penalty({homeScore:0,awayScore:0,pso:h+':'+a},isKorean);
 assert.ok(html.includes(compact(5,3)),'Missing Karonga penalty result');
 assert.ok(html.includes(compact(2,4)),'Missing Blue Spot penalty result');
 assert.ok(html.includes(compact(5,6)),'Missing Jenda penalty result');
 // New verified shootouts should not break a hard-coded count, but must render once each.
 const expected=new Map();
 for(const {matches} of fa.rounds.filter(r=>!fa.bracket.some(b=>b.labelEn===r.labelEn)))for(const m of matches){
  if(m.forfeit||m.postponed||m.cancelled||m.canceled||!Number.isSafeInteger(m.homeScore)||
    m.homeScore<0||m.homeScore!==m.awayScore)continue;
  const score=typeof m.pso==='string'&&m.pso.match(/^(\d+)\s*:\s*(\d+)$/);
  if(!score)continue;
  const [h,a]=score.slice(1).map(Number);
  if(!Number.isSafeInteger(h)||!Number.isSafeInteger(a)||h===a||
    (m.winnerSide&&m.winnerSide!==(h>a?'home':'away')))continue;
  const mark=compact(h,a);
  assert.ok(mark,'Valid shootout has no compact markup');
  expected.set(mark,(expected.get(mark)??0)+1);
 }
 for(const [mark,count] of expected)assert.equal(html.split(mark).length-1,count);
 assert.equal((html.match(/class="cup-pk-score"/g)||[]).length,
  [...expected.values()].reduce((sum,count)=>sum+count,0),'Unexpected penalty markup on pending or normal FA fixture');
 const noVenue=structuredClone(fa);
 const k=noVenue.rounds.flatMap(r=>r.matches).find(m=>m.id==='north-playoff-2-karonga');
 delete k.date;delete k.time;delete k.venueKo;delete k.venueEn;
 assert.ok(bracket.render(noVenue,new Map()).includes(compact(5,3)),'Penalty must remain visible without schedule metadata');
}
console.log('FA regional qualifiers and compact penalty scores passed in both locales');

const helper=app.slice(app.indexOf('  function mmbelwaDisplayKickoff('),app.indexOf('  function getSelectedCup() {'));
const known={nameEn:'Maganga Ground',nameKo:'마강가 그라운드'};
const mine='Chizumulu United FC';
const base={home:'Chintheche United FC',away:mine,date:'2026-12-06',venueEn:'Maganga Ground'};
const originals=[base,{...base,time:'14:30'},{...base,home:'A FC',away:'B FC'},{...base,homeScore:1,awayScore:0},{...base,postponed:true,time:'15:00'},{...base,date:undefined},{...base,venueEn:'Unregistered Ground'},{...base,venueKo:'공식 표기'},{...base,venueEn:' MAGANGA  GROUND '},{...base,venueEn:'Old Ground'},{...base,winnerSide:'away'}];
const display=vm.runInNewContext(helper+'\ngetDisplayCups()',{
 leagueData:[{venue:known,venueHistory:[{venue:{nameEn:'Old Ground',nameKo:'옛 그라운드'}}]}],
 getCups:()=>['faCup2627','mmbelwaCup'].map(id=>({id,rounds:[{labelEn:'Round 1',matches:originals}]})),
 isMyTeamName:name=>name===mine,cupWinnerSide:winner
});
for(const cup of display){
 const m=cup.rounds.find(r=>r.labelEn==='Round 1').matches;
 assert.equal(m[0].venueKo,'마강가 그라운드');assert.equal(m[0].time,'15:00');
 assert.equal(m[1].time,'14:30');
 assert.equal(m[2].time,cup.id==='mmbelwaCup'?'15:00':undefined);
 for(const i of [3,4,5,10])assert.equal(m[i].time,undefined);
 assert.equal(m[4].date,undefined);assert.equal(originals[4].date,base.date);assert.equal(originals[4].time,'15:00');
 assert.equal(m[6].venueKo,'Unregistered Ground');assert.equal(m[7].venueKo,'공식 표기');
 assert.equal(m[8].venueKo,'마강가 그라운드');assert.equal(m[9].venueKo,'옛 그라운드');
 assert.equal(m[0].venueEn,'Maganga Ground');assert.equal(base.time,undefined);assert.equal(base.venueKo,undefined);
}
console.log('Cup display-only localization, time defaults, confirmed values and source preservation passed');


 // Total 10-10 tracker adds recorded cup contributions without changing league-only pace.
 const trackerStart=app.indexOf('  const CLUB_SEASON_GAMES = 28;');
 const trackerEnd=app.indexOf('  // ===== 선수 기록',trackerStart);
 assert.ok(trackerStart>=0&&trackerEnd>trackerStart);
 for(const isKorean of [true,false]){
  const tracker=vm.runInNewContext(app.slice(trackerStart,trackerEnd)+'\nrenderClubTrackerCard',{
   isKorean, matchLineups:{a:{}}, squadData:[{number:7,nameKo:'현재 선수',nameEn:'Current Player'}],
   formerSquadData:[{number:7,nameKo:'이전 선수',nameEn:'Former Player'}],
   squadPlayerStats:{7:{goals:9,assists:8},F7:{goals:1,assists:1}},
   squadPlayerStatsCup:{7:{goals:1,assists:2},F7:{goals:2,assists:2}},
   escapeHtml:String,svgIcon:()=>'', 
  });
  const leagueHtml=tracker(),totalHtml=tracker('total');
  assert.ok(leagueHtml.includes('ti-club-pace'));
  assert.ok(!leagueHtml.includes('data-player-comp="total"'));
  assert.ok(!leagueHtml.includes('data-player-number="F7"'));
  assert.ok(totalHtml.includes('data-player-number="7" data-player-comp="total"'));
  assert.ok(totalHtml.includes('data-player-number="F7" data-player-comp="total"'));
  assert.ok(totalHtml.includes(isKorean?'10-10 클럽 달성!':'10-10 club reached!'));
  assert.ok(!totalHtml.includes('ti-club-pace'));
  assert.ok(totalHtml.includes(isKorean?'리그 + FA컵 + 음벨와컵':'League + FA Cup + Mmbelwa Cup'));
 }
 assert.ok(app.includes("if (scope === 'total') ctx.extraSections = { scoring: renderClubTrackerCard('total') };"));
 console.log('Total 10-10 club tracker: combined goals/assists, former player keys, both locales, league pace retained');

// A team's competition entry determines its label. Never substitute seed or draw order for league position.
for (const isKorean of [true, false]) {
 const {label, records} = vm.runInNewContext(
  appSlice('  function mmbelwaRankIndex(', '  function mmbelwaRankText(') +
  appSlice('  function cupEntrantIndex(', '  let cupRegionalView =') +
  appSlice('  function chitekoConfirmedCupSide(', '  function classifyChitekoCupMatches(') +
  appSlice('  function nmsCupRankText(', '  function nmsRankTypographyHtml(') + '\n({label:nmsCupRankText,records:faLeagueRecords()})',
  { isKorean, getCups, mmbelwaLeagueRanks: () => new Map() });
 const district = isKorean ? '지역컵 팀' : 'Dist. Cup';
 for (const id of ['faCup2627', 'mmbelwaCup']) {
  assert.equal(label(id, mine, 2), isKorean ? '3부 2위' : 'T3 #2');
  assert.equal(label(id, 'TBD'), '');
 }
 const rank = records['Dedza Dynamos FC'][0];
 assert.ok(Number.isInteger(rank) && rank > 0);
 assert.equal(label('faCup2627', 'Dedza Dynamos FC'), isKorean ? '1부 '+rank+'위' : 'T1 #'+rank);
 assert.equal(label('faCup2627', 'Blue Spot FC'), district);
 assert.equal(label('mmbelwaCup', 'Blue Spot FC'), isKorean ? '4부 5위' : 'T4 #5');
 assert.equal(label('mmbelwaCup', 'District representative'), district);
}

// National draw · FAM 29 Dec. Exercise every official match number in both locales.
const faNational = vm.runInContext('resolveFaNationalDraw',ctx);
assert.deepEqual(structuredClone(fa.nationalSeeds), snapshot.nationalSeeds);
assert.deepEqual(structuredClone(fa.easternPlayoff), snapshot.easternPlayoff);
assert.deepEqual(fa.nationalSeeds.map(s=>s.team).join('|'),
 'Nyasa Big Bullets FC|Silver Strikers FC|Mighty Wanderers FC|Blue Eagles FC|Ekhaya FC|Mitundu Baptist FC|Chitipa United FC|Masters FC');
for(const ko of [true,false]){
 const api=vm.runInNewContext(
  appSlice('  function cupMyVenueType(', '  function upcomingHaInfo(')+
  appSlice('  function chitekoConfirmedCupSide(', '  function classifyChitekoCupMatches(')+
  appSlice('  function cupRegionalQualifierName(', '  function cupKstLabel(')+
  appSlice('  function cupEntrantIndex(', '  let cupRegionalView =')+
  appSlice('  function cupBracketTeamTiers(', '  function setCupTab(')+
  appSlice('  function faClubBase(', '  function cupClubRecord(')+
  appSlice('  function cupBracketScore(', '  function cupBracketTeamHtml(')+
  appSlice('  function cupMatchCenterPath(', '  function matchCenterRoute(')+
  appSlice('  function cupPenaltyScoreHtml(', '  // ── 원화로 보기 토글')+
  '\n({field:c=>faNationalField(c,cupBracketTeamTiers(c)),path:f=>faPathHtml(f,isKorean),draw:faDrawMatches,compare:f=>faLeagueComparison(f,isKorean),venue:cupMyVenueType,bracket:cupBracketHtml,special:(c,f)=>faRound32Html(c,f,isKorean),notes:(c,f)=>faDrawNotesHtml(c,f,isKorean,JSON.stringify)})',
  {isKorean:ko, cupWinnerSide:winner, isMyTeamName:n=>n===mine, cupEsc:String, getCups, URLSearchParams, location:{search:''},
   cupLogoSrc:n=>n+'.png',cupBracketTeamHtml:(_t,n,_k,_s,_w,_r,_b,label)=>label||n||'TBD',cupDivisionTwoTeams:c=>c.divisionTwo});
 const f=api.field(fa);
 assert.equal(f.clubs.length+f.pending,32);
 assert.equal(f.clubs.filter(t=>t.seed).length,8);
 assert.equal(f.mine.seed,undefined);
 // Actual national draw. Validate hosts and feeders independently of kickoff dates and results.
 const ties=f.draw.first;
 assert.equal(f.drawn,true);
 assert.equal(f.odds,null);
 assert.equal(ties.length,16);
 assert.ok(ties.every((m,i)=>m?.matchNo===i+1 && m.faHostKnown && m.home && m.away));
 assert.equal(new Set(ties.flatMap(m=>[m.home,m.away])).size,32);
 assert.deepEqual([ties[9].home,ties[9].away],[mine,'Dedza Dynamos FC']);
 assert.deepEqual([ties[6].home,ties[6].away],['Nyasa Big Bullets FC','Mzuzu City Hammers FC']);
 // FAM fixture sheet. Verify number, connector order and home advantage for every match.
 const pairs=[[9,8],[10,7],[11,6],[12,5],[13,4],[14,3],[15,2],[16,1]];
 assert.deepEqual(structuredClone(f.draw.last16.map(m=>[m.matchNo,m.feeders.home,m.feeders.away,m.faHostKnown])),
  pairs.map(([h,a],i)=>[i+1,h,a,true]));
 assert.deepEqual(structuredClone(f.draw.last16[1].feeders),{home:10,away:7});
 if(f.pending===1)assert.equal(ties[5].home,'Ntaja Rangers / Namikango Mission winner');
 assert.equal(ties[5].away,'Chitipa United FC');
 const published=api.bracket(fa,new Map(),f);
 assert.equal((published.match(/class="fa-match-no"/g)||[]).length,24);
 assert.doesNotMatch(published,/fa-preview|cup-fa-odds/);
 assert.match(api.path(f),ko?/10번 경기 · 고셴 시티 데자 다이너모스 · 홈/:/Match 10 · Goshen City Dedza Dynamos · Home/);
 assert.match(api.path(f),ko?/FCB 냐샤 빅 불리츠/:/FCB Nyasa Big Bullets/);
 assert.deepEqual(structuredClone(f.draw.last16[6].feeders),{home:15,away:2});
 assert.match(api.path(f),ko?/2번 경기 · 진출 시 홈/:/Match 2 · If through · Home/);
 const headings=[...published.matchAll(/class="fa-match-no"><b>([^<]+)<\/b>/g)].map(m=>m[1]);
 assert.deepEqual(headings,[...pairs.flat(),1,2,3,4,5,6,7,8].map(n=>ko?n+'번 경기':'Match '+n));
 // Sparse, out-of-order published fixtures must override only their own numbered slot.
 const updated=api.draw({...fa,rounds:[...fa.rounds,{labelKo:'16강',labelEn:'Round of 16',matches:[
  {matchNo:7,home:ties[14].home,away:ties[1].away},
  {matchNo:2,home:mine,away:ties[6].away}
 ]}]});
 assert.equal(updated.last16[1].home,mine);
 assert.equal(updated.last16[1].away,ties[6].away);
 assert.equal(updated.last16[6].home,ties[14].home);
 assert.equal(updated.last16[6].away,ties[1].away);
 assert.equal(updated.last16[0].home,'Winner of match 9');
 assert.equal(updated.last16[7].away,'Winner of match 1');
 const top = new Set(f.clubs.filter(t=>t.tier===1).map(t=>t.en));
 assert.equal(ties.filter(m=>top.has(m.home)&&top.has(m.away)).map(m=>m.matchNo).join(','),'2,15');
 for(const [id,entry] of Object.entries(fa.drawNames)){
   const side = ties.find(m=>m.home===id||m.away===id);
   assert.ok(side,id);
   const label = ko ? entry.ko || side[side.home===id?'homeKo':'awayKo'] : entry.en;
   assert.ok(published.includes(label),label);
 }
 const special=api.special(fa,f);
 assert.deepEqual([...special.matchAll(/data-r16="(\d+)"/g)].map(x=>Number(x[1])),[2,1,3,4,5,6,7,8]);
 assert.deepEqual([...special.matchAll(/data-r32-game="(\d+)"/g)].map(x=>Number(x[1])),[10,7,9,8,...pairs.slice(2).flat()]);
 assert.match(special,/href="#\/cup\/faCup2627\/match\/fa-r32-10"/);
 if (f.pending===1) assert.doesNotMatch(special,/href="#\/cup\/faCup2627\/match\/fa-r32-6"/);
 assert.match(special,ko?/데자 전력 분석/:/Dedza scouting report/);
 assert.equal(api.special({id:'mmbelwaCup'},f),'');
 const played=structuredClone(fa);
 Object.assign(played.rounds.flatMap(r=>r.matches).find(m=>m.id==='fa-r32-10'),{homeScore:1,awayScore:1,pso:'4:5'});
 const updatedSpecial=api.special(played,api.field(played));
 assert.match(updatedSpecial,ko?/<strong>고셴 시티 데자 다이너모스 /:/<strong>Goshen City Dedza Dynamos /);
 assert.match(updatedSpecial,/cup-pk-score/);
 assert.doesNotMatch(updatedSpecial,/데자를 꺾으면|If Chizumulu beat Dedza/);
 const notes=api.notes(fa,f);
 assert.match(notes,ko?/16강도 홈/:/second home tie/);
 assert.match(notes,ko?/16강 2번 경기/:/match 2 of the round of 16/);
 assert.match(notes,ko?/16강 7번 경기/:/match 7 of the round of 16/);
 assert.match(notes,ko?/수도 더비/:/capital derby/);
 assert.match(notes,ko?/2부 선두 송웨/:/Second-tier leaders Songwe/);
 assert.match(notes,/2024/);
 assert.ok(notes.includes('https://fam.mw/'));
 assert.equal(api.notes(fa,null),'');
 const mock=matches=>faNational({...fa,rounds:[...fa.rounds.filter(r=>!fa.bracket.some(b=>b.labelKo===r.labelKo)),{labelKo:'32강',matches}]});
 const empty=mock([]);
 const undrawn=api.field(empty);
 assert.equal(api.notes(empty,undrawn),'');
 assert.equal(api.special(empty,undrawn),'');
 if (undrawn.pending===1) {
  assert.equal(undrawn.odds.first,'56.52%');
  assert.equal(undrawn.odds.seed,'33.33%');
  assert.equal(undrawn.odds.other,'23.19%');
  assert.equal(undrawn.candidates.map(t=>t.tier).join(','),'3,3');
  assert.match(api.compare(undrawn).pending,ko?/나미캉고 미션/:/Namikango Mission/);
  assert.match(api.path(undrawn),ko?/포트 2/:/Pot 2/);
  assert.ok(Math.abs(undrawn.odds.perSeed*8+undrawn.odds.perOther*23-1)<1e-10);
 }
 const before=JSON.stringify(empty);
 const markup=api.bracket(empty,new Map(),api.field(empty));
 const grid=markup.split('<div class="fa-preview-grid">')[1].split('</section>')[0];
 assert.equal((grid.match(/fa-preview-tie/g)||[]).length,24);
 assert.equal((grid.match(/fa-preview-pot/g)||[]).length,24);
 assert.equal((grid.match(/fa-preview-winner/g)||[]).length,16);
 assert.equal([...grid.matchAll(/<img src="([^"]+)\.png"/g)].map(m=>m[1]).join('|'),fa.nationalSeeds.map(s=>s.team).join('|'));
 assert.doesNotMatch(grid,/fa-match-no|is-mine|Chizumulu|치주물루/);
 assert.equal(JSON.stringify(empty),before,'illustrations must not modify fixtures');
 for(let n=1;n<=16;n++){
  const data=mock([{matchNo:17-n,home:'Blue Eagles',away:'Silver FC'},{matchNo:n,home:mine,away:'Ntaja United'}]);
  const preview=api.field(data);
  assert.equal(preview.odds,null);
  const match=preview.draw.first[n-1], other=preview.draw.first[16-n];
  assert.equal(match.faHostKnown,true);
  assert.equal(other.faHostKnown,false);
  assert.equal(api.venue(true,match,true),'home');
  assert.equal(api.venue(true,other,false),'unknown');
  assert.ok(api.path(preview).includes(ko?(n>8?'진출 시 홈':'진출 시 원정'):(n>8?'If through · Home':'If through · Away')));
  const liveBracket=api.bracket(data,new Map(),preview);
  assert.ok(liveBracket.includes('fa-redraw'));
  assert.doesNotMatch(liveBracket,/fa-preview/);
  Object.assign(match,{homeScore:1,awayScore:1,pso:'5:4'});
  Object.assign(other,{homeScore:2,awayScore:0,status:'live'});
  const r=api.draw(data).last16[pairs.findIndex(pair=>pair.includes(n))];
  assert.equal(r[n>8?'home':'away'],mine);
  assert.match(r[n>8?'away':'home'],/Winner of match/);
  assert.equal(data.rounds.some(r=>r.labelKo==='16강'),false);
 }
 const seed=mock([{matchNo:8,home:'FCB Nyasa Big Bullets',away:mine,haConfirmed:true}]).rounds.at(-1).matches[0];
 assert.equal(api.venue(true,seed,false),'away');
 assert.equal(api.venue(true,{...seed,venueType:'neutral'},false),'neutral');
 const partial=mock([{matchNo:7,home:mine,away:'Ntaja Rangers / Namikango Mission winner'}]);
 assert.equal(api.field(partial).drawn,true);
 assert.ok(api.path(api.field(partial)).includes(ko?'나미캉고 미션':'Namikango Mission'));
 const resolved=faNational({...partial,confirmedQualifiers:partial.confirmedQualifiers.concat(fa.easternPlayoff[1])});
 assert.equal(resolved.rounds.at(-1).matches[0].away,'Namikango Mission');
 assert.equal(api.field(resolved).candidates.length,0);
}
console.log('FA national draw, hosts, advancement, placeholder and news separation passed');

// Pre-tournament forecast. Exercise the site's actual model and recorded draw.
// Replay the unresolved eastern slot after either qualifier becomes official.
{
  const site = vm.createContext({window:{}});
  vm.runInContext(data,site);
  vm.runInContext(readFileSync('fa-title-20261231.js','utf8'),site);
  const {create,keys,preset} = site.window.utdFaTitle32;
  const draw = {
    first:structuredClone(fa.rounds.find(r=>r.labelEn==='Round of 32').matches).sort((a,b)=>a.matchNo-b.matchNo),
    last16:Array.from({length:8},(_,i)=>({feeders:{home:9+i,away:8-i}}))
  };
  const eastern = structuredClone(fa.easternPlayoff);
  draw.first[5].home = eastern.map(t=>t.en).join(' / ')+' winner';
  const original = JSON.stringify(draw);
  const {calculate} = create(draw,eastern);
  const own = keys.indexOf('Chizumulu United FC');
  function close(a,b) { assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b); }
  const verify = rows => {
    rows.forEach((row,r)=>{
      close(row.reduce((a,b)=>a+b,0),16>>r);
      assert.ok(row.every((p,i)=>p>=0 && p<=1 && (!r || p<=rows[r-1][i]+1e-12)));
    });
    return rows;
  };
  for (const [mode,expected] of [
    ['home',[.49693571076,.136167121,.037361838,.009527505,.0016892587]],
    ['early',[.49693571076,.136167121,.029324058,.005667952,.000989562]],
    ['neutral',[.25312301131,.033163089,.006735016,.001213769,.000194521]]
  ]) {
    const settings=preset(mode), result=verify(calculate(settings));
    expected.forEach((v,r)=>close(result[r][own],v));
    const resolved=eastern.map(team=>{
      const chosen=verify(calculate(settings,team.en));
      const copy=structuredClone(draw);
      copy.first[5].home=team.en;
      const actual=verify(create(copy,[]).calculate(settings));
      actual.forEach((row,r)=>row.forEach((v,i)=>close(v,chosen[r][i])));
      assert.equal(chosen[0].filter(p=>p>0).length,32);
      return chosen;
    });
    const p=.6265281222073725;
    result.forEach((row,r)=>row.forEach((v,i)=>close(v,p*resolved[0][r][i]+(1-p)*resolved[1][r][i])));
  }
  const custom=preset('home');
  custom[9]='neutral';
  close(verify(calculate(custom))[4][own],.00086045387);
  custom[17]='neutral';
  close(verify(calculate(custom))[4][own],.000354222);
  custom[9]='away';
  close(verify(calculate(custom))[0][own],.138738063);
  for(let i=0;i<27;i++){
    const choices=preset('home');
    choices[i]=i<24?'away':i===26?'random':'neutral';
    verify(calculate(choices));
  }
  assert.equal(JSON.stringify(draw),original);
  console.log('FA Cup title odds, presets, qualifier resolution and every venue slot passed');
}

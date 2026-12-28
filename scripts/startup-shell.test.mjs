import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('  function localizeEditorialShell(');
const end=html.indexOf('  (function(){',start);
const code=html.slice(start,end);
test('current shell and PC inbox exist once in source markup and are hydrated in place',()=>{
 assert.match(html,/<aside class="app-sidebar ue-ready" id="appSidebar">\s*<div class="utd-editorial-header" id="utdEditorialHeader" aria-busy="true" inert>/);
 assert.equal((html.match(/id="utdEditorialHeader"/g)||[]).length,1);
 assert.equal((html.match(/id="utdEditorialPcInbox"/g)||[]).length,1);
 assert.doesNotMatch(html,/header\.innerHTML=|sidebar\.prepend\(header\)|make\('div','utd-editorial-header'\)/);
 assert.match(html,/node\.removeAttribute\('inert'\);node\.removeAttribute\('aria-busy'\)/);
 assert.match(html,/<span class="side-week-badge-num" id="weekBadgeNum">—<\/span>/);
 assert.match(html,/<strong>—<\/strong><small>주차<\/small>/);
});
test('early localized shell preserves data-dependent week and count',()=>{
 const nodes=new Map();
 const node=s=>{if(!nodes.has(s))nodes.set(s,{textContent:'',setAttribute(k,v){this[k]=v}});return nodes.get(s)};
 const header={querySelector:node,querySelectorAll:()=>[],hasAttribute:()=>true};
 const pc={querySelector:node,setAttribute(){}};
 node('.ue-week strong').textContent='19';
 node('.ue-count').textContent='7';
 let archive=false;
 const context=vm.createContext({document:{body:{classList:{contains:key=>key==='season-archive'&&archive}}}});
 vm.runInContext(code,context);
 for(const [language,brand,news,toggle] of [['ko','치주물루 UTD','치테코 뉴스','EN'],['en','Chizumulu UTD','Chiteko News','KO'],['ny','Chizumulu UTD','Chiteko News','NY']]){
  context.localizeEditorialShell(header,pc,language);
  assert.equal(node('.ue-brand-name').textContent,brand);
  assert.equal(node('.ue-news span').textContent,news);
  assert.equal(node('.ue-language').textContent,toggle);
  assert.equal(node('.ue-week strong').textContent,'19');
  assert.equal(node('.ue-count').textContent,'7');
  assert.match(node('.ue-season span:first-child').textContent,/26\/27/);
  archive=true;
  context.localizeEditorialShell(header,pc,language);
  assert.equal(node('.ue-season span:first-child').textContent,(language==='ko'?'음벨와 노던 리전 풋볼 리그':"M'mbelwa Northern Region Football League")+' · 25/26');
  assert.equal(node('.ue-season-ended').textContent,language==='ko'?'시즌 종료':language==='ny'?'Nyengo yatha':'Season ended');
  archive=false;
 }
});
test('desktop home layout is selected before the app scripts without changing the router',()=>{
 const body=html.indexOf('<body>');
 const marker=html.indexOf("document.body.classList.add('utd-wide-home')",body);
 const shell=html.indexOf('<div class="app-shell">');
 assert.ok(marker>body&&marker<shell);
 assert.match(html,/const entering=firstSync\|\|!was;firstSync=false;/);
 assert.match(html,/if\(entering&&typeof renderCupHeroPanel/);
});

test('archive mobile navigation uses the common header and the same tab bar without duplicate destinations',()=>{
 for(const tab of ['main','weekly','clubs'])assert.equal((html.match(new RegExp('data-archive-tab="'+tab+'"','g'))||[]).length,1);
 assert.match(html,/body\.season-archive #mTabbar\{display:flex\}/);
 assert.match(html,/body\.season-archive #viewToggleFade\{display:none!important\}/);
 assert.match(html,/body\.season-archive #appSidebar\.ue-ready>\.utd-editorial-header>\.ue-strip\{grid-template-columns:minmax\(0,1fr\) minmax\(0,2fr\)\}/);
 assert.match(html,/body\.season-archive #appSidebar\.ue-ready \.ue-strip>:not\(\.ue-news,\.ue-season-ended\)\{display:none\}/);
 assert.match(html,/body:not\(\.season-archive\) #appSidebar\.ue-ready \.ue-season-ended\{display:none\}/);
 assert.match(html,/<span class="ue-season-ended">시즌 종료<\/span><button type="button" class="ue-news"/);
 assert.match(html,/q\('\.ue-news'\)\.onclick=\(\)=>openChitekoNews\(\)/);
});

test('season chooser reuses the full-width mobile sheet and identifies the current season',()=>{
 assert.match(html,/chooser\.classList\.add\('ue-mobile-sheet'\)/);
 assert.doesNotMatch(html,/chooser\.classList\.toggle\('ue-mobile-sheet',isLanguage\)/);
 assert.match(html,/const current=isLanguage\?lang\(\):\(document\.body\.classList\.contains\('season-archive'\)\?'25\/26':'26\/27'\)/);
 assert.match(html,/if\(code\)choice\.setAttribute\('aria-current',String\(current===code\)\)/);
 assert.match(html,/\.ue-mobile-sheet:is\(\[data-ue-sheet=language\],\[data-ue-sheet=season\]\) \.ue-dialog-list button\[aria-current=true\]::after/);
});

test('inbox uses stored CAT signatures, localizes both times, and preserves statuses',()=>{
 const fn=(code,a,b)=>code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)));
 const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 const ctx={lang:()=> 'ko',tr:(ko,en)=>ctx.lang()==='ko'?ko:en};
 vm.runInNewContext(fn(app,'function kickoffUTCMillis','function kstMidnightUTCMillis')+
  fn(html,'const localDate=value=>','const forecastKey=')+fn(html,'function inboxHighlights','function render()'),ctx);
 const sig=(day,time,postponed=false)=>JSON.stringify([day,time,postponed,false,null,null,null,null,null]);
 const fixture={mine:true,kind:'fixture',sig:sig('2026-12-28','12:30'),beforeSig:sig('2026-12-27','15:00')};
 assert.match(ctx.scheduledDetail(fixture),/12\.28 19:30 KST · 12:30 CAT/);
 assert.match(ctx.describeBefore(fixture),/12\.27 22:00 KST · 15:00 CAT/);
 assert.match(ctx.inboxKickoff('2026-12-31','18:30'),/01\.01 01:30 KST · (?:2026\.)?12\.31 18:30 CAT/);
 assert.doesNotMatch(ctx.inboxKickoff('2026-12-28',''),/KST|CAT/);
 assert.equal(ctx.scheduledDetail({...fixture,sig:sig('2026-12-28','15:00',true)},'연기'),'연기');
 ctx.lang=()=> 'en';
 assert.match(ctx.scheduledDetail(fixture),/12\.28 12:30 CAT · 19:30 KST/);
 const recent=[{...fixture,kind:'result',sig:sig('2026-12-20','15:00')}],rank=[{kind:'standings'}],next=[fixture,{kind:'news'}];
 const rows=[[{...fixture,read:true}],[{...fixture,sig:sig('2026-12-31','14:30')}],[{...fixture,kind:'result',sig:sig('2026-12-01','15:00')}],rank,next,recent];
 const before=JSON.stringify(rows);
 assert.deepEqual(Array.from(ctx.inboxHighlights(rows,Date.parse('2026-12-27T01:00Z'))),[next,recent,rank]);
 assert.equal(JSON.stringify(rows),before);
 assert.equal(ctx.inboxHighlights([rows[0]],Date.now()).size,0);
});

test('saved fixtures use stable paths, follow moved weeks and only offer confirmed future kickoffs',()=>{
 const data=readFileSync(new URL('../data.js',import.meta.url),'utf8');
 const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 const fan=readFileSync(new URL('../utd-fan.js',import.meta.url),'utf8');
 const src=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
 const ctx={location:{href:'https://chizumulu.github.io/UTD/?q=secret',search:''},isKorean:true,URL,URLSearchParams};
 const common=src('function kickoffUTCMillis','function kstMidnightUTCMillis')
  +src('function toICSDate','function foldICSLine')
  +src('function leagueFixturePath','function fixtureUrl')
  +src('function cupMatchCenterPath','function matchCenterRoute')
  +src('function chitekoConfirmedCupSide','\n  }')+'\n  }\n'
  +src('function buildRoundMatches','function isMyTeamName');
 vm.runInNewContext(data+'\n'+common+'\n'+
  'function allRoundKeysIncludingScheduled(){return [...new Set([...Object.keys(roundsData),...Object.keys(scheduledRounds)])]}\n'+
  fan.slice(fan.indexOf(' const key='),fan.indexOf(' function start()'))+'\nindexFixtures();globalThis.rows=matches;',ctx);
 assert.equal([...ctx.rows.values()].filter(m=>m.kind==='league').length,210);
 assert.ok([...ctx.rows.values()].every(m=>!m.movedToWeek));
 const cup=ctx.rows.get('cup/faCup2627/match/north-r2-4');
 assert.ok(cup);
 const future={...cup,homeEn:'Club One',awayEn:'Club Two',homeKo:'홈',awayKo:'원정',homeScore:null,awayScore:null,
  pso:null,forfeit:false,postponed:false,cancelled:false,canceled:false,winnerSide:'',pendingResult:false,kickoffDate:'2026-12-28',kickoffTime:'12:30'};
 const now=Date.parse('2026-12-27T08:00Z');
 const lines=ctx.calendarLines(future,now);
 assert.ok(lines.includes('DTSTART:20261228T103000Z')&&lines.includes('TRIGGER:-PT1H'));
 assert.ok(lines.includes('URL:https://chizumulu.github.io/UTD/#/'+future.path));
 assert.ok(!ctx.calendarLines(future,Date.parse('2026-12-28T10:00Z')).includes('TRIGGER:-PT1H'));
 for(const patch of [{postponed:true},{cancelled:true},{winnerSide:'home'},{forfeit:true},{kickoffTime:''},{homeScore:1,awayScore:0}])
  assert.equal(ctx.calendarLines({...future,...patch},now),null);
 assert.equal(ctx.calendarLines(future,Date.parse('2026-12-28T10:30Z')),null);
 assert.equal(ctx.calendarLines({...future,kickoffDate:'2027-01-01'},now)[1],lines[1]);
});

test('local predictions lock at kickoff and never grade cancellations or changed opponents',()=>{
 const fan=readFileSync(new URL('../utd-fan.js',import.meta.url),'utf8');
 const extract=(a,b)=>fan.slice(fan.indexOf(a),fan.indexOf(b,fan.indexOf(a)));
 const ctx={prefs:{picks:{}},text:ko=>ko,kickoffUTCMillis:()=>1000};
 vm.runInNewContext(extract('const scored=m=>',' const dateOrder=')+extract('const pair=values=>',' function locked(')+extract('function pickLabel(',' function pickPanel('),ctx);
 const m={path:'cup/a/match/one',homeEn:'North',awayEn:'South',kickoffDate:'2026-12-28',kickoffTime:'12:30'};
 const entry={home:'North',away:'South',score:[2,1],model:[1,1]};
 ctx.prefs.picks[m.path]=entry;
 assert.equal(ctx.myPick(m),entry);
 assert.equal(ctx.myPick({...m,homeEn:'Other'}),null);
 assert.equal(ctx.eligible(m,999),true);
 for(const t of [1000,1001])assert.equal(ctx.eligible(m,t),false);
 for(const flag of ['cancelled','postponed','forfeit','winnerSide','pendingResult'])assert.equal(ctx.eligible({...m,[flag]:true},0),false);
 for(const bad of [[1,-1],[0,0.2],[1,100],[null,0]])assert.equal(vm.runInNewContext('pair('+JSON.stringify(bad)+')',ctx),false);
 assert.match(ctx.pickLabel({...m,homeScore:2,awayScore:1},entry),/모델 1 : 1.*실제 2 : 1 · 적중/);
 assert.match(ctx.pickLabel({...m,homeScore:2,awayScore:1,forfeit:true},entry),/판정 제외/);
 assert.match(ctx.pickLabel({...m,winnerSide:'home'},entry),/점수 미확인/);
});

function recordContext(){
 const js=readFileSync(new URL('../utd-records.js',import.meta.url),'utf8');
 const from=js.indexOf(" const club="),to=js.indexOf(' let fixtures;');
 assert.ok(from>0&&to>from);
 const ctx={SEASON_START:'2026-07-12',matchLineups:{},announcedMatchLineups:{},cupMatchLineups:{},
  kickoffUTCMillis:(d,t)=>Date.parse(d+'T'+t+':00+02:00'),getTeamVenue:()=>({lat:2,lng:3}),leagueData:[]};
 vm.runInNewContext(js.slice(from,to),ctx);return ctx;
}
test('records desk uses Monday KST, active players and only confirmed rivals',()=>{
 const c=recordContext(),club='Chizumulu United FC',ko='치주물루 유나이티드 FC';
 const m={kind:'league',homeEn:'Rival',awayEn:'Other',kickoffDate:'2026-12-27',kickoffTime:'18:30',path:'match/one'};
 const when=Date.parse('2026-12-27T15:00Z');
 assert.equal(c.period([m],when-1).current.length,0);
 assert.equal(c.period([m],when).start,'2026-12-28');
 assert.equal(c.period([m],when).current.length,1);
 assert.equal(c.period([m],when).end,'2027-01-03');
 const players=[{id:'1',active:true,goals:8,apps:19},{id:'2',active:true,goals:10,apps:10},{id:'F1',active:false,goals:9,apps:9}];
 assert.deepEqual(Array.from(c.milestones(players),e=>[e.field,e.gap,e.target]),[['goals',2,10],['apps',1,20]]);
 const ranked=[{nameEn:'Rival',pts:30},{nameEn:club,nameKo:ko,pts:28}];
 const race=c.race(ranked,[m,{...m,kind:'cup'},{...m,awayEn:club},{...m,homeScore:1,awayScore:0},{...m,forfeit:true}],when);
 assert.equal(race.rank,2);assert.equal(race.gap,2);assert.equal(race.games.length,1);assert.equal(race.games[0].m,m);
 assert.equal(c.race(ranked,[m],when+3*3600000).games.length,0);
});
test('confirmed XI comparison skips forfeits, rejects duplicates, and tracks positions',()=>{
 const c=recordContext(),club='Chizumulu United FC';
 const first={kind:'league',rk:'round1',homeEn:club,awayEn:'Club',awayKo:'팀',fixtureId:'a',path:'a',homeScore:1,awayScore:0,kickoffDate:'2026-12-20'};
 const starters=Array.from({length:11},(_,i)=>({number:i+1,pos:'A'}));
 c.matchLineups.round1={opponentKo:'팀',starters};
 const next={kind:'cup',id:'b',cupId:'cupId',path:'b',homeEn:club,awayEn:'Club',kickoffDate:'2026-12-28'};
 const rows=[first,{...first,forfeit:true,rk:'round2',path:'f',kickoffDate:'2026-12-22'},next];
 assert.equal(c.comparison(rows,next),null);
 const announcement=c.announcedMatchLineups.b={competition:'cupId',home:club,away:'Club',fixtureId:'b',date:next.kickoffDate,
  starters:[{number:19,pos:'A'},{number:2,pos:'B'},...starters.slice(2)]};
 const x=c.comparison(rows,next);
 assert.equal(x.previous,first);assert.equal(x.added[0].number,19);assert.equal(x.out[0].number,1);assert.equal(x.moved[0].p.number,2);
 announcement.starters[0].number=2;
 assert.equal(c.comparison(rows,next),null);
 for(const flag of ['cancelled','postponed','forfeit','movedToWeek'])assert.equal(c.lineup({...first,[flag]:true}),null);
});
test('annual totals span two seasons without awarding goals or travel for forfeits',()=>{
 const c=recordContext(),club='Chizumulu United FC';
 const archive=[{date:'2025-12-31',us:4,them:0},{date:'2026-02-02',us:1,them:1,scorers:[{n:'A'}]},
  {date:'2026-03-03',us:3,them:0,forfeit:true,scorers:[{n:'A'}]}];
 const m={kind:'league',rk:'round1',homeEn:'Other',awayEn:club,homeScore:0,awayScore:3,kickoffDate:'2026-08-01',path:'m'};
 const model={now:Date.parse('2027-01-02T00:00Z'),ours:[m,{...m,forfeit:true,rk:'round2'},{...m,kickoffDate:'2027-01-01'},
   {...m,homeScore:null,awayScore:null,winnerSide:'away'}],
  players:[{p:{nameKo:'A'},history:[{roundKey:'round1',goals:2},{roundKey:'round2',goals:3}]}]};
 const y=c.annual(model,2026,archive,{'2.00000,3.00000':{roadKm:70.6}});
 assert.equal(y.rows.length,4);assert.equal(y.wins,3);assert.equal(y.draws,1);assert.equal(y.losses,0);
 assert.equal(y.gf,10);assert.equal(y.ga,1);assert.equal(y.forfeits,2);assert.equal(y.top.path,'m');
 assert.equal(y.goals[0].goals,3);assert.equal(y.apps[0].apps,1);assert.equal(y.trips,1);assert.equal(y.km,71);
 assert.equal(y.asOf,'2026-12-31');
});

test('five-game form and highlights keep postponed rounds, substitute uncertainty and braces distinct',()=>{
 const c=recordContext(),club='Chizumulu United FC';
 const matches=Array.from({length:6},(_,i)=>({path:'game'+i,rk:'round'+i,kind:'league',
  kickoffDate:'2026-12-0'+(i+1),homeEn:club,awayEn:'A'+i,homeScore:i===4?2:0,awayScore:i>1?0:1}));
 const e={goals:2,history:[{roundKey:'round4',opponentEn:'A4',wasStarter:true,goals:2,assists:1},
  {roundKey:'round5',opponentEn:'B',wasStarter:true,goals:1,assists:0}]};
 const data={played:matches,players:[e]},f=c.form(data,e);
 assert.equal(f.games.length,5);assert.equal(f.games[0].unknown,true);
 assert.equal(f.games[0].m,matches[5]);assert.equal(f.games.at(-1).m,matches[1]);
 assert.deepEqual([f.apps,f.starts,f.goals,f.assists],[1,1,2,1]);
 const h=c.highlights(data);assert.equal(h.length,2);assert.equal(h[0].run.length,4);
 assert.equal(h[1].onFirstApp,true);assert.equal(h[1].goals,2);
});
test('club history keeps archive-only scorers, joint leaders and walkovers separate',()=>{
 const c=recordContext(),club='Chizumulu United FC';
 const old=[{date:'2025-12-01',us:2,them:0,scorers:[{n:'Other'},{n:'Other'}]},
  {date:'2026-01-04',us:3,them:0,forfeit:true,scorers:[{n:'Other'}]},
  {date:'2026-02-04',us:1,them:1,scorers:[{n:'Alias'}]}];
 const data={players:[{p:{nameKo:'Name',aliasesKo:['Alias']},goals:1,apps:3},{p:{nameKo:'B'},apps:3,goals:0}],
  ours:[{homeEn:club,awayEn:'A',homeScore:2,awayScore:0,kickoffDate:'2026-08-01'}]};
 const b=c.historyBook(data,old);
 assert.equal(b.rows.length,4);assert.equal(b.goals.length,2);assert.equal(b.goals[0].goals,2);
 assert.equal(b.apps.length,2);assert.equal(b.runs[0].length,2);assert.equal(b.forfeits,1);assert.equal(b.big.length,2);
 assert.equal(data.players[0].goals,1);
});
test('editorial week uses the latest non-empty KST week, tied attacks, scoreless draws and pre-day upsets',()=>{
 const c=recordContext();
 const game=(date,a,b,x,y,forfeit=false)=>({kind:'league',kickoffDate:'2026-12-'+date,homeEn:a,awayEn:b,homeScore:x,awayScore:y,forfeit});
 const all=[game('08','A','B',3,0),game('09','A','D',3,0,true),game('16','B','A',2,0),
  game('17','C','D',2,0),game('18','E','F',0,0),game('21','A','D',3,0,true)];
 const data={all,now:Date.parse('2026-12-27T14:00Z'),ranked:[{nameEn:'B',pts:3}],race:{us:{pts:4}}};
 const w=c.weekNumbers(data);
 assert.equal(w.thisWeek,'2026-12-21');assert.equal(w.start,'2026-12-14');assert.equal(w.total,4);
 assert.equal(w.leaders.length,2);assert.equal(w.shutouts.length,4);assert.equal(w.surprises.length,1);
 assert.equal(w.surprises[0].gap,6);assert.equal(w.surprises[0].winner,'B');
 const [r]=c.rivalForm(data);assert.equal(r.recent.n,2);assert.equal(r.recent.pts,3);assert.equal(r.previous,null);
 assert.equal(c.weekNumbers({...data,all:[]}).games.length,0);
});

import {reserveInitialTicker} from './initial-live.mjs';

test('live reservation requires an unplayed league fixture on home and expires without the app',()=>{
 const match={fixtureId:'a.b',homeEn:'A',awayEn:'B',kickoffDate:'2026-12-28',kickoffTime:'14:30'};
 const omit=[{postponed:true},{cancelled:true},{canceled:true},{forfeit:true},{movedToWeek:3},
  {homeScore:0,awayScore:0},{awayEn:'Club'},{homeEn:'Club'},{kickoffTime:null}];
 const data={scheduledRounds:{round1:[match,...omit.map((extra,i)=>({...match,fixtureId:'omit.'+i,...extra}))]},roundsData:{}};
 const marker='<meta charset="UTF-8"><div class="league-live-ticker" id="leagueLiveTicker"';
 const run=Array.from(reserveInitialTicker(marker,data,'Club').matchAll(/<script>([\s\S]+?)<\/script>/g),m=>m[1]).join('\n');
 const kickoff=Date.parse('2026-12-28T12:30:00Z');
 function visit(delta,hash=''){
  let node,expiry;
  const document={createElement:()=>({style:{},setAttribute(){},remove(){node=null;}}),currentScript:{before(n){node=n;}}};
  const fetch=()=>new Promise(()=>{});
  vm.runInNewContext(run,{location:{hash},document,Date:{now:()=>kickoff+delta},fetch,AbortController,
    window:{fetch,AbortController,addEventListener(){},removeEventListener(){}},setTimeout(fn){expiry=fn;}});
  if(!node)return 0;
  const rows=node.innerHTML.match(/class="llt-card"/g).length;
  assert.ok(node.inert);
  expiry();
  assert.equal(node,null);
  return rows;
 }
 assert.equal(visit(-1),0);
 assert.equal(visit(0),1);
 assert.equal(visit(60000,'#/rounds/21'),0);
 assert.equal(visit(2*3600000+60000),1);
 assert.equal(visit(4*3600000),1);
 assert.equal(visit(4*3600000+1),0);
 data.roundsData.round1=[{...match,homeScore:1,awayScore:0}];
 assert.equal(reserveInitialTicker(marker,data,'Club'),marker);
});

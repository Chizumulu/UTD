import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync('data.js','utf8');
const cases=[
  [
    "all club pairs and official results exactly once",
    "\nconst fixtures=collectUniqueH2HLeagueFixtures();\nconst ids=fixtures.map(m=>m.fixtureId||JSON.stringify([m.homeEn,m.awayEn]));\ncheck(new Set(ids).size===ids.length,'duplicate active fixture IDs');\nconst activePairs=new Set(fixtures.map(m=>JSON.stringify([m.homeEn,m.awayEn])));\ncheck(activePairs.size===fixtures.length,'duplicate active home/away legs');\nconst history=computeH2HHistory();\nfor(const r of history){\n  check(r.played===r.matches.length&&r.played===r.won+r.drawn+r.lost,'invalid WDL '+r.key);\n  check(r.goalsFor===r.matches.reduce((s,m)=>s+m.myGoals,0)&&r.goalsAgainst===r.matches.reduce((s,m)=>s+m.oppGoals,0),'invalid goals '+r.key);\n  check(new Set(r.matches.map(m=>m.source==='season'?'league:'+m.fixtureId:m.source==='cup'?'cup:'+m.fixtureId:m.historyKey)).size===r.played,'duplicate history '+r.key);\n  check(!r.matches.some(m=>m.source!=='season'&&m.source!=='cup'&&isCurrentH2HLeagueMemo(m.comp)),'current memo counted '+r.key);\n}\nlet pairs=0;\nfor(let i=0;i<leagueData.length;i++)for(let j=i+1;j<leagueData.length;j++){\n  const a=leagueData[i],b=leagueData[j],rows=computeTeamSeasonMeetings(a.nameEn,a.nameKo,b.nameEn,b.nameKo);\n  check(rows.length<=2,'more than two league legs');\n  check(new Set(rows.map(m=>JSON.stringify([m.homeEn,m.awayEn]))).size===rows.length,'duplicate legs');\n  const played=rows.filter(m=>m.played);\n  const latest=computeTeamSeasonH2H(a.nameEn,a.nameKo,b.nameEn,b.nameKo);\n  check(played.length?latest.roundKey===played.at(-1).roundKey:latest===null,'stale latest meeting');\n  pairs++;\n}\nreturn {pairs,fixtures:fixtures.length,opponents:history.length,records:history.reduce((n,r)=>n+r.played,0)};\n"
  ],
  [
    "duplicated or corrected current-season notes never override official scores",
    "\nconst read=()=>JSON.stringify(computeH2HHistory());\nconst before=read();\nconst own=collectUniqueH2HLeagueFixtures().find(m=>m.played&&isOurTeamLabel(m.homeKo));\ncheck(!!own,'missing completed fixture');\nconst note={comp:'26/27 시즌 NRFA 리그 원 '+regularWeekNumber(Number(own.roundKey.slice(5)))+'주차',score:own.homeKo+' 99 : 98 '+own.awayKo,result:'치주물루 승'};\nmatchLineups.__audit={recentHistory:[note,note]};\nupcomingMatchHistory.__audit={recentHistory:[note]};\ncheck(read()===before,'current-season memo changed official history');\nreturn 'pass';\n"
  ],
  [
    "historical copies merge but different rounds and home/away legs survive",
    "\nconst get=()=>computeH2HHistory().find(r=>r.nameEn==='Mafu Stars FC');\nconst before=get().played;\nconst note={comp:'1900-01 시즌 검증 리그 1주차',score:'치주물루 1 : 0 마푸',result:'치주물루 승'};\nmatchLineups.__audit={recentHistory:[note,note,{...note,comp:'1900-01 시즌 검증 리그 2주차'},{...note,score:'마푸 0 : 1 치주물루'}]};\nupcomingMatchHistory.__audit={recentHistory:[{...note,score:'치주물루 1:0 심보웨'}]};\ncheck(get().played===before+3,'historical identity incorrect');\nreturn 'pass';\n"
  ],
  [
    "duplicate fixture pools and relocated placeholders do not inflate totals",
    "\nconst own=collectUniqueH2HLeagueFixtures().find(m=>m.played&&isOurTeamLabel(m.homeKo)&&roundsData[m.roundKey]?.some(x=>x.fixtureId===m.fixtureId));\ncheck(!!own,'missing completed fixture');\nconst read=()=>JSON.stringify(computeH2HHistory());\nconst before=read();\nscheduledRounds[own.roundKey]=[...(scheduledRounds[own.roundKey]||[]),{...own,homeScore:99,awayScore:98}];\nscheduledRounds.round999=[{...own,movedToWeek:Number(own.roundKey.slice(5)),postponed:true}];\ncheck(read()===before,'duplicate fixture changed official history');\nreturn 'pass';\n"
  ],
  [
    "cup IDs deduplicate without dropping distinct fixtures with identical scores",
    "\nconst get=(includeCupResults=true)=>computeH2HHistory({includeCupResults}).find(r=>r.nameEn==='Mafu Stars FC').played;\nconst before=get(),leagueOnly=get(false);\nconst m={id:'audit-1',home:'Chizumulu United FC',homeKo:'치주물루 유나이티드 FC',away:'Mafu Stars FC',awayKo:'마푸 스타즈 FC',homeScore:1,awayScore:0};\ncupTournaments.push({id:'audit-cup',nameKo:'26/27 검증컵',nameEn:'Audit Cup',rounds:[{labelKo:'1라운드',labelEn:'Round 1',matches:[m,{...m},{...m,id:'audit-2'}]}]});\nupcomingMatchHistory.__audit={recentHistory:[{comp:'26/27 검증컵 · 1라운드',score:'치주물루 1 : 0 마푸',result:'치주물루 승'}]};\ncheck(get()===before+2,'cup duplicate or separate fixture lost');\ncheck(get(false)===leagueOnly,'excluded cup reintroduced by note');\nreturn 'pass';\n"
  ]
];
for (const [name,body] of cases) test(name,()=>{
  const result=vm.runInNewContext(source+'\n;(function(){function check(ok,msg){if(!ok)throw Error(msg)}\n'+body+'\n})()',Object.create(null),{filename:'data.js',timeout:10000,contextCodeGeneration:{strings:false,wasm:false}});
  assert.ok(result);
  console.log(name,JSON.stringify(result));
});

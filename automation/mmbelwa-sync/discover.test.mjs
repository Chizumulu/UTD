import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {classifyCompetition,discoverFromSource,discover} from './discover.mjs';
import {unplayedMmbelwaSource} from './synthetic-unplayed.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
const source=readFileSync('data.js','utf8');
const item=(text,match,code)=>({rawUpdateId:'synthetic-test-only',latestObservation:{text},structured:{competition:{code},matches:match?[match]:[]}});
const match={homeTeam:'Likoma Utd',awayTeam:'Chizumulu United FC',status:'scheduled',dateText:'2026-12-01',timeText:'15:00',venue:'Test Ground'};
test('registered teams and aliases are read from current source without writing',()=>{
 const result=discoverFromSource(source,[item("NRFA M'mbelwa Cup",match)]);
 assert.equal(result.mode,'read_only');
 assert.ok(result.registeredTeams>=47);
 assert.equal(result.candidates.length,1);
 assert.equal(result.candidates[0].home,'Likoma United FC');
 assert.equal(result.candidates[0].away,'Chizumulu United FC');
 assert.equal(result.candidates[0].reason,result.registeredRounds?'fixture_requires_review':'draw_not_registered');
 assert.equal(readFileSync('data.js','utf8'),source);
});
test('competition isolation',()=>{
 assert.equal(classifyCompetition(item('M’mbelwa Warriors FC vs Chizumulu United',match)),'not_identified');
 assert.equal(classifyCompetition(item('Presidential FA Cup',match,'presidential_fa_cup')),'conflict_or_other');
 assert.equal(classifyCompetition(item('MMBELWA CUP #CINRFALeagueOne',match)),'conflict_or_other');
 assert.equal(classifyCompetition(item('MMBELWA CUP',match,'nrfa_league_one')),'conflict_or_other');
 assert.equal(classifyCompetition(item('MMBELWA CUP',match,'new_unverified_code')),'code_requires_review');
 assert.equal(classifyCompetition(item('M’mbelwa Cup draw',null)),'candidate');
 assert.equal(classifyCompetition({structured:{competition:{conflict:true,code:'mmbelwa_cup'}}}),'conflict_or_other');
});
test('announcements, duplicate snapshots and unknown team are held for review',()=>{
 const a=item('MMBELWA CUP',match,'mmbelwa_cup');
 const r=discoverFromSource(source,[a,a,item('Mmbelwa Cup draw',null),item('Mmbelwa Cup',{...match,homeTeam:'Unknown Test Club'})]);
 assert.equal(r.candidates.length,3);
 assert.ok(r.candidates.some(x=>x.reason==='announcement_requires_review'));
 assert.ok(r.candidates.some(x=>x.reason==='team_requires_review'));
});
test('even populated brackets cannot enable writes',()=>{
 const cup={id:'mmbelwaCup',rounds:[{matches:[{home:'A',away:'B'}]}],regionalQualifiers:[{groups:[{teams:[{en:'A',ko:'A'},{en:'B',ko:'B'}]}]}]};
 const r=discover([item('Mmbelwa Cup',{homeTeam:'A',awayTeam:'B',status:'finished',homeScore:2,awayScore:1})],cup);
 assert.equal(r.candidates[0].reason,'fixture_requires_review');
 assert.equal(cup.rounds.flatMap(r=>r.matches).find(m=>m.home==='A'&&m.away==='B').homeScore,undefined);
});


test('current draw has 29 unique fixtures, seven confirmed Round 2 ties and one pending Chizumulu opponent',()=>{
 const segment=source.slice(source.indexOf('function cupWinnerSide('),source.indexOf('// ============================================================\n// 데이터 검증',source.indexOf('const cupTournaments = [')));
 const {cup,resolve,winner}=new Function(segment+'\nreturn {cup:cupTournaments.find(c=>c.id==="mmbelwaCup"),resolve:resolveCupPlayoffWinners,winner:cupWinnerSide};')();
 assert.deepEqual(cup.rounds.map(r=>r.matches.length),[1,1,19,8]);
 const fixtures=cup.rounds.flatMap(r=>r.matches);
 const round=(c,label)=>{const rows=c.rounds.filter(r=>r.labelEn===label);assert.equal(rows.length,1,'round identity '+label);return rows[0];};
 const match=(c,id)=>{const rows=c.rounds.flatMap(r=>r.matches).filter(m=>m.id===id);assert.equal(rows.length,1,'fixture identity '+id);return rows[0];};
 assert.equal(new Set(fixtures.map(f=>f.id)).size,29);
 for(const f of fixtures){
  if(f.homeScore==null&&f.awayScore==null)continue;
  assert.ok([f.homeScore,f.awayScore].every(n=>Number.isSafeInteger(n)&&n>=0),'invalid score for '+f.id);
 }
 const unplayed=JSON.parse(JSON.stringify(readSeoData(unplayedMmbelwaSource(source)).cupTournaments.find(c=>c.id==='mmbelwaCup')));
 const refs=round(cup,'Round 2').matches.map(f=>[f.homeWinnerOf,f.awayWinnerOf]);
 assert.deepEqual(refs,[[1,3],[4,2],[8,5],[6,7],[9,13],[10,12],[16,17],[null,14]].map(pair=>pair.map(n=>n==null?undefined:'mmbelwa-r1-'+n)));
 assert.equal(new Set(refs.flat().filter(Boolean)).size,15);
 assert.deepEqual([match(cup,'mmbelwa-playoff-r1').home,match(cup,'mmbelwa-playoff-r1').away],['Likoma United FC','Moyale Reserve FC']);
 assert.equal(match(cup,'mmbelwa-playoff-1').id,'mmbelwa-playoff-1');
 assert.equal(match(cup,'mmbelwa-playoff-1').home,'Chibavi Real Stars FC');
 assert.equal(match(cup,'mmbelwa-playoff-1').awayWinnerOf,'mmbelwa-playoff-r1');
 assert.equal(fixtures.flatMap(f=>[f.homeWinnerOf,f.awayWinnerOf].filter(Boolean)).length,16);
 for(const [h,a,pso,winner] of [[2,0,undefined,'Likoma United FC'],[0,2,undefined,'Moyale Reserve FC'],[1,1,'3:4','Moyale Reserve FC']]){
  const sim=structuredClone(unplayed);
  Object.assign(match(sim,'mmbelwa-playoff-r1'),{homeScore:h,awayScore:a,pso});
  assert.equal(match(resolve(sim),'mmbelwa-playoff-1').away,winner);
  assert.equal(match(sim,'mmbelwa-playoff-1').away,match(unplayed,'mmbelwa-playoff-1').away);
 }
 const pending=structuredClone(unplayed);
 Object.assign(match(pending,'mmbelwa-playoff-r1'),{homeScore:1,awayScore:1});
 assert.equal(match(resolve(pending),'mmbelwa-playoff-1').away,match(unplayed,'mmbelwa-playoff-1').away);
 assert.equal(match(cup,'mmbelwa-r1-14').home,'Chintheche United FC');
 assert.equal(match(cup,'mmbelwa-r1-14').away,'Chizumulu United FC');
 assert.equal(match(cup,'mmbelwa-r1-19').home,'Raiply FC');
 assert.equal(match(cup,'mmbelwa-r1-19').away,'Solola FC');
 assert.deepEqual(round(cup,'Round 2').matches.map(f=>f.id),[...[1,2,3,4,5,6,8].map(n=>'mmbelwa-r2-'+n),'mmbelwa-r2-pending-chizumulu']);
 const pendingChi=match(cup,'mmbelwa-r2-pending-chizumulu');
 assert.equal(pendingChi.home,'TBD');assert.equal(pendingChi.drawPending,true);assert.equal(pendingChi.homeWinnerOf,undefined);
 const roster=cup.regionalQualifiers.flatMap(r=>r.groups.flatMap(g=>g.teams));
 const names=cup.rounds.filter(r=>['Play-off Round 1','Play-off Round 2','Round 1'].includes(r.labelEn)).flatMap(r=>r.matches.flatMap(m=>[m.home,m.away].filter((n,i)=>!m[(i?'away':'home')+'WinnerOf'])));
 assert.equal(roster.length,47);
 assert.equal(cup.registeredTeamCount,41);
 assert.equal(match(cup,'mmbelwa-r1-12').home,'Chipelembe FC');
 const feeder12=match(cup,'mmbelwa-r1-12');
 assert.equal(match(cup,'mmbelwa-r2-6').away,winner(feeder12)?feeder12[winner(feeder12)]:match(unplayed,'mmbelwa-r2-6').away);
 const chipe=roster.find(t=>t.en==='Chipelembe FC');
 assert.equal(chipe.cluster,'C');assert.equal(chipe.clusterRank,1);assert.ok(chipe.aliases.includes('Chiprerembe FC'));
 const alias=discoverFromSource(source,[item('Mmbelwa Cup',{homeTeam:'Chiprerembe FC',awayTeam:'Lube Masters FC'},'mmbelwa_cup')]);
 assert.equal(alias.candidates[0].home,'Chipelembe FC');
 assert.ok(cup.scheduleKo.some(r=>r[0].includes('12/5')&&r[2].end==='2026-12-08'));
 assert.ok(cup.scheduleEn.some(r=>r[0].includes('5–8 Dec')&&r[2].end==='2026-12-08'));
 for(const rows of [cup.infoKo,cup.infoEn]){
  const prizes=rows.filter(r=>/상금|prize/i.test(r[0])).flatMap(r=>r[1]);
  assert.deepEqual(prizes.filter(x=>x.meta).map(x=>x.meta),['K8M','K50M']);
 }
 assert.match(cup.descKo,/청소년/);
 assert.match(cup.descEn,/young people/);
 assert.equal(new Set(names).size,41);
 assert.deepEqual(names.filter(n=>!roster.some(t=>t.en===n)),cup.drawUnverifiedTeams);
 assert.equal(match(cup,'mmbelwa-r1-7').away,'Euthini Veterans FC');
 assert.equal(match(cup,'mmbelwa-r1-8').away,'Chipohlambo/Mpherembe');
 assert.ok(roster.find(t=>t.en==='Euthini Veterans FC').aliases.includes('Euthini Kuseri FC'));
 assert.ok(roster.find(t=>t.en==='Chipohlambo/Mpherembe').aliases.includes('Chipohlambo FC'));
 const feeder7=match(cup,'mmbelwa-r1-7');
 assert.equal(match(resolve(cup),'mmbelwa-r2-4').away,winner(feeder7)?feeder7[winner(feeder7)]:match(unplayed,'mmbelwa-r2-4').away);
 const opening=Object.fromEntries(fixtures.filter(f=>f.date).map(f=>[f.id,[f.date,f.venueEn]]));
 const baseline={
  'mmbelwa-playoff-r1':['2026-12-06','Mpamba Ground'],
  'mmbelwa-r1-5':['2026-12-05','Kapando Primary School Ground'],
  'mmbelwa-r1-1':['2026-12-05','Thumbi Ground'],
  'mmbelwa-r1-3':['2026-12-05','Rumphi Stadium'],
  'mmbelwa-r1-11':['2026-12-05','Chibavi Ground'],
  'mmbelwa-r1-12':['2026-12-05','Masamba Asiyana Ground'],
  'mmbelwa-r1-13':['2026-12-05','Lupaso Ground'],
  'mmbelwa-r1-15':['2026-12-05','Kavitowo Primary School Ground'],
  'mmbelwa-r1-16':['2026-12-05','Kazomba Ground'],
  'mmbelwa-r1-2':['2026-12-06','Kakuyu Ground'],
  'mmbelwa-r1-7':['2026-12-06','Euthini CDSS Ground'],
  'mmbelwa-r1-8':['2026-12-06','Kapando Primary School Ground'],
  'mmbelwa-r1-4':['2026-12-06','Thazima Ground'],
  'mmbelwa-r1-14':['2026-12-06','Mkondezi Ground'],
  'mmbelwa-r1-17':['2026-12-06','Kavitowo Primary School Ground'],
  'mmbelwa-r1-18':['2026-12-06','Jenda Community Ground'],
  'mmbelwa-r1-19':['2026-12-06','Kazomba Ground'],
  'mmbelwa-r1-10':['2026-12-06','Botanic Ground'],
  'mmbelwa-r1-9':['2026-12-08','Masamba Asiyana Ground']
 };
 for(const [id,original] of Object.entries(baseline)){
  const f=match(cup,id);
  if(f.matchdayNoticeAt){
   assert.ok(Number.isFinite(Date.parse(f.matchdayNoticeAt)));
   assert.ok(f.matchdayNoticeSource);
   assert.match(f.date,/^\d{4}-\d{2}-\d{2}$/);
   assert.match(f.time,/^(?:[01]\d|2[0-3]):[0-5]\d$/);
   assert.ok(f.venueEn);
  }else assert.deepEqual(opening[id],original);
 }
 if(!match(cup,'mmbelwa-r1-14').matchdayNoticeAt){
  assert.equal(match(cup,'mmbelwa-r1-14').time,'15:00');
  assert.equal(match(cup,'mmbelwa-r1-14').venueType,'neutral');
 }
 assert.equal(match(cup,'mmbelwa-r1-6').date,undefined);
 const before=JSON.stringify(cup);
 const resolved=resolve(cup);
 assert.deepEqual(resolve(resolved),resolved);
 assert.equal(JSON.stringify(cup),before);
 const simulated=structuredClone(unplayed);
 Object.assign(match(simulated,'mmbelwa-r1-10'),{homeScore:1,awayScore:1,pso:'4:3'});
 Object.assign(match(simulated,'mmbelwa-r1-14'),{homeScore:0,awayScore:1});
 Object.assign(match(simulated,'mmbelwa-r1-12'),{homeScore:0,awayScore:1});
 const tie=match(resolve(simulated),'mmbelwa-r2-6');
 assert.equal(tie.home,'Mzuzu Town Rangers FC');
 assert.equal(tie.away,'Lube Masters FC');
 const pendingNext=match(resolve(simulated),'mmbelwa-r2-pending-chizumulu');
 assert.equal(pendingNext.home,'TBD');assert.equal(pendingNext.away,'Chizumulu United FC');
 assert.equal(match(simulated,'mmbelwa-r2-6').away,match(unplayed,'mmbelwa-r2-6').away);
 for(const [n,h,a] of [[15,2,0],[16,0,1],[17,1,0],[18,0,2]])Object.assign(match(simulated,'mmbelwa-r1-'+n),{homeScore:h,awayScore:a});
 const added=match(resolve(simulated),'mmbelwa-r2-8');
 assert.deepEqual([added.home,added.away],[match(cup,'mmbelwa-r1-16').away,match(cup,'mmbelwa-r1-17').home]);
});

test('repository audit: Mmbelwa references must use stable round names and fixture IDs',()=>{
 const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(p=>/\.(js|mjs|cjs|ts|html|py|ya?ml)$/.test(p));
 const positional=/\brounds\s*(?:\?\.)?\s*\[\s*\d+/;
 const findings=[],unsafe=[];
 for(const path of files){
  const content=readFileSync(path,'utf8'),related=/mmbelwa/i.test(path+'\n'+content);
  const lines=content.split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
   if(!positional.test(lines[i]))continue;
   const entry=path+':'+(i+1)+': '+lines[i].trim().slice(0,200);
   findings.push(entry);
   // FA-only synthetic fixtures may intentionally assert an exact test-array shape.
   if(related)unsafe.push(entry);
  }
 }
 console.log('Round index audit: '+files.length+' tracked source/workflow files, '+findings.length+' positional references, '+unsafe.length+' in Mmbelwa-related files.');
 for(const finding of findings)console.log('Round index audit: '+finding);
 assert.deepEqual(unsafe,[],'Mmbelwa-related fixed round indices');
});

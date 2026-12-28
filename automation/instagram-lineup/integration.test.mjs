import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {selectNewLineups,discoverLineups,PREFIX} from './discover.mjs';
import {matchFixture,validateCandidates,planLineup,prepareLineup} from './plan-lineup.mjs';
import {applyApprovedLineup} from './apply-lineup.mjs';

const source=await readFile(new URL('../../data.js',import.meta.url),'utf8');
const data=runInNewContext(source+'\n;({roundsData,scheduledRounds,squadData,matchLineups,cupTournaments,cupMatchLineups,announced:typeof announcedMatchLineups==="undefined"?{}:announcedMatchLineups})',{}, {timeout:3000});
const club='Chizumulu United FC';
const fixture=Object.entries(data.scheduledRounds).flatMap(([round,rows])=>rows.map(f=>({round,f}))).find(({round,f})=>f.fixtureId&&f.kickoffDate&&!f.postponed&&!f.forfeit&&f.homeScore==null&&f.awayScore==null&&[f.homeEn,f.awayEn].includes(club)&&!data.matchLineups[round]?.starters?.length&&!Object.hasOwn(data.announced,'league:'+round+':'+f.fixtureId));
assert.ok(fixture,'A scheduled UTD fixture without recorded lineup is required');
const {f,round}=fixture;
const date=new Date(f.kickoffDate+'T12:00:00Z');
const opponent=f.homeEn===club?f.awayKo:f.homeKo;
const post={id:'18000000000000123',caption:'#STARTING_XI NRFA League One\n'+(date.getUTCMonth()+1)+'월 '+date.getUTCDate()+'일\n🆚 '+opponent,timestamp:date.toISOString(),media_type:'IMAGE',permalink:'https://www.instagram.com/p/testfixture/'};
const now=date.getTime()+60000,cutoff=now-120000;
const squad=data.squadData.filter(p=>Number.isInteger(p.number)&&p.number>0&&p.number<100&&p.nameKo);
const roster=squad.filter((p,i)=>squad.findIndex(q=>q.number===p.number)===i).slice(0,14);
assert.equal(roster.length,14);
const slot=p=>({votes:{[p.number]:3},names:[p.nameKo]});
const card={layout:'fixture-test',starters:roster.slice(0,11).map(slot),bench:roster.slice(11).map(slot),captain:null};
const ocr={status:'candidates',candidates:[card]};
test('new posts only; duplicate IDs, old posts and unrelated posts excluded',()=>{
 const older={...post,id:'18000000000000124',timestamp:new Date(cutoff).toISOString()};
 const unrelated={...post,id:'18000000000000125',caption:'Other post'};
 assert.deepEqual(selectNewLineups([post,post,older,unrelated],cutoff,now).map(p=>p.id),[post.id]);
 assert.throws(()=>selectNewLineups([post],NaN,now));
});
test('KV baseline and repeat scans do not duplicate pending posts',async()=>{
 const memory=new Map();
 const env={INSTAGRAM_LINEUP_ENABLED:'true',UTD_INSTAGRAM_TOKEN:'fake-token',APPROVALS:{get:async k=>memory.get(k)??null,put:async(k,v)=>memory.set(k,v)}};
 const fetcher=async()=>Response.json({business_discovery:{username:'chizumuluutd',media:{data:[post]}}});
 const first=await discoverLineups(env,{now:cutoff,fetcher});
 assert.equal(first.initialized,true);
 assert.equal(memory.has(PREFIX+'pending:'+post.id),false);
 assert.equal((await discoverLineups(env,{now,fetcher})).queued,1);
 assert.equal((await discoverLineups(env,{now,fetcher})).queued,0);
});
test('league fixture match and wrong opponent rejected',()=>{
 assert.equal(matchFixture(data,post).round,round);
 assert.throws(()=>matchFixture(data,{...post,caption:post.caption.replace(opponent,'Unknown opponent')}));
});
test('FA Cup match requires unique dated fixture',()=>{
 const c={id:'faCup2627',rounds:[{matches:[{id:'cup-test',home:club,homeKo:'치주물루',away:'Test FC',awayKo:'테스트 FC',date:f.kickoffDate}]}]};
 const p={...post,caption:'#STARTING_XI FA컵\n'+(date.getUTCMonth()+1)+'월 '+date.getUTCDate()+'일\n🆚 테스트 FC'};
 assert.equal(matchFixture({...data,cupTournaments:[c]},p).fixtureId,'cup-test');
 const matches=c.rounds.flatMap(r=>r.matches);
 c.rounds.push({matches:matches.map(m=>({...m}))});
 assert.throws(()=>matchFixture({...data,cupTournaments:[c]},p));
});
// Official 28 Dec caption uses 파이렛츠 while the fixture uses 파이리츠.
const pirates={id:'north-r2-4',home:club,homeKo:'치주물루 유나이티드 FC',away:'Karonga Pirates FC',awayKo:'카롱가 파이리츠 FC',date:'2026-12-28'};
const cupData=(...matches)=>({cupTournaments:[{id:'faCup2627',rounds:[{matches}]}]});
const karonga={...post,timestamp:'2026-12-28T09:00:00Z',caption:'#STARTING_XI\n🏆 2026-27 말라위 대통령배 FA컵 지역 2R\n🗓️ 12월 28일 (월) 19:00\n🆚️ 카롱가 파이렛츠 FC\n🏟️ 룸피 스타디움'};
test('FA Cup caption alias resolves the full registered club in either direction before OCR',()=>{
 const away={...pirates,home:pirates.away,homeKo:pirates.awayKo,away:club,awayKo:pirates.homeKo};
 for(const match of [pirates,away])for(const name of ['카롱가 파이렛츠 FC','카롱가 파이렛츠','카롱가 파이리츠 FC','Karonga Pirates FC']){
  const hit=matchFixture(cupData(match),{...karonga,caption:karonga.caption.replace('카롱가 파이렛츠 FC',name)});
  assert.equal(hit.fixtureId,pirates.id);
  assert.equal(hit.opponentKo,pirates.awayKo);
  assert.equal(hit.competition,'faCup2627');
 }
 const sample=source+'\n;cupTournaments.splice(0,cupTournaments.length,...'+JSON.stringify(cupData(pirates).cupTournaments)+');';
 const prepared=prepareLineup(sample,karonga);
 assert.equal(prepared.fixture.fixtureId,pirates.id);
 assert.throws(()=>prepared.resolve({status:'review_required'}),/manual review/);
 const proposal=prepared.resolve(ocr);
 assert.equal(proposal.needsReview,true);
 assert.equal(proposal.away,pirates.away);
 assert.throws(()=>applyApprovedLineup(sample,proposal),/Approved lineup required/);
});
test('FA Cup alias does not weaken club, schedule, competition or uniqueness checks',()=>{
 const united={...pirates,away:'Karonga United FC',awayKo:'카롱가 유나이티드 FC'};
 for(const name of ['카롱가','카롱가 유나이티드 FC','카롱가 파이렛츠 B','카롱가 파이렛츠 FC U23']){
  assert.throws(()=>matchFixture(cupData(pirates),{...karonga,caption:karonga.caption.replace('카롱가 파이렛츠 FC',name)}),/found 0/);
 }
 for(const patch of [united,{date:'2026-12-29'},{postponed:true},{canceled:true},{status:'cancelled'},{home:'Other FC'}]){
  assert.throws(()=>matchFixture(cupData({...pirates,...patch}),karonga),/found 0/);
 }
 assert.throws(()=>matchFixture(cupData(pirates,{...pirates,id:'duplicate'}),karonga),/found 2/);
 assert.throws(()=>matchFixture(cupData(pirates),{...karonga,caption:karonga.caption+' NRFA League One'}),/Ambiguous competition/);
 const other={cupTournaments:[{...cupData(pirates).cupTournaments[0],id:'mmbelwaCup'}]};
 assert.throws(()=>matchFixture(other,{...karonga,caption:karonga.caption.replace('대통령배 FA컵','음벨와컵')}),/found 0/);
});
test('OCR candidate requires 11 starters, corroboration and unique numbers',()=>{
 assert.equal(validateCandidates(ocr,data.squadData).starters.length,11);
 assert.throws(()=>validateCandidates({status:'review_required'},data.squadData));
 assert.throws(()=>validateCandidates({...ocr,candidates:[{...card,bench:[card.starters[0]]}]},data.squadData));
});
test('approved announcement preserves historical data and is idempotent',()=>{
 const proposal=planLineup(source,post,ocr);
 assert.throws(()=>applyApprovedLineup(source,proposal));
 const approved={...proposal,state:'approved',approvedAt:new Date(now).toISOString()};
 const patched=applyApprovedLineup(source,approved);
 const outsideBlock=s=>s.replace(/\/\/ BEGIN AUTOMATED ANNOUNCED LINEUPS[\s\S]*?\/\/ END AUTOMATED ANNOUNCED LINEUPS/,'').trimEnd();
 assert.equal(outsideBlock(patched),outsideBlock(source));
 const after=runInNewContext(patched+'\n;({matchLineups,cupMatchLineups,announcedMatchLineups})',{}, {timeout:3000});
 assert.equal(JSON.stringify(after.matchLineups),JSON.stringify(data.matchLineups));
 assert.equal(JSON.stringify(after.cupMatchLineups),JSON.stringify(data.cupMatchLineups));
 const key='league:'+round+':'+f.fixtureId;
 assert.equal(after.announcedMatchLineups[key].starters.length,11);
 for(const [id,row] of Object.entries(data.announced))assert.equal(JSON.stringify(after.announcedMatchLineups[id]),JSON.stringify(row));
 assert.equal(applyApprovedLineup(patched,approved),patched);
});

test('jamo OCR matching corrects small errors but rejects ambiguous or unsupported names',async()=>{
 const {resolveProductionSlot:resolve}=await import('./resolve-production.mjs');
 const players=[{number:11,nameKo:'해리 바튼'},{number:99,nameKo:'패트릭 지야'},{number:90,nameKo:'마야미코 치우시와'},{number:80,nameKo:'다니엘 스쿠카'}];
 assert.equal(resolve({votes:{1:3},names:['애리 바튼']},players).number,11);
 assert.equal(resolve({votes:{9:4},names:['패트릭 지야']},players).number,99);
 assert.equal(resolve({votes:{30:2},names:['마야미코 치우시와']},players).number,90);
 assert.equal(resolve({votes:{80:6},names:['80. 다니엘 스쿠카']},players).number,80);
 assert.equal(resolve({votes:{80:6},names:['무관한 이름']},players).number,null);
 assert.equal(resolve({votes:{},names:['해리 바튼']},players).number,null);
 assert.equal(resolve({votes:{11:3},names:['해리 바튼']},[...players,{number:12,nameKo:'해리 바튼'}]).number,null);
});

test('additional OCR evidence handles weak digits without accepting unrelated names',async()=>{
 const {resolveProductionSlot:resolve}=await import('./resolve-production.mjs');
 const players=[{number:49,nameKo:'굽부카니 바냐'},{number:4,nameKo:'켈빈 반다'},{number:9,nameKo:'제임스 헤르메스'},{number:80,nameKo:'다니엘 스쿠카'}];
 assert.equal(resolve({votes:{8:6,49:1},names:['굽부카니 바냐']},players).number,49);
 assert.equal(resolve({votes:{},names:['| 4. 켈빈 반다']},players).number,4);
 assert.equal(resolve({votes:{},names:['제임스 헤르메스']},players).number,null);
 assert.equal(resolve({votes:{49:6},names:['무관한 이름']},players).number,null);
});

test('fallback handles exact names, near names and combined digit evidence without changing primary matches',async()=>{
 const {resolveProductionSlot,resolveFallbackSlot}=await import('./resolve-production.mjs');
 const players=[{number:11,nameKo:'해리 바튼'},{number:99,nameKo:'패트릭 지야'},{number:90,nameKo:'마야미코 치우시와'},{number:66,nameKo:'조던 칠와'},{number:9,nameKo:'제임스 헤르메스'},{number:6,nameKo:'벤자민 니렌다'}];
 assert.equal(resolveProductionSlot({votes:{3:2,8:1},names:['패트릭 지야']},players).number,null);
 assert.equal(resolveFallbackSlot({votes:{3:2,8:1},names:['패트릭 지야']},players).number,99);
 assert.equal(resolveFallbackSlot({votes:{1:2,4:1},names:['애리 바튼']},players).number,11);
 assert.equal(resolveFallbackSlot({votes:{},names:['제임스 헤르메스']},players).number,9);
 assert.equal(resolveFallbackSlot({votes:{66:5,6:2},names:['소년 원와','소년 열와']},players).number,66);
 assert.equal(resolveFallbackSlot({votes:{66:5},names:['']},players).number,null);
 assert.equal(resolveFallbackSlot({votes:{11:3},names:['해리 바튼']},[...players,{number:12,nameKo:'해리 바튼'}]).number,null);
 assert.deepEqual(validateCandidates(ocr,data.squadData).reviewMatches,[]);
});

test('WhatsApp lineup message marks fallback players in both approval stages and rejects inconsistent metadata',async()=>{
 const {lineupMessageValues,validateReviewMatches}=await import('./review-message.mjs');
 const starters=Array.from({length:11},(_,i)=>({number:i+1,nameKo:'선수'+(i+1),pos:'ST'}));
 const bench=[{number:66,nameKo:'조던 칠와'}];
 const p={id:'test',matchDate:'2026-11-27',home:'치주물루',away:'루비리',starters,bench,reviewMatches:[{slot:1,number:2,method:'fallback-near-name',nameSimilarity:0.89,score:0.67},{slot:11,number:66,method:'fallback-combined-evidence',nameSimilarity:0.5,score:0.615}]};
 assert.equal(validateReviewMatches(p),true);
 const first=lineupMessageValues(p,false),second=lineupMessageValues(p,true);
 assert.equal(first.length,4);
 assert.match(first[0],/추정\/보정 2명 확인/);
 assert.match(first[1],/유사 이름 89%/);
 assert.match(first[2],/이름·번호 추정 50%/);
 assert.match(second[0],/^2차 확인/);
 assert.equal(second[1],first[1]);
 assert.equal(second[2],first[2]);
 assert.equal(validateReviewMatches({...p,reviewMatches:[{...p.reviewMatches[0],number:99}]}),false);
 assert.equal(validateReviewMatches({...p,reviewMatches:[p.reviewMatches[0],p.reviewMatches[0]]}),false);
 assert.equal(validateReviewMatches({...p,reviewMatches:[]}),true);
 assert.doesNotMatch(lineupMessageValues({...p,reviewMatches:[]})[1],/⚠/);
});

test('partial OCR permits isolated unknown slots only in production opt-in mode',()=>{
 const broken={...card,bench:[{votes:{},names:[]},...card.bench.slice(1)]};
 const input={status:'candidates',candidates:[broken]};
 assert.throws(()=>validateCandidates(input,data.squadData));
 const partial=validateCandidates(input,data.squadData,{allowPartial:true});
 assert.equal(partial.unresolvedSlots.length,1);
 assert.equal(partial.bench[0].number,null);
 assert.equal(partial.bench[0].unresolved,true);
});
test('manual lineup corrections only fill unknown slots with unique roster numbers',async()=>{
 const {correctLineupSlot,validatePartialLineup,lineupMessageValues}=await import('./review-message.mjs');
 const full=planLineup(source,post,ocr);
 const p={...full,id:'test',bench:[{number:null,nameKo:'미확인',unresolved:true},...full.bench.slice(1)],unresolvedSlots:[{slot:11}],correctionRoster:roster.map(x=>({number:x.number,nameKo:x.nameKo}))};
 assert.equal(validatePartialLineup(p),true);
 assert.match(lineupMessageValues(p)[2],/미확인 \(슬롯 12\)/);
 assert.throws(()=>correctLineupSlot(p,11,p.starters[0].number));
 assert.throws(()=>correctLineupSlot(p,0,roster[11].number));
 assert.throws(()=>applyApprovedLineup(source,{...p,state:'approved',approvedAt:new Date(now).toISOString()}));
 const fixed=correctLineupSlot(p,11,roster[11].number);
 assert.equal(fixed.unresolvedSlots.length,0);
 assert.equal(fixed.bench[0].number,roster[11].number);
 assert.equal(fixed.state,'held');
 assert.doesNotMatch(lineupMessageValues(fixed)[2],/미확인/);
 assert.ok(applyApprovedLineup(source,{...fixed,state:'approved',approvedAt:new Date(now).toISOString()}).includes('announcedMatchLineups'));
});


test('Mmbelwa caption matches only a dated registered club fixture; rejects ambiguity and non-club matches',()=>{
 const m={id:'mmbelwa-r1-14',home:'Chintheche United FC',homeKo:'친테체 유나이티드 FC',away:club,awayKo:'치주물루 유나이티드 FC',date:'2026-12-06'};
 const cup={id:'mmbelwaCup',rounds:[{matches:[m]}]};
 const d={...data,cupTournaments:[cup,{id:'faCup2627',rounds:[{matches:[{...m,id:'fa-other'}]}]}]};
 const p={...post,id:'18000000000000199',caption:'#STARTING_XI M’mbelwa Cup\n12월 6일\n🆚 친테체 유나이티드 FC',timestamp:'2026-12-06T11:30:00Z'};
 for(const name of ["M'mbelwa Cup","Mmbelwa Cup","음벨와컵","음벨와 컵"]){
  const hit=matchFixture(d,{...p,caption:p.caption.replace('M’mbelwa Cup',name)});
  assert.equal(hit.competition,'mmbelwaCup');assert.equal(hit.fixtureId,m.id);
 }
 assert.throws(()=>matchFixture(d,{...p,caption:p.caption+' FA Cup'}),/Ambiguous competition/);
 assert.throws(()=>matchFixture(d,{...p,caption:p.caption.replace('친테체 유나이티드 FC','다른 구단')}));
 for(const patch of [{id:null},{postponed:true},{winnerSide:'home'},{pso:'4:3'},{homeScore:1,awayScore:1},{away:'Other FC'}]){
  const broken={...d,cupTournaments:[{...cup,rounds:[{matches:[{...m,...patch}]}]}]};
  assert.throws(()=>matchFixture(broken,p));
 }
 assert.throws(()=>matchFixture({...d,cupTournaments:[{...cup,rounds:[{matches:[m,{...m}]}]}]},p));
});

test('Mmbelwa approved lineup persists separately without changing results or appearances',()=>{
 const m={id:'mmbelwa-test-r1-14',home:'Chintheche United FC',homeKo:'친테체 유나이티드 FC',away:club,awayKo:'치주물루 유나이티드 FC',date:'2026-12-06'};
 const fixtureSource=source+'\n;cupTournaments.splice(0,cupTournaments.length,...'+JSON.stringify([{id:'mmbelwaCup',rounds:[{matches:[m]}]}])+');\n';
 const p={...post,id:'18000000000000199',caption:'#STARTING_XI 음벨와컵\n12월 6일\n🆚 친테체 유나이티드 FC',timestamp:'2026-12-06T11:30:00Z'};
 const proposed=planLineup(fixtureSource,p,ocr);
 assert.equal(proposed.competition,'mmbelwaCup');
 assert.throws(()=>applyApprovedLineup(fixtureSource,proposed));
 const approved={...proposed,state:'approved',approvedAt:'2026-12-06T11:42:00Z'};
 const patched=applyApprovedLineup(fixtureSource,approved);
 const after=runInNewContext(patched+'\n;({matchLineups,cupMatchLineups,announcedMatchLineups,cupTournaments})',{}, {timeout:3000});
 const lineup=after.announcedMatchLineups['mmbelwaCup:mmbelwa-test-r1-14'];
 assert.equal(lineup.starters.length,11);assert.equal(lineup.bench.length,3);
 for(const [id,row] of Object.entries(data.announced))assert.equal(JSON.stringify(after.announcedMatchLineups[id]),JSON.stringify(row));
 assert.equal(JSON.stringify(after.matchLineups),JSON.stringify(data.matchLineups));
 assert.equal(JSON.stringify(after.cupMatchLineups),JSON.stringify(data.cupMatchLineups));
 assert.equal(after.cupTournaments.find(c=>c.id==='mmbelwaCup').rounds.flatMap(r=>r.matches).find(f=>f.id===m.id).homeScore,undefined);
 assert.equal(applyApprovedLineup(patched,approved),patched);
 assert.throws(()=>applyApprovedLineup(fixtureSource,{...approved,fixtureId:'wrong'}));
 assert.throws(()=>applyApprovedLineup(fixtureSource,{...approved,competition:'faCup2627'}));
});


test('two-striker profile retains 4-4-2 position order, rejects unsupported shapes and cross-formation conflicts',()=>{
 const candidate={...card,layout:'two-striker-442',formation:'4-4-2'};
 const result=validateCandidates({status:'candidates',candidates:[candidate]},data.squadData);
 assert.equal(result.formation,'4-4-2');
 assert.deepEqual(result.starters.map(p=>p.pos),['LS','RS','LM','LCM','RCM','RM','LB','LCB','RCB','RB','GK']);
 assert.throws(()=>validateCandidates({status:'candidates',candidates:[{...candidate,formation:'3-5-2'}]},data.squadData));
 assert.throws(()=>validateCandidates({status:'candidates',candidates:[candidate,card]},data.squadData),/Conflicting OCR layouts/);
 const p=planLineup(source,post,{status:'candidates',candidates:[candidate]});
 const approved={...p,state:'approved',approvedAt:new Date(now).toISOString()};
 const patched=applyApprovedLineup(source,approved);
 const stored=runInNewContext(patched+'\n;announcedMatchLineups',{}, {timeout:3000})['league:'+round+':'+f.fixtureId];
 assert.equal(stored.formation,'4-4-2');
 assert.equal(stored.starters.find(x=>x.pos==='RS').number,p.starters[1].number);
 assert.throws(()=>applyApprovedLineup(source,{...approved,formation:'4-2-3-1'}),/position ordering/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rmdir,unlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildLeagueProposal,fixtureGroupKey,approvalAllowed,scorerFingerprint,revisionDecision,fetchLeagueSupplement,personKey,groupLeagueSnapshots} from './league-scorer-evidence.mjs';
import worker,{handleAction,signedPayload,publishFocusedProposal,scanForCompletedMatches} from './worker.js';
import {alternateAnalysis,fixtureIdentity,evidenceVersion,historicalScorerIndex,finalResultAuthority,explicitLeagueForfeit,recordedLeagueResults,recordedLeagueCorrection} from './league-scorer-evidence.mjs';
const date='2026-11-29',home='Chihame All Stars',away='Raiply FC';
const when=n=>new Date(Date.parse(date+'T14:00:00Z')+n*60000).toISOString();
const event=(team,name,minuteText=null,count=null,extra={})=>({type:'goal',team,minuteText,players:[{name,role:'scorer',...(count!==null?{count}:{})}],...extra});
const snap=(n,events,score=[1,5],text='',teams=[home,away],extra={})=>({item:{rawUpdateId:n,sourceTimestamp:when(n),latestObservation:{text},structured:{competition:{code:'nrfa_league_one'}}},match:{homeTeam:teams[0],awayTeam:teams[1],homeScore:score[0],awayScore:score[1],dateText:date,status:'full_time',events,...extra}});
const full=[event(home,'Pilirani Matupi'),event(away,'Zakalia Mphamba','11',2),event(away,'Gracious Yassin','15',2),event(away,"Davie Ng'oma"),event(away,"Davie Ng'oma"),event(away,'Jason Zimba')];
const raw=home+' 1-5 '+away+"\n(Pilirani Matupi, Zakalia Mphamba, Gracious Yassin, Davie Ng'oma (2), Jason Zimba)";
const aggregate=p=>Object.fromEntries(p.goals.map(g=>[g.side+':'+g.name,g.count]));
const valid=()=>buildLeagueProposal([snap(30,full,[1,5],raw)]);
test('Raiply historical 0:3 and final 1:5: timed cumulative counts not inflated; raw explicit brace confirms',()=>{
 const p=buildLeagueProposal([snap(10,[event('RAIPLY','Zakalia Mphamba','11'),event('RAIPLY','Gracious Yassin','15'),event('RAIPLY',"Davie Ng'oma",'8')],[0,3]),snap(30,full,[1,5],raw),snap(31,[])]);
 assert.equal(approvalAllowed(p),true,JSON.stringify(p.evidenceWarnings));
 assert.deepEqual(aggregate(p),{"home:Pilirani Matupi":1,"away:Zakalia Mphamba":1,"away:Gracious Yassin":1,"away:Davie Ng'oma":2,"away:Jason Zimba":1});
 assert.equal(p.sourceTimestamp,when(30));
});
test('Raiply screenshot 1:7 plus wrongly scoped name cannot be made correct by truncating goals',()=>{
 const wrong=[event(home,'Pilirani Matupi'),event(away,'Zakalia Mphamba',null,2),event(away,'Gracious Yassin',null,2),event(away,'Pilira Mtape'),event(away,"Davie Ng'oma"),event(away,'Jason Zimba')];
 const p=buildLeagueProposal([snap(30,wrong)]);assert.equal(approvalAllowed(p),false);assert.ok(p.evidenceWarnings.includes('score_mismatch'));
});
test('Mmbelwa 6:1 Luviri screenshot partial 3:1 and Luke Jere both teams: reject/hold only',()=>{
 const h="M'mbelwa Warriors",a='Luviri FC',p=buildLeagueProposal([snap(30,[event(h,'Luke Jere'),event(h,'Keston Mhone'),event(h,'Makwini Phiri'),event(a,'Luke Jere')],[6,1],'',[h,a])]);
 assert.equal(approvalAllowed(p),false);assert.ok(p.evidenceWarnings.includes('same_name_both_teams'));assert.ok(p.evidenceWarnings.includes('score_mismatch'));
});
test('no duplicate timed rows across aliases and reversed orientation; true brace distinct minutes',()=>{
 const e=[event('RAIPLY','Example Name','8',2),event(away,'Example Name','08',2),event(away,'Example Name','15',2)];
 const p=buildLeagueProposal([snap(20,e,[0,2]),snap(21,e,[2,0],'',[away,home])]);assert.equal(approvalAllowed(p),true);assert.equal(p.goals[0].count,2);assert.equal(p.goals[0].side,'home');
});
test('same name and same minute different physical team is a conflict',()=>{const p=buildLeagueProposal([snap(20,[event(home,'Luke Jere','10'),event(away,'Luke Jere','10')],[1,1])]);assert.equal(approvalAllowed(p),false)});
test('distinct similar names and Korean names remain distinct',()=>{const p=buildLeagueProposal([snap(20,[event(home,'Jere Han','10'),event(home,'Jere An','10'),event(home,'한 선수','10'),event(home,'한 선우','10')],[4,0])]);assert.equal(approvalAllowed(p),true);assert.equal(p.goals.length,4);assert.notEqual(personKey('Jere Han'),personKey('Jere An'))});
test('untimed duplicate not promoted to a brace without explicit evidence',()=>{const p=buildLeagueProposal([snap(20,[event(away,'Example Name'),event(away,'Example Name')],[0,2])]);assert.equal(approvalAllowed(p),false);assert.ok(p.evidenceWarnings.includes('untimed_count_unverified'))});
test('explicit untimed cumulative total preserves a legitimate brace',()=>{const p=buildLeagueProposal([snap(20,[event(away,'Example Name',null,2),event(away,'Example Name',null,2)],[0,2])]);assert.equal(approvalAllowed(p),true);assert.equal(p.goals[0].count,2)});
test('explicit player team contradicting event team fails closed',()=>{const p=buildLeagueProposal([snap(20,[event(home,'Example Name','10',1,{players:[{name:'Example Name',role:'scorer',team:away}]})],[1,0])]);assert.equal(approvalAllowed(p),false);assert.ok(p.evidenceWarnings.includes('player_team_conflict'))});
test('raw result order cannot assign unknown team by score',()=>{const p=buildLeagueProposal([snap(20,[],[1,1],home+' 1-1 '+away+'\n(Unknown Person, Other Person)')]);assert.equal(approvalAllowed(p),false);assert.equal(p.goals.length,0)});
test('raw and structured scorer conflict blocks even if total fits',()=>{const p=buildLeagueProposal([snap(20,[event(home,'Example Name','10')],[1,0],home+' 1-0 '+away+'\n(Other Person)')]);assert.equal(approvalAllowed(p),false)});
test('Korean positional text never attaches translation to a different player',()=>{const s=snap(20,[event(home,'Example Name','10'),event(away,'Other Name','15')],[1,1]);s.item.korean={text:'치하메 1-1 라이플리\n(다른 선수, 첫 선수)'};const p=buildLeagueProposal([s]);assert.equal(approvalAllowed(p),true);assert.ok(p.goals.every(g=>!g.nameKo))});
test('penalty miss, disallowed goal and shootout are never counted as normal goals',()=>{const p=buildLeagueProposal([snap(20,[event(home,'Penalty Name','12',1,{type:'penalty',outcome:'missed'}),event(away,'Shootout Name',null,1,{type:'penalty',period:'shootout',outcome:'scored'}),event(home,'Disallowed Name','15',1,{type:'goal',outcome:'disallowed'})],[0,0])]);assert.equal(p.goals.length,0);assert.equal(approvalAllowed(p),false)});
test('newer contradictory complete final requires explicit correction',()=>{const a=snap(20,[event(home,'Old Player','10')],[1,0]),b=snap(21,[event(home,'New Player','10')],[1,0]);assert.equal(approvalAllowed(buildLeagueProposal([a,b])),false);b.item.latestObservation.text='Official correction';assert.equal(approvalAllowed(buildLeagueProposal([a,b])),true)});
test('fixture IDs, dates and reversed team aliases do not silently merge conflicts',()=>{const a=snap(20,[event(home,'Example Name','10')],[1,0],'',[home,away],{matchId:'a'}),b=snap(21,[event(home,'Example Name','10')],[1,0],'',[home,away],{matchId:'b'});assert.equal(approvalAllowed(buildLeagueProposal([a,b])),false);assert.equal(fixtureGroupKey(a.item,a.match),fixtureGroupKey(b.item,{...b.match,homeTeam:'RAIPLY',awayTeam:home}));assert.equal(fixtureGroupKey(a.item,{...a.match,dateText:'2026-02-31'}),null)});
test('rejected proposal only reopens for new verified materially changed evidence, not same or stale',()=>{const p=valid(),bad={...p,goals:p.goals.slice(0,2),scorerVerified:false,needsReview:true,state:'rejected',lastActionAt:when(31),rejectedFingerprints:[]};assert.equal(revisionDecision(bad,p),'not_newer');const later={...p,sourceTimestamp:when(32)};assert.equal(revisionDecision(bad,later),'replace');assert.equal(revisionDecision({...bad,rejectedFingerprints:[scorerFingerprint(later)]},later),'rejected_repeat');assert.equal(revisionDecision({...p,state:'rejected'},later),'unchanged');assert.notEqual(revisionDecision(bad,{...later,scorerVerified:false,needsReview:true}),'replace')});
test('source fingerprint orientation independent and ignores translation or minute-only changes',()=>{const p=valid(),flipped={...p,home:p.away,away:p.home,homeScore:p.awayScore,awayScore:p.homeScore,goals:p.goals.map(g=>({...g,side:g.side==='home'?'away':'home',minute:'99',nameKo:'번역'}))};assert.equal(scorerFingerprint(p),scorerFingerprint(flipped))});
test('bounded extra page traversal and conflicting source IDs fail closed',async()=>{const first={items:[{rawUpdateId:1}],nextCursor:'abc'};const f=async url=>{assert.equal(new URL(url).searchParams.get('cursor'),'abc');return Response.json({items:[{rawUpdateId:2}],nextCursor:null})};assert.equal((await fetchLeagueSupplement(first,{fetcher:f})).items.length,1);const bad=await fetchLeagueSupplement(first,{fetcher:async()=>Response.json({items:[{rawUpdateId:1,revision:1}],nextCursor:null})});assert.equal(bad.items.length,0);assert.equal(bad.stop,'unsafe_page')});
test('actual API malformed keycap score header and xN raw count are normalized without score-position team assignment',()=>{
 const text='Chihame  All Stars t1️⃣➖5️⃣Raiply FC\n(Pilirani Matupi, Zakalia Mphamba, Gracious Yassin, Davie Ngoma x2, Jason Zimba)';
 const ev=full.map(e=>({...e,players:e.players.map(p=>p.name==="Davie Ng'oma"?{...p,name:'Davie Ngoma'}:p)}));
 const p=buildLeagueProposal([snap(30,ev,[1,5],text)]);assert.equal(approvalAllowed(p),true,JSON.stringify(p.evidenceWarnings));
});
test('actual Mmbelwa x4 OG source with inconsistent own-goal team: repeated ambiguous rows do not establish four normal goals or any own goal, never approve',()=>{
 const h="M'mbelwa Warriors",a='Luviri FC';
 const prior=snap(20,[...Array.from({length:4},()=>event(h,'Luke Jere')),event(h,'Makwini Phiri')],[5,1],h+' 5️⃣-1️⃣ '+a+'\n(Luke Jere x4 OG, Makwini Phiri)',[h,a],{dateText:null});
 const latest=snap(30,[event(h,'Luke Jere'),event(h,'Luke Jere',null,null,{type:'own_goal'}),event(h,'Keston Mhone'),event(h,'Makwini Phiri')],[6,1],h+' 6️⃣-1️⃣ '+a+'\n(Luke Jere x4 OG,Keston Mhone, Makwini Phiri)',[h,a]);
 const groups=groupLeagueSnapshots([prior,latest]),p=buildLeagueProposal([...groups.values()][0]);
 assert.equal(p.goals.find(g=>g.name==='Luke Jere').count,1);assert.equal(p.goals.find(g=>g.name==='Luke Jere').provisional,true);
 assert.equal(p.goals.filter(g=>g.ownGoal).length,0);assert.equal(p.goals.reduce((n,g)=>n+g.count,0),3);assert.equal(approvalAllowed(p),false);assert.ok(p.evidenceWarnings.includes('raw_own_goal_ambiguous'));
});
test('actual Chihame latest dated 0:5 player allocation conflicts with earlier undated final: do not invent home scorer or promote stale record',()=>{
 const latest=snap(30,[event(away,'Pilira Mtape'),event(away,'Zakalia Mphamba'),event(away,'Gracious Yassin'),event(away,"Davie Ng'oma"),event(away,'Jason Zimba')],[1,5],'Chihame All Stars t1️⃣➖5️⃣Raiply FC\nPilira Mtape, Zakalia Mphamba, Gracious Yassin, Davie Ng\'oma, Jason Zimba)');
 const prior=snap(20,full,[1,5],'Chihame All Stars 1-5 Raiply FC\nPilirani Matupi',[home,away],{dateText:null});
 const p=buildLeagueProposal([...groupLeagueSnapshots([latest,prior]).values()][0]);
 assert.equal(p.sourceId,'30');assert.equal(p.goals.filter(g=>g.side==='home').length,0);assert.equal(approvalAllowed(p),false);assert.ok(p.evidenceWarnings.includes('undated_same_score_conflict'));assert.equal(p.undatedEvidence.length,1);
});
test('undated source alone and wrong Malawi day cannot authorize a fixture',()=>{const a=snap(20,full,[1,5],raw,[home,away],{dateText:null});assert.equal(groupLeagueSnapshots([a]).size,0);a.item.sourceTimestamp='2026-11-28T14:20:00Z';const p=buildLeagueProposal([...groupLeagueSnapshots([a,snap(30,full,[1,5],raw)]).values()][0]);assert.equal(p.undatedEvidence.length,0)});
test('legitimate own goal can be assigned only from explicit player affiliation or beneficiary; normal and own goal same actual team allowed',()=>{const normal=event(home,'Example Name','10'),og=event(home,'Example Name','20',1,{type:'own_goal',players:[{name:'Example Name',role:'scorer',team:home}]});const p=buildLeagueProposal([snap(20,[normal,og],[1,1])]);assert.equal(approvalAllowed(p),true,JSON.stringify(p.evidenceWarnings));assert.equal(p.goals.find(g=>g.ownGoal).side,'away')});

test('alternate analysis immediately reuses older exact evidence without waiting for a newer timestamp',()=>{
 const p=valid(),bad={...p,goals:p.goals.slice(0,2),state:'rejected',lastActionAt:when(60)};
 const found=alternateAnalysis([snap(30,full,[1,5],raw)],bad);
 assert.equal(found.reanalysisMethod,'full_crosscheck');assert.equal(approvalAllowed(found),true);
 assert.notEqual(scorerFingerprint(found),scorerFingerprint(bad));
 assert.equal(alternateAnalysis([snap(30,full,[1,5],raw)],{...p,state:'rejected'}),null);
});
test('alternate independent earlier final raw and scoped teams: disputed alternative is provisional, never approval',()=>{
 const old=snap(20,full,[1,5],raw);
 const latest=snap(30,[event(away,'Pilira Mtape'),event(away,'Zakalia Mphamba'),event(away,'Gracious Yassin'),event(away,"Davie Ng'oma"),event(away,'Jason Zimba')],[1,5]);
 const initial=buildLeagueProposal([old,latest]);assert.equal(approvalAllowed(initial),false);
 const p=alternateAnalysis([old,latest],initial);assert.equal(p.reanalysisMethod,'independent_final_raw_crosscheck');
 assert.equal(p.goals.reduce((n,g)=>n+g.count,0),6);assert.equal(approvalAllowed(p),false);assert.ok(p.goals.every(g=>g.provisional));
});
test('conflicting complete alternatives never arbitrarily selected',()=>{
 const s1=snap(10,[event(home,'One Player','10')],[1,0],home+' 1-0 '+away+'\n(One Player)');
 const s2=snap(20,[event(home,'Two Player','10')],[1,0],home+' 1-0 '+away+'\n(Two Player)');
 const s3=snap(30,[],[1,0]);
 const prior={...buildLeagueProposal([s1]),goals:[]};
 assert.equal(alternateAnalysis([s1,s2,s3],prior),null);
});
const envFactory=()=>{const kv=new Map();return {kv,env:{APPROVALS:{get:async k=>Array.isArray(k)?new Map(k.map(key=>[key,kv.get(key)??null])):kv.get(k)??null,list:async({prefix})=>({keys:[...kv.keys()].filter(key=>key.startsWith(prefix)).map(name=>({name})),list_complete:true}),put:async(k,v)=>{kv.set(k,v)},delete:async k=>kv.delete(k)},APPROVAL_SIGNING_SECRET:'test-only-signing-key-never-production-00000000',WHATSAPP_GRAPH_URL:'https://meta.invalid',WHATSAPP_PHONE_NUMBER_ID:'test',WHATSAPP_ACCESS_TOKEN:'test',WHATSAPP_ADMIN_WA_ID:'test',WHATSAPP_TEMPLATE_NAME:'test',GITHUB_REPOSITORY:'Chizumulu/UTD',GITHUB_TOKEN:'test'}}};
const fakeData='const roundsData = {\n round1:[{homeEn:"Other FC",awayEn:"Another FC",kickoffDate:"2026-11-01",homeScore:1,awayScore:0}]\n};\nconst scheduledRounds = {\n};';
function items(snapshots){return snapshots.map(s=>({...s.item,structured:{competition:{code:'nrfa_league_one'},matches:[s.match]}}))}
const oldKey='chihame all stars|raiply fc|2026-11-29';
const canonicalKey='league:chihame all stars|raiply|2026-11-29';
function asStored(p,extra={}){return {...p,id:'11111111-1111-4111-8111-111111111111',matchKey:oldKey,createdAt:new Date().toISOString(),...extra}}
function store(kv,p){kv.set('proposal:'+p.id,JSON.stringify(p));kv.set('match:'+p.matchKey,p.id)}
async function mockFetch(snapshots,fn,recordedSource=fakeData){
 const orig=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,opt={})=>{
  const u=String(url);calls.push({url:u,method:opt.method??'GET',body:opt.body?JSON.parse(opt.body):null});
  if(u.includes('api.chizumulu.net')&&snapshots.apiStatus)return new Response(null,{status:snapshots.apiStatus});
  if(u.includes('api.chizumulu.net'))return Response.json({items:Array.isArray(snapshots)?items(snapshots):snapshots.items,nextCursor:null});
  if(u.includes('raw.githubusercontent.com'))return new Response(recordedSource);
  if(u.includes('meta.invalid')||u.endsWith('/dispatches'))return new Response(null,{status:204});
  throw Error('unexpected network '+u);
 };
 try{return await fn(calls)}finally{globalThis.fetch=orig}
}
test('actual Worker legacy reject immediately reanalyses unchanged source, sends new UUID and old button cannot approve',async()=>{
 const {env,kv}=envFactory(),p=valid(),old=asStored({...p,goals:p.goals.slice(0,2),scorerEvidenceVersion:undefined,scorerVerified:undefined,needsReview:true});store(kv,old);
 await mockFetch([snap(30,full,[1,5],raw)],async calls=>{
  const reject=await signedPayload(old.id,'reject',env);await handleAction(reject,env);
  const id=kv.get('match:'+canonicalKey);assert.notEqual(id,old.id);assert.equal(kv.get('match:'+oldKey),old.id);
  assert.equal(JSON.parse(kv.get('proposal:'+old.id)).state,'rejected');
  const next=JSON.parse(kv.get('proposal:'+id));assert.equal(next.reanalysisAttempts,1);assert.equal(approvalAllowed(next),true);
  const sent=calls.filter(x=>x.url.includes('meta.invalid'));assert.equal(sent.length,1);assert.equal(sent[0].body.type,'template');assert.match(sent[0].body.template.components[0].parameters[0].text,/재분석 결과/);
  await handleAction(reject,env);await handleAction(await signedPayload(old.id,'approve',env),env);
  assert.equal(calls.filter(x=>x.url.endsWith('/dispatches')).length,0);assert.equal(calls.filter(x=>x.url.includes('meta.invalid')).length,1);
  await handleAction(await signedPayload(id,'approve',env),env);assert.equal(calls.filter(x=>x.url.endsWith('/dispatches')).length,1);
 });
});
test('no improved candidate returns one no-result text, never the same wrong template; repeated reject is inert',async()=>{
 const {env,kv}=envFactory(),old=asStored(valid());store(kv,old);
 await mockFetch([snap(30,full,[1,5],raw)],async calls=>{
  const button=await signedPayload(old.id,'reject',env);await handleAction(button,env);await handleAction(button,env);
  assert.equal(kv.get('match:'+oldKey),old.id);const messages=calls.filter(x=>x.url.includes('meta.invalid'));
  assert.equal(messages.length,1);assert.equal(messages[0].body.type,'text');assert.match(messages[0].body.text.body,/근거가 부족/);
 });
});
test('reanalysis attempt cap: no fetch or alternative after two attempts; only status',async()=>{
 const {env,kv}=envFactory(),old=asStored(valid(),{reanalysisAttempts:2});store(kv,old);
 await mockFetch([snap(30,full,[1,5],raw)],async calls=>{
  await handleAction(await signedPayload(old.id,'reject',env),env);
  assert.equal(calls.filter(x=>x.url.includes('api.chizumulu.net')).length,0);assert.equal(calls.filter(x=>x.url.includes('meta.invalid')).length,1);assert.match(calls.find(x=>x.url.includes('meta.invalid')).body.text.body,/2회/);
 });
});
test('actual Worker unresolved candidate cannot approve or confirm; no dispatch',async()=>{
 const {env,kv}=envFactory(),old=asStored({...valid(),goals:[],scorerVerified:false,needsReview:true,evidenceWarnings:['score_mismatch'],reviewWarnings:['mismatch']});store(kv,old);
 await mockFetch([],async calls=>{
  await handleAction(await signedPayload(old.id,'approve',env),env);
  await handleAction(await signedPayload(old.id,'confirm',env),env);
  assert.equal(calls.length,0);
 });
});
test('scheduled scan reopens only for a genuinely new verified result and does not re-send a rejected fingerprint',async()=>{
 const {env,kv}=envFactory(),p=valid(),old=asStored({...p,goals:p.goals.slice(0,2),state:'rejected',sourceTimestamp:when(19),lastActionAt:when(20),rejectedFingerprints:[]});store(kv,old);
 await mockFetch([],async calls=>{
  const n={...p,matchKey:oldKey,analysisVersion:'new'};
  assert.equal(await publishFocusedProposal(n,[],env),'revised');
  assert.equal(calls.filter(x=>x.url.includes('meta.invalid')).length,1);
  assert.notEqual(await publishFocusedProposal(n,[],env),'revised');
 });
});

function raiplyAuditRows(){
 const earlier=[event(home,'Pilirani Matupi'),event(away,'Zakalia Mphamba','11'),event(away,'Gracious Yassin','15'),event(away,"Davie Ng'oma"),event(away,"Davie Ng'oma"),event(away,'Jason Zimba')];
 const latestNames=['Pilira Mtape','Zakalia Mphamba','Gracious Yassin',"Davie Ng'oma",'Jason Zimba'];
 const header='Chihame  All Stars t1️⃣➖5️⃣Raiply FC\n';
 const latest=snap(30,latestNames.map(name=>event(away,name)),[1,5],header+latestNames.join(', ')+')');
 latest.item.postType='results';
 return [snap(10,earlier,[1,5],header+'Pilirani Matupi',[home,away],{dateText:null}),
  snap(20,earlier,[1,5],header+'Pilirani Matupi',[home,away],{dateText:null}),latest];
}
test('same-score current away list and earlier home raw/event evidence yield one provisional addition',()=>{
 const [a,b,c]=raiplyAuditRows(),rows=[...groupLeagueSnapshots([a,b,c]).values()][0];
 const p=buildLeagueProposal(rows);
 assert.equal(p.scorerSource,'same_score_raw_subset');
 assert.deepEqual(p.recoverySourceIds,['10','20']);
 assert.deepEqual(p.goals.filter(g=>g.side==='home').map(g=>[g.name,g.count,g.provisional]),[['Pilirani Matupi',1,true]]);
 assert.equal(p.goals.find(g=>g.name==="Davie Ng'oma").count,1);
 assert.equal(p.goals.find(g=>g.name==='Pilira Mtape').side,'away');
 assert.equal(approvalAllowed(p),false);
 for(const inputs of [[a,c],[a,a,c],[{...a,match:{...a.match,awayScore:4}},b,c]]){
  const group=[...groupLeagueSnapshots(inputs).values()][0];
  assert.ok(buildLeagueProposal(group).goals.every(g=>g.side==='away'));
 }
 assert.equal(alternateAnalysis(rows,p),null);
});
test('real-shape rejection sends the supported home candidate once and no GitHub dispatch',async()=>{
 const rows=raiplyAuditRows();
 const {env,kv}=envFactory(),old=asStored(buildLeagueProposal([rows.at(-1)]));store(kv,old);
 await mockFetch(rows,async calls=>{
  await handleAction(await signedPayload(old.id,'reject',env),env);
  const id=kv.get('match:'+canonicalKey),p=JSON.parse(kv.get('proposal:'+id));assert.equal(kv.get('match:'+oldKey),old.id);
  assert.notEqual(id,old.id);
  assert.equal(p.reanalysisMethod,'independent_same_score_raw_subset');
  assert.equal(approvalAllowed(p),false);
  const alternatives=calls.filter(c=>c.url.includes('meta.invalid')&&c.body?.type==='template');
  assert.equal(alternatives.length,1);
  assert.match(alternatives[0].body.template.components[0].parameters[1].text,/Pilirani Matupi 1골 \(잠정\)/);
  assert.match(alternatives[0].body.template.components[0].parameters[2].text,/Pilira Mtape/);
  await handleAction(await signedPayload(id,'approve',env),env);
  await handleAction(await signedPayload(id,'confirm',env),env);
  await handleAction(await signedPayload(old.id,'reject',env),env);
  await handleAction(await signedPayload(id,'reject',env),env);
  assert.equal(calls.filter(c=>c.url.includes('meta.invalid')&&c.body?.type==='template').length,1);
  assert.equal(calls.filter(c=>c.url.endsWith('/dispatches')).length,0);
 });
});

const historyFixture='const roundsData = {\n round1: [\n {homeEn:"Chihame All Stars",awayEn:"Raiply FC",homeKo:"치하메",awayKo:"라이플리",kickoffDate:"2026-11-01",homeScore:1,awayScore:1}\n ]\n};\nconst scheduledRounds = {\n};\nconst matchDetails = {\n round1: [\n {match:"치하메 1 : 라이플리 1",scorersHome:"PILIRANI MATUPI",scorersAway:"DAVIE NGOMA"}\n ]\n};\nconst nameAliases = {\n "DAVIE NGOMA": "DAVIE NGOMA"\n};';
test('prior dated records support raw-only team assignments without list-position guessing',()=>{
 const history=historicalScorerIndex(historyFixture);assert.equal(history.records.length,2);
 const s=snap(30,[],[1,2],home+' 1-2 '+away+"\n(Davie Ngoma x2 Pilirani Matupi)");
 const p=buildLeagueProposal([s],history);assert.equal(p.scorerSource,'historical_raw_affiliation');assert.equal(p.goals.find(g=>g.side==='away').count,2);assert.equal(p.goals.find(g=>g.side==='home').name,'Pilirani Matupi');assert.equal(approvalAllowed(p),false);
});
test('future and same fixture history excluded; unknown two-sided names not assigned from score',()=>{
 const history=historicalScorerIndex(historyFixture.replace('2026-11-01','2026-11-29'));
 const s=snap(30,[],[1,2],home+' 1-2 '+away+"\n(Davie Ngoma x2 Pilirani Matupi)");
 assert.equal(buildLeagueProposal([s],history).goals.length,0);
});
test('clean sheet retains unassigned raw names and explicit counts',()=>{
 const s=snap(30,[],[6,0],home+' 6-0 '+away+'\n(Henderson Kanyika ×4 Clifford Chisale ×2)');
 const p=buildLeagueProposal([s],historicalScorerIndex(''));assert.equal(p.goals.length,0);assert.deepEqual(p.unresolvedScorers,[{name:'Henderson Kanyika',count:4},{name:'Clifford Chisale',count:2}]);assert.equal(approvalAllowed(p),false);
});
test('complete latest list and earlier partial subset are not a contradiction',()=>{
 const first=snap(10,[event(home,'Example Name')],[2,0],home+' 2-0 '+away+'\n(Example Name)',[home,away],{dateText:null});
 const last=snap(30,[event(home,'Example Name'),event(home,'Other Name')],[2,0],home+' 2-0 '+away+'\n(Example Name, Other Name)');
 const g=[...groupLeagueSnapshots([first,last]).values()][0];assert.equal(approvalAllowed(buildLeagueProposal(g)),true);
});
test('historical conflicting club never guesses, prior raw alternative cannot approve',()=>{
 const history={canonical:personKey,records:[{key:personKey('Example Name'),name:'Example Name',team:'chihame all stars',date:'2026-11-01'},{key:personKey('Example Name'),name:'Example Name',team:'raiply',date:'2026-11-02'}]};
 const s=snap(30,[],[1,0],home+' 1-0 '+away+'\n(Example Name)');assert.equal(buildLeagueProposal([s],history).goals.length,0);
});
test('reject raw historical candidate: same existing input improves missing count, then same result excluded',()=>{
 const s=snap(30,[],[1,2],home+' 1-2 '+away+'\n(Davie Ngoma x2 Pilirani Matupi)'),hist=historicalScorerIndex(historyFixture);
 const previous=buildLeagueProposal([s]),p=alternateAnalysis([s],previous,hist);
 assert.equal(p.reanalysisMethod,'historical_raw_affiliation');assert.equal(p.goals.length,2);assert.equal(approvalAllowed(p),false);assert.equal(alternateAnalysis([s],p,hist),null);
});

test('even a unique remainder leaves a raw name without an assigned club',()=>{
 const hist={canonical:personKey,records:[{key:personKey('Known Player'),name:'Known Player',team:'chihame all stars',date:'2026-11-01'}]};
 const s=snap(30,[],[2,1],home+' 2-1 '+away+'\n(Unknown Player, Known Player x2)');
 const p=buildLeagueProposal([s],hist);assert.deepEqual(aggregate(p),{'home:Known Player':2});assert.deepEqual(p.unresolvedScorers,[{name:'Unknown Player',count:1}]);assert.equal(approvalAllowed(p),false);
});
test('ambiguous remaining assignment cannot choose between two unknown named scorers',()=>{
 const hist={canonical:personKey,records:[{key:personKey('Known Player'),name:'Known Player',team:'chihame all stars',date:'2026-11-01'}]};
 const s=snap(30,[],[2,1],home+' 2-1 '+away+'\n(Known Player, Unknown Player, Other Player)');
 const p=buildLeagueProposal([s],hist);
 assert.deepEqual(aggregate(p),{'home:Known Player':1});assert.equal(p.unresolvedScorers.length,2);
});
test('missing comma between explicit alias and known adjacent name is parsed without fuzzy matching',()=>{
 const hist={canonical:n=>personKey(n)==='jasanzimba'?'jasonzimba':personKey(n),records:[{key:'jasonzimba',name:'Jason Zimba',team:'raiply',date:'2026-11-01'},{key:'limbanikamanga',name:'Limbani Kamanga',team:'raiply',date:'2026-11-01'}]};
 const p=buildLeagueProposal([snap(30,[],[0,2],home+' 0-2 '+away+'\n(Jasan Zimba Limbani Kamanga)')],hist);
 assert.equal(p.goals.length,2);assert.ok(p.goals.every(g=>g.side==='away'));assert.equal(approvalAllowed(p),false);
});
test('score-only fixture never creates unnamed goals and third-club conflict never assigned by elimination',()=>{
 const hist={canonical:personKey,records:[{key:'knownplayer',name:'Known Player',team:'chihame all stars',date:'2026-11-01'},{key:'otherplayer',name:'Other Player',team:'luviri',date:'2026-11-01'}]};
 assert.equal(buildLeagueProposal([snap(30,[],[3,0],home+' 3-0 '+away)],hist).goals.length,0);
 assert.equal(buildLeagueProposal([snap(30,[],[1,1],home+' 1-1 '+away+'\n(Known Player, Other Player)')],hist).goals.length,0);
});
test('raw-only older partial subset does not block a later complete final, contradictory raw still blocks',()=>{
 const older=snap(10,[],[2,0],home+' 2-0 '+away+'\n(Known Player)',[home,away],{dateText:null});
 const later=snap(30,[event(home,'Known Player'),event(home,'Other Player')],[2,0],home+' 2-0 '+away+'\n(Known Player, Other Player)');
 let group=[...groupLeagueSnapshots([older,later]).values()][0];assert.equal(approvalAllowed(buildLeagueProposal(group)),true);
 const wrong={...older,item:{...older.item,latestObservation:{text:home+' 2-0 '+away+'\n(Wrong Player)'}}};group=[...groupLeagueSnapshots([wrong,later]).values()][0];assert.equal(approvalAllowed(buildLeagueProposal(group)),false);
});
test('malformed grouped Mafu goal retains only the raw name with separate club evidence',()=>{
 const hist={canonical:personKey,records:[{key:personKey('Norman Ndhlovu'),name:'Norman Ndhlovu',team:'mafu stars',date:'2026-11-01'}]};
 const h='Mafu Stars',a='Chihame All Stars',s=snap(30,[{type:'goal',team:h,players:[{name:'Norman Ndhlovu',role:'scorer'},{name:'Elia Munthali',role:'scorer'}]}],[2,1],h+' 2-1 '+a+'\n(Norman Ndhlovu x2 Elia Munthali)',[h,a]);
 const p=buildLeagueProposal([s],hist);assert.equal(p.goals.find(g=>g.name==='Norman Ndhlovu').count,2);assert.deepEqual(p.unresolvedScorers,[{name:'Elia Munthali',count:1}]);assert.ok(p.goals.every(g=>g.name!=='Elia Munthali'));assert.equal(approvalAllowed(p),false);
});

test('dated same-final structured sides plus missing-separator raw totals verify six normal goals',()=>{
 const h='Chibavi Real Stars',a='Ekwendeni FC',text=h+' 6-0 '+a+'\n(Henderson Kanyika ×4 Clifford Chisale ×2)';
 const earlier=snap(10,[...Array.from({length:4},()=>event(h,'Henderson Kanyika')),...Array.from({length:2},()=>event(h,'Clifford Chisale'))],[6,0],text,[h,a]);
 const later=snap(30,[],[6,0],text,[h,a]);
 const p=buildLeagueProposal([earlier,later],historicalScorerIndex(''));assert.equal(approvalAllowed(p),true,JSON.stringify(p.evidenceWarnings));assert.equal(p.goals.find(g=>g.name==='Henderson Kanyika').count,4);
});
test('score-complete rejected list can propose only a uniquely corroborated distinct historical alternative',()=>{
 const a=snap(10,[event(home,'Earlier Player','10')],[1,0],home+' 1-0 '+away+'\n(Earlier Player)');
 const b=snap(20,[event(home,'Earlier Player','10')],[1,0],home+' 1-0 '+away+'\n(Earlier Player)');
 const c=snap(30,[event(home,'Later Player','20')],[1,0],home+' 1-0 '+away+'\n(Later Player)');
 const p=buildLeagueProposal([a,b,c]);assert.equal(approvalAllowed(p),false);
 const alt=alternateAnalysis([a,b,c],p);assert.equal(alt.goals[0].name,'Earlier Player');assert.equal(approvalAllowed(alt),false);assert.equal(alt.reanalysisSourceIds.length,2);
 assert.equal(alternateAnalysis([a,c],buildLeagueProposal([a,c])),null);
 assert.equal(alternateAnalysis([a,b,c],{...p,rejectedFingerprints:[scorerFingerprint(alt)]}),null);
});
test('same rejected scorer through registered spelling alias is never resent',()=>{
 const p=valid(),old={...p,goals:p.goals.map(g=>g.name==="Davie Ng'oma"?{...g,name:'Davy Ngoma'}:g)};
 const hist={canonical:n=>personKey(n)==='davyngoma'?'daviengoma':personKey(n),records:[]};
 assert.equal(alternateAnalysis([snap(30,full,[1,5],raw)],old,hist),null);
});
test('ambiguous OG chronology records score transitions without inventing a scorer or beneficiary',()=>{
 const h="M'mbelwa Warriors",a='Luviri FC',r=(n,sc,events,text)=>snap(n,events,sc,h+' '+sc.join('-')+' '+a+'\n('+text+')',[h,a],n===50?{}:{dateText:null});
 const rows=[r(10,[2,0],[event(h,'Luke Jere',null,2)],'Luke Jere x2'),r(20,[3,0],[event(h,'Luke Jere',null,3)],'Luke Jere x3'),r(30,[5,0],[event(a,'Luke Jere',null,null,{type:'own_goal'})],'Luke Jere x4 OG'),r(40,[5,1],[...Array.from({length:4},()=>event(h,'Luke Jere')),event(h,'Makwini Phiri')],'Luke Jere x4 OG, Makwini Phiri'),r(50,[6,1],[event(h,'Luke Jere'),event(h,'Luke Jere',null,null,{type:'own_goal'}),event(h,'Makwini Phiri'),event(h,'Keston Mhone')],'Luke Jere x4 OG, Makwini Phiri, Keston Mhone')];
 const g=[...groupLeagueSnapshots(rows).values()][0],p=buildLeagueProposal(g);assert.deepEqual(p.ownGoalTimeline.map(x=>x.score),[[2,0],[3,0],[5,0],[5,1],[6,1]]);assert.equal(p.goals.find(g=>g.name==='Luke Jere').count,3);assert.equal(p.goals.filter(g=>g.ownGoal).length,0);assert.equal(approvalAllowed(p),false);
});
test('actual reject of score-complete disputed list sends distinct provisional historical alternative',async()=>{
 const a=snap(10,[event(home,'Earlier Player','10')],[1,0],home+' 1-0 '+away+'\n(Earlier Player)'),b=snap(20,[event(home,'Earlier Player','10')],[1,0],home+' 1-0 '+away+'\n(Earlier Player)'),c=snap(30,[event(home,'Later Player','20')],[1,0],home+' 1-0 '+away+'\n(Later Player)');
 const {env,kv}=envFactory(),old=asStored(buildLeagueProposal([a,b,c]));store(kv,old);
 await mockFetch([a,b,c],async calls=>{
  await handleAction(await signedPayload(old.id,'reject',env),env);
  const id=kv.get('match:'+canonicalKey),p=JSON.parse(kv.get('proposal:'+id));assert.equal(kv.get('match:'+oldKey),old.id);assert.notEqual(id,old.id);assert.equal(p.goals[0].name,'Earlier Player');assert.equal(approvalAllowed(p),false);
  assert.equal(calls.filter(x=>x.url.includes('meta.invalid')&&x.body.type==='template').length,1);
  await handleAction(await signedPayload(id,'approve',env),env);assert.equal(calls.filter(x=>x.url.endsWith('/dispatches')).length,0);
 });
});

const resultRow=s=>({...s,item:{...s.item,structured:{...s.item.structured,postType:'match_results'}}});
test('latest classified final raw and event agreement supersedes earlier contradictory lists; no goal union',()=>{
 const a=snap(10,[event(home,'Old Player','10')],[1,0],home+' 1-0 '+away+'\n(Old Player)'),b=resultRow(snap(30,[event(home,'New Player','20')],[1,0],home+' 1-0 '+away+'\n(New Player)'));
 const p=buildLeagueProposal([a,b]);assert.equal(finalResultAuthority(b),'final_result_summary');assert.equal(p.goals[0].name,'New Player');assert.equal(p.earlierEvidenceDisagrees,true);assert.equal(approvalAllowed(p),true);
});
test('latest live/schedule metadata or unscoped result text is not authoritative',()=>{
 const s=resultRow(snap(30,[event(home,'New Player','20')],[1,0],home+' 1-0 '+away+'\n(New Player)'));
 assert.equal(finalResultAuthority({...s,item:{...s.item,postType:'live_update'}}),null);
 assert.equal(finalResultAuthority({...s,item:{...s.item,latestObservation:{text:'Unrelated FC 1-0 Other FC\n(New Player)'}}}),null);
 assert.equal(finalResultAuthority({...s,match:{...s.match,dateText:null}}),null);
});
test('final summary raw counts with independently dated prior affiliations can verify; score-only never verifies',()=>{
 const h=historicalScorerIndex(historyFixture);
 const s=resultRow(snap(30,[],[1,2],home+' 1-2 '+away+'\n(Davie Ngoma x2 Pilirani Matupi)'));
 const p=buildLeagueProposal([s],h);assert.equal(p.scorerSource,'final_raw_affiliation_crosscheck');assert.equal(approvalAllowed(p),true);
 const u=resultRow(snap(30,[],[1,0],home+' 1-0 '+away+'\n(Unknown Player)'));
 assert.equal(approvalAllowed(buildLeagueProposal([u],h)),false);
 const mixed=resultRow(snap(30,[],[1,2],home+' 1-2 '+away+'\n(Unknown Player, Davie Ngoma x2)'));
 assert.equal(approvalAllowed(buildLeagueProposal([mixed],h)),false);
});
test('final result incomplete remains unverified; older conflicting name never silently added',()=>{
 const a=snap(10,[event(home,'Old Player'),event(away,'Other Player')],[1,1],home+' 1-1 '+away+'\n(Old Player, Other Player)');
 const b=resultRow(snap(30,[event(away,'New Player')],[1,1],home+' 1-1 '+away+'\n(New Player)'));
 const p=buildLeagueProposal([a,b],historicalScorerIndex(''));assert.equal(approvalAllowed(p),false);assert.ok(p.goals.every(g=>g.name!=='Old Player'));
});
test('explicit match-specific forfeit required; score-only or unrelated roundup forfeit does not qualify',()=>{
 const s=resultRow(snap(30,[],[3,0],home+' 3-0 '+away+'\n\nOther FC 3-0 Different FC (walkover)'));
 assert.equal(explicitLeagueForfeit(s),false);
 assert.equal(explicitLeagueForfeit({...s,match:{...s.match,forfeit:true}}),true);
 assert.equal(explicitLeagueForfeit({...s,item:{...s.item,latestObservation:{text:home+' 3-0 '+away+' (walkover)'}}}),true);
 assert.equal(explicitLeagueForfeit({...s,item:{...s.item,latestObservation:{text:home+' 3-0 '+away+'\n(walkover)'}}}),true);
});
test('reject latest complete authoritative list can consider repeated earlier corroboration without inventing approval',()=>{
 const a=snap(10,[event(home,'Earlier Player','10')],[1,0],home+' 1-0 '+away+'\n(Earlier Player)'),b=snap(20,[event(home,'Earlier Player','10')],[1,0],home+' 1-0 '+away+'\n(Earlier Player)'),c=resultRow(snap(30,[event(home,'Later Player','20')],[1,0],home+' 1-0 '+away+'\n(Later Player)'));
 const p=buildLeagueProposal([a,b,c]);assert.equal(approvalAllowed(p),true);const alt=alternateAnalysis([a,b,c],p);
 assert.equal(alt.goals[0].name,'Earlier Player');assert.equal(approvalAllowed(alt),false);
});
test('Vision S 3:0 named final-result scorers are normal goal evidence, not a forfeit',()=>{
 const h='Vision S Academy',a='Euthini Veterans',names=['Jomole Phiri','Chikondi Saka','Suzgo Nyondo'];
 const s=resultRow(snap(30,names.map(n=>event(h,n)),[3,0],h+' 3-0 '+a+'\n('+names.join(', ')+')',[h,a]));
 const p=buildLeagueProposal([s]);assert.equal(p.hasGoalEvidence,true);assert.equal(approvalAllowed(p),true);assert.equal(explicitLeagueForfeit(s),false);
});

test('league scan restores score-only 3:0 and 0:3 forfeit approval route without explicit wording',async()=>{
 for(const sc of [[3,0],[0,3]]){
  const {env,kv}=envFactory();env.FORFEIT_APPROVALS_ENABLED='true';
  const s=resultRow(snap(30,[],sc,home+' '+sc.join('-')+' '+away));
  await mockFetch([s],async calls=>{
   const summary=await scanForCompletedMatches(env);assert.equal(summary.sentCount,1);
   const p=[...kv].filter(([k])=>k.startsWith('proposal:')).map(([,v])=>JSON.parse(v))[0];
   assert.equal(p.kind,'forfeit');assert.equal(p.explicit,false);assert.equal(p.reason,'three_goal_result_without_scorers');assert.deepEqual(p.goals,[]);
   assert.equal(p.winnerSide,sc[0]===3?'home':'away');assert.equal(p.needsReview,true);
   assert.match(calls.find(c=>c.url.includes('meta.invalid')).body.template.components[0].parameters[0].text,/몰수 판정 후보/);
   await scanForCompletedMatches(env);assert.equal(calls.filter(c=>c.url.includes('meta.invalid')).length,1);
   assert.equal(calls.filter(c=>c.url.endsWith('/dispatches')).length,0);
  });
 }
});
test('league scan never classifies named or earlier goal evidence as forfeit; score-only non-3:0 stays league',async()=>{
 for(const rows of [
  [resultRow(snap(30,[event(home,'First Player'),event(home,'Second Player'),event(home,'Third Player')],[3,0],home+' 3-0 '+away+'\n(First Player, Second Player, Third Player)'))],
  [snap(20,[event(home,'First Player')],[1,0],home+' 1-0 '+away+'\n(First Player)',[home,away],{dateText:null}),resultRow(snap(30,[],[3,0],home+' 3-0 '+away))],
  [snap(20,[],[1,0],home+' 1-0 '+away+'\n(First Player)',[home,away],{dateText:null}),resultRow(snap(30,[],[3,0],home+' 3-0 '+away))],
  [resultRow(snap(30,[],[2,0],home+' 2-0 '+away))]
 ]){
  const {env,kv}=envFactory();env.FORFEIT_APPROVALS_ENABLED='true';
  await mockFetch(rows,async()=>{await scanForCompletedMatches(env);const p=[...kv].filter(([k])=>k.startsWith('proposal:')).map(([,v])=>JSON.parse(v))[0];assert.ok(p);assert.notEqual(p.kind,'forfeit')});
 }
});
test('already recorded league result including existing forfeit is not automatically rewritten or notified',async()=>{
 const stored='const roundsData = {\n round1:[{homeEn:"Chihame All Stars",awayEn:"Raiply FC",kickoffDate:"2026-11-29",homeScore:3,awayScore:0,forfeit:true}]\n};\nconst scheduledRounds = {\n};';
 for(const s of [resultRow(snap(30,[],[3,0],home+' 3-0 '+away)),resultRow(snap(30,[event(home,'First Player'),event(home,'Second Player'),event(home,'Third Player')],[3,0],home+' 3-0 '+away+'\n(First Player, Second Player, Third Player)'))]){
  const {env,kv}=envFactory();env.FORFEIT_APPROVALS_ENABLED='true';
  await mockFetch([s],async calls=>{const summary=await scanForCompletedMatches(env);assert.equal(summary.alreadyRecordedCount,1);assert.equal(kv.size,0);assert.equal(calls.filter(c=>c.method==='POST').length,0)},stored);
 }
});

test('own-goal beneficiary and player affiliation fields must agree',()=>{
 const fields=[{beneficiaryTeam:home,scoringTeam:away},
  {beneficiaryTeam:'Third Club',players:[{name:'Example Name',role:'scorer',team:away}]},
  {beneficiaryTeam:home,players:[{name:'Example Name',role:'scorer',team:away,club:home}]},
  {beneficiaryTeam:home,players:[{name:'Example Name',role:'scorer',team:home}]}];
 for(const extra of fields){
  const p=buildLeagueProposal([snap(20,[event(away,'Example Name','10',1,{type:'own_goal',...extra})],[1,0])]);
  assert.equal(p.goals.length,0);
  assert.equal(approvalAllowed(p),false);
 }
 const supported=event(away,'Example Name','10',1,{type:'own_goal',beneficiaryTeam:home,players:[{name:'Example Name',role:'scorer',club:away}]});
 assert.equal(approvalAllowed(buildLeagueProposal([snap(20,[supported],[1,0])])),true);
});

test('decreasing score step prevents carrying earlier provisional normal-goal totals',()=>{
 const h="M'mbelwa Warriors",a='Luviri FC';
 const r=(n,sc,events,text)=>snap(n,events,sc,h+' '+sc.join('-')+' '+a+'\n('+text+')',[h,a],n===30?{}:{dateText:null});
 const rows=[r(10,[3,0],[event(h,'Luke Jere',null,3)],'Luke Jere x3'),
  r(20,[2,0],[event(h,'Luke Jere',null,2)],'Luke Jere x2'),
  r(30,[6,1],[event(h,'Luke Jere'),event(h,'Keston Mhone')],'Luke Jere x4 OG, Keston Mhone')];
 const p=buildLeagueProposal([...groupLeagueSnapshots(rows).values()][0]);
 assert.equal(p.goals.find(g=>g.name==='Luke Jere').count,2);
 assert.equal(approvalAllowed(p),false);
});

test('historical spellings cannot count the same raw player twice',()=>{
 const hist={canonical:n=>personKey(n)==='jasanzimba'?'jasonzimba':personKey(n),records:[{key:'jasonzimba',name:'Jason Zimba',team:'raiply',date:'2026-11-01'}]};
 const p=buildLeagueProposal([snap(30,[],[0,2],home+' 0-2 '+away+'\n(Jasan Zimba, Jason Zimba)')],hist);
 assert.equal(p.goals.length,0);
 assert.equal(approvalAllowed(p),false);
});

test('final result outranks later live posts even when they carry a full-time status',()=>{
 const final=snap(30,[event(home,'Final Player','12')],[1,0],home+' 1-0 '+away+'\n(Final Player)');
 final.item.postType='result';
 const later=snap(40,[event(away,'Live Player','45')],[0,1],home+' 0-1 '+away+'\n(Live Player)');
 later.item.postType='live_update';
 const p=buildLeagueProposal([later,final]);
 assert.equal(p.finalResultSourceId,'30');
 assert.equal(p.sourceId,'30');
 assert.deepEqual(aggregate(p),{'home:Final Player':1});
 assert.equal(approvalAllowed(p),true);
 assert.equal(approvalAllowed(buildLeagueProposal([later])),false);
});

test('only a gap in final-result scorers can use a corroborated in-play tally',()=>{
 const final=snap(45,[event(away,'Away Player','70')],[1,1],home+' 1-1 '+away+'\n(Away Player)');
 final.item.postType='result';
 const live=n=>snap(n,[event(home,'Home Player','22')],[1,0],home+' 1-0 '+away+'\n(Home Player)',[home,away],{status:'in_play'});
 const p=buildLeagueProposal([live(30),final,live(34)]);
 assert.equal(p.scorerSource,'live_result_raw_subset');
 assert.deepEqual(p.goals.map(g=>[g.name,g.side,!!g.provisional]),[['Away Player','away',false],['Home Player','home',true]]);
 assert.equal(approvalAllowed(p),false);
 const retracted=snap(37,[],[0,0],home+' 0-0 '+away,[home,away],{status:'in_play'});
 assert.deepEqual(aggregate(buildLeagueProposal([live(30),live(34),retracted,final])),{'away:Away Player':1});
 const complete={...final,item:{...final.item,latestObservation:{text:home+' 1-1 '+away+'\n(Other Home Player, Away Player)'}},
  match:{...final.match,events:[...final.match.events,event(home,'Other Home Player','77')]}};
 const untouched=buildLeagueProposal([live(30),live(34),complete]);
 assert.equal(approvalAllowed(untouched),true);
 assert.deepEqual(aggregate(untouched),{'away:Away Player':1,'home:Other Home Player':1});
});

test('captured Chihame update joins both scorer blocks and keeps the explicit Davie brace together',async()=>{
 const [,b,latest]=raiplyAuditRows();
 const text="Goal update\nChihame  All Stars t1️⃣➖5️⃣Raiply FC\nPilirani Matupi\n\nZakalia Mphamba 11\nGracious Yassin 15\nDavie Ng'oma ×2\nJason Zimba\n\nM'mbelwa Warriors 5️⃣-1️⃣ Luviri FC\n(Luke Jere x4 OG, Makwini Phiri)";
 const first={...b,item:{...b.item,rawUpdateId:10,sourceTimestamp:when(10),latestObservation:{text}}};
 const second={...b,item:{...b.item,latestObservation:{text}}};
 const group=[...groupLeagueSnapshots([first,second,latest]).values()][0];
 const p=buildLeagueProposal(group);
 assert.equal(p.scorerSource,'earlier_complete_raw_list');
 assert.deepEqual(aggregate(p),{'home:Pilirani Matupi':1,'away:Zakalia Mphamba':1,'away:Gracious Yassin':1,"away:Davie Ng'oma":2,'away:Jason Zimba':1});
 assert.deepEqual(p.goals.filter(g=>g.minute).map(g=>[g.name,g.minute]),[['Gracious Yassin','15'],['Zakalia Mphamba','11']]);
 assert.deepEqual(p.recoverySourceIds,['10','20']);
 assert.equal(approvalAllowed(p),false);
 const original=buildLeagueProposal([latest]),{env,kv}=envFactory(),old=asStored(original);
 assert.equal(alternateAnalysis(group,original).reanalysisMethod,'independent_earlier_complete_raw_list');
 store(kv,old);
 await mockFetch([first,second,latest],async calls=>{
  await handleAction(await signedPayload(old.id,'reject',env),env);
  const msg=calls.find(c=>c.url.includes('meta.invalid')&&c.body?.type==='template');
  const params=msg.body.template.components[0].parameters;
  assert.match(params[1].text,/Pilirani Matupi 1골/);
  assert.match(params[2].text,/Davie Ng'oma 2골/);
  assert.doesNotMatch(params[2].text,/Pilira Mtape/);
  assert.equal(calls.filter(c=>c.url.endsWith('/dispatches')).length,0);
 });
});

test('a decorative OG marker is ignored when individually scoped names reconcile both teams',()=>{
 const h="M'mbelwa Warriors",a='Luviri FC';
 const ev=[event(h,'Luke Jere',null,4),event(h,'Keston Mhone'),event(h,'Makwini Phiri'),event(a,'Away Player'),
  event(h,'Luke Jere',null,null,{type:'own_goal'})];
 const raw=h+' 6-1 '+a+'\n(Luke Jere x4 OG, Keston Mhone, Makwini Phiri, Away Player)';
 const base=snap(30,ev,[6,1],raw,[h,a],{dateText:'2026-11-28'});
 const p=buildLeagueProposal([base]);
 assert.equal(approvalAllowed(p),true,JSON.stringify(p.evidenceWarnings));
 assert.equal(p.goals.find(g=>g.name==='Luke Jere').count,4);
 assert.ok(p.goals.every(g=>!g.ownGoal));
 const structuredOnly={...base,item:{...base.item,latestObservation:{text:raw.replace(', Away Player','')}}};
 assert.equal(approvalAllowed(buildLeagueProposal([structuredOnly])),true);
 const homeOnly={...structuredOnly,match:{...structuredOnly.match,events:ev.filter(g=>g.team!==a)}};
 assert.equal(approvalAllowed(buildLeagueProposal([homeOnly])),false);
 const conflicting={...base,match:{...base.match,events:[...ev.slice(0,-1),{...ev.at(-1),beneficiaryTeam:h,scoringTeam:a}]}};
 assert.equal(approvalAllowed(buildLeagueProposal([conflicting])),false);
 const verifiedOwnGoal=snap(40,[event(a,'Away Player',null,null,{type:'own_goal',beneficiaryTeam:h,
  players:[{name:'Away Player',role:'scorer',team:a}]})],[1,0],h+' 1-0 '+a+'\n(Away Player OG)',[h,a]);
 const own=buildLeagueProposal([verifiedOwnGoal]);
 assert.equal(approvalAllowed(own),true);
 assert.equal(own.goals[0].ownGoal,true);
 assert.equal(own.goals[0].side,'home');
});

const saturdayDate='2026-11-28';
const chilumba=['Chilumba Barracks','Chipolopolo Boys FC'];
const vision=['Vision S Academy','Euthini Veterans'];
const saturdayStored='const roundsData = {\n};\nconst scheduledRounds = {\n round19:[\n'
 +'{fixtureId:"chilumba-chipolopolo",homeEn:"Chilumba Barracks FC",awayEn:"Chipolopolo Boys FC",kickoffDate:"2026-11-28",homeScore:3,awayScore:0,scorersHome:"TONNY MSUKWA, WALIKO MHANGO",scorersAway:"없음"},\n'
 +'{fixtureId:"vision-euthini",homeEn:"Vision S Academy",awayEn:"Euthini Veterans FC",kickoffDate:"2026-11-28",homeScore:3,awayScore:0,forfeit:true,scorersHome:"없음",scorersAway:"없음"}\n]\n};';
const freshFinal=(n,teams,sc,goals)=>{
 const [h,a]=teams;
 const text=h+' '+sc.join('-')+' '+a+'\n('+goals.map(g=>g[1]+(g[2]>1?' ×'+g[2]:'')).join(', ')+')';
 const s=snap(n,goals.map(([team,name,count])=>event(team,name,null,count)),sc,text,teams,{dateText:saturdayDate});
 s.item.postType='result';
 s.item.sourceTimestamp=new Date(Date.now()-n*1000).toISOString();
 return s;
};
const chilumbaFinal=(n=30)=>freshFinal(n,chilumba,[3,0],[[chilumba[0],'Tony Msukwa',2],[chilumba[0],'Waliko Mhango',1]]);
const visionFinal=(n=30)=>freshFinal(n,vision,[3,0],[[vision[0],'Jomole Phiri',1],[vision[0],'Chikondi Saka',1],[vision[0],'Suzgo Nyondo',1]]);
const correctionProposals=kv=>[...kv].filter(([key])=>key.startsWith('proposal:')).map(([,value])=>JSON.parse(value)).filter(p=>p.recordedResult);

test('a mixed weekend final sends both stored-result discrepancies once and requires explicit reconfirmation',async()=>{
 const a=chilumbaFinal(),b=visionFinal(),{env,kv}=envFactory();
 const sunday=snap(33,[],[null,null],home+' vs '+away,[home,away],{dateText:'2026-11-29',status:'scheduled'});
 const raw='Final results\nSaturday\n'+a.item.latestObservation.text+'\n'+b.item.latestObservation.text+'\n\nSunday\n'+sunday.item.latestObservation.text;
 const round={items:[{...a.item,latestObservation:{text:raw},structured:{competition:{code:'nrfa_league_one'},matches:[a.match,b.match,sunday.match]}}]};
 await mockFetch(round,async calls=>{
  await scanForCompletedMatches(env);
  await scanForCompletedMatches(env);
  const corrections=correctionProposals(kv);
  assert.equal(corrections.length,2);
  const chilumbaFix=corrections.find(x=>x.home.includes('Chilumba'));
  const visionFix=corrections.find(x=>x.home.includes('Vision'));
  assert.equal(chilumbaFix.recordedResult.scorersHome,'TONNY MSUKWA, WALIKO MHANGO');
  assert.equal(visionFix.recordedResult.forfeit,true);
  assert.ok(corrections.every(p=>p.matchDate===saturdayDate&&approvalAllowed(p)));
  const msgs=calls.filter(x=>x.url.includes('meta.invalid'));
  assert.equal(msgs.length,2);
  assert.match(msgs[0].body.template.components[0].parameters[0].text,/기존 3–0.*TONNY MSUKWA/);
  assert.match(msgs[1].body.template.components[0].parameters[0].text,/기존 3–0 \(몰수\)/);
  await handleAction(await signedPayload(visionFix.id,'approve',env),env);
  assert.equal(calls.filter(x=>x.url.endsWith('/dispatches')).length,0);
  await handleAction(await signedPayload(visionFix.id,'confirm',env),env);
  const dispatches=calls.filter(x=>x.url.endsWith('/dispatches'));
  assert.equal(dispatches.length,1);
  assert.ok(dispatches[0].body.client_payload.proposal.confirmedCorrectionAt);
 },saturdayStored);
});

test('rejecting a correction rechecks current API and reports status or a changed proposal once',async()=>{
 const original=chilumbaFinal(),newer=freshFinal(15,chilumba,[4,0],[[chilumba[0],'Tony Msukwa',3],[chilumba[0],'Waliko Mhango',1]]);
 const {env,kv}=envFactory();
 await mockFetch([original],async()=>{await scanForCompletedMatches(env)},saturdayStored);
 const first=correctionProposals(kv)[0];
 await mockFetch([original,newer],async calls=>{
  await handleAction(await signedPayload(first.id,'reject',env),env);
  await handleAction(await signedPayload(first.id,'reject',env),env);
  const next=correctionProposals(kv).find(p=>p.id!==first.id);
  assert.equal(next.homeScore,4);
  assert.equal(next.reanalysisMethod,'full_crosscheck');
  assert.equal(calls.filter(c=>c.url.includes('meta.invalid')&&c.body.type==='template').length,1);
  assert.equal(calls.filter(c=>c.url.endsWith('/dispatches')).length,0);
 },saturdayStored);
 const next=correctionProposals(kv).find(p=>p.id!==first.id);
 await mockFetch([newer],async calls=>{
  await handleAction(await signedPayload(next.id,'reject',env),env);
  const msgs=calls.filter(c=>c.url.includes('meta.invalid'));
  assert.equal(msgs.length,1);
  assert.equal(msgs[0].body.type,'text');
 },saturdayStored);
});

test('a changed saved baseline or changed final result prevents confirming an older correction',async()=>{
 const {env,kv}=envFactory(),rows=[visionFinal()];
 await mockFetch(rows,async()=>{await scanForCompletedMatches(env)},saturdayStored);
 const original=correctionProposals(kv)[0];
 await mockFetch(rows,async()=>{await handleAction(await signedPayload(original.id,'approve',env),env)},saturdayStored);
 const patched=saturdayStored.replace('forfeit:true,scorersHome:"없음"','forfeit:false,scorersHome:"JOMOLE PHIRI"');
 await mockFetch(rows,async calls=>{
  await handleAction(await signedPayload(original.id,'confirm',env),env);
  assert.equal(calls.filter(c=>c.url.endsWith('/dispatches')).length,0);
  assert.equal(calls.filter(c=>c.url.includes('meta.invalid')).length,1);
 },patched);
 const changed=freshFinal(5,vision,[2,0],[[vision[0],'Jomole Phiri',1],[vision[0],'Chikondi Saka',1]]);
 await mockFetch([changed],async calls=>{
  await handleAction(await signedPayload(original.id,'confirm',env),env);
  assert.equal(calls.filter(c=>c.url.endsWith('/dispatches')).length,0);
 },saturdayStored);
});

test('an API correction first seen in a later scheduled scan can reopen a rejected result',async()=>{
 const {env,kv}=envFactory(),rows=[chilumbaFinal()];
 await mockFetch(rows,async()=>{await scanForCompletedMatches(env)},saturdayStored);
 const first=correctionProposals(kv)[0];
 await mockFetch(rows,async()=>{await handleAction(await signedPayload(first.id,'reject',env),env)},saturdayStored);
 const newer=freshFinal(5,chilumba,[4,0],[[chilumba[0],'Tony Msukwa',3],[chilumba[0],'Waliko Mhango',1]]);
 const stored=JSON.parse(kv.get('proposal:'+first.id));
 stored.lastActionAt=new Date(Date.now()-10000).toISOString();kv.set('proposal:'+first.id,JSON.stringify(stored));
 await mockFetch([newer],async calls=>{
  await scanForCompletedMatches(env);
  await scanForCompletedMatches(env);
  const next=correctionProposals(kv).find(x=>x.id!==first.id);
  assert.equal(next.homeScore,4);
  assert.match(calls.find(c=>c.url.includes('meta.invalid')).body.template.components[0].parameters[0].text,/재분석 결과/);
  assert.equal(calls.filter(c=>c.url.includes('meta.invalid')).length,1);
 },saturdayStored);
});

test('operator-confirmed Makwini attribution changes this fixture only and does not fill the disputed home goals',()=>{
 const h="M'mbelwa Warriors",a="Luviri FC",names=['Luke Jere','Keston Mhone','Makwini Phiri'];
 const source=snap(30,names.map(n=>event(h,n)),[6,1],h+' 6-1 '+a+'\n(Luke Jere x4 OG, Keston Mhone, Makwini Phiri)',[h,a]);
 source.item.postType='result';
 const p=buildLeagueProposal([source]);
 assert.deepEqual(p.goals.filter(g=>g.side==='away').map(g=>[g.name,g.count,g.attribution]),[['Makwini Phiri',1,'administrator_confirmed']]);
 assert.equal(approvalAllowed(p),false);
 assert.ok(p.evidenceWarnings.includes('administrator_scorer_source_conflict'));
 const different={...source,match:{...source.match,dateText:saturdayDate}};
 assert.equal(buildLeagueProposal([different]).goals.find(g=>g.name==='Makwini Phiri').side,'home');
});

test('confirmed correction applies to only its active or archived record and refuses a stale baseline',async t=>{
 const tmp=await mkdtemp(join(tmpdir(),'utd-recorded-correction-'));
 const dataPath=join(tmp,'data.js'),proposalPath=join(tmp,'proposal.json');
 t.after(async()=>{await unlink(dataPath);await unlink(proposalPath);await rmdir(tmp)});
 const script=fileURLToPath(new URL('./apply-approved-proposal.mjs',import.meta.url));
 const run=()=>spawnSync(process.execPath,[script],{encoding:'utf8',env:{...process.env,DATA_PATH:dataPath,PROPOSAL_PATH:proposalPath}});
 const supporting='\nconst playerDirectory = {};\nconst nameAliases = {};\nfunction toTitleCase(v) { return v; }\n';
 const archive='const roundsData = {\n round19:[\n'
  +'{fixtureId:"vision-euthini",homeEn:"Vision S Academy",awayEn:"Euthini Veterans FC",homeKo:"비전 S 아카데미",awayKo:"에우티니 베테랑스",kickoffDate:"2026-11-28",homeScore:3,awayScore:0,forfeit:true}\n]\n};\n'
  +'const scheduledRounds = {\n};\nconst matchDetails = {\n round19:[\n'
  +'{match:"비전 3 : 에우티니 0",scorersHome:"없음",scorersAway:"없음"}\n]\n};';
 for(const base of [saturdayStored,archive]){
  const source=base+supporting;
  const fixture=recordedLeagueResults(source).find(x=>x.fixtureId==='vision-euthini');
  const p=recordedLeagueCorrection(buildLeagueProposal([visionFinal()]),fixture);
  assert.ok(p);
  const approved={...p,id:'mock-uuid',state:'approved',confirmedCorrectionAt:new Date().toISOString()};
  await writeFile(dataPath,source);
  await writeFile(proposalPath,JSON.stringify({...approved,confirmedCorrectionAt:null}));
  assert.notEqual(run().status,0);
  assert.equal(await readFile(dataPath,'utf8'),source);
  await writeFile(proposalPath,JSON.stringify(approved));
  const stale=source.replace(/(fixtureId:"vision-euthini"[^{}]+?)homeScore:3/,'$1homeScore:7');
  await writeFile(dataPath,stale);
  assert.notEqual(run().status,0);
  assert.equal(await readFile(dataPath,'utf8'),stale);
  await writeFile(dataPath,source);
  const applied=run();
  assert.equal(applied.status,0,applied.stderr);
  const after=await readFile(dataPath,'utf8');
  const corrected=recordedLeagueResults(after).find(x=>x.fixtureId==='vision-euthini');
  assert.equal(corrected.forfeit,false);
  assert.equal(corrected.homeScore,3);
  assert.match(corrected.scorersHome,/JOMOLE PHIRI/);
  assert.equal(run().status,0);
  assert.equal(await readFile(dataPath,'utf8'),after);
 }
});

test('new score-only final for an already recorded ordinary match alerts but cannot dispatch',async()=>{
 const row=chilumbaFinal();
 row.item.latestObservation.text=chilumba[0]+' 4-0 '+chilumba[1];
 row.match={...row.match,homeScore:4,events:[]};
 const {env,kv}=envFactory();env.FORFEIT_APPROVALS_ENABLED='true';
 await mockFetch([row],async calls=>{
  await scanForCompletedMatches(env);
  const correction=correctionProposals(kv)[0];
  assert.equal(correction.homeScore,4);
  assert.equal(approvalAllowed(correction),false);
  await handleAction(await signedPayload(correction.id,'approve',env),env);
  assert.equal(calls.filter(c=>c.url.endsWith('/dispatches')).length,0);
 },saturdayStored);
});

test('authorized recovery reissues a matching recorded correction once with a new approval ID',async()=>{
 const {env,kv}=envFactory(),row=chilumbaFinal();
 env.DIAGNOSTIC_TOKEN='diagnostic-test-only';
 const fixture=recordedLeagueResults(saturdayStored).find(f=>f.fixtureId==='chilumba-chipolopolo');
 const current=recordedLeagueCorrection(buildLeagueProposal([row]),fixture);
 assert.equal(approvalAllowed(current),true);
 const legacy={...current,id:'11111111-1111-4111-8111-111111111111',state:'awaiting_confirmation',createdAt:new Date().toISOString()};
 store(kv,legacy);
 const resend=()=>worker.fetch(new Request('https://local.invalid/admin/resend',{method:'POST',
  headers:{authorization:'Bearer diagnostic-test-only','content-type':'application/json'},
  body:JSON.stringify({matches:[{home:fixture.home,away:fixture.away,date:fixture.date,recoverCorrection:true}]})}),env).then(r=>r.json());
 const different={...legacy,goals:legacy.goals.map((g,i)=>i===0?{...g,name:'Different Player'}:g)};
 store(kv,different);
 await mockFetch([row],async calls=>{
  assert.equal((await resend()).results[0].status,'no_matching_legacy_confirmation');
  assert.equal(calls.filter(c=>c.method==='POST').length,0);
  assert.equal(JSON.parse(kv.get('proposal:'+legacy.id)).state,'awaiting_confirmation');
 },saturdayStored);
 store(kv,legacy);
 await mockFetch([row],async calls=>{
  const outcome=await resend();
  assert.equal(outcome.results[0].status,'revised');
  assert.equal(outcome.resentCount,1);
  const id=kv.get('match:'+legacy.matchKey),next=JSON.parse(kv.get('proposal:'+id));
  assert.notEqual(id,legacy.id);
  assert.equal(next.deliveryRequired,true);
  assert.equal(next.confirmedCorrectionAt,undefined);
  assert.equal(JSON.parse(kv.get('proposal:'+legacy.id)).state,'superseded');
  await handleAction(await signedPayload(legacy.id,'confirm',env),env);
  assert.equal((await resend()).results[0].status,'no_matching_legacy_confirmation');
  assert.equal(calls.filter(c=>c.url.includes('meta.invalid')&&c.method==='POST').length,1);
  assert.equal(calls.filter(c=>c.url.endsWith('/dispatches')).length,0);
 },saturdayStored);
});

test('an old ordinary approval button cannot replace a manually entered result',async()=>{
 const {env,kv}=envFactory(),row=chilumbaFinal(),p=buildLeagueProposal([row]);
 const normal=asStored(p);
 store(kv,normal);
 await mockFetch([row],async calls=>{
  await handleAction(await signedPayload(normal.id,'approve',env),env);
  assert.equal(calls.filter(c=>c.url.endsWith('/dispatches')).length,0);
  assert.match(calls.find(c=>c.url.includes('meta.invalid')).body.text.body,/이미 기록된 경기/);
 },saturdayStored);
});

test('rejection survives an API outage and sends one status without resending a rejected candidate',async()=>{
 const p=valid(),{env,kv}=envFactory(),old=asStored(p);
 store(kv,old);
 await mockFetch({apiStatus:503},async calls=>{
  const reject=await signedPayload(old.id,'reject',env);
  await handleAction(reject,env);
  await handleAction(reject,env);
  assert.equal(JSON.parse(kv.get('proposal:'+old.id)).state,'rejected');
  const msgs=calls.filter(c=>c.url.includes('meta.invalid'));
  assert.equal(msgs.length,1);
  assert.match(msgs[0].body.text.body,/자료를 가져오지 못했습니다/);
 });
});


test('D-1 Chilumba source 670 replay: signed first and concurrent second approval, one dispatch, actual writer and explicit alias variants',async()=>{
 const {env,kv}=envFactory();
 // The source ID, score and names are grounded in the read-only API audit.
 // Replay its shape with a relative clock so the 48-hour gate remains testable.
 const row=chilumbaFinal();row.item.rawUpdateId=670;
 const fixtureId='utd-2026.chilumba-barracks-fc.chipolopolo-boys-fc';
 const source=saturdayStored.replace('chilumba-chipolopolo',fixtureId).replace('round19','round20')+
 '\nconst matchDetails = {};\nconst playerDirectory = {\n "TONNY MSUKWA": {nameEn:"Tonny Msukwa",nameKo:"토니 음수콰"}\n};\nconst nameAliases = {\n};\nfunction toTitleCase(v){return v;}\n';
 const tmp=await mkdtemp(join(tmpdir(),'utd-chilumba-e2e-'));
 const dataPath=join(tmp,'data.js'),proposalPath=join(tmp,'proposal.json');
 try{
  let approved;
  await mockFetch([row],async calls=>{
   await scanForCompletedMatches(env);await scanForCompletedMatches(env);
   const corrections=correctionProposals(kv);assert.equal(corrections.length,1);
   const proposal=corrections[0];assert.equal(proposal.sourceId,'670');assert.equal(proposal.recordedResult.fixtureId,fixtureId);
   assert.equal(approvalAllowed(proposal),true);
   const approve=await signedPayload(proposal.id,'approve',env),confirm=await signedPayload(proposal.id,'confirm',env);
   await handleAction(confirm,env);
   await handleAction(approve,env);await handleAction(approve,env);
   assert.equal(JSON.parse(kv.get('proposal:'+proposal.id)).state,'awaiting_confirmation');
   assert.equal(calls.filter(x=>x.url.endsWith('/dispatches')).length,0);
   await Promise.all(Array.from({length:20},()=>handleAction(confirm,env)));
   await handleAction(confirm,env);
   const dispatches=calls.filter(x=>x.url.endsWith('/dispatches'));
   assert.equal(dispatches.length,1);
   approved=dispatches[0].body.client_payload.proposal;
   assert.ok(approved.confirmedCorrectionAt);
   assert.equal(approved.id,proposal.id);
   assert.equal(approved.state,'approved');
   assert.deepEqual(approved.goals.map(g=>[g.name,g.count]),[['Tony Msukwa',2],['Waliko Mhango',1]]);
  },source);
  const script=fileURLToPath(new URL('./apply-approved-proposal.mjs',import.meta.url));
  await writeFile(proposalPath,JSON.stringify(approved));
  const run=()=>spawnSync(process.execPath,[script],{encoding:'utf8',env:{...process.env,DATA_PATH:dataPath,PROPOSAL_PATH:proposalPath}});
  // The operator-approved club-scoped spelling and a synthetic explicit alias both preserve the existing player.
  for(const [input,expected] of [[source,'TONNY MSUKWA (2골), WALIKO MHANGO'],[source.replace('const nameAliases = {\n};','const nameAliases = {\n "TONY MSUKWA": "TONNY MSUKWA"\n};'),'TONNY MSUKWA (2골), WALIKO MHANGO']]){
   await writeFile(dataPath,input);const result=run();assert.equal(result.status,0,result.stderr);
   const after=await readFile(dataPath,'utf8'),records=recordedLeagueResults(after);
   const match=records.find(f=>f.fixtureId===fixtureId);
   assert.equal(match.scorersHome,expected);assert.equal(match.scorersAway,'없음');
   assert.equal(match.homeScore,3);assert.equal(match.awayScore,0);
   assert.deepEqual(records.find(f=>f.fixtureId==='vision-euthini'),recordedLeagueResults(input).find(f=>f.fixtureId==='vision-euthini'));
   assert.equal(run().status,0);assert.equal(await readFile(dataPath,'utf8'),after);
  }
 }finally{await unlink(dataPath).catch(()=>{});await unlink(proposalPath).catch(()=>{});await rmdir(tmp)}
});

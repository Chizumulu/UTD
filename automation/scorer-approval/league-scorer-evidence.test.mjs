import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLeagueProposal,fixtureGroupKey,approvalAllowed,scorerFingerprint,revisionDecision,fetchLeagueSupplement,personKey,groupLeagueSnapshots} from './league-scorer-evidence.mjs';
import {publishLeagueRevision,handleAction,signedPayload} from './worker.js';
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
const envFactory=()=>{const kv=new Map();return {kv,env:{APPROVALS:{get:async k=>Array.isArray(k)?new Map(k.map(x=>[x,kv.get(x)??null])):kv.get(k)??null,list:async({prefix})=>({keys:[...kv.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true}),put:async(k,v)=>{kv.set(k,v)},delete:async k=>kv.delete(k)},APPROVAL_SIGNING_SECRET:'test-only-signing-key-never-production-00000000',WHATSAPP_GRAPH_URL:'https://meta.invalid',WHATSAPP_PHONE_NUMBER_ID:'test',WHATSAPP_ACCESS_TOKEN:'test',WHATSAPP_ADMIN_WA_ID:'test',WHATSAPP_TEMPLATE_NAME:'test',GITHUB_REPOSITORY:'Chizumulu/UTD',GITHUB_TOKEN:'test'}}};
test('actual Worker lifecycle: rejected partial then new verified ID, old button blocked, duplicate replay silent',async()=>{
 const {env,kv}=envFactory(),calls=[],orig=globalThis.fetch;
 globalThis.fetch=async(url,opt)=>{const u=String(url);calls.push({url:u,body:opt?.body?JSON.parse(opt.body):null});if(u.includes('raw.githubusercontent.com'))return new Response("const roundsData = {\n round1:[{homeEn:\"Other FC\",awayEn:\"Another FC\",kickoffDate:\"2026-11-01\",homeScore:1,awayScore:0}]\n};\nconst scheduledRounds = {\n};");if(u.includes('api.chizumulu.net'))return Response.json({items:[],nextCursor:null});return new Response(null,{status:204})};
 try{
  const p=valid(),bad={...p,goals:p.goals.slice(0,2),scorerVerified:false,needsReview:true,evidenceWarnings:['score_mismatch'],reviewWarnings:['mismatch'],sourceTimestamp:'2026-11-29T14:00:00Z'};
  assert.equal(await publishLeagueRevision(bad,env),'sent');
  const old=kv.get('match:'+p.matchKey);assert.equal(calls.length,1);
  await handleAction(await signedPayload(old,'approve',env),env);assert.equal(calls.length,1);
  await handleAction(await signedPayload(old,'reject',env),env);
  const rejected=JSON.parse(kv.get('proposal:'+old));assert.equal(rejected.state,'rejected');
  assert.equal(rejected.rejectionReason,'admin_rejected');
  assert.notEqual(await publishLeagueRevision(bad,env),'revised');
  const fresh={...p,sourceTimestamp:new Date(Date.now()+1000).toISOString()};
  assert.equal(await publishLeagueRevision(fresh,env),'revised');const id=kv.get('match:'+p.matchKey);assert.notEqual(id,old);
  const templates=()=>calls.filter(c=>c.body?.type==='template');
  const dispatches=()=>calls.filter(c=>c.url.endsWith('/dispatches'));
  assert.equal(calls.filter(c=>c.body?.type==='text').length,1);
  await handleAction(await signedPayload(old,'approve',env),env);assert.equal(templates().length,2);assert.equal(dispatches().length,0);
  await publishLeagueRevision(fresh,env);assert.equal(templates().length,2);
  await handleAction(await signedPayload(id,'approve',env),env);assert.equal(dispatches().length,1);
  assert.equal(dispatches()[0].body.event_type,'scorer-proposal-approved');
  assert.equal(JSON.parse(kv.get('proposal:'+id)).state,'approved');
 }finally{globalThis.fetch=orig}
});
test('actual Worker pending replacement supersedes previous ID and unverified new proposal cannot dispatch',async()=>{
 const {env,kv}=envFactory(),orig=globalThis.fetch,calls=[];globalThis.fetch=async(url,opt)=>{calls.push(String(url));return new Response(null,{status:204})};
 try{const p=valid();await publishLeagueRevision(p,env);const old=kv.get('match:'+p.matchKey);
 const changed={...p,goals:p.goals.slice(0,1),scorerVerified:false,needsReview:true,evidenceWarnings:['score_mismatch'],reviewWarnings:['mismatch'],sourceTimestamp:when(40)};
 assert.equal(await publishLeagueRevision(changed,env),'revised');const current=kv.get('match:'+p.matchKey);assert.equal(JSON.parse(kv.get('proposal:'+old)).state,'superseded');assert.notEqual(current,old);
 await handleAction(await signedPayload(old,'approve',env),env);await handleAction(await signedPayload(current,'approve',env),env);assert.equal(calls.length,2);
 }finally{globalThis.fetch=orig}
});
test('actual Worker legacy rejection, new same evidence and unknown delivery do not spam',async()=>{
 const {env,kv}=envFactory(),orig=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('ambiguous delivery')};
 try{const p=valid();await assert.rejects(()=>publishLeagueRevision(p,env),/ambiguous delivery/);const id=kv.get('match:'+p.matchKey);assert.equal(kv.has('league-delivery:'+id),false);assert.equal(await publishLeagueRevision(p,env),'delivery_unknown');assert.equal(calls,1);
 }finally{globalThis.fetch=orig}
});
test('actual Worker simultaneous scans on one isolate are serialized',async()=>{const {env}=envFactory(),orig=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response(null,{status:204})};try{const p=valid(),results=await Promise.all([publishLeagueRevision(p,env),publishLeagueRevision(p,env)]);assert.deepEqual(results.sort(),['local_scan_busy','sent']);assert.equal(calls,1)}finally{globalThis.fetch=orig}});

test('actual API malformed keycap score header and xN raw count are normalized without score-position team assignment',()=>{
 const text='Chihame  All Stars t1️⃣➖5️⃣Raiply FC\n(Pilirani Matupi, Zakalia Mphamba, Gracious Yassin, Davie Ngoma x2, Jason Zimba)';
 const ev=full.map(e=>({...e,players:e.players.map(p=>p.name==="Davie Ng'oma"?{...p,name:'Davie Ngoma'}:p)}));
 const p=buildLeagueProposal([snap(30,ev,[1,5],text)]);assert.equal(approvalAllowed(p),true,JSON.stringify(p.evidenceWarnings));
});
test('actual Mmbelwa x4 OG source: ambiguous repeated untimed events cannot establish four goals',()=>{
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


test('C-1/C-9 updater preserves recorded fixture corrections and rejects stale/unconfirmed changes',async()=>{
 const {mkdtempSync,writeFileSync,readFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {spawnSync}=await import('node:child_process');
 const dir=mkdtempSync(join(tmpdir(),'utd-recorded-correction-'));
 try{
  const fixtureId='utd-2026.chilumba-barracks-fc.chipolopolo-boys-fc';
  const fixture={fixtureId,homeKo:'칠룸바 배럭스 FC',homeEn:'Chilumba Barracks FC',awayKo:'치폴로폴로 보이즈 FC',awayEn:'Chipolopolo Boys FC',kickoffDate:'2026-11-28',homeScore:3,awayScore:0,scorersHome:'TONNY MSUKWA, WALIKO MHANGO',scorersAway:'없음'};
  const source='const roundsData = {};\nconst scheduledRounds = '+JSON.stringify({round20:[fixture]})+';\nconst matchDetails = {};\nconst playerDirectory = {};\nconst nameAliases = {};\nfunction toTitleCase(x){return x;}\n';
  const proposal={id:'bf0bffb3-95ec-4f19-abec-81a28ad1ad8c',home:fixture.homeEn,away:fixture.awayEn,matchDate:fixture.kickoffDate,homeScore:3,awayScore:0,goals:[{name:'Tonny Msukwa',side:'home',count:2},{name:'Waliko Mhango',side:'home',count:1}],scorerEvidenceVersion:2,scorerVerified:true,needsReview:false,evidenceWarnings:[],sourceTimestamp:'2026-11-29T15:00:00Z',sourceId:42,finalResultSourceId:42,finalResultAuthority:true,finalResultSelfConsistent:true,state:'approved',confirmedCorrectionAt:'2026-11-29T16:00:00Z',recordedResult:{fixtureId,homeScore:3,awayScore:0,forfeit:false,scorersHome:fixture.scorersHome,scorersAway:fixture.scorersAway}};
  const data=join(dir,'data.js'),input=join(dir,'proposal.json');
  const run=p=>{writeFileSync(input,JSON.stringify(p));return spawnSync(process.execPath,['automation/scorer-approval/apply-approved-proposal.mjs'],{encoding:'utf8',env:{...process.env,DATA_PATH:data,PROPOSAL_PATH:input}});};
  writeFileSync(data,source);
  for(const p of [{...proposal,confirmedCorrectionAt:undefined},{...proposal,finalResultAuthority:false},{...proposal,recordedResult:undefined},{...proposal,recordedResult:{...proposal.recordedResult,scorersHome:'SOME OTHER PLAYER'}}]){
   const r=run(p);assert.notEqual(r.status,0,r.stdout);assert.equal(readFileSync(data,'utf8'),source);
  }
  const r=run(proposal);assert.equal(r.status,0,r.stderr);const updated=readFileSync(data,'utf8');
  assert.match(updated,/TONNY MSUKWA \(2골\), WALIKO MHANGO/);
  assert.equal(run(proposal).status,0);assert.equal(readFileSync(data,'utf8'),updated);
 }finally{rmSync(dir,{recursive:true,force:true});}
});


test('C-8 close spellings remain distinct without a verified repository alias',async()=>{
 const {historicalScorerIndex}=await import('./league-scorer-evidence.mjs');
 const unlinked=historicalScorerIndex('const nameAliases = {\n};',[]);
 assert.notEqual(unlinked.canonical('TONNY MSUKWA'),unlinked.canonical('TONY MSUKWA'));
 const linked=historicalScorerIndex('const nameAliases = {\n  "TONY MSUKWA": "TONNY MSUKWA"\n};',[]);
 assert.equal(linked.canonical('TONNY MSUKWA'),linked.canonical('TONY MSUKWA'));
});


test('D-4 operator-approved Chilumba spelling and conservative contextual identity, no cross-club or ambiguous merge',async()=>{
 const {contextualScorerNames}=await import('./league-scorer-evidence.mjs');
 const make=(name,home='Chilumba Barracks FC',other=[])=>({home,away:'Chipolopolo Boys FC',matchDate:'2026-11-28',goals:[{name,side:'home',count:2},...other]});
 const history={records:[],directoryNames:['TONNY MSUKWA']};
 assert.equal(contextualScorerNames(make('Tony Msukwa'),history)[0].name,'TONNY MSUKWA');
 assert.equal(contextualScorerNames(make('Tony Msukwa','Other FC'),history)[0].name,'Tony Msukwa');
 assert.equal(contextualScorerNames(make('Tony Msukwa'),{...history,directoryNames:['TONY MSUKWA','TONNY MSUKWA']})[0].name,'Tony Msukwa');
 assert.equal(contextualScorerNames(make('Tony Msukwa','Chilumba Barracks FC',[{name:'Tonny Msukwa',side:'home',count:1}]),history)[0].name,'Tony Msukwa');
 const base={records:[{name:'Daniel Banda',team:'other',date:'2026-11-01'}],directoryNames:['Daniel Banda']};
 assert.equal(contextualScorerNames(make('Danil Banda','Other FC'),base)[0].name,'Daniel Banda');
 assert.equal(contextualScorerNames(make('Banda Daniel','Other FC'),base)[0].name,'Daniel Banda');
 assert.equal(contextualScorerNames(make('Danil Banda','Other FC'),{...base,records:[...base.records,{name:'Danilo Banda',team:'other',date:'2026-11-02'}]})[0].name,'Danil Banda');
 assert.equal(contextualScorerNames(make('Danil Banda','Wrong FC'),base)[0].name,'Danil Banda');
 assert.equal(contextualScorerNames(make('Danil Banda','Other FC'),{...base,records:[...base.records,{name:'Daniel Banda',team:'wrong',date:'2026-11-02'}]})[0].name,'Danil Banda');
 assert.deepEqual(contextualScorerNames(make('Tony Msukwa'),history).map(g=>g.count),[2]);
});

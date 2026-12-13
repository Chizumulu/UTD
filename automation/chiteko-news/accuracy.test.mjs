import test from 'node:test';
import assert from 'node:assert/strict';
import {CLUB,channelId,diff,snapshot} from './engine.mjs';
import {renderArticle} from './article.mjs';
import {readSiteFile} from './site-source.mjs';
import {emptyLedger,getArchive,getFeed,readArticle,reconcile} from './ledger.mjs';
import {acknowledge,emptyCheckpoint,prepare} from './publication.mjs';
import {projectNews} from './popup-projection.mjs';

const A='2026-11-30T08:00:00.000Z',B='2026-11-30T10:00:00.000Z',C='2026-11-30T14:00:00.000Z',D='2026-11-30T15:00:00.000Z';
const first='A FC',second='B FC',third='C FC';
const teams=[CLUB,first,second,third].map(nameEn=>({nameEn}));
const fixture=(key,home,away,h,a,day='2026-11-20',extra={})=>({
 fixtureId:key,homeEn:home,awayEn:away,homeScore:h,awayScore:a,kickoffDate:day,kickoffTime:'15:00',...extra
});
const source=(matches,extra={})=>({leagueData:teams,roundsData:{round1:matches},...extra});
const scan=(ledger,input,at)=>reconcile(ledger,snapshot(input,{observedAt:at,previous:ledger.snapshot}),{
 acceptedAt:at,sourceComplete:true,teams:input.leagueData
});
const fixtureId=f=>'league:'+f.fixtureId;

test('repository replay verifies every staged result against the source and keeps unplayed fixtures silent',()=>{
 const input=readSiteFile();
 const leagueRows=Object.values({...input.scheduledRounds,...input.roundsData}).flat()
  .filter(f=>!f.byeKo&&!f.byeEn&&f.movedToWeek==null);
 const cupRows=input.cups.flatMap(c=>c.rounds.flatMap(round=>round.matches.map(match=>({cup:c.id,round:round.labelEn,match}))));
 const lastDate=[...leagueRows.map(f=>f.kickoffDate),...cupRows.map(f=>f.match.date)].filter(Boolean).sort().at(-1);
 const end=Date.parse(lastDate+'T00:00:00.000Z')+2*86_400_000;
 const time=offset=>new Date(end+offset*60_000).toISOString();
 const withoutResult=({homeScore,awayScore,winnerSide,pso,forfeit,...rest})=>rest;
 const withoutScores=rounds=>Object.fromEntries(Object.entries(rounds).map(([round,rows])=>[round,rows.map(withoutResult)]));
 const prior=structuredClone(input);
 prior.roundsData=withoutScores(prior.roundsData);
 prior.scheduledRounds=withoutScores(prior.scheduledRounds);
 prior.matchHighlights={};
 for(const cup of prior.cups)for(const round of cup.rounds){
  round.matches=round.matches.map(match=>({...withoutResult(match),highlight:undefined}));
 }
 const commit='a'.repeat(40);
 const stage=(state,source,at)=>prepare(state,{source,sourceCommit:commit,observedAt:at,sourceComplete:true});
 const baseline=stage(emptyCheckpoint(),prior,time(0));
 assert.equal(baseline.ledger.articles.length,0);
 const accept=state=>acknowledge(state,{sourceCommit:commit,pagesCommit:'b'.repeat(40),
  availableAt:state.stage.generatedAt,body:state.stage.body});
 const replay=stage(accept(baseline),input,time(1));
 const atoms=replay.ledger.snapshot.facts;
 const archive=getArchive(replay.ledger,{limit:1000});
 const bySource=new Map(replay.ledger.articles.map(row=>[row.sourceFactId,row]));
 const expectedFixtures=new Set();
 const count={league:0,faCup2627:0,mmbelwaCup:0,forfeit:0,winnerOnly:0,shootout:0,video:0,unplayed:0};
 function check(id,raw,competition){
  const article=bySource.get(id)?.article;
  const fact=atoms.find(f=>f.id===id);
  if(raw.postponed||((raw.homeScore==null||raw.awayScore==null)&&!raw.winnerSide)){
   assert.ok(!fact?.result,id);
   assert.equal(article,undefined,id);
   count.unplayed++;
   return;
  }
  assert.ok(fact?.result,id);
  assert.ok(article,id);
  expectedFixtures.add(id);
  count[competition]++;
  const {result}=fact;
  if(raw.homeScore==null&&raw.awayScore==null){
   assert.deepEqual(result,{kind:'winner-only',score:null,pso:null,winner:raw.winnerSide},id);
   assert.match(article.en.subtitle,/score unknown/,id);
   assert.doesNotMatch(article.ko.paragraphs.join(' '),/\d+-\d+|다음 라운드 진출/,id);
   count.winnerOnly++;
   return;
  }
  assert.deepEqual(result.score,[raw.homeScore,raw.awayScore],id);
  if(raw.forfeit){
   assert.equal(result.kind,'forfeit',id);
   assert.match(article.en.subtitle,/Administrative result/,id);
   assert.doesNotMatch(article.ko.paragraphs.join(' '),/등록된 치주물루 득점자/,id);
   count.forfeit++;
   return;
  }
  const score=raw.homeScore+'-'+raw.awayScore;
  assert.ok(article.ko.subtitle.includes(score),id);
  assert.ok(article.en.subtitle.includes(score),id);
  let expectedWinner=raw.homeScore>raw.awayScore?'home':raw.awayScore>raw.homeScore?'away':null;
  if(raw.pso!=null&&raw.pso!==''){
   assert.notEqual(competition,'league',id);
   assert.equal(raw.homeScore,raw.awayScore,id);
   assert.match(raw.pso,/^\d+\s*:\s*\d+$/,id);
   const penalties=raw.pso.split(':').map(Number);
   assert.ok(penalties.every(n=>Number.isSafeInteger(n)&&n>=0),id);
   assert.notEqual(penalties[0],penalties[1],id);
   assert.deepEqual(result.pso,penalties,id);
   expectedWinner=penalties[0]>penalties[1]?'home':'away';
   const winnerFirst=(expectedWinner==='home'?penalties:[...penalties].reverse()).join('-');
   assert.ok(article.ko.title.includes('승부차기 '+winnerFirst),id);
   assert.ok(article.en.title.includes(winnerFirst+' on penalties'),id);
   count.shootout++;
  }else assert.equal(result.pso,null,id);
  if(raw.winnerSide!=null)assert.equal(raw.winnerSide,expectedWinner,id);
  assert.equal(result.winner,expectedWinner,id);
  assert.equal(article.eventDate,raw.kickoffDate??raw.date??null,id);
 }
 for(const raw of leagueRows)check(fixtureId(raw),raw,'league');
 // Explicit bracket IDs can coexist with stable, already published article IDs.
 // Keep these expected identities independent of the engine's migration map.
 const northernFaPublishedIds=new Map([
  ['north-r1-1','pair-0d988b72961b873664a91dec'],
  ['north-r1-2','pair-ef4982698f2bdcb37effab40'],
  ['north-r1-3','pair-977dd7f29ba1d14ea3f27c38'],
  ['north-r1-4','pair-2bbeb97618fedfb8413533ad'],
  ['north-r1-5','pair-7a46ca5f48be456590801056'],
  ['north-r1-7','pair-45feeeb2e18d79e68fe28155'],
  ['north-r1-8','pair-ce9f690effd03ca9f8e7a7dc'],
 ]);
 for(const {cup,round,match} of cupRows){
  const publishedId=cup==='faCup2627'?northernFaPublishedIds.get(match.id):undefined;
  const key=publishedId??match.id;
  const fact=atoms.find(f=>f.competition===cup&&f.round===round&&
   (key?f.id===cup+':'+key:f.home===match.home&&f.away===match.away));
  if(publishedId){
   assert.ok(fact?.resolved,[cup,round,match.id,publishedId].join('/'));
   assert.deepEqual([fact.home,fact.away],[match.home,match.away],publishedId);
  }
  if(!fact?.resolved){
   assert.ok(!fact?.result,[cup,round,match.id].join('/'));
   continue;
  }
  check(fact.id,match,cup);
 }
 for(const fact of atoms.filter(f=>f.kind==='video')){
  const row=bySource.get(fact.id);
  assert.deepEqual(row.article.links,[{kind:'video',url:'https://www.youtube.com/watch?v='+fact.videoId}]);
  assert.equal(row.article.videoUploadedAt,null);
  if(!fact.fixtureIds.length)assert.doesNotMatch(row.article.en.paragraphs.join(' '),/Linked fixture:/);
  count.video++;
 }
 assert.deepEqual(new Set(archive.filter(a=>['league','faCup2627','mmbelwaCup'].includes(a.competition)&&!a.id.startsWith('analysis:')).map(a=>a.id)),expectedFixtures);
 // Non-match articles have their own evidence and must not be counted as fixture results.
 const approvedTransfers=atoms.filter(f=>f.kind==='transfer'&&f.publishable&&f.backfill);
 assert.deepEqual(new Set(archive.filter(a=>a.competition==='transfer').map(a=>a.id)),new Set(approvedTransfers.map(f=>f.id)));
 for(const f of approvedTransfers){
  const a=bySource.get(f.id)?.article;
  assert.equal(a.type,'transfer');assert.equal(a.importance,'high');assert.ok(a.ko.title.includes(f.nameKo));
  if(f.videoId)assert.ok(a.links.some(l=>l.url==='https://www.youtube.com/watch?v='+f.videoId));
 }
 assert.ok(count.league>100&&count.faCup2627>0&&count.video>0&&count.unplayed>0);
 const feed=JSON.parse(replay.stage.body);
 assert.equal(feed.preview,true);
 assert.ok(feed.articles.length>8);
 assert.ok(feed.articles.every(a=>!('evidence' in a)&&!('sourceFact' in a)&&!('history' in a)));
 const next=stage(accept(replay),input,time(2));
 assert.deepEqual(diff(replay.ledger.snapshot,next.ledger.snapshot),[]);
 assert.deepEqual(next.ledger.articles,replay.ledger.articles);
 assert.equal(next.stage.digest,replay.stage.digest);
 console.log(JSON.stringify({accuracyReplay:count,articles:archive.length,feedCards:feed.articles.length}));
});

test('a pre-kickoff score cannot become a result solely with the passage of time',()=>{
 const early=fixture('early',CLUB,first,2,1,'2026-11-30');
 const dateOnly=fixture('date-only',second,third,3,2,'2026-12-01',{kickoffTime:null});
 const award=fixture('award',first,third,3,0,'2026-12-03',{forfeit:true});
 const s=snapshot(source([early,dateOnly,award]),{observedAt:B});
 assert.equal(s.facts.find(f=>f.id===fixtureId(early)).result,null);
 assert.equal(s.facts.find(f=>f.id===fixtureId(dateOnly)).result,null);
 assert.equal(s.facts.find(f=>f.id===fixtureId(award)).result.kind,'forfeit');
 assert.ok(s.issues.some(i=>i.code==='future-match-score'&&i.id===fixtureId(early)));
 const later=snapshot(source([early,dateOnly,award]),{observedAt:C,previous:s});
 assert.equal(later.facts.find(f=>f.id===fixtureId(early)).result,null);
 assert.deepEqual(diff(s,later),[]);
 const revised=snapshot(source([{...early,homeScore:3},dateOnly,award]),{observedAt:D,previous:later});
 assert.deepEqual(diff(later,revised).map(e=>[e.id,e.type,e.fact.result.score]),[[fixtureId(early),'result',[3,1]]]);
});

test('invalid shootout and winner rows cannot yield final claims in either cup',()=>{
 const cup=(id,match)=>({id,rounds:[{labelEn:'Round 1',matches:[{home:first,away:second,...match}]}]});
 const cases=[
  {id:'a',homeScore:0,awayScore:0,pso:'5:5'},
  {id:'b',homeScore:1,awayScore:1,pso:'3-4'},
  {id:'c',homeScore:2,awayScore:1,pso:'4:2'},
  {id:'d',homeScore:3,awayScore:0,winnerSide:'unknown'},
  {id:'e',winnerSide:'away',pso:'4:5'},
  {id:'f',homeScore:0,awayScore:0,forfeit:true},
  {id:'g',homeScore:0,awayScore:0,pso:'4:5',winnerSide:'away'},
  {id:'h',winnerSide:'home'},
  {id:'i',homeScore:0,awayScore:0},
  {id:'j',homeScore:0,awayScore:0,pso:'4:2'},
  {id:'k',homeScore:2,awayScore:2,pso:'4:5'},
  {id:'l',homeScore:1,awayScore:1,pso:'5:4',winnerSide:'away'}
 ];
 for(const id of ['faCup2627','mmbelwaCup']){
  for(const match of cases){
   const prior=source([],{cups:[cup(id,{id:match.id})]});
   const changed=source([],{cups:[cup(id,match)]});
   const state=scan(scan(emptyLedger(),prior,A),changed,B);
   const article=readArticle(state,id+':'+match.id);
   if(['g','j','k'].includes(match.id)){
    const expected=match.pso.split(':').map(Number);
    const winner=expected[0]>expected[1]?'home':'away';
    const fact=state.snapshot.facts.find(f=>f.id===id+':'+match.id);
    assert.deepEqual(fact.result,{kind:'score',score:[match.homeScore,match.awayScore],pso:expected,winner});
    assert.match(article.en.title,match.id==='j'?/4-2 on penalties/:/5-4 on penalties/);
    assert.ok(article.en.subtitle.includes(match.homeScore+'-'+match.awayScore));
   }
   else if(match.id==='h')assert.match(article.en.subtitle,/score unknown/);
   else if(match.id==='i')assert.match(article.en.paragraphs.join(' '),/No shootout result or winner has been confirmed/);
   else assert.equal(article,null,id+':'+match.id);
  }
 }
});

test('unreconciled scorer notes are withheld without changing a verified score',()=>{
 const raw=fixture('result',CLUB,first,2,1);
 const before=snapshot(source([{...raw,homeScore:null,awayScore:null}]),{observedAt:A});
 const render=scorers=>{
  const next=snapshot(source([{...raw,scorersHome:scorers}]),{observedAt:B,previous:before});
  return renderArticle(diff(before,next)[0],{context:next}).article;
 };
 for(const text of ['PLAYER A (3골)','PLAYER A, player a','PLAYER A, PLAYER B, PLAYER C']){
  const article=render(text);
  assert.match(article.en.title,/2-1/);
  assert.doesNotMatch(article.ko.paragraphs.join(' '),/PLAYER/);
 }
 assert.match(render('PLAYER A (PK), PLAYER B').ko.paragraphs.join(' '),/PLAYER A \(PK\)/);
 assert.match(render('PLAYER A').en.paragraphs.join(' '),/PLAYER A/);
});

test('a video keeps its registered link without opponent art when the fixture context is unverified',()=>{
 const id='AbCdEf12345',url='https://youtu.be/'+id;
 const row=fixture('club-opponent',CLUB,first,3,0);
 const earlier=scan(emptyLedger(),source([row]),A);
 const listed=raw=>source([raw],{matchHighlights:{round1:url},videos:[{
  id,channel:channelId,title:'Club upload',published:'2026-11-30T09:00:00.000Z'
 }]});
 const active=scan(earlier,listed(row),B);
 assert.deepEqual(projectNews(active,{now:B}).articles.find(a=>a.id==='video:'+id).teams,[CLUB,first]);
 const corrected=scan(active,listed({...row,forfeit:true}),C);
 const article=projectNews(corrected,{now:C}).articles.find(a=>a.id==='video:'+id);
 assert.deepEqual(article.teams,[]);
 assert.doesNotMatch(article.en.paragraphs.join(' '),/Linked fixture:/);
 assert.equal(article.links[0].url,'https://www.youtube.com/watch?v='+id);
 assert.equal(article.publishedAt,B);
});

test('kickoff corrections hold archived form claims and keep the result available',()=>{
 const played=[
  fixture('win-one',CLUB,first,1,0,'2026-11-18'),
  fixture('win-two',CLUB,second,2,0,'2026-11-21'),
  fixture('win-three',CLUB,third,2,0,'2026-11-24')
 ];
 const baseline=scan(emptyLedger(),source(played.slice(0,2)),A);
 const active=scan(baseline,source(played),B);
 const id='analysis:league:form:'+CLUB;
 assert.equal(readArticle(active,id).type,'winning-streak');
 const extra=fixture('others',second,third,0,0,'2026-11-29');
 const archived=scan(active,source([...played,extra]),C);
 assert.equal(readArticle(archived,id).status,'archived');
 const corrected=scan(archived,source([...played.slice(0,2),{...played[2],kickoffDate:'2026-11-23'},extra]),D);
 assert.equal(readArticle(corrected,id).status,'held');
 assert.equal(getArchive(corrected).some(a=>a.id===id),false);
 assert.equal(corrected.articles.find(a=>a.id===id).reason,'league-kickoff-corrected');
 const result=readArticle(corrected,fixtureId(played[2]));
 assert.equal(result.status,'active');
 assert.equal(result.eventDate,'2026-11-23');
 assert.equal(result.publishedAt,B);
 assert.equal(result.visibleSince,B);
});

test('chase preview loses eligibility at CAT kickoff and is held when the next fixture changes',()=>{
 const old=[
  fixture('1',first,second,2,0,'2026-11-01'),fixture('2',first,third,1,0,'2026-11-02'),
  fixture('3',first,CLUB,1,0,'2026-11-03'),fixture('4',CLUB,second,1,0,'2026-11-04'),
  fixture('5',CLUB,third,1,0,'2026-11-05'),fixture('6',CLUB,second,0,1,'2026-11-06')
 ];
 const next=fixture('future',CLUB,third,null,null,'2026-12-01');
 const addition=fixture('added',CLUB,first,0,0,'2026-11-29');
 const prev=scan(emptyLedger(),source([...old,next]),A);
 const active=scan(prev,source([...old,next,addition]),B);
 const id='analysis:league:club-chase';
 assert.equal(readArticle(active,id).status,'active');
 assert.equal(getFeed(active,{now:'2026-12-01T12:59:59.999Z',limit:30}).some(a=>a.id===id),true);
 assert.equal(getFeed(active,{now:'2026-12-01T13:00:00.000Z',limit:30}).some(a=>a.id===id),false);
 const corrected=scan(active,source([...old,addition,{...next,postponed:true}]),C);
 assert.equal(readArticle(corrected,id).status,'held');
 assert.equal(getArchive(corrected).some(a=>a.id===id),false);
 const ambiguous=fixture('same-time',CLUB,second,null,null,'2026-12-01');
 const ambiguousState=scan(prev,source([...old,next,addition,ambiguous]),B);
 assert.equal(readArticle(ambiguousState,id),null);
});

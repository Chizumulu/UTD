import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {compileHeadlineProjection,makeHeadlineCandidates,scoreHeadline,validateHeadlineCandidate} from './headline-engine.mjs';
import {extractHeadlineEvidence,headlineContext} from './headline-evidence.mjs';
import {readSiteFile} from './site-source.mjs';
import {renderArticle} from './article.mjs';
import {snapshot} from './engine.mjs';
import {applyHeadlineProjection,newBadgeUntil,validatePublicFeed} from '../../chiteko-public-feed.js';

const root=new URL('../../',import.meta.url);
const source=readSiteFile(new URL('data.js',root));
const bytes=readFileSync(new URL('chiteko-news-feed.json',root));
const digest=createHash('sha256').update(bytes).digest('hex');
const real=validatePublicFeed(JSON.parse(bytes));
const now='2026-12-04T00:00:00.000Z',accepted='2026-12-03T22:00:00.000Z';
const publicArticle=(a,ko=a.ko)=>({
 id:a.id,type:a.type,competition:a.competition,club:a.club,points:a.points??60,importance:'medium',status:'active',
 acceptedAt:accepted,firstPublishedAt:now,updatedAt:accepted,visibleSince:accepted,ko,en:a.en,
 links:a.links,teams:a.teams,eventDate:a.eventDate,videoUploadedAt:a.videoUploadedAt
});
const raw=(id,home,away,date,extra={})=>({
 fixtureId:id,homeEn:home.nameEn,awayEn:away.nameEn,homeKo:home.nameKo,awayKo:away.nameKo,kickoffDate:date,kickoffTime:'15:00',...extra
});
const chiz={nameEn:'Chizumulu United FC',nameKo:'치주물루 유나이티드 FC'};
const ek={nameEn:'Ekwendeni FC',nameKo:'에크웬데니 FC'};
const raiply={nameEn:'Raiply FC',nameKo:'라이플리 FC'};
const mafu={nameEn:'Mafu Stars FC',nameKo:'마푸 스타즈 FC'};
const closed={
 leagueData:[chiz,ek,raiply,mafu],cups:[],matchHighlights:{},scheduledRounds:{round2:[
  raw('test.ek-chiz',ek,chiz,'2026-12-06',{postponed:true}),
  raw('test.raiply-chiz',raiply,chiz,'2026-12-12')
 ]},roundsData:{round1:[
  raw('test.chiz-mafu',chiz,mafu,'2026-11-29',{homeScore:3,awayScore:0,forfeit:true}),
  raw('test.raiply-mafu',raiply,mafu,'2026-11-29',{homeScore:4,awayScore:0,scorersHome:'DAVIE NGOMA (4골)'})
 ]}
};
const facts=snapshot(closed,{observedAt:now});
function fromRule(key,type){
 const f=facts.facts.find(v=>v.id==='league:'+key);
 const article=renderArticle({id:f.id,type,fact:f},{context:facts}).article;
 assert.ok(article);
 return publicArticle({...article,teams:[f.home,f.away]});
}
const rank=publicArticle({
 id:'analysis:league:rank:'+chiz.nameEn,type:'rank-change',competition:'league',club:true,
 teams:[chiz.nameEn],links:[],eventDate:null,videoUploadedAt:null,
 ko:{title:'치주물루 유나이티드, 4위에서 2위로 상승',subtitle:'10경기 20점',paragraphs:['직전 데이터와 비교해 순위가 2계단 올랐다.']},
 en:{title:'Chizumulu United rise from 4 to 2',subtitle:'Recorded table',paragraphs:['The recorded rank rose by 2 places since the preceding snapshot.']}
});
const makeFeed=articles=>({generatedAt:now,preview:false,articles,archive:articles});

test('current release is fully assessed and reruns are deterministic without network or publication changes',t=>{
 const network=t.mock.method(globalThis,'fetch',()=>{throw Error('Unexpected network request');});
 const before=JSON.stringify(real);
 const audit=compileHeadlineProjection(real,source,digest);
 assert.deepEqual(compileHeadlineProjection(real,source,digest),audit);
 assert.equal(audit.total,new Set([...real.articles,...real.archive].map(a=>a.id)).size);
 assert.equal(audit.changed+audit.kept,audit.total);
 // Emit the actual before/after review for the complete frozen public feed in CI.
 for(const row of audit.audit)console.log('HEADLINE_REVIEW '+JSON.stringify(row));
 console.log('HEADLINE_REVIEW_TOTAL '+JSON.stringify({total:audit.total,changed:audit.changed,kept:audit.kept}));
 const adjusted=applyHeadlineProjection(real,digest,audit.projection);
 assert.equal(JSON.stringify(real),before);
 assert.equal(adjusted.revision,real.revision);
 const edits=new Set();
 for(const entry of audit.audit){
  if(!entry.changed)continue;
  assert.ok(entry.selected.total>entry.baseline.total);
  assert.ok(entry.candidates<=16);
  assert.ok(!edits.has(entry.after));
  edits.add(entry.after);
 }
 for(const collection of ['articles','archive']){
  assert.deepEqual(adjusted[collection].map(a=>a.id),real[collection].map(a=>a.id));
  for(let i=0;i<real[collection].length;i++){
   const {ko,headlineOriginal,...rest}=adjusted[collection][i],original=real[collection][i];
   const {ko:originalCopy,...originalFields}=original;
   assert.deepEqual(rest,originalFields);
   assert.deepEqual(ko.paragraphs,originalCopy.paragraphs);
   if(headlineOriginal)assert.deepEqual(headlineOriginal,{title:original.ko.title,subtitle:original.ko.subtitle});
   assert.equal(newBadgeUntil(adjusted[collection][i],false,Date.parse(real.generatedAt)),
    newBadgeUntil(original,false,Date.parse(real.generatedAt)));
  }
 }
 assert.strictEqual(applyHeadlineProjection(real,'b'.repeat(64),audit.projection),real);
 assert.strictEqual(applyHeadlineProjection(real,digest,{...audit.projection,edits:[{id:real.archive[0].id,title:null}]}),real);
 assert.equal(network.mock.callCount(),0);
});

test('forfeit, away postponement, verified preview and rank require aligned evidence',()=>{
 const posts=[fromRule('test.chiz-mafu','result'),fromRule('test.ek-chiz','schedule'),fromRule('test.raiply-chiz','schedule'),rank];
 const feed=makeFeed(posts),ctx=headlineContext(feed,closed,posts);
 const evidence=posts.map(article=>extractHeadlineEvidence(article,ctx));
 assert.deepEqual(evidence.map(e=>e.kind),['forfeit','postponed','fixture','rank']);
 const [admin,delayed,preview,standing]=evidence;
 assert.equal(admin.points,3);
 assert.equal(delayed.club.side,'원정');
 assert.equal(delayed.pending,true);
 assert.equal(preview.date,'2026-12-12');
 assert.equal(standing.change,2);
 const best=compileHeadlineProjection(feed,closed,digest).audit;
 assert.match(best.find(row=>row.id===posts[0].id).after,/3-0 몰수승/);
 assert.ok(best.some(row=>/원정.*연기.*미정/.test(row.after)));
 assert.ok(best.some(row=>/12월 12일/.test(row.after)));
 assert.ok(best.some(row=>/2위.*2계단|2계단.*2위/.test(row.after)));
 for(const [index,text] of [[0,'9-0'],[1,'가짜 구단'],[2,'12월 13일'],[3,'8계단']]){
  const target=evidence[index],candidate=makeHeadlineCandidates(target)[0];
  assert.ok(validateHeadlineCandidate(candidate,target));
  assert.equal(validateHeadlineCandidate({...candidate,title:candidate.title+' '+text},target),false);
 }
 const falsified={...rank,figures:[{kind:'rank',before:9,after:2}]};
 assert.equal(extractHeadlineEvidence(falsified,ctx),null);
 assert.equal(extractHeadlineEvidence({...posts[0],teams:[chiz.nameEn,ek.nameEn]},ctx),null);
 const pending={...posts[2],eventDate:'2026-12-13'};
 assert.equal(extractHeadlineEvidence(pending,ctx),null);
 assert.equal(extractHeadlineEvidence({...posts[0],hybridCopy:true},ctx),null);
 const reviewed={...posts[0],ko:{...posts[0].ko,title:'잘 쓰인 구단 기사 제목'}};
 assert.equal(compileHeadlineProjection(makeFeed([reviewed]),closed,digest).changed,0);
});

test('video quotes and report numbers are carried only by their matching templates',()=>{
 const caption='호수의 하루, 구단 이야기';
 const video=publicArticle({id:'video:h2xBSNZxSSw',type:'video',competition:'video',club:true,teams:[],
  links:[{kind:'video',url:'https://www.youtube.com/watch?v=h2xBSNZxSSw'}],eventDate:null,videoUploadedAt:accepted,
  ko:{title:'치주물루 구단 채널, 새로운 영상 공개',subtitle:caption,paragraphs:['영상 제목: '+caption,'영상 업로드 시각(UTC): '+accepted]},
  en:{title:'New video on the Chizumulu club channel',subtitle:caption,paragraphs:['Video title: '+caption]}});
 const feed=makeFeed([video]),audit=compileHeadlineProjection(feed,closed,digest);
 assert.equal(audit.changed,1);
 assert.match(audit.audit[0].after,/호수의 하루/);
 assert.equal(audit.projection.edits[0].subtitle,'치주물루 구단 채널');
 const wrong={...video,ko:{...video.ko,subtitle:'다른 영상'}};
 assert.equal(compileHeadlineProjection(makeFeed([wrong]),closed,digest).changed,0);
 const candidates=[
  {kind:'result',winner:'치주물루',opponent:'마푸',result:'2-1',scorer:'김선수 2골',margin:1},
  {kind:'weekly',round:12,forfeits:2,points:6,games:6,goals:25},
  {kind:'monthly',year:2026,month:11,clubGames:3,points:4,games:23,goals:74},
  {kind:'roundup',league:'음벨와컵',scheduled:true,count:3,start:'2026-12-05',end:'2026-12-06',pair:'가·나전',
   opening:{start:'2026-12-05',registered:41,prize:'800만 콰차'}}
 ];
 for(const e of candidates){
  const variants=makeHeadlineCandidates(e);
  assert.ok(variants.length>=2&&variants.length<=16);
  assert.equal(variants.length,new Set(variants.map(c=>c.title)).size);
  for(const v of variants)assert.ok(validateHeadlineCandidate(v,e));
  const score=scoreHeadline(variants[0].title,e);
  assert.equal(score.accuracy,30);
  assert.ok(score.total<=100);
 }
});

test('undated cup pairings and distinct result states use evidence-only headline families',()=>{
 const teamA={home:'Chipolopolo Boys FC',homeKo:'치폴로폴로 보이즈 FC',away:'Kapotolora FC',awayKo:'카포톨로라 FC'};
 const cupSite={...closed,cups:[{id:'mmbelwaCup',rounds:[{labelEn:'Round 2',matches:[
  {id:'test-pair',...teamA},
  {id:'test-pk',...teamA,date:'2026-12-02',homeScore:1,awayScore:1,pso:'4:5'},
  {id:'test-winner',...teamA,date:'2026-12-02',winnerSide:'away'},
  {id:'test-draw',...teamA,date:'2026-12-02',homeScore:0,awayScore:0},
  {id:'test-win',...teamA,date:'2026-12-02',homeScore:1,awayScore:3}
 ]}]}]};
 const context=snapshot(cupSite,{observedAt:now});
 const posts=['test-pair','test-pk','test-winner','test-draw','test-win'].map((key,i)=>{
  const f=context.facts.find(f=>f.id==='mmbelwaCup:'+key);
  return publicArticle({...renderArticle({id:f.id,type:i===0?'fixture':'qualifier',fact:f},{context}).article,teams:[f.home,f.away]});
 });
 const feed=makeFeed(posts),ctx=headlineContext(feed,cupSite,posts);
 const evidence=posts.map(a=>extractHeadlineEvidence(a,ctx));
 assert.deepEqual(evidence.map(e=>e?.kind),['pairing','penalties','winner-only','draw','result']);
 assert.equal(evidence[1].penalty,'5-4');
 assert.equal(evidence[1].result,'1-1');
 assert.equal(evidence[4].result,'3-1');
 const projected=compileHeadlineProjection(feed,cupSite,digest);
 assert.match(projected.audit.find(row=>row.id===posts[0].id).after,/2라운드.*(?:성사|확정)|2라운드.*대진/);
 for(const e of evidence){
  const variants=makeHeadlineCandidates(e);
  assert.ok(variants.length>=3);
  for(const c of variants){
   assert.ok(validateHeadlineCandidate(c,e));
   assert.equal(validateHeadlineCandidate({...c,title:c.title+' 가짜 정보'},e),false);
   if(e.kind==='pairing')assert.doesNotMatch(c.title,/\d{1,2}월|\d+:\d+|일정 확정|승리/);
   if(e.kind==='winner-only')assert.doesNotMatch(c.title,/\d+-\d+/);
   if(e.kind==='penalties')assert.match(c.title,/승부차기.*5-4/);
  }
 }
 const bad={...posts[0],en:{...posts[0].en,paragraphs:['Unverified pairing.']}};
 assert.equal(extractHeadlineEvidence(bad,ctx),null);
 assert.equal(extractHeadlineEvidence({...posts[0],hybridCopy:true},ctx),null);
 const livePair=real.articles.find(a=>a.id==='mmbelwaCup:mmbelwa-r2-1'&&a.type==='fixture'&&a.eventDate===null);
 if(livePair&&livePair.ko.title.endsWith('일정 미확정')){
  const output=compileHeadlineProjection(real,source,digest);
  assert.ok(output.projection.edits.some(a=>a.id===livePair.id&&/성사|대진 확정/.test(a.title)));
 }
});

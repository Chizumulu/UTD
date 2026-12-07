import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshot,diff,importance,selectStories,youtubeId,normalizeVideoFeed,channelId,CLUB,fingerprint} from './engine.mjs';
import {readSiteFile} from './site-source.mjs';
const A='2026-11-30T08:00:00Z',B='2026-11-30T09:00:00Z',C='2026-11-30T10:00:00Z';
const fixture={fixtureId:'utd-2026.club.other',homeEn:CLUB,homeKo:'치주물루',awayEn:'Other FC',awayKo:'상대',kickoffDate:'2026-11-29',kickoffTime:'15:00'};
const video={id:'AbCdEf12345',channel:channelId,title:'구단 새 영상',published:'2026-11-30T08:30:00Z'};
const input=(m=fixture,extra={})=>({leagueData:[{nameEn:CLUB},{nameEn:'Other FC'},{nameEn:'Third FC'}],roundsData:{round1:[m]},scheduledRounds:{},...extra});
const s=(i,p=null,t=B)=>snapshot(i,{previous:p,observedAt:t});
const baseline=i=>s(i,null,A);
const change=(m,n)=>{const p=baseline(input(m));return diff(p,s(input(n),p));};
const cup=(m,id='faCup2627')=>[{id,rounds:[{labelEn:'Play-off',matches:[{id:'fixture-1',home:'A FC',away:'B FC',...m}]}]}];
test('initial baseline is silent, no mutation',()=>{const x=input();const before=JSON.stringify(x);const p=baseline(x);assert.deepEqual(diff(null,p),[]);assert.equal(JSON.stringify(x),before);});
test('0-0 is a completed result',()=>{const e=change(fixture,{...fixture,homeScore:0,awayScore:0})[0];assert.equal(e.type,'result');assert.deepEqual(e.fact.result.score,[0,0]);assert.equal(e.fact.result.winner,null);assert.equal(e.level,'high');});
test('partial negative and postponed scores are not results',()=>{for(const m of [{homeScore:1},{homeScore:-1,awayScore:0},{homeScore:1,awayScore:0,postponed:true}])assert.equal(s(input({...fixture,...m})).facts[0].result,null);});
test('forfeit cannot yield scorers',()=>{const f=s(input({...fixture,homeScore:3,awayScore:0,forfeit:true,scorersHome:'Player'})).facts[0];assert.equal(f.result.kind,'forfeit');assert.equal(f.scorers,null);});
test('scorer enrichment shares fixture ID and suppresses unknown and opposing names',()=>{const m={...fixture,homeScore:3,awayScore:1,scorersHome:'미상',scorersAway:'Other player'};const e=change(m,{...m,scorersHome:'Club player'})[0];assert.equal(e.type,'scorers');assert.equal(e.id,'league:'+fixture.fixtureId);assert.equal(e.fact.scorers.text,'Club player');assert.ok(!JSON.stringify(e.fact).includes('Other player'));});
test('score correction and withdrawal',()=>{const m={...fixture,homeScore:1,awayScore:0};assert.equal(change(m,{...m,homeScore:2})[0].type,'correction');assert.equal(change(m,fixture)[0].type,'withdrawal');});
test('move uses stable fixture identity, not duplicate',()=>{const p=baseline(input(fixture));const x=input({...fixture,movedToWeek:2},{scheduledRounds:{round2:[{...fixture,kickoffDate:'2026-12-01',movedFromWeek:1}]}});const n=s(x,p);assert.equal(n.facts.length,1);assert.equal(diff(p,n)[0].type,'schedule');});
test('conflicting same ID quarantined',()=>{const n=s(input(fixture,{scheduledRounds:{round2:[{...fixture,homeScore:2,awayScore:0}]}}));assert.equal(n.facts.length,0);assert.equal(n.issues[0].code,'conflicting-id');});
test('winner-only FA and Mmbelwa use null score; later score is correction',()=>{for(const id of ['faCup2627','mmbelwaCup']){const a=baseline(input(fixture,{cups:cup({},id)}));const b=s(input(fixture,{cups:cup({winnerSide:'away'},id)}),a);const e=diff(a,b)[0];assert.equal(e.type,'qualifier');assert.equal(e.fact.result.score,null);assert.equal(e.fact.result.winner,'away');const c=s(input(fixture,{cups:cup({homeScore:0,awayScore:2},id)}),b,C);assert.equal(diff(b,c)[0].type,'correction');}});
test('PSO and unresolved candidate safety',()=>{const f=s(input(fixture,{cups:cup({homeScore:1,awayScore:1,pso:'4:5'})})).facts.find(x=>x.competition==='faCup2627');assert.deepEqual(f.result.pso,[4,5]);assert.equal(f.result.winner,'away');const x=s(input(fixture,{cups:cup({away:'A / B winner',winnerSide:'away'})})).facts.find(x=>x.competition==='faCup2627');assert.equal(x.result,null);assert.equal(x.resolved,false);});
test('conflicting explicit winner rejected',()=>{const f=s(input(fixture,{cups:cup({homeScore:2,awayScore:0,winnerSide:'away'})})).facts.find(x=>x.competition==='faCup2627');assert.equal(f.result,null);});
test('video URL canonical and strict host',()=>{for(const url of ['https://youtu.be/'+video.id+'?t=3','https://www.youtube.com/watch?v='+video.id,'https://youtube.com/shorts/'+video.id])assert.equal(youtubeId(url),video.id);for(const url of ['https://youtube.com.evil/watch?v='+video.id,'http://youtu.be/'+video.id,'https://evil@youtu.be/'+video.id,'https://youtube.com/watch?v='+video.id+'&v=other'])assert.equal(youtubeId(url),null);});
test('ordinary channel upload and replay/outage',()=>{const p=baseline(input());const n=s(input(fixture,{videos:[video]}),p);assert.equal(diff(p,n)[0].type,'video');assert.equal(n.facts.find(f=>f.kind==='video').uploadedAt,'2026-11-30T08:30:00.000Z');const outage=s(input(),n,C);assert.deepEqual(diff(n,outage),[]);});
test('RSS first then registered highlight dedup',()=>{const p=baseline(input());const n=s(input(fixture,{videos:[video]}),p);const h=s(input(fixture,{videos:[video],matchHighlights:{round1:'https://youtu.be/'+video.id+'?t=9'}}),n,C);assert.equal(h.facts.filter(x=>x.kind==='video').length,1);assert.equal(diff(n,h)[0].type,'highlight');assert.equal(diff(n,h)[0].id,diff(p,n)[0].id);});
test('registered first then RSS enrichment shares ID',()=>{const p=baseline(input());const n=s(input(fixture,{matchHighlights:{round1:'https://youtu.be/'+video.id}}),p);const h=s(input(fixture,{videos:[video],matchHighlights:{round1:'https://youtu.be/'+video.id}}),n,C);assert.equal(diff(p,n)[0].id,diff(n,h)[0].id);assert.equal(diff(n,h)[0].type,'video-update');});
test('old videos silent; late site link is news, not a new upload',()=>{const old={...video,published:'2026-11-01T00:00:00Z'};const p=baseline(input(fixture,{videos:[old]}));assert.deepEqual(diff(null,p),[]);const n=s(input(fixture,{videos:[old],matchHighlights:{round1:'https://youtu.be/'+video.id}}),p);assert.equal(diff(p,n)[0].type,'highlight');assert.equal(diff(p,n)[0].fact.uploadedAt,'2026-11-01T00:00:00.000Z');});
test('unseen old and foreign/future invalid videos excluded',()=>{const p=baseline(input());const n=s(input(fixture,{videos:[{...video,published:A},{...video,channel:'wrong'},{...video,published:C},{...video,id:'bad'}]}),p);assert.deepEqual(diff(p,n),[]);});
test('same video across different matches not falsely associated',()=>{const p=baseline(input());const n=s(input(fixture,{videos:[video],matchHighlights:{round1:'https://youtu.be/'+video.id},cups:cup({home:CLUB,highlight:'https://youtu.be/'+video.id})}),p);const f=n.facts.find(f=>f.kind==='video');assert.deepEqual(f.fixtureIds,[]);assert.ok(n.issues.some(i=>i.code==='ambiguous-video-fixture'));});
test('RSS parser reuses existing channel filter',()=>{const xml='<feed><entry><yt:videoId>'+video.id+'</yt:videoId><yt:channelId>'+channelId+'</yt:channelId><title>일반 영상 &amp; 소식</title><published>'+video.published+'</published></entry></feed>';assert.equal(normalizeVideoFeed(xml)[0].title,'일반 영상 & 소식');});
test('ranking keeps club priority and nonclub representation',()=>{const f={club:true};assert.ok(importance('result',f).points>importance('result',{club:false}).points);const es=Array.from({length:10},(_,i)=>({id:String(i),points:i<8?92:72,club:i<8}));const x=selectStories(es,6);assert.equal(x.length,6);assert.equal(x[0].club,true);assert.equal(x.filter(e=>!e.club).length,2);});
test('canonical order and stale predecessor',()=>{assert.equal(fingerprint({a:1,b:2}),fingerprint({b:2,a:1}));const p=s(input());assert.throws(()=>s(input(),p,A));});
test('nonclub scorer and lineup never emitted',()=>{const f=s(input({...fixture,homeEn:'Third FC',homeScore:1,awayScore:0,scorersHome:'Player'})).facts[0];assert.equal(f.club,false);assert.equal(f.scorers,null);assert.equal(f.lineup,null);});
test('actual repository snapshot: valid fixtures and historical video links; deterministic replay',()=>{const x=readSiteFile();const p=baseline(x);assert.ok(p.facts.filter(f=>f.competition==='league').length>=200);assert.ok(p.facts.filter(f=>f.competition==='mmbelwaCup').length>=29);const fa=p.facts.find(f=>f.id==='faCup2627:north-playoff-1');assert.equal(fa.result.kind,'score');assert.deepEqual(fa.result.score,[0,3]);assert.equal(fa.result.winner,'away');assert.ok(p.facts.filter(f=>f.kind==='video').length>=7);assert.equal(new Set(p.facts.map(f=>f.id)).size,p.facts.length);assert.deepEqual(diff(p,s(x,p)),[]);console.log(JSON.stringify({facts:p.facts.length,league:p.facts.filter(f=>f.competition==='league').length,fa:p.facts.filter(f=>f.competition==='faCup2627').length,mmbelwa:p.facts.filter(f=>f.competition==='mmbelwaCup').length,videos:p.facts.filter(f=>f.kind==='video').length,issues:p.issues}));});

test('ambiguous makeup round preserves registered video without inventing match',()=>{
 const other={...fixture,fixtureId:'utd-2026.club.third',awayEn:'Third FC',homeScore:3,awayScore:0,forfeit:true};
 const p=baseline(input());
 const n=s(input(fixture,{roundsData:{round1:[fixture,other]},matchHighlights:{round1:'https://youtu.be/'+video.id}}),p);
 const f=n.facts.find(x=>x.kind==='video');assert.ok(f);assert.equal(f.registered,true);assert.deepEqual(f.fixtureIds,[]);assert.ok(n.issues.some(x=>x.code==='ambiguous-highlight-round'));
});
test('actual registered highlight IDs are all preserved',()=>{
 const x=readSiteFile(),p=baseline(x);
 const ids=new Set(p.facts.filter(f=>f.kind==='video').map(f=>f.videoId));
 for(const url of Object.values(x.matchHighlights))assert.ok(ids.has(youtubeId(url)),url);
 const f=p.facts.find(f=>f.videoId==='zA_9akefq5M');assert.equal(f.registered,true);assert.deepEqual(f.fixtureIds,[]);
});

test('Northern FA bracket IDs preserve legacy article identity but do not alias a different matchup',()=>{
  const match={home:CLUB,away:'Chilumba Barracks FC'};
  const withRounds=(match,extra=[])=>input(fixture,{cups:[{id:'faCup2627',rounds:[
    {labelEn:'First Round – Regional',matches:[match]},...extra
  ]}]});
  const old=baseline(withRounds(match));
  const legacy='faCup2627:pair-2bbeb97618fedfb8413533ad';
  const next=s(withRounds({...match,id:'north-r1-4',date:'2026-12-13',homeScore:2,awayScore:1},[
    {labelEn:'Second Round – Regional',matches:[{id:'north-r2-4',home:CLUB,away:'Other FC',homeWinnerOf:'north-r1-4'}]}
  ]),old,'2026-12-14T08:00:00Z');
  assert.ok(old.facts.some(f=>f.id===legacy));
  assert.ok(next.facts.some(f=>f.id===legacy&&f.date==='2026-12-13'));
  assert.ok(!next.facts.some(f=>f.id==='faCup2627:north-r1-4'));
  assert.ok(next.facts.some(f=>f.id==='faCup2627:north-r2-4'));
  assert.deepEqual(next.editorial[legacy].confirmedNext,['faCup2627:north-r2-4']);
  assert.ok(s(withRounds({...match,id:'north-r1-4',away:'Different FC'})).facts.some(f=>f.id==='faCup2627:north-r1-4'));
});

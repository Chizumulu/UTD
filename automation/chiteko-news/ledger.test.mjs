import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {snapshot,CLUB,channelId} from './engine.mjs';
import {emptyLedger,reconcile,getFeed,getArchive,readArticle,TTL_MS} from './ledger.mjs';
import {LedgerStore,RevisionConflict} from './ledger-store.mjs';
const A='2026-11-30T08:00:00.000Z',B='2026-11-30T09:00:00.000Z',C='2026-11-30T10:00:00.000Z',D='2026-11-30T11:00:00.000Z';
const teams=[{nameEn:CLUB,nameKo:'치주물루 FC'},{nameEn:'Other FC',nameKo:'상대 FC'},{nameEn:'Third FC',nameKo:'제3 FC'}];
const fixture={fixtureId:'utd-2026.club.other',homeEn:CLUB,homeKo:'치주물루 FC',awayEn:'Other FC',awayKo:'상대 FC',kickoffDate:'2026-11-29',kickoffTime:'15:00'};
const input=(m=fixture,extra={})=>({leagueData:teams,roundsData:{round1:m?[m]:[]},scheduledRounds:{},...extra});
const ss=(i,t,p=null)=>snapshot(i,{observedAt:t,previous:p});
const options=t=>({acceptedAt:t,sourceComplete:true,teams});
const apply=(s,i,t,extra={})=>reconcile(s,ss(i,t,s.snapshot),{...options(t),...extra});
const baseline=(i=input())=>apply(emptyLedger(),i,A);
const result={...fixture,homeScore:3,awayScore:0};
const mid='league:'+fixture.fixtureId;
const active=()=>apply(baseline(),input(result),B);
const video={id:'AbCdEf12345',channel:channelId,title:'New video',published:'2026-11-30T08:30:00.000Z'};
const vid='video:'+video.id;
const cup=(m)=>[{id:'faCup2627',rounds:[{labelEn:'First Round – Regional',matches:[m]}]}];
const cm={home:CLUB,homeKo:'치주물루',away:'Other FC',awayKo:'상대'};
test('baseline is silent, first result fixed permanent ID and timestamp',()=>{const b=baseline(input(result));assert.equal(b.articles.length,0);const s=active();const a=readArticle(s,mid);assert.equal(a.id,mid);assert.equal(a.publishedAt,B);assert.equal(a.updatedAt,B);assert.equal(a.visibleSince,B);});
test('no-op replay and JSON restart do not change article times or revision on identical snapshot',()=>{const s=active();assert.deepEqual(reconcile(JSON.parse(JSON.stringify(s)),s.snapshot,options(C)),s);const n=apply(s,input(result),C);assert.equal(readArticle(n,mid).publishedAt,B);assert.equal(readArticle(n,mid).updatedAt,B);assert.equal(n.articles.length,1);});
test('scorer enrichment uses same ID and first time, no exposure reset',()=>{const s=apply(active(),input({...result,scorersHome:'Player'}),C);const a=readArticle(s,mid);assert.equal(a.publishedAt,B);assert.equal(a.updatedAt,C);assert.equal(a.visibleSince,B);assert.equal(s.articles.length,1);assert.match(a.ko.title,/득점자/);});
test('score correction revises same article and saves internal history',()=>{const s=apply(active(),input({...result,homeScore:2}),C);const a=readArticle(s,mid);assert.match(a.ko.title,/정정/);assert.equal(a.publishedAt,B);assert.equal(a.updatedAt,C);assert.equal(s.articles[0].history.length,1);assert.equal(getFeed(s,{now:C}).length,1);});
test('withdrawal candidate held, no leaked old text in feed or archive or detail',()=>{const s=apply(active(),input(fixture),C);assert.equal(readArticle(s,mid).status,'held');assert.equal(readArticle(s,mid).ko,undefined);assert.equal(getArchive(s).length,0);assert.equal(getFeed(s,{now:C}).length,0);});
test('later explicit confirmation survives unchanged replay',()=>{const held=apply(active(),input(fixture),C);const s=apply(held,input(fixture),D,{confirmedWithdrawals:[mid]});assert.equal(readArticle(s,mid).status,'withdrawn');assert.equal(readArticle(s,mid).publishedAt,B);});
test('partial source cannot alter ledger; invalid withdrawal rejected',()=>{const s=active(),n=ss(input(null),C,s.snapshot);assert.throws(()=>reconcile(s,n,{acceptedAt:C,teams}),/Complete source/);assert.throws(()=>apply(s,input(result),C,{confirmedWithdrawals:[mid]}),/Invalid withdrawal/);});
test('stale observation and same-time conflicting input rejected',()=>{const s=active();assert.throws(()=>apply(s,input(fixture),A));assert.throws(()=>apply(s,input(fixture),B),/Conflicting observation/);});
test('RSS first and highlight registration second retain one article ID',()=>{const s=apply(baseline(),input(fixture,{videos:[video]}),B);const n=apply(s,input(fixture,{videos:[video],matchHighlights:{round1:'https://youtu.be/'+video.id+'?t=4'}}),C);const a=readArticle(n,vid);assert.equal(n.articles.length,1);assert.equal(a.publishedAt,B);assert.equal(a.updatedAt,C);assert.equal(a.visibleSince,C);assert.match(a.ko.title,/하이라이트/);});
test('highlight first then RSS does not refresh highlight exposure',()=>{const links={matchHighlights:{round1:'https://youtu.be/'+video.id}};const s=apply(baseline(),input(fixture,links),B);const n=apply(s,input(fixture,{...links,videos:[video]}),C);assert.equal(n.articles.length,1);assert.equal(readArticle(n,vid).publishedAt,B);assert.equal(readArticle(n,vid).visibleSince,B);});
test('RSS outage does not remove or redate a video',()=>{const s=apply(baseline(),input(fixture,{videos:[video]}),B);const n=apply(s,input(),C);assert.equal(readArticle(n,vid).updatedAt,B);assert.equal(readArticle(n,vid).status,'active');});
test('video title changes update metadata but not freshness',()=>{const s=apply(baseline(),input(fixture,{videos:[video]}),B);const n=apply(s,input(fixture,{videos:[{...video,title:'Edited title'}]}),C);assert.equal(readArticle(n,vid).updatedAt,C);assert.equal(readArticle(n,vid).visibleSince,B);});
test('TTL exact boundary, archive still retained, future times not shown',()=>{const s=active(),end=Date.parse(B)+TTL_MS.high;assert.equal(getFeed(s,{now:new Date(end-1).toISOString()}).length,1);assert.equal(getFeed(s,{now:new Date(end).toISOString()}).length,0);assert.equal(getArchive(s).length,1);assert.equal(getFeed(s,{now:A}).length,0);});
test('decay and pagination deterministic; search and category filters',()=>{const s=active();assert.ok(getFeed(s,{now:C})[0].effectivePriority<getFeed(s,{now:B})[0].effectivePriority);assert.equal(getArchive(s,{category:'video'}).length,0);assert.equal(getArchive(s,{query:'치주물루'}).length,1);assert.equal(getArchive(s,{offset:1}).length,0);});
test('a later match result can refresh previous fixture notice only once',()=>{const s=apply(baseline(input(null)),input(fixture),B);const n=apply(s,input(result),C);assert.equal(readArticle(n,mid).publishedAt,B);assert.equal(readArticle(n,mid).visibleSince,C);const p=apply(n,input({...result,homeScore:2}),D);assert.equal(readArticle(p,mid).visibleSince,C);});
test('legacy FA ambiguous replacement held across replay',()=>{const start=baseline(input(fixture,{cups:cup(cm)}));const s=apply(start,input(fixture,{cups:cup({...cm,winnerSide:'home'})}),B);const id=s.articles[0].id;assert.match(id,/faCup2627:pair-/);const next=input(fixture,{cups:cup({...cm,id:'official-1',winnerSide:'home'})});const n=apply(s,next,C);assert.equal(readArticle(n,id).status,'held');assert.equal(readArticle(n,'faCup2627:official-1'),null);const r=apply(n,next,D);assert.equal(r.articles.length,1);assert.equal(getArchive(r).length,0);});
test('reviewed legacy mapping preserves old URL, timestamp, and one article',()=>{const start=baseline(input(fixture,{cups:cup(cm)}));const s=apply(start,input(fixture,{cups:cup({...cm,winnerSide:'home'})}),B);const id=s.articles[0].id;const next=input(fixture,{cups:cup({...cm,id:'official-1',winnerSide:'home'})});const n=apply(s,next,C,{approvedAliases:[{from:id,to:'faCup2627:official-1',reason:'Verified official match ID'}]});assert.equal(n.articles.length,1);assert.equal(readArticle(n,id).publishedAt,B);assert.equal(readArticle(n,'faCup2627:official-1').id,id);assert.equal(readArticle(n,id).status,'active');});
test('delayed approved alias after ambiguous scan',()=>{const start=baseline(input(fixture,{cups:cup(cm)}));const s=apply(start,input(fixture,{cups:cup({...cm,winnerSide:'home'})}),B);const id=s.articles[0].id;const next=input(fixture,{cups:cup({...cm,id:'official-1',winnerSide:'home'})});const held=apply(s,next,C);const n=apply(held,next,D,{approvedAliases:[{from:id,to:'faCup2627:official-1',reason:'Verified official match ID'}]});assert.equal(readArticle(n,id).status,'active');assert.equal(readArticle(n,id).publishedAt,B);assert.equal(n.articles.length,1);});
test('invalid alias cannot cross competition or map two live fixtures',()=>{const s=active();assert.throws(()=>apply(s,input(result),C,{approvedAliases:[{from:mid,to:mid,reason:'test'}]}),/Unapproved/);});
test('unclassified scorer removal is held rather than stale',()=>{const s=apply(baseline(),input({...result,scorersHome:'Player'}),B);const n=apply(s,input(result),C);assert.equal(readArticle(n,mid).status,'held');});
test('analysis invalidation on correction hides former claims',()=>{const r=(id,op,date)=>({...fixture,fixtureId:id,awayEn:op,awayKo:op,kickoffDate:date,homeScore:1,awayScore:0});const a=r('one','Other FC','2026-11-01'),b=r('two','Third FC','2026-11-02'),c=r('three','Other FC','2026-11-03');const inp=rows=>input(null,{roundsData:{round1:rows}});const s=apply(baseline(inp([a,b])),inp([a,b,c]),B);const f=s.articles.find(x=>x.id.startsWith('analysis:')&&x.article.type==='winning-streak');assert.ok(f);const n=apply(s,inp([a,b,{...c,homeScore:0,awayScore:1}]),C);assert.equal(readArticle(n,f.id).status,'held');assert.ok(!getArchive(n).some(x=>x.id===f.id));});
const temp=fn=>{const dir=mkdtempSync(join(tmpdir(),'chiteko-ledger-'));return Promise.resolve().then(()=>fn(join(dir,'ledger.db'))).finally(()=>rmSync(dir,{recursive:true,force:true}));};
test('SQLite restart, independent handles, CAS and rollback after invalid input',()=>temp(path=>{
 let a=new LedgerStore(path);const base=ss(input(),A);const s=a.apply(base,{expectedRevision:0,...options(A)});a.close();a=new LedgerStore(path);const b=new LedgerStore(path);try{
 assert.deepEqual(a.read(),s);const n=ss(input(result),B,s.snapshot);a.apply(n,{expectedRevision:1,...options(B)});assert.throws(()=>b.apply(n,{expectedRevision:1,...options(B)}),RevisionConflict);assert.equal(b.read().revision,2);
 assert.throws(()=>b.apply(ss(input(),C,n),{expectedRevision:2,acceptedAt:C,teams}),/Complete source/);assert.equal(a.read().revision,2);assert.equal(readArticle(b.read(),mid).publishedAt,B);
 }finally{a.close();b.close();}
}));
test('independent OS processes race: one writer wins, loser reloads; no duplicate or reset',()=>temp(async path=>{
 const a=new LedgerStore(path);const s=a.apply(ss(input(),A),{expectedRevision:0,...options(A)});a.close();
 const n=ss(input(result),B,s.snapshot);
 const module=new URL('./ledger-store.mjs',import.meta.url).href;
 const code='import {LedgerStore} from '+JSON.stringify(module)+';const s=new LedgerStore(process.argv[1]);try{s.apply(JSON.parse(process.argv[2]),JSON.parse(process.argv[3]));console.log("won")}catch(e){if(e.name!=="RevisionConflict")throw e;console.log("conflict")}finally{s.close()}';
 const run=()=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,['--input-type=module','-e',code,path,JSON.stringify(n),JSON.stringify({expectedRevision:1,...options(B)})]);let o='',err='';p.stdout.on('data',d=>o+=d);p.stderr.on('data',d=>err+=d);p.on('error',reject);p.on('exit',c=>c===0?resolve(o.trim()):reject(Error(err)));});
 const outcomes=await Promise.all(Array.from({length:6},run));assert.equal(outcomes.filter(x=>x==='won').length,1);assert.equal(outcomes.filter(x=>x==='conflict').length,5);
 const b=new LedgerStore(path);try{const p=b.read();assert.equal(p.revision,2);assert.equal(p.articles.length,1);assert.equal(readArticle(p,mid).publishedAt,B);assert.deepEqual(b.apply(n,{expectedRevision:2,...options(C)}),p);}finally{b.close();}
}));

test('archived analysis is also held on later correction, no stale archive text',()=>{
 const r=(id,op,date)=>({...fixture,fixtureId:id,awayEn:op,awayKo:op,kickoffDate:date,homeScore:1,awayScore:0});
 const a=r('one','Other FC','2026-11-01'),b=r('two','Third FC','2026-11-02'),c=r('three','Other FC','2026-11-03');
 const other={...r('other','Third FC','2026-11-04'),homeEn:'Other FC',homeKo:'상대 FC'};
 const inp=rows=>input(null,{roundsData:{round1:rows}});
 const s=apply(baseline(inp([a,b])),inp([a,b,c]),B);
 const f=s.articles.find(x=>x.id.startsWith('analysis:')&&x.article.type==='winning-streak');assert.ok(f);
 const archived=apply(s,inp([a,b,c,other]),C);
 assert.equal(readArticle(archived,f.id).status,'archived');assert.ok(getArchive(archived).some(x=>x.id===f.id));
 const fixed=apply(archived,inp([a,b,{...c,homeScore:0,awayScore:1},other]),D);
 assert.equal(readArticle(fixed,f.id).status,'held');assert.equal(readArticle(fixed,f.id).ko,undefined);assert.ok(!getArchive(fixed).some(x=>x.id===f.id));
});

test('Ekwendeni kickoff correction updates only both opening times and keeps the archived article at its original ID',()=>{
 const id='analysis:league:ekwendeni-away-promotion-2026-12-15';
 const published='2026-12-15T10:56:00.000Z', revised='2026-12-20T12:22:00.000Z';
 const state=apply(baseline(),input(),published);
 const row=state.articles.find(x=>x.id===id);
 const expected=structuredClone(row.article);
 assert.match(expected.ko.paragraphs[0],/오후 9시 30분\(한국시간\)/);
 assert.match(expected.en.paragraphs[0],/14:30 Malawi time/);
 row.article.ko.paragraphs[0]=row.article.ko.paragraphs[0].replace('오후 9시 30분(한국시간)','오후 10시(한국시간)');
 row.article.en.paragraphs[0]=row.article.en.paragraphs[0].replace('14:30 Malawi time','15:00 Malawi time');
 row.status='archived';row.reason='superseded-snapshot';
 const fixed=reconcile(state,state.snapshot,options(revised));
 const entry=fixed.articles.find(x=>x.id===id);
 assert.deepEqual(entry.article,expected);
 assert.equal(entry.publishedAt,published);
 assert.equal(entry.visibleSince,published);
 assert.equal(entry.updatedAt,revised);
 assert.equal(entry.status,'archived');
 assert.equal(entry.reason,row.reason);
 assert.equal(entry.history.length,row.history.length+1);
 assert.equal(fixed.articles.filter(x=>x.id===id).length,1);
 assert.ok(!getFeed(fixed,{now:revised}).some(x=>x.id===id));
 assert.deepEqual(reconcile(fixed,fixed.snapshot,options('2026-12-20T12:23:00.000Z')),fixed);
});

test('Ekwendeni post-match column is bilingual, timed and published only once',()=>{
 const id='analysis:league:ekwendeni-away-review-2026-12-21';
 const before='2026-12-20T15:35:40.000Z', published='2026-12-20T15:36:00.000Z';
 const initial=apply(baseline(),input(),before);
 assert.ok(!initial.articles.some(x=>x.id===id));
 const state=apply(initial,input(),published);
 const row=state.articles.find(x=>x.id===id);
 assert.ok(row);
 assert.equal(row.publishedAt,published);
 assert.match(row.article.ko.paragraphs[0],/13분.*35분/);
 assert.match(row.article.en.paragraphs[0],/13 minutes.*35th minute/);
 assert.ok(getFeed(state,{now:published}).some(x=>x.id===id));
 const replay=reconcile(state,state.snapshot,options('2026-12-20T15:37:00.000Z'));
 assert.equal(replay.articles.filter(x=>x.id===id).length,1);
 assert.equal(replay.articles.find(x=>x.id===id).publishedAt,published);
});

test('Rumphi column persists once and keeps both editions with the same chart sequence',()=>{
 const id='analysis:league:fa-cup-karonga-rumphi-2026-12-23';
 const before=apply(baseline(),input(),'2026-12-22T16:39:59.000Z');
 assert.ok(!before.articles.some(e=>e.id===id));
 const now='2026-12-22T16:41:00.000Z';
 const state=apply(before,input(),now);
 const column=getFeed(state,{now}).find(a=>a.id===id);
 assert.equal(column.competition,'faCup2627');
 for(const lang of ['ko','en']){
  const paragraphs=column[lang].paragraphs;
  assert.ok(paragraphs.length<=40);
  assert.deepEqual(paragraphs.flatMap(p=>p.match(/^\[\w+\]/)||[]),
   ['[table]','[heading]','[compare]','[heading]','[table]','[note]','[heading]','[bars]','[donut]','[line]','[heading]','[table]','[bracket]']);
  assert.ok(paragraphs.some(p=>p.startsWith('[donut]')&&p.includes('52.0%')&&p.includes('48.0%')));
 }
 const replay=reconcile(state,state.snapshot,options('2026-12-22T16:42:00.000Z'));
 assert.deepEqual(replay.articles.filter(e=>e.id===id),state.articles.filter(e=>e.id===id));
});

test('owner article-only Chibavi correction keeps result, timestamps and all other entries; exact replay is stable',()=>{
 const id='mmbelwaCup:mmbelwa-playoff-1';
 const match={id:'mmbelwa-playoff-1',home:'Chibavi Real Stars FC',homeKo:'치바비 리얼 스타즈 FC',away:'Moyale Reserve FC',awayKo:'모얄레 리저브 FC',date:'2026-12-23',time:'15:00',venueEn:'Botanic Ground',venueKo:'보타닉 그라운드'};
 const inp=m=>input(result,{cups:[{id:'mmbelwaCup',rounds:[{labelEn:'Play-off Round 2',matches:[m]}]}]});
 const before='2026-12-23T12:00:00.000Z',published='2026-12-23T16:02:25.687Z',revised='2026-12-25T08:00:00.000Z';
 const initial=apply(baseline(),inp(match),before);
 const state=apply(initial,inp({...match,homeScore:2,awayScore:1}),published);
 const row=state.articles.find(e=>e.id===id);
 assert.equal(row.article.type,'qualifier');
 row.article.ko={title:'치바비 리얼 스타즈, 음벨와컵 예선 플레이오프 2라운드서 모얄레 리저브 제압',subtitle:'치바비 리얼 스타즈 FC 2-1 모얄레 리저브 FC, 음벨와컵 플레이오프 2라운드 진출 확정',paragraphs:[
  '치바비 리얼 스타즈 FC가 2026년 12월 23일 치바비 리얼 스타즈의 홈 구장인 본테릭 그라운드에서 열린 음벨와컵 예선 플레이오프 2라운드 경기에서 모얄레 리저브 FC를 상대로 2대 1 승리를 거두었다.',
  '치바비 리얼 스타즈 FC가 2대 1로 승리하며 모얄레 리저브 FC를 누르고 음벨와컵의 다음 라운드 진출 티켓을 챙겼다.']};
 row.article.en={title:'Chibavi Real Stars beat Moyale Reserve 2-1',subtitle:'M’mbelwa Cup · Play-off Round 2 · 2026-12-23 | Chibavi Real Stars 2-1 Moyale Reserve',paragraphs:['Chibavi Real Stars recorded a 2-1 victory against Moyale Reserve.']};
 for(const status of ['active','archived']){
  const prior=structuredClone(state);prior.articles.find(e=>e.id===id).status=status;
  const next=reconcile(prior,prior.snapshot,options(revised));
  const old=prior.articles.find(e=>e.id===id),fixed=next.articles.find(e=>e.id===id);
  assert.equal(fixed.status,status);
  assert.equal(fixed.publishedAt,old.publishedAt);assert.equal(fixed.visibleSince,old.visibleSince);assert.equal(fixed.updatedAt,revised);
  assert.deepEqual(fixed.sourceFact,old.sourceFact);assert.deepEqual(fixed.phases,old.phases);
  assert.equal(fixed.article.ko.title,old.article.ko.title);assert.equal(fixed.article.en.title,old.article.en.title);
  assert.match(fixed.article.ko.paragraphs[0],/보타닉 그라운드.*2라운드.*2-1/);
  assert.match(fixed.article.en.paragraphs[0],/2-1 at Botanic Ground.*23 December 2026.*round two/);
  assert.doesNotMatch(JSON.stringify(fixed.article.ko),/본테릭|홈 구장|진출/);
  assert.deepEqual(next.articles.filter(e=>e.id!==id),prior.articles.filter(e=>e.id!==id));
  assert.equal(fixed.history.length,old.history.length+1);
  assert.deepEqual(reconcile(next,next.snapshot,options('2026-12-25T08:01:00.000Z')),next);
 }
 const correctedScore=apply(state,inp({...match,homeScore:3,awayScore:1}),revised);
 assert.doesNotMatch(JSON.stringify(readArticle(correctedScore,id).ko),/보타닉 그라운드에서 열린.*2-1로 꺾었다/);
 assert.deepEqual(correctedScore.articles.find(e=>e.id===id).sourceFact.result.score,[3,1]);
});

test('Karonga matchday column publishes once with five tables in both languages',()=>{
 const id='analysis:league:karonga-matchday-2026-12-28';
 const before=apply(baseline(),input(),'2026-12-27T15:27:59.000Z');
 assert.ok(!before.articles.some(e=>e.id===id));
 const now='2026-12-27T15:28:00.000Z';
 const state=apply(before,input(),now);
 const column=getFeed(state,{now}).find(a=>a.id===id);
 assert.equal(column.type,'column');
 assert.equal(column.competition,'faCup2627');
 assert.equal(column.eventDate,'2026-12-28');
 assert.deepEqual(column.links,[{kind:'video',url:'https://www.youtube.com/watch?v=z7V-XmzNyp8'}]);
 for(const lang of ['ko','en']){
  const {paragraphs,subtitle}=column[lang];
  assert.match(subtitle,/12:30.*19:30/);
  assert.ok(paragraphs.length<=40);
  const tables=paragraphs.filter(p=>p.startsWith('[table] ')).map(p=>p.split('\n').slice(1).map(row=>row.split('|').map(c=>c.trim())));
  assert.deepEqual(tables.map(t=>[t.length-1,t[0].length]),[[4,4],[6,6],[9,4],[4,4],[2,4]]);
  for(const table of tables)for(const row of table){
   assert.equal(row.length,table[0].length);
   assert.ok(row.every(c=>c.length>0&&c.length<=180));
  }
  assert.equal(tables[0][3][2],'3–0');
  assert.deepEqual(tables[1][2].slice(2),['19','34','5 / 4','61']);
  assert.deepEqual(tables[3][4].slice(1),['12–0','5','3']);
  assert.deepEqual(tables[4][2].slice(2),['1–2','1–2']);
 }
 const replay=reconcile(state,state.snapshot,options('2026-12-27T15:38:00.000Z'));
 assert.deepEqual(replay.articles,state.articles);
 assert.equal(getArchive(replay).filter(a=>a.id===id).length,1);
 assert.ok(getArchive(replay).some(a=>a.id==='analysis:league:fa-cup-karonga-rumphi-2026-12-23'));
});

test('Phiri post-match column keeps the two cup stages distinct and publishes once',()=>{
 const id='analysis:league:phiri-fa-cup-2026-12-28',now='2026-12-28T13:23:00.000Z';
 const before=apply(baseline(),input(),'2026-12-28T13:22:59.000Z');
 assert.ok(!before.articles.some(e=>e.id===id));
 const state=apply(before,input(),now);
 const article=getFeed(state,{now}).find(a=>a.id===id);
 assert.equal(article.competition,'faCup2627');
 assert.match(article.ko.paragraphs.join(' '),/음벨와컵 지역예선 2라운드/);
 assert.match(article.en.paragraphs.join(' '),/Regional qualifying round two in the M’mbelwa Cup/);
 for(const lang of ['ko','en']){
  const p=article[lang].paragraphs;
  assert.ok(p.length<=40);
  const tables=p.filter(x=>x.startsWith('[table] '));
  assert.equal(tables.length,9);
  for(const table of tables){
   const rows=table.split('\n').slice(1).map(r=>r.split('|'));
   for(const row of rows)assert.equal(row.length,rows[0].length);
  }
 }
 const replay=reconcile(state,state.snapshot,options('2026-12-28T13:33:00.000Z'));
 assert.equal(getArchive(replay).filter(a=>a.id===id).length,1);
 assert.ok(getArchive(replay).some(a=>a.id==='analysis:league:karonga-matchday-2026-12-28'));
});

test('player feature 01 is bilingual, separate from the cup report and idempotent',()=>{
 const id='analysis:league:player-01-steve-phiri-2026-12-29', now='2026-12-28T23:30:00.000Z';
 const before=apply(baseline(),input(),'2026-12-28T23:29:59.000Z');
 assert.ok(!before.articles.some(e=>e.id===id));
 const state=apply(before,input(),now);
 const article=getFeed(state,{now}).find(a=>a.id===id);
 for(const lang of ['ko','en']){
  assert.match(article[lang].title,/129/);
  assert.equal(article[lang].paragraphs.filter(p=>p.startsWith('[table] ')).length,3);
 }
 const archive=getArchive(reconcile(state,state.snapshot,options('2026-12-29T00:00:00.000Z')));
 assert.equal(archive.filter(a=>a.id===id).length,1);
 assert.ok(archive.some(a=>a.id==='analysis:league:phiri-fa-cup-2026-12-28'));
});

test('approved Songwe spelling-only source revision retains result and recovers exact legacy hold',()=>{
 const old={id:'north-r1-3',home:'Songwe Border United FC',homeKo:'송궤 보더 유나이티드 FC',away:'Raiply FC',awayKo:'라이플리 FC',date:'2026-11-29',time:'15:00'};
 const inp=m=>input(null,{cups:cup(m)});
 const done={...old,homeScore:3,awayScore:1};
 const prev=apply(baseline(inp(old)),inp(done),B);
 const id='faCup2627:pair-977dd7f29ba1d14ea3f27c38';
 // Simulate the pre-#548 durable entry as it was originally published.
 const entry=prev.articles.find(x=>x.id===id);entry.article.ko=JSON.parse(JSON.stringify(entry.article.ko).replaceAll('송웨','송궤'));
 const original=readArticle(prev,id);assert.equal(original.status,'active');assert.match(original.ko.title,/송궤/);
 const renamed={...done,homeKo:'송웨 보더 유나이티드 FC'};
 const fixed=apply(prev,inp(renamed),C);
 const actual=readArticle(fixed,id);assert.equal(actual.status,'active');assert.equal(actual.publishedAt,original.publishedAt);assert.equal(actual.visibleSince,original.visibleSince);assert.deepEqual(actual.en,original.en);assert.match(actual.ko.title,/송웨/);assert.doesNotMatch(JSON.stringify(actual.ko),/송궤/);
 // Model the exact legacy hold produced on the first renamed observation.
 const held=structuredClone(prev);const e=held.articles.find(x=>x.id===id);e.history.push({at:C,action:'held',reason:'unclassified-source-change',article:structuredClone(e.article),sourceFact:structuredClone(e.sourceFact)});e.status='held';e.reason='unclassified-source-change';e.updatedAt=C;held.updatedAt=C;held.snapshot=ss(inp(renamed),C,prev.snapshot);held.revision++;held.review.push({id,reason:'unclassified-source-change'});
 const restored=apply(held,inp(renamed),D);assert.equal(readArticle(restored,id).status,'active');assert.equal(readArticle(restored,id).visibleSince,original.visibleSince);assert.deepEqual(readArticle(restored,id).en,original.en);assert.deepEqual(readArticle(restored,id).ko,actual.ko);assert.equal(restored.review.some(x=>x.id===id&&x.reason==='unclassified-source-change'),false);
 // A different unreviewed fact must not be reclassified as a spelling-only repair.
 const changed=structuredClone(held);changed.articles.find(x=>x.id===id).sourceFact.venue='unverified other venue';
 const stillHeld=apply(changed,inp(renamed),D);assert.equal(readArticle(stillHeld,id).status,'held');
});


test('owner-approved Korean club names remain localized in archived copy without new publication',()=>{
 const prev=active(),e=prev.articles.find(x=>x.id===mid);e.status='archived';e.reason='superseded-snapshot';
 e.article.ko.paragraphs.push('송궤, 데드자, 에크하야, 니아사 빅 불렛츠, 냐사 빅 불리츠, 살리마 스패로우스, 레드 라이언스, 블루 이글스.');
 const fixed=reconcile(prev,prev.snapshot,options(C));const r=readArticle(fixed,mid);
 assert.equal(r.status,'archived');assert.equal(r.publishedAt,B);assert.equal(r.visibleSince,B);
 assert.equal(r.ko.paragraphs.at(-1),'송웨, 데자, 에카야, 냐샤 빅 불리츠, 냐샤 빅 불리츠, 살리마 스패로우즈, 레드 라이언즈, 블루 이글즈.');
 assert.deepEqual(r.en,e.article.en);assert.deepEqual(reconcile(fixed,fixed.snapshot,options(D)),fixed);
});

test('year-end edition keeps both full columns in the feed and publishes once',()=>{
 const id='analysis:league:year-review-2026-12-30',now='2026-12-29T15:00:00.000Z';
 const before=apply(baseline(),input(),'2026-12-29T14:59:59.000Z');
 assert.equal(readArticle(before,id),null);
 const state=apply(before,input(),now);
 const item=getFeed(state,{now}).find(x=>x.id===id);
 assert.equal(item.type,'column');
 assert.equal(item.eventDate,'2026-12-30');
 for(const lang of ['ko','en']){
  const paragraphs=item[lang].paragraphs;
  assert.ok(paragraphs.length<=40&&paragraphs.every(t=>t.length<=8192));
  assert.equal(paragraphs.filter(t=>t.startsWith('[heading] ')).length,11);
  assert.doesNotMatch(paragraphs.join(' '),/Index\.html|Narration|\.srt|내레이션|편집용/);
 }
 assert.match(item.ko.paragraphs.join(' '),/그 아래 세 골을 넣은 선수 이름/);
 assert.match(item.en.paragraphs.join(' '),/a name beside every goal/);
 const next=reconcile(state,state.snapshot,options('2026-12-29T15:02:00.000Z'));
 assert.equal(getArchive(next).filter(x=>x.id===id).length,1);
 assert.equal(readArticle(next,id).publishedAt,now);
 assert.ok(readArticle(next,'analysis:league:player-01-steve-phiri-2026-12-29'));
});

test('FA Cup R32 feature is published once with both tables, venue caveat and original date',()=>{
 const id='analysis:league:fa-cup-r32-dedza-2026-12-31';
 const now='2026-12-31T04:50:00.000Z';
 const before=apply(baseline(),input(),'2026-12-31T04:49:59.000Z');
 assert.equal(readArticle(before,id),null);
 const state=apply(before,input(),now);
 const article=getFeed(state,{now}).find(a=>a.id===id);
 assert.equal(article.type,'column');
 assert.equal(article.competition,'faCup2627');
 assert.deepEqual(article.teams,[CLUB,'Dedza Dynamos FC']);
 assert.equal(article.eventDate,'2026-12-31');
 assert.match(article.ko.title,/홈은 치유인데, 배는 누가 탈까/);
 assert.match(article.ko.paragraphs.join(' '),/경기장은 미정/);
 assert.match(article.en.paragraphs.join(' '),/venue is undecided/);
 for(const lang of ['ko','en']){
  const blocks=article[lang].paragraphs;
  assert.equal(blocks.length,38);
  assert.equal(blocks.filter(p=>p.startsWith('[heading] ')).length,7);
  const tables=blocks.filter(p=>p.startsWith('[table] '));
  assert.equal(tables.length,2);
  assert.match(tables[0],/18–30/);
  assert.match(tables[1],/25\.31%[\s\S]+49\.69%/);
  for(const table of tables){
   const rows=table.split('\n').slice(1).map(row=>row.split('|'));
   assert.ok(rows.every(row=>row.length===rows[0].length));
  }
 }
 const replay=reconcile(state,state.snapshot,options('2026-12-31T05:10:00.000Z'));
 assert.equal(getArchive(replay,{category:'faCup2627'}).filter(a=>a.id===id).length,1);
 assert.equal(readArticle(replay,id).publishedAt,now);
 assert.ok(readArticle(replay,'analysis:league:year-review-2026-12-30'));
});

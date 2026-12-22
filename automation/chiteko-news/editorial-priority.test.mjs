import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {newsPriority,publicationOrder} from './editorial-priority.mjs';
import {articleUnits,repeatedUnits,nativeQuality} from './native-copy.mjs';
import {weeklyReports} from './weekly-report.mjs';
import {matchBackground} from './editorial-context.mjs';

const now=Date.parse('2026-12-22T01:00:00Z');
const row=(type,days,club=true)=>({entry:{article:{type,club},status:'active',visibleSince:new Date(now-days*86400000).toISOString()}});
test('a new result and an imminent cup preview beat old repair work without losing verified copies',()=>{
 const result=row('result',2),archive=row('result',10),due=row('fixture',9),other=row('qualifier',1,false),local=row('result',30);
 due.entry.sourceFact={date:'2026-12-27'};
 assert.deepEqual(publicationOrder([local],[archive,other],[due,result],now),[local,result,due,other,archive]);
 assert.deepEqual(publicationOrder([],[archive,due,result],[other],now),[result,other,due,archive]);
 due.entry.sourceFact.postponed=true;
 assert.equal(newsPriority(due.entry,now),0);
});
test('same encounter restated in one paragraph is targeted without collapsing two distinct fixtures',()=>{
 const first='양 팀의 지난 4라운드 맞대결은 2026년 8월 2일에 열려 0-0 무승부로 끝난 바 있다.';
 const second='양 팀의 지난 맞대결은 2026년 8월 2일에 열린 4라운드 경기로, 당시에는 0-0 무승부를 기록한 바 있다.';
 const detect=line=>repeatedUnits(articleUnits({title:'두 팀의 전적',paragraphs:[first+' '+line]})).map(u=>u.id);
 assert.deepEqual(detect(second),['p0s1']);
 assert.deepEqual(detect(second.replace('양 팀','루비리와 젠다')),[]);
 assert.deepEqual(detect(second.replace('2일','3일')),[]);
});
test('weekly recap separates awarded results and omits match-specific promotion boilerplate',()=>{
 const a={kind:'match',id:'a',club:true,home:'Chizumulu United FC',away:'B',round:'round21',date:'2026-12-20',competition:'league',resolved:true,
   result:{kind:'score',winner:'away',score:[1,2]}};
 const b={...a,id:'b',club:false,home:'C',away:'D',result:{kind:'forfeit',winner:'home',score:[3,0]}};
 const snapshot={facts:[a,b],promotion:{impacts:{a:{after:1.2}}}};
 const at=new Date(now).toISOString();
 const [recap]=weeklyReports(snapshot,[],at);
 const body=recap.article.ko.paragraphs.join(' ');
 assert.match(body,/총 3골/);
 assert.match(body,/몰수/);
 assert.doesNotMatch(body,/승격 확률|총 6골/);
 const old={...recap,status:'active',article:{...recap.article,evidence:{...recap.article.evidence,roundFocus:false}}};
 assert.deepEqual(weeklyReports(snapshot,[old],at),[recap]);
 assert.deepEqual(weeklyReports(snapshot,[{...old,hybrid:{}}],at)[0].article,old.article);
});
test('cup context uses a known earlier tie from the same competition only',()=>{
 const f={kind:'match',id:'b',resolved:true,competition:'mmbelwaCup',home:'A',away:'B',date:'2026-12-20',result:{kind:'score',winner:'away',score:[1,2]}};
 const prior={...f,id:'a',home:'C',date:'2026-12-10',result:{kind:'score',score:[1,1],pso:[3,4],winner:'away'}};
 const get=other=>matchBackground({fact:f,type:'qualifier'},{facts:[other,f],observedAt:new Date(now).toISOString()});
 assert.match(JSON.stringify(get(prior)),/승부차기 4-3/);
 assert.deepEqual(get({...prior,competition:'league'}),[]);
 assert.deepEqual(get({...prior,date:'2026-12-21'}),[]);
});
test('league narrative uses the same public weeks as the title, preserving cup and manual copy',()=>{
 const source=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
 const app=source('app.js'),data=source('data.js');
 const localize=runInNewContext(data.slice(data.indexOf('const MAKEUP_ROUND_KEYS'),data.indexOf('\n}',data.indexOf('function weekLabelEn'))+2)+
  app.slice(app.indexOf('  function chitekoDisplayFeed('),app.indexOf('  async function ensurePublicChitekoFeed('))+'\nchitekoDisplayFeed');
 const ko={title:'NRFA 리그 원 20라운드',subtitle:'',paragraphs:['이번 20라운드 몰수승. 24라운드 원정. FA컵 2라운드 예정.']};
 const a={id:'league:utd-2026.match',competition:'league',type:'result',ko,en:{title:'',subtitle:'',paragraphs:[]}};
 const out=localize({articles:[a,{...a,type:'column'},{...a,competition:'mmbelwaCup'}],archive:[]});
 assert.equal(out.articles[0].ko.title,'NRFA 리그 원 19주차');
 assert.equal(out.articles[0].ko.paragraphs[0],'이번 19주차 몰수승. 23주차 원정. FA컵 2라운드 예정.');
 assert.ok(out.articles.slice(1).every(x=>x.ko===ko));
});

const previewPlan={type:'fixture',facts:[{kind:'fixture',data:{
  teams:['치주물루 유나이티드 FC','카롱가 파이리츠 FC'],date:'2026-12-27',scheduledLocalTime:'15:00'
}}],base:{title:'일정',subtitle:'',paragraphs:['대진 안내']},minimum:10,maximum:1500,desired:[200,1000]};
const lead='대통령배 FA컵 2라운드 지역 예선에서 치주물루 유나이티드 FC가 카롱가 파이리츠 FC와 맞붙는다. 경기는 2026년 12월 27일 15시에 열린다.';
const repeat='두 팀은 대통령배 FA컵 2라운드 지역 예선에서 맞대결을 펼친다. 경기는 2026년 12월 27일 15시에 치러진다.';
const preview=p=>({title:'FA컵 예고',subtitle:'',paragraphs:[lead,p,'지난 리그 5경기에서 치주물루는 5골을 넣었다.']});
const flagged=copy=>repeatedUnits(articleUnits(copy).filter(u=>u.paragraph!==undefined),previewPlan).map(u=>u.id);
test('fixture checks the exact second announcement even when the pair is referred to as both teams',()=>{
  const draft=preview(repeat),before=structuredClone(draft);
  assert.deepEqual(flagged(draft),['p1s0','p1s1']);
  assert.equal(nativeQuality(draft,previewPlan).reason,'repeated-copy');
  assert.deepEqual(draft,before);
});
test('equivalent date and time notation flags only repeated units, never another fixture or a separate time',()=>{
  const same='카롱가 파이리츠와 치주물루 유나이티드는 2026-12-27 오후 3시 맞붙는다.';
  assert.deepEqual(flagged(preview(same+' 이번 시즌 첫 만남이다.')),['p1s0']);
  assert.deepEqual(flagged(preview(same.replace('오후 3시','15:00'))),['p1s0']);
  for(const different of [same.replace('카롱가 파이리츠','루비리'),same.replace('오후 3시','오후 4시'),
    same.replace('12-27','12-28'),same+' 한국 시간 기준이다.',same.replace('맞붙는다','중계가 시작된다')]){
    assert.deepEqual(flagged(preview(different)),[]);
  }
});

test('one current clean audit can finish behind urgent work and the reserved writer',()=>{
 const lead=row('result',1),writer=row('schedule',1,false),audit=row('result',4,false),archive=row('result',12);
 const repairs=[lead,row('result',2),row('fixture',1),audit,archive];
 const order=publicationOrder([],repairs,[writer],now,new Set([archive,audit]));
 assert.deepEqual(order.slice(0,3),[lead,writer,audit]);
 assert.equal(order.at(-1),archive);
 assert.equal(new Set(order).size,6);
});

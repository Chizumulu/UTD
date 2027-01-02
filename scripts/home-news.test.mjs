// Run from repository root: node --test scripts/home-news.test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const helper=html.slice(html.indexOf(' function textFor(a){'),html.indexOf(' function stop(){clearTimeout(timer);'));
const gate=html.split('\n').find(line=>line.includes('const published=feed&&!feed.preview?'));
assert.ok(helper.includes('function selectHomeStories(') && gate);
const select=Function('ko','feed','now',helper+'\n'+gate+'\nreturn selectHomeStories(published,now);');
const now=Date.parse('2027-01-02T11:30:00Z');
const fixture=(id,minutes,extra={})=>({id,club:false,competition:'league',type:'result',
 firstPublishedAt:new Date(now-60000*minutes).toISOString(),ko:{title:'소식 '+id},en:{title:'Update '+id},...extra});
const ids=rows=>rows.map(a=>a.id);
const mixed={articles:[
 fixture('main',0,{club:true}),
 fixture('club',1,{club:true,type:'column'}),
 fixture('player',2,{club:true,type:'transfer'}),
 fixture('cup1',3,{competition:'faCup2627',type:'fixture',ko:{title:'A·B 일정 미확정'}}),
 fixture('cup2',3,{competition:'faCup2627',type:'fixture',en:{title:'C vs D',paragraphs:['The pairing is confirmed; schedule details are not yet available.']}}),
 fixture('roundup',3,{competition:'faCup2627',type:'schedule-roundup',ko:{title:'FA컵 일정 종합',paragraphs:['A·B 일정 미확정','C·D 일정 미확정']}}),
 fixture('division',4),
 fixture('also club',5,{club:true}),
 fixture('future',-10,{club:true}),
 fixture('private',10,{club:true,firstPublishedAt:null})
],archive:[fixture('main',6,{club:true}),fixture('different-id',11,{ko:{title:'소식 club'},en:{title:'Update club'}})]};

test('home uses unique, published destinations, reserves club / player / league / cup and links to a real roundup',()=>{
 const before=JSON.stringify(mixed);
 for(const lang of [true,false]){
  const {rotation,fixed}=select(()=>lang,mixed,now);
  assert.deepEqual(ids(rotation),['main','also club']);
  assert.deepEqual(ids(fixed),['club','player','division','roundup']);
  assert.deepEqual(select(()=>lang,{...mixed,preview:true},now),{rotation:[],fixed:[]});
 }
 assert.equal(JSON.stringify(mixed),before,'selection must not mutate feed or archive');
});
test('one representative when no roundup exists; dated fixtures still appear',()=>{
 const articles=mixed.articles.filter(a=>a.id!=='roundup');
 const {fixed}=select(()=>true,{articles,archive:[]},now);
 assert.deepEqual(ids(fixed),['club','player','division','cup1']);
 const dated=fixture('dated',1,{competition:'faCup2627',type:'fixture',eventDate:'2027-01-23'});
 assert.deepEqual(ids(select(()=>true,{articles:[dated,...articles],archive:[]},now).fixed),['club','player','division','dated']);
});
test('sparse feed fills remaining links with recent news ahead of stale categories',()=>{
 const articles=Array.from({length:6},(_,i)=>fixture('a'+i,i));
 articles.push(fixture('stale',15000,{club:true,type:'transfer'}));
 const {rotation,fixed}=select(()=>true,{articles,archive:[]},now);
 assert.deepEqual(ids(rotation),['a0']);
 assert.deepEqual(ids(fixed),['a1','a2','a3','a4']);
});
test('rotation never shares targets with fixed links, even when all stories are results',()=>{
 const articles=Array.from({length:11},(_,i)=>fixture('a'+i,i,{club:i<5}));
 const {rotation,fixed}=select(()=>true,{articles,archive:[]},now);
 assert.ok(rotation.length>=2);
 assert.ok(rotation.every(a=>a.club));
 assert.equal(fixed.length,4);
 assert.equal(new Set(ids([...rotation,...fixed])).size,rotation.length+4);
});

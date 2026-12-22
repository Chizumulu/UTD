import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const block=app.slice(app.indexOf('  function showChitekoLoadFailure('),app.indexOf('  function chitekoMatchdayRows('));
const reset=app.slice(app.indexOf('  function resetChitekoHubLoad('),app.indexOf('  function chitekoReportLanguage('));
function harness({enabled=true,feed=null,prepare=async()=>null}={}){
 const shown=[];
 function element(){
  return {dataset:{},children:[],disabled:false,setAttribute(k,v){this[k]=v;},
   append(...children){this.children.push(...children);},
   replaceChildren(...children){this.children=children;},
   focus(){this.focused=true;}};
 }
 const root=element(),location={hash:''};
 const context=vm.createContext({window:{},document:{getElementById:()=>root,createElement:element},location,
  chitekoNavigation:0,chitekoHub:null,chitekoModule:null,chitekoLoadAttempt:0,failedChitekoPath:null,isKorean:true,
  syncChitekoNavigation(){},restoreStandaloneReport(){},readChitekoFeed:()=>feed,publicChitekoEnabled:()=>enabled,
  showView(view){shown.push(view);context.chitekoNavigation++;},
  prepareChitekoHub(options){context.chitekoNavigation++;return prepare(options);}
 });
 vm.runInContext(block+'\n'+reset,context);
 return {context,root,shown,location};
}
test('enabled news controls stay on news on failure and offer a working retry',async()=>{
 let fail=true;
 const {context,root,shown}=harness({prepare:async()=>fail?null:()=>{shown.push('successful news');return true;}});
 await context.openReportOrChitekoNews();
 assert.deepEqual(shown,['news']);
 assert.equal(context.failedChitekoPath,'news');
 const card=root.children[0],retry=card.children[1];
 assert.equal(card.id,'chitekoNewsLoadError');
 assert.equal(retry.textContent,'다시 시도');
 assert.equal(retry.focused,true);
 fail=false;
 retry.onclick();
 await Promise.resolve();await Promise.resolve();
 assert.deepEqual(shown,['news','successful news']);
});
test('disabled legacy weekly report remains available but explicit news never redirects',async()=>{
 const {context,shown}=harness({enabled:false});
 context.openReportOrChitekoNews();
 await context.openChitekoNews();
 assert.deepEqual(shown,['report','news']);
});
test('a late failed news navigation cannot replace a newer screen',async()=>{
 let finish;
 const {context,shown}=harness({prepare:()=>new Promise(resolve=>{finish=resolve;})});
 const pending=context.openChitekoNews();
 context.chitekoNavigation++;
 finish(null);
 await pending;
 assert.deepEqual(shown,[]);
});
test('article path remains available for retry if its hub fails',async()=>{
 const {context,shown}=harness();
 await context.openChitekoNews({articleId:'league:test article'});
 assert.equal(context.failedChitekoPath,'news/article/league%3Atest%20article');
 assert.deepEqual(shown,['news']);
});
test('late failed asset attempt does not reset a newer attempt',()=>{
 const {context}=harness();
 const old={},current={};
 context.chitekoModule=current;
 context.resetChitekoHubLoad(old);
 assert.equal(context.chitekoModule,current);
 context.resetChitekoHubLoad(current);
 assert.equal(context.chitekoModule,null);
 assert.equal(context.chitekoLoadAttempt,1);
});
test('explicit mobile header, More and desktop news-center actions use news navigation',()=>{
 assert.match(html,/q\('\.ue-news'\)\.onclick=\(\)=>openChitekoNews\(\)/);
 assert.match(html,/add\('news','치테코 뉴스','Chiteko News',\(\)=>openChitekoNews\(\)\)/);
 assert.match(html,/more\.onclick=\(\)=>openChitekoNews\(\)/);
 assert.match(app,/const news = !!feed \|\| publicChitekoEnabled\(\)/);
 assert.doesNotMatch(app,/if \(view === 'news' && !chitekoHub\) view = 'report'/);
});
for (const change of ['view','hash','rejection']) {
 test('a delayed popup link respects newer navigation: '+change,async()=>{
  let finish;
  const {context,location}=harness({prepare:()=>new Promise((resolve,reject)=>{
   finish=()=>change==='rejection'?reject(Error('offline')):resolve(null);
  })});
  context.currentView='home';
  const opened=[];
  context.window.UTDOpenContentLink=href=>opened.push(href);
  const pending=context.window.UTDOpenNewsArticleContentLink('#/match/id/old','league:old');
  if(change==='hash') location.hash='#/club';
  else context.chitekoNavigation++;
  finish();
  await pending;
  assert.deepEqual(opened,[]);
  assert.equal(location.hash,change==='hash'?'#/club':'');
 });
}
test('popup link still opens the match when the hub is unavailable',async()=>{
 const {context,location}=harness();
 context.currentView='home';
 context.window.UTDOpenContentLink=()=>false;
 await context.window.UTDOpenNewsArticleContentLink('#/match/id/current','league:current');
 assert.equal(location.hash,'#/match/id/current');
});
test('popup waits for its own article history update before opening the match',async()=>{
 const {context,location}=harness({prepare:async()=>()=>{
  context.showView('news');
  queueMicrotask(()=>{location.hash='#/news/article/current';});
  return true;
 }});
 context.currentView='home';
 const opened=[];
 context.window.UTDOpenContentLink=href=>opened.push([location.hash,href]);
 await context.window.UTDOpenNewsArticleContentLink('#/match/id/current','current');
 assert.deepEqual(opened,[['#/news/article/current','#/match/id/current']]);
});

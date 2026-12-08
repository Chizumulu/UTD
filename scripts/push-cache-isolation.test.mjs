import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync('OneSignalSDKWorker.js','utf8');
const root='https://chizumulu.github.io/UTD/';
function worker(clients=[]){
 const handlers=new Map(),shown=[],opened=[],focused=[];
 let skipped=0,claimed=0;
 const self={addEventListener:(k,fn)=>handlers.set(k,fn),skipWaiting:async()=>skipped++,clients:{claim:async()=>claimed++,matchAll:async()=>clients,openWindow:async url=>opened.push(url)},registration:{showNotification:async(title,options)=>shown.push({title,options})}};
 runInNewContext(source,{self,URL});
 async function emit(type,event={}){
  let pending;
  handlers.get(type)({...event,waitUntil:p=>pending=p});
  if(pending)await pending;
 }
 return {handlers,shown,opened,focused,emit,counts:()=>({skipped,claimed})};
}
test('push worker retains lifecycle and does not intercept fetch or access Cache Storage',async()=>{
 const w=worker();
 assert.deepEqual([...w.handlers.keys()].sort(),['activate','install','notificationclick','push']);
 assert.doesNotMatch(source,/\bcaches\s*\.|respondWith\s*\(/);
 await w.emit('install');await w.emit('activate');
 assert.deepEqual(w.counts(),{skipped:1,claimed:1});
});
test('push payload and approved match deep link preserved',async()=>{
 const w=worker(),url=root+'#/match/round18';
 await w.emit('push',{data:{json:()=>({title:'Test',body:'Score update',tag:'match',renotify:true,data:{url}})}});
 assert.equal(w.shown.length,1);
 assert.equal(w.shown[0].title,'Test');
 assert.equal(w.shown[0].options.body,'Score update');
 assert.equal(w.shown[0].options.data.url,url);
 assert.equal(w.shown[0].options.renotify,true);
});
test('invalid notification target falls back to root and never opens external site',async()=>{
 const w=worker();let closed=0;
 await w.emit('notificationclick',{notification:{data:{url:'https://example.org/'},close:()=>closed++}});
 assert.equal(closed,1);assert.deepEqual(w.opened,[root]);
});
test('existing UTD tab navigates and focuses exact match without another window',async()=>{
 let navigated,focused=0;
 const w=worker([{url:root,focus:async()=>focused++,navigate:async url=>{navigated=url;return {focus:async()=>focused++}}}]);
 const url=root+'#/match/round18';
 await w.emit('notificationclick',{notification:{data:{url},close(){}}});
 assert.equal(navigated,url);assert.equal(focused,1);assert.equal(w.opened.length,0);
});

test('cup push preserves the fixture link through notification click',async()=>{
 const w=worker(),url=root+'#/cup/mmbelwaCup/match/mmbelwa-r1-14';
 await w.emit('push',{data:{json:()=>({data:{url}})}});
 const data=w.shown[0].options.data;
 assert.equal(data.url,url);
 await w.emit('notificationclick',{notification:{data,close(){}}});
 assert.deepEqual(w.opened,[url]);
});
test('unsupported cup and invalid fixture paths fall back to the site root',async()=>{
 const w=worker();
 for(const hash of ['#/cup/other/match/example','#/cup/faCup2627/match/example/extra','#/cup/mmbelwaCup/match/%2F']){
  await w.emit('notificationclick',{notification:{data:{url:root+hash},close(){}}});
 }
 assert.deepEqual(w.opened,[root,root,root]);
});

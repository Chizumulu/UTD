import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {readScoreboard,applyStreamFrame,registeredFixtures,boardDisplayRows} from '../../live-engine.mjs';
const dataSource=await readFile(new URL('../../data.js',import.meta.url),'utf8');
const cups=runInNewContext(dataSource+'\n;cupTournaments',{}, {timeout:3000});
const kickoff=(date,time)=>Date.parse(date+'T'+time+':00+02:00');
const fixtures=registeredFixtures({cups,kickoff});
const logProjection=(origin,board)=>{
 const rows=boardDisplayRows(board,fixtures);
 console.log('CUP_PROJECTION '+JSON.stringify({origin,registered:fixtures.length,matched:rows.map(r=>({fixtureId:r.fixtureId,cupId:r.cupId,matchId:r.matchId,score:r.score,status:r.status,stale:r.stale,minute:r.minute}))}));
};
// Read-only API contract discovery. No credentials, webhook, or production writes.
const origin='https://api.chizumulu.net';
const res=await fetch(origin+'/openapi.json',{redirect:'error',signal:AbortSignal.timeout(15000),headers:{accept:'application/json'}});
if(!res.ok)throw Error('OpenAPI HTTP '+res.status);
const raw=await res.text();
if(raw.length>4*1024*1024)throw Error('OpenAPI document exceeds audit budget');
const spec=JSON.parse(raw);
if(!spec.openapi||!spec.paths||typeof spec.paths!=='object')throw Error('Missing OpenAPI contract');
const paths=Object.keys(spec.paths);
console.log('OPENAPI '+JSON.stringify({version:spec.openapi,info:spec.info,paths}));
const selected=paths.filter(p=>/^\/v1\/(stream|scoreboard|changes|live|structured|matches|competitions|teams)(?:\/|$)/.test(p));
const seen=new Set();
function refs(v){
 if(!v||typeof v!=='object')return;
 if(typeof v.$ref==='string'&&v.$ref.startsWith('#/components/')&&!seen.has(v.$ref)){
  seen.add(v.$ref);
  const target=v.$ref.slice(2).split('/').reduce((x,k)=>x?.[k.replace(/~1/g,'/').replace(/~0/g,'~')],spec);
  if(target){console.log('SCHEMA '+JSON.stringify({ref:v.$ref,value:target}));refs(target);}
 }
 for(const child of Object.values(v))refs(child);
}
for(const p of selected){
 const entry=spec.paths[p];console.log('PATH '+JSON.stringify({path:p,entry}));refs(entry);
}
for(const p of ['/v1/scoreboard','/v1/changes','/v1/stream'])if(!paths.includes(p))console.log('NOT_IN_OPENAPI '+p);

// A bounded read-only sample. Never use a webhook, write API, or credential.
for(const path of ['/v1/scoreboard?finishedWithinHours=6','/v1/changes?limit=3','/v1/teams','/docs/ko']){
 try{
  const r=await fetch(origin+path,{redirect:'follow',signal:AbortSignal.timeout(12000),headers:{Origin:'https://chizumulu.github.io'}});
  const body=await r.text();
  console.log('SAMPLE_STATUS '+JSON.stringify({path,status:r.status,contentType:r.headers.get('content-type'),cache:r.headers.get('cache-control'),etag:r.headers.get('etag'),cors:r.headers.get('access-control-allow-origin'),expose:r.headers.get('access-control-expose-headers')}));
  if(!r.ok||body.length>4*1024*1024)continue;
  if(path==='/docs/ko'){
   const clean=body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
   const words=/\/v1\/stream|WebSocket|wss:|heartbeat|ping|pong|snapshot|resume|reconnect/gi;
   let count=0;for(const m of clean.matchAll(words)){if(count++>=25)break;console.log('STREAM_DOC '+clean.slice(Math.max(0,m.index-160),m.index+420));}
  }else{
   const value=JSON.parse(body);
   if(path.startsWith('/v1/scoreboard')){
    console.log('BOARD_SAMPLE '+JSON.stringify({count:value.matches?.length,asOf:value.asOf,rows:value.matches?.slice(0,2).map(({events,...m})=>({...m,events:events?.slice(0,3)}))}));
    const checked=readScoreboard(value);console.log('BOARD_VALIDATION '+JSON.stringify({ok:checked.ok,reason:checked.reason??null}));
    if(checked.ok)logProjection('http',value);
   }
   if(path.startsWith('/v1/changes'))console.log('CHANGES_SAMPLE '+JSON.stringify({cursor:value.cursor,more:value.more,changes:value.changes?.slice(0,3).map(({source,...c})=>c)}));
   if(path==='/v1/teams')console.log('TEAM_SAMPLE '+JSON.stringify({count:value.teams?.length,teams:value.teams?.map(t=>({id:t.id,name:t.name}))}));
  }
 }catch(e){console.log('SAMPLE_ERROR '+JSON.stringify({path,reason:e.name}));}
}

// WebSocket is not described by OpenAPI; inspect public machine-readable docs and
// one passive connection. No subscriptions, credentials, or writes are guessed.
try{
 const r=await fetch(origin+'/llms.txt',{redirect:'error',signal:AbortSignal.timeout(8000)});
 const body=await r.text();
 console.log('STREAM_TEXT_STATUS '+r.status);
 if(r.ok&&body.length<1000000){
  const lines=body.split('\n'),indices=new Set();
  for(let i=0;i<lines.length;i++)if(/\/v1\/stream|WebSocket|wss:|heartbeat|ping|pong|reconnect/i.test(lines[i]))for(let j=Math.max(0,i-3);j<=Math.min(i+8,lines.length-1);j++)indices.add(j);
  console.log('STREAM_TEXT '+[...indices].sort((a,b)=>a-b).map(i=>lines[i]).join('\n').slice(0,18000));
 }
}catch(e){console.log('STREAM_TEXT_ERROR '+e.name);}
// One bounded connection: validate the initial snapshot, documented ping/pong
// and any naturally occurring update. A quiet source is not a failed update.
await new Promise(resolve=>{
 let ws,done=false,frames=0,updates=0,board=null,pong=false,pingSent=false;
 const finish=()=>{if(done)return;done=true;clearTimeout(timer);clearTimeout(pingTimer);
  console.log('STREAM_PROBE_SUMMARY '+JSON.stringify({frames,updates,snapshotValidated:!!board,pingSent,pong,updateObserved:updates>0}));
  try{ws?.close();}catch{}resolve();};
 const timer=setTimeout(finish,25000);
 let pingTimer=null;
 try{ws=new WebSocket('wss://api.chizumulu.net/v1/stream');
  ws.addEventListener('open',()=>console.log('STREAM_OPEN'));
  ws.addEventListener('message',e=>{
   if(e.data==='pong'){pong=true;console.log('STREAM_PONG');return;}
   frames++;
   if(typeof e.data!=='string'||e.data.length>1000000){console.log('STREAM_BINARY_OR_OVERSIZE');return;}
   try{
    const x=JSON.parse(e.data);
    console.log('STREAM_FRAME '+JSON.stringify({type:x.type??null,matchCount:x.matches?.length,removedCount:x.removed?.length}));
    const result=applyStreamFrame(board,x);
    console.log('STREAM_VALIDATION '+JSON.stringify({type:x.type,ok:result.ok,reason:result.reason??null}));
    if(!result.ok)return;
    board=result.board;logProjection(x.type,board);
    if(x.type==='snapshot'&&!pingSent&&pingTimer===null){
     pingTimer=setTimeout(()=>{try{ws.send('ping');pingSent=true;console.log('STREAM_PING');}catch(e){console.log('STREAM_PING_ERROR '+e.name);}},10000);
    }
    if(x.type==='update')updates++;
   }catch(e){console.log('STREAM_FRAME_ERROR '+e.name);}
  });
  ws.addEventListener('error',()=>{console.log('STREAM_ERROR');finish();});
  ws.addEventListener('close',e=>{console.log('STREAM_CLOSE '+e.code);finish();});
 }catch(e){console.log('STREAM_UNAVAILABLE '+e.name);finish();}
});

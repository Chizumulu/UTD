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
   if(path.startsWith('/v1/scoreboard'))console.log('BOARD_SAMPLE '+JSON.stringify({count:value.matches?.length,asOf:value.asOf,rows:value.matches?.slice(0,2).map(({events,...m})=>({...m,events:events?.slice(0,3)}))}));
   if(path.startsWith('/v1/changes'))console.log('CHANGES_SAMPLE '+JSON.stringify({cursor:value.cursor,more:value.more,changes:value.changes?.slice(0,3).map(({source,...c})=>c)}));
   if(path==='/v1/teams')console.log('TEAM_SAMPLE '+JSON.stringify({count:value.teams?.length,teams:value.teams?.map(t=>({id:t.id,name:t.name}))}));
  }
 }catch(e){console.log('SAMPLE_ERROR '+JSON.stringify({path,reason:e.name}));}
}

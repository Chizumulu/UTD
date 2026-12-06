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

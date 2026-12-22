import {spawn} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

// The initial desktop/mobile navigation tests share page state, so keep each
// entire ordered chain on one worker. Later run() cases use isolated contexts.
export function shardFor(name,count){
 if(!Number.isInteger(count)||count<1||count>2)throw Error('invalid smoke worker count');
 if(count===1||name.startsWith('desktop-1440 '))return 0;
 if(name.startsWith('mobile-390 '))return 1;
 let hash=2166136261;
 for(const ch of name){hash=Math.imul(hash^ch.charCodeAt(0),16777619)>>>0;}
 return hash%count;
}
export function mergeShardResults(lists){
 if(!Array.isArray(lists)||!lists.length||lists.length>2||lists.some(l=>!Array.isArray(l)))throw Error('invalid worker results');
 const count=lists.length,length=lists[0].length;
 if(!length||lists.some(l=>l.length!==length))throw Error('smoke workers enumerated different test counts');
 const merged=[];
 for(let i=0;i<length;i++){
  const cases=lists.map(l=>l[i]),name=cases[0]?.name;
  if(typeof name!=='string'||cases.some(c=>c?.name!==name))throw Error('test order differs at '+i);
  const owner=shardFor(name,count),actual=cases[owner];
  if(actual.delegated||(!actual.skipped&&typeof actual.ok!=='boolean'))throw Error('missing result for '+name);
  if(actual.skipped&&(actual.ok!==undefined||typeof actual.reason!=='string'||!actual.reason))throw Error('invalid skipped result '+name);
  for(let j=0;j<count;j++)if(j!==owner&&(!cases[j].delegated||cases[j].to!==owner||cases[j].ok!==undefined||cases[j].skipped))throw Error('duplicate or misrouted result '+name);
  merged.push(actual);
 }
 if(!merged.some(r=>r.ok===true))throw Error('no tests executed successfully');
 return merged;
}
async function execute(){
 const count=Number(process.env.SMOKE_LANES||'2');
 if(!Number.isInteger(count)||count<1||count>2)throw Error('SMOKE_LANES must be 1 or 2');
 const out=process.env.SMOKE_OUTPUT||'smoke-results';
 mkdirSync(out,{recursive:true});
 const started=Date.now();
 const dirs=Array.from({length:count},(_,i)=>join(out,'worker-'+(i+1)));
 const workers=dirs.map((dir,index)=>new Promise(resolve=>{
  mkdirSync(dir,{recursive:true});
  const child=spawn(process.execPath,['scripts/browser-smoke.mjs'],{
   env:{...process.env,SMOKE_OUTPUT:dir,SMOKE_SHARD_INDEX:String(index),SMOKE_SHARD_COUNT:String(count)},stdio:'inherit'
  });
  child.once('error',error=>resolve({index,error:String(error.message)}));
  child.once('close',(code,signal)=>resolve({index,code,signal}));
 }));
 const exits=await Promise.all(workers);
 const summary={workers:exits,durationMs:Date.now()-started};
 try{
  const lists=dirs.map(dir=>JSON.parse(readFileSync(join(dir,'results.json'),'utf8')));
  const results=mergeShardResults(lists);
  writeFileSync(join(out,'results.json'),JSON.stringify(results,null,2)+'\n');
  Object.assign(summary,{passed:results.filter(r=>r.ok===true).length,failed:results.filter(r=>r.ok===false).length,skipped:results.filter(r=>r.skipped).length,total:results.length});
  if(summary.failed||exits.some(x=>x.code!==0))process.exitCode=1;
 }catch(error){
  console.error('Smoke worker aggregation failed: '+error.message);
  summary.error=String(error.message);process.exitCode=1;
 }
 writeFileSync(join(out,'workers.json'),JSON.stringify(summary,null,2)+'\n');
 console.log('Smart Smoke 2 combined: '+JSON.stringify(summary));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await execute();

import {readFileSync} from 'node:fs';
import {planMmbelwaFromSource} from './plan-changes.mjs';
// Only GET/read and stdout. No --apply option, writer or notification.
const args=process.argv.slice(2);
if(args.length>1||args.some(a=>a.startsWith('-')))throw Error('Usage: node automation/mmbelwa-sync/plan-run.mjs [captured-api.json]');
const data=args.length?JSON.parse(readFileSync(args[0],'utf8')):await (async()=>{
 const response=await fetch('https://api.chizumulu.net/v1/structured?limit=40',{signal:AbortSignal.timeout(30000),headers:{accept:'application/json'}});
 if(!response.ok)throw Error('Structured API HTTP '+response.status);
 return response.json();
})();
console.log(JSON.stringify(planMmbelwaFromSource(readFileSync('data.js','utf8'),data.items),null,2));

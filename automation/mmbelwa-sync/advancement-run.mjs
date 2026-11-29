import {readFileSync} from 'node:fs';
import {planMmbelwaAdvancementFromSource} from './plan-advancement.mjs';
// GET/read and stdout only: no writer, dispatch, notification or --apply.
const args=process.argv.slice(2);
if(args.length>1||args.some(a=>a.startsWith('-')))throw Error('Usage: node automation/mmbelwa-sync/advancement-run.mjs [captured-api.json]');
const data=args.length?JSON.parse(readFileSync(args[0],'utf8')):await (async()=>{
 const response=await fetch('https://api.chizumulu.net/v1/structured?limit=40',{signal:AbortSignal.timeout(30000),headers:{accept:'application/json'}});
 if(!response.ok)throw Error('Structured API HTTP '+response.status);
 return response.json();
})();
console.log(JSON.stringify(planMmbelwaAdvancementFromSource(readFileSync('data.js','utf8'),data.items),null,2));

import {readFileSync} from 'node:fs';
import {planProtectedSync} from './protected-sync.mjs';
// Read optional captured API and ledger files; emit next ledger to stdout only.
const args=process.argv.slice(2);
if(args.length>2||args.some(a=>a.startsWith('-')))throw Error('Usage: node automation/mmbelwa-sync/protected-run.mjs [captured-api.json] [ledger.json]');
const data=args.length?JSON.parse(readFileSync(args[0],'utf8')):await (async()=>{
 const response=await fetch('https://api.chizumulu.net/v1/structured?limit=40',{signal:AbortSignal.timeout(30000),headers:{accept:'application/json'}});
 if(!response.ok)throw Error('Structured API HTTP '+response.status);
 return response.json();
})();
const ledger=args[1]?JSON.parse(readFileSync(args[1],'utf8')):undefined;
console.log(JSON.stringify(planProtectedSync(readFileSync('data.js','utf8'),data.items,{ledger}),null,2));

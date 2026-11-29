import {readFileSync} from 'node:fs';
import {matchMmbelwaFromSource} from './strict-match.mjs';
// Optional captured API JSON; no file writes, dispatches, approvals or notifications.
const input=process.argv[2];
const data=input?JSON.parse(readFileSync(input,'utf8')):await (async()=>{
 const response=await fetch('https://api.chizumulu.net/v1/structured?limit=40',{signal:AbortSignal.timeout(30000),headers:{accept:'application/json'}});
 if(!response.ok)throw Error('Structured API HTTP '+response.status);
 return response.json();
})();
console.log(JSON.stringify(matchMmbelwaFromSource(readFileSync('data.js','utf8'),data.items),null,2));

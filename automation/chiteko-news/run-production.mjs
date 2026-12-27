import {appendFileSync} from 'node:fs';
import {runProduction} from './production-runner.mjs';
try{
 const result=await runProduction();
 if(process.env.GITHUB_OUTPUT&&['unchanged','confirmed'].includes(result.status)){
  appendFileSync(process.env.GITHUB_OUTPUT,'cycle_complete=true\n');
  if(result.fullScan===true)appendFileSync(process.env.GITHUB_OUTPUT,'full_scan=true\n');
 }
 console.log(JSON.stringify({status:result.status,sequence:result.sequence??null,digest:result.digest??null,...(result.kind?{kind:result.kind,providers:result.providers||[],...(result.quality?{quality:result.quality,retention:result.retention}:{})}: {})}));
}catch{console.error('Chiteko publication blocked; review scoped credentials, configuration and pending checkpoint.');process.exitCode=1;}

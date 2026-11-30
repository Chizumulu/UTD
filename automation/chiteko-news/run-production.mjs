import {runProduction} from './production-runner.mjs';
try{
 const result=await runProduction();
 console.log(JSON.stringify({status:result.status,sequence:result.sequence??null,digest:result.digest??null}));
 if(result.status==='waiting-receipt')console.log('::warning::Chiteko publication receipt pending; reservation retained for next run.');
}catch{console.error('Chiteko publication blocked; review scoped credentials, configuration and pending checkpoint.');process.exitCode=1;}

// Manual, opt-in, read-only probe. Never writes checkpoints or publishes.
import {collectNewsInputs} from './collect-inputs.mjs';
if(process.argv.length!==3||process.argv[2]!=='--read-only')throw Error('Explicit --read-only required');
try{
 const result=await collectNewsInputs({token:process.env.GITHUB_TOKEN||undefined});
 console.log(JSON.stringify({readOnly:true,sourceCommit:result.sourceCommit,observedAt:result.observedAt,...result.evidence}));
}catch(error){console.error('News input probe failed: '+error.message);process.exitCode=1;}

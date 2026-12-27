// Independent read-only schedule check. Does not use publication/state credentials.
import {inspectPublicationSchedule} from './schedule-monitor.mjs';
const token=process.env.GITHUB_TOKEN;
if(process.env.GITHUB_REPOSITORY!=='Chizumulu/UTD'||process.env.GITHUB_REF!=='refs/heads/main'||!token){
 console.error('Trusted main read-only monitor required');process.exitCode=1;
}else{
 const result=await inspectPublicationSchedule({token,workerEnabled:true,includeAutomaticScans:true});
 console.log(JSON.stringify({event:'chiteko-independent-schedule-health',...result}));
 if(result.status!=='recent'){
  console.error('::error::Chiteko scheduled execution health '+result.status);
  process.exitCode=1;
 }
}

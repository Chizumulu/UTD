import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {auditApiSchema} from './schema-audit.mjs';
import {fetchAuditSnapshot,API_URL} from './schema-audit-fetch.mjs';
const safe={mode:'dry_run',writeAllowed:false,dispatchAllowed:false,requiresSchemaVerification:true,verificationComplete:false};
if(process.argv.length!==2||!process.env.RUNNER_TEMP)throw Error('Run in isolated CI temporary directory only');
const path=join(process.env.RUNNER_TEMP,'mmbelwa-schema-audit.json');
const captured=await fetchAuditSnapshot();
let report;
if(!captured.ok){
 report={...safe,origin:'live_get',apiUrl:API_URL,observedAt:new Date().toISOString(),status:'api_unavailable',transport:captured,unverified:['all_cup_fields'],stages:{}};
 process.exitCode=1;
}else{
 try{
  report={...auditApiSchema(readFileSync('data.js','utf8'),captured.payload,{origin:'live_get',responseSha256:captured.responseSha256}),
   apiUrl:API_URL,transport:{ok:true,httpStatus:captured.httpStatus,bytes:captured.bytes,attempts:captured.attempts}};
  if(['invalid_api_envelope','engine_comparison_error'].includes(report.status))process.exitCode=1;
 }catch{
  report={...safe,origin:'live_get',apiUrl:API_URL,observedAt:new Date().toISOString(),responseSha256:captured.responseSha256,status:'audit_error',transport:{ok:true,httpStatus:captured.httpStatus,bytes:captured.bytes},unverified:['all_cup_fields'],stages:{}};
  process.exitCode=1;
 }
}
writeFileSync(path,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({event:'mmbelwa_live_schema_audit',status:report.status,origin:report.origin,verificationComplete:false,writeAllowed:false,dispatchAllowed:false,responseSha256:report.responseSha256??null,transport:report.transport,summary:report.summary??null,coverage:report.coverage??[],stageSummary:Object.fromEntries(Object.entries(report.stages??{}).map(([k,v])=>[k,{execution:v.execution,decision:v.decision??null,matched:v.matched??null,proposals:v.proposals??null,reasons:v.reasons??{}}])),competitionCodes:report.competitionCodes??{},gateReasons:report.gateReasons??{},missingEvidence:report.missingEvidence??report.unverified}));

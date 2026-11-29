import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {collectPagination,diagnosePagination} from './pagination-audit.mjs';
if(process.argv.length!==2||!process.env.RUNNER_TEMP)throw Error('Isolated diagnostic runner only');
const file=join(process.env.RUNNER_TEMP,'mmbelwa-pagination-audit.json');
let report;
try{
 const collection=await collectPagination();
 report=diagnosePagination(readFileSync('data.js','utf8'),collection);
 if(report.status==='diagnostic_error')process.exitCode=1;
}catch{
 report={mode:'dry_run',writeAllowed:false,dispatchAllowed:false,verificationComplete:false,requiresSchemaVerification:true,status:'diagnostic_error',reason:'audit_exception',productionRecoveryVerified:false};
 process.exitCode=1;
}
writeFileSync(file,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({event:'mmbelwa_pagination_audit',...report,pages:(report.pages??[]).map(p=>({number:p.number,bytes:p.bytes,responseSha256:p.responseSha256,itemCount:p.itemCount,newSourceIds:p.newSourceIds,duplicateSourceIds:p.duplicateSourceIds,conflictingSourceIds:p.conflictingSourceIds,missingSourceIds:p.missingSourceIds,timeRange:p.timeRange,cursorState:p.cursorState,repeated:p.repeated,auditStatus:p.auditStatus,summary:p.summary,competitionCodes:p.competitionCodes,allCompetitionCodes:p.allCompetitionCodes,announcements:p.announcements,recoveredAnnouncementSources:p.recoveredAnnouncementSources,recoveredMatchRows:p.recoveredMatchRows}))}));

// Allowlisted diagnostic codes only: never emit exception text, URLs, tokens or feed bytes.
const reasons=[
 [/^Git publication HTTP (\d{3})$/,'publish-http'],
 [/^Publication evidence HTTP (\d{3})$/,'evidence-http'],
 [/^Successful main Pages deployment could not be verified$/,'deployment-unverified'],
 [/^Published feed differs from reserved bytes$/,'feed-bytes-mismatch'],
 [/^Pages commit ancestry mismatch$/,'ancestry-mismatch'],
 [/^Pages deployment changed during verification$/,'deployment-race'],
 [/^Pages evidence timestamps are inconsistent with the reservation$/,'timestamp-mismatch'],
 [/^Invalid Pages manifest$/,'manifest-invalid'],
 [/^Publication evidence too large$/,'evidence-too-large'],
 [/^Invalid main branch$/,'main-invalid']
];
export function receiptDiagnostic(error,phase){
 const message=typeof error?.message==='string'?error.message:'';
 const match=reasons.find(([pattern])=>pattern.test(message));
 const code=match?.[1]??(error?.name==='TimeoutError'?'timeout':'unclassified');
 const event={event:'chiteko-publication-diagnostic',phase:['before-publish','after-publish','after-publish-error','publish'].includes(phase)?phase:'unknown',code};
 if(['manifest','main-ref','deployment','committed-feed','public-feed','source-ancestry','main-ancestry','manifest-recheck'].includes(error?.evidenceStage))event.stage=error.evidenceStage;
 if(code==='evidence-http'||code==='publish-http')event.status=Number(message.slice(-3));
 return event;
}

const failureCodes=new Map([
 ['Invalid native editorial job','editorial-job-invalid'],
 ['Invalid pending independent audit','pending-audit-invalid'],
 ['Invalid native editorial state','editorial-state-invalid'],
 ['Invalid quota reservation','quota-reservation-invalid'],
 ['Invalid checkpoint','checkpoint-invalid'],
 ['Checkpoint checksum mismatch','checkpoint-checksum'],
 ['Invalid remote checkpoint ref','checkpoint-ref-invalid'],
 ['Dedicated private writable repository required','checkpoint-repository-unverified'],
 ['Repository renamed during operation','checkpoint-repository-changed'],
 ['Storage safety limit reached: checkpoint','checkpoint-storage-limit'],
 ['Storage safety limit reached: repository','repository-storage-limit'],
 ['Invalid staged feed','staged-feed-invalid'],
 ['Invalid article ledger entry','ledger-entry-invalid'],
 ['Public archive exceeds byte budget','feed-byte-budget']
]);
const failurePhases=new Set(['checkpoint-read','source-collection','prepare','editorial','stage-feed',
 'stage-write','reserve','reserve-write','pending-write-check']);

export function publicationFailureDiagnostic(error,phase){
 const message=typeof error?.message==='string'?error.message:'';
 const code=failureCodes.get(message)??
  (/^Private repository verification failed: HTTP [1-5][0-9]{2}$/u.test(message)?'checkpoint-metadata-http':
   error?.name==='TimeoutError'?'timeout':
   error instanceof TypeError?'type-error':
   error instanceof ReferenceError?'reference-error':
   error instanceof RangeError?'range-error':
   typeof error?.cmd==='string'&&error.cmd.startsWith('git ')?'git-command-failed':'unclassified');
 return {event:'chiteko-publication-failure',phase:failurePhases.has(phase)?phase:'unknown',code};
}

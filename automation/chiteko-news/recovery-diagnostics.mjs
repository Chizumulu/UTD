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

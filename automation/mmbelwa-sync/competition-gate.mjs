// The code allowlist is provisional, for read-only diagnostics only. No API code
// has yet been verified against a real Mmbelwa match response.
const norm=v=>typeof v==='string'?v.normalize('NFKC').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim():'';
const cupSignal=v=>/\bmmbelwa cup\b/.test(norm(v));
const foreign=v=>/\b(?:presidential|fam)\s+fa\s+cup\b|\bfa\s+cup\b|\bpresidentialfacup(?:playoffs)?\b|\bnrfa\s+(?:division\s+)?league\s*(?:one|two|1|2)\b|\b(?:ci)?nrfaleague(?:one|two)\b|\bnrfadivisionleague[12]\b/.test(norm(v));
const provisionalCodes=new Set(['mmbelwa cup','nrfa mmbelwa cup']);
const present=v=>v!==null&&v!==undefined&&v!=='';
export function competitionGate(item,m){
 const s=item?.structured??{};
 const codes=[s.competition?.code,m.competitionCode].filter(present);
 const labels=[s.competition?.name,m.competition,item?.latestObservation?.text].filter(present);
 if(s.competition?.conflict||m.competitionConflict||[...codes,...labels].some(foreign))return 'foreign_or_conflicting_competition';
 if(codes.some(c=>!provisionalCodes.has(norm(c))))return 'unverified_competition_code';
 if([s.competition?.name,m.competition].filter(present).some(v=>!cupSignal(v)))return 'unverified_competition_label';
 if(!labels.some(cupSignal)&&!codes.some(c=>provisionalCodes.has(norm(c))))return 'missing_cup_evidence';
 return null;
}

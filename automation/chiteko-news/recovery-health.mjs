// Pure read-only diagnostics; no timers, network or writes.
export function publicationHealth(pending,now=Date.now()){
 const generated=Date.parse(pending?.generatedAt);
 if(!pending)return {status:'idle'};
 if(!Number.isFinite(generated)||!Number.isFinite(now)||now<generated)return {status:'invalid-clock'};
 const ageMinutes=Math.floor((now-generated)/60000);
 return {status:ageMinutes>=30?'stalled':'pending',ageMinutes};
}
export function scheduleHealth(runs,now=Date.now()){
 if(!Array.isArray(runs)||!Number.isFinite(now))throw Error('Invalid schedule evidence');
 const eligible=runs.filter(r=>r.event==='schedule'&&r.head_branch==='main'&&Number.isFinite(Date.parse(r.created_at))&&Date.parse(r.created_at)<=now);
 const last=Math.max(-Infinity,...eligible.map(r=>Date.parse(r.created_at)));
 return {status:!Number.isFinite(last)?'no-evidence':now-last>=30*60000?'delayed':'recent',ageMinutes:Number.isFinite(last)?Math.floor((now-last)/60000):null};
}

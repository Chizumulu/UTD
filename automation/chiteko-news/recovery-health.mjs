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
 const latest=eligible.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))[0];
 const last=latest?Date.parse(latest.created_at):-Infinity;
 const started=Date.parse(latest?.run_started_at);
 const prior=eligible[1]?Date.parse(eligible[1].created_at):NaN;
 const metrics={gapMinutes:Number.isFinite(prior)?Math.floor((last-prior)/60000):null,
  queueMinutes:Number.isFinite(started)&&started>=last?Math.floor((started-last)/60000):null};
 return {...metrics,status:!Number.isFinite(last)?'no-evidence':now-last>=30*60000?'delayed':latest.status==='completed'&&latest.conclusion&&latest.conclusion!=='success'?'failed':'recent',ageMinutes:Number.isFinite(last)?Math.floor((now-last)/60000):null};
}

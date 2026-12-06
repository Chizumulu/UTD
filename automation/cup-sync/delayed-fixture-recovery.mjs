// Shared, narrow delayed-final date gate. No guessed match dates, no network.
const present=v=>v!=null&&v!=='';
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
export const canRecoverDate=(fixture,next)=>day(fixture?.date)&&day(next)&&next>fixture.date&&
 !['homeScore','awayScore','pso','winnerSide'].some(k=>present(fixture[k]))&&
 !fixture.forfeit&&!fixture.cancelled&&!fixture.canceled&&
 !/^(?:finished|full_time|ended|completed|ft|forfeit|cancelled|canceled|abandoned|awarded|walk[ _-]?over)$/i.test(fixture.status??'')&&
 !/^(?:forfeit|cancelled|canceled|abandoned|awarded|walk[ _-]?over)$/i.test(fixture.resultType??'');
export function validRecoveryClock(item,date,now=Date.now()){
 const ts=item?.sourceTimestamp;
 if(!day(date)||typeof ts!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(ts))return false;
 const ms=Date.parse(ts);
 return Number.isFinite(ms)&&ms<=now&&now-ms<=7*86400000&&new Date(ms+7200000).toISOString().slice(0,10)>=date;
}
// A rescheduling notice must explicitly name both dates in the original text
// as well as the structured old/new pair. A final report alone without a
// verified date heading or explicit notice may not move a registered fixture.
export function explicitRescheduleEvidence(item,fixture,date,{parseDate,normalizeTeam,now=Date.now()}){
 if(!canRecoverDate(fixture,date)||!validRecoveryClock(item,fixture.date,now))return false;
 const raw=String(item?.latestObservation?.text??'').normalize('NFKC');
 if(!/\b(?:fixture|match)\s+(?:re\s*[-–]?\s*schedul\w*|change|update)\b/i.test(raw))return false;
 const dates=raw.match(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[-/ ](?:\d{1,2}|[A-Za-z]{3,9})[-/ ,]+\d{4})\b/g)??[];
 if(!dates.some(d=>parseDate(d)===fixture.date)||!dates.some(d=>parseDate(d)===date))return false;
 const exact=raw.split(/\r?\n/).map(l=>l.trim().match(/^(?:fixture|match)\s+(?:re\s*[-–]?\s*schedul\w*|change|update)\s*:\s*(.*?)\s+vs\.?\s+(.*?)\s+from\s+(.+?)\s+to\s+(.+?)\s*$/i)).filter(Boolean);
 if(!exact.some(p=>[normalizeTeam(p[1]),normalizeTeam(p[2])].sort().join('|')===[normalizeTeam(fixture.home),normalizeTeam(fixture.away)].sort().join('|')&&parseDate(p[3])===fixture.date&&parseDate(p[4])===date))return false;
 const pair=[normalizeTeam(fixture.home),normalizeTeam(fixture.away)].sort().join('|');
 const facts=(item.structured?.facts??[]).filter(x=>{
  const n=x?.data;
  if(x?.type!=='notice'||n?.notice_type!=='schedule_change'||(n.field??'date')!=='date')return false;
  const p=String(n.subject??'').match(/^(.*?)\s+vs\.?\s+(.*?)(?:\s+fixture)?$/i);
  return p&&[normalizeTeam(p[1]),normalizeTeam(p[2])].sort().join('|')===pair&&parseDate(n.old_value)===fixture.date&&parseDate(n.new_value)===date;
 });
 return facts.length===1;
}
export function matchesRecovery(map,fixture,date){
 const proof=map?.get(fixture.id);
 return canRecoverDate(fixture,date)&&proof?.oldDate===fixture.date&&proof?.newDate===date;
}

export function recoveryStateChanges(fixture){
 const changes={};
 if(fixture.postponed===true)changes.postponed=false;
 if(/^postponed$/i.test(fixture.status??''))changes.status=null;
 if(/^postponed$/i.test(fixture.resultType??''))changes.resultType=null;
 return changes;
}
export function permitsRecoveryField(map,fixture,field,value){
 const proof=map?.get(fixture.id);
 if(!proof||!matchesRecovery(map,fixture,proof.newDate))return false;
 if(field==='date')return value===proof.newDate;
 const changes=recoveryStateChanges(fixture);
 return Object.hasOwn(changes,field)&&changes[field]===value;
}

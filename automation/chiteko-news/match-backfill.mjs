// Explicit, reviewed backfill only. Never infer a score or replay the entire baseline.
import {fingerprint,importance} from './engine.mjs';
export function reviewedMatchEvents(snapshot,requests=[],{now,maxAgeDays=7}={}){
 if(!Array.isArray(requests)||requests.length>20||!Number.isFinite(Date.parse(now))||maxAgeDays!==7)throw Error('Invalid match backfill request');
 const seen=new Set(),out=[];
 for(const request of requests){
  const f=snapshot.facts.find(row=>row.id===request?.id);
  const day=f?.date?Date.parse(f.date+'T00:00:00+02:00'):NaN;
  const age=Date.parse(now)-day;
  if(!f||f.kind!=='match'||!f.resolved||f.postponed||!f.result||!Number.isFinite(age)||age<0||age>7*86400000||
   fingerprint(f)!==request.evidenceHash||typeof request.reason!=='string'||!request.reason.trim()||seen.has(f.id))
   throw Error('Unverified or duplicate match backfill');
  seen.add(f.id);
  const type=f.competition!=='league'&&f.result.winner?'qualifier':'result';
  out.push({id:f.id,type,competition:f.competition,club:f.club,...importance(type,f),fact:f,previous:null});
 }
 return out;
}

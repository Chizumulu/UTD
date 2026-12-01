// Explicit, reviewed backfill only. Never infer a score or replay the entire baseline.
import {fingerprint,importance,fixtureKickoff} from './engine.mjs';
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

// One explicitly reviewed result, not a general historical replay.
// The source is still independently checksum-verified by collectNewsInputs.
export function reviewedRecoveryRequests(snapshot,ledger,now){
 if(!ledger?.snapshot)return [];
 const id='faCup2627:north-playoff-1';
 if(ledger.articles.some(a=>a.id===id||a.sourceFactId===id)||ledger.aliases.some(a=>a.source===id))return [];
 const f=snapshot.facts.find(row=>row.id===id);
 if(!f||f.kind!=='match'||f.competition!=='faCup2627'||!f.resolved||f.postponed||
  f.home!=='Emazwini FC'||f.away!=='Chandamale FC'||f.date!=='2026-11-29'||
  f.result?.kind!=='score'||f.result.winner!=='away'||f.result.pso!==null||
  f.result.score?.length!==2||f.result.score[0]!==0||f.result.score[1]!==3)return [];
 const request={id,evidenceHash:fingerprint(f),reason:'Reviewed FA Cup 2026-11-29 registered result'};
 try{reviewedMatchEvents(snapshot,[request],{now});return [request];}catch{return [];}
}


// Complete, checksum-verified current registration only. The original article
// ID, aliases and held/withdrawn entries all count as existing history.
export function missingClubEvents(snapshot,ledger,now){
 if(!ledger.snapshot)return [];
 const known=new Set([...ledger.articles.flatMap(a=>[a.id,a.sourceFactId]),...ledger.aliases.map(a=>a.source)]);
 const at=Date.parse(now),windowMs=7*86400000;
 const events=[];
 for(const fact of snapshot.facts){
  if(fact.kind!=='match'||!fact.club||!fact.resolved||fact.postponed||known.has(fact.id))continue;
  const day=Date.parse(fact.date+'T00:00:00+02:00');
  const kick=fixtureKickoff(fact);
  const eligible=fact.result?day>=at-windowMs&&day<=at&&(!Number.isFinite(kick)||kick<=at):kick>at&&kick<=at+windowMs;
  if(!eligible)continue;
  const type=fact.result?(fact.competition!=='league'&&fact.result.winner?'qualifier':'result'):(fact.lineup?'lineup':'fixture');
  events.push({id:fact.id,type,competition:fact.competition,club:true,...importance(type,fact),fact,previous:null});
 }
 return events;
}

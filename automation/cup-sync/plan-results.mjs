import {explicitRescheduleEvidence,validRecoveryClock,recoveryStateChanges} from './delayed-fixture-recovery.mjs';
import {matchCupItems,normalizeTeam} from './match-fixtures.mjs';
import {parseDate} from './plan-schedule.mjs';
const score=n=>Number.isSafeInteger(n)&&n>=0;
const finalStatus=new Set(['full_time','finished','ended']);
const present=v=>v!=null&&v!=='';
const blocked=f=>f.postponed||f.cancelled||f.canceled||/^(cancelled|canceled|abandoned|postponed)$/i.test(f.status??'')||/^(cancelled|canceled|abandoned|postponed)$/i.test(f.resultType??'');
const unresolved=v=>!v||/\bwinner\b|\btbd\b|\//i.test(v);
const norm=v=>String(v??'').normalize('NFKC').replace(/(\d)\uFE0F?\u20E3/g,'$1').replace(/[’']/g,'').replace(/[–—➖]/g,'-').replace(/[*_]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
const linesOf=item=>String(item?.latestObservation?.text??'').split(/\r?\n/).map(norm);
const psoOf=v=>typeof v==='string'&&/^\d+\s*:\s*\d+$/.test(v)?v.split(':').map(Number):null;
function corroboratedPso(item,m,p){
 if(!p||!p.every(score)||p[0]===p[1])return false;
 // Exact score line and explicit competition proof. This grammar is verified
 // for the common engine, but no live FA Cup PK observation has been seen yet.
 const lines=linesOf(item),h=norm(m.homeTeam),a=norm(m.awayTeam);
 const base=h+' '+m.homeScore+'-'+m.awayScore+' '+a;
 const expected=[base+' ('+p[0]+'-'+p[1]+' pens)',base+' (pens '+p[0]+'-'+p[1]+')',h+' ('+m.homeScore+')'+p[0]+'-'+p[1]+'('+m.awayScore+')'+a];
 return lines.some(l=>expected.some(e=>l.replace(/\s*([-:()])\s*/g,'$1')===e.replace(/\s*([-:()])\s*/g,'$1')));
}
function explicitWinner(item,m){
 if(!['home','away'].includes(m.winnerSide))return null;
 const w=norm(m[m.winnerSide+'Team']),l=norm(m[m.winnerSide==='home'?'awayTeam':'homeTeam']);
 return linesOf(item).some(s=>s===w+' advances on penalties against '+l||s===w+' wins on penalties against '+l)?m.winnerSide:null;
}
export function planResults(items,cup,{now=Date.now()}={}){
 const batches=(items??[]).map(item=>matchCupItems([item],cup));
 const matched=batches.flatMap(b=>b.matched),skipped=batches.flatMap(b=>b.skipped);
 const held=[...skipped],proposals=[],groups=new Map();
 for(const hit of matched){
  const m=hit.match,f=cup.rounds[hit.roundIndex].matches[hit.matchIndex];
  const hold=reason=>held.push({source:hit.source,fixtureId:hit.fixtureId,reason});
  if(!finalStatus.has(m.status)){hold('not_final');continue;}
  if(blocked(m)){hold('non_completed_fixture');continue;}
  const date=parseDate(m.dateText);
  const item=items.find(i=>String(i.rawUpdateId)===String(hit.source));
  const dateChanged=!!f.date&&f.date!==date;
  const dateProof=dateChanged&&date&&f.id&&validRecoveryClock(item,date,now)&&items.some(notice=>{
   if(Date.parse(notice.sourceTimestamp??'')>Date.parse(item?.sourceTimestamp??''))return false;
   const matching=matchCupItems([notice],cup).matched.filter(x=>x.fixtureId===f.id&&parseDate(x.match.dateText)===date);
   return matching.length===1&&explicitRescheduleEvidence(notice,f,date,{parseDate,normalizeTeam,now});
  });
  if(blocked(f)&&!dateProof){hold('non_completed_fixture');continue;}
  if(!date||dateChanged&&!dateProof){hold('missing_or_conflicting_result_date');continue;}
  const [a,b]=hit.bracketScores;
  const fields={...(!f.date||dateProof?{date}:{}),...(dateProof?recoveryStateChanges(f):{})};
  let winnerSide=null;
  // Cup scores do not depend on scorer availability or a forfeit classification.
  // Preserve existing explicit metadata, but never create a forfeit flag here.
  if(score(a)&&score(b)){
   // Fail closed on a bracketed raw result misread by the structured API.
   // The NRFA batch adapter is independently verified only for Mmbelwa.
   if(!present(m.pso)&&linesOf(item).some(l=>/\(\d+\)\s*\d+\s*[-:]\s*\d+\s*\(\d+\)/.test(l))){hold('unverified_bracketed_score');continue;}
   Object.assign(fields,{homeScore:a,awayScore:b});
   if(a!==b){
    if(present(m.pso)){hold('unexpected_shootout');continue;}
    winnerSide=a>b?'home':'away';
   }else if(present(m.pso)){
    const p=psoOf(m.pso);
    if(!corroboratedPso(item,m,p)){hold('unverified_shootout');continue;}
    const [x,y]=hit.reversed?[p[1],p[0]]:p;
    fields.pso=x+':'+y;winnerSide=x>y?'home':'away';
   }else{
    const w=explicitWinner(item,m);
    if(w){winnerSide=hit.reversed?(w==='home'?'away':'home'):w;fields.winnerSide=winnerSide;}
   }
  }else{
   const w=explicitWinner(item,m);
   if(present(a)||present(b)||!w||present(m.pso)){hold('invalid_score');continue;}
   winnerSide=hit.reversed?(w==='home'?'away':'home'):w;fields.winnerSide=winnerSide;
  }
  const reportedSide=['home','away'].includes(m.winnerSide)?(hit.reversed?(m.winnerSide==='home'?'away':'home'):m.winnerSide):null;
  if(winnerSide&&reportedSide&&winnerSide!==reportedSide){hold('reported_winner_conflict');continue;}
  if(winnerSide&&['home','away'].includes(f.winnerSide)&&f.winnerSide!==winnerSide){hold('stored_winner_conflict');continue;}
  if(!winnerSide&&['home','away'].includes(f.winnerSide)){hold('stored_winner_conflict');continue;}
  const g=groups.get(hit.fixtureId)??[];g.push({hit,f,fields,winnerSide,dateProof,date});groups.set(hit.fixtureId,g);
 }
 for(const [fixtureId,g] of groups){
  // A tied full-time snapshot and a matching later shootout are compatible;
  // any different score or winner remains a conflict.
  const first=[...g].sort((a,b)=>Number(!!b.fields.pso)-Number(!!a.fields.pso)||Number(!!b.winnerSide)-Number(!!a.winnerSide)||Object.keys(b.fields).length-Object.keys(a.fields).length)[0],{fields,f,winnerSide,hit,dateProof}=first;
  const incompatible=g.some(x=>x.date!==first.date||Object.entries(x.fields).some(([k,v])=>present(fields[k])&&fields[k]!==v)||x.winnerSide&&x.winnerSide!==winnerSide||present(x.fields.homeScore)&&(!present(fields.homeScore)||!present(fields.awayScore)));
  if(incompatible||Object.entries(fields).some(([k,v])=>present(f[k])&&f[k]!==v&&!(dateProof&&(k==='date'||Object.hasOwn(recoveryStateChanges(f),k))))||present(f.pso)&&!fields.pso){
   held.push({fixtureId,reason:'conflicting_result_requires_review'});continue;
  }
  const changes=Object.fromEntries(Object.entries(fields).filter(([k,v])=>f[k]!==v));
  if(!Object.keys(changes).length)continue;
  const winner=winnerSide?f[winnerSide]:null,advance=[];
  let conflict=false;
  if(winner&&f.id)for(const [ri,r] of cup.rounds.entries())for(const [mi,next] of (r.matches??[]).entries())for(const side of ['home','away']){
   if(next[side+'WinnerOf']!==f.id)continue;
   if(unresolved(next[side])&&!blocked(next)&&!present(next.homeScore)&&!present(next.awayScore)&&!present(next.winnerSide))advance.push({roundIndex:ri,matchIndex:mi,side,team:winner});
   else if(normalizeTeam(next[side])!==normalizeTeam(winner)){held.push({fixtureId,reason:'confirmed_qualifier_conflict',roundIndex:ri,matchIndex:mi});conflict=true;}
  }
  if(conflict)continue;
  proposals.push({fixtureId,roundIndex:hit.roundIndex,matchIndex:hit.matchIndex,changes,...(dateProof?{authorizedDateChange:true,previousDate:f.date}:{}),winner,regularOutcome:score(fields.homeScore)&&score(fields.awayScore)?fields.homeScore===fields.awayScore?'draw':winnerSide:null,advance,sources:g.map(x=>x.hit.source)});
 }
 return {proposals,held};
}

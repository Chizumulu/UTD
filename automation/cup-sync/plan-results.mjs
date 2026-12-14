import {explicitRescheduleEvidence,validRecoveryClock,recoveryStateChanges} from './delayed-fixture-recovery.mjs';
import {matchCupItems,normalizeTeam,nrfaFaResultsHeading} from './match-fixtures.mjs';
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
// Match only the exact structured pair in a result line, ignoring trailing venue.
function rawPairResults(item,m){
 const h=normalizeTeam(m.homeTeam),a=normalizeTeam(m.awayTeam),rows=[];
 let date=null;
 for(const line of linesOf(item)){
  const heading=parseDate(line.replace(/^#\s*/,'').replace(/\s*\(?results?\)?$/i,'').trim());
  if(heading){date=heading;continue;}
  const body=line.replace(/^\s*(?:\d+\.|\.)\s*/,'').replace(/^(?:full\s*time|ft|final(?:\s+score)?|result)\s*[:\-]?\s+/i,'').split(/\s*@/)[0].trim();
  const pk=body.match(/^(.+?)\s*\((\d{1,2})\)\s*(\d{1,2})\s*-\s*(\d{1,2})\s*\((\d{1,2})\)\s*(.+)$/);
  const plain=!pk&&body.match(/^(.+?)\s*(\d{1,2})\s*[-:]\s*(\d{1,2})\s*(.+)$/);
  if(!pk&&!plain)continue;
  const x=normalizeTeam(pk?pk[1]:plain[1]),y=normalizeTeam(pk?pk[6]:plain[4]);
  if(!((x===h&&y===a)||(x===a&&y===h)))continue;
  const orient=p=>x===h?p:[p[1],p[0]];
  rows.push({date,regulation:orient(pk?[+pk[2],+pk[5]]:[+plain[2],+plain[3]]),penalties:pk?orient([+pk[3],+pk[4]]):null});
 }
 return [...new Map(rows.map(r=>[JSON.stringify(r),r])).values()];
}
function recoverMissingDate(item,fixture,raw,now){
 if(!raw||!fixture.date||!validRecoveryClock(item,fixture.date,now))return null;
 if(raw.date)return raw.date===fixture.date?fixture.date:null;
 const at=Date.parse(item.sourceTimestamp),day=new Date(at+7200000).toISOString().slice(0,10);
 const kickoff=fixture.time?Date.parse(fixture.date+'T'+fixture.time+':00+02:00'):NaN;
 return day===fixture.date&&Number.isFinite(kickoff)&&at>=kickoff?fixture.date:null;
}
// Observed API 732 grammar: the named winner leads the PK score, while
// the structured scores are regulation. Require an independent exact pair
// final before turning the narrative into a PK result.
function namedShootout(item,m){
 const h=normalizeTeam(m.homeTeam),a=normalizeTeam(m.awayTeam),out=[];
 for(const line of linesOf(item)){
  const p=line.match(/^(.+?)\s+advances?\s+after\s+a\s+(\d{1,2})\s*-\s*(\d{1,2})\s+penalty shootout victory following a\s+(\d{1,2})\s*-\s*(\d{1,2})\s+draw\.?$/i);
  if(!p)continue;
  const winner=normalizeTeam(p[1]),x=+p[2],y=+p[3],u=+p[4],v=+p[5];
  if((winner!==h&&winner!==a)||x<=y||u!==v||m.homeScore!==u||m.awayScore!==v)continue;
  out.push({date:null,regulation:[u,v],penalties:winner===h?[x,y]:[y,x]});
 }
 return out.length===1?out[0]:null;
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
  const item=items.find(i=>String(i.rawUpdateId)===String(hit.source));
  const rawRows=rawPairResults(item,m);
  if(rawRows.length>1){hold('conflicting_raw_pair_results');continue;}
  let raw=rawRows[0];
  // Short-title regional results need exact score-line corroboration, not just a guessed API classification.
  if(nrfaFaResultsHeading(item)&&!raw){hold('unverified_regional_result_line');continue;}
  if(!raw||!raw.penalties){
   const narrative=namedShootout(item,m);
   const narrativeDate=narrative&&(!raw||raw.regulation.join(':')===narrative.regulation.join(':'))&&(parseDate(m.dateText)??(!present(m.dateText)?recoverMissingDate(item,f,raw??narrative,now):null));
   if(narrativeDate&&validRecoveryClock(item,narrativeDate,now)&&matched.some(other=>{
    if(other.fixtureId!==hit.fixtureId||String(other.source)===String(hit.source)||!finalStatus.has(other.match.status))return false;
    const corroborator=items.find(i=>String(i.rawUpdateId)===String(other.source));
    const rows=rawPairResults(corroborator,other.match);
    if(rows.length!==1)return false;
    const proof=rows[0],date=parseDate(other.match.dateText)??(!present(other.match.dateText)?recoverMissingDate(corroborator,f,proof,now):null);
    return date===narrativeDate&&(!proof.date||proof.date===date)&&validRecoveryClock(corroborator,date,now)&&
     proof.regulation[0]===other.match.homeScore&&proof.regulation[1]===other.match.awayScore&&
     proof.regulation.join(':')===narrative.regulation.join(':')&&
     (!proof.penalties||(other.reversed===hit.reversed?proof.penalties:[proof.penalties[1],proof.penalties[0]]).join(':')===narrative.penalties.join(':'));
   }))raw={...narrative,date:raw?.date??narrative.date};
  }
  const date=parseDate(m.dateText)??(!present(m.dateText)?recoverMissingDate(item,f,raw,now):null);
  if(raw?.date&&date&&raw.date!==date){hold('raw_result_date_conflict');continue;}
  const dateChanged=!!f.date&&f.date!==date;
  const dateProof=dateChanged&&date&&f.id&&validRecoveryClock(item,date,now)&&items.some(notice=>{
   if(Date.parse(notice.sourceTimestamp??'')>Date.parse(item?.sourceTimestamp??''))return false;
   const matching=matchCupItems([notice],cup).matched.filter(x=>x.fixtureId===f.id&&parseDate(x.match.dateText)===date);
   return matching.length===1&&explicitRescheduleEvidence(notice,f,date,{parseDate,normalizeTeam,now});
  });
  if(blocked(f)&&!dateProof){hold('non_completed_fixture');continue;}
  if(!date||dateChanged&&!dateProof){hold('missing_or_conflicting_result_date');continue;}
  let [a,b]=hit.bracketScores;
  let effectivePso=m.pso;
  if(raw?.penalties){
   const reg=raw.regulation,pk=raw.penalties;
   const same=p=>m.homeScore===p[0]&&m.awayScore===p[1];
   if(reg[0]!==reg[1]||pk[0]===pk[1]||
     (present(m.pso)?!same(reg)||psoOf(m.pso)?.join(':')!==pk.join(':'):!same(reg)&&!same(pk))){
    hold('unverified_bracketed_score');continue;
   }
   [a,b]=hit.reversed?[reg[1],reg[0]]:reg;
   effectivePso=pk.join(':');
  }else if(raw&&score(m.homeScore)&&score(m.awayScore)&&(raw.regulation[0]!==m.homeScore||raw.regulation[1]!==m.awayScore)){
   hold('raw_structured_score_conflict');continue;
  }
  const fields={...(!f.date||dateProof?{date}:{}),...(dateProof?recoveryStateChanges(f):{})};
  let winnerSide=null;
  // Cup scores do not depend on scorer availability or a forfeit classification.
  // Preserve existing explicit metadata, but never create a forfeit flag here.
  if(score(a)&&score(b)){
   // Fail closed on a bracketed raw result misread by the structured API.
   // The NRFA batch adapter is independently verified only for Mmbelwa.
   if(!raw?.penalties&&!present(m.pso)&&linesOf(item).some(l=>/\(\d+\)\s*\d+\s*[-:]\s*\d+\s*\(\d+\)/.test(l))&&!raw){hold('unverified_bracketed_score');continue;}
   Object.assign(fields,{homeScore:a,awayScore:b});
   if(a!==b){
    if(present(effectivePso)){hold('unexpected_shootout');continue;}
    winnerSide=a>b?'home':'away';
   }else if(present(effectivePso)){
    const p=psoOf(effectivePso);
    if(!raw?.penalties&&!corroboratedPso(item,m,p)){hold('unverified_shootout');continue;}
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
  if(winner&&f.id)for(const [ri,r] of cup.rounds.entries())for(const [mi,next] of (r.matches??[]).entries())for(const side of ['home','away']){
   if(next[side+'WinnerOf']!==f.id)continue;
   if(unresolved(next[side])&&!blocked(next)&&!present(next.homeScore)&&!present(next.awayScore)&&!present(next.winnerSide))advance.push({roundIndex:ri,matchIndex:mi,side,team:winner});
   else if(normalizeTeam(next[side])!==normalizeTeam(winner)){held.push({fixtureId,reason:'confirmed_qualifier_conflict',roundIndex:ri,matchIndex:mi});}
  }
  proposals.push({fixtureId,roundIndex:hit.roundIndex,matchIndex:hit.matchIndex,changes,...(dateProof?{authorizedDateChange:true,previousDate:f.date}:{}),winner,regularOutcome:score(fields.homeScore)&&score(fields.awayScore)?fields.homeScore===fields.awayScore?'draw':winnerSide:null,advance,sources:g.map(x=>x.hit.source)});
 }
 return {proposals,held};
}

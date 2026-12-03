// Match labels are presentation aliases for registered data, never additional evidence.
export const nameKey=value=>String(value??'').normalize('NFKC').toLowerCase()
  .replace(/(?:\s+FC\b|풋볼클럽)/giu,'').replace(/[\s\p{P}]+/gu,'');
// User-confirmed editorial evidence, 2026-12-03 KST. No official disciplinary notice supplied.
export function confirmedForfeitCause(f){
  if(f.id==='league:utd-2026.chizumulu-united-fc.lube-masters-fc'&&
     f.competition==='league'&&f.date==='2026-12-01'&&f.result?.kind==='forfeit'&&
     f.result.winner==='home'&&f.result.score?.join(':')==='3:0'){
    return {causeKnown:true,causeCode:'away-participation-withdrawal',causeKo:'루베 마스터즈의 원정 참가 포기',
      causeTeam:f.awayKo||f.away,causeSource:'user-confirmed'};
  }
  return {causeKnown:false};
}
const withdrawalClaim=/(?:원정\s*(?:경기\s*)?참가(?:를|의)?\s*포기|원정\s*출전(?:을)?\s*포기|기권|불참|노쇼)/u;
const disciplinaryClaim=/(?:부적격|무자격|미등록|등록\s*위반|출전\s*자격\s*(?:위반|미달|없)|선수\s*자격\s*위반|징계|실격|승부\s*조작|부정\s*출전)/u;
export function confirmedWithdrawalClaim(value,fixture){
  if(!fixture?.causeKnown||fixture.causeCode!=='away-participation-withdrawal'||!fixture.causeTeam)return false;
  // Controlled, affirmative wording ties the reason to the specific losing team.
  // Do not let a valid phrase authorize an unrelated accusation in the same unit.
  if(disciplinaryClaim.test(value))return false;
  const team=nameKey(fixture.causeTeam);
  const normalized=nameKey(value);
  return (normalized.includes(team+'의원정참가포기')||normalized.includes(team+'원정참가포기')||normalized.includes(team+'가원정참가를포기')||
    normalized.includes(team+'는원정참가를포기')||normalized.includes(team+'측의원정참가포기'))&&
    !/포기하지|포기가\s*아니|포기한\s*것이\s*아니|기권|불참|노쇼|(?:부상|교통|재정|심판|날씨).{0,18}(?:때문|인해)/u.test(value);
}
export function sensitiveClaimIssue(value,primary,rows){
  if(disciplinaryClaim.test(value))return 'unsupported-sensitive-detail';
  if(withdrawalClaim.test(value)){
    const candidates=primary?[primary]:contextFixtures(value,rows);
    if(candidates.length!==1||!confirmedWithdrawalClaim(value,candidates[0]))return 'unsupported-forfeit-detail';
  }
  // A prior registered meeting rules out a claimed first meeting of this pair.
  if(primary&&/(?:첫\s*번째|첫|최초)\s*(?:맞대결|대결|경기|만남)/u.test(value)&&
    !/^(?:지난|이전|과거|당시|직전)/u.test(value.trim())&&
    !/(?:첫\s*번째|첫|최초)\s*(?:맞대결|대결|경기|만남)(?:로|이라고)\s*(?:볼\s*수\s*없|단정할\s*수\s*없)/u.test(value)&&rows.some(r=>
      r.evidence!==primary.evidence&&r.date&&primary.date&&r.date<primary.date&&
      r.teams.map(nameKey).sort().join('|')===primary.teams.map(nameKey).sort().join('|')&&
      ['played','shootout','forfeit','winner-only'].includes(matchStatus(r))))return 'head-to-head-conflict';
  return null;
}
const venueAliases={chisumbu:['치숨부','치스문부'],lupasoground:['루파소 그라운드','루파소'],mkondeziground:['므콘데지 그라운드','음콘데지 그라운드']};
export function roundNumber(label){
  const value=String(label??'').toLowerCase().replace(/[_-]/gu,' ');
  if(/second/u.test(value))return 2;
  if(/first/u.test(value))return 1;
  const match=value.match(/(?:round|r|play\s*off|라운드)\s*(\d+)|(\d+)\s*(?:라운드|r\b)/iu);
  return match?Number(match[1]??match[2]):null;
}
export const koreanDates=/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일/gu;
const isoDates=/\b(\d{4})-(\d{2})-(\d{2})\b/gu;
const koreanClocks=/(?:(오전|오후)\s*)?(\d{1,2})시(?:\s*(\d{1,2})분|\s*(반))?/gu;
const markedClocks=/(\d{1,2}):(\d{2})(?=\s*(?:CAT|말라위|현지|킥오프))/giu;
const clockPrefix=/(?:오전|오후|현지\s*시간|킥오프)\s*(\d{1,2}):(\d{2})/gu;
const pad=value=>String(value).padStart(2,'0');
export function matchStatus(fixture){
  if(fixture.status)return fixture.status;
  if(fixture.cancelled)return 'cancelled';
  if(fixture.postponed)return 'postponed';
  if(fixture.kind==='forfeit')return 'forfeit';
  if(fixture.shootoutHomeAway)return 'shootout';
  if(fixture.kind==='winner-only')return 'winner-only';
  return fixture.kind==='score'?'played':'scheduled';
}
const dateClaimMatches=(claim,date)=>!!date&&
  (!claim[0]||Number(date.slice(0,4))===Number(claim[0]))&&date.slice(5)===pad(claim[1])+'-'+pad(claim[2]);
export function fixtureRows(facts){
  return facts.flatMap(row=>{
    const value=row.data;
    const rows=Array.isArray(value)?value:value?.matches??[value];
    return rows.filter(f=>Array.isArray(f?.teams)&&f.teams.length===2).map(f=>({...f,evidence:row.id}));
  });
}
function dateClaims(value){
  return [...value.matchAll(isoDates),...value.matchAll(koreanDates)].map(m=>m.slice(1,4));
}
export function contextFixtures(value,rows){
  const dates=dateClaims(value);
  const text=nameKey(value);
  const named=rows.filter(f=>f.teams.filter(n=>text.includes(nameKey(n))).length===2);
  const selected=named.length?named:rows;
  const dated=selected.filter(f=>dates.some(claim=>dateClaimMatches(claim,f.date)));
  if(dated.length)return dated;
  const rounds=[...value.matchAll(/(\d+)\s*(?:라운드|R\b)/giu)].map(m=>Number(m[1]));
  const byRound=selected.filter(f=>rounds.includes(roundNumber(f.round)));
  return byRound.length?byRound:selected;
}
export function normalizedMatchText(value,rows){
  const hasDate=claim=>rows.some(r=>dateClaimMatches(claim,r.date));
  const hasClock=(hour,minute)=>Number(hour)<24&&Number(minute)<60&&
    rows.some(r=>[r.scheduledLocalTime,r.timeCAT].includes(pad(hour)+':'+pad(minute)));
  let conflict=false;
  const without=value.normalize('NFKC')
    .replace(isoDates,(_,y,m,d)=>{if(!hasDate([y,m,d]))conflict=true;return '';})
    .replace(koreanDates,(_,y,m,d)=>{if(!hasDate([y,m,d]))conflict=true;return '';})
    .replace(koreanClocks,(_,period,hours,minutes,half)=>{
      const h=Number(hours),converted=period?(h%12)+(period==='오후'?12:0):h;
      if((period&&(h<1||h>12))||!hasClock(converted,minutes??(half?30:0)))conflict=true;
      return '';
    })
    .replace(markedClocks,(_,h,m)=>{if(!hasClock(h,m))conflict=true;return '';})
    .replace(clockPrefix,(_,h,m)=>{if(!hasClock(h,m))conflict=true;return '';})
    .replace(/(\d+)\s*(?:라운드|R\b)/giu,(_,round)=>{
      if(!rows.some(row=>roundNumber(row.round)===Number(round)))conflict=true;
      return '';
    });
  return {without,conflict};
}
export function statusIssue(value,primary,rows){
  const sensitive=sensitiveClaimIssue(value,primary,rows);
  if(sensitive)return sensitive;
  if(!primary)return null;
  const clauses=value.split(/[,，]\s*(?=(?:반면\s*)?이번|현재)|(?<=지만|으나)\s+(?=이번|현재)/u);
  for(const clause of clauses){
    const options=contextFixtures(clause,rows);
    const past=/^(?:당시|앞선|지난|이전|과거|직전)/u.test(clause.trim());
    const contextual=options.length===1?options[0]:past?options.find(f=>f.evidence!==primary.evidence):null;
    const current=/^(?:이번|해당|이날|현재|이\s*경기)/u.test(clause.trim());
    const fixture=current?primary:contextual??primary;
    const status=matchStatus(fixture);
    const unknown=/(?:확인할\s*수\s*없|확인되지\s*않|확인되지\s*않았|알려지지\s*않)/u;
    const reasons=clause.split(/[,，]|(?:으며|했고|했고도)\s*/u);
    if(status==='forfeit'&&reasons.some(part=>{
      if(/(?:원인|사유|진행\s*여부|판정\s*시점|확정\s*시각)/u.test(part)&&unknown.test(part))
        return fixture.causeKnown&&/(?:원인|사유)/u.test(part);
      if(/(?:경기|대결).{0,72}(?:치러지지\s*않았|열리지\s*않았|진행되지\s*않았)(?!\s*(?:는지|다고\s*단정))/u.test(part)&&!unknown.test(part))return true;
      if(/경기\s*시작\s*전|킥오프\s*전|경기\s*도중|경기\s*중단|(?:경기|대결).{0,12}(?:치르지\s*않|치러지지\s*않|열리지\s*않|하지\s*않|진행되지\s*않)/u.test(part))return true;
      if(confirmedWithdrawalClaim(part,fixture))return false;
      return /기권|불참|노쇼|(?:원인|사유)(?:이|은|가|는)?\s*공개되지|몰수\s*(?:사유|원인).{0,12}(?:때문|인해)|실제.{0,12}(?:열렸|진행됐|진행되|치러졌|치러지지|이루어)|(?:열린|치러진|진행된)\s*(?:[\p{L}\p{N}]+\s*){0,6}(?:경기|대결)|(?:경기|대결)(?:가|이|는|은)?\s*(?:예정.{0,10}(?:시각|시간)에\s*)?(?:진행됐|진행되|열렸|치러졌|열리지|치러지지)|(?:\d{1,2}:\d{2}|\d{1,2}시).{0,15}(?:결과|판정).{0,10}확정/u.test(part);
    }))return 'unsupported-forfeit-detail';
    if(/몰수\s*(?:승|패|경기|처리)|기권(?:했|으로|승|패)/u.test(clause)&&status!=='forfeit')return 'fixture-status-conflict';
    if(/취소(?:됐|되|된|됐다|했|처리)|경기\s*취소/u.test(clause)&&status!=='cancelled')return 'fixture-status-conflict';
    if(/연기(?:됐|되|된|했다|처리)|경기\s*연기/u.test(clause)&&status!=='postponed'&&!/연기되지\s*않/u.test(clause))return 'fixture-status-conflict';
    if(/승부차기/u.test(clause)&&status!=='shootout'&&!/여부|없었|치르지\s*않/u.test(clause))return 'fixture-status-conflict';
    if(['scheduled','postponed','cancelled'].includes(status)&&
        /무승부|정상\s*종료|(?:완승|승리|패배)(?:를\s*)?(?:했다|거뒀|기록|확정)|승자의?\s*확정/u.test(clause)&&
        !/예상|전망|가능성|거두면|이기면/u.test(clause))return 'fixture-status-conflict';
    if(status==='winner-only'&&/\d{1,2}\s*[-–대:]\s*\d{1,2}/u.test(clause))return 'fixture-status-conflict';
    const expected=nameKey(fixture.venue);
    const otherVenue=rows.find(f=>f.venue&&nameKey(f.venue)!==expected&&
      [f.venue,...(venueAliases[nameKey(f.venue)]??[])].some(v=>nameKey(clause).includes(nameKey(v))));
    if(otherVenue&&/\s(?:경기장|구장|에서\s*(?:열|치러|예정))/u.test(clause))return 'fixture-venue-conflict';
  }
  return null;
}

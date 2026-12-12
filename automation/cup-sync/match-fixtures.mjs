import {buildTeamRegistry} from '../mmbelwa-sync/team-registry.mjs';
const sharedAliases=buildTeamRegistry();
// Read-only FA Cup matching. Pass the resolved faCup2627 object from getCups().
export function normalizeTeam(value) {
  const explicit=sharedAliases.resolve(value);
  const key = String(explicit?.name ?? value ?? '').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g,'').replace(/['’]/g,'')
    .replace(/[^a-z0-9]+/g,' ').trim().replace(/\bfootball club\b|\bfc\b/g,'')
    .replace(/\butd\b/g,'united').replace(/\s+/g,' ').trim();
  return ({'mafu fc':'mafu stars','mafu':'mafu stars','mzwawa':'mzwazwa'})[key] ?? key;
}
const cupSignal = /(?:\bpresidential[\s_-]*fa[\s_-]*cup\b|#PresidentialFACupPlayOffs\b)/i;
const cupCode = /^(?:presidential_fa_cup|fam_presidential_fa_cup|fa_cup_presidential)$/i;
const leagueSignal = /#(?:cinrfaleagueone|nrfadivisionleague2)\b|\bnrfa\s+(?:division\s+)?league\s*(?:one|two|1|2)\b/i;
// The NRFA also publishes final batches under the shorter Presidential Cup title.
export function nrfaFaResultsHeading(item) {
  const raw=String(item?.latestObservation?.text??'').normalize('NFKC');
  if(!/^\s*Presidential\s+Cup\s*$/im.test(raw)||!/\bNRFA\s*[-–—]\s*TransformingTheGame\b/i.test(raw))return null;
  const headings=[...raw.matchAll(/^\s*Round\s+([12])\s+Results\s*\(\s*North(?:ern)?\s*\)\s*$/gim)];
  return headings.length===1?{round:'r'+headings[0][1],region:'north'}:null;
}
export function hasFaCupEvidence(item, m) {
  const s = item.structured;
  const codes = [s?.competition?.code,m.competitionCode].filter(Boolean);
  const shortHeading=nrfaFaResultsHeading(item);
  if (s?.competition?.conflict || m.competitionConflict || codes.some(c=>!cupCode.test(c)&&!(shortHeading&&/^(?:presidential_cup|fam_presidential_cup)$/i.test(c)))) return false;
  const raw = item.latestObservation?.text ?? '';
  if (leagueSignal.test(raw) || /\bm['’]?mbelwa[\s_-]*cup\b/i.test(raw)) return false;
  return codes.some(c=>cupCode.test(c)) || cupSignal.test(m.competition ?? '') || cupSignal.test(raw) || !!shortHeading;
}
function roundKey(value) {
  const s = String(value ?? '').toLowerCase().replace(/[-–]/g,' ');
  if (/play\s*offs?/.test(s)) {
    if (/\b(?:1st|first|1)\b/.test(s)) return 'p1';
    if (/\b(?:2nd|2rd|second|2)\b/.test(s)) return 'p2';
  }
  if (/regional|region/.test(s)) {
    if (/\b(?:1st|first|1)\b/.test(s)) return 'r1';
    if (/\b(?:2nd|second|2)\b/.test(s)) return 'r2';
  }
  if (/round of 32/.test(s)) return '32';
  if (/round of 16/.test(s)) return '16';
  if (/quarter\s*final/.test(s)) return 'qf';
  if (/semi\s*final/.test(s)) return 'sf';
  if (/^final$/.test(s.trim())) return 'f';
  return null;
}
function regionKey(value) {
  const s=String(value??'').toLowerCase();
  const hits=[['north',/\b(?:nrfa|north(?:ern)?)\b/],['south',/\b(?:srfa|south(?:ern)?)\b/],['central',/\b(?:crfa|central)\b/],['east',/\b(?:erfa|east(?:ern)?)\b/]].filter(([,re])=>re.test(s));
  return hits.length===1?hits[0][0]:hits.length>1?'conflict':null;
}
function unresolved(m, side) {
  return !m[side] || /\bwinner\b|\btbd\b|\//i.test(m[side]);
}
export function matchCupItems(items, cup) {
  if (cup?.id !== 'faCup2627') throw new Error('Expected faCup2627');
  const fixtures = (cup.rounds ?? []).flatMap((r,ri)=>(r.matches??[]).map((m,mi)=>({
    m, ri, mi, key:m.id??('round:'+ri+':match:'+mi),
    round:roundKey(r.labelEn),
    // Current data labels unqualified regional rounds as northern.
    region:regionKey(m.region??r.region??r.labelEn)??(m.id?.startsWith('north-')||['p1','p2','r1','r2'].includes(roundKey(r.labelEn))?'north':null)
  })));
  const matched=[], skipped=[], seen=new Set();
  for (const item of items??[]) {
    const s=item.structured;
    if (!s?.matches?.length) { skipped.push({source:item.rawUpdateId,reason:'no_structured_matches'}); continue; }
    for (const m of s.matches) {
      if (!m || typeof m !== 'object') continue;
      const source=item.rawUpdateId, index=m.index;
      const skip=reason=>skipped.push({source,index,reason});
      if (!hasFaCupEvidence(item,m)) { skip('not_fa_cup_or_conflict'); continue; }
      const h=normalizeTeam(m.homeTeam), a=normalizeTeam(m.awayTeam);
      if (!h||!a||h===a) { skip('missing_or_invalid_teams'); continue; }
      const heading=nrfaFaResultsHeading(item);
      const explicitRound=roundKey(m.roundText)??(heading&&/^round\s+([12])(?:\s+results)?(?:\s*\(\s*north(?:ern)?\s*\))?$/i.test(String(m.roundText??'').trim())?'r'+String(m.roundText).match(/[12]/)[0]:null);
      const explicitRegion=regionKey([m.roundText,m.competitionGroupText,m.competition].join(' '));
      if(heading&&((explicitRound&&explicitRound!==heading.round)||(explicitRegion&&explicitRegion!==heading.region))){skip('result_heading_conflict');continue;}
      const rk=explicitRound??heading?.round,region=explicitRegion??heading?.region;
      const candidates=fixtures.filter(f=>{
        if (f.m.resultMatchBlocked||unresolved(f.m,'home')||unresolved(f.m,'away')) return false;
        if (rk&&f.round!==rk) return false;
        if (region&&region!==f.region) return false;
        const x=normalizeTeam(f.m.home), y=normalizeTeam(f.m.away);
        return (x===h&&y===a)||(x===a&&y===h);
      });
      if (candidates.length!==1) { skip(candidates.length?'ambiguous_match':'no_confirmed_fixture'); continue; }
      const f=candidates[0], reversed=normalizeTeam(f.m.home)!==h;
      if(m.internalFixtureId&&m.internalFixtureId!==f.key){skip('fixture_id_conflict');continue;}
      // Normalize score orientation to the existing bracket, not physical home/away.
      const scores=reversed?[m.awayScore,m.homeScore]:[m.homeScore,m.awayScore];
      const penalty=typeof m.pso==='string'&&m.pso.match(/^(\d+)\s*:\s*(\d+)$/);
      const pso=penalty?(reversed?[Number(penalty[2]),Number(penalty[1])]:[Number(penalty[1]),Number(penalty[2])]):m.pso??null;
      const signature=JSON.stringify([f.key,m.status,m.dateText,m.timeText,m.venue,...scores,pso,m.forfeit??null,m.resultType??null,m.winnerSide??null]);
      if(seen.has(signature)) { skip('duplicate'); continue; }
      seen.add(signature);
      matched.push({source,index,fixtureId:f.key,roundIndex:f.ri,matchIndex:f.mi,reversed,bracketScores:scores,match:m});
    }
  }
  return {matched,skipped};
}

export function resolveCupParticipants(cup){
 const resolved=JSON.parse(JSON.stringify(cup)), winners=new Map();
 for(const round of resolved.rounds)for(const f of round.matches??[]){
  for(const side of ['home','away']){
   const prior=winners.get(f[side+'WinnerOf']);
   if(prior&&(!f[side]||/\bwinner\b|\btbd\b|\//i.test(f[side])))f[side]=prior;
   else if(f[side+'WinnerOf']&&(!prior||normalizeTeam(f[side])!==normalizeTeam(prior)))Object.defineProperty(f,'resultMatchBlocked',{value:true,enumerable:false,configurable:true});
  }
  if(!f.id||f.postponed||f.resultMatchBlocked)continue;
  const a=f.homeScore,b=f.awayScore;
  const valid=Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=0&&b>=0;
  let side=valid?(a>b?'home':b>a?'away':null):null;
  if(!side&&valid&&!f.forfeit&&!/^(forfeit|walk[ _-]?over|awarded)$/i.test(f.resultType??'')){const p=String(f.pso??'').match(/^(\d+):(\d+)$/);if(p&&Number(p[1])!==Number(p[2]))side=Number(p[1])>Number(p[2])?'home':'away';}
  if(!side&&!f.pso&&(valid&&a===b||a==null&&b==null)&&['home','away'].includes(f.winnerSide))side=f.winnerSide;
  if(side&&f[side]&&!/\bwinner\b|\btbd\b|\//i.test(f[side]))winners.set(f.id,f[side]);
 }
 return resolved;
}
// Bounded diagnostic fields only; no full post, player information or API secrets.
export function faResultDiagnostics(items){
 return (items??[]).flatMap(item=>(item?.structured?.matches??[]).map((m,index)=>({m,index})).filter(({m})=>m&&(nrfaFaResultsHeading(item)||[item?.structured?.competition?.code,m.competitionCode,m.competition,item?.latestObservation?.text].some(v=>cupSignal.test(String(v??''))))).map(({m,index})=>({source:item.rawUpdateId,index,competitionConflict:!!item.structured?.competition?.conflict,faSignal:cupSignal.test(item.latestObservation?.text??''),foreignSignal:leagueSignal.test(item.latestObservation?.text??'')||/\bm['’]?mbelwa[\s_-]*cup\b/i.test(item.latestObservation?.text??''),cupTags:String(item.latestObservation?.text??'').match(/(?:#[\w_-]*)?presidential[\s_-]*fa[\s_-]*cup[\w_-]*/gi)?.slice(0,4)??[],published:item.sourceTimestamp??null,rawEvidence:['full_time','finished','ended'].includes(m.status)?String(item.latestObservation?.text??'').split(/\r?\n/).filter(l=>l.length<=180&&(/\d\s*[-:]\s*\d|\bpenalt|\bpens\b|shoot[ -]?out/i.test(l))&&[m.homeTeam,m.awayTeam].some(t=>typeof t==='string'&&t.length>3&&l.toLowerCase().includes(t.toLowerCase()))).slice(0,5):[],home:m.homeTeam??null,away:m.awayTeam??null,round:m.roundText??null,date:m.dateText??null,status:m.status??null,score:[m.homeScore??null,m.awayScore??null],pso:m.pso??null,competition:m.competitionCode??item.structured.competition?.code??null}))).slice(0,100);
}

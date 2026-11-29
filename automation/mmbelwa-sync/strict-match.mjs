import {readSeoData} from '../../scripts/seo-pages.mjs';
import {buildTeamRegistry} from './team-registry.mjs';

// The code allowlist is provisional, for read-only diagnostics only. No API code
// has yet been verified against a real Mmbelwa match response.
const norm=v=>typeof v==='string'?v.normalize('NFKC').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim():'';
const cupSignal=v=>/\bmmbelwa cup\b/.test(norm(v));
const foreign=v=>/\b(?:presidential|fam)\s+fa\s+cup\b|\bfa\s+cup\b|\bnrfa\s+(?:division\s+)?league\s*(?:one|two|1|2)\b|\b(?:ci)?nrfaleague(?:one|two)\b|\bnrfadivisionleague[12]\b/.test(norm(v));
const provisionalCodes=new Set(['mmbelwa cup','nrfa mmbelwa cup']);
const finalStatuses=new Set(['full_time','finished','ended']);
const score=v=>Number.isSafeInteger(v)&&v>=0;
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
export function roundKey(value){
 const ko={'플레이오프 1R':'p1','플레이오프 2R':'p2','1라운드':'r1','2라운드':'r2'};
 if(typeof value==='string'&&Object.hasOwn(ko,value.trim()))return ko[value.trim()];
 const v=norm(value);
 if(/^(?:play off|playoff)\s+(?:round\s+)?(?:1|first|1st)$/.test(v)||/^(?:first|1st)\s+(?:play off|playoff)\s+round$/.test(v))return 'p1';
 if(/^(?:play off|playoff)\s+(?:round\s+)?(?:2|second|2nd)$/.test(v)||/^(?:second|2nd)\s+(?:play off|playoff)\s+round$/.test(v))return 'p2';
 if(/^(?:round\s+1|1st round|first round)$/.test(v))return 'r1';
 if(/^(?:round\s+2|2nd round|second round)$/.test(v))return 'r2';
 return null;
}
function shootout(value){
 if(typeof value!=='string'||!/^\d+\s*:\s*\d+$/.test(value))return null;
 const p=value.split(':').map(Number);
 return p.every(score)&&p[0]!==p[1]?p:null;
}
export function indexFixtures(cup,registry=buildTeamRegistry()){
 if(cup?.id!=='mmbelwaCup'||!Array.isArray(cup.rounds))throw Error('Expected Mmbelwa Cup');
 if(registry.collisions.length)throw Error('Ambiguous team aliases');
 const map=new Map();
 for(const r of cup.rounds){
  const round=roundKey(r.labelEn);if(!round)throw Error('Unrecognized registered round: '+r.labelEn);
  for(const f of r.matches??[]){
   if(typeof f.id!=='string'||!/^mmbelwa-[a-z0-9-]+$/.test(f.id)||map.has(f.id))throw Error('Invalid or duplicate fixture ID: '+f.id);
   map.set(f.id,{f,round});
  }
 }
 const cache=new Map(),visiting=new Set();
 function resolve(id){
  if(cache.has(id))return cache.get(id);
  if(visiting.has(id)||!map.has(id))throw Error('Invalid winner reference: '+id);
  visiting.add(id);
  const {f,round}=map.get(id);
  const sides=['home','away'].map(side=>{
   const ref=f[side+'WinnerOf'];
   const direct=registry.resolve(f[side]);
   if(!ref){if(!direct)throw Error('Unregistered fixture team: '+f[side]);return direct.id;}
   const prev=resolve(ref);
   if(!prev.winner)return null;
   if(direct&&direct.id!==prev.winner)throw Error('Conflicting registered winner: '+id);
   return prev.winner;
  });
  if(sides[0]&&sides[0]===sides[1])throw Error('Same team on both sides: '+id);
  let winner=null;
  // Only previously stored results may resolve slots. Never trust an incoming
  // batch, a guessed participant, or a drawn score without valid penalties.
  if(sides.every(Boolean)&&!f.postponed&&!f.forfeit&&(id!=='mmbelwa-playoff-r1'||f.drawConfirmed===true)&&score(f.homeScore)&&score(f.awayScore)){
   const p=shootout(f.pso);
   if(f.homeScore!==f.awayScore&&!present(f.pso))winner=sides[f.homeScore>f.awayScore?0:1];
   else if(f.homeScore===f.awayScore&&p)winner=sides[p[0]>p[1]?0:1];
  }
  const row={id,round,homeId:sides[0],awayId:sides[1],winner,fixture:f,
   provisional:id==='mmbelwa-playoff-r1'};
  visiting.delete(id);cache.set(id,row);return row;
 }
 for(const id of map.keys())resolve(id);
 return [...map.keys()].map(id=>cache.get(id));
}
export function matchMmbelwa(items,cup){
 if(!Array.isArray(items))throw Error('Expected API items array');
 const registry=buildTeamRegistry(),fixtures=indexFixtures(cup,registry);
 const grouped=new Map(),held=[];
 for(const item of items){
  const matches=item?.structured?.matches;
  const source=String(item?.rawUpdateId??'');
  if(!Array.isArray(matches)||!matches.length){held.push({source,reason:'no_structured_matches'});continue;}
  for(const [index,m] of matches.entries()){
   let fixtureId;
   const hold=reason=>held.push({source,index,...(fixtureId?{fixtureId}:{}),reason});
   if(!m||typeof m!=='object'){hold('invalid_match');continue;}
   const gate=competitionGate(item,m);if(gate){hold(gate);continue;}
   const h=registry.resolve(m.homeTeam),a=registry.resolve(m.awayTeam);
   if(!h||!a||h.id===a.id){hold('unknown_ambiguous_or_same_team');continue;}
   const round=roundKey(m.roundText);
   if(!round){hold('missing_or_unverified_round');continue;}
   const candidates=fixtures.filter(f=>f.round===round&&f.homeId&&f.awayId&&(
    f.homeId===h.id&&f.awayId===a.id||f.homeId===a.id&&f.awayId===h.id));
   if(candidates.length!==1){hold(candidates.length?'ambiguous_fixture':'no_resolved_fixture');continue;}
   const f=candidates[0],reversed=f.homeId!==h.id;
   fixtureId=f.id;
   if(f.provisional){hold('inferred_fixture_requires_confirmation');continue;}
   // Unknown external IDs are never equated to internal IDs. If the caller
   // supplies a trusted internal ID, it must agree with the pair and round.
   if(present(m.internalFixtureId)&&m.internalFixtureId!==f.id){hold('fixture_id_conflict');continue;}
   const final=finalStatuses.has(m.status);
   const scores=reversed?[m.awayScore,m.homeScore]:[m.homeScore,m.awayScore];
   if(final&&!scores.every(score)){hold('invalid_final_score');continue;}
   if(!final&&scores.some(present)&&!scores.every(score)){hold('invalid_partial_score');continue;}
   let penalties=null;
   if(present(m.pso)){
    const p=shootout(m.pso);
    if(!p||!scores.every(score)||scores[0]!==scores[1]){hold('invalid_shootout');continue;}
    penalties=reversed?[p[1],p[0]]:p;
   }
   if(present(m.dateText)&&typeof m.dateText!=='string'||present(m.timeText)&&typeof m.timeText!=='string'||present(m.venue)&&typeof m.venue!=='string'){hold('invalid_schedule_field');continue;}
   if(final&&f.fixture.date&&m.dateText&&m.dateText!==f.fixture.date){hold('result_date_requires_review');continue;}
   if(final&&[f.fixture.homeScore,f.fixture.awayScore].some(present)&&
    (f.fixture.homeScore!==scores[0]||f.fixture.awayScore!==scores[1])){hold('stored_score_conflict');continue;}
   if(final&&present(f.fixture.pso)&&(!penalties||shootout(f.fixture.pso)?.join(':')!==penalties.join(':'))){hold('stored_shootout_conflict');continue;}
   const clubMatch=[h.id,a.id].includes('nrfa-chizumulu-united');
   const winner=final?(scores[0]!==scores[1]?(scores[0]>scores[1]?f.homeId:f.awayId):penalties?(penalties[0]>penalties[1]?f.homeId:f.awayId):null):null;
   const row={fixtureId:f.id,round,homeId:f.homeId,awayId:f.awayId,status:m.status??null,
    date:m.dateText??null,time:m.timeText??null,venue:m.venue??null,
    bracketScores:scores.map(v=>v??null),penalties,winner,
    playerDataScope:clubMatch?'chizumulu_fixture_only':'none',
    // No scorer/lineup payloads, no forfeit inference, no writes in phase 2-B.
    final,writeAllowed:false,requiresSchemaVerification:true};
   const signature=JSON.stringify(row);
   const group=grouped.get(f.id)??new Map();
   const existing=group.get(signature);
   if(existing)existing.sources.push({source,index,reversed});
   else group.set(signature,{...row,sources:[{source,index,reversed}]});
   grouped.set(f.id,group);
  }
 }
 const matched=[];
 for(const [fixtureId,group] of grouped){
  if(group.size!==1){held.push({fixtureId,reason:'conflicting_snapshots',sources:[...group.values()].flatMap(r=>r.sources)});continue;}
  matched.push([...group.values()][0]);
 }
 return {mode:'read_only',writeAllowed:false,registeredTeams:registry.byId.size,registeredFixtures:fixtures.length,matched,held,
  duplicates:matched.reduce((n,r)=>n+r.sources.length-1,0)};
}
export function matchMmbelwaFromSource(source,items){
 return matchMmbelwa(items,readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup'));
}

import {matchesRecovery} from '../cup-sync/delayed-fixture-recovery.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {buildTeamRegistry} from './team-registry.mjs';

import {competitionGate} from './competition-gate.mjs';
export {competitionGate};
const norm=v=>typeof v==='string'?v.normalize('NFKC').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim():'';
const finalStatuses=new Set(['full_time','finished','ended']);
const storedFinalStatuses=new Set([...finalStatuses,'completed','ft']);
const special=v=>/^(?:forfeit|walk[ _-]?over|awarded|abandoned|cancelled|canceled|postponed)$/i.test(String(v??''));
const score=v=>Number.isSafeInteger(v)&&v>=0;
const present=v=>v!==null&&v!==undefined&&v!=='';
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
// Only an explicitly pending draw may contain an exact TBD participant.
// It is not a registered team, and must never match an incoming result.
export const isPendingDrawSlot=(fixture,side)=>fixture.drawPending===true && String(fixture[side]??'').trim()==='TBD' && !fixture[side+'WinnerOf'];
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
   if(!ref){if(isPendingDrawSlot(f,side))return null;if(!direct)throw Error('Unregistered fixture team: '+f[side]);return direct.id;}
   const prev=resolve(ref);
   if(!prev.winner)return null;
   if(direct&&direct.id!==prev.winner)return null; // Isolate this unresolved slot, not the unrelated fixtures.
   return prev.winner;
  });
  if(sides[0]&&sides[0]===sides[1])sides.fill(null); // A conflicting target cannot be matched or advanced.
  let winner=null;
  // Only previously stored results may resolve slots. Never trust an incoming
  // batch, a guessed participant, or a drawn score without valid penalties.
  if(sides.every(Boolean)&&f.drawPending!==true&&!f.postponed&&!f.forfeit&&!f.cancelled&&!f.canceled&&!special(f.resultType)&&!special(f.status)&&(!present(f.status)||storedFinalStatuses.has(f.status))&&(id!=='mmbelwa-playoff-r1'||f.drawConfirmed===true) ){
   if(!present(f.homeScore)&&!present(f.awayScore)&&!present(f.pso)&&['home','away'].includes(f.winnerSide)) winner=sides[f.winnerSide==='home'?0:1];
   else if(score(f.homeScore)&&score(f.awayScore)){
   const p=shootout(f.pso);
   if(f.homeScore!==f.awayScore&&!present(f.pso))winner=sides[f.homeScore>f.awayScore?0:1];
   else if(f.homeScore===f.awayScore&&p)winner=sides[p[0]>p[1]?0:1];
   }
  }
  const row={id,round,homeId:sides[0],awayId:sides[1],winner,fixture:f,
   provisional:id==='mmbelwa-playoff-r1'&&f.drawConfirmed!==true};
  visiting.delete(id);cache.set(id,row);return row;
 }
 for(const id of map.keys())resolve(id);
 return [...map.keys()].map(id=>cache.get(id));
}
export function matchMmbelwa(items,cup,{dateRecoveries}={}){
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
   const candidates=fixtures.filter(f=>f.round===round&&f.fixture.drawPending!==true&&f.homeId&&f.awayId&&(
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
   if(final&&f.fixture.date&&m.dateText&&m.dateText!==f.fixture.date&&!matchesRecovery(dateRecoveries,f.fixture,m.dateText)){hold('result_date_requires_review');continue;}
   if(final&&[f.fixture.homeScore,f.fixture.awayScore].some(present)&&
    (f.fixture.homeScore!==scores[0]||f.fixture.awayScore!==scores[1])){hold('stored_score_conflict');continue;}
   if(final&&present(f.fixture.pso)&&(!penalties||shootout(f.fixture.pso)?.join(':')!==penalties.join(':'))){hold('stored_shootout_conflict');continue;}
   const clubMatch=[h.id,a.id].includes('nrfa-chizumulu-united');
   const winner=final?(scores[0]!==scores[1]?(scores[0]>scores[1]?f.homeId:f.awayId):penalties?(penalties[0]>penalties[1]?f.homeId:f.awayId):null):null;
   if(final&&['home','away'].includes(f.fixture.winnerSide)&&winner!==(f.fixture.winnerSide==='home'?f.homeId:f.awayId)){hold('stored_winner_conflict');continue;}
   const row={fixtureId:f.id,round,homeId:f.homeId,awayId:f.awayId,status:m.status??null,
    date:m.dateText??null,time:m.timeText??null,venue:final?null:m.venue??null,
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

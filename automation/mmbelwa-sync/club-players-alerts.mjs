import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {buildTeamRegistry} from './team-registry.mjs';
import {indexFixtures,matchMmbelwa} from './strict-match.mjs';
import {parseMmbelwaDate} from './plan-changes.mjs';
const CHI='nrfa-chizumulu-united', CUP='mmbelwaCup';
const norm=v=>typeof v==='string'?v.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''):'';
const slug=v=>v.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const score=v=>Number.isSafeInteger(v)&&v>=0;
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const special=f=>f.forfeit||f.postponed||f.cancelled||f.canceled||[f.resultType,f.status].some(v=>/^(forfeit|walk[ _-]?over|awarded|abandoned|cancelled|canceled|postponed)$/i.test(v??''));
const present=v=>v!==null&&v!==undefined&&v!=='';
const stamp=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)?Date.parse(v):NaN;
const kickoff=f=>/^\d{4}-\d{2}-\d{2}$/.test(f.date??'')&&/^\d{2}:\d{2}$/.test(f.time??'')?Date.parse(f.date+'T'+f.time+':00+02:00'):NaN;
const safe={mode:'dry_run',writeAllowed:false,requiresSchemaVerification:true,dispatchAllowed:false};
// Explicit internal IDs independent of current shirt number; no assumption
// that an external API player ID belongs to this registry.
const NAMES=['Gift Gilbert','Ronald Ndalama','Allan Mlongola','Laban Longwe','Benjamin Nyirenda','Dickies Nyirenda','Expert Kamanga','James Hermes','Kelvin Banda','Charles Deya','Harry Barton','Joseph Banda','Mantoh Kamanga','Francis Phiri','Desire Enosi','Timothy Katapa','Movert Katapa','Kumbukani Banya','Jordon Chirwa','James Gundogan','Daniel Scuka','Tinashe Kasambala','Mayamiko Chiusiwa','Steve Phiri','Patrick Jiya'];
export function buildPlayerRegistry(squad){
 const byId=new Map(),byName=new Map(),byNumber=new Map();
 for(const p of squad){
  if(!NAMES.includes(p.nameEn)||!p.nameKo)throw Error('Unregistered active roster player');
  const id='chi-'+slug(p.nameEn);
  if(byId.has(id))throw Error('Duplicate player ID');
  const row={id,nameEn:p.nameEn,nameKo:p.nameKo,number:p.number,position:p.position};
  byId.set(id,row);
  for(const name of [p.nameEn,p.nameKo,...(p.aliasesEn??[]),...(p.aliasesKo??[])]){
   const k=norm(name);if(!k)throw Error('Invalid player name');
   const ids=byName.get(k)??new Set();ids.add(id);byName.set(k,ids);
  }
  if(Number.isSafeInteger(p.number)&&p.number>0&&p.number<100){
   const ids=byNumber.get(p.number)??new Set();ids.add(id);byNumber.set(p.number,ids);
  }
 }
 if(byId.size!==NAMES.length||[...byName.values(),...byNumber.values()].some(s=>s.size!==1))throw Error('Roster identity conflict');
 function resolve(p){
  if(!p||typeof p!=='object')return null;
  const ids=byName.get(norm(p.name));
  if(!ids||ids.size!==1)return null;
  const id=[...ids][0],row=byId.get(id);
  if(present(p.internalPlayerId)&&p.internalPlayerId!==id)return null;
  if(present(p.number)&&(!Number.isSafeInteger(p.number)||row.number!==p.number))return null;
  // Unknown external IDs cannot authorize identification.
  return row;
 }
 return {byId,resolve};
}
function manualLineup(source){
 const found=source.match(/^const cupMatchLineups = (\{\};|\{[\s\S]*?^\}[ \t]*;)/m);
 if(!found)throw Error('Missing manual cup lineup declaration');
 return vm.runInNewContext('('+found[1].slice(0,-1)+')',Object.create(null),{timeout:1000,contextCodeGeneration:{strings:false,wasm:false}});
}
function manualFor(f,entries,teams){
 const h=teams.resolve(f.home)?.id,a=teams.resolve(f.away)?.id;
 const opponent=h===CHI?a:h;
 return Object.entries(entries).filter(([key,x])=>{
  if(!x||x.cupId&&x.cupId!==CUP)return false;
  if(key===f.id||x.fixtureId===f.id)return true;
  // Legacy unscoped records matching the opponent (or ambiguous identity)
  // are conservatively protected, not reused across tournaments.
  if(x.fixtureId)return false;
  if(x.date&&f.date&&x.date!==f.date)return false;
  const other=teams.resolve(x.opponentEn)?.id;
  return other===opponent||norm(x.opponentKo)===norm(h===CHI?f.awayKo:f.homeKo)||(!other&&!x.opponentKo);
 });
}
function goalPlan(m,hit,registry,teams,expected){
 if(!Array.isArray(m.events))return {reason:'missing_goal_events'};
 const seen=new Map(),minutes=new Map(),goals=new Map();
 for(const e of m.events){
  if(!e||typeof e!=='object')return {reason:'invalid_goal_event'};
  const type=String(e.type??'').toLowerCase();
  if(/shoot.?out|pso/.test(type+' '+String(e?.phase??'')))continue;
  if(!/^(goal|penalty|own.goal)$/.test(type))continue;
  const team=teams.resolve(e.team)?.id;
  if(!team||![hit.homeId,hit.awayId].includes(team))return {reason:'unknown_goal_team'};
  if(team!==CHI)continue;
  if(/own.goal/.test(type)||e.ownGoal)return {reason:'own_goal_requires_review'};
  if(type==='penalty'&&!/^(goal|scored|converted|successful)$/i.test(String(e.outcome??e.result??'')))return {reason:'unverified_penalty_goal'};
  const players=(Array.isArray(e.players)?e.players:[]).filter(p=>/^(scorer|goalscorer)$/i.test(p.role??''));
  if(players.length!==1)return {reason:'ambiguous_scorer'};
  const p=registry.resolve(players[0]),count=players[0].count??1;
  if(!p||!Number.isSafeInteger(count)||count<1||players[0].ownGoal||players[0].isOwnGoal)return {reason:'unknown_or_conflicting_player'};
  const minute=String(e.minuteText??e.minute??'').trim().replace(/[’']/g,'');
  if(minute&&!/^\d{1,3}(?:\+\d{1,2})?$/.test(minute))return {reason:'invalid_goal_minute'};
  // Minute events and aggregate reports must not mix for the same player.
  if(minute&&count!==1)return {reason:'ambiguous_goal_count'};
  const key=p.id+'|'+minute,prior=seen.get(key);
  if(prior!==undefined){if(prior!==count)return {reason:'conflicting_goal_event'};continue;}
  if(minutes.has(p.id)&&minutes.get(p.id)!==!!minute)return {reason:'mixed_goal_evidence'};
  minutes.set(p.id,!!minute);seen.set(key,count);
  goals.set(p.id,(goals.get(p.id)??0)+count);
 }
 if([...goals.values()].reduce((a,b)=>a+b,0)!==expected)return {reason:'scorer_score_mismatch'};
 return {value:[...goals.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([id,count])=>({playerId:id,name:registry.byId.get(id).nameEn,count}))};
}
function lineupPlan(m,registry,teams){
 if(!Array.isArray(m.lineups))return {reason:'unverified_lineup_schema'};
 const own=m.lineups.filter(x=>teams.resolve(x?.team)?.id===CHI);
 if(own.length!==1)return {reason:'missing_or_ambiguous_club_lineup'};
 const x=own[0];
 if(!Array.isArray(x.starters)||x.starters.length!==11||!Array.isArray(x.bench)||x.bench.length>12)return {reason:'incomplete_lineup'};
 const all=[...x.starters,...x.bench].map(p=>registry.resolve(p));
 if(all.some(p=>!p||!Number.isSafeInteger(p.number))||new Set(all.map(p=>p.id)).size!==all.length)return {reason:'unknown_or_duplicate_lineup_player'};
 if(x.captain!=null&&!all.slice(0,11).some(p=>p.id===registry.resolve(x.captain)?.id))return {reason:'invalid_captain'};
 const shape=p=>({playerId:p.id,number:p.number,nameKo:p.nameKo});
 // No guessed formation, positions, appearances, substitutions or captain.
 if(x.formation!=null&&(!/^\d(?:-\d){2,4}$/.test(x.formation)||x.formation.split('-').reduce((n,v)=>n+Number(v),0)!==10))return {reason:'invalid_formation'};
 return {value:{...(x.formation?{formation:x.formation}:{}),starters:all.slice(0,11).map(shape),bench:all.slice(11).map(shape).sort((a,b)=>a.number-b.number),...(x.captain?{captainPlayerId:registry.resolve(x.captain).id}:{})}};
}
export function planClubPlayers(source,items,{now=Date.now()}={}){
 const data=readSeoData(source),cup=data.cupTournaments.find(c=>c.id===CUP),teams=buildTeamRegistry(),registry=buildPlayerRegistry(data.squadData),manual=manualLineup(source);
 if(!Array.isArray(items)||!Number.isFinite(now))throw Error('Invalid player preview input');
 const normalized=items.map(i=>({...i,structured:{...i?.structured,matches:Array.isArray(i?.structured?.matches)?i.structured.matches.map(m=>m&&typeof m==='object'?({...m,dateText:parseMmbelwaDate(m.dateText,cup.year)??m.dateText}):m):[]}}));
 const {matched,held}=matchMmbelwa(normalized,cup);
 const fixtures=new Map(indexFixtures(cup,teams).map(r=>[r.id,r.fixture]));
 const proposals=[],review=[...held];let excluded=0;
 for(const h of matched){
  if(h.playerDataScope!=='chizumulu_fixture_only'){excluded++;continue;}
  const f=fixtures.get(h.fixtureId),side=h.homeId===CHI?'home':'away';
  const hold=reason=>review.push({fixtureId:h.fixtureId,reason});
  if(held.some(x=>x.fixtureId===h.fixtureId)){hold('conflicting_fixture_evidence');continue;}
  if(special(f)||!f.date||h.date!==f.date||present(h.time)&&present(f.time)&&h.time!==f.time||present(h.venue)&&present(f.venueEn)&&h.venue!==f.venueEn){hold('stored_fixture_not_verified');continue;}
  const reports=[];
  for(const ref of h.sources){
   const found=normalized.filter(i=>String(i.rawUpdateId??'')===ref.source);
   const i=found[0],m=i?.structured?.matches?.[ref.index],ts=stamp(i?.sourceTimestamp);
   if(!ref.source||found.length!==1||!m||!Number.isFinite(ts)||ts>now||now-ts>7*86400000||special(m)){hold('unverified_player_source');continue;}
   reports.push({m,source:ref.source,ts});
  }
  if(reports.length!==h.sources.length)continue;
  const storedFinal=[f.homeScore,f.awayScore].every(score)&&h.final&&h.bracketScores[0]===f.homeScore&&h.bracketScores[1]===f.awayScore&&Date.parse(f.date+'T00:00:00+02:00')<=now&&(!Number.isFinite(kickoff(f))||kickoff(f)<=now);
  const manualRows=manualFor(f,manual,teams);
  for(const kind of ['scorers','lineup']){
   const candidates=reports.filter(({m})=>kind==='scorers'?Array.isArray(m.events):present(m.lineups));
   if(!candidates.length)continue;
   if(kind==='scorers'&&!storedFinal){hold('stored_final_score_required');continue;}
   if(kind==='lineup'&&!(storedFinal||h.status==='scheduled'&&!present(f.homeScore)&&!present(f.awayScore)&&Number.isFinite(kickoff(f))&&now<kickoff(f)&&candidates.every(r=>r.ts>=kickoff(f)-24*3600000))){hold('lineup_kickoff_not_verified');continue;}
   if(manualRows.length||present(f.lineup)||present(f.chizumuluLineup)||kind==='scorers'&&(present(f.chizumuluScorers)||present(f[side==='home'?'scorersHome':'scorersAway']))){hold('manual_player_data_protected');continue;}
   const values=candidates.map(({m})=>kind==='scorers'?goalPlan(m,h,registry,teams,f[side+'Score']):lineupPlan(m,registry,teams));
   if(values.some(v=>v.reason)){hold(values.find(v=>v.reason).reason);continue;}
   if(values.some(v=>hash(v.value)!==hash(values[0].value))){hold('conflicting_'+kind+'_reports');continue;}
   if(kind==='scorers'&&!values[0].value.length)continue;
   proposals.push({...safe,cupId:CUP,fixtureId:h.fixtureId,kind,date:f.date,side,players:values[0].value,baseSourceHash:createHash('sha256').update(source).digest('hex'),sources:candidates.map(r=>r.source),id:hash([CUP,cup.year,h.fixtureId,kind,values[0].value])});
  }
 }
 return {...safe,registeredPlayers:registry.byId.size,excludedNonClubFixtures:excluded,proposals,held:review};
}
// Separate preview state for published-data transitions. It is NOT a delivery
// receipt, never consumes existing D1 keys and never sends a push.
export function planClubAlerts(source,{state,observedAt,now=Date.now()}={}){
 const data=readSeoData(source),cup=data.cupTournaments.find(c=>c.id===CUP),teams=buildTeamRegistry();
 const registry=buildPlayerRegistry(data.squadData);
 const current=Object.create(null),manual=manualLineup(source);
 if(!Number.isFinite(now)||!Number.isFinite(observedAt)||observedAt>now||now-observedAt>24*3600000)throw Error('Unverified published snapshot time');
 const next=structuredClone(state??{version:1,cupId:CUP,year:cup.year,observedAt:null,fixtures:{},seen:[]});
 if(next.version!==1||next.cupId!==CUP||next.year!==cup.year||!next.fixtures||!Array.isArray(next.seen)||next.seen.some(x=>typeof x!=='string'||!/^mmbelwa:/.test(x)))throw Error('Invalid alert preview state');
 if(next.observedAt!=null&&!Number.isFinite(next.observedAt))throw Error('Invalid prior observation time');
 if(next.observedAt!=null&&observedAt<=next.observedAt)return {...safe,decision:'stale_or_repeated_snapshot',candidates:[],nextState:next};
 const candidates=[],seen=new Set(next.seen);
 for(const r of indexFixtures(cup,teams)){
  if(!r.homeId||!r.awayId||![r.homeId,r.awayId].includes(CHI)||r.provisional)continue;
  const f=r.fixture;if(special(f))continue;
  const k=kickoff(f),final=[f.homeScore,f.awayScore].every(score)&&(!present(f.status)||['finished','full_time','ended','completed'].includes(f.status))&&Number.isFinite(k)&&k<=observedAt;
  const rows=manualFor(f,manual,teams);
  // Only actual stored lineups with eleven unique registry names/numbers.
  const lineup=rows.length>1||rows.length===1&&present(f.chizumuluLineup)?null:f.chizumuluLineup??(rows.length===1?rows[0][1]:null);
  const ids=Array.isArray(lineup?.starters)?lineup.starters.map(p=>registry.resolve({name:p.nameKo??p.nameEn??p.name,number:p.number})?.id):[];
  const validLineup=ids.length===11&&ids.every(Boolean)&&new Set(ids).size===11?ids.sort():null;
  const value={schedule:Number.isFinite(k)&&!final?k:null,result:final?[f.homeScore,f.awayScore,f.pso??null]:null,lineup:validLineup};
  current[r.id]=value;
  const previous=next.fixtures[r.id];
  if(!previous){for(const kind of ['schedule','result','lineup'])if(value[kind]!=null)seen.add('mmbelwa:'+cup.year+':'+r.id+':'+kind+':'+(kind==='result'?'full-time':hash(value[kind])));continue;} // silent baseline per fixture
  for(const kind of ['schedule','result','lineup']){
   const v=value[kind],old=previous[kind];
   if(v==null||hash(v)===hash(old)||kind==='schedule'&&v<=now||kind==='result'&&old!==null||kind==='lineup'&&(!Number.isFinite(k)||k+24*3600000<now))continue;
   const id='mmbelwa:'+cup.year+':'+r.id+':'+kind+':'+(kind==='result'?'full-time':hash(v));
   if(seen.has(id))continue;
   seen.add(id);
   candidates.push({...safe,id,fixtureId:r.id,cupId:CUP,kind,preference:kind==='lineup'?'live':kind,value:v});
  }
 }
 // Preserve prior baseline for missing/unresolved fixtures; no removal alert.
 next.fixtures={...next.fixtures,...current};next.seen=[...seen].sort();next.observedAt=observedAt;
 return {...safe,decision:'preview',candidates,nextState:next};
}

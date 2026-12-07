import {matchesRecovery,recoveryStateChanges} from '../cup-sync/delayed-fixture-recovery.mjs';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {matchMmbelwa,indexFixtures} from './strict-match.mjs';
import {buildTeamRegistry} from './team-registry.mjs';

const present=v=>v!==null&&v!==undefined&&v!=='';
const score=v=>Number.isSafeInteger(v)&&v>=0;
const MONTHS=['january','february','march','april','may','june','july','august','september','october','november','december'];
const DAYS=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const pad=v=>String(v).padStart(2,'0');
// Provisional day-first Malawi date contract. The 2026 event is announced for
// Dec 5-6. Other December dates can be proposed; outside this window is held.
export function parseMmbelwaDate(value,year=2026){
 if(typeof value!=='string')return null;
 const s=value.trim().toLowerCase();
 const iso=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 const dmy=s.match(/^(?:([a-z]{3,9})[,\s]+)?(\d{1,2})[-/\s]+(\d{1,2}|[a-z]{3,9})[-/,\s]+(\d{4})$/);
 if(!iso&&!dmy)return null;
 const y=Number(iso?iso[1]:dmy[4]),d=Number(iso?iso[3]:dmy[2]);
 const month=iso?iso[2]:dmy[3];
 const m=/^\d+$/.test(month)?Number(month):MONTHS.findIndex(x=>x===month||x.slice(0,3)===month)+1;
 if(y!==year||m!==12||d<5||d>31)return null;
 const date=new Date(Date.UTC(y,m-1,d));
 if(date.getUTCDate()!==d||date.getUTCMonth()!==m-1)return null;
 if(dmy?.[1]&&!([DAYS[date.getUTCDay()],DAYS[date.getUTCDay()].slice(0,3)].includes(dmy[1])))return null;
 return y+'-'+pad(m)+'-'+pad(d);
}
export function parseMmbelwaTime(value){
 if(typeof value!=='string')return null;
 const m=value.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
 if(!m)return null;
 let h=Number(m[1]);const min=Number(m[2]),ap=m[3]?.toLowerCase();
 if(min>59||(ap?(h<1||h>12):h>23))return null;
 if(ap)h=h%12+(ap==='pm'?12:0);
 return pad(h)+':'+pad(min);
}
export function parseMmbelwaVenue(value){
 if(typeof value!=='string'||/[\u0000-\u001f\u007f<>]/.test(value))return null;
 const s=value.trim().replace(/\s+/g,' ');
 if(!s||s.length>160||/^(?:tbd|tba|unknown|n\/a|not confirmed|to be (?:announced|confirmed)|-)$/i.test(s))return null;
 return s;
}
const valueParsers={date:parseMmbelwaDate,time:parseMmbelwaTime,venueEn:parseMmbelwaVenue};
const special=v=>/^(?:forfeit|walk[ _-]?over|awarded|abandoned|cancelled|canceled)$/i.test(String(v??''));
const fields=['date','time','venueEn','homeScore','awayScore','pso','postponed','status','resultType'];
const same=(a,b)=>a===b;
const completed=f=>['home','away'].includes(f.winnerSide)||present(f.homeScore)||present(f.awayScore)||present(f.pso)||['finished','full_time','ended','completed','ft'].includes(f.status);
const protectedFixture=f=>f.postponed||f.forfeit||f.cancelled||f.canceled||f.status==='postponed'||special(f.status)||special(f.resultType);
const localKickoff=(date,time)=>Date.parse(date+'T'+(time||'00:00')+':00+02:00');
const localDate=ms=>new Date(ms+7200000).toISOString().slice(0,10);
function validTimestamp(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v))return NaN;
 return Date.parse(v);
}
function normalizeItems(items,year){
 return items.map(item=>{
  if(!Array.isArray(item?.structured?.matches))return item;
  return {...item,structured:{...item.structured,matches:item.structured.matches.map(m=>{
   if(!m||typeof m!=='object')return m;
   return {...m,dateText:parseMmbelwaDate(m.dateText,year)??m.dateText,
    timeText:parseMmbelwaTime(m.timeText)??m.timeText,venue:parseMmbelwaVenue(m.venue)??m.venue};
  })}};
 });
}
function evidenceFor(hit,items){
 // A raw ID is a source identifier, not a fixture ID. Missing or reused
 // identifiers are not sufficient evidence to overwrite existing fields.
 const out=[];
 for(const ref of hit.sources){
  if(!ref.source)return null;
  const candidates=items.filter(i=>String(i?.rawUpdateId??'')===ref.source);
  if(candidates.length!==1||!candidates[0]?.structured?.matches?.[ref.index])return null;
  out.push(candidates[0]);
 }
 return out;
}
function noticesAuthorize(hit,original,fixture,changes,registry,year,now){
 const sources=evidenceFor(hit,original);
 if(!sources?.length)return false;
 return sources.every(item=>{
  const published=validTimestamp(item.sourceTimestamp);
  if(!Number.isFinite(published)||published>now||now-published>48*3600000)return false;
  if(!/\b(?:fixture|match)\s+(?:re\s*[-–]?\s*schedul\w*|change|update)\b/i.test(item.latestObservation?.text??''))return false;
  const facts=(item.structured?.facts??[]).filter(x=>x?.type==='notice'&&x.data?.notice_type==='schedule_change');
  return Object.entries(changes).every(([key,value])=>{
   const parse=valueParsers[key];
   const matches=facts.filter(x=>{
    const n=x.data;
    const field=n.field??'date'; // legacy date notice only; other fields must be explicit
    if(field!==key)return false;
    const pair=typeof n.subject==='string'&&n.subject.match(/^(.*?)\s+vs\.?\s+(.*?)(?:\s+fixture)?$/i);
    if(!pair)return false;
    const a=registry.resolve(pair[1])?.id,b=registry.resolve(pair[2])?.id;
    if(!a||!b||a===b||!((a===hit.homeId&&b===hit.awayId)||(a===hit.awayId&&b===hit.homeId)))return false;
    return true;
   });
   return matches.length===1&&parse(matches[0].data.old_value,year)===fixture[key]&&parse(matches[0].data.new_value,year)===value;
  });
 });
}
function futureSchedule(date,time,now){
 const today=localDate(now);
 return date>today||date===today&&!!time&&localKickoff(date,time)>now;
}
export function planMmbelwaChanges(items,cup,{now=Date.now(),dateRecoveries}={}){
 if(!Array.isArray(items)||!Number.isFinite(now))throw Error('Invalid dry-run input');
 if(cup?.id!=='mmbelwaCup'||!Number.isSafeInteger(cup.year))throw Error('Expected year-specific Mmbelwa Cup');
 const year=cup.year,registry=buildTeamRegistry();
 const normalized=normalizeItems(items,year);
 const matches=matchMmbelwa(normalized,cup,{dateRecoveries});
 const indexed=new Map(indexFixtures(cup,registry).map(x=>[x.id,x]));
 const proposals=[],held=[...matches.held],unchanged=[];
 for(const hit of matches.matched){
  const f=indexed.get(hit.fixtureId).fixture;
  const hold=reason=>held.push({fixtureId:hit.fixtureId,reason,sources:hit.sources});
  const recovery=matchesRecovery(dateRecoveries,f,hit.date);
  if(protectedFixture(f)&&!recovery){hold('existing_special_state_protected');continue;}
  if(hit.status!=='scheduled'&&!hit.final){hold('not_scheduled_or_final');continue;}
  // No inferred forfeits. An explicit special result is left untouched,
  // rather than silently converted into an ordinary completed match.
  const sources=evidenceFor(hit,normalized);
  if(!sources){hold('ambiguous_or_missing_source_identity');continue;}
  const incoming=sources.map((item,i)=>item.structured.matches[hit.sources[i].index]);
  if(incoming.some(m=>m?.forfeit===true||special(m?.resultType))){hold('explicit_special_result_outside_scope');continue;}
  const date=parseMmbelwaDate(hit.date,year),time=parseMmbelwaTime(hit.time),venue=parseMmbelwaVenue(hit.venue);
  if(!date||present(hit.time)&&!time||!hit.final&&present(hit.venue)&&!venue){hold('invalid_or_missing_schedule_evidence');continue;}
  const planned={...(recovery?recoveryStateChanges(f):{}),date,...(time?{time}:{}),...(!hit.final&&venue?{venueEn:venue}:{})};
  if(hit.final){
   if(date>localDate(now)||(time||f.time)&&localKickoff(date,time||f.time)>now){hold('future_final_result');continue;}
   if(!hit.bracketScores.every(score)){hold('invalid_final_score');continue;}
   Object.assign(planned,{homeScore:hit.bracketScores[0],awayScore:hit.bracketScores[1]});
   if(hit.penalties)planned.pso=hit.penalties.join(':');
   if(present(f.date)&&f.date!==date&&!matchesRecovery(dateRecoveries,f,date)){hold('stored_result_date_conflict');continue;}
   // Do not rewrite an existing result or its established schedule.
   if(Object.entries(planned).some(([k,v])=>present(f[k])&&!same(f[k],v)&&!(recovery&&(k==='date'||Object.hasOwn(recoveryStateChanges(f),k))))){hold('stored_result_or_schedule_conflict');continue;}
  }else{
   if(completed(f)){hold('completed_fixture_protected');continue;}
   if(hit.bracketScores.some(present)||hit.penalties){hold('scheduled_snapshot_contains_score');continue;}
   if(!futureSchedule(date,time??f.time,now)){hold('past_or_unverified_kickoff');continue;}
   const overwritten=Object.fromEntries(Object.entries(planned).filter(([k,v])=>present(f[k])&&!same(f[k],v)));
   if(Object.keys(overwritten).length&&!(recovery&&Object.keys(overwritten).every(k=>k==='date'||Object.hasOwn(recoveryStateChanges(f),k)))&&!noticesAuthorize(hit,items,f,overwritten,registry,year,now)){
    hold('schedule_change_requires_exact_fresh_notice');continue;
   }
  }
  // An English venue update must not leave a contradictory manual translation
  // or home/away classification. Review rather than guessing or deleting.
  if(present(planned.venueEn)&&planned.venueEn!==f.venueEn&&
    (present(f.venueKo)||present(f.venueType)||f.haConfirmed===true)){
   hold('manual_venue_metadata_protected');continue;
  }
  const changes=Object.fromEntries(Object.entries(planned).filter(([k,v])=>!same(f[k],v)));
  if(!Object.keys(changes).length){unchanged.push(hit.fixtureId);continue;}
  const before=Object.fromEntries(Object.keys(changes).map(k=>[k,present(f[k])?f[k]:null]));
  proposals.push({fixtureId:hit.fixtureId,kind:hit.final?'result':'schedule',before,changes,
   winnerCandidate:hit.final?hit.winner:null,playerDataScope:hit.playerDataScope,sources:hit.sources,
   writeAllowed:false,requiresSchemaVerification:true});
 }
 // Preview only: no mutation of source cup, no downstream advancement and
 // no writer, dispatch, alert or deployment interface.
 const preview=structuredClone(cup);
 const previewMap=new Map(preview.rounds.flatMap(r=>r.matches).map(f=>[f.id,f]));
 for(const p of proposals){
  if(Object.keys(p.changes).some(k=>!fields.includes(k)))throw Error('Unexpected preview field');
  Object.assign(previewMap.get(p.fixtureId),p.changes);
 }
 return {mode:'dry_run',writeAllowed:false,requiresSchemaVerification:true,
  proposals,held,unchanged,duplicates:matches.duplicates,preview};
}
export function planMmbelwaFromSource(source,items,options){
 return planMmbelwaChanges(items,readSeoData(source).cupTournaments.find(c=>c.id==='mmbelwaCup'),options);
}

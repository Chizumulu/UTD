// Shared same-day schedule reconciliation for both cups. No new request or writer.
// An exact dated matchday list is a different evidence type from a result post.
import {isDeepStrictEqual} from 'node:util';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {normalizeTeam,matchCupItems} from '../cup-sync/match-fixtures.mjs';
import {parseTime,parseDate,classifyVenue} from '../cup-sync/plan-schedule.mjs';
import {recoveryStateChanges} from '../cup-sync/delayed-fixture-recovery.mjs';
import {buildTeamRegistry} from './team-registry.mjs';
import {competitionGate} from './competition-gate.mjs';
import {roundKey} from './strict-match.mjs';

const clean=v=>String(v??'').normalize('NFKC').replace(/🆚/gu,' VS ').replace(/[’']/g,'').replace(/[\u200b-\u200d\u2060\ufeff]/g,'').replace(/[*_]/g,'').replace(/\s+/g,' ').trim();
const venueKey=v=>clean(v).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const day=ms=>new Date(ms+7200000).toISOString().slice(0,10);
const validVenue=v=>typeof v==='string'&&v.trim().length>0&&v.length<=160&&!/[<>\x00-\x1f]/.test(v)&&!/^(?:tbd|tba|unknown|n\/a|-)$/i.test(v.trim());
const present=v=>v!=null&&v!=='';
const cupHeader=s=>/^#?\s*(?:NRFA )?MMBELWA CUP(?: 2026)?$/i.test(s)?'mmbelwaCup':
 /^#?\s*(?:(?:NRFA|FAM) )?PRESIDENTIAL FA CUP(?: 2026(?:\/27)?)?$/i.test(s)?'faCup2627':null;
const pair=(a,b,resolve)=>{const x=resolve(a),y=resolve(b);return x&&y&&x!==y?[x,y].sort().join('|'):null;};
const completed=f=>['homeScore','awayScore','pso','winnerSide'].some(k=>present(f[k]))||f.forfeit||f.cancelled||f.canceled||
 /^(?:finished|full_time|ended|completed|ft|forfeit|cancelled|canceled|abandoned|awarded|walk[ _-]?over)$/i.test(f.status??'')||
 /^(?:forfeit|cancelled|canceled|abandoned|awarded|walk[ _-]?over)$/i.test(f.resultType??'');
const unresolved=s=>!s||/\bwinner\b|\bloser\b|\btbd\b|\btbc\b|승자|미정/i.test(s);
const faRound=v=>{
 const s=clean(v).toLowerCase().replace(/[–—-]/g,' ').replace(/\s+/g,' ').trim();
 if(/play\s*off/.test(s)){
  if(/\b(?:1|first|1st)\b/.test(s))return 'p1';
  if(/\b(?:2|second|2nd)\b/.test(s))return 'p2';
 }
 if(/\bregional\b/.test(s)){
  if(/\b(?:1|first|1st)\b/.test(s))return 'r1';
  if(/\b(?:2|second|2nd)\b/.test(s))return 'r2';
 }
 return /^(?:round of (?:32|16)|quarter\s*finals?|semi\s*finals?|final)$/.test(s)?s.replace(/s$/,'').replace(/\s/g,''):null;
};
export function parseMatchdayNotice(text){
 if(typeof text!=='string'||text.length>24000)return null;
 const lines=text.split(/\r?\n/).map(clean).filter(Boolean);
 if(!/^MATCH\s*DAY(?: LIVE| FIXTURES| SCHEDULE)?$/i.test(lines[0]??''))return null;
 const cupId=cupHeader(lines[1]??'');
 const d=lines[2]?.match(/^#?(SUN|MON|TUE|WED|THU|FRI|SAT)\s+(\d{2})[-/](\d{2})[-/](20\d{2})$/i);
 if(!cupId||!d)return null;
 const date=d[4]+'-'+d[3]+'-'+d[2],ms=Date.parse(date+'T00:00:00Z');
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date||
  ['SUN','MON','TUE','WED','THU','FRI','SAT'][new Date(ms).getUTCDay()]!==d[1].toUpperCase()||!parseDate(date))return null;
 const rows=[];let time=null,ended=false;
 for(const l of lines.slice(3)){
  if(/^#?NRFA-TransformingTheGame$/i.test(l)){ended=true;continue;}
  if(ended)return null;
  const kickoff=l.match(/^Kick[\s-]*off\s*:?\s*(\d{1,2}:\d{2}\s*(?:am|pm)?)$/i);
  if(kickoff){if(time||!rows.length)return null;time=parseTime(kickoff[1]);if(!time)return null;continue;}
  if(time)return null;
  const row=l.match(/^(?:[.·•]\s*|\d+\.\s*)?(.+?)\s+vs\.?\s+(.+?)\s*@\s*(.+)$/i);
  if(!row)return null;
  const [,home,away,venue]=row;
  if(!validVenue(venue)||/[\r\n<>]/.test(home+away))return null;
  rows.push({home,away,venue:venue.replace(/\.$/,'')});
 }
 return rows.length&&rows.length<=40?{cupId,date,time,rows}:null;
}

function fixtureRows(cup){
 return cup.rounds.flatMap((r,ri)=>(r.matches??[]).map((f,mi)=>({f,ri,mi,round:r.labelEn,key:f.id??('round:'+ri+':match:'+mi)})));
}
function rawRowMatches(m,row,resolve){return pair(m?.homeTeam,m?.awayTeam,resolve)===pair(row.home,row.away,resolve);}
function safeObservation(item,m,notice,fixture,cup,resolve){
 if(!m||m.status!=='scheduled'||m.forfeit||m.postponed||m.cancelled||m.canceled||
  [m.homeScore,m.awayScore,m.pso,m.winnerSide].some(present))return false;
 if(present(m.internalFixtureId)&&m.internalFixtureId!==fixture.f.id)return false;
 if(present(m.dateText)&&parseDate(m.dateText)!==notice.date)return false;
 if(present(m.timeText)&&(!notice.time||parseTime(m.timeText)!==notice.time))return false;
 if(present(m.venue)&&venueKey(m.venue)!==venueKey(notice.row.venue))return false;
 const round=notice.cupId==='mmbelwaCup'?roundKey:faRound;
 if(present(m.roundText)&&(!round(m.roundText)||round(m.roundText)!==round(fixture.round)))return false;
 if(notice.cupId==='mmbelwaCup')return !competitionGate(item,m);
 if(item.structured?.competition?.conflict||m.competitionConflict)return false;
 const labels=[item.structured?.competition?.name,m.competition].filter(present);
 if(labels.some(s=>typeof s!=='string'||!/presidential[\s_-]*fa[\s_-]*cup/i.test(s)))return false;
 return matchCupItems([{...item,structured:{...item.structured,matches:[m]}}],cup).matched.some(h=>h.fixtureId===fixture.key);
}

function plan(source,items,now){
 const data=readSeoData(source),reg=buildTeamRegistry();
 const leagueRegistry=Object.create(null);
 for(const t of data.leagueData??[]){const k=normalizeTeam(t.nameEn);if(k&&t.venue?.nameEn)(leagueRegistry[k]??=[]).push(t.venue.nameEn);}
 const groups=new Map(),held=[],audits=[];
 for(const item of items??[]){
  const notice=parseMatchdayNotice(item?.latestObservation?.text);
  if(!notice){
   if(/^MATCH\s*DAY(?: LIVE| FIXTURES| SCHEDULE)?$/i.test(clean(String(item?.latestObservation?.text??'').split(/\r?\n/).find(l=>clean(l)))))held.push({source:String(item.rawUpdateId??''),reason:'unrecognized_matchday_format'});
   continue;
  }
  const sourceId=String(item.rawUpdateId??''),ts=item.sourceTimestamp,at=Date.parse(ts??'');
  const kickoff=notice.time?Date.parse(notice.date+'T'+notice.time+':00+02:00'):null;
  if(!/^[\w.-]{1,100}$/.test(sourceId)||typeof ts!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(ts)||
   !Number.isFinite(at)||at>now||day(at)!==notice.date||day(now)!==notice.date||(kickoff!==null&&at>=kickoff)){
   held.push({source:sourceId,reason:'not_fresh_pre_kickoff_matchday'});continue;
  }
  const cup=data.cupTournaments.find(c=>c.id===notice.cupId);if(!cup)continue;
  const resolve=notice.cupId==='mmbelwaCup'?s=>reg.resolve(s)?.id??null:normalizeTeam;
  const fixtures=fixtureRows(cup);
  const keys=notice.rows.map(r=>pair(r.home,r.away,resolve));
  const structured=item.structured?.matches;
  if(!Array.isArray(structured)||!structured.length||new Set(keys.filter(Boolean)).size!==keys.filter(Boolean).length){
   held.push({source:sourceId,reason:'missing_structured_or_duplicate_pair'});continue;
  }
  let matched=0;
  for(const [index,row] of notice.rows.entries()){
   const key=keys[index];
   const hits=key?fixtures.filter(x=>!unresolved(x.f.home)&&!unresolved(x.f.away)&&pair(x.f.home,x.f.away,resolve)===key):[];
   const observations=structured.filter(m=>key&&rawRowMatches(m,row,resolve));
   if(hits.length!==1||observations.length!==1){held.push({source:sourceId,index,reason:'unregistered_or_ambiguous_pair'});continue;}
   const fixture=hits[0],f=fixture.f;
   // Without a published kickoff, only a morning notice can amend a match.
   // If the registered kickoff is earlier, use it as the additional guard.
   if(!notice.time){
    const registered=f.date===notice.date&&parseTime(f.time)?Date.parse(notice.date+'T'+parseTime(f.time)+':00+02:00'):Infinity;
    const noon=Date.parse(notice.date+'T12:00:00+02:00');
    if(at>=Math.min(registered,noon)){held.push({source:sourceId,index,reason:'undated_kickoff_not_morning_notice'});continue;}
   }
   if(completed(f)||/^(?:live|in_progress|half_time|halftime)$/i.test(f.status??'')){held.push({source:sourceId,index,reason:'completed_fixture_protected'});continue;}
   if(!safeObservation(item,observations[0],{...notice,row},fixture,cup,resolve)){held.push({source:sourceId,index,reason:'structured_schedule_conflict'});continue;}
   const previous=Date.parse(f.matchdayNoticeAt??'');
   if(Number.isFinite(previous)&&at<previous){held.push({source:sourceId,index,reason:'older_notice'});continue;}
   const changes={date:notice.date,...(notice.time?{time:notice.time}:{}),venueEn:row.venue,...recoveryStateChanges(f)};
   if(venueKey(f.venueEn)!==venueKey(row.venue)){
    if(present(f.venueKo))changes.venueKo=null;
    const type=classifyVenue(f,row.venue,leagueRegistry);
    if(type!==null||present(f.venueType))changes.venueType=type??'unknown';
    if(type!==null||present(f.haConfirmed))changes.haConfirmed=false;
   }else if(present(f.venueEn))changes.venueEn=f.venueEn;
   if(Number.isFinite(previous)&&at===previous&&Object.entries(changes).some(([k,v])=>!isDeepStrictEqual(f[k]??null,v))){
    held.push({source:sourceId,index,reason:'same_timestamp_conflict'});continue;
   }
   const groupKey=cup.id+'/'+fixture.key;
   const group=groups.get(groupKey)??[];
   group.push({cupId:cup.id,...fixture,changes,at,sourceId});groups.set(groupKey,group);matched++;
  }
  audits.push({source:sourceId,cupId:notice.cupId,date:notice.date,time:notice.time,rows:notice.rows.length,matched});
 }
 const proposals=[];
 for(const [key,g] of groups){
  const latest=Math.max(...g.map(x=>x.at)),top=g.filter(x=>x.at===latest),selected=top[0];
  if(top.some(x=>!isDeepStrictEqual(x.changes,selected.changes))){held.push({fixture:key,reason:'conflicting_latest_notices'});continue;}
  const changes=Object.fromEntries(Object.entries(selected.changes).filter(([k,v])=>!isDeepStrictEqual(selected.f[k]??null,v)));
  // A newer corroborated notice must also protect unchanged fields against stale replay.
  const at=new Date(latest).toISOString();
  if(selected.f.matchdayNoticeAt!==at){changes.matchdayNoticeAt=at;changes.matchdayNoticeSource=selected.sourceId;}
  if(Object.keys(changes).length)proposals.push({...selected,changes});
 }
 return {data,proposals,held,audits};
}

const escapeRE=s=>s.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&');
function fieldPattern(key){
 return new RegExp('(?:^|[,\\{]\\s*)(?:"'+escapeRE(key)+'"|\\x27'+escapeRE(key)+'\\x27|'+escapeRE(key)+')\\s*:\\s*("(?:\\\\.|[^"\\\\])*"|\\x27(?:\\\\.|[^\\x27\\\\])*\\x27|null|true|false|-?\\d+(?:\\.\\d+)?)','g');
}
function fieldValue(line,key){
 const hits=[...line.matchAll(fieldPattern(key))];if(hits.length!==1)return undefined;
 const s=hits[0][1];if(s.startsWith("'"))return s.slice(1,-1).replace(/\\'/g,"'").replace(/\\\\/g,'\\');
 return JSON.parse(s);
}
function patchLine(line,changes){
 for(const [key,value] of Object.entries(changes)){
  const hits=[...line.matchAll(fieldPattern(key))];
  if(hits.length>1)throw Error('duplicate schedule field: '+key);
  if(hits.length===1){
   const h=hits[0],start=h.index+h[0].lastIndexOf(h[1]);
   line=line.slice(0,start)+JSON.stringify(value)+line.slice(start+h[1].length);
  }else line=line.replace(/(\s*\})(,?\s*)$/,', '+JSON.stringify(key)+': '+JSON.stringify(value)+'$1$2');
 }
 return line;
}
export function reconcileMatchdaySchedules(source,items,{now=Date.now()}={}){
 const {data,proposals,held,audits}=plan(source,items,now);
 if(!proposals.length)return {source,fields:[],held,audits};
 // Scope edits to the exact two cup blocks. Never evaluate an API value as JS.
 const lines=source.split('\n'),expected=structuredClone(data),fields=[];
 for(const p of proposals){
  const cupIndex=data.cupTournaments.findIndex(c=>c.id===p.cupId);
  const start=lines.findIndex(l=>new RegExp('^\\s*id:\\s*[\\x27"]'+p.cupId+'[\\x27"],').test(l));
  const end=lines.findIndex((l,i)=>i>start&&/^\s*id:\s*['"](?:faCup2627|mmbelwaCup)['"],/.test(l));
  if(start<0)throw Error('cup source block missing');
  const indexes=lines.map((l,i)=>({l,i})).filter(({l,i})=>i>start&&(end<0||i<end)&&/^\s*\{.*\},?\s*$/.test(l)&&
   fieldValue(l,'home')===p.f.home&&fieldValue(l,'away')===p.f.away&&(!p.f.id||fieldValue(l,'id')===p.f.id));
  if(indexes.length!==1)throw Error('schedule fixture source ambiguous: '+p.key);
  const i=indexes[0].i;lines[i]=patchLine(lines[i],p.changes);
  Object.assign(expected.cupTournaments[cupIndex].rounds[p.ri].matches[p.mi],p.changes);
  fields.push(...Object.keys(p.changes).map(k=>'matchday:'+p.cupId+'/'+p.key+'/'+k));
 }
 const updated=lines.join('\n');
 if(!isDeepStrictEqual(JSON.parse(JSON.stringify(readSeoData(updated))),JSON.parse(JSON.stringify(expected))))throw Error('Matchday schedule patch changed unrelated data');
 return {source:updated,fields,held,audits};
}

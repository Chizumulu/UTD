// OpenAPI 3.1 contract pilot. No browser connection or persistent writes.
// Only a registered local fixture may receive a live projection.
export const COMPETITIONS=Object.freeze({league:'nrfa_league_one',faCup2627:'presidential_fa_cup',mmbelwaCup:'nrfa_mmbelwa_cup'});
const club='chizumulu_united';
const codes=new Set(Object.values(COMPETITIONS));
const statuses=new Set(['scheduled','live','half_time','full_time','postponed','cancelled']);
const changes=new Set(['match_created','score_changed','status_changed','date_changed','match_removed','resync']);
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const teamId=v=>typeof v==='string'&&/^[a-z0-9_]+$/.test(v);
const timestamp=v=>typeof v==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const score=v=>Number.isSafeInteger(v)&&v>=0;
const pair=v=>v&&score(v.home)&&score(v.away);
const sequence=v=>Number.isSafeInteger(v)&&v>=0;
const team=v=>v&&typeof v.name==='string'&&v.name.trim()&&(v.id===null||teamId(v.id));
const knownMatch=m=>m&&id(m.matchId)&&m.competition&&
 (m.competition.code===null||typeof m.competition.code==='string')&&team(m.homeTeam)&&team(m.awayTeam)&&
 statuses.has(m.status)&&m.score&&[m.score.home,m.score.away].every(v=>v===null||score(v))&&
 (m.date===null||day(m.date))&&timestamp(m.lastSeenAt)&&timestamp(m.firstSeenAt)&&['ok','conflict'].includes(m.quality);
export function readScoreboard(raw,{now=Date.now(),maxAgeMs=120000}={}){
 if(!raw||!Array.isArray(raw.matches)||!timestamp(raw.asOf)||!Number.isInteger(raw.finishedWithinHours)||
 raw.finishedWithinHours<0||raw.finishedWithinHours>48||Date.parse(raw.asOf)>now+30000||now-Date.parse(raw.asOf)>maxAgeMs)
 return {ok:false,reason:'invalid-or-stale-board'};
 const seen=new Set();
 for(const m of raw.matches){
  if(!knownMatch(m)||seen.has(m.matchId)||!['live','stale','finished'].includes(m.liveness)||!Array.isArray(m.events))
   return {ok:false,reason:'invalid-or-duplicate-match'};
  seen.add(m.matchId);
 }
 return {ok:true,asOf:raw.asOf,matches:raw.matches};
}
const normalized=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'');
export function projectRegisteredMatch(m,fixtures,{now=Date.now()}={}){
 if(!knownMatch(m)||m.quality!=='ok'||!codes.has(m.competition.code)||!day(m.date)||
 !teamId(m.homeTeam.id)||!teamId(m.awayTeam.id)||m.homeTeam.id===m.awayTeam.id||!pair(m.score))return null;
 const code=m.competition.code;
 if(code!==COMPETITIONS.league&&![m.homeTeam.id,m.awayTeam.id].includes(club))return null;
 const matches=fixtures.filter(f=>f&&typeof f.id==='string'&&f.competitionCode===code&&f.date===m.date&&
  ((f.homeTeamId===m.homeTeam.id&&f.awayTeamId===m.awayTeam.id)||(f.homeTeamId===m.awayTeam.id&&f.awayTeamId===m.homeTeam.id)));
 // Do not guess between repeat fixtures, even when a round happens to match.
 if(matches.length!==1)return null;
 const f=matches[0];
 if(f.completed||f.forfeit||f.postponed||f.cancelled||!Number.isFinite(f.kickoff)||now<f.kickoff||
 Date.parse(m.lastSeenAt)<f.kickoff||Date.parse(m.lastSeenAt)>now+30000)return null;
 if(m.round&&f.round&&normalized(m.round)!==normalized(f.round))return null;
 if(m.liveness==='live'&&(!['live','half_time'].includes(m.status)||now-f.kickoff>4*3600000||now-Date.parse(m.lastSeenAt)>45*60000))return null;
 if(m.liveness==='stale'&&!['live','half_time'].includes(m.status))return null;
 if(m.liveness==='finished'&&m.status!=='full_time')return null;
 if(!['live','stale','finished'].includes(m.liveness))return null;
 const swapped=f.homeTeamId!==m.homeTeam.id;
 const orient=s=>swapped?{home:s.away,away:s.home}:{home:s.home,away:s.away};
 const events=[];
 const seen=new Set();
 for(const e of Array.isArray(m.events)?m.events:[]){
  if(!e||typeof e.type!=='string'||!['home','away',null].includes(e.side)||!timestamp(e.sourceTimestamp)||
   Date.parse(e.sourceTimestamp)<f.kickoff||Date.parse(e.sourceTimestamp)>Date.parse(m.lastSeenAt)+30000||
   !Array.isArray(e.players))continue;
  const side=e.side===null?null:swapped?(e.side==='home'?'away':'home'):e.side;
  // Cup commentary exposes only our players; score remains the primary evidence.
  const ours=side!==null&&(side==='home'?f.homeTeamId:f.awayTeamId)===club;
  const players=ours?e.players.filter(p=>p&&typeof p.name==='string'&&p.name.trim()&&p.name.length<=100&&
   typeof p.role==='string'&&Number.isSafeInteger(p.count)&&p.count>0):[];
  const ev={type:e.type,side,minuteText:typeof e.minuteText==='string'?e.minuteText:null,
   minute:Number.isInteger(e.minute)&&e.minute>=0?e.minute:null,score:pair(e.score)?orient(e.score):null,players,
   observationId:sequence(e.observationId)?e.observationId:null,sourceTimestamp:e.sourceTimestamp};
  const key=JSON.stringify([ev.type,ev.side,ev.minuteText,ev.score,ev.players]);
  if(seen.has(key))continue;seen.add(key);events.push(ev);
 }
 // This is display evidence only, never a final result or notification trigger.
 return {fixtureId:f.id,matchId:m.matchId,competitionCode:code,score:orient(m.score),
  status:m.status,liveness:m.liveness,minute:m.liveness==='live'&&Number.isInteger(m.minute)?m.minute:null,
  minuteText:m.liveness==='live'&&typeof m.minuteText==='string'?m.minuteText:null,lastSeenAt:m.lastSeenAt,events};
}
export function readChanges(raw,{since=null}={}){
 if(!raw||!Array.isArray(raw.changes)||!sequence(raw.cursor)||typeof raw.more!=='boolean'||
 (since!==null&&(!sequence(since)||raw.cursor<since)))return {ok:false,reason:'invalid-cursor',resync:true};
 let last=since??-1;let resync=false;const dirty=new Set();
 for(const c of raw.changes){
  if(!c||!sequence(c.seq)||c.seq<=last||c.seq>raw.cursor||!changes.has(c.type)||
   (c.type==='resync'?c.matchId!==null:!id(c.matchId)))return {ok:false,reason:'invalid-change-order',resync:true};
  last=c.seq;
  if(c.type==='resync'||c.type==='match_removed'||c.type==='date_changed')resync=true;
  if(c.matchId)dirty.add(c.matchId);
 }
 // Changes do not include the scoreboard event list. Refresh authoritative snapshots instead
 // of deriving goals or applying a possibly incomplete delta to the display.
 return {ok:true,cursor:raw.cursor,more:raw.more,resync,dirty:[...dirty],refresh:resync||dirty.size>0};
}

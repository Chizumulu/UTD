// Bounded read-only API contract audit; never send a push or access D1.
import {readFileSync} from 'node:fs';
import {CUP_CODES,readCupFixtures,cupApiSnapshot,matchRegisteredCupFixture} from './cup-notifications.js';
const response=await fetch('https://api.chizumulu.net/v1/scoreboard?finishedWithinHours=6',{signal:AbortSignal.timeout(15000),redirect:'error'});
if(!response.ok)throw Error('scoreboard HTTP '+response.status);
const value=await response.json();
if(!Array.isArray(value.matches)||!Number.isFinite(Date.parse(value.asOf)))throw Error('invalid scoreboard shape');
console.log('Scoreboard contract',JSON.stringify({asOf:value.asOf,count:value.matches.length,competitions:[...new Set(value.matches.map(m=>m.competition?.code))],cupRows:value.matches.filter(m=>['presidential_fa_cup','nrfa_mmbelwa_cup'].includes(m.competition?.code)).map(m=>({matchId:m.matchId,date:m.date,competition:m.competition?.code,status:m.status,liveness:m.liveness,quality:m.quality,score:m.score,home:m.homeTeam?.name,away:m.awayTeam?.name,hasPso:Object.hasOwn(m,'pso')}))}));

const registered=readCupFixtures(readFileSync(new URL('../../data.js',import.meta.url),'utf8'));
const projected=cupApiSnapshot(value,registered,Date.now());
console.log('Registered cup projection',JSON.stringify({fixtures:registered.map(f=>({id:f.rawId,cup:f.cupId,status:f.status,date:f.kickoffDate})),accepted:[...projected.keys()],liveEvidence:projected.size?'present':'not-observed'}));
for(const code of Object.values(CUP_CODES)){
 const url=new URL('https://api.chizumulu.net/v1/matches');
 url.searchParams.set('teamId','chizumulu_united');url.searchParams.set('competitionCode',code);url.searchParams.set('limit','5');
 const r=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!r.ok)throw Error(code+' HTTP '+r.status);
 const v=await r.json();if(!Array.isArray(v.matches))throw Error(code+' invalid matches shape');
 const rows = v.matches.map(match => {
  const linked = matchRegisteredCupFixture(registered, match);
  const score = linked?.swapped ? {home: match.score?.away, away: match.score?.home} : match.score;
  const samePublishedScore = linked?.fixture.status === 'completed' && Number.isSafeInteger(linked.fixture.homeScore)
   && Number.isSafeInteger(linked.fixture.awayScore)
   ? score?.home === linked.fixture.homeScore && score?.away === linked.fixture.awayScore : null;
  return {date: match.date, status: match.status, quality: match.quality, score, hasPso: Object.hasOwn(match,'pso'),
   fixture: linked?.fixture.rawId ?? null, samePublishedScore};
 });
 console.log('Competition sample', JSON.stringify({code, count: rows.length, rows}));
}

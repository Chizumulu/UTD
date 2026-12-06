// Single read-only API request; never send a push or access D1.
const response=await fetch('https://api.chizumulu.net/v1/scoreboard?finishedWithinHours=6',{signal:AbortSignal.timeout(15000),redirect:'error'});
if(!response.ok)throw Error('scoreboard HTTP '+response.status);
const value=await response.json();
if(!Array.isArray(value.matches)||!Number.isFinite(Date.parse(value.asOf)))throw Error('invalid scoreboard shape');
console.log('Scoreboard contract',JSON.stringify({asOf:value.asOf,count:value.matches.length,competitions:[...new Set(value.matches.map(m=>m.competition?.code))],cupRows:value.matches.filter(m=>['presidential_fa_cup','nrfa_mmbelwa_cup'].includes(m.competition?.code)).map(m=>({matchId:m.matchId,date:m.date,competition:m.competition?.code,status:m.status,liveness:m.liveness,quality:m.quality,score:m.score,home:m.homeTeam?.name,away:m.awayTeam?.name,hasPso:Object.hasOwn(m,'pso')}))}));

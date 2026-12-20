// A local scheduling gate only. Never derives a score or modifies fixtures.
import {readFileSync,appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {resolveCupParticipants} from './match-fixtures.mjs';
import {indexFixtures} from '../mmbelwa-sync/strict-match.mjs';
import {buildTeamRegistry} from '../mmbelwa-sync/team-registry.mjs';
const HOUR=3600000;
const club='chizumulu united';
const team=x=>String(x??'').normalize('NFKC').trim().toLowerCase().replace(/\s+fc$/,'').replace(/\s+/g,' ');
const terminal=/^(?:finished|full[_ -]?time|ft|final|ended|completed|forfeit|postponed|cancelled|canceled|abandoned|awarded|walk[ _-]?over)$/i;
function kickoff(date,time){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date??'')||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time??''))return NaN;
 const day=Date.parse(date+'T00:00:00Z');
 if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date)return NaN;
 return Date.parse(date+'T'+time+':00+02:00');
}
export function pendingClubFinals(data,{now=Date.now(),competition}={}){
 if(!Number.isFinite(now))return [];
 const rows=[];
 for(const cup of data.cupTournaments??[]){
  if(!['faCup2627','mmbelwaCup'].includes(cup.id))continue;
  // Both cup recovery entry points cover all resolved fixtures.
  // Resolve registered winner links first, never fabricate participants.
  const allFa=competition==='faCup2627'&&cup.id==='faCup2627';
  const allMmbelwa=competition==='mmbelwaCup'&&cup.id==='mmbelwaCup';
  if(allMmbelwa){
   const registry=buildTeamRegistry();
   for(const f of indexFixtures(cup,registry)){
    if(f.provisional||f.fixture.drawPending||!f.homeId||!f.awayId||f.homeId===f.awayId)continue;
    rows.push({...f.fixture,id:f.id,competition:cup.id,homeName:registry.byId.get(f.homeId).name,awayName:registry.byId.get(f.awayId).name});
   }
   continue;
  }
  const view=allFa?resolveCupParticipants(cup):cup;
  for(const [ri,round] of (view.rounds??[]).entries())for(const [mi,f] of (round.matches??[]).entries()){
   if(allFa&&f.resultMatchBlocked)continue;
   rows.push({...f,id:f.id??(allFa?'round:'+ri+':match:'+mi:undefined),competition:cup.id,homeName:f.home,awayName:f.away});
  }
 }
 // Combine scheduled and result collections by stable fixture ID. A known
 // terminal result in either collection suppresses recovery, even if duplicated.
 for(const source of [data.scheduledRounds??{},data.roundsData??{}])for(const fixtures of Object.values(source))for(const f of fixtures??[]){
  if(f.movedToWeek||f.byeKo||f.byeEn)continue;
  rows.push({...f,id:f.fixtureId,competition:'league',homeName:f.homeEn,awayName:f.awayEn,date:f.kickoffDate,time:f.kickoffTime});
 }
 const grouped=new Map();
 for(const f of rows){
  if(!f.id||competition&&f.competition!==competition)continue;
  const key=f.competition+':'+f.id;const a=grouped.get(key)??[];a.push(f);grouped.set(key,a);
 }
 const out=[];
 for(const xs of grouped.values()){
  if(xs.some(f=>{
   // A known FA qualifier without a score is still eligible for score recovery.
   const winnerOnly=['faCup2627','mmbelwaCup'].includes(competition)&&f.competition===competition&&['home','away'].includes(f.winnerSide)&&f.homeScore==null&&f.awayScore==null&&f.pso==null;
   const closed=/^(?:forfeit|postponed|cancelled|canceled|abandoned|awarded|walk[ _-]?over)$/i;
   if(f.forfeit||f.postponed||f.cancelled||f.canceled||closed.test(f.status??'')||closed.test(f.resultType??''))return true;
   return f.homeScore!=null||f.awayScore!=null||f.pso!=null||(!winnerOnly&&(f.winnerSide!=null||terminal.test(f.status??'')||terminal.test(f.resultType??'')));
  }))continue;
  const f=xs[0],k=kickoff(f.date,f.time);
  const h=team(f.homeName),a=team(f.awayName);
  const allFa=competition==='faCup2627'&&f.competition==='faCup2627';
  const allMmbelwa=competition==='mmbelwaCup'&&f.competition==='mmbelwaCup';
  if(!h||!a||h===a||(!allFa&&!allMmbelwa&&!([h,a].includes(club)))||/\bwinner\b|\btbd\b|\bbye\b/i.test(h+' '+a)||allFa&&/[\/]/.test(h+' '+a))continue;
  if(xs.some(x=>team(x.homeName)!==h||team(x.awayName)!==a||kickoff(x.date,x.time)!==k))continue;
  if(!Number.isFinite(k)||now-k<2*HOUR||now-k>48*HOUR)continue;
  out.push({competition:f.competition,id:f.id,kickoff:new Date(k).toISOString()});
 }
 return out.sort((a,b)=>a.kickoff.localeCompare(b.kickoff)||a.id.localeCompare(b.id));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const competition=process.argv[2];
 if(!['league','faCup2627','mmbelwaCup'].includes(competition))throw Error('Unknown recovery competition');
 const pending=pendingClubFinals(readSeoData(readFileSync('data.js','utf8')),{competition});
 console.log(JSON.stringify({event:'final_score_recovery_gate',competition,pending,eligible:pending.length>0}));
 if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'eligible='+String(pending.length>0)+'\n');
}

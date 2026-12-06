import {readFileSync} from 'node:fs';
import {readSeoData} from './seo-pages.mjs';
import {collectPagination} from '../automation/mmbelwa-sync/pagination-audit.mjs';
import {createHarness,evaluate,HOME,AWAY} from './live-goal-dedup-harness.mjs';
const isHome=n=>/chihame/i.test(String(n??''));
const isAway=n=>/raiply/i.test(String(n??''));
const pair=m=>isHome(m?.homeTeam)&&isAway(m?.awayTeam)||isAway(m?.homeTeam)&&isHome(m?.awayTeam);
const c=await collectPagination();
// Reuse the exact existing bounded GET collection. No extra API requests,
// no replayed live state, no publication, and no player names in this audit.
const cupApi=createHarness();
const allItems=(c.pages??[]).flatMap(p=>p.items??[]);
const fixtures=cupApi.mmbelwaClubLiveFixtures(readSeoData(readFileSync('data.js','utf8')).cupTournaments);
const cupRows=allItems.flatMap(item=>(item?.structured?.matches??[]).filter(m=>
 cupApi.mmbelwaCompetitionEvidence(item,m)==='cup'&&[m.homeTeam,m.awayTeam].some(n=>/^chizumulu united(?: fc)?$/i.test(String(n??'').trim()))));
const matched=cupRows.filter(m=>cupApi.mmbelwaLiveFixtureIdentity(m,fixtures));
const currentLive=cupApi.selectMmbelwaClubLive(allItems,fixtures,Date.now());
console.log(JSON.stringify({event:'mmbelwa_club_live_api_diagnostic',pages:c.pages.length,stop:c.stop,
 clubRows:cupRows.length,registeredFixtures:fixtures.length,matchedFixtures:matched.length,
 roundMissing:matched.filter(m=>m.roundText==null||m.roundText==='').length,
 explicitRound:matched.filter(m=>m.roundText!=null&&m.roundText!=='').length,
 currentLiveRows:currentLive.length,currentLiveGoalRows:currentLive.filter(m=>m.goals.length).length,
 verifiedCurrentLive:currentLive.length>0,writeAllowed:false}));
const candidates=[];
for(const p of c.pages??[])for(const item of p.items??[])for(const m of item?.structured?.matches??[]){
 if(pair(m)&&Number.isFinite(Date.parse(item.sourceTimestamp)))candidates.push({item,m});
}
candidates.sort((a,b)=>Date.parse(b.item.sourceTimestamp)-Date.parse(a.item.sourceTimestamp));
if(!candidates.length){console.log(JSON.stringify({event:'live_goal_dedup_api_diagnostic',status:'target_not_observed',pages:c.pages.length,stop:c.stop}));process.exit(0);}
const latest=candidates[0],end=Date.parse(latest.item.sourceTimestamp),seen=new Set(),selected=[];
for(const {item} of candidates){
 if(Date.parse(item.sourceTimestamp)<end-6*3600000||seen.has(String(item.rawUpdateId)))continue;
 seen.add(String(item.rawUpdateId));selected.push(item);
}
const api=createHarness(selected);
const observations=candidates.filter(({item})=>Date.parse(item.sourceTimestamp)>=end-6*3600000).map(({item,m})=>({
 sourceId:item.rawUpdateId,sourceTimestamp:item.sourceTimestamp,status:m.status,score:[m.homeScore,m.awayScore],
 events:(m.events??[]).filter(e=>e.type==='goal'||e.players?.some(p=>/scorer/i.test(p.role??''))).map(e=>({
 team:e.team,minuteText:e.minuteText,type:e.type,players:(e.players??[]).filter(p=>/scorer/i.test(p.role??'')).map(p=>({name:p.name,count:p.count??null})),
 normalizedPlayers:api.applyLeagueScorerCounts(e,api.parseLeagueScorerCounts(item)).players?.filter(p=>/scorer/i.test(p.role??'')).map(p=>({name:p.name,count:p.count??null,explicitTotalHint:p._leagueScorerTotalHint??null}))
 }))
}));
const score=isHome(latest.m.homeTeam)?[latest.m.homeScore,latest.m.awayScore]:[latest.m.awayScore,latest.m.homeScore];
let result=null;
if(score.every(Number.isInteger))result=await evaluate(selected,{score,status:latest.m.status});
console.log(JSON.stringify({event:'live_goal_dedup_api_diagnostic',status:'target_observed',pages:c.pages.length,stop:c.stop,latestTimestamp:latest.item.sourceTimestamp,score,observations,normalized:result?{score:result.score,goals:result.goals?.map(g=>({scorer:g.scorer,minute:g.minuteText,home:g.isHome}))??[]}:null}));

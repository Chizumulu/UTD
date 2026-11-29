import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {collectPagination} from '../mmbelwa-sync/pagination-audit.mjs';
import {buildLeagueProposal,fixtureGroupKey,teamKey,approvalAllowed,groupLeagueSnapshots,alternateAnalysis,sourceRows,scorerFingerprint} from './league-scorer-evidence.mjs';
const base='0c2d687a8f9d2e5a09b30216f9e3d416d4a11132';
const old=execFileSync('git',['show',base+':automation/scorer-approval/worker.js'],{encoding:'utf8',maxBuffer:2*1024*1024});
const legacy=vm.runInNewContext(old.slice(old.indexOf('const FINISHED_STATUS ='),old.indexOf('\nexport default'))+'\n'+old.slice(old.indexOf('function matchSnapshotKey('),old.indexOf('async function sendApprovalMessage('))+'\n({matchSnapshotKey,snapshotEventKey,makeProposal,FINISHED_STATUS})');
const pairs=[{key:'chihame_raiply',teams:['chihame all stars','raiply'],score:[1,5]},{key:'mmbelwa_luviri',teams:['mmbelwa warriors','luviri'],score:[6,1]}];
const c=await collectPagination();
if(!['page_limit','cursor_end'].includes(c.stop)||c.conflictingIds.length)throw Error('unsafe_live_api_collection:'+c.stop);
const first=c.pages[0]?.items??[],all=c.pages.flatMap(p=>p.items);
const compact=p=>p?{home:p.home,away:p.away,score:[p.homeScore,p.awayScore],goals:p.goals,scorerSource:p.scorerSource,sourceTimestamp:p.sourceTimestamp,sourceId:p.sourceId,rawCountHints:p.rawCountHints,undatedEvidence:p.undatedEvidence,needsReview:p.needsReview,reviewWarnings:p.reviewWarnings,evidenceWarnings:p.evidenceWarnings,approvalAllowed:approvalAllowed(p)}:null;
function oldReplay(rows){
 const groups=new Map();
 rows.forEach((s,i)=>{const key=legacy.matchSnapshotKey(s.item,s.match,i),g=groups.get(key)??{rows:[],events:new Map()};g.rows.push(s);for(const e of s.match.events??[])g.events.set(legacy.snapshotEventKey(e),{...e,_snapshotHome:s.match.homeTeam,_snapshotAway:s.match.awayTeam,_sourceText:s.item.latestObservation?.text??''});groups.set(key,g)});
 const results=[];
 for(const g of groups.values()){
  const finals=g.rows.filter(s=>legacy.FINISHED_STATUS.test(s.match.status??'')).sort((a,b)=>Date.parse(b.item.sourceTimestamp)-Date.parse(a.item.sourceTimestamp));
  if(!finals.length)continue;
  const x=finals[0],same=finals.filter(s=>Number(s.match.homeScore)===Number(x.match.homeScore)&&Number(s.match.awayScore)===Number(x.match.awayScore));
  const item={...x.item,latestObservation:{text:same.map(s=>s.item.latestObservation?.text||s.item.korean?.text||'').filter(Boolean).join('\n\n')},korean:{text:same.map(s=>s.item.korean?.text||'').filter(Boolean).join('\n\n')}};
  const events=[...g.events.values()].sort((a,b)=>(parseInt(a.minuteText||a.minute||'')||Number.MAX_SAFE_INTEGER)-(parseInt(b.minuteText||b.minute||'')||Number.MAX_SAFE_INTEGER));
  const p=legacy.makeProposal(item,{...x.match,events});if(p)results.push({home:p.home,away:p.away,score:[p.homeScore,p.awayScore],goals:p.goals,scorerSource:p.scorerSource,needsReview:p.needsReview,reviewWarnings:p.reviewWarnings});
 }
 return results;
}
function scopedText(text,teams){
 const lines=String(text??'').split(/\r?\n/),out=[];
 for(let i=0;i<lines.length;i++){const line=lines[i],k=teamKey(line);if(!teams.every(t=>k.includes(t)))continue;out.push(line.slice(0,500));for(let j=i+1;j<Math.min(i+4,lines.length);j++){const l=lines[j];if(!l.trim()||l.trim().startsWith('#')||/\s+\d+\s*[-–:]\s*\d+\s+/.test(l))break;out.push(l.slice(0,500))}}
 return out.slice(0,8);
}
function rows(items,t){const seen=new Set(),out=[];for(const item of items)for(const match of item?.structured?.matches??[]){const code=String(match.competitionCode||item.structured.competition?.code||'').toLowerCase();if(code!=='nrfa_league_one')continue;const p=[teamKey(match.homeTeam),teamKey(match.awayTeam)];if(!t.teams.every(x=>p.includes(x)))continue;const key=String(item.rawUpdateId)+'|'+JSON.stringify(match);if(seen.has(key))continue;seen.add(key);out.push({item,match})}return out}
const reports=[];
for(const t of pairs){
 const observed=rows(all,t),byFixture=groupLeagueSnapshots(observed);
 const matches=[...byFixture.values()].filter(g=>g.some(s=>{const m=s.match,reverse=teamKey(m.homeTeam)!==t.teams[0];return Number(reverse?m.awayScore:m.homeScore)===t.score[0]&&Number(reverse?m.homeScore:m.awayScore)===t.score[1]&&legacy.FINISHED_STATUS.test(m.status??'')}));
 const groups=matches.map(g=>{const p=buildLeagueProposal(g),firstIds=new Set(first.map(i=>String(i.rawUpdateId))),firstRows=g.filter(s=>firstIds.has(String(s.item.rawUpdateId)));return {fixtureKey:fixtureGroupKey(g[0].item,g[0].match),legacyFirstPage:oldReplay(firstRows),legacyAllPages:oldReplay(g),newProposal:compact(p),observations:g.map(({item,match})=>({sourceId:item.rawUpdateId,sourceTimestamp:item.sourceTimestamp,score:[match.homeScore,match.awayScore],home:match.homeTeam,away:match.awayTeam,status:match.status,originalTargetLines:scopedText(item.latestObservation?.text,t.teams),koreanTargetLines:scopedText(item.korean?.text,t.key==='chihame_raiply'?['치하메','라이플리']:['음벨와','루비리']),events:(match.events??[]).filter(e=>/^(goal|penalt|own)/i.test(String(e.type??''))||e.players?.some(p=>/scorer/i.test(p.role??''))).map(e=>({team:e.team,side:e._side,minute:e.minuteText??e.minute,type:e.type,outcome:e.outcome,players:(e.players??[]).map(p=>({name:p.name,nameKo:p.nameKo,role:p.role,count:p.count,team:p.team}))}))}))}});
 reports.push({target:t.key,status:groups.length?'target_observed':'target_not_observed',observedRows:observed.length,groups,allTargetObservations:observed.map(({item,match})=>({sourceId:item.rawUpdateId,sourceTimestamp:item.sourceTimestamp,dateText:match.dateText??null,fixtureId:match.matchId??match.match_id??match.fixtureId??match.id??null,score:[match.homeScore,match.awayScore],home:match.homeTeam,away:match.awayTeam,status:match.status,matchIndex:match.index??null,sourceText:scopedText(item.latestObservation?.text,t.teams),koreanText:scopedText(item.korean?.text,t.key==='chihame_raiply'?['치하메','라이플리']:['음벨와','루비리']),events:(match.events??[]).filter(e=>/^(goal|penalt|own)/i.test(String(e.type??''))||e.players?.some(p=>/scorer/i.test(p.role??''))).map(e=>({team:e.team,side:e._side,minute:e.minuteText??e.minute,type:e.type,outcome:e.outcome??e.result??e.status??null,beneficiaryTeam:e.beneficiaryTeam??e.scoringTeam??null,players:(e.players??[]).map(p=>({name:p.name,role:p.role,count:p.count,team:p.team??p.teamName??p.club??null,ownGoal:p.ownGoal??p.isOwnGoal??null}))}))}))});
}
const historical=[...groupLeagueSnapshots(sourceRows(all)).values()].map(g=>{const p=buildLeagueProposal(g);if(!p)return null;const old=oldReplay(g),baseline=old.find(x=>x.score[0]===p.homeScore&&x.score[1]===p.awayScore);const previous=baseline?{...baseline,matchDate:p.matchDate}:null;const alternative=previous?alternateAnalysis(g,previous):null;const discrepancy=q=>Math.abs(q.goals.filter(x=>x.side==='home').reduce((n,x)=>n+x.count,0)-q.score[0])+Math.abs(q.goals.filter(x=>x.side==='away').reduce((n,x)=>n+x.count,0)-q.score[1]);return {fixture:p.matchKey,oldDiscrepancy:baseline?discrepancy(baseline):null,newDiscrepancy:discrepancy({goals:p.goals,score:[p.homeScore,p.awayScore]}),verified:approvalAllowed(p),reanalysis:alternative?compact(alternative):null}}).filter(Boolean);
const report={historical,historySummary:{fixtures:historical.length,comparable:historical.filter(x=>x.oldDiscrepancy!==null).length,oldScoreMismatches:historical.filter(x=>x.oldDiscrepancy>0).length,newScoreMismatches:historical.filter(x=>x.newDiscrepancy>0).length,verified:historical.filter(x=>x.verified).length,improvedAlternatives:historical.filter(x=>x.reanalysis).length,officialTruthVerified:false},event:'league_scorer_live_audit',mode:'read_only',pages:c.pages.length,requests:c.attempts,stop:c.stop,reports,officialTruthVerified:false,productionWrites:false,notifications:false};
console.log(JSON.stringify(report));

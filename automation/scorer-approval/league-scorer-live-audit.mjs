import {readFileSync} from 'node:fs';
import {parse} from 'acorn';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {collectPagination} from '../mmbelwa-sync/pagination-audit.mjs';
import {buildLeagueProposal,fixtureGroupKey,teamKey,approvalAllowed,groupLeagueSnapshots,alternateAnalysis,sourceRows,scorerFingerprint,historicalScorerIndex,finalResultAuthority,recordedLeagueResults,recordedLeagueCorrection,fixtureIdentity} from './league-scorer-evidence.mjs';
const base='0c2d687a8f9d2e5a09b30216f9e3d416d4a11132';
const old=execFileSync('git',['show',base+':automation/scorer-approval/worker.js'],{encoding:'utf8',maxBuffer:2*1024*1024});
const legacy=vm.runInNewContext(old.slice(old.indexOf('const FINISHED_STATUS ='),old.indexOf('\nexport default'))+'\n'+old.slice(old.indexOf('function matchSnapshotKey('),old.indexOf('async function sendApprovalMessage('))+'\n({matchSnapshotKey,snapshotEventKey,makeProposal,FINISHED_STATUS})');
const pairs=[{key:'chihame_raiply',teams:['chihame all stars','raiply'],score:[1,5]},{key:'mmbelwa_luviri',teams:['mmbelwa warriors','luviri'],score:[6,1]}];
const c=await collectPagination();
if(!['page_limit','cursor_end'].includes(c.stop)||c.conflictingIds.length)throw Error('unsafe_live_api_collection:'+c.stop);
const first=c.pages[0]?.items??[],all=c.pages.flatMap(p=>p.items);
const compact=p=>p?{home:p.home,away:p.away,score:[p.homeScore,p.awayScore],goals:p.goals,scorerSource:p.scorerSource,sourceTimestamp:p.sourceTimestamp,sourceId:p.sourceId,rawCountHints:p.rawCountHints,undatedEvidence:p.undatedEvidence,needsReview:p.needsReview,reviewWarnings:p.reviewWarnings,evidenceWarnings:p.evidenceWarnings,approvalAllowed:approvalAllowed(p),ownGoalTimeline:p.ownGoalTimeline??[],recoverySourceIds:p.recoverySourceIds??[],unresolvedScorers:p.unresolvedScorers??[],finalResultAuthority:p.finalResultAuthority??null,earlierEvidenceDisagrees:p.earlierEvidenceDisagrees??false}:null;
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
 const scoreLine=l=>/^.+?\s*\d+\s*[-:]\s*\d+\s*[\p{L}]/u.test(l.replace(/(\d)\uFE0F?\u20E3/g,'$1').replace(/[➖−–—]/g,'-').replace(/\*/g,'').trim());
 for(let i=0;i<lines.length;i++){
  const line=lines[i],k=teamKey(line);
  if(!teams.every(t=>k.includes(t)))continue;
  out.push(line.slice(0,500));
  for(let j=i+1;j<Math.min(i+12,lines.length);j++){
   const l=lines[j];
   if(l.trim().startsWith('#')||scoreLine(l))break;
   out.push(l.slice(0,500));
  }
 }
 return out.slice(0,12);
}
function rows(items,t){const seen=new Set(),out=[];for(const item of items)for(const match of item?.structured?.matches??[]){const code=String(match.competitionCode||item.structured.competition?.code||'').toLowerCase();if(code!=='nrfa_league_one')continue;const p=[teamKey(match.homeTeam),teamKey(match.awayTeam)];if(!t.teams.every(x=>p.includes(x)))continue;const key=String(item.rawUpdateId)+'|'+JSON.stringify(match);if(seen.has(key))continue;seen.add(key);out.push({item,match})}return out}
const dataSource=readFileSync('data.js','utf8'),scorerHistory=historicalScorerIndex(dataSource);
const stage1Source=execFileSync('git',['show','f8177bb2725ae02ce1df21e6790bb54c589ea69a:automation/scorer-approval/league-scorer-evidence.mjs'],{encoding:'utf8',maxBuffer:2*1024*1024});
const stage1=await import('data:text/javascript;base64,'+Buffer.from(stage1Source).toString('base64'));
const stage2Source=execFileSync('git',['show','885b6bae8b2eba3fd85a148935b6d7d4eeebeee4:automation/scorer-approval/league-scorer-evidence.mjs'],{encoding:'utf8',maxBuffer:2*1024*1024});
const stage2=await import('data:text/javascript;base64,'+Buffer.from(stage2Source).toString('base64'));
const stage2History=stage2.historicalScorerIndex(dataSource);
const stage3Source=execFileSync('git',['show','bd3fabf5630dd5b3ac5cb6c1bfaf8052651d63d3:automation/scorer-approval/league-scorer-evidence.mjs'],{encoding:'utf8',maxBuffer:2*1024*1024});
const stage3=await import('data:text/javascript;base64,'+Buffer.from(stage3Source).toString('base64'));
const stage3History=stage3.historicalScorerIndex(dataSource);
const stage4Source=execFileSync('git',['show','a810fe6e958239223f43eabf3f62700577de7dc1:automation/scorer-approval/league-scorer-evidence.mjs'],{encoding:'utf8',maxBuffer:2*1024*1024});
const stage4=await import('data:text/javascript;base64,'+Buffer.from(stage4Source).toString('base64'));
const stage4History=stage4.historicalScorerIndex(dataSource);
const reports=[];
for(const t of pairs){
 const observed=rows(all,t),byFixture=groupLeagueSnapshots(observed);
 const matches=[...byFixture.values()].filter(g=>g.some(s=>{const m=s.match,reverse=teamKey(m.homeTeam)!==t.teams[0];return Number(reverse?m.awayScore:m.homeScore)===t.score[0]&&Number(reverse?m.homeScore:m.awayScore)===t.score[1]&&legacy.FINISHED_STATUS.test(m.status??'')}));
 const groups=matches.map(g=>{const p=buildLeagueProposal(g,scorerHistory),firstIds=new Set(first.map(i=>String(i.rawUpdateId))),firstRows=g.filter(s=>firstIds.has(String(s.item.rawUpdateId)));return {fixtureKey:fixtureGroupKey(g[0].item,g[0].match),legacyFirstPage:oldReplay(firstRows),legacyAllPages:oldReplay(g),newProposal:compact(p),observations:g.map(({item,match})=>({sourceId:item.rawUpdateId,sourceTimestamp:item.sourceTimestamp,score:[match.homeScore,match.awayScore],home:match.homeTeam,away:match.awayTeam,status:match.status,originalTargetLines:scopedText(item.latestObservation?.text,t.teams),koreanTargetLines:scopedText(item.korean?.text,t.key==='chihame_raiply'?['치하메','라이플리']:['음벨와','루비리']),events:(match.events??[]).filter(e=>/^(goal|penalt|own)/i.test(String(e.type??''))||e.players?.some(p=>/scorer/i.test(p.role??''))).map(e=>({team:e.team,side:e._side,minute:e.minuteText??e.minute,type:e.type,outcome:e.outcome,players:(e.players??[]).map(p=>({name:p.name,nameKo:p.nameKo,role:p.role,count:p.count,team:p.team}))}))}))}});
 reports.push({target:t.key,status:groups.length?'target_observed':'target_not_observed',observedRows:observed.length,groups,allTargetObservations:observed.map(({item,match})=>({sourceId:item.rawUpdateId,sourceTimestamp:item.sourceTimestamp,dateText:match.dateText??null,fixtureId:match.matchId??match.match_id??match.fixtureId??match.id??null,score:[match.homeScore,match.awayScore],home:match.homeTeam,away:match.awayTeam,status:match.status,matchIndex:match.index??null,sourceText:scopedText(item.latestObservation?.text,t.teams),koreanText:scopedText(item.korean?.text,t.key==='chihame_raiply'?['치하메','라이플리']:['음벨와','루비리']),events:(match.events??[]).filter(e=>/^(goal|penalt|own)/i.test(String(e.type??''))||e.players?.some(p=>/scorer/i.test(p.role??''))).map(e=>({team:e.team,side:e._side,minute:e.minuteText??e.minute,type:e.type,outcome:e.outcome??e.result??e.status??null,beneficiaryTeam:e.beneficiaryTeam??e.scoringTeam??null,players:(e.players??[]).map(p=>({name:p.name,role:p.role,count:p.count,team:p.team??p.teamName??p.club??null,ownGoal:p.ownGoal??p.isOwnGoal??null}))}))}))});
}
const historical=[...groupLeagueSnapshots(sourceRows(all)).values()].map(g=>{const p=buildLeagueProposal(g,scorerHistory);if(!p)return null;const old=oldReplay(g),baseline=old.find(x=>teamKey(x.home)===teamKey(p.home)&&teamKey(x.away)===teamKey(p.away)&&x.score[0]===p.homeScore&&x.score[1]===p.awayScore);const previous=baseline?{...baseline,homeScore:baseline.score[0],awayScore:baseline.score[1],matchDate:p.matchDate}:null;const alternative=previous?alternateAnalysis(g,previous,scorerHistory):null;const discrepancy=q=>Math.abs(q.goals.filter(x=>x.side==='home').reduce((n,x)=>n+x.count,0)-q.score[0])+Math.abs(q.goals.filter(x=>x.side==='away').reduce((n,x)=>n+x.count,0)-q.score[1]);const prior=stage1.buildLeagueProposal(g),priorAlternative=previous?stage1.alternateAnalysis(g,previous):null,p2=stage2.buildLeagueProposal(g,stage2History),a2=previous?stage2.alternateAnalysis(g,previous,stage2History):null,currentReject=alternateAnalysis(g,p,scorerHistory);return {fixture:p.matchKey,stage2Discrepancy:discrepancy({goals:p2.goals,score:[p2.homeScore,p2.awayScore]}),stage2Verified:stage2.approvalAllowed(p2),stage2Alternative:!!a2,currentReject:currentReject?compact(currentReject):null,stage1Discrepancy:prior?discrepancy({goals:prior.goals,score:[prior.homeScore,prior.awayScore]}):null,stage1Alternative:!!priorAlternative,oldDiscrepancy:baseline?discrepancy(baseline):null,newDiscrepancy:discrepancy({goals:p.goals,score:[p.homeScore,p.awayScore]}),verified:approvalAllowed(p),reanalysis:alternative?{...compact(alternative),reanalysisMethod:alternative.reanalysisMethod,reanalysisSourceIds:alternative.reanalysisSourceIds??[],scoreDiscrepancy:discrepancy({goals:alternative.goals,score:[alternative.homeScore,alternative.awayScore]})}:null}}).filter(Boolean);
const ast=parse(dataSource,{ecmaVersion:'latest',sourceType:'module'});
const decls=new Map(ast.body.filter(n=>n.type==='VariableDeclaration').flatMap(n=>n.declarations).filter(n=>n.id.type==='Identifier').map(n=>[n.id.name,n.init]));
function literal(n){if(!n)return null;if(n.type==='Literal')return n.value;if(n.type==='ArrayExpression')return n.elements.map(literal);if(n.type==='ObjectExpression')return Object.fromEntries(n.properties.filter(p=>p.type==='Property'&&!p.computed).map(p=>[p.key.name??p.key.value,literal(p.value)]));return null}
const records=literal(decls.get('roundsData'))??{},scheduled=literal(decls.get('scheduledRounds'))??{},details=literal(decls.get('matchDetails'))??{};
const person=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function referenceList(text,score){
 if(typeof text!=='string')return null;
 if(/^(없음|none|-)$/i.test(text.trim()))return score===0?[]:null;
 const list=text.split(',').map(x=>x.trim()).filter(Boolean).map(x=>{
  const n=x.match(/\((\d+)\s*골\)/),og=/자책골|\bOG\b/i.test(x);
  const name=x.replace(/\([^)]*\)/g,'').trim();return {name,count:n?Number(n[1]):1,ownGoal:og};
 });
 return list.every(g=>person(g.name))&&list.reduce((n,g)=>n+g.count,0)===score?list:null;
}
function findReference(p){
 const candidates=[];
 for(const [kind,rounds] of [['completed',records],['scheduled',scheduled]])for(const [round,fixtures] of Object.entries(rounds))for(const f of Array.isArray(fixtures)?fixtures:[]){
  const forward=teamKey(f.homeEn)===teamKey(p.home)&&teamKey(f.awayEn)===teamKey(p.away),reverse=teamKey(f.homeEn)===teamKey(p.away)&&teamKey(f.awayEn)===teamKey(p.home);
  if(!(forward||reverse)||f.kickoffDate!==p.matchDate||f.homeScore!==(forward?p.homeScore:p.awayScore)||f.awayScore!==(forward?p.awayScore:p.homeScore))continue;
  let h=f.scorersHome,b=f.scorersAway;
  if(kind==='completed'){
   const matching=(details[round]??[]).filter(d=>{
    const x=String(d.match??'').match(/^(.+?)\s+(\d+)\s*:\s*(.+?)\s+(\d+)$/);
    return x&&String(f.homeKo??'').startsWith(x[1].trim())&&String(f.awayKo??'').startsWith(x[3].trim())&&Number(x[2])===f.homeScore&&Number(x[4])===f.awayScore;
   });
   if(matching.length!==1)continue;h=matching[0].scorersHome;b=matching[0].scorersAway;
  }
  const hl=referenceList(h,f.homeScore),al=referenceList(b,f.awayScore);if(!hl||!al)continue;
  candidates.push([...hl.map(g=>({...g,side:forward?'home':'away'})),...al.map(g=>({...g,side:forward?'away':'home'}))]);
 }
 return candidates.length===1?candidates[0]:null;
}
function exactSignature(goals,canonical=person){const map=new Map();for(const g of goals??[]){const k=g.side+'|'+canonical(g.name)+'|'+Boolean(g.ownGoal);map.set(k,(map.get(k)??0)+g.count)}return JSON.stringify([...map].sort())}
const refs=[];
for(const g of groupLeagueSnapshots(sourceRows(all)).values()){
 const p=buildLeagueProposal(g,scorerHistory);if(!p)continue;const reference=findReference(p);if(!reference)continue;
 const before=oldReplay(g).find(x=>teamKey(x.home)===teamKey(p.home)&&teamKey(x.away)===teamKey(p.away)&&x.score[0]===p.homeScore&&x.score[1]===p.awayScore);
 const prior=stage1.buildLeagueProposal(g),alt=before?alternateAnalysis(g,{...before,homeScore:before.score[0],awayScore:before.score[1],matchDate:p.matchDate},scorerHistory):null;const p2=stage2.buildLeagueProposal(g,stage2History);refs.push({fixture:p.matchKey,stage2Exact:exactSignature(p2.goals)===exactSignature(reference),stage2AliasExact:exactSignature(p2.goals,scorerHistory.canonical)===exactSignature(reference,scorerHistory.canonical),stage2VerifiedExact:stage2.approvalAllowed(p2)&&exactSignature(p2.goals,scorerHistory.canonical)===exactSignature(reference,scorerHistory.canonical),stage1Exact:exactSignature(prior?.goals)===exactSignature(reference),stage1AliasExact:exactSignature(prior?.goals,scorerHistory.canonical)===exactSignature(reference,scorerHistory.canonical),newAliasExact:exactSignature(p.goals,scorerHistory.canonical)===exactSignature(reference,scorerHistory.canonical),baselineAliasExact:before?exactSignature(before.goals,scorerHistory.canonical)===exactSignature(reference,scorerHistory.canonical):null,reanalysisExact:alt?exactSignature(alt.goals,scorerHistory.canonical)===exactSignature(reference,scorerHistory.canonical):null,baselineComparable:!!before,baselineExact:before?exactSignature(before.goals)===exactSignature(reference):null,newExact:exactSignature(p.goals)===exactSignature(reference),newVerified:approvalAllowed(p),oldVerifiedByLegacyWarnings:before?!before.needsReview:null,oldExactAndUnwarned:before?exactSignature(before.goals)===exactSignature(reference)&&!before.needsReview:null});
}
const recordedReference={stage2Exact:refs.filter(x=>x.stage2Exact).length,stage2AliasExact:refs.filter(x=>x.stage2AliasExact).length,stage2VerifiedAliasExact:refs.filter(x=>x.stage2VerifiedExact).length,newVerifiedAliasExact:refs.filter(x=>x.newAliasExact&&x.newVerified).length,priorAffiliationRows:scorerHistory.records.length,stage1Exact:refs.filter(x=>x.stage1Exact).length,stage1AliasExact:refs.filter(x=>x.stage1AliasExact).length,newAliasExact:refs.filter(x=>x.newAliasExact).length,baselineAliasExact:refs.filter(x=>x.baselineAliasExact).length,reanalysisExact:refs.filter(x=>x.reanalysisExact===true).length,source:'repository data.js, not independently verified official truth',matched:refs.length,baselineComparable:refs.filter(x=>x.baselineComparable).length,baselineExact:refs.filter(x=>x.baselineExact===true).length,newExact:refs.filter(x=>x.newExact).length,newVerifiedExact:refs.filter(x=>x.newExact&&x.newVerified).length,baselineUnwarnedExact:refs.filter(x=>x.oldExactAndUnwarned===true).length,rows:refs};
const phase4=[];
for(const g of groupLeagueSnapshots(sourceRows(all)).values()){
 const p=stage4.buildLeagueProposal(g,stage4History),p3=stage3.buildLeagueProposal(g,stage3History);if(!p||!p3)continue;
 const h=historical.find(x=>x.fixture===p.matchKey),reference=findReference(p);
 const f=[...Object.values(records),...Object.values(scheduled)].flat().filter(x=>x?.forfeit===true&&x.kickoffDate===p.matchDate&&((teamKey(x.homeEn)===teamKey(p.home)&&teamKey(x.awayEn)===teamKey(p.away)&&x.homeScore===p.homeScore&&x.awayScore===p.awayScore)||(teamKey(x.homeEn)===teamKey(p.away)&&teamKey(x.awayEn)===teamKey(p.home)&&x.homeScore===p.awayScore&&x.awayScore===p.homeScore)));
 const classification=f.length?(p.hasGoalEvidence||p.goals.length?'recorded_forfeit_scorer_conflict':'recorded_forfeit_no_scorers'):'scored_or_unconfirmed';
 const err=x=>Math.abs(x.goals.filter(g=>g.side==='home').reduce((n,g)=>n+g.count,0)-x.homeScore)+Math.abs(x.goals.filter(g=>g.side==='away').reduce((n,g)=>n+g.count,0)-x.awayScore);
 const alt3=stage3.alternateAnalysis(g,p3,stage3History),alt4=stage4.alternateAnalysis(g,p,stage4History);
 const baseline=oldReplay(g).find(x=>teamKey(x.home)===teamKey(p.home)&&teamKey(x.away)===teamKey(p.away)&&x.score[0]===p.homeScore&&x.score[1]===p.awayScore);
 const old=baseline?{...baseline,homeScore:baseline.score[0],awayScore:baseline.score[1],matchDate:p.matchDate}:null;
 const oldAlt3=old?stage3.alternateAnalysis(g,old,stage3History):null,oldAlt4=old?stage4.alternateAnalysis(g,old,stage4History):null;
 const matches=x=>reference&&x?exactSignature(x.goals,scorerHistory.canonical)===exactSignature(reference,scorerHistory.canonical):null;
 phase4.push({fixture:p.matchKey,classification,mainDiscrepancy:h?.oldDiscrepancy??null,stage3Discrepancy:err(p3),stage4Discrepancy:err(p),stage3Verified:stage3.approvalAllowed(p3),stage4Verified:stage4.approvalAllowed(p),stage3Reference:matches(p3),stage4Reference:matches(p),stage3RejectCandidate:!!alt3,stage4RejectCandidate:!!alt4,stage3RejectExact:matches(alt3),stage4RejectExact:matches(alt4),oldReject3:!!oldAlt3,oldReject4:!!oldAlt4,oldReject3Exact:matches(oldAlt3),oldReject4Exact:matches(oldAlt4),oldReject4Goals:oldAlt4?.goals??null,ownGoalTimeline:p.ownGoalTimeline??[],goals:p.goals,warnings:p.evidenceWarnings});
}
const eligible=phase4.filter(x=>x.classification==='scored_or_unconfirmed');
const phase4Summary={total:phase4.length,recordedForfeitsNoScorers:phase4.filter(x=>x.classification==='recorded_forfeit_no_scorers').length,recordedForfeitScorerConflicts:phase4.filter(x=>x.classification==='recorded_forfeit_scorer_conflict').length,eligible:eligible.length,mainEligibleComplete:eligible.filter(x=>x.mainDiscrepancy===0).length,stage3EligibleComplete:eligible.filter(x=>x.stage3Discrepancy===0).length,stage4EligibleComplete:eligible.filter(x=>x.stage4Discrepancy===0).length,stage3EligibleVerified:eligible.filter(x=>x.stage3Verified).length,stage4EligibleVerified:eligible.filter(x=>x.stage4Verified).length,stage3AllComplete:phase4.filter(x=>x.stage3Discrepancy===0).length,stage4AllComplete:phase4.filter(x=>x.stage4Discrepancy===0).length,stage3AllVerified:phase4.filter(x=>x.stage3Verified).length,stage4AllVerified:phase4.filter(x=>x.stage4Verified).length,regressedScore:phase4.filter(x=>x.stage4Discrepancy>x.stage3Discrepancy).length,regressedVerified:phase4.filter(x=>x.stage3Verified&&!x.stage4Verified).length,regressedReference:phase4.filter(x=>x.stage3Reference===true&&x.stage4Reference!==true).length,stage3CurrentRejectCandidates:eligible.filter(x=>x.stage3RejectCandidate).length,stage4CurrentRejectCandidates:eligible.filter(x=>x.stage4RejectCandidate).length,stage3LegacyRejectCandidates:eligible.filter(x=>x.oldReject3).length,stage4LegacyRejectCandidates:eligible.filter(x=>x.oldReject4).length,stage3LegacyRejectExact:eligible.filter(x=>x.oldReject3Exact===true).length,stage4LegacyRejectExact:eligible.filter(x=>x.oldReject4Exact===true).length,officialTruthVerified:false};
const stage5Source=execFileSync('git',['show','2174f508dd9584522860bc156e92a8da9ba8c04d:automation/scorer-approval/league-scorer-evidence.mjs'],{encoding:'utf8',maxBuffer:2*1024*1024});
const stage5=await import('data:text/javascript;base64,'+Buffer.from(stage5Source).toString('base64'));
const stage5History=stage5.historicalScorerIndex(dataSource);
const phase5=[],phase6=[];
for(const g of groupLeagueSnapshots(sourceRows(all)).values()){
 const p=stage5.buildLeagueProposal(g,stage5History),p4=stage4.buildLeagueProposal(g,stage4History),p6=buildLeagueProposal(g,scorerHistory);if(!p||!p4||!p6)continue;
 const prev=phase4.find(x=>x.fixture===p.matchKey),reference=findReference(p);
 const userConfirmedNormal=p.matchKey==='league:euthini veterans|vision s academy|2026-11-28'&&p.homeScore+p.awayScore===3&&Math.min(p.homeScore,p.awayScore)===0;
 const classification=userConfirmedNormal?'user_confirmed_normal':prev.classification;
 const err=x=>Math.abs(x.goals.filter(g=>g.side==='home').reduce((n,g)=>n+g.count,0)-x.homeScore)+Math.abs(x.goals.filter(g=>g.side==='away').reduce((n,g)=>n+g.count,0)-x.awayScore);
 const baseline=oldReplay(g).find(x=>teamKey(x.home)===teamKey(p.home)&&teamKey(x.away)===teamKey(p.away)&&x.score[0]===p.homeScore&&x.score[1]===p.awayScore);
 const old=baseline?{...baseline,homeScore:baseline.score[0],awayScore:baseline.score[1],matchDate:p.matchDate}:null;
 const alt4=stage4.alternateAnalysis(g,p4,stage4History),alt5=stage5.alternateAnalysis(g,p,stage5History),oldAlt4=old?stage4.alternateAnalysis(g,old,stage4History):null,oldAlt5=old?stage5.alternateAnalysis(g,old,stage5History):null;
 const match=x=>reference&&x?exactSignature(x.goals,scorerHistory.canonical)===exactSignature(reference,scorerHistory.canonical):null;
 phase5.push({fixture:p.matchKey,classification,userConfirmedNormal,mainDiscrepancy:prev.mainDiscrepancy,stage4Discrepancy:err(p4),stage5Discrepancy:err(p),stage4Verified:stage4.approvalAllowed(p4),stage5Verified:stage5.approvalAllowed(p),stage4Reference:match(p4),stage5Reference:match(p),stage4Reject:!!alt4,stage5Reject:!!alt5,oldReject4:!!oldAlt4,oldReject5:!!oldAlt5,oldReject4Exact:match(oldAlt4),oldReject5Exact:match(oldAlt5),authority:p.finalResultAuthority,earlierDisagrees:p.earlierEvidenceDisagrees,source:p.scorerSource,goals:p.goals,warnings:p.evidenceWarnings,observations:g.map(s=>({id:s.item.rawUpdateId,postType:s.item.postType??s.item.structured?.postType??null,status:s.match.status,authority:finalResultAuthority(s)}))});
 const actualForfeitScore=p.homeScore===3&&p.awayScore===0||p.homeScore===0&&p.awayScore===3;
 const omit=classification==='recorded_forfeit_no_scorers'&&actualForfeitScore;
 const nextOnReject=alternateAnalysis(g,p,scorerHistory);
 const withoutRemainder=p.goals.filter(goal=>!goal.inferredSide);
 const comparableBefore={...p,goals:withoutRemainder};
 phase6.push({fixture:p.matchKey,score:[p.homeScore,p.awayScore],omittedForfeit:omit,
  before:{scoreComplete:err(p)===0,verified:stage5.approvalAllowed(p),referenceExact:match(p),rejectCandidate:alt5?.reanalysisMethod??null},
  beforeWithoutRemainder:{scoreComplete:err(comparableBefore)===0,verified:stage5.approvalAllowed(p),referenceExact:match(comparableBefore)},
  after:{scoreComplete:err(p6)===0,verified:approvalAllowed(p6),referenceExact:match(p6),rejectCandidate:nextOnReject?.reanalysisMethod??null},
  warnings:p6.evidenceWarnings,unresolvedScorers:p6.unresolvedScorers??[]});
}
const eligible5=phase5.filter(x=>['scored_or_unconfirmed','user_confirmed_normal'].includes(x.classification));
const phase5Summary={total:phase5.length,eligible:eligible5.length,recordedForfeitsNoScorers:phase5.filter(x=>x.classification==='recorded_forfeit_no_scorers').length,userConfirmedNormal:phase5.filter(x=>x.userConfirmedNormal).length,mainComplete:eligible5.filter(x=>x.mainDiscrepancy===0).length,stage4Complete:eligible5.filter(x=>x.stage4Discrepancy===0).length,stage5Complete:eligible5.filter(x=>x.stage5Discrepancy===0).length,stage4Verified:eligible5.filter(x=>x.stage4Verified).length,stage5Verified:eligible5.filter(x=>x.stage5Verified).length,stage4VerifiedReference:eligible5.filter(x=>x.stage4Verified&&x.stage4Reference===true).length,stage5VerifiedReference:eligible5.filter(x=>x.stage5Verified&&x.stage5Reference===true).length,regressedScore:phase5.filter(x=>x.stage5Discrepancy>x.stage4Discrepancy).length,regressedReference:phase5.filter(x=>x.stage4Reference===true&&x.stage5Reference!==true).length,regressedVerified:phase5.filter(x=>x.stage4Verified&&!x.stage5Verified).length,authority:eligible5.filter(x=>x.authority).length,stage4Reject:eligible5.filter(x=>x.stage4Reject).length,stage5Reject:eligible5.filter(x=>x.stage5Reject).length,oldReject4:eligible5.filter(x=>x.oldReject4).length,oldReject5:eligible5.filter(x=>x.oldReject5).length,oldReject4Exact:eligible5.filter(x=>x.oldReject4Exact===true).length,oldReject5Exact:eligible5.filter(x=>x.oldReject5Exact===true).length,officialTruthVerified:false};
const eligible6=phase6.filter(row=>!row.omittedForfeit);
const counts=key=>({scoreComplete:eligible6.filter(row=>row[key].scoreComplete).length,verified:eligible6.filter(row=>row[key].verified).length,
 referenceExact:eligible6.filter(row=>row[key].referenceExact===true).length,referenceComparable:eligible6.filter(row=>row[key].referenceExact!==null).length});
const phase6Summary={beforeCommit:'2174f508dd9584522860bc156e92a8da9ba8c04d',eligible:eligible6.length,omittedForfeits:phase6.length-eligible6.length,
 before:counts('before'),beforeWithoutRemainder:counts('beforeWithoutRemainder'),after:counts('after'),referenceSource:'repository data.js (reference only)',officialTruthVerified:false};
const storedFixtures=recordedLeagueResults(dataSource);
const recordedCorrections=[];
for(const g of groupLeagueSnapshots(sourceRows(all)).values()){
 const p=buildLeagueProposal(g,scorerHistory);
 if(!p)continue;
 const fixtures=storedFixtures.filter(f=>fixtureIdentity({home:f.home,away:f.away,matchDate:f.date})===fixtureIdentity(p));
 if(fixtures.length!==1)continue;
 const change=recordedLeagueCorrection(p,fixtures[0],scorerHistory);
 if(change)recordedCorrections.push({fixture:p.matchKey,before:change.recordedResult,after:compact(change)});
}
const report={recordedCorrections,phase6Summary,phase6,phase5Summary,phase5,phase4Summary,phase4,recordedReference,historical,historySummary:{fixtures:historical.length,comparable:historical.filter(x=>x.oldDiscrepancy!==null).length,oldScoreMismatches:historical.filter(x=>x.oldDiscrepancy>0).length,stage1ScoreMismatches:historical.filter(x=>x.stage1Discrepancy>0).length,stage1Alternatives:historical.filter(x=>x.stage1Alternative).length,stage2ScoreMismatches:historical.filter(x=>x.stage2Discrepancy>0).length,stage2Verified:historical.filter(x=>x.stage2Verified).length,stage2Alternatives:historical.filter(x=>x.stage2Alternative).length,currentRejectAlternatives:historical.filter(x=>x.currentReject).length,regressedScore:historical.filter(x=>x.newDiscrepancy>x.stage2Discrepancy).length,newScoreMismatches:historical.filter(x=>x.newDiscrepancy>0).length,verified:historical.filter(x=>x.verified).length,improvedAlternatives:historical.filter(x=>x.reanalysis).length,officialTruthVerified:false},event:'league_scorer_live_audit',mode:'read_only',pages:c.pages.length,requests:c.attempts,stop:c.stop,reports,officialTruthVerified:false,productionWrites:false,notifications:false};
console.log(JSON.stringify(report));

const diagnostics=[...groupLeagueSnapshots(sourceRows(all)).values()].map(g=>{
 const p=buildLeagueProposal(g,scorerHistory);if(!p)return null;
 return {fixture:p.matchKey,score:[p.homeScore,p.awayScore],home:p.home,away:p.away,old:oldReplay(g),current:compact(p),reference:findReference(p),observations:g.map(({item,match,undatedCorroboration})=>({id:item.rawUpdateId,ts:item.sourceTimestamp,date:match.dateText,status:match.status,score:[match.homeScore,match.awayScore],home:match.homeTeam,away:match.awayTeam,linked:!!undatedCorroboration,raw:scopedText(item.latestObservation?.text,[teamKey(match.homeTeam),teamKey(match.awayTeam)]),events:match.events??[]}))};
}).filter(Boolean);
for(const row of diagnostics)console.log(JSON.stringify({event:'fixture_diagnostic',...row}));

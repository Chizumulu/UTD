// 3-E: deterministic preview ledger. This module never publishes to Pages or a Worker.
import {fingerprint,diff,youtubeId,fixtureKickoff,importance,correctionAffectsCompetition} from './engine.mjs';
import {reviewedMatchEvents,missingClubEvents} from './match-backfill.mjs';
import {renderArticle} from './article.mjs';
import {validTransferFact} from './transfer-facts.mjs';
import {leagueEditorial} from './editorial-context.mjs';
import {planArchiveRevisions} from './editorial-archive.mjs';
import {playerNameLocalizer,localizeArticleNames} from './player-names.mjs';
import {isRoundup,scheduleRoundups} from './schedule-roundup.mjs';
import {isWeeklyReport,weeklyReports} from './weekly-report.mjs';
import {isMonthlyReport,monthlyReports} from './monthly-report.mjs';
import {analysisCandidates,renderAnalysis,nextClubFixture,revisedFormTeams,leagueCorrectionChangesRank} from './analysis.mjs';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const clone=v=>JSON.parse(JSON.stringify(v));
const eq=(a,b)=>fingerprint(a)===fingerprint(b);
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const validId=v=>typeof v==='string'&&v.length<=300&&/^(league:|faCup2627:|mmbelwaCup:|video:|transfer:|analysis:league:)/.test(v)&&!/[<>\x00-\x1f]/.test(v);
const legacy=v=>/^faCup2627:pair-[a-f0-9]{24}$/.test(v||'');
const analysisId=id=>id.startsWith('analysis:league:');
const byId=(a,b)=>cmp(a.id,b.id);
const factMap=s=>new Map(s.facts.map(f=>[f.id,f]));
const scope=f=>f.competition+'|'+f.round;
const publicContent=a=>({ko:a.ko,en:a.en,figures:a.figures,links:a.links,eventDate:a.eventDate,videoUploadedAt:a.videoUploadedAt});
const DAY=86400000;
export const TTL_MS=Object.freeze({high:7*DAY,medium:3*DAY,low:DAY});
export function emptyLedger(){return {version:1,revision:0,updatedAt:null,snapshot:null,articles:[],aliases:[],review:[]};}
export function assertLedger(s){
 if(s?.version!==1||!Number.isSafeInteger(s.revision)||s.revision<0||!Array.isArray(s.articles)||!Array.isArray(s.aliases)||!Array.isArray(s.review)||(s.revision>0&&!utc(s.updatedAt)))throw Error('Invalid ledger');
 const ids=new Set(),sources=new Set();
 for(const e of s.articles){
  if(!validId(e.id)||ids.has(e.id)||!validId(e.sourceFactId)||sources.has(e.sourceFactId)||!utc(e.publishedAt)||!utc(e.updatedAt)||!utc(e.visibleSince)||e.publishedAt>e.updatedAt||e.visibleSince<e.publishedAt||e.visibleSince>e.updatedAt||e.updatedAt>s.updatedAt||!['active','archived','held','withdrawn'].includes(e.status)||!Array.isArray(e.history)||!Array.isArray(e.phases)||e.article?.id!==e.id)throw Error('Invalid article ledger entry');
  ids.add(e.id);sources.add(e.sourceFactId);
 }
 const aliasSources=new Set();
 for(const a of s.aliases){if(!validId(a.source)||!validId(a.articleId)||aliasSources.has(a.source)||!ids.has(a.articleId))throw Error('Invalid alias');aliasSources.add(a.source);}
 return s;
}
function review(s,id,reason){
 if(!s.review.some(x=>x.id===id&&x.reason===reason))s.review.push({id,reason});
}
function hold(s,e,reason,now,status='held'){
 if(!e)return;
 if(e.status===status&&e.reason===reason)return;
 e.history.push({at:now,action:status,reason,article:e.article,sourceFact:e.sourceFact});
 e.status=status;e.reason=reason;e.updatedAt=now;
}
function putRaw(s,entry,article,now,phase,{milestone=false}={}){
 if(!validId(article.id)||!validId(article.sourceFactId)||!TTL_MS[article.importance])throw Error('Invalid article candidate');
 if(!entry){
  entry={id:article.id,sourceFactId:article.sourceFactId,status:'active',reason:null,publishedAt:now,updatedAt:now,visibleSince:now,phases:[phase],article,history:[]};
  s.articles.push(entry);return;
 }
 const next={...article,id:entry.id};
 const changed=!eq(publicContent(next),publicContent(entry.article))||entry.status!=='active';
 const refresh=milestone&&(analysisId(entry.id)||!entry.phases.includes(phase));
 if(changed){
  entry.history.push({at:now,action:'revision',article:entry.article,sourceFact:entry.sourceFact,status:entry.status});
  entry.updatedAt=now;
 }
 // A new result after an old fixture notice or a first registered highlight can surface.
 // Routine edits and correction/withdrawal never reset exposure age.
 if(changed&&refresh)entry.visibleSince=now;
 if(!entry.phases.includes(phase))entry.phases.push(phase);
 entry.article=next;entry.sourceFactId=article.sourceFactId;entry.status='active';entry.reason=null;
}
function resultPhase(event){
 const f=event.fact;
 if(f.kind==='video')return f.registered?'highlight':'video';
 if(f.result)return 'result';
 return event.type;
}
function findEntry(s,source){return s.articles.find(x=>x.sourceFactId===source||x.id===source)||s.articles.find(x=>x.id===s.aliases.find(a=>a.source===source)?.articleId);}
function validateSnapshot(next){
 if(!utc(next?.observedAt)||!utc(next?.cutoff)||next.cutoff>next.observedAt||next.version!==1||!Array.isArray(next.facts)||!Array.isArray(next.issues))throw Error('Invalid snapshot');
 const ids=new Set();
 for(const f of next.facts){if(!validId(f.id)||ids.has(f.id))throw Error('Duplicate or invalid fact ID');ids.add(f.id);
  if(f.kind==='video'&&(f.id!=='video:'+f.videoId||youtubeId(f.url)!==f.videoId))throw Error('Invalid video fact');
  if(f.kind==='transfer'&&!validTransferFact(f))throw Error('Invalid transfer fact');
 }
}
// Migration deliberately requires explicit reviewed mapping; never matches by fuzzy club name,
// score, dates, or list position. Old URLs remain permanent. Same round and competition
// required; team corrections need exact operator acknowledgement of both original/new IDs.
function migrations(s,oldMap,newMap,approved,now){
 const targets=new Set();
 for(const a of approved){
  const old=oldMap.get(a?.from)||s.articles.find(x=>x.sourceFactId===a?.from)?.sourceFact;
  const next=newMap.get(a?.to),entry=findEntry(s,a?.from);
  if(!legacy(a?.from)||!validId(a?.to)||a.from===a.to||!old||!next||newMap.has(a.from)||!entry||scope(old)!==scope(next)||targets.has(a.to)||findEntry(s,a.to)||typeof a.reason!=='string'||!a.reason.trim())throw Error('Unapproved or ambiguous legacy migration');
  targets.add(a.to);s.aliases.push({source:a.to,articleId:entry.id,from:a.from,reason:a.reason,at:now});
  entry.sourceFactId=a.to;entry.sourceFact=clone(next);
 }
 return targets;
}
// acceptedAt is the local preview-ledger commit time, NOT evidence of public Pages availability.
// The caller must assert a complete accepted source; a failed/partial read cannot withdraw anything.
// Freeze the editorial model at the result article's first publication. Existing
// articles are reprioritized once on migration without inventing past probabilities.
// A genuine result/team correction establishes a new evidence epoch.
const promotionResultKey=f=>f?.competition==='league'&&f.result?fingerprint([f.id,f.home,f.away,f.result]):null;
function lockPromotion(entry,f,snapshot,{historical=false}={}){
 const key=promotionResultKey(f),score=snapshot?.promotion?.scores?.[f?.id];
 if(!key||!Number.isFinite(score)||entry.promotionLock?.key===key)return;
 entry.promotionLock={key,score,impact:historical?null:clone(snapshot.promotion.impacts?.[f.id]??null)};
}
function promotionContext(snapshot,entry,f){
 const lock=entry?.promotionLock;
 if(!lock||lock.key!==promotionResultKey(f))return snapshot;
 return {...snapshot,promotion:{...snapshot.promotion,scores:{...snapshot.promotion?.scores,[f.id]:lock.score},impacts:{...snapshot.promotion?.impacts,[f.id]:lock.impact}}};
}
export function reconcile(state,next,{acceptedAt,teams=[],sourceComplete=false,approvedAliases=[],confirmedWithdrawals=[],reviewedMatches=[],recoverMissingClub=false,editorialReports=false,playerNames=null}={}){
 assertLedger(state);validateSnapshot(next);
 if(sourceComplete!==true)throw Error('Complete source confirmation required');
 if(!utc(acceptedAt)||acceptedAt<next.observedAt||(state.updatedAt&&acceptedAt<state.updatedAt))throw Error('Invalid or stale acceptedAt');
 if(state.snapshot&&(next.cutoff!==state.snapshot.cutoff||next.observedAt<state.snapshot.observedAt))throw Error('Stale snapshot');
 if(state.snapshot&&next.observedAt===state.snapshot.observedAt&&!eq(next,state.snapshot))throw Error('Conflicting observation at same time');
 const s=clone(state),prior=state.snapshot;
 const translate=playerNames?playerNameLocalizer(playerNames.directory,playerNames.aliases,playerNames.squad):null;
 const put=(s,e,a,...args)=>{
  const localized=translate?localizeArticleNames(a,translate):a;
  const conflict=localized.eventDate&&s.articles.some(other=>other.id!==e?.id&&other.id!==localized.id&&
   ['active','archived'].includes(other.status)&&
   ['ko','en'].some(lang=>other.article[lang].title===localized[lang].title));
  if(!conflict)return putRaw(s,e,localized,...args);
  const suffix=' ('+localized.eventDate+')';
  const copy={...localized};
  for(const lang of ['ko','en'])copy[lang]={...localized[lang],title:localized[lang].title+suffix};
  return putRaw(s,e,copy,...args);
 };
 if(!prior){if(reviewedMatches.length||approvedAliases.length||confirmedWithdrawals.length)throw Error('Baseline cannot migrate or withdraw');s.snapshot=clone(next);s.revision++;s.updatedAt=acceptedAt;return assertLedger(s);}
 const oldMap=factMap(prior),newMap=factMap(next);
 const league=leagueEditorial(next,teams);
 const priorLeague=leagueEditorial(prior,teams);
 const writing={...next,leagueEditorial:league,priorLeague};
 const confirmed=new Set(confirmedWithdrawals);
 // Explicit confirmation is only valid for a missing or no-longer-completed fact.
 for(const id of confirmed){const old=oldMap.get(id)||findEntry(s,id)?.sourceFact,cur=newMap.get(id);if(!old||old.kind!=='match'||(cur?.resolved&&cur.result))throw Error('Invalid withdrawal confirmation');}
 const migrated=migrations(s,oldMap,newMap,approvedAliases,acceptedAt);
 const changedLeague=prior.facts.some(f=>f.competition==='league'&&f.kind==='match'&&f.result&&(!newMap.has(f.id)||!eq([f.home,f.away,f.result],[newMap.get(f.id).home,newMap.get(f.id).away,newMap.get(f.id).result])));
 const addedLeague=next.facts.some(f=>f.competition==='league'&&f.kind==='match'&&f.result&&!oldMap.get(f.id)?.result);
 // Archive no-longer-current analyses on new results; hold all on corrections
 // because even a remote table change can invalidate the evidence.
 if(changedLeague||addedLeague)for(const e of s.articles.filter(e=>analysisId(e.id)&&(e.status==='active'||(changedLeague&&e.status==='archived')))){
  hold(s,e,changedLeague?'league-evidence-corrected':'superseded-snapshot',acceptedAt,changedLeague?'held':'archived');
 }
 const revisedTeams=revisedFormTeams(prior,next);
 const nextFixture=nextClubFixture(next,acceptedAt);
 for(const entry of s.articles){
  if(!['active','archived'].includes(entry.status)||!analysisId(entry.id))continue;
  const {type,evidence}=entry.article;
  if(['winning-streak','unbeaten-streak','recent-form'].includes(type)&&revisedTeams.has(evidence?.team?.id)){
   hold(s,entry,'league-kickoff-corrected',acceptedAt);
  }else if(type==='club-chase'&&!eq(evidence?.next??null,nextFixture)){
   hold(s,entry,'next-fixture-no-longer-confirmed',acceptedAt);
  }
 }
 const disappearedLegacy=[...oldMap.values()].filter(f=>legacy(f.id)&&!newMap.has(f.id));
 // Keep unresolved legacy review blocks across later observations/restarts.
 for(const e of s.articles)if(legacy(e.sourceFactId)&&!newMap.has(e.sourceFactId)&&e.sourceFact&&!disappearedLegacy.some(f=>f.id===e.sourceFactId))disappearedLegacy.push(e.sourceFact);
 const events=diff(prior,next);
 // Approved historical announcement recovery is idempotent by source fact ID.
 for(const f of next.facts.filter(f=>f.kind==='transfer'&&f.publishable&&f.backfill))if(!findEntry(s,f.id)&&!events.some(e=>e.id===f.id))events.push({id:f.id,type:'transfer',competition:f.competition,club:true,fact:f,previous:null,...importance('transfer',f)});
 // One-time migration, including already archived result stories; never re-date them.
 for(const e of s.articles){
  const f=newMap.get(e.sourceFactId);
  if(['active','archived'].includes(e.status)&&promotionResultKey(f)&&promotionResultKey(f)===promotionResultKey(e.sourceFact))lockPromotion(e,f,next,{historical:true});
 }
 if(recoverMissingClub){
  const observed=new Set(events.map(event=>event.id));
  events.push(...missingClubEvents(next,s,acceptedAt).filter(event=>!observed.has(event.id)));
 }
 if(editorialReports){
  // Recover recent notable registered results only; never replay the whole historical season.
  const known=new Set(events.map(e=>e.id)),at=Date.parse(acceptedAt);
  for(const f of next.facts){
   if(f.competition!=='league'||f.result?.kind!=='score'||f.postponed||!f.resolved||!next.editorial?.[f.id]||known.has(f.id)||findEntry(s,f.id))continue;
   const day=Date.parse(f.date+'T00:00:00+02:00');
   if(!Number.isFinite(day)||day>at||day<at-3*86400000)continue;
   events.push({id:f.id,type:'result',competition:f.competition,club:f.club,fact:f,previous:null,...importance('result',f,{editorial:next.editorial[f.id]})});
  }
 }
 for(const event of reviewedMatchEvents(next,reviewedMatches,{now:acceptedAt})){
  if(!findEntry(s,event.id)&&!events.some(e=>e.id===event.id))events.push(event);
 }
 for(const event of events){
  const f=event.fact;let e=findEntry(s,f.id);
  if(event.type==='withdrawal'){
   if(migrated.size&&s.aliases.some(a=>a.from===f.id&&migrated.has(a.source)))continue;
   if(e){hold(s,e,confirmed.has(f.id)?'confirmed-source-withdrawal':'unverified-source-withdrawal',acceptedAt,confirmed.has(f.id)?'withdrawn':'held');review(s,f.id,e.reason);}
   continue;
  }
  if(f.kind==='match'&&f.competition==='faCup2627'&&!e&&disappearedLegacy.some(old=>scope(old)===scope(f))){
   review(s,f.id,'legacy-identity-ambiguous');continue;
  }
  if(e?.status==='withdrawn'&&!migrated.has(f.id)){review(s,f.id,'withdrawn-source-reappeared');continue;}
  // A corrected fixture date can update an existing result without presenting it as new.
  if(event.type==='schedule'&&f.result&&!e)continue;
  const renderExistingResult=event.type==='schedule'&&f.result;
  const renderEvent=renderExistingResult?{...event,type:f.competition==='league'?'result':'qualifier'}:event;
  let rendered=renderArticle(renderEvent,{context:promotionContext(writing,e,f)});
  // A newly mapped stable ID is the same historical article. Regenerate from
  // the current verified fact rather than treating it as an unrelated new story.
  if(rendered.status!=='ready'&&migrated.has(f.id)&&f.result)rendered=renderArticle({...event,type:f.competition==='league'?'result':'qualifier'},{context:writing});
  if(rendered.status!=='ready'){
   if(rendered.reason==='editorial-validation-failed'&&e?.sourceFact&&eq(e.sourceFact,f)){review(s,f.id,rendered.reason);continue;}
   if(e)hold(s,e,rendered.reason,acceptedAt);
   review(s,f.id,rendered.reason);continue;
  }
  const phase=resultPhase(event);
  put(s,e,rendered.article,acceptedAt,phase,{milestone:['result','qualifier','highlight','video'].includes(event.type)});
  e=findEntry(s,f.id);
  if(event.type==='correction')e.editorialImpact=correctionAffectsCompetition(event.previous,f)||
   leagueCorrectionChangesRank(event.previous,f,next,teams);
  else delete e.editorialImpact;
  e.sourceFact=clone(f);
  lockPromotion(e,f,next);
 }
 // A review-held missing source can be confirmed on a later otherwise unchanged scan.
 for(const id of confirmed){const e=findEntry(s,id);if(e)hold(s,e,'confirmed-source-withdrawal',acceptedAt,'withdrawn');}
 // Legacy blocked replacement remains blocked on replay; explicit mapping can be approved
 // after a prior ambiguous scan. It must be rendered even when no new event exists.
 for(const id of migrated){
  const f=newMap.get(id),e=findEntry(s,id);
  if(events.some(x=>x.id===id))continue;
  const type=f.result?(f.competition==='league'?'result':'qualifier'):'fixture';
  const r=renderArticle({id,type,fact:f,previous:null,level:e.article.importance,points:e.article.points},{context:writing});
  if(r.status==='ready'){put(s,e,r.article,acceptedAt,resultPhase({type,fact:f}));e.sourceFact=clone(f);}
  else {hold(s,e,r.reason,acceptedAt);review(s,id,r.reason);}
 }
 // Unclassified changes must not leave stale claims live (e.g. removed lineup).
 for(const e of s.articles.filter(e=>e.status==='active'&&!analysisId(e.id)&&!isRoundup(e.id)&&!isWeeklyReport(e.id)&&!isMonthlyReport(e.id))){
  const f=newMap.get(e.sourceFactId);
  if(!f){hold(s,e,'source-missing',acceptedAt);review(s,e.sourceFactId,e.reason);continue;}
  if(!eq(f,e.sourceFact)){
   hold(s,e,'unclassified-source-change',acceptedAt);review(s,e.sourceFactId,e.reason);continue;
  }
  if(f.kind==='video'&&f.fixtureIds?.some(id=>!oldMap.has(id)||!newMap.has(id)||!eq(oldMap.get(id),newMap.get(id)))){
   const r=renderArticle({id:f.id,type:f.registered?'highlight':'video',fact:f,level:e.article.importance,points:e.article.points},{context:writing});
   if(r.status!=='ready'){hold(s,e,'video-context-changed',acceptedAt);review(s,f.id,e.reason);}
   else put(s,e,r.article,acceptedAt,resultPhase({fact:f,type:'video'}));
  }
 }
 // A change to separately verified scorer evidence updates the original result article,
 // not its identity or exposure age. A removed or ambiguous record removes its spotlight.
 for(const e of s.articles.filter(e=>['active','archived'].includes(e.status)&&e.sourceFact?.competition==='league'&&['result','scorers','correction'].includes(e.article.type))){
  const f=newMap.get(e.sourceFactId),before=prior.editorial?.[e.sourceFactId]??null,after=next.editorial?.[e.sourceFactId]??null;
  if(!f?.result||!eq(f,e.sourceFact)||eq(before,after)||events.some(x=>x.id===f.id))continue;
  const type=e.article.type==='scorers'?'scorers':'result';
  const r=renderArticle({id:f.id,type,fact:f,...importance(type,f,{editorial:after})},{context:promotionContext(writing,e,f)});
  if(r.status!=='ready')continue;
  if(e.article.type==='correction'){
   r.article.type='correction';
   r.article.ko.title='[정정] '+r.article.ko.title;
   r.article.en.title='[Correction] '+r.article.en.title;
   r.article.ko.paragraphs.unshift('기존 경기 결과가 정정됐다. 아래 내용은 현재 등록된 결과다.');
   r.article.en.paragraphs.unshift('The previously registered match result has been corrected. The following is the current record.');
  }
  const status=e.status,reason=e.reason;
  put(s,e,r.article,acceptedAt,'result');e.status=status;e.reason=reason;
 }
 if(editorialReports)for(const report of [
  ...weeklyReports(next,s.articles,acceptedAt,{league,priorLeague}),...monthlyReports(next,s.articles,acceptedAt)
 ]){
  const e=findEntry(s,report.id);
  if(e?.status==='withdrawn')continue;
  if(e&&report.article&&['active','archived'].includes(e.status)&&eq(e.article,report.article))continue;
  if(!report.article){if(e)hold(s,e,'period-report-evidence-incomplete',acceptedAt);continue;}
  const status=e?.status,reason=e?.reason;
  put(s,e,report.article,acceptedAt,report.article.type);
  if(status==='archived'){e.status=status;e.reason=reason;}
 }
 for(const c of analysisCandidates(prior,next,teams,{prior:priorLeague,current:league})){
  if(c.type==='club-chase'&&!eq(c.evidence.next,nextFixture))continue;
  const r=renderAnalysis(c);
  if(r.status==='ready')put(s,findEntry(s,c.id),r.article,acceptedAt,c.type,{milestone:true});
 }
 for(const group of scheduleRoundups(events,s.articles,next,acceptedAt)){
  const entry=findEntry(s,group.id);
  if(!group.article){if(entry)hold(s,entry,'roundup-no-longer-current',acceptedAt,'archived');continue;}
  put(s,entry,group.article,acceptedAt,'schedule-roundup');
 }
 // Content-only revisions stay in the existing publication and exposure lifecycle.
 if(editorialReports)for(const {entry,article} of planArchiveRevisions(s.articles)){
  const localized=translate?localizeArticleNames(article,translate):article;
  if(!eq(publicContent(entry.article),publicContent(localized))){
   entry.history.push({at:acceptedAt,action:'revision',article:entry.article,sourceFact:entry.sourceFact,status:entry.status});
   entry.updatedAt=acceptedAt;
  }
  entry.article=localized;
 }
 // Localization is a spelling-only revision; preserve the published model, ID and exposure age.
 if(translate){
  for(const e of s.articles.filter(e=>['active','archived'].includes(e.status))){
   const article=localizeArticleNames(e.article,translate);
   if(eq(article,e.article))continue;
   e.history.push({at:acceptedAt,action:'revision',article:e.article,sourceFact:e.sourceFact,status:e.status});
   e.article=article;e.updatedAt=acceptedAt;
  }
 }
 // Keep the original video URL and publication history in the archive.
 const linkedVideos=new Set(s.articles.filter(e=>e.status==='active'&&e.sourceFact?.kind==='transfer').map(e=>e.sourceFact.videoId).filter(Boolean));
 for(const e of s.articles.filter(e=>e.status==='active'&&e.sourceFact?.kind==='video'&&!e.sourceFact.registered&&linkedVideos.has(e.sourceFact.videoId)))hold(s,e,'linked-transfer-story',acceptedAt,'archived');
 s.articles.sort(byId);s.aliases.sort((a,b)=>cmp(a.source,b.source));s.review.sort((a,b)=>cmp(a.id,b.id)||cmp(a.reason,b.reason));
 // Preserve the last accepted observation for ordering/CAS even when content is unchanged.
 s.snapshot=clone(next);
 if(eq({...s,revision:state.revision,updatedAt:state.updatedAt},state))return clone(state);
 s.revision++;s.updatedAt=acceptedAt;
 return assertLedger(s);
}
function priority(e,snapshot){
 if(analysisId(e.id)||isRoundup(e.id)||isWeeklyReport(e.id)||isMonthlyReport(e.id))return {points:e.article.points,importance:e.article.importance};
 let impact=false;
 if(e.article.type==='correction'){
  const previous=e.history.findLast(x=>x.action==='revision'&&x.article?.evidenceHash!==e.article.evidenceHash);
  impact=e.editorialImpact??correctionAffectsCompetition(previous?.sourceFact,e.sourceFact);
 }
 const current=snapshot?.facts?.find(f=>f.id===e.sourceFactId);
 const editorial=current&&e.sourceFact&&eq(current,e.sourceFact)?snapshot?.editorial?.[e.sourceFactId]:null;
 const {points,level}=importance(e.article.type,e.sourceFact??e.article,{impact,editorial,promotion:e.promotionLock?.key&&e.promotionLock.key===promotionResultKey(e.sourceFact)?{scores:{[e.sourceFactId]:e.promotionLock.score}}:current&&e.sourceFact&&eq(current,e.sourceFact)?snapshot?.promotion:null});
 return {points,importance:level};
}
const safeView=(e,snapshot)=>({id:e.id,status:e.status,publishedAt:e.publishedAt,updatedAt:e.updatedAt,visibleSince:e.visibleSince,...e.article,...priority(e,snapshot),id:e.id,
 ...(e.article.type==='weekly-report'&&e.hybrid?.output===fingerprint(e.article.ko)?{hybridCopy:true}:{})});
export function readArticle(s,id){
 assertLedger(s);const e=findEntry(s,id);
 if(!e)return null;
 if(e.status==='held'||e.status==='withdrawn')return {id:e.id,status:e.status,publishedAt:e.publishedAt,updatedAt:e.updatedAt};
 return safeView(e,s.snapshot);
}
export function getArchive(s,{category=null,query='',limit=Infinity,offset=0}={}){
 assertLedger(s);if((limit!==Infinity&&(!Number.isSafeInteger(limit)||limit<0))||!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid pagination');
 const q=String(query).normalize('NFC').toLowerCase().trim();
 return s.articles.filter(e=>['active','archived'].includes(e.status)&&(!category||e.article.competition===category)&&(!q||[e.article.ko.title,e.article.ko.subtitle,...e.article.ko.paragraphs,e.article.en.title,e.article.en.subtitle,...e.article.en.paragraphs].some(v=>String(v).toLowerCase().includes(q)))).sort((a,b)=>cmp(b.publishedAt,a.publishedAt)||byId(a,b)).slice(offset,offset+limit).map(e=>safeView(e,s.snapshot));
}
export function getFeed(s,{now,limit=8}={}){
 assertLedger(s);if(!utc(now)||(limit!==Infinity&&(!Number.isSafeInteger(limit)||limit<0)))throw Error('Invalid feed options');
 const at=Date.parse(now),ranked=[];
 for(const entry of s.articles){
  if(entry.status!=='active')continue;
  if(entry.article.type==='club-chase'&&!(fixtureKickoff(entry.article.evidence?.next)>at))continue;
  if(['fixture','schedule'].includes(entry.article.type)&&!entry.sourceFact?.postponed&&
   Number.isFinite(fixtureKickoff(entry.sourceFact??{}))&&fixtureKickoff(entry.sourceFact)<=at)continue;
  const article=safeView(entry,s.snapshot);
  const age=at-Date.parse(entry.visibleSince),ttl=TTL_MS[article.importance];
  if(age<0||age>=ttl)continue;
  const score=article.points*(1-age/ttl);
  const lead=article.club&&['result','qualifier','fixture','schedule','lineup','scorers','correction','transfer'].includes(article.type);
  ranked.push({article,score,lead});
 }
 const compare=(a,b)=>b.score-a.score||cmp(b.article.visibleSince,a.article.visibleSince)||byId(a.article,b.article);
 ranked.sort(compare);
 const hero=ranked.find(x=>x.lead)??ranked[0];
 return (hero?[hero,...ranked.filter(x=>x!==hero)]:[]).slice(0,limit)
  .map(({article,score})=>({...article,effectivePriority:Math.round(score*100)/100}));
}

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
 // Reviewed, dated editorial column; publish once through the normal ledger and preserve its original archive.
 if(acceptedAt>='2026-12-09T07:06:00.000Z'&&!findEntry(s,"analysis:league:cup-load-column-2026-12-09")){
  const article={"id":"analysis:league:cup-load-column-2026-12-09","sourceFactId":"analysis:league:cup-load-column-2026-12-09","type":"column","competition":"league","club":true,"importance":"high","points":90,"ko":{"title":"두 개의 컵대회, 치주물루의 리그 우승 경쟁에 독일까 약일까?","subtitle":"칼럼 | 섬 구단의 특수성과 컵대회 생존 구도가 바꾸는 우승·승격 경쟁","paragraphs":["2026년 12월 9일 기준 전력 분석. NRFA 음벨와컵과 대통령배 FA컵이 본격적으로 진행되면서 리그 원 구단의 일정 관리가 후반기 순위 경쟁의 새로운 변수로 떠오르고 있다. 특히 두 대회에 모두 참가하는 치주물루 유나이티드는 다른 구단과 사뭇 다른 환경에 놓여 있다.","■ 리그 원 15개 구단의 컵대회 현황","두 대회 생존(5팀): 치바비(FA컵 지역 1R·음벨와컵 플레이오프 대기), 치주물루·젠다·라이플리·마푸(FA컵 지역 1R·음벨와컵 2R 진출).","한 대회 생존(6팀): 칠룸바(FA컵 지역 1R·음벨와컵 탈락), 치폴로폴로·루비리·비전 S 아카데미·루베 마스터즈·에우티니(FA컵 미참가·음벨와컵 2R 진출).","두 대회 일정 종료(4팀): 음벨와 워리어스·친테체·에크웬데니·치하메(FA컵 미참가·음벨와컵 탈락). 전체 15개 팀 중 두 대회 생존은 33.3%, 한 대회 생존은 40%, 컵 일정 종료는 26.7%다.","■ 치주물루만의 특수한 홈경기 환경","일반적으로 복수의 컵대회 참가는 체력 저하, 부상 위험과 선수단 운영 부담을 높인다. 그러나 섬을 연고로 하는 치주물루는 상대 구단의 섬 원정 포기로 남은 홈경기 대부분이 몰수승 처리될 가능성이 있다는 전망이 있다. 실제 섬 원정에 나설 상대가 1~2팀에 그친다는 가정이다. 이는 확정된 일정이나 공식 몰수 판정이 아니다.","전망이 현실화된다면 치주물루는 다른 구단보다 적은 실전 경기 수로 승점을 확보하면서 체력을 보존할 수 있다. 컵대회는 몰수경기로 부족해진 실전을 보충하는 기회가 될 수 있다.","■ 치주물루에 더욱 위협적인 구단","음벨와 워리어스 — 최대 일정 수혜 구단. 데인저 보이즈에 0대 1로 패해 음벨와컵에서 탈락했고 FA컵에도 참가하지 않는다. 리그에만 집중하며 휴식과 전술 훈련 시간을 확보할 수 있다. 우승·승격 경쟁에서 경계해야 할 상대다.","칠룸바 배럭스 — 직접적인 순위 경쟁자. 카포톨로라에 1대 3으로 패해 음벨와컵에서 탈락했다. 12월 13일 FA컵에서 치주물루와 맞붙는다. 패한다면 두 컵대회 일정에서 완전히 벗어나게 된다. 치주물루의 컵 승리가 경쟁팀의 리그 집중을 돕는 역설이 발생할 수 있다.","치바비 리얼 스타즈 — 우승 경쟁의 핵심 상대. 두 대회를 병행하는 만큼 장기 생존은 치주물루의 추격에 긍정적인 변수가 될 수 있다. 반대로 조기 탈락한다면 리그에 집중할 여지가 커진다.","■ 치주물루에 상대적으로 유리한 경쟁 구도","젠다 유나이티드는 치카야를 2대 1로 꺾고 음벨와컵 2라운드에 진출했다. FA컵에서는 마푸와 맞붙는다. 두 대회에서 장기 생존할 경우 실제 경기 부담이 치주물루보다 커질 수 있다.","라이플리는 솔롤라에 2대 0으로 승리했고 FA컵에서 상위 디비전 소속 송궤 보더 유나이티드를 상대한다. 라이플리와 치바비가 FA컵 지역 1라운드를 모두 통과하면 지역 2라운드에서 맞붙는다.","마푸 스타즈는 손다를 2대 1로 꺾었다. 음벨와컵에서는 루베 마스터즈와, FA컵에서는 젠다와 맞붙는다. 두 대회에서 모두 리그 원 소속 구단과 경쟁해야 하는 만큼 경기 부담이 증가할 수 있다.","■ 중하위권에서도 주의해야 할 구단","친테체·에크웬데니·치하메는 컵 일정을 모두 마쳐 리그에 집중할 수 있다. 치주물루가 컵대회 직후 이들과 리그 원정경기를 치른다면 충분히 휴식한 상대를 만날 가능성이 있다. 반면 치폴로폴로·루비리·비전 S·루베·에우티니는 음벨와컵 일정을 추가로 소화해야 한다.","■ 주요 FA컵 대진","12월 13일 치주물루–칠룸바, 마푸–젠다. 12월 19일 치바비–산투스. 12월 20일 송궤 보더–라이플리. 마푸와 젠다 중 한 팀은 FA컵에서 탈락하게 되며, 칠룸바전 역시 리그 경쟁 구도에 영향을 미칠 중요한 경기다.","■ 컵대회가 오히려 필요한 치주물루","몰수승은 승점 확보와 체력 관리에 도움이 되지만 실전 감각을 떨어뜨릴 수도 있다. 최근 전력분석관 합류와 신규 선수 영입 이후 친테체전에서 거둔 4대 1 승리는 긍정적인 출발이다. 컵대회를 통해 전술 검증, 신규 선수 적응, 조직력 강화와 원정 경쟁력 개선을 기대할 수 있다. 상금과 구단 인지도 역시 긍정적 요소다.","■ 결론: 부담보다 기회","현시점에서 리그를 위해 컵대회를 포기해야 할 이유는 크지 않다. 음벨와 워리어스와 칠룸바의 휴식 이점은 경계해야 하지만, 치바비·젠다·라이플리·마푸의 장기 생존은 치주물루에 상대적으로 유리한 변수다.","다른 구단에 컵대회가 체력을 소모하는 추가 일정이라면, 치주물루에는 부족한 실전을 채우고 전력을 완성하는 기회가 될 수 있다. 종합 평가: 리그 우승·승격 경쟁에 조건부 유리.","※ 12월 9일 기준 등록된 컵대회 대진과 결과, 홈경기 몰수승 전망을 바탕으로 한 정성적 칼럼이다. 미확정 몰수승을 승점에 포함하지 않았으며, 선수별 부상·체력 자료 및 미확정 후속 일정을 고려한 정량적 승격 예측은 아니다. 섬 밖 이동 비용과 피로도는 별도 변수다."]},"en":{"title":"Two cup campaigns: a burden or an opportunity for Chizumulu’s league title challenge?","subtitle":"Column | Island logistics, cup survival and the League One promotion race","paragraphs":["Analysis as of 9 December 2026. The NRFA M’mbelwa Cup and Presidential FA Cup have made fixture management a new factor in the League One run-in. Chizumulu United faces a different situation from its mainland rivals.","■ Cup status of all 15 League One clubs","Alive in both cups (five): Chibavi (FA regional first round, M’mbelwa play-off pending); Chizumulu, Jenda, Raiply and Mafu (FA regional first round, M’mbelwa second round).","Alive in one cup (six): Chilumba (FA regional first round, eliminated from the M’mbelwa Cup); Chipolopolo, Luviri, Vision S Academy, Lube Masters and Euthini (not in the FA Cup, through to the M’mbelwa second round).","Out of both cup schedules (four): M’mbelwa Warriors, Chintheche, Ekwendeni and Chihame (not in the FA Cup, eliminated from the M’mbelwa Cup). The shares are 33.3%, 40% and 26.7%, respectively.","■ Chizumulu’s unusual home circumstances","Multiple cup campaigns ordinarily increase fatigue, injury risk and squad management demands. On the island, however, there is a possibility that many remaining home league matches will be awarded as walkovers if opponents decline to travel. The assumption is that only one or two opponents may make the island trip; this is a forecast, not a confirmed forfeit or official award.","If that scenario materialises, Chizumulu could preserve energy while collecting league points, and cup matches could replace some of the missing competitive football.","■ Rivals to watch","M’mbelwa Warriors: the biggest beneficiary of reduced fixtures. A 1–0 defeat to Danger Boys ended their M’mbelwa Cup run and they are not in the FA Cup. They can concentrate on the league, recovery and training.","Chilumba Barracks: a direct rival. They lost 3–1 to Kapotolora and face Chizumulu in the FA Cup on 13 December. Another defeat would leave them free of both cup schedules. A Chizumulu cup victory could therefore also ease a league rival’s workload.","Chibavi Real Stars: a key title rival. A long run in both cups could assist Chizumulu’s pursuit, while early elimination could free Chibavi to concentrate on league football.","■ Relative advantages for Chizumulu","Jenda beat Chikaya 2–1 and face Mafu in the FA Cup. A prolonged campaign in both competitions may leave Jenda with a greater actual match load than Chizumulu.","Raiply beat Solola 2–0 and face higher-division Songwe Border United in the FA Cup. If Raiply and Chibavi both advance, they meet in the next regional round.","Mafu beat Sonda 2–1 and face Lube Masters in the M’mbelwa Cup and Jenda in the FA Cup. Both fixtures are against League One rivals.","■ Other clubs to watch","Chintheche, Ekwendeni and Chihame can concentrate on league football. If Chizumulu visits them shortly after a cup tie, it may face fresher opponents. Chipolopolo, Luviri, Vision S, Lube and Euthini still have M’mbelwa Cup matches to play.","■ Key FA Cup fixtures","13 December: Chizumulu–Chilumba and Mafu–Jenda. 19 December: Chibavi–Santos. 20 December: Songwe Border–Raiply. One of Mafu and Jenda must exit the FA Cup; the Chilumba tie could also affect the league race.","■ Competitive football can benefit Chizumulu","Walkovers can preserve energy but may reduce match sharpness. Following the addition of a performance analyst and a new signing, the 4–1 victory over Chintheche was a promising start. Cup football offers opportunities for tactical testing, integration, cohesion, away performance, prize money and club visibility.","■ Conclusion: opportunity rather than burden","There is little reason at present to abandon the cups solely for the league. The reduced workload of Warriors and Chilumba deserves attention, while longer cup campaigns for Chibavi, Jenda, Raiply and Mafu could be relatively favourable to Chizumulu.","For other clubs, cup matches may add fatigue; for Chizumulu, they may restore missing competitive minutes. Overall assessment: conditionally favourable for the league title and promotion challenge.","This opinion column uses registered cup results and fixtures as of 9 December and a conditional home-walkover outlook. Unconfirmed forfeits are not counted as points. It is not a numerical promotion forecast, and player fitness, injuries, future cup dates and off-island travel remain uncertainties."]},"links":[],"eventDate":"2026-12-09","videoUploadedAt":null,"evidence":{"asOf":"2026-12-09","kind":"dated-editorial","conditional":true}};
  article.evidenceHash=fingerprint(article.evidence);
  putRaw(s,null,article,acceptedAt,'column');
 }
 // Dated title-race editorial, published once.
 if(acceptedAt>='2026-12-10T07:20:52.000Z'&&!findEntry(s,"analysis:league:title-race-column-2026-12-09")){
  const article={"id":"analysis:league:title-race-column-2026-12-09","sourceFactId":"analysis:league:title-race-column-2026-12-09","type":"column","competition":"league","club":true,"importance":"high","points":90,"ko":{"title":"치주물루의 우승 도전, 두 개의 컵대회와 승점 8점의 벽을 넘어설 수 있을까?","subtitle":"CHITEKO NEWS 특별 칼럼 | 리그 우승의 현실적 조건","paragraphs":["치주물루 유나이티드가 시즌 후반기 중요한 갈림길에 섰다. NRFA 리그 원 우승 경쟁과 대통령배 FA컵, 음벨와컵까지 세 개 대회를 병행해야 한다. 과연 두 컵대회에서 경쟁력을 유지하면서 리그 정상까지 차지할 수 있을까?","■ 승점 8점 차이, 아직 끝나지 않은 우승 경쟁","순위·경기·승점·잔여 경기: 1위 치바비 18/42/10, 2위 치주물루 18/34/10, 3위 칠룸바 17/34/11, 4위 젠다 17/33/11, 5위 라이플리 18/32/10, 6위 음벨와 워리어스 19/32/9, 7위 마푸 17/26/11.","치주물루와 선두의 격차는 8점이다. 남은 10경기에서 뒤집을 수 있지만 치바비의 승점 손실이 반드시 필요하다. 칠룸바와 젠다 등 추격팀도 따돌려야 한다.","■ 홈에서는 압도적, 원정에서는 평범한 치주물루","홈 9경기 9승 0무 0패, 27득점 1실점, 승점 27, 경기당 승점 3.00, 승률 100%. 원정 9경기 1승 4무 4패, 3득점 7실점, 승점 7, 경기당 승점 0.78, 승률 11.1%. 공식 몰수승 포함.","원정 9경기 중 7경기에서 무득점이었다. 선두에 오르지 못한 핵심 원인은 컵 참가보다 원정 득점력 부족과 승점 손실이다.","■ 섬이라는 특수성이 만들어낸 우승 가능성","잔여 홈 5경기: 에우티니, 치폴로폴로, 음벨와 워리어스, 치바비, 친테체. 잔여 원정 5경기: 에크웬데니, 젠다, 루비리, 칠룸바, 비전 S 아카데미.","실제 섬에 들어올 상대가 1~3팀에 그친다는 미확정 전망이 현실화되면 홈 5경기 중 2~4경기가 몰수승 처리될 수 있다. 실제 홈 1경기라면 몰수 4경기·12점·실제 잔여 리그 6경기, 홈 2경기라면 몰수 3경기·9점·실제 7경기, 홈 3경기라면 몰수 2경기·6점·실제 8경기다.","다른 경쟁팀이 10경기 안팎을 정상 소화하는 동안 체력적 여유가 생길 수 있다. 다만 공식 몰수 판정 전까지 승점을 확보했다고 볼 수 없다.","■ 치주물루의 최종 승점 시나리오","홈 5경기 전승 가정: 원정 1승2무2패 54점, 2승1무2패 56점, 2승2무1패 57점, 3승1무1패 59점, 3승2무 60점, 4승1패 61점, 4승1무 62점, 5승 64점.","기존 원정 성적을 고려하면 3승 이상은 쉽지 않다. 59~62점은 우승 보장이 아닌 도전 목표다.","■ 치바비는 과연 무너질 수 있을까?","치바비 역시 리그 10경기와 두 컵대회를 병행한다. 잔여 상대에는 치주물루, 칠룸바, 라이플리, 음벨와 워리어스, 마푸가 포함된다.","치바비 잔여 성적별 최종 승점: 4승3무3패 57점, 5승2무3패 59점, 6승1무3패 61점, 7승1무2패 64점, 8승1무1패 67점.","치주물루 최대 승점은 64점이다. 치바비가 23점 이상 추가하면 치주물루가 전승해도 추월 불가이며, 22점 추가 시 최대 동률이다. 치바비의 컵 장기 생존과 리그 승점 손실은 추격 기회가 될 수 있다. 특히 치바비 홈 맞대결은 결정적이다.","■ 치바비만 경계해서는 안 된다","칠룸바는 승점이 같고 한 경기 덜 치렀으며 음벨와컵 탈락으로 부담이 줄었다. 치주물루가 원정을 떠나야 하는 직접 경쟁자다. 젠다는 승점 1점 차이와 미소화 경기를 보유하며 두 컵을 병행하지만 원정 맞대결이 중요하다.","음벨와 워리어스는 두 컵 일정이 종료돼 리그에 집중할 수 있다. 한 경기 더 치렀지만 휴식과 훈련의 이점이 있다. 라이플리는 승점 2점 차이이며 골득실 +23으로 치주물루(+22)보다 앞선다. 두 컵 부담에도 배제할 수 없는 경쟁자다.","■ 두 컵대회는 포기해야 할까?","치주물루는 컵을 통해 부족한 실전을 보충할 수 있다. 전력분석관 합류와 디자이어 에노시 응고조 영입 이후 친테체전 4대1 승리와 에노시의 멀티골은 긍정적 신호다. 한 경기로 원정 문제가 해결됐다고 볼 수는 없지만 새로운 전술과 조합을 검증하는 기회다.","■ 반드시 잡아야 할 세 가지","첫째, 몰수 여부와 관계없이 홈 15점을 목표로 한다. 둘째, 원정 5경기에서 최소 3승을 목표로 에크웬데니·루비리·비전 S전 승점을 최대화하고 젠다·칠룸바전 패배를 피한다. 셋째, 치바비 홈 맞대결에서 승리해 선두의 승점 획득을 직접 저지한다.","■ 결론: 우승은 가능하지만 아직 우승 후보 1순위는 아니다","치바비가 우세하다. 8점 격차와 기존 원정 성적은 가볍지 않다. 그러나 홈 몰수승 가능성, 경쟁팀 컵 일정, 신규 영입과 전력분석을 통한 개선 가능성을 고려하면 도전할 여지가 있다. 두 컵 자체가 결정적 장애물은 아니며 오히려 전력 강화 수단이 될 수 있다.","홈경기가 치주물루를 우승 경쟁에 남게 한다면, 원정경기는 치주물루를 우승팀으로 만들 것이다.","종합 평가: 선두 치바비 우세, 최대 64점, 목표 59~62점, 두 컵 병행 조건부 긍정적. 강점은 홈 경쟁력과 경기 부담 감소 가능성, 약점은 원정 득점력과 승률. 핵심 승부처는 치바비 홈, 젠다·칠룸바 원정.","※ 분석 기준일 2026-12-09. 12월 10일 발행 전 main data.js의 210개 리그 대진을 재검증했다. 홈 1~3팀 방문은 미확정 가정이며 후속 컵 일정, 부상과 체력에 따라 전망은 달라질 수 있다."]},"en":{"title":"Chizumulu’s title challenge: can they overcome two cup campaigns and an eight-point gap?","subtitle":"CHITEKO NEWS special column | The realistic conditions for a league title","paragraphs":["Chizumulu United faces a decisive run-in, balancing the NRFA League One title race with the Presidential FA Cup and M’mbelwa Cup. Can the club remain competitive in both cups and finish first in the league?","■ An eight-point gap: the title race is not over","Rank, played, points, remaining: Chibavi 1st 18/42/10; Chizumulu 2nd 18/34/10; Chilumba 3rd 17/34/11; Jenda 4th 17/33/11; Raiply 5th 18/32/10; M’mbelwa Warriors 6th 19/32/9; Mafu 7th 17/26/11.","Eight points can be overturned in ten games, but Chibavi must drop points. Chizumulu must also fend off Chilumba, Jenda and the chasing pack.","■ Dominant at home, ordinary away","Home: nine wins in nine, 27 goals for, one against, 27 points, 3.00 points per game, 100% wins. Away: one win, four draws, four defeats in nine, three goals for, seven against, seven points, 0.78 points per game, 11.1% wins. Official walkovers included.","Seven away games ended without a goal. Away scoring and lost points, rather than cup participation, are the central obstacles.","■ Island logistics create a possible advantage","Remaining home opponents: Euthini, Chipolopolo, M’mbelwa Warriors, Chibavi and Chintheche. Away: Ekwendeni, Jenda, Luviri, Chilumba and Vision S Academy.","If only one to three opponents travel to the island, an unconfirmed assumption, two to four home games could be awarded as walkovers. One actual home game means four walkovers, 12 points and six actual remaining league games; two means three walkovers, nine points and seven games; three means two walkovers, six points and eight games.","This could preserve energy while rivals play around ten league matches. No points should be assumed before official awards.","■ Chizumulu final points scenarios","Assuming five home wins, away records and final totals: 1W2D2L 54; 2W1D2L 56; 2W2D1L 57; 3W1D1L 59; 3W2D 60; 4W1L 61; 4W1D 62; 5W 64.","Three away wins are demanding given the existing record. A target of 59–62 points is a challenge, not a title guarantee.","■ Can Chibavi slip?","Chibavi also has ten league games and two cups, with Chizumulu, Chilumba, Raiply, Warriors and Mafu among its remaining opponents.","Chibavi final totals: 4W3D3L 57; 5W2D3L 59; 6W1D3L 61; 7W1D2L 64; 8W1D1L 67.","Chizumulu can reach at most 64. If Chibavi adds 23 points it cannot be overtaken; 22 would allow at most a tie. A prolonged cup run and dropped league points could open the race. The home head-to-head is crucial.","■ Chibavi is not the only threat","Chilumba has equal points and a game in hand, with reduced workload after M’mbelwa Cup elimination. Chizumulu must visit them. Jenda is one point behind with a game in hand; despite two cup campaigns, the away head-to-head matters.","Warriors are free of both cup schedules and can recover and train, although they have played one more league match. Raiply is two points behind and has a goal difference of +23 versus Chizumulu’s +22. Both remain threats.","■ Should the cups be abandoned?","Cup football can replace missing competitive minutes. Following the addition of a performance analyst and signing of Desire Enosi Ngozo, the 4–1 win over Chintheche and Enosi’s brace were encouraging. One match does not solve the away problem, but cups offer tactical and selection testing.","■ Three priorities","First, target all 15 home points regardless of walkovers. Second, target at least three away wins, maximise points against Ekwendeni, Luviri and Vision S, and avoid defeat at Jenda and Chilumba. Third, win the home match against Chibavi to directly deny the leaders points.","■ Conclusion: possible, but not the favourite","Chibavi remains favoured. Eight points and the away record are substantial obstacles. Potential home walkovers, rivals’ cup workloads and improvements through recruitment and analysis give Chizumulu a chance. The cups need not be a decisive obstacle and may strengthen the team.","Home games can keep Chizumulu in the title race; away games can make Chizumulu champions.","Overall: Chibavi favoured; maximum 64 points; target 59–62; two cups conditionally positive. Strengths: home record and potentially reduced workload. Weaknesses: away scoring and win rate. Key fixtures: Chibavi at home, Jenda and Chilumba away.","Analysis dated 9 December 2026; all 210 league fixtures in main data.js rechecked before publication on 10 December. One to three visiting teams is an unconfirmed assumption. Future cup dates, injuries and fitness may change the outlook."]},"links":[],"eventDate":"2026-12-09","videoUploadedAt":null,"evidence":{"asOf":"2026-12-09","kind":"dated-editorial","conditional":true}};
  article.evidenceHash=fingerprint(article.evidence);
  putRaw(s,null,article,acceptedAt,'column');
 }
 // Confirmed lineup tactical preview, publish once through the durable ledger.
 if(acceptedAt>='2026-12-13T11:48:00.000Z'&&!findEntry(s,"analysis:league:fa-cup-chilumba-lineup-preview-2026-12-13")){
  const article={"id":"analysis:league:fa-cup-chilumba-lineup-preview-2026-12-13","sourceFactId":"analysis:league:fa-cup-chilumba-lineup-preview-2026-12-13","type":"column","competition":"faCup2627","club":true,"importance":"high","points":110,"ko":{"title":"[FA컵 프리뷰] 다시 꺼낸 4-4-2, 맥팔른의 선택은 투톱과 측면 변화","subtitle":"칠룸바전 공식 선발 발표 | 친테체전 대비 선발 3명 변경·TK–디자이어 투톱 유지","paragraphs":["치주물루 유나이티드가 12월 13일 한국시간 오후 10시 마삼바 아시야나 그라운드에서 칠룸바 배럭스와 대통령배 FA컵 북부 지역 1라운드를 치른다. 공식 선발 명단에서 맥팔른 감독은 직전 음벨와컵 친테체전 4-1 승리의 4-4-2를 다시 선택했다. 선발 8명이 유지됐고 3명이 바뀌었다.","■ 공식 선발: 4-4-2","GK 마야미코 치우시와(90); DF 조던 칠와(66), 조셉 반다(13), 켈빈 반다(4), 만토 카망가(15·주장); MF 디킨스 니렌다(7), 스티브 피리(98), 패트릭 지야(99), 벤자민 니렌다(6); FW 티모시 카타파(22), 디자이어 에노시(21). 교체 명단: 알란 음롱골라(3), 제임스 헤르메스(9), 모버트 카타파(25), 쿰부카니 바냐(49), 티나시 카삼발라(88).","■ 세 명의 변화, 네 자리의 조정","마야미코가 티나시를, 조던이 제임스 귄도안을 대신한다. 다니엘 스쿠카가 빠지면서 디킨스는 오른쪽에서 왼쪽으로 이동했고 벤자민이 오른쪽에 배치됐다. 두 센터백과 주장 만토, 중앙 미드필더 두 명, 투톱은 그대로다. 중앙 조직력을 유지하면서 양쪽 측면의 연결을 조정한 선택이다.","■ TK와 디자이어: 원톱의 고립을 줄일 수 있을까","기존 4-2-3-1에서는 중원이 밀릴 경우 TK가 고립되기 쉬웠다. 투톱은 전방 패스의 선택지를 늘리고 상대 센터백에게 동시에 부담을 줄 수 있다. TK가 공을 받아주고 디자이어가 뒷공간을 공격하거나, 한 명이 내려와 중원과 연결하는 움직임을 기대할 수 있다. 친테체전에서 두 선수 모두 득점한 것은 긍정적 신호다. 다만 실제 역할 분담은 경기에서 확인해야 한다.","■ 디킨스의 왼쪽 이동과 벤자민의 오른쪽 복귀","가장 주목할 변화는 왼쪽이다. 디킨스가 안쪽으로 움직이고 조던이 측면 폭을 제공한다면 비대칭적인 공격 형태를 만들 수 있다. 반대쪽 벤자민은 폭을 유지하거나 투톱을 향한 패스를 공급할 수 있다. 지난 10월 2일 칠룸바전 4-0 승리에서 디킨스는 두 골, 벤자민은 두 도움, 조던은 한 도움을 기록했다. 당시의 공격 연결을 다시 활용할 가능성이 있으나 오늘의 구체적 지시는 알려지지 않았다.","■ 스티브와 패트릭, 공격과 수비의 균형","중앙에 두 명만 배치되는 4-4-2에서는 스티브와 패트릭의 간격 유지가 중요하다. 패트릭의 전방 가담은 추가 득점원을 만들 수 있지만 두 명이 동시에 전진하면 역습에 취약해진다. 칠룸바가 중앙에 세 명을 배치한다면 디자이어가 내려오는 4-4-1-1 형태도 가능한 대응이다.","■ 칠룸바의 수비와 선제골","12월 9일 기준 칠룸바는 몰수를 제외한 리그 14경기 중 10경기에서 무실점을 기록했다. 치주물루는 과거 세 차례 컵 맞대결에서 정규시간 승리가 없었다. 최근 4-0 승리가 자신감을 줄 수 있지만, 중립구장에서 밀집 수비를 상대할 경우 측면 전개와 세컨드볼 확보가 중요하다. 풀백의 동시 전진은 신중할 필요가 있다.","■ 벤치와 후반 변수","헤르메스가 교체 명단에 포함됐지만 디자이어가 다시 선발이다. 이는 현재 투톱 조합의 연속성을 보여주며 장기적인 주전 경쟁의 결론은 아니다. 교체 명단이 직전 6명에서 5명으로 줄어든 만큼 측면 자원의 체력과 경기 상황에 따른 교체 타이밍도 중요하다. 명단 제외 이유는 확인되지 않았다.","■ 관전 포인트: 새로운 전술의 재현성","친테체전이 4-4-2의 가능성을 보여준 경기였다면 칠룸바전은 수비적으로 안정된 리그 상위권 상대에게도 통할지 검증하는 경기다. 투톱의 연계, 왼쪽 측면의 변화, 중앙 두 명의 균형이 핵심이다. 좋은 경기력을 재현한다면 본토 리그 원정에서도 4-4-2를 주요 선택지로 활용할 근거가 늘어날 것이다.","자료: 12월 13일 구단 공식 인스타그램 선발 발표 이미지, 직전 친테체전 출전 기록 및 기존 12월 9일 치테코뉴스 상대 분석. 경기 전 전술적 전망이며 감독 의도와 실제 움직임을 확정하지 않는다."]},"en":{"title":"FA Cup preview | McFarlane retains the 4-4-2, with a new look on the flanks","subtitle":"Confirmed Chilumba lineup | Three changes from Chintheche; TK and Desire retain their partnership","paragraphs":["Chizumulu United face Chilumba Barracks in the Presidential FA Cup northern regional first round at neutral Masamba Asiyana Ground on 13 December, at 15:00 CAT (22:00 KST). The confirmed team retains the 4-4-2 used in the 4–1 M’mbelwa Cup victory over Chintheche, with eight starters retained and three changes.","■ Confirmed lineup: 4-4-2","Starting numbers: GK 90; defenders 66, 13, 4 and 15 (captain); midfielders 7, 98, 99 and 6; forwards Timothy Katapa (22) and Desire Enosi (21). Substitutes: 3, 9 (James Hermes), 25, 49 and 88.","■ Three personnel changes, four positional adjustments","Number 90 replaces 88 in goal, 66 replaces 77 at left-back, and 6 enters on the right as Dickens Nyirenda moves from right to left midfield in place of 80. The centre-backs, captain, central midfield pair and forwards remain unchanged.","■ A partnership to reduce isolation","The previous 4-2-3-1 could leave TK isolated if the midfield was pushed back. Two forwards provide additional outlets and can occupy both opposing centre-backs. Katapa may receive the ball while Desire attacks space, or one forward may drop to connect midfield and attack. Both scored against Chintheche, but the precise division of roles remains to be seen.","■ The new left flank","Dickens could move inside while Jordan provides width, with Benjamin Nyirenda offering an outlet on the opposite flank. In the 4–0 league win over Chilumba on 2 October, Dickens scored twice, Benjamin supplied two assists and Jordan supplied one. Their inclusion offers a potential route to recreating that attacking connection, although today's instructions are unknown.","■ Central midfield balance","Steve Phiri and Patrick Ziya must manage the space between the lines. Ziya's forward runs can add a scoring threat, but simultaneous advances could expose the defence. If Chilumba field three central midfielders, a forward dropping into a 4-4-1-1 is a possible adjustment.","■ Chilumba's defensive record","As of 9 December, Chilumba had kept ten clean sheets in fourteen league games played on the pitch. Chizumulu had not won any of their previous three cup meetings in regulation time. The recent 4–0 league victory is encouraging, but width, second balls and careful management of the full-backs will matter against a compact opponent.","■ Bench and second-half options","James Hermes returns to the bench while Desire retains his starting place. This suggests continuity rather than a settled long-term selection hierarchy. There are five substitutes rather than six in the previous match, making fatigue and substitution timing worth watching. Reasons for absences are unconfirmed.","■ A test of repeatability","The Chintheche win demonstrated the potential of the 4-4-2. Chilumba provide a test against a defensively strong league rival. The strike partnership, left-flank changes and midfield balance are the main tactical themes. A convincing performance would strengthen the case for using the system in mainland league fixtures.","Sources: official club Instagram lineup graphic dated 13 December, registered Chintheche lineup and the previous 9 December Chiteko News opponent analysis. Tactical interpretations are pre-match hypotheses, not confirmed coaching instructions."]},"links":[],"teams":["Chizumulu United FC","Chilumba Barracks FC"],"eventDate":"2026-12-13","videoUploadedAt":null,"evidence":{"asOf":"2026-12-13","kind":"dated-editorial","conditional":true}};
  article.evidenceHash=fingerprint(article.evidence);
  putRaw(s,null,article,acceptedAt,'column');
 }
 // FA Cup walkover follow-up analysis, separate from the automatic result notice.
 if(acceptedAt>='2026-12-13T14:48:00.000Z'&&!findEntry(s,"analysis:league:fa-cup-chilumba-walkover-2026-12-13")){
  const article={"id":"analysis:league:fa-cup-chilumba-walkover-2026-12-13","sourceFactId":"analysis:league:fa-cup-chilumba-walkover-2026-12-13","type":"column","competition":"faCup2627","club":true,"importance":"high","points":115,"ko":{"title":"싸우지 않고 얻은 8강행… 치주물루, 두 개의 컵대회에서 살아남다","subtitle":"칠룸바 배럭스 불참으로 FA컵 몰수승 확정… 다음 상대는 지역 5부 카롱가 파이리츠, 계속되는 치주물루의 도전","paragraphs":["치주물루 유나이티드가 경기 시작도 전에 대통령배 FA컵 북부 지역 8강 진출을 확정했다.","13일 마삼바 아시야나 그라운드에서 열릴 예정이었던 칠룸바 배럭스와의 FA컵 지역 1라운드 경기가 상대팀의 불참으로 취소됐다. 치주물루는 구단 공식 페이스북을 통해 몰수승과 다음 라운드 진출 소식을 전했다.","이로써 치주물루는 음벨와컵에 이어 대통령배 FA컵에서도 첫 관문을 통과하며 두 컵대회에서 모두 우승 도전을 이어가게 됐다.","■ 까다로운 상대를 경기 없이 넘었다","칠룸바는 결코 만만한 상대가 아니었다. 리그에서 치주물루와 승격 경쟁을 펼치고 있으며, 안정적인 수비력을 바탕으로 꾸준히 성적을 내온 구단이다.","지난 10월 리그 맞대결에서는 치주물루가 4-0 대승을 거뒀지만, 과거 컵대회에서는 오히려 칠룸바를 상대로 고전했다. 단판 승부라는 특성까지 고려하면 상당히 부담스러운 첫 경기였다.","결과적으로 치주물루는 이번 대회 초반의 까다로운 고비를 체력 소모와 부상 위험 없이 넘어섰다. 다만 칠룸바가 경기에 불참한 구체적인 이유는 아직 확인되지 않았다.","■ 맥팔른의 새로운 실험은 다음 기회로","경기 결과만 놓고 보면 만족스럽지만, 전술적인 측면에서는 아쉬움도 남는다.","맥팔른 감독은 이날 선발 명단에서 지난 친테체전 4-1 대승을 이끌었던 4-4-2 포메이션을 다시 선택했다. 티모시 카타파(TK)와 디자이어 에노시의 투톱을 유지하면서 측면과 수비진에 변화를 줬다.","특히 친테체전에서 가능성을 보여준 투톱 조합이 수비적으로 안정된 칠룸바를 상대로도 통할지가 이번 경기의 주요 관전 포인트였다.","디자이어 영입 이후 치주물루의 공격 전개가 얼마나 달라졌는지, 기존 4-2-3-1의 한계를 새로운 전술로 극복할 수 있을지 확인할 좋은 기회였다. 그러나 경기가 열리지 않으면서 이러한 질문에 대한 답은 다음 경기로 미뤄졌다.","■ 다음 상대는 5부 리그… 나쁘지 않은 대진운","치주물루의 다음 상대는 카롱가 파이리츠 FC다. 구단 발표에 따르면 카롱가 지역 5부 리그에서 경쟁하는 팀이다.","3부 리그에 해당하는 NRFA 리그 원에서 상위권을 달리고 있는 치주물루로서는 소속 리그 수준만 놓고 보면 상대적으로 유리한 대진이다.","카롱가 파이리츠는 지역 1라운드에서 치펠렘베를 꺾고 올라왔다. 이미 앞선 관문들을 통과한 만큼 단순히 하부 리그 소속이라는 이유로 가볍게 볼 상대는 아니다.","다만 리그 상위권 경쟁자인 칠룸바를 넘어 하부 리그 팀을 상대하게 됐다는 점에서 치주물루의 FA컵 초반 대진 흐름은 긍정적이다.","카롱가 파이리츠전까지 승리한다면 북부 지역 4강에 진출하게 된다. 지역 2라운드는 기존 대진표 기준 12월 27일 한국시간 오후 10시에 열릴 예정이다.","■ 체력을 아낀 치주물루, 그러나 실전 감각은?","두 개의 컵대회와 리그를 동시에 소화해야 하는 치주물루에 이번 몰수승은 일정 관리 측면에서 호재다.","선수들의 체력을 보존할 수 있게 됐고, 부상과 경고 누적 위험도 피했다. 맥팔른 감독 역시 다음 경기를 준비하는 데 집중할 수 있게 됐다.","하지만 치주물루의 특수한 환경을 고려하면 무조건 좋은 일이라고만 평가하기는 어렵다.","섬을 연고로 하는 치주물루는 상대팀의 원정 불참으로 리그에서도 몰수승을 거두는 경우가 있다. 이러한 상황에서 컵대회는 부족한 실전 감각을 유지하고 새로운 선수들과 기존 선수들의 조직력을 끌어올릴 중요한 기회다.","특히 최근 합류한 디자이어와 기존 공격진의 호흡을 맞추고, 새로운 포메이션을 정착시키기 위해서는 실제 경기 경험이 필요하다.","이번 몰수승은 체력 관리에는 도움이 됐지만, 경기력 향상이라는 측면에서는 얻지 못한 것도 분명히 존재한다.","■ 칠룸바의 탈락, 리그 우승 경쟁에는 또 다른 변수","치주물루의 FA컵 진출이 반드시 리그 우승 경쟁에도 일방적으로 유리한 것은 아니다.","칠룸바는 앞서 음벨와컵에서도 카포톨로라에 1-3으로 패해 탈락했다. 이번 FA컵 탈락으로 두 컵대회 일정을 모두 마치게 됐다.","이제 칠룸바는 리그에 집중할 수 있다. 치주물루와 승격 경쟁을 벌이는 직접적인 경쟁팀이라는 점에서 간과할 수 없는 변화다.","치주물루가 두 컵대회에서 계속 승리할수록 칠룸바는 상대적으로 더 많은 휴식과 리그 경기 준비 시간을 확보할 수 있다.","물론 치주물루 역시 이번 몰수승으로 실질적인 경기 부담을 줄였다. 앞으로는 단순한 경기 수보다 실제 경기 소화량과 본토 이동 부담, 선수단의 체력 관리가 더욱 중요한 변수가 될 전망이다.","■ 세 개의 무대, 아직 끝나지 않은 가능성","치주물루는 현재 리그 원과 대통령배 FA컵, 음벨와컵에서 모두 경쟁을 이어가고 있다.","리그에서는 선두 치바비를 추격하고 있으며, 두 컵대회에서는 모두 첫 관문을 넘어섰다. 어느 하나의 대회도 아직 포기해야 할 상황은 아니다.","친테체전 대승을 통해 보여준 공격력과 디자이어의 합류, 맥팔른 감독의 전술 변화는 치주물루의 남은 시즌을 기대하게 만드는 요소다.","이번 FA컵 승리는 경기력으로 만들어낸 승리는 아니었다. 그러나 대회에서 살아남았다는 사실만큼은 분명하다.","이제 중요한 것은 이번에 아낀 체력과 준비 시간을 다음 경기에서 얼마나 효과적으로 활용하느냐다.","치주물루의 연말 일정은 여전히 도전적이다. 하지만 동시에 다양한 가능성이 열려 있다. 치주물루의 도전은 계속된다.","자료: 치주물루 유나이티드 공식 페이스북 발표 및 UTD 경기 데이터베이스. 칠룸바전 3-0은 사이트의 몰수 경기 기록 기준으로, 실제 경기 득점은 아니다. 카롱가 파이리츠전 경기장은 미정이다."]},"en":{"title":"Through without kicking a ball: Chizumulu survive in both cups","subtitle":"Chilumba Barracks no-show sends United into the regional quarter-finals; fifth-tier Karonga Pirates await","paragraphs":["Chizumulu United have reached the northern regional quarter-finals of the Presidential FA Cup before a ball was kicked. Their first-round tie against Chilumba Barracks, scheduled for 13 December at Masamba Asiyana Ground, was cancelled after the opposition failed to appear. The club confirmed the walkover and progression on its official Facebook page.","Having beaten Chintheche 4–1 in the M’mbelwa Cup, United remain in contention in both cup competitions.","■ A difficult opponent bypassed","Chilumba are direct promotion rivals with a strong defensive record. Although United won their October league meeting 4–0, previous cup encounters were difficult. A single-elimination tie posed a meaningful early obstacle.","United have cleared that obstacle without on-field fatigue or injury risk. The specific reason for Chilumba’s absence has not been confirmed.","■ McFarlane’s tactical experiment must wait","The announced lineup retained the 4-4-2 that produced the Chintheche victory, with Timothy Katapa and Desire Enosi up front and changes to the flanks and defence.","Facing a defensively stable opponent would have been an opportunity to test whether the new partnership could overcome limitations of the previous 4-2-3-1. Those questions remain unanswered.","■ A promising draw, but no room for complacency","United next face Karonga Pirates FC, who, according to the club announcement, compete in the Karonga regional fifth division. United’s position near the top of the third-tier NRFA League One suggests an advantage in nominal league level, not a guaranteed victory.","Pirates advanced past Chipelembe in the first regional round and have already navigated earlier hurdles. A lower-division opponent should not be underestimated in knockout football.","Victory would send United into the northern regional semi-finals. The existing fixture list schedules the tie for 27 December at 15:00 CAT (22:00 KST); the venue is yet to be confirmed.","■ Rest versus match sharpness","With three competitions to manage, avoiding a competitive match saves energy and eliminates the immediate risk of match injuries and cautions. McFarlane can focus on the next fixture.","Yet the island club faces an unusual trade-off: league walkovers can already reduce competitive minutes. Cup matches offer valuable opportunities for new players to integrate, partnerships to develop and tactical systems to settle. The walkover therefore provides rest but no evidence of improved performance.","■ Chilumba’s elimination changes the league picture","Chilumba had already lost 1–3 to Kapotolora in the M’mbelwa Cup. Their FA Cup exit leaves them free to concentrate on the league, where they are direct rivals to United.","The longer United remain in both cups, the more preparation and recovery time Chilumba may enjoy in comparison. This particular walkover reduces United’s actual match burden, however. Real competitive minutes, mainland travel and squad management matter more than a simple count of scheduled fixtures.","■ Three fronts, opportunities remain","United continue to compete in League One and both cups, pursuing leaders Chibavi while remaining alive in each knockout competition. The Chintheche victory, Enosi’s arrival and McFarlane’s tactical changes offer reasons for optimism.","This was not a victory earned through performance on the pitch, but progression is real. The challenge now is to use the saved energy and preparation time effectively. A demanding year-end schedule also brings opportunities. United’s challenge continues.","Sources: official Chizumulu United Facebook announcement and UTD match database. The 3–0 score is the site's administrative walkover convention, not goals scored in play. The Karonga Pirates venue remains unconfirmed."]},"links":[],"teams":["Chizumulu United FC","Chilumba Barracks FC","Karonga Pirates FC"],"eventDate":"2026-12-13","videoUploadedAt":null,"evidence":{"asOf":"2026-12-13","kind":"dated-editorial","conditional":true}};
  article.evidenceHash=fingerprint(article.evidence);
  putRaw(s,null,article,acceptedAt,'column');
 }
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

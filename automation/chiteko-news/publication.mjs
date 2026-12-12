import {promotionEvidence} from './promotion-engine.mjs';
// 3-H durable checkpoint and staged feed; never enables a production publisher.
import {MAX_FEED_BYTES} from '../../chiteko-public-feed.js';
import {createHash} from 'node:crypto';
import {fingerprint,snapshot} from './engine.mjs';
import {assertLedger,emptyLedger,reconcile} from './ledger.mjs';
import {projectNews} from './popup-projection.mjs';
import {reconcileRss,validateRssHealth} from './rss-recovery.mjs';
import {maintainHybridRevisions,validateHybridState} from './hybrid-runner.mjs';
import {projectInstagramPublication,validateInstagramPublication} from './instagram-production.mjs';
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const clone=v=>JSON.parse(JSON.stringify(v));
export const bytesHash=v=>createHash('sha256').update(v).digest('hex');
export const emptyCheckpoint=()=>({version:1,sequence:0,sourceCommit:null,ledger:emptyLedger(),rssInitialized:false,rssCutoff:null,rssLastSuccess:null,stage:null,receipt:null});
export function validateCheckpoint(s){
 if(s?.version!==1||!Number.isSafeInteger(s.sequence)||s.sequence<0||(s.sequence>0&&!sha(s.sourceCommit))||typeof s.rssInitialized!=='boolean'||(s.rssInitialized&&(!utc(s.rssCutoff)||!utc(s.rssLastSuccess)||s.rssCutoff>s.rssLastSuccess)))throw Error('Invalid checkpoint');
 assertLedger(s.ledger);
 validateHybridState(s.hybridEditorial);
 validateInstagramPublication(s.instagram);
 if(s.rssHealth!==undefined)validateRssHealth(s.rssHealth,s.rssLastSuccess,s.ledger.snapshot?.observedAt);
 if(s.firstPublished!==undefined){
  if(!s.firstPublished||typeof s.firstPublished!=='object'||Array.isArray(s.firstPublished))throw Error('Invalid first-publication history');
  const accepted=new Map(s.ledger.articles.map(article=>[article.id,article.publishedAt]));
  for(const {article} of s.instagram?.articles??[])accepted.set(article.id,article.acceptedAt);
  for(const [id,at] of Object.entries(s.firstPublished)){
   if(!utc(at)||!accepted.has(id)||accepted.get(id)>at)throw Error('Invalid first-publication history');
  }
 }
 if(s.publicationReceipt&&(!hash(s.publicationReceipt.digest)||!hash(s.publicationReceipt.revision)||
  !sha(s.publicationReceipt.sourceCommit)||!sha(s.publicationReceipt.pagesCommit)||
  !utc(s.publicationReceipt.availableAt)||!utc(s.publicationReceipt.deployedAt)||
  s.publicationReceipt.deployedAt>s.publicationReceipt.availableAt||
  !['runId','jobId','deploymentId','statusId'].every(key=>Number.isSafeInteger(s.publicationReceipt[key])&&s.publicationReceipt[key]>0)))throw Error('Invalid Pages receipt');
 if(s.stage&&(!hash(s.stage.digest)||!sha(s.stage.sourceCommit)||!utc(s.stage.generatedAt)||s.stage.digest!==bytesHash(s.stage.body)||s.stage.sourceCommit!==s.sourceCommit))throw Error('Invalid staged feed');
 if(s.receipt&&(!hash(s.receipt.digest)||!sha(s.receipt.sourceCommit)||!sha(s.receipt.pagesCommit)||!utc(s.receipt.availableAt)))throw Error('Invalid receipt');
 if(s.stage?.publication){
  const {body,digest,revision}=s.stage.publication;
  if(typeof body!=='string'||!hash(digest)||bytesHash(body)!==digest||!hash(revision))throw Error('Invalid reserved publication');
  const feed=JSON.parse(body);
  if(feed.preview!==false||feed.sourceCommit!==s.sourceCommit||feed.generatedAt!==s.stage.generatedAt||
   !Number.isSafeInteger(feed.publicationId)||feed.publicationId<=0||feed.publicationId>s.sequence)throw Error('Invalid reserved publication metadata');
 }
 return s;
}
function pendingStage(state){
 const {stage,receipt,publicationReceipt}=state;
 if(!stage)return false;
 if(stage.publication)return publicationReceipt?.digest!==stage.publication.digest;
 return receipt?.digest!==stage.digest||receipt?.sourceCommit!==stage.sourceCommit||receipt?.availableAt<stage.generatedAt;
}

function stripArticle(a){
 // Explicit public allowlist; never serialize history, review records, aliases, or evidence payloads.
 return {id:a.id,status:a.status,type:a.type,competition:a.competition,club:!!a.club,importance:a.importance,points:a.points,
  publishedAt:a.publishedAt,updatedAt:a.updatedAt,visibleSince:a.visibleSince,ko:a.ko,en:a.en,...(a.hybridCopy?{hybridCopy:true}:{}),...(a.figures?.length?{figures:a.figures}:{}),links:a.links||[],teams:a.teams||[],eventDate:a.eventDate||null,videoUploadedAt:a.videoUploadedAt||null};
}
export function prepare(state,{source,sourceCommit,observedAt,acceptedAt=observedAt,rss,reviewedBackfill,reviewedMatches=[],recoverMissingClub=false,editorialReports=false,promotionEnabled=false,promotionEngines=null,sourceComplete=false,verifyAncestry,rollbackHybrid=false}={}){
 validateCheckpoint(state);
 if(!sha(sourceCommit)||!utc(observedAt)||!utc(acceptedAt)||sourceComplete!==true||!source||!Array.isArray(source.leagueData)||source.leagueData.length!==15||!Array.isArray(source.cups)||!source.roundsData||!source.scheduledRounds)throw Error('Verified complete source required');
 if(state.sourceCommit&&sourceCommit!==state.sourceCommit&&verifyAncestry?.(state.sourceCommit,sourceCommit)!==true)throw Error('Stale or unrelated source commit');
 if(state.ledger.snapshot&&observedAt<state.ledger.snapshot.observedAt)throw Error('Stale observation');
 if(pendingStage(state))throw Error('Unconfirmed stage; recover the reserved feed or abandon an offline preview');
 const next=clone(state);
 const videos=reconcileRss(next,{rss,reviewedBackfill,observedAt});
 const snap=snapshot({...source,videos},{previous:state.ledger.snapshot,observedAt});
 if(promotionEnabled)snap.promotion=promotionEvidence(snap,state.ledger.snapshot,source.leagueData,promotionEngines);
 // Guard against accidental partial data reads / destructive changes. Legacy unresolved slots and
 // ambiguous video mappings are known review cases, not automatic evidence of source incompleteness.
 if(snap.issues.some(x=>['conflicting-id','missing-league-id'].includes(x.code)))throw Error('Conflicting official fixture source');
 const league=snap.facts.filter(f=>f.competition==='league');
 if(league.length!==210||league.some(f=>!f.resolved)||new Set(source.leagueData.map(t=>t.nameEn)).size!==15||!['faCup2627','mmbelwaCup'].every(id=>snap.facts.some(f=>f.competition===id)))throw Error('Incomplete season source');
 if(state.ledger.snapshot){
  const ids=new Set(snap.facts.map(f=>f.id));
  if(state.ledger.snapshot.facts.some(f=>f.kind==='match'&&f.resolved&&!ids.has(f.id)))throw Error('Missing previously accepted fixture; review required');
 }
 next.ledger=reconcile(state.ledger,snap,{acceptedAt,teams:source.leagueData,sourceComplete:true,reviewedMatches,recoverMissingClub,editorialReports,playerNames:source.playerDirectory?{directory:source.playerDirectory,aliases:source.nameAliases,squad:source.squadData}:null});
 next.sourceCommit=sourceCommit;
 if(next.hybridEditorial)maintainHybridRevisions(next.ledger,acceptedAt,{rollback:rollbackHybrid});
 next.sequence++;
 return stageFeed(next,{acceptedAt,teams:source.leagueData});
}
export function stageFeed(next,{acceptedAt,teams}){
 const projected=projectNews(next.ledger,{now:acceptedAt,teams});
 // Do not let score-decay or routine scans create a new popup revision.
 const instagram=projectInstagramPublication(next.instagram,acceptedAt);
 const articles=[...projected.articles,...instagram.articles].map(stripArticle);
 const archive=[...projected.archive,...instagram.archive].map(stripArticle);
 const revision=fingerprint({articles,archive});
 const feed={version:1,preview:true,revision,articles,archive,crestByTeam:projected.crestByTeam};
 const body=JSON.stringify(feed)+'\n',digest=bytesHash(body);
 next.stage={digest,body,sourceCommit:next.sourceCommit,generatedAt:acceptedAt};
 return validateCheckpoint(next);
}
// Receipt is a verified observation supplied by a future trusted Pages observer.
// This is not a network check or deployment authorization. Exact staged bytes required.
export function acknowledge(state,{sourceCommit,pagesCommit,availableAt,body}={}){
 validateCheckpoint(state);
 const stage=state.stage;
 if(!stage||stage.publication||sourceCommit!==stage.sourceCommit||!sha(pagesCommit)||!utc(availableAt)||availableAt<stage.generatedAt||typeof body!=='string'||bytesHash(body)!==stage.digest||body!==stage.body)throw Error('Publication receipt mismatch');
 if(!pendingStage(state)&&state.receipt.pagesCommit===pagesCommit)return clone(state);
 const next=clone(state);next.receipt={digest:stage.digest,sourceCommit,pagesCommit,availableAt};next.sequence++;return validateCheckpoint(next);
}
export function abandonStage(state,{expectedDigest,reason}={}){
 validateCheckpoint(state);
 if(!state.stage||state.stage.digest!==expectedDigest||typeof reason!=='string'||!reason.trim()||state.stage.publication||!pendingStage(state))throw Error('Invalid stage abandonment');
 // Preserve ledger and history for replay; never silently roll back accepted data.
 const next=clone(state);next.stage=null;next.sequence++;return validateCheckpoint(next);
}

// Include receipt-backed first-publication metadata in the change detector.
// Keep the legacy fingerprint for feeds with no recorded timestamps.
export function publicationRevision(state){
 const preview=JSON.parse(state.stage.body);
 const ids=[...new Set([...preview.articles,...preview.archive].map(a=>a.id))].sort();
 const firstPublished=ids.filter(id=>state.firstPublished?.[id]).map(id=>[id,state.firstPublished[id]]);
 return fingerprint(firstPublished.length?{preview,firstPublished}:preview);
}

// Explicit opt-in only. Persist the reservation before handing its bytes to a publisher.
export function reservePublication(state){
 validateCheckpoint(state);
 const stage=state.stage;
 if(!stage)throw Error('No feed to reserve');
 if(stage.publication)return clone(state);
 const preview=JSON.parse(stage.body);
 if(preview.preview!==true)throw Error('Invalid preview feed');
 const revision=publicationRevision(state);
 const next=clone(state);
 next.sequence++;
 if(state.publicationReceipt?.revision===revision){
  next.stage=null;
  return validateCheckpoint(next);
 }
 const publicArticle=({publishedAt,...article})=>({
  ...article,acceptedAt:publishedAt,firstPublishedAt:state.firstPublished?.[article.id]??null
 });
 const feed={...preview,preview:false,sourceCommit:stage.sourceCommit,generatedAt:stage.generatedAt,
  publicationId:next.sequence,articles:preview.articles.map(publicArticle),archive:preview.archive.map(publicArticle)};
 const body=JSON.stringify(feed)+'\n';
 if(Buffer.byteLength(body)>MAX_FEED_BYTES)throw Error('Public archive exceeds byte budget');
 next.stage.publication={body,digest:bytesHash(body),revision};
 return validateCheckpoint(next);
}

export function pendingPublication(state){
 validateCheckpoint(state);
 if(!state.stage?.publication||!pendingStage(state))return null;
 return {...state.stage.publication,sourceCommit:state.stage.sourceCommit,generatedAt:state.stage.generatedAt};
}

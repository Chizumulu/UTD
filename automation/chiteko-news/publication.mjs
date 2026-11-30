// 3-H durable checkpoint and staged feed; never enables a production publisher.
import {createHash} from 'node:crypto';
import {fingerprint,snapshot} from './engine.mjs';
import {assertLedger,emptyLedger,reconcile,getArchive} from './ledger.mjs';
import {projectNews} from './popup-projection.mjs';
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const clone=v=>JSON.parse(JSON.stringify(v));
export const bytesHash=v=>createHash('sha256').update(v).digest('hex');
export const emptyCheckpoint=()=>({version:1,sequence:0,sourceCommit:null,ledger:emptyLedger(),rssInitialized:false,rssCutoff:null,rssLastSuccess:null,stage:null,receipt:null});
export function validateCheckpoint(s){
 if(s?.version!==1||!Number.isSafeInteger(s.sequence)||s.sequence<0||(s.sequence>0&&!sha(s.sourceCommit))||typeof s.rssInitialized!=='boolean'||(s.rssInitialized&&(!utc(s.rssCutoff)||!utc(s.rssLastSuccess)||s.rssCutoff>s.rssLastSuccess)))throw Error('Invalid checkpoint');
 assertLedger(s.ledger);
 if(s.stage&&(!hash(s.stage.digest)||!sha(s.stage.sourceCommit)||!utc(s.stage.generatedAt)||s.stage.digest!==bytesHash(s.stage.body)||s.stage.sourceCommit!==s.sourceCommit))throw Error('Invalid staged feed');
 if(s.receipt&&(!hash(s.receipt.digest)||!sha(s.receipt.sourceCommit)||!sha(s.receipt.pagesCommit)||!utc(s.receipt.availableAt)))throw Error('Invalid receipt');
 return s;
}
function stripArticle(a){
 // Explicit public allowlist; never serialize history, review records, aliases, or evidence payloads.
 return {id:a.id,status:a.status,type:a.type,competition:a.competition,club:!!a.club,importance:a.importance,points:a.points,
  publishedAt:a.publishedAt,updatedAt:a.updatedAt,visibleSince:a.visibleSince,ko:a.ko,en:a.en,links:a.links||[],teams:a.teams||[],eventDate:a.eventDate||null,videoUploadedAt:a.videoUploadedAt||null};
}
export function prepare(state,{source,sourceCommit,observedAt,acceptedAt=observedAt,rss,sourceComplete=false,verifyAncestry}={}){
 validateCheckpoint(state);
 if(!sha(sourceCommit)||!utc(observedAt)||!utc(acceptedAt)||sourceComplete!==true||!source||!Array.isArray(source.leagueData)||source.leagueData.length!==15||!Array.isArray(source.cups)||!source.roundsData||!source.scheduledRounds)throw Error('Verified complete source required');
 if(state.sourceCommit&&sourceCommit!==state.sourceCommit&&verifyAncestry?.(state.sourceCommit,sourceCommit)!==true)throw Error('Stale or unrelated source commit');
 if(state.ledger.snapshot&&observedAt<state.ledger.snapshot.observedAt)throw Error('Stale observation');
 if(state.stage&&state.receipt?.digest!==state.stage.digest)throw Error('Unconfirmed stage; retry receipt or explicitly abandon');
 const next=clone(state);
 // First successful RSS read sets an independent baseline, even after initial RSS outage.
 // Existing registered match links survive, but old feed videos do not become new uploads.
 let videos;
 if(rss?.ok===true){
  if(!Array.isArray(rss.videos))throw Error('Invalid RSS result');
  if(!next.rssInitialized){next.rssInitialized=true;next.rssCutoff=observedAt;}
  next.rssLastSuccess=observedAt;
  const oldIds=new Set((state.ledger.snapshot?.facts||[]).filter(f=>f.kind==='video').map(f=>f.videoId));
  videos=rss.videos.filter(v=>oldIds.has(v.id)||Date.parse(v.published)>Date.parse(next.rssCutoff));
 }
 const snap=snapshot({...source,videos},{previous:state.ledger.snapshot,observedAt});
 // Guard against accidental partial data reads / destructive changes. Legacy unresolved slots and
 // ambiguous video mappings are known review cases, not automatic evidence of source incompleteness.
 if(snap.issues.some(x=>['conflicting-id','missing-league-id'].includes(x.code)))throw Error('Conflicting official fixture source');
 const league=snap.facts.filter(f=>f.competition==='league');
 if(league.length!==210||league.some(f=>!f.resolved)||new Set(source.leagueData.map(t=>t.nameEn)).size!==15||!['faCup2627','mmbelwaCup'].every(id=>snap.facts.some(f=>f.competition===id)))throw Error('Incomplete season source');
 if(state.ledger.snapshot){
  const ids=new Set(snap.facts.map(f=>f.id));
  if(state.ledger.snapshot.facts.some(f=>f.kind==='match'&&f.resolved&&!ids.has(f.id)))throw Error('Missing previously accepted fixture; review required');
 }
 next.ledger=reconcile(state.ledger,snap,{acceptedAt,teams:source.leagueData,sourceComplete:true});
 next.sourceCommit=sourceCommit;
 const projected=projectNews(next.ledger,{now:acceptedAt,teams:source.leagueData,limit:8});
 // Do not let score-decay or routine scans create a new popup revision.
 const articles=projected.articles.map(stripArticle),archive=projected.archive.map(stripArticle);
 const revision=fingerprint({articles,archive});
 const feed={version:1,preview:true,revision,articles,archive,crestByTeam:projected.crestByTeam};
 const body=JSON.stringify(feed)+'\n',digest=bytesHash(body);
 next.stage={digest,body,sourceCommit,generatedAt:acceptedAt};
 next.sequence++;
 return validateCheckpoint(next);
}
// Receipt is a verified observation supplied by a future trusted Pages observer.
// This is not a network check or deployment authorization. Exact staged bytes required.
export function acknowledge(state,{sourceCommit,pagesCommit,availableAt,body}={}){
 validateCheckpoint(state);
 const stage=state.stage;
 if(!stage||sourceCommit!==stage.sourceCommit||!sha(pagesCommit)||!utc(availableAt)||availableAt<stage.generatedAt||typeof body!=='string'||bytesHash(body)!==stage.digest||body!==stage.body)throw Error('Publication receipt mismatch');
 if(state.receipt?.digest===stage.digest&&state.receipt?.sourceCommit===sourceCommit&&state.receipt?.pagesCommit===pagesCommit)return clone(state);
 const next=clone(state);next.receipt={digest:stage.digest,sourceCommit,pagesCommit,availableAt};next.sequence++;return validateCheckpoint(next);
}
export function abandonStage(state,{expectedDigest,reason}={}){
 validateCheckpoint(state);
 if(!state.stage||state.stage.digest!==expectedDigest||typeof reason!=='string'||!reason.trim()||state.receipt?.digest===expectedDigest)throw Error('Invalid stage abandonment');
 // Preserve ledger and history for replay; never silently roll back accepted data.
 const next=clone(state);next.stage=null;next.sequence++;return validateCheckpoint(next);
}

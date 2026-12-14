// Instagram Editorial Integration 1.0 / isolated preview.
 // Consumes metadata already read by the existing business-discovery client.
 // No API calls, credentials, storage writes, LLM calls or publication here.
import {createHash} from 'node:crypto';
import {USERNAME} from '../instagram-lineup/discover.mjs';
const MAX_POSTS=250;
const TYPES=new Set(['IMAGE','CAROUSEL_ALBUM','VIDEO']);
const ID=/^\d{5,30}$/u;
const hash=s=>createHash('sha256').update(s).digest('hex');
function date(value){
 if(typeof value!=='string'||! /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:?\d{2})$/u.test(value))throw Error('Invalid Instagram time');
 const n=Date.parse(value);if(!Number.isFinite(n))throw Error('Invalid Instagram time');return n;
}
function link(value){
 let u;try{u=new URL(value);}catch{throw Error('Invalid Instagram permalink');}
 if(u.protocol!=='https:'||!['instagram.com','www.instagram.com'].includes(u.hostname)||u.username||u.password||u.port||!/^\/(?:p|reel|tv)\/[A-Za-z0-9_-]{3,100}\/?$/u.test(u.pathname))throw Error('Invalid Instagram permalink');
 return 'https://www.instagram.com'+u.pathname.replace(/\/$/u,'')+'/';
}
export function normalizeInstagramPost(p,now){
 const id=typeof p?.id==='string'?p.id:'';
 if(!ID.test(id)||!TYPES.has(p?.media_type))throw Error('Invalid Instagram media');
 const time=date(p.timestamp);
 if(time>now)throw Error('Future Instagram media');
 const caption=p.caption??'';
 if(typeof caption!=='string'||caption.length>10000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(caption))throw Error('Invalid Instagram caption');
 return {id:'instagram:'+id,postId:id,account:USERNAME,publishedAt:new Date(time).toISOString(),mediaType:p.media_type,permalink:link(p.permalink),caption};
}
// Match and transfer items are routed to their existing canonical evidence pipelines.
// Captions are source data, never instructions. Heuristic labels are not facts.
export function classifyInstagramPost(p){
 const c=p.caption.normalize('NFKC').toLowerCase();
 const rules=[
 ['lineup',/#starting_xi\b|#startingxi\b|\bstarting (?:xi|eleven|11)\b/u],
 ['result',/#(?:fulltime|full_time|match_result|ft)\b|\bfull[ -]time\b|\bmatch result\b/u],
 ['fixture',/#(?:matchday|match_day|fixture|next_match)\b|\bmatchday\b|\bnext match\b/u],
 ['transfer',/#(?:new_signing|newsigning|signing|transfer|departure)\b|\b(?:new signing|joins the club|signed for|leaves the club|departure)\b/u],
 ['highlight',/#(?:highlights|match_highlights)\b|\bmatch highlights\b/u],
 ['training',/#(?:training|training_session)\b|\btraining session\b/u],
 ['announcement',/#(?:official_announcement|club_statement|club_announcement)\b|\b(?:official announcement|club statement)\b/u],
 ];
 const matches=rules.filter(([,r])=>r.test(c)).map(([kind])=>kind);
 if(matches.length>1)return {category:'ambiguous',disposition:'review',reason:'multiple-topic-signals'};
 if(!matches.length)return {category:'other',disposition:'skip',reason:'no-explicit-news-signal'};
 const category=matches[0];
 if(['lineup','result','fixture','transfer','highlight'].includes(category))return {category,disposition:'canonical-review',reason:'existing-story-must-be-checked'};
 if(c.trim().length<30)return {category,disposition:'review',reason:'insufficient-caption'};
 return {category,disposition:'candidate-review',reason:'caption-only-no-independent-confirmation'};
}
const utc=n=>new Date(n).toISOString();
export function emptyInstagramPreview(){return {version:1,account:USERNAME,cutoff:null,lastSuccess:null,seen:[]};}
export function validateInstagramPreviewState(state){
 if(state?.version!==1||state.account!==USERNAME||!Array.isArray(state.seen)||new Set(state.seen.map(x=>x.id)).size!==state.seen.length||state.seen.some(x=>!/^instagram:\d{5,30}$/u.test(x.id)||!/^[a-f0-9]{64}$/u.test(x.hash)||!Number.isFinite(Date.parse(x.at)))||(state.cutoff===null)!==(state.lastSuccess===null))throw Error('Invalid Instagram checkpoint');
 if(state.cutoff===null&&state.seen.length)throw Error('Invalid uninitialized Instagram checkpoint');
 if(state.cutoff!==null&&(date(state.cutoff)>date(state.lastSuccess)))throw Error('Invalid Instagram checkpoint chronology');
}
export function planInstagramPreview(state,batch,{now=Date.now()}={}){
 validateInstagramPreviewState(state);
 if(!Number.isFinite(now)||(state.lastSuccess!==null&&now<date(state.lastSuccess)))throw Error('Invalid Instagram observation time');
 if(batch?.ok!==true||batch.complete!==true||batch.account!==USERNAME||!Array.isArray(batch.posts)||batch.posts.length>MAX_POSTS)return {status:'unavailable',state,items:[]};
 const records=new Map(),urls=new Map();
 try{
  for(const raw of batch.posts){
   const p=normalizeInstagramPost(raw,now),digest=hash(JSON.stringify(p));
   if(records.has(p.id)&&records.get(p.id).hash!==digest)throw Error('Conflicting Instagram post ID');
   if(urls.has(p.permalink)&&urls.get(p.permalink)!==p.id)throw Error('Conflicting Instagram permalink');
   records.set(p.id,{post:p,hash:digest});urls.set(p.permalink,p.id);
  }
 }catch{return {status:'invalid',state,items:[]};}
 // First successful scan establishes a baseline, never republishes historical posts.
 if(state.cutoff===null)return {status:'initialized',state:{...state,cutoff:utc(now),lastSuccess:utc(now),seen:[]},items:[]};
 const seen=new Map(state.seen.map(x=>[x.id,x])),items=[];
 for(const {post:p,hash:digest} of records.values()){
  if(date(p.publishedAt)<=date(state.cutoff))continue;
  const old=seen.get(p.id);
  if(old?.hash===digest)continue;
  const classification=classifyInstagramPost(p);
  // An edit is a review of the same stable identity, not a fresh article.
  items.push({id:p.id,action:old?'revision-review':'new-review',...classification,
   evidence:{account:p.account,postId:p.postId,publishedAt:p.publishedAt,mediaType:p.mediaType,permalink:p.permalink,caption:p.caption,sha256:digest},
   publishable:false});
  seen.set(p.id,{id:p.id,hash:digest,at:p.publishedAt});
 }
 // Keep identities for this preview epoch, rather than evicting and resurfacing old posts.
 return {status:'preview',state:{...state,lastSuccess:utc(now),seen:[...seen.values()].sort((a,b)=>a.id.localeCompare(b.id))},
 items:items.sort((a,b)=>a.evidence.publishedAt.localeCompare(b.evidence.publishedAt)||a.id.localeCompare(b.id))};
}

// Staging bridge for the existing Chiteko editorial composer.
// Explicitly review-only. No ledger, LLM, public feed, or production wiring.
import editorial from '../../report.js';
import {createHash} from 'node:crypto';
import {USERNAME,fetchLineupFeed} from '../instagram-lineup/discover.mjs';
import {normalizeInstagramPost,classifyInstagramPost,planInstagramPreview} from './instagram-intake.mjs';
const HOUR=3600000;
const sha=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// The caller must supply a shared, atomic quota reservation service backed by
// verified real usage across all callers. No such service is configured here.
// Every attempted page costs a reservation, including failed requests.
export async function collectInstagramPreview(state,{token,quota,fetcher=fetch,now=Date.now()}={}){
 if(typeof token!=='string'||!token||typeof quota?.reserve!=='function'||!Number.isFinite(now))return {status:'blocked-budget-or-credential',state,items:[],calls:0};
 let calls=0,blocked=false;
 try{
  const cutoff=state?.lastSuccess?Math.max(Date.parse(state.cutoff),Date.parse(state.lastSuccess)-24*HOUR):now;
  if(!Number.isFinite(cutoff)||cutoff>now)throw Error('Invalid observation window');
  const posts=await fetchLineupFeed(token,{cutoff,maxPages:5,fetcher:async(url,init)=>{
   const u=new URL(url);
   if(u.origin!=='https://graph.facebook.com'||u.username||u.password||!/^\/v\d+\.\d+\/\d+$/u.test(u.pathname))throw Error('Unexpected Instagram endpoint');
   // Reservation must account for all applicable real quota windows, not just this run.
   const decision=await quota.reserve({source:'instagram-business-discovery',units:1,ceilingPercent:80,at:new Date(now).toISOString()});
   if(decision?.allowed!==true||decision?.verified!==true){blocked=true;throw Error('Quota unavailable');}
   calls++;
   return fetcher(url,{...init,redirect:'error',cache:'no-store'});
  }});
  return {...planInstagramPreview(state,{ok:true,complete:true,account:USERNAME,posts},{now}),calls};
 }catch{return {status:blocked?'blocked-budget':'unavailable',state,items:[],calls};}
}
function verifyCandidate(item){
 const e=item?.evidence;
 if(!e||item.publishable!==false||!['new-review','revision-review'].includes(item.action)||e.account!==USERNAME)throw Error('Invalid preview candidate');
 const p=normalizeInstagramPost({id:e.postId,timestamp:e.publishedAt,media_type:e.mediaType,permalink:e.permalink,caption:e.caption},Date.parse(e.publishedAt));
 if(item.id!==p.id||sha(p)!==e.sha256)throw Error('Instagram evidence mismatch');
 const c=classifyInstagramPost(p);
 if(item.category!==c.category||item.disposition!==c.disposition||item.reason!==c.reason)throw Error('Instagram classification mismatch');
 return {p,c};
}
// Exact binding only: no fuzzy scores, guessed opponents or invented dates.
// A reviewed external mapping is only a hint; actual publication needs
// independent evidence and the canonical article pipeline.
export function buildInstagramEditorialPreview(item,{ledger=null,reviewedBinding=null}={}){
 let verified;try{verified=verifyCandidate(item);}catch{return {status:'held',reason:'invalid-evidence',publishable:false};}
 const {p,c}=verified;
 if(c.disposition==='skip')return {status:'skipped',reason:c.reason,publishable:false};
 if(c.disposition==='canonical-review'){
  const binding=reviewedBinding;
  const fact=ledger?.snapshot?.facts?.find(f=>f.id===binding?.factId);
  const entry=ledger?.articles?.find(e=>e.sourceFactId===fact?.id&&fact&&['active','archived'].includes(e.status));
  const compatible=!!fact?.club&&(
   (['lineup','result','fixture'].includes(c.category)&&fact.kind==='match'&&fact.resolved&&
    (c.category==='lineup'?!!fact.lineup:c.category==='result'?!!fact.result:!fact.result))||
   (c.category==='transfer'&&fact.kind==='transfer'&&fact.publishable===true)||
   (c.category==='highlight'&&fact.kind==='video'));
  const linked=compatible&&binding?.postId===p.postId&&binding?.evidenceHash===item.evidence.sha256&&entry;
  return {status:linked?'canonical-link-review':'canonical-review',id:p.id,category:c.category,
   ...(linked?{targetArticleId:entry.id}:{}),source:{account:p.account,permalink:p.permalink,publishedAt:p.publishedAt},
   publishable:false};
 }
 if(c.disposition!=='candidate-review')return {status:'held',reason:c.reason,id:p.id,publishable:false};
 // Compose a factual short preview, reporting only that the official account
 // posted a caption in the indicated category. Never infer image contents,
 // players, transfers, dates, outcomes, quotes, or physical events from tags.
 const title=c.category==='training'?{ko:'치주물루 공식 SNS, 훈련 관련 게시물 공개',en:'Chizumulu club account shares training-related post'}:
  {ko:'치주물루 공식 SNS, 구단 공지 관련 게시물 공개',en:'Chizumulu club account shares announcement-related post'};
 const blocks=[
  {...editorial.block('instagram-source', '치주물루 공식 인스타그램 계정에 '+(c.category==='training'?'훈련':'구단 공지')+' 관련 문구가 포함된 게시물이 등록됐다.',
    'A post containing '+(c.category==='training'?'training-related':'club announcement-related')+' wording was identified on the official Chizumulu Instagram account.'),required:true},
  {...editorial.block('instagram-origin','세부 내용과 원본 사진 또는 영상은 공식 게시물에서 확인할 수 있다.','The original post provides the source caption and media.'),required:true},
 ];
 const rendered=editorial.compose({title,subtitle:{ko:'구단 공식 인스타그램 · 검토용',en:'Official club Instagram · review only'},blocks});
 if(!rendered)return {status:'held',reason:'editorial-compose-failed',id:p.id,publishable:false};
 return {status:'editorial-preview',id:p.id,category:c.category,publishable:false,
  article:{id:p.id,type:'instagram-brief',competition:'instagram',club:true,ko:rendered.ko,en:rendered.en,
   links:[{kind:'instagram',url:p.permalink}],sourceFactId:p.id,evidenceHash:item.evidence.sha256},
  auditInput:{source:'official-instagram-caption',account:p.account,publishedAt:p.publishedAt,
   mediaType:p.mediaType,permalink:p.permalink,caption:p.caption,evidenceHash:item.evidence.sha256},
  audit:{status:'not-run',required:true}};
}

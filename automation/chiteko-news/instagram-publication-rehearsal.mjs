// Rehearsal-only bridge to the actual Chiteko public feed schema.
// Never calls the publisher or reserves a production publication.
// Review envelopes are supplied by the trusted audit runner, not by a post.
import {verifyCaptionAudit,captionAuditPlan} from './instagram-caption-draft.mjs';
import {selectInstagramMedia} from './instagram-media-preview.mjs';
import {providerFamily,editorialModels} from './hybrid-providers.mjs';
import {validatePublicFeed,validInstagramArticle,MAX_FEED_BYTES} from '../../chiteko-public-feed.js';
import {fingerprint} from './engine.mjs';
const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const held=reason=>({status:'held',reason,publishable:false});
const validProvider=v=>typeof v==='string'&&Object.hasOwn(editorialModels,v);
export function materializeInstagramReview(item,{draft,review,reviewKey,writerId,auditorId,rights,acceptedAt,prior=null}={}){
 if(!iso(acceptedAt)||!iso(item?.evidence?.publishedAt)||item.evidence.publishedAt>acceptedAt)return held('invalid-acceptance-time');
 if(!validProvider(writerId)||!validProvider(auditorId)||providerFamily(writerId)===providerFamily(auditorId))return held('independent-provider-required');
 const plan=captionAuditPlan(item,draft);
 if(!plan||plan.key!==reviewKey)return held('stale-draft');
 const result=verifyCaptionAudit(item,draft,{key:reviewKey,review});
 if(result.status!=='audited-draft-preview')return held('audit-rejected');
 const id=item.id,source=item.evidence.permalink;
 if(prior&&(prior.id!==id||prior.competition!=='instagram'||!validInstagramArticle(prior)||!iso(prior.acceptedAt)||!iso(prior.updatedAt)||prior.updatedAt>acceptedAt||prior.links[0].url!==source))return held('prior-identity-conflict');
 const media=selectInstagramMedia(item,rights);
 const content={ko:result.copy.ko,en:result.copy.en,links:[{kind:'instagram',url:source}],...(media?{instagramMedia:media}:{})};
 const priorContent=prior?{ko:prior.ko,en:prior.en,links:prior.links,...(prior.instagramMedia?{instagramMedia:prior.instagramMedia}:{})}:null;
 const changed=!prior||fingerprint(content)!==fingerprint(priorContent);
 const article={id,status:prior?.status??'active',type:'instagram-brief',competition:'instagram',club:true,importance:'medium',points:55,
  acceptedAt:prior?.acceptedAt??acceptedAt,firstPublishedAt:prior?.firstPublishedAt??null,
  updatedAt:changed?acceptedAt:prior.updatedAt,visibleSince:prior?.visibleSince??acceptedAt,
  ...content,teams:[],eventDate:null,videoUploadedAt:null};
 if(!validInstagramArticle(article))return held('invalid-public-article');
 return {status:'rehearsal-ready',article,privateReceipt:{evidenceHash:item.evidence.sha256,reviewKey,auditDigest:result.auditDigest,writerId,auditorId},publishable:false};
}
// Explicit rehearsal input only. Clone the existing verified public feed.
// Never modify existing match/transfer/article identities or priority.
export function rehearseInstagramFeed(feed,reviewed,{now}={}){
 validatePublicFeed(feed);
 if(!iso(now)||now<feed.generatedAt||!Array.isArray(reviewed)||reviewed.length>20)throw Error('Invalid rehearsal');
 const next=structuredClone(feed);
 const archive=new Map(next.archive.map(a=>[a.id,a])),active=new Map(next.articles.map(a=>[a.id,a]));
 const ids=new Set(),receipts=[];
 for(const entry of reviewed){
  const id=entry?.item?.id;
  if(typeof id!=='string'||ids.has(id))throw Error('Conflicting Instagram review');
  ids.add(id);
  const prior=archive.get(id)??active.get(id)??null;
  const result=materializeInstagramReview(entry.item,{...entry.review,prior,acceptedAt:now});
  if(result.status!=='rehearsal-ready'){if(prior?.competition==='instagram'){archive.delete(id);active.delete(id);}receipts.push({id,status:'held',reason:result.reason});continue;}
  // Never silently reuse the old approved copy when a changed source was rejected.
  const a=result.article;archive.set(id,a);
  if(a.status==='active'&&Date.parse(now)-Date.parse(a.visibleSince)<3*86400000)active.set(id,a);
  else active.delete(id);
  receipts.push({id,status:'rehearsal-ready',...result.privateReceipt});
 }
 next.articles=[...active.values()];next.archive=[...archive.values()];
 next.revision=fingerprint({articles:next.articles,archive:next.archive});
 next.generatedAt=now;
 // This shadow feed is never handed to the production publisher.
 validatePublicFeed(next);
 if(Buffer.byteLength(JSON.stringify(next))>MAX_FEED_BYTES)throw Error('Rehearsal feed exceeds byte budget');
 return {status:'rehearsal-only',feed:next,receipts,publishable:false};
}

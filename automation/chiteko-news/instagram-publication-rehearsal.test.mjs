import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyInstagramPreview,planInstagramPreview} from './instagram-intake.mjs';
import {captionAuditPlan} from './instagram-caption-draft.mjs';
import {materializeInstagramReview,rehearseInstagramFeed} from './instagram-publication-rehearsal.mjs';
const A='2026-12-05T00:00:00.000Z',B='2026-12-06T00:00:00.000Z',C='2026-12-07T00:00:00.000Z';
const batch=posts=>({ok:true,complete:true,account:'chizumuluutd',posts});
const s=planInstagramPreview(emptyInstagramPreview(),batch([]),{now:Date.parse(A)}).state;
const raw={id:'123456',caption:'#TRAINING The club reported a training session at Chibavi.',media_type:'IMAGE',timestamp:'2026-12-05T12:00:00Z',permalink:'https://www.instagram.com/p/Abc123/'};
const item=planInstagramPreview(s,batch([raw]),{now:Date.parse(B)}).items[0];
const copy={ko:{title:'치주물루, 치바비에서 훈련',subtitle:'구단 SNS 소식',paragraphs:['구단은 인스타그램에서 치바비 훈련 소식을 전했다.']},en:{title:'Chizumulu trains at Chibavi',subtitle:'Club social update',paragraphs:['The club reported a training session at Chibavi.']}};
const plan=captionAuditPlan(item,copy);
const review={draft:copy,reviewKey:plan.key,writerId:'groq',auditorId:'cloudflare',review:{equivalent:true,units:plan.units.map(u=>({id:u.id,status:'supported',refs:['caption']}))}};
const feed={version:1,preview:false,revision:'a'.repeat(64),sourceCommit:'b'.repeat(40),generatedAt:A,publicationId:1,crestByTeam:{},articles:[],archive:[]};
test('audited copy materializes public schema with explicit rehearsal-only status',()=>{
 const r=rehearseInstagramFeed(feed,[{item,review}],{now:B});
 assert.equal(r.publishable,false);assert.equal(r.status,'rehearsal-only');
 assert.deepEqual(r.feed.articles[0].ko,copy.ko);
 assert.equal(r.feed.articles[0].id,item.id);
 assert.equal(r.feed.articles[0].firstPublishedAt,null);
 assert.equal(r.feed.articles[0].evidence,undefined);
 assert.equal(r.feed.articles[0].instagramMedia,undefined);
 assert.deepEqual(feed.articles,[]);
});
test('unchanged replay preserves identity and timestamps; approved media only',()=>{
 const rights={status:'approved',postId:'123456',source:raw.permalink,assets:[{path:'news-media/instagram/photo.webp'}]};
 const r=rehearseInstagramFeed(feed,[{item,review:{...review,rights}}],{now:B});
 const q=rehearseInstagramFeed(r.feed,[{item,review:{...review,rights}}],{now:C});
 assert.equal(q.feed.archive.length,1);assert.equal(q.feed.articles.length,1);
 assert.deepEqual(q.feed.archive[0],r.feed.archive[0]);
 assert.deepEqual(q.feed.articles[0].instagramMedia.images,['news-media/instagram/photo.webp']);
});
test('stale evidence, same family, rejected claims and duplicate candidates fail closed',()=>{
 for(const bad of [{...review,reviewKey:'bad'},{...review,auditorId:'groq'},{...review,review:{...review.review,equivalent:false}}]){
  assert.equal(materializeInstagramReview(item,{...bad,acceptedAt:B}).status,'held');
  const r=rehearseInstagramFeed(feed,[{item,review:bad}],{now:B});assert.equal(r.feed.articles.length,0);
 }
 assert.throws(()=>rehearseInstagramFeed(feed,[{item,review},{item,review}],{now:B}));
});

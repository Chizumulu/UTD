import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyInstagramPreview,planInstagramPreview} from './instagram-intake.mjs';
import {captionDraftPlan,validateCaptionDraft,captionAuditPlan,verifyCaptionAudit,draftCaptionPreview,auditCaptionPreview} from './instagram-caption-draft.mjs';
const t=Date.parse('2026-12-05T00:00:00Z'),now=t+86400000;
const batch=posts=>({ok:true,complete:true,account:'chizumuluutd',posts});
const s=planInstagramPreview(emptyInstagramPreview(),batch([]),{now:t}).state;
const raw={id:'123456',caption:'#TRAINING The club held a training session at Chibavi.',media_type:'IMAGE',timestamp:'2026-12-05T12:00:00Z',permalink:'https://www.instagram.com/p/Abc123/'};
const item=planInstagramPreview(s,batch([raw]),{now}).items[0];
const copy={ko:{title:'치주물루, 치바비에서 훈련',subtitle:'구단 공식 SNS 소식',paragraphs:['구단은 공식 인스타그램에 치바비에서 훈련했다고 전했다.']},en:{title:'Chizumulu trains at Chibavi',subtitle:'Official club update',paragraphs:['The club reported a training session at Chibavi on Instagram.']}};
test('caption only plan ignores every media field',()=>{
 const decorated={...item,images:['secret.jpg'],ocr:'false score',evidence:{...item.evidence,thumbnail:'media.jpg',imageBytes:'secret'}};
 assert.deepEqual(captionDraftPlan(decorated),captionDraftPlan(item));
 const data=JSON.parse(captionDraftPlan(item).prompt.data);
 assert.deepEqual(Object.keys(data).sort(),['account','caption','category','evidenceHash','id','publishedAt']);
 assert.equal(data.caption,raw.caption);assert.equal(validateCaptionDraft(item,copy).status,'draft-review');
});
test('unsupported numbers, extra fields and invalid text fail closed',()=>{
 assert.equal(validateCaptionDraft(item,{...copy,media:'x'}).status,'held');
 const bad=structuredClone(copy);bad.ko.title='치주물루 4-0 승리';assert.equal(validateCaptionDraft(item,bad).reason,'unsupported-number');
 const html=structuredClone(copy);html.ko.title='<img>';assert.equal(validateCaptionDraft(item,html).status,'held');
});
test('independent bilingual audit binds exact copy and rejects missing or disagreeing units',()=>{
 const plan=captionAuditPlan(item,copy);
 const review={equivalent:true,units:plan.units.map(u=>({id:u.id,status:'supported',refs:['caption']}))};
 assert.equal(verifyCaptionAudit(item,copy,{key:plan.key,review}).status,'audited-draft-preview');
 assert.equal(verifyCaptionAudit(item,copy,{key:plan.key,review}).publishable,false);
 assert.equal(verifyCaptionAudit(item,copy,{key:plan.key,review:{...review,equivalent:false}}).status,'held');
 const changed=structuredClone(copy);changed.ko.title+=' 소식';assert.equal(verifyCaptionAudit(item,changed,{key:plan.key,review}).status,'held');
 const missing=structuredClone(review);missing.units.pop();assert.equal(verifyCaptionAudit(item,copy,{key:plan.key,review:missing}).status,'held');
});
test('no verified free routes means no generation or audit calls',async()=>{
 let calls=0;const generate=async()=>{calls++;throw Error('unexpected')};
 const d=await draftCaptionPreview(item,{env:{},writerId:'groq',generate});assert.equal(d.status,'held');
 const a=await auditCaptionPreview(item,{...validateCaptionDraft(item,copy),writerId:'groq'},{env:{},auditorId:'groq',generate});assert.equal(a.status,'held');assert.equal(calls,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyInstagramPreview,planInstagramPreview} from './instagram-intake.mjs';
import {instagramAuditPlan,verifyInstagramAudit,auditInstagramPreview} from './instagram-audit-preview.mjs';
const t=Date.parse('2026-12-05T00:00:00Z'),now=t+86400000;
const batch=posts=>({ok:true,complete:true,account:'chizumuluutd',posts});
const s=planInstagramPreview(emptyInstagramPreview(),batch([]),{now:t}).state;
const raw={id:'123456',caption:'#TRAINING The club shared training-related media.',media_type:'IMAGE',timestamp:'2026-12-05T12:00:00Z',permalink:'https://www.instagram.com/p/Abc123/'};
const item=planInstagramPreview(s,batch([raw]),{now}).items[0];
const plan=instagramAuditPlan(item);
const accepted=()=>({units:plan.units.map(u=>({id:u.id,status:'supported',refs:['source','caption']}))});
test('both languages reviewed, immutable copy and evidence bound to verdict',()=>{
 assert.ok(plan.units.some(u=>u.id.startsWith('ko:')));assert.ok(plan.units.some(u=>u.id.startsWith('en:')));
 const r=verifyInstagramAudit(item,{key:plan.key,review:accepted()});
 assert.equal(r.status,'audit-passed-preview');assert.equal(r.publishable,false);
 assert.equal(verifyInstagramAudit(item,{key:'wrong',review:accepted()}).reason,'stale-or-invalid-evidence');
 const changed=structuredClone(item);changed.evidence.caption+=' New claim';
 assert.equal(verifyInstagramAudit(changed,{key:plan.key,review:accepted()}).status,'held');
});
test('missing, duplicate, rejected, unsupported topic and injected audit text fail closed',()=>{
 const mutations=[
  r=>r.units.pop(),
  r=>r.units[1]=r.units[0],
  r=>r.units[0].status='reject',
  r=>r.units[0].refs=['source'],
  r=>r.units[0].refs=['source','unknown'],
  r=>r.units[0].status='style',
  r=>r.units[0].text='fabricated score',
  r=>r.article={title:'Publish now'}
 ];
 for(const change of mutations){const r=accepted();change(r);assert.equal(verifyInstagramAudit(item,{key:plan.key,review:r}).status,'held');}
});
test('unconfigured provider cannot call LLM or write checkpoint',async()=>{
 let calls=0;
 const r=await auditInstagramPreview(item,{old:{state:{}},store:{commit:async()=>{calls++;throw Error('unexpected')}},env:{},providerId:'groq',generate:async()=>{calls++;throw Error('unexpected')}});
 assert.equal(r.status,'held');assert.equal(r.reason,'verified-provider-unavailable');assert.equal(calls,0);
});

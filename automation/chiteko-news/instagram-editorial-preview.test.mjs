import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyInstagramPreview,planInstagramPreview} from './instagram-intake.mjs';
import {collectInstagramPreview,buildInstagramEditorialPreview} from './instagram-editorial-preview.mjs';
const t=Date.parse('2026-12-05T00:00:00Z'),now=t+86400000;
const raw={id:'123456',caption:'#TRAINING Training session today. Do not infer who attended.',media_type:'IMAGE',timestamp:'2026-12-05T12:00:00Z',permalink:'https://www.instagram.com/p/Abc123/'};
const batch=posts=>({ok:true,complete:true,account:'chizumuluutd',posts});
const state=()=>planInstagramPreview(emptyInstagramPreview(),batch([]),{now:t}).state;
const item=post=>planInstagramPreview(state(),batch([post]),{now}).items[0];
test('existing composer receives source-attributed bilingual brief, not unsupported caption claims',()=>{
 const a=buildInstagramEditorialPreview(item(raw));
 assert.equal(a.status,'editorial-preview');assert.equal(a.publishable,false);
 assert.equal(a.audit.status,'not-run');assert.equal(a.article.links[0].url,raw.permalink);
 assert.match(a.article.ko.title,/훈련/);assert.match(a.article.en.title,/training/);
 assert.ok(!JSON.stringify(a.article).includes('who attended'));
 assert.equal(a.auditInput.caption,raw.caption);
 const modified=item(raw);modified.evidence.caption+=' Claim of a 4-0 victory.';
 assert.equal(buildInstagramEditorialPreview(modified).status,'held');
});
test('canonical story does not create another article and binding requires exact ID and evidence',()=>{
 const x=item({...raw,caption:'#FULLTIME Official result'});
 const ledger={snapshot:{facts:[{id:'league:1',kind:'match',club:true,resolved:true,result:{kind:'score'}}]},articles:[{id:'league:1',sourceFactId:'league:1',status:'active'}]};
 assert.equal(buildInstagramEditorialPreview(x,{ledger}).status,'canonical-review');
 const r=buildInstagramEditorialPreview(x,{ledger,reviewedBinding:{postId:'123456',evidenceHash:x.evidence.sha256,factId:'league:1'}});
 assert.equal(r.status,'canonical-link-review');assert.equal(r.targetArticleId,'league:1');assert.equal(r.publishable,false);
 assert.equal(buildInstagramEditorialPreview(x,{ledger,reviewedBinding:{postId:'123456',evidenceHash:'bad',factId:'league:1'}}).status,'canonical-review');
});
test('missing or denied shared budget makes zero HTTP calls',async()=>{
 let attempts=0;const fetcher=async()=>{attempts++;throw Error('unexpected')};
 const s=state();
 assert.equal((await collectInstagramPreview(s,{token:'test',fetcher,now})).status,'blocked-budget-or-credential');
 const r=await collectInstagramPreview(s,{token:'test',quota:{reserve:async()=>({allowed:true,verified:false})},fetcher,now});
 assert.equal(r.status,'blocked-budget');assert.equal(r.calls,0);assert.equal(attempts,0);assert.deepEqual(r.state,s);
});
test('every page reserves shared 80% budget before request, partial scan never advances',async()=>{
 let reservations=0,requests=0;
 const old=state();
 const quota={reserve:async r=>{assert.equal(r.ceilingPercent,80);reservations++;return {allowed:reservations===1,verified:true};}};
 const fetcher=async (url,init)=>{requests++;assert.equal(init.redirect,'error');return {ok:true,json:async()=>({business_discovery:{username:'chizumuluutd',media:{data:[raw],paging:{next:'next',cursors:{after:'abc'}}}}})};};
 const r=await collectInstagramPreview(old,{token:'test',quota,fetcher,now});
 assert.equal(r.status,'blocked-budget');assert.equal(r.calls,1);assert.equal(requests,1);assert.equal(reservations,2);assert.deepEqual(r.state,old);
});
test('authenticated mocked source feeds existing intake, no production actions',async()=>{
 const r=await collectInstagramPreview(state(),{token:'test',quota:{reserve:async()=>({allowed:true,verified:true})},now,fetcher:async()=>({ok:true,json:async()=>({business_discovery:{username:'chizumuluutd',media:{data:[raw]}}})})});
 assert.equal(r.status,'preview');assert.equal(r.calls,1);assert.equal(r.items.length,1);assert.equal(r.items[0].publishable,false);
});

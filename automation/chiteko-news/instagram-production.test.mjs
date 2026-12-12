import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverLineups, PREFIX, USERNAME} from '../instagram-lineup/discover.mjs';
import {EDITORIAL_FEED_KEY, EDITORIAL_FEED_PATH, serveEditorialFeed} from '../instagram-lineup/editorial-feed.mjs';
import {readInstagramEditorialFeed, prepareInstagramPublication} from './instagram-production.mjs';
import {captionAuditPlan, validateCaptionDraft} from './instagram-caption-draft.mjs';
import {validatePublicFeed} from '../../chiteko-public-feed.js';
import {readSiteFile} from './site-source.mjs';
import {runPublicationCycle} from './publication-cycle.mjs';
import {emptyCheckpoint, pendingPublication} from './publication.mjs';
import {editorialModels} from './hybrid-providers.mjs';

const time = '2026-12-08T00:00:00.000Z';
const A = Date.parse(time), STEP = 10 * 60000;
const stamp = now => new Date(now).toISOString();
const token = 'editorial-read-token-abcdefghijklmnopqrstuvwxyz';
const post = {id:'123456', media_type:'IMAGE', permalink:'https://www.instagram.com/p/Abc123/',
 timestamp:stamp(A+STEP/2), caption:'#TRAINING The club reported a training session at Chibavi.'};
const copy = {
 ko:{title:'치주물루, 치바비 훈련 소식 공개',subtitle:'구단 인스타그램 소식',paragraphs:['구단은 공식 인스타그램에서 치바비 훈련 소식을 전했다.']},
 en:{title:'Chizumulu reports training at Chibavi',subtitle:'Official club update',paragraphs:['The club reported training at Chibavi on Instagram.']}
};
const snapshot = (now, posts) => ({version:1, account:USERNAME, observedAt:stamp(now), completeSince:time, posts});

test('existing official scanner shares caption metadata with one Meta request and a scoped reader', async () => {
 const kv = new Map([[PREFIX+'cutoff',String(A)]]);
 const env = {INSTAGRAM_LINEUP_ENABLED:'true',UTD_INSTAGRAM_TOKEN:'mock-meta',CHITEKO_INSTAGRAM_FEED_TOKEN:token,
  APPROVALS:{get:async key=>kv.get(key)??null,put:async (key,value)=>kv.set(key,value)}};
 let calls = 0;
 const meta = async () => {
  calls++;
  return Response.json({business_discovery:{username:USERNAME,media:{data:[{...post,media_url:'https://example.test/photo.jpg'}]}}});
 };
 await discoverLineups(env,{now:A+STEP,fetcher:meta});
 assert.equal(calls,1);
 const raw = JSON.parse(kv.get(EDITORIAL_FEED_KEY));
 assert.deepEqual(raw,snapshot(A+STEP,[post]));
 const serve = (url,init) => serveEditorialFeed(new Request(url,init),env,(a,b)=>a===b);
 const url = 'https://utd.likey00700.workers.dev'+EDITORIAL_FEED_PATH;
 assert.equal((await serve(url)).status,401);
 assert.equal((await serve(url,{method:'POST',headers:{authorization:'Bearer '+token}})).status,405);
 assert.deepEqual(await readInstagramEditorialFeed(token,serve),raw);
 assert.equal(await readInstagramEditorialFeed('wrong',serve),null);
});

function envFor(mode, now) {
 const expiresAt = stamp(now+30*STEP);
 return {CHITEKO_INSTAGRAM_MODE:mode, GROQ_API_KEY:'fixture-groq', CLOUDFLARE_AI_TOKEN:'fixture-cloudflare',
  CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32), CHITEKO_EDITORIAL_FREE_LIMITS:JSON.stringify({
   groq:{free:true,exclusive:true,model:editorialModels.groq,expiresAt,rpm:30,rpd:1000,tpm:8000,tpd:200000},
   cloudflare:{free:true,exclusive:true,model:editorialModels.cloudflare,expiresAt,rpm:300,neurons:10000}
  })};
}
function harness(mode) {
 const source = readSiteFile();
 let state = emptyCheckpoint(),head = 0, clock = A, data = snapshot(A,[]), draftCalls = 0, auditCalls = 0;
 let audited = true;
 const published = [];
 const store = {read:async()=>({state:structuredClone(state),head}),
  commit:async(next,expected)=>{
   assert.equal(expected.expectedHead,head);
   assert.equal(expected.expectedSequence,state.sequence);
   assert.equal(next.sequence,state.sequence+1);
   state=structuredClone(next);
   head++;
   return {state:structuredClone(state),head};
  }};
 const sourceCommit = 'a'.repeat(40);
 const options = {mode:'rehearsal',store,collect:async({checkpoint})=>({
  source,sourceCommit,observedAt:stamp(clock),sourceComplete:true,rss:{ok:false},verifiedPreviousCommit:checkpoint.sourceCommit
 }),instagram:args=>prepareInstagramPublication({...args,env:envFor(mode,clock),clock:()=>clock,read:async()=>data,
  draft:async(item,{writerId})=>{
   draftCalls++;
   return {...validateCaptionDraft(item,copy),writerId};
  },
  audit:async(item,draft,{auditorId})=>{
   auditCalls++;
   if (!audited) return {status:'held',reason:'shared-free-budget-unavailable'};
   const plan=captionAuditPlan(item,draft.copy);
   return {status:'audited-draft-preview',reviewKey:plan.key,writerId:draft.writerId,auditorId,
    review:{equivalent:true, units:plan.units.map(({id})=>({id,status:'supported',refs:['caption']}))}};
  }}),
  publish:async pending=>{published.push(validatePublicFeed(JSON.parse(pending.body)));},
  verify:async target=>{
   const old=await target.read(),pending=pendingPublication(old.state);
   const feed=published.at(-1);
   if (!feed || !pending || JSON.stringify(feed)+'\n'!==pending.body) return old;
   old.state.sequence++;
   old.state.publicationReceipt={digest:pending.digest,revision:pending.revision,sourceCommit,pagesCommit:sourceCommit,
    deployedAt:stamp(clock),availableAt:stamp(clock),runId:1,jobId:1,deploymentId:1,statusId:1};
   old.state.firstPublished??={};
   for (const row of feed.archive) old.state.firstPublished[row.id]??=stamp(clock);
   return target.commit(old.state,{expectedHead:old.head,expectedSequence:old.state.sequence-1});
  }};
 return {run:()=>runPublicationCycle(options),published,counts:()=>[draftCalls,auditCalls],
  move:(now,posts)=>{clock=now;data=snapshot(now,posts);},
  setAudit:allowed=>{audited=allowed;}};
}

test('shared feed publishes one reviewed caption through the normal cycle and reuses its ID', async () => {
 const h=harness('publish');
 await h.run();
 h.move(A+STEP,[post]);
 h.setAudit(false);
 await h.run();
 assert.deepEqual(h.counts(),[1,1]);
 assert.equal(h.published.at(-1).archive.some(row=>row.id==='instagram:123456'),false);
 h.setAudit(true);
 h.move(A+STEP*2,[post,{...post,id:'223456',permalink:'https://www.instagram.com/p/Xyz123/',caption:'#STARTING_XI Official lineup.'}]);
 assert.equal((await h.run()).status,'confirmed');
 assert.deepEqual(h.counts(),[1,2]);
 const result=h.published.at(-1).archive.filter(row=>row.competition==='instagram');
 assert.equal(result.length,1);
 assert.deepEqual(result[0].ko,copy.ko);
 assert.deepEqual(result[0].links,[{kind:'instagram',url:post.permalink}]);
 assert.ok(!('evidence' in result[0])&&!('instagramMedia' in result[0]));
 h.move(A+STEP*3,[post]);
 await h.run();
 assert.deepEqual(h.counts(),[1,2]);
 assert.equal(h.published.at(-1).archive.filter(row=>row.competition==='instagram').length,1);
});
test('shadow can independently review a caption and never includes it in the staged feed', async () => {
 const h=harness('shadow');
 await h.run();
 h.move(A+STEP,[post]);
 await h.run();
 assert.deepEqual(h.counts(),[1,1]);
 assert.ok(h.published.every(feed=>feed.archive.every(row=>row.competition!=='instagram')));
});

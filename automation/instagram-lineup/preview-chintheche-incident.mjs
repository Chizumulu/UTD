// Incident 47645070623: authenticated read-only replay of the official image.
// This script intentionally has no ingest token, proposal POST, KV or writes.
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {ACCOUNT_ID,USERNAME,selectNewLineups} from './discover.mjs';
import {matchFixture,planLineup} from './plan-lineup.mjs';
import {resolveProductionSlot,resolveFallbackSlot} from './resolve-production.mjs';
import {validateReviewMatches,validatePartialLineup,lineupMessageValues} from './review-message.mjs';
import {applyApprovedLineup} from './apply-lineup.mjs';
const token=process.env.UTD_INSTAGRAM_TOKEN;
if(!token)throw Error('Instagram read credential missing');
const cutoff=Date.parse('2026-12-05T22:00:00Z');
const source=await readFile('data.js','utf8');
const data=runInNewContext(source+'\n;({roundsData,scheduledRounds,cupTournaments,squadData})',{}, {timeout:3000});
const entries=[];let cursor;const seen=new Set();
for(let i=0;i<5;i++){
 const url=new URL('https://graph.facebook.com/v27.0/'+ACCOUNT_ID);
 if(cursor&&!/^[\w-]+$/.test(cursor))throw Error('Invalid paging cursor');
 url.searchParams.set('fields','business_discovery.username('+USERNAME+'){username,media.limit(50)'+(cursor?'.after('+cursor+')':'')+'{id,caption,media_type,media_url,permalink,timestamp}}');
 const res=await fetch(url,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(45000)});
 if(!res.ok)throw Error('Instagram read HTTP '+res.status);
 const profile=(await res.json()).business_discovery;
 if(profile?.username!==USERNAME||!Array.isArray(profile.media?.data))throw Error('Invalid Instagram response');
 entries.push(...profile.media.data);
 const next=profile.media.paging?.next&&profile.media.paging?.cursors?.after;
 if(!next||profile.media.data.some(p=>Date.parse(p.timestamp)<=cutoff))break;
 if(i===4||seen.has(next))throw Error('Incomplete incident scan');
 seen.add(next);cursor=next;
}
const posts=selectNewLineups(entries,cutoff);
const hits=[];
for(const post of posts){
 try{
  const fixture=matchFixture(data,post);
  if(fixture.competition==='mmbelwaCup'&&fixture.fixtureId==='mmbelwa-r1-14'&&fixture.matchDate==='2026-12-06')hits.push({post,fixture});
 }catch(error){
  // Public caption only. JSON encoding prevents workflow-command injection.
  console.log('Unmatched official lineup '+JSON.stringify({postId:post.id,timestamp:post.timestamp,caption:post.caption.slice(0,600),reason:error.message}));
 }
}
if(hits.length!==1)throw Error('Expected exactly one official Chintheche lineup; found '+hits.length);
const {post,fixture}=hits[0];
console.log('Verified source '+JSON.stringify({postId:post.id,timestamp:post.timestamp,permalink:post.permalink,caption:post.caption.slice(0,600),fixture}));
const imageUrl=new URL(entries.find(p=>String(p.id)===post.id).media_url);
if(imageUrl.protocol!=='https:'||!imageUrl.hostname.endsWith('.cdninstagram.com'))throw Error('Unexpected image host');
const image=await fetch(imageUrl,{redirect:'error',signal:AbortSignal.timeout(45000)});
if(!image.ok||!['image/jpeg','image/png','image/webp'].includes(image.headers.get('content-type')?.split(';')[0]))throw Error('Image fetch failed');
const chunks=[];let size=0;
for await(const chunk of image.body){size+=chunk.length;if(size>15*1024*1024)throw Error('Image exceeds limit');chunks.push(Buffer.from(chunk));}
const reader=fileURLToPath(new URL('./read-new-card.py',import.meta.url));
const childEnv={...process.env};delete childEnv.UTD_INSTAGRAM_TOKEN;delete childEnv.LINEUP_INGEST_TOKEN;
const bytes=Buffer.concat(chunks);
if(process.env.LINEUP_PREVIEW_OUTPUT==='/incident-output'){
 await mkdir('/incident-output',{recursive:true});
 const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[image.headers.get('content-type').split(';')[0]];
 await writeFile('/incident-output/official-chintheche.'+extension,bytes);
 // Independent full-pitch text localization for manual geometry review.
 // No automatic formation or player assignment is inferred from this report.
 const geometry=fileURLToPath(new URL('./inspect-card-geometry.py',import.meta.url));
 const report=execFileSync('/usr/bin/python3',[geometry],{input:bytes,encoding:'utf8',timeout:120000,maxBuffer:2*1024*1024,env:childEnv});
 await writeFile('/incident-output/geometry.json',report);
 console.log('Pitch geometry evidence '+report.trim());
}
const ocr=JSON.parse(execFileSync('/usr/bin/python3',[reader],{input:bytes,encoding:'utf8',timeout:900000,maxBuffer:2*1024*1024,env:childEnv}));
if(process.env.LINEUP_PREVIEW_OUTPUT==='/incident-output')await writeFile('/incident-output/ocr-candidates.json',JSON.stringify(ocr,null,2));
console.log('OCR candidate count '+(ocr.candidates??[]).length);
for(const c of ocr.candidates??[]){
 const describe=slot=>{
  const primary=resolveProductionSlot(slot,data.squadData);
  const fallback=primary.number==null?resolveFallbackSlot(slot,data.squadData):null;
  return {votes:slot.votes,names:slot.names,primary,fallback};
 };
 console.log('OCR candidate evidence '+JSON.stringify({layout:c.layout,starters:c.starters.map(describe),bench:c.bench.map(describe)}));
}
const p=planLineup(source,post,ocr);
if(!validatePartialLineup(p)||!validateReviewMatches(p))throw Error('Invalid review evidence');
const review={...p,id:'isolated-preview'};
lineupMessageValues(review,false);lineupMessageValues(review,true);
console.log('Read-only OCR proposal '+JSON.stringify({postId:p.postId,fixtureId:p.fixtureId,formation:p.formation,starters:p.starters,bench:p.bench,reviewMatches:p.reviewMatches,unresolvedSlots:p.unresolvedSlots??[]}));
if(!(p.unresolvedSlots??[]).length){
 // Test existing approval persistence in memory only, never publish or approve.
 const fake={...p,state:'approved',approvedAt:new Date().toISOString()};
 const patched=applyApprovedLineup(source,fake);
 const stored=runInNewContext(patched+'\n;announcedMatchLineups',{}, {timeout:3000})['mmbelwaCup:'+p.fixtureId];
 if(!stored||stored.postId!==p.postId||stored.starters.length!==11||applyApprovedLineup(patched,fake)!==patched)throw Error('In-memory publication replay failed');
 console.log('In-memory approval storage and idempotency PASS; actual approval not sent');
}else console.log('Unresolved slots require real review; no approval or storage attempted');

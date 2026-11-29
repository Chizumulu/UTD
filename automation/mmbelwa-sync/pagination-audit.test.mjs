import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {collectPagination,diagnosePagination,LIMITS} from './pagination-audit.mjs';
const source=readFileSync('data.js','utf8');
const now=Date.parse('2026-12-05T16:00:00Z');
const item=(id,extra={})=>({rawUpdateId:id,sourceTimestamp:'2026-12-05T15:00:00Z',structured:{competition:{code:'nrfa_league_one'},matches:[]},...extra});
const cup=(id,match=false)=>item(id,{latestObservation:{text:"M'mbelwa Cup"},structured:{competition:{code:'mmbelwa_cup'},matches:match?[{homeTeam:'Chizumulu United FC',awayTeam:'Chintheche United FC',roundText:'Round 1',dateText:'2026-12-05',status:'finished',homeScore:2,awayScore:0}]:[]}});
const page=(items,nextCursor)=>({items,nextCursor});
function mock(responses){
 const calls=[];
 const fetcher=async(url,options)=>{calls.push({url,options});const x=responses.shift();if(x instanceof Error)throw x;if(x instanceof Response)return x;if(x===undefined)throw Error('Unexpected request');return Response.json(x);};
 return {calls,fetcher};
}
async function run(responses){const m=mock(responses);const collection=await collectPagination(m);return {...m,collection,report:diagnosePagination(source,collection,{now,origin:'synthetic_test'})};}
test('opaque cursor URL-encoded only; different page and older cup announcement observed',async()=>{
 const token='opaque +/=&?%:secret';
 const x=await run([page([item(10)],token),page([cup(9)],null)]);
 assert.equal(x.calls.length,2);
 assert.equal(new URL(x.calls[1].url).searchParams.get('cursor'),token);
 for(const c of x.calls){assert.equal(new URL(c.url).origin,'https://api.chizumulu.net');assert.equal(new URL(c.url).pathname,'/v1/structured');assert.equal(new URL(c.url).searchParams.get('limit'),'40');assert.equal(c.options.method,'GET');assert.equal(c.options.redirect,'error');}
 assert.equal(x.report.nextPageObserved,true);assert.equal(x.report.recoveredAnnouncements,1);assert.equal(x.report.stop,'cursor_end');
 assert.equal(x.report.verificationComplete,false);assert.equal(x.report.productionRecoveryVerified,false);
 assert.ok(!JSON.stringify(x.report).includes(token));
});
test('later compatible match is observation not an approved production transaction',async()=>{
 const x=await run([page([item(10)],'a'),page([cup(9,true)],null)]);
 assert.equal(x.report.recoveredMatchRows,1);assert.equal(x.report.writeAllowed,false);assert.equal(x.report.dispatchAllowed,false);
 assert.equal(x.report.pages[1].rows[0].fixtureIds[0],'mmbelwa-r1-14');
 assert.equal(x.report.historyComplete,false);
});
test('overlap counted once, identical source not treated as new recovery',async()=>{
 const x=await run([page([cup(10),item(11)],'a'),page([cup(10),cup(9)],null)]);
 assert.equal(x.report.uniqueSourceIds,3);assert.deepEqual(x.report.duplicateSourceIds,['10']);assert.equal(x.report.recoveredAnnouncements,1);
});
test('changed duplicate source across pages excluded from recovery even when first seen on earlier page',async()=>{
 const x=await run([page([item(10)],'a'),page([cup(9)],'b'),page([cup(9,true),item(8)],null)]);
 assert.deepEqual(x.report.conflictingSourceIds,['9']);assert.equal(x.report.recoveredAnnouncements,0);assert.equal(x.report.recoveredMatchRows,0);
 assert.equal(x.report.status,'pagination_not_confirmed');
});
test('server ignoring cursor with different metadata stops repeated ID set',async()=>{
 const x=await run([page([item(10)],'a'),page([item(10)],'b')]);
 assert.equal(x.report.stop,'repeated_page');assert.equal(x.report.nextPageObserved,false);assert.equal(x.calls.length,2);
});
test('repeated cursor stops with distinct page, never loops',async()=>{
 const x=await run([page([item(10)],'a'),page([item(9)],'a')]);
 assert.equal(x.report.stop,'repeated_cursor');assert.equal(x.calls.length,2);
});
test('zero new IDs and repeated cursor do not keep fetching',async()=>{
 const x=await run([page([item(10),item(9)],'a'),page([item(10)],'b')]);
 assert.equal(x.report.stop,'no_new_source_ids');assert.equal(x.report.nextPageObserved,false);
});
test('page and HTTP budget cap all requests, only one total retry',async()=>{
 const responses=[new Response('',{status:503}),...Array.from({length:5},(_,i)=>page([item(10-i)],'c'+i))];
 const x=await run(responses);assert.equal(x.report.stop,'page_limit');assert.equal(x.calls.length,LIMITS.maxRequests);assert.equal(x.report.pages.length,LIMITS.maxPages);
 assert.equal(x.report.retryUsed,true);
 const y=await run([new Response('',{status:503}),new Response('',{status:503})]);assert.equal(y.report.status,'diagnostic_error');assert.equal(y.calls.length,2);
});
test('invalid envelope/cursor, missing ID, and empty page with cursor stop',async()=>{
 for(const [value,stop] of [[{items:null},'invalid_envelope'],[page([item(1)],{}),'invalid_cursor'],[page([item(1)],'x'.repeat(2049)),'invalid_cursor'],[page([{}],'a'),'unverified_source_ids'],[page([],'a'),'empty_page_with_cursor'],[{items:[item(1)]},'missing_cursor_field']]){
  const x=await run([value]);assert.equal(x.report.stop,stop);assert.equal(x.calls.length,1);assert.equal(x.report.verificationComplete,false);
 }
});
test('byte budget and invalid JSON fail without raw payload disclosure',async()=>{
 const x=await run([new Response('x'.repeat(LIMITS.maxPageBytes+1))]);assert.equal(x.report.stop,'byte_limit');assert.equal(x.report.status,'diagnostic_error');
 const y=await run([new Response('not-json private sentinel')]);assert.equal(y.report.stop,'invalid_json');assert.ok(!JSON.stringify(y.report).includes('private sentinel'));
});
test('explicit timestamp ranges distinguish older page from merely distinct IDs',async()=>{
 const x=await run([page([item(10)],'a'),page([item(9,{sourceTimestamp:'2026-12-05T12:00:00Z'})],null)]);
 assert.equal(x.report.chronologicalEvidence,true);
 const y=await run([page([item(10)],'a'),page([item(9,{sourceTimestamp:'2026-12-05T15:30:00Z'})],null)]);
 assert.equal(y.report.chronologicalEvidence,false);
});
test('non-retryable HTTP and expired timeout stop; no write or notification',async()=>{
 const x=await run([new Response('',{status:403})]);assert.equal(x.calls.length,1);assert.equal(x.report.stop,'http_failed');
 const m=mock([]),controller=new AbortController();controller.abort();
 const y=await collectPagination({...m,signal:controller.signal});assert.equal(y.stop,'timeout');assert.equal(m.calls.length,0);
});

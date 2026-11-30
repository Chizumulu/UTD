import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {fetchLeagueSupplement} from "./league-scorer-evidence.mjs";

const source = fs.readFileSync(new URL("./worker.js",import.meta.url),"utf8");
const start = source.indexOf("async function runAuthorizedResend(");
const end = source.indexOf("async function scanForCompletedMatches(",start);
assert.ok(start >= 0 && end > start);
const code = source.slice(start,end);
const match = {home:"Team A",away:"Team B",date:"2026-11-28"};

async function check(options,expected,sendsExpected=0) {
  let sends=0;
  const proposal={id:"test-1",home:match.home,away:match.away,matchDate:match.date,matchKey:"test-key",state:"awaiting_confirmation",recordedResult:{homeScore:3,awayScore:0},...options.proposal};
  const memory=new Map([["match:test-key","test-1"],["proposal:test-1",JSON.stringify(proposal)]]);
  if(options.missing)memory.delete("proposal:test-1");
  const env={DIAGNOSTIC_TOKEN:"local-test-token",APPROVALS:{list:async()=>({keys:[{name:"match:test-key"}],list_complete:true}),get:async key=>memory.get(key)??null}};
  const deps={
    constantTimeEqual:(a,b)=>a===b,
    normalizeMatchDate:v=>v,
    normalizeTeamIdentity:v=>String(v).toLowerCase(),
    loadRecordedFixtures:async()=>Object.assign([],{scorerHistory:{}}),
    isRecordedFixture:()=>options.recorded!==false,
    leagueProposal:()=>true,
    latestLeagueRows:async()=>{
      if(options.outage)throw Error("mock_api_outage");
      if(options.changedKV)memory.set("proposal:test-1",JSON.stringify({...proposal,state:"approved"}));
      return [];
    },
    uniqueRecordedFixture:()=>({}),
    buildLeagueProposal:()=>proposal,
    recordedLeagueCorrection:()=>proposal,
    approvalAllowed:()=>options.valid!==false,
    sameRecordedResult:()=>options.changed!==true,
    scorerFingerprint:()=>"test-fingerprint",
    sendApprovalMessage:async(p,e,o)=>{assert.equal(o.confirmation,true);sends++}
  };
  const run=new Function(...Object.keys(deps),code+"\nreturn runAuthorizedResend;")(...Object.values(deps));
  const response=await run(new Request("https://example.test/admin/resend",{method:"POST",headers:{authorization:"Bearer "+(options.unauthorized?"wrong":"local-test-token"),"content-type":"application/json"},body:JSON.stringify({confirmationOnly:true,matches:options.duplicate?[match,match]:[match],...options.body})}),env);
  const result=await response.json();
  assert.equal(result.results?result.results.map(x=>x.status).join(","):String(response.status),expected);
  assert.equal(sends,sendsExpected);
}
const cases=[
 ["Dry run",{body:{dryRun:true}},"would_resend_confirmation"],
 ["Confirmation resend",{},"resent",1],
 ["Ordinary recorded fixture",{proposal:{recordedResult:null}},"already_in_data"],
 ["Changed recorded result",{changed:true},"correction_changed_or_unverified"],
 ["Unverified correction",{valid:false},"correction_changed_or_unverified"],
 ["Approved blocked",{proposal:{state:"approved"}},"already_in_data"],
 ["Rejected blocked",{proposal:{state:"rejected"}},"already_in_data"],
 ["Missing proposal",{missing:true},"not_found"],
 ["Duplicate within one request",{duplicate:true},"resent,duplicate_request",1],
 ["KV change during verification",{changedKV:true},"proposal_changed"],
 ["API outage",{outage:true},"502"],
 ["Unauthorized",{unauthorized:true},"401"]
];
for(const [name,options,expected,sends] of cases)test(name,()=>check(options,expected,sends));

test("pagination uses Cloudflare-compatible manual redirects and rejects redirects",async()=>{
 let calls=0;
 const result=await fetchLeagueSupplement({items:[{rawUpdateId:1}],nextCursor:"abc"},{fetcher:async(url,init)=>{
   calls++;assert.equal(init.redirect,"manual");
   return new Response(null,{status:302,headers:{location:"https://example.invalid"}});
 }});
 assert.equal(calls,1);assert.equal(result.stop,"http_error");assert.deepEqual(result.items,[]);
});
test("first-page revalidation rejects a redirect without following it",async()=>{
 const a=source.indexOf("async function latestLeagueRows("),b=source.indexOf("async function reanalyzeRejected(",a);
 assert.ok(a>=0&&b>a);
 const run=new Function("API_URL","fetch",source.slice(a,b)+"\nreturn latestLeagueRows;")("https://example.test",async(url,init)=>{assert.equal(init.redirect,"manual");return new Response(null,{status:302,headers:{location:"https://example.invalid"}})});
 await assert.rejects(run({}),/reanalysis_api_failed/);
});

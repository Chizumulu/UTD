import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import {leagueFinalCandidates,leagueFinalPayload,matchRegisteredLeagueFixture,pollLeagueFinals,LEAGUE_FINAL_MAX_AGE} from "./league-final-notifications.js";
const HOUR=3600000;
const kickoffAt=Date.parse("2026-12-20T13:30:00Z");
const now=kickoffAt+3*HOUR;
const id="utd-2026.ekwendeni-fc.chizumulu-united-fc";
const fixture={fixtureId:id,kickoffAt,kickoffDate:"2026-12-20",homeEn:"Ekwendeni FC",awayEn:"Chizumulu United FC",homeKo:"에크웬데니 FC",awayKo:"치주물루 유나이티드 FC",status:"scheduled",homeScore:null,awayScore:null,forfeit:false};
const official={...fixture,status:"completed",homeScore:2,awayScore:1};
const api={matchId:"provider-final",date:fixture.kickoffDate,lastSeenAt:new Date(now-60000).toISOString(),homeTeam:"Ekwendeni",awayTeam:"Chizumulu Utd",homeScore:2,awayScore:1,status:"full_time"};
const key="league_final_v1:"+id;

function dbHarness(){
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){return {bind(...args){return {
  first:async()=>sqlite.prepare(sql).get(...args),all:async()=>({results:sqlite.prepare(sql).all(...args)}),
  run:async()=>({meta:{changes:sqlite.prepare(sql).run(...args).changes}})
 };}};}};
 const state=()=>{const r=sqlite.prepare("SELECT value FROM app_settings WHERE key=?").get(key);return r?JSON.parse(r.value):null;};
 return {env:{DB},sqlite,state,close:()=>sqlite.close()};
}

test("directly published Ekwendeni result wins over stale or conflicting external results and links to match centre",()=>{
 const result=leagueFinalCandidates([official],[{...api,status:"live",homeScore:2,awayScore:0}],now).get(id);
 assert.deepEqual([result.home,result.away,result.source],[2,1,"published"]);
 assert.match(leagueFinalPayload(result).title,/경기 종료 · 2–1/);
 assert.match(leagueFinalPayload(result).data.url,/#\/match\/id\/utd-2026.ekwendeni/);
 const conflict=leagueFinalCandidates([official],[{...api,awayScore:0}],now).get(id);
 assert.equal(conflict.away,1);
});
test("registered identity is date-bound, unambiguous, handles reversed sides and normalizes FC / Utd",()=>{
 assert.equal(matchRegisteredLeagueFixture([fixture],api).fixture.fixtureId,id);
 const reversed={...api,homeTeam:api.awayTeam,awayTeam:api.homeTeam,homeScore:1,awayScore:2};
 const hit=leagueFinalCandidates([fixture],[reversed],now).get(id);
 assert.deepEqual([hit.home,hit.away],[2,1]);
 assert.equal(matchRegisteredLeagueFixture([fixture],{...api,date:"2026-12-19"}),null);
 assert.equal(matchRegisteredLeagueFixture([fixture,{...fixture,fixtureId:"duplicate"}],api),null);
 assert.equal(matchRegisteredLeagueFixture([fixture],{...api,homeTeam:"Other FC"}),null);
 assert.equal(leagueFinalCandidates([fixture],[{...api,awayScore:null}],now).size,0);
 assert.equal(leagueFinalCandidates([{...fixture,status:"postponed"}],[api],now).size,0);
});
test("forfeit uses administrative result, never a full-time or goal label; historical results have silent recovery",()=>{
 const f={...official,forfeit:true,homeScore:3,awayScore:0};
 assert.match(leagueFinalPayload(leagueFinalCandidates([f],[api],now).get(id)).title,/몰수 결과 · 3–0/);
 assert.equal(leagueFinalCandidates([official],[],kickoffAt+LEAGUE_FINAL_MAX_AGE+1).size,0);
 assert.equal(leagueFinalCandidates([official],[],kickoffAt-1).size,0);
});
test("official-only result during API outage is sent once and later API final or outage does not re-notify",async()=>{
 const h=dbHarness();const calls=[];
 const send=async(_,notification,params)=>{calls.push({notification,params});return {transient:0};};
 try{
  let out=await pollLeagueFinals(h.env,[official],[],now,send);
  assert.ok(out.closed.has(id));assert.equal(h.state().status,"sent");
  await pollLeagueFinals(h.env,[official],[api],now+60000,send);
  out=await pollLeagueFinals(h.env,[],[api],now+120000,send);
  assert.ok(matchRegisteredLeagueFixture(out.fixtures,api));
  assert.ok(out.closed.has(id));assert.equal(calls.length,1);
 }finally{h.close();}
});
test("API final first then official result is the same delivery, even if score later changes",async()=>{
 const h=dbHarness();const calls=[];const send=async(_,n,p)=>{calls.push(p);return {transient:0};};
 try{
  await pollLeagueFinals(h.env,[fixture],[api],now,send);
  await pollLeagueFinals(h.env,[{...official,awayScore:2}],[],now+60000,send);
  assert.equal(calls.length,1);
  assert.equal(calls[0].deliveryId,JSON.stringify(["league-final-v1",id]));
  assert.equal(h.state().createdBefore,Date.parse(api.lastSeenAt));
 }finally{h.close();}
});
test("transient failure stays pending with same key and audience and retries even if both sources disappear",async()=>{
 const h=dbHarness();const calls=[];const send=async(_,n,p)=>{calls.push({n,p});return {transient:calls.length===1?1:0};};
 try{
  await pollLeagueFinals(h.env,[fixture],[api],now,send);
  assert.equal(h.state().status,"pending");
  await pollLeagueFinals(h.env,[],[],now+120000,send);
  assert.equal(h.state().status,"sent");assert.deepEqual(calls[0],calls[1]);
  await pollLeagueFinals(h.env,[official],[],now+180000,send);
  assert.equal(calls.length,2);
 }finally{h.close();}
});
test("old completed API states migrate quietly only for the same fixture's time window",async()=>{
 const h=dbHarness();let calls=0;const send=async()=>{calls++;return {transient:0};};
 const add=(seen)=>h.sqlite.prepare("INSERT OR REPLACE INTO match_states VALUES(?,?,?,?,?,?,?,?,?)").run("old",api.homeTeam,api.awayTeam,2,1,"full_time","90",seen,seen);
 try{
  add(api.lastSeenAt);
  await pollLeagueFinals(h.env,[official],[],now,send);
  assert.equal(calls,0);assert.equal(h.state().status,"sent");
 }finally{h.close();}
 const h2=dbHarness();
 try{
  h2.sqlite.prepare("INSERT INTO match_states VALUES(?,?,?,?,?,?,?,?,?)").run("previous-season",api.homeTeam,api.awayTeam,2,1,"full_time","90",new Date(kickoffAt-60*HOUR).toISOString(),new Date(kickoffAt-60*HOUR).toISOString());
  await pollLeagueFinals(h2.env,[official],[],now,send);
  assert.equal(calls,1);
 }finally{h2.close();}
});
test("real published fixture parser retains confirmed score and excludes previous historical results",()=>{
 const src=readFileSync(new URL("./index.js",import.meta.url),"utf8");
 const data=readFileSync(new URL("../../data.js",import.meta.url),"utf8");
 const names=["readScheduleBlock","readChizumuluFixtures","quotedProperty","fixtureProperty","parseCatKickoff","mergeScheduleFixtures","readLeagueFixtures"];
 const code=names.map(name=>{
  const start=src.indexOf("function "+name+"(");
  const end=src.indexOf("\n}",start);
  assert.ok(start>=0&&end>start,name);
  return src.slice(start,end+2);
 }).join("\n");
 const rows=vm.runInNewContext(code+"\n[...readLeagueFixtures(data,readChizumuluFixtures(readScheduleBlock(data,'scheduledRounds'))).values()]",{data});
 const f=rows.find(f=>f.fixtureId===id);
 assert.ok(f);assert.deepEqual([f.homeScore,f.awayScore,f.forfeit],[2,1,false]);assert.equal(f.status,"completed");
 assert.equal(leagueFinalCandidates(rows,[],now).size,1);
});

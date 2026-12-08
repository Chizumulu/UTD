import {competitionGate} from './competition-gate.mjs';

// This is only a wake-up signal. The serialized Node publisher independently
// re-reads the source, validates identities, scores, penalties and advancement.
const API='https://api.chizumulu.net/v1/structured?limit=40';
const TARGET='https://api.github.com/repos/Chizumulu/UTD/dispatches';
const KEY='mmbelwa:result-dispatch:v1';
const MAX_AGE=12*60*60*1000, RETRY_AFTER=40*60*1000, MAX_ATTEMPTS=2;
const MAX_BYTES=4*1024*1024;
const final=m=>/^(?:full[_ -]?time|ft|finished|final|ended|completed|match[_ -]?ended)$/i.test(String(m.status??''));
const score=n=>Number.isSafeInteger(n)&&n>=0;
let inFlight=false;

export function recentFinalEvidence(items,now){
 if(!Array.isArray(items)||items.length>40)throw Error('invalid_api_shape');
 const signatures=new Set();
 for(const item of items){
  const at=Date.parse(item?.sourceTimestamp??'');
  if(!Number.isFinite(at)||at>now+60000||now-at>MAX_AGE)continue;
  const rows=item?.structured?.matches;
  if(rows==null)continue;
  if(!Array.isArray(rows)||rows.length>200)throw Error('invalid_match_shape');
  for(const m of rows){
   if(!m||typeof m!=='object'||competitionGate(item,m)||!final(m))continue;
   if(typeof m.homeTeam!=='string'||typeof m.awayTeam!=='string'||!m.homeTeam.trim()||!m.awayTeam.trim()||!score(m.homeScore)||!score(m.awayScore))continue;
   // A draw is still evidence: the publisher may find independent PK evidence.
   signatures.add(JSON.stringify([String(item.rawUpdateId??''),m.homeTeam,m.awayTeam,m.homeScore,m.awayScore,m.pso??null,m.dateText??null,m.roundText??null]));
  }
 }
 return [...signatures].sort();
}

export async function dispatchMmbelwaResultsIfDue(env,{fetcher=fetch,now=Date.now(),log=console.log,signal=AbortSignal.timeout(15000)}={}){
 const done=(ok,reason,extra={})=>{const result={ok,reason,...extra};log(JSON.stringify({event:'mmbelwa_result_dispatch',...result}));return result;};
 if(env.MMBELWA_RESULT_DISPATCH_ENABLED==='false')return done(true,'disabled');
 if(!env.GITHUB_TOKEN||String(env.GITHUB_REPOSITORY??'').toLowerCase()!=='chizumulu/utd'||!env.APPROVALS)return done(false,'dispatch_not_configured');
 if(inFlight)return done(true,'scan_in_progress');
 inFlight=true;
 try{
  const response=await fetcher(API,{signal,redirect:'error',headers:{accept:'application/json'}});
  if(!response.ok)return done(false,'source_http_error',{status:response.status});
  const body=await response.text();
  if(body.length>MAX_BYTES)return done(false,'oversized_response');
  const evidence=recentFinalEvidence(JSON.parse(body).items,now);
  if(!evidence.length)return done(true,'no_recent_final_evidence');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(evidence))))).map(b=>b.toString(16).padStart(2,'0')).join('');
  const raw=await env.APPROVALS.get(KEY);
  const prior=raw?JSON.parse(raw):null;
  const same=prior?.hash===hash;
  if(same&&(prior.attempts>=MAX_ATTEMPTS||now-prior.at<RETRY_AFTER))return done(true,'duplicate_or_retry_cooldown',{candidates:evidence.length});
  // Record first to bound retries even on ambiguous network delivery.
  await env.APPROVALS.put(KEY,JSON.stringify({hash,at:now,attempts:same?prior.attempts+1:1}),{expirationTtl:24*60*60});
  const dispatch=await fetcher(TARGET,{method:'POST',signal,redirect:'error',headers:{authorization:'Bearer '+env.GITHUB_TOKEN,accept:'application/vnd.github+json','content-type':'application/json','x-github-api-version':'2022-11-28','user-agent':'utd-mmbelwa-result-dispatch'},body:JSON.stringify({event_type:'mmbelwa-results-observed',client_payload:{evidenceHash:hash}})});
  if(!dispatch.ok)return done(false,'github_dispatch_failed',{status:dispatch.status});
  return done(true,'dispatch_accepted',{candidates:evidence.length});
 }catch{return done(false,'scan_or_dispatch_failed');}
 finally{inFlight=false;}
}

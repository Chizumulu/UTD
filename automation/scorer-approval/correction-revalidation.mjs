// Read-only evidence collection, no mutation, no dispatcher and no fallback.
import {fetchLeagueSupplement,recordedLeagueResults,historicalScorerIndex,recordedLeagueCorrection,buildLeagueProposal,fixtureIdentity,sourceRows,groupLeagueSnapshots,approvalAllowed,sameRecordedResult,scorerFingerprint} from './league-scorer-evidence.mjs';
const api='https://api.chizumulu.net/v1/structured?limit=40',raw='https://raw.githubusercontent.com/Chizumulu/UTD/main/data.js';
const enc=x=>new TextEncoder().encode(x);
async function bounded(r,limit){
 if(!r.ok||!r.body)throw Error('read_failed');
 const reader=r.body.getReader(),parts=[];let n=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){await reader.cancel();throw Error('read_limit')}parts.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(n);let offset=0;for(const x of parts){bytes.set(x,offset);offset+=x.byteLength}
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
export function freshCorrectionTimestamp(checkedAt,requestedAt,now=Date.now()){
 const checked=Date.parse(checkedAt),requested=Date.parse(requestedAt);
 return Number.isFinite(checked)&&Number.isFinite(requested)&&Number.isFinite(now)&&checked>=requested&&checked<=now&&now-checked<=60000;
}
export async function collectCorrectionProof({proposal,epoch,nonce,secret,fetcher=fetch,clock=Date.now}={}){
 try{
  if(!approvalAllowed(proposal)||!proposal.recordedResult||proposal.state!=='awaiting_confirmation'||!Number.isSafeInteger(epoch)||epoch<1||nonce!==proposal.confirmationNonce||typeof secret!=='string'||secret.length<32)return {status:'invalid_context'};
  const request=(url,accept)=>fetcher(url,{method:'GET',headers:{accept},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
  const started=clock();
  const [firstText,recordedSource]=await Promise.all([request(api,'application/json').then(r=>bounded(r,2*1024*1024)),request(raw,'text/plain').then(r=>bounded(r,3*1024*1024))]);
  const first=JSON.parse(firstText);
  if(!Array.isArray(first?.items)||!Object.hasOwn(first,'nextCursor'))return {status:'revalidation_unavailable'};
  const supplement=await fetchLeagueSupplement(first,{fetcher});
  if(!['cursor_end','page_limit'].includes(supplement.stop))return {status:'revalidation_unavailable'};
  const items=[...first.items,...supplement.items],fixtures=recordedLeagueResults(recordedSource),history=historicalScorerIndex(recordedSource,fixtures);
  const matched=fixtures.filter(f=>fixtureIdentity({home:f.home,away:f.away,matchDate:f.date})===fixtureIdentity(proposal));
  if(matched.length!==1)return {status:'revalidation_fixture_ambiguous'};
  const rows=groupLeagueSnapshots(sourceRows(items)).get(fixtureIdentity(proposal))??[];
  const fresh=recordedLeagueCorrection(buildLeagueProposal(rows,history),matched[0],history,clock());
  if(!approvalAllowed(fresh)||!sameRecordedResult(proposal.recordedResult,fresh.recordedResult)||scorerFingerprint(proposal)!==scorerFingerprint(fresh))return {status:'revalidation_changed'};
  // Bind age to start of reads rather than extending it after slow pagination.
  const checkedAt=new Date(started).toISOString();
  if(!freshCorrectionTimestamp(checkedAt,proposal.confirmationRequestedAt,clock()))return {status:'revalidation_stale'};
  const proof={proposalId:proposal.id,epoch,nonce,checkedAt,complete:true,stop:supplement.stop,items,recordedSource};
  const body=enc(JSON.stringify(proof));if(body.length>4*1024*1024)return {status:'revalidation_unavailable'};
  const key=await crypto.subtle.importKey('raw',enc(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=[...new Uint8Array(await crypto.subtle.sign('HMAC',key,body))].map(x=>x.toString(16).padStart(2,'0')).join('');
  return {status:'verified',proof,signature};
 }catch{return {status:'revalidation_unavailable'}}
}

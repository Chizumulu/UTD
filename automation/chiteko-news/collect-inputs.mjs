// 4-C: trusted main source and RSS observation only. No persistence, scheduling or publication.
import {createHash} from 'node:crypto';
import {readSiteSource} from './site-source.mjs';
import {snapshot} from './engine.mjs';
import {collectRss} from './rss-intake.mjs';
import {validateCheckpoint} from './publication.mjs';
const API='https://api.github.com/repos/Chizumulu/UTD/';
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const MAX_DATA=4*1024*1024;
const MAX_JSON=8*1024*1024;
const gitBlobHash=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const digest=b=>createHash('sha256').update(b).digest('hex');
class Retryable extends Error{}
async function readJson(fetcher,path,token,timeoutMs){
 const headers={accept:'application/vnd.github+json'};
 if(token)headers.authorization='Bearer '+token;
 for(let attempt=0;attempt<2;attempt++){
  const ctl=new AbortController();let timer;
  try{
   const task=async()=>{
    let response;
    try{response=await fetcher(API+path,{headers,signal:ctl.signal,redirect:'error',cache:'no-store'});}
    catch{throw new Retryable('Source network failure');}
    if(!response.ok){
     const message='Source HTTP '+response.status;
     if(response.status===429||response.status>=500)throw new Retryable(message);
     throw Error(message);
    }
    if(Number(response.headers.get('content-length'))>MAX_JSON||!response.body)throw Error('Source response size or body invalid');
    const chunks=[];let count=0;
    for await(const chunk of response.body){count+=chunk.byteLength;if(count>MAX_JSON)throw Error('Source response too large');chunks.push(chunk);}
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,count)));
   };
   return await Promise.race([task(),new Promise((_,reject)=>{timer=setTimeout(()=>{ctl.abort();reject(new Retryable('Source request timeout'));},timeoutMs);})]);
  }catch(error){ctl.abort();if(!(error instanceof Retryable)||attempt===1)throw error;}
  finally{clearTimeout(timer);}
 }
}
function verifyFacts(source,observedAt,previous){
 if(source.leagueData?.length!==15||new Set(source.leagueData.map(t=>t.nameEn)).size!==15)throw Error('Incomplete league source');
 const s=snapshot(source,{observedAt,previous:previous??null});
 if(s.issues.some(i=>['conflicting-id','missing-league-id'].includes(i.code)))throw Error('Conflicting fixture source');
 const league=s.facts.filter(f=>f.kind==='match'&&f.competition==='league');
 if(league.length!==210||league.some(f=>!f.resolved)||!['faCup2627','mmbelwaCup'].every(id=>s.facts.some(f=>f.competition===id)))throw Error('Incomplete season source');
 const ids=new Set(s.facts.map(f=>f.id));
 // The Dec 15 NRFA draw replaced the undated Danger Boys–Luviri placeholder.
 // Permit only this retired pairing, only when the confirmed replacement is present.
 const revisedDraw=s.facts.some(f=>f.id==='mmbelwaCup:mmbelwa-r2-8'&&f.resolved&&
  f.home==='Jenda United FC'&&f.away==='Danger Boys FC'&&f.date==='2026-12-19');
 const retiredPlaceholder=f=>revisedDraw&&f.id==='mmbelwaCup:mmbelwa-r2-9'&&
  f.home==='Danger Boys FC'&&f.away==='Luviri FC'&&f.date===null&&f.time===null&&!f.result;
 if(previous?.facts.some(f=>f.kind==='match'&&f.resolved&&!ids.has(f.id)&&!retiredPlaceholder(f)))throw Error('Previously accepted fixture missing');
 return s;
}
export async function collectNewsInputs({checkpoint,token,fetcher=fetch,rssFetcher=fetch,clock=()=>new Date(),timeoutMs=5000,includePredictionSource=false}={}){
 if(checkpoint!==undefined)validateCheckpoint(checkpoint);
 if(token!==undefined&&(typeof token!=='string'||!token||/\s/.test(token)))throw Error('Invalid source credential');
 if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>15000)throw Error('Invalid source timeout');
 const api=path=>readJson(fetcher,path,token,timeoutMs);
 const main=async()=>{
  const r=await api('git/ref/heads/main');
  if(r.ref!=='refs/heads/main'||r.object?.type!=='commit'||!sha(r.object.sha))throw Error('Invalid main ref');
  return r.object.sha;
 };
 for(let round=0;round<2;round++){
  const sourceCommit=await main();
  const previousCommit=checkpoint?.sourceCommit??null;
  if(previousCommit&&previousCommit!==sourceCommit){
   const ancestry=await api('compare/'+previousCommit+'...'+sourceCommit+'?per_page=1');
   if(ancestry.status!=='ahead'||ancestry.merge_base_commit?.sha!==previousCommit)throw Error('Stale or unrelated main source');
  }
  const commit=await api('git/commits/'+sourceCommit);
  if(commit.sha!==sourceCommit||!sha(commit.tree?.sha))throw Error('Source commit mismatch');
  const tree=await api('git/trees/'+commit.tree.sha);
  if(tree.sha!==commit.tree.sha||tree.truncated!==false||!Array.isArray(tree.tree))throw Error('Incomplete source tree');
  const files=tree.tree.filter(x=>x.path==='data.js');
  if(files.length!==1)throw Error('Missing or duplicate data.js');
  const file=files[0];
  if(file.type!=='blob'||file.mode!=='100644'||!sha(file.sha)||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_DATA)throw Error('Invalid data.js object');
  const blob=await api('git/blobs/'+file.sha);
  if(blob.sha!==file.sha||blob.encoding!=='base64'||blob.size!==file.size||typeof blob.content!=='string')throw Error('Source blob metadata mismatch');
  const encoded=blob.content.replace(/[\r\n]/g,'');
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('Invalid source encoding');
  const bytes=Buffer.from(encoded,'base64');
  if(bytes.toString('base64')!==encoded||bytes.length!==file.size||gitBlobHash(bytes)!==file.sha)throw Error('Source blob checksum mismatch');
  const sourceText=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const source=readSiteSource(sourceText);
  const rss=await collectRss({fetcher:rssFetcher,timeoutMs,attempts:2});
  if(await main()!==sourceCommit){if(round===0)continue;throw Error('Main changed during collection; retry next scan');}
  const observedAt=clock().toISOString();
  // RSS content cannot authorize future uploads. Treat this batch as unavailable, not a deletion.
  const validRss=rss.ok&&rss.videos.some(v=>Date.parse(v.published)>Date.parse(observedAt))?{ok:false,videos:undefined,attempts:rss.attempts}:rss;
  const facts=verifyFacts(source,observedAt,checkpoint?.ledger.snapshot);
  return {source,sourceCommit,observedAt,sourceComplete:true,rss:validRss,verifiedPreviousCommit:previousCommit,...(includePredictionSource?{predictionSource:sourceText}:{}),
   evidence:{dataBlobSha:file.sha,dataSha256:digest(bytes),dataBytes:bytes.length,fixtureCount:facts.facts.filter(f=>f.kind==='match').length,issues:facts.issues.map(x=>x.code),rssOk:validRss.ok,rssCount:validRss.ok?validRss.videos.length:null,attempts:round+1}};
 }
}

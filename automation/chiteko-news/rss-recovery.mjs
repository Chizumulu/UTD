import {CHANNEL} from '../youtube-highlights/rss.mjs';

const uploadId=value=>typeof value==='string'&&/^[\w-]{11}$/.test(value);
const utc=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
const maxSilence=24*60*60*1000;
const maxWindow=100;
const maxBackfill=500;
const emptyHealth=()=>({windowIds:[],baselineIds:[],outageSince:null,gap:null});

export function validateRssHealth(health,lastSuccess,snapshotAt){
 const validIds=ids=>Array.isArray(ids)&&ids.length<=maxWindow&&new Set(ids).size===ids.length&&ids.every(uploadId);
 if(!health||!validIds(health.windowIds)||!validIds(health.baselineIds)||
  (health.outageSince!==null&&(!utc(health.outageSince)||health.outageSince>snapshotAt||
   (lastSuccess&&health.outageSince<lastSuccess)))||
  (health.gap!==null&&(!utc(health.gap?.from)||!utc(health.gap.through)||
   health.gap.from>=health.gap.through||!lastSuccess||health.gap.through>lastSuccess))){
  throw Error('Invalid RSS recovery state');
 }
}

function uniqueUploads(rows,limit){
 if(!Array.isArray(rows)||rows.length>limit)throw Error('Invalid RSS upload batch');
 const uploads=new Map();
 for(const row of rows){
  if(!uploadId(row?.id)||row.channel!==CHANNEL||typeof row.title!=='string'||!row.title.trim()||
   typeof row.published!=='string'||!Number.isFinite(Date.parse(row.published)))throw Error('Invalid RSS upload');
  const video={id:row.id,channel:row.channel,title:row.title,published:new Date(row.published).toISOString()};
  const old=uploads.get(video.id);
  if(old&&(old.title!==video.title||old.published!==video.published))throw Error('Conflicting RSS upload');
  uploads.set(video.id,video);
 }
 return uploads;
}

export function reconcileRss(next,{rss,reviewedBackfill,reviewedUploads=[],observedAt}){
 const health=next.rssHealth??=emptyHealth();
 const prior=new Map((next.ledger.snapshot?.facts||[]).filter(f=>f.kind==='video').map(f=>[f.videoId,f]));
 const uploads=new Map();
 if(rss?.ok===true){
  const window=uniqueUploads(rss.videos,maxWindow);
  if([...window.values()].some(video=>video.published>observedAt))throw Error('Future RSS upload');
  if(!next.rssInitialized){
   // The first successful observation is a baseline, even after initial failures.
   next.rssInitialized=true;
   next.rssCutoff=observedAt;
   health.baselineIds=[...window.keys()].sort();
  }else{
   const lastSuccess=next.rssLastSuccess;
   const overlap=health.windowIds.some(id=>window.has(id));
   const longSilence=Date.parse(observedAt)-Date.parse(lastSuccess)>=maxSilence;
   if(observedAt>lastSuccess&&!overlap&&(longSilence||health.windowIds.length>0)){
    health.gap={from:health.gap?.from??lastSuccess,through:observedAt};
   }
  }
  for(const video of window.values())uploads.set(video.id,video);
  health.windowIds=[...window.keys()].sort();
  health.outageSince=null;
  next.rssLastSuccess=observedAt;
 }else if(rss?.ok===false){
  health.outageSince??=observedAt;
 }
 if(reviewedBackfill!==undefined){
  if(!health.gap)throw Error('No recorded RSS gap for backfill');
  for(const video of uniqueUploads(reviewedBackfill,maxBackfill).values()){
   if(video.published<=health.gap.from||video.published>health.gap.through)throw Error('Upload outside recorded RSS gap');
   if(!prior.get(video.id)?.uploadedAt&&!uploads.has(video.id))uploads.set(video.id,video);
  }
 }
 // Explicitly reviewed public uploads can recover a missed item even when RSS is unavailable.
 // Never let this evidence create a baseline, reset health, or override a valid RSS observation.
 if(next.rssInitialized){
  for(const video of uniqueUploads(reviewedUploads, maxBackfill).values()){
   if(video.published>observedAt||video.published<=next.rssCutoff||health.baselineIds.includes(video.id))continue;
   if(!prior.get(video.id)?.uploadedAt&&!uploads.has(video.id))uploads.set(video.id,video);
  }
 }
 // Keep the original upload time once accepted, including when RSS republishes metadata.
 return [...uploads.values()]
  .filter(video=>prior.has(video.id)||(next.rssCutoff&&video.published>next.rssCutoff&&!health.baselineIds.includes(video.id)))
  .map(video=>({...video,published:prior.get(video.id)?.uploadedAt??video.published}));
}

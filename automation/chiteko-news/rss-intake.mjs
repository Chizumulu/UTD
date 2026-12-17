// 3-H read-only RSS intake. No Worker, KV, dispatch, or write.
import {CHANNEL,parseFeed} from '../youtube-highlights/rss.mjs';
export const RSS_URL='https://www.youtube.com/feeds/videos.xml?channel_id='+CHANNEL;
export function readRss(xml){
 if(typeof xml!=='string'||xml.length>2_000_000||!/<feed\b[^>]*>[\s\S]*<\/feed>\s*$/.test(xml)||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Invalid or oversized Atom feed');
 const entries=[...xml.matchAll(/<entry\b[^>]*>[\s\S]*?<\/entry>/g)];
 const metadata=xml.replace(/<entry\b[^>]*>[\s\S]*?<\/entry>/g,'');
 if(/<\/?entry\b/.test(metadata)||entries.some(([entry])=>/<entry\b/.test(entry.slice(6))))throw Error('Partial or invalid feed entries');
 const channel=metadata.match(/<yt:channelId>([^<]+)<\/yt:channelId>/)?.[1];
 // YouTube omits the UC prefix in the feed header but retains it in entry metadata.
 if(channel!==CHANNEL&&channel!==CHANNEL.slice(2))throw Error('Unexpected feed channel');
 const parsed=parseFeed(xml);
 if(entries.length!==parsed.length)throw Error('Partial or invalid feed entries');
 const map=new Map();
 for(const v of parsed){
  if(!v.title.trim()||!Number.isFinite(Date.parse(v.published)))throw Error('Invalid upload metadata');
  if(map.has(v.id)&&JSON.stringify(map.get(v.id))!==JSON.stringify(v))throw Error('Conflicting upload metadata');
  map.set(v.id,v);
 }
 return [...map.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
export async function collectRss({fetcher=fetch,timeoutMs=5000,attempts=2}={}){
 if(!Number.isInteger(attempts)||attempts<1||attempts>3||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>15000)throw Error('Invalid RSS limits');
 const failures=[];
 for(let i=0;i<attempts;i++){
  const ctrl=new AbortController();let timer;
  try{
   const work=async()=>{
    const response=await fetcher(RSS_URL,{signal:ctrl.signal,redirect:'error',cache:'no-store',headers:{accept:'application/atom+xml, application/xml'}});
    if(!response.ok)throw Error('RSS HTTP '+response.status);
    if(Number(response.headers?.get('content-length'))>2_000_000)throw Error('RSS too large');
    if(!response.body?.getReader)throw Error('Missing RSS stream');
    const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,xml='';
    try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>2_000_000)throw Error('RSS too large');xml+=decoder.decode(value,{stream:true});}xml+=decoder.decode();}
    finally{reader.releaseLock();}
    return readRss(xml);
   };
   const videos=await Promise.race([work(),new Promise((_,reject)=>{timer=setTimeout(()=>{ctrl.abort();reject(Error('RSS timeout'));},timeoutMs);})]);
   return {ok:true,videos,attempts:i+1,failures};
  }catch(error){
   ctrl.abort();
   // Only known diagnostic messages are logged; never expose arbitrary fetch errors or URLs.
   const message=error?.message;
   const code=/^RSS HTTP [1-5]\d\d$/.test(message||'')?message:
    ['RSS timeout','RSS too large','Missing RSS stream','Invalid or oversized Atom feed','Partial or invalid feed entries','Unexpected feed channel','Invalid upload metadata','Conflicting upload metadata'].includes(message)?message:'RSS transport or decoding failure';
   failures.push({attempt:i+1,code});
   if(i+1===attempts)return {ok:false,videos:undefined,attempts:i+1,failures};
  }
  finally{clearTimeout(timer);}
 }
}

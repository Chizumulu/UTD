import {createHash} from 'node:crypto';
export const API_URL='https://api.chizumulu.net/v1/structured?limit=40';
const LIMIT=4*1024*1024;
const fail=(reason,status=null)=>({ok:false,reason,httpStatus:status});
export async function fetchAuditSnapshot({fetcher=fetch,signal=AbortSignal.timeout(30000)}={}){
 for(let attempt=0;attempt<2;attempt++){
  let r;
  try{r=await fetcher(API_URL,{method:'GET',redirect:'error',signal,headers:{accept:'application/json'}});}
  catch{if(!attempt&&!signal.aborted)continue;return fail('api_transport_failed');}
  if(!r.ok){
   if(!attempt&&r.status>=500){try{await r.body?.cancel();}catch{}continue;}
   return fail('api_http_failed',r.status);
  }
  const reader=r.body?.getReader();
  if(!reader)return fail('api_empty_body',r.status);
  try{
   const hash=createHash('sha256'),chunks=[];let total=0;
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    total+=value.byteLength;
    if(total>LIMIT){await reader.cancel();return fail('api_response_too_large',r.status);}
    hash.update(value);chunks.push(value);
   }
   if(!total)return fail('api_empty_body',r.status);
   let payload;
   try{payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}
   catch{return fail('api_invalid_json',r.status);}
   return {ok:true,httpStatus:r.status,bytes:total,responseSha256:hash.digest('hex'),payload,attempts:attempt+1};
  }catch{if(!attempt&&!signal.aborted)continue;return fail('api_body_read_failed',r.status);}
  finally{reader.releaseLock();}
 }
 return fail('api_retry_exhausted');
}

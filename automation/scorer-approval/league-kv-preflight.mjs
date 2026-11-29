import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {loadInventory,analyzeInventory,prefixes} from './league-kv-safety.mjs';
const id=v=>typeof v==='string'&&/^[0-9a-f]{32}$/i.test(v);
export function readOnlyCloudflare({account,namespace,token,fetcher=fetch}){
 if(!id(account)||!id(namespace)||typeof token!=='string'||token.length<16||/\s/.test(token))throw Error('invalid_read_only_credentials');
 const root='https://api.cloudflare.com/client/v4/accounts/'+account+'/storage/kv/namespaces/'+namespace;
 const request=async(path)=>{
  const r=await fetcher(root+path,{method:'GET',headers:{authorization:'Bearer '+token,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok||!r.body)throw Error('kv_read_failed_'+r.status);
  const reader=r.body.getReader(),parts=[];let size=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>2*1024*1024){await reader.cancel();throw Error('kv_read_body_limit')}parts.push(value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(size);let off=0;for(const p of parts){bytes.set(p,off);off+=p.byteLength}
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 };
 return Object.freeze({
  async list({prefix,limit,cursor}){
   if(!prefixes.includes(prefix))throw Error('invalid_prefix');
   const q=new URLSearchParams({prefix,limit:String(limit)});if(cursor)q.set('cursor',cursor);
   const x=JSON.parse(await request('/keys?'+q));
   if(x?.success!==true||!Array.isArray(x.result)||!x.result_info||typeof(x.result_info.cursor??'')!=='string')throw Error('kv_rest_list_invalid');
   return {keys:x.result,list_complete:!x.result_info.cursor,cursor:x.result_info.cursor??''};
  },
  async get(keys){
   if(!Array.isArray(keys)||keys.length>25||keys.some(k=>typeof k!=='string'||!prefixes.some(p=>k.startsWith(p))))throw Error('invalid_read_batch');
   const values=new Map();
   // GET-only rather than REST bulk-get POST; bounded sequential reads.
   for(const k of keys)values.set(k,await request('/values/'+encodeURIComponent(k)));
   return values;
  }
 });
}
export function snapshotReader(snapshot){
 if(!snapshot||snapshot.schema!==1||!Array.isArray(snapshot.entries)||snapshot.entries.length>1500)throw Error('invalid_snapshot');
 const data=new Map();
 for(const e of snapshot.entries){
  if(!e||typeof e.key!=='string'||typeof e.value!=='string'||!prefixes.some(p=>e.key.startsWith(p))||data.has(e.key)||e.expiration!=null&&!Number.isFinite(e.expiration))throw Error('invalid_snapshot_entry');
  data.set(e.key,e);
 }
 return Object.freeze({async list({prefix}){return {keys:[...data.values()].filter(e=>e.key.startsWith(prefix)).map(e=>({name:e.key,expiration:e.expiration})),list_complete:true}},async get(keys){return new Map(keys.map(k=>[k,data.get(k)?.value??null]))}});
}
export async function runPreflight(reader,{maxKeys=400,mode='live_read_only'}={}){
 const a=await loadInventory(reader,{all:true,maxKeys}),b=await loadInventory(reader,{all:true,maxKeys});
 const stable=a.values.size===b.values.size&&[...a.values].every(([k,v])=>b.values.get(k)===v&&a.meta.get(k)?.expiration===b.meta.get(k)?.expiration);
 const report={...analyzeInventory(b),mode,stableTwoReads:stable,productionKVAccessed:mode==='live_read_only',actualWrites:0,notifications:0,dispatches:0};
 if(!stable){report.issues.unstable_inventory=1;report.readyForMigrationReview=false;report.rollbackToV1Safe=false;}
 return report;
}
async function main(){
 const args=process.argv.slice(2);let reader,mode,maxKeys;
 if(args.length===1&&args[0]==='--live-read-only'){
  reader=readOnlyCloudflare({account:process.env.KV_PREFLIGHT_ACCOUNT_ID,namespace:process.env.KV_PREFLIGHT_NAMESPACE_ID,token:process.env.KV_PREFLIGHT_READ_TOKEN});mode='live_read_only';maxKeys=400;
 }else if(args.length===2&&args[0]==='--snapshot'){
  const content=await readFile(args[1]);if(content.length>12*1024*1024)throw Error('snapshot_too_large');
  reader=snapshotReader(JSON.parse(content.toString('utf8')));mode='offline_snapshot';maxKeys=1500;
 }else throw Error('explicit_read_only_mode_required');
 const report=await runPreflight(reader,{mode,maxKeys});console.log(JSON.stringify(report,null,2));
 if(!report.readyForMigrationReview)process.exitCode=2;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(()=>{console.error(JSON.stringify({status:'held',reason:'preflight_read_or_validation_failed',deploymentAllowed:false,actualWrites:0}));process.exitCode=1});

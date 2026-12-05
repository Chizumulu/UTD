// Read-only bounded schema inventory. Never translate unverified raw sessions
// into the canonical writer/preview contract. No extra API calls.
import {normalizeName} from './team-registry.mjs';
const norm=v=>typeof v==='string'?v.normalize('NFKC').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim():'';
const signal=/penalt|shoot.?out|\bpso\b|\bpk\b|spot kick/i;
const keySignal=/penalt|shoot.?out|session|period|phase|stage|winner|result|matchid|fixtureid|parentid|status|pso/i;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const safeKey=v=>typeof v==='string'&&/^[a-zA-Z_][a-zA-Z0-9_]{0,59}$/.test(v);
const token=v=>typeof v==='string'&&/^[a-zA-Z0-9 _:-]{1,60}$/.test(v)?v:null;
const safeId=v=>/^\d{1,20}$/.test(String(v??''))?String(v):null;
const score=v=>Number.isSafeInteger(v)&&v>=0;
const inc=(m,k)=>m[k]=(m[k]??0)+1;
function cupOf(item,m){
 const values=[item?.structured?.competition?.code,item?.structured?.competition?.name,m?.competitionCode,m?.competition].filter(v=>typeof v==='string').map(norm);
 const raw=norm(item?.latestObservation?.text);
 const a=values.some(v=>/^(?:nrfa )?mmbelwa cup$/.test(v))||/\bmmbelwa cup\b|\bmmbelwacup\b/.test(raw);
 const b=values.some(v=>/^(?:(?:fam|presidential) )?fa cup$/.test(v))||/\bpresidential fa cup\b|\bfam fa cup\b/.test(raw);
 if(item?.structured?.competition?.conflict||m?.competitionConflict||a&&b||values.some(v=>/league/.test(v)))return 'conflict';
 return a?'mmbelwaCup':b?'faCup2627':null;
}
export function auditPenaltySessions(items,cups=[]){
 const counts={},keys={},states={},rows=[],candidateSources=new Set();
 let totalMatches=0,penaltySignals=0;
 const fixtures=cups.flatMap(c=>(c.rounds??[]).flatMap(r=>(r.matches??[]).map(f=>({...f,cupId:c.id}))));
 function scan(v,path,depth,found){
  if(depth>7||found.length>=80)return;
  if(Array.isArray(v)){for(const x of v.slice(0,20))scan(x,path+'[]',depth+1,found);return;}
  if(!object(v))return;
  for(const [k,val] of Object.entries(v)){
   if(!safeKey(k)||['text','raw','body','message','content','lineups','players','events','scorers','author'].includes(k.toLowerCase()))continue;
   const p=path?path+'.'+k:k;
   if(keySignal.test(k)){
    const type=val===null?'null':Array.isArray(val)?'array':typeof val;
    inc(keys,p+':'+type);
    if(/penalt|shoot.?out|session|pso/i.test(k)&&val!=null&&val!=='')found.push({path:p,type,...(typeof val==='number'&&score(val)&&/score|count|home|away/i.test(k)?{value:val}:{}),...(/status|phase|period|state/i.test(k)&&token(val)?{value:val}:{})});
   }
   if(object(val)||Array.isArray(val))scan(val,p,depth+1,found);
  }
 }
 for(const item of items){
  const matches=Array.isArray(item?.structured?.matches)?item.structured.matches:[];
  const fields=[];scan(item,'item',0,fields);
  const rawSignal=signal.test(String(item?.latestObservation?.text??''));
  const source=safeId(item?.rawUpdateId);
  if(rawSignal||fields.length){candidateSources.add(source??'unknown');penaltySignals++;}
  for(const [index,m] of matches.entries()){
   if(!object(m))continue;
   totalMatches++;
   const cupId=cupOf(item,m);
   if(!cupId||cupId==='conflict')continue;
   inc(counts,cupId);
   const status=token(m.status)??'missing';inc(states,cupId+':'+status);
   const tied=score(m.homeScore)&&m.homeScore===m.awayScore;
   const related=rawSignal||fields.length||signal.test(status)||tied;
   if(!related||rows.length>=120)continue;
   const h=normalizeName(m.homeTeam),a=normalizeName(m.awayTeam);
   const hits=fixtures.filter(f=>f.cupId===cupId&&h&&a&&h!==a&&((normalizeName(f.home)===h&&normalizeName(f.away)===a)||(normalizeName(f.home)===a&&normalizeName(f.away)===h)));
   rows.push({source,index,cupId,status,tied,score:score(m.homeScore)&&score(m.awayScore)?[m.homeScore,m.awayScore]:null,
    pso:typeof m.pso==='string'&&/^\d+\s*[:-]\s*\d+$/.test(m.pso)?m.pso:null,
    fixtureIds:hits.map(f=>f.id).filter(Boolean).slice(0,5),rawPenaltySignal:rawSignal,fields:fields.slice(0,30)});
  }
  if(!matches.length&&(rawSignal||fields.length)&&rows.length<120)rows.push({source,index:null,cupId:cupOf(item,{}),rawPenaltySignal:rawSignal,fields:fields.slice(0,30),reason:'no_structured_matches'});
 }
 return {event:'cup_penalty_session_schema_audit',mode:'dry_run',writeAllowed:false,apiAdapterVerified:false,items:items.length,totalMatches,counts,states,penaltySignals,candidateSources:[...candidateSources].slice(0,120),keys,rows,limitations:['bounded_structured_feed_only','field_presence_is_not_semantic_verification','no_live_or_final_writes']};
}

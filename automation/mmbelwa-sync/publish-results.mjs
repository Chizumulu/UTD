import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {readSeoData} from '../../scripts/seo-pages.mjs';
import {collectPagination} from './pagination-audit.mjs';
import {competitionGate} from './competition-gate.mjs';
import {matchMmbelwaFromSource} from './strict-match.mjs';
import {planProtectedSync,validateQueueCandidate} from './protected-sync.mjs';

const normalize=value=>String(value??'').normalize('NFKC').toLowerCase()
 .replace(/(\d)\uFE0F?\u20E3/g,'$1').replace(/[’']/g,'').replace(/[–—➖]/g,'-')
 .replace(/[^\p{L}\p{N}():-]+/gu,' ').replace(/\s+/g,' ').trim();
const finals=new Set(['full_time','finished','ended']);
function corroborationReason(item,match){
 if(!match||!finals.has(match.status))return 'not_final';
 const gate=competitionGate(item,match);if(gate)return gate;
 const raw=String(item.latestObservation?.text??'').split(/\r?\n/).map(normalize);
 const heading=raw.findIndex(line=>/^(?:nrfa )?mmbelwa cup(?: 20\d\d)?(?: (?:final |full time )?results?)?$/.test(line));
 if(heading<0)return 'missing_exact_cup_heading';
 const home=normalize(match.homeTeam),away=normalize(match.awayTeam);
 const hs=match.homeScore,as=match.awayScore;
 if(!home||!away||![hs,as].every(n=>Number.isSafeInteger(n)&&n>=0))return 'invalid_final_score_or_team';
 const lines=[];
 for(const line of raw.slice(heading+1)){
  if(/\b(?:fa cup|league (?:one|two|1|2))\b/.test(line))break;
  lines.push(line.replace(/(\d)\s*[-:]\s*(?=\d)/g,'$1-'));
 }
 const expected=home+' '+hs+'-'+as+' '+away;
 if(match.pso==null||match.pso==='')return lines.includes(expected)?null:'raw_score_not_corroborated';
 const pens=String(match.pso).match(/^(\d+)\s*[-:]\s*(\d+)$/);
 if(hs!==as||!pens)return 'invalid_shootout';
 return (lines.includes(expected+' ('+pens[1]+'-'+pens[2]+' pens)')||
  lines.includes(expected+' (pens '+pens[1]+'-'+pens[2]+')'))?null:'raw_shootout_not_corroborated';
}
function corroboratedFinal(item,match){return corroborationReason(item,match)===null;}

// Diagnostic only. Preserve the exact publication gates and never log raw posts or player data.
export function publicationDiagnostics(source,items){
 const counts={},rows=[],eligible=[];
 const record=(sourceId,index,reason,fixtureId)=>{
  counts[reason]=(counts[reason]??0)+1;
  if(rows.length<200)rows.push({source:sourceId,index,reason,...(fixtureId?{fixtureId}:{})});
 };
 for(const item of items){
  const matches=item?.structured?.matches;
  const sourceId=String(item?.rawUpdateId??'');
  const cupHint=m=>[item?.structured?.competition?.code,item?.structured?.competition?.name,item?.latestObservation?.text,m?.competitionCode,m?.competition].some(v=>/mmbelwa cup/.test(normalize(v)));
  if(!Array.isArray(matches)||!matches.length){if(cupHint(null))record(sourceId,null,'announcement_or_no_structured_matches');continue;}
  const selected=matches.map((m,index)=>{
   if(!m||!cupHint(m))return null;
   const reason=corroborationReason(item,m);
   record(sourceId,index,reason??'raw_corroborated_final');
   return reason===null?m:null;
  });
  if(selected.some(Boolean))eligible.push({...item,structured:{...item.structured,matches:selected}});
 }
 if(eligible.length){
  const matching=matchMmbelwaFromSource(source,eligible);
  for(const h of matching.held){if(h.reason!=='invalid_match')record(h.source??null,h.index??null,h.reason,h.fixtureId);}
  for(const m of matching.matched)for(const ref of m.sources)record(ref.source,ref.index,'strict_fixture_matched',m.fixtureId);
 }
 return {counts,rows,truncated:Object.values(counts).reduce((a,b)=>a+b,0)>rows.length};
}
function patchFixtures(source,transaction){
 let updated=source;
 for(const patch of transaction.patches){
  const pattern=new RegExp('^([\\t ]*)(\\{"id":"'+patch.fixtureId+'"[^\\r\\n]*\\})(,?)(\\r?)$','gm');
  const hits=[...updated.matchAll(pattern)];
  if(hits.length!==1)throw Error('fixture could not be located uniquely: '+patch.fixtureId);
  const [line,indent,json,comma,eol]=hits[0],fixture=JSON.parse(json);
  for(const [field,expected] of Object.entries(patch.before)){
   if(!isDeepStrictEqual(fixture[field]??null,expected))throw Error('published fixture changed: '+patch.fixtureId);
  }
  const replacement=indent+JSON.stringify({...fixture,...patch.changes})+comma+eol;
  updated=updated.slice(0,hits[0].index)+replacement+updated.slice(hits[0].index+line.length);
 }
 return updated;
}
export function preparePublication(source,items,{history=new Set(),now=Date.now()}={}){
 const trusted=new Set();
 const filtered=items.flatMap(item=>{
  const matches=item?.structured?.matches;
  if(!Array.isArray(matches))return [];
  const rows=matches.map((m,index)=>{
   if(!m||!finals.has(m.status)||competitionGate(item,m))return null;
   if(corroboratedFinal(item,m))trusted.add(String(item.rawUpdateId)+':'+index);
   return m;
  });
  return rows.some(Boolean)?[{...item,structured:{...item.structured,matches:rows}}]:[];
 });
 if(!trusted.size)return {decision:'no_corroborated_final',source,fields:[]};
 const plan=planProtectedSync(source,filtered,{now});
 if(plan.decision!=='candidate')return {decision:plan.decision,reason:plan.reason,source,fields:[]};
 const refs=plan.transaction.evidence;
 if(!refs.length||refs.some(e=>{
  const item=filtered.find(i=>String(i.rawUpdateId)===e.source);
  return !item||item.structured.matches.some((m,index)=>m&&!trusted.has(e.source+':'+index));
 }))return {decision:'held',reason:'result_source_not_corroborated',source,fields:[]};
 const check=validateQueueCandidate(source,plan.nextLedger,plan.transactionId,{now});
 if(check.decision!=='validated_preview')return {decision:'held',reason:check.reason,source,fields:[]};
 const fields=plan.transaction.patches.flatMap(p=>Object.keys(p.changes).map(k=>p.fixtureId+'/'+k));
 if(fields.some(field=>history.has(field)))return {decision:'held',reason:'previously_published_field_changed',source,fields:[]};
 const updated=patchFixtures(source,plan.transaction);
 const expected=readSeoData(source),cupIndex=expected.cupTournaments.findIndex(c=>c.id==='mmbelwaCup');
 expected.cupTournaments[cupIndex]=check.preview;
 if(!isDeepStrictEqual(JSON.parse(JSON.stringify(readSeoData(updated))),JSON.parse(JSON.stringify(expected))))throw Error('Publication differs from validated Mmbelwa preview');
 return {decision:'publishable',source:updated,fields};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const apply=process.argv.includes('--apply');
 if(apply&&!process.env.RUNNER_TEMP)throw Error('Publication requires the workflow runner');
 const dataPath='data.js',source=readFileSync(dataPath,'utf8');
 const collection=await collectPagination();
 if(!['cursor_end','page_limit'].includes(collection.stop)||collection.conflictingIds.length){
  console.log(JSON.stringify({decision:'held',reason:collection.stop,conflictingSources:collection.conflictingIds.length}));
 }else{
  const trailer='Mmbelwa-Published-Fields: ';
  const log=execFileSync('git',['log','--format=%B','--grep=^'+trailer,'HEAD'],{encoding:'utf8'});
  const history=new Set(log.split(/\r?\n/).filter(l=>l.startsWith(trailer)).flatMap(l=>l.slice(trailer.length).split(',')));
  const items=[...new Map(collection.pages.flatMap(p=>p.items).map(i=>[String(i.rawUpdateId),i])).values()];
  const result=preparePublication(source,items,{history});
  console.log(JSON.stringify({decision:result.decision,reason:result.reason,pages:collection.pages.length,items:items.length,fields:result.fields}));
  try{console.log(JSON.stringify({event:'mmbelwa_publication_diagnostics',...publicationDiagnostics(source,items)}));}
  catch{console.log(JSON.stringify({event:'mmbelwa_publication_diagnostics',error:'diagnostic_failed'}));}
  if(apply&&result.decision==='publishable'){
   if(readFileSync(dataPath,'utf8')!==source)throw Error('Local data changed during publication planning');
   writeFileSync(dataPath,result.source);
   writeFileSync(process.env.RUNNER_TEMP+'/mmbelwa-published-fields',result.fields.join(','));
  }
 }
}

import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {minify} from 'terser';

const allowed=new Set(['roundsData','scheduledRounds','cupTournaments']);
const fields=new Set(['homeScore','awayScore','kickoffDate','kickoffTime','date','time','postponed','forfeit','cancelled','canceled','status','winnerSide','pso','scorersHome','scorersAway','chizumuluScorers','venueKo','venueEn','pendingResult','changed']);
const full=reason=>({version:1,mode:'full',reason,fixtures:[]});
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function literal(n){
 if(!n)throw Error('missing literal');
 switch(n.TYPE){
  case 'String':case 'Number':return n.value;
  case 'True':return true;
  case 'False':return false;
  case 'Null':return null;
  case 'UnaryPrefix':if(['-','+'].includes(n.operator)&&n.expression.TYPE==='Number')return n.operator==='-'?-n.expression.value:n.expression.value;break;
  case 'Array':return n.elements.map(literal);
  case 'Object':{
   const obj=Object.create(null);
   for(const p of n.properties){
    if(p.TYPE!=='ObjectKeyVal'||typeof p.key!=='string'||['__proto__','constructor','prototype'].includes(p.key)||Object.hasOwn(obj,p.key))throw Error('unsupported object property');
    obj[p.key]=literal(p.value);
   }
   return obj;
  }
 }
 throw Error('nonliteral '+n.TYPE);
}
async function extract(source){
 const {ast}=await minify(source,{compress:false,mangle:false,format:{ast:true,code:false}});
 const parts=[];
 for(const statement of ast.body){
  if(statement.TYPE!=='Const'||statement.definitions.length!==1)continue;
  const def=statement.definitions[0],name=def.name.name;
  if(!allowed.has(name))continue;
  const v=def.value,start=v?.start?.pos,end=v?.end?.pos+1;
  if(!Number.isInteger(start)||!Number.isInteger(end)||start>=end||!['{','['].includes(source[start])||!['}',']'].includes(source[end-1]))throw Error('invalid literal range');
  parts.push({name,start,end,raw:source.slice(start,end),node:v});
 }
 if(parts.length!==allowed.size||new Set(parts.map(x=>x.name)).size!==allowed.size)throw Error('fixture declarations missing or duplicated');
 let masked=source;
 for(const p of [...parts].sort((a,b)=>b.start-a.start))masked=masked.slice(0,p.start)+'<fixture:'+p.name+'>'+masked.slice(p.end);
 return {masked,parts:Object.fromEntries(parts.map(p=>[p.name,p]))};
}
function changeRecord(a,b,context,out){
 if(equal(a,b))return;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)||Array.isArray(b))throw Error('fixture shape change');
 for(const k of new Set([...Object.keys(a),...Object.keys(b)]))if(!equal(a[k],b[k])&&!fields.has(k))throw Error('unclassified fixture field '+k);
 if(context.kind==='league'&&(!b.fixtureId||b.movedToWeek||b.byeKo||b.byeEn||!b.homeEn||!b.awayEn))throw Error('nonactive league fixture');
 if(context.kind==='cup'&&(!b.id||!b.home||!b.away))throw Error('unresolved cup fixture');
 out.push({...context,id:context.kind==='cup'?b.id:b.fixtureId,record:b});
}
function leagueChanges(a,b,source,out){
 if(!equal(Object.keys(a),Object.keys(b)))throw Error('round structure change');
 for(const key of Object.keys(a)){
  const x=a[key],y=b[key];
  if(!Array.isArray(x)||!Array.isArray(y)||x.length!==y.length)throw Error('round size change');
  for(let i=0;i<x.length;i++)changeRecord(x[i],y[i],{kind:'league',source,round:key},out);
 }
}
function cupChanges(a,b,out){
 if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)throw Error('cup structure change');
 for(let i=0;i<a.length;i++){
  const {rounds:ar,updatedAt:au,status:as,...am}=a[i];
  const {rounds:br,updatedAt:bu,status:bs,...bm}=b[i];
  if(!equal(am,bm)||!Array.isArray(ar)||!Array.isArray(br)||ar.length!==br.length)throw Error('cup metadata or round structure change');
  for(let j=0;j<ar.length;j++){
   const {matches:x,...xm}=ar[j],{matches:y,...ym}=br[j];
   if(!equal(xm,ym))throw Error('cup round metadata change');
   if(equal(x,y))continue;
   if(!Array.isArray(x)||!Array.isArray(y)||x.length!==y.length)throw Error('cup fixture count change');
   for(let k=0;k<x.length;k++)changeRecord(x[k],y[k],{kind:'cup',cup:b[i].id,roundIndex:j},out);
  }
 }
}
export async function classify(before,after){
 try{
  const a=await extract(before),b=await extract(after);
  if(a.masked!==b.masked)return full('shared code or other declarations changed');
  const fixtures=[];
  for(const name of allowed){
   if(a.parts[name].raw===b.parts[name].raw)continue;
   const old=literal(a.parts[name].node),now=literal(b.parts[name].node);
   if(name==='cupTournaments')cupChanges(old,now,fixtures);
   else leagueChanges(old,now,name,fixtures);
  }
  if(!fixtures.length||fixtures.length>12)return full('no semantic fixture change or large change');
  const keys=fixtures.map(f=>[f.kind,f.cup||'',f.id].join(':'));
  if(new Set(keys).size!==keys.length)return full('ambiguous changed fixture');
  // A league fixture may be shadowed by another declaration; do not select it.
  if(fixtures.some(f=>f.kind==='league')){
   const played=literal(b.parts.roundsData.node),scheduled=literal(b.parts.scheduledRounds.node);
   for(const f of fixtures.filter(f=>f.kind==='league')){
    const other=f.source==='roundsData'?scheduled:played;
    if(f.source==='scheduledRounds'&&Object.hasOwn(played,f.round))return full('scheduled round shadowed');
    const count=[played,scheduled].flatMap(x=>Object.values(x).flat()).filter(m=>m?.fixtureId===f.id&&!m.movedToWeek).length;
    if(count!==1||Object.values(other).flat().some(m=>m?.fixtureId===f.id&&!m.movedToWeek))return full('ambiguous active league record');
   }
  }
  return {version:1,mode:'fixtures',reason:'only existing fixture records changed',fixtures};
 }catch(e){return full('classification fallback: '+String(e.message).slice(0,200));}
}
export function skipReason(name,plan){
 if(plan?.version!==1||plan.mode!=='fixtures'||!Array.isArray(plan.fixtures)||!plan.fixtures.length)return '';
 // Only independent, synthetic/non-fixture feature tests are eligible.
 // Unknown or newly added test names run by default. The shared PC/mobile
 // navigation sequence, all cup/league details, SEO, H2H and live checks run.
 const independent=new Set([
  'match alert onboarding only in standalone mode and waits for existing modal',
  'accessibility overlay batching preserves inert and focus',
  'automatic notices wait, preserve order and acknowledge once',
  'external scripts slow or unavailable do not block home and Clarity queues commands',
  'venue map module is optional and retries without affecting travel tab'
 ]);
 if(independent.has(name))return 'independent feature; no implementation change';
 // Preserve every language, major width and all five explicitly mocked alert
 // states. Only the repeated default-off combinations are omitted.
 if(/^Personal Experience More (320|390|430|768) (ko|en|ny)$/.test(name)){
  const keep=new Set(['320 ko','320 ny','390 ko','390 en','430 en','768 ny','768 ko','768 en']);
  if(!keep.has(name.slice('Personal Experience More '.length)))return 'repeated default-off settings matrix';
 }
 // A cup update can alter the lifecycle dot and header, so keep its full matrix.
 if(plan.fixtures.every(f=>f.kind==='league')&&/^Editorial header (320|360|390|412|430|768|880) (ko|en|ny)$/.test(name)){
  const width=Number(name.split(' ')[2]);
  if(![320,390,768,880].includes(width))return 'league data only; representative header widths retained';
 }
 return '';
}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:20*1024*1024});
export async function planFromGit(base,head){
 try{
  if(!/^[0-9a-f]{40}$/.test(base)||!/^[0-9a-f]{40}$/.test(head)||git('rev-parse','HEAD').trim()!==head)return full('untrusted or missing comparison refs');
  git('merge-base','--is-ancestor',base,head);
  const changes=git('diff','--no-ext-diff','--no-renames','--name-status','-z',base,head).split('\0').filter(Boolean);
  if(!equal(changes,['M','data.js']))return full('mixed, unknown, or non-data changes');
  return await classify(git('show',base+':data.js'),git('show',head+':data.js'));
 }catch(e){return full('git comparison unavailable');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [base,head,file]=process.argv.slice(2);
 if(!file)throw Error('Usage: smoke-plan.mjs <base> <head> <output>');
 const plan=await planFromGit(base||'',head||'');
 writeFileSync(file,JSON.stringify(plan,null,2)+'\n');
 console.log('Smart Smoke: '+plan.mode+' / '+plan.reason+' / '+plan.fixtures.length+' changed fixtures');
}
